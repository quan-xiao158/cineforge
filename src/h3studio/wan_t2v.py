"""Standalone Wan2.2-T2V-A14B dual-expert Text-to-Video workflow with character LoRA support."""

from __future__ import annotations

import hashlib
import json
import re
import time
import uuid
from pathlib import Path
from typing import Any, Literal, Optional

from PIL import Image, ImageDraw
from pydantic import BaseModel, Field, model_validator
from rich.console import Console
from rich.table import Table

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
from h3studio.media import extract_multi_keyframes, file_sha256, probe_media
from h3studio.wan_animate import align_wan_length

console = Console()

WAN_T2V_REPO_ID = "Comfy-Org/Wan_2.2_ComfyUI_Repackaged"

WAN_T2V_UNET_WEIGHTS: dict[str, dict[str, dict[str, str]]] = {
    "fp16": {
        "high": {
            "repo_id": WAN_T2V_REPO_ID,
            "filename": "split_files/diffusion_models/wan2.2_t2v_high_noise_14B_fp16.safetensors",
            "comfy_path": "diffusion_models/wan2.2_t2v_high_noise_14B_fp16.safetensors",
        },
        "low": {
            "repo_id": WAN_T2V_REPO_ID,
            "filename": "split_files/diffusion_models/wan2.2_t2v_low_noise_14B_fp16.safetensors",
            "comfy_path": "diffusion_models/wan2.2_t2v_low_noise_14B_fp16.safetensors",
        },
    },
    "fp8": {
        "high": {
            "repo_id": WAN_T2V_REPO_ID,
            "filename": "split_files/diffusion_models/wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors",
            "comfy_path": "diffusion_models/wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors",
        },
        "low": {
            "repo_id": WAN_T2V_REPO_ID,
            "filename": "split_files/diffusion_models/wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors",
            "comfy_path": "diffusion_models/wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors",
        },
    },
}

WAN_T2V_COMMON_WEIGHTS: dict[str, dict[str, str]] = {
    "clip": {
        "repo_id": WAN_T2V_REPO_ID,
        "filename": "split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        "comfy_path": "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    },
    "vae": {
        "repo_id": WAN_T2V_REPO_ID,
        "filename": "split_files/vae/wan_2.1_vae.safetensors",
        "comfy_path": "vae/wan_2.1_vae.safetensors",
    },
    "lightx2v_high": {
        "repo_id": WAN_T2V_REPO_ID,
        "filename": "split_files/loras/wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise.safetensors",
        "comfy_path": "loras/wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise.safetensors",
    },
    "lightx2v_low": {
        "repo_id": WAN_T2V_REPO_ID,
        "filename": "split_files/loras/wan2.2_t2v_lightx2v_4steps_lora_v1.1_low_noise.safetensors",
        "comfy_path": "loras/wan2.2_t2v_lightx2v_4steps_lora_v1.1_low_noise.safetensors",
    },
}

WAN_T2V_ASPECT_PRESETS: dict[str, dict[str, tuple[int, int]]] = {
    "720p": {
        "9:16": (720, 1280),
        "16:9": (1280, 720),
        "3:4": (832, 1104),
        "4:3": (1104, 832),
        "1:1": (960, 960),
    },
    "480p": {
        "9:16": (480, 832),
        "16:9": (832, 480),
        "3:4": (544, 720),
        "4:3": (720, 544),
        "1:1": (640, 640),
    },
}

DEFAULT_WAN_T2V_NEGATIVE_PROMPT = (
    "色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，"
    "最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指，画得不好的手部，"
    "画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，"
    "杂乱的背景，三条腿，背景人很多，倒着走，裸露，NSFW"
)


def _basename(path_str: str) -> str:
    return path_str.rsplit("/", 1)[-1]


def _is_remote_colab_path(raw: Optional[str]) -> bool:
    return bool(raw and str(raw).strip().startswith("/content/"))


def _parse_marker_value(stdout: str, prefix: str) -> Optional[str]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            return line[len(prefix) :].strip()
    return None


def _parse_marker_json(stdout: str, prefix: str) -> Optional[dict[str, Any]]:
    raw = _parse_marker_value(stdout, prefix)
    if not raw:
        return None
    return json.loads(raw)


def slugify_t2v_job_id(prompt: str, name: Optional[str] = None) -> str:
    """Build a safe job_id slug from explicit name or prompt text."""
    if name:
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip()).strip("_-")
        if slug:
            return slug[:64]
    ascii_part = re.sub(r"[^a-zA-Z0-9]+", "_", prompt.strip().lower()).strip("_")
    digest = hashlib.sha1(prompt.encode("utf-8")).hexdigest()[:6]
    if ascii_part:
        return f"t2v_{ascii_part[:36].strip('_')}_{digest}"
    return f"t2v_{digest}"


