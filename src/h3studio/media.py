"""Local media utilities: ffmpeg frame extraction, multi-shot stitching, and optional Gemini keyframe generation."""

from __future__ import annotations

import base64
import hashlib
import io
import json
import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any, Literal, Optional

import requests
from PIL import Image

from h3studio.config import (
    get_gemini_api_key,
    get_gemini_base_url,
    get_gemini_image_model,
    load_dotenv_if_present,
)


def _resolve_tool(name: str, fallback: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    if Path(fallback).is_file():
        return fallback
    raise RuntimeError(f"Required tool '{name}' not found in PATH or at {fallback}.")


def ffmpeg_bin() -> str:
    return _resolve_tool("ffmpeg", "/opt/homebrew/bin/ffmpeg")


def ffprobe_bin() -> str:
    return _resolve_tool("ffprobe", "/opt/homebrew/bin/ffprobe")


def file_sha256(path: Path) -> str:
    """Compute hex SHA-256 digest of a file."""
    if not path.is_file():
        raise FileNotFoundError(f"File not found for hashing: {path}")
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def probe_media(path: Path) -> dict[str, Any]:
    """Return duration, dimensions, frame count, and audio presence via ffprobe."""
    if not path.is_file():
        raise FileNotFoundError(f"Media file not found: {path}")
    cmd = [
        ffprobe_bin(),
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    data = json.loads(res.stdout)
    streams = data.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if v_stream is None:
        raise RuntimeError(f"No video stream found in {path}")

    duration = float(data.get("format", {}).get("duration") or v_stream.get("duration") or 0.0)
    nb_frames_raw = v_stream.get("nb_frames")
    nb_frames = int(nb_frames_raw) if nb_frames_raw and str(nb_frames_raw).isdigit() else None
    return {
        "duration": duration,
        "width": int(v_stream["width"]),
        "height": int(v_stream["height"]),
        "nb_frames": nb_frames,
        "has_audio": a_stream is not None,
    }


def extract_frame(
    video_path: Path,
    output_png: Path,
    position: Literal["first", "last"] = "last",
) -> Path:
    """Extract the first or last frame of a video as a PNG image."""
    output_png.parent.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg_bin()

    if position == "first":
        cmd = [ff, "-y", "-i", str(video_path), "-frames:v", "1", str(output_png)]
        subprocess.run(cmd, capture_output=True, text=True, check=True)
    else:
        cmd = [
            ff,
            "-y",
            "-sseof",
            "-0.15",
            "-i",
            str(video_path),
            "-update",
            "1",
            "-frames:v",
            "1",
            str(output_png),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not output_png.is_file() or output_png.stat().st_size == 0:
            info = probe_media(video_path)
            total_frames = info.get("nb_frames")
            if not total_frames:
                # Count frames explicitly if container lacks nb_frames metadata
                count_res = subprocess.run(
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
                    check=True,
                )
                total_frames = int(count_res.stdout.strip())
            last_idx = max(0, total_frames - 1)
            fallback_cmd = [
                ff,
                "-y",
                "-i",
                str(video_path),
                "-vf",
                f"select=eq(n\\,{last_idx})",
                "-vframes",
                "1",
                str(output_png),
            ]
            subprocess.run(fallback_cmd, capture_output=True, text=True, check=True)

    if not output_png.is_file() or output_png.stat().st_size == 0:
        raise RuntimeError(f"Failed to extract {position} frame from {video_path}")
    return output_png


def extract_frame_at_time(
    video_path: Path,
    output_png: Path,
    timestamp_sec: float,
) -> Path:
    """Extract a single PNG frame at timestamp_sec, falling back cleanly near EOF."""
    if timestamp_sec <= 0.001:
        return extract_frame(video_path, output_png, position="first")
    output_png.parent.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg_bin()
    cmd = [
        ff,
        "-y",
        "-ss",
        f"{max(0.0, float(timestamp_sec)):.3f}",
        "-i",
        str(video_path),
        "-frames:v",
        "1",
        str(output_png),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not output_png.is_file() or output_png.stat().st_size == 0:
        return extract_frame(video_path, output_png, position="last")
    return output_png


def extract_multi_keyframes(
    video_path: Path,
    out_dir: Path,
    prefix: str,
    count: int = 3,
) -> list[Path]:
    """Extract evenly spaced keyframes (start, middle, end) from a video as PNG files."""
    if count <= 1:
        return [extract_frame(video_path, out_dir / f"{prefix}_kf0.png", position="first")]
    out_dir.mkdir(parents=True, exist_ok=True)
    info = probe_media(video_path)
    duration = max(0.1, float(info.get("duration") or 1.0))

    results: list[Path] = []
    for idx in range(count):
        out_png = out_dir / f"{prefix}_kf{idx}.png"
        if idx == 0:
            extract_frame(video_path, out_png, position="first")
        elif idx == count - 1:
            extract_frame(video_path, out_png, position="last")
        else:
            ts = duration * (idx / float(count - 1))
            extract_frame_at_time(video_path, out_png, ts)
        results.append(out_png)
    return results


def stitch_videos(
    shot_mp4s: list[Path],
    output_mp4: Path,
    width: int,
    height: int,
    fps: int = 24,
) -> Path:
    """Normalize and concatenate shot MP4s (handling silent clips safely) into output_mp4."""
    if not shot_mp4s:
        raise ValueError("shot_mp4s cannot be empty")
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg_bin()

    infos = [probe_media(p) for p in shot_mp4s]
    cmd: list[str] = [ff, "-y"]
    for p in shot_mp4s:
        cmd.extend(["-i", str(p)])

    filter_parts: list[str] = []
    concat_inputs: list[str] = []

    for idx, info in enumerate(infos):
        v_label = f"v{idx}"
        a_label = f"a{idx}"
        filter_parts.append(
            f"[{idx}:v]scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,"
            f"setsar=1,fps={fps},format=yuv420p[{v_label}]"
        )
        if info["has_audio"]:
            filter_parts.append(
                f"[{idx}:a]aresample=32000,aformat=sample_fmts=fltp:channel_layouts=stereo[{a_label}]"
            )
        else:
            dur = max(0.1, float(info["duration"]) or 1.0)
            filter_parts.append(
                f"anullsrc=channel_layout=stereo:sample_rate=32000,atrim=duration={dur:.4f}[{a_label}]"
            )
        concat_inputs.append(f"[{v_label}][{a_label}]")

    n = len(shot_mp4s)
    filter_parts.append(f"{''.join(concat_inputs)}concat=n={n}:v=1:a=1[outv][outa]")
    filter_complex = ";".join(filter_parts)

    cmd.extend(
        [
            "-filter_complex",
            filter_complex,
            "-map",
            "[outv]",
            "-map",
            "[outa]",
            "-c:v",
            "libx264",
            "-crf",
            "18",
            "-preset",
            "medium",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(output_mp4),
        ]
    )
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg stitch failed:\n{res.stderr}")
    if not output_mp4.is_file() or output_mp4.stat().st_size == 0:
        raise RuntimeError(f"Stitched output missing or empty: {output_mp4}")
    return output_mp4


def probe_audio_duration(audio_path: Path) -> float:
    """Return exact duration in seconds for an audio or video file via ffprobe."""
    if not audio_path.is_file():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")
    cmd = [
        ffprobe_bin(),
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(audio_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    data = json.loads(res.stdout)
    streams = data.get("streams", [])
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    dur_raw = (data.get("format") or {}).get("duration") or (a_stream or {}).get("duration")
    if dur_raw is None:
        raise RuntimeError(f"Could not determine duration for media file: {audio_path}")
    return max(0.0, float(dur_raw))


def extract_audio_wav(
    media_path: Path,
    output_wav: Path,
    *,
    sample_rate: int = 44100,
    channels: int = 2,
) -> Path:
    """Extract uncompressed 16-bit PCM WAV from a video or audio file."""
    if not media_path.is_file():
        raise FileNotFoundError(f"Media file not found: {media_path}")
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(media_path),
        "-vn",
        "-ar",
        str(int(sample_rate)),
        "-ac",
        str(int(channels)),
        "-c:a",
        "pcm_s16le",
        str(output_wav),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not output_wav.is_file() or output_wav.stat().st_size == 0:
        raise RuntimeError(f"ffmpeg audio extraction failed for {media_path}:\n{res.stderr}")
    return output_wav


def mux_audio_lossless(
    video_path: Path,
    audio_path: Path,
    output_mp4: Path,
    *,
    audio_bitrate: str = "192k",
) -> Path:
    """Replace a video's audio track while copying the video stream losslessly."""
    if not video_path.is_file():
        raise FileNotFoundError(f"Video file not found: {video_path}")
    if not audio_path.is_file():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(video_path),
        "-i",
        str(audio_path),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        audio_bitrate,
        "-shortest",
        "-movflags",
        "+faststart",
        str(output_mp4),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not output_mp4.is_file() or output_mp4.stat().st_size == 0:
        raise RuntimeError(f"ffmpeg audio mux failed:\n{res.stderr}")
    return output_mp4


def wrap_audio_to_ref_mp4(
    audio_path: Path,
    output_mp4: Path,
    *,
    width: int = 256,
    height: int = 256,
    fps: int = 24,
) -> Path:
    """Wrap standalone audio into a compact black-canvas MP4 for H3 ref_video_audios."""
    if not audio_path.is_file():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c=black:s={int(width)}x{int(height)}:r={int(fps)}",
        "-i",
        str(audio_path),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "libx264",
        "-tune",
        "stillimage",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        str(output_mp4),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not output_mp4.is_file() or output_mp4.stat().st_size == 0:
        raise RuntimeError(f"ffmpeg wrap_audio_to_ref_mp4 failed:\n{res.stderr}")
    return output_mp4


GEMINI_IMAGE_PRESETS: dict[str, dict[str, Any]] = {
    "nano-banana-3": {
        "model_id": "gemini-nano-banana-3",
        "supports_image_size": True,
        "supports_background": True,
        "desc": "Nano Banana 3 旗舰生图/多图参考编辑（支持 1K/2K/4K/8K、多画幅、透明通道）",
    },
    "nano-banana-2.1": {
        "model_id": "gemini-nano-banana-2.1",
        "supports_image_size": True,
        "supports_background": False,
        "desc": "Nano Banana 2.1 高效生图与精准文字渲染（1K/2K/4K）",
    },
    "nano-banana-2-lite": {
        "model_id": "gemini-3.1-flash-lite-image",
        "supports_image_size": True,
        "supports_background": False,
        "desc": "Nano Banana 2 Lite 极速高性价比生图",
    },
    "gemini-2.5-flash-image": {
        "model_id": "gemini-2.5-flash-image",
        "supports_image_size": False,
        "supports_background": False,
        "desc": "Gemini 2.5 Flash Image 经典兼容模型",
    },
}

GEMINI_VALID_IMAGE_SIZES = {"1K", "2K", "4K", "8K"}


def resolve_gemini_image_model(name_or_id: Optional[str] = None) -> tuple[str, dict[str, Any]]:
    """Resolve Gemini image model alias, exact preset model ID, env override, or custom raw ID."""
    raw = (name_or_id or "").strip() or get_gemini_image_model()
    if raw in GEMINI_IMAGE_PRESETS:
        meta = dict(GEMINI_IMAGE_PRESETS[raw])
        meta["alias"] = raw
        meta["custom"] = False
        return str(meta["model_id"]), meta
    for alias, preset in GEMINI_IMAGE_PRESETS.items():
        if raw == preset["model_id"]:
            meta = dict(preset)
            meta["alias"] = alias
            meta["custom"] = False
            return str(meta["model_id"]), meta
    return raw, {
        "alias": raw,
        "model_id": raw,
        "supports_image_size": True,
        "supports_background": False,
        "custom": True,
        "desc": "Custom Google AI Studio / Gemini Image Model ID",
    }


def check_gemini_status(model: Optional[str] = None) -> dict[str, Any]:
    """Verify GEMINI_API_KEY configuration and check model metadata reachability (no billable generation)."""
    load_dotenv_if_present()
    api_key = get_gemini_api_key()
    base_url = get_gemini_base_url()
    model_id, meta = resolve_gemini_image_model(model)
    if not api_key:
        return {
            "authenticated": False,
            "reason": "missing_gemini_api_key",
            "base_url": base_url,
            "model": model_id,
            "model_alias": meta["alias"],
        }

    url = f"{base_url}/models/{model_id}"
    try:
        resp = requests.get(url, headers={"x-goog-api-key": api_key}, timeout=10)
    except requests.RequestException as exc:
        return {
            "authenticated": False,
            "reason": f"network_error: {exc}",
            "base_url": base_url,
            "model": model_id,
            "model_alias": meta["alias"],
        }

    if resp.status_code != 200:
        return {
            "authenticated": False,
            "reason": f"http_{resp.status_code}: {resp.text[:300]}",
            "base_url": base_url,
            "model": model_id,
            "model_alias": meta["alias"],
        }

    return {
        "authenticated": True,
        "reason": "ok",
        "base_url": base_url,
        "model": model_id,
        "model_alias": meta["alias"],
    }


def _detect_image_mime(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".png":
        return "image/png"
    if suffix == ".webp":
        return "image/webp"
    if suffix in (".jpg", ".jpeg"):
        return "image/jpeg"
    try:
        with Image.open(path) as img:
            fmt = (img.format or "").upper()
    except OSError:
        return "image/png"
    return {
        "JPEG": "image/jpeg",
        "JPG": "image/jpeg",
        "WEBP": "image/webp",
        "PNG": "image/png",
    }.get(fmt, "image/png")


def _encode_gemini_ref_image(
    path: Path,
    *,
    max_dim: int = 2048,
    compress_threshold_bytes: int = 512 * 1024,
) -> tuple[str, str]:
    """Encode a reference image as (mime_type, base64), compressing large images in memory."""
    if not path.is_file():
        raise FileNotFoundError(f"Reference image not found: {path}")
    raw_size = path.stat().st_size
    with Image.open(path) as img:
        width, height = img.size
        has_alpha = False
        if img.mode in ("RGBA", "LA"):
            has_alpha = img.getchannel("A").getextrema()[0] < 255
        elif "transparency" in img.info:
            has_alpha = img.convert("RGBA").getchannel("A").getextrema()[0] < 255

        if raw_size <= compress_threshold_bytes and max(width, height) <= max_dim:
            return _detect_image_mime(path), base64.b64encode(path.read_bytes()).decode("ascii")

        work = img.copy() if max(width, height) > max_dim else img
        if max(width, height) > max_dim:
            work.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        buf = io.BytesIO()
        if has_alpha:
            if work.mode not in ("RGBA", "LA"):
                work = work.convert("RGBA")
            work.save(buf, format="PNG", optimize=True)
            return "image/png", base64.b64encode(buf.getvalue()).decode("ascii")

        if work.mode != "RGB":
            work = work.convert("RGB")
        work.save(buf, format="JPEG", quality=92, optimize=True)
        return "image/jpeg", base64.b64encode(buf.getvalue()).decode("ascii")


def _extract_gemini_image_b64(payloads: list[dict[str, Any]]) -> Optional[str]:
    """Return the final non-thought inline image base64 payload (or last image as fallback)."""
    final_img: Optional[str] = None
    fallback_img: Optional[str] = None
    for payload in payloads:
        for cand in payload.get("candidates", []):
            for part in cand.get("content", {}).get("parts", []):
                inline = part.get("inlineData") or part.get("inline_data")
                if inline and inline.get("data"):
                    b64 = inline["data"]
                    fallback_img = b64
                    if not part.get("thought"):
                        final_img = b64
    return final_img or fallback_img


def generate_keyframe_gemini(
    prompt: str,
    output_png: Path,
    ref_images: Optional[list[Path]] = None,
    model: Optional[str] = None,
    *,
    aspect_ratio: Optional[str] = None,
    image_size: Optional[str] = None,
    background: Optional[str] = None,
    timeout_sec: int = 180,
    max_attempts: int = 3,
) -> Path:
    """Generate a keyframe image using Google AI Studio Gemini / Nano Banana API."""
    load_dotenv_if_present()
    api_key = get_gemini_api_key()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set in environment or .env. "
            "Add GEMINI_API_KEY=... to .env (see .env.example), or use --provider volcengine."
        )

    base_url = get_gemini_base_url()
    resolved_model, meta = resolve_gemini_image_model(model)

    parts: list[dict[str, Any]] = []
    for ref in ref_images or []:
        mime, b64 = _encode_gemini_ref_image(ref)
        parts.append({"inlineData": {"mimeType": mime, "data": b64}})
    parts.append({"text": prompt})

    generation_config: dict[str, Any] = {"responseModalities": ["IMAGE", "TEXT"]}
    image_config: dict[str, str] = {}
    if aspect_ratio and aspect_ratio.strip():
        image_config["aspectRatio"] = aspect_ratio.strip()
    if image_size and image_size.strip() and meta.get("supports_image_size", True):
        normalized_size = image_size.strip().upper()
        if normalized_size in GEMINI_VALID_IMAGE_SIZES:
            image_config["imageSize"] = normalized_size
    if background and background.strip() and meta.get("supports_background", False):
        image_config["background"] = background.strip().lower()
    if image_config:
        generation_config["imageConfig"] = image_config

    url = f"{base_url}/models/{resolved_model}:streamGenerateContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
        "Connection": "close",
    }
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": generation_config,
    }

    attempts = max(1, max_attempts)
    backoffs = (2, 5)
    for attempt in range(1, attempts + 1):
        try:
            with requests.post(
                url,
                params={"alt": "sse"},
                headers=headers,
                json=payload,
                timeout=(30, timeout_sec),
                stream=True,
            ) as resp:
                if resp.status_code in (429, 500, 502, 503, 504):
                    body_preview = resp.text[:500]
                    if attempt < attempts:
                        time.sleep(backoffs[min(attempt - 1, len(backoffs) - 1)])
                        continue
                    raise RuntimeError(
                        f"Gemini image generation failed ({resp.status_code}) for model '{resolved_model}': {body_preview}"
                    )
                if resp.status_code != 200:
                    raise RuntimeError(
                        f"Gemini image generation failed ({resp.status_code}) for model '{resolved_model}': {resp.text[:500]}"
                    )

                content_type = (resp.headers.get("Content-Type") or "").lower()
                chunks: list[dict[str, Any]] = []
                if "application/json" in content_type and "text/event-stream" not in content_type:
                    body = resp.json()
                    chunks = body if isinstance(body, list) else [body]
                else:
                    for raw_line in resp.iter_lines(decode_unicode=True):
                        if not raw_line:
                            continue
                        line = raw_line.strip()
                        if not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if not data_str or data_str == "[DONE]":
                            continue
                        chunks.append(json.loads(data_str))

                image_b64 = _extract_gemini_image_b64(chunks)
                if not image_b64:
                    raise RuntimeError(
                        f"No image returned by Gemini API: {json.dumps(chunks[-1] if chunks else {})[:500]}"
                    )
                raw = base64.b64decode(image_b64)
                output_png.parent.mkdir(parents=True, exist_ok=True)
                with Image.open(io.BytesIO(raw)) as img:
                    img.save(output_png, format="PNG")
                return output_png
        except requests.RequestException as exc:
            if attempt < attempts:
                time.sleep(backoffs[min(attempt - 1, len(backoffs) - 1)])
                continue
            raise RuntimeError(
                f"Gemini image generation network/proxy error for model '{resolved_model}' "
                f"after {attempts} attempts: {exc}"
            ) from exc

    raise RuntimeError(f"Gemini image generation failed for model '{resolved_model}'.")


def generate_keyframe(
    prompt: str,
    output_png: Path,
    *,
    ref_images: Optional[list[Path]] = None,
    provider: Literal["auto", "volcengine", "gemini"] = "auto",
    model: Optional[str] = None,
    size: str = "2K",
    aspect_ratio: Optional[str] = None,
    background: Optional[str] = None,
) -> Path:
    """Unified keyframe generator supporting Volcengine Seedream and Gemini / Nano Banana Image API."""
    from h3studio.config import get_ark_api_key
    from h3studio.volc_ark import generate_keyframe_volcengine

    chosen = provider
    if chosen == "auto":
        if get_ark_api_key():
            chosen = "volcengine"
        elif get_gemini_api_key():
            chosen = "gemini"
        else:
            raise RuntimeError(
                "Neither ARK_API_KEY (for Volcengine Seedream) nor GEMINI_API_KEY is set. "
                "Configure one in .env, or ask Antigravity (agy) to use its image-generator subagent."
            )

    if chosen == "volcengine":
        return generate_keyframe_volcengine(
            prompt,
            output_png,
            ref_images=ref_images,
            model=model,
            size=size,
        )
    return generate_keyframe_gemini(
        prompt,
        output_png,
        ref_images=ref_images,
        model=model,
        aspect_ratio=aspect_ratio,
        image_size=size,
        background=background,
    )
