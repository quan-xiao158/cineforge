#!/usr/bin/env python3
"""Build frame-accurate FFmpeg director's cut for Gugugaga Postgrad (stories/gugugaga_postgrad).

Edits applied per director instructions:
1. Cold-Open Hook at 00:00:
   - shot_02 second half ("咕咕嘎嘎一定要考上研究生！", auto-detected quiet breath pause)
   - + shot_10 sped up by 1.25x (hugging Northeastern University admission notice with happy tears)
   - 0.30s dip-to-black flashback into main story shot_01.
2. shot_05 (exam hall): uses local Qwen3-TTS dub ('我咕咕嘎嘎的，这题怎么这么难呀', assets/audio/dubs/shot_05_dubbed.mp4) when present, loudness-matched to the rest of the film; otherwise muted cleanly.
3. shot_06 (mouse click -> 376 score screen): last 2.00 seconds trimmed off.
4. shot_09 (lifting admission notice from desk): sped up by 1.5x (pitch-preserving atempo=1.5).
5. shot_10 (hugging admission notice finale): sped up by 1.25x (pitch-preserving atempo=1.25) + 0.65s warm tail fade-out.
6. Closing Black-Screen Line-by-Line Dedication Epilogue (Style A):
   - Smooth line-by-line upward float + alpha fade-in on warm cinema black (#050506) over 11.50s, then freezes steadily
     on the final golden dedication screen until TARGET_TOTAL_DURATION_SEC (105.72s, matching original BGM2's ~1:45 chorus climax end).
7. Full-Video Burned-In Subtitles + SRT export:
   - Burns waveform-synced transparent PNG subtitles onto gugugaga_postgrad_director_cut.mp4 (and all BGM mixes) plus .srt.
8. Optional BGM Mix (--bgm path or auto-discovered in assets/audio/bgm / Desktop素材):
   - Mixes 《一路生花》 steadily from first audible note with a smooth 1.80s tail fade-out.
"""

from __future__ import annotations

import argparse
import json
import struct
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFilter, ImageFont

STORY_DIR = Path(__file__).resolve().parent
RENDERS_DIR = STORY_DIR / "renders"
BGM_DIR = STORY_DIR / "assets" / "audio" / "bgm"
DUBS_DIR = STORY_DIR / "assets" / "audio" / "dubs"
SHOT_05_DUBBED_MP4 = DUBS_DIR / "shot_05_dubbed.mp4"
FINAL_DIR = STORY_DIR / "final"
DESKTOP_ASSET_DIR = Path("/Users/quanxingxiao/Desktop/素材/咕嘎考研")

OUT_HOOK_ONLY = FINAL_DIR / "gugugaga_postgrad_opening_hook.mp4"
OUT_EPILOGUE_ONLY = FINAL_DIR / "gugugaga_postgrad_epilogue_card.mp4"
OUT_MAIN_ONLY = FINAL_DIR / "gugugaga_postgrad_director_main_only.mp4"
OUT_FULL_CUT = FINAL_DIR / "gugugaga_postgrad_director_cut.mp4"
OUT_FULL_CUT_BGM = FINAL_DIR / "gugugaga_postgrad_director_cut_bgm.mp4"
OUT_SRT = FINAL_DIR / "gugugaga_postgrad_director_cut.srt"

WIDTH = 768
HEIGHT = 1344
FPS = 24
SAMPLE_RATE = 48000

SONGTI_PATH = Path("/System/Library/Fonts/Supplemental/Songti.ttc")
HIRAGINO_PATH = Path("/System/Library/Fonts/Hiragino Sans GB.ttc")
SUB_FONT_SIZE = 38
SUB_BAND_HEIGHT = 150
SUB_BAND_Y = HEIGHT - 300  # sits cleanly at y≈1080..1120 (safe above mobile bottom UI & below faces/props)

