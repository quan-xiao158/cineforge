"""Lightweight media proxies for context-safe agent inspection.

Converts large videos, lossless WAV audio, and batches of high-resolution
images into compact JPEG contact sheets, low-bitrate MP4 previews, mono 64kbps
MP3 clips, or comparison grids so conversations stay fast and responsive.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


def _require_file(path: Path) -> Path:
    if not path.is_file():
        raise FileNotFoundError(f"Input file not found: {path}")
    return path


def _run_cmd(cmd: list[str]) -> str:
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        detail = proc.stderr.strip() or proc.stdout.strip()
        raise RuntimeError(f"Command failed ({proc.returncode}): {' '.join(cmd)}\n{detail}")
    return proc.stdout


def _format_ts(seconds: float) -> str:
    total = max(0.0, seconds)
    mins = int(total // 60)
    secs = total - mins * 60
    return f"{mins:02d}:{secs:04.1f}"


def probe_duration(media_path: Path) -> float:
    """Return media duration in seconds via ffprobe."""
    _require_file(media_path)
    out = _run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(media_path),
        ]
    ).strip()
    try:
        duration = float(out)
    except ValueError as exc:
        raise RuntimeError(f"Unable to parse duration for {media_path}: {out!r}") from exc
    if not math.isfinite(duration) or duration < 0:
        raise RuntimeError(f"Invalid duration for {media_path}: {duration!r}")
    return duration


def make_contact_sheet(
    video_path: Path,
    output_path: Path,
    *,
    cols: int = 3,
    rows: int = 2,
    tile_width: int = 480,
    quality: int = 82,
) -> Path:
    """Extract evenly spaced video frames and compose a labeled JPEG contact sheet."""
    _require_file(video_path)
    if cols <= 0 or rows <= 0 or tile_width <= 0:
        raise ValueError("cols, rows, and tile_width must be positive integers")

    duration = probe_duration(video_path)
    count = cols * rows
    timestamps = (
        [(i + 0.5) * duration / count for i in range(count)]
        if duration > 0
        else [0.0]
    )

    tiles: list[tuple[float, Image.Image]] = []
    with tempfile.TemporaryDirectory(prefix="cineforge_sheet_") as tmp_dir:
        tmp = Path(tmp_dir)
        for idx, ts in enumerate(timestamps):
            frame_file = tmp / f"frame_{idx:03d}.png"
            _run_cmd(
                [
                    "ffmpeg",
                    "-y",
                    "-ss",
                    f"{ts:.3f}",
                    "-i",
                    str(video_path),
                    "-frames:v",
                    "1",
                    "-vf",
                    f"scale={tile_width}:-2:flags=lanczos",
                    "-pix_fmt",
                    "rgb24",
                    str(frame_file),
                ]
            )
            with Image.open(frame_file) as img:
                tiles.append((ts, img.convert("RGB").copy()))

    tile_h = max(img.height for _, img in tiles)
    grid_rows = math.ceil(len(tiles) / cols)
    canvas = Image.new("RGB", (cols * tile_width, grid_rows * tile_h), (17, 17, 17))
    draw = ImageDraw.Draw(canvas)

    for idx, (ts, tile) in enumerate(tiles):
        r, c = divmod(idx, cols)
        x = c * tile_width
        y = r * tile_h
        offset_y = y + (tile_h - tile.height) // 2
        canvas.paste(tile, (x, offset_y))
        label = _format_ts(ts)
        draw.rectangle([x + 6, y + 6, x + 68, y + 24], fill=(0, 0, 0))
        draw.text((x + 12, y + 9), label, fill=(255, 255, 255))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(output_path, format="JPEG", quality=quality, optimize=True)
    return output_path


def make_video_proxy(
    video_path: Path,
    output_path: Path,
    *,
    max_height: int = 540,
    max_mb: float = 1.5,
    audio_kbps: int = 64,
    start: float | None = None,
    duration: float | None = None,
) -> Path:
    """Transcode a video into a compact SDR H.264/AAC MP4 preview."""
    _require_file(video_path)
    if max_height <= 0 or max_mb <= 0 or audio_kbps <= 0:
        raise ValueError("max_height, max_mb, and audio_kbps must be positive")
    if start is not None and start < 0:
        raise ValueError("start must be non-negative")
    if duration is not None and duration <= 0:
        raise ValueError("duration must be positive")

    total = probe_duration(video_path)
    start_sec = start or 0.0
    remaining = max(total - start_sec, 0.5)
    eff_dur = min(duration, remaining) if duration is not None else remaining
    raw_v_kbps = int((max_mb * 8 * 1024 * 0.90) / eff_dur) - audio_kbps
    v_kbps = max(180, min(1200, raw_v_kbps))

    cmd = ["ffmpeg", "-y"]
    if start is not None:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(video_path)]
    if duration is not None:
        cmd += ["-t", f"{duration:.3f}"]
    cmd += [
        "-vf",
        f"scale=-2:'min(ih,{max_height})':flags=lanczos",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-b:v",
        f"{v_kbps}k",
        "-maxrate",
        f"{int(v_kbps * 1.25)}k",
        "-bufsize",
        f"{int(v_kbps * 2)}k",
        "-c:a",
        "aac",
        "-ac",
        "1",
        "-b:a",
        f"{audio_kbps}k",
        "-movflags",
        "+faststart",
        str(output_path),
    ]
    output_path.parent.mkdir(parents=True, exist_ok=True)
    _run_cmd(cmd)
    return output_path


def make_audio_proxy(
    media_path: Path,
    output_path: Path,
    *,
    kbps: int = 64,
    start: float | None = None,
    duration: float | None = None,
) -> Path:
    """Convert audio or a video's soundtrack to a mono 24kHz MP3 clip."""
    _require_file(media_path)
    if kbps <= 0:
        raise ValueError("kbps must be positive")
    if start is not None and start < 0:
        raise ValueError("start must be non-negative")
    if duration is not None and duration <= 0:
        raise ValueError("duration must be positive")

    cmd = ["ffmpeg", "-y"]
    if start is not None:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(media_path)]
    if duration is not None:
        cmd += ["-t", f"{duration:.3f}"]
    cmd += [
        "-vn",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-c:a",
        "libmp3lame",
        "-b:a",
        f"{kbps}k",
        str(output_path),
    ]
    output_path.parent.mkdir(parents=True, exist_ok=True)
    _run_cmd(cmd)
    return output_path


