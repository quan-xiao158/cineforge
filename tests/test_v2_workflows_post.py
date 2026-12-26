"""Tests for CineForge v2 post-production preset and idempotent workspace backfill."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from cineforge.assets.cas import LocalCAS
from cineforge.assets.store.sqlite import SQLiteStore
from cineforge.core.config import get_catalog_db_path
from cineforge.workflows.backfill import backfill_workspace_to_catalog
from cineforge.workflows.post_presets import HookOutroPresetConfig, run_hook_and_outro_preset
from h3studio.media import ffmpeg_bin, probe_media


def _make_video(
    out_path: Path,
    *,
    width: int,
    height: int,
    fps: int,
    duration_sec: float,
    color: str = "blue",
    with_audio: bool = True,
    sample_rate: int = 44100,
    channels: int = 2,
) -> Path:
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "lavfi",
        "-t",
        f"{duration_sec:.3f}",
        "-i",
        f"color=c={color}:s={width}x{height}:r={fps}",
    ]
    if with_audio:
        layout = "mono" if channels == 1 else "stereo"
        cmd.extend(
            [
                "-f",
                "lavfi",
                "-t",
                f"{duration_sec:.3f}",
                "-i",
                f"sine=frequency=440:sample_rate={sample_rate}",
                "-af",
                f"aformat=channel_layouts={layout}",
            ]
        )
    cmd.extend(
        [
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
        ]
    )
    if with_audio:
        cmd.extend(["-c:a", "aac", "-shortest"])
    cmd.append(str(out_path))
    subprocess.run(cmd, check=True, capture_output=True, text=True)
    return out_path


def test_hook_and_outro_without_outro(tmp_path: Path) -> None:
    master = _make_video(tmp_path / "src.mp4", width=320, height=180, fps=24, duration_sec=3.0)
    out_dir = tmp_path / "out"

    result = run_hook_and_outro_preset(
        HookOutroPresetConfig(
            master_mp4=master,
            hook_start_sec=1.0,
            hook_duration_sec=0.8,
            out_dir=out_dir,
            name_prefix="demo",
            black_gap_sec=0.35,
            tail_fade_sec=0.5,
        )
    )

    hook_mp4 = Path(result["hook_mp4"])
    full_mp4 = Path(result["master_mp4"])
    assert hook_mp4.is_file()
    assert full_mp4.is_file()

    hook_info = probe_media(hook_mp4)
    full_info = probe_media(full_mp4)
    assert hook_info["has_audio"] is True
    assert full_info["has_audio"] is True
    assert hook_info["duration"] == pytest.approx(0.8, abs=0.15)
    assert full_info["duration"] == pytest.approx(0.8 + 0.35 + 3.0, abs=0.25)
    assert full_info["width"] == 320
    assert full_info["height"] == 180


def test_hook_and_outro_with_mismatched_outro(tmp_path: Path) -> None:
    master = _make_video(
        tmp_path / "main.mp4",
        width=320,
        height=240,
        fps=24,
        duration_sec=2.5,
        sample_rate=44100,
        channels=2,
    )
    # Intentionally mismatched resolution, fps, and mono/no-audio layout.
    outro = _make_video(
        tmp_path / "outro.mp4",
        width=180,
        height=320,
        fps=30,
        duration_sec=1.0,
        color="green",
        with_audio=False,
    )
    out_dir = tmp_path / "out"

    result = run_hook_and_outro_preset(
        HookOutroPresetConfig(
            master_mp4=master,
            hook_start_sec=0.5,
            hook_duration_sec=0.7,
            out_dir=out_dir,
            name_prefix="ep1",
            black_gap_sec=0.25,
            tail_fade_sec=0.4,
            outro_mp4=outro,
        )
    )

    hook_mp4 = Path(result["hook_mp4"])
    full_mp4 = Path(result["master_mp4"])
    assert hook_mp4.is_file()
    assert full_mp4.is_file()

    full_info = probe_media(full_mp4)
    assert full_info["has_audio"] is True
    assert full_info["width"] == 320
    assert full_info["height"] == 240
    assert full_info["duration"] == pytest.approx(0.7 + 0.25 + 2.5 + 1.0, abs=0.3)


def test_backfill_idempotent_and_skips_non_assets(tmp_path: Path) -> None:
    ws = tmp_path / "ws"
    data_dir = tmp_path / "data"

    lib_voice = ws / "library" / "voices" / "hero" / "voice_ref.wav"
    char_img = ws / "stories" / "story_a" / "assets" / "characters" / "hero.png"
    scene_img = ws / "stories" / "story_a" / "assets" / "scenes" / "room.jpg"
    render_mp4 = ws / "stories" / "story_a" / "renders" / "shot_01.mp4"
    final_mp4 = ws / "stories" / "story_a" / "final" / "master.mp4"
    dup_voice = ws / "stories" / "story_a" / "assets" / "audio" / "voice_copy.wav"
    lora_file = ws / "swaps" / "loras" / "style.safetensors"
    swap_render = ws / "swaps" / "job_1" / "renders" / "clip.mp4"
    # Ignored files and directories.
    env_file = ws / "stories" / "story_a" / ".env"
    build_img = ws / "stories" / "story_a" / ".build" / "temp.png"
    pycache_file = ws / "stories" / "story_a" / "__pycache__" / "x.png"
    notes_txt = ws / "stories" / "story_a" / "notes.txt"

    files_to_create = {
        lib_voice: b"voice-bytes-001",
        char_img: b"char-bytes-002",
        scene_img: b"scene-bytes-003",
        render_mp4: b"render-bytes-004",
        final_mp4: b"final-bytes-005",
        dup_voice: b"voice-bytes-001",  # duplicate of lib_voice
        lora_file: b"lora-bytes-006",
        swap_render: b"swap-bytes-007",
        env_file: b"SECRET=1",
        build_img: b"should-skip-build",
        pycache_file: b"should-skip-pycache",
        notes_txt: b"plain text",
    }
    for path, content in files_to_create.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)

    res1 = backfill_workspace_to_catalog(ws, data_dir)
    assert res1["ingested"] == 7
    assert res1["deduplicated"] == 1
    assert res1["total_assets"] == 7
    assert res1["skipped"] == 1  # notes.txt (dotfiles/.build/__pycache__ pruned)

    # Second run adds 0 assets and creates 0 duplicates.
    res2 = backfill_workspace_to_catalog(ws, data_dir)
    assert res2["ingested"] == 0
    assert res2["deduplicated"] == 8
    assert res2["total_assets"] == 7

    # Originals untouched.
    for path, content in files_to_create.items():
        assert path.read_bytes() == content

    store = SQLiteStore(get_catalog_db_path(data_dir))
    assets = store.list_assets()
    by_title = {a["title"]: a for a in assets}
    assert by_title["voice_ref"]["kind"] == "voice"
    assert by_title["voice_ref"]["project_id"] is None
    assert by_title["voice_ref"]["sync_tier"] == "hot"
    assert by_title["hero"]["kind"] == "character"
    assert by_title["hero"]["project_id"] == "story_a"
    assert by_title["hero"]["sync_tier"] == "hot"
    assert by_title["room"]["kind"] == "location"
    assert by_title["room"]["sync_tier"] == "hot"
    assert by_title["shot_01"]["kind"] == "video_clip"
    assert by_title["shot_01"]["sync_tier"] == "warm"
    assert by_title["master"]["kind"] == "deliverable"
    assert by_title["master"]["sync_tier"] == "hot"
    assert by_title["style"]["kind"] == "lora"
    assert by_title["style"]["project_id"] is None
    assert by_title["style"]["sync_tier"] == "hot"
    assert by_title["clip"]["kind"] == "video_clip"
    assert by_title["clip"]["project_id"] == "job_1"
    assert by_title["clip"]["sync_tier"] == "warm"
    assert all(a["source_provider"] == "local" for a in assets)

    cas = LocalCAS(data_dir)
    assert cas.verify_all()["corrupted"] == []


def test_backfill_default_sync_tier_override(tmp_path: Path) -> None:
    ws = tmp_path / "ws"
    data_dir = tmp_path / "data"
    stories_root = tmp_path / "custom_stories"

    img = stories_root / "s1" / "renders" / "shot_01.png"
    img.parent.mkdir(parents=True, exist_ok=True)
    img.write_bytes(b"img-override-1")

    res = backfill_workspace_to_catalog(
        ws,
        data_dir,
        stories_root=stories_root,
        default_sync_tier="local_only",
    )
    assert res["ingested"] == 1
    store = SQLiteStore(get_catalog_db_path(data_dir))
    assert store.list_assets()[0]["sync_tier"] == "local_only"