class WanT2VJob(BaseModel):
    """Configuration for a standalone Wan2.2-T2V-A14B dual-expert video generation job."""

    job_id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    prompt: str = Field(..., min_length=1)
    negative_prompt: str = Field(default=DEFAULT_WAN_T2V_NEGATIVE_PROMPT)

    aspect: Literal["9:16", "16:9", "3:4", "4:3", "1:1"] = "9:16"
    resolution: Literal["480p", "720p"] = "720p"
    width: Optional[int] = None
    height: Optional[int] = None

    duration_sec: float = Field(default=5.0, gt=0.2, le=10.0)
    fps: int = Field(default=16, ge=8, le=30)
    frames: Optional[int] = Field(default=None, ge=5, le=161)

    quant: Literal["auto", "fp16", "fp8"] = "auto"
    turbo: bool = False
    steps: Optional[int] = Field(default=None, ge=2, le=80)
    split_step: Optional[int] = Field(default=None, ge=1, le=79)
    cfg: Optional[float] = Field(default=None, ge=1.0, le=12.0)
    shift: float = Field(default=5.0, ge=1.0, le=15.0)
    sampler_name: str = "euler"
    scheduler: str = "simple"
    seed: int = Field(default=42, ge=0)

    lora_dir: Optional[str] = None
    lora_high: Optional[str] = None
    lora_low: Optional[str] = None
    lora_high_strength: float = Field(default=0.85, ge=0.0, le=2.0)
    lora_low_strength: float = Field(default=0.85, ge=0.0, le=2.0)
    lightx2v_strength: float = Field(default=1.0, ge=0.0, le=1.5)

    gdrive_dir: Optional[str] = None

    @model_validator(mode="after")
    def _validate_job(self) -> "WanT2VJob":
        if (self.width is None) != (self.height is None):
            raise ValueError("Specify both width and height, or omit both to use --aspect/--resolution presets.")
        if self.width is not None and self.height is not None:
            if not (256 <= self.width <= 1280 and 256 <= self.height <= 1280):
                raise ValueError(f"width/height must be in [256, 1280], got {self.width}x{self.height}.")
            if self.width % 16 != 0 or self.height % 16 != 0:
                raise ValueError(f"width/height must be multiples of 16, got {self.width}x{self.height}.")
        if self.frames is not None and (self.frames - 1) % 4 != 0:
            raise ValueError(f"frames must satisfy 4k+1 (e.g. 49, 65, 81), got {self.frames}.")
        eff_steps = self.effective_steps()
        eff_split = self.effective_split_step()
        if not (1 <= eff_split < eff_steps):
            raise ValueError(f"split_step must satisfy 1 <= split_step < steps ({eff_steps}), got {eff_split}.")
        return self

    def effective_dimensions(self) -> tuple[int, int]:
        if self.width is not None and self.height is not None:
            return int(self.width), int(self.height)
        return WAN_T2V_ASPECT_PRESETS[self.resolution][self.aspect]

    def effective_frames(self) -> int:
        if self.frames is not None:
            return int(self.frames)
        return align_wan_length(int(self.duration_sec * self.fps) + 1, minimum=5, maximum=161)

    def effective_steps(self) -> int:
        if self.steps is not None:
            return int(self.steps)
        return 4 if self.turbo else 20

    def effective_split_step(self) -> int:
        if self.split_step is not None:
            return int(self.split_step)
        return max(1, self.effective_steps() // 2)

    def effective_cfg(self) -> float:
        if self.cfg is not None:
            return float(self.cfg)
        return 1.0 if self.turbo else 3.5


def resolve_wan_t2v_quant_key(quant: str, *, gpu: str = "G4") -> str:
    if quant in WAN_T2V_UNET_WEIGHTS:
        return quant
    return "fp16" if gpu.upper() in ("G4", "H100") else "fp8"


def required_wan_t2v_weights(job: WanT2VJob, quant: str) -> list[dict[str, str]]:
    """Return deduplicated HuggingFace weight specs required for this Wan2.2-T2V-A14B job."""
    q_key = quant if quant in WAN_T2V_UNET_WEIGHTS else "fp8"
    specs: list[dict[str, str]] = [
        WAN_T2V_UNET_WEIGHTS[q_key]["high"],
        WAN_T2V_UNET_WEIGHTS[q_key]["low"],
        WAN_T2V_COMMON_WEIGHTS["clip"],
        WAN_T2V_COMMON_WEIGHTS["vae"],
    ]
    if job.turbo and job.lightx2v_strength > 0:
        specs.append(WAN_T2V_COMMON_WEIGHTS["lightx2v_high"])
        specs.append(WAN_T2V_COMMON_WEIGHTS["lightx2v_low"])
    return [dict(s) for s in specs]


def _resolve_single_expert_lora(
    expert: Literal["high", "low"],
    explicit: Optional[str],
    lora_dir: Optional[str],
) -> Optional[dict[str, Any]]:
    pattern = f"*_{expert}_noise.safetensors"
    if explicit:
        cleaned = explicit.strip()
        if _is_remote_colab_path(cleaned):
            return {"kind": "remote_file", "path": cleaned}
        p = Path(cleaned).expanduser().resolve()
        if not p.is_file():
            raise FileNotFoundError(f"Character {expert}-noise LoRA not found: {p}")
        return {"kind": "local_file", "path": p}

    if not lora_dir:
        return None
    cleaned_dir = lora_dir.strip()
    if _is_remote_colab_path(cleaned_dir):
        return {"kind": "remote_dir", "dir": cleaned_dir.rstrip("/"), "pattern": pattern}
    d = Path(cleaned_dir).expanduser().resolve()
    if not d.is_dir():
        raise FileNotFoundError(f"LoRA directory not found: {d}")
    matches = sorted(p for p in d.glob(pattern) if p.is_file())
    if len(matches) != 1:
        raise ValueError(
            f"Expected exactly 1 file matching '{pattern}' in {d}, found {len(matches)}."
        )
    return {"kind": "local_file", "path": matches[0]}


def resolve_t2v_lora_sources(job: WanT2VJob) -> dict[str, Optional[dict[str, Any]]]:
    """Resolve high-noise and low-noise character LoRA sources (local or remote /content/...)."""
    return {
        "high": _resolve_single_expert_lora("high", job.lora_high, job.lora_dir),
        "low": _resolve_single_expert_lora("low", job.lora_low, job.lora_dir),
    }


def _comfy_lora_target_name(job_id: str, expert: Literal["high", "low"]) -> str:
    return f"t2v_{job_id}_{expert}.safetensors"


def build_wan_t2v_comfy_prompt(
    job: WanT2VJob,
    *,
    quant: str,
    remote_lora_high: Optional[str] = None,
    remote_lora_low: Optional[str] = None,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, dict[str, Any]]:
    """Compile a WanT2VJob into an official stock-node ComfyUI Wan2.2-T2V-A14B dual-expert graph."""
    q_key = quant if quant in WAN_T2V_UNET_WEIGHTS else "fp8"
    width, height = job.effective_dimensions()
    frames = job.effective_frames()
    steps = job.effective_steps()
    split_step = job.effective_split_step()
    cfg = job.effective_cfg()

    graph: dict[str, dict[str, Any]] = {}
    next_id = 1

    def alloc(class_type: str, inputs: dict[str, Any]) -> str:
        nonlocal next_id
        nid = str(next_id)
        next_id += 1
        graph[nid] = {"class_type": class_type, "inputs": inputs}
        return nid

    unet_high_id = alloc(
        "UNETLoader",
        {
            "unet_name": _basename(WAN_T2V_UNET_WEIGHTS[q_key]["high"]["comfy_path"]),
            "weight_dtype": "default",
        },
    )
    unet_low_id = alloc(
        "UNETLoader",
        {
            "unet_name": _basename(WAN_T2V_UNET_WEIGHTS[q_key]["low"]["comfy_path"]),
            "weight_dtype": "default",
        },
    )
    clip_id = alloc(
        "CLIPLoader",
        {
            "clip_name": _basename(WAN_T2V_COMMON_WEIGHTS["clip"]["comfy_path"]),
            "type": "wan",
            "device": "default",
        },
    )
    vae_id = alloc(
        "VAELoader",
        {"vae_name": _basename(WAN_T2V_COMMON_WEIGHTS["vae"]["comfy_path"])},
    )

    high_ref: list[Any] = [unet_high_id, 0]
    low_ref: list[Any] = [unet_low_id, 0]

    if job.turbo and job.lightx2v_strength > 0:
        high_fast_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": high_ref,
                "lora_name": _basename(WAN_T2V_COMMON_WEIGHTS["lightx2v_high"]["comfy_path"]),
                "strength_model": float(job.lightx2v_strength),
            },
        )
        high_ref = [high_fast_id, 0]
        low_fast_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": low_ref,
                "lora_name": _basename(WAN_T2V_COMMON_WEIGHTS["lightx2v_low"]["comfy_path"]),
                "strength_model": float(job.lightx2v_strength),
            },
        )
        low_ref = [low_fast_id, 0]

    if remote_lora_high and job.lora_high_strength > 0:
        high_char_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": high_ref,
                "lora_name": _basename(remote_lora_high),
                "strength_model": float(job.lora_high_strength),
            },
        )
        high_ref = [high_char_id, 0]

    if remote_lora_low and job.lora_low_strength > 0:
        low_char_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": low_ref,
                "lora_name": _basename(remote_lora_low),
                "strength_model": float(job.lora_low_strength),
            },
        )
        low_ref = [low_char_id, 0]

    high_sd3_id = alloc("ModelSamplingSD3", {"model": high_ref, "shift": float(job.shift)})
    low_sd3_id = alloc("ModelSamplingSD3", {"model": low_ref, "shift": float(job.shift)})

    pos_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.prompt})
    neg_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.negative_prompt})
    latent_id = alloc(
        "EmptyHunyuanLatentVideo",
        {
            "width": int(width),
            "height": int(height),
            "length": int(frames),
            "batch_size": 1,
        },
    )

    ks_high_id = alloc(
        "KSamplerAdvanced",
        {
            "model": [high_sd3_id, 0],
            "add_noise": "enable",
            "noise_seed": int(job.seed),
            "steps": int(steps),
            "cfg": float(cfg),
            "sampler_name": job.sampler_name,
            "scheduler": job.scheduler,
            "positive": [pos_id, 0],
            "negative": [neg_id, 0],
            "latent_image": [latent_id, 0],
            "start_at_step": 0,
            "end_at_step": int(split_step),
            "return_with_leftover_noise": "enable",
        },
    )
    ks_low_id = alloc(
        "KSamplerAdvanced",
        {
            "model": [low_sd3_id, 0],
            "add_noise": "disable",
            "noise_seed": 0,
            "steps": int(steps),
            "cfg": float(cfg),
            "sampler_name": job.sampler_name,
            "scheduler": job.scheduler,
            "positive": [pos_id, 0],
            "negative": [neg_id, 0],
            "latent_image": [ks_high_id, 0],
            "start_at_step": int(split_step),
            "end_at_step": int(steps),
            "return_with_leftover_noise": "disable",
        },
    )
    vae_dec_id = alloc("VAEDecode", {"samples": [ks_low_id, 0], "vae": [vae_id, 0]})
    create_vid_id = alloc(
        "CreateVideo",
        {"images": [vae_dec_id, 0], "fps": float(job.fps)},
    )
    alloc(
        "SaveVideo",
        _save_video_inputs(
            [create_vid_id, 0],
            filename_prefix=f"wan_t2v/{job.job_id}",
            object_info=object_info,
        ),
    )
    return graph


