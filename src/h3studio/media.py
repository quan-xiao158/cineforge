"""Local media utilities: ffmpeg frame extraction, multi-shot stitching, and optional Gemini keyframe generation."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any, Literal, Optional

import requests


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


def generate_keyframe_gemini(
    prompt: str,
    output_png: Path,
    ref_images: Optional[list[Path]] = None,
    model: str = "gemini-2.5-flash-image",
) -> Path:
    """Generate a keyframe image using Google Gemini API (requires GEMINI_API_KEY)."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY environment variable is not set. "
            "Set GEMINI_API_KEY, or ask Antigravity (agy) to use its built-in image-generator subagent."
        )

    parts: list[dict[str, Any]] = []
    for ref in ref_images or []:
        if not ref.is_file():
            raise FileNotFoundError(f"Reference image not found: {ref}")
        mime = "image/png" if ref.suffix.lower() == ".png" else "image/jpeg"
        b64 = base64.b64encode(ref.read_bytes()).decode("ascii")
        parts.append({"inlineData": {"mimeType": mime, "data": b64}})
    parts.append({"text": prompt})

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {"responseModalities": ["IMAGE", "TEXT"]},
    }
    resp = requests.post(url, params={"key": api_key}, json=payload, timeout=120)
    if resp.status_code != 200:
        raise RuntimeError(f"Gemini image generation failed ({resp.status_code}): {resp.text}")

    data = resp.json()
    for cand in data.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                raw = base64.b64decode(inline["data"])
                output_png.parent.mkdir(parents=True, exist_ok=True)
                output_png.write_bytes(raw)
                return output_png

    raise RuntimeError(f"No image returned by Gemini API: {json.dumps(data)[:500]}")


def generate_keyframe(
    prompt: str,
    output_png: Path,
    *,
    ref_images: Optional[list[Path]] = None,
    provider: Literal["auto", "volcengine", "gemini"] = "auto",
    model: Optional[str] = None,
    size: str = "2K",
) -> Path:
    """Unified keyframe generator supporting Volcengine Seedream and Gemini Image API."""
    from h3studio.config import get_ark_api_key
    from h3studio.volc_ark import generate_keyframe_volcengine

    chosen = provider
    if chosen == "auto":
        if get_ark_api_key():
            chosen = "volcengine"
        elif os.environ.get("GEMINI_API_KEY", "").strip():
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
        model=model or "gemini-2.5-flash-image",
    )
