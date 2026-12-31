"""Wan2.2-Animate-14B job schema, chunk planner, weight registry, and ComfyUI graph compiler."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Callable, Literal, Optional

from pydantic import BaseModel, Field, model_validator

from h3studio.comfy_graph import _save_video_inputs

AUTO_POSITIVE_POINTS_TOKEN = "__AUTO_POSITIVE_POINTS__"

DEFAULT_WAN_PROMPT = (
    "The character moves naturally following the motion and expressions of the driving video, "
    "with crisp details, natural lighting integration, and stable identity."
)

DEFAULT_WAN_NEGATIVE_PROMPT = (
    "色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，"
    "最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指，画得不好的手部，"
    "画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，"
    "杂乱的背景，三条腿，背景人很多，倒着走"
)

WAN_COMMON_WEIGHTS: dict[str, dict[str, str]] = {
    "clip": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        "comfy_path": "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    },
    "clip_vision": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/clip_vision/clip_vision_h.safetensors",
        "comfy_path": "clip_vision/clip_vision_h.safetensors",
    },
    "vae": {
        "repo_id": "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "filename": "split_files/vae/wan_2.1_vae.safetensors",
        "comfy_path": "vae/wan_2.1_vae.safetensors",
    },
    "lightx2v_lora": {
        "repo_id": "Kijai/WanVideo_comfy",
        "filename": "Lightx2v/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
        "comfy_path": "loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
    },
    "relight_lora": {
        "repo_id": "Kijai/WanVideo_comfy",
        "filename": "LoRAs/Wan22_relight/WanAnimate_relight_lora_fp16.safetensors",
        "comfy_path": "loras/WanAnimate_relight_lora_fp16.safetensors",
    },
}

WAN_FACE_DETECTOR_WEIGHT: dict[str, str] = {
    "repo_id": "facefusion/models-3.0.0",
    "filename": "yoloface_8n.onnx",
}


def face_video_name_for(remote_video: str) -> str:
    """Derive the pre-cropped 512x512 RGB face video filename for a remote source video."""
    return f"{Path(remote_video).stem}_face512.mp4"

WAN_UNET_WEIGHTS: dict[str, dict[str, str]] = {
    "fp8": {
        "repo_id": "Kijai/WanVideo_comfy_fp8_scaled",
        "filename": "Wan22Animate/Wan2_2-Animate-14B_fp8_e4m3fn_scaled_KJ.safetensors",
        "comfy_path": "diffusion_models/Wan2_2-Animate-14B_fp8_e4m3fn_scaled_KJ.safetensors",
    },
    "bf16": {
        "repo_id": "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "filename": "split_files/diffusion_models/wan2.2_animate_14B_bf16.safetensors",
        "comfy_path": "diffusion_models/wan2.2_animate_14B_bf16.safetensors",
    },
    "int8": {
        "repo_id": "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "filename": "split_files/diffusion_models/wan2.2_animate_14B_int8_convrot.safetensors",
        "comfy_path": "diffusion_models/wan2.2_animate_14B_int8_convrot.safetensors",
    },
}

WAN_ANIMATE2_COMMON_WEIGHTS: dict[str, dict[str, str]] = {
    "clip": {
        "repo_id": "Comfy-Org/Wan-Animate-2",
        "filename": "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        "comfy_path": "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    },
    "clip_vision": {
        "repo_id": "Comfy-Org/Wan-Animate-2",
        "filename": "clip_vision/clip_vision_h.safetensors",
        "comfy_path": "clip_vision/clip_vision_h.safetensors",
    },
    "vae": {
        "repo_id": "Comfy-Org/Wan-Animate-2",
        "filename": "vae/Wan2_1_VAE_bf16.safetensors",
        "comfy_path": "vae/Wan2_1_VAE_bf16.safetensors",
    },
    "lightx2v_lora": {
        "repo_id": "Comfy-Org/Wan-Animate-2",
        "filename": "loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
        "comfy_path": "loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
    },
}

WAN_ANIMATE2_UNET_WEIGHTS: dict[str, dict[str, dict[str, str]]] = {
    "distill": {
        "bf16": {
            "repo_id": "Comfy-Org/Wan-Animate-2",
            "filename": "diffusion_models/wan_animate_2_distill_bf16.safetensors",
            "comfy_path": "diffusion_models/wan_animate_2_distill_bf16.safetensors",
        },
        "int8": {
            "repo_id": "Comfy-Org/Wan-Animate-2",
            "filename": "diffusion_models/wan_animate_2_distill_int8_convrot.safetensors",
            "comfy_path": "diffusion_models/wan_animate_2_distill_int8_convrot.safetensors",
        },
    },
    "base": {
        "bf16": {
            "repo_id": "Comfy-Org/Wan-Animate-2",
            "filename": "diffusion_models/wan_animate_2_bf16.safetensors",
            "comfy_path": "diffusion_models/wan_animate_2_bf16.safetensors",
        },
        "int8": {
            "repo_id": "Comfy-Org/Wan-Animate-2",
            "filename": "diffusion_models/wan_animate_2_int8_convrot.safetensors",
            "comfy_path": "diffusion_models/wan_animate_2_int8_convrot.safetensors",
        },
    },
}


def _basename(path_str: str) -> str:
    return path_str.rsplit("/", 1)[-1]


def align_wan_length(frames: int, *, minimum: int = 5, maximum: Optional[int] = None) -> int:
    """Snap frame count up to Wan2.2's 4k + 1 grid (5, 9, 13, ..., 77)."""
    if frames <= 0:
        raise ValueError(f"frames must be positive, got {frames}")
    n = max(minimum, int(frames))
    rem = (n - 1) % 4
    if rem != 0:
        n += 4 - rem
    if maximum is not None:
        n = min(n, maximum)
    return n