def generate_wan_t2v_bootstrap_script(
    requested_quant: str,
    weights_by_quant: dict[str, list[dict[str, str]]],
) -> str:
    """Generate a self-contained Colab bootstrap script for stock-node Wan2.2-T2V-A14B."""
    payload = {
        "requested_quant": requested_quant,
        "weights_by_quant": weights_by_quant,
    }
    payload_json = json.dumps(payload, indent=2)
    return f'''"""Remote Colab Wan2.2-T2V-A14B bootstrap script generated by cineforge."""
import concurrent.futures
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

CONFIG = json.loads({payload_json!r})
COMFY_DIR = Path("/content/ComfyUI")
MODELS_CACHE_DIR = Path("/content/wan_models")
LORA_CACHE_DIR = Path("/content/wan_lora_models")
STATE_DIR = Path("/content/wan_t2v_state")
OUTPUT_DIR = Path("/content/wan_t2v_outputs")
LOG_FILE = Path("/content/comfyui.log")


def run(cmd, cwd=None, check=True, capture=False, env=None):
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        check=check,
        text=True,
        capture_output=capture,
        env=merged_env,
    )


def get_torch_info():
    code = (
        "import torch, json; "
        "print(json.dumps({{'cuda': torch.version.cuda, "
        "'gpu': torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none', "
        "'vram_gb': round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 1) if torch.cuda.is_available() else 0}}))"
    )
    res = run([sys.executable, "-c", code], capture=True, check=False)
    if res.returncode == 0 and res.stdout.strip():
        try:
            return json.loads(res.stdout.strip().splitlines()[-1])
        except Exception:
            pass
    return {{"cuda": None, "gpu": "unknown", "vram_gb": 0}}


def ensure_uv():
    res = run(["which", "uv"], capture=True, check=False)
    if res.returncode != 0:
        run([sys.executable, "-m", "pip", "install", "-q", "uv"])


def comfy_alive():
    try:
        with urllib.request.urlopen("http://127.0.0.1:8188/system_stats", timeout=3) as r:
            return r.status == 200
    except Exception:
        return False


def fetch_object_info(node_name):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:8188/object_info/{{node_name}}", timeout=15) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return {{}}


def _find_cached_weight(spec):
    comfy_target = COMFY_DIR / "models" / spec["comfy_path"]
    if comfy_target.is_file() and comfy_target.stat().st_size > 1024:
        return comfy_target
    repo_slug = spec["repo_id"].replace("/", "__")
    for base in (MODELS_CACHE_DIR, LORA_CACHE_DIR):
        cand = base / repo_slug / spec["filename"]
        if cand.is_file() and cand.stat().st_size > 1024:
            return cand
    return None


def main():
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    MODELS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    ensure_uv()

    torch_info = get_torch_info()
    vram_gb = float(torch_info.get("vram_gb") or 0)
    print(f"[wan-t2v-bootstrap] GPU={{torch_info['gpu']}} VRAM={{vram_gb}}GB torch_cuda={{torch_info['cuda']}}")

    requested_quant = CONFIG["requested_quant"]
    if requested_quant == "fp16":
        effective_quant = "fp16" if vram_gb >= 64.0 else "fp8"
        if effective_quant != "fp16":
            print(f"[wan-t2v-bootstrap] Requested fp16 needs >=64GB VRAM (detected {{vram_gb}}GB); falling back to fp8.")
    elif requested_quant == "fp8":
        effective_quant = "fp8"
    else:
        effective_quant = "fp16" if vram_gb >= 64.0 else "fp8"
        print(f"[wan-t2v-bootstrap] Auto quant: VRAM={{vram_gb}}GB -> selecting {{effective_quant}}.")

    marker_hf = STATE_DIR / "hf_transfer.ok"
    if not marker_hf.is_file():
        run(["uv", "pip", "install", "--system", "huggingface_hub[hf_transfer]"])
        marker_hf.write_text("ok\\n", encoding="utf-8")

    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    from huggingface_hub import hf_hub_download

    needed_weights = CONFIG["weights_by_quant"][effective_quant]

    def _setup_comfy():
        if not COMFY_DIR.exists():
            print("[wan-t2v-bootstrap] Cloning ComfyUI...")
            run(["git", "clone", "--depth", "1", "https://github.com/comfyanonymous/ComfyUI.git", str(COMFY_DIR)])
        deps_marker = Path("/content/wan_state/comfy_deps.ok")
        t2v_deps_marker = STATE_DIR / "comfy_deps.ok"
        if not deps_marker.is_file() and not t2v_deps_marker.is_file():
            print("[wan-t2v-bootstrap] Installing ComfyUI requirements...")
            run(["uv", "pip", "install", "--system", "-r", str(COMFY_DIR / "requirements.txt")])
            t2v_deps_marker.write_text("ok\\n", encoding="utf-8")

    def _download_one(spec):
        existing = _find_cached_weight(spec)
        if existing is not None:
            print(f"[wan-t2v-bootstrap] Reusing cached weight: {{existing}}")
            return
        print(f"[wan-t2v-bootstrap] Downloading {{spec['repo_id']}} :: {{spec['filename']}}...")
        local_base = MODELS_CACHE_DIR / spec["repo_id"].replace("/", "__")
        local_base.mkdir(parents=True, exist_ok=True)
        hf_hub_download(
            repo_id=spec["repo_id"],
            filename=spec["filename"],
            local_dir=str(local_base),
        )

    def _download_all():
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            futs = [pool.submit(_download_one, s) for s in needed_weights]
            for f in futs:
                f.result()

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as boot_pool:
        fut_comfy = boot_pool.submit(_setup_comfy)
        fut_weights = boot_pool.submit(_download_all)
        fut_comfy.result()
        fut_weights.result()

    for spec in needed_weights:
        dst = COMFY_DIR / "models" / spec["comfy_path"]
        if dst.is_file() and dst.stat().st_size > 1024:
            continue
        src = _find_cached_weight(spec)
        if src is None:
            raise RuntimeError(f"Expected downloaded Wan T2V weight missing: {{spec['filename']}}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        if dst.exists() or dst.is_symlink():
            dst.unlink()
        try:
            os.link(src, dst)
        except OSError:
            try:
                dst.symlink_to(src)
            except OSError:
                shutil.copy2(src, dst)

    if not comfy_alive():
        cmd = [
            sys.executable,
            "main.py",
            "--listen", "127.0.0.1",
            "--port", "8188",
            "--disable-comfy-compiler",
        ]
        print(f"[wan-t2v-bootstrap] Starting ComfyUI: {{' '.join(cmd)}}")
        log_fh = open(LOG_FILE, "ab")
        subprocess.Popen(
            cmd,
            cwd=str(COMFY_DIR),
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        deadline = time.time() + 240
        while time.time() < deadline:
            if comfy_alive():
                break
            time.sleep(2)
        else:
            tail = LOG_FILE.read_text(encoding="utf-8", errors="replace")[-4000:] if LOG_FILE.is_file() else ""
            print(
                f"[wan-t2v-bootstrap] WAN_T2V_FATAL_ERROR: ComfyUI failed to start within 240s.\\nLog tail:\\n{{tail}}",
                file=sys.stderr,
            )
            sys.exit(2)

    required_nodes = [
        "UNETLoader",
        "CLIPLoader",
        "VAELoader",
        "LoraLoaderModelOnly",
        "ModelSamplingSD3",
        "EmptyHunyuanLatentVideo",
        "KSamplerAdvanced",
        "VAEDecode",
        "CreateVideo",
        "SaveVideo",
    ]
    node_status = {{}}
    missing_nodes = []
    for n in required_nodes:
        info = fetch_object_info(n)
        present = n in info
        node_status[n] = present
        if not present:
            missing_nodes.append(n)

    if missing_nodes:
        tail = LOG_FILE.read_text(encoding="utf-8", errors="replace")[-4000:] if LOG_FILE.is_file() else ""
        print(
            f"[wan-t2v-bootstrap] WAN_T2V_FATAL_ERROR: Missing ComfyUI nodes: {{missing_nodes}}\\n{{tail}}",
            file=sys.stderr,
        )
        sys.exit(2)

    save_video_info = fetch_object_info("SaveVideo")
    state = {{
        "effective_quant": effective_quant,
        "gpu_name": torch_info["gpu"],
        "vram_gb": vram_gb,
        "torch_cuda": torch_info["cuda"],
        "save_video_info": save_video_info,
        "nodes": node_status,
    }}
    (STATE_DIR / "bootstrap_state.json").write_text(json.dumps(state), encoding="utf-8")
    print("WAN_T2V_BOOTSTRAP_STATE=" + json.dumps(state))


if __name__ == "__main__":
    main()
'''


