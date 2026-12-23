"""Declarative FFmpeg post-production engine replacing per-story build_ffmpeg_cut.py scripts."""

from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from pydantic import BaseModel, Field

from h3studio.media import ffmpeg_bin, probe_media
from h3studio.pipeline import load_storyboard
from h3studio.subtitles import (
    SubtitleCue,
    burn_subtitles_video,
    load_cues_json,
    write_srt,
)

_SONGTI_PATH = Path("/System/Library/Fonts/Supplemental/Songti.ttc")
_HIRAGINO_PATH = Path("/System/Library/Fonts/Hiragino Sans GB.ttc")


class ClipEditSpec(BaseModel):
    """Per-clip editorial adjustments applied before concatenation."""

    shot_id: Optional[str] = None
    file: Optional[str] = None
    trim_start: float = Field(default=0.0, ge=0.0)
    trim_end: Optional[float] = Field(default=None, gt=0.0)
    trim_tail: float = Field(default=0.0, ge=0.0)
    speed: float = Field(default=1.0, ge=0.25, le=4.0)
    mute: bool = False
    audio_override: Optional[str] = None
    volume_db: float = 0.0
    fade_in_sec: float = Field(default=0.0, ge=0.0)
    fade_out_sec: float = Field(default=0.0, ge=0.0)
    subtitles: list[SubtitleCue] = Field(default_factory=list)


class HookSpec(BaseModel):
    """Optional cold-open teaser sequence prepended before main clips."""

    clips: list[ClipEditSpec] = Field(default_factory=list)
    flashback_black_sec: float = Field(default=0.30, ge=0.0)
    export_standalone: bool = True


class EpilogueLineSpec(BaseModel):
    """One animated line inside the closing dedication epilogue card."""

    text: str
    start_sec: float = Field(..., ge=0.0)
    y_pos: Optional[int] = None
    is_header: bool = False
    is_gold: bool = False


class EpilogueSpec(BaseModel):
    """Animated black-screen closing card with optional total-duration targeting."""

    lines: list[EpilogueLineSpec] = Field(default_factory=list)
    duration_sec: Optional[float] = Field(default=None, gt=0.1)
    target_total_duration_sec: Optional[float] = Field(default=None, gt=0.1)
    anim_duration_sec: float = Field(default=11.5, gt=0.2)
    bg_color: tuple[int, int, int] = (5, 5, 6)
    fade_out_sec: float = Field(default=0.6, ge=0.0)


class BGMSpec(BaseModel):
    """Background music track mixed over the stitched master."""

    file: str
    trim_start: float = Field(default=0.0, ge=0.0)
    volume_db: float = -14.0
    fade_in_sec: float = Field(default=0.0, ge=0.0)
    fade_out_sec: float = Field(default=1.8, ge=0.0)
    duck_on_dialogue: bool = True
    duck_threshold: float = Field(default=0.03, gt=0.0, le=1.0)
    duck_ratio: float = Field(default=4.0, ge=1.0, le=20.0)


class EditPlan(BaseModel):
    """Declarative post-production plan persisted at edit_plan.json."""

    story_id: str
    storyboard: str = "storyboard.json"
    width: Optional[int] = None
    height: Optional[int] = None
    fps: int = Field(default=24, ge=1, le=60)
    sample_rate: int = Field(default=48000, ge=8000)
    normalize_lufs: Optional[float] = -16.0
    burn_subtitles: bool = True
    subtitles_json: Optional[str] = None
    hook: Optional[HookSpec] = None
    clips: list[ClipEditSpec] = Field(default_factory=list)
    epilogue: Optional[EpilogueSpec] = None
    bgm: Optional[BGMSpec] = None
    output_master: Optional[str] = None
    output_bgm: Optional[str] = None
    output_srt: Optional[str] = None


def build_atempo_chain(speed: float) -> str:
    """Build FFmpeg atempo filter chain keeping each stage within [0.5, 2.0]."""
    if speed < 0.25 or speed > 4.0:
        raise ValueError(f"speed must be within [0.25, 4.0], got {speed}")
    remaining = float(speed)
    stages: list[str] = []
    while remaining > 2.0 + 1e-6:
        stages.append("atempo=2.0")
        remaining /= 2.0
    while remaining < 0.5 - 1e-6:
        stages.append("atempo=0.5")
        remaining /= 0.5
    if abs(remaining - 1.0) > 1e-4 or not stages:
        stages.append(f"atempo={remaining:.5f}".rstrip("0").rstrip("."))
    return ",".join(stages)