def resolve_wan_dimensions(
    src_width: int,
    src_height: int,
    *,
    width: Optional[int] = None,
    height: Optional[int] = None,
    max_side: int = 832,
) -> tuple[int, int]:
    """Resolve WanAnimateToVideo (width, height) as multiples of 16 preserving aspect ratio."""
    if (width is None) != (height is None):
        raise ValueError("Specify both width and height, or omit both to auto-scale from source video.")
    if width is not None and height is not None:
        if width < 128 or height < 128:
            raise ValueError(f"Wan dimensions must be >= 128, got {width}x{height}.")
        if width % 16 != 0 or height % 16 != 0:
            raise ValueError(f"Wan dimensions must be multiples of 16, got {width}x{height}.")
        return int(width), int(height)

    if src_width <= 0 or src_height <= 0:
        raise ValueError(f"Invalid source video dimensions: {src_width}x{src_height}")
    cap = max(128, (int(max_side) // 16) * 16)
    longest = max(src_width, src_height)
    scale = min(1.0, cap / float(longest))
    out_w = max(128, int(round((src_width * scale) / 16.0)) * 16)
    out_h = max(128, int(round((src_height * scale) / 16.0)) * 16)
    return out_w, out_h


def plan_wan_chunks(
    total_frames: int,
    *,
    chunk_frames: int = 77,
    overlap_frames: int = 5,
) -> list[dict[str, int]]:
    """Plan WanAnimateToVideo sliding-window chunks covering total_frames with overlap."""
    if total_frames <= 0:
        raise ValueError(f"total_frames must be positive, got {total_frames}")
    if chunk_frames < 5 or (chunk_frames - 1) % 4 != 0:
        raise ValueError(f"chunk_frames must satisfy 4k+1 >= 5, got {chunk_frames}")
    if overlap_frames < 1 or (overlap_frames - 1) % 4 != 0 or overlap_frames >= chunk_frames:
        raise ValueError(
            f"overlap_frames must satisfy 4k+1 in [1, chunk_frames-1], got {overlap_frames} (chunk={chunk_frames})"
        )

    if total_frames <= chunk_frames:
        length = align_wan_length(total_frames, minimum=5, maximum=chunk_frames)
        return [
            {
                "chunk_index": 0,
                "expected_offset": 0,
                "length": length,
                "overlap": 0,
                "net_new_frames": length,
                "covered_end": length,
            }
        ]

    chunks: list[dict[str, int]] = [
        {
            "chunk_index": 0,
            "expected_offset": 0,
            "length": chunk_frames,
            "overlap": 0,
            "net_new_frames": chunk_frames,
            "covered_end": chunk_frames,
        }
    ]
    covered = chunk_frames
    idx = 1
    while covered < total_frames:
        remaining = total_frames - covered
        needed_len = align_wan_length(remaining + overlap_frames, minimum=overlap_frames + 4, maximum=chunk_frames)
        net_new = needed_len - overlap_frames
        chunks.append(
            {
                "chunk_index": idx,
                "expected_offset": covered,
                "length": needed_len,
                "overlap": overlap_frames,
                "net_new_frames": net_new,
                "covered_end": covered + net_new,
            }
        )
        covered += net_new
        idx += 1
    return chunks


class CharacterSwapJob(BaseModel):
    """Standalone specification for Wan2.2-Animate video character replacement / motion transfer."""

    job_id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    video: str = Field(..., min_length=1)
    character: str = Field(..., min_length=1)
    engine: Literal["animate1", "animate2"] = "animate1"
    animate2_variant: Literal["distill", "base"] = "distill"
    mode: Literal["replace", "move"] = "replace"
    prompt: str = Field(default=DEFAULT_WAN_PROMPT)
    negative_prompt: str = Field(default=DEFAULT_WAN_NEGATIVE_PROMPT)
    pose_prompt: Optional[str] = None
    pose_strength: float = Field(default=1.0, ge=0.0, le=10.0)
    pose_start_percent: float = Field(default=0.0, ge=0.0, le=1.0)
    pose_end_percent: float = Field(default=1.0, ge=0.0, le=1.0)
    reference_image_strength: float = Field(default=1.0, ge=0.0, le=10.0)
    animate2_cache_device: Literal["cpu", "gpu", "none"] = "cpu"
    animate2_cache_dtype: Literal["default", "int8", "int4"] = "int8"

    width: Optional[int] = None
    height: Optional[int] = None
    max_side: int = Field(default=832, ge=256, le=1280)
    fps: int = Field(default=16, ge=8, le=30)
    start_sec: float = Field(default=0.0, ge=0.0)
    duration_sec: Optional[float] = Field(default=None, gt=0.2, le=120.0)

    chunk_frames: int = Field(default=77, ge=17, le=121)
    overlap_frames: int = Field(default=5, ge=1, le=21)

    quant: Literal["auto", "fp8", "bf16", "int8"] = "auto"
    turbo: bool = True
    steps: Optional[int] = Field(default=None, ge=1, le=60)
    cfg: Optional[float] = Field(default=None, ge=1.0, le=12.0)
    shift: float = Field(default=8.0, ge=1.0, le=15.0)
    relight: Optional[bool] = None
    relight_strength: float = Field(default=0.8, ge=0.0, le=1.5)
    lightx2v_strength: float = Field(default=1.0, ge=0.0, le=1.5)
    character_lora: Optional[str] = None
    character_lora_strength: float = Field(default=0.65, ge=0.0, le=1.5)
    seed: int = Field(default=42, ge=0)

    mask_grow: int = Field(default=10, ge=0, le=64)
    mask_block_size: int = Field(default=32, ge=8, le=128)
    sam2_model: str = Field(default="sam2_hiera_base_plus.safetensors", min_length=1)
    target_point: Optional[tuple[float, float]] = None
    positive_points: list[tuple[float, float]] = Field(default_factory=list)
    negative_points: list[tuple[float, float]] = Field(default_factory=list)

    keep_audio: bool = True
    voice_ref: Optional[str] = None
    voice_keep_bg: bool = True
    voice_steps: int = Field(default=25, ge=5, le=100)
    voice_cfg_rate: float = Field(default=0.7, ge=0.0, le=2.0)
    voice_pitch_shift: int = Field(default=0, ge=-24, le=24)
    voice_f0_condition: bool = False
    side_by_side: bool = True

    @model_validator(mode="after")
    def _validate_job(self) -> "CharacterSwapJob":
        if self.pose_start_percent > self.pose_end_percent:
            raise ValueError(
                f"pose_start_percent ({self.pose_start_percent}) must not be greater than "
                f"pose_end_percent ({self.pose_end_percent})."
            )
        if self.engine == "animate2":
            if "mode" not in self.model_fields_set:
                self.mode = "move"
            if self.mode != "move":
                raise ValueError(
                    "Wan2.2-Animate-2 (engine='animate2') supports end-to-end motion transfer (mode='move') "
                    "without background_video/character_mask; use mode='move' or switch to engine='animate1' "
                    "for SAM2 replace mode."
                )
            if "chunk_frames" not in self.model_fields_set:
                self.chunk_frames = 81
            if "overlap_frames" not in self.model_fields_set:
                self.overlap_frames = 1
            if self.overlap_frames != 1:
                raise ValueError(
                    "Wan2.2-Animate-2 (WanAnimate2ToVideo) uses a fixed 1-frame continue_motion overlap; "
                    "omit overlap_frames or set overlap_frames=1."
                )
            if "shift" not in self.model_fields_set:
                self.shift = 5.0
            if "prompt" not in self.model_fields_set:
                self.prompt = ""
        elif len(self.prompt.strip()) < 1:
            raise ValueError("prompt must be non-empty for engine='animate1'.")

        if (self.width is None) != (self.height is None):
            raise ValueError("Specify both width and height, or omit both to auto-scale from source video.")
        if self.width is not None and self.height is not None:
            if self.width < 128 or self.height < 128 or self.width % 16 != 0 or self.height % 16 != 0:
                raise ValueError(f"width/height must be multiples of 16 >= 128, got {self.width}x{self.height}.")
        if (self.chunk_frames - 1) % 4 != 0:
            raise ValueError(f"chunk_frames must satisfy 4k+1 (e.g. 49, 65, 77, 81), got {self.chunk_frames}.")
        if (self.overlap_frames - 1) % 4 != 0 or self.overlap_frames >= self.chunk_frames:
            raise ValueError(
                f"overlap_frames must satisfy 4k+1 and be < chunk_frames, got {self.overlap_frames}."
            )
        if self.target_point is not None:
            nx, ny = self.target_point
            if not (0.0 <= nx <= 1.0 and 0.0 <= ny <= 1.0):
                raise ValueError(f"target_point must be normalized in [0, 1], got {self.target_point}.")
        for pt in self.positive_points:
            if not (0.0 <= pt[0] <= 1.0 and 0.0 <= pt[1] <= 1.0):
                raise ValueError(f"positive_points must be normalized in [0, 1], got {pt}.")
        for pt in self.negative_points:
            if not (0.0 <= pt[0] <= 1.0 and 0.0 <= pt[1] <= 1.0):
                raise ValueError(f"negative_points must be normalized in [0, 1], got {pt}.")
        if self.voice_ref is not None and not self.keep_audio:
            raise ValueError("Cannot set voice_ref when keep_audio=False; enable keep_audio to keep swapped voice.")
        return self

    def effective_positive_points(self) -> list[tuple[float, float]]:
        """Return ordered deduplicated positive SAM2 anchor points (target_point + positive_points)."""
        merged: list[tuple[float, float]] = []
        for pt in ([self.target_point] if self.target_point is not None else []) + list(self.positive_points):
            if pt not in merged:
                merged.append(pt)
        return merged

    def effective_animate2_variant(self) -> Literal["distill", "base"]:
        """Return active Wan2.2-Animate-2 UNET variant ('distill' or 'base')."""
        if not self.turbo:
            return "base"
        return self.animate2_variant

    def effective_relight(self) -> bool:
        """Use Relighting LoRA by default in animate1 replace mode; disabled in animate2/move."""
        if self.engine == "animate2":
            return False
        if self.relight is not None:
            return bool(self.relight)
        return self.mode == "replace"

    def effective_steps(self) -> int:
        if self.steps is not None:
            return int(self.steps)
        if self.engine == "animate2":
            if self.effective_animate2_variant() == "distill":
                return 10
            return 6 if self.turbo else 20
        return 6 if self.turbo else 20

    def effective_sampler(self) -> str:
        if self.engine == "animate2":
            return "lcm" if self.turbo else "euler"
        return "euler"

    def effective_cfg(self) -> float:
        if self.cfg is not None:
            return float(self.cfg)
        # Official Wan2.2-Animate uses guide_scale=1.0 even without turbo; higher CFG amplifies
        # ComfyUI's negative black face_video (-1.0) against bright RGB crops and warps faces.
        return 1.0

    def resolve_path(self, base_dir: Path, path_str: str) -> Path:
        p = Path(path_str)
        return p if p.is_absolute() else (base_dir / p).resolve()


def resolve_wan_quant_key(quant: str, *, engine: str = "animate1") -> str:
    if engine == "animate2":
        return "bf16" if quant == "bf16" else "int8"
    return quant if quant in WAN_UNET_WEIGHTS else "fp8"


def required_wan_weights(job: CharacterSwapJob, quant: str) -> list[dict[str, str]]:
    """Return deduplicated HuggingFace weight specs required for this Wan2.2-Animate job."""
    if job.engine == "animate2":
        variant = job.effective_animate2_variant()
        q_key = resolve_wan_quant_key(quant, engine="animate2")
        specs: list[dict[str, str]] = [
            WAN_ANIMATE2_UNET_WEIGHTS[variant][q_key],
            WAN_ANIMATE2_COMMON_WEIGHTS["clip"],
            WAN_ANIMATE2_COMMON_WEIGHTS["clip_vision"],
            WAN_ANIMATE2_COMMON_WEIGHTS["vae"],
        ]
        if variant == "base" and job.turbo and job.lightx2v_strength > 0:
            specs.append(WAN_ANIMATE2_COMMON_WEIGHTS["lightx2v_lora"])
        return [dict(s) for s in specs]

    q_key = resolve_wan_quant_key(quant, engine="animate1")
    specs = [
        WAN_UNET_WEIGHTS[q_key],
        WAN_COMMON_WEIGHTS["clip"],
        WAN_COMMON_WEIGHTS["clip_vision"],
        WAN_COMMON_WEIGHTS["vae"],
    ]
    if job.turbo and job.lightx2v_strength > 0:
        specs.append(WAN_COMMON_WEIGHTS["lightx2v_lora"])
    if job.effective_relight() and job.relight_strength > 0:
        specs.append(WAN_COMMON_WEIGHTS["relight_lora"])
    return [dict(s) for s in specs]


def normalized_point_to_pixel(nx: float, ny: float, width: int, height: int) -> tuple[int, int]:
    """Convert normalized [0, 1] coordinates into clamped pixel (x, y) coordinates."""
    return (
        max(0, min(width - 1, int(round(nx * (width - 1))))),
        max(0, min(height - 1, int(round(ny * (height - 1))))),
    )


def _normalized_points_to_json(points: list[tuple[float, float]], width: int, height: int) -> str:
    coords = [
        {"x": px, "y": py}
        for nx, ny in points
        for px, py in (normalized_point_to_pixel(nx, ny, width, height),)
    ]
    return json.dumps(coords)


def _add_sam2_mask_nodes(
    alloc: Callable[[str, dict[str, Any]], str],
    scaled_vid_id: str,
    job: CharacterSwapJob,
    width: int,
    height: int,
    *,
    include_draw_bg: bool = True,
) -> tuple[str, Optional[str]]:
    """Attach SAM2 segmentation + GrowMask + BlockifyMask (+ optional DrawMaskOnImage) nodes."""
    sam2_loader_id = alloc(
        "DownloadAndLoadSAM2Model",
        {
            "model": job.sam2_model,
            "segmentor": "video",
            "device": "cuda",
            "precision": "fp16",
        },
    )
    pos_pts = job.effective_positive_points()
    pos_pts_str = (
        _normalized_points_to_json(pos_pts, width, height)
        if pos_pts
        else AUTO_POSITIVE_POINTS_TOKEN
    )
    pos_pts_id = alloc("PrimitiveString", {"value": pos_pts_str})

    sam2_inputs: dict[str, Any] = {
        "sam2_model": [sam2_loader_id, 0],
        "image": [scaled_vid_id, 0],
        "keep_model_loaded": False,
        "coordinates_positive": [pos_pts_id, 0],
        "individual_objects": False,
    }
    if job.negative_points:
        neg_pts_id = alloc(
            "PrimitiveString",
            {"value": _normalized_points_to_json(job.negative_points, width, height)},
        )
        sam2_inputs["coordinates_negative"] = [neg_pts_id, 0]

    sam2_seg_id = alloc("Sam2Segmentation", sam2_inputs)
    grow_mask_id = alloc(
        "GrowMask",
        {
            "mask": [sam2_seg_id, 0],
            "expand": int(job.mask_grow),
            "tapered_corners": True,
        },
    )
    block_mask_id = alloc(
        "BlockifyMask",
        {
            "masks": [grow_mask_id, 0],
            "block_size": int(job.mask_block_size),
            "device": "gpu",
        },
    )
    draw_bg_id: Optional[str] = None
    if include_draw_bg:
        draw_bg_id = alloc(
            "DrawMaskOnImage",
            {
                "image": [scaled_vid_id, 0],
                "mask": [block_mask_id, 0],
                "color": "0, 0, 0",
                "device": "gpu",
            },
        )
    return block_mask_id, draw_bg_id


def build_wan_animate2_comfy_prompt(
    job: CharacterSwapJob,
    *,
    quant: str,
    remote_video: str,
    remote_character: str,
    width: int,
    height: int,
    total_frames: int,
    has_audio: bool = True,
    clip_vision_crop: Literal["none", "center"] = "none",
    remote_character_lora: Optional[str] = None,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, dict[str, Any]]:
    """Compile a CharacterSwapJob into a native ComfyUI /prompt API graph using WanAnimate2ToVideo."""
    if total_frames <= 0 or total_frames > 4096:
        raise ValueError(
            f"total_frames must be in [1, 4096] for ComfyUI Wan2.2-Animate-2 (got {total_frames}); "
            "trim the clip with --duration or lower --fps."
        )
    variant = job.effective_animate2_variant()
    q_key = resolve_wan_quant_key(quant, engine="animate2")
    unet_name = _basename(WAN_ANIMATE2_UNET_WEIGHTS[variant][q_key]["comfy_path"])
    clip_name = _basename(WAN_ANIMATE2_COMMON_WEIGHTS["clip"]["comfy_path"])
    clip_vision_name = _basename(WAN_ANIMATE2_COMMON_WEIGHTS["clip_vision"]["comfy_path"])
    vae_name = _basename(WAN_ANIMATE2_COMMON_WEIGHTS["vae"]["comfy_path"])
    lightx2v_name = _basename(WAN_ANIMATE2_COMMON_WEIGHTS["lightx2v_lora"]["comfy_path"])

    steps = job.effective_steps()
    cfg = job.effective_cfg()
    sampler_name = job.effective_sampler()
    chunks = plan_wan_chunks(
        total_frames,
        chunk_frames=job.chunk_frames,
        overlap_frames=1,
    )

    graph: dict[str, dict[str, Any]] = {}
    next_id = 1

    def alloc(class_type: str, inputs: dict[str, Any]) -> str:
        nonlocal next_id
        nid = str(next_id)
        next_id += 1
        graph[nid] = {"class_type": class_type, "inputs": inputs}
        return nid

    # 1. Core model loaders (Wan2.2-Animate-2-14B + UMT5 + CLIP Vision + Wan VAE)
    unet_id = alloc(
        "UNETLoader",
        {
            "unet_name": unet_name,
            "weight_dtype": "default",
        },
    )
    clip_id = alloc(
        "CLIPLoader",
        {
            "clip_name": clip_name,
            "type": "wan",
            "device": "default",
        },
    )
    vae_id = alloc("VAELoader", {"vae_name": vae_name})
    clip_vision_id = alloc("CLIPVisionLoader", {"clip_name": clip_vision_name})

    model_ref: list[Any] = [unet_id, 0]
    if variant == "base" and job.turbo and job.lightx2v_strength > 0:
        lora_fast_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": model_ref,
                "lora_name": lightx2v_name,
                "strength_model": float(job.lightx2v_strength),
            },
        )
        model_ref = [lora_fast_id, 0]

    if remote_character_lora and job.character_lora_strength > 0:
        lora_char_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": model_ref,
                "lora_name": _basename(remote_character_lora),
                "strength_model": float(job.character_lora_strength),
            },
        )
        model_ref = [lora_char_id, 0]

    if job.animate2_cache_device != "none":
        cache_id = alloc(
            "WanAnimate2Cache",
            {
                "model": model_ref,
                "device": job.animate2_cache_device,
                "dtype": job.animate2_cache_dtype,
            },
        )
        model_ref = [cache_id, 0]

    # Wire ModelSamplingSD3 BEFORE BasicScheduler so shift governs sigma calculation.
    sd3_id = alloc(
        "ModelSamplingSD3",
        {
            "model": model_ref,
            "shift": float(job.shift),
        },
    )
    model_ref = [sd3_id, 0]

    # 2. Text conditioning & reference/pose image encodings (no DWPose, face crop, or SAM2)
    pos_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.prompt})
    neg_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.negative_prompt})
    pos_pose_id: Optional[str] = None
    if job.pose_prompt is not None and job.pose_prompt.strip():
        pos_pose_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.pose_prompt})

    char_loader_id = alloc("LoadImage", {"image": remote_character})
    clip_vis_enc_id = alloc(
        "CLIPVisionEncode",
        {
            "clip_vision": [clip_vision_id, 0],
            "image": [char_loader_id, 0],
            "crop": clip_vision_crop,
        },
    )

    vid_loader_id = alloc("LoadVideo", {"file": remote_video})
    vid_comp_id = alloc("GetVideoComponents", {"video": [vid_loader_id, 0]})
    scaled_vid_id = alloc(
        "ImageScale",
        {
            "image": [vid_comp_id, 0],
            "upscale_method": "lanczos",
            "width": int(width),
            "height": int(height),
            "crop": "center",
        },
    )
    pose_f0_id = alloc(
        "ImageFromBatch",
        {
            "image": [scaled_vid_id, 0],
            "batch_index": 0,
            "length": 1,
        },
    )
    pose_clip_vis_enc_id = alloc(
        "CLIPVisionEncode",
        {
            "clip_vision": [clip_vision_id, 0],
            "image": [pose_f0_id, 0],
            "crop": "none",
        },
    )

    # 3. Shared sampler & sigma schedule
    sampler_select_id = alloc("KSamplerSelect", {"sampler_name": sampler_name})
    scheduler_id = alloc(
        "BasicScheduler",
        {
            "model": model_ref,
            "scheduler": "simple",
            "steps": int(steps),
            "denoise": 1.0,
        },
    )

    # 4. Native WanAnimate2ToVideo sliding-window chunk chain (fixed 1-frame continue_motion overlap)
    accumulated_images_ref: Optional[list[Any]] = None
    prev_wan_id: Optional[str] = None

    for chunk in chunks:
        c_idx = chunk["chunk_index"]
        wan_inputs: dict[str, Any] = {
            "positive": [pos_id, 0],
            "negative": [neg_id, 0],
            "vae": [vae_id, 0],
            "width": int(width),
            "height": int(height),
            "length": int(chunk["length"]),
            "batch_size": 1,
            "reference_image": [char_loader_id, 0],
            "pose_video": [scaled_vid_id, 0],
            "clip_vision_output": [clip_vis_enc_id, 0],
            "clip_vision_output_pose": [pose_clip_vis_enc_id, 0],
            "video_frame_offset": 0 if prev_wan_id is None else [prev_wan_id, 5],
            "pose_strength": float(job.pose_strength),
            "pose_start_percent": float(job.pose_start_percent),
            "pose_end_percent": float(job.pose_end_percent),
            "reference_image_strength": float(job.reference_image_strength),
        }
        if pos_pose_id is not None:
            wan_inputs["positive_pose"] = [pos_pose_id, 0]
        if accumulated_images_ref is not None:
            wan_inputs["continue_motion"] = accumulated_images_ref

        wan_id = alloc("WanAnimate2ToVideo", wan_inputs)
        sampler_id = alloc(
            "SamplerCustom",
            {
                "model": model_ref,
                "add_noise": True,
                "noise_seed": int(job.seed + c_idx),
                "cfg": float(cfg),
                "positive": [wan_id, 0],
                "negative": [wan_id, 1],
                "sampler": [sampler_select_id, 0],
                "sigmas": [scheduler_id, 0],
                "latent_image": [wan_id, 2],
            },
        )
        trim_lat_id = alloc(
            "TrimVideoLatent",
            {
                "samples": [sampler_id, 0],
                "trim_amount": [wan_id, 3],
            },
        )
        vae_dec_id = alloc(
            "VAEDecode",
            {
                "samples": [trim_lat_id, 0],
                "vae": [vae_id, 0],
            },
        )
        trim_img_id = alloc(
            "ImageFromBatch",
            {
                "image": [vae_dec_id, 0],
                "batch_index": [wan_id, 4],
                "length": 4096,
            },
        )

        if accumulated_images_ref is None:
            accumulated_images_ref = [trim_img_id, 0]
        else:
            batch_id = alloc(
                "ImageBatch",
                {
                    "image1": accumulated_images_ref,
                    "image2": [trim_img_id, 0],
                },
            )
            accumulated_images_ref = [batch_id, 0]
        prev_wan_id = wan_id

    assert accumulated_images_ref is not None

    # 5. Trim any trailing padded frames to exact source frame count & encode MP4
    final_images_ref = accumulated_images_ref
    if chunks[-1]["covered_end"] != total_frames:
        final_slice_id = alloc(
            "ImageFromBatch",
            {
                "image": accumulated_images_ref,
                "batch_index": 0,
                "length": int(total_frames),
            },
        )
        final_images_ref = [final_slice_id, 0]
    create_inputs: dict[str, Any] = {
        "images": final_images_ref,
        "fps": float(job.fps),
    }
    if has_audio:
        create_inputs["audio"] = [vid_comp_id, 1]
    create_vid_id = alloc("CreateVideo", create_inputs)
    alloc(
        "SaveVideo",
        _save_video_inputs(
            [create_vid_id, 0],
            filename_prefix=f"wan_swap/{job.job_id}",
            object_info=object_info,
        ),
    )

    return graph


