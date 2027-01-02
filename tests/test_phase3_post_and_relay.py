"""Tests for Phase 3: declarative post-production engine, cost estimator, and warm-GPU relay."""

from __future__ import annotations

import json
import subprocess
import time
from pathlib import Path

import numpy as np
import pytest
from typer.testing import CliRunner

from h3studio.audio_studio import write_wav_float32
from h3studio.cli import app
from h3studio.cost import estimate_storyboard_cost
from h3studio.media import probe_media
from h3studio.models import Shot, Storyboard
from h3studio.pipeline import dry_run_storyboard
from h3studio.post import (
    BGMSpec,
    ClipEditSpec,
    EditPlan,
    EpilogueLineSpec,
    EpilogueSpec,
    HookSpec,
    build_atempo_chain,
    build_edit_plan_template,
    execute_edit_plan,
)
from h3studio.relay import GpuCleanupGuard, IdleTimeoutWatchdog, run_warm_relay
from h3studio.subtitles import SubtitleCue


def _make_clip_with_tone(out_mp4: Path, color: str, freq_hz: float, dur_sec: float) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    wav_tmp = out_mp4.with_suffix(".tmp.wav")
    sr = 48000
    t = np.arange(int(round(dur_sec * sr)), dtype=np.float32) / float(sr)
    sig = np.sin(2 * np.pi * freq_hz * t) * 0.25
    write_wav_float32(wav_tmp, np.stack([sig, sig], axis=1), sr)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c={color}:s=320x568:r=24:d={dur_sec}",
            "-i",
            str(wav_tmp),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
            str(out_mp4),
        ],
        check=True,
        capture_output=True,
    )
    wav_tmp.unlink(missing_ok=True)
    return out_mp4


def test_build_atempo_chain_stages() -> None:
    assert build_atempo_chain(1.0) == "atempo=1"
    assert build_atempo_chain(0.5) == "atempo=0.5"
    assert build_atempo_chain(1.5) == "atempo=1.5"
    assert build_atempo_chain(2.5) == "atempo=2.0,atempo=1.25"
    assert build_atempo_chain(0.25) == "atempo=0.5,atempo=0.5"
    assert build_atempo_chain(4.0) == "atempo=2.0,atempo=2"
    with pytest.raises(ValueError):
        build_atempo_chain(0.1)


