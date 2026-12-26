#!/usr/bin/env python3
"""Rebuild native outdoor ambience and birdsong beneath converted speech and splice seamlessly."""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

SR = 44100


def _db_to_lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def _resolve_path(raw: str, base_dir: Path) -> Path:
    p = Path(raw).expanduser()
    return p.resolve() if p.is_absolute() or p.exists() else (base_dir / p).resolve()


def _fade_edges(x: np.ndarray, ms: float = 30.0) -> np.ndarray:
    y = x.copy()
    n = min(int(round(ms * SR / 1000.0)), len(y) // 2)
    if n > 0:
        ramp = 0.5 * (1.0 - np.cos(np.linspace(0, np.pi, n, dtype=np.float32)))[:, None]
        y[:n] *= ramp
        y[-n:] *= ramp[::-1]
    return y


def _build_air_bed(clips: list[np.ndarray], target_len: int, xfade_ms: float = 60.0) -> np.ndarray:
    xf = int(round(xfade_ms * SR / 1000.0))
    rng = np.random.default_rng(42)
    out: np.ndarray | None = None
    last_idx = -1
    t = np.linspace(0, np.pi / 2, xf, dtype=np.float32)[:, None]
    fade_out = np.cos(t)
    fade_in = np.sin(t)
    while out is None or len(out) < target_len:
        if len(clips) == 1:
            idx = 0
        else:
            choices = [i for i in range(len(clips)) if i != last_idx]
            idx = int(rng.choice(choices))
        last_idx = idx
        seg = clips[idx].copy()
        if rng.random() < 0.45:
            seg = seg[::-1].copy()
        if out is None:
            out = seg
        else:
            ov = min(xf, len(out), len(seg))
            if ov > 0:
                if ov == xf:
                    blended = out[-ov:] * fade_out + seg[:ov] * fade_in
                else:
                    lt = np.linspace(0, np.pi / 2, ov, dtype=np.float32)[:, None]
                    blended = out[-ov:] * np.cos(lt) + seg[:ov] * np.sin(lt)
                out = np.concatenate([out[:-ov], blended, seg[ov:]], axis=0)
            else:
                out = np.concatenate([out, seg], axis=0)
    return out[:target_len]


def _apply_pan(seg: np.ndarray, pan: float) -> np.ndarray:
    mid = seg.mean(axis=1)
    left_g = np.cos((pan + 1.0) * np.pi / 4.0) * np.sqrt(2.0)
    right_g = np.sin((pan + 1.0) * np.pi / 4.0) * np.sqrt(2.0)
    return np.stack([mid * left_g, mid * right_g], axis=1)


def _resample_to_44k_stereo(src: Path, dst: Path) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(src),
            "-vn",
            "-af",
            f"aresample={SR}:filter_size=64:phase_shift=10:cutoff=0.95,aformat=channel_layouts=stereo",
            "-c:a",
            "pcm_s16le",
            str(dst),
        ],
        check=True,
    )


