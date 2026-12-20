#!/bin/zsh
set -euo pipefail

cd /Users/quanxingxiao/workspace/cineforge
export PYTHONUNBUFFERED=1

cleanup_gpu() {
  echo "[run_render] Ensuring Colab GPU session is stopped and released..."
  uv run cineforge stop --all || true
}
trap cleanup_gpu EXIT INT TERM

echo "[run_render] Starting Gugugaga Postgrad 10-shot render at $(date '+%Y-%m-%d %H:%M:%S')..."
caffeinate -i uv run cineforge render stories/gugugaga_postgrad/storyboard.json --gpu G4 --auto-stop

echo "[run_render] Building master fade-out & cold-open hook deliverables..."
uv run python - <<'PY'
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

story_dir = Path("stories/gugugaga_postgrad")
renders_dir = story_dir / "renders"
final_dir = story_dir / "final"

raw_final = final_dir / "gugugaga_postgrad_final.mp4"
shot_06 = renders_dir / "shot_06.mp4"
shot_07 = renders_dir / "shot_07.mp4"

hook_cheer_only = final_dir / "gugugaga_postgrad_hook_cheer_only.mp4"
hook_clip = final_dir / "gugugaga_postgrad_hook_clip.mp4"
master_fadeout = final_dir / "gugugaga_postgrad_master_fadeout.mp4"
master_with_hook = final_dir / "gugugaga_postgrad_master_with_hook.mp4"

def get_dur(p: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(p)],
        text=True,
    )
    return float(json.loads(out)["format"]["duration"])

# 1. Pure shot_07 cheer clip copy
if shot_07.is_file():
    shutil.copy2(shot_07, hook_cheer_only)

# 2. Combined high-energy hook clip: last 1.5s of shot_06 (376 score screen) + full shot_07 cheer
if shot_06.is_file() and shot_07.is_file():
    d06 = get_dur(shot_06)
    trim_start = max(0.0, round(d06 - 1.5, 3))
    with tempfile.TemporaryDirectory() as td:
        td_p = Path(td)
        s06_tail = td_p / "s06_tail.mp4"
        s07_norm = td_p / "s07_norm.mp4"
        concat_txt = td_p / "concat.txt"
        subprocess.run(
            [
                "ffmpeg", "-y", "-ss", str(trim_start), "-i", str(shot_06),
                "-vf", "scale=768:1344,fps=24,format=yuv420p",
                "-c:v", "libx264", "-crf", "16", "-preset", "fast",
                "-af", "aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2",
                str(s06_tail),
            ],
            check=True,
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(shot_07),
                "-vf", "scale=768:1344,fps=24,format=yuv420p",
                "-c:v", "libx264", "-crf", "16", "-preset", "fast",
                "-af", "aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2",
                str(s07_norm),
            ],
            check=True,
        )
        concat_txt.write_text(f"file '{s06_tail}'\nfile '{s07_norm}'\n", encoding="utf-8")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(hook_clip)],
            check=True,
        )

# 3. Chronological master with 0.8s tail warm fade-out
if raw_final.is_file():
    dur = get_dur(raw_final)
    fade_st = round(max(0.0, dur - 0.8), 3)
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(raw_final),
            "-vf", f"scale=768:1344,fps=24,fade=t=out:st={fade_st}:d=0.8,format=yuv420p",
            "-af", f"aresample=48000,afade=t=out:st={fade_st}:d=0.8",
            "-c:v", "libx264", "-crf", "16", "-preset", "slow",
            "-c:a", "aac", "-b:a", "192k", "-ac", "2",
            str(master_fadeout),
        ],
        check=True,
    )

# 4. Full master with cold-open hook prepended (0.35s dip-to-black flashback into shot_01)
if hook_clip.is_file() and master_fadeout.is_file():
    hdur = get_dur(hook_clip)
    hfade = round(max(0.0, hdur - 0.35), 3)
    with tempfile.TemporaryDirectory() as td:
        td_p = Path(td)
        hook_dipped = td_p / "hook_dipped.mp4"
        concat_txt = td_p / "master_concat.txt"
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(hook_clip),
                "-vf", f"scale=768:1344,fps=24,fade=t=out:st={hfade}:d=0.35,format=yuv420p",
                "-af", f"aresample=48000,afade=t=out:st={hfade}:d=0.35",
                "-c:v", "libx264", "-crf", "16", "-preset", "slow",
                "-c:a", "aac", "-b:a", "192k", "-ac", "2",
                str(hook_dipped),
            ],
            check=True,
        )
        concat_txt.write_text(f"file '{hook_dipped}'\nfile '{master_fadeout.resolve()}'\n", encoding="utf-8")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(master_with_hook)],
            check=True,
        )

print("[run_render] Exported deliverables:")
for p in (hook_clip, hook_cheer_only, master_fadeout, master_with_hook):
    if p.is_file():
        print(f"  - {p} ({get_dur(p):.2f}s)")
PY

echo "[run_render] All tasks complete at $(date '+%Y-%m-%d %H:%M:%S')."