# Waveform-synced subtitles in each shot's POST-TRIM, POST-SPEED local timeline: (start_sec, end_sec, text)
SHOT_SUBTITLES: dict[int, list[tuple[float, float, str]]] = {
    2: [
        (0.08, 1.32, "早上六点啦"),
        (1.68, 2.74, "从今天起"),
        (2.98, 5.70, "咕咕嘎嘎一定要考上研究生！"),
    ],
    3: [
        (0.10, 1.94, "咕咕嘎嘎不怕累"),
        (2.38, 5.54, "咕咕嘎嘎一定要考上研究生！"),
    ],
    5: [
        (1.18, 2.64, "我咕咕嘎嘎的"),
        (2.76, 4.26, "这题怎么这么难呀"),
    ],
    7: [
        (2.06, 3.50, "三百七十六分"),
        (3.88, 6.26, "咕咕嘎嘎肯定能上岸啦！"),
    ],
    8: [
        (1.46, 2.20, "小咕嘎"),
        (2.46, 4.50, "你的研究生录取通知书到啦！"),
    ],
    10: [
        (0.08, 2.16, "原来天黑路远的时候"),
        (2.42, 3.76, "每一盏熬过的灯"),
        (4.04, 5.64, "真的都会有回响呀"),
    ],
}

# Style A dedication lines: (text, start_sec, y_pos, is_header, is_gold_climax)
# Fades in line-by-line across the opening ~11.2s of the epilogue, then freezes/holds steady on the full dedication
# screen until the original BGM's ~1:45 chorus climax naturally concludes (107.60s original BGM2 - 1.88s trim = 105.72s).
TARGET_TOTAL_DURATION_SEC = 105.72
EPILOGUE_ANIM_SEC = 11.50
EPILOGUE_LINES: list[tuple[str, float, int, bool, bool]] = [
    ("致刚刚合上笔盖、走出考场的你：", 0.60, 390, True, False),
    ("清晨六点的微光记得你，", 2.40, 505, False, False),
    ("写空的一整筒笔芯记得你，", 4.20, 575, False, False),
    ("寒冷冬夜里没熄灭的台灯也记得你。", 6.00, 645, False, False),
    ("辛苦啦，坚持到终场铃响本身就是胜利。", 8.10, 765, False, False),
    ("愿你许过的愿望，在明年盛夏一路生花。", 10.20, 860, False, True),
]


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    if SONGTI_PATH.is_file():
        try:
            return ImageFont.truetype(str(SONGTI_PATH), size=size, index=1 if bold else 6)
        except Exception:
            return ImageFont.truetype(str(SONGTI_PATH), size=size, index=0)
    return ImageFont.truetype(str(HIRAGINO_PATH), size=size, index=2 if bold else 0)


def _load_subtitle_font(size: int = SUB_FONT_SIZE) -> ImageFont.FreeTypeFont:
    if HIRAGINO_PATH.is_file():
        return ImageFont.truetype(str(HIRAGINO_PATH), size=size, index=2)  # Hiragino Sans GB W6
    return _load_font(size, bold=True)


def render_subtitle_png(text: str, out_path: Path, font: ImageFont.FreeTypeFont) -> None:
    """Render a crisp 9:16 cinema subtitle line onto a WIDTH x SUB_BAND_HEIGHT transparent RGBA PNG."""
    size = (WIDTH, SUB_BAND_HEIGHT)
    text_layer = Image.new("RGBA", size, (0, 0, 0, 0))
    shadow_layer = Image.new("RGBA", size, (0, 0, 0, 0))

    draw_tmp = ImageDraw.Draw(text_layer)
    bbox = draw_tmp.textbbox((0, 0), text, font=font, stroke_width=3)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = (WIDTH - tw) // 2 - bbox[0]
    y = (SUB_BAND_HEIGHT - th) // 2 - bbox[1]

    sd = ImageDraw.Draw(shadow_layer)
    sd.text((x + 2, y + 3), text, font=font, fill=(0, 0, 0, 190), stroke_width=4, stroke_fill=(0, 0, 0, 190))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=3.2))

    td = ImageDraw.Draw(text_layer)
    td.text((x, y), text, font=font, fill=(255, 252, 242, 255), stroke_width=3, stroke_fill=(20, 15, 12, 245))

    Image.alpha_composite(shadow_layer, text_layer).save(out_path, format="PNG")


