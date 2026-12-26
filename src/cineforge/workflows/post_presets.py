"""Declarative post-production preset: cold-open hook + fade-out + optional outro concat."""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path
from typing import Any, Optional

from pydantic import BaseModel, Field

from h3studio.media import ffprobe_bin, probe_media
from h3studio.post import (
    ClipEditSpec,
    concat_normalized_mp4s,
    render_black_gap_mp4,
    render_clip_edit,
)

_DEFAULT_FPS = 24
_DEFAULT_SAMPLE_RATE = 48000


class HookOutroPresetConfig(BaseModel):
    """Configuration for the reusable hook_and_outro post-production preset."""

    master_mp4: Path
    hook_start_sec: float = Field(ge=0.0)
    hook_duration_sec: float = Field(gt=0.0)
    out_dir: Path
    name_prefix: str = "master"
    black_gap_sec: float = Field(default=0.35, ge=0.0)
    tail_fade_sec: float = Field(default=0.8, ge=0.0)
    outro_mp4: Optional[Path] = None


def _probe_fps(video_path: Path) -> int:
    """Return rounded integer fps from ffprobe, defaulting to 24 when unavailable."""
    cmd = [
        ffprobe_bin(),
        "-v",
        "quiet",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=avg_frame_rate,r_frame_rate",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    for line in res.stdout.splitlines():
        token = line.strip()
        if not token or token == "0/0":
            continue
        if "/" in token:
            num_s, den_s = token.split("/", 1)
            den = float(den_s)
            if den > 0:
                val = float(num_s) / den
                if val > 0:
                    return max(1, min(60, round(val)))
        else:
            val = float(token)
            if val > 0:
                return max(1, min(60, round(val)))
    return _DEFAULT_FPS


def run_hook_and_outro_preset(cfg: HookOutroPresetConfig) -> dict[str, Any]:
    """Extract cold-open hook, fade main tail, optionally append normalized outro, and export both MP4s."""
    master_path = Path(cfg.master_mp4).resolve()
    if not master_path.is_file():
        raise FileNotFoundError(f"master_mp4 not found: {master_path}")

    outro_path: Optional[Path] = None
    if cfg.outro_mp4 is not None:
        outro_path = Path(cfg.outro_mp4).resolve()
        if not outro_path.is_file():
            raise FileNotFoundError(f"outro_mp4 not found: {outro_path}")

    master_info = probe_media(master_path)
    width = int(master_info["width"])
    height = int(master_info["height"])
    master_dur = max(0.05, float(master_info["duration"]))
    fps = _probe_fps(master_path)

    hook_start = min(cfg.hook_start_sec, max(0.0, master_dur - 0.05))
    hook_end = min(master_dur, hook_start + cfg.hook_duration_sec)

    out_dir = Path(cfg.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    hook_out = out_dir / f"{cfg.name_prefix}_hook.mp4"
    full_out = out_dir / f"{cfg.name_prefix}_with_hook.mp4"

    with tempfile.TemporaryDirectory(prefix="cf_hook_outro_") as td:
        td_path = Path(td)
        ordered_parts: list[Path] = []

        # 1. Standalone cold-open hook clip (normalized to target streams)
        hook_clip = td_path / "hook.mp4"
        hook_dur = render_clip_edit(
            ClipEditSpec(
                file=str(master_path),
                trim_start=hook_start,
                trim_end=hook_end,
            ),
            out_dir,
            hook_clip,
            width=width,
            height=height,
            fps=fps,
            sample_rate=_DEFAULT_SAMPLE_RATE,
        )
        concat_normalized_mp4s([hook_clip], hook_out, normalize_lufs=None)
        ordered_parts.append(hook_clip)

        # 2. Optional black silence transition
        gap_dur = 0.0
        if cfg.black_gap_sec > 0.0:
            gap_clip = td_path / "gap.mp4"
            render_black_gap_mp4(
                gap_clip,
                cfg.black_gap_sec,
                width=width,
                height=height,
                fps=fps,
                sample_rate=_DEFAULT_SAMPLE_RATE,
            )
            ordered_parts.append(gap_clip)
            gap_dur = cfg.black_gap_sec

        # 3. Main cut normalized with optional tail audio+video fade-out
        main_clip = td_path / "main.mp4"
        main_dur = render_clip_edit(
            ClipEditSpec(
                file=str(master_path),
                trim_start=0.0,
                fade_out_sec=cfg.tail_fade_sec,
            ),
            out_dir,
            main_clip,
            width=width,
            height=height,
            fps=fps,
            sample_rate=_DEFAULT_SAMPLE_RATE,
        )
        ordered_parts.append(main_clip)

        # 4. Optional outro normalized to match master resolution/fps/audio layout
        outro_dur = 0.0
        if outro_path is not None:
            outro_clip = td_path / "outro.mp4"
            outro_dur = render_clip_edit(
                ClipEditSpec(file=str(outro_path)),
                out_dir,
                outro_clip,
                width=width,
                height=height,
                fps=fps,
                sample_rate=_DEFAULT_SAMPLE_RATE,
            )
            ordered_parts.append(outro_clip)

        concat_normalized_mp4s(ordered_parts, full_out, normalize_lufs=None)

    full_dur = float(probe_media(full_out)["duration"])
    return {
        "hook_mp4": str(hook_out),
        "master_mp4": str(full_out),
        "hook_duration_sec": round(hook_dur, 3),
        "black_gap_sec": round(gap_dur, 3),
        "main_duration_sec": round(main_dur, 3),
        "outro_duration_sec": round(outro_dur, 3),
        "duration_sec": round(full_dur, 3),
        "width": width,
        "height": height,
        "fps": fps,
    }
