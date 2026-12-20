#!/usr/bin/env python3
"""Build a deterministic, frame-accurate FFmpeg full cut of Gugugaga Beef Noodles + Bonus Outro with Cinema Subtitles.

Features:
- Includes all 26 rendered story shots (shot_01..shot_27, shot_29, shot_32; excludes _legacy_24shot_trial)
  plus the 2 bonus post-credits outro shots (stories/gugugaga_outro/renders/shot_01.mp4 & shot_02.mp4).
- Removes baked-in left/right black bars on shot_11 (1148x656 crop anchored at y=0 -> 1344x768 Lanczos).
- Applies punch-in framing (1.28x medium 3-shot) + 0.40s cross-dissolve between shot_25 and shot_26.
- Applies frame-accurate trims on shot_23, shot_25, shot_26, and outro_01 (removing duplicate "看").
- Speeds up the bonus outro by 1.25x (pitch-preserving atempo=1.25) while keeping the main movie at 1.0x.
- Burns crisp theatrical Chinese subtitles (Hiragino Sans GB W6, warm ivory + dark stroke + soft shadow)
  synced to each shot's speech waveform, and exports final/gugugaga_full_ffmpeg.srt.
- Adds classic cinema Dip to Black (0.5s fade-out -> pure #000000 pause -> 0.5s fade-in)
  at all 6 scene transitions: 03->04, 05->06, 14->15, 21->22, 29->32, and 32->outro_01.
- Builds 6-section segmented instrumental BGM (Heartwarming / Investigations / Constance)
  calibrated to low background volume with subtle dialogue sidechain ducking and smooth fades.
"""

from __future__ import annotations

import argparse
import glob
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

STORIES_ROOT = Path("/Users/quanxingxiao/workspace/cineforge/stories")
STORY_DIR = STORIES_ROOT / "gugugaga_beef_noodles"
RENDERS_DIR = STORY_DIR / "renders"
BGM_DIR = STORY_DIR / "assets" / "audio" / "bgm"
FINAL_DIR = STORY_DIR / "final"
OUTRO_RENDERS_DIR = STORIES_ROOT / "gugugaga_outro" / "renders"
OUTRO_SHOT_01 = OUTRO_RENDERS_DIR / "shot_01.mp4"
OUTRO_SHOT_02 = OUTRO_RENDERS_DIR / "shot_02.mp4"

OUT_NOBGM = FINAL_DIR / "gugugaga_full_ffmpeg_nobgm.mp4"
OUT_BGM = FINAL_DIR / "gugugaga_full_ffmpeg_bgm.mp4"
OUT_SRT = FINAL_DIR / "gugugaga_full_ffmpeg.srt"

WIDTH = 1344
HEIGHT = 768
FPS = 24
AUDIO_RATE = 48000

SUB_FONT_PATH = "/System/Library/Fonts/Hiragino Sans GB.ttc"
SUB_FONT_INDEX = 2  # Hiragino Sans GB W6 (crisp cinema bold)
SUB_FONT_SIZE = 40
SUB_BAND_HEIGHT = 140  # bottom transparent band overlay height (y = HEIGHT - SUB_BAND_HEIGHT)

TITLE_FONT_PATH = "/System/Library/Fonts/Supplemental/Songti.ttc"
OPENING_TITLE_TEXT = "一碗红烧牛肉面引发的“派出所大案”"
OPENING_CAST_TEXT = "主演：咕咕嘎嘎"
OPENING_TITLE_DURATION = 3.60  # 0.7s fade-in + 2.2s hold + 0.7s fade-out

# Scene transitions requiring Dip to Black: (outgoing_id, incoming_id) -> black_hold_seconds
DIP_TO_BLACK_CUTS: dict[tuple[str, str], float] = {
    ("opening_title", "shot_01"): 0.30,
    ("shot_03", "shot_04"): 0.40,
    ("shot_05", "shot_06"): 0.40,
    ("shot_14", "shot_15"): 0.40,
    ("shot_21", "shot_22"): 0.40,
    ("shot_29", "shot_32"): 0.40,
    ("shot_32", "outro_01"): 0.60,
}

# Soft cross-dissolve cuts: (outgoing_id, incoming_id) -> dissolve_seconds
DISSOLVE_CUTS: dict[tuple[str, str], float] = {
    ("shot_25", "shot_26"): 0.40,
}

FADE_OUT_SEC = 0.50
FADE_IN_SEC = 0.50
FINAL_OUTRO_FADE_OUT_SEC = 0.60
AUDIO_EDGE_FADE_SEC = 0.25

# Per-shot custom video crop/scale fixes
SHOT_VF_OVERRIDES = {
    "shot_11": f"crop=1148:656:98:0,scale={WIDTH}:{HEIGHT}:flags=lanczos",
    "shot_25": f"crop=1050:600:10:25,scale={WIDTH}:{HEIGHT}:flags=lanczos",
}

