"""Offline unit & integration tests for Volcengine Ark (Seedance / Seedream) backend."""

from __future__ import annotations

import base64
import datetime
import io
import json
import os
import subprocess
from pathlib import Path
from unittest.mock import MagicMock, patch

from PIL import Image
from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.config import load_dotenv_if_present
from h3studio.media import ffmpeg_bin
from h3studio.volc_ark import (
    build_tos_presigned_url,
    build_volc_task_payload,
    generate_keyframe_volcengine,
    redact_payload_for_preview,
    resolve_volc_video_model,
    submit_and_wait_volc_video_task,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


def _make_png(path: Path, color: tuple[int, int, int] = (200, 120, 40)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (64, 64), color).save(path, format="PNG")
    return path


def _make_mp4(path: Path, duration: float = 1.0) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg_bin(),
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c=green:s=160x96:r=24:d={duration}",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return path


def test_dotenv_loader_and_model_resolution(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("ARK_API_KEY", raising=False)
    monkeypatch.delenv("ARK_VIDEO_MODEL", raising=False)
    env_file = tmp_path / ".env"
    env_file.write_text('ARK_API_KEY="test-ark-123" # comment\nexport ARK_VIDEO_MODEL=ep-20261217-abc\n', encoding="utf-8")

    loaded = load_dotenv_if_present(tmp_path)
    assert loaded == env_file.resolve()
    assert os.environ["ARK_API_KEY"] == "test-ark-123"
    assert os.environ["ARK_VIDEO_MODEL"] == "ep-20261217-abc"

    mid1, meta1 = resolve_volc_video_model("seedance-2.5")
    assert mid1 == "doubao-seedance-2-5-260628"
    assert meta1["supports_audio"] is True

    mid2, meta2 = resolve_volc_video_model(None)
    assert mid2 == "ep-20261217-abc"
    assert meta2["custom"] is True

    mid3, meta3 = resolve_volc_video_model("seedance-1.0-pro")
    assert mid3 == "doubao-seedance-1-0-pro-250528"
    assert meta3["supports_audio"] is False


def test_build_volc_task_payload_modes_and_fallbacks(tmp_path: Path) -> None:
    img1 = _make_png(tmp_path / "a.png")
    img2 = _make_png(tmp_path / "b.png")
    mp4 = _make_mp4(tmp_path / "previs" / "s1_depth.mp4")
    shaded = _make_mp4(tmp_path / "previs" / "s1_shaded.mp4")
    assert shaded.is_file()

    # 1. FL2VA with first & last frame
    mid, meta = resolve_volc_video_model("seedance-2.5")
    p_fl, _ = build_volc_task_payload(
        model_id=mid,
        model_meta=meta,
        mode="fl2va",
        prompt="Smooth transition",
        ratio="16:9",
        resolution="1080p",
        duration_sec=5.0,
        story_dir=tmp_path,
        first_frame="a.png",
        last_frame="b.png",
    )
    roles = [c.get("role") for c in p_fl["content"] if c["type"] == "image_url"]
    assert roles == ["first_frame", "last_frame"]
    assert p_fl["resolution"] == "1080p"
    assert p_fl["generate_audio"] is True
    assert p_fl["return_last_frame"] is True
    assert p_fl["content"][0]["image_url"]["url"].startswith("data:image/png;base64,")

    redacted = redact_payload_for_preview(p_fl)
    assert redacted["content"][0]["image_url"]["url"].startswith("<data:image/png;base64,...")

    # 2. REF2VA with remote asset:// video + local depth.mp4 fallback (picks shaded.mp4 -> 3 keyframes)
    p_ref, notices = build_volc_task_payload(
        model_id=mid,
        model_meta=meta,
        mode="ref2va",
        prompt="Hero moves across neon rooftop",
        ratio="16:9",
        resolution="720p",
        duration_sec=5.0,
        story_dir=tmp_path,
        ref_images=["a.png"],
        ref_videos=["asset://asset-20261217-demo"],
        control_video="previs/s1_depth.mp4",
        tos_cfg=None,
    )
    assert any("extracted 3 keyframes from 's1_shaded.mp4'" in n for n in notices)
    types_roles = [(c["type"], c.get("role")) for c in p_ref["content"]]
    assert ("video_url", "reference_video") in types_roles
    assert types_roles.count(("image_url", "reference_image")) == 4  # 1 ref_image + 3 fallback keyframes


def test_tos_presigned_url_format() -> None:
    url = build_tos_presigned_url(
        "my-bucket.tos-s3-cn-beijing.volces.com",
        "h3studio/abc_clip.mp4",
        {
            "bucket": "my-bucket",
            "region": "cn-beijing",
            "access_key": "AKTEST",
            "secret_key": "SKTEST",
        },
        now_utc=datetime.datetime(2026, 12, 17, 10, 0, 0, tzinfo=datetime.timezone.utc),
    )
    assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in url
    assert "X-Amz-Signature=" in url
    assert "cn-beijing%2Fs3%2Faws4_request" in url


def test_submit_volc_task_with_compat_retry_and_seedream(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("ARK_API_KEY", "test-key-xyz")

    post_calls: list[dict] = []

    def fake_post(url, headers=None, json=None, timeout=None):
        post_calls.append(json)
        resp = MagicMock()
        if url.endswith("/images/generations"):
            buf = io.BytesIO()
            Image.new("RGB", (32, 32), (10, 200, 180)).save(buf, format="PNG")
            resp.status_code = 200
            resp.json.return_value = {
                "data": [{"b64_json": base64.b64encode(buf.getvalue()).decode("ascii")}]
            }
            return resp
        # First create task call rejects generate_audio on custom endpoint -> triggers compat retry
        if len(post_calls) == 1:
            resp.status_code = 400
            resp.text = '{"error":{"message":"InvalidParameter: generate_audio is not supported"}}'
            return resp
        resp.status_code = 200
        resp.json.return_value = {"id": "cgt-mock-001"}
        return resp

    poll_count = {"n": 0}

    def fake_get(url, headers=None, params=None, stream=False, timeout=None):
        resp = MagicMock()
        if url.endswith("/tasks/cgt-mock-001"):
            poll_count["n"] += 1
            resp.status_code = 200
            if poll_count["n"] == 1:
                resp.json.return_value = {"id": "cgt-mock-001", "status": "running"}
            else:
                resp.json.return_value = {
                    "id": "cgt-mock-001",
                    "status": "succeeded",
                    "content": {"video_url": "https://mock.tos/out.mp4"},
                    "usage": {"total_tokens": 12345},
                }
            return resp
        if url == "https://mock.tos/out.mp4":
            resp.status_code = 200
            resp.raise_for_status = lambda: None
            resp.iter_content = lambda chunk_size=65536: [b"fake-mp4-bytes"]
            resp.__enter__ = lambda s: s
            resp.__exit__ = lambda s, *a: None
            return resp
        raise AssertionError(f"Unexpected GET {url}")

    with patch("h3studio.volc_ark.requests.post", side_effect=fake_post), patch(
        "h3studio.volc_ark.requests.get", side_effect=fake_get
    ):
        out_mp4 = tmp_path / "shot.mp4"
        res = submit_and_wait_volc_video_task(
            {
                "model": "ep-custom-test",
                "content": [{"type": "text", "text": "hello"}],
                "generate_audio": True,
            },
            out_mp4,
            poll_interval=0.01,
        )
        assert res["task_id"] == "cgt-mock-001"
        assert res["usage"] == {"total_tokens": 12345}
        assert out_mp4.read_bytes() == b"fake-mp4-bytes"
        assert "generate_audio" not in post_calls[1]

        out_png = tmp_path / "kf.png"
        generate_keyframe_volcengine("neon cat", out_png)
        assert out_png.is_file() and out_png.stat().st_size > 0


def test_cli_models_volc_status_and_volc_dry_run() -> None:
    runner = CliRunner()
    res_models = runner.invoke(app, ["models"])
    assert res_models.exit_code == 0, res_models.output
    assert "seedance-2.5" in res_models.output
    assert "seedream-5.5" in res_models.output

    res_status = runner.invoke(app, ["volc-status"])
    assert res_status.exit_code in (0, 2)

    demo_sb = REPO_ROOT / "stories/demo_cyber_cat/storyboard.json"
    res_dry = runner.invoke(
        app,
        [
            "render",
            str(demo_sb),
            "--backend",
            "volcengine",
            "--volc-model",
            "seedance-2.5-flash",
            "--dry-run",
        ],
    )
    assert res_dry.exit_code == 0, res_dry.output
    build_dir = REPO_ROOT / "stories/demo_cyber_cat/.build"
    for sid in ("shot_01", "shot_02", "shot_03"):
        req_file = build_dir / f"{sid}_volc_request.json"
        assert req_file.is_file()
        data = json.loads(req_file.read_text(encoding="utf-8"))
        assert data["model"] == "doubao-seedance-2-5-flash-261115"


def test_load_dotenv_from_main_git_worktree(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("ARK_API_KEY", raising=False)
    main_dir = tmp_path / "main_repo"
    wt_gitdir = main_dir / ".git" / "worktrees" / "wt1"
    wt_gitdir.mkdir(parents=True)
    (wt_gitdir / "commondir").write_text("../..\n", encoding="utf-8")
    (main_dir / ".env").write_text("ARK_API_KEY=from-main-worktree\n", encoding="utf-8")

    wt_dir = tmp_path / "linked_wt"
    wt_dir.mkdir()
    (wt_dir / ".git").write_text(f"gitdir: {wt_gitdir}\n", encoding="utf-8")

    loaded = load_dotenv_if_present(wt_dir)
    assert loaded == (main_dir / ".env").resolve()
    assert os.environ["ARK_API_KEY"] == "from-main-worktree"

    monkeypatch.delenv("ARK_API_KEY", raising=False)
    (wt_dir / ".env").write_text("ARK_API_KEY=from-local-worktree\n", encoding="utf-8")
    loaded_local = load_dotenv_if_present(wt_dir)
    assert loaded_local == (wt_dir / ".env").resolve()
    assert os.environ["ARK_API_KEY"] == "from-local-worktree"
