"""Automated subtitle extraction, script alignment, SRT/JSON export, and PNG burn-in."""

from __future__ import annotations

import difflib
import json
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Optional, Protocol

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from pydantic import BaseModel

from h3studio.audio_studio import resolve_models_root
from h3studio.media import extract_audio_wav, ffmpeg_bin, probe_media

_DIALOGUE_TAG_RE = re.compile(r"<d>(?:\s*\[[^\]]+\]\s*)?(.+?)</d>", re.DOTALL)
_HIRAGINO_PATH = Path("/System/Library/Fonts/Hiragino Sans GB.ttc")
_SONGTI_PATH = Path("/System/Library/Fonts/Supplemental/Songti.ttc")


class SubtitleCue(BaseModel):
    """Single timed subtitle entry."""

    start_sec: float
    end_sec: float
    text: str
    shot_id: Optional[str] = None


class Transcriber(Protocol):
    """ASR interface producing timestamped SubtitleCues from a WAV file."""

    def transcribe(
        self,
        audio_wav: Path,
        *,
        language: Optional[str] = None,
    ) -> list[SubtitleCue]:
        ...


class FasterWhisperTranscriber:
    """Offline-friendly faster-whisper wrapper storing downloaded weights in models/whisper."""

    def __init__(self, model_size: str = "medium", models_root: Optional[Path] = None) -> None:
        self.model_size = model_size
        self.download_root = (models_root or resolve_models_root()).resolve() / "whisper"

    def transcribe(
        self,
        audio_wav: Path,
        *,
        language: Optional[str] = None,
    ) -> list[SubtitleCue]:
        try:
            from faster_whisper import WhisperModel  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "faster-whisper is required for automatic transcription. "
                "Install it with: uv pip install -e '.[audio-vc]'"
            ) from exc

        self.download_root.mkdir(parents=True, exist_ok=True)
        model = WhisperModel(
            self.model_size,
            device="cpu",
            compute_type="int8",
            download_root=str(self.download_root),
        )
        segments, _info = model.transcribe(
            str(audio_wav),
            language=language,
            vad_filter=True,
        )
        cues: list[SubtitleCue] = []
        for seg in segments:
            text = str(seg.text).strip()
            if text:
                cues.append(
                    SubtitleCue(
                        start_sec=round(float(seg.start), 3),
                        end_sec=round(float(seg.end), 3),
                        text=text,
                    )
                )
        return cues


def extract_dialogue_lines_from_prompt(prompt: str) -> list[str]:
    """Extract spoken lines inside MiniMax-H3 <d>[Lang] ...</d> tags."""
    lines: list[str] = []
    for match in _DIALOGUE_TAG_RE.finditer(prompt):
        cleaned = " ".join(match.group(1).strip().split())
        if cleaned:
            lines.append(cleaned)
    return lines


def align_cues_with_script(
    cues: list[SubtitleCue],
    script_lines: list[str],
) -> list[SubtitleCue]:
    """Replace ASR text with canonical script lines (preserving timestamps) to fix homophones."""
    if not cues or not script_lines:
        return [c.model_copy() for c in cues]

    if len(cues) == len(script_lines):
        return [
            c.model_copy(update={"text": line})
            for c, line in zip(cues, script_lines)
        ]

    used_indices: set[int] = set()
    aligned: list[SubtitleCue] = []
    for cue in cues:
        best_idx: Optional[int] = None
        best_ratio = 0.0
        for idx, line in enumerate(script_lines):
            if idx in used_indices:
                continue
            ratio = difflib.SequenceMatcher(None, cue.text, line).ratio()
            if ratio > best_ratio:
                best_ratio = ratio
                best_idx = idx
        if best_idx is not None and best_ratio >= 0.35:
            used_indices.add(best_idx)
            aligned.append(cue.model_copy(update={"text": script_lines[best_idx]}))
        else:
            aligned.append(cue.model_copy())
    return aligned


def _fmt_srt_ts(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000.0)))
    hh = ms_total // 3_600_000
    mm = (ms_total % 3_600_000) // 60_000
    ss = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{hh:02d}:{mm:02d}:{ss:02d},{ms:03d}"


