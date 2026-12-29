"""Non-blocking wrapper around Google Colab Public API and google-colab-cli with guaranteed GPU cleanup."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import keyring

from h3studio.config import get_colab_quota_project, is_colab_public_api_enabled

KEYRING_SERVICE_NAME = "google-colab-cli"
KEYRING_USERNAME = "oauth_token"
LEGACY_TOKEN_PATH = Path("~/.config/colab-cli/token.json").expanduser()
SESSIONS_STATE_PATH = Path("~/.config/colab-cli/sessions.json").expanduser()
COLAB_PUBLIC_API_BASE = "https://colaboratory.googleapis.com"
SINGLE_SHAPE_GPUS = frozenset({"G4", "H100", "L4"})
_LARGE_UPLOAD_CHUNK_BYTES = 32 * 1024 * 1024  # 32 MiB (~43 MiB base64 JSON, well under Colab Jupyter limit)
_LARGE_DOWNLOAD_CHUNK_BYTES = 32 * 1024 * 1024  # 32 MiB (~43 MiB base64 JSON, well under Colab Jupyter limit)

_RUNTIME_NAME_BY_ENDPOINT: dict[str, str] = {}


class ColabAuthRequiredError(RuntimeError):
    """Raised when no cached Colab OAuth token is found locally."""


class ColabCommandError(RuntimeError):
    """Raised when a colab CLI command fails."""


class _PublicApiError(RuntimeError):
    """Structured error from colaboratory.googleapis.com."""

    def __init__(
        self,
        message: str,
        *,
        status_code: Optional[int] = None,
        grpc_code: Optional[int] = None,
        service_unavailable_auth: bool = False,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.grpc_code = grpc_code
        self.service_unavailable_auth = service_unavailable_auth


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


_TRANSIENT_AUTH_MARKERS = (
    "SSLError",
    "SSLEOFError",
    "ProxyError",
    "ConnectionError",
    "RemoteDisconnected",
    "Connection aborted",
    "Read timed out",
)


def check_auth_nonblocking() -> dict[str, Any]:
    """Verify Colab CLI authentication safely without blocking an agent on browser OAuth."""
    if not has_cached_oauth_token():
        return {
            "authenticated": False,
            "reason": "no_cached_oauth_token",
            "sessions_raw": "",
        }
    max_attempts = 3
    last_reason = ""
    last_stdout = ""
    for attempt in range(1, max_attempts + 1):
        try:
            res = _run_colab(["sessions"], timeout=25)
        except subprocess.TimeoutExpired:
            last_reason = "sessions_check_timed_out"
            last_stdout = ""
            if attempt < max_attempts:
                time.sleep(2)
                continue
            return {
                "authenticated": False,
                "reason": last_reason,
                "sessions_raw": last_stdout,
            }
        if res.returncode == 0:
            return {
                "authenticated": True,
                "reason": "ok",
                "sessions_raw": res.stdout.strip(),
            }
        detail = (res.stderr or res.stdout).strip()
        last_reason = f"sessions_failed_{res.returncode}: {detail}"
        last_stdout = res.stdout
        if attempt < max_attempts and any(m in detail for m in _TRANSIENT_AUTH_MARKERS):
            time.sleep(2)
            continue
        break
    return {
        "authenticated": False,
        "reason": last_reason,
        "sessions_raw": last_stdout,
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


def _active_public_api_quota_project() -> Optional[str]:
    if not is_colab_public_api_enabled():
        return None
    return get_colab_quota_project()


def _get_public_api_session(quota_project: str) -> Any:
    """Return an AuthorizedSession pinned to ``quota_project`` for colaboratory.googleapis.com."""
    from colab_cli.common import state as colab_state
    from google.auth.transport.requests import AuthorizedSession

    base_session = colab_state.client.session
    if isinstance(base_session, AuthorizedSession):
        creds = base_session.credentials
        if hasattr(creds, "with_quota_project"):
            try:
                return AuthorizedSession(creds.with_quota_project(quota_project))
            except Exception:
                pass
    return base_session


def _public_api_request(
    method: str,
    path: str,
    quota_project: str,
    *,
    params: Optional[dict[str, str]] = None,
    json_body: Optional[dict[str, Any]] = None,
    timeout: float = 60.0,
    session: Optional[Any] = None,
) -> tuple[int, Any, str]:
    sess = session if session is not None else _get_public_api_session(quota_project)
    url = path if path.startswith("http") else f"{COLAB_PUBLIC_API_BASE}{path}"
    headers = {
        "Accept": "application/json",
        "X-Colab-Client-Agent": "colab-cli",
        "x-goog-user-project": quota_project,
    }
    resp = sess.request(
        method,
        url,
        headers=headers,
        params=params,
        json=json_body,
        timeout=timeout,
    )
    text = resp.text or ""
    data: Any = None
    if text:
        try:
            data = resp.json()
        except Exception:
            data = None
    return resp.status_code, data, text


def _extract_public_error_message(data: Any, text: str, status_code: int) -> str:
    if isinstance(data, dict):
        err = data.get("error")
        if isinstance(err, dict):
            msg = err.get("message") or err.get("status")
            if msg:
                return f"HTTP {status_code}: {msg}"
    snippet = text.strip()[:300]
    return f"HTTP {status_code}: {snippet}" if snippet else f"HTTP {status_code}"


def _parse_public_runtime(rt: dict[str, Any]) -> tuple[Any, str]:
    """Convert a Colab Public API Runtime JSON object to (ListedAssignment, runtime_name)."""
    from colab_cli.client import (
        Accelerator,
        AssignmentVariant,
        ListedAssignment,
        RuntimeProxyInfo,
        Shape,
    )

    runtime_name = str(rt.get("name") or "")
    spec = rt.get("runtimeSpec") or {}
    conn = rt.get("connectionInfo") or {}

    variant_str = str(spec.get("variant") or "")
    if variant_str == "VARIANT_GPU":
        mapped_variant = AssignmentVariant.GPU
    elif variant_str == "VARIANT_TPU":
        mapped_variant = AssignmentVariant.TPU
    else:
        mapped_variant = AssignmentVariant.DEFAULT

    shape_str = str(spec.get("shape") or "")
    mapped_shape = Shape.HIGH_RAM if shape_str == "SHAPE_HIGHMEM" else Shape.STANDARD

    acc_str = str(spec.get("accelerator") or "NONE")
    try:
        mapped_accelerator = Accelerator(acc_str)
    except ValueError:
        mapped_accelerator = Accelerator.NONE

    expires_in = 3600
    expire_time = conn.get("expireTime")
    if isinstance(expire_time, str) and expire_time:
        try:
            dt = datetime.fromisoformat(expire_time.replace("Z", "+00:00"))
            expires_in = max(0, int((dt - datetime.now(timezone.utc)).total_seconds()))
        except Exception:
            pass

    endpoint = str(conn.get("endpoint") or runtime_name.removeprefix("runtimes/"))
    if endpoint and runtime_name:
        _RUNTIME_NAME_BY_ENDPOINT[endpoint] = runtime_name

    assignment = ListedAssignment(
        accelerator=mapped_accelerator,
        endpoint=endpoint,
        variant=mapped_variant,
        machineShape=mapped_shape,
        runtimeProxyInfo=RuntimeProxyInfo(
            token=str(conn.get("token") or ""),
            tokenExpiresInSeconds=expires_in,
            url=str(conn.get("url") or ""),
        ),
    )
    return assignment, runtime_name


def _list_public_runtimes(
    quota_project: str, *, session: Optional[Any] = None
) -> list[tuple[Any, str]]:
    status, data, text = _public_api_request(
        "GET",
        "/v1beta/runtimes",
        quota_project,
        timeout=30.0,
        session=session,
    )
    if status != 200:
        raise _PublicApiError(
            _extract_public_error_message(data, text, status),
            status_code=status,
            service_unavailable_auth=status in (401, 403),
        )
    if not isinstance(data, dict):
        return []
    runtimes = data.get("runtimes") or []
    return [_parse_public_runtime(rt) for rt in runtimes if isinstance(rt, dict)]


def _delete_public_runtime(
    endpoint_or_name: str,
    quota_project: str,
    *,
    session: Optional[Any] = None,
) -> bool:
    """Terminate a runtime via DELETE /v1beta/{runtime_name}?allowMissing=true."""
    runtime_name: Optional[str] = None
    if endpoint_or_name.startswith("runtimes/"):
        runtime_name = endpoint_or_name
    elif endpoint_or_name.startswith("r-"):
        runtime_name = f"runtimes/{endpoint_or_name}"
    else:
        runtime_name = _RUNTIME_NAME_BY_ENDPOINT.get(endpoint_or_name)
        if not runtime_name:
            try:
                for assignment, rname in _list_public_runtimes(quota_project, session=session):
                    if assignment.endpoint == endpoint_or_name and rname:
                        runtime_name = rname
                        break
            except Exception:
                return False

    if not runtime_name:
        return False

    status, data, text = _public_api_request(
        "DELETE",
        f"/v1beta/{runtime_name}",
        quota_project,
        params={"allowMissing": "true"},
        timeout=60.0,
        session=session,
    )
    if status not in (200, 204, 404):
        raise _PublicApiError(
            _extract_public_error_message(data, text, status),
            status_code=status,
            service_unavailable_auth=status in (401, 403),
        )
    for ep, rn in list(_RUNTIME_NAME_BY_ENDPOINT.items()):
        if rn == runtime_name or ep == endpoint_or_name:
            _RUNTIME_NAME_BY_ENDPOINT.pop(ep, None)
    return True


def _fetch_server_assignments() -> list[Any]:
    """Query live server-side assignments via Tunnel API (canonical colab-cli endpoint) with Public API fallback."""
    tunnel_error: Optional[Exception] = None
    try:
        from colab_cli.common import state as colab_state

        colab_state._sessions = None
        assignments = list(colab_state.client.list_assignments())
        if assignments:
            return assignments
    except Exception as exc:
        tunnel_error = exc

    quota_project = _active_public_api_quota_project()
    if quota_project:
        try:
            return [a for a, _ in _list_public_runtimes(quota_project)]
        except Exception as exc:
            print(
                f"[colab_bridge] Note: Public API list_runtimes failed ({exc}).",
                file=sys.stderr,
                flush=True,
            )

    if tunnel_error is not None:
        raise tunnel_error
    return []


def _save_assignment_to_store(
    session_name: str,
    assignment: Any,
    *,
    store: Optional[Any] = None,
) -> str:
    """Persist a ListedAssignment into colab-cli's local StateStore, preserving kernel if same endpoint."""
    from colab_cli.common import state as colab_state
    from colab_cli.state import SessionState

    target_store = store if store is not None else colab_state.store
    existing_local = target_store.get(session_name)
    preserve_kernel = existing_local is not None and existing_local.endpoint == assignment.endpoint
    saved = SessionState(
        name=session_name,
        token=assignment.runtime_proxy_info.token,
        url=assignment.runtime_proxy_info.url,
        endpoint=assignment.endpoint,
        token_expires_at=assignment.runtime_proxy_info.expires_at(),
        variant=assignment.variant.name,
        accelerator=assignment.accelerator.value,
        machine_shape=assignment.machine_shape.name,
        kernel_id=existing_local.kernel_id if preserve_kernel else None,
        session_id=existing_local.session_id if preserve_kernel else None,
    )
    target_store.add(saved)
    return assignment.accelerator.value.upper()