def make_image_grid(
    image_paths: list[Path],
    output_path: Path,
    *,
    cols: int = 2,
    max_width: int = 1600,
    quality: int = 82,
) -> Path:
    """Combine multiple images into a single labeled JPEG comparison grid."""
    if not image_paths:
        raise ValueError("At least one image path is required")
    if cols <= 0 or max_width <= 0:
        raise ValueError("cols and max_width must be positive integers")
    for p in image_paths:
        _require_file(p)

    cell_w = max(160, max_width // cols)
    header_h = 24
    prepared: list[tuple[str, Image.Image]] = []
    for p in image_paths:
        with Image.open(p) as raw:
            img = ImageOps.exif_transpose(raw).convert("RGB")
            ratio = cell_w / img.width
            resized_h = max(1, round(img.height * ratio))
            resized = img.resize((cell_w, resized_h), Image.Resampling.LANCZOS)
            prepared.append((p.name, resized))

    cell_img_h = max(img.height for _, img in prepared)
    cell_h = header_h + cell_img_h
    rows = math.ceil(len(prepared) / cols)
    canvas = Image.new("RGB", (cols * cell_w, rows * cell_h), (24, 24, 24))
    draw = ImageDraw.Draw(canvas)

    for idx, (name, img) in enumerate(prepared):
        r, c = divmod(idx, cols)
        x = c * cell_w
        y = r * cell_h
        draw.rectangle([x, y, x + cell_w, y + header_h], fill=(38, 38, 38))
        draw.text((x + 8, y + 6), f"{idx + 1}. {name}"[:48], fill=(240, 240, 240))
        offset_y = y + header_h + (cell_img_h - img.height) // 2
        canvas.paste(img, (x, offset_y))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(output_path, format="JPEG", quality=quality, optimize=True)
    return output_path


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="cineforge.workflows.media_proxy",
        description="Build lightweight media proxies for context-safe agent inspection.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_sheet = sub.add_parser("sheet", help="Create a JPEG contact sheet from a video.")
    p_sheet.add_argument("input", type=Path)
    p_sheet.add_argument("-o", "--output", type=Path, required=True)
    p_sheet.add_argument("--cols", type=int, default=3)
    p_sheet.add_argument("--rows", type=int, default=2)
    p_sheet.add_argument("--tile-width", type=int, default=480)
    p_sheet.add_argument("--quality", type=int, default=82)

    p_video = sub.add_parser("video", help="Create a compact SDR MP4 preview.")
    p_video.add_argument("input", type=Path)
    p_video.add_argument("-o", "--output", type=Path, required=True)
    p_video.add_argument("--max-height", type=int, default=540)
    p_video.add_argument("--max-mb", type=float, default=1.5)
    p_video.add_argument("--audio-kbps", type=int, default=64)
    p_video.add_argument("--start", type=float, default=None)
    p_video.add_argument("--duration", type=float, default=None)

    p_audio = sub.add_parser("audio", help="Convert audio/video soundtrack to mono MP3.")
    p_audio.add_argument("input", type=Path)
    p_audio.add_argument("-o", "--output", type=Path, required=True)
    p_audio.add_argument("--kbps", type=int, default=64)
    p_audio.add_argument("--start", type=float, default=None)
    p_audio.add_argument("--duration", type=float, default=None)

    p_grid = sub.add_parser("grid", help="Combine multiple images into a comparison JPEG.")
    p_grid.add_argument("inputs", nargs="+", type=Path)
    p_grid.add_argument("-o", "--output", type=Path, required=True)
    p_grid.add_argument("--cols", type=int, default=2)
    p_grid.add_argument("--max-width", type=int, default=1600)
    p_grid.add_argument("--quality", type=int, default=82)

    return parser


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    if args.command == "sheet":
        out = make_contact_sheet(
            args.input,
            args.output,
            cols=args.cols,
            rows=args.rows,
            tile_width=args.tile_width,
            quality=args.quality,
        )
    elif args.command == "video":
        out = make_video_proxy(
            args.input,
            args.output,
            max_height=args.max_height,
            max_mb=args.max_mb,
            audio_kbps=args.audio_kbps,
            start=args.start,
            duration=args.duration,
        )
    elif args.command == "audio":
        out = make_audio_proxy(
            args.input,
            args.output,
            kbps=args.kbps,
            start=args.start,
            duration=args.duration,
        )
    else:
        out = make_image_grid(
            args.inputs,
            args.output,
            cols=args.cols,
            max_width=args.max_width,
            quality=args.quality,
        )

    size = out.stat().st_size
    print(
        json.dumps(
            {
                "output": str(out),
                "size_bytes": size,
                "size_kb": round(size / 1024, 1),
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