def _resolve_story_path(story_dir: Path, rel_or_abs: str) -> Path:
    p = Path(rel_or_abs)
    return p if p.is_absolute() else (story_dir / p).resolve()


def _resolve_clip_source(spec: ClipEditSpec, story_dir: Path) -> Path:
    if spec.file:
        path = _resolve_story_path(story_dir, spec.file)
    elif spec.shot_id:
        path = (story_dir / "renders" / f"{spec.shot_id}.mp4").resolve()
    else:
        raise ValueError("ClipEditSpec requires either 'shot_id' or 'file'.")
    if not path.is_file():
        raise FileNotFoundError(f"Clip source not found: {path}")
    return path


def _load_epilogue_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if _SONGTI_PATH.is_file():
        try:
            return ImageFont.truetype(str(_SONGTI_PATH), size=size, index=1 if bold else 6)
        except Exception:
            return ImageFont.truetype(str(_SONGTI_PATH), size=size, index=0)
    if _HIRAGINO_PATH.is_file():
        return ImageFont.truetype(str(_HIRAGINO_PATH), size=size, index=2 if bold else 0)
    return ImageFont.load_default()


def render_clip_edit(
    spec: ClipEditSpec,
    story_dir: Path,
    out_mp4: Path,
    *,
    width: int,
    height: int,
    fps: int = 24,
    sample_rate: int = 48000,
) -> float:
    """Apply trim, speed, audio override/mute, gain, and fades; return output duration."""
    src_mp4 = _resolve_clip_source(spec, story_dir)
    info = probe_media(src_mp4)
    src_dur = max(0.05, float(info.get("duration") or 0.05))
    start_t = min(spec.trim_start, max(0.0, src_dur - 0.05))
    if spec.trim_end is not None:
        end_t = min(src_dur, max(start_t + 0.05, spec.trim_end))
    else:
        end_t = max(start_t + 0.05, src_dur - spec.trim_tail)
    seg_dur = end_t - start_t
    out_est_dur = seg_dur / float(spec.speed)

    v_filters = [
        f"trim=start={start_t:.4f}:end={end_t:.4f}",
        f"setpts=(PTS-STARTPTS)/{spec.speed:.6f}",
        f"scale={width}:{height}:force_original_aspect_ratio=decrease",
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black",
        "setsar=1",
        f"fps={fps}",
        "format=yuv420p",
    ]
    if spec.fade_in_sec > 0:
        fi = min(spec.fade_in_sec, out_est_dur * 0.5)
        v_filters.append(f"fade=t=in:st=0:d={fi:.4f}")
    if spec.fade_out_sec > 0:
        fo = min(spec.fade_out_sec, out_est_dur * 0.5)
        v_filters.append(f"fade=t=out:st={max(0.0, out_est_dur - fo):.4f}:d={fo:.4f}")

    cmd = [ffmpeg_bin(), "-y", "-i", str(src_mp4)]
    use_override = spec.audio_override is not None and not spec.mute
    if use_override:
        ov_path = _resolve_story_path(story_dir, str(spec.audio_override))
        if not ov_path.is_file():
            raise FileNotFoundError(f"audio_override not found: {ov_path}")
        cmd.extend(["-i", str(ov_path)])
        a_src_label = "1:a"
    elif spec.mute or not info.get("has_audio"):
        cmd.extend(
            [
                "-f",
                "lavfi",
                "-t",
                f"{out_est_dur:.4f}",
                "-i",
                f"anullsrc=channel_layout=stereo:sample_rate={sample_rate}",
            ]
        )
        a_src_label = "1:a"
    else:
        a_src_label = "0:a"

    if spec.mute or (not use_override and not info.get("has_audio")):
        a_filters = [
            f"aresample={sample_rate}",
            "aformat=sample_fmts=fltp:channel_layouts=stereo",
            f"atrim=duration={out_est_dur:.4f}",
        ]
    else:
        a_filters = [
            f"atrim=start={start_t:.4f}:end={end_t:.4f}" if not use_override else f"atrim=duration={seg_dur:.4f}",
            "asetpts=PTS-STARTPTS",
        ]
        if abs(spec.speed - 1.0) > 1e-4:
            a_filters.append(build_atempo_chain(spec.speed))
        if abs(spec.volume_db) > 1e-4:
            a_filters.append(f"volume={spec.volume_db:.2f}dB")
        if spec.fade_in_sec > 0:
            fi = min(spec.fade_in_sec, out_est_dur * 0.5)
            a_filters.append(f"afade=t=in:st=0:d={fi:.4f}")
        if spec.fade_out_sec > 0:
            fo = min(spec.fade_out_sec, out_est_dur * 0.5)
            a_filters.append(f"afade=t=out:st={max(0.0, out_est_dur - fo):.4f}:d={fo:.4f}")
        a_filters.extend(
            [
                f"aresample={sample_rate}",
                "aformat=sample_fmts=fltp:channel_layouts=stereo",
            ]
        )

    fc = f"[0:v]{','.join(v_filters)}[outv];[{a_src_label}]{','.join(a_filters)}[outa]"
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd.extend(
        [
            "-filter_complex",
            fc,
            "-map",
            "[outv]",
            "-map",
            "[outa]",
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            str(sample_rate),
            "-ac",
            "2",
            "-shortest",
            str(out_mp4),
        ]
    )
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not out_mp4.is_file():
        raise RuntimeError(f"render_clip_edit failed for {src_mp4}:\n{res.stderr}")
    return float(probe_media(out_mp4)["duration"])