def format_srt(cues: list[SubtitleCue]) -> str:
    """Format SubtitleCues as standard UTF-8 SRT text."""
    blocks: list[str] = []
    for idx, cue in enumerate(cues, start=1):
        blocks.append(
            f"{idx}\n{_fmt_srt_ts(cue.start_sec)} --> {_fmt_srt_ts(cue.end_sec)}\n{cue.text.strip()}"
        )
    return ("\n\n".join(blocks) + "\n") if blocks else ""


def write_srt(cues: list[SubtitleCue], out_path: Path) -> Path:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(format_srt(cues), encoding="utf-8")
    return out_path


def write_cues_json(cues: list[SubtitleCue], out_path: Path) -> Path:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps([c.model_dump(mode="json") for c in cues], indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return out_path


def load_cues_json(path: Path) -> list[SubtitleCue]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [SubtitleCue.model_validate(item) for item in raw]


def _load_subtitle_font(font_size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if _HIRAGINO_PATH.is_file():
        return ImageFont.truetype(str(_HIRAGINO_PATH), size=font_size, index=2)
    if _SONGTI_PATH.is_file():
        try:
            return ImageFont.truetype(str(_SONGTI_PATH), size=font_size, index=1)
        except Exception:
            return ImageFont.truetype(str(_SONGTI_PATH), size=font_size, index=0)
    return ImageFont.load_default()


def render_subtitle_png(
    text: str,
    out_path: Path,
    *,
    width: int,
    height: int,
    font_size: Optional[int] = None,
    band_height: int = 150,
) -> Path:
    """Render a crisp outlined + soft-shadow transparent RGBA subtitle band PNG."""
    del height  # reserved for callers using full-frame geometry
    eff_size = font_size or max(20, min(46, int(round(width * 0.049))))
    font = _load_subtitle_font(eff_size)
    size = (width, band_height)

    text_layer = Image.new("RGBA", size, (0, 0, 0, 0))
    shadow_layer = Image.new("RGBA", size, (0, 0, 0, 0))

    draw_tmp = ImageDraw.Draw(text_layer)
    bbox = draw_tmp.textbbox((0, 0), text, font=font, stroke_width=3)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = (width - tw) // 2 - bbox[0]
    y = (band_height - th) // 2 - bbox[1]

    sd = ImageDraw.Draw(shadow_layer)
    sd.text((x + 2, y + 3), text, font=font, fill=(0, 0, 0, 190), stroke_width=4, stroke_fill=(0, 0, 0, 190))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=3.0))

    td = ImageDraw.Draw(text_layer)
    td.text((x, y), text, font=font, fill=(255, 252, 242, 255), stroke_width=3, stroke_fill=(20, 15, 12, 245))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.alpha_composite(shadow_layer, text_layer).save(out_path, format="PNG")
    return out_path


def burn_subtitles_video(
    video_mp4: Path,
    cues: list[SubtitleCue],
    output_mp4: Path,
    *,
    y_pos: Optional[int] = None,
    font_size: Optional[int] = None,
) -> Path:
    """Burn SubtitleCues onto video_mp4 as transparent PNG overlays while copying audio losslessly."""
    if not video_mp4.is_file():
        raise FileNotFoundError(f"Video not found: {video_mp4}")
    if not cues:
        output_mp4.parent.mkdir(parents=True, exist_ok=True)
        output_mp4.write_bytes(video_mp4.read_bytes())
        return output_mp4

    info = probe_media(video_mp4)
    w, h = int(info["width"]), int(info["height"])
    band_h = min(160, max(64, int(round(h * 0.14))))
    overlay_y = y_pos if y_pos is not None else max(0, h - band_h - int(round(h * 0.11)))

    with tempfile.TemporaryDirectory(prefix="cf_subs_") as td:
        td_path = Path(td)
        cmd = [ffmpeg_bin(), "-y", "-i", str(video_mp4)]
        filter_parts: list[str] = []
        prev_label = "0:v"
        for idx, cue in enumerate(cues):
            png_p = td_path / f"sub_{idx:03d}.png"
            render_subtitle_png(cue.text, png_p, width=w, height=h, font_size=font_size, band_height=band_h)
            cmd.extend(["-i", str(png_p)])
            out_label = f"sv{idx}"
            filter_parts.append(
                f"[{prev_label}][{idx + 1}:v]overlay=0:{overlay_y}:enable='between(t,{cue.start_sec:.3f},{cue.end_sec:.3f})'[{out_label}]"
            )
            prev_label = out_label

        output_mp4.parent.mkdir(parents=True, exist_ok=True)
        map_audio = ["-map", "0:a", "-c:a", "copy"] if info.get("has_audio") else []
        cmd.extend(
            [
                "-filter_complex",
                ";".join(filter_parts),
                "-map",
                f"[{prev_label}]",
                *map_audio,
                "-c:v",
                "libx264",
                "-crf",
                "16",
                "-preset",
                "fast",
                "-pix_fmt",
                "yuv420p",
                str(output_mp4),
            ]
        )
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not output_mp4.is_file():
            raise RuntimeError(f"ffmpeg subtitle burn-in failed:\n{res.stderr}")
    return output_mp4