def build_wan_animate_comfy_prompt(
    job: CharacterSwapJob,
    *,
    quant: str,
    remote_video: str,
    remote_character: str,
    width: int,
    height: int,
    total_frames: int,
    has_audio: bool = True,
    clip_vision_crop: Literal["none", "center"] = "none",
    remote_face_video: Optional[str] = None,
    remote_character_lora: Optional[str] = None,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, dict[str, Any]]:
    """Compile a CharacterSwapJob into a ComfyUI /prompt API graph for Wan2.2-Animate (v1 or v2)."""
    if job.engine == "animate2":
        return build_wan_animate2_comfy_prompt(
            job,
            quant=quant,
            remote_video=remote_video,
            remote_character=remote_character,
            width=width,
            height=height,
            total_frames=total_frames,
            has_audio=has_audio,
            clip_vision_crop=clip_vision_crop,
            remote_character_lora=remote_character_lora,
            object_info=object_info,
        )
    if total_frames <= 0 or total_frames > 4096:
        raise ValueError(
            f"total_frames must be in [1, 4096] for ComfyUI Wan2.2-Animate (got {total_frames}); "
            "trim the clip with --duration or lower --fps."
        )
    q_key = resolve_wan_quant_key(quant, engine="animate1")
    unet_name = _basename(WAN_UNET_WEIGHTS[q_key]["comfy_path"])
    clip_name = _basename(WAN_COMMON_WEIGHTS["clip"]["comfy_path"])
    clip_vision_name = _basename(WAN_COMMON_WEIGHTS["clip_vision"]["comfy_path"])
    vae_name = _basename(WAN_COMMON_WEIGHTS["vae"]["comfy_path"])
    lightx2v_name = _basename(WAN_COMMON_WEIGHTS["lightx2v_lora"]["comfy_path"])
    relight_name = _basename(WAN_COMMON_WEIGHTS["relight_lora"]["comfy_path"])

    steps = job.effective_steps()
    cfg = job.effective_cfg()
    use_relight = job.effective_relight() and job.relight_strength > 0
    chunks = plan_wan_chunks(
        total_frames,
        chunk_frames=job.chunk_frames,
        overlap_frames=job.overlap_frames,
    )
    detect_resolution = max(256, min(width, height))

    graph: dict[str, dict[str, Any]] = {}
    next_id = 1

    def alloc(class_type: str, inputs: dict[str, Any]) -> str:
        nonlocal next_id
        nid = str(next_id)
        next_id += 1
        graph[nid] = {"class_type": class_type, "inputs": inputs}
        return nid

    # 1. Core model loaders (Wan2.2-Animate-14B + UMT5 + CLIP Vision + Wan VAE)
    unet_id = alloc(
        "UNETLoader",
        {
            "unet_name": unet_name,
            "weight_dtype": "default",
        },
    )
    clip_id = alloc(
        "CLIPLoader",
        {
            "clip_name": clip_name,
            "type": "wan",
            "device": "default",
        },
    )
    vae_id = alloc("VAELoader", {"vae_name": vae_name})
    clip_vision_id = alloc("CLIPVisionLoader", {"clip_name": clip_vision_name})

    model_ref: list[Any] = [unet_id, 0]
    if job.turbo and job.lightx2v_strength > 0:
        lora_fast_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": model_ref,
                "lora_name": lightx2v_name,
                "strength_model": float(job.lightx2v_strength),
            },
        )
        model_ref = [lora_fast_id, 0]

    if use_relight:
        lora_relight_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": model_ref,
                "lora_name": relight_name,
                "strength_model": float(job.relight_strength),
            },
        )
        model_ref = [lora_relight_id, 0]

    if remote_character_lora and job.character_lora_strength > 0:
        lora_char_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": model_ref,
                "lora_name": _basename(remote_character_lora),
                "strength_model": float(job.character_lora_strength),
            },
        )
        model_ref = [lora_char_id, 0]

    sd3_id = alloc(
        "ModelSamplingSD3",
        {
            "model": model_ref,
            "shift": float(job.shift),
        },
    )
    model_ref = [sd3_id, 0]

    # 2. Text conditioning & reference character image encoding
    pos_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.prompt})
    neg_id = alloc("CLIPTextEncode", {"clip": [clip_id, 0], "text": job.negative_prompt})

    char_loader_id = alloc("LoadImage", {"image": remote_character})
    clip_vis_enc_id = alloc(
        "CLIPVisionEncode",
        {
            "clip_vision": [clip_vision_id, 0],
            "image": [char_loader_id, 0],
            "crop": clip_vision_crop,
        },
    )

    # 3. Source video decode, resize, and pose/face preprocessing
    vid_loader_id = alloc("LoadVideo", {"file": remote_video})
    vid_comp_id = alloc("GetVideoComponents", {"video": [vid_loader_id, 0]})
    scaled_vid_id = alloc(
        "ImageScale",
        {
            "image": [vid_comp_id, 0],
            "upscale_method": "lanczos",
            "width": int(width),
            "height": int(height),
            "crop": "center",
        },
    )

    face_vid_name = remote_face_video or face_video_name_for(remote_video)
    face_vid_loader_id = alloc("LoadVideo", {"file": face_vid_name})
    face_vid_comp_id = alloc("GetVideoComponents", {"video": [face_vid_loader_id, 0]})

    pose_pre_id = alloc(
        "DWPreprocessor",
        {
            "image": [scaled_vid_id, 0],
            "detect_hand": "enable",
            "detect_body": "enable",
            "detect_face": "disable",
            "resolution": int(detect_resolution),
            "bbox_detector": "yolox_l.onnx",
            "pose_estimator": "dw-ll_ucoco_384_bs5.torchscript.pt",
            "scale_stick_for_xinsr_cn": "disable",
        },
    )

    # 4. Replace-mode SAM2 foreground masking + background video erasure
    bg_video_ref: Optional[list[Any]] = None
    char_mask_ref: Optional[list[Any]] = None
    if job.mode == "replace":
        block_mask_id, draw_bg_id = _add_sam2_mask_nodes(
            alloc,
            scaled_vid_id,
            job,
            width,
            height,
            include_draw_bg=True,
        )
        assert draw_bg_id is not None
        char_mask_ref = [block_mask_id, 0]
        bg_video_ref = [draw_bg_id, 0]

    # 5. Native WanAnimateToVideo sliding-window chunk chain
    accumulated_images_ref: Optional[list[Any]] = None
    prev_wan_id: Optional[str] = None

    for chunk in chunks:
        c_idx = chunk["chunk_index"]
        wan_inputs: dict[str, Any] = {
            "positive": [pos_id, 0],
            "negative": [neg_id, 0],
            "vae": [vae_id, 0],
            "width": int(width),
            "height": int(height),
            "length": int(chunk["length"]),
            "batch_size": 1,
            "clip_vision_output": [clip_vis_enc_id, 0],
            "reference_image": [char_loader_id, 0],
            "face_video": [face_vid_comp_id, 0],
            "pose_video": [pose_pre_id, 0],
            "continue_motion_max_frames": int(job.overlap_frames),
            "video_frame_offset": 0 if prev_wan_id is None else [prev_wan_id, 5],
        }
        if bg_video_ref is not None and char_mask_ref is not None:
            wan_inputs["background_video"] = bg_video_ref
            wan_inputs["character_mask"] = char_mask_ref
        if accumulated_images_ref is not None:
            wan_inputs["continue_motion"] = accumulated_images_ref

        wan_id = alloc("WanAnimateToVideo", wan_inputs)
        ks_id = alloc(
            "KSampler",
            {
                "model": model_ref,
                "seed": int(job.seed + c_idx),
                "steps": int(steps),
                "cfg": float(cfg),
                "sampler_name": "euler",
                "scheduler": "simple",
                "positive": [wan_id, 0],
                "negative": [wan_id, 1],
                "latent_image": [wan_id, 2],
                "denoise": 1.0,
            },
        )
        trim_lat_id = alloc(
            "TrimVideoLatent",
            {
                "samples": [ks_id, 0],
                "trim_amount": [wan_id, 3],
            },
        )
        vae_dec_id = alloc(
            "VAEDecode",
            {
                "samples": [trim_lat_id, 0],
                "vae": [vae_id, 0],
            },
        )
        trim_img_id = alloc(
            "ImageFromBatch",
            {
                "image": [vae_dec_id, 0],
                "batch_index": [wan_id, 4],
                "length": 4096,
            },
        )

        if accumulated_images_ref is None:
            accumulated_images_ref = [trim_img_id, 0]
        else:
            batch_id = alloc(
                "ImageBatch",
                {
                    "image1": accumulated_images_ref,
                    "image2": [trim_img_id, 0],
                },
            )
            accumulated_images_ref = [batch_id, 0]
        prev_wan_id = wan_id

    assert accumulated_images_ref is not None

    # 6. Trim any trailing padded frames to exact source frame count & encode MP4
    final_images_ref = accumulated_images_ref
    if chunks[-1]["covered_end"] != total_frames:
        final_slice_id = alloc(
            "ImageFromBatch",
            {
                "image": accumulated_images_ref,
                "batch_index": 0,
                "length": int(total_frames),
            },
        )
        final_images_ref = [final_slice_id, 0]
    create_inputs: dict[str, Any] = {
        "images": final_images_ref,
        "fps": float(job.fps),
    }
    if has_audio:
        create_inputs["audio"] = [vid_comp_id, 1]
    create_vid_id = alloc("CreateVideo", create_inputs)
    alloc(
        "SaveVideo",
        _save_video_inputs(
            [create_vid_id, 0],
            filename_prefix=f"wan_swap/{job.job_id}",
            object_info=object_info,
        ),
    )

    return graph