def generate_wan_t2v_render_script(
    job_id: str,
    prompt_graph: dict[str, dict[str, Any]],
    *,
    attempt_id: str = "default",
    poll_window_sec: int = 90,
    gdrive_dir: Optional[str] = None,
) -> str:
    """Generate an idempotent, reconnect-safe Colab script to execute a Wan2.2-T2V-A14B graph."""
    prompt_json = json.dumps(prompt_graph)
    return f'''"""Remote Wan2.2-T2V-A14B render script for job '{job_id}' (idempotent & reconnect-safe)."""
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

JOB_ID = {job_id!r}
ATTEMPT_ID = {attempt_id!r}
POLL_WINDOW_SEC = {int(poll_window_sec)}
GDRIVE_DIR = {gdrive_dir!r}
PROMPT_GRAPH = json.loads({prompt_json!r})

STATE_DIR = Path("/content/wan_t2v_state")
JOB_FILE = STATE_DIR / f"job_{{JOB_ID}}.json"
COMFY_OUTPUT_ROOT = Path("/content/ComfyUI/output")
OUT_PATH = Path("/content/wan_t2v_outputs") / f"{{JOB_ID}}.mp4"
LOG_FILE = Path("/content/comfyui.log")


def _dump_log_tail(chars=3500):
    if LOG_FILE.is_file():
        return LOG_FILE.read_text(encoding="utf-8", errors="replace")[-chars:]
    return ""


def _comfy_progress_summary(log_offset=0):
    if not LOG_FILE.is_file():
        return ""
    try:
        size = LOG_FILE.stat().st_size
        start = max(0, min(int(log_offset or 0), size))
        with open(LOG_FILE, "rb") as f:
            f.seek(start)
            data = f.read().decode("utf-8", errors="replace")
        if not data:
            return ""
        parts = [p.strip() for p in data.replace("\\r", "\\n").splitlines() if p.strip()]
        prog_pat = re.compile(r"\\d+%\\|[^|]*\\|\\s*\\d+/\\d+\\s*\\[[^\\]]*\\]")
        for line in reversed(parts):
            clean = re.sub(r"\\x1b\\[[0-9;]*m", "", line).strip()
            m = prog_pat.search(clean)
            if m:
                return m.group(0).strip()
        for line in reversed(parts):
            clean = re.sub(r"\\x1b\\[[0-9;]*m", "", line).strip()
            if clean:
                return clean[:120]
    except Exception:
        pass
    return ""


def _save_job(data):
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    tmp = JOB_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data), encoding="utf-8")
    tmp.replace(JOB_FILE)


def _comfy_alive():
    try:
        with urllib.request.urlopen("http://127.0.0.1:8188/system_stats", timeout=10) as r:
            return r.status == 200
    except Exception:
        return False


def _sync_to_gdrive(local_mp4):
    if not GDRIVE_DIR:
        return None
    drive_root = Path("/content/drive/MyDrive")
    if not drive_root.is_dir():
        print(f"[wan-t2v-render] Google Drive not mounted at {{drive_root}}; skipping backup.", file=sys.stderr)
        return None
    dst_dir = Path(GDRIVE_DIR) / JOB_ID
    dst_dir.mkdir(parents=True, exist_ok=True)
    dst = dst_dir / f"{{JOB_ID}}.mp4"
    tmp = dst.with_suffix(".mp4.tmp")
    shutil.copy2(local_mp4, tmp)
    os.replace(tmp, dst)
    print(f"WAN_T2V_GDRIVE_SAVED={{dst}}")
    return str(dst)


def _is_in_queue(prompt_id):
    with urllib.request.urlopen("http://127.0.0.1:8188/queue", timeout=30) as resp:
        qdata = json.loads(resp.read().decode("utf-8"))
    for key in ("queue_running", "queue_pending"):
        for item in qdata.get(key, []) or []:
            if (isinstance(item, list) and len(item) > 1 and item[1] == prompt_id) or (
                prompt_id in json.dumps(item)
            ):
                return True
    return False


def _check_history(prompt_id, started_at):
    with urllib.request.urlopen(f"http://127.0.0.1:8188/history/{{prompt_id}}", timeout=30) as resp:
        hist = json.loads(resp.read().decode("utf-8"))
    entry = hist.get(prompt_id)
    if not entry:
        return False
    status = entry.get("status", {{}})
    for msg_type, msg_data in status.get("messages", []):
        if msg_type == "execution_error":
            print(f"[wan-t2v-render] WAN_T2V_FATAL_ERROR: Execution error: {{json.dumps(msg_data)}}", file=sys.stderr)
            print(_dump_log_tail(), file=sys.stderr)
            sys.exit(2)
    if status.get("completed", False) or entry.get("outputs"):
        outputs = entry.get("outputs", {{}})
        saved_file = None
        for node_out in outputs.values():
            for key in ("videos", "gifs", "images"):
                for item in node_out.get(key, []) or []:
                    fn = item.get("filename", "")
                    if fn.endswith(".mp4") or fn.endswith(".webm") or fn.endswith(".mov"):
                        sub = item.get("subfolder", "")
                        candidate = COMFY_OUTPUT_ROOT / sub / fn if sub else COMFY_OUTPUT_ROOT / fn
                        if candidate.is_file():
                            saved_file = candidate
                            break
                if saved_file:
                    break
            if saved_file:
                break
        if not saved_file:
            print(
                f"[wan-t2v-render] WAN_T2V_FATAL_ERROR: Completed but no video found in outputs: {{json.dumps(outputs)}}",
                file=sys.stderr,
            )
            sys.exit(2)
        shutil.copy2(saved_file, OUT_PATH)
        _sync_to_gdrive(OUT_PATH)
        _save_job(
            {{
                "job_id": JOB_ID,
                "attempt_id": ATTEMPT_ID,
                "prompt_id": prompt_id,
                "started_at": started_at,
                "done": True,
            }}
        )
        size_mb = OUT_PATH.stat().st_size / (1024 * 1024)
        print(f"[wan-t2v-render] {{JOB_ID}} finished in {{time.time()-started_at:.1f}}s ({{size_mb:.2f}} MB)")
        print(f"WAN_T2V_RENDER_DONE={{OUT_PATH}}")
        return True
    return False


def main():
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_DIR.mkdir(parents=True, exist_ok=True)

    prompt_id = None
    started_at = time.time()
    log_offset = 0

    if JOB_FILE.is_file():
        try:
            job = json.loads(JOB_FILE.read_text(encoding="utf-8"))
        except Exception:
            job = {{}}
        if job.get("attempt_id") == ATTEMPT_ID and job.get("prompt_id"):
            saved_pid = job["prompt_id"]
            started_at = float(job.get("started_at") or started_at)
            log_offset = int(job.get("log_offset") or 0)
            if job.get("done") and OUT_PATH.is_file() and OUT_PATH.stat().st_size > 0:
                _sync_to_gdrive(OUT_PATH)
                print(f"WAN_T2V_RENDER_DONE={{OUT_PATH}}")
                return
            try:
                if _check_history(saved_pid, started_at):
                    return
                if _is_in_queue(saved_pid):
                    prompt_id = saved_pid
                    print(f"[wan-t2v-render] Resuming active {{JOB_ID}} -> prompt_id={{prompt_id}} ({{time.time()-started_at:.0f}}s elapsed)")
                else:
                    time.sleep(1)
                    if _check_history(saved_pid, started_at):
                        return
                    if not _comfy_alive():
                        print("[wan-t2v-render] WAN_T2V_COMFY_DEAD: ComfyUI unreachable while resuming job.", file=sys.stderr)
                        print(_dump_log_tail(), file=sys.stderr)
                        sys.exit(3)
            except urllib.error.URLError as e:
                print(f"[wan-t2v-render] WAN_T2V_COMFY_DEAD: {{e}}", file=sys.stderr)
                print(_dump_log_tail(), file=sys.stderr)
                sys.exit(3)

    if prompt_id is None:
        started_at = time.time()
        log_offset = LOG_FILE.stat().st_size if LOG_FILE.is_file() else 0
        req_body = json.dumps(
            {{"prompt": PROMPT_GRAPH, "client_id": f"cineforge-t2v-{{JOB_ID}}-{{ATTEMPT_ID}}"}}
        ).encode("utf-8")
        req = urllib.request.Request(
            "http://127.0.0.1:8188/prompt",
            data=req_body,
            headers={{"Content-Type": "application/json"}},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                queued = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            print(f"[wan-t2v-render] WAN_T2V_FATAL_ERROR: ComfyUI rejected prompt ({{e.code}}): {{err_body}}", file=sys.stderr)
            print(_dump_log_tail(), file=sys.stderr)
            sys.exit(2)
        except urllib.error.URLError as e:
            print(f"[wan-t2v-render] WAN_T2V_COMFY_DEAD: {{e}}", file=sys.stderr)
            print(_dump_log_tail(), file=sys.stderr)
            sys.exit(3)

        prompt_id = queued["prompt_id"]
        _save_job(
            {{
                "job_id": JOB_ID,
                "attempt_id": ATTEMPT_ID,
                "prompt_id": prompt_id,
                "started_at": started_at,
                "log_offset": log_offset,
                "done": False,
            }}
        )
        print(f"[wan-t2v-render] Queued {{JOB_ID}} -> prompt_id={{prompt_id}}")

    window_start = time.time()
    last_beat = window_start
    while time.time() - window_start < POLL_WINDOW_SEC:
        time.sleep(3)
        try:
            if _check_history(prompt_id, started_at):
                return
        except urllib.error.URLError as e:
            if not _comfy_alive():
                print(f"[wan-t2v-render] WAN_T2V_COMFY_DEAD: {{e}}", file=sys.stderr)
                print(_dump_log_tail(), file=sys.stderr)
                sys.exit(3)
        if time.time() - last_beat >= 30:
            prog = _comfy_progress_summary(log_offset)
            prog_suffix = f" | {{prog}}" if prog else ""
            print(f"[wan-t2v-render] Still rendering {{JOB_ID}} ({{time.time()-started_at:.0f}}s elapsed){{prog_suffix}}...")
            last_beat = time.time()

    prog = _comfy_progress_summary(log_offset)
    prog_suffix = f" | {{prog}}" if prog else ""
    print(f"WAN_T2V_RENDER_RUNNING={{prompt_id}} elapsed={{time.time()-started_at:.0f}}s{{prog_suffix}}")


if __name__ == "__main__":
    main()
'''


