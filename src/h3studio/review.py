"""SHA-256 bound post-render visual QC: shot contact sheets, seam sheets, and anomaly detection."""

from __future__ import annotations

import json
import math
import tempfile
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageChops, ImageDraw, ImageStat

from h3studio.media import (
    extract_frame,
    extract_frame_at_time,
    file_sha256,
    probe_media,
)
from h3studio.models import Shot, Storyboard, effective_duration_sec
from h3studio.volc_ark import resolve_volc_video_model

RETAKE_ECONOMY_GUIDE: dict[str, str] = {
    "keep": "Main visual and story beat succeeded; minor edge imperfections are acceptable.",
    "fix_in_post": "Trim frozen tail/head frames, adjust audio crossfade, or tweak exposure in FFmpeg instead of regenerating.",
    "reroll": "Prompt and framing are solid, failure is random sampling noise; re-run only --shots <id> (max 2 retries).",
    "rewrite": "Same defect repeats across 2 takes; change ONE variable (simplify action, adjust camera/depth, or split shot).",
}


def mean_luminance(img: Image.Image) -> float:
    """Return mean grayscale luminance in 0..255."""
    stat = ImageStat.Stat(img.convert("L"))
    return float(stat.mean[0])


def image_mae(img_a: Image.Image, img_b: Image.Image) -> float:
    """Return mean absolute RGB pixel difference in 0..255 across all channels."""
    a_rgb = img_a.convert("RGB")
    b_rgb = img_b.convert("RGB")
    if b_rgb.size != a_rgb.size:
        b_rgb = b_rgb.resize(a_rgb.size, Image.Resampling.BILINEAR)
    diff = ImageChops.difference(a_rgb, b_rgb)
    stat = ImageStat.Stat(diff)
    return float(sum(stat.mean) / max(1, len(stat.mean)))


def _resize_to_tile(img: Image.Image, tile_width: int) -> Image.Image:
    rgb = img.convert("RGB")
    w, h = rgb.size
    if w <= 0 or h <= 0:
        return rgb
    scale = tile_width / float(w)
    th = max(2, int(round(h * scale)))
    return rgb.resize((tile_width, th), Image.Resampling.LANCZOS)


def _build_shot_checklist(shot: Shot) -> list[str]:
    checks: list[str] = []
    if shot.characters:
        checks.append(
            f"Identity & wardrobe match cast={','.join(shot.characters)} across all sampled frames."
        )
    if shot.location:
        checks.append(
            f"Spatial geography & lighting match location='{shot.location}' without background drift."
        )
    if shot.blender_script:
        checks.append(
            "3D previs alignment honored without flat gray white-model shading or viewport guide leakage."
        )
    checks.append(
        "Hands, faces, and object contact remain stable with no frozen tail or abrupt pop."
    )
    return checks