# Per-shot frame-accurate trims: shot_id -> (start_sec_or_None, end_sec_or_None)
SHOT_TRIM_OVERRIDES: dict[str, tuple[float | None, float | None]] = {
    "shot_23": (None, 3.80),
    "shot_25": (1.15, 5.05),
    "shot_26": (None, 3.85),
    "outro_01": (None, 3.85),
}

# Per-shot playback speed overrides (main movie stays 1.0x; bonus outro is 1.25x)
SHOT_SPEED_OVERRIDES: dict[str, float] = {
    "outro_01": 1.25,
    "outro_02": 1.25,
}

# Waveform-synced subtitles in each shot's POST-TRIM, POST-SPEED local timeline (start_s, end_s, text)
SHOT_SUBTITLES: dict[str, list[tuple[float, float, str]]] = {
    "shot_03": [
        (0.65, 3.35, "这牛肉面看着可真香啊"),
        (3.65, 5.45, "怎么才能吃到呢？"),
    ],
    "shot_04": [
        (0.55, 4.50, "妈妈，我好想吃红烧牛肉面，你给我做一碗嘛！"),
        (4.85, 7.80, "不行，乖，晚上给你做青菜豆腐汤！"),
    ],
    "shot_05": [
        (2.20, 5.60, "少惦记泡面啊，全是防腐剂，一口不许碰！"),
        (6.55, 8.15, "天天都是青菜汤"),
        (8.30, 11.00, "一口泡面都不给吃呀，咕咕嘎嘎！"),
    ],
    "shot_07": [
        (7.35, 9.80, "警察叔叔，我就闻一下"),
        (9.95, 11.30, "就一下下！"),
    ],
    "shot_09": [
        (2.35, 3.80, "站风口闻算怎么回事"),
        (3.90, 5.05, "快进来，叔叔管饱！"),
    ],
    "shot_11": [
        (3.50, 6.40, "哈，太香啦！"),
    ],
    "shot_14": [
        (1.80, 3.65, "才三四岁的奶娃娃"),
        (4.25, 6.40, "怎么天天跑派出所讨口饭吃？"),
    ],
    "shot_17": [
        (2.80, 4.40, "小朋友叫咕咕嘎嘎是吧？"),
        (5.05, 7.50, "别怕，今天警察爷爷给你做主"),
    ],
    "shot_18": [
        (0.25, 3.35, "这么点大的孩子，半个月跑派出所讨了六回泡面！"),
        (3.75, 5.75, "老实交代，家里是不是虐待儿童？"),
    ],
    "shot_19": [
        (0.30, 1.55, "冤枉啊所长！"),
        (1.95, 3.35, "家里顿顿有鱼有肉"),
        (3.50, 5.75, "他脸上的奶膘都是我们喂出来的啊！"),
    ],
    "shot_20": [
        (1.55, 2.80, "跟叔叔说实话"),
        (3.40, 6.00, "在家里是不是真挨饿受委屈了？"),
    ],
    "shot_21": [
        (0.10, 2.45, "没有，妈妈只给喝青菜汤"),
        (2.65, 5.05, "我就是太馋叔叔的泡面了"),
        (5.25, 6.80, "好家伙，你差点把我们所长吓出心脏病来！"),
    ],
    "shot_24": [
        (0.25, 3.10, "丢人丢到派出所去了是吧？虐待儿童是吧？"),
        (3.35, 5.15, "来，好大儿，站近点"),
        (5.55, 7.80, "爸今天拿鸡毛掸子给你炒盘肉解解馋"),
    ],
    "shot_27": [
        (0.30, 3.85, "呀咧呀咧，这满屋子的杀气，还是藏不住了吗？"),
        (4.35, 6.40, "正好路过，给小朋友送两箱慰问品"),
    ],
    "shot_29": [
        (0.20, 2.30, "哎呀警察同志太客气了"),
        (2.60, 6.55, "我们正准备用科学的办法跟孩子谈心呢，呵呵呵"),
        (11.25, 13.85, "谢谢警察叔叔，叔叔再见！"),
    ],
    # outro_01 & outro_02 timestamps are already divided by 1.25x
    "outro_01": [
        (0.15, 2.72, "感谢各位哥哥姐姐的观看！"),
    ],
    "outro_02": [
        (0.12, 1.96, "如果喜欢咕咕嘎嘎的话"),
        (2.20, 4.95, "可不可以给咕咕嘎嘎点一个小心心"),
    ],
}

# Segmented BGM plan (all CC BY 4.0 instrumental tracks from Kevin MacLeod / incompetech.com)
BGM_ACTS = [
    {
        "name": "Act 1 (电影片头 + 怀旧温情: opening_title ~ shot_05)",
        "start_shot": "opening_title",
        "end_shot": "shot_05",
        "file": BGM_DIR / "Heartwarming.mp3",
        "target_mean_db": -42.0,
        "fade_in": 1.5,
        "fade_out": 1.5,
    },
    {
        "name": "Act 2 (俏皮轻喜剧: shot_06 ~ shot_21)",
        "start_shot": "shot_06",
        "end_shot": "shot_21",
        "file": BGM_DIR / "Investigations.mp3",
        "target_mean_db": -36.5,
        "fade_in": 1.5,
        "fade_out": 1.5,
    },
    {
        "name": "Act 3 (紧张悬念: shot_22 ~ shot_25)",
        "start_shot": "shot_22",
        "end_shot": "shot_25",
        "file": BGM_DIR / "Constance.mp3",
        "target_mean_db": -35.0,
        "fade_in": 1.0,
        "fade_out": 1.2,
    },
    {
        "name": "Act 4 (乌龙揭晓轻喜剧回归: shot_26 ~ shot_29)",
        "start_shot": "shot_26",
        "end_shot": "shot_29",
        "file": BGM_DIR / "Investigations.mp3",
        "target_mean_db": -36.5,
        "fade_in": 1.0,
        "fade_out": 1.8,
    },
    {
        "name": "Act 5 (大团圆尾声: shot_32)",
        "start_shot": "shot_32",
        "end_shot": "shot_32",
        "file": BGM_DIR / "Heartwarming.mp3",
        "target_mean_db": -39.5,
        "fade_in": 1.0,
        "fade_out": 1.2,
    },
    {
        "name": "Act 6 (片尾谢幕彩蛋 1.25x: outro_01 ~ outro_02)",
        "start_shot": "outro_01",
        "end_shot": "outro_02",
        "file": BGM_DIR / "Heartwarming.mp3",
        "target_mean_db": -38.5,
        "fade_in": 0.7,
        "fade_out": 1.5,
    },
]


def run(cmd: list[str]) -> str:
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr[-2000:]}")
    return proc.stderr


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def detect_mean_volume(path: Path, max_sec: float = 90.0) -> float:
    stderr = run(
        [
            "ffmpeg",
            "-t",
            f"{max_sec:.2f}",
            "-i",
            str(path),
            "-af",
            "volumedetect",
            "-f",
            "null",
            "-",
        ]
    )
    m = re.search(r"mean_volume:\s*([-\d.]+)\s*dB", stderr)
    if not m:
        raise RuntimeError(f"Could not detect mean_volume for {path}")
    return float(m.group(1))


def render_opening_title_clip(tmp_dir: Path) -> tuple[Path, float]:
    """Render a classic 1990s Chinese 35mm cinema opening title card (fade-in -> hold -> fade-out)."""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (8, 7, 6, 255))

    glow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([(WIDTH * 0.18, HEIGHT * 0.22), (WIDTH * 0.82, HEIGHT * 0.78)], fill=(46, 34, 20, 48))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=90))
    img = Image.alpha_composite(img, glow)

    draw = ImageDraw.Draw(img)
    title_font = ImageFont.truetype(TITLE_FONT_PATH, 62, index=1)  # Songti SC Bold
    cast_font = ImageFont.truetype(TITLE_FONT_PATH, 34, index=6)   # Songti SC Regular

    def draw_tracked_centered(y_center: float, text: str, font: ImageFont.FreeTypeFont, fill: tuple, tracking: int):
        glyphs = []
        for ch in text:
            bb = draw.textbbox((0, 0), ch, font=font)
            gw = bb[2] - bb[0]
            # Give fullwidth punctuation like "：" optically balanced spacing
            pad_l = 6 if ch == "：" else 0
            pad_r = 10 if ch == "：" else 0
            glyphs.append((ch, bb[0], gw, pad_l, pad_r))
        total_w = sum(gw + pl + pr for _, _, gw, pl, pr in glyphs) + tracking * max(0, len(glyphs) - 1)
        ref_bb = draw.textbbox((0, 0), text, font=font)
        th = ref_bb[3] - ref_bb[1]
        x = (WIDTH - total_w) / 2
        y = y_center - th / 2 - ref_bb[1]
        for ch, x0, gw, pl, pr in glyphs:
            x += pl
            draw.text((x - x0, y), ch, font=font, fill=fill)
            x += gw + pr + tracking

    draw_tracked_centered(HEIGHT * 0.44, OPENING_TITLE_TEXT, title_font, (246, 234, 208, 255), tracking=5)
    line_w = 180
    line_y = int(HEIGHT * 0.545)
    draw.line([(WIDTH / 2 - line_w / 2, line_y), (WIDTH / 2 + line_w / 2, line_y)], fill=(198, 166, 112, 180), width=2)
    draw_tracked_centered(HEIGHT * 0.625, OPENING_CAST_TEXT, cast_font, (224, 212, 188, 240), tracking=8)

    png_path = tmp_dir / "opening_title.png"
    img.convert("RGB").save(png_path)

    clip_path = tmp_dir / "00_opening_title.mkv"
    fade_d = 0.70
    fade_out_st = max(0.0, OPENING_TITLE_DURATION - fade_d)
    run(
        [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-t",
            f"{OPENING_TITLE_DURATION:.3f}",
            "-i",
            str(png_path),
            "-f",
            "lavfi",
            "-i",
            f"anullsrc=r={AUDIO_RATE}:cl=stereo:d={OPENING_TITLE_DURATION:.3f}",
            "-vf",
            f"fps={FPS},format=yuv420p,setsar=1,"
            f"fade=t=in:st=0:d={fade_d:.3f}:color=black,"
            f"fade=t=out:st={fade_out_st:.3f}:d={fade_d:.3f}:color=black",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "pcm_s16le",
            "-ar",
            str(AUDIO_RATE),
            "-ac",
            "2",
            "-shortest",
            str(clip_path),
        ]
    )
    return clip_path, probe_duration(clip_path)