def _stage_t2v_lora_expert(
    session_name: str,
    build_dir: Path,
    *,
    job_id: str,
    expert: Literal["high", "low"],
    spec: dict[str, Any],
) -> str:
    """Stage a single high/low LoRA into ComfyUI models/loras/ and return its filename."""
    target_name = _comfy_lora_target_name(job_id, expert)
    target_remote_path = f"/content/ComfyUI/models/loras/{target_name}"
    stage_script = build_dir / f"stage_t2v_lora_{expert}.py"

    kind = spec["kind"]
    if kind == "remote_file":
        stage_script.write_text(
            "import os, shutil\n"
            "from pathlib import Path\n"
            f"src = Path({spec['path']!r})\n"
            f"dst = Path({target_remote_path!r})\n"
            "if not src.is_file():\n"
            "    raise FileNotFoundError(f'Remote LoRA not found (is Google Drive mounted?): {src}')\n"
            "dst.parent.mkdir(parents=True, exist_ok=True)\n"
            "if dst.is_symlink() or dst.exists():\n"
            "    dst.unlink()\n"
            "try:\n"
            "    os.symlink(src, dst)\n"
            "except OSError:\n"
            "    shutil.copy2(src, dst)\n"
            "print('LORA_STAGED=REMOTE_SRC:' + str(src), flush=True)\n",
            encoding="utf-8",
        )
        res = exec_python_file(session_name, stage_script, timeout=180)
        matched = _parse_marker_value(res.stdout, "LORA_STAGED=REMOTE_SRC:")
        if not matched:
            raise ColabCommandError(
                f"Failed to stage remote {expert}-noise LoRA {spec['path']}:\n{res.stdout}\n{res.stderr}"
            )
        console.print(f"[green]Linked remote {expert}-noise LoRA (zero upload):[/green] {matched}")
        return target_name

    if kind == "remote_dir":
        stage_script.write_text(
            "import os, shutil\n"
            "from pathlib import Path\n"
            f"d = Path({spec['dir']!r})\n"
            f"pattern = {spec['pattern']!r}\n"
            f"dst = Path({target_remote_path!r})\n"
            "if not d.is_dir():\n"
            "    raise FileNotFoundError(f'Remote LoRA dir not found (is Google Drive mounted?): {d}')\n"
            "matches = sorted(p for p in d.glob(pattern) if p.is_file())\n"
            "if len(matches) != 1:\n"
            "    raise ValueError(f'Expected 1 file matching {pattern} in {d}, found {len(matches)}: {matches}')\n"
            "src = matches[0]\n"
            "dst.parent.mkdir(parents=True, exist_ok=True)\n"
            "if dst.is_symlink() or dst.exists():\n"
            "    dst.unlink()\n"
            "try:\n"
            "    os.symlink(src, dst)\n"
            "except OSError:\n"
            "    shutil.copy2(src, dst)\n"
            "print('LORA_STAGED=REMOTE_DIR:' + str(src), flush=True)\n",
            encoding="utf-8",
        )
        res = exec_python_file(session_name, stage_script, timeout=180)
        matched = _parse_marker_value(res.stdout, "LORA_STAGED=REMOTE_DIR:")
        if not matched:
            raise ColabCommandError(
                f"Failed to stage remote {expert}-noise LoRA from {spec['dir']}:\n{res.stdout}\n{res.stderr}"
            )
        console.print(f"[green]Linked remote {expert}-noise LoRA (zero upload):[/green] {matched}")
        return target_name

    # local_file: check remote caches by SHA-256 before uploading
    local_path: Path = spec["path"]
    local_size = local_path.stat().st_size
    local_sha = file_sha256(local_path)
    stage_script.write_text(
        "import hashlib, os, shutil\n"
        "from pathlib import Path\n"
        f"dst = Path({target_remote_path!r})\n"
        f"fname = {local_path.name!r}\n"
        f"want_size = {local_size}\n"
        f"want_sha = {local_sha!r}\n"
        "candidates = []\n"
        "if dst.exists() or dst.is_symlink():\n"
        "    candidates.append(dst)\n"
        "for root_str in ('/content/ComfyUI/models/loras', '/content/lora_work', '/content/drive/MyDrive/cineforge'):\n"
        "    root = Path(root_str)\n"
        "    if root.is_dir():\n"
        "        candidates.extend(sorted(root.rglob(fname)))\n"
        "seen = set()\n"
        "for cand in candidates:\n"
        "    try:\n"
        "        resolved = str(cand.resolve())\n"
        "    except OSError:\n"
        "        continue\n"
        "    if resolved in seen or not cand.is_file():\n"
        "        continue\n"
        "    seen.add(resolved)\n"
        "    if cand.stat().st_size != want_size:\n"
        "        continue\n"
        "    h = hashlib.sha256()\n"
        "    with cand.open('rb') as fh:\n"
        "        for blk in iter(lambda: fh.read(4 * 1024 * 1024), b''):\n"
        "            h.update(blk)\n"
        "    if h.hexdigest() != want_sha:\n"
        "        continue\n"
        "    if cand != dst and resolved != (str(dst.resolve()) if dst.exists() else ''):\n"
        "        dst.parent.mkdir(parents=True, exist_ok=True)\n"
        "        if dst.is_symlink() or dst.exists():\n"
        "            dst.unlink()\n"
        "        try:\n"
        "            os.symlink(cand, dst)\n"
        "        except OSError:\n"
        "            shutil.copy2(cand, dst)\n"
        "    print('LORA_STAGED=REUSED:' + str(cand), flush=True)\n"
        "    raise SystemExit(0)\n"
        "print('LORA_STAGED=NOT_FOUND', flush=True)\n",
        encoding="utf-8",
    )
    res = exec_python_file(session_name, stage_script, timeout=180)
    matched = _parse_marker_value(res.stdout, "LORA_STAGED=REUSED:")
    if matched:
        size_mb = local_size / (1024 * 1024)
        console.print(
            f"[green]Reused remote {expert}-noise LoRA from {matched} (sha256 match); skipped {size_mb:.1f} MB upload.[/green]"
        )
        return target_name

    console.print(f"[cyan]Uploading {expert}-noise LoRA {local_path.name} to Colab...[/cyan]")
    upload_file(session_name, local_path, target_remote_path)
    return target_name