def generate_subtitles_for_video(
    video_path: Path,
    *,
    output_srt: Path,
    output_json: Optional[Path] = None,
    burn_output_mp4: Optional[Path] = None,
    script_lines: Optional[list[str]] = None,
    language: Optional[str] = "zh",
    model_size: str = "medium",
    transcriber: Optional[Transcriber] = None,
) -> list[SubtitleCue]:
    """Transcribe a single media file, align optional script lines, export SRT/JSON, and optionally burn."""
    asr = transcriber or FasterWhisperTranscriber(model_size=model_size)
    with tempfile.TemporaryDirectory(prefix="cf_asr_") as td:
        wav_path = Path(td) / "asr_16k.wav"
        extract_audio_wav(video_path, wav_path, sample_rate=16000, channels=1)
        cues = asr.transcribe(wav_path, language=language)

    if script_lines:
        cues = align_cues_with_script(cues, script_lines)

    write_srt(cues, output_srt)
    if output_json is not None:
        write_cues_json(cues, output_json)
    if burn_output_mp4 is not None:
        burn_subtitles_video(video_path, cues, burn_output_mp4)
    return cues


def generate_subtitles_for_storyboard(
    storyboard_path: Path,
    *,
    output_srt: Path,
    output_json: Optional[Path] = None,
    language: Optional[str] = "zh",
    model_size: str = "medium",
    transcriber: Optional[Transcriber] = None,
) -> list[SubtitleCue]:
    """Transcribe rendered shot MP4s sequentially, offsetting timestamps and aligning <d> dialogue lines."""
    from h3studio.pipeline import load_storyboard

    sb, story_dir = load_storyboard(storyboard_path)
    renders_dir = story_dir / "renders"
    asr = transcriber or FasterWhisperTranscriber(model_size=model_size)

    all_cues: list[SubtitleCue] = []
    cursor_sec = 0.0
    with tempfile.TemporaryDirectory(prefix="cf_sb_asr_") as td:
        td_path = Path(td)
        for shot in sb.shots:
            mp4 = renders_dir / f"{shot.id}.mp4"
            if not mp4.is_file():
                continue
            info = probe_media(mp4)
            dur = float(info.get("duration") or 0.0)
            if info.get("has_audio"):
                wav_p = td_path / f"{shot.id}.wav"
                extract_audio_wav(mp4, wav_p, sample_rate=16000, channels=1)
                raw_cues = asr.transcribe(wav_p, language=language)
                script_lines = extract_dialogue_lines_from_prompt(shot.prompt)
                aligned = align_cues_with_script(raw_cues, script_lines) if script_lines else raw_cues
                for cue in aligned:
                    all_cues.append(
                        SubtitleCue(
                            start_sec=round(cursor_sec + cue.start_sec, 3),
                            end_sec=round(cursor_sec + cue.end_sec, 3),
                            text=cue.text,
                            shot_id=shot.id,
                        )
                    )
            cursor_sec += dur

    write_srt(all_cues, output_srt)
    if output_json is not None:
        write_cues_json(all_cues, output_json)
    return all_cues
