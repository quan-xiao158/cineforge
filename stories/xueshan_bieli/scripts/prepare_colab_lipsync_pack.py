#!/usr/bin/env python3
"""Prepare Colab InfiniteTalk lip-sync batch pack for 《雪山别离》 (20 slices).

Slices `flow_outputs/xueshan_bieli/stems/vocals.wav` into 48kHz mono pcm_s16le
audio chunks inside `.gitignore`d `stories/xueshan_bieli/.build/colab_lipsync_pack/audio_chunks/`
and writes `stories/xueshan_bieli/colab_lipsync_manifest.json`.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
STORY_DIR = REPO_ROOT / "stories" / "xueshan_bieli"
VOCALS_WAV = REPO_ROOT / "flow_outputs" / "xueshan_bieli" / "stems" / "vocals.wav"
ASSETS_DIR = STORY_DIR / ".build" / "assets"
PACK_DIR = STORY_DIR / ".build" / "colab_lipsync_pack"
CHUNKS_DIR = PACK_DIR / "audio_chunks"
RENDERS_DIR = PACK_DIR / "renders"
MANIFEST_OUT = STORY_DIR / "colab_lipsync_manifest.json"

COMMON_PROMPT_SUFFIX = (
    "authentic live-action full-frame photograph, natural highland light, "
    "realistic subtle head movement and natural breathing, crisp lip-sync, "
    "crinkled rust-crimson Tibetan stand-collar shirt with turquoise bead frog buttons, "
    "large barrel red-coral bead necklace, heavy charcoal-black coarse wool chuba robe lined with thick white shearling lambskin half-draped diagonally across shoulder, "
    "low loose jet-black hair bun with fine wispy strands, tiny silver star stud earring."
)

SLICE_SPECS: list[tuple[str, str, float, float, str, str]] = [
    ("M03", "kf_yangjin_pass_mcu.png", 6.695, 11.663, "L01 经幡在雪风里停住了声", "Gentle soulful singing at a snowy mountain pass with prayer flags fluttering softly behind, soft intimate breathy vocal delivery, calm wistful eyes"),
    ("M05", "kf_yangjin_pass_close.png", 16.476, 19.851, "骨笛气口（闭口轻呼吸）", "Quiet emotional stillness after receiving a brass bell, lips gently closed resting naturally, subtle breathing mist and gentle eye lift toward the right"),
    ("M09", "kf_yangjin_pass_3q.png", 31.731, 34.400, "L05前 没留住脚印我就等你", "3/4 angle emotional ballad singing beside frosted mani stones, rising vocal tension with delicate brow movement, crisp natural articulation"),
    ("M11", "kf_yangjin_pass_mcu.png", 38.374, 41.300, "L06前 没留住灯火我就等你", "Passionate yet restrained Tibetan folk ballad singing at snow pass, light snowflakes drifting past hair and shoulders, clear expressive lip-sync"),
    ("M13", "kf_yangjin_pass_3q.png", 45.005, 48.000, "L07前 没留住誓言我就等你", "Snowflakes resting on dark braids and lambskin collar, building emotional intensity while singing smoothly, subtle determined gaze"),
    ("M15", "kf_yangjin_pass_close.png", 51.648, 56.411, "L08 没留住今生我就等来世", "Intimate close-up delivering the emotional promise with quiet glistening eyes and firm tender diction, closing lips softly at the end"),
    ("M18", "kf_yangjin_glacier_low.png", 62.370, 66.143, "L10 山风啊替我带走半句牵挂", "Soaring powerful Tibetan folk chorus singing from a granite ledge overlooking a blue frozen glacier river, head slightly raised in crisp mountain wind"),
    ("M19", "kf_yangjin_glacier_tear.png", 66.143, 70.067, "L11 冰河啊冻住眼角滚烫的泪", "Heartfelt soaring vocal delivery in close-up with one clear natural tear glistening at the outer corner of her right eye against cool blue glacier light"),
    ("M22", "kf_yangjin_glacier_low.png", 75.583, 78.902, "L13 雪山不语却记住所有离别", "Steady resolute high-register singing against towering snow peaks, calm dignified expression with subtle wind moving braids"),
    ("M23", "kf_yangjin_glacier_low.png", 78.902, 83.838, "L14 若有来生再踏过万丈雪峰", "Powerful emotional chorus finale holding the final note cleanly and relaxing lips naturally at phrase end, clear mountain daylight"),
    ("M29", "kf_yangjin_hut_warm.png", 112.380, 117.580, "L15 酥油灯在夜里明灭几回", "Intimate soft narrative night singing inside a stone Tibetan cabin lit by a single flickering amber brass butter lamp in foreground"),
    ("M33", "kf_yangjin_dawn_mcu.png", 130.727, 136.304, "L18 抬眼看雪线之上云层游走", "Gentle morning outdoor singing beside weathered corral fence and scarf-draped saddle, softly raising eyes toward high clouds over snowline peaks"),
    ("M35", "kf_yangjin_hut_warm.png", 137.547, 142.334, "L19 等不到归人我就等灯芯燃完", "Restrained yearning singing in warm low amber candlelight inside the stone cabin, delicate eye warmth focused toward the dwindling lamp flame"),
    ("M37", "kf_yangjin_bell_chest.png", 148.861, 155.429, "L21 等不到相见我就把铜铃握暖", "Deeply tender singing while holding the hammered brass horse bell cupped firmly against her chest collar in crisp dawn sunlight, soft mist from breath"),
    ("M41", "kf_yangjin_spring_breeze.png", 171.068, 179.622, "L24 所有未说出口的爱都在风里", "Ethereal a cappella singing beside a sunlit melting turquoise spring stream, spring breeze gently moving fine dark braids and crimson sleeves"),
    ("M44a", "kf_yangjin_pass_hero.png", 195.049, 200.500, "L29 Lungta la o", "Climactic soaring melismatic Tibetan vocal cry beneath whipping prayer flags and soaring snow peaks, radiant expressive performance"),
    ("M44b", "kf_yangjin_pass_hero.png", 200.500, 204.000, "L30 雪山不语却记住所有离别", "Peak emotional singing in heroic low-angle frame before snow peaks and flapping prayer flags, tear trace glistening gently on cheek"),
    ("M44c", "kf_yangjin_pass_hero.png", 204.000, 210.300, "L31 若有来生再踏过万丈雪峰", "Grand soaring final chorus climax delivering the last phrase passionately, closing lips smoothly into resolute calm against wind and snow"),
    ("M45a", "kf_yangjin_pass_close.png", 210.300, 213.800, "L32 没留住今生", "Bare whisper-soft close-up singing with delicate trembling emotion as wind settles and fine snow drifts quietly past prayer flags"),
    ("M45c", "kf_yangjin_pass_close.png", 218.200, 224.290, "L33 我就等来世（尾奏收束）", "Final tender whisper singing with a faint serene peaceful smile, softly closing lips and gazing calmly toward distant snowy horizons"),
]


def _slice_audio(src: Path, dst: Path, start_s: float, end_s: float) -> float:
    dur = round(end_s - start_s, 3)
    dst.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        f"{start_s:.3f}",
        "-t",
        f"{dur:.3f}",
        "-i",
        str(src),
        "-ac",
        "1",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        str(dst),
    ]
    subprocess.run(cmd, check=True)
    return dur


def main() -> None:
    if not VOCALS_WAV.is_file():
        raise FileNotFoundError(f"Separated vocals WAV not found: {VOCALS_WAV}")

    RENDERS_DIR.mkdir(parents=True, exist_ok=True)
    shots: list[dict[str, Any]] = []
    total_dur = 0.0
    for idx, (shot_id, img_name, start_s, end_s, lyrics, perf_prompt) in enumerate(SLICE_SPECS, start=1):
        audio_dst = CHUNKS_DIR / f"{shot_id}.wav"
        dur = _slice_audio(VOCALS_WAV, audio_dst, start_s, end_s)
        total_dur += dur
        shots.append(
            {
                "shot_id": shot_id,
                "lyrics": lyrics,
                "image_path": str((ASSETS_DIR / img_name).relative_to(REPO_ROOT)),
                "audio_path": str(audio_dst.relative_to(REPO_ROOT)),
                "output_render_path": str((RENDERS_DIR / f"{shot_id}.mp4").relative_to(REPO_ROOT)),
                "master_start_sec": start_s,
                "master_end_sec": end_s,
                "duration_sec": dur,
                "seed": 202700 + idx,
                "infinitetalk_prompt": f"{perf_prompt}, {COMMON_PROMPT_SUFFIX}",
            }
        )

    manifest: dict[str, Any] = {
        "story_id": "xueshan_bieli",
        "batch_id": "xueshan_bieli_track_a_v1",
        "master_audio_path": "inbox/雪山别离/03_雪山别离_精剪档位2_紧凑快进版_3m44s_14LUFS.wav",
        "vocals_stem_path": "flow_outputs/xueshan_bieli/stems/vocals.wav",
        "defaults": {
            "mode": "single",
            "resolution": "720p",
            "quant": "fp8",
            "turbo": True,
            "fps": 25,
            "audio_scale": 1.0,
            "audio_cfg_scale": 1.0,
        },
        "total_shots": len(shots),
        "total_lipsync_sec": round(total_dur, 3),
        "silent_bridge_window": {
            "shot_id": "M45b",
            "master_start_sec": 213.800,
            "master_end_sec": 218.200,
            "duration_sec": 4.400,
            "note": "Closed-lip brass-bell touch transition between M45a and M45c (Flow B-roll or optical still move).",
        },
        "shots": shots,
    }
    MANIFEST_OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[lipsync_pack] Sliced {len(shots)} audio chunks ({total_dur:.2f}s) -> {CHUNKS_DIR}")
    print(f"[lipsync_pack] Wrote manifest -> {MANIFEST_OUT}")


if __name__ == "__main__":
    main()
