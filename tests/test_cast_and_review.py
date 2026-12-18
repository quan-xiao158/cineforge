"""Tests for CharacterSpec/LocationSpec contracts and SHA-256 bound visual QC review."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from PIL import Image
from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.media import ffmpeg_bin
from h3studio.models import CharacterSpec, LocationSpec, Shot, Storyboard
from h3studio.review import inspect_storyboard_renders


def _make_png(path: Path, color: tuple[int, int, int] = (220, 140, 40)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (64, 64), color).save(path, format="PNG")
    return path


def _make_moving_clip(
    out_mp4: Path,
    *,
    width: int = 336,
    height: int = 192,
    duration: float = 5.17,
    with_audio: bool = True,
) -> Path:
    """Create a synthetic moving clip (testsrc) so consecutive frames have nonzero motion MAE."""
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg_bin()
    cmd = [
        ff,
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"testsrc=size={width}x{height}:rate=24:duration={duration}",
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
    return out_mp4


def _make_solid_clip(
    out_mp4: Path,
    *,
    color: str,
    width: int = 336,
    height: int = 192,
    duration: float = 5.17,
    with_audio: bool = True,
) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg_bin()
    cmd = [
        ff,
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c={color}:s={width}x{height}:r=24:d={duration}",
    ]
    if with_audio:
        cmd.extend(
            [
                "-f",
                "lavfi",
                "-i",
                f"sine=frequency=330:sample_rate=32000:duration={duration}",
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
    return out_mp4


def test_cast_and_location_schema_errors() -> None:
    # Duplicate character ID in cast
    with pytest.raises(ValueError, match="Duplicate character id"):
        Storyboard(
            story_id="dup_cast",
            title="Dup Cast",
            cast=[
                CharacterSpec(id="hero", name="Hero 1", identity_anchor="A"),
                CharacterSpec(id="hero", name="Hero 2", identity_anchor="B"),
            ],
            shots=[
                Shot(id="s1", mode="t2va", duration_sec=5.0, prompt="integrated_multimodal_description: [Shot 1] hi")
            ],
        )

    # Duplicate location ID in locations
    with pytest.raises(ValueError, match="Duplicate location id"):
        Storyboard(
            story_id="dup_loc",
            title="Dup Loc",
            locations=[
                LocationSpec(id="room", name="Room 1", spatial_layout="X"),
                LocationSpec(id="room", name="Room 2", spatial_layout="Y"),
            ],
            shots=[
                Shot(id="s1", mode="t2va", duration_sec=5.0, prompt="integrated_multimodal_description: [Shot 1] hi")
            ],
        )

    # Unknown character referenced by shot
    with pytest.raises(ValueError, match="unknown character 'ghost'"):
        Storyboard(
            story_id="bad_char_ref",
            title="Bad Char Ref",
            shots=[
                Shot(
                    id="s1",
                    mode="t2va",
                    duration_sec=5.0,
                    characters=["ghost"],
                    prompt="integrated_multimodal_description: [Shot 1] hi",
                )
            ],
        )

    # Unknown location referenced by shot
    with pytest.raises(ValueError, match="unknown location 'mars'"):
        Storyboard(
            story_id="bad_loc_ref",
            title="Bad Loc Ref",
            shots=[
                Shot(
                    id="s1",
                    mode="t2va",
                    duration_sec=5.0,
                    location="mars",
                    prompt="integrated_multimodal_description: [Shot 1] hi",
                )
            ],
        )

    # Duplicate character ID on same shot
    with pytest.raises(ValueError, match="duplicate character id"):
        Shot(
            id="s1",
            mode="t2va",
            duration_sec=5.0,
            characters=["hero", "hero"],
            prompt="integrated_multimodal_description: [Shot 1] hi",
        )


def test_cast_and_location_validate_assets_warnings_and_errors(tmp_path: Path) -> None:
    char_a = _make_png(tmp_path / "assets/characters/a.png")
    char_b = _make_png(tmp_path / "assets/characters/b.png")
    loc_img = _make_png(tmp_path / "assets/scenes/room.png")
    shaded = _make_solid_clip(tmp_path / "previs/s1_shaded.mp4", color="gray", duration=1.0)
    assert char_a.is_file() and char_b.is_file() and loc_img.is_file() and shaded.is_file()

    sb = Storyboard(
        story_id="contract_checks",
        title="Contract Checks",
        cast=[
            CharacterSpec(
                id="alice",
                name="Alice",
                identity_anchor="Young woman with silver bob",
                ref_images=["assets/characters/a.png"],
                must_match_phrases=["silver bob"],
            ),
            CharacterSpec(
                id="bob",
                name="Bob",
                identity_anchor="Tall man in navy coat",
                ref_images=["assets/characters/b.png"],
            ),
            CharacterSpec(
                id="carol",
                name="Carol",
                identity_anchor="Girl in yellow scarf",
                ref_images=["assets/characters/missing_carol.png"],
            ),
            CharacterSpec(
                id="unused_char",
                name="Unused",
                identity_anchor="Nobody",
            ),
        ],
        locations=[
            LocationSpec(
                id="studio",
                name="Studio",
                spatial_layout="Desk on left, window on right",
                ref_images=["assets/scenes/room.png"],
                must_match_phrases=["window on right"],
            ),
            LocationSpec(
                id="unused_loc",
                name="Unused Room",
                spatial_layout="Empty",
                ref_images=["assets/scenes/missing_loc.png"],
            ),
        ],
        shots=[
            Shot(
                id="s1",
                mode="ref2va",
                duration_sec=5.0,
                characters=["alice", "bob", "carol"],
                location="studio",
                ref_images=["assets/characters/b.png"],  # omits alice & studio canonical refs
                ref_videos=["previs/s1_shaded.mp4"],  # omits white-model anti-leakage lock
                prompt=(
                    "subject_definitions:\n<Subject 1> <Picture 1> <Video 1>\n\n"
                    "detailed_description:\n[Shot 1] Three characters stand in a room."
                ),
            )
        ],
    )

    errors, warnings = sb.validate_assets(tmp_path)
    assert any("[cast:carol] Missing ref_image" in e for e in errors)
    assert any("[location:unused_loc] Missing ref_image" in e for e in errors)

    assert any("canonical ref_image from cast.alice" in w for w in warnings)
    assert any("anchor phrase 'silver bob'" in w for w in warnings)
    assert any("canonical ref_image from locations.studio" in w for w in warnings)
    assert any("anchor phrase 'window on right'" in w for w in warnings)
    assert any("Three-Tier Action Hierarchy" in w for w in warnings)
    assert any("anti-white-model lock" in w for w in warnings)
    assert any("[cast:unused_char]" in w for w in warnings)
    assert any("[location:unused_loc]" in w for w in warnings)


def test_inspect_storyboard_renders_clean_and_anomalies(tmp_path: Path) -> None:
    # 1. Clean 2-shot storyboard with moving testsrc + audio -> 0 flags, strict exit 0
    clean_dir = tmp_path / "clean"
    clean_dir.mkdir()
    _make_moving_clip(clean_dir / "renders/shot_01.mp4", duration=5.17, with_audio=True)
    _make_moving_clip(clean_dir / "renders/shot_02.mp4", duration=5.17, with_audio=True)

    clean_sb = Storyboard(
        story_id="clean_story",
        title="Clean Story",
        aspect="16:9",
        cast=[CharacterSpec(id="hero", name="Hero", identity_anchor="Orange tabby")],
        locations=[LocationSpec(id="roof", name="Rooftop", spatial_layout="Vent left, skyline right")],
        shots=[
            Shot(
                id="shot_01",
                mode="t2va",
                duration_sec=5.0,
                characters=["hero"],
                location="roof",
                prompt="integrated_multimodal_description: [Shot 1] Hero looks around.",
            ),
            Shot(
                id="shot_02",
                mode="fl2va",
                duration_sec=5.0,
                chain_from_previous=True,
                characters=["hero"],
                location="roof",
                prompt="integrated_multimodal_description: [Shot 1] Hero jumps.",
            ),
        ],
    )
    clean_sb_path = clean_dir / "storyboard.json"
    clean_sb_path.write_text(json.dumps(clean_sb.model_dump(mode="json"), indent=2), encoding="utf-8")

    clean_report = inspect_storyboard_renders(clean_sb_path, sample_count=4)
    assert clean_report["flagged_count"] == 0
    assert len(clean_report["shots"]) == 2
    assert len(clean_report["seams"]) == 1
    assert (clean_dir / "review/shot_01_contact.png").is_file()
    assert (clean_dir / "review/shot_02_contact.png").is_file()
    assert (clean_dir / "review/seam_shot_01__shot_02.png").is_file()
    assert (clean_dir / "review/review_report.json").is_file()
    for s_rep in clean_report["shots"]:
        assert s_rep["auto_flags"] == []
        assert len(s_rep["sha256"]) == 64

    runner = CliRunner()
    res_clean = runner.invoke(app, ["inspect", str(clean_sb_path), "--samples", "4", "--strict"])
    assert res_clean.exit_code == 0, res_clean.output

    # 2. Anomalous storyboard: black clip, static clip, aspect mismatch + silent, chained seam drift
    bad_dir = tmp_path / "bad"
    bad_dir.mkdir()
    _make_solid_clip(bad_dir / "renders/shot_black.mp4", color="black", duration=5.17, with_audio=True)
    _make_solid_clip(bad_dir / "renders/shot_static_white.mp4", color="white", duration=5.17, with_audio=True)
    _make_moving_clip(bad_dir / "renders/shot_portrait_silent.mp4", width=192, height=320, duration=5.17, with_audio=False)

    bad_sb = Storyboard(
        story_id="bad_story",
        title="Bad Story",
        aspect="16:9",
        shots=[
            Shot(
                id="shot_black",
                mode="t2va",
                duration_sec=5.0,
                prompt="integrated_multimodal_description: [Shot 1] Black.",
            ),
            Shot(
                id="shot_static_white",
                mode="fl2va",
                duration_sec=5.0,
                chain_from_previous=True,
                prompt="integrated_multimodal_description: [Shot 1] White.",
            ),
            Shot(
                id="shot_portrait_silent",
                mode="t2va",
                duration_sec=5.0,
                prompt="integrated_multimodal_description: [Shot 1] Portrait.",
            ),
        ],
    )
    bad_sb_path = bad_dir / "storyboard.json"
    bad_sb_path.write_text(json.dumps(bad_sb.model_dump(mode="json"), indent=2), encoding="utf-8")

    bad_report = inspect_storyboard_renders(bad_sb_path, sample_count=4)
    by_id = {item["shot_id"]: item for item in bad_report["shots"]}
    assert "near_black_frame" in by_id["shot_black"]["auto_flags"]
    assert "static_clip_suspected" in by_id["shot_black"]["auto_flags"]
    assert "static_clip_suspected" in by_id["shot_static_white"]["auto_flags"]
    assert "aspect_mismatch" in by_id["shot_portrait_silent"]["auto_flags"]
    assert "missing_expected_audio" in by_id["shot_portrait_silent"]["auto_flags"]

    seam0 = bad_report["seams"][0]
    assert seam0["prev_shot_id"] == "shot_black"
    assert seam0["next_shot_id"] == "shot_static_white"
    assert "chained_first_frame_drift" in seam0["auto_flags"]
    assert bad_report["flagged_count"] >= 4

    res_bad = runner.invoke(app, ["inspect", str(bad_sb_path), "--samples", "4", "--strict"])
    assert res_bad.exit_code == 1
