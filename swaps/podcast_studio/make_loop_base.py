#!/usr/bin/env python3
"""Build an arbitrary-duration seamless-loop silent MP4 from a ~5s podcast base clip.

Usage:
    uv run python swaps/podcast_studio/make_loop_base.py \
        --input base_5s.mp4 \
        --audio ep01.wav \
        --output ep01_loop_base.mp4 \
        --mode pingpong
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path


def run(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, check=True, text=True, capture_output=True)


def probe_video_info(path: Path) -> tuple[float, int]:
    res = run([
        "ffprobe",
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=nb_frames,r_frame_rate,duration:format=duration",
        "-of", "json",
        str(path),
    ])
    data = json.loads(res.stdout)
    streams = data.get("streams") or []
    fmt = data.get("format") or {}
    stream = streams[0] if streams else {}
    duration = float(stream.get("duration") or fmt.get("duration") or 0.0)
    nb_frames_raw = stream.get("nb_frames")
    if nb_frames_raw and str(nb_frames_raw).isdigit():
        nb_frames = int(nb_frames_raw)
    else:
        nb_frames = 0
    return duration, nb_frames


def probe_audio_duration(path: Path) -> float:
    res = run([
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(path),
    ])
    return float(res.stdout.strip())


def normalize_cfr_silent(src: Path, dst: Path, fps: int) -> tuple[float, int]:
    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(src),
        "-an",
        "-vf", f"fps={fps},scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-vsync", "cfr",
        str(dst),
    ])
    return probe_video_info(dst)


def build_pingpong(norm_src: Path, nb_frames: int, target_duration: float, fps: int, out_path: Path) -> None:
    if nb_frames <= 3:
        # Too short to trim turnaround frames safely; use plain reverse concat.
        rev_filter = "[0:v]reverse[r];[0:v][r]concat=n=2:v=1:a=0[cycle]"
    else:
        # Drop first and last frame of the reversed segment so turnaround has zero double-frame pause.
        rev_filter = (
            f"[0:v]trim=start_frame=1:end_frame={nb_frames - 1},setpts=PTS-STARTPTS,reverse[r];"
            "[0:v][r]concat=n=2:v=1:a=0[cycle]"
        )
    with tempfile.TemporaryDirectory(prefix="loop_pp_") as tmp:
        cycle_mp4 = Path(tmp) / "cycle.mp4"
        run([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(norm_src),
            "-filter_complex", rev_filter,
            "-map", "[cycle]",
            "-an",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "16",
            "-pix_fmt", "yuv420p",
            "-r", str(fps),
            str(cycle_mp4),
        ])
        run([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-stream_loop", "-1",
            "-i", str(cycle_mp4),
            "-t", f"{target_duration:.3f}",
            "-an",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "17",
            "-pix_fmt", "yuv420p",
            "-r", str(fps),
            "-movflags", "+faststart",
            str(out_path),
        ])


def build_crossfade(
    norm_src: Path,
    clip_duration: float,
    target_duration: float,
    fps: int,
    fade_sec: float,
    out_path: Path,
) -> None:
    effective_fade = min(fade_sec, max(0.05, clip_duration * 0.25))
    step = max(0.1, clip_duration - effective_fade)
    copies = max(1, math.ceil((target_duration + effective_fade) / step))
    if copies == 1:
        run([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(norm_src),
            "-t", f"{target_duration:.3f}",
            "-an",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "17",
            "-pix_fmt", "yuv420p",
            "-r", str(fps),
            "-movflags", "+faststart",
            str(out_path),
        ])
        return

    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for _ in range(copies):
        cmd.extend(["-i", str(norm_src)])

    filters: list[str] = []
    prev_label = "0:v"
    for idx in range(1, copies):
        offset = round(idx * step, 4)
        out_label = f"xf{idx}"
        filters.append(
            f"[{prev_label}][{idx}:v]xfade=transition=fade:duration={effective_fade:.4f}:offset={offset}[{out_label}]"
        )
        prev_label = out_label

    cmd.extend([
        "-filter_complex", ";".join(filters),
        "-map", f"[{prev_label}]",
        "-t", f"{target_duration:.3f}",
        "-an",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "17",
        "-pix_fmt", "yuv420p",
        "-r", str(fps),
        "-movflags", "+faststart",
        str(out_path),
    ])
    run(cmd)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Expand a ~5s static talking-head clip into an exact-duration seamless-loop silent MP4."
    )
    parser.add_argument("--input", "-i", type=Path, required=True, help="Source ~5s base MP4.")
    parser.add_argument("--output", "-o", type=Path, required=True, help="Output seamless-loop MP4 path.")
    parser.add_argument("--duration", "-d", type=float, default=None, help="Target duration in seconds.")
    parser.add_argument("--audio", "-a", type=Path, default=None, help="Optional audio file to auto-match duration.")
    parser.add_argument("--pad", type=float, default=0.4, help="Tail padding seconds when using --audio (default: 0.4).")
    parser.add_argument("--mode", choices=("pingpong", "crossfade"), default="pingpong", help="Looping mode.")
    parser.add_argument("--fps", type=int, default=25, help="Constant output frame rate (default: 25 for MuseTalk).")
    parser.add_argument("--fade", type=float, default=0.35, help="Crossfade duration in seconds (default: 0.35).")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if not args.input.is_file():
        print(f"ERROR: Input video not found: {args.input}", file=sys.stderr)
        return 2

    if args.duration is None and args.audio is None:
        print("ERROR: Specify either --duration or --audio.", file=sys.stderr)
        return 2

    target_duration = args.duration
    if args.audio is not None:
        if not args.audio.is_file():
            print(f"ERROR: Audio file not found: {args.audio}", file=sys.stderr)
            return 2
        target_duration = probe_audio_duration(args.audio) + args.pad

    assert target_duration is not None
    if target_duration <= 0:
        print(f"ERROR: Invalid target duration: {target_duration}", file=sys.stderr)
        return 2

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="loop_norm_") as tmp:
        norm_mp4 = Path(tmp) / "norm.mp4"
        clip_dur, nb_frames = normalize_cfr_silent(args.input, norm_mp4, args.fps)
        if args.mode == "pingpong":
            build_pingpong(norm_mp4, nb_frames, target_duration, args.fps, args.output)
        else:
            build_crossfade(norm_mp4, clip_dur, target_duration, args.fps, args.fade, args.output)

    out_dur, out_frames = probe_video_info(args.output)
    print(f"OK mode={args.mode} duration={out_dur:.3f}s frames={out_frames} fps={args.fps} out={args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
