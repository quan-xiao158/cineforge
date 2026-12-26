"""Native ComfyUI Wan2.1 VACE 14B head-inpaint face-swap pipeline with custom character LoRA."""

from __future__ import annotations

import json
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from pydantic import BaseModel, Field, field_validator
from rich.console import Console

from h3studio.character_swap import (
    build_swap_review_artifacts,
    mux_original_audio,
    normalize_character_image,
    normalize_voice_reference,
    prepare_source_video,
)
from h3studio.wan_remote_payloads import generate_wan_voice_swap_script
from h3studio.colab_bridge import (
    ColabAuthRequiredError,
    ColabCommandError,
    ColabSessionGuard,
    check_auth_nonblocking,
    download_file,
    exec_python_file,
    upload_file,
)
from h3studio.comfy_graph import _save_video_inputs
from h3studio.media import probe_media
from h3studio.wan_animate import (
    DEFAULT_WAN_NEGATIVE_PROMPT,
    align_wan_length,
    resolve_wan_dimensions,
)

console = Console()

WAN_VACE_WEIGHTS: dict[str, dict[str, str]] = {
    "unet": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/diffusion_models/wan2.1_vace_14B_fp16.safetensors",
        "comfy_path": "diffusion_models/wan2.1_vace_14B_fp16.safetensors",
    },
    "clip": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        "comfy_path": "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    },
    "vae": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/vae/wan_2.1_vae.safetensors",
        "comfy_path": "vae/wan_2.1_vae.safetensors",
    },
}


def _basename(path_str: str) -> str:
    return path_str.rsplit("/", 1)[-1]


def _parse_lora_hf_spec(spec: str) -> dict[str, str]:
    raw = spec.strip()
    if ":" in raw:
        repo_id, filename = raw.split(":", 1)
    else:
        parts = raw.split("/", 2)
        if len(parts) != 3:
            raise ValueError(
                f"Invalid lora_hf spec {spec!r}; expected 'owner/repo/file.safetensors' or 'owner/repo:file.safetensors'."
            )
        repo_id = f"{parts[0]}/{parts[1]}"
        filename = parts[2]
    repo_id = repo_id.strip().strip("/")
    filename = filename.strip().lstrip("/")
    if repo_id.count("/") != 1 or not all(repo_id.split("/")) or not filename:
        raise ValueError(
            f"Invalid lora_hf spec {spec!r}; expected 'owner/repo/file.safetensors' or 'owner/repo:file.safetensors'."
        )
    return {"repo_id": repo_id, "filename": filename}