def build_shot_review_sheet(
    shot: Shot,
    video_path: Path,
    output_png: Path,
    *,
    media_info: dict[str, Any],
    video_sha256: str,
    sample_count: int = 6,
    tile_width: int = 480,
) -> dict[str, Any]:
    """Sample evenly spaced frames from a rendered shot and compose a SHA-256 bound contact sheet."""
    count = max(2, int(sample_count))
    duration = max(0.05, float(media_info.get("duration") or 0.05))
    timestamps: list[float] = [
        duration * (i / float(count - 1)) for i in range(count)
    ]

    frames: list[Image.Image] = []
    lumas: list[float] = []

    with tempfile.TemporaryDirectory(prefix=f"h3_review_{shot.id}_") as tmp:
        tmp_dir = Path(tmp)
        for idx, ts in enumerate(timestamps):
            fp = tmp_dir / f"f_{idx:02d}.png"
            if idx == 0:
                extract_frame(video_path, fp, position="first")
            elif idx == count - 1:
                extract_frame(video_path, fp, position="last")
            else:
                extract_frame_at_time(video_path, fp, ts)
            with Image.open(fp) as raw_im:
                tile = _resize_to_tile(raw_im, tile_width)
                frames.append(tile)
                lumas.append(mean_luminance(tile))

    step_maes = [image_mae(frames[i], frames[i + 1]) for i in range(len(frames) - 1)]
    avg_motion_mae = float(sum(step_maes) / max(1, len(step_maes)))

    tw, th = frames[0].size
    cols = min(3, count)
    rows = math.ceil(count / cols)
    banner_h = 54
    label_h = 24
    pad = 8

    sheet_w = cols * tw + (cols + 1) * pad
    sheet_h = banner_h + rows * (th + label_h + pad) + pad
    sheet = Image.new("RGB", (sheet_w, sheet_h), (16, 18, 24))
    draw = ImageDraw.Draw(sheet)

    cast_tag = ",".join(shot.characters) if shot.characters else "-"
    loc_tag = shot.location or "-"
    audio_tag = "audio=yes" if media_info.get("has_audio") else "audio=NO"
    line1 = (
        f"SHOT: {shot.id} | mode={shot.mode} | {media_info['width']}x{media_info['height']} "
        f"| dur={duration:.2f}s | {audio_tag} | sha256={video_sha256[:12]}"
    )
    line2 = (
        f"cast=[{cast_tag}] | loc={loc_tag} | min_Y={min(lumas):.1f} max_Y={max(lumas):.1f} "
        f"| avg_motion_MAE={avg_motion_mae:.2f}"
    )
    draw.text((pad, 8), line1, fill=(235, 240, 250))
    draw.text((pad, 28), line2, fill=(165, 210, 255))

    for idx, tile in enumerate(frames):
        r = idx // cols
        c = idx % cols
        x = pad + c * (tw + pad)
        y = banner_h + r * (th + label_h + pad)
        tag = "FIRST" if idx == 0 else ("LAST" if idx == count - 1 else f"#{idx + 1}")
        draw.text(
            (x + 4, y + 4),
            f"{tag} t={timestamps[idx]:.2f}s | Y={lumas[idx]:.1f}",
            fill=(220, 225, 235),
        )
        sheet.paste(tile, (x, y + label_h))

    output_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output_png)

    return {
        "timestamps": [round(t, 3) for t in timestamps],
        "lumas": [round(y, 2) for y in lumas],
        "min_luma": round(min(lumas), 2),
        "max_luma": round(max(lumas), 2),
        "avg_motion_mae": round(avg_motion_mae, 3),
        "step_maes": [round(m, 3) for m in step_maes],
        "contact_sheet": str(output_png),
    }