def build_t2v_contact_sheet(video_path: Path, out_png: Path, *, count: int = 6) -> Path:
    """Extract evenly spaced keyframes from a generated video into a labeled 3x2 contact sheet."""
    out_png.parent.mkdir(parents=True, exist_ok=True)
    frames_dir = out_png.parent / f".{out_png.stem}_frames"
    kf_paths = extract_multi_keyframes(video_path, frames_dir, out_png.stem, count=count)
    info = probe_media(video_path)
    duration = max(0.0, float(info.get("duration") or 0.0))

    cols = 3
    rows = (len(kf_paths) + cols - 1) // cols
    samples = [Image.open(p).convert("RGB") for p in kf_paths]
    max_cell_w = 512
    scale = min(1.0, max_cell_w / float(samples[0].width))
    cell_w = max(64, int(round(samples[0].width * scale)))
    cell_h = max(64, int(round(samples[0].height * scale)))
    pad = 8

    canvas = Image.new(
        "RGB",
        (cols * cell_w + (cols + 1) * pad, rows * cell_h + (rows + 1) * pad),
        (18, 18, 18),
    )
    draw = ImageDraw.Draw(canvas)
    denom = max(1, len(samples) - 1)
    for idx, im in enumerate(samples):
        r, c = divmod(idx, cols)
        x = pad + c * (cell_w + pad)
        y = pad + r * (cell_h + pad)
        resized = im.resize((cell_w, cell_h), Image.Resampling.LANCZOS)
        canvas.paste(resized, (x, y))
        ts = duration * (idx / float(denom))
        label = f"{ts:04.1f}s"
        draw.rectangle([x + 6, y + 6, x + 64, y + 26], fill=(0, 0, 0))
        draw.text((x + 12, y + 10), label, fill=(255, 255, 255))

    canvas.save(out_png, format="PNG")
    for p in kf_paths:
        p.unlink(missing_ok=True)
    if frames_dir.is_dir():
        try:
            frames_dir.rmdir()
        except OSError:
            pass
    return out_png


