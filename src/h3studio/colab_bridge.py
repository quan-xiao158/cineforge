"""Non-blocking wrapper around google-colab-cli with guaranteed GPU cleanup."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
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
) -> subprocess.CompletedProcess[str]:
    cmd = [resolve_colab_bin(), *args]
    if interactive:
        return subprocess.run(cmd, check=False, text=True)
    return subprocess.run(
        cmd,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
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


def ensure_session(
    session_name: str,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    fallback_gpus: tuple[str, ...] = ("A100", "H100", "L4"),
) -> str:
    """Ensure a named Colab GPU session exists, returning the allocated GPU type."""
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    # Refresh local session state via `colab sessions`, then check if session_name is already active.
    if session_name in auth["sessions_raw"] or _session_exists_in_local_state(session_name):
        st = _run_colab(["status", "-s", session_name], timeout=30)
        if st.returncode == 0:
            return f"existing ({gpu})"

    candidates: list[str] = []
    for g in (gpu.upper(), *(fg.upper() for fg in fallback_gpus)):
        if g not in candidates:
            candidates.append(g)

    SINGLE_SHAPE_GPUS = frozenset({"G4", "H100", "L4"})

    errors: list[str] = []
    for candidate in candidates:
        use_high_mem = bool(high_mem and candidate not in SINGLE_SHAPE_GPUS)
        args = ["new", "-s", session_name, "--gpu", candidate]
        if use_high_mem:
            args.append("--high-mem")
        print(
            f"[colab_bridge] Provisioning Colab GPU: {candidate} (high_mem={use_high_mem})...",
            file=sys.stderr,
            flush=True,
        )
        try:
            res = _run_colab(args, timeout=120)
        except subprocess.TimeoutExpired:
            msg = "timed out after 120s"
            print(f"[colab_bridge] {candidate} failed: {msg}", file=sys.stderr, flush=True)
            errors.append(f"{candidate}: {msg}")
            try:
                _run_colab(["stop", "-s", session_name], timeout=30)
            except Exception:
                pass
            continue
        if res.returncode == 0:
            return candidate
        detail = (res.stderr or res.stdout).strip()
        print(f"[colab_bridge] {candidate} failed (exit={res.returncode}): {detail}", file=sys.stderr, flush=True)
        errors.append(f"{candidate}: {detail}")

    raise ColabCommandError(
        "Failed to provision any Colab GPU runtime:\n" + "\n".join(f"  - {e}" for e in errors)
    )


def upload_file(session_name: str, local_path: Path, remote_path: str, timeout: int = 300) -> None:
    """Upload a local file to the remote Colab session."""
    if not local_path.is_file():
        raise FileNotFoundError(f"Local upload file not found: {local_path}")
    res = _run_colab(["upload", "-s", session_name, str(local_path), remote_path], timeout=timeout)
    if res.returncode != 0:
        raise ColabCommandError(
            f"colab upload failed for {local_path} -> {remote_path}:\n{res.stderr or res.stdout}"
        )


def download_file(session_name: str, remote_path: str, local_path: Path, timeout: int = 600) -> Path:
    """Download a remote file from the Colab session to local_path."""
    local_path.parent.mkdir(parents=True, exist_ok=True)
    res = _run_colab(
        ["download", "-s", session_name, remote_path, str(local_path)],
        timeout=timeout,
    )
    if res.returncode != 0:
        raise ColabCommandError(
            f"colab download failed for {remote_path} -> {local_path}:\n{res.stderr or res.stdout}"
        )
    if not local_path.is_file() or local_path.stat().st_size == 0:
        raise ColabCommandError(f"Downloaded file missing or empty: {local_path}")
    return local_path


def exec_python_file(
    session_name: str,
    script_path: Path,
    timeout: int = 3600,
) -> subprocess.CompletedProcess[str]:
    """Execute a local Python script on the remote Colab session."""
    if not script_path.is_file():
        raise FileNotFoundError(f"Remote script not found: {script_path}")
    res = _run_colab(
        ["exec", "-s", session_name, "--timeout", str(timeout), "-f", str(script_path)],
        timeout=timeout,
    )
    if res.returncode != 0:
        raise ColabCommandError(
            f"colab exec failed ({script_path.name}, exit={res.returncode}):\n"
            f"STDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
        )
    return res


def stop_session(session_name: str) -> None:
    """Terminate a named Colab session."""
    res = _run_colab(["stop", "-s", session_name], timeout=60)
    if res.returncode != 0:
        detail = (res.stderr or res.stdout).strip()
        if "not found" not in detail.lower() and "no active" not in detail.lower():
            raise ColabCommandError(f"Failed to stop session '{session_name}': {detail}")


def stop_all_sessions() -> str:
    """Terminate all active Colab sessions on this account."""
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )
    res = _run_colab(["stop", "--all"], timeout=60)
    if res.returncode != 0:
        raise ColabCommandError(f"Failed to stop all sessions: {res.stderr or res.stdout}")
    return (res.stdout or res.stderr).strip()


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
