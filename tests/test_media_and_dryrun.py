"""Integration tests for ffmpeg media helpers, CLI dry-run, and non-blocking auth status."""

from __future__ import annotations

import subprocess
import time
from pathlib import Path

from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.media import extract_frame, ffmpeg_bin, probe_media, stitch_videos

REPO_ROOT = Path(__file__).resolve().parent.parent


def _make_synthetic_clip(out_mp4: Path, color: str, with_audio: bool, duration: float = 1.0) -> None:
    ff = ffmpeg_bin()
    cmd = [
        ff,
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c={color}:s=320x240:r=24:d={duration}",
    ]
    if with_audio:
        cmd.extend(
            [
                "-f",
                "lavfi",
                "-i",
                f"sine=frequency=440:sample_rate=32000:duration={duration}",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
            ]
        )
    else:
        cmd.extend(["-c:v", "libx264", "-pix_fmt", "yuv420p"])
    cmd.append(str(out_mp4))
    subprocess.run(cmd, capture_output=True, text=True, check=True)


def test_extract_frame_and_stitch_mixed_audio(tmp_path: Path) -> None:
    clip1 = tmp_path / "clip1.mp4"
    clip2 = tmp_path / "clip2_silent.mp4"
    _make_synthetic_clip(clip1, "blue", with_audio=True, duration=1.0)
    _make_synthetic_clip(clip2, "red", with_audio=False, duration=1.0)

    first_png = extract_frame(clip1, tmp_path / "first.png", position="first")
    last_png = extract_frame(clip2, tmp_path / "last.png", position="last")
    assert first_png.is_file() and first_png.stat().st_size > 0
    assert last_png.is_file() and last_png.stat().st_size > 0

    stitched = stitch_videos([clip1, clip2], tmp_path / "final.mp4", width=640, height=360, fps=24)
    info = probe_media(stitched)
    assert info["width"] == 640
    assert info["height"] == 360
    assert info["has_audio"] is True
    assert 1.8 <= info["duration"] <= 2.3


def test_cli_validate_summary_and_dry_run() -> None:
    runner = CliRunner()
    demo_sb = REPO_ROOT / "stories/demo_cyber_cat/storyboard.json"

    res_val = runner.invoke(app, ["validate", str(demo_sb)])
    assert res_val.exit_code == 0, res_val.output
    assert "validated cleanly" in res_val.output

    res_sum = runner.invoke(app, ["summary", str(demo_sb)])
    assert res_sum.exit_code == 0, res_sum.output
    assert "shot_01" in res_sum.output
    assert "shot_03" in res_sum.output

    res_dry = runner.invoke(app, ["render", str(demo_sb), "--dry-run"])
    assert res_dry.exit_code == 0, res_dry.output
    build_dir = REPO_ROOT / "stories/demo_cyber_cat/.build"
    assert (build_dir / "bootstrap.py").is_file()
    for sid in ("shot_01", "shot_02", "shot_03"):
        assert (build_dir / f"{sid}_prompt.json").is_file()


def test_auth_status_is_nonblocking() -> None:
    runner = CliRunner()
    t0 = time.monotonic()
    res = runner.invoke(app, ["auth-status"])
    elapsed = time.monotonic() - t0
    assert elapsed < 5.0
    assert res.exit_code in (0, 2)