def burn_subtitles_in_place(video_mp4: Path, cues: list[tuple[float, float, str]]) -> None:
    """Overlay crisp transparent subtitle PNGs onto video_mp4 in-place while copying audio losslessly."""
    if not cues:
        return
    font = _load_subtitle_font()
    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        cmd = ["ffmpeg", "-y", "-i", str(video_mp4)]
        filter_parts: list[str] = []
        prev_label = "0:v"
        for idx, (st, et, text) in enumerate(cues):
            png_p = td_path / f"sub_{idx:03d}.png"
            render_subtitle_png(text, png_p, font)
            cmd.extend(["-i", str(png_p)])
            inp_idx = idx + 1
            out_label = f"sv{idx}"
            filter_parts.append(
                f"[{prev_label}][{inp_idx}:v]overlay=0:{SUB_BAND_Y}:enable='between(t,{st:.3f},{et:.3f})'[{out_label}]"
            )
            prev_label = out_label

        tmp_out = td_path / "subbed.mp4"
        cmd.extend(
            [
                "-filter_complex",
                ";".join(filter_parts),
                "-map",
                f"[{prev_label}]",
                "-map",
                "0:a",
                "-c:v",
                "libx264",
                "-crf",
                "16",
                "-preset",
                "slow",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "copy",
                str(tmp_out),
            ]
        )
        subprocess.run(cmd, check=True, capture_output=True)
        tmp_out.replace(video_mp4)


def _fmt_srt_ts(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    hh = ms_total // 3_600_000
    mm = (ms_total % 3_600_000) // 60_000
    ss = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{hh:02d}:{mm:02d}:{ss:02d},{ms:03d}"


def write_srt_file(out_srt: Path, cues: list[tuple[float, float, str]]) -> None:
    blocks = [
        f"{idx}\n{_fmt_srt_ts(st)} --> {_fmt_srt_ts(et)}\n{text}\n"
        for idx, (st, et, text) in enumerate(cues, start=1)
    ]
    out_srt.write_text("\n".join(blocks), encoding="utf-8")


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    return float(json.loads(out)["format"]["duration"])


def find_shot02_clause_start(shot02_mp4: Path, search_min: float = 2.4, search_max: float = 3.3) -> float:
    """Locate the quiet pause right before '咕咕嘎嘎一定要考上研究生！' in shot_02.mp4."""
    with tempfile.TemporaryDirectory() as td:
        wav_p = Path(td) / "s02.wav"
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(shot02_mp4), "-ac", "1", "-ar", "16000", str(wav_p)],
            check=True,
            capture_output=True,
        )
        with wave.open(str(wav_p), "rb") as wf:
            n = wf.getnframes()
            samples = struct.unpack(f"<{n}h", wf.readframes(n))

    bin_size = 400  # 25ms at 16kHz
    best_t = 2.958
    best_rms = 10**9
    for idx in range(int(search_min * 16000), min(n - bin_size, int(search_max * 16000)), bin_size):
        chunk = samples[idx : idx + bin_size]
        rms = (sum(x * x for x in chunk) / len(chunk)) ** 0.5
        if rms < best_rms:
            best_rms = rms
            best_t = idx / 16000.0

    return round(round(best_t * FPS) / float(FPS), 4)


def render_epilogue_card_mp4(out_mp4: Path, duration_sec: float) -> None:
    """Render 9:16 theatrical black-screen line-by-line fade-in epilogue that freezes on the final dedication text."""
    anim_dur = min(duration_sec, EPILOGUE_ANIM_SEC)
    anim_frames = max(1, round(anim_dur * FPS))
    hold_dur = round(max(0.0, duration_sec - anim_frames / float(FPS)), 4)

    font_header = _load_font(30, bold=False)
    font_body = _load_font(32, bold=False)
    font_climax = _load_font(35, bold=True)

    with tempfile.TemporaryDirectory() as td:
        frames_dir = Path(td) / "frames"
        frames_dir.mkdir(parents=True, exist_ok=True)

        for f_idx in range(anim_frames):
            t = f_idx / float(FPS)
            base = Image.new("RGBA", (WIDTH, HEIGHT), (5, 5, 6, 255))

            # Subtle warm golden divider rule fading in with header
            if t > 0.65:
                rule_alpha = int(85 * min(1.0, (t - 0.65) / 0.85))
                rule_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
                rdraw = ImageDraw.Draw(rule_layer)
                rdraw.line([(160, 456), (WIDTH - 160, 456)], fill=(235, 198, 135, rule_alpha), width=1)
                base = Image.alpha_composite(base, rule_layer)

            for text, start_t, y_target, is_header, is_gold in EPILOGUE_LINES:
                if t < start_t:
                    continue
                prog = min(1.0, (t - start_t) / 0.90)
                # Smooth cubic ease-out for alpha and gentle 10px upward float
                eased = 1.0 - (1.0 - prog) ** 3
                alpha = int(round(255 * eased))
                if alpha <= 0:
                    continue
                y_cur = int(round(y_target + (1.0 - eased) * 10.0))

                font = font_climax if is_gold else (font_header if is_header else font_body)
                if is_gold:
                    color = (248, 206, 130, alpha)
                elif is_header:
                    color = (218, 208, 194, int(alpha * 0.92))
                else:
                    color = (246, 241, 232, alpha)

                txt_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
                tdraw = ImageDraw.Draw(txt_layer)
                bbox = tdraw.textbbox((0, 0), text, font=font)
                tw = bbox[2] - bbox[0]
                x_cur = (WIDTH - tw) // 2

                if is_gold:
                    glow_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
                    gdraw = ImageDraw.Draw(glow_layer)
                    gdraw.text((x_cur, y_cur), text, font=font, fill=(245, 180, 80, int(alpha * 0.42)))
                    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=5.0))
                    base = Image.alpha_composite(base, glow_layer)

                tdraw.text((x_cur, y_cur), text, font=font, fill=color)
                base = Image.alpha_composite(base, txt_layer)

            base.convert("RGB").save(frames_dir / f"f_{f_idx:04d}.png", format="PNG")

        vf_chain = f"tpad=stop_mode=clone:stop_duration={hold_dur:.4f},format=yuv420p" if hold_dur > 0 else "format=yuv420p"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-framerate",
                str(FPS),
                "-i",
                str(frames_dir / "f_%04d.png"),
                "-f",
                "lavfi",
                "-t",
                f"{duration_sec:.3f}",
                "-i",
                f"anullsrc=channel_layout=stereo:sample_rate={SAMPLE_RATE}",
                "-vf",
                vf_chain,
                "-c:v",
                "libx264",
                "-crf",
                "16",
                "-preset",
                "slow",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-t",
                f"{duration_sec:.3f}",
                str(out_mp4),
            ],
            check=True,
            capture_output=True,
        )


def discover_bgm_file(explicit_bgm: Optional[Path] = None) -> Optional[Path]:
    if explicit_bgm is not None:
        if not explicit_bgm.is_file():
            raise FileNotFoundError(f"Explicit BGM file not found: {explicit_bgm}")
        return explicit_bgm

    audio_exts = {".mp3", ".m4a", ".wav", ".flac", ".aac", ".ogg"}
    for search_dir in (BGM_DIR, DESKTOP_ASSET_DIR):
        if not search_dir.is_dir():
            continue
        candidates = sorted(
            p for p in search_dir.rglob("*") if p.is_file() and p.suffix.lower() in audio_exts
        )
        for p in candidates:
            if "一路生花" in p.name or "shenghua" in p.name.lower() or "bgm" in p.name.lower():
                return p
        if search_dir == BGM_DIR and candidates:
            return candidates[0]
    return None


