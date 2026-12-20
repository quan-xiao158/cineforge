"""Non-blocking wrapper around google-colab-cli with guaranteed GPU cleanup."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import keyring

KEYRING_SERVICE_NAME = "google-colab-cli"
KEYRING_USERNAME = "oauth_token"
LEGACY_TOKEN_PATH = Path("~/.config/colab-cli/token.json").expanduser()
SESSIONS_STATE_PATH = Path("~/.config/colab-cli/sessions.json").expanduser()


class ColabAuthRequiredError(RuntimeError):
    """Raised when no cached Colab OAuth token is found locally."""


class ColabCommandError(RuntimeError):
    """Raised when a colab CLI command fails."""


def resolve_colab_bin() -> str:
    """Resolve the colab CLI executable path inside the active uv/venv or PATH."""
    venv_colab = Path(sys.executable).parent / "colab"
    if venv_colab.is_file():
        return str(venv_colab)
    local_colab = Path("~/.local/bin/colab").expanduser()
    if local_colab.is_file():
        return str(local_colab)
    found = shutil.which("colab")
    if found:
        return found
    raise RuntimeError(
        "Could not find 'colab' executable. Run `uv sync --python 3.12` in cineforge."
    )


def has_cached_oauth_token() -> bool:
    """Check OS keyring or legacy token.json without invoking interactive OAuth."""
    if LEGACY_TOKEN_PATH.is_file():
        return True
    try:
        token = keyring.get_password(KEYRING_SERVICE_NAME, KEYRING_USERNAME)
        return bool(token)
    except Exception:
        return False


def _run_colab(
    args: list[str],
    *,
    timeout: int = 120,
    interactive: bool = False,
    env_override: Optional[dict[str, str]] = None,
) -> subprocess.CompletedProcess[str]:
    cmd = [resolve_colab_bin(), *args]
    env = None
    if env_override:
        env = os.environ.copy()
        env.update(env_override)
    if interactive:
        return subprocess.run(cmd, check=False, text=True, env=env)
    return subprocess.run(
        cmd,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
        env=env,
    )


def check_auth_nonblocking() -> dict[str, Any]:
    """Verify Colab CLI authentication safely without blocking an agent on browser OAuth."""
    if not has_cached_oauth_token():
        return {
            "authenticated": False,
            "reason": "no_cached_oauth_token",
            "sessions_raw": "",
        }
    try:
        res = _run_colab(["sessions"], timeout=25)
    except subprocess.TimeoutExpired:
        return {
            "authenticated": False,
            "reason": "sessions_check_timed_out",
            "sessions_raw": "",
        }
    if res.returncode != 0:
        return {
            "authenticated": False,
            "reason": f"sessions_failed_{res.returncode}: {(res.stderr or res.stdout).strip()}",
            "sessions_raw": res.stdout,
        }
    return {
        "authenticated": True,
        "reason": "ok",
        "sessions_raw": res.stdout.strip(),
    }


def login_interactive() -> int:
    """Run an interactive colab command attached to the user's terminal for browser OAuth."""
    res = _run_colab(["sessions"], interactive=True)
    return res.returncode


def list_sessions_raw() -> str:
    """List active Colab sessions (requires cached auth)."""
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )
    return str(auth["sessions_raw"])


