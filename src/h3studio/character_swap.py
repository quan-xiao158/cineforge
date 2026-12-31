"""Standalone Wan2.2-Animate video character replacement workflow & Colab GPU orchestrator."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Literal, Optional

import numpy as np
from PIL import Image, ImageDraw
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
from h3studio.media import (
    extract_multi_keyframes,
    ffmpeg_bin,
    ffprobe_bin,
    file_sha256,
    probe_media,
)
from h3studio.wan_animate import (
    CharacterSwapJob,
    build_wan_animate_comfy_prompt,
    build_wan_mask_preview_comfy_prompt,
    face_video_name_for,
    normalized_point_to_pixel,
    plan_wan_chunks,
    required_wan_weights,
    resolve_wan_dimensions,
    resolve_wan_quant_key,
)
from h3studio.wan_remote_payloads import (
    generate_wan_bootstrap_script,
    generate_wan_face_refine_script,
    generate_wan_render_script,
    generate_wan_voice_swap_script,
)

console = Console()


def parse_point_option(raw: str) -> tuple[float, float]:
    """Parse a normalized 'x,y' coordinate string (0..1) into a float tuple."""
    parts = [p.strip() for p in raw.split(",")]
    if len(parts) != 2:
        raise ValueError(f"Point must be formatted as 'x,y' (e.g. '0.5,0.45'), got '{raw}'.")
    try:
        x, y = float(parts[0]), float(parts[1])
    except ValueError as exc:
        raise ValueError(f"Point coordinates must be numeric ('x,y'), got '{raw}'.") from exc
    if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
        raise ValueError(f"Point coordinates must be normalized in [0, 1], got ({x}, {y}).")
    return (x, y)


def slugify_job_id(video_path: Path, character_path: Path) -> str:
    """Build a safe job_id slug from video and character file stems."""
    raw = f"{video_path.stem}_{character_path.stem}"
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", raw).strip("_-")
    return slug[:64] or "char_swap"


def load_character_swap_job(job_json_path: Path) -> tuple[CharacterSwapJob, Path]:
    """Load and validate a swap_job.json file, returning (CharacterSwapJob, job_dir)."""
    resolved = job_json_path.resolve()
    if not resolved.is_file():
        raise FileNotFoundError(f"Character swap job file not found: {resolved}")
    raw = json.loads(resolved.read_text(encoding="utf-8"))
    job = CharacterSwapJob.model_validate(raw)
    return job, resolved.parent


def init_character_swap_job(
    swaps_root: Path,
    *,
    video_path: Path,
    character_path: Path,
    job_id: Optional[str] = None,
    engine: str = "animate1",
    animate2_variant: str = "distill",
    mode: Optional[str] = None,
    prompt: Optional[str] = None,
    pose_prompt: Optional[str] = None,
    pose_strength: float = 1.0,
    pose_start_percent: float = 0.0,
    pose_end_percent: float = 1.0,
    reference_image_strength: float = 1.0,
    animate2_cache_device: str = "cpu",
    animate2_cache_dtype: str = "int8",
    max_side: int = 832,
    fps: int = 16,
    start_sec: float = 0.0,
    duration_sec: Optional[float] = None,
    quant: str = "auto",
    turbo: bool = True,
    relight: Optional[bool] = None,
    relight_strength: float = 0.8,
    character_lora: Optional[Path | str] = None,
    character_lora_strength: float = 0.65,
    seed: int = 42,
    target_point: Optional[tuple[float, float]] = None,
    positive_points: Optional[list[tuple[float, float]]] = None,
    negative_points: Optional[list[tuple[float, float]]] = None,
    keep_audio: bool = True,
    voice_ref: Optional[Path] = None,
    voice_keep_bg: bool = True,
    voice_steps: int = 25,
    voice_cfg_rate: float = 0.7,
    voice_pitch_shift: int = 0,
    voice_f0_condition: bool = False,
    side_by_side: bool = True,
) -> tuple[CharacterSwapJob, Path]:
    """Create a standalone swap workspace under swaps/<job_id>/ and write swap_job.json."""
    resolved_video = video_path.resolve()
    resolved_char = character_path.resolve()
    if not resolved_video.is_file():
        raise FileNotFoundError(f"Source video not found: {resolved_video}")
    if not resolved_char.is_file():
        raise FileNotFoundError(f"Reference character image not found: {resolved_char}")
    resolved_voice: Optional[Path] = None
    if voice_ref is not None:
        resolved_voice = voice_ref.resolve()
        if not resolved_voice.is_file():
            raise FileNotFoundError(f"Voice reference file not found: {resolved_voice}")
    char_lora_value: Optional[str] = None
    if character_lora is not None:
        if _is_remote_colab_path(str(character_lora)):
            char_lora_value = str(character_lora).strip()
        else:
            resolved_char_lora = Path(character_lora).resolve()
            if not resolved_char_lora.is_file():
                raise FileNotFoundError(f"Character LoRA file not found: {resolved_char_lora}")
            char_lora_value = str(resolved_char_lora)

    resolved_mode = mode if mode is not None else ("move" if engine == "animate2" else "replace")
    jid = job_id or slugify_job_id(resolved_video, resolved_char)
    kwargs: dict[str, Any] = {
        "job_id": jid,
        "video": str(resolved_video),
        "character": str(resolved_char),
        "engine": engine,
        "animate2_variant": animate2_variant,
        "mode": resolved_mode,
        "pose_prompt": pose_prompt,
        "pose_strength": pose_strength,
        "pose_start_percent": pose_start_percent,
        "pose_end_percent": pose_end_percent,
        "reference_image_strength": reference_image_strength,
        "animate2_cache_device": animate2_cache_device,
        "animate2_cache_dtype": animate2_cache_dtype,
        "max_side": max_side,
        "fps": fps,
        "start_sec": start_sec,
        "duration_sec": duration_sec,
        "quant": quant,
        "turbo": turbo,
        "relight": relight,
        "relight_strength": relight_strength,
        "character_lora": char_lora_value,
        "character_lora_strength": character_lora_strength,
        "seed": seed,
        "target_point": target_point,
        "positive_points": positive_points or [],
        "negative_points": negative_points or [],
        "keep_audio": keep_audio,
        "voice_ref": str(resolved_voice) if resolved_voice is not None else None,
        "voice_keep_bg": voice_keep_bg,
        "voice_steps": voice_steps,
        "voice_cfg_rate": voice_cfg_rate,
        "voice_pitch_shift": voice_pitch_shift,
        "voice_f0_condition": voice_f0_condition,
        "side_by_side": side_by_side,
    }
    if prompt is not None:
        kwargs["prompt"] = prompt

    # Validate before creating workspace directories to prevent stray folders on invalid input.
    job = CharacterSwapJob(**kwargs)
    job_dir = (swaps_root / job.job_id).resolve()
    for sub in ("inputs", "renders", "review", "final", ".build"):
        (job_dir / sub).mkdir(parents=True, exist_ok=True)

    job_json = job_dir / "swap_job.json"
    job_json.write_text(
        json.dumps(job.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return job, job_dir


def normalize_character_image(
    src_image: Path,
    out_png: Path,
    *,
    target_width: Optional[int] = None,
    target_height: Optional[int] = None,
) -> Path:
    """Convert character image to RGB PNG; letterbox-pad with border median when target aspect differs.

    WanAnimateToVideo internally applies ``common_upscale(..., "center")`` to ``reference_image``.
    Padding portrait/mismatched character sheets into the exact output aspect ratio prevents
    center-cropping off the character's head, hat, or feet.
    """
    if not src_image.is_file():
        raise FileNotFoundError(f"Reference character image not found: {src_image}")
    out_png.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src_image) as img:
        rgb = img.convert("RGB")
        if target_width is not None and target_height is not None:
            w, h = rgb.size
            if w > 0 and h > 0 and abs((w / float(h)) - (target_width / float(target_height))) > 0.02:
                arr = np.asarray(rgb)
                b = min(4, h, w)
                border_pixels = np.concatenate(
                    [
                        arr[:b, :, :].reshape(-1, 3),
                        arr[-b:, :, :].reshape(-1, 3),
                        arr[:, :b, :].reshape(-1, 3),
                        arr[:, -b:, :].reshape(-1, 3),
                    ],
                    axis=0,
                )
                bg = tuple(int(round(v)) for v in np.median(border_pixels, axis=0))
                scale = min(target_width / float(w), target_height / float(h))
                new_w = max(1, int(round(w * scale)))
                new_h = max(1, int(round(h * scale)))
                resized = rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
                canvas = Image.new("RGB", (int(target_width), int(target_height)), color=bg)
                canvas.paste(resized, ((int(target_width) - new_w) // 2, (int(target_height) - new_h) // 2))
                rgb = canvas
        rgb.save(out_png, format="PNG")
    return out_png


def _resolve_clip_vision_crop(src_image: Path, target_width: int, target_height: int) -> Literal["none", "center"]:
    """Use centered square CLIP crop when the full padded character fits inside min(W,H)^2 unclipped."""
    if target_width == target_height:
        return "none"
    with Image.open(src_image) as img:
        w, h = img.size
    if w <= 0 or h <= 0:
        return "none"
    scale = min(target_width / float(w), target_height / float(h))
    fit_w = int(round(w * scale))
    fit_h = int(round(h * scale))
    return "center" if max(fit_w, fit_h) <= min(target_width, target_height) else "none"


def normalize_voice_reference(
    src_voice: Path,
    out_wav: Path,
    *,
    sample_rate: int = 24000,
    max_sec: float = 30.0,
) -> Path:
    """Extract and normalize any reference audio/video clip into a clean mono PCM16 WAV for Seed-VC."""
    if not src_voice.is_file():
        raise FileNotFoundError(f"Voice reference file not found: {src_voice}")
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(src_voice),
        "-t",
        f"{max_sec:.2f}",
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(int(sample_rate)),
        "-acodec",
        "pcm_s16le",
        str(out_wav),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0 or not out_wav.is_file() or out_wav.stat().st_size == 0:
        raise RuntimeError(
            f"Failed to normalize voice reference '{src_voice}' to WAV:\n{res.stderr.strip()}"
        )
    return out_wav


def _count_video_frames(video_path: Path, fallback_fps: int) -> int:
    info = probe_media(video_path)
    if info.get("nb_frames"):
        return int(info["nb_frames"])
    res = subprocess.run(
        [
            ffprobe_bin(),
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_frames",
            "-of",
            "default=nokey=1:noprint_wrappers=1",
            str(video_path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode == 0 and res.stdout.strip().isdigit():
        return int(res.stdout.strip())
    return max(1, int(round(float(info.get("duration") or 1.0) * fallback_fps)))


def prepare_source_video(
    src_video: Path,
    out_mp4: Path,
    *,
    width: int,
    height: int,
    fps: int,
    start_sec: float = 0.0,
    duration_sec: Optional[float] = None,
) -> dict[str, Any]:
    """Trim, center-crop/scale to exact Wan2.2 dimensions, and resample FPS cleanly via ffmpeg."""
    if not src_video.is_file():
        raise FileNotFoundError(f"Source video not found: {src_video}")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    src_info = probe_media(src_video)

    cmd: list[str] = [ffmpeg_bin(), "-y"]
    if start_sec > 0:
        cmd.extend(["-ss", f"{start_sec:.3f}"])
    cmd.extend(["-i", str(src_video)])
    if duration_sec is not None:
        cmd.extend(["-t", f"{duration_sec:.3f}"])

    vf = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1,fps={fps},format=yuv420p"
    )
    cmd.extend(
        [
            "-vf",
            vf,
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
        ]
    )
    if src_info["has_audio"]:
        cmd.extend(["-c:a", "aac", "-b:a", "192k"])
    else:
        cmd.append("-an")
    cmd.extend(["-movflags", "+faststart", str(out_mp4)])
    subprocess.run(cmd, capture_output=True, text=True, check=True)

    prepared_info = probe_media(out_mp4)
    total_frames = _count_video_frames(out_mp4, fallback_fps=fps)
    return {
        "path": out_mp4,
        "width": int(prepared_info["width"]),
        "height": int(prepared_info["height"]),
        "duration": float(prepared_info["duration"]),
        "total_frames": int(total_frames),
        "has_audio": bool(prepared_info["has_audio"]),
    }


def mux_original_audio(
    rendered_video: Path,
    prepared_source: Path,
    output_mp4: Path,
    *,
    keep_audio: bool = True,
    override_audio: Optional[Path] = None,
) -> Path:
    """Attach original or voice-swapped audio onto rendered video, or strip audio when keep_audio=False."""
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    if not keep_audio:
        rendered_info = probe_media(rendered_video)
        if not rendered_info["has_audio"]:
            shutil.copy2(rendered_video, output_mp4)
            return output_mp4
        cmd = [
            ffmpeg_bin(),
            "-y",
            "-i",
            str(rendered_video),
            "-c:v",
            "copy",
            "-an",
            "-movflags",
            "+faststart",
            str(output_mp4),
        ]
        subprocess.run(cmd, capture_output=True, text=True, check=True)
        return output_mp4

    audio_input: Optional[Path] = None
    if override_audio is not None:
        if not override_audio.is_file():
            raise FileNotFoundError(f"Override audio file not found: {override_audio}")
        audio_input = override_audio
    else:
        src_info = probe_media(prepared_source)
        if src_info["has_audio"]:
            audio_input = prepared_source

    if audio_input is None:
        shutil.copy2(rendered_video, output_mp4)
        return output_mp4

    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(rendered_video),
        "-i",
        str(audio_input),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        str(output_mp4),
    ]
    subprocess.run(cmd, capture_output=True, text=True, check=True)
    return output_mp4


def _draw_label(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    text: str,
    *,
    color: tuple[int, int, int],
    canvas_w: int,
    canvas_h: int,
    y_min: int = 0,
) -> None:
    bbox = draw.textbbox((0, 0), text)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    lx = max(2, min(canvas_w - tw - 6, x))
    ly = max(y_min + 2, min(canvas_h - th - 6, y))
    draw.rectangle((lx - 2, ly - 1, lx + tw + 3, ly + th + 3), fill=(12, 12, 16))
    draw.text((lx, ly), text, fill=color)


def _merge_positive_points(
    target_point: Optional[tuple[float, float]] = None,
    positive_points: Optional[list[tuple[float, float]]] = None,
) -> list[tuple[float, float]]:
    merged: list[tuple[float, float]] = []
    for pt in ([target_point] if target_point is not None else []) + list(positive_points or []):
        if pt not in merged:
            merged.append(pt)
    return merged


def _draw_point_markers(
    img: Image.Image,
    width: int,
    height: int,
    *,
    target_point: Optional[tuple[float, float]] = None,
    positive_points: Optional[list[tuple[float, float]]] = None,
    negative_points: Optional[list[tuple[float, float]]] = None,
    detected_point: Optional[dict[str, Any]] = None,
    y_offset: int = 0,
    scale_x: float = 1.0,
    scale_y: float = 1.0,
    show_labels: bool = True,
) -> None:
    draw = ImageDraw.Draw(img)
    canvas_w, canvas_h = img.size
    radius = max(5, int(round(9 * min(scale_x, scale_y))))
    cross = radius + 4

    def _draw_crosshair(px: int, py: int, color: tuple[int, int, int], label: str) -> None:
        sx = int(round(px * scale_x))
        sy = y_offset + int(round(py * scale_y))
        draw.line((sx - cross, sy, sx + cross, sy), fill=(0, 0, 0), width=4)
        draw.line((sx, sy - cross, sx, sy + cross), fill=(0, 0, 0), width=4)
        draw.ellipse((sx - radius, sy - radius, sx + radius, sy + radius), outline=(0, 0, 0), width=4)
        draw.line((sx - cross, sy, sx + cross, sy), fill=color, width=2)
        draw.line((sx, sy - cross, sx, sy + cross), fill=color, width=2)
        draw.ellipse((sx - radius, sy - radius, sx + radius, sy + radius), outline=color, width=2)
        if show_labels:
            _draw_label(draw, sx + radius + 5, sy - 8, label, color=color, canvas_w=canvas_w, canvas_h=canvas_h, y_min=y_offset)

    pos_list = _merge_positive_points(target_point, positive_points)
    if len(pos_list) == 1:
        nx, ny = pos_list[0]
        px, py = normalized_point_to_pixel(nx, ny, width, height)
        _draw_crosshair(px, py, (40, 240, 90), f"POS ({nx:.2f},{ny:.2f}) [{px},{py}]")
    elif len(pos_list) > 1:
        for idx, (nx, ny) in enumerate(pos_list):
            px, py = normalized_point_to_pixel(nx, ny, width, height)
            _draw_crosshair(px, py, (40, 240, 90), f"POS{idx} ({nx:.2f},{ny:.2f})")
    elif detected_point is not None:
        px = max(0, min(width - 1, int(detected_point["x"])))
        py = max(0, min(height - 1, int(detected_point["y"])))
        _draw_crosshair(px, py, (40, 240, 90), f"AUTO ({px},{py})")
    elif show_labels:
        _draw_label(
            draw,
            8,
            y_offset + 18,
            "POS: AUTO-DETECT (frame 0)",
            color=(250, 210, 60),
            canvas_w=canvas_w,
            canvas_h=canvas_h,
            y_min=y_offset,
        )

    for idx, pt in enumerate(negative_points or []):
        px, py = normalized_point_to_pixel(pt[0], pt[1], width, height)
        _draw_crosshair(px, py, (255, 70, 70), f"NEG{idx} ({pt[0]:.2f},{pt[1]:.2f})")


def build_point_preview_image(
    src_video: Path,
    out_png: Path,
    *,
    width: int,
    height: int,
    start_sec: float = 0.0,
    target_point: Optional[tuple[float, float]] = None,
    positive_points: Optional[list[tuple[float, float]]] = None,
    negative_points: Optional[list[tuple[float, float]]] = None,
    detected_point: Optional[dict[str, Any]] = None,
) -> Path:
    """Extract scaled frame 0 (matching prepare_source_video) with normalized grid & SAM2 point markers."""
    if not src_video.is_file():
        raise FileNotFoundError(f"Source video not found: {src_video}")
    out_png.parent.mkdir(parents=True, exist_ok=True)
    tmp_frame = out_png.with_suffix(".frame0.tmp.png")
    cmd: list[str] = [ffmpeg_bin(), "-y", "-v", "error"]
    if start_sec > 0:
        cmd.extend(["-ss", f"{start_sec:.3f}"])
    vf = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1"
    )
    cmd.extend(["-i", str(src_video), "-vf", vf, "-frames:v", "1", str(tmp_frame)])
    try:
        subprocess.run(cmd, capture_output=True, text=True, check=True)
        with Image.open(tmp_frame) as im:
            frame_rgb = im.convert("RGB")
    finally:
        tmp_frame.unlink(missing_ok=True)

    banner_h = 26
    canvas = Image.new("RGBA", (width, height + banner_h), color=(18, 18, 24, 255))
    canvas.paste(frame_rgb.convert("RGBA"), (0, banner_h))

    overlay = Image.new("RGBA", canvas.size, color=(0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    for i in range(1, 10):
        t = i / 10.0
        gx = int(round(t * (width - 1)))
        gy = banner_h + int(round(t * (height - 1)))
        line_color = (255, 255, 255, 110 if i == 5 else 65)
        odraw.line((gx, banner_h, gx, banner_h + height - 1), fill=line_color, width=1)
        odraw.line((0, gy, width - 1, gy), fill=line_color, width=1)
        odraw.text((gx + 2, banner_h + 2), f"{t:.1f}", fill=(255, 255, 255, 190))
        odraw.text((3, gy + 1), f"{t:.1f}", fill=(255, 255, 255, 190))

    out_img = Image.alpha_composite(canvas, overlay).convert("RGB")
    draw = ImageDraw.Draw(out_img)
    pos_list = _merge_positive_points(target_point, positive_points)
    if len(pos_list) == 1:
        pos_desc = f"POS=({pos_list[0][0]:.2f},{pos_list[0][1]:.2f})"
    elif len(pos_list) > 1:
        pos_desc = f"POS={len(pos_list)}pts"
    elif detected_point is not None:
        pos_desc = f"POS=AUTO({detected_point['x']},{detected_point['y']})"
    else:
        pos_desc = "POS=AUTO"
    neg_count = len(negative_points or [])
    draw.text(
        (8, 7),
        f"Frame 0 | {width}x{height} | {pos_desc} | NEG={neg_count}",
        fill=(235, 235, 242),
    )

    _draw_point_markers(
        out_img,
        width,
        height,
        target_point=target_point,
        positive_points=positive_points,
        negative_points=negative_points,
        detected_point=detected_point,
        y_offset=banner_h,
    )
    out_img.save(out_png, format="PNG")
    return out_png


def _decode_video_frames(video_path: Path, *, width: int, height: int, pix_fmt: str) -> np.ndarray:
    channels = 3 if pix_fmt == "rgb24" else 1
    cmd = [
        ffmpeg_bin(),
        "-v",
        "error",
        "-i",
        str(video_path),
        "-vf",
        f"scale={width}:{height}",
        "-f",
        "rawvideo",
        "-pix_fmt",
        pix_fmt,
        "-",
    ]
    res = subprocess.run(cmd, capture_output=True, check=True)
    frame_bytes = width * height * channels
    n = len(res.stdout) // frame_bytes
    if n == 0:
        raise ValueError(f"Video '{video_path}' yielded 0 decodable frames.")
    arr = np.frombuffer(res.stdout[: n * frame_bytes], dtype=np.uint8)
    if channels == 1:
        return arr.reshape(n, height, width)
    return arr.reshape(n, height, width, channels)


def build_mask_preview_artifacts(
    prepared_source: Path,
    mask_video: Path,
    review_dir: Path,
    job_id: str,
    *,
    width: int,
    height: int,
    target_point: Optional[tuple[float, float]] = None,
    positive_points: Optional[list[tuple[float, float]]] = None,
    negative_points: Optional[list[tuple[float, float]]] = None,
    detected_point: Optional[dict[str, Any]] = None,
    sample_count: int = 6,
) -> dict[str, Any]:
    """Analyze SAM2 mask coverage across all frames and write contact sheet PNG + JSON report."""
    review_dir.mkdir(parents=True, exist_ok=True)
    src_frames = _decode_video_frames(prepared_source, width=width, height=height, pix_fmt="rgb24")
    mask_frames = _decode_video_frames(mask_video, width=width, height=height, pix_fmt="gray")
    n = min(len(src_frames), len(mask_frames))
    if n == 0:
        raise ValueError("Prepared source or mask video has 0 frames.")

    mask_bool = mask_frames[:n] > 127
    covs = [float(mask_bool[i].mean() * 100.0) for i in range(n)]
    empty_indices = [i for i, c in enumerate(covs) if c < 0.5]
    oversized_count = sum(1 for c in covs if c > 65.0)

    warnings: list[str] = []
    if covs[0] < 0.5:
        warnings.append("Frame 0 mask is empty (<0.5%); target_point likely missed the subject.")
    if empty_indices:
        warnings.append(f"{len(empty_indices)}/{n} frames have empty mask (<0.5% coverage); SAM2 lost the target mid-clip.")
    if oversized_count > 0:
        warnings.append(f"{oversized_count}/{n} frames have oversized mask (>65% coverage); SAM2 likely leaked into the background.")

    status = "WARN" if warnings else "OK"

    k = min(max(2, int(sample_count)), n)
    raw_idxs = [int(round(i * (n - 1) / max(1, k - 1))) for i in range(k)]
    sample_indices: list[int] = []
    for fi in raw_idxs:
        if fi not in sample_indices:
            sample_indices.append(fi)

    tile_w = 320
    tile_h = max(120, int(round(tile_w * (height / float(max(1, width))))))
    header_h = 28
    pad = 8
    cols = len(sample_indices)
    canvas_w = cols * tile_w + (cols + 1) * pad
    canvas_h = 2 * (tile_h + header_h) + 3 * pad
    sheet = Image.new("RGB", (canvas_w, canvas_h), color=(18, 18, 22))
    draw = ImageDraw.Draw(sheet)

    tint = np.array([40.0, 230.0, 80.0], dtype=np.float32)
    border_rgb = np.array([80, 255, 110], dtype=np.uint8)
    for col_idx, fi in enumerate(sample_indices):
        x_left = pad + col_idx * (tile_w + pad)
        src_rgb = src_frames[fi]
        m = mask_bool[fi]
        cov = covs[fi]

        # Row 1: MASK OVERLAY (translucent green tint + 2px contour border)
        over_arr = src_rgb.astype(np.float32).copy()
        if m.any():
            over_arr[m] = over_arr[m] * 0.55 + tint * 0.45
        over_u8 = np.clip(over_arr, 0, 255).astype(np.uint8)
        if m.any():
            padded = np.pad(m, 1, mode="constant", constant_values=False)
            eroded = (
                padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
                & padded[:-2, :-2] & padded[:-2, 2:] & padded[2:, :-2] & padded[2:, 2:]
            )
            dilated = (
                padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]
                | padded[:-2, :-2] | padded[:-2, 2:] | padded[2:, :-2] | padded[2:, 2:]
            )
            over_u8[dilated ^ eroded] = border_rgb

        over_tile = Image.fromarray(over_u8).resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        if fi == 0:
            _draw_point_markers(
                over_tile,
                width,
                height,
                target_point=target_point,
                positive_points=positive_points,
                negative_points=negative_points,
                detected_point=detected_point,
                scale_x=tile_w / float(width),
                scale_y=tile_h / float(height),
                show_labels=False,
            )
        hdr_color = (255, 90, 90) if (cov < 0.5 or cov > 65.0) else (100, 240, 130)
        draw.text((x_left + 4, pad + 6), f"MASK F{fi:03d} ({cov:.1f}%)", fill=hdr_color)
        sheet.paste(over_tile, (x_left, pad + header_h))

        # Row 2: ERASED BG (DrawMaskOnImage preview fed to WanAnimateToVideo.background_video)
        erased_arr = src_rgb.copy()
        erased_arr[m] = 0
        erased_tile = Image.fromarray(erased_arr).resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        y_row2 = pad + tile_h + header_h + pad
        draw.text((x_left + 4, y_row2 + 6), f"ERASED BG F{fi:03d}", fill=(225, 225, 232))
        sheet.paste(erased_tile, (x_left, y_row2 + header_h))

    preview_png = review_dir / f"{job_id}_mask_preview.png"
    sheet.save(preview_png, format="PNG")

    report: dict[str, Any] = {
        "job_id": job_id,
        "status": status,
        "total_frames": n,
        "width": width,
        "height": height,
        "frame0_coverage_pct": round(covs[0], 2),
        "min_coverage_pct": round(min(covs), 2),
        "avg_coverage_pct": round(sum(covs) / n, 2),
        "max_coverage_pct": round(max(covs), 2),
        "empty_frames": len(empty_indices),
        "empty_frame_indices": empty_indices[:20],
        "oversized_frames": oversized_count,
        "sampled_frames": sample_indices,
        "warnings": warnings,
        "mask_video": str(mask_video),
        "mask_preview_png": str(preview_png),
    }
    report_json = review_dir / f"{job_id}_mask_report.json"
    report["report_json"] = str(report_json)
    report_json.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return report


def build_swap_review_artifacts(
    prepared_source: Path,
    final_video: Path,
    review_dir: Path,
    job_id: str,
    *,
    side_by_side: bool = True,
) -> dict[str, Optional[Path]]:
    """Build side-by-side comparison MP4 and 2-row visual QC contact sheet PNG."""
    review_dir.mkdir(parents=True, exist_ok=True)
    compare_mp4: Optional[Path] = None

    if side_by_side:
        compare_mp4 = review_dir / f"{job_id}_compare.mp4"
        final_info = probe_media(final_video)
        cmd = [
            ffmpeg_bin(),
            "-y",
            "-i",
            str(prepared_source),
            "-i",
            str(final_video),
            "-filter_complex",
            "[0:v][1:v]scale2ref=w=iw:h=ih[v0][v1];[v0][v1]hstack=inputs=2[v]",
            "-map",
            "[v]",
        ]
        if final_info["has_audio"]:
            cmd.extend(["-map", "1:a:0", "-c:a", "aac", "-b:a", "192k"])
        else:
            cmd.append("-an")
        cmd.extend(
            [
                "-c:v",
                "libx264",
                "-crf",
                "18",
                "-preset",
                "fast",
                "-pix_fmt",
                "yuv420p",
                "-shortest",
                "-movflags",
                "+faststart",
                str(compare_mp4),
            ]
        )
        subprocess.run(cmd, capture_output=True, text=True, check=True)

    # 4-column x 2-row contact sheet (top: source, bottom: character swapped)
    tmp_kf = review_dir / ".kf_tmp"
    src_kfs = extract_multi_keyframes(prepared_source, tmp_kf, f"{job_id}_src", count=4)
    out_kfs = extract_multi_keyframes(final_video, tmp_kf, f"{job_id}_out", count=4)
    contact_png = review_dir / f"{job_id}_contact.png"

    tile_w = 320
    with Image.open(src_kfs[0]) as sample:
        tile_h = max(120, int(round(tile_w * (sample.height / float(max(1, sample.width))))))
    header_h = 28
    pad = 8
    cols = len(src_kfs)
    canvas_w = cols * tile_w + (cols + 1) * pad
    canvas_h = 2 * (tile_h + header_h) + 3 * pad
    sheet = Image.new("RGB", (canvas_w, canvas_h), color=(18, 18, 22))
    draw = ImageDraw.Draw(sheet)

    for row_idx, (label, paths) in enumerate((("SOURCE", src_kfs), ("SWAPPED", out_kfs))):
        y_top = pad + row_idx * (tile_h + header_h + pad)
        for col_idx, p in enumerate(paths):
            x_left = pad + col_idx * (tile_w + pad)
            draw.text((x_left + 4, y_top + 6), f"{label} #{col_idx + 1}", fill=(235, 235, 240))
            with Image.open(p) as im:
                thumb = im.convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
                sheet.paste(thumb, (x_left, y_top + header_h))

    sheet.save(contact_png, format="PNG")
    shutil.rmtree(tmp_kf, ignore_errors=True)
    return {"compare_mp4": compare_mp4, "contact_png": contact_png}


def _estimate_source_clip(job: CharacterSwapJob, job_dir: Path) -> dict[str, Any]:
    src_video = job.resolve_path(job_dir, job.video)
    src_char = job.resolve_path(job_dir, job.character)
    if not src_video.is_file():
        raise FileNotFoundError(f"Source video not found: {src_video}")
    if not src_char.is_file():
        raise FileNotFoundError(f"Reference character image not found: {src_char}")
    src_voice: Optional[Path] = None
    if job.voice_ref is not None:
        src_voice = job.resolve_path(job_dir, job.voice_ref)
        if not src_voice.is_file():
            raise FileNotFoundError(f"Voice reference file not found: {src_voice}")

    info = probe_media(src_video)
    width, height = resolve_wan_dimensions(
        int(info["width"]),
        int(info["height"]),
        width=job.width,
        height=job.height,
        max_side=job.max_side,
    )
    src_dur = float(info["duration"])
    if job.start_sec >= src_dur:
        raise ValueError(
            f"start_sec ({job.start_sec:.2f}s) must be less than source video duration ({src_dur:.2f}s)."
        )
    avail_dur = max(0.2, src_dur - float(job.start_sec))
    eff_dur = min(avail_dur, float(job.duration_sec)) if job.duration_sec is not None else avail_dur
    est_frames = max(5, int(round(eff_dur * job.fps)))
    return {
        "src_video": src_video,
        "src_char": src_char,
        "src_voice": src_voice,
        "width": width,
        "height": height,
        "duration_sec": eff_dur,
        "total_frames": est_frames,
        "has_audio": bool(info["has_audio"]),
    }


def print_character_swap_summary(
    job: CharacterSwapJob,
    *,
    width: int,
    height: int,
    total_frames: int,
    duration_sec: float,
    has_audio: bool,
    gpu: str,
) -> None:
    """Print a concise Rich summary table for a Wan2.2-Animate (v1/v2) character swap job."""
    is_v2 = job.engine == "animate2"
    engine_label = (
        f"Wan2.2-Animate-2-14B ({job.effective_animate2_variant()})"
        if is_v2
        else "Wan2.2-Animate-14B"
    )
    chunks = plan_wan_chunks(
        total_frames,
        chunk_frames=job.chunk_frames,
        overlap_frames=1 if is_v2 else job.overlap_frames,
    )
    table = Table(title=f"{engine_label} Character Swap: {job.job_id}")
    table.add_column("Field", style="cyan", no_wrap=True)
    table.add_column("Value", style="green")
    table.add_row("Engine", engine_label)
    if is_v2:
        table.add_row("Mode", f"{job.mode} (end-to-end motion transfer / prompt-guided scene)")
    else:
        table.add_row("Mode", f"{job.mode} ({'keep background + SAM2' if job.mode == 'replace' else 'motion transfer / new scene'})")
    table.add_row("GPU / Quant", f"{gpu.upper()} / {job.quant}")
    table.add_row("Resolution & FPS", f"{width}x{height} @ {job.fps}fps ({duration_sec:.2f}s, {total_frames} frames)")
    table.add_row(
        "Sliding Window Chunks",
        f"{len(chunks)} chunk(s) (chunk={job.chunk_frames}f, overlap={1 if is_v2 else job.overlap_frames}f)",
    )
    table.add_row(
        "Sampling",
        f"turbo={job.turbo} (sampler={job.effective_sampler()}, steps={job.effective_steps()}, "
        f"cfg={job.effective_cfg()}, shift={job.shift})",
    )
    if is_v2:
        cache_desc = (
            "disabled"
            if job.animate2_cache_device == "none"
            else f"{job.animate2_cache_device} / {job.animate2_cache_dtype}"
        )
        table.add_row("WanAnimate2Cache", cache_desc)
        table.add_row(
            "Pose / Ref Strength",
            f"pose={job.pose_strength:.2f} ({job.pose_start_percent:.2f}..{job.pose_end_percent:.2f}), "
            f"ref={job.reference_image_strength:.2f}",
        )
        if job.pose_prompt and job.pose_prompt.strip():
            table.add_row("Pose Prompt", job.pose_prompt.strip())
    else:
        table.add_row(
            "Relighting LoRA",
            f"{'enabled' if job.effective_relight() else 'disabled'} (strength={job.relight_strength:.2f})",
        )
    if job.character_lora is not None:
        table.add_row(
            "Character LoRA",
            f"{Path(job.character_lora).name} (strength={job.character_lora_strength:.2f})",
        )
    if not is_v2 and job.mode == "replace":
        pos_pts = job.effective_positive_points()
        pt_desc = (
            f"normalized {pos_pts}"
            if pos_pts
            else "auto-detect protagonist on frame 0"
        )
        table.add_row("Target Mask Anchor", f"{pt_desc} (SAM2={job.sam2_model}, block={job.mask_block_size}px)")
    if job.voice_ref is not None and has_audio:
        v_mode = "singing (f0 44kHz)" if job.voice_f0_condition else "speech (22kHz)"
        bg_desc = "Demucs keep BGM" if job.voice_keep_bg else "full-track VC"
        table.add_row(
            "Audio / Voice Swap",
            f"Colab GPU Seed-VC ({v_mode}, {bg_desc}, steps={job.voice_steps}, ref={Path(job.voice_ref).name})",
        )
    elif job.voice_ref is not None and not has_audio:
        table.add_row("Audio / Voice Swap", "source video has no audio track (voice swap skipped)")
    else:
        table.add_row("Audio", "preserve original audio" if (job.keep_audio and has_audio) else "silent")
    console.print(table)


def _is_remote_colab_path(raw: Optional[str]) -> bool:
    return bool(raw and str(raw).strip().startswith("/content/"))


def _resolve_remote_character_lora(job: CharacterSwapJob) -> Optional[str]:
    if not _is_remote_colab_path(job.character_lora):
        return None
    return str(job.character_lora).strip()


def _resolve_character_lora(job: CharacterSwapJob, job_dir: Path) -> Optional[Path]:
    if not job.character_lora or _is_remote_colab_path(job.character_lora):
        return None
    lora_path = job.resolve_path(job_dir, job.character_lora)
    if not lora_path.is_file():
        raise FileNotFoundError(f"Character LoRA file not found: {lora_path}")
    return lora_path


def _stage_character_lora_remote(
    session_name: str,
    build_dir: Path,
    *,
    target_remote_path: str,
    local_lora_path: Optional[Path] = None,
    remote_source_path: Optional[str] = None,
) -> bool:
    """Link/copy an existing remote LoRA (Google Drive or /content/lora_work) into ComfyUI."""
    stage_script = build_dir / "stage_char_lora.py"
    if remote_source_path:
        stage_script.write_text(
            "import os, shutil\n"
            "from pathlib import Path\n"
            f"src = Path({remote_source_path!r})\n"
            f"dst = Path({target_remote_path!r})\n"
            "if not src.is_file():\n"
            "    raise FileNotFoundError(f'Remote character LoRA not found (is Google Drive mounted?): {src}')\n"
            "dst.parent.mkdir(parents=True, exist_ok=True)\n"
            "if dst.is_symlink() or dst.exists():\n"
            "    dst.unlink()\n"
            "try:\n"
            "    os.symlink(src, dst)\n"
            "except OSError:\n"
            "    shutil.copy2(src, dst)\n"
            "print('LORA_STAGED=REMOTE_SRC', flush=True)\n",
            encoding="utf-8",
        )
        res = exec_python_file(session_name, stage_script, timeout=180)
        if "LORA_STAGED=REMOTE_SRC" not in res.stdout:
            raise ColabCommandError(
                f"Failed to stage remote character LoRA {remote_source_path}:\n{res.stdout}\n{res.stderr}"
            )
        console.print(f"[green]Linked remote character LoRA (zero upload):[/green] {remote_source_path}")
        return True

    if local_lora_path is None:
        return False

    local_size = local_lora_path.stat().st_size
    local_sha = file_sha256(local_lora_path)
    stage_script.write_text(
        "import hashlib, os, shutil\n"
        "from pathlib import Path\n"
        f"dst = Path({target_remote_path!r})\n"
        f"fname = {local_lora_path.name!r}\n"
        f"want_size = {local_size}\n"
        f"want_sha = {local_sha!r}\n"
        "candidates = []\n"
        "if dst.exists() or dst.is_symlink():\n"
        "    candidates.append(dst)\n"
        "for root_str in ('/content/lora_work', '/content/drive/MyDrive/cineforge'):\n"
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
    for line in reversed(res.stdout.splitlines()):
        if line.startswith("LORA_STAGED=REUSED:"):
            matched = line.split("REUSED:", 1)[1].strip()
            size_mb = local_size / (1024 * 1024)
            console.print(
                f"[green]Reused remote character LoRA from {matched} (sha256 match); "
                f"skipped {size_mb:.1f} MB upload.[/green]"
            )
            return True
    return False


def _weights_by_quant(job: CharacterSwapJob) -> dict[str, list[dict[str, str]]]:
    quants = ("bf16", "int8") if job.engine == "animate2" else ("fp8", "bf16", "int8")
    return {q: required_wan_weights(job, q) for q in quants}


def dry_run_character_swap(
    job: CharacterSwapJob,
    job_dir: Path,
    *,
    gpu: str = "G4",
) -> dict[str, Any]:
    """Validate inputs, resolve dimensions & chunks, and emit .build/ scripts without allocating GPU."""
    is_v2 = job.engine == "animate2"
    meta = _estimate_source_clip(job, job_dir)
    char_lora_path = _resolve_character_lora(job, job_dir)
    remote_char_lora_src = _resolve_remote_character_lora(job)
    build_dir = job_dir / ".build"
    build_dir.mkdir(parents=True, exist_ok=True)

    preview_quant = (
        "bf16"
        if job.quant == "auto" and gpu.upper() in ("G4", "A100", "H100")
        else resolve_wan_quant_key(job.quant, engine=job.engine)
    )
    bootstrap_py = build_dir / "wan_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_bootstrap_script(
            job.quant,
            _weights_by_quant(job),
            engine=job.engine,
            need_sam2=(not is_v2 and job.mode == "replace"),
        ),
        encoding="utf-8",
    )

    remote_vid = f"{job.job_id}_source.mp4"
    remote_face = None if is_v2 else face_video_name_for(remote_vid)
    remote_char = f"{job.job_id}_character.png"
    char_lora_name_for_graph = (
        Path(remote_char_lora_src).name
        if remote_char_lora_src is not None
        else (char_lora_path.name if char_lora_path is not None else None)
    )
    remote_char_lora = f"char_{job.job_id}_{char_lora_name_for_graph}" if char_lora_name_for_graph is not None else None
    pos_pts = job.effective_positive_points()
    anchor_px = (
        normalized_point_to_pixel(pos_pts[0][0], pos_pts[0][1], meta["width"], meta["height"])
        if (not is_v2 and pos_pts)
        else None
    )
    will_swap_voice = bool(job.voice_ref is not None and meta["has_audio"])
    graph = build_wan_animate_comfy_prompt(
        job,
        quant=preview_quant,
        remote_video=remote_vid,
        remote_character=remote_char,
        width=meta["width"],
        height=meta["height"],
        total_frames=meta["total_frames"],
        has_audio=bool(meta["has_audio"] and job.keep_audio and not will_swap_voice),
        clip_vision_crop=_resolve_clip_vision_crop(meta["src_char"], meta["width"], meta["height"]),
        remote_face_video=remote_face,
        remote_character_lora=remote_char_lora,
    )
    graph_json = build_dir / "wan_graph.json"
    graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    render_py = build_dir / "wan_render.py"
    render_py.write_text(
        generate_wan_render_script(
            job.job_id,
            graph,
            remote_video_name=remote_vid,
            remote_face_video_name=remote_face,
            width=meta["width"],
            height=meta["height"],
            fps=job.fps,
            anchor_point_px=anchor_px,
            auto_detect_target=(not is_v2 and job.mode == "replace" and not pos_pts),
            attempt_id="dryrun",
        ),
        encoding="utf-8",
    )

    voice_swap_py: Optional[Path] = None
    if will_swap_voice:
        voice_swap_py = build_dir / "wan_voice_swap.py"
        voice_swap_py.write_text(
            generate_wan_voice_swap_script(
                job.job_id,
                remote_video_name=remote_vid,
                remote_voice_ref_path=f"/content/ComfyUI/input/{job.job_id}_voice_ref.wav",
                keep_bg=job.voice_keep_bg,
                steps=job.voice_steps,
                cfg_rate=job.voice_cfg_rate,
                pitch_shift=job.voice_pitch_shift,
                f0_condition=job.voice_f0_condition,
            ),
            encoding="utf-8",
        )

    points_preview_png: Optional[str] = None
    if job.mode == "replace":
        pts_out = job_dir / "review" / f"{job.job_id}_points_preview.png"
        build_point_preview_image(
            meta["src_video"],
            pts_out,
            width=meta["width"],
            height=meta["height"],
            start_sec=job.start_sec,
            positive_points=job.effective_positive_points(),
            negative_points=job.negative_points,
        )
        points_preview_png = str(pts_out)

    print_character_swap_summary(
        job,
        width=meta["width"],
        height=meta["height"],
        total_frames=meta["total_frames"],
        duration_sec=meta["duration_sec"],
        has_audio=meta["has_audio"],
        gpu=gpu,
    )
    chunks = plan_wan_chunks(
        meta["total_frames"],
        chunk_frames=job.chunk_frames,
        overlap_frames=1 if is_v2 else job.overlap_frames,
    )
    return {
        "job_id": job.job_id,
        "job_dir": str(job_dir),
        "engine": job.engine,
        "animate2_variant": job.effective_animate2_variant() if is_v2 else None,
        "mode": job.mode,
        "width": meta["width"],
        "height": meta["height"],
        "total_frames": meta["total_frames"],
        "chunks": len(chunks),
        "preview_quant": preview_quant,
        "character_lora": (
            remote_char_lora_src
            if remote_char_lora_src is not None
            else (str(char_lora_path) if char_lora_path is not None else None)
        ),
        "character_lora_strength": (
            job.character_lora_strength
            if (remote_char_lora_src is not None or char_lora_path is not None)
            else None
        ),
        "voice_swap_enabled": will_swap_voice,
        "points_preview_png": points_preview_png,
        "bootstrap_script": str(bootstrap_py),
        "graph_json": str(graph_json),
        "render_script": str(render_py),
        "voice_swap_script": str(voice_swap_py) if voice_swap_py else None,
    }


def preview_character_swap_points(job: CharacterSwapJob, job_dir: Path) -> dict[str, Any]:
    """Generate a local zero-GPU frame-0 overlay with coordinate grid and SAM2 point markers."""
    if job.mode != "replace":
        raise ValueError("Point preview is only applicable to replace mode (move mode does not run SAM2).")
    meta = _estimate_source_clip(job, job_dir)
    pos_pts = job.effective_positive_points()
    pts_out = job_dir / "review" / f"{job.job_id}_points_preview.png"
    build_point_preview_image(
        meta["src_video"],
        pts_out,
        width=meta["width"],
        height=meta["height"],
        start_sec=job.start_sec,
        positive_points=pos_pts,
        negative_points=job.negative_points,
    )
    table = Table(title=f"SAM2 Points Preview: {job.job_id}")
    table.add_column("Field", style="cyan", no_wrap=True)
    table.add_column("Value", style="green")
    table.add_row("Resolution", f"{meta['width']}x{meta['height']} (start={job.start_sec:.2f}s)")
    table.add_row(
        "positive_points",
        str(pos_pts) if pos_pts else "auto-detect protagonist on frame 0",
    )
    table.add_row("negative_points", str(job.negative_points) if job.negative_points else "(none)")
    table.add_row("Preview PNG", str(pts_out))
    console.print(table)
    return {
        "job_id": job.job_id,
        "width": meta["width"],
        "height": meta["height"],
        "points_preview_png": str(pts_out),
        "target_point": job.target_point,
        "positive_points": pos_pts,
        "negative_points": job.negative_points,
    }


def preview_character_swap_mask(
    job: CharacterSwapJob,
    job_dir: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "wan-animate",
    dry_run: bool = False,
    max_wait_sec: int = 1800,
) -> dict[str, Any]:
    """Run SAM2 segmentation only on Colab GPU (no 14B weights) and produce mask QC artifacts."""
    if job.mode != "replace":
        raise ValueError("Mask preview is only applicable to replace mode (move mode does not run SAM2).")
    meta = _estimate_source_clip(job, job_dir)
    inputs_dir = job_dir / "inputs"
    review_dir = job_dir / "review"
    build_dir = job_dir / ".build"
    for d in (inputs_dir, review_dir, build_dir):
        d.mkdir(parents=True, exist_ok=True)

    pos_pts = job.effective_positive_points()
    pts_out = review_dir / f"{job.job_id}_points_preview.png"
    build_point_preview_image(
        meta["src_video"],
        pts_out,
        width=meta["width"],
        height=meta["height"],
        start_sec=job.start_sec,
        positive_points=pos_pts,
        negative_points=job.negative_points,
    )

    remote_vid_name = f"wan_{job.job_id}_source.mp4"
    mask_job_id = f"{job.job_id}_mask_preview"
    bootstrap_py = build_dir / "wan_mask_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_bootstrap_script(
            job.quant,
            {"fp8": [], "bf16": [], "int8": []},
            need_sam2=True,
            mask_only=True,
        ),
        encoding="utf-8",
    )
    graph = build_wan_mask_preview_comfy_prompt(
        job,
        remote_video=remote_vid_name,
        width=meta["width"],
        height=meta["height"],
        total_frames=meta["total_frames"],
    )
    graph_json = build_dir / "wan_mask_graph.json"
    graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    render_py = build_dir / "wan_mask_render.py"
    render_py.write_text(
        generate_wan_render_script(
            mask_job_id,
            graph,
            remote_video_name=remote_vid_name,
            width=meta["width"],
            height=meta["height"],
            auto_detect_target=(not pos_pts),
            attempt_id="dryrun",
        ),
        encoding="utf-8",
    )

    if dry_run:
        return {
            "job_id": job.job_id,
            "job_dir": str(job_dir),
            "width": meta["width"],
            "height": meta["height"],
            "total_frames": meta["total_frames"],
            "points_preview_png": str(pts_out),
            "bootstrap_script": str(bootstrap_py),
            "graph_json": str(graph_json),
            "render_script": str(render_py),
        }

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    console.print("[cyan]Preparing normalized source video locally for SAM2 mask preview...[/cyan]")
    prepared_video_path = inputs_dir / f"{job.job_id}_prepared.mp4"
    prep = prepare_source_video(
        meta["src_video"],
        prepared_video_path,
        width=meta["width"],
        height=meta["height"],
        fps=job.fps,
        start_sec=job.start_sec,
        duration_sec=job.duration_sec,
    )

    t0 = time.time()
    detected_target: Optional[dict[str, Any]] = None
    mask_mp4 = review_dir / f"{job.job_id}_mask.mp4"

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        console.print("[cyan]Bootstrapping ComfyUI + SAM2 nodes (no 14B diffusion weights)...[/cyan]")
        boot_res = exec_python_file(session_name, bootstrap_py, timeout=1800)
        boot_state = _parse_marker_json(boot_res.stdout, "WAN_BOOTSTRAP_STATE=")
        if not boot_state:
            raise ColabCommandError(
                f"SAM2 mask bootstrap did not emit WAN_BOOTSTRAP_STATE.\nSTDOUT:\n{boot_res.stdout}\nSTDERR:\n{boot_res.stderr}"
            )
        save_video_info = boot_state.get("save_video_info") or {}
        upload_file(session_name, prepared_video_path, f"/content/ComfyUI/input/{remote_vid_name}")

        graph = build_wan_mask_preview_comfy_prompt(
            job,
            remote_video=remote_vid_name,
            width=prep["width"],
            height=prep["height"],
            total_frames=prep["total_frames"],
            object_info=save_video_info,
        )
        graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        attempt_id = uuid.uuid4().hex[:10]
        render_py.write_text(
            generate_wan_render_script(
                mask_job_id,
                graph,
                remote_video_name=remote_vid_name,
                width=prep["width"],
                height=prep["height"],
                auto_detect_target=(not pos_pts),
                attempt_id=attempt_id,
                poll_window_sec=90,
            ),
            encoding="utf-8",
        )

        console.print("[cyan]Running SAM2 mask preview in ComfyUI...[/cyan]")
        deadline = time.time() + max_wait_sec
        remote_out_path: Optional[str] = None
        while time.time() < deadline:
            r_res = exec_python_file(session_name, render_py, timeout=180)
            pt_info = _parse_marker_json(r_res.stdout, "WAN_TARGET_POINT=")
            if pt_info:
                detected_target = pt_info
                console.print(f"[dim]Auto-detected protagonist point: {pt_info}[/dim]")
            done_val = _parse_marker_value(r_res.stdout, "WAN_RENDER_DONE=")
            if done_val:
                remote_out_path = done_val
                break
            running_val = _parse_marker_value(r_res.stdout, "WAN_RENDER_RUNNING=")
            if running_val:
                console.print(f"[dim]SAM2 mask preview running: {running_val}[/dim]")
                continue
            raise ColabCommandError(
                f"Unexpected SAM2 mask preview output (no DONE/RUNNING marker).\nSTDOUT:\n{r_res.stdout}\nSTDERR:\n{r_res.stderr}"
            )

        if not remote_out_path:
            raise ColabCommandError(
                f"SAM2 mask preview '{job.job_id}' exceeded max_wait_sec={max_wait_sec}s."
            )

        download_file(session_name, remote_out_path, mask_mp4)

    if detected_target is not None:
        build_point_preview_image(
            meta["src_video"],
            pts_out,
            width=prep["width"],
            height=prep["height"],
            start_sec=job.start_sec,
            positive_points=pos_pts,
            negative_points=job.negative_points,
            detected_point=detected_target,
        )

    report = build_mask_preview_artifacts(
        prepared_video_path,
        mask_mp4,
        review_dir,
        job.job_id,
        width=prep["width"],
        height=prep["height"],
        positive_points=pos_pts,
        negative_points=job.negative_points,
        detected_point=detected_target,
    )
    report["points_preview_png"] = str(pts_out)
    report["detected_target_point"] = detected_target
    report["gpu_allocated"] = guard.allocated_gpu or gpu
    report["elapsed_sec"] = round(time.time() - t0, 2)

    table = Table(title=f"SAM2 Mask Preview Report: {job.job_id}")
    table.add_column("Metric", style="cyan", no_wrap=True)
    table.add_column("Value", style="green" if report["status"] == "OK" else "yellow")
    table.add_row("Status", report["status"])
    table.add_row("Frames / Size", f"{report['total_frames']}f @ {report['width']}x{report['height']}")
    table.add_row(
        "Coverage (F0 / Min / Avg / Max)",
        f"{report['frame0_coverage_pct']:.1f}% / {report['min_coverage_pct']:.1f}% / "
        f"{report['avg_coverage_pct']:.1f}% / {report['max_coverage_pct']:.1f}%",
    )
    table.add_row("Empty / Oversized Frames", f"{report['empty_frames']} / {report['oversized_frames']}")
    table.add_row("Mask Contact Sheet", report["mask_preview_png"])
    table.add_row("Report JSON", report["report_json"])
    console.print(table)
    for w in report["warnings"]:
        console.print(f"[yellow]WARN:[/yellow] {w}")
    return report


def _parse_marker_json(stdout: str, prefix: str) -> Optional[dict[str, Any]]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            try:
                return json.loads(line.split("=", 1)[1].strip())
            except Exception:
                return None
    return None


def _parse_marker_value(stdout: str, prefix: str) -> Optional[str]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            return line.split("=", 1)[1].strip()
    return None


def run_character_swap(
    job: CharacterSwapJob,
    job_dir: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "wan-animate",
    dry_run: bool = False,
    quant_override: Optional[str] = None,
    turbo_override: Optional[bool] = None,
    max_wait_sec: int = 7200,
) -> dict[str, Any]:
    """Execute end-to-end Wan2.2-Animate character replacement on Colab GPU (G4 / A100 / H100)."""
    effective_job = job.model_copy(
        update={
            "quant": quant_override if quant_override is not None else job.quant,
            "turbo": turbo_override if turbo_override is not None else job.turbo,
        }
    )

    if dry_run:
        return dry_run_character_swap(effective_job, job_dir, gpu=gpu)

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    meta = _estimate_source_clip(effective_job, job_dir)
    char_lora_path = _resolve_character_lora(effective_job, job_dir)
    remote_char_lora_src = _resolve_remote_character_lora(effective_job)
    inputs_dir = job_dir / "inputs"
    renders_dir = job_dir / "renders"
    review_dir = job_dir / "review"
    final_dir = job_dir / "final"
    build_dir = job_dir / ".build"
    for d in (inputs_dir, renders_dir, review_dir, final_dir, build_dir):
        d.mkdir(parents=True, exist_ok=True)

    console.print("[cyan]Preparing normalized source video and character image locally...[/cyan]")
    prepared_video_path = inputs_dir / f"{effective_job.job_id}_prepared.mp4"
    prepared_char_path = inputs_dir / f"{effective_job.job_id}_character.png"

    normalize_character_image(
        meta["src_char"],
        prepared_char_path,
        target_width=meta["width"],
        target_height=meta["height"],
    )
    prep = prepare_source_video(
        meta["src_video"],
        prepared_video_path,
        width=meta["width"],
        height=meta["height"],
        fps=effective_job.fps,
        start_sec=effective_job.start_sec,
        duration_sec=effective_job.duration_sec,
    )

    will_swap_voice = bool(meta["src_voice"] is not None and prep["has_audio"])
    prepared_voice_ref_path: Optional[Path] = None
    if meta["src_voice"] is not None and not prep["has_audio"]:
        console.print("[yellow]WARN: Source video has no audio track; skipping Colab voice swap.[/yellow]")
    elif will_swap_voice:
        prepared_voice_ref_path = inputs_dir / f"{effective_job.job_id}_voice_ref.wav"
        normalize_voice_reference(
            meta["src_voice"],
            prepared_voice_ref_path,
            sample_rate=44100 if effective_job.voice_f0_condition else 24000,
        )

    print_character_swap_summary(
        effective_job,
        width=prep["width"],
        height=prep["height"],
        total_frames=prep["total_frames"],
        duration_sec=prep["duration"],
        has_audio=prep["has_audio"],
        gpu=gpu,
    )

    is_v2 = effective_job.engine == "animate2"
    engine_label = "Wan2.2-Animate-2-14B" if is_v2 else "Wan2.2-Animate-14B"
    bootstrap_py = build_dir / "wan_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_bootstrap_script(
            effective_job.quant,
            _weights_by_quant(effective_job),
            engine=effective_job.engine,
            need_sam2=(not is_v2 and effective_job.mode == "replace"),
        ),
        encoding="utf-8",
    )

    t0 = time.time()
    detected_target: Optional[dict[str, Any]] = None
    face_crop_stats: Optional[dict[str, Any]] = None
    raw_render_mp4 = renders_dir / f"{effective_job.job_id}_raw.mp4"
    swapped_audio_wav: Optional[Path] = None

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        console.print(f"[cyan]Bootstrapping ComfyUI + {engine_label} weights...[/cyan]")
        boot_res = exec_python_file(session_name, bootstrap_py, timeout=2400)
        boot_state = _parse_marker_json(boot_res.stdout, "WAN_BOOTSTRAP_STATE=")
        if not boot_state:
            raise ColabCommandError(
                f"Wan bootstrap did not emit WAN_BOOTSTRAP_STATE.\nSTDOUT:\n{boot_res.stdout}\nSTDERR:\n{boot_res.stderr}"
            )

        effective_quant = str(boot_state["effective_quant"])
        save_video_info = boot_state.get("save_video_info") or {}
        console.print(
            f"[green]Remote {engine_label} ready:[/green] {boot_state.get('gpu_name')} "
            f"({boot_state.get('vram_gb')}GB) | quant={effective_quant}"
        )

        remote_vid_name = f"wan_{effective_job.job_id}_source.mp4"
        remote_face_name = None if is_v2 else face_video_name_for(remote_vid_name)
        remote_char_name = f"wan_{effective_job.job_id}_char.png"
        pos_pts = effective_job.effective_positive_points()
        anchor_px = (
            normalized_point_to_pixel(pos_pts[0][0], pos_pts[0][1], prep["width"], prep["height"])
            if (not is_v2 and pos_pts)
            else None
        )
        upload_file(session_name, prepared_video_path, f"/content/ComfyUI/input/{remote_vid_name}")
        upload_file(session_name, prepared_char_path, f"/content/ComfyUI/input/{remote_char_name}")
        remote_char_lora_name: Optional[str] = None
        if remote_char_lora_src is not None:
            remote_char_lora_name = f"char_{effective_job.job_id}_{Path(remote_char_lora_src).name}"
            _stage_character_lora_remote(
                session_name,
                build_dir,
                target_remote_path=f"/content/ComfyUI/models/loras/{remote_char_lora_name}",
                remote_source_path=remote_char_lora_src,
            )
        elif char_lora_path is not None:
            remote_char_lora_name = f"char_{effective_job.job_id}_{char_lora_path.name}"
            target_remote_lora = f"/content/ComfyUI/models/loras/{remote_char_lora_name}"
            if not _stage_character_lora_remote(
                session_name,
                build_dir,
                target_remote_path=target_remote_lora,
                local_lora_path=char_lora_path,
            ):
                console.print(
                    f"[cyan]Uploading character LoRA {char_lora_path.name} "
                    f"(strength={effective_job.character_lora_strength:.2f})...[/cyan]"
                )
                upload_file(session_name, char_lora_path, target_remote_lora)

        graph = build_wan_animate_comfy_prompt(
            effective_job,
            quant=effective_quant,
            remote_video=remote_vid_name,
            remote_character=remote_char_name,
            width=prep["width"],
            height=prep["height"],
            total_frames=prep["total_frames"],
            has_audio=bool(prep["has_audio"] and effective_job.keep_audio and not will_swap_voice),
            clip_vision_crop=_resolve_clip_vision_crop(meta["src_char"], prep["width"], prep["height"]),
            remote_face_video=remote_face_name,
            remote_character_lora=remote_char_lora_name,
            object_info=save_video_info,
        )
        (build_dir / "wan_graph.json").write_text(
            json.dumps(graph, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        attempt_id = uuid.uuid4().hex[:10]
        render_py = build_dir / "wan_render.py"
        render_py.write_text(
            generate_wan_render_script(
                effective_job.job_id,
                graph,
                remote_video_name=remote_vid_name,
                remote_face_video_name=remote_face_name,
                width=prep["width"],
                height=prep["height"],
                fps=effective_job.fps,
                anchor_point_px=anchor_px,
                auto_detect_target=(not is_v2 and effective_job.mode == "replace" and not pos_pts),
                attempt_id=attempt_id,
                poll_window_sec=90,
            ),
            encoding="utf-8",
        )

        console.print(f"[cyan]Submitting {engine_label} job to ComfyUI (reconnect-safe polling)...[/cyan]")
        deadline = time.time() + max_wait_sec
        remote_out_path: Optional[str] = None
        while time.time() < deadline:
            r_res = exec_python_file(session_name, render_py, timeout=180)
            pt_info = _parse_marker_json(r_res.stdout, "WAN_TARGET_POINT=")
            if pt_info:
                detected_target = pt_info
                console.print(f"[dim]Auto-detected protagonist point: {pt_info}[/dim]")
            fc_info = _parse_marker_json(r_res.stdout, "WAN_FACE_CROP_STATS=")
            if fc_info:
                face_crop_stats = fc_info
                console.print(f"[dim]RGB 512x512 face crop: {fc_info}[/dim]")
            done_val = _parse_marker_value(r_res.stdout, "WAN_RENDER_DONE=")
            if done_val:
                remote_out_path = done_val
                break
            running_val = _parse_marker_value(r_res.stdout, "WAN_RENDER_RUNNING=")
            if running_val:
                console.print(f"[dim]{engine_label} running: {running_val}[/dim]")
                continue
            raise ColabCommandError(
                f"Unexpected Wan render output (no DONE/RUNNING marker).\nSTDOUT:\n{r_res.stdout}\nSTDERR:\n{r_res.stderr}"
            )

        if not remote_out_path:
            raise ColabCommandError(
                f"{engine_label} job '{effective_job.job_id}' exceeded max_wait_sec={max_wait_sec}s."
            )

        console.print(f"[cyan]Downloading rendered video from {remote_out_path}...[/cyan]")
        download_file(session_name, remote_out_path, raw_render_mp4)

        if will_swap_voice and prepared_voice_ref_path is not None:
            remote_voice_path = f"/content/ComfyUI/input/wan_{effective_job.job_id}_voice_ref.wav"
            upload_file(session_name, prepared_voice_ref_path, remote_voice_path)
            voice_swap_py = build_dir / "wan_voice_swap.py"
            voice_swap_py.write_text(
                generate_wan_voice_swap_script(
                    effective_job.job_id,
                    remote_video_name=remote_vid_name,
                    remote_voice_ref_path=remote_voice_path,
                    keep_bg=effective_job.voice_keep_bg,
                    steps=effective_job.voice_steps,
                    cfg_rate=effective_job.voice_cfg_rate,
                    pitch_shift=effective_job.voice_pitch_shift,
                    f0_condition=effective_job.voice_f0_condition,
                ),
                encoding="utf-8",
            )
            console.print("[cyan]Running one-stop Colab GPU voice swap (Demucs + Seed-VC)...[/cyan]")
            v_res = exec_python_file(session_name, voice_swap_py, timeout=900)
            remote_audio_out = _parse_marker_value(v_res.stdout, "WAN_VOICE_SWAP_DONE=")
            if not remote_audio_out:
                raise ColabCommandError(
                    f"Colab voice swap did not emit WAN_VOICE_SWAP_DONE.\nSTDOUT:\n{v_res.stdout}\nSTDERR:\n{v_res.stderr}"
                )
            swapped_audio_wav = renders_dir / f"{effective_job.job_id}_swapped_audio.wav"
            download_file(session_name, remote_audio_out, swapped_audio_wav)

    final_mp4 = final_dir / f"{effective_job.job_id}.mp4"
    mux_original_audio(
        raw_render_mp4,
        prepared_video_path,
        final_mp4,
        keep_audio=effective_job.keep_audio,
        override_audio=swapped_audio_wav,
    )
    review = build_swap_review_artifacts(
        prepared_video_path,
        final_mp4,
        review_dir,
        effective_job.job_id,
        side_by_side=effective_job.side_by_side,
    )

    elapsed_sec = round(time.time() - t0, 2)
    chunks = plan_wan_chunks(
        prep["total_frames"],
        chunk_frames=effective_job.chunk_frames,
        overlap_frames=1 if is_v2 else effective_job.overlap_frames,
    )
    manifest: dict[str, Any] = {
        "job_id": effective_job.job_id,
        "engine": "wan2.2-animate-2-14b" if is_v2 else "wan2.2-animate-14b",
        "animate2_variant": effective_job.effective_animate2_variant() if is_v2 else None,
        "mode": effective_job.mode,
        "gpu_requested": gpu,
        "gpu_allocated": guard.allocated_gpu or gpu,
        "effective_quant": effective_quant,
        "width": prep["width"],
        "height": prep["height"],
        "fps": effective_job.fps,
        "total_frames": prep["total_frames"],
        "chunks": len(chunks),
        "turbo": effective_job.turbo,
        "relight": effective_job.effective_relight(),
        "voice_swapped": swapped_audio_wav is not None,
        "voice_ref": effective_job.voice_ref,
        "voice_keep_bg": effective_job.voice_keep_bg if swapped_audio_wav is not None else None,
        "swapped_audio_wav": str(swapped_audio_wav) if swapped_audio_wav else None,
        "detected_target_point": detected_target,
        "face_crop_stats": face_crop_stats,
        "elapsed_sec": elapsed_sec,
        "final_mp4": str(final_mp4),
        "final_sha256": file_sha256(final_mp4),
        "compare_mp4": str(review["compare_mp4"]) if review["compare_mp4"] else None,
        "contact_png": str(review["contact_png"]) if review["contact_png"] else None,
    }
    manifest_path = final_dir / "swap_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest


def refine_character_swap_face(
    job: CharacterSwapJob,
    job_dir: Path,
    *,
    face_ref: Optional[Path] = None,
    enhance_weight: float = 0.65,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = False,
    session_name: str = "wan-animate",
    dry_run: bool = False,
) -> dict[str, Any]:
    """Run SAM2-masked InsightFace (inswapper_128 + GFPGAN 1.4) face-ID refinement on a rendered swap video."""
    inputs_dir = job_dir / "inputs"
    renders_dir = job_dir / "renders"
    review_dir = job_dir / "review"
    final_dir = job_dir / "final"
    build_dir = job_dir / ".build"
    for d in (inputs_dir, renders_dir, review_dir, final_dir, build_dir):
        d.mkdir(parents=True, exist_ok=True)

    final_mp4 = final_dir / f"{job.job_id}.mp4"
    if not final_mp4.is_file():
        raise FileNotFoundError(
            f"Rendered swap video not found at '{final_mp4}'. Run `cineforge char-swap` first before --refine-face."
        )

    face_ref_src = face_ref.resolve() if face_ref is not None else job.resolve_path(job_dir, job.character)
    if not face_ref_src.is_file():
        raise FileNotFoundError(f"Face reference image not found: {face_ref_src}")

    prepared_face_ref = inputs_dir / f"{job.job_id}_face_ref.png"
    normalize_character_image(face_ref_src, prepared_face_ref)

    mask_mp4 = review_dir / f"{job.job_id}_mask.mp4"
    has_mask = mask_mp4.is_file()
    remote_video = f"/content/wan_fr_{job.job_id}_in.mp4"
    remote_face_ref = f"/content/wan_fr_{job.job_id}_face_ref.png"
    remote_mask = f"/content/wan_fr_{job.job_id}_mask.mp4" if has_mask else None

    refine_py = build_dir / "wan_face_refine.py"
    refine_py.write_text(
        generate_wan_face_refine_script(
            job.job_id,
            remote_video_path=remote_video,
            remote_face_ref_path=remote_face_ref,
            remote_mask_path=remote_mask,
            enhance_weight=enhance_weight,
        ),
        encoding="utf-8",
    )

    if dry_run:
        return {
            "job_id": job.job_id,
            "job_dir": str(job_dir),
            "final_mp4": str(final_mp4),
            "face_ref": str(prepared_face_ref),
            "mask_locked": has_mask,
            "enhance_weight": enhance_weight,
            "refine_script": str(refine_py),
        }

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    raw_refined_mp4 = renders_dir / f"{job.job_id}_face_refined_raw.mp4"
    stats: Optional[dict[str, Any]] = None

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        console.print(
            f"[cyan]Uploading video + close-up face ref"
            f"{' + SAM2 mask' if has_mask else ''} for InsightFace + GFPGAN refinement...[/cyan]"
        )
        upload_file(session_name, final_mp4, remote_video)
        upload_file(session_name, prepared_face_ref, remote_face_ref)
        if has_mask:
            upload_file(session_name, mask_mp4, remote_mask)

        res = exec_python_file(session_name, refine_py, timeout=900)
        stats = _parse_marker_json(res.stdout, "WAN_FACE_REFINE_STATS=")
        done_path = _parse_marker_value(res.stdout, "WAN_FACE_REFINE_DONE=")
        if not done_path:
            raise ColabCommandError(
                f"Face refinement did not emit WAN_FACE_REFINE_DONE.\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
            )
        download_file(session_name, done_path, raw_refined_mp4)

    backup_mp4 = renders_dir / f"{job.job_id}_pre_face_refine.mp4"
    shutil.copy2(final_mp4, backup_mp4)
    mux_original_audio(
        raw_refined_mp4,
        backup_mp4,
        final_mp4,
        keep_audio=job.keep_audio,
    )

    prepared_video_path = inputs_dir / f"{job.job_id}_prepared.mp4"
    review: dict[str, Optional[Path]] = {"compare_mp4": None, "contact_png": None}
    if prepared_video_path.is_file():
        review = build_swap_review_artifacts(
            prepared_video_path,
            final_mp4,
            review_dir,
            job.job_id,
            side_by_side=job.side_by_side,
        )

    manifest_path = final_dir / "swap_manifest.json"
    manifest: dict[str, Any] = {}
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest.update(
        {
            "job_id": job.job_id,
            "face_refined": True,
            "face_ref": str(face_ref_src),
            "face_enhance_weight": enhance_weight,
            "face_refine_stats": stats,
            "pre_face_refine_mp4": str(backup_mp4),
            "final_mp4": str(final_mp4),
            "final_sha256": file_sha256(final_mp4),
        }
    )
    if review["compare_mp4"]:
        manifest["compare_mp4"] = str(review["compare_mp4"])
    if review["contact_png"]:
        manifest["contact_png"] = str(review["contact_png"])
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest
