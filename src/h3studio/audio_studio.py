"""Offline-first local Audio Studio: model resolution, VoiceProfile library, voice cloning & dubbing."""

from __future__ import annotations

import json
import math
import os
import shutil
import tempfile
import wave
from pathlib import Path
from typing import Any, Optional, Protocol

import numpy as np
from pydantic import BaseModel, Field

from h3studio.media import extract_audio_wav, mux_audio_lossless, probe_audio_duration, probe_media

DEFAULT_QWEN3_TTS_DIR = "Qwen3-TTS-12Hz-1.7B-Base-8bit"


def _find_repo_root(start: Optional[Path] = None) -> Path:
    cur = (start or Path.cwd()).resolve()
    for candidate in (cur, *cur.parents):
        if (candidate / "pyproject.toml").is_file():
            return candidate
    return cur


def resolve_models_root(start: Optional[Path] = None) -> Path:
    """Resolve local model cache directory (CINEFORGE_MODELS_DIR or <repo>/models)."""
    env = os.environ.get("CINEFORGE_MODELS_DIR", "").strip()
    if env:
        return Path(env).expanduser().resolve()
    return _find_repo_root(start) / "models"


def resolve_library_root(start: Optional[Path] = None) -> Path:
    """Resolve global IP asset library directory (CINEFORGE_LIBRARY_DIR or <repo>/library)."""
    env = os.environ.get("CINEFORGE_LIBRARY_DIR", "").strip()
    if env:
        return Path(env).expanduser().resolve()
    return _find_repo_root(start) / "library"


def local_audio_model_status(models_root: Optional[Path] = None) -> dict[str, dict[str, Any]]:
    """Inspect local offline model directories under models/ without downloading anything."""
    root = (models_root or resolve_models_root()).resolve()
    seed_vc_env = os.environ.get("SEED_VC_DIR", "").strip()
    seed_vc_path = Path(seed_vc_env).expanduser().resolve() if seed_vc_env else (root / "seed-vc")

    specs = {
        "qwen3_tts": (root / DEFAULT_QWEN3_TTS_DIR, "Qwen3-TTS-12Hz-1.7B-Base-8bit", "model.safetensors"),
        "demucs": (root / "demucs", "htdemucs stem separation (TORCH_HOME)", None),
        "seed_vc": (seed_vc_path, "Seed-VC zero-shot STS voice swap", None),
        "whisper": (root / "whisper", "faster-whisper ASR cache", None),
        "speaker_embed": (root / "speaker-embed", "Optional neural speaker embedding cache", None),
    }

    status: dict[str, dict[str, Any]] = {}
    for key, (path, desc, marker_file) in specs.items():
        if marker_file:
            available = path.is_dir() and (path / marker_file).is_file()
        else:
            available = path.is_dir() and any(path.iterdir())
        status[key] = {
            "path": str(path),
            "available": available,
            "description": desc,
        }
    return status


class VoiceSampleSpec(BaseModel):
    """Single emotion/style reference clip inside a reusable VoiceProfile."""

    audio: str
    ref_text: str = ""
    language: str = "zh"
    notes: str = ""


class VoiceProfile(BaseModel):
    """Multi-emotion reusable voice profile stored at library/voices/<voice_id>/voice.json."""

    voice_id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(..., min_length=1)
    description: str = ""
    default_emotion: str = "default"
    samples: dict[str, VoiceSampleSpec] = Field(default_factory=dict)


def _voices_dir(library_root: Optional[Path] = None) -> Path:
    return (library_root or resolve_library_root()) / "voices"


