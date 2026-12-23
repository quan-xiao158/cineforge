"""Tests for Phase 2: static storyboard linter, takes version pool, IP library, and image ingest."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from typer.testing import CliRunner

from h3studio.audio_studio import write_wav_float32
from h3studio.cli import app
from h3studio.library import (
    ingest_assets,
    load_library_catalog,
    register_ip_asset,
)
from h3studio.linter import lint_storyboard
from h3studio.media import file_sha256, probe_media
from h3studio.models import Shot, Storyboard
from h3studio.pipeline import init_story_project, load_storyboard
from h3studio.takes import (
    build_takes_compare_sheet,
    list_shot_takes,
    pick_shot_take,
    record_shot_take,
    snapshot_existing_take_if_untracked,
)


def _make_colored_mp4(out_mp4: Path, color: str, dur_sec: float = 1.0) -> Path:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c={color}:s=320x240:r=24:d={dur_sec}",
            "-f",
            "lavfi",
            "-i",
            f"anullsrc=r=24000:cl=mono:d={dur_sec}",
            "-shortest",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(out_mp4),
        ],
        check=True,
        capture_output=True,
    )
    return out_mp4


def _save_png(path: Path, size: tuple[int, int], color: tuple[int, int, int] = (80, 120, 160), mode: str = "RGB") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    if mode == "RGBA":
        img = Image.new("RGBA", size, (*color, 180))
    else:
        img = Image.new(mode, size, color)
    img.save(path)
    return path


def _write_sb(story_dir: Path, sb: Storyboard) -> Path:
    story_dir.mkdir(parents=True, exist_ok=True)
    p = story_dir / "storyboard.json"
    p.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")
    return p


def test_linter_triggers_all_10_rules_and_avoids_false_positives(tmp_path: Path) -> None:
    story_dir = tmp_path / "lint_story"
    (story_dir / "assets" / "audio").mkdir(parents=True)
    wide_sheet = _save_png(story_dir / "assets" / "sheet_16x9.png", (1600, 900))
    ref1 = _save_png(story_dir / "assets" / "r1.png", (640, 640))
    ref2 = _save_png(story_dir / "assets" / "r2.png", (640, 640))
    ref3 = _save_png(story_dir / "assets" / "r3.png", (640, 640))

    # 3.5s WAV against a 2.0s shot triggers H3_AUDIO_TRUNCATION_RISK
    sr = 24000
    t = np.arange(int(3.5 * sr), dtype=np.float32) / float(sr)
    write_wav_float32(story_dir / "assets" / "audio" / "long.wav", np.sin(2 * np.pi * 220 * t) * 0.2, sr)

    sb = Storyboard(
        story_id="lint_story",
        title="Lint Test",
        shots=[
            Shot(
                id="shot_01",
                mode="ref2va",
                duration_sec=2.0,
                ref_images=[
                    str(wide_sheet.relative_to(story_dir)),
                    str(ref1.relative_to(story_dir)),
                    str(ref2.relative_to(story_dir)),
                    str(ref3.relative_to(story_dir)),
                ],
                ref_image_size="max",
                dialogue_audio="assets/audio/long.wav",
                auto_fit_duration=False,
                prompt=(
                    "subject_definitions:\n<Picture 1>: subject\n\n"
                    "detailed_description:\n"
                    "[Shot 1] A completely locked static shot where the boy never look at camera, "
                    "eyes full of starlight, as the camera tracks forward while he walks into the gate. "
                    "He says in an off-screen voiceover: <d>[Chinese] 你好……😊~</d> "
                    "[Shot 2] Suddenly cuts."
                ),
            ),
            # Clean shot with false-positive traps:
            # - dialogue contains "never give up" (must NOT trigger H3_NEGATIVE_PHRASE)
            # - official voiceover lock "while his lips remain completely closed." (must NOT trigger H3_NEGATIVE_PHRASE)
            # - explicit "left panel" wording (must NOT trigger H3_PANEL_INDEX_HINT)
            Shot(
                id="shot_02",
                mode="ref2va",
                duration_sec=5.0,
                ref_images=[str(wide_sheet.relative_to(story_dir))],
                ref_image_size="match",
                continuity_note="Matches lighting from shot_01.",
                prompt=(
                    "subject_definitions:\n<Picture 1>: left panel subject\n\n"
                    "detailed_description:\n"
                    "[Shot 1] Realistic natural dark-brown irises with tiny pinpoint daylight catchlights. "
                    "He says in an off-screen voiceover: <d>[English] Never give up!</d> "
                    "while his lips remain completely closed."
                ),
            ),
        ],
    )
    sb_path = _write_sb(story_dir, sb)
    report = lint_storyboard(sb_path)
    s1_rules = {f.rule_id for f in report.findings if f.shot_id == "shot_01"}
    s2_rules = {f.rule_id for f in report.findings if f.shot_id == "shot_02"}

    expected_all = {
        "H3_NEGATIVE_PHRASE",
        "H3_FANTASY_EYE_TRIGGER",
        "H3_DIALOGUE_PUNCTUATION",
        "H3_MULTI_SHOT_STATIC_CONFLICT",
        "H3_REF_SIZE_PERF",
        "H3_STATIC_CAMERA_WALKIN",
        "H3_VOICEOVER_LIP_LOCK",
        "H3_PANEL_INDEX_HINT",
        "H3_MISSING_CONTINUITY_NOTE",
        "H3_AUDIO_TRUNCATION_RISK",
    }
    assert expected_all.issubset(s1_rules)
    assert s2_rules == set()
    assert report.error_count == 3


def test_takes_snapshot_record_pick_and_compare(tmp_path: Path) -> None:
    story_dir = tmp_path / "takes_story"
    (story_dir / "renders").mkdir(parents=True)
    shot = Shot(id="shot_01", mode="t2va", prompt="test prompt", seed=42)

    legacy = _make_colored_mp4(story_dir / "renders" / "shot_01.mp4", "red", dur_sec=0.8)
    legacy_sha = file_sha256(legacy)

    snap = snapshot_existing_take_if_untracked(story_dir, "takes_story", shot, legacy)
    assert snap is not None and snap.take_id == "take_001" and snap.note == "pre-existing render"
    # Second snapshot with identical SHA is a no-op
    assert snapshot_existing_take_if_untracked(story_dir, "takes_story", shot, legacy) is None

    # Record a new take in-place over active mp4 (must NOT raise SameFileError)
    new_tmp = _make_colored_mp4(tmp_path / "blue.mp4", "blue", dur_sec=1.0)
    new_sha = file_sha256(new_tmp)
    new_tmp.replace(legacy)
    t2 = record_shot_take(story_dir, "takes_story", shot, legacy, backend="colab_h3", model="MiniMax-H3")
    assert t2.take_id == "take_002"
    assert file_sha256(legacy) == new_sha

    states = list_shot_takes(story_dir, "takes_story", shot_id="shot_01")
    assert states["shot_01"].active_take == "take_002"
    assert len(states["shot_01"].takes) == 2

    # Switch back to take_001 and verify exact SHA restoration
    active = pick_shot_take(story_dir, "takes_story", "shot_01", "take_001")
    assert file_sha256(active) == legacy_sha
    assert list_shot_takes(story_dir, "takes_story")["shot_01"].active_take == "take_001"

    sheet = build_takes_compare_sheet(
        story_dir,
        "takes_story",
        "shot_01",
        story_dir / "review" / "shot_01_takes_compare.png",
    )
    assert sheet.is_file() and sheet.stat().st_size > 1000


def test_ip_library_register_init_and_ingest(tmp_path: Path) -> None:
    lib_root = tmp_path / "library"
    char_img = _save_png(tmp_path / "src" / "guga.png", (640, 640))
    loc_img = _save_png(tmp_path / "src" / "room.png", (800, 600))
    outro_mp4 = _make_colored_mp4(tmp_path / "src" / "outro.mp4", "black", dur_sec=0.5)

    register_ip_asset(
        "gugugaga",
        kind="character",
        item_id="guga_winter",
        name="Guga Winter",
        files=[char_img],
        ip_name="Gugugaga IP",
        identity_anchor="Chubby toddler boy",
        must_match_phrases=["red-and-white tracksuit"],
        voice_id="guga_warm",
        library_root=lib_root,
    )
    register_ip_asset(
        "gugugaga",
        kind="location",
        item_id="study_room",
        name="Study Room",
        files=[loc_img],
        spatial_layout="Warm wooden desk by window",
        library_root=lib_root,
    )
    register_ip_asset(
        "gugugaga",
        kind="outro",
        item_id="default_outro",
        name="Outro",
        files=[outro_mp4],
        library_root=lib_root,
    )

    catalog = load_library_catalog(lib_root)
    assert "gugugaga" in catalog.ips
    assert catalog.ips["gugugaga"].voice_id == "guga_warm"

    stories_root = tmp_path / "stories"
    story_dir = init_story_project(
        stories_root,
        "ep_01",
        title="Episode 1",
        ip_id="gugugaga",
        library_root=lib_root,
    )
    sb, resolved_dir = load_storyboard(story_dir / "storyboard.json")
    errors, _warnings = sb.validate_assets(resolved_dir)
    assert errors == []
    assert len(sb.cast) == 1 and sb.cast[0].id == "guga_winter"
    assert len(sb.locations) == 1 and sb.locations[0].id == "study_room"
    assert (story_dir / "assets" / "outros" / "outro.mp4").is_file()

    # Test ingest: JPEG + RGBA PNG + small low-res image
    raw_dir = tmp_path / "incoming"
    raw_dir.mkdir()
    Image.new("RGB", (600, 600), (200, 100, 50)).save(raw_dir / "hero.jpg", format="JPEG")
    _save_png(raw_dir / "badge.png", (300, 300), mode="RGBA")
    entries = ingest_assets(raw_dir, story_dir, category="characters", normalize_rgb=True)
    assert len(entries) == 2
    by_out = {e["output"]: e for e in entries}
    assert "assets/characters/hero.png" in by_out
    assert "assets/characters/badge.png" in by_out
    assert any("Low resolution" in w for w in by_out["assets/characters/badge.png"]["warnings"])
    with Image.open(story_dir / "assets" / "characters" / "badge.png") as norm_im:
        assert norm_im.mode == "RGB"
    assert (story_dir / "assets" / "ingest_manifest.json").is_file()


def test_cli_phase2_commands(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    runner = CliRunner()
    lib_root = tmp_path / "library"
    monkeypatch.setenv("CINEFORGE_LIBRARY_DIR", str(lib_root))

    src_png = _save_png(tmp_path / "hero.png", (640, 640))
    r_reg = runner.invoke(
        app,
        [
            "library-register",
            "demo_ip",
            "--kind",
            "character",
            "--id",
            "hero",
            "--name",
            "Hero",
            "--file",
            str(src_png),
        ],
    )
    assert r_reg.exit_code == 0, r_reg.stdout

    r_list = runner.invoke(app, ["library-list"])
    assert r_list.exit_code == 0 and "demo_ip" in r_list.stdout

    r_init = runner.invoke(
        app,
        ["init", "cli_story", "--ip", "demo_ip", "--stories-dir", str(tmp_path / "stories")],
    )
    assert r_init.exit_code == 0, r_init.stdout

    sb_path = tmp_path / "stories" / "cli_story" / "storyboard.json"
    r_lint = runner.invoke(app, ["lint", str(sb_path)])
    assert r_lint.exit_code == 0, r_lint.stdout

    r_ing = runner.invoke(
        app,
        ["ingest", str(src_png), "--story", str(tmp_path / "stories" / "cli_story"), "--category", "scenes"],
    )
    assert r_ing.exit_code == 0, r_ing.stdout
    assert probe_media(_make_colored_mp4(tmp_path / "check.mp4", "green"))["has_audio"] is True

    # Seed one take and verify takes + pick CLI
    sb, sdir = load_storyboard(sb_path)
    mp4 = _make_colored_mp4(sdir / "renders" / "shot_01.mp4", "yellow", dur_sec=0.6)
    record_shot_take(sdir, sb.story_id, sb.shots[0], mp4, backend="colab_h3")
    r_takes = runner.invoke(app, ["takes", str(sb_path), "--compare"])
    assert r_takes.exit_code == 0 and "take_001" in r_takes.stdout
    r_pick = runner.invoke(app, ["pick", str(sb_path), "shot_01", "take_001"])
    assert r_pick.exit_code == 0 and "Activated shot_01 -> take_001" in r_pick.stdout
