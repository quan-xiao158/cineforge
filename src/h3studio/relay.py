"""Native warm-GPU relay with caffeinate, guaranteed cleanup, and idle timeout watchdog."""

from __future__ import annotations

import atexit
import os
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Callable, Optional

from h3studio.colab_bridge import exec_python_file, stop_all_sessions
from h3studio.cost import estimate_storyboard_cost
from h3studio.pipeline import load_storyboard, render_storyboard


class CaffeinateGuard:
    """Prevent macOS idle sleep while a long cloud render is running."""

    def __init__(self, enabled: bool = True) -> None:
        self.enabled = enabled
        self._proc: Optional[subprocess.Popen[Any]] = None

    def __enter__(self) -> "CaffeinateGuard":
        if not self.enabled:
            return self
        caf = shutil.which("caffeinate")
        if caf:
            self._proc = subprocess.Popen(
                [caf, "-i", "-w", str(os.getpid())],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._proc is not None and self._proc.poll() is None:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self._proc.kill()
        self._proc = None


class GpuCleanupGuard:
    """Idempotent atexit + SIGINT/SIGTERM guard ensuring Colab GPUs are released."""

    def __init__(
        self,
        *,
        auto_stop: bool = True,
        stop_fn: Callable[[], Any] = stop_all_sessions,
    ) -> None:
        self.auto_stop = auto_stop
        self._stop_fn = stop_fn
        self._cleaned = False
        self._lock = threading.Lock()
        self._prev_sigint: Any = None
        self._prev_sigterm: Any = None

    def cleanup_once(self) -> bool:
        """Invoke stop_fn exactly once; returns True if invoked during this call."""
        with self._lock:
            if self._cleaned or not self.auto_stop:
                return False
            self._cleaned = True
        try:
            self._stop_fn()
        except Exception:
            pass
        return True

    def _handle_signal(self, signum: int, frame: Any) -> None:
        self.cleanup_once()
        prev = self._prev_sigint if signum == signal.SIGINT else self._prev_sigterm
        if callable(prev):
            prev(signum, frame)
        raise SystemExit(128 + signum)

    def __enter__(self) -> "GpuCleanupGuard":
        if not self.auto_stop:
            return self
        atexit.register(self.cleanup_once)
        if threading.current_thread() is threading.main_thread():
            self._prev_sigint = signal.getsignal(signal.SIGINT)
            self._prev_sigterm = signal.getsignal(signal.SIGTERM)
            signal.signal(signal.SIGINT, self._handle_signal)
            signal.signal(signal.SIGTERM, self._handle_signal)
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self.auto_stop:
            self.cleanup_once()
            try:
                atexit.unregister(self.cleanup_once)
            except Exception:
                pass
            if threading.current_thread() is threading.main_thread():
                if self._prev_sigint is not None:
                    signal.signal(signal.SIGINT, self._prev_sigint)
                if self._prev_sigterm is not None:
                    signal.signal(signal.SIGTERM, self._prev_sigterm)


class IdleTimeoutWatchdog:
    """Daemon thread triggering on_timeout once when inactivity exceeds timeout_sec."""

    def __init__(
        self,
        timeout_sec: float,
        on_timeout: Callable[[], None],
        *,
        check_interval_sec: float = 1.0,
    ) -> None:
        self.timeout_sec = max(0.01, float(timeout_sec))
        self.on_timeout = on_timeout
        self.check_interval_sec = max(0.01, float(check_interval_sec))
        self._last_activity = time.monotonic()
        self._stop_event = threading.Event()
        self._fired = False
        self._thread: Optional[threading.Thread] = None

    def touch(self) -> None:
        self._last_activity = time.monotonic()

    def _run(self) -> None:
        while not self._stop_event.wait(self.check_interval_sec):
            if (time.monotonic() - self._last_activity) >= self.timeout_sec:
                if not self._fired:
                    self._fired = True
                    self.on_timeout()
                return

    def start(self) -> "IdleTimeoutWatchdog":
        if self._thread is None:
            self._last_activity = time.monotonic()
            self._thread = threading.Thread(target=self._run, daemon=True)
            self._thread.start()
        return self

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=2.0)


def find_inflight_resume_scripts(story_dir: Path) -> list[Path]:
    """Locate any .build/resume_active_*.py scripts from interrupted renders."""
    build_dir = story_dir / ".build"
    if not build_dir.is_dir():
        return []
    return sorted(build_dir.glob("resume_active_*.py"))


def run_warm_relay(
    storyboard_path: Path,
    *,
    shot_filter: Optional[set[str]] = None,
    gpu: str = "G4",
    high_mem: bool = True,
    quant_override: Optional[str] = None,
    turbo_override: Optional[bool] = None,
    session_name: str = "h3-studio",
    keep_alive: bool = False,
    idle_timeout_sec: float = 900.0,
    use_caffeinate: bool = True,
    resume_inflight: bool = True,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Execute a guarded warm-GPU render relay with optional in-flight resume and idle watchdog."""
    sb, story_dir = load_storyboard(storyboard_path)
    estimate = estimate_storyboard_cost(
        sb,
        shot_filter=shot_filter,
        gpu=gpu,
        quant_override=quant_override,
        turbo_override=turbo_override,
    )
    inflight = find_inflight_resume_scripts(story_dir) if resume_inflight else []

    if dry_run:
        return {
            "dry_run": True,
            "story_id": sb.story_id,
            "session_name": session_name,
            "gpu": gpu,
            "keep_alive": keep_alive,
            "idle_timeout_sec": idle_timeout_sec,
            "inflight_scripts": [str(p) for p in inflight],
            "estimate": estimate,
        }

    watchdog: Optional[IdleTimeoutWatchdog] = None
    with CaffeinateGuard(enabled=use_caffeinate), GpuCleanupGuard(auto_stop=not keep_alive):
        if keep_alive and idle_timeout_sec > 0:
            watchdog = IdleTimeoutWatchdog(
                timeout_sec=idle_timeout_sec,
                on_timeout=stop_all_sessions,
            ).start()
        try:
            resumed: list[str] = []
            for script in inflight:
                exec_python_file(session_name, script, timeout=300)
                resumed.append(str(script))
                if watchdog:
                    watchdog.touch()

            final_mp4 = render_storyboard(
                storyboard_path,
                shot_filter=shot_filter,
                gpu=gpu,
                high_mem=high_mem,
                quant_override=quant_override,
                turbo_override=turbo_override,
                auto_stop=not keep_alive,
                session_name=session_name,
            )
            if watchdog:
                watchdog.touch()
        finally:
            if watchdog:
                watchdog.stop()

    return {
        "dry_run": False,
        "story_id": sb.story_id,
        "final_mp4": str(final_mp4),
        "resumed_scripts": resumed,
        "estimate": estimate,
    }