def _provision_via_public_api(
    session_name: str,
    candidate_gpu: str,
    use_high_mem: bool,
    quota_project: str,
    *,
    poll_timeout_sec: float = 150.0,
    store: Optional[Any] = None,
    session: Optional[Any] = None,
) -> str:
    """Provision a Colab GPU runtime via official Public API async LRO (POST /v1beta/runtimes)."""
    runtime_id = f"r-{uuid.uuid4()}"
    request_id = str(uuid.uuid4())
    shape_value = "SHAPE_HIGHMEM" if use_high_mem else "SHAPE_STANDARD"

    status, op, text = _public_api_request(
        "POST",
        "/v1beta/runtimes",
        quota_project,
        params={"runtimeId": runtime_id, "requestId": request_id},
        json_body={
            "runtimeSpec": {
                "variant": "VARIANT_GPU",
                "accelerator": candidate_gpu,
                "shape": shape_value,
            }
        },
        timeout=60.0,
        session=session,
    )
    if status != 200 or not isinstance(op, dict):
        raise _PublicApiError(
            _extract_public_error_message(op, text, status),
            status_code=status,
            service_unavailable_auth=status in (401, 403),
        )

    deadline = time.monotonic() + poll_timeout_sec
    op_name = str(op.get("name") or "").lstrip("/")
    use_wait_endpoint = True
    poll_prefix = "/v1/"

    while not op.get("done"):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise _PublicApiError(
                f"Public API operation '{op_name}' timed out after {poll_timeout_sec:.0f}s",
                status_code=504,
            )
        if not op_name:
            raise _PublicApiError("Public API returned incomplete Operation without name", status_code=500)

        if use_wait_endpoint:
            wait_sec = max(5, min(30, int(remaining)))
            p_status, p_data, p_text = _public_api_request(
                "GET",
                f"/v1/{op_name}:wait",
                quota_project,
                params={"timeout": f"{wait_sec}s"},
                timeout=float(wait_sec + 15),
                session=session,
            )
            if p_status in (404, 405, 501):
                use_wait_endpoint = False
                continue
        else:
            time.sleep(min(3.0, max(0.5, remaining)))
            p_status, p_data, p_text = _public_api_request(
                "GET",
                f"{poll_prefix}{op_name}",
                quota_project,
                timeout=30.0,
                session=session,
            )
            if p_status == 404 and poll_prefix == "/v1/":
                poll_prefix = "/v1beta/"
                continue

        if p_status in (502, 503, 504):
            time.sleep(min(3.0, max(0.5, deadline - time.monotonic())))
            continue
        if p_status != 200 or not isinstance(p_data, dict):
            raise _PublicApiError(
                _extract_public_error_message(p_data, p_text, p_status),
                status_code=p_status,
                service_unavailable_auth=p_status in (401, 403),
            )
        op = p_data

    op_err = op.get("error")
    runtime_dict: Optional[dict[str, Any]] = None
    if isinstance(op_err, dict):
        grpc_code = op_err.get("code")
        err_msg = str(op_err.get("message") or op_err)
        if grpc_code == 6:  # ALREADY_EXISTS -> recover existing runtime
            g_status, g_data, g_text = _public_api_request(
                "GET",
                f"/v1beta/runtimes/{runtime_id}",
                quota_project,
                timeout=30.0,
                session=session,
            )
            if g_status == 200 and isinstance(g_data, dict):
                runtime_dict = g_data
            else:
                raise _PublicApiError(
                    _extract_public_error_message(g_data, g_text, g_status),
                    status_code=g_status,
                    grpc_code=grpc_code,
                )
        else:
            raise _PublicApiError(
                f"gRPC code {grpc_code}: {err_msg}",
                grpc_code=grpc_code if isinstance(grpc_code, int) else None,
                service_unavailable_auth=grpc_code == 7,
            )
    else:
        resp_obj = op.get("response")
        if isinstance(resp_obj, dict) and resp_obj.get("connectionInfo"):
            runtime_dict = resp_obj
        else:
            g_status, g_data, g_text = _public_api_request(
                "GET",
                f"/v1beta/runtimes/{runtime_id}",
                quota_project,
                timeout=30.0,
                session=session,
            )
            if g_status == 200 and isinstance(g_data, dict):
                runtime_dict = g_data
            else:
                raise _PublicApiError(
                    _extract_public_error_message(g_data, g_text, g_status),
                    status_code=g_status,
                )

    assignment, _runtime_name = _parse_public_runtime(runtime_dict)
    acc = _save_assignment_to_store(session_name, assignment, store=store)
    print(
        f"[colab_bridge] Provisioned Colab GPU via Public API '{assignment.endpoint}' "
        f"({acc}, {assignment.machine_shape.name.upper()}) as session '{session_name}'.",
        file=sys.stderr,
        flush=True,
    )
    return acc