def rebuild_outdoor_ambience(config_path: Path) -> dict[str, object]:
    cfg_file = config_path.resolve()
    cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
    base_dir = cfg_file.parent

    orig_video = _resolve_path(cfg["original_video"], base_dir)
    conv_vocals_src = _resolve_path(cfg["converted_vocals_wav"], base_dir)
    orig_vocals_src = _resolve_path(cfg["original_vocals_wav"], base_dir)
    output_audio_wav = _resolve_path(cfg["output_audio_wav"], base_dir)
    visual_master = _resolve_path(cfg["visual_master_video"], base_dir) if cfg.get("visual_master_video") else None
    output_video = _resolve_path(cfg["output_video"], base_dir) if cfg.get("output_video") else None

    mix_end_sec = float(cfg["mix_end_sec"])
    crossfade_sec = float(cfg.get("crossfade_sec", 0.03))
    target_air_db = float(cfg.get("target_air_db", -53.5))
    vocal_hp_hz = float(cfg.get("vocal_hp_hz", 110.0))
    mix_len = int(round(mix_end_sec * SR))
    tail_start_sec = max(0.0, mix_end_sec - crossfade_sec)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        orig_full_wav = tmp_dir / "orig_full.wav"
        conv_44k_wav = tmp_dir / "conv_44k.wav"
        orig_voc_44k_wav = tmp_dir / "orig_voc_44k.wav"
        tail_wav = tmp_dir / "tail.wav"
        front_mix_wav = tmp_dir / "front_mix.wav"

        _resample_to_44k_stereo(orig_video, orig_full_wav)
        _resample_to_44k_stereo(conv_vocals_src, conv_44k_wav)
        _resample_to_44k_stereo(orig_vocals_src, orig_voc_44k_wav)

        orig_full, _ = sf.read(orig_full_wav, dtype="float32")
        if orig_full.ndim == 1:
            orig_full = np.stack([orig_full, orig_full], axis=1)

        # 1. Continuous outdoor air bed from spotless pause slices
        air_specs = cfg.get("air_clips") or []
        if not air_specs:
            raise ValueError("audio_mix_plan 'air_clips' must contain at least one clean ambience slice.")
        air_clips: list[np.ndarray] = []
        for spec in air_specs:
            a = int(round(float(spec["start"]) * SR))
            b = int(round(float(spec["end"]) * SR))
            seg = orig_full[a:b] * _db_to_lin(float(spec.get("gain_db", 0.0)))
            if len(seg) < int(0.05 * SR):
                raise ValueError(f"Air clip too short: {spec}")
            air_clips.append(seg)

        air_bed = _build_air_bed(air_clips, mix_len, xfade_ms=60.0)
        cur_rms = float(np.sqrt(np.mean(air_bed ** 2)))
        air_bed *= _db_to_lin(target_air_db) / (cur_rms + 1e-12)

        for a_sec, b_sec in cfg.get("orig_pause_passthrough", []):
            ia = max(0, int(round(float(a_sec) * SR)))
            ib = min(mix_len, len(orig_full), int(round(float(b_sec) * SR)))
            if ib <= ia:
                continue
            w = np.ones(ib - ia, dtype=np.float32)
            fade = min(int(round(0.03 * SR)), len(w) // 3)
            if fade > 0:
                if float(a_sec) > 0:
                    w[:fade] = 0.5 * (1.0 - np.cos(np.linspace(0, np.pi, fade)))
                if ib < mix_len:
                    w[-fade:] = 0.5 * (1.0 + np.cos(np.linspace(0, np.pi, fade)))
            w = w[:, None]
            air_bed[ia:ib] = air_bed[ia:ib] * (1.0 - w) + orig_full[ia:ib] * w

        # 2. High-passed real SFX layer (e.g., original birdsong chirps)
        sfx_bank: dict[str, np.ndarray] = {}
        for spec in cfg.get("sfx_clips", []):
            a = int(round(float(spec["start"]) * SR))
            b = int(round(float(spec["end"]) * SR))
            seg = orig_full[a:b]
            hp_hz = float(spec.get("hp_hz", 2200.0))
            if hp_hz > 0:
                sos_sfx = butter(4, hp_hz, btype="highpass", fs=SR, output="sos")
                seg = sosfiltfilt(sos_sfx, seg, axis=0).astype(np.float32)
            sfx_bank[str(spec["name"])] = _fade_edges(seg, ms=30.0)

        sfx_layer = np.zeros((mix_len, 2), dtype=np.float32)
        for pl in cfg.get("sfx_placements", []):
            clip_name = str(pl["clip"])
            if clip_name not in sfx_bank:
                raise KeyError(f"Unknown SFX clip '{clip_name}' in sfx_placements.")
            seg = _apply_pan(sfx_bank[clip_name], float(pl.get("pan", 0.0))) * _db_to_lin(float(pl.get("gain_db", 0.0)))
            st = max(0, int(round(float(pl["at_sec"]) * SR)))
            ed = min(mix_len, st + len(seg))
            if ed > st:
                sfx_layer[st:ed] += seg[: ed - st]

        # 3. Converted vocals: gentle high-pass, RMS match to original, smooth mute in pure silent pauses
        conv_voc, _ = sf.read(conv_44k_wav, dtype="float32")
        orig_voc, _ = sf.read(orig_voc_44k_wav, dtype="float32")
        voc = np.zeros((mix_len, 2), dtype=np.float32)
        n_copy = min(len(conv_voc), mix_len)
        voc[:n_copy] = conv_voc[:n_copy]

        if vocal_hp_hz > 0:
            sos_voc = butter(2, vocal_hp_hz, btype="highpass", fs=SR, output="sos")
            voc = sosfiltfilt(sos_voc, voc, axis=0).astype(np.float32)

        orig_rms = float(np.sqrt(np.mean(orig_voc[:mix_len] ** 2)))
        voc_rms = float(np.sqrt(np.mean(voc ** 2)))
        voc *= orig_rms / (voc_rms + 1e-12)

        env = np.ones(mix_len, dtype=np.float32)
        ramp_n = int(round(0.03 * SR))
        for a_sec, b_sec in cfg.get("vocal_mute_pauses", []):
            ia = max(0, int(round(float(a_sec) * SR)))
            ib = min(mix_len, int(round(float(b_sec) * SR)))
            if ib <= ia:
                continue
            env[ia:ib] = 0.0
            if ia > 0:
                r0 = max(0, ia - ramp_n)
                env[r0:ia] = np.minimum(env[r0:ia], 0.5 * (1.0 + np.cos(np.linspace(0, np.pi, ia - r0))))
            if ib < mix_len:
                r1 = min(mix_len, ib + ramp_n)
                env[ib:r1] = np.minimum(env[ib:r1], 0.5 * (1.0 - np.cos(np.linspace(0, np.pi, r1 - ib))))
        voc *= env[:, None]

        front_mix = np.clip(voc + air_bed + sfx_layer, -0.98, 0.98)
        sf.write(front_mix_wav, front_mix, SR, subtype="PCM_16")

        output_audio_wav.parent.mkdir(parents=True, exist_ok=True)
        if tail_start_sec * SR < len(orig_full) - int(0.05 * SR):
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-ss",
                    f"{tail_start_sec:.6f}",
                    "-i",
                    str(orig_full_wav),
                    "-c:a",
                    "pcm_s16le",
                    str(tail_wav),
                ],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(front_mix_wav),
                    "-i",
                    str(tail_wav),
                    "-filter_complex",
                    f"[0:a][1:a]acrossfade=d={crossfade_sec:.6f}:c1=tri:c2=tri,aresample={SR}",
                    "-c:a",
                    "pcm_s16le",
                    str(output_audio_wav),
                ],
                check=True,
            )
        else:
            sf.write(output_audio_wav, front_mix, SR, subtype="PCM_16")

    if visual_master is not None and output_video is not None:
        output_video.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(visual_master),
                "-i",
                str(output_audio_wav),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                "-shortest",
                str(output_video),
            ],
            check=True,
        )

    out_info = sf.info(output_audio_wav)
    return {
        "output_audio_wav": str(output_audio_wav),
        "duration_s": round(out_info.duration, 4),
        "sample_rate": out_info.samplerate,
        "channels": out_info.channels,
        "output_video": str(output_video) if output_video and output_video.is_file() else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Rebuild outdoor ambience/SFX beneath converted vocals.")
    parser.add_argument("--config", type=Path, required=True, help="Path to audio_mix_plan.json")
    args = parser.parse_args()
    res = rebuild_outdoor_ambience(args.config)
    print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
