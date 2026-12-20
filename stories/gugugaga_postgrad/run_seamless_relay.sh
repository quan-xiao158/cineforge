#!/bin/zsh
set -euo pipefail

cd /Users/quanxingxiao/workspace/cineforge
export PYTHONUNBUFFERED=1

cleanup_gpu() {
  echo "[seamless_relay] Ensuring Colab GPU session is stopped and released..."
  uv run cineforge stop --all || true
}
trap cleanup_gpu EXIT INT TERM

echo ""
echo "=================================================================="
echo "[seamless_relay] Hot-relay activated at $(date '+%Y-%m-%d %H:%M:%S'):"
echo "  1) Completing in-flight shot_10 on warm G4 without shutdown;"
echo "  2) Seamlessly re-rendering upgraded shot_03, shot_04, shot_07, shot_08 (0s model reload);"
echo "  3) Re-stitching all 10 shots + Hook/Master MP4s + auto-releasing G4 GPU."
echo "=================================================================="

# Step 1: Finish polling & downloading in-flight shot_10 without losing progress
uv run python - <<'PY'
import time
from pathlib import Path
from h3studio.colab_bridge import download_file, exec_python_file

session_name = "h3-studio"
resume_script = Path("stories/gugugaga_postgrad/.build/resume_active_shot_10.py")
local_s10 = Path("stories/gugugaga_postgrad/renders/shot_10.mp4")

if not local_s10.is_file() or local_s10.stat().st_size == 0:
    print("[seamless_relay] Resuming in-flight shot_10 on warm G4...")
    while True:
        res = exec_python_file(session_name, resume_script, timeout=300)
        if "H3_RENDER_DONE=" in res.stdout:
            for line in res.stdout.splitlines():
                if line.strip():
                    print(f"  {line}")
            break
        if "H3_RENDER_RUNNING=" in res.stdout:
            for line in res.stdout.splitlines():
                if line.startswith("[h3-render]") or line.startswith("H3_RENDER_RUNNING="):
                    print(f"  {line}")
            time.sleep(2)
            continue
        raise RuntimeError(f"Unexpected output while resuming shot_10:\n{res.stdout}")
    download_file(session_name, "/content/h3_outputs/shot_10.mp4", local_s10)
    print(f"[seamless_relay] Downloaded {local_s10.resolve()}")
else:
    print(f"[seamless_relay] shot_10.mp4 already downloaded ({local_s10.stat().st_size} bytes).")
PY

# Step 2: Seamlessly render upgraded shot_03, shot_04, shot_07, shot_08 on the same warm G4, re-stitch & auto-stop
echo "[seamless_relay] Launching warm-GPU reshoot for shot_03,shot_04,shot_07,shot_08..."
caffeinate -i uv run cineforge render stories/gugugaga_postgrad/storyboard.json --shots shot_03,shot_04,shot_07,shot_08 --gpu G4 --auto-stop

# Step 3: Build final master fade-out & cold-open hook deliverables
echo "[seamless_relay] Building master fade-out & cold-open hook deliverables..."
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

if shot_07.is_file():
    shutil.copy2(shot_07, hook_cheer_only)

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

print("[seamless_relay] Exported updated deliverables:")
for p in (hook_clip, hook_cheer_only, master_fadeout, master_with_hook):
    if p.is_file():
        print(f"  - {p} ({get_dur(p):.2f}s)")
PY

echo "[seamless_relay] All 10 shots + reshoots + masters complete at $(date '+%Y-%m-%d %H:%M:%S')."