def render_opening_title_overlay_png(out_path: Path) -> None:
    """Render transparent RGBA title overlay PNG to float smoothly over shot_01 live footage."""
    scrim = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    sd = ImageDraw.Draw(scrim)
    sd.ellipse([(WIDTH * 0.06, HEIGHT * 0.25), (WIDTH * 0.94, HEIGHT * 0.74)], fill=(10, 8, 6, 125))
    scrim = scrim.filter(ImageFilter.GaussianBlur(radius=65))

    title_font = ImageFont.truetype(TITLE_FONT_PATH, 62, index=1)
    cast_font = ImageFont.truetype(TITLE_FONT_PATH, 36, index=1)

    shadow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    shd = ImageDraw.Draw(shadow)
    txt = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    td = ImageDraw.Draw(txt)

    def draw_tracked(y_center: float, text: str, font: ImageFont.FreeTypeFont, fill: tuple, tracking: int, stroke_w: int = 2):
        glyphs = []
        for ch in text:
            bb = td.textbbox((0, 0), ch, font=font)
            gw = bb[2] - bb[0]
            pad_l = 6 if ch == "：" else 0
            pad_r = 10 if ch == "：" else 0
            glyphs.append((ch, bb[0], gw, pad_l, pad_r))
        total_w = sum(gw + pl + pr for _, _, gw, pl, pr in glyphs) + tracking * max(0, len(glyphs) - 1)
        ref_bb = td.textbbox((0, 0), text, font=font)
        th = ref_bb[3] - ref_bb[1]
        x = (WIDTH - total_w) / 2
        y = y_center - th / 2 - ref_bb[1]
        for ch, x0, gw, pl, pr in glyphs:
            x += pl
            shd.text((x - x0 + 2, y + 4), ch, font=font, fill=(0, 0, 0, 215), stroke_width=stroke_w + 2, stroke_fill=(0, 0, 0, 215))
            td.text((x - x0, y), ch, font=font, fill=fill, stroke_width=stroke_w, stroke_fill=(24, 16, 10, 220))
            x += gw + pr + tracking

    draw_tracked(HEIGHT * 0.44, OPENING_TITLE_TEXT, title_font, (255, 246, 224, 255), tracking=5, stroke_w=2)
    line_w = 180
    line_y = int(HEIGHT * 0.545)
    shd.line([(WIDTH / 2 - line_w / 2 + 1, line_y + 2), (WIDTH / 2 + line_w / 2 + 1, line_y + 2)], fill=(0, 0, 0, 180), width=3)
    td.line([(WIDTH / 2 - line_w / 2, line_y), (WIDTH / 2 + line_w / 2, line_y)], fill=(238, 206, 146, 230), width=2)
    draw_tracked(HEIGHT * 0.625, OPENING_CAST_TEXT, cast_font, (250, 240, 218, 250), tracking=8, stroke_w=2)

    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=4))
    overlay = Image.alpha_composite(Image.alpha_composite(scrim, shadow), txt)
    overlay.save(out_path)


def render_subtitle_png(text: str, out_path: Path, font: ImageFont.FreeTypeFont) -> None:
    """Render a single crisp cinema subtitle line onto a WIDTH x SUB_BAND_HEIGHT transparent PNG."""
    size = (WIDTH, SUB_BAND_HEIGHT)
    text_layer = Image.new("RGBA", size, (0, 0, 0, 0))
    shadow_layer = Image.new("RGBA", size, (0, 0, 0, 0))

    draw_tmp = ImageDraw.Draw(text_layer)
    bbox = draw_tmp.textbbox((0, 0), text, font=font, stroke_width=3)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = (WIDTH - tw) // 2 - bbox[0]
    y = SUB_BAND_HEIGHT - th - 46 - bbox[1]

    sd = ImageDraw.Draw(shadow_layer)
    sd.text((x + 2, y + 3), text, font=font, fill=(0, 0, 0, 185), stroke_width=4, stroke_fill=(0, 0, 0, 185))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=3))

    td = ImageDraw.Draw(text_layer)
    td.text((x, y), text, font=font, fill=(255, 253, 245, 255), stroke_width=3, stroke_fill=(18, 14, 12, 245))

    merged = Image.alpha_composite(shadow_layer, text_layer)
    merged.save(out_path)


