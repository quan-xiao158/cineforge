"""Assemble the full 233.279s 1920x1080@24fps rough-cut MV preview:
- Places all 25 approved 1080p Flow clips (audio stripped) on exact lyric/beat windows
- Fills ungenerated Colab InfiniteTalk lip-sync slots with pure black (#000000)
- Renders crisp bottom-centered gold Songti SC Bold single-line lyrics (64 lines)
- Renders 4 bottom-left two-line gold `aka` character entrance nameplates
- Muxes locked 4-character master WAV over the entire timeline with 0.8s tail fade
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("/Users/quanxingxiao/workspace/cineforge")
STORY_DIR = ROOT / "stories" / "xiyou_diss_battle"
FLOW_DIR = STORY_DIR / "assets" / "flow_videos_1080p"
TIMING_JSON = STORY_DIR / "full_mv_timing.json"
EDL_JSON = STORY_DIR / "rough_cut_edl.json"
MASTER_WAV = ROOT / "flow_outputs" / "music" / "xiyou_reboot_v1" / "西游Cypher_新说唱雾化转场_四人完整母带.wav"
OUT_MP4 = STORY_DIR / "renders" / "xiyou_rough_cut_v1_black_placeholders.mp4"

WORK_DIR = Path("/Users/quanxingxiao/.gemini/antigravity/brain/2937a8af-4e3c-4409-ae50-ea0b7c5c2778/scratch/rough_cut_build")
SEG_DIR = WORK_DIR / "segs"
OVL_DIR = WORK_DIR / "overlays"
CHUNK_DIR = WORK_DIR / "chunks"

FONT_PATH = "/System/Library/Fonts/Supplemental/Songti.ttc"
FONT_BOLD_IDX = 1   # ('Songti SC', 'Bold')
FONT_BLACK_IDX = 0  # ('Songti SC', 'Black')

FPS = 24
W, H = 1920, 1080
GOLD = (247, 209, 84, 255)      # #F7D154 bright gold
GOLD_DIM = (232, 188, 72, 255)  # warm gold for aka line
BLACK_A = (0, 0, 0, 215)
SHADOW_A = (0, 0, 0, 190)


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True)


def line_map(verse: dict) -> dict[int, dict]:
    return {int(ln["line_no"]): ln for ln in verse["lines"]}


def add_clip_window(
    windows: list[dict],
    clip_durs: dict[str, float],
    clip_name: str,
    t_start: float,
    t_end: float,
    src_in: float = 0.0,
    note: str = "",
) -> None:
    t_start = max(0.0, round(t_start, 3))
    t_end = round(t_end, 3)
    if t_end <= t_start + 0.05:
        return
    max_src = clip_durs[clip_name] - src_in
    if max_src <= 0.05:
        raise ValueError(f"{clip_name} src_in={src_in} exceeds duration {clip_durs[clip_name]}")
    if t_end - t_start > max_src:
        t_end = round(t_start + max_src, 3)
    windows.append(
        {
            "kind": "clip",
            "clip": clip_name,
            "start": t_start,
            "end": t_end,
            "src_in": round(src_in, 3),
            "note": note,
        }
    )


def build_edl(timing: dict, clip_durs: dict[str, float]) -> list[dict]:
    master_dur = float(timing["master_duration_sec"])
    by_id = {v["id"]: v for v in timing["verses"]}
    wk = line_map(by_id["wukong"])
    bj = line_map(by_id["bajie"])
    tg = line_map(by_id["tang"])
    ss = line_map(by_id["shaseng"])

    raw: list[dict] = []

    # Intro (0.000 -> Wukong L01 start ~6.044)
    wk_start = wk[1]["master_start"]
    add_clip_window(raw, clip_durs, "V01.mp4", 0.000, 2.400, 0.0, "Intro wide arena")
    add_clip_window(raw, clip_durs, "V02.mp4", 2.400, 4.200, 0.0, "Intro Tudi Gong DJ")
    add_clip_window(raw, clip_durs, "V03.mp4", 4.200, wk_start, 0.80, "Wukong entrance spotlight")

    # #1 Wukong (L01..L16)
    add_clip_window(raw, clip_durs, "V04.mp4", max(wk[3]["master_start"] + 1.5, wk[3]["master_end"] - 2.2), wk[3]["master_end"], 0.4, "Wukong L03 Jade Emperor")
    add_clip_window(raw, clip_durs, "V05.mp4", max(wk[6]["master_start"] + 1.1, wk[6]["master_end"] - 2.0), wk[6]["master_end"], 0.2, "Wukong L06 three crew reaction")
    l09_mid = 0.5 * (wk[9]["master_start"] + wk[9]["master_end"])
    add_clip_window(raw, clip_durs, "V06.mp4", wk[9]["master_start"], l09_mid, 0.0, "Wukong L09a Tang flustered")
    add_clip_window(raw, clip_durs, "V07.mp4", l09_mid, wk[9]["master_end"], 0.6, "Wukong L09b Baigujing")
    add_clip_window(raw, clip_durs, "V06.mp4", wk[12]["master_start"], min(wk[12]["master_end"], wk[12]["master_start"] + 2.72), 1.25, "Wukong L12 Tang sweating")
    # CRITICAL TRIM: V08 src_in=0.90 skips 0-0.5s bowl teleport!
    add_clip_window(raw, clip_durs, "V08.mp4", wk[13]["master_start"], min(wk[13]["master_end"], wk[13]["master_start"] + 3.10), 0.90, "Wukong L13 Bajie slacking (trimmed >=0.9s)")
    add_clip_window(raw, clip_durs, "V09.mp4", wk[14]["master_start"], min(wk[14]["master_end"], wk[14]["master_start"] + 3.90), 0.0, "Wukong L14 Shaseng statue")
    wk_v10_end = min(wk[16]["master_end"] + 0.4, bj[1]["master_start"] - 2.5)
    add_clip_window(raw, clip_durs, "V10.mp4", wk[16]["master_end"] - 2.6, wk_v10_end, 0.0, "Wukong L16 Bull Demon & Red Boy hype")

    # Bridge 1 (instrumental transition between Wukong & Bajie)
    b1_s, b1_e = wk_v10_end, bj[1]["master_start"]
    if b1_e - b1_s > 0.6:
        mid = b1_s + min(2.8, 0.55 * (b1_e - b1_s))
        add_clip_window(raw, clip_durs, "V02.mp4", b1_s, mid, 1.2, "Bridge 1 Tudi Gong DJ")
        add_clip_window(raw, clip_durs, "V01.mp4", mid, min(b1_e, mid + 3.0), 0.0, "Bridge 1 crowd hype")

    # #2 Bajie (L01..L16)
    add_clip_window(raw, clip_durs, "V11.mp4", bj[2]["master_start"], min(bj[2]["master_end"], bj[2]["master_start"] + 3.0), 0.0, "Bajie L02 Wukong annoyed")
    add_clip_window(raw, clip_durs, "V12.mp4", bj[6]["master_start"], min(bj[6]["master_end"], bj[6]["master_start"] + 3.0), 0.0, "Bajie L06 Princess Iron Fan")
    l09_bj_s = bj[9]["master_start"] + 0.8
    add_clip_window(raw, clip_durs, "V13.mp4", l09_bj_s, min(bj[10]["master_end"], l09_bj_s + 3.0), 0.0, "Bajie L09-10 Queen of Women's Kingdom")
    # CRITICAL TRIM: V14 dur <= 2.50s avoids Tang grin at 3.0s!
    add_clip_window(raw, clip_durs, "V14.mp4", bj[11]["master_start"], min(bj[11]["master_end"], bj[11]["master_start"] + 2.50), 0.0, "Bajie L11 diss Tang (capped <=2.5s)")
    add_clip_window(raw, clip_durs, "V15.mp4", bj[13]["master_start"], min(bj[13]["master_end"], bj[13]["master_start"] + 3.0), 0.0, "Bajie L13 diss Shaseng")
    bj_v16_s = max(bj[16]["master_start"], bj[16]["master_end"] - 3.6)
    bj_v16_e = min(bj_v16_s + 4.0, tg[1]["master_start"] - 2.5)
    add_clip_window(raw, clip_durs, "V16.mp4", bj_v16_s, bj_v16_e, 0.0, "Bajie L16 finale hype")

    # Bridge 2 (Bajie -> Tang)
    b2_s, b2_e = bj_v16_e, tg[1]["master_start"]
    if b2_e - b2_s > 0.6:
        mid = b2_s + min(3.2, 0.55 * (b2_e - b2_s))
        add_clip_window(raw, clip_durs, "V02.mp4", b2_s, mid, 0.5, "Bridge 2 Tudi Gong DJ")
        add_clip_window(raw, clip_durs, "V01.mp4", mid, min(b2_e, mid + 3.0), 0.0, "Bridge 2 wide arena")

    # #3 Tang (L01..L16)
    add_clip_window(raw, clip_durs, "V17.mp4", tg[2]["master_start"], min(tg[2]["master_end"], tg[2]["master_start"] + 3.0), 0.0, "Tang L02 Rulai")
    t_v18_s = tg[5]["master_end"] - 0.5
    add_clip_window(raw, clip_durs, "V18.mp4", t_v18_s, min(tg[6]["master_end"] + 0.3, t_v18_s + 3.8), 0.0, "Tang L05-06 Wukong headache")
    add_clip_window(raw, clip_durs, "V19.mp4", tg[9]["master_start"], min(tg[9]["master_end"], tg[9]["master_start"] + 3.0), 0.0, "Tang L09 Chang'e v2")
    add_clip_window(raw, clip_durs, "V20.mp4", tg[11]["master_start"], min(tg[11]["master_end"], tg[11]["master_start"] + 3.0), 0.0, "Tang L11 diss Bajie")
    tg_v21_e = min(tg[16]["master_start"] + 4.0, tg[16]["master_end"] + 0.5, ss[1]["master_start"] - 2.0)
    add_clip_window(raw, clip_durs, "V21.mp4", tg[16]["master_start"], tg_v21_e, 0.0, "Tang L16 boss command")

    # Bridge 3 (Tang -> Shaseng)
    b3_s, b3_e = tg_v21_e, ss[1]["master_start"]
    if b3_e - b3_s > 0.6:
        mid = b3_s + min(3.2, 0.55 * (b3_e - b3_s))
        add_clip_window(raw, clip_durs, "V02.mp4", b3_s, mid, 0.0, "Bridge 3 Tudi Gong DJ")
        add_clip_window(raw, clip_durs, "V10.mp4", mid, min(b3_e, mid + 3.0), 0.0, "Bridge 3 Bull Demon hype")

    # #4 Shaseng (L01..L16 -> master_dur)
    add_clip_window(raw, clip_durs, "V22.mp4", ss[3]["master_start"], min(ss[4]["master_end"], ss[3]["master_start"] + 3.0), 0.0, "Shaseng L03-04 Wukong/Bajie shocked")
    add_clip_window(raw, clip_durs, "V23.mp4", ss[7]["master_start"], min(ss[7]["master_end"], ss[7]["master_start"] + 3.0), 0.0, "Shaseng L07 OTS Tang terrified")
    add_clip_window(raw, clip_durs, "V24.mp4", ss[14]["master_start"], min(ss[14]["master_end"] + 0.5, ss[14]["master_start"] + 4.0), 0.0, "Shaseng L14 kick luggage chest")
    v25_s = max(ss[16]["master_end"] - 2.2, master_dur - 3.0)
    add_clip_window(raw, clip_durs, "V25.mp4", v25_s, master_dur, 0.0, "Finale 4-crew wide pullback")

    # Sort and de-overlap clip windows cleanly
    raw.sort(key=lambda x: (x["start"], x["end"]))
    cleaned: list[dict] = []
    for w in raw:
        if cleaned and w["start"] < cleaned[-1]["end"]:
            w["start"] = cleaned[-1]["end"]
        if w["end"] - w["start"] < 0.08:
            continue
        cleaned.append(w)

    # Fill every gap with explicit black placeholder segments
    edl: list[dict] = []
    cursor = 0.0
    for w in cleaned:
        if w["start"] - cursor >= 0.042:
            edl.append(
                {
                    "kind": "black",
                    "clip": None,
                    "start": round(cursor, 3),
                    "end": round(w["start"], 3),
                    "src_in": 0.0,
                    "note": "Colab InfiniteTalk lip-sync placeholder",
                }
            )
        edl.append(w)
        cursor = w["end"]
    if master_dur - cursor >= 0.042:
        edl.append(
            {
                "kind": "black",
                "clip": None,
                "start": round(cursor, 3),
                "end": round(master_dur, 3),
                "src_in": 0.0,
                "note": "Colab InfiniteTalk lip-sync placeholder",
            }
        )

    # Convert to exact frame-snapped contiguous durations matching master_dur
    total_frames = round(master_dur * FPS)
    frame_cursor = 0
    for i, seg in enumerate(edl):
        if i == len(edl) - 1:
            f_end = total_frames
        else:
            f_end = max(frame_cursor + 1, round(seg["end"] * FPS))
            f_end = min(total_frames - (len(edl) - 1 - i), f_end)
        seg["start"] = round(frame_cursor / FPS, 4)
        seg["end"] = round(f_end / FPS, 4)
        seg["frames"] = f_end - frame_cursor
        seg["dur"] = round((f_end - frame_cursor) / FPS, 4)
        if seg["kind"] == "clip":
            max_dur = clip_durs[seg["clip"]] - seg["src_in"]
            if seg["dur"] > max_dur:
                # Back off src_in slightly only if safe (except V08 where src_in>=0.90 is sacred)
                raise RuntimeError(
                    f"Segment {seg['clip']} dur {seg['dur']:.3f}s exceeds available {max_dur:.3f}s (src_in={seg['src_in']})"
                )
        frame_cursor = f_end

    return edl


def make_lyric_png(text: str, out_path: Path, font: ImageFont.FreeTypeFont) -> None:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # Auto-shrink slightly if a long line exceeds 1720px
    f = font
    bbox = draw.textbbox((0, 0), text, font=f, stroke_width=3)
    tw = bbox[2] - bbox[0]
    if tw > 1720:
        scale_sz = max(34, int(f.size * 1720 / tw))
        f = ImageFont.truetype(FONT_PATH, scale_sz, index=FONT_BOLD_IDX)
        bbox = draw.textbbox((0, 0), text, font=f, stroke_width=3)
        tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = (W - tw) // 2
    y = 955 - th // 2
    # Soft drop shadow
    draw.text((x + 3, y + 4), text, font=f, fill=SHADOW_A, stroke_width=4, stroke_fill=SHADOW_A)
    # Main bright gold serif text with crisp dark outline
    draw.text((x, y), text, font=f, fill=GOLD, stroke_width=3, stroke_fill=BLACK_A)
    img.save(out_path, "PNG")


def make_aka_png(name: str, aka: str, out_path: Path) -> None:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    f_name = ImageFont.truetype(FONT_PATH, 58, index=FONT_BLACK_IDX)
    f_aka = ImageFont.truetype(FONT_PATH, 34, index=FONT_BOLD_IDX)
    x0, y0 = 96, 760
    # Accent gold vertical bar
    draw.rectangle([x0 - 20, y0 + 8, x0 - 12, y0 + 114], fill=GOLD)
    draw.text((x0 + 3, y0 + 4), name, font=f_name, fill=SHADOW_A, stroke_width=3, stroke_fill=SHADOW_A)
    draw.text((x0, y0), name, font=f_name, fill=GOLD, stroke_width=2, stroke_fill=BLACK_A)
    y1 = y0 + 70
    draw.text((x0 + 2, y1 + 3), aka, font=f_aka, fill=SHADOW_A, stroke_width=2, stroke_fill=SHADOW_A)
    draw.text((x0, y1), aka, font=f_aka, fill=GOLD_DIM, stroke_width=2, stroke_fill=BLACK_A)
    img.save(out_path, "PNG")


def render_segments(edl: list[dict]) -> Path:
    SEG_DIR.mkdir(parents=True, exist_ok=True)
    for old in SEG_DIR.glob("*.mp4"):
        old.unlink()

    concat_lines: list[str] = []
    for idx, seg in enumerate(edl):
        seg_mp4 = SEG_DIR / f"seg_{idx:03d}.mp4"
        frames = int(seg["frames"])
        if seg["kind"] == "black":
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-f", "lavfi",
                "-i", f"color=c=black:s={W}x{H}:r={FPS}:d={seg['dur']:.5f}",
                "-frames:v", str(frames),
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                "-pix_fmt", "yuv420p", "-an",
                "-video_track_timescale", "24000",
                str(seg_mp4),
            ]
        else:
            src = FLOW_DIR / seg["clip"]
            vf = f"scale={W}:{H}:flags=lanczos,fps={FPS},format=yuv420p"
            if idx == len(edl) - 1:
                fade_start = max(0.0, seg["dur"] - 0.80)
                vf += f",fade=t=out:st={fade_start:.3f}:d=0.80"
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-ss", f"{seg['src_in']:.4f}",
                "-i", str(src),
                "-frames:v", str(frames),
                "-vf", vf,
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                "-pix_fmt", "yuv420p", "-an",
                "-video_track_timescale", "24000",
                str(seg_mp4),
            ]
        run(cmd)
        concat_lines.append(f"file '{seg_mp4}'")

    concat_txt = WORK_DIR / "segs_concat.txt"
    concat_txt.write_text("\n".join(concat_lines) + "\n", encoding="utf-8")
    base_mp4 = WORK_DIR / "base_nosub.mp4"
    run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c", "copy",
        str(base_mp4),
    ])
    return base_mp4


def composite_overlays_chunked(base_mp4: Path, overlays: list[dict], master_dur: float) -> Path:
    """Composite overlays in 4 time-window chunks (~17 overlays each) then concat."""
    CHUNK_DIR.mkdir(parents=True, exist_ok=True)
    for old in CHUNK_DIR.glob("*.mp4"):
        old.unlink()

    bounds = [0.0, 57.5, 115.0, 175.0, master_dur]
    chunk_files: list[Path] = []
    for ci in range(4):
        c0, c1 = bounds[ci], bounds[ci + 1]
        c_dur = c1 - c0
        c_ovls = [o for o in overlays if o["end"] > c0 and o["start"] < c1]
        out_chunk = CHUNK_DIR / f"chunk_{ci}.mp4"
        cmd = [
            "ffmpeg", "-y", "-loglevel", "error",
            "-ss", f"{c0:.4f}", "-t", f"{c_dur:.4f}",
            "-i", str(base_mp4),
        ]
        for o in c_ovls:
            cmd.extend(["-i", str(o["path"])])
        if c_ovls:
            fc_parts: list[str] = []
            prev = "[0:v]"
            for k, o in enumerate(c_ovls, start=1):
                ls = max(0.0, o["start"] - c0)
                le = min(c_dur, o["end"] - c0)
                nxt = f"[v{k}]"
                fc_parts.append(f"{prev}[{k}:v]overlay=0:0:enable='between(t,{ls:.3f},{le:.3f})'{nxt}")
                prev = nxt
            cmd.extend(["-filter_complex", ";".join(fc_parts), "-map", prev])
        cmd.extend([
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            "-pix_fmt", "yuv420p", "-an",
            "-video_track_timescale", "24000",
            str(out_chunk),
        ])
        run(cmd)
        chunk_files.append(out_chunk)
        print(f"  Chunk {ci} ({c0:.1f}-{c1:.1f}s): {len(c_ovls)} overlays done")

    concat_txt = WORK_DIR / "chunks_concat.txt"
    concat_txt.write_text("\n".join(f"file '{p}'" for p in chunk_files) + "\n", encoding="utf-8")
    merged = WORK_DIR / "with_overlays_nosound.mp4"
    run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c", "copy",
        str(merged),
    ])
    return merged


def main() -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    OVL_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MP4.parent.mkdir(parents=True, exist_ok=True)

    timing = json.loads(TIMING_JSON.read_text(encoding="utf-8"))
    master_dur = float(timing["master_duration_sec"])

    # Verify all 25 Flow 1080p clips exist and read exact durations
    clip_durs: dict[str, float] = {}
    for i in range(1, 26):
        name = f"V{i:02d}.mp4"
        path = FLOW_DIR / name
        if not path.exists():
            raise FileNotFoundError(f"Missing Flow 1080p clip: {path}")
        clip_durs[name] = probe_duration(path)

    edl = build_edl(timing, clip_durs)
    used_clips = sorted({s["clip"] for s in edl if s["kind"] == "clip"})
    missing_clips = [f"V{i:02d}.mp4" for i in range(1, 26) if f"V{i:02d}.mp4" not in used_clips]
    if missing_clips:
        raise RuntimeError(f"Unused Flow clips in EDL: {missing_clips}")

    flow_sec = sum(s["dur"] for s in edl if s["kind"] == "clip")
    black_sec = sum(s["dur"] for s in edl if s["kind"] == "black")
    edl_payload = {
        "master_duration_sec": master_dur,
        "fps": FPS,
        "flow_clips_used": len(used_clips),
        "flow_coverage_sec": round(flow_sec, 3),
        "black_placeholder_sec": round(black_sec, 3),
        "segments": edl,
    }
    EDL_JSON.write_text(json.dumps(edl_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"EDL saved: {len(edl)} segments | Flow={flow_sec:.2f}s ({len(used_clips)}/25 clips) | Black={black_sec:.2f}s | Total={flow_sec+black_sec:.3f}s")

    # Render overlays
    print("Rendering 64 gold Songti serif lyrics + 4 aka nameplates...")
    font_lyric = ImageFont.truetype(FONT_PATH, 50, index=FONT_BOLD_IDX)
    overlays: list[dict] = []
    for verse in timing["verses"]:
        vid = verse["id"]
        # aka nameplate on entrance (3.5s starting slightly before verse L01 for Wukong)
        aka_start = 4.20 if vid == "wukong" else verse["lines"][0]["master_start"]
        aka_png = OVL_DIR / f"aka_{vid}.png"
        make_aka_png(verse["name"], verse["aka"], aka_png)
        overlays.append({"path": aka_png, "start": aka_start, "end": aka_start + 3.5})

        for ln in verse["lines"]:
            p = OVL_DIR / f"lyr_{vid}_{ln['line_no']:02d}.png"
            make_lyric_png(ln["lyric"], p, font_lyric)
            overlays.append({"path": p, "start": ln["master_start"], "end": ln["master_end"]})

    print(f"Rendering {len(edl)} base segments...")
    base_mp4 = render_segments(edl)

    print(f"Compositing {len(overlays)} overlays in 4 chunks...")
    merged = composite_overlays_chunked(base_mp4, overlays, master_dur)

    print("Muxing locked 4-character master WAV...")
    run([
        "ffmpeg", "-y", "-loglevel", "error",
        "-i", str(merged),
        "-i", str(MASTER_WAV),
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy",
        "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        "-shortest",
        str(OUT_MP4),
    ])
    print(f"DONE: {OUT_MP4} ({OUT_MP4.stat().st_size / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