def register_voice_profile(
    voice_id: str,
    *,
    name: str,
    audio_path: Path,
    emotion: str = "default",
    ref_text: str = "",
    language: str = "zh",
    notes: str = "",
    description: str = "",
    library_root: Optional[Path] = None,
) -> Path:
    """Register or update an emotion reference sample inside library/voices/<voice_id>/."""
    if not audio_path.is_file():
        raise FileNotFoundError(f"Reference audio not found: {audio_path}")

    profile_dir = _voices_dir(library_root) / voice_id
    samples_dir = profile_dir / "samples"
    samples_dir.mkdir(parents=True, exist_ok=True)

    safe_emotion = emotion.strip() or "default"
    ext = audio_path.suffix.lower() or ".wav"
    dst_rel = f"samples/{safe_emotion}{ext}"
    dst_abs = profile_dir / dst_rel
    if audio_path.resolve() != dst_abs.resolve():
        shutil.copy2(audio_path, dst_abs)

    manifest_path = profile_dir / "voice.json"
    if manifest_path.is_file():
        existing = VoiceProfile.model_validate(json.loads(manifest_path.read_text(encoding="utf-8")))
        samples = dict(existing.samples)
        samples[safe_emotion] = VoiceSampleSpec(
            audio=dst_rel,
            ref_text=ref_text,
            language=language,
            notes=notes,
        )
        profile = VoiceProfile(
            voice_id=voice_id,
            name=name or existing.name,
            description=description or existing.description,
            default_emotion=existing.default_emotion if existing.default_emotion in samples else safe_emotion,
            samples=samples,
        )
    else:
        profile = VoiceProfile(
            voice_id=voice_id,
            name=name,
            description=description,
            default_emotion=safe_emotion,
            samples={
                safe_emotion: VoiceSampleSpec(
                    audio=dst_rel,
                    ref_text=ref_text,
                    language=language,
                    notes=notes,
                )
            },
        )

    manifest_path.write_text(
        json.dumps(profile.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return manifest_path


def load_voice_profile(
    voice_id: str,
    *,
    library_root: Optional[Path] = None,
) -> tuple[VoiceProfile, Path]:
    """Load a registered VoiceProfile and its directory from library/voices/<voice_id>/."""
    profile_dir = _voices_dir(library_root) / voice_id
    manifest_path = profile_dir / "voice.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Voice profile '{voice_id}' not found at {manifest_path}")
    profile = VoiceProfile.model_validate(json.loads(manifest_path.read_text(encoding="utf-8")))
    return profile, profile_dir


def list_voice_profiles(*, library_root: Optional[Path] = None) -> list[tuple[VoiceProfile, Path]]:
    """Return all registered VoiceProfiles sorted by voice_id."""
    vdir = _voices_dir(library_root)
    if not vdir.is_dir():
        return []
    items: list[tuple[VoiceProfile, Path]] = []
    for sub in sorted(vdir.iterdir(), key=lambda p: p.name):
        manifest = sub / "voice.json"
        if sub.is_dir() and manifest.is_file():
            profile = VoiceProfile.model_validate(json.loads(manifest.read_text(encoding="utf-8")))
            items.append((profile, sub))
    return items


def read_wav_float32(path: Path) -> tuple[np.ndarray, int]:
    """Read a PCM WAV file as float32 array of shape (samples, channels) in [-1.0, 1.0]."""
    if not path.is_file():
        raise FileNotFoundError(f"WAV file not found: {path}")
    with wave.open(str(path), "rb") as wf:
        channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        sample_rate = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)

    if sample_width == 1:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    elif sample_width == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    elif sample_width == 4:
        data = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2147483648.0
    elif sample_width == 3:
        raw_u8 = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        signed = (
            raw_u8[:, 0].astype(np.int32)
            | (raw_u8[:, 1].astype(np.int32) << 8)
            | (raw_u8[:, 2].astype(np.int32) << 16)
        )
        signed = np.where(signed & 0x800000, signed - 0x1000000, signed)
        data = signed.astype(np.float32) / 8388608.0
    else:
        raise ValueError(f"Unsupported WAV sample width ({sample_width} bytes): {path}")

    if n_frames == 0:
        return np.zeros((0, channels), dtype=np.float32), sample_rate
    return data.reshape(n_frames, channels), sample_rate