def format_srt_time(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h, rem = divmod(ms_total, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def collect_shots() -> list[tuple[str, Path]]:
    items: list[tuple[int, str, Path]] = []
    for p in sorted(glob.glob(str(RENDERS_DIR / "shot_*.mp4"))):
        path = Path(p)
        stem = path.stem
        num = int(stem.split("_")[1])
        items.append((num, stem, path))
    items.sort(key=lambda x: x[0])
    result = [(stem, path) for _, stem, path in items]
    for label, outro_path in (("outro_01", OUTRO_SHOT_01), ("outro_02", OUTRO_SHOT_02)):
        if not outro_path.exists():
            raise FileNotFoundError(f"Missing bonus outro clip: {outro_path}")
        result.append((label, outro_path))
    return result


def make_black_clip(tmp_dir: Path, hold_sec: float) -> tuple[Path, float]:
    out = tmp_dir / f"black_pause_{int(round(hold_sec * 1000))}ms.mkv"
    if not out.exists():
        run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                f"color=c=black:s={WIDTH}x{HEIGHT}:r={FPS}:d={hold_sec}",
                "-f",
                "lavfi",
                "-i",
                f"anullsrc=r={AUDIO_RATE}:cl=stereo:d={hold_sec}",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "16",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "pcm_s16le",
                "-ar",
                str(AUDIO_RATE),
                "-ac",
                "2",
                "-shortest",
                str(out),
            ]
        )
    return out, probe_duration(out)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--title-mode",
        choices=["black", "overlay"],
        default="black",
        help="black: separate black title card before shot_01; overlay: title floats directly over shot_01",
    )
    args = parser.parse_args()
    title_mode: str = args.title_mode

    if title_mode == "overlay":
        out_nobgm = FINAL_DIR / "gugugaga_full_ffmpeg_nobgm_overlay_title.mp4"
        out_bgm = FINAL_DIR / "gugugaga_full_ffmpeg_bgm_overlay_title.mp4"
        out_srt = FINAL_DIR / "gugugaga_full_ffmpeg_overlay_title.srt"
        dip_cuts = {k: v for k, v in DIP_TO_BLACK_CUTS.items() if k[0] != "opening_title"}
        bgm_acts = [
            {**a, "start_shot": "shot_01"} if a["start_shot"] == "opening_title" else a
            for a in BGM_ACTS
        ]
    else:
        out_nobgm = OUT_NOBGM
        out_bgm = OUT_BGM
        out_srt = OUT_SRT
        dip_cuts = dict(DIP_TO_BLACK_CUTS)
        bgm_acts = list(BGM_ACTS)

    FINAL_DIR.mkdir(parents=True, exist_ok=True)
    shots = collect_shots()
    sub_font = ImageFont.truetype(SUB_FONT_PATH, SUB_FONT_SIZE, index=SUB_FONT_INDEX)

    fade_out_shots = {a for a, _ in dip_cuts}
    fade_in_shots = {b for _, b in dip_cuts}

    tmp_dir = Path(tempfile.mkdtemp(prefix="gugugaga_sub_ffmpeg_"))
    try:
        segment_paths: list[Path] = []
        encoded_shots: list[tuple[str, Path, float]] = []
        timeline: dict[str, tuple[float, float]] = {}
        black_pauses: list[tuple[str, float, float]] = []
        dissolves: list[tuple[str, float, float]] = []
        cursor = 0.0

        if title_mode == "black":
            print("Rendering cinema opening title card (black background)...")
            title_clip_path, title_dur = render_opening_title_clip(tmp_dir)
            encoded_shots.append(("opening_title", title_clip_path, title_dur))
        else:
            print("Preparing floating opening title overlay over shot_01...")
            title_overlay_png = tmp_dir / "opening_title_overlay.png"
            render_opening_title_overlay_png(title_overlay_png)

        print(f"Encoding {len(shots)} normalized segments with cinema subtitles...")
        for idx, (shot_id, src_path) in enumerate(shots):
            raw_dur = probe_duration(src_path)
            trim_start, trim_end = SHOT_TRIM_OVERRIDES.get(shot_id, (None, None))
            eff_start = trim_start if trim_start is not None else 0.0
            eff_end = trim_end if trim_end is not None else raw_dur
            speed = SHOT_SPEED_OVERRIDES.get(shot_id, 1.0)
            eff_dur = max(0.1, (eff_end - eff_start) / speed)

            vf_pre: list[str] = []
            af_parts: list[str] = []
            if trim_start is not None or trim_end is not None:
                vf_pre.append(f"trim=start={eff_start:.3f}:end={eff_end:.3f},setpts=PTS-STARTPTS")
                af_parts.append(f"atrim=start={eff_start:.3f}:end={eff_end:.3f},asetpts=PTS-STARTPTS")
            if speed != 1.0:
                vf_pre.append(f"setpts=PTS/{speed:.4f}")
                af_parts.append(f"atempo={speed:.4f}")

            vf_pre.extend(
                [
                    SHOT_VF_OVERRIDES.get(
                        shot_id,
                        f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease,"
                        f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black",
                    ),
                    f"fps={FPS}",
                    "format=rgba",
                    "setsar=1",
                ]
            )
            af_parts.extend([f"aresample={AUDIO_RATE}", "aformat=sample_fmts=fltp:channel_layouts=stereo"])

            vf_post: list[str] = []
            if shot_id in fade_in_shots:
                vf_post.append(f"fade=t=in:st=0:d={FADE_IN_SEC:.3f}:color=black")
                af_parts.append(f"afade=t=in:st=0:d={AUDIO_EDGE_FADE_SEC:.3f}")
            else:
                af_parts.append("afade=t=in:st=0:d=0.015")

            if shot_id in fade_out_shots:
                fade_st = max(0.0, eff_dur - FADE_OUT_SEC)
                af_st = max(0.0, eff_dur - AUDIO_EDGE_FADE_SEC)
                vf_post.append(f"fade=t=out:st={fade_st:.3f}:d={FADE_OUT_SEC:.3f}:color=black")
                af_parts.append(f"afade=t=out:st={af_st:.3f}:d={AUDIO_EDGE_FADE_SEC:.3f}")
            elif shot_id == "outro_02":
                fade_st = max(0.0, eff_dur - FINAL_OUTRO_FADE_OUT_SEC)
                af_st = max(0.0, eff_dur - 0.40)
                vf_post.append(f"fade=t=out:st={fade_st:.3f}:d={FINAL_OUTRO_FADE_OUT_SEC:.3f}:color=black")
                af_parts.append(f"afade=t=out:st={af_st:.3f}:d=0.400")
            else:
                af_st = max(0.0, eff_dur - 0.015)
                af_parts.append(f"afade=t=out:st={af_st:.3f}:d=0.015")
            vf_post.append("format=yuv420p")

            sub_cues = SHOT_SUBTITLES.get(shot_id, [])
            seg_out = tmp_dir / f"{idx:02d}_{shot_id}.mkv"

            if title_mode == "overlay" and shot_id == "shot_01":
                # Float opening title over shot_01 live footage: 0.4s->1.1s fade-in, hold, 3.7s->4.4s fade-out
                fc = (
                    f"[0:v]{','.join(vf_pre)}[vbase];"
                    f"[1:v]format=rgba,fps={FPS},"
                    f"fade=t=in:st=0.40:d=0.70:alpha=1,"
                    f"fade=t=out:st=3.70:d=0.70:alpha=1[title_ov];"
                    f"[vbase][title_ov]overlay=0:0:shortest=1,{','.join(vf_post)}[vout];"
                    f"[0:a]{','.join(af_parts)}[aout]"
                )
                run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        str(src_path),
                        "-loop",
                        "1",
                        "-t",
                        f"{eff_dur:.3f}",
                        "-i",
                        str(title_overlay_png),
                        "-filter_complex",
                        fc,
                        "-map",
                        "[vout]",
                        "-map",
                        "[aout]",
                        "-c:v",
                        "libx264",
                        "-preset",
                        "medium",
                        "-crf",
                        "18",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "pcm_s16le",
                        "-ar",
                        str(AUDIO_RATE),
                        "-ac",
                        "2",
                        str(seg_out),
                    ]
                )
            elif not sub_cues:
                vf_full = [p for p in vf_pre if p != "format=rgba"] + vf_post
                run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        str(src_path),
                        "-vf",
                        ",".join(vf_full),
                        "-af",
                        ",".join(af_parts),
                        "-c:v",
                        "libx264",
                        "-preset",
                        "medium",
                        "-crf",
                        "18",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "pcm_s16le",
                        "-ar",
                        str(AUDIO_RATE),
                        "-ac",
                        "2",
                        str(seg_out),
                    ]
                )
            else:
                extra_inputs: list[str] = []
                fc_parts: list[str] = [f"[0:v]{','.join(vf_pre)}[vbase]"]
                cur_label = "vbase"
                y_pos = HEIGHT - SUB_BAND_HEIGHT
                for j, (s_start, s_end, s_text) in enumerate(sub_cues):
                    png_path = tmp_dir / f"sub_{shot_id}_{j:02d}.png"
                    render_subtitle_png(s_text, png_path, sub_font)
                    extra_inputs.extend(["-i", str(png_path)])
                    next_label = f"vsub{j}"
                    fc_parts.append(
                        f"[{cur_label}][{j + 1}:v]overlay=0:{y_pos}:"
                        f"enable='between(t,{s_start:.3f},{s_end:.3f})'[{next_label}]"
                    )
                    cur_label = next_label
                fc_parts.append(f"[{cur_label}]{','.join(vf_post)}[vout]")
                fc_parts.append(f"[0:a]{','.join(af_parts)}[aout]")
                run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        str(src_path),
                        *extra_inputs,
                        "-filter_complex",
                        ";".join(fc_parts),
                        "-map",
                        "[vout]",
                        "-map",
                        "[aout]",
                        "-c:v",
                        "libx264",
                        "-preset",
                        "medium",
                        "-crf",
                        "18",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "pcm_s16le",
                        "-ar",
                        str(AUDIO_RATE),
                        "-ac",
                        "2",
                        str(seg_out),
                    ]
                )

            encoded_shots.append((shot_id, seg_out, probe_duration(seg_out)))

        # Assemble timeline, applying cross-dissolves and Dip-to-Black pauses
        i = 0
        while i < len(encoded_shots):
            shot_id, seg_path, seg_dur = encoded_shots[i]
            if i + 1 < len(encoded_shots) and (shot_id, encoded_shots[i + 1][0]) in DISSOLVE_CUTS:
                next_id, next_path, next_dur = encoded_shots[i + 1]
                d_sec = DISSOLVE_CUTS[(shot_id, next_id)]
                offset = max(0.05, seg_dur - d_sec)
                merged = tmp_dir / f"dissolve_{shot_id}_{next_id}.mkv"
                run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        str(seg_path),
                        "-i",
                        str(next_path),
                        "-filter_complex",
                        f"[0:v]settb=AVTB,fps={FPS}[v0];"
                        f"[1:v]settb=AVTB,fps={FPS}[v1];"
                        f"[v0][v1]xfade=transition=fade:duration={d_sec:.3f}:offset={offset:.3f},format=yuv420p[vout];"
                        f"[0:a][1:a]acrossfade=d={d_sec:.3f}:c1=tri:c2=tri[aout]",
                        "-map",
                        "[vout]",
                        "-map",
                        "[aout]",
                        "-c:v",
                        "libx264",
                        "-preset",
                        "medium",
                        "-crf",
                        "18",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "pcm_s16le",
                        "-ar",
                        str(AUDIO_RATE),
                        "-ac",
                        "2",
                        str(merged),
                    ]
                )
                merged_dur = probe_duration(merged)
                mid = cursor + offset + d_sec / 2.0
                timeline[shot_id] = (cursor, mid)
                timeline[next_id] = (mid, cursor + merged_dur)
                dissolves.append((f"{shot_id}->{next_id}", cursor + offset, cursor + offset + d_sec))
                segment_paths.append(merged)
                cursor += merged_dur

                if i + 2 < len(encoded_shots):
                    after_id = encoded_shots[i + 2][0]
                    hold_sec = dip_cuts.get((next_id, after_id))
                    if hold_sec is not None:
                        black_clip, black_dur = make_black_clip(tmp_dir, hold_sec)
                        black_pauses.append((f"{next_id}->{after_id}", cursor, cursor + black_dur))
                        segment_paths.append(black_clip)
                        cursor += black_dur
                i += 2
                continue

            timeline[shot_id] = (cursor, cursor + seg_dur)
            segment_paths.append(seg_path)
            cursor += seg_dur

            if i + 1 < len(encoded_shots):
                next_shot_id = encoded_shots[i + 1][0]
                hold_sec = dip_cuts.get((shot_id, next_shot_id))
                if hold_sec is not None:
                    black_clip, black_dur = make_black_clip(tmp_dir, hold_sec)
                    black_pauses.append((f"{shot_id}->{next_shot_id}", cursor, cursor + black_dur))
                    segment_paths.append(black_clip)
                    cursor += black_dur
            i += 1

        # Export synced .srt file matching the exact final timeline
        srt_blocks: list[str] = []
        srt_idx = 1
        for shot_id, _ in shots:
            if shot_id not in SHOT_SUBTITLES:
                continue
            shot_t0 = timeline[shot_id][0]
            for s_start, s_end, s_text in SHOT_SUBTITLES[shot_id]:
                srt_blocks.append(
                    f"{srt_idx}\n"
                    f"{format_srt_time(shot_t0 + s_start)} --> {format_srt_time(shot_t0 + s_end)}\n"
                    f"{s_text}\n"
                )
                srt_idx += 1
        out_srt.write_text("\n".join(srt_blocks), encoding="utf-8")

        # 1. Concatenate into master no-BGM cut (with burned-in subtitles)
        concat_list = tmp_dir / "concat.txt"
        concat_list.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in segment_paths) + "\n",
            encoding="utf-8",
        )

        print(f"Concatenating {len(segment_paths)} segments into {out_nobgm.name}...")
        run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_list),
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-ar",
                str(AUDIO_RATE),
                "-ac",
                "2",
                "-movflags",
                "+faststart",
                str(out_nobgm),
            ]
        )

        dialogue_wav = tmp_dir / "dialogue.wav"
        run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_list),
                "-vn",
                "-c:a",
                "pcm_s16le",
                "-ar",
                str(AUDIO_RATE),
                "-ac",
                "2",
                str(dialogue_wav),
            ]
        )
        total_dur = probe_duration(out_nobgm)

        # 2. Build segmented BGM bed aligned to exact shot boundaries
        bgm_inputs: list[str] = []
        bgm_filters: list[str] = []
        bgm_labels: list[str] = []
        act_report: list[dict] = []

        for idx_act, act in enumerate(bgm_acts):
            start_s = timeline[act["start_shot"]][0]
            end_s = timeline[act["end_shot"]][1]
            act_dur = max(0.5, end_s - start_s)
            bgm_path: Path = act["file"]
            if not bgm_path.exists():
                raise FileNotFoundError(f"Missing BGM track: {bgm_path}")

            src_mean = detect_mean_volume(bgm_path, max_sec=min(act_dur, 90.0))
            gain_db = act["target_mean_db"] - src_mean
            delay_ms = int(round(start_s * 1000))
            fade_out_st = max(0.0, act_dur - act["fade_out"])

            bgm_inputs.extend(["-stream_loop", "-1", "-i", str(bgm_path)])
            lbl = f"bgm{idx_act}"
            bgm_filters.append(
                f"[{idx_act}:a]"
                f"atrim=0:{act_dur:.3f},asetpts=PTS-STARTPTS,"
                f"aresample={AUDIO_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"volume={gain_db:.2f}dB,"
                f"afade=t=in:st=0:d={act['fade_in']:.2f},"
                f"afade=t=out:st={fade_out_st:.3f}:d={act['fade_out']:.2f},"
                f"adelay={delay_ms}|{delay_ms}"
                f"[{lbl}]"
            )
            bgm_labels.append(f"[{lbl}]")
            act_report.append(
                {
                    "name": act["name"],
                    "file": bgm_path.name,
                    "start_s": round(start_s, 2),
                    "end_s": round(end_s, 2),
                    "duration_s": round(act_dur, 2),
                    "src_mean_db": src_mean,
                    "gain_db": round(gain_db, 2),
                    "target_mean_db": act["target_mean_db"],
                }
            )

        bgm_bed_wav = tmp_dir / "bgm_bed.wav"
        filter_complex_bgm = (
            ";".join(bgm_filters)
            + f";{''.join(bgm_labels)}amix=inputs={len(bgm_labels)}:duration=longest:normalize=0,"
            f"atrim=0:{total_dur:.3f},apad=whole_dur={total_dur:.3f}[bgm_out]"
        )
        print("Rendering segmented BGM bed...")
        run(
            [
                "ffmpeg",
                "-y",
                *bgm_inputs,
                "-filter_complex",
                filter_complex_bgm,
                "-map",
                "[bgm_out]",
                "-c:a",
                "pcm_s16le",
                "-ar",
                str(AUDIO_RATE),
                "-ac",
                "2",
                str(bgm_bed_wav),
            ]
        )

        # 3. Mix dialogue + subtly sidechain-ducked BGM bed, mux with subtitled video copy
        print(f"Mixing dialogue + BGM into {out_bgm.name}...")
        mix_filter = (
            "[0:a]asplit=2[dlg_main][dlg_sc];"
            "[1:a][dlg_sc]sidechaincompress=threshold=0.04:ratio=2.5:attack=100:release=450:makeup=1[bgm_ducked];"
            "[dlg_main][bgm_ducked]amix=inputs=2:duration=first:normalize=0,"
            "alimiter=limit=0.95:attack=5:release=50[aout]"
        )
        run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(dialogue_wav),
                "-i",
                str(bgm_bed_wav),
                "-i",
                str(out_nobgm),
                "-filter_complex",
                mix_filter,
                "-map",
                "2:v:0",
                "-map",
                "[aout]",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-ar",
                str(AUDIO_RATE),
                "-ac",
                "2",
                "-movflags",
                "+faststart",
                str(out_bgm),
            ]
        )

        summary = {
            "title_mode": title_mode,
            "total_clips": len(shots),
            "total_subtitles": srt_idx - 1,
            "total_duration_s": round(total_dur, 2),
            "resolution": f"{WIDTH}x{HEIGHT}",
            "fps": FPS,
            "outputs": {
                "with_bgm": str(out_bgm),
                "without_bgm": str(out_nobgm),
                "srt": str(out_srt),
            },
        }
        print("\n=== FULL SUBTITLED BUILD COMPLETE ===")
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