def _adopt_matching_server_assignment(
    session_name: str,
    attempts: list[tuple[str, bool]],
    *,
    assignments: Optional[list[Any]] = None,
    store: Optional[Any] = None,
) -> Optional[str]:
    """Adopt an active server-side Colab runtime (including Web UI `[?]` sessions) matching attempts."""
    live_assignments = assignments if assignments is not None else _fetch_server_assignments()
    if not live_assignments:
        return None

    for want_gpu, want_high_mem in attempts:
        for a in live_assignments:
            acc = a.accelerator.value.upper()
            shape_name = a.machine_shape.name.upper()
            if acc != want_gpu:
                continue
            if want_high_mem and shape_name != "HIGH_RAM":
                continue

            saved_acc = _save_assignment_to_store(session_name, a, store=store)
            print(
                f"[colab_bridge] Adopted active Colab runtime '{a.endpoint}' "
                f"({saved_acc}, {shape_name}) as session '{session_name}'.",
                file=sys.stderr,
                flush=True,
            )
            return saved_acc

    return None


def ensure_session(
    session_name: str,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    fallback_gpus: tuple[str, ...] = ("H100", "A100"),
) -> str:
    """Ensure a named Colab GPU session exists via existing adoption, Public API LRO, or CLI tunnel fallback."""
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    candidates: list[str] = []
    for g in (gpu.upper(), *(fg.upper() for fg in fallback_gpus)):
        if g not in candidates:
            candidates.append(g)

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

    # For provisioning, if A100 High-RAM fails, also allow fallback to A100 Standard-RAM.
    provision_attempts = list(attempts)
    if ("A100", True) in provision_attempts and ("A100", False) not in provision_attempts:
        provision_attempts.append(("A100", False))

    errors: list[str] = []

    # 2. Preferred: Official Colab Public API async LRO (avoids legacy /tun/m/assign ~30s sync POST 503 cutoff).
    quota_project = _active_public_api_quota_project()
    fallback_to_tunnel = quota_project is None
    if quota_project:
        for candidate, use_high_mem in provision_attempts:
            print(
                f"[colab_bridge] Provisioning Colab GPU via Public API ({quota_project}): "
                f"{candidate} (high_mem={use_high_mem})...",
                file=sys.stderr,
                flush=True,
            )
            try:
                return _provision_via_public_api(
                    session_name, candidate, use_high_mem, quota_project
                )
            except _PublicApiError as exc:
                # Rescue any runtime that finished allocating on Google's backend behind a timeout/transient error.
                try:
                    rescued_gpu = _adopt_matching_server_assignment(
                        session_name, [(candidate, use_high_mem)]
                    )
                    if rescued_gpu:
                        return rescued_gpu
                except Exception:
                    pass

                print(
                    f"[colab_bridge] Public API {candidate} (high_mem={use_high_mem}) failed: {exc}",
                    file=sys.stderr,
                    flush=True,
                )
                errors.append(f"public_api {candidate} (high_mem={use_high_mem}): {exc}")
                if exc.service_unavailable_auth:
                    print(
                        "[colab_bridge] Public API unavailable for this quota project; falling back to legacy tunnel CLI.",
                        file=sys.stderr,
                        flush=True,
                    )
                    fallback_to_tunnel = True
                    break
            except Exception as exc:
                print(
                    f"[colab_bridge] Public API {candidate} (high_mem={use_high_mem}) error: {exc}",
                    file=sys.stderr,
                    flush=True,
                )
                errors.append(f"public_api {candidate} (high_mem={use_high_mem}): {exc}")

    if not fallback_to_tunnel:
        raise ColabCommandError(
            "Failed to provision any Colab GPU runtime via Public API:\n"
            + "\n".join(f"  - {e}" for e in errors)
        )

    # 3. Fallback: Legacy colab-cli tunnel API (`POST /tun/m/assign`) with post-503 reconciliation.
    assign_env = {
        "COLAB_CLI_ASSIGN_RETRIES": "2",
        "COLAB_CLI_RETRY_BACKOFF": "5",
        "COLAB_CLI_REQUEST_TIMEOUT": "60",
    }

    for candidate, use_high_mem in provision_attempts:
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
    "WAN_FATAL_ERROR",
    "WAN_COMFY_DEAD",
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


