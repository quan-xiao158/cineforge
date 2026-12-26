#!/usr/bin/env python3
"""Build full-bleed Douyin dual covers (3:4 vertical and 4:3 horizontal) for ASMR videos.

Supports 1 to 3 panels extracted directly from a video via ffmpeg or passed as image paths.
Uses pure aspect-preserving crop-to-fill with zero stretching and zero edge-blur padding.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

VERTICAL_SIZE = (1080, 1440)
HORIZONTAL_SIZE = (1440, 1080)
DEFAULT_SEP_COLOR = (18, 18, 20)


def fill_crop(
    img: Image.Image,
    tw: int,
    th: int,
    center_x: float = 0.5,
    center_y: float = 0.5,
) -> Image.Image:
    """Aspect-preserving full-bleed crop and Lanczos resize."""
    iw, ih = img.size
    target_ar = tw / th
    src_ar = iw / ih
    if src_ar > target_ar:
        ch = ih
        cw = int(round(ih * target_ar))
        cx = int(round(iw * center_x))
        x0 = max(0, min(iw - cw, cx - cw // 2))
        y0 = 0
    else:
        cw = iw
        ch = int(round(iw / target_ar))
        cy = int(round(ih * center_y))
        x0 = 0
        y0 = max(0, min(ih - ch, cy - ch // 2))
    return img.crop((x0, y0, x0 + cw, y0 + ch)).resize((tw, th), Image.Resampling.LANCZOS)


def extract_frame(video: Path, timestamp: float, dst: Path) -> Path:
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        f"{timestamp:.3f}",
        "-i",
        str(video),
        "-frames:v",
        "1",
        "-q:v",
        "1",
        str(dst),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not dst.exists():
        raise RuntimeError(f"ffmpeg failed at {timestamp}s: {res.stderr.strip() or 'no output'}")
    return dst


def parse_float_csv(raw: str, name: str) -> list[float]:
    try:
        vals = [float(item.strip()) for item in raw.split(",") if item.strip()]
    except ValueError as exc:
        raise ValueError(f"Invalid --{name} value: {raw!r}") from exc
    if not vals:
        raise ValueError(f"--{name} must not be empty")
    return vals


def build_vertical_cover(
    panels: list[Image.Image],
    centers_y: list[float],
    sep: int,
) -> Image.Image:
    vw, vh = VERTICAL_SIZE
    n = len(panels)
    canvas = Image.new("RGB", VERTICAL_SIZE, DEFAULT_SEP_COLOR)
    if n == 1:
        canvas.paste(fill_crop(panels[0], vw, vh, center_y=centers_y[0]), (0, 0))
    elif n == 2:
        h1 = (vh - sep) // 2
        h2 = vh - sep - h1
        canvas.paste(fill_crop(panels[0], vw, h1, center_y=centers_y[0]), (0, 0))
        canvas.paste(fill_crop(panels[1], vw, h2, center_y=centers_y[1]), (0, h1 + sep))
    else:
        rem = vh - 2 * sep
        h1 = int(round(rem * 456 / 1428))
        h2 = (rem - h1) // 2
        h3 = rem - h1 - h2
        canvas.paste(fill_crop(panels[0], vw, h1, center_y=centers_y[0]), (0, 0))
        canvas.paste(fill_crop(panels[1], vw, h2, center_y=centers_y[1]), (0, h1 + sep))
        canvas.paste(fill_crop(panels[2], vw, h3, center_y=centers_y[2]), (0, h1 + sep + h2 + sep))
    return canvas


def build_horizontal_cover(
    panels: list[Image.Image],
    hero: Image.Image,
    centers_y: list[float],
    hero_center: tuple[float, float],
    sep: int,
) -> Image.Image:
    hw, hh = HORIZONTAL_SIZE
    n = len(panels)
    canvas = Image.new("RGB", HORIZONTAL_SIZE, DEFAULT_SEP_COLOR)
    if n == 1:
        canvas.paste(fill_crop(hero, hw, hh, center_x=hero_center[0], center_y=hero_center[1]), (0, 0))
    elif n == 2:
        w1 = (hw - sep) // 2
        w2 = hw - sep - w1
        canvas.paste(fill_crop(panels[0], w1, hh, center_y=centers_y[0]), (0, 0))
        canvas.paste(fill_crop(panels[1], w2, hh, center_y=centers_y[1]), (w1 + sep, 0))
    else:
        left_w = 576
        right_w = hw - left_w - sep
        top_h = (hh - sep) // 2
        bot_h = hh - sep - top_h
        canvas.paste(
            fill_crop(hero, left_w, hh, center_x=hero_center[0], center_y=hero_center[1]),
            (0, 0),
        )
        canvas.paste(fill_crop(panels[1], right_w, top_h, center_y=centers_y[1]), (left_w + sep, 0))
        canvas.paste(
            fill_crop(panels[2], right_w, bot_h, center_y=centers_y[2]),
            (left_w + sep, top_h + sep),
        )
    return canvas


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build full-bleed 3:4 vertical and 4:3 horizontal Douyin covers (1-3 panels)."
    )
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--video", type=Path, help="Source video path (requires --timestamps).")
    src.add_argument("--frames", nargs="+", type=Path, help="1-3 pre-extracted panel image paths.")

    parser.add_argument(
        "--timestamps",
        help="Comma-separated seconds (1-3 values) to extract from --video, e.g. 6.5,14.5,22.5.",
    )
    parser.add_argument(
        "--hero-ts",
        type=float,
        help="Optional timestamp (s) for the left Bento hero panel in the 4:3 horizontal cover.",
    )
    parser.add_argument(
        "--hero",
        type=Path,
        help="Optional image path for the left Bento hero panel in the 4:3 horizontal cover.",
    )
    parser.add_argument(
        "--centers-y",
        help="Comma-separated vertical crop centers (0..1) per panel. Defaults to 0.55 each.",
    )
    parser.add_argument(
        "--hero-center",
        default="0.5,0.5",
        help="Hero crop center 'x,y' in 0..1 (default: 0.5,0.5).",
    )
    parser.add_argument(
        "--sep",
        type=int,
        default=6,
        help="Divider thickness in pixels (default: 6).",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        required=True,
        help="Output directory for cover_vertical_3x4.png and cover_horizontal_4x3.png.",
    )
    args = parser.parse_args(argv)

    if not (0 <= args.sep <= 40):
        parser.error("--sep must be between 0 and 40")

    try:
        hc_vals = parse_float_csv(args.hero_center, "hero-center")
        if len(hc_vals) != 2 or not all(0.0 <= v <= 1.0 for v in hc_vals):
            raise ValueError("--hero-center must be two floats in [0, 1], e.g. 0.5,0.5")
        hero_center = (hc_vals[0], hc_vals[1])

        with tempfile.TemporaryDirectory(prefix="douyin_covers_") as tmp:
            tmp_dir = Path(tmp)
            if args.video is not None:
                if not args.video.is_file():
                    raise FileNotFoundError(f"Video not found: {args.video}")
                if not args.timestamps:
                    raise ValueError("--timestamps is required when using --video")
                ts_list = parse_float_csv(args.timestamps, "timestamps")
                if not (1 <= len(ts_list) <= 3):
                    raise ValueError("Expected 1 to 3 timestamps")
                if any(t < 0 for t in ts_list):
                    raise ValueError("Timestamps must be non-negative")
                panel_paths = [
                    extract_frame(args.video, t, tmp_dir / f"panel_{idx}.png")
                    for idx, t in enumerate(ts_list)
                ]
                if args.hero is not None:
                    if not args.hero.is_file():
                        raise FileNotFoundError(f"Hero image not found: {args.hero}")
                    hero_path = args.hero
                elif args.hero_ts is not None:
                    if args.hero_ts < 0:
                        raise ValueError("--hero-ts must be non-negative")
                    hero_path = extract_frame(args.video, args.hero_ts, tmp_dir / "hero.png")
                else:
                    hero_path = panel_paths[0]
            else:
                panel_paths = args.frames
                if not (1 <= len(panel_paths) <= 3):
                    raise ValueError("Expected 1 to 3 --frames image paths")
                for p in panel_paths:
                    if not p.is_file():
                        raise FileNotFoundError(f"Frame image not found: {p}")
                if args.hero is not None:
                    if not args.hero.is_file():
                        raise FileNotFoundError(f"Hero image not found: {args.hero}")
                    hero_path = args.hero
                else:
                    hero_path = panel_paths[0]

            if args.centers_y:
                centers_y = parse_float_csv(args.centers_y, "centers-y")
                if len(centers_y) != len(panel_paths):
                    raise ValueError(
                        f"--centers-y count ({len(centers_y)}) must match panel count ({len(panel_paths)})"
                    )
                if not all(0.0 <= v <= 1.0 for v in centers_y):
                    raise ValueError("--centers-y values must be in [0, 1]")
            else:
                centers_y = [0.55] * len(panel_paths)

            panels = [Image.open(p).convert("RGB") for p in panel_paths]
            hero_img = Image.open(hero_path).convert("RGB")

            args.out_dir.mkdir(parents=True, exist_ok=True)
            v_out = args.out_dir / "cover_vertical_3x4.png"
            h_out = args.out_dir / "cover_horizontal_4x3.png"

            v_img = build_vertical_cover(panels, centers_y, args.sep)
            h_img = build_horizontal_cover(panels, hero_img, centers_y, hero_center, args.sep)

            v_img.save(v_out, "PNG")
            h_img.save(h_out, "PNG")
    except (ValueError, FileNotFoundError, RuntimeError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(f"Vertical: {v_out} {v_img.size}")
    print(f"Horizontal: {h_out} {h_img.size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