def render_black_gap_mp4(
    out_mp4: Path,
    duration_sec: float,
    *,
    width: int,
    height: int,
    fps: int = 24,
    sample_rate: int = 48000,
) -> Path:
    """Render a solid black silence transition clip of duration_sec."""
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    dur = max(0.04, float(duration_sec))
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "lavfi",
        "-t",
        f"{dur:.4f}",
        "-i",
        f"color=c=black:s={width}x{height}:r={fps}",
        "-f",
        "lavfi",
        "-t",
        f"{dur:.4f}",
        "-i",
        f"anullsrc=channel_layout=stereo:sample_rate={sample_rate}",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        str(out_mp4),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not out_mp4.is_file():
        raise RuntimeError(f"render_black_gap_mp4 failed:\n{res.stderr}")
    return out_mp4


def render_epilogue_card_mp4(
    spec: EpilogueSpec,
    out_mp4: Path,
    *,
    duration_sec: float,
    width: int,
    height: int,
    fps: int = 24,
    sample_rate: int = 48000,
) -> Path:
    """Render animated line-by-line fade-in epilogue holding steady through duration_sec."""
    total_dur = max(0.2, float(duration_sec))
    anim_dur = min(total_dur, max(0.2, float(spec.anim_duration_sec)))
    anim_frames = max(1, round(anim_dur * fps))
    hold_dur = max(0.0, total_dur - anim_frames / float(fps))

    font_header = _load_epilogue_font(max(18, int(round(width * 0.039))), bold=False)
    font_body = _load_epilogue_font(max(20, int(round(width * 0.042))), bold=False)
    font_climax = _load_epilogue_font(max(22, int(round(width * 0.046))), bold=True)

    # Auto-space y positions cleanly when omitted
    n_lines = max(1, len(spec.lines))
    top_y = int(round(height * 0.28))
    span_y = int(round(height * 0.40))
    step_y = span_y // max(1, n_lines - 1) if n_lines > 1 else 0
    resolved_lines = [
        (line, line.y_pos if line.y_pos is not None else (top_y + idx * step_y))
        for idx, line in enumerate(spec.lines)
    ]

    with tempfile.TemporaryDirectory(prefix="cf_epilogue_") as td:
        frames_dir = Path(td) / "frames"
        frames_dir.mkdir(parents=True, exist_ok=True)
        bg_rgba = (*spec.bg_color, 255)

        for f_idx in range(anim_frames):
            t = f_idx / float(fps)
            base = Image.new("RGBA", (width, height), bg_rgba)
            for line, y_target in resolved_lines:
                if t < line.start_sec:
                    continue
                prog = min(1.0, (t - line.start_sec) / 0.90)
                eased = 1.0 - (1.0 - prog) ** 3
                alpha = int(round(255 * eased))
                if alpha <= 0:
                    continue
                y_cur = int(round(y_target + (1.0 - eased) * 10.0))
                font = font_climax if line.is_gold else (font_header if line.is_header else font_body)
                if line.is_gold:
                    color = (248, 206, 130, alpha)
                elif line.is_header:
                    color = (218, 208, 194, int(alpha * 0.92))
                else:
                    color = (246, 241, 232, alpha)

                txt_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
                tdraw = ImageDraw.Draw(txt_layer)
                bbox = tdraw.textbbox((0, 0), line.text, font=font)
                x_cur = (width - (bbox[2] - bbox[0])) // 2

                if line.is_gold:
                    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
                    gdraw = ImageDraw.Draw(glow)
                    gdraw.text((x_cur, y_cur), line.text, font=font, fill=(245, 180, 80, int(alpha * 0.42)))
                    glow = glow.filter(ImageFilter.GaussianBlur(radius=5.0))
                    base = Image.alpha_composite(base, glow)

                tdraw.text((x_cur, y_cur), line.text, font=font, fill=color)
                base = Image.alpha_composite(base, txt_layer)

            base.convert("RGB").save(frames_dir / f"f_{f_idx:04d}.png", format="PNG")

        vf_parts: list[str] = []
        if hold_dur > 0.01:
            vf_parts.append(f"tpad=stop_mode=clone:stop_duration={hold_dur:.4f}")
        if spec.fade_out_sec > 0.0:
            fo = min(spec.fade_out_sec, total_dur * 0.4)
            vf_parts.append(f"fade=t=out:st={max(0.0, total_dur - fo):.4f}:d={fo:.4f}")
        vf_parts.append("format=yuv420p")

        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            ffmpeg_bin(),
            "-y",
            "-framerate",
            str(fps),
            "-i",
            str(frames_dir / "f_%04d.png"),
            "-f",
            "lavfi",
            "-t",
            f"{total_dur:.4f}",
            "-i",
            f"anullsrc=channel_layout=stereo:sample_rate={sample_rate}",
            "-vf",
            ",".join(vf_parts),
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-t",
            f"{total_dur:.4f}",
            str(out_mp4),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not out_mp4.is_file():
            raise RuntimeError(f"render_epilogue_card_mp4 failed:\n{res.stderr}")
    return out_mp4