def build_wan_mask_preview_comfy_prompt(
    job: CharacterSwapJob,
    *,
    remote_video: str,
    width: int,
    height: int,
    total_frames: int,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, dict[str, Any]]:
    """Compile a SAM2-only ComfyUI /prompt graph that exports the blockified mask video."""
    if job.mode != "replace":
        raise ValueError("Mask preview is only applicable to replace mode (move mode does not run SAM2).")
    if total_frames <= 0 or total_frames > 4096:
        raise ValueError(
            f"total_frames must be in [1, 4096] for ComfyUI SAM2 mask preview (got {total_frames}); "
            "trim the clip with --duration or lower --fps."
        )

    graph: dict[str, dict[str, Any]] = {}
    next_id = 1

    def alloc(class_type: str, inputs: dict[str, Any]) -> str:
        nonlocal next_id
        nid = str(next_id)
        next_id += 1
        graph[nid] = {"class_type": class_type, "inputs": inputs}
        return nid

    vid_loader_id = alloc("LoadVideo", {"file": remote_video})
    vid_comp_id = alloc("GetVideoComponents", {"video": [vid_loader_id, 0]})
    scaled_vid_id = alloc(
        "ImageScale",
        {
            "image": [vid_comp_id, 0],
            "upscale_method": "lanczos",
            "width": int(width),
            "height": int(height),
            "crop": "center",
        },
    )
    block_mask_id, _ = _add_sam2_mask_nodes(
        alloc,
        scaled_vid_id,
        job,
        width,
        height,
        include_draw_bg=False,
    )
    mask_img_id = alloc("MaskToImage", {"mask": [block_mask_id, 0]})
    create_vid_id = alloc(
        "CreateVideo",
        {
            "images": [mask_img_id, 0],
            "fps": float(job.fps),
        },
    )
    alloc(
        "SaveVideo",
        _save_video_inputs(
            [create_vid_id, 0],
            filename_prefix=f"wan_mask_preview/{job.job_id}",
            object_info=object_info,
        ),
    )
    return graph