def write_wav_float32(path: Path, data: np.ndarray, sample_rate: int) -> Path:
    """Write float32 array of shape (samples,) or (samples, channels) as 16-bit PCM WAV."""
    arr = np.asarray(data, dtype=np.float32)
    if arr.ndim == 1:
        arr = arr[:, np.newaxis]
    clipped = np.clip(arr, -1.0, 1.0)
    pcm = np.round(clipped * 32767.0).astype("<i2")
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(int(arr.shape[1]))
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm.tobytes())
    return path


def measure_rms_db(samples: np.ndarray) -> float:
    """Compute RMS level in dBFS; returns -120.0 for silence."""
    arr = np.asarray(samples, dtype=np.float32)
    if arr.size == 0:
        return -120.0
    rms = float(np.sqrt(np.mean(np.square(arr))))
    if rms <= 1e-6:
        return -120.0
    return 20.0 * math.log10(rms)


def match_rms_loudness(
    samples: np.ndarray,
    target_rms_db: float,
    *,
    max_gain_db: float = 18.0,
) -> np.ndarray:
    """Scale samples to target_rms_db with gain clamping and peak-safe soft limiting."""
    arr = np.asarray(samples, dtype=np.float32)
    cur_db = measure_rms_db(arr)
    if cur_db <= -100.0 or target_rms_db <= -100.0:
        return arr.copy()
    gain_db = max(-max_gain_db, min(max_gain_db, target_rms_db - cur_db))
    scaled = arr * float(10.0 ** (gain_db / 20.0))
    peak = float(np.max(np.abs(scaled))) if scaled.size else 0.0
    if peak > 0.98:
        scaled = np.tanh(scaled / 0.98) * 0.98
    return scaled.astype(np.float32)


class TTSEngine(Protocol):
    """Protocol for zero-shot reference-audio TTS engines."""

    def synthesize(
        self,
        text: str,
        ref_audio: Path,
        ref_text: str,
        output_wav: Path,
        *,
        language: str = "zh",
        speed: float = 1.0,
        seed: Optional[int] = None,
    ) -> Path:
        ...


class Qwen3MLXTTSEngine:
    """Offline Qwen3-TTS MLX engine bound strictly to models/Qwen3-TTS-12Hz-1.7B-Base-8bit."""

    def __init__(self, model_dir: Optional[Path] = None) -> None:
        self.model_dir = (model_dir or (resolve_models_root() / DEFAULT_QWEN3_TTS_DIR)).resolve()

    def synthesize(
        self,
        text: str,
        ref_audio: Path,
        ref_text: str,
        output_wav: Path,
        *,
        language: str = "zh",
        speed: float = 1.0,
        seed: Optional[int] = None,
    ) -> Path:
        if not self.model_dir.is_dir() or not (self.model_dir / "model.safetensors").is_file():
            raise FileNotFoundError(
                f"Local Qwen3-TTS model not found at {self.model_dir}. "
                "Place Qwen3-TTS-12Hz-1.7B-Base-8bit under models/ or set CINEFORGE_MODELS_DIR."
            )
        try:
            from mlx_audio.tts.utils import load_model  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "mlx-audio is required for local Qwen3-TTS synthesis. "
                "Install it with: uv pip install -e '.[audio-tts]'"
            ) from exc

        if seed is not None:
            try:
                import mlx.core as mx  # type: ignore[import-not-found]

                mx.random.seed(int(seed))
            except Exception:
                pass

        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
        model = load_model(str(self.model_dir))

        gen_kwargs: dict[str, Any] = {
            "text": text,
            "ref_audio": str(ref_audio),
            "ref_text": ref_text,
            "speed": float(speed),
        }
        if language:
            gen_kwargs["lang_code"] = language

        chunks: list[np.ndarray] = []
        sample_rate = 24000
        for result in model.generate(**gen_kwargs):
            audio = np.asarray(result.audio, dtype=np.float32)
            chunks.append(audio.reshape(-1))
            if hasattr(result, "sample_rate") and result.sample_rate:
                sample_rate = int(result.sample_rate)

        if not chunks:
            raise RuntimeError("Qwen3-TTS returned no audio frames.")
        merged = np.concatenate(chunks, axis=0)
        return write_wav_float32(output_wav, merged, sample_rate)