def concat_normalized_mp4s(
    clips: list[Path],
    out_mp4: Path,
    *,
    normalize_lufs: Optional[float] = None,
) -> Path:
    """Concatenate pre-normalized MP4s, optionally applying EBU R128 loudness normalization."""
    if not clips:
        raise ValueError("clips list cannot be empty")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="cf_concat_") as td:
        list_txt = Path(td) / "concat.txt"
        lines = ["file '{}'".format(str(p.resolve()).replace("'", "'\\''")) for p in clips]
        list_txt.write_text("\n".join(lines) + "\n", encoding="utf-8")

        if normalize_lufs is None:
            cmd = [
                ffmpeg_bin(),
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_txt),
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                str(out_mp4),
            ]
        else:
            cmd = [
                ffmpeg_bin(),
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_txt),
                "-c:v",
                "copy",
                "-af",
                f"loudnorm=I={normalize_lufs:.1f}:TP=-1.5:LRA=11",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-movflags",
                "+faststart",
                str(out_mp4),
            ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not out_mp4.is_file():
            raise RuntimeError(f"concat_normalized_mp4s failed:\n{res.stderr}")
    return out_mp4


def mix_bgm_onto_video(
    master_mp4: Path,
    bgm_spec: BGMSpec,
    story_dir: Path,
    output_mp4: Path,
    *,
    sample_rate: int = 48000,
) -> Path:
    """Mix BGM onto master_mp4 with optional sidechaincompress dialogue ducking (-c:v copy)."""
    bgm_path = _resolve_story_path(story_dir, bgm_spec.file)
    if not bgm_path.is_file():
        raise FileNotFoundError(f"BGM file not found: {bgm_path}")

    dur = max(0.1, float(probe_media(master_mp4)["duration"]))
    bgm_chain = [
        f"atrim=start={bgm_spec.trim_start:.4f}:duration={dur:.4f}",
        "asetpts=PTS-STARTPTS",
        f"volume={bgm_spec.volume_db:.2f}dB",
    ]
    if bgm_spec.fade_in_sec > 0:
        fi = min(bgm_spec.fade_in_sec, dur * 0.5)
        bgm_chain.append(f"afade=t=in:st=0:d={fi:.4f}")
    if bgm_spec.fade_out_sec > 0:
        fo = min(bgm_spec.fade_out_sec, dur * 0.5)
        bgm_chain.append(f"afade=t=out:st={max(0.0, dur - fo):.4f}:d={fo:.4f}")
    bgm_chain.extend(
        [
            f"aresample={sample_rate}",
            "aformat=sample_fmts=fltp:channel_layouts=stereo",
        ]
    )

    vo_prep = f"aresample={sample_rate},aformat=sample_fmts=fltp:channel_layouts=stereo"
    if bgm_spec.duck_on_dialogue:
        fc = (
            f"[0:a]{vo_prep},asplit=2[vo_sc][vo_mix];"
            f"[1:a]{','.join(bgm_chain)}[bgm_pre];"
            f"[bgm_pre][vo_sc]sidechaincompress=threshold={bgm_spec.duck_threshold:.4f}:ratio={bgm_spec.duck_ratio:.2f}:attack=20:release=300[bgm_duck];"
            f"[vo_mix][bgm_duck]amix=inputs=2:duration=first:normalize=0[outa]"
        )
    else:
        fc = (
            f"[0:a]{vo_prep}[vo_mix];"
            f"[1:a]{','.join(bgm_chain)}[bgm_pre];"
            f"[vo_mix][bgm_pre]amix=inputs=2:duration=first:normalize=0[outa]"
        )

    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(master_mp4),
        "-stream_loop",
        "-1",
        "-i",
        str(bgm_path),
        "-filter_complex",
        fc,
        "-map",
        "0:v:0",
        "-map",
        "[outa]",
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
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not output_mp4.is_file():
        raise RuntimeError(f"mix_bgm_onto_video failed:\n{res.stderr}")
    return output_mp4