def find_bgm_audible_start(bgm_file: Path, min_rms: int = 800, max_scan_sec: float = 25.0) -> float:
    """Find the exact 20ms onset where leading silence ends and real audio starts (3 consecutive 20ms bins >= min_rms)."""
    with tempfile.TemporaryDirectory() as td:
        wav_p = Path(td) / "bgm_scan.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-t",
                str(max_scan_sec),
                "-i",
                str(bgm_file),
                "-ac",
                "1",
                "-ar",
                "16000",
                str(wav_p),
            ],
            check=True,
            capture_output=True,
        )
        with wave.open(str(wav_p), "rb") as wf:
            raw = wf.readframes(int(16000 * max_scan_sec))
            samples = struct.unpack(f"<{len(raw) // 2}h", raw)

    bin_samples = 320  # 20ms step at 16kHz
    bins = [
        (sum(x * x for x in samples[i : i + bin_samples]) / bin_samples) ** 0.5
        for i in range(0, len(samples) - bin_samples, bin_samples)
    ]
    for b_idx in range(len(bins) - 3):
        if bins[b_idx] >= min_rms and bins[b_idx + 1] >= min_rms and bins[b_idx + 2] >= min_rms:
            return round(max(0.0, b_idx * 0.02 - 0.02), 3)
    return 0.0


def mix_bgm_steady(
    master_nobgm: Path,
    bgm_file: Path,
    out_bgm_mp4: Path,
    epilogue_start_sec: float,
    total_dur_sec: float,
    bgm_offset_sec: Optional[float] = None,
) -> float:
    """Mix 《一路生花》 smoothly at steady natural volume from first audible note (0.04s anti-click onset, 1.80s tail fade-out)."""
    fade_out_dur = 1.80
    fade_out_st = round(max(0.0, total_dur_sec - fade_out_dur), 3)
    eff_offset = find_bgm_audible_start(bgm_file) if bgm_offset_sec is None else bgm_offset_sec

    af_complex = (
        f"[0:a]aresample={SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo[va_main];"
        f"[1:a]atrim=start={eff_offset},asetpts=PTS-STARTPTS,"
        f"aloop=loop=-1:size=2e+09,atrim=0:{total_dur_sec:.3f},asetpts=PTS-STARTPTS,"
        f"aresample={SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,"
        f"volume=0.35,"
        f"afade=t=in:st=0:d=0.04,afade=t=out:st={fade_out_st}:d={fade_out_dur:.2f}[bgm_steady];"
        f"[va_main][bgm_steady]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(master_nobgm),
            "-i",
            str(bgm_file),
            "-filter_complex",
            af_complex,
            "-map",
            "0:v",
            "-map",
            "[aout]",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(out_bgm_mp4),
        ],
        check=True,
        capture_output=True,
    )
    return eff_offset