def build_seam_review_sheet(
    prev_shot: Shot,
    prev_video: Path,
    prev_sha256: str,
    next_shot: Shot,
    next_video: Path,
    next_sha256: str,
    output_png: Path,
    *,
    tile_width: int = 480,
) -> dict[str, Any]:
    """Build a 3-point transition seam sheet: prev_last | next_first | next_incoming."""
    next_info = probe_media(next_video)
    next_dur = max(0.1, float(next_info.get("duration") or 1.0))
    incoming_ts = min(0.5, max(0.08, next_dur * 0.25))

    with tempfile.TemporaryDirectory(prefix=f"h3_seam_{prev_shot.id}_{next_shot.id}_") as tmp:
        tmp_dir = Path(tmp)
        p_last_path = tmp_dir / "prev_last.png"
        n_first_path = tmp_dir / "next_first.png"
        n_in_path = tmp_dir / "next_incoming.png"

        extract_frame(prev_video, p_last_path, position="last")
        extract_frame(next_video, n_first_path, position="first")
        extract_frame_at_time(next_video, n_in_path, incoming_ts)

        with Image.open(p_last_path) as im1, Image.open(n_first_path) as im2, Image.open(n_in_path) as im3:
            t1 = _resize_to_tile(im1, tile_width)
            t2 = _resize_to_tile(im2, tile_width)
            t3 = _resize_to_tile(im3, tile_width)

    luma_prev = mean_luminance(t1)
    luma_next = mean_luminance(t2)
    luma_delta = abs(luma_prev - luma_next)
    boundary_mae = image_mae(t1, t2)

    tw = tile_width
    th = max(t1.height, t2.height, t3.height)
    banner_h = 54
    label_h = 24
    pad = 8
    sheet_w = 3 * tw + 4 * pad
    sheet_h = banner_h + th + label_h + 2 * pad
    sheet = Image.new("RGB", (sheet_w, sheet_h), (18, 18, 24))
    draw = ImageDraw.Draw(sheet)

    chained_tag = "CHAINED=True" if next_shot.chain_from_previous else "CUT/BRIDGE"
    line1 = (
        f"SEAM: {prev_shot.id} ({prev_sha256[:10]}) -> {next_shot.id} ({next_sha256[:10]}) "
        f"| {chained_tag}"
    )
    line2 = (
        f"delta_Y={luma_delta:.1f} | boundary_MAE={boundary_mae:.2f} "
        f"| incoming_sample={incoming_ts:.2f}s"
    )
    draw.text((pad, 8), line1, fill=(235, 240, 250))
    draw.text((pad, 28), line2, fill=(255, 210, 145))

    next_label = (
        f"{next_shot.id} START 0.00s [CHAINED] | Y={luma_next:.1f}"
        if next_shot.chain_from_previous
        else f"{next_shot.id} START 0.00s | Y={luma_next:.1f}"
    )
    tiles = [
        (f"{prev_shot.id} END | Y={luma_prev:.1f}", t1),
        (next_label, t2),
        (f"{next_shot.id} INCOMING {incoming_ts:.2f}s", t3),
    ]
    for idx, (label, tile) in enumerate(tiles):
        x = pad + idx * (tw + pad)
        y = banner_h + pad
        draw.text((x + 4, y + 4), label, fill=(220, 225, 235))
        sheet.paste(tile, (x, y + label_h))

    output_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output_png)

    return {
        "prev_shot_id": prev_shot.id,
        "next_shot_id": next_shot.id,
        "prev_sha256": prev_sha256,
        "next_sha256": next_sha256,
        "chain_from_previous": bool(next_shot.chain_from_previous),
        "incoming_ts": round(incoming_ts, 3),
        "luma_delta": round(luma_delta, 2),
        "boundary_mae": round(boundary_mae, 2),
        "seam_sheet": str(output_png),
    }


