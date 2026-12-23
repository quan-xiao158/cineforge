"""Bridge packaging CineForge video deliverables into douyin_pipeline/queue/."""

from __future__ import annotations

import datetime as dt
import json
import shutil
import tempfile
from pathlib import Path
from typing import Any, Optional

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from h3studio.media import extract_frame_at_time, probe_media
from h3studio.pipeline import load_storyboard

_HIRAGINO_PATH = Path("/System/Library/Fonts/Hiragino Sans GB.ttc")


def _load_cover_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if _HIRAGINO_PATH.is_file():
        return ImageFont.truetype(str(_HIRAGINO_PATH), size=size, index=2)
    return ImageFont.load_default()


def select_best_cover_frame(
    video_mp4: Path,
    out_png: Path,
    *,
    title_banner: Optional[str] = None,
    sample_count: int = 7,
) -> Path:
    """Pick the sharpest well-exposed frame in [10%, 90%] of video_mp4 and optionally add a title bar."""
    if not video_mp4.is_file():
        raise FileNotFoundError(f"Video not found: {video_mp4}")
    info = probe_media(video_mp4)
    dur = max(0.2, float(info.get("duration") or 1.0))
    count = max(2, int(sample_count))

    best_score = -1.0
    best_img: Optional[Image.Image] = None

    with tempfile.TemporaryDirectory(prefix="cf_cover_") as td:
        td_path = Path(td)
        for idx in range(count):
            frac = 0.10 + 0.80 * (idx / float(count - 1))
            ts = dur * frac
            fp = td_path / f"cand_{idx}.png"
            extract_frame_at_time(video_mp4, fp, ts)
            with Image.open(fp) as raw_im:
                rgb = raw_im.convert("RGB")
                gray = np.asarray(rgb.convert("L"), dtype=np.float32)
                mean_y = float(np.mean(gray))
                if gray.shape[0] > 1 and gray.shape[1] > 1:
                    gx = np.abs(np.diff(gray, axis=1))
                    gy = np.abs(np.diff(gray, axis=0))
                    sharpness = float(np.mean(gx) + np.mean(gy))
                else:
                    sharpness = 0.0
                # Penalize near-black or washed-out frames
                if mean_y < 45.0:
                    exp_weight = max(0.1, mean_y / 45.0)
                elif mean_y > 225.0:
                    exp_weight = max(0.1, (255.0 - mean_y) / 30.0)
                else:
                    exp_weight = 1.0
                score = sharpness * exp_weight
                if score > best_score:
                    best_score = score
                    best_img = rgb.copy()

    assert best_img is not None
    if title_banner and title_banner.strip():
        w, h = best_img.size
        base = best_img.convert("RGBA")
        bar_h = max(64, int(round(h * 0.14)))
        bar_y = int(round(h * 0.72))
        overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        od.rectangle([(0, bar_y), (w, min(h, bar_y + bar_h))], fill=(12, 14, 20, 175))
        font = _load_cover_font(max(20, min(52, int(round(w * 0.062)))))
        text = title_banner.strip()
        bbox = od.textbbox((0, 0), text, font=font, stroke_width=2)
        tx = (w - (bbox[2] - bbox[0])) // 2 - bbox[0]
        ty = bar_y + (bar_h - (bbox[3] - bbox[1])) // 2 - bbox[1]
        od.text((tx, ty), text, font=font, fill=(255, 250, 235, 255), stroke_width=2, stroke_fill=(15, 12, 10, 230))
        best_img = Image.alpha_composite(base, overlay).convert("RGB")

    out_png.parent.mkdir(parents=True, exist_ok=True)
    best_img.save(out_png, format="PNG")
    return out_png


def find_default_deliverable_mp4(story_dir: Path, story_id: str) -> Path:
    """Locate the preferred deliverable MP4 under story_dir/final/."""
    final_dir = story_dir / "final"
    if not final_dir.is_dir():
        raise FileNotFoundError(f"final/ directory not found in {story_dir}")
    patterns = [
        f"{story_id}*bgm*.mp4",
        f"{story_id}*director_cut*.mp4",
        f"{story_id}*master*.mp4",
        f"{story_id}*final*.mp4",
        "*.mp4",
    ]
    for pat in patterns:
        matches = sorted(final_dir.glob(pat), key=lambda p: p.stat().st_mtime, reverse=True)
        if matches:
            return matches[0]
    raise FileNotFoundError(f"No MP4 deliverables found in {final_dir}")


def queue_story_for_douyin(
    storyboard_path: Path,
    *,
    video_path: Optional[Path] = None,
    title: Optional[str] = None,
    caption: str = "",
    tags: Optional[list[str]] = None,
    cover_title: Optional[str] = None,
    ai_generated: bool = True,
    queue_root: Optional[Path] = None,
) -> dict[str, Any]:
    """Package a finished video + auto cover + meta.json into douyin_pipeline/queue/."""
    sb, story_dir = load_storyboard(storyboard_path)
    src_video = video_path.resolve() if video_path is not None else find_default_deliverable_mp4(story_dir, sb.story_id)
    if not src_video.is_file():
        raise FileNotFoundError(f"Video file not found: {src_video}")

    repo_root = story_dir.parent.parent if story_dir.parent.name == "stories" else Path.cwd()
    q_root = (queue_root or (repo_root / "douyin_pipeline" / "queue")).resolve()
    stamp = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    item_dir = q_root / f"{stamp}_{sb.story_id}"
    item_dir.mkdir(parents=True, exist_ok=True)

    dst_video = item_dir / "video.mp4"
    shutil.copy2(src_video, dst_video)
    dst_cover = item_dir / "cover.png"
    select_best_cover_frame(dst_video, dst_cover, title_banner=cover_title or title or sb.title)

    meta = {
        "type": "video",
        "story_id": sb.story_id,
        "video": "video.mp4",
        "cover": "cover.png",
        "title": (title or sb.title)[:20],
        "caption": caption or sb.title,
        "tags": list(tags or []),
        "ai_generated": ai_generated,
    }
    meta_path = item_dir / "meta.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    return {
        "queue_dir": str(item_dir),
        "video": str(dst_video),
        "cover": str(dst_cover),
        "meta_path": str(meta_path),
    }