def _resolve_ref_audio_and_text(
    *,
    ref_audio: Optional[Path],
    ref_text: str,
    voice_id: Optional[str],
    emotion: Optional[str],
    language: str,
    library_root: Optional[Path],
) -> tuple[Path, str, str, Optional[str]]:
    if voice_id:
        profile, profile_dir = load_voice_profile(voice_id, library_root=library_root)
        emo = emotion or profile.default_emotion
        if emo not in profile.samples:
            available = ", ".join(sorted(profile.samples))
            raise ValueError(
                f"Emotion '{emo}' not found in voice '{voice_id}'. Available: {available}"
            )
        sample = profile.samples[emo]
        resolved_audio = (profile_dir / sample.audio).resolve()
        return (
            resolved_audio,
            ref_text or sample.ref_text,
            language or sample.language,
            emo,
        )
    if ref_audio is None:
        raise ValueError("Provide either voice_id or ref_audio.")
    if not ref_audio.is_file():
        raise FileNotFoundError(f"Reference audio not found: {ref_audio}")
    return ref_audio.resolve(), ref_text, language, emotion


def clone_voice_line(
    *,
    text: str,
    output_wav: Path,
    ref_audio: Optional[Path] = None,
    ref_text: str = "",
    voice_id: Optional[str] = None,
    emotion: Optional[str] = None,
    language: str = "zh",
    speed: float = 1.0,
    seed: Optional[int] = None,
    target_rms_db: Optional[float] = -18.0,
    engine: Optional[TTSEngine] = None,
    library_root: Optional[Path] = None,
) -> dict[str, Any]:
    """Synthesize a line preserving reference speaker timbre, cadence, and tone."""
    src_ref, eff_ref_text, eff_lang, eff_emotion = _resolve_ref_audio_and_text(
        ref_audio=ref_audio,
        ref_text=ref_text,
        voice_id=voice_id,
        emotion=emotion,
        language=language,
        library_root=library_root,
    )
    tts = engine or Qwen3MLXTTSEngine()
    output_wav.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="cf_voice_clone_") as td:
        if src_ref.suffix.lower() != ".wav":
            ref_wav = Path(td) / "ref_24k.wav"
            extract_audio_wav(src_ref, ref_wav, sample_rate=24000, channels=1)
        else:
            ref_wav = src_ref
        tts.synthesize(
            text,
            ref_wav,
            eff_ref_text,
            output_wav,
            language=eff_lang,
            speed=speed,
            seed=seed,
        )

    if target_rms_db is not None:
        samples, sr = read_wav_float32(output_wav)
        norm = match_rms_loudness(samples, target_rms_db)
        write_wav_float32(output_wav, norm, sr)

    dur = probe_audio_duration(output_wav)
    return {
        "output_wav": str(output_wav),
        "duration_sec": round(dur, 4),
        "ref_audio": str(src_ref),
        "voice_id": voice_id,
        "emotion": eff_emotion,
    }


def _match_channels(data: np.ndarray, target_channels: int) -> np.ndarray:
    if data.shape[1] == target_channels:
        return data
    if data.shape[1] == 1 and target_channels == 2:
        return np.repeat(data, 2, axis=1)
    if data.shape[1] >= 2 and target_channels == 1:
        return np.mean(data, axis=1, keepdims=True)
    return data[:, :target_channels]