def build_cuts(bgm_path: Optional[Path] = None, bgm_offset_sec: Optional[float] = None) -> None:
    FINAL_DIR.mkdir(parents=True, exist_ok=True)
    BGM_DIR.mkdir(parents=True, exist_ok=True)

    shots = {i: RENDERS_DIR / f"shot_{i:02d}.mp4" for i in range(1, 11)}
    use_s05_dub = SHOT_05_DUBBED_MP4.is_file()
    if use_s05_dub:
        shots[5] = SHOT_05_DUBBED_MP4
    for idx, p in shots.items():
        if not p.is_file():
            raise FileNotFoundError(f"Missing rendered clip: {p}")

    durs = {i: probe_duration(p) for i, p in shots.items()}
    s02_hook_start = find_shot02_clause_start(shots[2])
    s06_keep_dur = round(max(1.0, durs[6] - 2.0), 3)
    s09_out_dur = round(durs[9] / 1.5, 3)
    s10_out_dur = round(durs[10] / 1.25, 3)

    print(f"[build_ffmpeg_cut] shot_02 hook start = {s02_hook_start:.3f}s (hook clause dur = {durs[2] - s02_hook_start:.3f}s)")
    if use_s05_dub:
        print(f"[build_ffmpeg_cut] shot_05 audio = LOCAL Qwen3-TTS DUB ('我咕咕嘎嘎的，这题怎么这么难呀', +2.3dB matched, {durs[5]:.3f}s)")
    else:
        print(f"[build_ffmpeg_cut] shot_05 audio = MUTED ({durs[5]:.3f}s)")
    print(f"[build_ffmpeg_cut] shot_06 trimmed = 0.000s -> {s06_keep_dur:.3f}s (dropped last 2.000s from {durs[6]:.3f}s)")
    print(f"[build_ffmpeg_cut] shot_09 1.50x = {durs[9]:.3f}s -> {s09_out_dur:.3f}s")
    print(f"[build_ffmpeg_cut] shot_10 1.25x = {durs[10]:.3f}s -> {s10_out_dur:.3f}s")

    # 1. Build standalone Opening Hook (shot_02 tail clause + shot_10 @ 1.25x with 0.30s tail dip-to-black)
    hook_fade_st = round(max(0.0, s10_out_dur - 0.30), 3)
    hook_filter = (
        f"[0:v]trim=start={s02_hook_start},setpts=PTS-STARTPTS,scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[hv0];"
        f"[0:a]atrim=start={s02_hook_start},asetpts=PTS-STARTPTS,aresample={SAMPLE_RATE},"
        f"aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=in:st=0:d=0.04[ha0];"
        f"[1:v]setpts=PTS/1.25,scale={WIDTH}:{HEIGHT},fps={FPS},"
        f"fade=t=out:st={hook_fade_st}:d=0.30,format=yuv420p[hv1];"
        f"[1:a]atempo=1.25,aresample={SAMPLE_RATE},"
        f"aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=out:st={hook_fade_st}:d=0.30[ha1];"
        f"[hv0][ha0][hv1][ha1]concat=n=2:v=1:a=1[vout][aout]"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(shots[2]),
            "-i",
            str(shots[10]),
            "-filter_complex",
            hook_filter,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "slow",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(OUT_HOOK_ONLY),
        ],
        check=True,
        capture_output=True,
    )

    hook_dur = probe_duration(OUT_HOOK_ONLY)
    seg_durs: dict[int, float] = {
        i: (s06_keep_dur if i == 6 else (s09_out_dur if i == 9 else (s10_out_dur if i == 10 else durs[i])))
        for i in range(1, 11)
    }
    main_10_dur = sum(seg_durs.values())
    epilogue_dur_sec = round(max(EPILOGUE_ANIM_SEC, TARGET_TOTAL_DURATION_SEC - hook_dur - main_10_dur), 3)

    # 1b. Render black-screen line-by-line dedication epilogue card (animates 11.50s, freezes to TARGET_TOTAL_DURATION_SEC)
    print(
        f"[build_ffmpeg_cut] Rendering Style-A black-screen epilogue card ({epilogue_dur_sec:.2f}s = "
        f"{EPILOGUE_ANIM_SEC:.2f}s fade-in + {max(0.0, epilogue_dur_sec - EPILOGUE_ANIM_SEC):.2f}s freeze hold "
        f"-> target total {TARGET_TOTAL_DURATION_SEC:.2f}s)..."
    )
    render_epilogue_card_mp4(OUT_EPILOGUE_ONLY, duration_sec=epilogue_dur_sec)

    # 2. Build 10-shot edited main body + black-screen epilogue card
    end_fade_st = round(max(0.0, s10_out_dur - 0.65), 3)
    s06_afade_st = round(max(0.0, s06_keep_dur - 0.04), 3)
    vf_parts: list[str] = []
    concat_inputs: list[str] = []

    for i in range(1, 11):
        inp_idx = i - 1
        if i == 1:
            vf_parts.append(
                f"[{inp_idx}:v]setpts=PTS-STARTPTS,scale={WIDTH}:{HEIGHT},fps={FPS},"
                f"fade=t=in:st=0:d=0.25,format=yuv420p[mv{i}];"
                f"[{inp_idx}:a]asetpts=PTS-STARTPTS,aresample={SAMPLE_RATE},"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=in:st=0:d=0.20[ma{i}]"
            )
        elif i == 5:
            vol_filter = "volume=1.30" if use_s05_dub else "volume=0.0"
            vf_parts.append(
                f"[{inp_idx}:v]setpts=PTS-STARTPTS,scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[mv{i}];"
                f"[{inp_idx}:a]asetpts=PTS-STARTPTS,aresample={SAMPLE_RATE},"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo,{vol_filter}[ma{i}]"
            )
        elif i == 6:
            vf_parts.append(
                f"[{inp_idx}:v]trim=start=0:end={s06_keep_dur},setpts=PTS-STARTPTS,"
                f"scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[mv{i}];"
                f"[{inp_idx}:a]atrim=start=0:end={s06_keep_dur},asetpts=PTS-STARTPTS,aresample={SAMPLE_RATE},"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=out:st={s06_afade_st}:d=0.04[ma{i}]"
            )
        elif i == 9:
            vf_parts.append(
                f"[{inp_idx}:v]setpts=PTS/1.5,scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[mv{i}];"
                f"[{inp_idx}:a]atempo=1.5,aresample={SAMPLE_RATE},"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo[ma{i}]"
            )
        elif i == 10:
            vf_parts.append(
                f"[{inp_idx}:v]setpts=PTS/1.25,scale={WIDTH}:{HEIGHT},fps={FPS},"
                f"fade=t=out:st={end_fade_st}:d=0.65,format=yuv420p[mv{i}];"
                f"[{inp_idx}:a]atempo=1.25,aresample={SAMPLE_RATE},"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo,afade=t=out:st={end_fade_st}:d=0.65[ma{i}]"
            )
        else:
            vf_parts.append(
                f"[{inp_idx}:v]setpts=PTS-STARTPTS,scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[mv{i}];"
                f"[{inp_idx}:a]asetpts=PTS-STARTPTS,aresample={SAMPLE_RATE},"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo[ma{i}]"
            )
        concat_inputs.append(f"[mv{i}][ma{i}]")

    # Input 10 (11th input) is the rendered epilogue card
    vf_parts.append(
        f"[10:v]setpts=PTS-STARTPTS,scale={WIDTH}:{HEIGHT},fps={FPS},format=yuv420p[mv11];"
        f"[10:a]asetpts=PTS-STARTPTS,aresample={SAMPLE_RATE},"
        f"aformat=sample_fmts=fltp:channel_layouts=stereo[ma11]"
    )
    concat_inputs.append("[mv11][ma11]")

    main_filter = ";".join(vf_parts) + ";" + "".join(concat_inputs) + "concat=n=11:v=1:a=1[vout][aout]"
    main_cmd = ["ffmpeg", "-y"]
    for i in range(1, 11):
        main_cmd.extend(["-i", str(shots[i])])
    main_cmd.extend(["-i", str(OUT_EPILOGUE_ONLY)])
    main_cmd.extend(
        [
            "-filter_complex",
            main_filter,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "slow",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(OUT_MAIN_ONLY),
        ]
    )
    subprocess.run(main_cmd, check=True, capture_output=True)

    # 3. Combine Opening Hook + Edited Main Body (with Epilogue) into Full Director's Cut
    full_filter = (
        "[0:v]setpts=PTS-STARTPTS[fv0];[0:a]asetpts=PTS-STARTPTS[fa0];"
        "[1:v]setpts=PTS-STARTPTS[fv1];[1:a]asetpts=PTS-STARTPTS[fa1];"
        "[fv0][fa0][fv1][fa1]concat=n=2:v=1:a=1[vout][aout]"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(OUT_HOOK_ONLY),
            "-i",
            str(OUT_MAIN_ONLY),
            "-filter_complex",
            full_filter,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "slow",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(OUT_FULL_CUT),
        ],
        check=True,
        capture_output=True,
    )

    # 3b. Build timeline-synced subtitles (Opening Hook + Main 10 shots), export SRT, and burn onto OUT_FULL_CUT
    full_cues: list[tuple[float, float, str]] = []
    s02_tail_dur = max(0.0, hook_dur - s10_out_dur)
    for st, et, text in SHOT_SUBTITLES.get(2, []):
        if et > s02_hook_start:
            c_st = max(0.0, round(st - s02_hook_start, 3))
            c_et = min(round(s02_tail_dur, 3), round(et - s02_hook_start, 3))
            if c_et > c_st:
                full_cues.append((c_st, c_et, text))
    for st, et, text in SHOT_SUBTITLES.get(10, []):
        c_st = round(s02_tail_dur + st, 3)
        c_et = round(s02_tail_dur + et, 3)
        full_cues.append((c_st, c_et, text))

    cursor = hook_dur
    for i in range(1, 11):
        for st, et, text in SHOT_SUBTITLES.get(i, []):
            c_st = round(cursor + st, 3)
            c_et = round(cursor + min(seg_durs[i], et), 3)
            if c_et > c_st:
                full_cues.append((c_st, c_et, text))
        cursor += seg_durs[i]

    write_srt_file(OUT_SRT, full_cues)
    print(f"[build_ffmpeg_cut] Burning {len(full_cues)} subtitle cues onto {OUT_FULL_CUT.name} (SRT -> {OUT_SRT.name})...")
    burn_subtitles_in_place(OUT_FULL_CUT, full_cues)

    full_dur = probe_duration(OUT_FULL_CUT)
    for out_p in (OUT_HOOK_ONLY, OUT_EPILOGUE_ONLY, OUT_MAIN_ONLY, OUT_FULL_CUT):
        print(f"[build_ffmpeg_cut] Ready: {out_p} ({probe_duration(out_p):.2f}s)")

    # 4. Auto-mix BGM track(s) if available
    if bgm_path is not None:
        if not bgm_path.is_file():
            raise FileNotFoundError(f"Explicit BGM file not found: {bgm_path}")
        bgm_targets = [(bgm_path, FINAL_DIR / f"gugugaga_postgrad_director_cut_{bgm_path.stem}.mp4")]
    else:
        m4a_list = sorted(BGM_DIR.glob("*.m4a"))
        if m4a_list:
            bgm_targets = [
                (p, FINAL_DIR / f"gugugaga_postgrad_director_cut_{p.stem}.mp4")
                for p in m4a_list
            ]
        else:
            resolved_bgm = discover_bgm_file(None)
            bgm_targets = [(resolved_bgm, OUT_FULL_CUT_BGM)] if resolved_bgm else []

    if bgm_targets:
        ep_start = max(0.0, full_dur - epilogue_dur_sec)
        for b_file, b_out in bgm_targets:
            used_off = mix_bgm_steady(
                OUT_FULL_CUT,
                b_file,
                b_out,
                epilogue_start_sec=ep_start,
                total_dur_sec=full_dur,
                bgm_offset_sec=bgm_offset_sec,
            )
            print(f"[build_ffmpeg_cut] Mixed steady BGM '{b_file.name}' (auto_start={used_off:.2f}s) -> {b_out} ({probe_duration(b_out):.2f}s)")
    else:
        print(f"[build_ffmpeg_cut] Note: Drop 《一路生花》 audio into {BGM_DIR} and re-run.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build Gugugaga Postgrad FFmpeg Director's Cut.")
    parser.add_argument("--bgm", type=Path, default=None, help="Optional path to 《一路生花》 audio/video file.")
    parser.add_argument("--bgm-offset", type=float, default=None, help="Explicit start offset in seconds inside BGM (default: auto-skip silent/faint intro).")
    args = parser.parse_args()
    build_cuts(bgm_path=args.bgm, bgm_offset_sec=args.bgm_offset)