class WanVaceFaceSwapConfig(BaseModel):
    """Configuration for native ComfyUI Wan2.1 VACE 14B head-inpaint face replacement."""

    job_id: str
    video: str
    lora_path: str
    lora_hf: Optional[str] = None
    face_ref: str
    trigger_word: str = "gugugaga_face"
    prompt: str = ""
    negative_prompt: str = DEFAULT_WAN_NEGATIVE_PROMPT
    max_side: int = Field(default=1024, ge=256, le=1280)
    width: Optional[int] = None
    height: Optional[int] = None
    fps: int = Field(default=16, ge=8, le=30)
    start_sec: float = Field(default=0.0, ge=0.0)
    duration_sec: Optional[float] = Field(default=None, gt=0.0)
    chunk_frames: int = Field(default=81, ge=17, le=121)
    overlap_frames: int = Field(default=9, ge=1, le=25)
    steps: int = Field(default=25, ge=4, le=50)
    cfg: float = Field(default=4.5, ge=1.0, le=12.0)
    shift: float = Field(default=8.0, ge=1.0, le=16.0)
    vace_strength: float = Field(default=1.0, ge=0.1, le=2.0)
    lora_strength: float = Field(default=0.9, ge=0.0, le=2.0)
    seed: int = 42
    target_point: Optional[tuple[float, float]] = None
    head_expand_w: float = Field(default=1.45, ge=1.0, le=2.5)
    head_expand_h: float = Field(default=1.55, ge=1.0, le=2.5)
    feather_px: int = Field(default=10, ge=0, le=40)
    keep_audio: bool = True
    voice_ref: Optional[str] = None
    voice_keep_bg: bool = True
    voice_steps: int = Field(default=25, ge=5, le=100)
    voice_cfg_rate: float = Field(default=0.7, ge=0.0, le=2.0)
    voice_pitch_shift: int = Field(default=0, ge=-12, le=12)
    voice_f0_condition: bool = False
    side_by_side: bool = True

    @field_validator("job_id")
    @classmethod
    def _sanitize_job_id(cls, v: str) -> str:
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", v.strip()).strip("_-")
        if not slug:
            raise ValueError(f"Invalid job_id: {v!r}")
        return slug

    @field_validator("lora_hf")
    @classmethod
    def _validate_lora_hf(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        _parse_lora_hf_spec(cleaned)
        return cleaned

    def effective_prompt(self) -> str:
        if self.prompt.strip():
            return self.prompt.strip()
        return (
            f"{self.trigger_word}, candid 35mm film portrait, natural lighting integration, "
            "realistic toddler skin texture and subtle film grain, expressive eyes and natural lip motion"
        )


def build_wan_vace_chunk_prompt(
    cfg: WanVaceFaceSwapConfig,
    *,
    remote_ctrl_video: str,
    remote_mask_video: str,
    remote_ref_image: str,
    remote_lora_name: str,
    width: int,
    height: int,
    length: int,
    chunk_seed: int,
    filename_prefix: str,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Build the 19-node native ComfyUI Wan2.1 VACE 14B inpaint graph for one 4k+1 chunk."""
    aligned_len = align_wan_length(length, minimum=5)
    return {
        "1": {
            "class_type": "UNETLoader",
            "inputs": {
                "unet_name": _basename(WAN_VACE_WEIGHTS["unet"]["comfy_path"]),
                "weight_dtype": "default",
            },
        },
        "2": {
            "class_type": "LoraLoaderModelOnly",
            "inputs": {
                "model": ["1", 0],
                "lora_name": remote_lora_name,
                "strength_model": float(cfg.lora_strength),
            },
        },
        "3": {
            "class_type": "ModelSamplingSD3",
            "inputs": {
                "model": ["2", 0],
                "shift": float(cfg.shift),
            },
        },
        "4": {
            "class_type": "CLIPLoader",
            "inputs": {
                "clip_name": _basename(WAN_VACE_WEIGHTS["clip"]["comfy_path"]),
                "type": "wan",
                "device": "default",
            },
        },
        "5": {
            "class_type": "VAELoader",
            "inputs": {
                "vae_name": _basename(WAN_VACE_WEIGHTS["vae"]["comfy_path"]),
            },
        },
        "6": {
            "class_type": "CLIPTextEncode",
            "inputs": {
                "clip": ["4", 0],
                "text": cfg.effective_prompt(),
            },
        },
        "7": {
            "class_type": "CLIPTextEncode",
            "inputs": {
                "clip": ["4", 0],
                "text": cfg.negative_prompt,
            },
        },
        "8": {
            "class_type": "LoadVideo",
            "inputs": {"file": remote_ctrl_video},
        },
        "9": {
            "class_type": "GetVideoComponents",
            "inputs": {"video": ["8", 0]},
        },
        "10": {
            "class_type": "LoadVideo",
            "inputs": {"file": remote_mask_video},
        },
        "11": {
            "class_type": "GetVideoComponents",
            "inputs": {"video": ["10", 0]},
        },
        "12": {
            "class_type": "ImageToMask",
            "inputs": {
                "image": ["11", 0],
                "channel": "red",
            },
        },
        "13": {
            "class_type": "LoadImage",
            "inputs": {"image": remote_ref_image},
        },
        "14": {
            "class_type": "WanVaceToVideo",
            "inputs": {
                "positive": ["6", 0],
                "negative": ["7", 0],
                "vae": ["5", 0],
                "width": int(width),
                "height": int(height),
                "length": int(aligned_len),
                "batch_size": 1,
                "strength": float(cfg.vace_strength),
                "control_video": ["9", 0],
                "control_masks": ["12", 0],
                "reference_image": ["13", 0],
            },
        },
        "15": {
            "class_type": "KSampler",
            "inputs": {
                "model": ["3", 0],
                "positive": ["14", 0],
                "negative": ["14", 1],
                "latent_image": ["14", 2],
                "seed": int(chunk_seed),
                "steps": int(cfg.steps),
                "cfg": float(cfg.cfg),
                "sampler_name": "uni_pc",
                "scheduler": "simple",
                "denoise": 1.0,
            },
        },
        "16": {
            "class_type": "TrimVideoLatent",
            "inputs": {
                "samples": ["15", 0],
                "trim_amount": ["14", 3],
            },
        },
        "17": {
            "class_type": "VAEDecode",
            "inputs": {
                "samples": ["16", 0],
                "vae": ["5", 0],
            },
        },
        "18": {
            "class_type": "CreateVideo",
            "inputs": {
                "images": ["17", 0],
                "fps": float(cfg.fps),
            },
        },
        "19": {
            "class_type": "SaveVideo",
            "inputs": _save_video_inputs(
                ["18", 0],
                filename_prefix=filename_prefix,
                object_info=object_info,
            ),
        },
    }


_BOOTSTRAP_TEMPLATE = '''"""Remote Colab native ComfyUI Wan2.1 VACE 14B bootstrap script generated by cineforge."""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

CFG = json.loads(__PAYLOAD_JSON__)
COMFY_DIR = Path("/content/ComfyUI")
LOG_FILE = Path("/content/comfyui_vace.log")
STAMP_FILE = COMFY_DIR / ".cineforge_vace_deps_ok"


def run(cmd, cwd=None, check=True, env=None, capture=False):
    merged = os.environ.copy()
    if env:
        merged.update(env)
    if check and not capture:
        res = subprocess.run(
            cmd,
            cwd=str(cwd) if cwd else None,
            check=False,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            env=merged,
        )
        if res.returncode != 0:
            tail = "\\n".join((res.stdout or "").splitlines()[-60:])
            print(f"[cmd FAILED rc={res.returncode}] {' '.join(map(str, cmd))}\\n{tail}", flush=True)
            raise subprocess.CalledProcessError(res.returncode, cmd, output=res.stdout)
        return res
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        check=check,
        text=True,
        capture_output=capture,
        env=merged,
    )


def get_gpu_info():
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is not available on this Colab runtime.")
    props = torch.cuda.get_device_properties(0)
    return torch.cuda.get_device_name(0), round(props.total_memory / (1024 ** 3), 1)


def _link_or_copy(src: Path, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() or dest.is_symlink():
        dest.unlink()
    try:
        os.symlink(str(src.resolve()), str(dest))
    except OSError:
        shutil.copy2(src, dest)


def ensure_comfy_and_deps():
    if not COMFY_DIR.exists():
        run(["git", "clone", "--depth", "1", "https://github.com/comfyanonymous/ComfyUI.git", str(COMFY_DIR)])
    for sub in ("input", "output", "models/diffusion_models", "models/text_encoders", "models/vae", "models/loras"):
        (COMFY_DIR / sub).mkdir(parents=True, exist_ok=True)
    if STAMP_FILE.is_file():
        print("[setup] ComfyUI VACE deps already installed.", flush=True)
        return
    uv_bin = shutil.which("uv")
    extra_pkgs = [
        "insightface", "onnxruntime-gpu", "opencv-python-headless",
        "huggingface_hub", "hf_transfer", "pillow",
    ]
    if uv_bin:
        run([uv_bin, "pip", "install", "--system", "-q", "-r", str(COMFY_DIR / "requirements.txt")])
        run([uv_bin, "pip", "install", "--system", "-q", *extra_pkgs])
    else:
        run([sys.executable, "-m", "pip", "install", "--prefer-binary", "-q", "-r", str(COMFY_DIR / "requirements.txt")])
        run([sys.executable, "-m", "pip", "install", "--prefer-binary", "-q", *extra_pkgs])
    STAMP_FILE.write_text("ok\\n", encoding="utf-8")


def download_weights():
    from huggingface_hub import hf_hub_download
    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    pending = []
    for key, spec in CFG["weights"].items():
        dest = COMFY_DIR / "models" / spec["comfy_path"]
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.is_file() and dest.stat().st_size > 0:
            continue
        lora_vae = Path("/content/wan_lora_models") / dest.name
        if key == "vae" and lora_vae.is_file() and lora_vae.stat().st_size > 0:
            _link_or_copy(lora_vae, dest)
            print(f"[reuse] {lora_vae} -> {dest}", flush=True)
            continue
        pending.append((key, spec, dest))

    if not pending:
        return

    def _fetch(item):
        key, spec, dest = item
        print(f"[download] {spec['repo_id']}/{spec['filename']} -> {dest}", flush=True)
        dl = hf_hub_download(
            repo_id=spec["repo_id"],
            filename=spec["filename"],
            local_dir=str(Path("/content/vace_hf") / key),
        )
        _link_or_copy(Path(dl), dest)

    with ThreadPoolExecutor(max_workers=max(1, len(pending))) as pool:
        list(pool.map(_fetch, pending))


def ensure_cached_lora():
    lora_name = CFG.get("lora_name")
    if not lora_name:
        return False
    dest = COMFY_DIR / "models" / "loras" / lora_name
    if dest.is_file() and dest.stat().st_size > 0:
        print(f"[lora] already cached at {dest}", flush=True)
        return True
    for cand in (
        Path("/content/drive/MyDrive/cineforge/loras") / lora_name,
        Path("/content/drive/MyDrive") / lora_name,
    ):
        if cand.is_file() and cand.stat().st_size > 0:
            _link_or_copy(cand, dest)
            print(f"[lora] linked from Google Drive: {cand} -> {dest}", flush=True)
            return True
    lora_hf = CFG.get("lora_hf")
    if lora_hf:
        from huggingface_hub import hf_hub_download
        os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
        print(f"[lora] downloading from HuggingFace: {lora_hf['repo_id']}/{lora_hf['filename']}", flush=True)
        dl = hf_hub_download(
            repo_id=lora_hf["repo_id"],
            filename=lora_hf["filename"],
            local_dir="/content/vace_hf/lora",
        )
        _link_or_copy(Path(dl), dest)
        return True
    return False


def fetch_json(url, timeout=10):
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def ensure_comfy_server():
    try:
        fetch_json("http://127.0.0.1:8188/system_stats", timeout=3)
    except Exception:
        log_fh = open(LOG_FILE, "w", encoding="utf-8")
        subprocess.Popen(
            [sys.executable, "main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch"],
            cwd=str(COMFY_DIR),
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        deadline = time.time() + 180
        ready = False
        while time.time() < deadline:
            try:
                fetch_json("http://127.0.0.1:8188/system_stats", timeout=3)
                ready = True
                break
            except Exception:
                time.sleep(2)
        if not ready:
            tail = LOG_FILE.read_text(encoding="utf-8", errors="replace")[-2000:] if LOG_FILE.is_file() else ""
            raise RuntimeError(f"ComfyUI server failed to start on 8188:\\n{tail}")

    obj_info = fetch_json("http://127.0.0.1:8188/object_info", timeout=30)
    required = ("WanVaceToVideo", "TrimVideoLatent", "LoraLoaderModelOnly", "SaveVideo")
    missing = [node for node in required if node not in obj_info]
    if missing:
        raise RuntimeError(f"Missing required native ComfyUI nodes: {missing}")
    return {"SaveVideo": obj_info.get("SaveVideo", {})}


def main():
    gpu_name, vram_gb = get_gpu_info()
    ensure_comfy_and_deps()
    download_weights()
    lora_ready = ensure_cached_lora()
    save_video_info = ensure_comfy_server()
    state = {
        "gpu": gpu_name,
        "vram_gb": vram_gb,
        "lora_ready": bool(lora_ready),
        "save_video_info": save_video_info,
    }
    print("VACE_BOOTSTRAP_STATE=" + json.dumps(state), flush=True)


if __name__ == "__main__":
    main()
'''


_RUNNER_TEMPLATE = '''"""Remote Colab idempotent Wan2.1 VACE 14B head-inpaint runner generated by cineforge."""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

CFG = json.loads(__PAYLOAD_JSON__)
WORK_DIR = Path(CFG["work_dir"])
WORKER_PY = WORK_DIR / "worker.py"
LOG_PATH = WORK_DIR / "worker.log"
STATE_PATH = WORK_DIR / "worker_state.json"
RESULT_PATH = WORK_DIR / "worker_result.json"
COMFY_LOG_PATH = Path("/content/comfyui_vace.log")
_ANSI_RE = re.compile(r"\\x1b\\[[0-9;]*[A-Za-z]")

WORKER_CODE = __WORKER_CODE__


def pid_alive(pid):
    pid = int(pid)
    try:
        wpid, _ = os.waitpid(pid, os.WNOHANG)
        if wpid == pid:
            return False
    except ChildProcessError:
        pass
    stat_path = Path(f"/proc/{pid}/stat")
    if stat_path.is_file():
        try:
            stat_text = stat_path.read_text(encoding="utf-8", errors="replace")
            rparen = stat_text.rfind(")")
            if rparen != -1 and stat_text[rparen + 1 :].strip().split(" ", 1)[0] == "Z":
                return False
        except OSError:
            pass
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def tail_lines(path, n=30):
    if not path.is_file():
        return []
    return [ln for ln in path.read_text(encoding="utf-8", errors="replace").splitlines() if ln.strip()][-n:]


def latest_comfy_progress(path):
    if not path.is_file():
        return ""
    try:
        size = path.stat().st_size
        with path.open("rb") as fh:
            if size > 8192:
                fh.seek(size - 8192)
            raw = fh.read().decode("utf-8", errors="replace")
    except OSError:
        return ""
    parts = [_ANSI_RE.sub("", s).strip() for s in re.split(r"[\\r\\n]+", raw)]
    parts = [s for s in parts if s]
    if not parts:
        return ""
    for line in reversed(parts):
        if "%|" in line or "it/s" in line or "s/it" in line:
            return line[-160:]
    return parts[-1][-160:]


def launch_if_needed():
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    if STATE_PATH.is_file():
        st = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        if st.get("attempt_id") == CFG["attempt_id"]:
            return st
    if RESULT_PATH.is_file():
        RESULT_PATH.unlink()
    cfg_path = WORK_DIR / "cfg.json"
    cfg_path.write_text(json.dumps(CFG, indent=2), encoding="utf-8")
    WORKER_PY.write_text(WORKER_CODE.replace("__CFG_JSON__", str(cfg_path)), encoding="utf-8")
    log_fh = open(LOG_PATH, "w", encoding="utf-8")
    proc = subprocess.Popen(
        [sys.executable, "-u", str(WORKER_PY)],
        stdout=log_fh,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    st = {"attempt_id": CFG["attempt_id"], "pid": proc.pid, "started_at": time.time()}
    STATE_PATH.write_text(json.dumps(st, indent=2), encoding="utf-8")
    return st


def main():
    st = launch_if_needed()
    pid = int(st["pid"])
    started_at = float(st["started_at"])
    deadline = time.time() + int(CFG["poll_window_sec"])

    while time.time() < deadline:
        if RESULT_PATH.is_file() or not pid_alive(pid):
            break
        time.sleep(5)

    if RESULT_PATH.is_file():
        print("VACE_SWAP_DONE=" + json.dumps(json.loads(RESULT_PATH.read_text(encoding="utf-8"))), flush=True)
        return

    if pid_alive(pid):
        lines = tail_lines(LOG_PATH, n=10)
        print("VACE_SWAP_RUNNING=" + json.dumps({
            "pid": pid,
            "last_line": lines[-1][-240:] if lines else "",
            "comfy_progress": latest_comfy_progress(COMFY_LOG_PATH),
            "elapsed_s": round(time.time() - started_at, 1),
        }), flush=True)
        return

    print("VACE_SWAP_FAILED=" + "\\n".join(tail_lines(LOG_PATH, n=40)), flush=True)
    raise SystemExit(1)


if __name__ == "__main__":
    main()
'''


_WORKER_SOURCE = '''import copy
import json
import subprocess
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np

CFG = json.loads(Path("__CFG_JSON__").read_text(encoding="utf-8"))
COMFY_DIR = Path("/content/ComfyUI")
INPUT_DIR = COMFY_DIR / "input"
OUTPUT_DIR = Path("/content/vace_outputs")
WORK_DIR = Path(CFG["work_dir"])
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
WORK_DIR.mkdir(parents=True, exist_ok=True)


def align_4k1(n):
    n = max(5, int(n))
    rem = (n - 1) % 4
    return n if rem == 0 else n + (4 - rem)


def read_video_rgb(path, width, height):
    cmd = [
        "ffmpeg", "-v", "error", "-i", str(path),
        "-vf", f"scale={width}:{height}",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    res = subprocess.run(cmd, capture_output=True, check=True)
    fb = width * height * 3
    n = len(res.stdout) // fb
    if n == 0:
        raise RuntimeError(f"Decoded 0 frames from {path}")
    return np.frombuffer(res.stdout[: n * fb], dtype=np.uint8).reshape(n, height, width, 3).copy()


def write_video_rgb(frames_rgb, out_path, fps, crf=16):
    h, w = frames_rgb.shape[1], frames_rgb.shape[2]
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{w}x{h}", "-pix_fmt", "rgb24", "-r", str(fps),
        "-i", "-",
        "-c:v", "libx264", "-crf", str(crf), "-preset", "fast",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out_path),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    proc.stdin.write(np.ascontiguousarray(frames_rgb).tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError(f"ffmpeg encode failed for {out_path}")


def track_head_boxes(frames_rgb, width, height):
    from insightface.app import FaceAnalysis
    app = FaceAnalysis(name="buffalo_l", providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
    app.prepare(ctx_id=0, det_size=(640, 640))

    target_pt = CFG["target_point"]
    anchor = (target_pt[0] * width, target_pt[1] * height) if target_pt else None
    jump_limit = max(width, height) * 0.25
    prev_center = None
    boxes = [None] * len(frames_rgb)
    detected = 0

    for i, rgb in enumerate(frames_rgb):
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        faces = app.get(bgr)
        if not faces:
            continue
        chosen = None
        if prev_center is None:
            if anchor is not None:
                chosen = min(
                    faces,
                    key=lambda f: ((f.bbox[0] + f.bbox[2]) * 0.5 - anchor[0]) ** 2
                    + ((f.bbox[1] + f.bbox[3]) * 0.5 - anchor[1]) ** 2,
                )
            else:
                chosen = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
        else:
            scored = []
            for f in faces:
                cx = (f.bbox[0] + f.bbox[2]) * 0.5
                cy = (f.bbox[1] + f.bbox[3]) * 0.5
                dist = ((cx - prev_center[0]) ** 2 + (cy - prev_center[1]) ** 2) ** 0.5
                if dist <= jump_limit:
                    scored.append((dist, f))
            if scored:
                chosen = min(scored, key=lambda x: x[0])[1]

        if chosen is not None:
            x1, y1, x2, y2 = [float(v) for v in chosen.bbox[:4]]
            cx, cy = (x1 + x2) * 0.5, (y1 + y2) * 0.5
            bw, bh = max(24.0, x2 - x1), max(24.0, y2 - y1)
            boxes[i] = np.array([cx, cy, bw, bh], dtype=np.float32)
            prev_center = (cx, cy)
            detected += 1

    if detected == 0:
        raise RuntimeError("InsightFace detected 0 target faces across the entire source clip.")

    valid = [i for i, b in enumerate(boxes) if b is not None]
    for i in range(valid[0]):
        boxes[i] = boxes[valid[0]].copy()
    for i in range(valid[-1] + 1, len(boxes)):
        boxes[i] = boxes[valid[-1]].copy()
    for a, b in zip(valid[:-1], valid[1:]):
        for i in range(a + 1, b):
            t = (i - a) / float(b - a)
            boxes[i] = boxes[a] * (1.0 - t) + boxes[b] * t

    smoothed = [boxes[0].copy()]
    alpha = 0.35
    for i in range(1, len(boxes)):
        smoothed.append(alpha * boxes[i] + (1.0 - alpha) * smoothed[-1])
    return smoothed, detected


def build_head_masks(boxes, width, height):
    ew = float(CFG["head_expand_w"])
    eh = float(CFG["head_expand_h"])
    feather = int(CFG["feather_px"])
    masks_bin = np.zeros((len(boxes), height, width), dtype=np.uint8)
    masks_soft = np.zeros((len(boxes), height, width), dtype=np.float32)
    ksize = max(3, feather * 2 + 1) if feather > 0 else 0

    for i, (cx, cy, bw, bh) in enumerate(boxes):
        rx = max(12, int(round(bw * ew * 0.5)))
        ry = max(14, int(round(bh * eh * 0.5)))
        cy_adj = int(round(cy - bh * 0.05))
        cx_i = int(round(cx))
        m = np.zeros((height, width), dtype=np.uint8)
        cv2.ellipse(m, (cx_i, cy_adj), (rx, ry), 0, 0, 360, 255, -1)
        masks_bin[i] = m
        if ksize > 0:
            soft = cv2.GaussianBlur(m.astype(np.float32) / 255.0, (ksize, ksize), feather * 0.5)
        else:
            soft = m.astype(np.float32) / 255.0
        masks_soft[i] = np.clip(soft, 0.0, 1.0)
    return masks_bin, masks_soft


def save_mask_preview(frames_rgb, masks_bin, out_path):
    n = len(frames_rgb)
    idxs = sorted(set(int(round(i * (n - 1) / max(1, min(5, n - 1)))) for i in range(min(6, n))))
    tiles = []
    th = int(round(320 * frames_rgb.shape[1] / frames_rgb.shape[2]))
    for fi in idxs:
        over = frames_rgb[fi].astype(np.float32).copy()
        m = masks_bin[fi] > 127
        if m.any():
            over[m] = over[m] * 0.55 + np.array([40.0, 230.0, 80.0], dtype=np.float32) * 0.45
        tile = cv2.resize(np.clip(over, 0, 255).astype(np.uint8), (320, th))
        cv2.putText(tile, f"F{fi:03d} ({m.mean()*100:.1f}%)", (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (100, 255, 130), 2)
        tiles.append(tile)
    sheet = np.concatenate(tiles, axis=1)
    cv2.imwrite(str(out_path), cv2.cvtColor(sheet, cv2.COLOR_RGB2BGR))


def submit_and_wait(prompt_graph):
    data = json.dumps({"prompt": prompt_graph}).encode("utf-8")
    req = urllib.request.Request("http://127.0.0.1:8188/prompt", data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        pid = json.loads(resp.read().decode("utf-8"))["prompt_id"]
    print(f"[comfy] queued prompt_id={pid}", flush=True)
    deadline = time.time() + 1800
    while time.time() < deadline:
        with urllib.request.urlopen(f"http://127.0.0.1:8188/history/{pid}", timeout=20) as resp:
            hist = json.loads(resp.read().decode("utf-8"))
        if pid in hist:
            entry = hist[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI execution error: {json.dumps(status)[:1200]}")
            for out_val in (entry.get("outputs") or {}).values():
                for key in ("images", "videos", "gifs"):
                    items = out_val.get(key) or []
                    if items:
                        item = items[0]
                        sub = item.get("subfolder", "")
                        fn = item["filename"]
                        cand = COMFY_DIR / "output" / sub / fn if sub else COMFY_DIR / "output" / fn
                        if cand.is_file():
                            return cand
            raise RuntimeError(f"Prompt {pid} completed with no output video: {json.dumps(entry.get('outputs'))[:800]}")
        time.sleep(3)
    raise TimeoutError(f"Prompt {pid} timed out waiting for ComfyUI completion.")


def main():
    t0 = time.time()
    src_path = INPUT_DIR / CFG["remote_video_name"]
    width, height, fps = int(CFG["width"]), int(CFG["height"]), int(CFG["fps"])
    frames_rgb = read_video_rgb(src_path, width, height)
    n_total = len(frames_rgb)
    print(f"[vace] loaded {n_total} frames ({width}x{height} @ {fps}fps)", flush=True)

    boxes, detected = track_head_boxes(frames_rgb, width, height)
    print(f"[vace] InsightFace tracked target in {detected}/{n_total} frames", flush=True)
    masks_bin, masks_soft = build_head_masks(boxes, width, height)
    mask_preview = OUTPUT_DIR / f"{CFG['job_id']}_head_mask_preview.png"
    save_mask_preview(frames_rgb, masks_bin, mask_preview)

    chunk_len = int(CFG["chunk_frames"])
    overlap = int(CFG["overlap_frames"])
    step = max(1, chunk_len - overlap)
    starts = []
    pos = 0
    while pos < n_total:
        starts.append(pos)
        if pos + chunk_len >= n_total:
            break
        pos += step

    stitched = frames_rgb.copy()
    for ci, start in enumerate(starts):
        end = min(n_total, start + chunk_len)
        raw_count = end - start
        aligned_count = align_4k1(raw_count)
        pad_n = aligned_count - raw_count

        ctrl_chunk = stitched[start:end].copy()
        mask_chunk = masks_bin[start:end].copy()

        # Fill masked head region with neutral gray (128, 128, 128) for VACE inpainting
        active_region = mask_chunk > 127
        if ci > 0:
            lock_n = min(overlap, raw_len := raw_count)
            active_region[:lock_n] = False
            mask_chunk[:lock_n] = 0
        ctrl_chunk[active_region] = 128

        if pad_n > 0:
            ctrl_chunk = np.concatenate([ctrl_chunk, np.repeat(ctrl_chunk[-1:], pad_n, axis=0)], axis=0)
            mask_chunk = np.concatenate([mask_chunk, np.repeat(mask_chunk[-1:], pad_n, axis=0)], axis=0)

        ctrl_name = f"vace_ctrl_{CFG['job_id']}_c{ci:02d}.mp4"
        mask_name = f"vace_mask_{CFG['job_id']}_c{ci:02d}.mp4"
        write_video_rgb(ctrl_chunk, INPUT_DIR / ctrl_name, fps, crf=12)
        mask_rgb = np.repeat(mask_chunk[..., None], 3, axis=-1)
        write_video_rgb(mask_rgb, INPUT_DIR / mask_name, fps, crf=10)

        graph = copy.deepcopy(CFG["graph_template"])
        graph["8"]["inputs"]["file"] = ctrl_name
        graph["10"]["inputs"]["file"] = mask_name
        graph["14"]["inputs"]["length"] = aligned_count
        graph["15"]["inputs"]["seed"] = int(CFG["seed"]) + ci
        graph["19"]["inputs"]["filename_prefix"] = f"vace_swap/{CFG['job_id']}_c{ci:02d}"

        print(f"[vace] chunk {ci+1}/{len(starts)} frames=[{start}, {end}) aligned={aligned_count}", flush=True)
        out_vid = submit_and_wait(graph)
        gen_rgb = read_video_rgb(out_vid, width, height)[:raw_count]
        if len(gen_rgb) < raw_count:
            raise RuntimeError(f"Chunk {ci} decoded {len(gen_rgb)} frames < expected {raw_count}")

        for k in range(raw_count):
            fi = start + k
            if ci > 0 and k < min(overlap, raw_count):
                continue
            alpha = masks_soft[fi][..., None]
            blended = gen_rgb[k].astype(np.float32) * alpha + frames_rgb[fi].astype(np.float32) * (1.0 - alpha)
            stitched[fi] = np.clip(blended, 0, 255).astype(np.uint8)

    final_raw = OUTPUT_DIR / f"{CFG['job_id']}_raw.mp4"
    write_video_rgb(stitched, final_raw, fps, crf=16)
    result = {
        "output_video": str(final_raw),
        "mask_preview_png": str(mask_preview),
        "tracked_frames": detected,
        "total_frames": n_total,
        "chunks": len(starts),
        "elapsed_s": round(time.time() - t0, 1),
    }
    (WORK_DIR / "worker_result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print("[vace] DONE " + json.dumps(result), flush=True)


if __name__ == "__main__":
    main()
'''


def generate_vace_bootstrap_script(
    *,
    lora_name: Optional[str] = None,
    lora_hf: Optional[str] = None,
) -> str:
    """Generate a Colab bootstrap script for native ComfyUI + Wan2.1 VACE 14B fp16 + InsightFace."""
    payload = {
        "weights": WAN_VACE_WEIGHTS,
        "lora_name": lora_name,
        "lora_hf": _parse_lora_hf_spec(lora_hf) if lora_hf else None,
    }
    payload_json = json.dumps(payload, indent=2)
    return _BOOTSTRAP_TEMPLATE.replace("__PAYLOAD_JSON__", repr(payload_json))


def generate_vace_runner_script(
    cfg: WanVaceFaceSwapConfig,
    *,
    attempt_id: str,
    remote_video_name: str,
    remote_ref_name: str,
    remote_lora_name: str,
    width: int,
    height: int,
    total_frames: int,
    save_video_info: Optional[dict[str, Any]] = None,
    poll_window_sec: int = 20,
) -> str:
    """Generate an idempotent background worker + poller for VACE head-inpaint chunk rendering."""
    work_dir = f"/content/vace_work/{cfg.job_id}"
    graph_template = build_wan_vace_chunk_prompt(
        cfg,
        remote_ctrl_video="__CTRL__",
        remote_mask_video="__MASK__",
        remote_ref_image=remote_ref_name,
        remote_lora_name=remote_lora_name,
        width=width,
        height=height,
        length=cfg.chunk_frames,
        chunk_seed=cfg.seed,
        filename_prefix=f"vace_swap/{cfg.job_id}_chunk",
        object_info=save_video_info,
    )
    payload = {
        "job_id": cfg.job_id,
        "attempt_id": attempt_id,
        "work_dir": work_dir,
        "remote_video_name": remote_video_name,
        "remote_ref_name": remote_ref_name,
        "remote_lora_name": remote_lora_name,
        "width": int(width),
        "height": int(height),
        "fps": int(cfg.fps),
        "total_frames": int(total_frames),
        "chunk_frames": int(align_wan_length(cfg.chunk_frames, minimum=17)),
        "overlap_frames": int(cfg.overlap_frames),
        "target_point": list(cfg.target_point) if cfg.target_point else None,
        "head_expand_w": float(cfg.head_expand_w),
        "head_expand_h": float(cfg.head_expand_h),
        "feather_px": int(cfg.feather_px),
        "seed": int(cfg.seed),
        "poll_window_sec": int(poll_window_sec),
        "graph_template": graph_template,
    }
    payload_json = json.dumps(payload, indent=2)
    return (
        _RUNNER_TEMPLATE
        .replace("__PAYLOAD_JSON__", repr(payload_json))
        .replace("__WORKER_CODE__", repr(_WORKER_SOURCE))
    )


def _parse_marker_json(stdout: str, prefix: str) -> Optional[dict[str, Any]]:
    decoder = json.JSONDecoder()
    search_from = len(stdout)
    while True:
        idx = stdout.rfind(prefix, 0, search_from)
        if idx == -1:
            return None
        if idx == 0 or stdout[idx - 1] == "\n":
            payload = stdout[idx + len(prefix) :].lstrip()
            try:
                obj, _ = decoder.raw_decode(payload)
                if isinstance(obj, dict):
                    return obj
            except json.JSONDecodeError:
                return None
        search_from = idx


def _parse_marker_value(stdout: str, prefix: str) -> Optional[str]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            return line.split("=", 1)[1].strip()
    return None


_VACE_PATH_FIELDS = ("video", "face_ref", "lora_path", "voice_ref")


class WanVaceBatchJobItem(BaseModel):
    """One clip entry inside a declarative Wan2.1 VACE batch face-swap manifest."""

    job_id: str
    video: str
    enabled: bool = True
    lora_path: Optional[str] = None
    lora_hf: Optional[str] = None
    face_ref: Optional[str] = None
    trigger_word: Optional[str] = None
    prompt: Optional[str] = None
    negative_prompt: Optional[str] = None
    max_side: Optional[int] = None
    width: Optional[int] = None
    height: Optional[int] = None
    fps: Optional[int] = None
    start_sec: Optional[float] = None
    duration_sec: Optional[float] = None
    chunk_frames: Optional[int] = None
    overlap_frames: Optional[int] = None
    steps: Optional[int] = None
    cfg: Optional[float] = None
    shift: Optional[float] = None
    vace_strength: Optional[float] = None
    lora_strength: Optional[float] = None
    seed: Optional[int] = None
    target_point: Optional[tuple[float, float]] = None
    head_expand_w: Optional[float] = None
    head_expand_h: Optional[float] = None
    feather_px: Optional[int] = None
    keep_audio: Optional[bool] = None
    voice_ref: Optional[str] = None
    voice_keep_bg: Optional[bool] = None
    voice_steps: Optional[int] = None
    voice_cfg_rate: Optional[float] = None
    voice_pitch_shift: Optional[int] = None
    voice_f0_condition: Optional[bool] = None
    side_by_side: Optional[bool] = None


class WanVaceBatchManifest(BaseModel):
    """Declarative queue manifest for nonstop hot-GPU Wan2.1 VACE batch face swaps."""

    batch_id: str
    defaults: dict[str, Any] = Field(default_factory=dict)
    jobs: list[WanVaceBatchJobItem]

    @field_validator("batch_id")
    @classmethod
    def _sanitize_batch_id(cls, v: str) -> str:
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", v.strip()).strip("_-")
        if not slug:
            raise ValueError(f"Invalid batch_id: {v!r}")
        return slug

    @field_validator("jobs")
    @classmethod
    def _check_jobs(cls, items: list[WanVaceBatchJobItem]) -> list[WanVaceBatchJobItem]:
        if not items:
            raise ValueError("Batch manifest 'jobs' must contain at least one clip.")
        seen: set[str] = set()
        for item in items:
            slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", item.job_id.strip()).strip("_-")
            if not slug:
                raise ValueError(f"Invalid job_id in batch manifest: {item.job_id!r}")
            if slug in seen:
                raise ValueError(f"Duplicate job_id in batch manifest: {slug!r}")
            seen.add(slug)
        return items

    def resolve_configs(
        self,
        base_dir: Path,
        *,
        only_jobs: Optional[set[str]] = None,
    ) -> list[WanVaceFaceSwapConfig]:
        resolved: list[WanVaceFaceSwapConfig] = []
        base = base_dir.resolve()
        filter_ids = (
            {re.sub(r"[^a-zA-Z0-9_-]+", "_", j.strip()).strip("_-") for j in only_jobs if j.strip()}
            if only_jobs is not None
            else None
        )
        for item in self.jobs:
            slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", item.job_id.strip()).strip("_-")
            if filter_ids is not None:
                if slug not in filter_ids:
                    continue
            elif not item.enabled:
                continue

            merged: dict[str, Any] = dict(self.defaults)
            overrides = item.model_dump(exclude={"enabled"}, exclude_none=True)
            merged.update(overrides)
            for field in _VACE_PATH_FIELDS:
                raw_val = merged.get(field)
                if raw_val is None or not str(raw_val).strip():
                    continue
                p = Path(str(raw_val)).expanduser()
                if p.is_absolute() or p.exists():
                    merged[field] = str(p.resolve())
                else:
                    merged[field] = str((base / p).resolve())
            resolved.append(WanVaceFaceSwapConfig(**merged))
        if not resolved:
            raise ValueError(
                f"No matching jobs selected from batch manifest '{self.batch_id}'."
            )
        return resolved


def _prepare_vace_clip_workspace(
    cfg: WanVaceFaceSwapConfig,
    swaps_root: Path,
    *,
    dry_run: bool,
) -> dict[str, Any]:
    """Validate local inputs, create job dirs, normalize face ref, and emit scripts."""
    src_video = Path(cfg.video).resolve()
    if not src_video.is_file():
        raise FileNotFoundError(f"Source video not found: {src_video}")
    face_ref = Path(cfg.face_ref).resolve()
    if not face_ref.is_file():
        raise FileNotFoundError(f"Face reference image not found: {face_ref}")
    lora_path = Path(cfg.lora_path).resolve()
    if not dry_run and not lora_path.is_file() and not cfg.lora_hf:
        raise FileNotFoundError(f"LoRA file not found: {lora_path}")
    voice_ref_path: Optional[Path] = None
    if cfg.voice_ref is not None:
        voice_ref_path = Path(cfg.voice_ref).resolve()
        if not voice_ref_path.is_file():
            raise FileNotFoundError(f"Voice reference file not found: {voice_ref_path}")

    job_dir = swaps_root.resolve() / cfg.job_id
    inputs_dir = job_dir / "inputs"
    build_dir = job_dir / ".build"
    renders_dir = job_dir / "renders"
    review_dir = job_dir / "review"
    final_dir = job_dir / "final"
    for d in (inputs_dir, build_dir, renders_dir, review_dir, final_dir):
        d.mkdir(parents=True, exist_ok=True)

    src_info = probe_media(src_video)
    width, height = resolve_wan_dimensions(
        int(src_info["width"]),
        int(src_info["height"]),
        width=cfg.width,
        height=cfg.height,
        max_side=cfg.max_side,
    )
    eff_dur = (
        float(cfg.duration_sec)
        if cfg.duration_sec is not None
        else max(0.2, float(src_info["duration"]) - cfg.start_sec)
    )
    est_frames = max(5, int(round(eff_dur * cfg.fps)))

    padded_ref_png = inputs_dir / f"{cfg.job_id}_face_ref.png"
    normalize_character_image(face_ref, padded_ref_png, target_width=width, target_height=height)

    remote_video_name = f"vace_src_{cfg.job_id}.mp4"
    remote_ref_name = f"vace_ref_{cfg.job_id}.png"
    remote_lora_name = lora_path.name if lora_path.suffix == ".safetensors" else f"{cfg.job_id}.safetensors"
    remote_voice_path = f"/content/ComfyUI/input/vace_{cfg.job_id}_voice_ref.wav"

    voice_swap_py: Optional[Path] = None
    if voice_ref_path is not None:
        voice_swap_py = build_dir / "wan_voice_swap.py"
        voice_swap_py.write_text(
            generate_wan_voice_swap_script(
                cfg.job_id,
                remote_video_name=remote_video_name,
                remote_voice_ref_path=remote_voice_path,
                keep_bg=cfg.voice_keep_bg,
                steps=cfg.voice_steps,
                cfg_rate=cfg.voice_cfg_rate,
                pitch_shift=cfg.voice_pitch_shift,
                f0_condition=cfg.voice_f0_condition,
            ),
            encoding="utf-8",
        )

    bootstrap_py = build_dir / "vace_bootstrap.py"
    bootstrap_py.write_text(
        generate_vace_bootstrap_script(lora_name=remote_lora_name, lora_hf=cfg.lora_hf),
        encoding="utf-8",
    )
    graph_json = build_dir / "vace_chunk_graph.json"
    graph_json.write_text(
        json.dumps(
            build_wan_vace_chunk_prompt(
                cfg,
                remote_ctrl_video=f"vace_ctrl_{cfg.job_id}_c00.mp4",
                remote_mask_video=f"vace_mask_{cfg.job_id}_c00.mp4",
                remote_ref_image=remote_ref_name,
                remote_lora_name=remote_lora_name,
                width=width,
                height=height,
                length=cfg.chunk_frames,
                chunk_seed=cfg.seed,
                filename_prefix=f"vace_swap/{cfg.job_id}_c00",
            ),
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    runner_py = build_dir / "vace_runner.py"
    runner_py.write_text(
        generate_vace_runner_script(
            cfg,
            attempt_id="dryrun",
            remote_video_name=remote_video_name,
            remote_ref_name=remote_ref_name,
            remote_lora_name=remote_lora_name,
            width=width,
            height=height,
            total_frames=est_frames,
        ),
        encoding="utf-8",
    )

    return {
        "src_video": src_video,
        "lora_path": lora_path,
        "voice_ref_path": voice_ref_path,
        "job_dir": job_dir,
        "inputs_dir": inputs_dir,
        "build_dir": build_dir,
        "renders_dir": renders_dir,
        "review_dir": review_dir,
        "final_dir": final_dir,
        "width": width,
        "height": height,
        "estimated_frames": est_frames,
        "padded_ref_png": padded_ref_png,
        "remote_video_name": remote_video_name,
        "remote_ref_name": remote_ref_name,
        "remote_lora_name": remote_lora_name,
        "remote_voice_path": remote_voice_path,
        "bootstrap_py": bootstrap_py,
        "graph_json": graph_json,
        "runner_py": runner_py,
        "voice_swap_py": voice_swap_py,
    }


def _execute_vace_clip_on_session(
    cfg: WanVaceFaceSwapConfig,
    ws: dict[str, Any],
    *,
    session_name: str,
    boot_state: dict[str, Any],
    ready_loras: set[str],
    max_wait_sec: int,
) -> dict[str, Any]:
    """Run one prepared VACE clip against an already-bootstrapped live Colab session."""
    prepared_mp4 = ws["inputs_dir"] / f"{cfg.job_id}_prepared.mp4"
    prep = prepare_source_video(
        ws["src_video"],
        prepared_mp4,
        width=ws["width"],
        height=ws["height"],
        fps=cfg.fps,
        start_sec=cfg.start_sec,
        duration_sec=cfg.duration_sec,
    )

    voice_ref_path: Optional[Path] = ws["voice_ref_path"]
    will_swap_voice = bool(voice_ref_path is not None and prep["has_audio"])
    prepared_voice_ref_path: Optional[Path] = None
    if voice_ref_path is not None and not prep["has_audio"]:
        console.print("[yellow]WARN: Source video has no audio track; skipping Colab voice swap.[/yellow]")
    elif will_swap_voice and voice_ref_path is not None:
        prepared_voice_ref_path = ws["inputs_dir"] / f"{cfg.job_id}_voice_ref.wav"
        normalize_voice_reference(
            voice_ref_path,
            prepared_voice_ref_path,
            sample_rate=44100 if cfg.voice_f0_condition else 24000,
        )

    t0 = time.time()
    raw_out_mp4 = ws["renders_dir"] / f"{cfg.job_id}_raw.mp4"
    mask_preview_local = ws["review_dir"] / f"{cfg.job_id}_head_mask_preview.png"
    swapped_audio_wav: Optional[Path] = None
    final_mp4 = ws["final_dir"] / f"{cfg.job_id}.mp4"
    save_video_info = boot_state.get("save_video_info") or {}
    remote_lora_name = ws["remote_lora_name"]

    console.print(f"[cyan]Uploading source clip and padded face ref for {cfg.job_id}...[/cyan]")
    upload_file(session_name, prepared_mp4, f"/content/ComfyUI/input/{ws['remote_video_name']}")
    upload_file(session_name, ws["padded_ref_png"], f"/content/ComfyUI/input/{ws['remote_ref_name']}")
    if remote_lora_name in ready_loras:
        console.print(f"[dim][lora] Reusing cached remote LoRA: {remote_lora_name}[/dim]")
    else:
        lora_path: Path = ws["lora_path"]
        if not lora_path.is_file():
            raise FileNotFoundError(
                f"Remote LoRA '{remote_lora_name}' is not cached and local file was not found: {lora_path}"
            )
        console.print(f"[cyan]Uploading LoRA once for session: {remote_lora_name}...[/cyan]")
        upload_file(session_name, lora_path, f"/content/ComfyUI/models/loras/{remote_lora_name}")
        ready_loras.add(remote_lora_name)

    attempt_id = uuid.uuid4().hex[:10]
    runner_py: Path = ws["runner_py"]
    runner_py.write_text(
        generate_vace_runner_script(
            cfg,
            attempt_id=attempt_id,
            remote_video_name=ws["remote_video_name"],
            remote_ref_name=ws["remote_ref_name"],
            remote_lora_name=remote_lora_name,
            width=prep["width"],
            height=prep["height"],
            total_frames=prep["total_frames"],
            save_video_info=save_video_info,
            poll_window_sec=20,
        ),
        encoding="utf-8",
    )

    console.print(
        f"[cyan]Running Wan2.1 VACE 14B head-inpaint ({cfg.job_id}: {prep['width']}x{prep['height']}, "
        f"{prep['total_frames']} frames, steps={cfg.steps}, cfg={cfg.cfg}, lora={cfg.lora_strength})...[/cyan]"
    )
    deadline = time.time() + max_wait_sec
    done_info: Optional[dict[str, Any]] = None
    while time.time() < deadline:
        r_res = exec_python_file(session_name, runner_py, timeout=90)
        done_info = _parse_marker_json(r_res.stdout, "VACE_SWAP_DONE=")
        if done_info:
            break
        running_info = _parse_marker_json(r_res.stdout, "VACE_SWAP_RUNNING=")
        if running_info:
            stage = running_info.get("last_line") or ""
            comfy = running_info.get("comfy_progress") or ""
            detail = f"{stage} | {comfy}" if (stage and comfy and comfy != stage) else (comfy or stage)
            console.print(
                f"[dim]VACE [{cfg.job_id}] running ({running_info.get('elapsed_s')}s): {detail}[/dim]"
            )
            continue
        fail_val = _parse_marker_value(r_res.stdout, "VACE_SWAP_FAILED=")
        raise ColabCommandError(
            f"VACE face-swap failed ({cfg.job_id}):\n{fail_val or r_res.stdout}\nSTDERR:\n{r_res.stderr}"
        )

    if not done_info:
        raise TimeoutError(f"VACE face-swap exceeded max_wait_sec={max_wait_sec}s ({cfg.job_id}).")

    download_file(session_name, str(done_info["output_video"]), raw_out_mp4)
    if done_info.get("mask_preview_png"):
        download_file(session_name, str(done_info["mask_preview_png"]), mask_preview_local)

    voice_swap_py: Optional[Path] = ws["voice_swap_py"]
    if will_swap_voice and prepared_voice_ref_path is not None and voice_swap_py is not None:
        upload_file(session_name, prepared_voice_ref_path, ws["remote_voice_path"])
        console.print(f"[cyan]Running one-stop Colab GPU voice swap ({cfg.job_id})...[/cyan]")
        v_res = exec_python_file(session_name, voice_swap_py, timeout=900)
        remote_audio_out = _parse_marker_value(v_res.stdout, "WAN_VOICE_SWAP_DONE=")
        if not remote_audio_out:
            raise ColabCommandError(
                f"Colab voice swap did not emit WAN_VOICE_SWAP_DONE.\nSTDOUT:\n{v_res.stdout}\nSTDERR:\n{v_res.stderr}"
            )
        swapped_audio_wav = ws["renders_dir"] / f"{cfg.job_id}_swapped_audio.wav"
        download_file(session_name, remote_audio_out, swapped_audio_wav)

    mux_original_audio(
        raw_out_mp4,
        prepared_mp4,
        final_mp4,
        keep_audio=cfg.keep_audio,
        override_audio=swapped_audio_wav,
    )
    review_artifacts = build_swap_review_artifacts(
        prepared_mp4,
        final_mp4,
        ws["review_dir"],
        cfg.job_id,
        side_by_side=cfg.side_by_side,
    )
    manifest = {
        "job_id": cfg.job_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "elapsed_s": round(time.time() - t0, 1),
        "config": cfg.model_dump(mode="json"),
        "gpu_state": boot_state,
        "vace_stats": done_info,
        "final_mp4": str(final_mp4),
        "raw_mp4": str(raw_out_mp4),
        "swapped_audio_wav": str(swapped_audio_wav) if swapped_audio_wav else None,
        "head_mask_preview_png": str(mask_preview_local) if mask_preview_local.is_file() else None,
        "compare_mp4": str(review_artifacts["compare_mp4"]) if review_artifacts.get("compare_mp4") else None,
        "contact_png": str(review_artifacts["contact_png"]) if review_artifacts.get("contact_png") else None,
    }
    manifest_path = ws["final_dir"] / "vace_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {**manifest, "manifest_json": str(manifest_path)}


def _bootstrap_vace_session(session_name: str, bootstrap_py: Path) -> dict[str, Any]:
    console.print("[cyan]Bootstrapping native ComfyUI + Wan2.1 VACE 14B fp16 + InsightFace...[/cyan]")
    boot_res = exec_python_file(session_name, bootstrap_py, timeout=2400)
    boot_state = _parse_marker_json(boot_res.stdout, "VACE_BOOTSTRAP_STATE=")
    if not boot_state:
        raise ColabCommandError(
            f"VACE bootstrap did not emit VACE_BOOTSTRAP_STATE.\nSTDOUT:\n{boot_res.stdout}\nSTDERR:\n{boot_res.stderr}"
        )
    return boot_state


def _write_batch_summary(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    counts = {"done": 0, "skipped": 0, "failed": 0, "dry_run": 0}
    for item in payload["results"]:
        st = item.get("status")
        if st in counts:
            counts[st] += 1
    payload["counts"] = counts
    payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def run_wan_vace_face_swap(
    cfg: WanVaceFaceSwapConfig,
    swaps_root: Path,
    *,
    gpu: str = "A100",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "h3-studio",
    dry_run: bool = False,
    max_wait_sec: int = 5400,
) -> dict[str, Any]:
    """Run native ComfyUI Wan2.1 VACE 14B head-inpaint face swap with a trained LoRA on Colab."""
    ws = _prepare_vace_clip_workspace(cfg, swaps_root, dry_run=dry_run)
    if dry_run:
        return {
            "dry_run": True,
            "job_id": cfg.job_id,
            "job_dir": str(ws["job_dir"]),
            "width": ws["width"],
            "height": ws["height"],
            "estimated_frames": ws["estimated_frames"],
            "padded_ref_png": str(ws["padded_ref_png"]),
            "bootstrap_script": str(ws["bootstrap_py"]),
            "graph_json": str(ws["graph_json"]),
            "runner_script": str(ws["runner_py"]),
            "voice_swap_script": str(ws["voice_swap_py"]) if ws["voice_swap_py"] else None,
        }

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        boot_state = _bootstrap_vace_session(session_name, ws["bootstrap_py"])
        ready_loras: set[str] = set()
        if boot_state.get("lora_ready"):
            ready_loras.add(ws["remote_lora_name"])
        return _execute_vace_clip_on_session(
            cfg,
            ws,
            session_name=session_name,
            boot_state=boot_state,
            ready_loras=ready_loras,
            max_wait_sec=max_wait_sec,
        )


def run_wan_vace_face_swap_batch(
    manifest_path: Path,
    swaps_root: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = False,
    session_name: str = "h3-studio",
    dry_run: bool = False,
    force: bool = False,
    continue_on_error: bool = True,
    only_jobs: Optional[set[str]] = None,
    max_wait_sec: int = 5400,
) -> dict[str, Any]:
    """Run a queue of Wan2.1 VACE 14B face-swap clips on one warm Colab GPU session."""
    manifest_file = Path(manifest_path).resolve()
    if not manifest_file.is_file():
        raise FileNotFoundError(f"Batch manifest not found: {manifest_file}")
    manifest = WanVaceBatchManifest.model_validate_json(manifest_file.read_text(encoding="utf-8"))
    configs = manifest.resolve_configs(manifest_file.parent, only_jobs=only_jobs)
    summary_path = swaps_root.resolve() / manifest.batch_id / "batch_summary.json"
    summary: dict[str, Any] = {
        "batch_id": manifest.batch_id,
        "manifest_path": str(manifest_file),
        "session_name": session_name,
        "gpu": gpu,
        "auto_stop": auto_stop,
        "dry_run": dry_run,
        "summary_json": str(summary_path),
        "results": [],
    }

    if dry_run:
        for cfg in configs:
            ws = _prepare_vace_clip_workspace(cfg, swaps_root, dry_run=True)
            summary["results"].append({
                "job_id": cfg.job_id,
                "status": "dry_run",
                "width": ws["width"],
                "height": ws["height"],
                "estimated_frames": ws["estimated_frames"],
                "padded_ref_png": str(ws["padded_ref_png"]),
                "runner_script": str(ws["runner_py"]),
            })
        _write_batch_summary(summary_path, summary)
        return summary

    pending: list[tuple[WanVaceFaceSwapConfig, dict[str, Any]]] = []
    for cfg in configs:
        final_mp4 = swaps_root.resolve() / cfg.job_id / "final" / f"{cfg.job_id}.mp4"
        manifest_json = swaps_root.resolve() / cfg.job_id / "final" / "vace_manifest.json"
        if not force and final_mp4.is_file() and manifest_json.is_file():
            summary["results"].append({
                "job_id": cfg.job_id,
                "status": "skipped",
                "final_mp4": str(final_mp4),
                "manifest_json": str(manifest_json),
            })
            continue
        ws = _prepare_vace_clip_workspace(cfg, swaps_root, dry_run=False)
        pending.append((cfg, ws))

    _write_batch_summary(summary_path, summary)
    if not pending:
        summary["session_started"] = False
        _write_batch_summary(summary_path, summary)
        return summary

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    summary["session_started"] = True
    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        summary["allocated_gpu"] = guard.allocated_gpu or gpu
        console.print(
            f"[green]Colab GPU session ready for batch '{manifest.batch_id}':[/green] "
            f"'{session_name}' ({summary['allocated_gpu']}) | pending={len(pending)} | auto_stop={auto_stop}"
        )
        first_cfg, first_ws = pending[0]
        boot_state = _bootstrap_vace_session(session_name, first_ws["bootstrap_py"])
        ready_loras: set[str] = set()
        if boot_state.get("lora_ready"):
            ready_loras.add(first_ws["remote_lora_name"])

        for cfg, ws in pending:
            try:
                res = _execute_vace_clip_on_session(
                    cfg,
                    ws,
                    session_name=session_name,
                    boot_state=boot_state,
                    ready_loras=ready_loras,
                    max_wait_sec=max_wait_sec,
                )
                summary["results"].append({
                    "job_id": cfg.job_id,
                    "status": "done",
                    "width": ws["width"],
                    "height": ws["height"],
                    "elapsed_s": res["elapsed_s"],
                    "final_mp4": res["final_mp4"],
                    "contact_png": res.get("contact_png"),
                    "head_mask_preview_png": res.get("head_mask_preview_png"),
                    "manifest_json": res["manifest_json"],
                })
            except (ColabAuthRequiredError, KeyboardInterrupt):
                _write_batch_summary(summary_path, summary)
                raise
            except Exception as exc:
                if not continue_on_error:
                    summary["results"].append({
                        "job_id": cfg.job_id,
                        "status": "failed",
                        "width": ws["width"],
                        "height": ws["height"],
                        "error": str(exc),
                    })
                    _write_batch_summary(summary_path, summary)
                    raise
                console.print(f"[red]Batch job '{cfg.job_id}' failed (continuing):[/red] {exc}")
                summary["results"].append({
                    "job_id": cfg.job_id,
                    "status": "failed",
                    "width": ws["width"],
                    "height": ws["height"],
                    "error": str(exc),
                })
            _write_batch_summary(summary_path, summary)

    return summary