def _file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(4 * 1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _upload_single_file(
    session_name: str,
    local_path: Path,
    remote_path: str,
    timeout: int = 300,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> None:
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


def _upload_large_file_chunked(
    session_name: str,
    local_path: Path,
    remote_path: str,
    timeout: int = 300,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> None:
    local_size = local_path.stat().st_size
    local_sha = _file_sha256(local_path)
    remote_stage = f"/content/_cineforge_up_{uuid.uuid4().hex[:10]}"

    with tempfile.TemporaryDirectory(prefix="cineforge_upload_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        check_script = tmp_dir / "check_remote.py"
        check_script.write_text(
            "import hashlib\n"
            "from pathlib import Path\n"
            f"remote = Path({remote_path!r})\n"
            f"stage = Path({remote_stage!r})\n"
            f"want_size = {local_size}\n"
            f"want_sha = {local_sha!r}\n"
            "if remote.is_file() and remote.stat().st_size == want_size:\n"
            "    h = hashlib.sha256()\n"
            "    with remote.open('rb') as fh:\n"
            "        for chunk in iter(lambda: fh.read(4 * 1024 * 1024), b''):\n"
            "            h.update(chunk)\n"
            "    if h.hexdigest() == want_sha:\n"
            "        print('UPLOAD_MATCH=1', flush=True)\n"
            "        raise SystemExit(0)\n"
            "remote.parent.mkdir(parents=True, exist_ok=True)\n"
            "stage.mkdir(parents=True, exist_ok=True)\n"
            "print('UPLOAD_MATCH=0', flush=True)\n",
            encoding="utf-8",
        )
        check_res = exec_python_file(session_name, check_script, timeout=180)
        if "UPLOAD_MATCH=1" in check_res.stdout:
            print(
                f"[colab_bridge] Remote {remote_path} already matches {local_path.name} (sha256); skipping upload.",
                file=sys.stderr,
                flush=True,
            )
            return

        part_names: list[str] = []
        with local_path.open("rb") as src_fh:
            idx = 0
            while True:
                data = src_fh.read(_LARGE_UPLOAD_CHUNK_BYTES)
                if not data:
                    break
                part_name = f"part_{idx:04d}"
                part_local = tmp_dir / part_name
                part_local.write_bytes(data)
                try:
                    _upload_single_file(
                        session_name,
                        part_local,
                        f"{remote_stage}/{part_name}",
                        timeout=timeout,
                        max_retries=max_retries,
                        retry_delays=retry_delays,
                    )
                finally:
                    part_local.unlink(missing_ok=True)
                part_names.append(part_name)
                idx += 1

        assemble_script = tmp_dir / "assemble_remote.py"
        assemble_script.write_text(
            "import hashlib, os, shutil\n"
            "from pathlib import Path\n"
            f"remote = Path({remote_path!r})\n"
            f"stage = Path({remote_stage!r})\n"
            f"parts = {part_names!r}\n"
            f"want_sha = {local_sha!r}\n"
            "tmp_out = Path(str(remote) + '.part')\n"
            "h = hashlib.sha256()\n"
            "try:\n"
            "    with tmp_out.open('wb') as dst:\n"
            "        for name in parts:\n"
            "            with (stage / name).open('rb') as src:\n"
            "                for chunk in iter(lambda: src.read(4 * 1024 * 1024), b''):\n"
            "                    dst.write(chunk)\n"
            "                    h.update(chunk)\n"
            "    if h.hexdigest() != want_sha:\n"
            "        tmp_out.unlink(missing_ok=True)\n"
            "        raise RuntimeError(f'SHA-256 mismatch assembling {remote}: got {h.hexdigest()}, want {want_sha}')\n"
            "    os.replace(tmp_out, remote)\n"
            "finally:\n"
            "    shutil.rmtree(stage, ignore_errors=True)\n"
            "print('UPLOAD_ASSEMBLED=1', flush=True)\n",
            encoding="utf-8",
        )
        exec_python_file(session_name, assemble_script, timeout=300)


def upload_file(
    session_name: str,
    local_path: Path,
    remote_path: str,
    timeout: int = 300,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> None:
    """Upload a local file to the remote Colab session with chunking for large files and retries."""
    if not local_path.is_file():
        raise FileNotFoundError(f"Local upload file not found: {local_path}")

    if local_path.stat().st_size > _LARGE_UPLOAD_CHUNK_BYTES:
        _upload_large_file_chunked(
            session_name,
            local_path,
            remote_path,
            timeout=timeout,
            max_retries=max_retries,
            retry_delays=retry_delays,
        )
        return

    _upload_single_file(
        session_name,
        local_path,
        remote_path,
        timeout=timeout,
        max_retries=max_retries,
        retry_delays=retry_delays,
    )


def _download_single_file(
    session_name: str,
    remote_path: str,
    local_path: Path,
    timeout: int = 600,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> Path:
    """Download a single remote file (or chunk) with proxy-token refresh and retries."""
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


def _download_large_file_chunked(
    session_name: str,
    remote_path: str,
    local_path: Path,
    timeout: int = 600,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> Path:
    """Download a remote file using 32 MiB chunks and SHA-256 verification when larger than threshold."""
    local_path.parent.mkdir(parents=True, exist_ok=True)
    local_size = local_path.stat().st_size if local_path.is_file() else -1
    local_sha = _file_sha256(local_path) if local_size > _LARGE_DOWNLOAD_CHUNK_BYTES else ""
    remote_stage = f"/content/_cineforge_dl_{uuid.uuid4().hex[:10]}"

    with tempfile.TemporaryDirectory(prefix="cineforge_download_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        prep_script = tmp_dir / "prepare_download.py"
        prep_script.write_text(
            "import hashlib, json, shutil\n"
            "from pathlib import Path\n"
            f"remote = Path({remote_path!r})\n"
            f"stage = Path({remote_stage!r})\n"
            f"chunk_bytes = {_LARGE_DOWNLOAD_CHUNK_BYTES}\n"
            f"local_size = {local_size}\n"
            f"local_sha = {local_sha!r}\n"
            "if not remote.is_file():\n"
            "    raise FileNotFoundError(f'Remote file not found: {remote}')\n"
            "size = remote.stat().st_size\n"
            "if size <= chunk_bytes:\n"
            "    print('DL_INFO=' + json.dumps({'chunked': False, 'size': size}), flush=True)\n"
            "    raise SystemExit(0)\n"
            "h = hashlib.sha256()\n"
            "with remote.open('rb') as fh:\n"
            "    for blk in iter(lambda: fh.read(4 * 1024 * 1024), b''):\n"
            "        h.update(blk)\n"
            "sha = h.hexdigest()\n"
            "if local_sha and local_size == size and sha == local_sha:\n"
            "    print('DL_INFO=' + json.dumps({'match': True, 'size': size, 'sha256': sha}), flush=True)\n"
            "    raise SystemExit(0)\n"
            "shutil.rmtree(stage, ignore_errors=True)\n"
            "stage.mkdir(parents=True, exist_ok=True)\n"
            "parts = []\n"
            "with remote.open('rb') as src:\n"
            "    idx = 0\n"
            "    while True:\n"
            "        data = src.read(chunk_bytes)\n"
            "        if not data:\n"
            "            break\n"
            "        name = f'part_{idx:04d}'\n"
            "        (stage / name).write_bytes(data)\n"
            "        parts.append(name)\n"
            "        idx += 1\n"
            "print('DL_INFO=' + json.dumps({'chunked': True, 'size': size, 'sha256': sha, 'stage': str(stage), 'parts': parts}), flush=True)\n",
            encoding="utf-8",
        )
        prep_res = exec_python_file(session_name, prep_script, timeout=300)
        info: Optional[dict[str, Any]] = None
        for line in reversed(prep_res.stdout.splitlines()):
            if line.startswith("DL_INFO="):
                try:
                    info = json.loads(line.split("=", 1)[1].strip())
                    break
                except json.JSONDecodeError:
                    break
        if info is None:
            raise ColabCommandError(
                f"Chunked download preparation did not emit DL_INFO for {remote_path}.\n"
                f"STDOUT:\n{prep_res.stdout}\nSTDERR:\n{prep_res.stderr}"
            )

        if info.get("match"):
            print(
                f"[colab_bridge] Local {local_path.name} already matches remote (sha256); skipping download.",
                file=sys.stderr,
                flush=True,
            )
            return local_path

        if not info.get("chunked"):
            return _download_single_file(
                session_name,
                remote_path,
                local_path,
                timeout=timeout,
                max_retries=max_retries,
                retry_delays=retry_delays,
            )

        parts = list(info["parts"])
        want_sha = str(info["sha256"])
        stage = str(info["stage"])
        size_mb = int(info["size"]) / (1024 * 1024)
        print(
            f"[colab_bridge] Downloading {Path(remote_path).name} ({size_mb:.1f} MiB) in {len(parts)} chunk(s)...",
            file=sys.stderr,
            flush=True,
        )
        tmp_out = local_path.with_suffix(local_path.suffix + ".part")
        chunk_timeout = min(timeout, 180)
        try:
            h = hashlib.sha256()
            with tmp_out.open("wb") as dst:
                for idx, part_name in enumerate(parts, start=1):
                    part_local = tmp_dir / part_name
                    try:
                        _download_single_file(
                            session_name,
                            f"{stage}/{part_name}",
                            part_local,
                            timeout=chunk_timeout,
                            max_retries=max_retries,
                            retry_delays=retry_delays,
                        )
                        with part_local.open("rb") as src:
                            for blk in iter(lambda: src.read(4 * 1024 * 1024), b""):
                                dst.write(blk)
                                h.update(blk)
                    finally:
                        part_local.unlink(missing_ok=True)
                    print(
                        f"[colab_bridge]   chunk {idx}/{len(parts)} downloaded ({part_name})",
                        file=sys.stderr,
                        flush=True,
                    )
            got_sha = h.hexdigest()
            if got_sha != want_sha:
                tmp_out.unlink(missing_ok=True)
                raise ColabCommandError(
                    f"SHA-256 mismatch downloading {remote_path}: got {got_sha}, want {want_sha}"
                )
            os.replace(tmp_out, local_path)
            return local_path
        finally:
            if tmp_out.exists():
                tmp_out.unlink(missing_ok=True)
            cleanup_script = tmp_dir / "cleanup_download.py"
            cleanup_script.write_text(
                f"import shutil\nshutil.rmtree({stage!r}, ignore_errors=True)\n",
                encoding="utf-8",
            )
            try:
                exec_python_file(session_name, cleanup_script, timeout=60, max_retries=1)
            except Exception:
                pass


def download_file(
    session_name: str,
    remote_path: str,
    local_path: Path,
    timeout: int = 600,
    *,
    max_retries: int = 4,
    retry_delays: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0),
) -> Path:
    """Download a remote file from the Colab session to local_path with 32 MiB chunking and retries."""
    return _download_large_file_chunked(
        session_name,
        remote_path,
        local_path,
        timeout=timeout,
        max_retries=max_retries,
        retry_delays=retry_delays,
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
    """Terminate a named Colab session via Public API (preferred) or colab CLI."""
    quota_project = _active_public_api_quota_project()
    if quota_project:
        try:
            from colab_cli.common import state as colab_state

            local = colab_state.store.get(session_name)
            target = local.endpoint if local is not None else session_name
            if _delete_public_runtime(target, quota_project):
                if local is not None:
                    colab_state.store.remove(session_name)
                return
        except Exception as exc:
            print(
                f"[colab_bridge] Note: Public API delete for '{session_name}' failed ({exc}); falling back to CLI stop.",
                file=sys.stderr,
                flush=True,
            )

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

    quota_project = _active_public_api_quota_project()
    if quota_project:
        try:
            from colab_cli.common import state as colab_state

            live_public = _list_public_runtimes(quota_project)
            deleted_endpoints: set[str] = set()
            for assignment, runtime_name in live_public:
                if _delete_public_runtime(runtime_name or assignment.endpoint, quota_project):
                    deleted_endpoints.add(assignment.endpoint)
                    outputs.append(
                        f"Stopped runtime '{assignment.endpoint}' ({assignment.accelerator.value}) via Public API."
                    )
            for local_name, local_s in list(colab_state.store.list().items()):
                if local_s.endpoint in deleted_endpoints:
                    colab_state.store.remove(local_name)
            if not live_public:
                outputs.append("[colab] No active runtimes on Public API.")
        except Exception as exc:
            outputs.append(f"[colab_bridge warning] Public API stop_all fallback ({exc}).")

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
        if quota_project:
            try:
                if _delete_public_runtime(a.endpoint, quota_project):
                    outputs.append(f"Stopped remaining runtime '{a.endpoint}' ({a.accelerator.value}) via Public API.")
                    continue
            except Exception:
                pass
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
