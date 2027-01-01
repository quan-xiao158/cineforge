"""Google Colab ComfyUI InfiniteTalk (Wan2.1-I2V-14B-480P) audio-driven lip-sync workflow."""

from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Optional

from PIL import Image, ImageOps
from pydantic import BaseModel, Field, field_validator
from rich.console import Console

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
from h3studio.media import extract_multi_keyframes, ffprobe_bin

console = Console()

WAN_VIDEO_WRAPPER_REPO = "https://github.com/kijai/ComfyUI-WanVideoWrapper.git"

DEFAULT_INFINITETALK_NEGATIVE_PROMPT = (
    "bright tones, overexposed, static, blurred details, subtitles, style, works, paintings, "
    "images, static, overall gray, worst quality, low quality, JPEG compression residue, ugly, "
    "incomplete, extra fingers, poorly drawn hands, poorly drawn faces, deformed, disfigured, "
    "misshapen limbs, fused fingers, still picture, messy background, three legs, many people "
    "in the background, walking backwards"
)

INFINITETALK_BASE_WEIGHTS: dict[str, dict[str, str]] = {
    "fp8": {
        "repo_id": "Kijai/WanVideo_comfy_fp8_scaled",
        "filename": "I2V/Wan2_1-I2V-14B-480p_fp8_e4m3fn_scaled_KJ.safetensors",
        "comfy_path": "diffusion_models/Wan2_1-I2V-14B-480p_fp8_e4m3fn_scaled_KJ.safetensors",
    },
    "fp16": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/diffusion_models/wan2.1_i2v_480p_14B_fp16.safetensors",
        "comfy_path": "diffusion_models/wan2.1_i2v_480p_14B_fp16.safetensors",
    },
}

INFINITETALK_ADAPTER_WEIGHTS: dict[str, dict[str, dict[str, str]]] = {
    "single": {
        "fp8": {
            "repo_id": "Kijai/WanVideo_comfy_fp8_scaled",
            "filename": "InfiniteTalk/Wan2_1-InfiniteTalk-Single_fp8_e4m3fn_scaled_KJ.safetensors",
            "comfy_path": "diffusion_models/Wan2_1-InfiniteTalk-Single_fp8_e4m3fn_scaled_KJ.safetensors",
        },
        "fp16": {
            "repo_id": "Kijai/WanVideo_comfy",
            "filename": "InfiniteTalk/Wan2_1-InfiniTetalk-Single_fp16.safetensors",
            "comfy_path": "diffusion_models/Wan2_1-InfiniTetalk-Single_fp16.safetensors",
        },
    },
    "multi": {
        "fp8": {
            "repo_id": "Kijai/WanVideo_comfy_fp8_scaled",
            "filename": "InfiniteTalk/Wan2_1-InfiniteTalk-Multi_fp8_e4m3fn_scaled_KJ.safetensors",
            "comfy_path": "diffusion_models/Wan2_1-InfiniteTalk-Multi_fp8_e4m3fn_scaled_KJ.safetensors",
        },
        "fp16": {
            "repo_id": "Kijai/WanVideo_comfy",
            "filename": "InfiniteTalk/Wan2_1-InfiniteTalk-Multi_fp16.safetensors",
            "comfy_path": "diffusion_models/Wan2_1-InfiniteTalk-Multi_fp16.safetensors",
        },
    },
}

INFINITETALK_COMMON_WEIGHTS: dict[str, dict[str, str]] = {
    "text_encoder": {
        "repo_id": "Kijai/WanVideo_comfy",
        "filename": "umt5-xxl-enc-bf16.safetensors",
        "comfy_path": "text_encoders/umt5-xxl-enc-bf16.safetensors",
    },
    "vae": {
        "repo_id": "Kijai/WanVideo_comfy",
        "filename": "Wan2_1_VAE_bf16.safetensors",
        "comfy_path": "vae/Wan2_1_VAE_bf16.safetensors",
    },
    "clip_vision": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/clip_vision/clip_vision_h.safetensors",
        "comfy_path": "clip_vision/clip_vision_h.safetensors",
    },
    "wav2vec2": {
        "repo_id": "Kijai/wav2vec2_safetensors",
        "filename": "wav2vec2-chinese-base_fp16.safetensors",
        "comfy_path": "wav2vec2/wav2vec2-chinese-base_fp16.safetensors",
    },
    "lightx2v_lora": {
        "repo_id": "Kijai/WanVideo_comfy",
        "filename": "Lightx2v/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
        "comfy_path": "loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
    },
}

INFINITETALK_REQUIRED_NODES = (
    "WanVideoModelLoader",
    "WanVideoVAELoader",
    "Wav2VecModelLoader",
    "MultiTalkModelLoader",
    "MultiTalkWav2VecEmbeds",
    "WanVideoImageToVideoMultiTalk",
    "WanVideoSampler",
    "WanVideoPassImagesFromSamples",
    "CreateVideo",
    "SaveVideo",
)

_ASPECT_PRESETS: dict[str, dict[str, tuple[int, int]]] = {
    "480p": {
        "landscape": (832, 480),
        "portrait": (480, 832),
        "square": (640, 640),
    },
    "720p": {
        "landscape": (1280, 720),
        "portrait": (720, 1280),
        "square": (960, 960),
    },
}


def _basename(path_str: str) -> str:
    return path_str.rsplit("/", 1)[-1]


