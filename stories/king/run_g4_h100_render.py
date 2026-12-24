"""Strict G4/H100-only Colab launcher for 'The Coronation of Napoleon' MiniMax-H3 render.

Guarantees:
  - NEVER provisions or accepts A100, L4, or T4 GPUs (only G4 / RTX PRO 6000 / Blackwell or H100).
  - Verifies hardware immediately via remote `nvidia-smi` before running `cineforge render`.
  - Streams live logs to `stories/king/full_render.log` and keeps the warm GPU alive on success
    so @verifier can run rapid QC and trigger any targeted `--shots shot_0X` hot-GPU retakes.
  - Immediately terminates all Colab sessions if hardware verification fails or render crashes.
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from h3studio import colab_bridge

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
STORYBOARD = REPO_ROOT / "stories" / "king" / "storyboard.json"
LOG_PATH = REPO_ROOT / "stories" / "king" / "full_render.log"
SESSION_NAME = "h3-studio"
MAX_PROVISION_ATTEMPTS = 20
RETRY_SLEEP_SEC = 90
ALLOWED_TOKENS = ("RTX PRO 6000", "BLACKWELL", "G4", "H100")
FORBIDDEN_TOKENS = ("A100", "L4", "T4", "V100", "P100", "K80")


def _log(msg: str) -> None:
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    with LOG_PATH.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def _probe_remote_gpu() -> str:
    probe_code = (
        "import subprocess\n"
        "out = subprocess.check_output("
        "['nvidia-smi', '--query-gpu=name,memory.total', '--format=csv,noheader'], text=True).strip()\n"
        "print('NVIDIA_SMI:', out)\n"
    )
    with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8") as tf:
        tf.write(probe_code)
        probe_path = Path(tf.name)
    try:
        res = colab_bridge.exec_python_file(SESSION_NAME, probe_path, timeout=90, max_retries=3)
    finally:
        probe_path.unlink(missing_ok=True)
    if res.returncode != 0:
        raise RuntimeError(f"nvidia-smi probe failed (rc={res.returncode}):\n{res.stdout}\n{res.stderr}")
    for line in res.stdout.splitlines():
        if line.startswith("NVIDIA_SMI:"):
            return line.split("NVIDIA_SMI:", 1)[1].strip()
    return res.stdout.strip()


def _verify_allowed_gpu(gpu_info: str) -> str:
    upper = gpu_info.upper()
    if any(tok in upper for tok in FORBIDDEN_TOKENS) or not any(tok in upper for tok in ALLOWED_TOKENS):
        _log(f"FATAL: Disallowed GPU detected ('{gpu_info}')! Stopping ALL sessions immediately.")
        try:
            colab_bridge.stop_all_sessions()
        finally:
            raise RuntimeError(f"Aborted: disallowed GPU '{gpu_info}' (strict G4/H100 only).")
    if "H100" in upper:
        return "H100"
    return "G4"


def _provision_g4_or_h100() -> str:
    last_err: Exception | None = None
    for attempt in range(1, MAX_PROVISION_ATTEMPTS + 1):
        _log(f"Provision attempt {attempt}/{MAX_PROVISION_ATTEMPTS}: strictly G4 or H100 (high_mem=True)...")
        try:
            alloc = colab_bridge.ensure_session(
                SESSION_NAME,
                gpu="G4",
                high_mem=True,
                fallback_gpus=("H100",),
            )
            _log(f"ensure_session returned: '{alloc}'. Running nvidia-smi hardware check...")
            gpu_info = _probe_remote_gpu()
            chosen = _verify_allowed_gpu(gpu_info)
            _log(f"VERIFIED HARDWARE: {gpu_info} (tag={chosen}). Proceeding to render.")
            return chosen
        except RuntimeError as exc:
            if "disallowed GPU" in str(exc):
                raise
            last_err = exc
            _log(f"Attempt {attempt} failed: {exc}")
        except Exception as exc:
            last_err = exc
            _log(f"Attempt {attempt} failed: {exc}")
        if attempt < MAX_PROVISION_ATTEMPTS:
            _log(f"Sleeping {RETRY_SLEEP_SEC}s before retrying G4/H100...")
            time.sleep(RETRY_SLEEP_SEC)
    raise RuntimeError(f"Failed to acquire G4/H100 after {MAX_PROVISION_ATTEMPTS} attempts: {last_err}")


def main() -> int:
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    LOG_PATH.write_text("", encoding="utf-8")
    t0 = time.monotonic()
    gpu_tag = ""
    try:
        gpu_tag = _provision_g4_or_h100()
        cmd = [
            "caffeinate", "-i",
            "uv", "run", "cineforge", "render",
            str(STORYBOARD),
            "--gpu", gpu_tag,
            "--keep-alive",
            "--session", SESSION_NAME,
        ]
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        _log("Launching: " + " ".join(cmd))
        with LOG_PATH.open("a", encoding="utf-8") as log_fh:
            proc = subprocess.Popen(
                cmd,
                cwd=str(REPO_ROOT),
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
            )
            assert proc.stdout is not None
            for line in proc.stdout:
                sys.stdout.write(line)
                sys.stdout.flush()
                log_fh.write(line)
                log_fh.flush()
            rc = proc.wait()
        if rc != 0:
            raise RuntimeError(f"cineforge render exited with code {rc}")
        elapsed = time.monotonic() - t0
        _log(f"SUCCESS on {gpu_tag} in {elapsed/60.0:.2f} min! GPU kept warm (--keep-alive) for @verifier QC.")
        return 0
    except BaseException as exc:
        _log(f"ERROR/INTERRUPT ({type(exc).__name__}: {exc}). Emergency stop_all_sessions()...")
        try:
            out = colab_bridge.stop_all_sessions()
            _log(f"stop_all_sessions() result: {out.strip()}")
        except Exception as stop_exc:
            _log(f"WARNING: stop_all_sessions() raised: {stop_exc}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
