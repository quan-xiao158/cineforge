"""Assemble the v4.0 dark-gritty MV matching 《诸葛亮 VS 司马懿》 aesthetics:
- Loads `colab_lipsync_manifest.json` and automatically uses any rendered mp4 in
  `colab_lipsync_pack/renders/<shot_id>.mp4` (black screen placeholder otherwise)
- Punctuation-free thin warm-gold Songti SC Regular single-line subtitles (space phrasing)
- Clean two-line `aka` entrance nameplates without hard vertical bar
- Cinematic opening title card (`Freestyle Battle / 西游大散伙 / AI 生成 仅供娱乐`)
- Closing black end-card (`下一场 / 你想看谁？ / 评论区见！`)
- Locked 233.279s 4-character master audio (no native clip audio)
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("/Users/quanxingxiao/workspace/cineforge")
STORY_DIR = ROOT / "stories" / "xiyou_diss_battle"
TIMING_JSON = STORY_DIR / "full_mv_timing.json"
MANIFEST_JSON = STORY_DIR / "colab_lipsync_pack" / "colab_lipsync_manifest.json"
MASTER_WAV = ROOT / "flow_outputs" / "music" / "xiyou_reboot_v1" / "西游Cypher_新说唱雾化转场_四人完整母带.wav"
OUT_MP4 = STORY_DIR / "renders" / "xiyou_v4_master.mp4"

WORK_DIR = Path("/Users/quanxingxiao/.gemini/antigravity/brain/2937a8af-4e3c-4409-ae50-ea0b7c5c2778/scratch/v4_master_build")
SEG_DIR = WORK_DIR / "segs"
OVL_DIR = WORK_DIR / "overlays"
CHUNK_DIR = WORK_DIR / "chunks"

FONT_PATH = "/System/Library/Fonts/Supplemental/Songti.ttc"
FONT_REG_IDX = 6    # ('Songti SC', 'Regular') - matches Zhuge vs Sima Yi thin serif
FONT_BOLD_IDX = 1   # ('Songti SC', 'Bold') - for titles / aka

FPS = 24
W, H = 1920, 1080
GOLD_WARM = (239, 198, 72, 255)
GOLD_TITLE = (244, 206, 86, 255)
SHADOW_SOFT = (0, 0, 0, 185)


def strip_punct(text: str) -> str:
    """Convert Chinese punctuation into single-space phrasing like 《诸葛亮 vs 司马懿》."""
    cleaned = re.sub(r"[，。！？、；：…—\-]+", " ", text).strip()
    return re.sub(r"\s+", " ", cleaned)


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True)


def make_lyric_png(text: str, out_path: Path, font: ImageFont.FreeTypeFont) -> None:
    display = strip_punct(text)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    f = font
    bbox = draw.textbbox((0, 0), display, font=f)
    tw = bbox[2] - bbox[0]
    if tw > 1680:
        f = ImageFont.truetype(FONT_PATH, max(34, int(f.size * 1680 / tw)), index=FONT_REG_IDX)
        bbox = draw.textbbox((0, 0), display, font=f)
        tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = (W - tw) // 2
    y = 962 - th // 2
    # Subtle soft shadow only (NO heavy black cartoon outline)
    draw.text((x + 2, y + 3), display, font=f, fill=SHADOW_SOFT)
    draw.text((x, y), display, font=f, fill=GOLD_WARM)
    img.save(out_path, "PNG")


def make_aka_png(name: str, aka: str, out_path: Path) -> None:
    aka_tight = aka.replace("aka ", "aka")
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    f_name = ImageFont.truetype(FONT_PATH, 54, index=FONT_BOLD_IDX)
    f_aka = ImageFont.truetype(FONT_PATH, 46, index=FONT_REG_IDX)
    x0, y0 = 110, 795
    draw.text((x0 + 2, y0 + 3), name, font=f_name, fill=SHADOW_SOFT)
    draw.text((x0, y0), name, font=f_name, fill=GOLD_TITLE)
    y1 = y0 + 66
    draw.text((x0 + 2, y1 + 3), aka_tight, font=f_aka, fill=SHADOW_SOFT)
    draw.text((x0, y1), aka_tight, font=f_aka, fill=GOLD_WARM)
    img.save(out_path, "PNG")


def make_opening_title_png(out_path: Path) -> None:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    f_top = ImageFont.truetype(FONT_PATH, 68, index=FONT_REG_IDX)
    f_main = ImageFont.truetype(FONT_PATH, 90, index=FONT_BOLD_IDX)
    f_sub = ImageFont.truetype(FONT_PATH, 38, index=FONT_REG_IDX)

    lines = [
        ("Freestyle Battle", f_top, 390),
        ("西游大散伙", f_main, 485),
        ("AI 生成 仅供娱乐", f_sub, 620),
    ]
    for text, f, y in lines:
        bbox = draw.textbbox((0, 0), text, font=f)
        x = (W - (bbox[2] - bbox[0])) // 2
        draw.text((x + 3, y + 4), text, font=f, fill=SHADOW_SOFT)
        draw.text((x, y), text, font=f, fill=GOLD_TITLE)
    img.save(out_path, "PNG")


def make_end_card_png(out_path: Path) -> None:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 255))
    draw = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT_PATH, 74, index=FONT_REG_IDX)
    lines = ["下一场", "你想看谁？", "评论区见！"]
    y = 350
    for text in lines:
        bbox = draw.textbbox((0, 0), text, font=f)
        x = (W - (bbox[2] - bbox[0])) // 2
        draw.text((x, y), text, font=f, fill=GOLD_TITLE)
        y += 112
    img.save(out_path, "PNG")


def build_timeline(manifest: dict) -> list[dict]:
    master_dur = float(manifest["master_duration_sec"])
    shots = sorted(manifest["shots"], key=lambda s: s["master_start"])

    raw: list[dict] = []
    for s in shots:
        mp4 = ROOT / s["output_render_path"]
        raw.append(
            {
                "kind": "clip" if mp4.exists() else "black",
                "src": str(mp4) if mp4.exists() else None,
                "shot_id": s["shot_id"],
                "start": float(s["master_start"]),
                "end": float(s["master_end"]),
            }
        )

    # De-overlap tightly (prioritize earlier chunk end -> midpoint split)
    for i in range(1, len(raw)):
        if raw[i]["start"] < raw[i - 1]["end"]:
            mid = 0.5 * (raw[i]["start"] + raw[i - 1]["end"])
            raw[i - 1]["end"] = mid
            raw[i]["start"] = mid

    # Fill intro/bridge gaps with black placeholders until support videos are provided
    timeline: list[dict] = []
    cursor = 0.0
    for seg in raw:
        if seg["start"] - cursor >= 0.042:
            timeline.append({"kind": "black", "src": None, "shot_id": "GAP", "start": cursor, "end": seg["start"]})
        timeline.append(seg)
        cursor = seg["end"]
    if master_dur - cursor >= 0.042:
        timeline.append({"kind": "black", "src": None, "shot_id": "OUTRO", "start": cursor, "end": master_dur})

    # Snap exact frame counts
    total_frames = round(master_dur * FPS)
    fc = 0
    for i, seg in enumerate(timeline):
        fe = total_frames if i == len(timeline) - 1 else min(total_frames - (len(timeline) - 1 - i), max(fc + 1, round(seg["end"] * FPS)))
        seg["start"] = round(fc / FPS, 4)
        seg["end"] = round(fe / FPS, 4)
        seg["frames"] = fe - fc
        seg["dur"] = round((fe - fc) / FPS, 4)
        fc = fe
    return timeline


def main() -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    SEG_DIR.mkdir(parents=True, exist_ok=True)
    OVL_DIR.mkdir(parents=True, exist_ok=True)
    CHUNK_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MP4.parent.mkdir(parents=True, exist_ok=True)

    timing = json.loads(TIMING_JSON.read_text(encoding="utf-8"))
    manifest = json.loads(MANIFEST_JSON.read_text(encoding="utf-8"))
    master_dur = float(manifest["master_duration_sec"])

    timeline = build_timeline(manifest)
    ready_clips = sum(1 for s in timeline if s["kind"] == "clip")
    print(f"Timeline: {len(timeline)} segs | Rendered Colab clips={ready_clips}/{manifest['total_shots']}")

    for old in SEG_DIR.glob("*.mp4"):
        old.unlink()
    concat_lines: list[str] = []
    for idx, seg in enumerate(timeline):
        out_s = SEG_DIR / f"seg_{idx:03d}.mp4"
        if seg["kind"] == "clip" and seg["src"]:
            run([
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", seg["src"],
                "-frames:v", str(seg["frames"]),
                "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},format=yuv420p",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                "-pix_fmt", "yuv420p", "-an",
                "-video_track_timescale", "24000",
                str(out_s),
            ])
        else:
            run([
                "ffmpeg", "-y", "-loglevel", "error",
                "-f", "lavfi",
                "-i", f"color=c=black:s={W}x{H}:r={FPS}:d={seg['dur']:.5f}",
                "-frames:v", str(seg["frames"]),
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                "-pix_fmt", "yuv420p", "-an",
                "-video_track_timescale", "24000",
                str(out_s),
            ])
        concat_lines.append(f"file '{out_s}'")

    concat_txt = WORK_DIR / "segs_concat.txt"
    concat_txt.write_text("\n".join(concat_lines) + "\n", encoding="utf-8")
    base_mp4 = WORK_DIR / "base_nosub.mp4"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(base_mp4)])

    # Render overlays
    font_lyric = ImageFont.truetype(FONT_PATH, 48, index=FONT_REG_IDX)
    overlays: list[dict] = []

    title_png = OVL_DIR / "opening_title.png"
    make_opening_title_png(title_png)
    overlays.append({"path": title_png, "start": 0.4, "end": 3.8})

    for verse in timing["verses"]:
        vid = verse["id"]
        aka_png = OVL_DIR / f"aka_{vid}.png"
        make_aka_png(verse["name"], verse["aka"], aka_png)
        s0 = 4.2 if vid == "wukong" else verse["lines"][0]["master_start"]
        overlays.append({"path": aka_png, "start": s0, "end": s0 + 3.5})
        for ln in verse["lines"]:
            p = OVL_DIR / f"lyr_{vid}_{ln['line_no']:02d}.png"
            make_lyric_png(ln["lyric"], p, font_lyric)
            overlays.append({"path": p, "start": ln["master_start"], "end": ln["master_end"]})

    # Composite in 4 chunks
    bounds = [0.0, 57.5, 115.0, 175.0, master_dur]
    chunk_files: list[Path] = []
    for ci in range(4):
        c0, c1 = bounds[ci], bounds[ci + 1]
        c_dur = c1 - c0
        c_ovls = [o for o in overlays if o["end"] > c0 and o["start"] < c1]
        out_c = CHUNK_DIR / f"chunk_{ci}.mp4"
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{c0:.4f}", "-t", f"{c_dur:.4f}", "-i", str(base_mp4)]
        for o in c_ovls:
            cmd.extend(["-i", str(o["path"])])
        if c_ovls:
            fc_parts = []
            prev = "[0:v]"
            for k, o in enumerate(c_ovls, start=1):
                ls = max(0.0, o["start"] - c0)
                le = min(c_dur, o["end"] - c0)
                nxt = f"[v{k}]"
                fc_parts.append(f"{prev}[{k}:v]overlay=0:0:enable='between(t,{ls:.3f},{le:.3f})'{nxt}")
                prev = nxt
            cmd.extend(["-filter_complex", ";".join(fc_parts), "-map", prev])
        cmd.extend(["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-an", "-video_track_timescale", "24000", str(out_c)])
        run(cmd)
        chunk_files.append(out_c)

    # Append 3.5s black closing end card ("下一场 / 你想看谁？ / 评论区见！")
    end_png = OVL_DIR / "end_card.png"
    make_end_card_png(end_png)
    end_mp4 = CHUNK_DIR / "end_card.mp4"
    run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-loop", "1", "-t", "3.5", "-i", str(end_png),
        "-vf", f"scale={W}:{H},fps={FPS},format=yuv420p,fade=t=in:st=0:d=0.4,fade=t=out:st=2.8:d=0.7",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-an",
        "-video_track_timescale", "24000", str(end_mp4),
    ])
    chunk_files.append(end_mp4)

    c_txt = WORK_DIR / "chunks_concat.txt"
    c_txt.write_text("\n".join(f"file '{p}'" for p in chunk_files) + "\n", encoding="utf-8")
    merged = WORK_DIR / "merged_v4_nosound.mp4"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(c_txt), "-c", "copy", str(merged)])

    # Pad audio with 3.5s silence for the end card
    run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-i", str(merged),
        "-i", str(MASTER_WAV),
        "-map", "0:v:0", "-map", "1:a:0",
        "-af", "apad=pad_dur=3.5",
        "-c:v", "copy",
        "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        "-shortest",
        str(OUT_MP4),
    ])
    print(f"DONE: {OUT_MP4} ({OUT_MP4.stat().st_size / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