def _format_lora_label(spec: Optional[dict[str, Any]], strength: float) -> str:
    if spec is None:
        return "(none)"
    if spec["kind"] == "local_file":
        return f"{spec['path'].name} (strength={strength:.2f})"
    if spec["kind"] == "remote_file":
        return f"{spec['path']} (strength={strength:.2f})"
    return f"{spec['dir']}/{spec['pattern']} (strength={strength:.2f})"


def print_wan_t2v_summary(
    job: WanT2VJob,
    lora_sources: dict[str, Optional[dict[str, Any]]],
    *,
    gpu: str = "G4",
) -> None:
    width, height = job.effective_dimensions()
    frames = job.effective_frames()
    dur = (frames - 1) / float(job.fps)
    eff_quant = resolve_wan_t2v_quant_key(job.quant, gpu=gpu)

    table = Table(title=f"Wan2.2-T2V-A14B Generation: {job.job_id}")
    table.add_column("Field", style="cyan", no_wrap=True)
    table.add_column("Value", style="green")
    table.add_row("GPU / Quant", f"{gpu.upper()} / {job.quant} (preview: {eff_quant})")
    table.add_row("Resolution & FPS", f"{width}x{height} ({job.aspect}, {job.resolution}) @ {job.fps}fps")
    table.add_row("Frames & Duration", f"{frames} frames (~{dur:.2f}s)")
    table.add_row(
        "Sampling",
        f"turbo={job.turbo} (steps={job.effective_steps()}, split={job.effective_split_step()}, "
        f"cfg={job.effective_cfg()}, shift={job.shift}, seed={job.seed})",
    )
    table.add_row("High-Noise LoRA", _format_lora_label(lora_sources["high"], job.lora_high_strength))
    table.add_row("Low-Noise LoRA", _format_lora_label(lora_sources["low"], job.lora_low_strength))
    if job.gdrive_dir:
        table.add_row("Google Drive Backup", f"{job.gdrive_dir.rstrip('/')}/{job.job_id}/{job.job_id}.mp4")
    console.print(table)


def _weights_by_quant(job: WanT2VJob) -> dict[str, list[dict[str, str]]]:
    return {q: required_wan_t2v_weights(job, q) for q in ("fp16", "fp8")}