def _session_exists_in_local_state(session_name: str) -> bool:
    if not SESSIONS_STATE_PATH.is_file():
        return False
    try:
        data = json.loads(SESSIONS_STATE_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            sessions = data.get("sessions", data)
            if isinstance(sessions, dict):
                return session_name in sessions
    except Exception:
        pass
    return False


def _fetch_server_assignments() -> list[Any]:
    """Query live server-side assignments via colab_cli without interactive auth."""
    from colab_cli.common import state as colab_state

    colab_state._sessions = None
    return list(colab_state.client.list_assignments())


def _adopt_matching_server_assignment(
    session_name: str,
    attempts: list[tuple[str, bool]],
    *,
    assignments: Optional[list[Any]] = None,
    store: Optional[Any] = None,
) -> Optional[str]:
    """Adopt an active server-side Colab runtime (including Web UI `[?]` sessions) matching attempts."""
    from colab_cli.common import state as colab_state
    from colab_cli.state import SessionState

    live_assignments = assignments if assignments is not None else _fetch_server_assignments()
    if not live_assignments:
        return None

    target_store = store if store is not None else colab_state.store
    existing_local = target_store.get(session_name)

    for want_gpu, want_high_mem in attempts:
        for a in live_assignments:
            acc = a.accelerator.value.upper()
            shape_name = a.machine_shape.name.upper()
            if acc != want_gpu:
                continue
            if want_high_mem and shape_name != "HIGH_RAM":
                continue

            preserve_kernel = existing_local is not None and existing_local.endpoint == a.endpoint
            adopted = SessionState(
                name=session_name,
                token=a.runtime_proxy_info.token,
                url=a.runtime_proxy_info.url,
                endpoint=a.endpoint,
                token_expires_at=a.runtime_proxy_info.expires_at(),
                variant=a.variant.name,
                accelerator=a.accelerator.value,
                machine_shape=a.machine_shape.name,
                kernel_id=existing_local.kernel_id if preserve_kernel else None,
                session_id=existing_local.session_id if preserve_kernel else None,
            )
            target_store.add(adopted)
            print(
                f"[colab_bridge] Adopted active Colab runtime '{a.endpoint}' "
                f"({acc}, {shape_name}) as session '{session_name}'.",
                file=sys.stderr,
                flush=True,
            )
            return acc

    return None


def ensure_session(
    session_name: str,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    fallback_gpus: tuple[str, ...] = ("H100", "A100"),
) -> str:
    """Ensure a named Colab GPU session exists, adopting active Web UI runtimes or allocating via CLI."""
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    candidates: list[str] = []
    for g in (gpu.upper(), *(fg.upper() for fg in fallback_gpus)):
        if g not in candidates:
            candidates.append(g)

    SINGLE_SHAPE_GPUS = frozenset({"G4", "H100", "L4"})

    attempts: list[tuple[str, bool]] = [
        (candidate, bool(high_mem and candidate not in SINGLE_SHAPE_GPUS))
        for candidate in candidates
    ]

    # 1. Zero-wait adoption of any matching active GPU runtime on the account (including Colab Web UI `[?]` sessions).
    try:
        adopted_gpu = _adopt_matching_server_assignment(session_name, attempts)
        if adopted_gpu:
            return adopted_gpu
    except Exception as exc:
        print(
            f"[colab_bridge] Note: could not inspect active server assignments ({exc}); falling back to CLI.",
            file=sys.stderr,
            flush=True,
        )
        if session_name in auth["sessions_raw"] or _session_exists_in_local_state(session_name):
            st = _run_colab(["status", "-s", session_name], timeout=30)
            if st.returncode == 0:
                return f"existing ({gpu})"

    # 2. Keep colab-cli's post-503 same-notebook_hash GET reconciliation enabled with fast backoff.
    assign_env = {
        "COLAB_CLI_ASSIGN_RETRIES": "2",
        "COLAB_CLI_RETRY_BACKOFF": "5",
        "COLAB_CLI_REQUEST_TIMEOUT": "60",
    }

    errors: list[str] = []
    for candidate, use_high_mem in attempts:
        args = ["new", "-s", session_name, "--gpu", candidate]
        if use_high_mem:
            args.append("--high-mem")
        print(
            f"[colab_bridge] Provisioning Colab GPU: {candidate} (high_mem={use_high_mem})...",
            file=sys.stderr,
            flush=True,
        )
        timed_out = False
        res: Optional[subprocess.CompletedProcess[str]] = None
        try:
            res = _run_colab(args, timeout=150, env_override=assign_env)
        except subprocess.TimeoutExpired:
            timed_out = True

        if res is not None and res.returncode == 0:
            return candidate

        # Rescue any runtime that finished allocating on Google's backend behind a ~30.3s HTTP 503 gateway timeout.
        try:
            rescued_gpu = _adopt_matching_server_assignment(
                session_name, [(candidate, use_high_mem)]
            )
            if rescued_gpu:
                return rescued_gpu
        except Exception:
            pass

        if timed_out:
            msg = "timed out after 150s"
            print(
                f"[colab_bridge] {candidate} (high_mem={use_high_mem}) failed: {msg}",
                file=sys.stderr,
                flush=True,
            )
            errors.append(f"{candidate} (high_mem={use_high_mem}): {msg}")
            try:
                _run_colab(["stop", "-s", session_name], timeout=30)
            except Exception:
                pass
            continue

        assert res is not None
        detail = (res.stderr or res.stdout).strip()
        print(
            f"[colab_bridge] {candidate} (high_mem={use_high_mem}) failed (exit={res.returncode}): {detail}",
            file=sys.stderr,
            flush=True,
        )
        errors.append(f"{candidate} (high_mem={use_high_mem}): {detail}")

    raise ColabCommandError(
        "Failed to provision any Colab GPU runtime:\n" + "\n".join(f"  - {e}" for e in errors)
    )


_FATAL_EXEC_MARKERS = (
    "H3_FATAL_ERROR",
    "H3_COMFY_DEAD",
)

_TRANSIENT_COLAB_MARKERS = (
    "connection was lost",
    "connectionerror",
    "connectionreseterror",
    "connectionabortederror",
    "remotedisconnected",
    "brokenpipeerror",
    "broken pipe",
    "readtimeout",
    "timeouterror",
    "timed out",
    "websocket",
    "chunkedencodingerror",
    "sslerror",
    "eoferror",
    "502",
    "503",
    "504",
)


def _is_transient_colab_failure(detail: str) -> bool:
    if any(marker in detail for marker in _FATAL_EXEC_MARKERS):
        return False
    lowered = detail.lower()
    return any(marker in lowered for marker in _TRANSIENT_COLAB_MARKERS)


def refresh_session_token(
    session_name: str,
    *,
    min_ttl_sec: int = 1500,
    reset_kernel: bool = False,
    assignments: Optional[list[Any]] = None,
    store: Optional[Any] = None,
) -> Optional[bool]:
    """Proactively refresh a Colab session's runtime proxy token when near expiry or after a WebSocket drop.

    Returns:
      - ``True`` if the session token is fresh (or refreshed) and the VM is still active on server.
      - ``False`` if the session exists locally but its endpoint is no longer active on server.
      - ``None`` if the session is not in local store or server assignments could not be queried.
    """
    try:
        from colab_cli.common import state as colab_state

        target_store = store if store is not None else colab_state.store
        s = target_store.get(session_name)
    except Exception:
        return None

    if s is None:
        return None

    if not reset_kernel and s.token_expires_at is not None:
        exp = s.token_expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        remaining = (exp - datetime.now(timezone.utc)).total_seconds()
        if remaining > min_ttl_sec:
            return True

    try:
        live_assignments = assignments if assignments is not None else _fetch_server_assignments()
    except Exception as exc:
        print(
            f"[colab_bridge] Warning: token refresh check failed ({exc}); continuing with cached state.",
            file=sys.stderr,
            flush=True,
        )
        return None

    match = next((a for a in live_assignments if a.endpoint == s.endpoint), None)
    if match is None:
        return False

    s.token = match.runtime_proxy_info.token
    s.url = match.runtime_proxy_info.url
    s.token_expires_at = match.runtime_proxy_info.expires_at()
    if reset_kernel:
        s.kernel_id = None
        s.session_id = None
    target_store.add(s)
    return True


def upload_file(
    session_name: str,
    local_path: Path,
    remote_path: str,
    timeout: int = 300,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> None:
    """Upload a local file to the remote Colab session with proxy-token refresh and transient retries."""
    if not local_path.is_file():
        raise FileNotFoundError(f"Local upload file not found: {local_path}")

    last_detail = ""
    for attempt in range(max_retries + 1):
        refresh_session_token(session_name, min_ttl_sec=1500, reset_kernel=False)
        timed_out = False
        res: Optional[subprocess.CompletedProcess[str]] = None
        try:
            res = _run_colab(
                ["upload", "-s", session_name, str(local_path), remote_path],
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            timed_out = True
            last_detail = f"timed out after {timeout}s"

        if not timed_out and res is not None:
            if res.returncode == 0:
                return
            last_detail = (res.stderr or res.stdout).strip()

        if attempt >= max_retries or (not timed_out and not _is_transient_colab_failure(last_detail)):
            break

        alive = refresh_session_token(session_name, min_ttl_sec=999999, reset_kernel=False)
        if alive is False:
            raise ColabCommandError(
                f"colab upload aborted ({local_path.name}): remote Colab VM is no longer active on server."
            )
        delay = retry_delays[min(attempt, len(retry_delays) - 1)]
        print(
            f"[colab_bridge] Transient upload error on {local_path.name} "
            f"(attempt {attempt + 1}/{max_retries}); retrying in {delay:.0f}s...",
            file=sys.stderr,
            flush=True,
        )
        time.sleep(delay)

    raise ColabCommandError(
        f"colab upload failed for {local_path} -> {remote_path}:\n{last_detail}"
    )


def download_file(
    session_name: str,
    remote_path: str,
    local_path: Path,
    timeout: int = 600,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> Path:
    """Download a remote file from the Colab session to local_path with proxy-token refresh and retries."""
    local_path.parent.mkdir(parents=True, exist_ok=True)
    last_detail = ""
    for attempt in range(max_retries + 1):
        refresh_session_token(session_name, min_ttl_sec=1500, reset_kernel=False)
        timed_out = False
        res: Optional[subprocess.CompletedProcess[str]] = None
        try:
            res = _run_colab(
                ["download", "-s", session_name, remote_path, str(local_path)],
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            timed_out = True
            last_detail = f"timed out after {timeout}s"

        if not timed_out and res is not None:
            if res.returncode == 0 and local_path.is_file() and local_path.stat().st_size > 0:
                return local_path
            last_detail = (res.stderr or res.stdout).strip() or f"Downloaded file missing or empty: {local_path}"

        if attempt >= max_retries or (not timed_out and not _is_transient_colab_failure(last_detail)):
            break

        alive = refresh_session_token(session_name, min_ttl_sec=999999, reset_kernel=False)
        if alive is False:
            raise ColabCommandError(
                f"colab download aborted ({remote_path}): remote Colab VM is no longer active on server."
            )
        delay = retry_delays[min(attempt, len(retry_delays) - 1)]
        print(
            f"[colab_bridge] Transient download error on {remote_path} "
            f"(attempt {attempt + 1}/{max_retries}); retrying in {delay:.0f}s...",
            file=sys.stderr,
            flush=True,
        )
        time.sleep(delay)

    raise ColabCommandError(
        f"colab download failed for {remote_path} -> {local_path}:\n{last_detail}"
    )


def exec_python_file(
    session_name: str,
    script_path: Path,
    timeout: int = 3600,
    *,
    max_retries: int = 6,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 15.0, 20.0, 30.0, 30.0),
) -> subprocess.CompletedProcess[str]:
    """Execute a local Python script on the remote Colab session with automatic WebSocket reconnect."""
    if not script_path.is_file():
        raise FileNotFoundError(f"Remote script not found: {script_path}")

    last_stdout = ""
    last_stderr = ""
    last_rc = -1
    for attempt in range(max_retries + 1):
        refresh_session_token(session_name, min_ttl_sec=1500, reset_kernel=False)
        timed_out = False
        res: Optional[subprocess.CompletedProcess[str]] = None
        try:
            res = _run_colab(
                ["exec", "-s", session_name, "--timeout", str(timeout), "-f", str(script_path)],
                timeout=timeout + 30,
            )
        except subprocess.TimeoutExpired as exc:
            timed_out = True
            last_rc = -1
            last_stdout = (exc.stdout.decode("utf-8", errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or ""))
            last_stderr = f"subprocess timed out after {timeout + 30}s"

        if not timed_out and res is not None:
            if res.returncode == 0:
                return res
            last_rc = res.returncode
            last_stdout = res.stdout
            last_stderr = res.stderr

        combined = f"{last_stdout}\n{last_stderr}"
        if attempt >= max_retries or (not timed_out and not _is_transient_colab_failure(combined)):
            break

        alive = refresh_session_token(session_name, min_ttl_sec=999999, reset_kernel=True)
        if alive is False:
            raise ColabCommandError(
                f"colab exec aborted ({script_path.name}): remote Colab VM is no longer active on server.\n"
                f"STDOUT:\n{last_stdout}\nSTDERR:\n{last_stderr}"
            )
        delay = retry_delays[min(attempt, len(retry_delays) - 1)]
        print(
            f"[colab_bridge] Transient WebSocket/proxy disconnect on {script_path.name} "
            f"(attempt {attempt + 1}/{max_retries}); refreshed proxy token & reconnecting in {delay:.0f}s...",
            file=sys.stderr,
            flush=True,
        )
        time.sleep(delay)

    raise ColabCommandError(
        f"colab exec failed ({script_path.name}, exit={last_rc}):\n"
        f"STDOUT:\n{last_stdout}\nSTDERR:\n{last_stderr}"
    )


def stop_session(session_name: str) -> None:
    """Terminate a named Colab session."""
    res = _run_colab(["stop", "-s", session_name], timeout=60)
    if res.returncode != 0:
        detail = (res.stderr or res.stdout).strip()
        if "not found" not in detail.lower() and "no active" not in detail.lower():
            raise ColabCommandError(f"Failed to stop session '{session_name}': {detail}")


def stop_all_sessions() -> str:
    """Terminate all active Colab sessions on this account (including untracked `[?]` web/orphan sessions)."""
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )
    outputs: list[str] = []
    res = _run_colab(["stop", "--all"], timeout=60)
    if res.returncode != 0:
        raise ColabCommandError(f"Failed to stop all sessions: {res.stderr or res.stdout}")
    first_out = (res.stdout or res.stderr).strip()
    if first_out:
        outputs.append(first_out)

    # `colab stop --all` only stops locally-tracked sessions; explicitly unassign any remaining server endpoints.
    try:
        remaining = _fetch_server_assignments()
    except Exception as exc:
        outputs.append(f"[colab_bridge warning] Could not list remaining server assignments: {exc}")
        remaining = []

    for a in remaining:
        ep_res = _run_colab(["stop", "-s", a.endpoint], timeout=60)
        if ep_res.returncode != 0:
            detail = (ep_res.stderr or ep_res.stdout).strip()
            if "not found" not in detail.lower() and "no active" not in detail.lower():
                raise ColabCommandError(f"Failed to stop server assignment '{a.endpoint}': {detail}")
        else:
            outputs.append(f"Stopped untracked server assignment '{a.endpoint}' ({a.accelerator.value}).")

    return "\n".join(outputs).strip()


@dataclass
class ColabSessionGuard:
    """Context manager that allocates a Colab GPU and guarantees stop on exit when auto_stop=True."""

    session_name: str
    gpu: str = "G4"
    high_mem: bool = True
    auto_stop: bool = True
    allocated_gpu: Optional[str] = None

    def __enter__(self) -> "ColabSessionGuard":
        self.allocated_gpu = ensure_session(
            self.session_name,
            gpu=self.gpu,
            high_mem=self.high_mem,
        )
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        if self.auto_stop:
            try:
                stop_session(self.session_name)
            except Exception as stop_err:
                sys.stderr.write(
                    f"[h3studio warning] Failed to auto-stop session '{self.session_name}': {stop_err}\n"
                )