def _align16(value: int, *, minimum: int = 256, maximum: int = 1280) -> int:
    clamped = max(minimum, min(maximum, int(value)))
    return max(minimum, (clamped // 16) * 16)


def resolve_infinitetalk_weights(
    quant: str = "fp8",
    mode: str = "single",
    turbo: bool = True,
) -> dict[str, dict[str, str]]:
    """Return exact HuggingFace weight specs required for an InfiniteTalk run."""
    q_key = quant if quant in INFINITETALK_BASE_WEIGHTS else "fp8"
    m_key = mode if mode in INFINITETALK_ADAPTER_WEIGHTS else "single"
    weights: dict[str, dict[str, str]] = {
        "base_model": dict(INFINITETALK_BASE_WEIGHTS[q_key]),
        "infinitetalk_adapter": dict(INFINITETALK_ADAPTER_WEIGHTS[m_key][q_key]),
        "text_encoder": dict(INFINITETALK_COMMON_WEIGHTS["text_encoder"]),
        "vae": dict(INFINITETALK_COMMON_WEIGHTS["vae"]),
        "clip_vision": dict(INFINITETALK_COMMON_WEIGHTS["clip_vision"]),
        "wav2vec2": dict(INFINITETALK_COMMON_WEIGHTS["wav2vec2"]),
    }
    if turbo:
        weights["lightx2v_lora"] = dict(INFINITETALK_COMMON_WEIGHTS["lightx2v_lora"])
    return weights


def resolve_infinitetalk_dimensions(
    image_path: Optional[Path] = None,
    *,
    resolution: str = "480p",
    width: Optional[int] = None,
    height: Optional[int] = None,
) -> tuple[int, int]:
    """Resolve multiple-of-16 generation dimensions matching the input image aspect ratio."""
    if width is not None and height is not None:
        return _align16(width), _align16(height)

    res_key = resolution if resolution in _ASPECT_PRESETS else "480p"
    presets = _ASPECT_PRESETS[res_key]
    if image_path is None or not Path(image_path).is_file():
        return presets["landscape"]

    with Image.open(image_path) as im:
        src_w, src_h = im.size
    ratio = src_w / max(1, src_h)
    if abs(ratio - 1.0) <= 0.12:
        return presets["square"]
    if ratio > 1.0:
        if abs(ratio - (16.0 / 9.0)) <= 0.15:
            return presets["landscape"]
        target_w, _ = presets["landscape"]
        return _align16(target_w), _align16(round(target_w / ratio))
    if abs((1.0 / ratio) - (16.0 / 9.0)) <= 0.15:
        return presets["portrait"]
    _, target_h = presets["portrait"]
    return _align16(round(target_h * ratio)), _align16(target_h)


def compute_infinitetalk_num_frames(
    audio_duration_sec: float,
    fps: int = 25,
    pad_frames: int = 8,
) -> int:
    """Compute target upper-bound frame count covering the full audio clip."""
    return max(17, math.ceil(max(0.0, audio_duration_sec) * fps) + pad_frames)


class InfiniteTalkConfig(BaseModel):
    """Configuration for a single InfiniteTalk audio-driven lip-sync job."""

    job_id: str
    image: str
    audio: str
    prompt: str = "A person speaking naturally and expressively to the camera, realistic lip-sync."
    negative_prompt: str = DEFAULT_INFINITETALK_NEGATIVE_PROMPT
    output_path: Optional[str] = None
    mode: Literal["single", "multi"] = "single"
    resolution: Literal["480p", "720p"] = "480p"
    width: Optional[int] = Field(default=None, ge=256, le=1280)
    height: Optional[int] = Field(default=None, ge=256, le=1280)
    fps: int = Field(default=25, ge=12, le=30)
    quant: Literal["fp8", "fp16"] = "fp8"
    turbo: bool = True
    steps: Optional[int] = Field(default=None, ge=1, le=60)
    cfg: Optional[float] = Field(default=None, ge=1.0, le=15.0)
    shift: Optional[float] = Field(default=None, ge=1.0, le=20.0)
    lora_strength: float = Field(default=1.0, ge=0.0, le=2.0)
    audio_scale: float = Field(default=1.0, ge=0.0, le=10.0)
    audio_cfg_scale: float = Field(default=1.0, ge=0.0, le=10.0)
    frame_window_size: int = Field(default=81, ge=17, le=121)
    motion_frame: int = Field(default=9, ge=1, le=33)
    colormatch: Literal["disabled", "mkl", "hm", "reinhard", "mvgd"] = "disabled"
    blocks_to_swap: Optional[int] = Field(default=None, ge=0, le=40)
    seed: int = 42

    @field_validator("job_id")
    @classmethod
    def _sanitize_job_id(cls, value: str) -> str:
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", value.strip()).strip("_-")
        if not slug:
            raise ValueError(f"Invalid job_id: {value!r}")
        return slug

    def effective_steps(self) -> int:
        return int(self.steps if self.steps is not None else (6 if self.turbo else 20))

    def effective_cfg(self) -> float:
        return float(self.cfg if self.cfg is not None else (1.0 if self.turbo else 5.0))

    def effective_shift(self) -> float:
        return float(self.shift if self.shift is not None else (11.0 if self.turbo else 5.0))

    def effective_scheduler(self) -> str:
        return "dpm++_sde" if self.turbo else "unipc"


def _resolve_manifest_path(raw: str, manifest_dir: Path) -> str:
    p = Path(raw)
    if p.is_absolute():
        return str(p)
    cwd_cand = (Path.cwd() / p).resolve()
    if cwd_cand.exists():
        return str(cwd_cand)
    return str((manifest_dir / p).resolve())


def _resolve_manifest_output_path(raw: Optional[str], manifest_dir: Path) -> Optional[str]:
    if not raw:
        return None
    p = Path(raw)
    if p.is_absolute():
        return str(p)
    # Story manifests use repo-relative paths such as stories/<id>/colab_lipsync_pack/renders/WK_01.mp4.
    if p.parts and p.parts[0] in ("stories", "swaps", "inbox", "flow_outputs"):
        return str((Path.cwd() / p).resolve())
    return str((manifest_dir / p).resolve())


class InfiniteTalkBatchManifest(BaseModel):
    """Manifest accepting either generic {batch_id, jobs} or story colab_lipsync_manifest {story_id, shots}."""

    batch_id: Optional[str] = None
    story_id: Optional[str] = None
    defaults: dict[str, Any] = Field(default_factory=dict)
    jobs: list[dict[str, Any]] = Field(default_factory=list)
    shots: list[dict[str, Any]] = Field(default_factory=list)

    @property
    def resolved_batch_id(self) -> str:
        raw = self.batch_id or self.story_id or "infinitetalk_batch"
        return re.sub(r"[^a-zA-Z0-9_-]+", "_", raw.strip()).strip("_-") or "infinitetalk_batch"

    def resolve_configs(
        self,
        manifest_dir: Path,
        *,
        only_jobs: Optional[set[str]] = None,
        resolution: Optional[str] = None,
        quant: Optional[str] = None,
        turbo: Optional[bool] = None,
    ) -> list[InfiniteTalkConfig]:
        entries = self.jobs if self.jobs else self.shots
        configs: list[InfiniteTalkConfig] = []
        for idx, item in enumerate(entries, start=1):
            job_id = str(item.get("job_id") or item.get("shot_id") or f"clip_{idx:02d}")
            if only_jobs is not None and job_id not in only_jobs:
                continue
            merged = dict(self.defaults)
            merged.update(item)
            image_raw = merged.get("image") or merged.get("image_path")
            audio_raw = merged.get("audio") or merged.get("audio_path")
            if not image_raw or not audio_raw:
                raise ValueError(f"Manifest entry '{job_id}' must provide image/image_path and audio/audio_path.")
            out_raw = merged.get("output_path") or merged.get("output_render_path")
            prompt = merged.get("prompt") or merged.get("infinitetalk_prompt") or InfiniteTalkConfig.model_fields["prompt"].default
            payload: dict[str, Any] = {
                "job_id": job_id,
                "image": _resolve_manifest_path(str(image_raw), manifest_dir),
                "audio": _resolve_manifest_path(str(audio_raw), manifest_dir),
                "prompt": str(prompt),
                "output_path": _resolve_manifest_output_path(str(out_raw) if out_raw else None, manifest_dir),
            }
            for key in (
                "negative_prompt",
                "mode",
                "resolution",
                "width",
                "height",
                "fps",
                "quant",
                "turbo",
                "steps",
                "cfg",
                "shift",
                "lora_strength",
                "audio_scale",
                "audio_cfg_scale",
                "frame_window_size",
                "motion_frame",
                "colormatch",
                "blocks_to_swap",
                "seed",
            ):
                if key in merged and merged[key] is not None:
                    payload[key] = merged[key]
            if resolution is not None:
                payload["resolution"] = resolution
            if quant is not None:
                payload["quant"] = quant
            if turbo is not None:
                payload["turbo"] = turbo
            configs.append(InfiniteTalkConfig.model_validate(payload))
        if not configs:
            raise ValueError("No InfiniteTalk jobs matched the manifest/filter.")
        return configs


def build_infinitetalk_prompt(
    cfg: InfiniteTalkConfig,
    *,
    remote_image_name: str,
    remote_audio_name: str,
    width: int,
    height: int,
    num_frames: int,
    filename_prefix: str,
    blocks_to_swap: int = 0,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, dict[str, Any]]:
    """Compile an InfiniteTalkConfig into the verified ComfyUI-WanVideoWrapper API graph."""
    weights = resolve_infinitetalk_weights(cfg.quant, cfg.mode, cfg.turbo)
    graph: dict[str, dict[str, Any]] = {}
    next_id = 1

    def alloc(class_type: str, inputs: dict[str, Any]) -> str:
        nonlocal next_id
        nid = str(next_id)
        next_id += 1
        graph[nid] = {"class_type": class_type, "inputs": inputs}
        return nid

    vae_id = alloc(
        "WanVideoVAELoader",
        {
            "model_name": _basename(weights["vae"]["comfy_path"]),
            "precision": "bf16",
        },
    )
    cv_id = alloc(
        "CLIPVisionLoader",
        {"clip_name": _basename(weights["clip_vision"]["comfy_path"])},
    )
    w2v_id = alloc(
        "Wav2VecModelLoader",
        {
            "model": _basename(weights["wav2vec2"]["comfy_path"]),
            "base_precision": "fp16",
            "load_device": "main_device",
        },
    )
    mt_id = alloc(
        "MultiTalkModelLoader",
        {"model": _basename(weights["infinitetalk_adapter"]["comfy_path"])},
    )

    model_inputs: dict[str, Any] = {
        "model": _basename(weights["base_model"]["comfy_path"]),
        "base_precision": "fp16" if cfg.quant == "fp16" else "bf16",
        "quantization": "fp8_e4m3fn_scaled" if cfg.quant == "fp8" else "disabled",
        "load_device": "offload_device",
        "attention_mode": "sdpa",
        "multitalk_model": [mt_id, 0],
    }
    if blocks_to_swap > 0:
        bs_id = alloc(
            "WanVideoBlockSwap",
            {
                "blocks_to_swap": int(blocks_to_swap),
                "offload_img_emb": False,
                "offload_txt_emb": False,
                "use_non_blocking": True,
                "vace_blocks_to_swap": 0,
                "prefetch_blocks": 1,
                "block_swap_debug": False,
            },
        )
        model_inputs["block_swap_args"] = [bs_id, 0]
    if cfg.turbo:
        lora_id = alloc(
            "WanVideoLoraSelect",
            {
                "lora": _basename(weights["lightx2v_lora"]["comfy_path"]),
                "strength": cfg.lora_strength,
                "low_mem_load": False,
                # Scaled fp8 models cannot merge LoRAs in-place.
                "merge_loras": cfg.quant != "fp8",
            },
        )
        model_inputs["lora"] = [lora_id, 0]

    model_id = alloc("WanVideoModelLoader", model_inputs)
    img_id = alloc("LoadImage", {"image": remote_image_name})
    scale_id = alloc(
        "ImageScale",
        {
            "image": [img_id, 0],
            "upscale_method": "lanczos",
            "width": width,
            "height": height,
            "crop": "center",
        },
    )
    cv_enc_id = alloc(
        "WanVideoClipVisionEncode",
        {
            "clip_vision": [cv_id, 0],
            "image_1": [scale_id, 0],
            "strength_1": 1.0,
            "strength_2": 1.0,
            "crop": "center",
            "combine_embeds": "average",
            "force_offload": True,
        },
    )
    aud_id = alloc("LoadAudio", {"audio": remote_audio_name})
    mt_emb_id = alloc(
        "MultiTalkWav2VecEmbeds",
        {
            "wav2vec_model": [w2v_id, 0],
            "audio_1": [aud_id, 0],
            "normalize_loudness": True,
            "num_frames": num_frames,
            "fps": float(cfg.fps),
            "audio_scale": cfg.audio_scale,
            "audio_cfg_scale": cfg.audio_cfg_scale,
            "multi_audio_type": "para",
        },
    )
    txt_id = alloc(
        "WanVideoTextEncodeCached",
        {
            "model_name": _basename(weights["text_encoder"]["comfy_path"]),
            "precision": "bf16",
            "positive_prompt": cfg.prompt,
            "negative_prompt": cfg.negative_prompt,
            "quantization": "disabled",
            "use_disk_cache": True,
            "device": "gpu",
        },
    )
    i2v_id = alloc(
        "WanVideoImageToVideoMultiTalk",
        {
            "vae": [vae_id, 0],
            "width": width,
            "height": height,
            "frame_window_size": cfg.frame_window_size,
            "motion_frame": cfg.motion_frame,
            "force_offload": False,
            "colormatch": cfg.colormatch,
            "start_image": [scale_id, 0],
            "tiled_vae": False,
            "clip_embeds": [cv_enc_id, 0],
            "mode": "infinitetalk",
            "output_path": "",
        },
    )
    sampler_id = alloc(
        "WanVideoSampler",
        {
            "model": [model_id, 0],
            "image_embeds": [i2v_id, 0],
            "text_embeds": [txt_id, 0],
            "multitalk_embeds": [mt_emb_id, 0],
            "steps": cfg.effective_steps(),
            "cfg": cfg.effective_cfg(),
            "shift": cfg.effective_shift(),
            "seed": cfg.seed,
            "force_offload": True,
            "scheduler": cfg.effective_scheduler(),
            "riflex_freq_index": 0,
            "denoise_strength": 1.0,
            "batched_cfg": False,
            "rope_function": "comfy",
            "start_step": 0,
            "end_step": -1,
            "add_noise_to_samples": False,
        },
    )
    pass_id = alloc("WanVideoPassImagesFromSamples", {"samples": [sampler_id, 0]})
    create_id = alloc("CreateVideo", {"images": [pass_id, 0], "fps": float(cfg.fps)})
    alloc(
        "SaveVideo",
        _save_video_inputs(
            [create_id, 0],
            filename_prefix=filename_prefix,
            object_info=object_info,
        ),
    )
    return graph


_BOOTSTRAP_TEMPLATE = '''"""Remote Colab ComfyUI-WanVideoWrapper InfiniteTalk bootstrap generated by cineforge."""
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
LOG_FILE = Path("/content/comfyui_infinitetalk.log")
STAMP_FILE = Path("/content/.cineforge_infinitetalk_deps_ok")


def run(cmd, cwd=None, check=True):
    env = os.environ.copy()
    env["PIP_NO_INPUT"] = "1"
    env["GIT_TERMINAL_PROMPT"] = "0"
    res = subprocess.run(cmd, cwd=str(cwd) if cwd else None, check=False, text=True, capture_output=True, env=env)
    if check and res.returncode != 0:
        tail = "\\n".join(((res.stdout or "") + "\\n" + (res.stderr or "")).splitlines()[-60:])
        raise RuntimeError(f"Command failed (rc={res.returncode}): {' '.join(map(str, cmd))}\\n{tail}")
    return res


def get_gpu_info():
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is not available on this Colab runtime.")
    props = torch.cuda.get_device_properties(0)
    return torch.cuda.get_device_name(0), round(props.total_memory / (1024 ** 3), 1)


def link_or_copy(src: Path, dest: Path):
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
    wrapper_dir = COMFY_DIR / "custom_nodes" / "ComfyUI-WanVideoWrapper"
    wrapper_dir.parent.mkdir(parents=True, exist_ok=True)
    if not wrapper_dir.exists():
        run(["git", "clone", "--depth", "1", CFG["wrapper_repo"], str(wrapper_dir)])
    for sub in (
        "input",
        "output",
        "models/diffusion_models",
        "models/text_encoders",
        "models/vae",
        "models/clip_vision",
        "models/wav2vec2",
        "models/loras",
    ):
        (COMFY_DIR / sub).mkdir(parents=True, exist_ok=True)
    if STAMP_FILE.is_file():
        print("[setup] InfiniteTalk deps already installed.", flush=True)
        return
    uv_bin = shutil.which("uv")
    extra_pkgs = ["huggingface_hub", "hf_transfer", "soundfile"]
    if uv_bin:
        run([uv_bin, "pip", "install", "--system", "-q", "-r", str(COMFY_DIR / "requirements.txt")])
        run([uv_bin, "pip", "install", "--system", "-q", "-r", str(wrapper_dir / "requirements.txt")])
        run([uv_bin, "pip", "install", "--system", "-q", *extra_pkgs])
    else:
        run([sys.executable, "-m", "pip", "install", "--prefer-binary", "-q", "-r", str(COMFY_DIR / "requirements.txt")])
        run([sys.executable, "-m", "pip", "install", "--prefer-binary", "-q", "-r", str(wrapper_dir / "requirements.txt")])
        run([sys.executable, "-m", "pip", "install", "--prefer-binary", "-q", *extra_pkgs])
    STAMP_FILE.write_text("ok\\n", encoding="utf-8")


def download_weights():
    from huggingface_hub import hf_hub_download
    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    DRIVE_ROOT = Path("/content/drive/MyDrive")
    DRIVE_MODEL_SEARCH_ROOTS = (
        DRIVE_ROOT / "cineforge/models",
        DRIVE_ROOT / "CineForge_Vault/models",
        DRIVE_ROOT / "ComfyUI/models",
        DRIVE_ROOT / "models",
    )
    DRIVE_CACHE_ROOT = DRIVE_ROOT / "cineforge/models"
    drive_mounted = DRIVE_ROOT.is_dir()
    drive_hits = 0
    pending = []
    for key, spec in CFG["weights"].items():
        dest = COMFY_DIR / "models" / spec["comfy_path"]
        if dest.is_file() and dest.stat().st_size > 0:
            continue
        if drive_mounted:
            cached = next(
                (root / spec["comfy_path"] for root in DRIVE_MODEL_SEARCH_ROOTS if (root / spec["comfy_path"]).is_file() and (root / spec["comfy_path"]).stat().st_size > 0),
                None,
            )
            if cached is not None:
                link_or_copy(cached, dest)
                drive_hits += 1
                print(f"[reuse] {cached} -> {dest}", flush=True)
                continue
        pending.append((key, spec, dest))
    if not pending:
        return drive_mounted, drive_hits

    def _fetch(item):
        key, spec, dest = item
        print(f"[download] {spec['repo_id']}/{spec['filename']} -> {dest}", flush=True)
        dl = hf_hub_download(
            repo_id=spec["repo_id"],
            filename=spec["filename"],
            local_dir=str(Path("/content/infinitetalk_hf") / key),
        )
        dl_path = Path(dl)
        link_or_copy(dl_path, dest)
        if drive_mounted and shutil.disk_usage(DRIVE_ROOT).free >= 25 * (1024 ** 3):
            target = DRIVE_CACHE_ROOT / spec["comfy_path"]
            if not target.is_file():
                try:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    tmp = target.with_suffix(target.suffix + ".part")
                    shutil.copy2(dl_path, tmp)
                    os.replace(tmp, target)
                    print(f"[drive-cache] {dl_path.name} -> {target}", flush=True)
                except OSError as exc:
                    print(f"[drive-cache warning] failed to cache {target}: {exc}", flush=True)

    with ThreadPoolExecutor(max_workers=max(1, min(4, len(pending)))) as pool:
        list(pool.map(_fetch, pending))
    return drive_mounted, drive_hits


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
    missing = [node for node in CFG["required_nodes"] if node not in obj_info]
    if missing:
        tail = LOG_FILE.read_text(encoding="utf-8", errors="replace")[-2000:] if LOG_FILE.is_file() else ""
        raise RuntimeError(f"Missing required InfiniteTalk nodes: {missing}\\n{tail}")
    return {"SaveVideo": obj_info.get("SaveVideo", {})}


def main():
    gpu_name, vram_gb = get_gpu_info()
    ensure_comfy_and_deps()
    drive_mounted, drive_hits = download_weights()
    save_video_info = ensure_comfy_server()
    state = {
        "gpu": gpu_name,
        "vram_gb": vram_gb,
        "drive_mounted": drive_mounted,
        "drive_cache_hits": drive_hits,
        "recommended_blocks_to_swap": 0 if vram_gb >= 72 else 20,
        "save_video_info": save_video_info,
    }
    print("INFINITETALK_BOOTSTRAP_STATE=" + json.dumps(state), flush=True)


if __name__ == "__main__":
    main()
'''


_RUNNER_TEMPLATE = '''"""Remote Colab idempotent InfiniteTalk runner generated by cineforge."""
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
COMFY_LOG_PATH = Path("/content/comfyui_infinitetalk.log")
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
    for line in reversed(parts):
        if "%|" in line or "it/s" in line or "s/it" in line:
            return line[-160:]
    return parts[-1][-160:] if parts else ""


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
        print("INFINITETALK_DONE=" + json.dumps(json.loads(RESULT_PATH.read_text(encoding="utf-8"))), flush=True)
        return

    if pid_alive(pid):
        lines = tail_lines(LOG_PATH, n=10)
        print("INFINITETALK_RUNNING=" + json.dumps({
            "pid": pid,
            "last_line": lines[-1][-240:] if lines else "",
            "comfy_progress": latest_comfy_progress(COMFY_LOG_PATH),
            "elapsed_s": round(time.time() - started_at, 1),
        }), flush=True)
        return

    print("INFINITETALK_FAILED=" + "\\n".join(tail_lines(LOG_PATH, n=40)), flush=True)
    raise SystemExit(1)


if __name__ == "__main__":
    main()
'''


_WORKER_SOURCE = '''import json
import shutil
import time
import urllib.request
from pathlib import Path

CFG = json.loads(Path("__CFG_JSON__").read_text(encoding="utf-8"))
COMFY_DIR = Path("/content/ComfyUI")
WORK_DIR = Path(CFG["work_dir"])


def main():
    t0 = time.time()
    data = json.dumps({"prompt": CFG["graph"]}).encode("utf-8")
    req = urllib.request.Request(
        "http://127.0.0.1:8188/prompt",
        data=data,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        pid = json.loads(resp.read().decode("utf-8"))["prompt_id"]
    print(f"[infinitetalk] queued prompt_id={pid}", flush=True)

    deadline = time.time() + int(CFG.get("max_wait_sec", 3600))
    while time.time() < deadline:
        with urllib.request.urlopen(f"http://127.0.0.1:8188/history/{pid}", timeout=20) as resp:
            hist = json.loads(resp.read().decode("utf-8"))
        if pid in hist:
            entry = hist[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI execution error: {json.dumps(status)[:1200]}")
            output_video = None
            for out_val in (entry.get("outputs") or {}).values():
                for key in ("videos", "gifs", "images"):
                    items = out_val.get(key) or []
                    if items:
                        item = items[0]
                        sub = item.get("subfolder", "")
                        fn = item["filename"]
                        cand = COMFY_DIR / "output" / sub / fn if sub else COMFY_DIR / "output" / fn
                        if cand.is_file():
                            output_video = cand
                            break
                if output_video is not None:
                    break
            if output_video is None:
                prefix = CFG.get("filename_prefix", "")
                if prefix:
                    matches = sorted(
                        (COMFY_DIR / "output").glob(f"{prefix}*.mp4"),
                        key=lambda p: p.stat().st_mtime,
                        reverse=True,
                    )
                    if matches:
                        output_video = matches[0]
            if output_video is None:
                raise RuntimeError(
                    f"Prompt {pid} completed with no output video: {json.dumps(entry.get('outputs'))[:800]}"
                )
            result = {
                "prompt_id": pid,
                "output_video": str(output_video),
                "elapsed_s": round(time.time() - t0, 1),
            }
            gdrive_backup_dir = CFG.get("gdrive_backup_dir")
            if gdrive_backup_dir and Path("/content/drive/MyDrive").is_dir():
                try:
                    dst = Path(gdrive_backup_dir) / f"{CFG['job_id']}_raw.mp4"
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(output_video, dst)
                    result["gdrive_backup"] = str(dst)
                    print(f"[infinitetalk] backed up to Drive: {dst}", flush=True)
                except OSError as exc:
                    print(f"[infinitetalk] Drive backup warning: {exc}", flush=True)
            (WORK_DIR / "worker_result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
            print("[infinitetalk] DONE " + json.dumps(result), flush=True)
            return
        time.sleep(3)
    raise TimeoutError(f"Prompt {pid} timed out waiting for ComfyUI completion.")


if __name__ == "__main__":
    main()
'''


def generate_infinitetalk_bootstrap_script(
    quant: str = "fp8",
    mode: str = "single",
    turbo: bool = True,
) -> str:
    """Generate a self-contained Colab bootstrap script for ComfyUI-WanVideoWrapper InfiniteTalk."""
    payload = {
        "wrapper_repo": WAN_VIDEO_WRAPPER_REPO,
        "weights": resolve_infinitetalk_weights(quant=quant, mode=mode, turbo=turbo),
        "required_nodes": list(INFINITETALK_REQUIRED_NODES),
    }
    return _BOOTSTRAP_TEMPLATE.replace("__PAYLOAD_JSON__", repr(json.dumps(payload)))


def generate_infinitetalk_runner_script(
    cfg: InfiniteTalkConfig,
    *,
    attempt_id: str,
    remote_image_name: str,
    remote_audio_name: str,
    width: int,
    height: int,
    num_frames: int,
    blocks_to_swap: int = 0,
    save_video_info: Optional[dict[str, Any]] = None,
    poll_window_sec: int = 20,
    max_wait_sec: int = 3600,
    gdrive_backup_dir: Optional[str] = None,
) -> str:
    """Generate an idempotent detached-worker runner script for one InfiniteTalk clip."""
    filename_prefix = f"infinitetalk/{cfg.job_id}"
    graph = build_infinitetalk_prompt(
        cfg,
        remote_image_name=remote_image_name,
        remote_audio_name=remote_audio_name,
        width=width,
        height=height,
        num_frames=num_frames,
        filename_prefix=filename_prefix,
        blocks_to_swap=blocks_to_swap,
        object_info={"SaveVideo": save_video_info} if save_video_info else None,
    )
    payload = {
        "job_id": cfg.job_id,
        "attempt_id": attempt_id,
        "work_dir": f"/content/infinitetalk_jobs/{cfg.job_id}",
        "filename_prefix": filename_prefix,
        "poll_window_sec": poll_window_sec,
        "max_wait_sec": max_wait_sec,
        "gdrive_backup_dir": gdrive_backup_dir,
        "graph": graph,
    }
    return (
        _RUNNER_TEMPLATE
        .replace("__PAYLOAD_JSON__", repr(json.dumps(payload)))
        .replace("__WORKER_CODE__", repr(_WORKER_SOURCE))
    )


def _parse_marker_value(stdout: str, prefix: str) -> Optional[str]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            return line[len(prefix) :].strip()
    return None


def _parse_marker_json(stdout: str, prefix: str) -> Optional[dict[str, Any]]:
    raw = _parse_marker_value(stdout, prefix)
    return json.loads(raw) if raw else None


def _prepare_ref_image(src: Path, dest: Path, width: int, height: int) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        fitted = ImageOps.fit(im.convert("RGB"), (width, height), method=Image.Resampling.LANCZOS)
        fitted.save(dest, "PNG")
    return dest


def _probe_audio_duration(src: Path) -> float:
    res = subprocess.run(
        [
            ffprobe_bin(),
            "-v",
            "quiet",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(src),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float((res.stdout or "0").strip() or 0.0)


def _prepare_audio_wav(src: Path, dest: Path) -> float:
    dest.parent.mkdir(parents=True, exist_ok=True)
    duration_sec = _probe_audio_duration(src)
    if src.suffix.lower() == ".wav":
        shutil.copy2(src, dest)
    else:
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(src), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(dest)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    return duration_sec


def _mux_original_audio(raw_mp4: Path, audio_wav: Path, out_mp4: Path) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", str(raw_mp4),
            "-i", str(audio_wav),
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac",
            "-b:a", "192k",
            "-shortest",
            "-movflags", "+faststart",
            str(out_mp4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return out_mp4


def _build_contact_sheet(video_path: Path, out_jpg: Path, count: int = 6) -> Optional[Path]:
    frames_dir = out_jpg.parent / f".frames_{video_path.stem}"
    frames_dir.mkdir(parents=True, exist_ok=True)
    paths = extract_multi_keyframes(video_path, frames_dir, count=count)
    if not paths:
        return None
    cols = 3
    rows = math.ceil(len(paths) / cols)
    tw, th = 480, 270
    with Image.open(paths[0]) as sample:
        sw, sh = sample.size
        th = max(160, round(tw * sh / max(1, sw)))
    canvas = Image.new("RGB", (cols * tw, rows * th), (12, 12, 12))
    for i, fp in enumerate(paths):
        with Image.open(fp) as im:
            tile = ImageOps.fit(im.convert("RGB"), (tw, th), method=Image.Resampling.LANCZOS)
        canvas.paste(tile, ((i % cols) * tw, (i // cols) * th))
    out_jpg.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_jpg, "JPEG", quality=82, optimize=True)
    shutil.rmtree(frames_dir, ignore_errors=True)
    return out_jpg


def _prepare_clip_workspace(
    cfg: InfiniteTalkConfig,
    work_root: Path,
    *,
    dry_run: bool,
) -> dict[str, Any]:
    image_path = Path(cfg.image).resolve()
    audio_path = Path(cfg.audio).resolve()
    if not image_path.is_file():
        raise FileNotFoundError(f"Input image not found for '{cfg.job_id}': {image_path}")
    if not audio_path.is_file():
        raise FileNotFoundError(f"Input audio not found for '{cfg.job_id}': {audio_path}")

    width, height = resolve_infinitetalk_dimensions(
        image_path,
        resolution=cfg.resolution,
        width=cfg.width,
        height=cfg.height,
    )
    job_dir = work_root.resolve() / cfg.job_id
    inputs_dir = job_dir / "inputs"
    renders_dir = job_dir / "renders"
    review_dir = job_dir / "review"
    scripts_dir = job_dir / "scripts"
    for d in (inputs_dir, renders_dir, review_dir, scripts_dir):
        d.mkdir(parents=True, exist_ok=True)

    prepared_ref = _prepare_ref_image(image_path, inputs_dir / f"{cfg.job_id}_ref.png", width, height)
    prepared_audio = inputs_dir / f"{cfg.job_id}_audio.wav"
    audio_dur = _prepare_audio_wav(audio_path, prepared_audio)
    num_frames = compute_infinitetalk_num_frames(audio_dur, fps=cfg.fps)

    remote_image_name = f"it_{cfg.job_id}_ref.png"
    remote_audio_name = f"it_{cfg.job_id}_audio.wav"
    bootstrap_py = scripts_dir / "bootstrap.py"
    graph_json = scripts_dir / "graph.json"
    runner_py = scripts_dir / "runner.py"

    bootstrap_py.write_text(
        generate_infinitetalk_bootstrap_script(quant=cfg.quant, mode=cfg.mode, turbo=cfg.turbo),
        encoding="utf-8",
    )
    preview_blocks = int(cfg.blocks_to_swap) if cfg.blocks_to_swap is not None else 0
    graph = build_infinitetalk_prompt(
        cfg,
        remote_image_name=remote_image_name,
        remote_audio_name=remote_audio_name,
        width=width,
        height=height,
        num_frames=num_frames,
        filename_prefix=f"infinitetalk/{cfg.job_id}",
        blocks_to_swap=preview_blocks,
    )
    graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if dry_run:
        runner_py.write_text(
            generate_infinitetalk_runner_script(
                cfg,
                attempt_id="dry-run",
                remote_image_name=remote_image_name,
                remote_audio_name=remote_audio_name,
                width=width,
                height=height,
                num_frames=num_frames,
                blocks_to_swap=preview_blocks,
            ),
            encoding="utf-8",
        )

    final_mp4 = Path(cfg.output_path).resolve() if cfg.output_path else (renders_dir / f"{cfg.job_id}.mp4")
    return {
        "job_dir": job_dir,
        "inputs_dir": inputs_dir,
        "renders_dir": renders_dir,
        "review_dir": review_dir,
        "prepared_ref": prepared_ref,
        "prepared_audio": prepared_audio,
        "audio_duration_sec": round(audio_dur, 3),
        "width": width,
        "height": height,
        "num_frames": num_frames,
        "remote_image_name": remote_image_name,
        "remote_audio_name": remote_audio_name,
        "bootstrap_py": bootstrap_py,
        "graph_json": graph_json,
        "runner_py": runner_py,
        "final_mp4": final_mp4,
    }


def _bootstrap_session(session_name: str, bootstrap_py: Path) -> dict[str, Any]:
    console.print("[cyan]Bootstrapping ComfyUI + ComfyUI-WanVideoWrapper + InfiniteTalk weights...[/cyan]")
    res = exec_python_file(session_name, bootstrap_py, timeout=2400)
    state = _parse_marker_json(res.stdout, "INFINITETALK_BOOTSTRAP_STATE=")
    if not state:
        raise ColabCommandError(
            f"InfiniteTalk bootstrap did not emit INFINITETALK_BOOTSTRAP_STATE.\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
        )
    return state


def _execute_clip_on_session(
    cfg: InfiniteTalkConfig,
    ws: dict[str, Any],
    *,
    session_name: str,
    boot_state: dict[str, Any],
    max_wait_sec: int,
    gdrive_backup_dir: Optional[str] = None,
) -> dict[str, Any]:
    t0 = time.time()
    upload_file(session_name, ws["prepared_ref"], f"/content/ComfyUI/input/{ws['remote_image_name']}")
    upload_file(session_name, ws["prepared_audio"], f"/content/ComfyUI/input/{ws['remote_audio_name']}")

    blocks_to_swap = (
        int(cfg.blocks_to_swap)
        if cfg.blocks_to_swap is not None
        else int(boot_state.get("recommended_blocks_to_swap") or 0)
    )
    attempt_id = uuid.uuid4().hex[:10]
    runner_py: Path = ws["runner_py"]
    runner_py.write_text(
        generate_infinitetalk_runner_script(
            cfg,
            attempt_id=attempt_id,
            remote_image_name=ws["remote_image_name"],
            remote_audio_name=ws["remote_audio_name"],
            width=ws["width"],
            height=ws["height"],
            num_frames=ws["num_frames"],
            blocks_to_swap=blocks_to_swap,
            save_video_info=(boot_state.get("save_video_info") or {}).get("SaveVideo"),
            poll_window_sec=20,
            max_wait_sec=max_wait_sec,
            gdrive_backup_dir=gdrive_backup_dir,
        ),
        encoding="utf-8",
    )

    console.print(
        f"[cyan]Running InfiniteTalk ({cfg.job_id}: {ws['width']}x{ws['height']}, "
        f"~{ws['audio_duration_sec']:.2f}s / {ws['num_frames']}f, steps={cfg.effective_steps()}, quant={cfg.quant}, "
        f"swap={blocks_to_swap})...[/cyan]"
    )
    deadline = time.time() + max_wait_sec
    done_info: Optional[dict[str, Any]] = None
    while time.time() < deadline:
        r_res = exec_python_file(session_name, runner_py, timeout=90)
        done_info = _parse_marker_json(r_res.stdout, "INFINITETALK_DONE=")
        if done_info:
            break
        running_info = _parse_marker_json(r_res.stdout, "INFINITETALK_RUNNING=")
        if running_info:
            detail = running_info.get("comfy_progress") or running_info.get("last_line") or ""
            console.print(
                f"[dim]InfiniteTalk [{cfg.job_id}] running ({running_info.get('elapsed_s')}s): {detail}[/dim]"
            )
            continue
        fail_val = _parse_marker_value(r_res.stdout, "INFINITETALK_FAILED=")
        raise ColabCommandError(
            f"InfiniteTalk failed ({cfg.job_id}):\n{fail_val or r_res.stdout}\nSTDERR:\n{r_res.stderr}"
        )

    if not done_info:
        raise TimeoutError(f"InfiniteTalk exceeded max_wait_sec={max_wait_sec}s ({cfg.job_id}).")

    raw_mp4 = ws["renders_dir"] / f"{cfg.job_id}_raw.mp4"
    download_file(session_name, str(done_info["output_video"]), raw_mp4)
    final_mp4 = _mux_original_audio(raw_mp4, ws["prepared_audio"], ws["final_mp4"])
    contact_jpg = _build_contact_sheet(final_mp4, ws["review_dir"] / f"{cfg.job_id}_contact.jpg")
    manifest = {
        "job_id": cfg.job_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "elapsed_s": round(time.time() - t0, 1),
        "config": cfg.model_dump(mode="json"),
        "gpu_state": boot_state,
        "infinitetalk_stats": done_info,
        "width": ws["width"],
        "height": ws["height"],
        "num_frames": ws["num_frames"],
        "raw_mp4": str(raw_mp4),
        "final_mp4": str(final_mp4),
        "contact_jpg": str(contact_jpg) if contact_jpg else None,
    }
    manifest_json = ws["renders_dir"] / "infinitetalk_manifest.json"
    manifest_json.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {**manifest, "manifest_json": str(manifest_json)}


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


def run_infinitetalk(
    cfg: InfiniteTalkConfig,
    work_root: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "h3-studio",
    dry_run: bool = False,
    max_wait_sec: int = 3600,
) -> dict[str, Any]:
    """Run one InfiniteTalk audio-driven lip-sync clip on Colab."""
    ws = _prepare_clip_workspace(cfg, work_root, dry_run=dry_run)
    if dry_run:
        return {
            "dry_run": True,
            "job_id": cfg.job_id,
            "job_dir": str(ws["job_dir"]),
            "width": ws["width"],
            "height": ws["height"],
            "audio_duration_sec": ws["audio_duration_sec"],
            "num_frames": ws["num_frames"],
            "final_mp4": str(ws["final_mp4"]),
            "bootstrap_script": str(ws["bootstrap_py"]),
            "graph_json": str(ws["graph_json"]),
            "runner_script": str(ws["runner_py"]),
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
        boot_state = _bootstrap_session(session_name, ws["bootstrap_py"])
        return _execute_clip_on_session(
            cfg,
            ws,
            session_name=session_name,
            boot_state=boot_state,
            max_wait_sec=max_wait_sec,
            gdrive_backup_dir="/content/drive/MyDrive/cineforge/renders/infinitetalk",
        )


def run_infinitetalk_batch(
    manifest_path: Path,
    work_root: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = False,
    session_name: str = "h3-studio",
    dry_run: bool = False,
    force: bool = False,
    continue_on_error: bool = True,
    only_jobs: Optional[set[str]] = None,
    resolution: Optional[str] = None,
    quant: Optional[str] = None,
    turbo: Optional[bool] = None,
    max_wait_sec: int = 3600,
) -> dict[str, Any]:
    """Run a queue of InfiniteTalk lip-sync clips nonstop on one warm Colab GPU session."""
    manifest_file = Path(manifest_path).resolve()
    if not manifest_file.is_file():
        raise FileNotFoundError(f"Batch manifest not found: {manifest_file}")
    manifest = InfiniteTalkBatchManifest.model_validate_json(manifest_file.read_text(encoding="utf-8"))
    configs = manifest.resolve_configs(
        manifest_file.parent,
        only_jobs=only_jobs,
        resolution=resolution,
        quant=quant,
        turbo=turbo,
    )
    batch_id = manifest.resolved_batch_id
    summary_path = work_root.resolve() / batch_id / "batch_summary.json"
    summary: dict[str, Any] = {
        "batch_id": batch_id,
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
            ws = _prepare_clip_workspace(cfg, work_root, dry_run=True)
            summary["results"].append({
                "job_id": cfg.job_id,
                "status": "dry_run",
                "width": ws["width"],
                "height": ws["height"],
                "audio_duration_sec": ws["audio_duration_sec"],
                "num_frames": ws["num_frames"],
                "final_mp4": str(ws["final_mp4"]),
                "bootstrap_script": str(ws["bootstrap_py"]),
                "graph_json": str(ws["graph_json"]),
                "runner_script": str(ws["runner_py"]),
            })
        _write_batch_summary(summary_path, summary)
        return summary

    pending: list[tuple[InfiniteTalkConfig, dict[str, Any]]] = []
    for cfg in configs:
        target = Path(cfg.output_path).resolve() if cfg.output_path else (work_root.resolve() / cfg.job_id / "renders" / f"{cfg.job_id}.mp4")
        if not force and target.is_file() and target.stat().st_size > 0:
            summary["results"].append({
                "job_id": cfg.job_id,
                "status": "skipped",
                "final_mp4": str(target),
            })
            continue
        ws = _prepare_clip_workspace(cfg, work_root, dry_run=False)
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
            f"[green]Colab GPU session ready for InfiniteTalk batch '{batch_id}':[/green] "
            f"'{session_name}' ({summary['allocated_gpu']}) | pending={len(pending)} | auto_stop={auto_stop}"
        )
        first_cfg, first_ws = pending[0]
        boot_state = _bootstrap_session(session_name, first_ws["bootstrap_py"])

        for cfg, ws in pending:
            try:
                res = _execute_clip_on_session(
                    cfg,
                    ws,
                    session_name=session_name,
                    boot_state=boot_state,
                    max_wait_sec=max_wait_sec,
                    gdrive_backup_dir=f"/content/drive/MyDrive/cineforge/renders/{batch_id}/infinitetalk",
                )
                summary["results"].append({
                    "job_id": cfg.job_id,
                    "status": "done",
                    "width": ws["width"],
                    "height": ws["height"],
                    "elapsed_s": res["elapsed_s"],
                    "final_mp4": res["final_mp4"],
                    "contact_jpg": res.get("contact_jpg"),
                    "manifest_json": res["manifest_json"],
                })
            except (ColabAuthRequiredError, KeyboardInterrupt):
                _write_batch_summary(summary_path, summary)
                raise
            except Exception as exc:
                summary["results"].append({
                    "job_id": cfg.job_id,
                    "status": "failed",
                    "width": ws["width"],
                    "height": ws["height"],
                    "error": str(exc),
                })
                _write_batch_summary(summary_path, summary)
                if not continue_on_error:
                    raise
                console.print(f"[red]InfiniteTalk job '{cfg.job_id}' failed (continuing):[/red] {exc}")
            _write_batch_summary(summary_path, summary)

    return summary