def inspect_storyboard_renders(
    storyboard_path: Path,
    *,
    shot_filter: Optional[set[str]] = None,
    backend_override: Optional[str] = None,
    volc_model_override: Optional[str] = None,
    sample_count: int = 6,
    tile_width: int = 480,
) -> dict[str, Any]:
    """Inspect rendered shot MP4s, generate SHA-256 bound sheets, and flag anomalies."""
    resolved = storyboard_path.resolve()
    if not resolved.is_file():
        raise FileNotFoundError(f"Storyboard not found: {resolved}")
    raw = json.loads(resolved.read_text(encoding="utf-8"))
    sb = Storyboard.model_validate(raw)
    story_dir = resolved.parent

    renders_dir = story_dir / "renders"
    review_dir = story_dir / "review"
    review_dir.mkdir(parents=True, exist_ok=True)

    target_w, target_h = sb.resolved_dimensions()
    target_ratio = target_w / float(target_h)

    shot_reports: list[dict[str, Any]] = []
    shot_lookup: dict[str, dict[str, Any]] = {}
    flagged_count = 0

    for shot in sb.shots:
        if shot_filter and shot.id not in shot_filter:
            continue

        mp4_path = renders_dir / f"{shot.id}.mp4"
        eff_backend = sb.effective_shot_backend(shot, backend_override=backend_override)
        if eff_backend == "volcengine":
            _, model_meta = resolve_volc_video_model(
                volc_model_override or shot.volc_model or sb.volc_model
            )
            eff_audio = (
                shot.volc_generate_audio
                if shot.volc_generate_audio is not None
                else sb.volc_generate_audio
            )
            expected_audio = bool(eff_audio and model_meta.get("supports_audio", True))
            expected_dur = float(max(4, int(round(shot.duration_sec))))
        else:
            expected_audio = True
            expected_dur = effective_duration_sec(shot.duration_sec, fps=sb.fps)

        if not mp4_path.is_file():
            entry: dict[str, Any] = {
                "shot_id": shot.id,
                "backend": eff_backend,
                "mode": shot.mode,
                "rendered": False,
                "video_path": str(mp4_path),
                "auto_flags": ["missing_render_mp4"],
                "checklist": _build_shot_checklist(shot),
            }
            flagged_count += 1
            shot_reports.append(entry)
            shot_lookup[shot.id] = entry
            continue

        sha = file_sha256(mp4_path)
        info = probe_media(mp4_path)
        contact_png = review_dir / f"{shot.id}_contact.png"
        metrics = build_shot_review_sheet(
            shot,
            mp4_path,
            contact_png,
            media_info=info,
            video_sha256=sha,
            sample_count=sample_count,
            tile_width=tile_width,
        )

        auto_flags: list[str] = []
        actual_ratio = info["width"] / float(max(1, info["height"]))
        if abs(actual_ratio - target_ratio) > 0.04:
            auto_flags.append("aspect_mismatch")
        if abs(float(info["duration"]) - expected_dur) > 1.2:
            auto_flags.append("duration_drift")
        if expected_audio and not info["has_audio"]:
            auto_flags.append("missing_expected_audio")
        if metrics["min_luma"] < 6.0:
            auto_flags.append("near_black_frame")
        if metrics["avg_motion_mae"] < 1.2 and float(info["duration"]) >= 0.8:
            auto_flags.append("static_clip_suspected")

        if auto_flags:
            flagged_count += 1

        entry = {
            "shot_id": shot.id,
            "backend": eff_backend,
            "mode": shot.mode,
            "rendered": True,
            "video_path": str(mp4_path),
            "sha256": sha,
            "probe": info,
            "expected_duration_sec": round(expected_dur, 3),
            "expected_audio": expected_audio,
            **metrics,
            "auto_flags": auto_flags,
            "checklist": _build_shot_checklist(shot),
        }
        shot_reports.append(entry)
        shot_lookup[shot.id] = entry

    seam_reports: list[dict[str, Any]] = []
    for prev_shot, next_shot in zip(sb.shots, sb.shots[1:]):
        if shot_filter and prev_shot.id not in shot_filter and next_shot.id not in shot_filter:
            continue
        prev_mp4 = renders_dir / f"{prev_shot.id}.mp4"
        next_mp4 = renders_dir / f"{next_shot.id}.mp4"
        if not prev_mp4.is_file() or not next_mp4.is_file():
            continue

        prev_sha = (shot_lookup.get(prev_shot.id) or {}).get("sha256") or file_sha256(prev_mp4)
        next_sha = (shot_lookup.get(next_shot.id) or {}).get("sha256") or file_sha256(next_mp4)
        seam_png = review_dir / f"seam_{prev_shot.id}__{next_shot.id}.png"
        seam_metrics = build_seam_review_sheet(
            prev_shot,
            prev_mp4,
            prev_sha,
            next_shot,
            next_mp4,
            next_sha,
            seam_png,
            tile_width=tile_width,
        )

        seam_flags: list[str] = []
        if next_shot.chain_from_previous and seam_metrics["boundary_mae"] > 35.0:
            seam_flags.append("chained_first_frame_drift")
        if (
            not next_shot.chain_from_previous
            and prev_shot.location
            and prev_shot.location == next_shot.location
            and seam_metrics["luma_delta"] > 65.0
        ):
            seam_flags.append("same_location_exposure_jump")

        if seam_flags:
            flagged_count += 1

        seam_reports.append({**seam_metrics, "auto_flags": seam_flags})

    report_path = review_dir / "review_report.json"
    report: dict[str, Any] = {
        "story_id": sb.story_id,
        "title": sb.title,
        "target_dimensions": [target_w, target_h],
        "flagged_count": flagged_count,
        "retake_economy": RETAKE_ECONOMY_GUIDE,
        "shots": shot_reports,
        "seams": seam_reports,
        "report_path": str(report_path),
    }
    report_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return report