def build_edit_plan_template(storyboard_path: Path, output_json: Path) -> Path:
    """Scaffold a starter edit_plan.json from storyboard.json."""
    sb, _story_dir = load_storyboard(storyboard_path)
    w, h = sb.resolved_dimensions()
    clips = [ClipEditSpec(shot_id=shot.id) for shot in sb.shots]
    if clips:
        clips[-1].fade_out_sec = 0.65

    plan = EditPlan(
        story_id=sb.story_id,
        storyboard=storyboard_path.name,
        width=w,
        height=h,
        fps=sb.fps,
        clips=clips,
    )
    output_json.parent.mkdir(parents=True, exist_ok=True)
    output_json.write_text(
        json.dumps(plan.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return output_json


def execute_edit_plan(plan_path: Path) -> dict[str, Any]:
    """Execute a declarative EditPlan JSON and return generated deliverable paths and duration."""
    resolved_plan = plan_path.resolve()
    plan = EditPlan.model_validate(json.loads(resolved_plan.read_text(encoding="utf-8")))
    story_dir = resolved_plan.parent

    w, h = plan.width, plan.height
    sb_path = _resolve_story_path(story_dir, plan.storyboard)
    if (w is None or h is None) and sb_path.is_file():
        sb, _ = load_storyboard(sb_path)
        sw, sh = sb.resolved_dimensions()
        w = w or sw
        h = h or sh
    w = w or 768
    h = h or 1344

    final_dir = story_dir / "final"
    final_dir.mkdir(parents=True, exist_ok=True)
    out_master = _resolve_story_path(story_dir, plan.output_master) if plan.output_master else (final_dir / f"{plan.story_id}_master.mp4")
    out_srt = _resolve_story_path(story_dir, plan.output_srt) if plan.output_srt else (final_dir / f"{plan.story_id}_master.srt")
    out_hook = final_dir / f"{plan.story_id}_opening_hook.mp4" if (plan.hook and plan.hook.export_standalone and plan.hook.clips) else None
    out_bgm = _resolve_story_path(story_dir, plan.output_bgm) if plan.output_bgm else (final_dir / f"{plan.story_id}_master_bgm.mp4")

    timeline_cues: list[SubtitleCue] = []
    timeline_cursor = 0.0

    with tempfile.TemporaryDirectory(prefix="cf_post_") as td:
        td_path = Path(td)
        ordered_parts: list[Path] = []
        hook_parts: list[Path] = []

        # 1. Optional cold-open hook
        if plan.hook and plan.hook.clips:
            for idx, hspec in enumerate(plan.hook.clips):
                hp = td_path / f"hook_{idx:03d}.mp4"
                dur = render_clip_edit(
                    hspec, story_dir, hp, width=w, height=h, fps=plan.fps, sample_rate=plan.sample_rate
                )
                for cue in hspec.subtitles:
                    timeline_cues.append(
                        SubtitleCue(
                            start_sec=round(timeline_cursor + cue.start_sec, 3),
                            end_sec=round(timeline_cursor + cue.end_sec, 3),
                            text=cue.text,
                            shot_id=hspec.shot_id,
                        )
                    )
                hook_parts.append(hp)
                ordered_parts.append(hp)
                timeline_cursor += dur

            if out_hook is not None:
                concat_normalized_mp4s(hook_parts, out_hook, normalize_lufs=None)

            if plan.hook.flashback_black_sec > 0:
                gap_p = td_path / "flashback_black.mp4"
                render_black_gap_mp4(
                    gap_p, plan.hook.flashback_black_sec, width=w, height=h, fps=plan.fps, sample_rate=plan.sample_rate
                )
                ordered_parts.append(gap_p)
                timeline_cursor += plan.hook.flashback_black_sec

        # 2. Main edited clips
        for idx, cspec in enumerate(plan.clips):
            cp = td_path / f"clip_{idx:03d}.mp4"
            dur = render_clip_edit(
                cspec, story_dir, cp, width=w, height=h, fps=plan.fps, sample_rate=plan.sample_rate
            )
            for cue in cspec.subtitles:
                timeline_cues.append(
                    SubtitleCue(
                        start_sec=round(timeline_cursor + cue.start_sec, 3),
                        end_sec=round(timeline_cursor + cue.end_sec, 3),
                        text=cue.text,
                        shot_id=cspec.shot_id,
                    )
                )
            ordered_parts.append(cp)
            timeline_cursor += dur

        # 3. Optional epilogue card
        if plan.epilogue is not None:
            epi_dur: Optional[float] = plan.epilogue.duration_sec
            if epi_dur is None and plan.epilogue.target_total_duration_sec is not None:
                epi_dur = max(0.5, plan.epilogue.target_total_duration_sec - timeline_cursor)
            if epi_dur is None:
                epi_dur = max(2.0, plan.epilogue.anim_duration_sec + 1.5)
            ep_p = td_path / "epilogue.mp4"
            render_epilogue_card_mp4(
                plan.epilogue,
                ep_p,
                duration_sec=epi_dur,
                width=w,
                height=h,
                fps=plan.fps,
                sample_rate=plan.sample_rate,
            )
            ordered_parts.append(ep_p)
            timeline_cursor += epi_dur

        if not ordered_parts:
            raise RuntimeError("EditPlan produced zero clips to render.")

        # 4. External cues JSON (optional)
        if plan.subtitles_json:
            ext_cues_path = _resolve_story_path(story_dir, plan.subtitles_json)
            timeline_cues.extend(load_cues_json(ext_cues_path))
        timeline_cues.sort(key=lambda c: c.start_sec)

        # 5. Concat + optional loudness normalization
        raw_master = td_path / "raw_master.mp4"
        concat_normalized_mp4s(ordered_parts, raw_master, normalize_lufs=plan.normalize_lufs)

        # 6. Export SRT & optionally burn transparent-PNG subtitles
        write_srt(timeline_cues, out_srt)
        if plan.burn_subtitles and timeline_cues:
            burn_subtitles_video(raw_master, timeline_cues, out_master)
        else:
            out_master.write_bytes(raw_master.read_bytes())

    # 7. Optional BGM mix
    bgm_output_str: Optional[str] = None
    if plan.bgm is not None:
        mix_bgm_onto_video(out_master, plan.bgm, story_dir, out_bgm, sample_rate=plan.sample_rate)
        bgm_output_str = str(out_bgm)

    final_dur = float(probe_media(out_master)["duration"])
    return {
        "master_mp4": str(out_master),
        "hook_mp4": str(out_hook) if out_hook else None,
        "bgm_mp4": bgm_output_str,
        "srt": str(out_srt),
        "cue_count": len(timeline_cues),
        "duration_sec": round(final_dur, 3),
    }