def dry_run_wan_t2v(
    job: WanT2VJob,
    output_root: Path,
    *,
    gpu: str = "G4",
) -> dict[str, Any]:
    """Validate config & LoRA sources and emit .build/ scripts without allocating Colab GPU."""
    lora_sources = resolve_t2v_lora_sources(job)
    job_dir = (output_root / job.job_id).resolve()
    build_dir = job_dir / ".build"
    for sub in ("final", "review", ".build"):
        (job_dir / sub).mkdir(parents=True, exist_ok=True)

    job_json = job_dir / "t2v_job.json"
    job_json.write_text(json.dumps(job.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    preview_quant = resolve_wan_t2v_quant_key(job.quant, gpu=gpu)
    bootstrap_py = build_dir / "wan_t2v_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_t2v_bootstrap_script(job.quant, _weights_by_quant(job)),
        encoding="utf-8",
    )

    remote_high = _comfy_lora_target_name(job.job_id, "high") if lora_sources["high"] else None
    remote_low = _comfy_lora_target_name(job.job_id, "low") if lora_sources["low"] else None
    graph = build_wan_t2v_comfy_prompt(
        job,
        quant=preview_quant,
        remote_lora_high=remote_high,
        remote_lora_low=remote_low,
    )
    graph_json = build_dir / "wan_t2v_graph.json"
    graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    render_py = build_dir / "wan_t2v_render.py"
    render_py.write_text(
        generate_wan_t2v_render_script(
            job.job_id,
            graph,
            attempt_id="dryrun",
            gdrive_dir=job.gdrive_dir,
        ),
        encoding="utf-8",
    )

    print_wan_t2v_summary(job, lora_sources, gpu=gpu)
    width, height = job.effective_dimensions()
    return {
        "job_id": job.job_id,
        "job_dir": str(job_dir),
        "width": width,
        "height": height,
        "frames": job.effective_frames(),
        "fps": job.fps,
        "preview_quant": preview_quant,
        "steps": job.effective_steps(),
        "split_step": job.effective_split_step(),
        "cfg": job.effective_cfg(),
        "lora_high": remote_high,
        "lora_low": remote_low,
        "bootstrap_script": str(bootstrap_py),
        "graph_json": str(graph_json),
        "render_script": str(render_py),
    }


def run_wan_t2v(
    job: WanT2VJob,
    output_root: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "wan-t2v",
    dry_run: bool = False,
    max_wait_sec: int = 3600,
) -> dict[str, Any]:
    """Run standalone Wan2.2-T2V-A14B dual-expert video generation on a Colab GPU."""
    if dry_run:
        return dry_run_wan_t2v(job, output_root, gpu=gpu)

    lora_sources = resolve_t2v_lora_sources(job)
    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    job_dir = (output_root / job.job_id).resolve()
    final_dir = job_dir / "final"
    review_dir = job_dir / "review"
    build_dir = job_dir / ".build"
    for d in (final_dir, review_dir, build_dir):
        d.mkdir(parents=True, exist_ok=True)

    job_json = job_dir / "t2v_job.json"
    job_json.write_text(json.dumps(job.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print_wan_t2v_summary(job, lora_sources, gpu=gpu)

    bootstrap_py = build_dir / "wan_t2v_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_t2v_bootstrap_script(job.quant, _weights_by_quant(job)),
        encoding="utf-8",
    )

    t0 = time.time()
    gdrive_saved_path: Optional[str] = None
    effective_quant = resolve_wan_t2v_quant_key(job.quant, gpu=gpu)
    final_mp4 = final_dir / f"{job.job_id}.mp4"
    contact_png = review_dir / f"{job.job_id}_contact.png"

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        console.print("[cyan]Bootstrapping ComfyUI + Wan2.2-T2V-A14B dual-expert weights...[/cyan]")
        boot_res = exec_python_file(session_name, bootstrap_py, timeout=1800)
        boot_state = _parse_marker_json(boot_res.stdout, "WAN_T2V_BOOTSTRAP_STATE=")
        if not boot_state:
            raise ColabCommandError(
                f"Wan2.2-T2V bootstrap did not emit WAN_T2V_BOOTSTRAP_STATE.\nSTDOUT:\n{boot_res.stdout}\nSTDERR:\n{boot_res.stderr}"
            )
        effective_quant = str(boot_state.get("effective_quant") or effective_quant)
        save_video_info = boot_state.get("save_video_info") or {}

        remote_lora_names: dict[str, Optional[str]] = {"high": None, "low": None}
        for expert in ("high", "low"):
            spec = lora_sources[expert]
            if spec is not None:
                remote_lora_names[expert] = _stage_t2v_lora_expert(
                    session_name,
                    build_dir,
                    job_id=job.job_id,
                    expert=expert,
                    spec=spec,
                )

        graph = build_wan_t2v_comfy_prompt(
            job,
            quant=effective_quant,
            remote_lora_high=remote_lora_names["high"],
            remote_lora_low=remote_lora_names["low"],
            object_info=save_video_info,
        )
        graph_json = build_dir / "wan_t2v_graph.json"
        graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        attempt_id = uuid.uuid4().hex[:10]
        render_py = build_dir / "wan_t2v_render.py"
        render_py.write_text(
            generate_wan_t2v_render_script(
                job.job_id,
                graph,
                attempt_id=attempt_id,
                poll_window_sec=90,
                gdrive_dir=job.gdrive_dir,
            ),
            encoding="utf-8",
        )

        console.print("[cyan]Running Wan2.2-T2V-A14B dual-expert generation in ComfyUI...[/cyan]")
        deadline = time.time() + max_wait_sec
        remote_out_path: Optional[str] = None
        while time.time() < deadline:
            r_res = exec_python_file(session_name, render_py, timeout=180)
            saved_gd = _parse_marker_value(r_res.stdout, "WAN_T2V_GDRIVE_SAVED=")
            if saved_gd:
                gdrive_saved_path = saved_gd
                console.print(f"[green]Backed up to Google Drive:[/green] {saved_gd}")
            done_val = _parse_marker_value(r_res.stdout, "WAN_T2V_RENDER_DONE=")
            if done_val:
                remote_out_path = done_val
                break
            running_val = _parse_marker_value(r_res.stdout, "WAN_T2V_RENDER_RUNNING=")
            if running_val:
                console.print(f"[dim]Wan2.2-T2V running: {running_val}[/dim]")
                continue
            raise ColabCommandError(
                f"Unexpected Wan2.2-T2V render output (no DONE/RUNNING marker).\nSTDOUT:\n{r_res.stdout}\nSTDERR:\n{r_res.stderr}"
            )

        if not remote_out_path:
            raise ColabCommandError(f"Wan2.2-T2V job '{job.job_id}' exceeded max_wait_sec={max_wait_sec}s.")

        download_file(session_name, remote_out_path, final_mp4)

    build_t2v_contact_sheet(final_mp4, contact_png, count=6)
    width, height = job.effective_dimensions()
    manifest = {
        "job_id": job.job_id,
        "prompt": job.prompt,
        "negative_prompt": job.negative_prompt,
        "width": width,
        "height": height,
        "frames": job.effective_frames(),
        "fps": job.fps,
        "quant": effective_quant,
        "turbo": job.turbo,
        "steps": job.effective_steps(),
        "split_step": job.effective_split_step(),
        "cfg": job.effective_cfg(),
        "shift": job.shift,
        "seed": job.seed,
        "lora_high": str(lora_sources["high"]) if lora_sources["high"] else None,
        "lora_low": str(lora_sources["low"]) if lora_sources["low"] else None,
        "lora_high_strength": job.lora_high_strength,
        "lora_low_strength": job.lora_low_strength,
        "gpu_allocated": guard.allocated_gpu or gpu,
        "elapsed_sec": round(time.time() - t0, 2),
        "final_mp4": str(final_mp4),
        "contact_png": str(contact_png),
        "gdrive_saved": gdrive_saved_path,
    }
    manifest_json = final_dir / "t2v_manifest.json"
    manifest_json.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    manifest["manifest_json"] = str(manifest_json)
    return manifest
