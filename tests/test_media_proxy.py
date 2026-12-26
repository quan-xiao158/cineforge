"""Unit tests for cineforge.workflows.media_proxy."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from PIL import Image

from cineforge.workflows.media_proxy import (
    main,
    make_audio_proxy,
    make_contact_sheet,
    make_image_grid,
    make_video_proxy,
)


@pytest.fixture(scope="module")
def sample_media(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path | list[Path]]:
    root = tmp_path_factory.mktemp("media_proxy")
    video = root / "sample.mp4"
    wav = root / "sample.wav"

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=1280x720:rate=24:duration=3",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000:duration=3",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(video),
        ],
        check=True,
        capture_output=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000:duration=3",
            "-ac",
            "2",
            str(wav),
        ],
        check=True,
        capture_output=True,
    )

    images: list[Path] = []
    colors = [(220, 80, 60), (60, 180, 100), (60, 110, 220)]
    for idx, color in enumerate(colors, start=1):
        img_path = root / f"img_{idx}.png"
        Image.new("RGB", (800, 600), color).save(img_path, format="PNG")
        images.append(img_path)

    return {"video": video, "wav": wav, "images": images}


def test_make_contact_sheet(sample_media: dict[str, Path | list[Path]], tmp_path: Path) -> None:
    video = sample_media["video"]
    assert isinstance(video, Path)
    out = make_contact_sheet(video, tmp_path / "sheet.jpg", cols=3, rows=2, tile_width=320)

    assert out.is_file()
    assert out.stat().st_size < 250_000
    with Image.open(out) as img:
        assert img.format == "JPEG"
        assert img.width == 3 * 320


def test_make_video_proxy(sample_media: dict[str, Path | list[Path]], tmp_path: Path) -> None:
    video = sample_media["video"]
    assert isinstance(video, Path)
    out = make_video_proxy(video, tmp_path / "proxy.mp4", max_height=360, max_mb=0.8)

    assert out.is_file()
    assert out.stat().st_size < int(0.8 * 1024 * 1024)
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=height,pix_fmt",
            "-of",
            "json",
            str(out),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    stream = json.loads(probe.stdout)["streams"][0]
    assert stream["height"] <= 360
    assert stream["pix_fmt"] == "yuv420p"


def test_make_audio_proxy_from_wav_and_video(
    sample_media: dict[str, Path | list[Path]], tmp_path: Path
) -> None:
    wav = sample_media["wav"]
    video = sample_media["video"]
    assert isinstance(wav, Path) and isinstance(video, Path)

    raw_size = wav.stat().st_size
    out_from_wav = make_audio_proxy(wav, tmp_path / "from_wav.mp3")
    out_from_vid = make_audio_proxy(video, tmp_path / "from_video.mp3")

    assert out_from_wav.is_file() and out_from_wav.stat().st_size < raw_size * 0.25
    assert out_from_vid.is_file() and out_from_vid.stat().st_size < raw_size * 0.25


def test_make_image_grid(sample_media: dict[str, Path | list[Path]], tmp_path: Path) -> None:
    images = sample_media["images"]
    assert isinstance(images, list)
    out = make_image_grid(images, tmp_path / "grid.jpg", cols=2, max_width=1200)

    assert out.is_file()
    with Image.open(out) as img:
        assert img.format == "JPEG"
        assert img.width <= 1200


def test_cli_entrypoint(
    sample_media: dict[str, Path | list[Path]],
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    wav = sample_media["wav"]
    assert isinstance(wav, Path)
    out = tmp_path / "cli_audio.mp3"

    rc = main(["audio", str(wav), "-o", str(out)])
    payload = json.loads(capsys.readouterr().out)

    assert rc == 0
    assert payload["output"] == str(out)
    assert payload["size_bytes"] == out.stat().st_size
    assert out.is_file()
