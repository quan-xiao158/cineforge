#!/usr/bin/env python3
"""Frame-accurate segment stitching for Wan2.1 VACE face-swap clips with seam verification."""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw


def _probe_video(path: Path) -> dict[str, object]:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-count_packets",
            "-show_entries",
            "stream=width,height,r_frame_rate,nb_read_packets,duration",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    streams = json.loads(out)["streams"]
    if not streams:
        raise ValueError(f"No video stream found in: {path}")
    s = streams[0]
    num, den = s["r_frame_rate"].split("/")
    fps = float(num) / float(den)
    return {
        "width": int(s["width"]),
        "height": int(s["height"]),
        "fps_expr": s["r_frame_rate"],
        "fps": fps,
        "frames": int(s["nb_read_packets"]),
    }


def _resolve_path(raw: str, base_dir: Path) -> Path:
    p = Path(raw).expanduser()
    return p.resolve() if p.is_absolute() or p.exists() else (base_dir / p).resolve()


def _extract_frame(video: Path, frame_idx: int, out_png: Path) -> Image.Image:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(video),
            "-vf",
            f"select=eq(n\\,{frame_idx})",
            "-frames:v",
            "1",
            str(out_png),
        ],
        check=True,
    )
    with Image.open(out_png) as im:
        return im.convert("RGB")


def _build_seam_sheet(output_video: Path, boundaries: list[int], total_frames: int, sheet_path: Path) -> None:
    offsets = [-2, -1, 0, 1, 2]
    thumb_w = 320
    rows: list[list[tuple[int, Image.Image]]] = []
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for bi, b in enumerate(boundaries):
            row: list[tuple[int, Image.Image]] = []
            for oi, off in enumerate(offsets):
                idx = max(0, min(total_frames - 1, b + off))
                img = _extract_frame(output_video, idx, tmp_dir / f"b{bi}_{oi}.png")
                th = int(round(img.height * thumb_w / img.width))
                row.append((idx, img.resize((thumb_w, th), Image.Resampling.LANCZOS)))
            rows.append(row)

    if not rows:
        return
    tile_h = rows[0][0][1].height
    label_h = 26
    sheet = Image.new("RGB", (thumb_w * len(offsets), (tile_h + label_h) * len(rows)), (18, 18, 18))
    draw = ImageDraw.Draw(sheet)
    for ri, row in enumerate(rows):
        y0 = ri * (tile_h + label_h)
        for ci, (idx, im) in enumerate(row):
            x0 = ci * thumb_w
            sheet.paste(im, (x0, y0 + label_h))
            draw.text((x0 + 8, y0 + 6), f"F{idx:04d}", fill=(255, 220, 120))
    sheet_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(sheet_path, format="PNG")


def stitch_segments(config_path: Path) -> dict[str, object]:
    cfg_file = config_path.resolve()
    cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
    base_dir = cfg_file.parent

    source_video = _resolve_path(cfg["source_video"], base_dir)
    output_video = _resolve_path(cfg["output_video"], base_dir)
    seam_png = _resolve_path(cfg["seam_check_png"], base_dir) if cfg.get("seam_check_png") else None
    crf = int(cfg.get("crf", 16))

    if not source_video.is_file():
        raise FileNotFoundError(f"Source video not found: {source_video}")
    info = _probe_video(source_video)
    width = int(info["width"])
    height = int(info["height"])
    fps_expr = str(info["fps_expr"])
    fps = float(info["fps"])
    total_frames = int(info["frames"])

    raw_segs = sorted(cfg["segments"], key=lambda s: int(s["start_frame"]))
    if not raw_segs:
        raise ValueError("stitch_plan 'segments' must not be empty.")

    # Build ordered full timeline covering [0, total_frames - 1]
    timeline: list[dict[str, object]] = []
    cursor = 0
    for seg in raw_segs:
        sf = int(seg["start_frame"])
        ef = int(seg["end_frame"])
        if sf < cursor or ef < sf or ef >= total_frames:
            raise ValueError(
                f"Invalid/overlapping segment [{sf}, {ef}] for timeline cursor={cursor}, total_frames={total_frames}."
            )
        swapped = _resolve_path(seg["swapped_video"], base_dir)
        if not swapped.is_file():
            raise FileNotFoundError(f"Swapped segment video not found: {swapped}")
        if sf > cursor:
            timeline.append({"kind": "orig", "start": cursor, "end": sf - 1})
        timeline.append({
            "kind": "swap",
            "start": sf,
            "end": ef,
            "path": swapped,
            "pad_start": int(seg.get("pad_start_frames", 1)),
            "pad_end": int(seg.get("pad_end_frames", 1)),
        })
        cursor = ef + 1
    if cursor < total_frames:
        timeline.append({"kind": "orig", "start": cursor, "end": total_frames - 1})

    inputs = ["-i", str(source_video)]
    filters: list[str] = []
    concat_labels: list[str] = []
    swap_input_idx = 1
    boundaries: list[int] = []

    for i, item in enumerate(timeline):
        sf = int(item["start"])
        ef = int(item["end"])
        count = ef - sf + 1
        label = f"v{i}"
        if item["kind"] == "orig":
            filters.append(
                f"[0:v]trim=start_frame={sf}:end_frame={ef + 1},setpts=PTS-STARTPTS,"
                f"fps={fps_expr},setsar=1[{label}]"
            )
        else:
            inputs.extend(["-i", str(item["path"])])
            pad_s = int(item["pad_start"])
            pad_e = int(item["pad_end"])
            pad_parts: list[str] = []
            if pad_s > 0:
                pad_parts.append(f"start_mode=clone:start_duration={pad_s / fps:.6f}")
            if pad_e > 0:
                pad_parts.append(f"stop_mode=clone:stop_duration={pad_e / fps:.6f}")
            tpad_filter = f"tpad={':'.join(pad_parts)}," if pad_parts else ""
            filters.append(
                f"[{swap_input_idx}:v]scale={width}:{height}:flags=lanczos,setsar=1,"
                f"fps={fps_expr},{tpad_filter}"
                f"trim=start_frame=0:end_frame={count},setpts=PTS-STARTPTS[{label}]"
            )
            swap_input_idx += 1
            if sf > 0:
                boundaries.append(sf)
            if ef + 1 < total_frames:
                boundaries.append(ef + 1)
        concat_labels.append(f"[{label}]")

    filters.append(f"{''.join(concat_labels)}concat=n={len(concat_labels)}:v=1:a=0[outv]")
    output_video.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        *inputs,
        "-filter_complex",
        ";".join(filters),
        "-map",
        "[outv]",
        "-map",
        "0:a:0?",
        "-c:v",
        "libx264",
        "-crf",
        str(crf),
        "-preset",
        "slow",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-shortest",
        str(output_video),
    ]
    subprocess.run(cmd, check=True)

    out_info = _probe_video(output_video)
    if seam_png is not None and boundaries:
        _build_seam_sheet(output_video, sorted(set(boundaries)), int(out_info["frames"]), seam_png)

    return {
        "output_video": str(output_video),
        "seam_check_png": str(seam_png) if seam_png and seam_png.is_file() else None,
        "width": out_info["width"],
        "height": out_info["height"],
        "frames": out_info["frames"],
        "boundaries": sorted(set(boundaries)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Stitch VACE swapped segments back onto a source master video.")
    parser.add_argument("--config", type=Path, required=True, help="Path to stitch_plan.json")
    args = parser.parse_args()
    res = stitch_segments(args.config)
    print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
