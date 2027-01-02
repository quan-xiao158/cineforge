#!/usr/bin/env python3
"""Stage 0 audio preprocessing for 《雪山别离》 16:9 MV.

1. Parse Suno official word-level alignment JSON and shift by -23.710s to match
   `03_雪山别离_精剪档位2_紧凑快进版_3m44s_14LUFS.wav` (224.290s).
2. Run Demucs htdemucs (--two-stems=vocals) into gitignored `flow_outputs/xueshan_bieli/stems/`.
3. Slice a 5.0s Verse 1 PoC vocal stem (`poc_5s_verse1_vocals.wav`, 48kHz mono pcm_s16le).
4. Compute RMS / Peak dBFS stats and save `stories/xueshan_bieli/mv_lyrics_timing.json`.
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

REPO_ROOT = Path(__file__).resolve().parents[3]
STORY_DIR = REPO_ROOT / "stories" / "xueshan_bieli"
MASTER_WAV = (
    REPO_ROOT
    / "inbox"
    / "雪山别离"
    / "03_雪山别离_精剪档位2_紧凑快进版_3m44s_14LUFS.wav"
)
SUNO_ALIGN_PATH = Path(
    "/Users/quanxingxiao/.gemini/antigravity/brain/"
    "9a090356-0574-48f0-85ab-dccaa15b3c9d/.system_generated/steps/41/output.txt"
)
STEMS_OUT_DIR = REPO_ROOT / "flow_outputs" / "xueshan_bieli" / "stems"
TIMING_OUT_PATH = STORY_DIR / "mv_lyrics_timing.json"

MASTER_OFFSET_SEC = 23.710
EXPECTED_DURATION_SEC = 224.290

DISPLAY_LINE_OVERRIDES: dict[int, str] = {
    1: "经幡在雪风里停住了声",
    9: "Khangri la o",
    12: "Lungta la o",
    25: "Khangri la o",
    26: "Khangri la o",
    29: "Lungta la o",
}

SECTIONS_SPEC: list[tuple[str, str, int | None, int | None, float, float, str]] = [
    ("sec_01_intro", "Intro", None, None, 0.000, 6.695, "寒风、单声铜钵、孤寂藏骨笛前奏"),
    ("sec_02_verse1", "Verse 1", 1, 4, 6.695, 31.731, "近麦气声主歌，稀疏伴奏，交代经幡、铜铃、雪阶与松林"),
    ("sec_03_prechorus1", "Pre-Chorus 1", 5, 8, 31.731, 59.544, "情绪递进，戏腔滑音，末句后鼓声骤停 3.13s 留白蓄力"),
    ("sec_04_chorus1", "Chorus 1", 9, 14, 59.544, 83.838, "爆发高亢藏族长调，战鼓齐鸣，宽阔山谷混响"),
    ("sec_05_interlude", "Instrumental Interlude", None, None, 83.838, 112.380, "悲怆藏骨笛独奏与深沉大鼓间奏（日转夜蒙太奇高光段）"),
    ("sec_06_verse2", "Verse 2", 15, 18, 112.380, 137.547, "半拍内敛叙事主歌：酥油灯、冷茶、旧围巾搭鞍头、雪线云层"),
    ("sec_07_prechorus2", "Pre-Chorus 2", 19, 22, 137.547, 165.047, "守望张力递进，末句后 3.11s 骤静悬停"),
    ("sec_08_bridge", "Bridge", 23, 25, 165.047, 184.966, "空灵清唱与铜钵共振：春溪融雪、未说出口的爱、Khangri la o 引爆"),
    ("sec_09_final_chorus", "Final Chorus", 26, 31, 184.966, 210.300, "全曲情绪巅峰，全编战鼓与骨笛齐鸣，预埋 4s 冷开场 Hook 源片段"),
    ("sec_10_outro", "Outro", 32, 33, 210.300, 224.290, "褪尽伴奏耳语收束：没留住今生 / 6.60s 风雪留白 / 我就等来世"),
]


def _parse_suno_lines(align_path: Path) -> list[dict[str, Any]]:
    raw = json.loads(align_path.read_text(encoding="utf-8"))
    words = raw.get("words") or []
    if not words:
        raise RuntimeError(f"No word-level alignment entries found in {align_path}")

    lines: list[dict[str, Any]] = []
    cur: list[dict[str, Any]] = []
    for w in words:
        text = w.get("word", "")
        ws = round(float(w["start_s"]) - MASTER_OFFSET_SEC, 3)
        we = round(float(w["end_s"]) - MASTER_OFFSET_SEC, 3)
        ok = bool(w.get("success", True))
        parts = text.split("\n")
        for idx, part in enumerate(parts):
            token = part.strip()
            if token:
                cur.append({"token": token, "start_sec": ws, "end_sec": we, "success": ok})
            if idx < len(parts) - 1 and cur:
                lines.append(_build_line(len(lines) + 1, cur))
                cur = []
    if cur:
        lines.append(_build_line(len(lines) + 1, cur))
    return lines


def _build_line(idx: int, tokens: list[dict[str, Any]]) -> dict[str, Any]:
    raw_text = "".join(t["token"] for t in tokens)
    display_text = DISPLAY_LINE_OVERRIDES.get(idx, raw_text)
    start_s = round(max(0.0, tokens[0]["start_sec"]), 3)
    end_s = round(min(EXPECTED_DURATION_SEC, tokens[-1]["end_sec"]), 3)
    return {
        "line_id": f"L{idx:02d}",
        "index": idx,
        "text": display_text,
        "raw_aligned_text": raw_text,
        "start_sec": start_s,
        "end_sec": end_s,
        "duration_sec": round(end_s - start_s, 3),
        "all_words_aligned": all(t["success"] for t in tokens),
    }


def _audio_stats(wav_path: Path) -> dict[str, Any]:
    data, sr = sf.read(str(wav_path), dtype="float32", always_2d=True)
    peak = float(np.max(np.abs(data)))
    rms = float(np.sqrt(np.mean(np.square(data))))
    peak_dbfs = round(20.0 * math.log10(peak), 2) if peak > 1e-12 else -120.0
    rms_dbfs = round(20.0 * math.log10(rms), 2) if rms > 1e-12 else -120.0
    dur = round(data.shape[0] / float(sr), 3)
    return {
        "path": str(wav_path.relative_to(REPO_ROOT)),
        "sample_rate": int(sr),
        "channels": int(data.shape[1]),
        "duration_sec": dur,
        "peak_dbfs": peak_dbfs,
        "rms_dbfs": rms_dbfs,
    }


def _run_demucs() -> tuple[Path, Path]:
    STEMS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    stem_subdir = STEMS_OUT_DIR / "htdemucs" / MASTER_WAV.stem
    vocals_path = stem_subdir / "vocals.wav"
    no_vocals_path = stem_subdir / "no_vocals.wav"

    if vocals_path.exists() and no_vocals_path.exists():
        print(f"[stage0] Reusing existing Demucs stems in {stem_subdir}")
        return vocals_path, no_vocals_path

    for device in ("mps", "cpu"):
        cmd = [
            sys.executable,
            "-m",
            "demucs.separate",
            "-n",
            "htdemucs",
            "--two-stems=vocals",
            "-d",
            device,
            "-o",
            str(STEMS_OUT_DIR),
            str(MASTER_WAV),
        ]
        print(f"[stage0] Running Demucs on device={device}...")
        res = subprocess.run(cmd, check=False)
        if res.returncode == 0 and vocals_path.exists() and no_vocals_path.exists():
            return vocals_path, no_vocals_path
        print(f"[stage0] Demucs device={device} failed (rc={res.returncode}), checking fallback...")

    raise RuntimeError("Demucs vocal separation failed on both mps and cpu.")


def _slice_poc_vocal(vocals_path: Path) -> Path:
    poc_path = STEMS_OUT_DIR / "poc_5s_verse1_vocals.wav"
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        "6.500",
        "-t",
        "5.000",
        "-i",
        str(vocals_path),
        "-ac",
        "1",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        str(poc_path),
    ]
    subprocess.run(cmd, check=True)
    return poc_path


def _copy_flat_stems(vocals_src: Path, no_vocals_src: Path) -> tuple[Path, Path]:
    vocals_flat = STEMS_OUT_DIR / "vocals.wav"
    no_vocals_flat = STEMS_OUT_DIR / "no_vocals.wav"
    vocals_flat.write_bytes(vocals_src.read_bytes())
    no_vocals_flat.write_bytes(no_vocals_src.read_bytes())
    return vocals_flat, no_vocals_flat


def main() -> None:
    if not MASTER_WAV.exists():
        raise FileNotFoundError(f"Master WAV missing: {MASTER_WAV}")
    if not SUNO_ALIGN_PATH.exists():
        raise FileNotFoundError(f"Suno alignment JSON missing: {SUNO_ALIGN_PATH}")

    master_stats = _audio_stats(MASTER_WAV)
    lines = _parse_suno_lines(SUNO_ALIGN_PATH)
    if len(lines) != 33:
        raise RuntimeError(f"Expected 33 aligned lyric lines, got {len(lines)}")

    vocals_src, no_vocals_src = _run_demucs()
    vocals_flat, no_vocals_flat = _copy_flat_stems(vocals_src, no_vocals_src)
    poc_path = _slice_poc_vocal(vocals_flat)

    vocals_stats = _audio_stats(vocals_flat)
    no_vocals_stats = _audio_stats(no_vocals_flat)
    poc_stats = _audio_stats(poc_path)

    dur_diff = abs(vocals_stats["duration_sec"] - master_stats["duration_sec"])
    if dur_diff > 0.2:
        raise RuntimeError(
            f"Vocals stem duration drift too large: {vocals_stats['duration_sec']}s vs {master_stats['duration_sec']}s"
        )

    sections: list[dict[str, Any]] = []
    for sec_id, name, l_start, l_end, s_sec, e_sec, desc in SECTIONS_SPEC:
        sec_lines = (
            [ln["line_id"] for ln in lines if l_start <= ln["index"] <= l_end]
            if l_start is not None and l_end is not None
            else []
        )
        sections.append(
            {
                "section_id": sec_id,
                "name": name,
                "start_sec": s_sec,
                "end_sec": e_sec,
                "duration_sec": round(e_sec - s_sec, 3),
                "line_ids": sec_lines,
                "description": desc,
            }
        )

    payload: dict[str, Any] = {
        "title": "雪山别离",
        "suno_clip_id": "df4f61dd-372a-4560-8453-46db80945e65",
        "master_audio": str(MASTER_WAV.relative_to(REPO_ROOT)),
        "master_offset_from_raw_sec": MASTER_OFFSET_SEC,
        "duration_sec": master_stats["duration_sec"],
        "bpm": 72.5,
        "key": "G minor",
        "loudness_lufs": -14.00,
        "cold_open_hook_window": {
            "source_section": "sec_09_final_chorus",
            "start_sec": 184.966,
            "end_sec": 188.966,
            "duration_sec": 4.000,
            "note": "Zero-cost FFmpeg slice from Final Chorus Khangri la o high-note peak + 180° ridge orbit.",
        },
        "stage0_stems": {
            "master": master_stats,
            "vocals": vocals_stats,
            "no_vocals": no_vocals_stats,
            "poc_5s_verse1_vocals": poc_stats,
        },
        "sections": sections,
        "lines": lines,
    }

    STORY_DIR.mkdir(parents=True, exist_ok=True)
    TIMING_OUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"[stage0] Saved timing JSON: {TIMING_OUT_PATH}")
    print(f"[stage0] Master: {master_stats}")
    print(f"[stage0] Vocals: {vocals_stats}")
    print(f"[stage0] NoVocals: {no_vocals_stats}")
    print(f"[stage0] PoC 5s: {poc_stats}")


if __name__ == "__main__":
    main()
