"""4-stage fidelity video voice replacement: stem split, speaker clustering, STS conversion, lossless mux."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Optional, Protocol

import numpy as np
from pydantic import BaseModel, Field

from h3studio.audio_studio import (
    match_rms_loudness,
    measure_rms_db,
    read_wav_float32,
    resolve_models_root,
    write_wav_float32,
)
from h3studio.media import extract_audio_wav, mux_audio_lossless, probe_audio_duration

_SEGMENT_PAIR_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$")


class SpeechSegment(BaseModel):
    """Single detected or explicit speech interval assigned to a speaker cluster."""

    start_sec: float = Field(..., ge=0.0)
    end_sec: float = Field(..., gt=0.0)
    speaker_id: str = "speaker_0"


class SpeakerClusterInfo(BaseModel):
    """Summary metadata and optional audition WAV for one discovered speaker."""

    speaker_id: str
    total_sec: float
    segment_count: int
    preview_wav: Optional[str] = None
    segments: list[SpeechSegment] = Field(default_factory=list)


class SpeakerInspectionReport(BaseModel):
    """Output artifact of inspect-speakers (saved as speakers.json)."""

    input_path: str
    duration_sec: float
    vocals_wav: str
    no_vocals_wav: Optional[str] = None
    speakers: list[SpeakerClusterInfo] = Field(default_factory=list)


class VoiceSwapReport(BaseModel):
    """Execution summary returned by swap_video_voice."""

    input_video: str
    output_video: str
    target_voice: str
    selected_speaker: str
    replaced_segments: list[SpeechSegment] = Field(default_factory=list)
    duration_sec: float
    work_dir: Optional[str] = None


class VocalSeparator(Protocol):
    """Separates mixed audio WAV into (vocals_wav, no_vocals_wav)."""

    def separate(self, audio_wav: Path, out_dir: Path) -> tuple[Path, Optional[Path]]:
        ...


class SpeakerEmbedder(Protocol):
    """Encodes a speech segment into an L2-normalized speaker embedding vector."""

    def embed(self, samples: np.ndarray, sample_rate: int) -> np.ndarray:
        ...


class VoiceConverter(Protocol):
    """Converts source speech timbre to target voice while preserving timing and prosody."""

    def convert(
        self,
        source_wav: Path,
        target_voice_wav: Path,
        output_wav: Path,
        *,
        pitch_shift: str | int = "auto",
        steps: int = 25,
        cfg_rate: float = 0.7,
    ) -> Path:
        ...


class PassThroughSeparator:
    """No-op separator when input audio is already dry speech."""

    def separate(self, audio_wav: Path, out_dir: Path) -> tuple[Path, Optional[Path]]:
        return audio_wav, None


class DemucsSeparator:
    """Runs Demucs (htdemucs --two-stems=vocals) keeping cached weights inside models/demucs."""

    def __init__(self, models_root: Optional[Path] = None, model_name: str = "htdemucs") -> None:
        self.models_root = (models_root or resolve_models_root()).resolve()
        self.model_name = model_name

    def separate(self, audio_wav: Path, out_dir: Path) -> tuple[Path, Optional[Path]]:
        torch_home = self.models_root / "demucs"
        torch_home.mkdir(parents=True, exist_ok=True)
        out_dir.mkdir(parents=True, exist_ok=True)

        env = os.environ.copy()
        env["TORCH_HOME"] = str(torch_home)
        cmd = [
            sys.executable,
            "-m",
            "demucs",
            "--two-stems=vocals",
            "-n",
            self.model_name,
            "-o",
            str(out_dir),
            str(audio_wav),
        ]
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, env=env, check=False)
        except OSError as exc:
            raise RuntimeError(f"Failed to invoke demucs: {exc}") from exc

        if res.returncode != 0:
            if "No module named demucs" in res.stderr:
                raise RuntimeError(
                    "demucs is required for vocal/background stem separation. "
                    "Install it with: uv pip install -e '.[audio-vc]'"
                )
            raise RuntimeError(f"demucs separation failed:\n{res.stderr}")

        stem_dir = out_dir / self.model_name / audio_wav.stem
        vocals = stem_dir / "vocals.wav"
        no_vocals = stem_dir / "no_vocals.wav"
        if not vocals.is_file():
            raise RuntimeError(f"Demucs did not produce expected vocals stem at {vocals}")
        return vocals, (no_vocals if no_vocals.is_file() else None)


class SeedVCConverter:
    """Zero-shot speech-to-speech voice converter backed by local Seed-VC in models/seed-vc."""

    def __init__(self, models_root: Optional[Path] = None) -> None:
        env_dir = os.environ.get("SEED_VC_DIR", "").strip()
        if env_dir:
            self.seed_vc_dir = Path(env_dir).expanduser().resolve()
        else:
            self.seed_vc_dir = (models_root or resolve_models_root()).resolve() / "seed-vc"

    def _detect_device(self) -> str:
        try:
            import torch  # type: ignore[import-not-found]

            if torch.backends.mps.is_available():
                return "mps"
            if torch.cuda.is_available():
                return "cuda"
        except Exception:
            pass
        return "cpu"

    def convert(
        self,
        source_wav: Path,
        target_voice_wav: Path,
        output_wav: Path,
        *,
        pitch_shift: str | int = "auto",
        steps: int = 25,
        cfg_rate: float = 0.7,
    ) -> Path:
        infer_script = self.seed_vc_dir / "inference.py"
        if not infer_script.is_file():
            raise RuntimeError(
                f"Local Seed-VC installation not found at {self.seed_vc_dir}. "
                "Clone Seed-VC into models/seed-vc/ (or set SEED_VC_DIR) and install optional deps: "
                "uv pip install -e '.[audio-vc]'"
            )

        output_wav.parent.mkdir(parents=True, exist_ok=True)
        semi_shift = "0" if pitch_shift == "auto" else str(int(pitch_shift))
        auto_f0 = "True" if pitch_shift == "auto" else "False"
        with tempfile.TemporaryDirectory(prefix="cf_seedvc_") as td:
            cmd = [
                sys.executable,
                str(infer_script),
                "--source",
                str(source_wav),
                "--target",
                str(target_voice_wav),
                "--output",
                td,
                "--diffusion-steps",
                str(int(steps)),
                "--inference-cfg-rate",
                str(float(cfg_rate)),
                "--semi-tone-shift",
                semi_shift,
                "--auto-f0-adjust",
                auto_f0,
                "--f0-condition",
                "True",
            ]
            env = os.environ.copy()
            env["HF_HOME"] = str(self.seed_vc_dir / "checkpoints")
            env["TORCH_HOME"] = str(self.seed_vc_dir / "checkpoints")
            env["PYTORCH_ENABLE_MPS_FALLBACK"] = "1"
            res = subprocess.run(cmd, capture_output=True, text=True, env=env, cwd=str(self.seed_vc_dir))
            if res.returncode != 0:
                raise RuntimeError(
                    f"Seed-VC conversion failed (device={self._detect_device()}):\n{res.stderr}"
                )
            wavs = sorted(Path(td).glob("*.wav"), key=lambda p: p.stat().st_mtime, reverse=True)
            if not wavs:
                raise RuntimeError("Seed-VC finished without writing an output WAV file.")
            output_wav.write_bytes(wavs[0].read_bytes())
        return output_wav


def parse_time_segments(spec: str) -> list[tuple[float, float]]:
    """Parse comma-separated time intervals like '0.5-3.2, 5.8-8.4'."""
    parts = [p.strip() for p in spec.split(",") if p.strip()]
    if not parts:
        raise ValueError("segments specification is empty.")
    intervals: list[tuple[float, float]] = []
    for part in parts:
        match = _SEGMENT_PAIR_RE.match(part)
        if not match:
            raise ValueError(f"Invalid segment '{part}'. Expected format 'start-end' in seconds.")
        start = float(match.group(1))
        end = float(match.group(2))
        if end <= start:
            raise ValueError(f"Segment end ({end}) must be greater than start ({start}).")
        intervals.append((start, end))
    intervals.sort(key=lambda pair: pair[0])
    return intervals


def detect_speech_segments(
    wav_path: Path,
    *,
    frame_ms: float = 30.0,
    threshold_db: float = -36.0,
    min_speech_sec: float = 0.30,
    min_silence_sec: float = 0.25,
    pad_sec: float = 0.06,
) -> list[tuple[float, float]]:
    """Detect active speech intervals in a WAV using deterministic RMS energy VAD."""
    samples, sr = read_wav_float32(wav_path)
    if samples.shape[0] == 0:
        return []
    mono = np.mean(samples, axis=1)
    total_dur = mono.shape[0] / float(sr)

    frame_len = max(1, int(round(sr * frame_ms / 1000.0)))
    n_frames = max(1, mono.shape[0] // frame_len)
    trimmed = mono[: n_frames * frame_len].reshape(n_frames, frame_len)
    rms = np.sqrt(np.mean(np.square(trimmed), axis=1))
    thresh_lin = float(10.0 ** (threshold_db / 20.0))
    active = rms >= thresh_lin

    raw_intervals: list[tuple[float, float]] = []
    in_seg = False
    seg_start = 0.0
    for idx, is_on in enumerate(active):
        t = (idx * frame_len) / float(sr)
        if is_on and not in_seg:
            seg_start = t
            in_seg = True
        elif not is_on and in_seg:
            raw_intervals.append((seg_start, t))
            in_seg = False
    if in_seg:
        raw_intervals.append((seg_start, total_dur))

    merged: list[tuple[float, float]] = []
    for st, et in raw_intervals:
        if merged and (st - merged[-1][1]) < min_silence_sec:
            merged[-1] = (merged[-1][0], et)
        else:
            merged.append((st, et))

    filtered: list[tuple[float, float]] = []
    for st, et in merged:
        if (et - st) >= min_speech_sec:
            p_st = max(0.0, st - pad_sec)
            p_et = min(total_dur, et + pad_sec)
            if filtered and p_st <= filtered[-1][1]:
                filtered[-1] = (filtered[-1][0], max(filtered[-1][1], p_et))
            else:
                filtered.append((round(p_st, 4), round(p_et, 4)))
    return filtered


class SpectralSpeakerEmbedder:
    """Fast, offline pure-NumPy speaker fingerprint (log-band profile + pitch stats + spectral shape)."""

    def __init__(self, n_bands: int = 24) -> None:
        self.n_bands = n_bands

    def embed(self, samples: np.ndarray, sample_rate: int) -> np.ndarray:
        arr = np.asarray(samples, dtype=np.float32)
        if arr.ndim == 2:
            mono = np.mean(arr, axis=1)
        else:
            mono = arr.reshape(-1)
        if mono.size == 0:
            return np.zeros(self.n_bands + 6, dtype=np.float32)

        rms = float(np.sqrt(np.mean(np.square(mono))))
        if rms > 1e-6:
            mono = mono / rms

        win_len = min(2048, max(256, 1 << int(np.floor(np.log2(max(256, mono.size))))))
        hop = max(128, win_len // 2)
        window = np.hanning(win_len).astype(np.float32)
        freqs = np.fft.rfftfreq(win_len, d=1.0 / float(sample_rate))

        if mono.size < win_len:
            padded = np.pad(mono, (0, win_len - mono.size))
            frames = padded[np.newaxis, :]
        else:
            starts = range(0, mono.size - win_len + 1, hop)
            frames = np.stack([mono[s : s + win_len] for s in starts], axis=0)

        spec = np.abs(np.fft.rfft(frames * window, axis=1)) + 1e-8
        power = np.square(spec)
        mean_spec = np.mean(spec, axis=0)
        mean_power = np.mean(power, axis=0)

        # 24 log-spaced frequency bands between 60 Hz and min(7600 Hz, Nyquist)
        f_hi = min(7600.0, sample_rate * 0.48)
        edges = np.geomspace(60.0, max(120.0, f_hi), self.n_bands + 1)
        bands = np.zeros(self.n_bands, dtype=np.float32)
        for b in range(self.n_bands):
            mask = (freqs >= edges[b]) & (freqs < edges[b + 1])
            if np.any(mask):
                bands[b] = float(np.log(np.mean(mean_power[mask]) + 1e-8))
        bands = bands - np.mean(bands)
        band_std = float(np.std(bands))
        if band_std > 1e-6:
            bands = bands / band_std

        # Autocorrelation pitch estimate (65 Hz - 520 Hz)
        lag_min = max(1, int(sample_rate / 520.0))
        lag_max = min(win_len // 2, int(sample_rate / 65.0))
        f0_vals: list[float] = []
        for row in frames[:: max(1, len(frames) // 24)]:
            centered = row - np.mean(row)
            ac = np.correlate(centered, centered, mode="full")[win_len - 1 :]
            if ac[0] <= 1e-6 or lag_max <= lag_min:
                continue
            search = ac[lag_min:lag_max]
            peak_idx = int(np.argmax(search))
            if search[peak_idx] > 0.25 * ac[0]:
                f0_vals.append(float(sample_rate) / float(lag_min + peak_idx))

        if f0_vals:
            f0_med = float(np.median(f0_vals))
            f0_iqr = float(np.percentile(f0_vals, 75) - np.percentile(f0_vals, 25))
        else:
            f0_med = 0.0
            f0_iqr = 0.0

        spec_sum = float(np.sum(mean_spec)) + 1e-8
        centroid = float(np.sum(freqs * mean_spec) / spec_sum) / 4000.0
        cumsum = np.cumsum(mean_spec)
        roll_idx = int(np.searchsorted(cumsum, 0.85 * cumsum[-1]))
        rolloff = float(freqs[min(roll_idx, freqs.size - 1)]) / 8000.0
        flatness = float(np.exp(np.mean(np.log(mean_spec))) / (np.mean(mean_spec) + 1e-8))
        zcr = float(np.mean(np.abs(np.diff(np.signbit(mono).astype(np.float32)))))

        vec = np.concatenate(
            [
                bands * 0.6,
                np.array(
                    [
                        (f0_med / 200.0) * 1.4,
                        (f0_iqr / 100.0) * 0.5,
                        centroid * 0.8,
                        rolloff * 0.8,
                        flatness * 0.5,
                        zcr * 0.6,
                    ],
                    dtype=np.float32,
                ),
            ]
        )
        norm = float(np.linalg.norm(vec))
        if norm > 1e-8:
            vec = vec / norm
        return vec.astype(np.float32)


def _cosine_distance(a: np.ndarray, b: np.ndarray) -> float:
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-8:
        return 1.0
    sim = float(np.dot(a, b) / denom)
    return max(0.0, min(2.0, 1.0 - sim))


def cluster_speakers(
    wav_path: Path,
    segments: list[tuple[float, float]],
    *,
    embedder: Optional[SpeakerEmbedder] = None,
    num_speakers: Optional[int] = None,
    distance_threshold: float = 0.25,
    export_previews_dir: Optional[Path] = None,
) -> list[SpeakerClusterInfo]:
    """Group speech segments into speaker clusters ordered by earliest appearance."""
    if not segments:
        return []
    emb_model = embedder or SpectralSpeakerEmbedder()
    samples, sr = read_wav_float32(wav_path)

    embeddings: list[np.ndarray] = []
    for st, et in segments:
        s0 = max(0, int(round(st * sr)))
        s1 = min(samples.shape[0], int(round(et * sr)))
        embeddings.append(emb_model.embed(samples[s0:s1], sr))

    clusters: list[list[int]] = [[i] for i in range(len(segments))]

    while len(clusters) > 1:
        if num_speakers is not None and len(clusters) <= max(1, int(num_speakers)):
            break
        best_dist = float("inf")
        best_pair = (0, 1)
        for i in range(len(clusters)):
            for j in range(i + 1, len(clusters)):
                dists = [
                    _cosine_distance(embeddings[a], embeddings[b])
                    for a in clusters[i]
                    for b in clusters[j]
                ]
                avg_d = float(sum(dists) / len(dists))
                if avg_d < best_dist:
                    best_dist = avg_d
                    best_pair = (i, j)
        if num_speakers is None and best_dist > distance_threshold:
            break
        i, j = best_pair
        clusters[i].extend(clusters[j])
        del clusters[j]

    # Sort clusters by earliest start time so speaker_0 always speaks first
    clusters.sort(key=lambda idxs: min(segments[k][0] for k in idxs))

    if export_previews_dir is not None:
        export_previews_dir.mkdir(parents=True, exist_ok=True)

    result: list[SpeakerClusterInfo] = []
    gap = np.zeros((int(0.15 * sr), samples.shape[1]), dtype=np.float32)
    for c_idx, idxs in enumerate(clusters):
        spk_id = f"speaker_{c_idx}"
        idxs_sorted = sorted(idxs, key=lambda k: segments[k][0])
        spk_segs = [
            SpeechSegment(start_sec=segments[k][0], end_sec=segments[k][1], speaker_id=spk_id)
            for k in idxs_sorted
        ]
        total_sec = sum(s.end_sec - s.start_sec for s in spk_segs)
        preview_str: Optional[str] = None
        if export_previews_dir is not None:
            chunks: list[np.ndarray] = []
            for seg in spk_segs:
                s0 = max(0, int(round(seg.start_sec * sr)))
                s1 = min(samples.shape[0], int(round(seg.end_sec * sr)))
                if s1 > s0:
                    chunks.append(samples[s0:s1])
                    chunks.append(gap)
            if chunks:
                preview_path = export_previews_dir / f"{spk_id}.wav"
                write_wav_float32(preview_path, np.concatenate(chunks, axis=0), sr)
                preview_str = str(preview_path)
        result.append(
            SpeakerClusterInfo(
                speaker_id=spk_id,
                total_sec=round(total_sec, 4),
                segment_count=len(spk_segs),
                preview_wav=preview_str,
                segments=spk_segs,
            )
        )
    return result


def match_speaker_by_sample(
    clusters: list[SpeakerClusterInfo],
    vocals_wav: Path,
    source_sample_wav: Path,
    *,
    embedder: Optional[SpeakerEmbedder] = None,
) -> tuple[str, dict[str, float]]:
    """Return (best_speaker_id, cosine_similarity_by_speaker) matching source_sample_wav."""
    if not clusters:
        raise ValueError("Cannot match speaker against empty cluster list.")
    emb_model = embedder or SpectralSpeakerEmbedder()
    voc_samples, voc_sr = read_wav_float32(vocals_wav)

    with tempfile.TemporaryDirectory(prefix="cf_spk_match_") as td:
        if source_sample_wav.suffix.lower() != ".wav":
            sample_wav = Path(td) / "sample.wav"
            extract_audio_wav(source_sample_wav, sample_wav, sample_rate=voc_sr, channels=1)
        else:
            sample_wav = source_sample_wav
        q_samples, q_sr = read_wav_float32(sample_wav)
        q_emb = emb_model.embed(q_samples, q_sr)

    scores: dict[str, float] = {}
    for cluster in clusters:
        vecs: list[np.ndarray] = []
        for seg in cluster.segments:
            s0 = max(0, int(round(seg.start_sec * voc_sr)))
            s1 = min(voc_samples.shape[0], int(round(seg.end_sec * voc_sr)))
            if s1 > s0:
                vecs.append(emb_model.embed(voc_samples[s0:s1], voc_sr))
        centroid = np.mean(np.stack(vecs, axis=0), axis=0) if vecs else np.zeros_like(q_emb)
        scores[cluster.speaker_id] = round(1.0 - _cosine_distance(q_emb, centroid), 4)

    best_spk = max(scores, key=lambda sid: scores[sid])
    return best_spk, scores


def stitch_converted_segments(
    orig_vocals_wav: Path,
    converted_items: list[tuple[float, float, Path]],
    output_wav: Path,
    *,
    fade_ms: float = 30.0,
    match_loudness: bool = True,
) -> Path:
    """Splice converted WAV segments back into orig_vocals_wav with sample-exact length and Hann crossfade."""
    orig_samples, sr = read_wav_float32(orig_vocals_wav)
    n_total, n_ch = orig_samples.shape
    out_buf = orig_samples.copy()

    with tempfile.TemporaryDirectory(prefix="cf_stitch_") as td:
        td_path = Path(td)
        for idx, (st, et, conv_wav) in enumerate(converted_items):
            s0 = max(0, min(n_total, int(round(st * sr))))
            s1 = max(s0, min(n_total, int(round(et * sr))))
            seg_len = s1 - s0
            if seg_len <= 0:
                continue

            conv_data, conv_sr = read_wav_float32(conv_wav)
            if conv_sr != sr or conv_data.shape[1] != n_ch:
                norm_wav = td_path / f"seg_{idx:03d}.wav"
                extract_audio_wav(conv_wav, norm_wav, sample_rate=sr, channels=n_ch)
                conv_data, _ = read_wav_float32(norm_wav)

            if conv_data.shape[0] > seg_len:
                seg = conv_data[:seg_len]
            elif conv_data.shape[0] < seg_len:
                pad = np.zeros((seg_len - conv_data.shape[0], n_ch), dtype=np.float32)
                seg = np.concatenate([conv_data, pad], axis=0)
            else:
                seg = conv_data

            orig_seg = orig_samples[s0:s1]
            if match_loudness:
                orig_rms = measure_rms_db(orig_seg)
                if orig_rms > -60.0:
                    seg = match_rms_loudness(seg, orig_rms)

            fade_len = min(int(round(sr * fade_ms / 1000.0)), seg_len // 4)
            if fade_len > 1:
                window = np.hanning(2 * fade_len).astype(np.float32)
                fade_in = window[:fade_len, np.newaxis]
                fade_out = window[fade_len:, np.newaxis]
                blended = seg.copy()
                blended[:fade_len] = orig_seg[:fade_len] * (1.0 - fade_in) + seg[:fade_len] * fade_in
                blended[-fade_len:] = orig_seg[-fade_len:] * (1.0 - fade_out) + seg[-fade_len:] * fade_out
                out_buf[s0:s1] = blended
            else:
                out_buf[s0:s1] = seg

    return write_wav_float32(output_wav, out_buf, sr)


def mix_vocals_and_background(
    vocals_wav: Path,
    no_vocals_wav: Optional[Path],
    output_wav: Path,
    *,
    vocal_gain_db: float = 0.0,
    bg_gain_db: float = 0.0,
) -> Path:
    """Sample-accurate remix of vocals and accompaniment stems with soft peak protection."""
    voc, sr = read_wav_float32(vocals_wav)
    voc = voc * float(10.0 ** (vocal_gain_db / 20.0))

    if no_vocals_wav is None or not no_vocals_wav.is_file():
        return write_wav_float32(output_wav, voc, sr)

    bg, bg_sr = read_wav_float32(no_vocals_wav)
    if bg_sr != sr or bg.shape[1] != voc.shape[1]:
        with tempfile.TemporaryDirectory(prefix="cf_mix_") as td:
            bg_norm = Path(td) / "bg.wav"
            extract_audio_wav(no_vocals_wav, bg_norm, sample_rate=sr, channels=voc.shape[1])
            bg, _ = read_wav_float32(bg_norm)
    bg = bg * float(10.0 ** (bg_gain_db / 20.0))

    length = max(voc.shape[0], bg.shape[0])
    mixed = np.zeros((length, voc.shape[1]), dtype=np.float32)
    mixed[: voc.shape[0]] += voc
    mixed[: bg.shape[0]] += bg

    peak = float(np.max(np.abs(mixed))) if mixed.size else 0.0
    if peak > 0.99:
        mixed = np.tanh(mixed / 0.99) * 0.99
    return write_wav_float32(output_wav, mixed, sr)


def inspect_video_speakers(
    input_path: Path,
    output_dir: Path,
    *,
    separate_vocals: bool = True,
    num_speakers: Optional[int] = None,
    distance_threshold: float = 0.25,
    separator: Optional[VocalSeparator] = None,
    embedder: Optional[SpeakerEmbedder] = None,
) -> SpeakerInspectionReport:
    """Separate vocals, detect speech turns, cluster speakers, and write speakers.json + previews."""
    if not input_path.is_file():
        raise FileNotFoundError(f"Input media not found: {input_path}")
    output_dir.mkdir(parents=True, exist_ok=True)
    raw_wav = output_dir / "source_audio.wav"
    extract_audio_wav(input_path, raw_wav, sample_rate=44100, channels=2)
    duration = probe_audio_duration(raw_wav)

    sep = separator or (DemucsSeparator() if separate_vocals else PassThroughSeparator())
    vocals_wav, no_vocals_wav = sep.separate(raw_wav, output_dir / "stems")

    segments = detect_speech_segments(vocals_wav)
    clusters = cluster_speakers(
        vocals_wav,
        segments,
        embedder=embedder,
        num_speakers=num_speakers,
        distance_threshold=distance_threshold,
        export_previews_dir=output_dir / "previews",
    )

    report = SpeakerInspectionReport(
        input_path=str(input_path),
        duration_sec=round(duration, 4),
        vocals_wav=str(vocals_wav),
        no_vocals_wav=str(no_vocals_wav) if no_vocals_wav else None,
        speakers=clusters,
    )
    (output_dir / "speakers.json").write_text(
        json.dumps(report.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return report


def swap_video_voice(
    input_video: Path,
    target_voice: Path,
    output_video: Path,
    *,
    speaker: str = "all",
    match_source: Optional[Path] = None,
    segments_spec: Optional[str] = None,
    speakers_json: Optional[Path] = None,
    separate_vocals: bool = True,
    num_speakers: Optional[int] = None,
    pitch_shift: str | int = "auto",
    steps: int = 25,
    cfg_rate: float = 0.7,
    fade_ms: float = 30.0,
    vocal_gain_db: float = 0.0,
    bg_gain_db: float = 0.0,
    work_dir: Optional[Path] = None,
    separator: Optional[VocalSeparator] = None,
    embedder: Optional[SpeakerEmbedder] = None,
    converter: Optional[VoiceConverter] = None,
) -> VoiceSwapReport:
    """Replace one speaker's (or all speakers') voice in a video while preserving timing, tone, and SFX."""
    if not input_video.is_file():
        raise FileNotFoundError(f"Input video not found: {input_video}")
    if not target_voice.is_file():
        raise FileNotFoundError(f"Target voice reference not found: {target_voice}")

    conv = converter or SeedVCConverter()

    def _run(wdir: Path) -> VoiceSwapReport:
        wdir.mkdir(parents=True, exist_ok=True)
        if speakers_json is not None and speakers_json.is_file():
            insp = SpeakerInspectionReport.model_validate(
                json.loads(speakers_json.read_text(encoding="utf-8"))
            )
            vocals_wav = Path(insp.vocals_wav)
            no_vocals_wav = Path(insp.no_vocals_wav) if insp.no_vocals_wav else None
            clusters = insp.speakers
            duration = insp.duration_sec
        else:
            insp = inspect_video_speakers(
                input_video,
                wdir / "inspect",
                separate_vocals=separate_vocals,
                num_speakers=num_speakers,
                separator=separator,
                embedder=embedder,
            )
            vocals_wav = Path(insp.vocals_wav)
            no_vocals_wav = Path(insp.no_vocals_wav) if insp.no_vocals_wav else None
            clusters = insp.speakers
            duration = insp.duration_sec

        # Normalize target voice to WAV if a video/mp3 was supplied
        if target_voice.suffix.lower() != ".wav":
            target_wav = wdir / "target_voice.wav"
            extract_audio_wav(target_voice, target_wav, sample_rate=44100, channels=1)
        else:
            target_wav = target_voice

        chosen_label: str
        selected_segs: list[SpeechSegment]
        if segments_spec:
            intervals = parse_time_segments(segments_spec)
            selected_segs = [
                SpeechSegment(start_sec=s, end_sec=e, speaker_id="manual") for s, e in intervals
            ]
            chosen_label = "manual"
        elif match_source is not None:
            best_id, _scores = match_speaker_by_sample(
                clusters, vocals_wav, match_source, embedder=embedder
            )
            chosen_label = best_id
            cluster = next(c for c in clusters if c.speaker_id == best_id)
            selected_segs = cluster.segments
        elif speaker == "all":
            chosen_label = "all"
            if clusters:
                selected_segs = [seg for c in clusters for seg in c.segments]
                selected_segs.sort(key=lambda s: s.start_sec)
            else:
                selected_segs = [SpeechSegment(start_sec=0.0, end_sec=duration, speaker_id="all")]
        else:
            matches = [c for c in clusters if c.speaker_id == speaker]
            if not matches:
                avail = ", ".join(c.speaker_id for c in clusters) or "(none)"
                raise ValueError(f"Speaker '{speaker}' not found. Available: {avail}")
            chosen_label = speaker
            selected_segs = matches[0].segments

        voc_samples, sr = read_wav_float32(vocals_wav)
        seg_dir = wdir / "converted"
        seg_dir.mkdir(parents=True, exist_ok=True)
        converted_items: list[tuple[float, float, Path]] = []

        for idx, seg in enumerate(selected_segs):
            s0 = max(0, int(round(seg.start_sec * sr)))
            s1 = min(voc_samples.shape[0], int(round(seg.end_sec * sr)))
            if s1 <= s0:
                continue
            src_seg_wav = seg_dir / f"src_{idx:03d}.wav"
            out_seg_wav = seg_dir / f"conv_{idx:03d}.wav"
            write_wav_float32(src_seg_wav, voc_samples[s0:s1], sr)
            conv.convert(
                src_seg_wav,
                target_wav,
                out_seg_wav,
                pitch_shift=pitch_shift,
                steps=steps,
                cfg_rate=cfg_rate,
            )
            converted_items.append((seg.start_sec, seg.end_sec, out_seg_wav))

        stitched_vocals = wdir / "vocals_swapped.wav"
        stitch_converted_segments(
            vocals_wav,
            converted_items,
            stitched_vocals,
            fade_ms=fade_ms,
            match_loudness=True,
        )
        mixed_wav = wdir / "mixed_final.wav"
        mix_vocals_and_background(
            stitched_vocals,
            no_vocals_wav,
            mixed_wav,
            vocal_gain_db=vocal_gain_db,
            bg_gain_db=bg_gain_db,
        )
        mux_audio_lossless(input_video, mixed_wav, output_video)

        return VoiceSwapReport(
            input_video=str(input_video),
            output_video=str(output_video),
            target_voice=str(target_voice),
            selected_speaker=chosen_label,
            replaced_segments=selected_segs,
            duration_sec=round(duration, 4),
            work_dir=str(wdir) if work_dir is not None else None,
        )

    if work_dir is not None:
        return _run(work_dir.resolve())
    with tempfile.TemporaryDirectory(prefix="cf_voice_swap_") as td:
        return _run(Path(td))