def test_execute_edit_plan_full_pipeline(tmp_path: Path) -> None:
    story_dir = tmp_path / "post_story"
    renders = story_dir / "renders"
    bgm_dir = story_dir / "assets" / "audio"
    bgm_dir.mkdir(parents=True)

    _make_clip_with_tone(renders / "shot_01.mp4", "navy", 260.0, 2.0)
    _make_clip_with_tone(renders / "shot_02.mp4", "teal", 330.0, 2.0)
    sr = 48000
    t = np.arange(sr * 10, dtype=np.float32) / float(sr)
    bgm_sig = np.sin(2 * np.pi * 110.0 * t) * 0.2
    write_wav_float32(bgm_dir / "bgm.wav", np.stack([bgm_sig, bgm_sig], axis=1), sr)

    plan = EditPlan(
        story_id="post_story",
        width=320,
        height=568,
        fps=24,
        normalize_lufs=-16.0,
        burn_subtitles=True,
        hook=HookSpec(
            clips=[ClipEditSpec(shot_id="shot_02", trim_start=0.5, trim_end=1.5)],
            flashback_black_sec=0.30,
            export_standalone=True,
        ),
        clips=[
            ClipEditSpec(
                shot_id="shot_01",
                trim_tail=0.5,
                speed=1.5,
                subtitles=[SubtitleCue(start_sec=0.1, end_sec=0.8, text="你好世界")],
            ),
            ClipEditSpec(
                shot_id="shot_02",
                mute=True,
                fade_out_sec=0.4,
            ),
        ],
        epilogue=EpilogueSpec(
            lines=[
                EpilogueLineSpec(text="第一行", start_sec=0.1, is_header=True),
                EpilogueLineSpec(text="一路生花", start_sec=0.5, is_gold=True),
            ],
            target_total_duration_sec=8.0,
            anim_duration_sec=1.2,
            fade_out_sec=0.3,
        ),
        bgm=BGMSpec(
            file="assets/audio/bgm.wav",
            volume_db=-12.0,
            fade_out_sec=0.8,
            duck_on_dialogue=True,
        ),
    )
    plan_path = story_dir / "edit_plan.json"
    plan_path.write_text(json.dumps(plan.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    res = execute_edit_plan(plan_path)
    master = Path(res["master_mp4"])
    hook = Path(res["hook_mp4"])
    bgm = Path(res["bgm_mp4"])
    srt = Path(res["srt"])

    assert master.is_file() and hook.is_file() and bgm.is_file() and srt.is_file()
    assert res["cue_count"] == 1
    assert "你好世界" in srt.read_text(encoding="utf-8")
    m_info = probe_media(master)
    b_info = probe_media(bgm)
    assert m_info["has_audio"] is True
    assert b_info["has_audio"] is True
    assert abs(m_info["duration"] - 8.0) <= 0.5


def test_cost_estimator_and_dry_run_output(tmp_path: Path) -> None:
    story_dir = tmp_path / "cost_story"
    (story_dir / "assets").mkdir(parents=True)
    for i in range(4):
        (story_dir / "assets" / f"r{i}.png").write_bytes(b"png")

    sb = Storyboard(
        story_id="cost_story",
        title="Cost",
        shots=[
            Shot(
                id="shot_01",
                mode="ref2va",
                duration_sec=5.0,
                ref_images=[f"assets/r{i}.png" for i in range(4)],
                ref_image_size="max",
                prompt="subject_definitions:\n<Picture 1>: a\n\ndetailed_description:\n[Shot 1] hi",
            ),
            Shot(
                id="shot_02",
                mode="t2va",
                duration_sec=5.0,
                backend="volcengine",
                volc_model="seedance-2.5-flash",
                volc_resolution="1080p",
                prompt="test",
            ),
        ],
    )
    est_std = estimate_storyboard_cost(sb, gpu="G4", turbo_override=False)
    est_turbo = estimate_storyboard_cost(sb, gpu="G4", turbo_override=True)
    est_h100 = estimate_storyboard_cost(sb, gpu="H100", turbo_override=False)
    est_a100 = estimate_storyboard_cost(sb, gpu="A100", turbo_override=False)
    est_l4 = estimate_storyboard_cost(sb, gpu="L4", quant_override="fp8", turbo_override=False)
    assert est_std["colab_shots"] == 1 and est_std["volc_shots"] == 1
    assert est_std["shots"][0]["ref_penalty"] == 2.5
    assert est_turbo["colab_est_cu"] < est_std["colab_est_cu"]
    assert est_h100["colab_est_minutes"] < est_std["colab_est_minutes"] < est_a100["colab_est_minutes"] < est_l4["colab_est_minutes"]
    assert est_std["volc_est_cny"] > 0

    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")
    build_dir = dry_run_storyboard(sb_path)
    cost_json = build_dir / "cost_estimate.json"
    assert cost_json.is_file()
    assert json.loads(cost_json.read_text(encoding="utf-8"))["colab_shots"] == 1


def test_relay_watchdog_and_cleanup_guard(tmp_path: Path) -> None:
    fired = []
    wd = IdleTimeoutWatchdog(timeout_sec=0.12, on_timeout=lambda: fired.append(True), check_interval_sec=0.03).start()
    time.sleep(0.25)
    wd.stop()
    assert len(fired) == 1

    fired_early = []
    wd2 = IdleTimeoutWatchdog(timeout_sec=0.5, on_timeout=lambda: fired_early.append(True), check_interval_sec=0.03).start()
    time.sleep(0.05)
    wd2.stop()
    assert fired_early == []

    calls = []
    with GpuCleanupGuard(auto_stop=True, stop_fn=lambda: calls.append("stop")):
        pass
    assert calls == ["stop"]

    story_dir = tmp_path / "relay_story"
    (story_dir / ".build").mkdir(parents=True)
    (story_dir / ".build" / "resume_active_shot_01.py").write_text("print('ok')", encoding="utf-8")
    sb = Storyboard(story_id="relay_story", title="Relay", shots=[Shot(id="shot_01", mode="t2va", prompt="test")])
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    dry = run_warm_relay(sb_path, dry_run=True, keep_alive=True, idle_timeout_sec=300)
    assert dry["dry_run"] is True
    assert len(dry["inflight_scripts"]) == 1
    assert dry["estimate"]["colab_shots"] == 1


def test_cli_phase3_commands(tmp_path: Path) -> None:
    runner = CliRunner()
    story_dir = tmp_path / "cli_p3"
    _make_clip_with_tone(story_dir / "renders" / "shot_01.mp4", "purple", 260.0, 1.0)
    sb = Storyboard(story_id="cli_p3", title="CLI P3", aspect="9:16", shots=[Shot(id="shot_01", mode="t2va", prompt="test")])
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    plan_path = story_dir / "edit_plan.json"
    r_init = runner.invoke(app, ["post-init", str(sb_path), "--out", str(plan_path)])
    assert r_init.exit_code == 0, r_init.stdout
    assert plan_path.is_file()

    # Keep test fast by running post directly on generated template
    r_post = runner.invoke(app, ["post", str(plan_path)])
    assert r_post.exit_code == 0, r_post.stdout
    assert (story_dir / "final" / "cli_p3_master.mp4").is_file()

    r_est = runner.invoke(app, ["estimate", str(sb_path), "--gpu", "A100"])
    assert r_est.exit_code == 0 and "A100" in r_est.stdout

    r_relay = runner.invoke(app, ["relay", str(sb_path), "--dry-run"])
    assert r_relay.exit_code == 0 and "Relay dry-run:" in r_relay.stdout