def dub_video_clip(
    *,
    video_path: Path,
    output_mp4: Path,
    audio_wav: Optional[Path] = None,
    text: Optional[str] = None,
    ref_audio: Optional[Path] = None,
    ref_text: str = "",
    voice_id: Optional[str] = None,
    emotion: Optional[str] = None,
    language: str = "zh",
    keep_bg: bool = False,
    bg_gain_db: float = 0.0,
    vocal_gain_db: float = 0.0,
    offset_sec: float = 0.0,
    match_original_loudness: bool = True,
    engine: Optional[TTSEngine] = None,
    separator: Optional[Any] = None,
    library_root: Optional[Path] = None,
) -> dict[str, Any]:
    """Replace or overdub a video clip's audio track with optional background preservation."""
    if not video_path.is_file():
        raise FileNotFoundError(f"Video file not found: {video_path}")
    if audio_wav is None and not text:
        raise ValueError("Provide either audio_wav or text (with ref_audio/voice_id).")

    v_info = probe_media(video_path)
    video_dur = float(v_info.get("duration") or 0.0)

    with tempfile.TemporaryDirectory(prefix="cf_dub_") as td:
        td_path = Path(td)
        if audio_wav is None:
            dub_src = td_path / "dub_line.wav"
            clone_voice_line(
                text=str(text),
                output_wav=dub_src,
                ref_audio=ref_audio,
                ref_text=ref_text,
                voice_id=voice_id,
                emotion=emotion,
                language=language,
                target_rms_db=None,
                engine=engine,
                library_root=library_root,
            )
        else:
            if not audio_wav.is_file():
                raise FileNotFoundError(f"Dub audio not found: {audio_wav}")
            dub_src = audio_wav

        target_sr = 44100
        target_ch = 2
        orig_wav: Optional[Path] = None
        bg_wav: Optional[Path] = None
        target_rms_db: Optional[float] = None

        if v_info.get("has_audio"):
            orig_wav = td_path / "orig.wav"
            extract_audio_wav(video_path, orig_wav, sample_rate=target_sr, channels=target_ch)
            orig_samples, _ = read_wav_float32(orig_wav)
            if keep_bg:
                from h3studio.voice_swap import DemucsSeparator

                sep = separator or DemucsSeparator()
                voc_wav, bg_wav = sep.separate(orig_wav, td_path / "stems")
                if match_original_loudness:
                    voc_samples, _ = read_wav_float32(voc_wav)
                    target_rms_db = measure_rms_db(voc_samples)
            elif match_original_loudness:
                target_rms_db = measure_rms_db(orig_samples)

        dub_norm_wav = td_path / "dub_44k.wav"
        extract_audio_wav(dub_src, dub_norm_wav, sample_rate=target_sr, channels=target_ch)
        dub_samples, _ = read_wav_float32(dub_norm_wav)
        if target_rms_db is not None and target_rms_db > -60.0:
            dub_samples = match_rms_loudness(dub_samples, target_rms_db)
        if vocal_gain_db != 0.0:
            dub_samples = dub_samples * float(10.0 ** (vocal_gain_db / 20.0))

        total_len = max(1, int(round(max(video_dur, 0.1) * target_sr)))
        canvas = np.zeros((total_len, target_ch), dtype=np.float32)
        start_idx = max(0, int(round(offset_sec * target_sr)))
        if start_idx < total_len:
            usable = min(dub_samples.shape[0], total_len - start_idx)
            canvas[start_idx : start_idx + usable] = _match_channels(dub_samples[:usable], target_ch)

        dub_placed_wav = td_path / "dub_placed.wav"
        write_wav_float32(dub_placed_wav, canvas, target_sr)

        if keep_bg and bg_wav is not None and bg_wav.is_file():
            from h3studio.voice_swap import mix_vocals_and_background

            final_wav = td_path / "mixed.wav"
            mix_vocals_and_background(
                dub_placed_wav,
                bg_wav,
                final_wav,
                vocal_gain_db=0.0,
                bg_gain_db=bg_gain_db,
            )
        else:
            final_wav = dub_placed_wav

        mux_audio_lossless(video_path, final_wav, output_mp4)

    return {
        "input_video": str(video_path),
        "output_mp4": str(output_mp4),
        "keep_bg": keep_bg,
        "duration_sec": round(video_dur, 4),
    }
