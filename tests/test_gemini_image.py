"""Offline unit & CLI tests for Google AI Studio / Nano Banana 3 image generation."""

from __future__ import annotations

import base64
import io
import json
import os
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
import requests
from PIL import Image
from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.config import (
    DEFAULT_GEMINI_BASE_URL,
    DEFAULT_GEMINI_IMAGE_MODEL,
    get_gemini_api_key,
    get_gemini_base_url,
    get_gemini_image_model,
    load_dotenv_if_present,
)
from h3studio.media import (
    _encode_gemini_ref_image,
    check_gemini_status,
    generate_keyframe,
    generate_keyframe_gemini,
    resolve_gemini_image_model,
)


def _image_bytes(fmt: str = "JPEG", mode: str = "RGB", color: tuple[int, ...] = (120, 180, 240)) -> bytes:
    buf = io.BytesIO()
    Image.new(mode, (32, 24), color).save(buf, format=fmt)
    return buf.getvalue()


def _make_response(status_code: int, json_body: dict | None = None, text: str = "") -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.text = text
    resp.headers = {"Content-Type": "application/json"}
    resp.__enter__.return_value = resp
    resp.__exit__.return_value = False
    if json_body is not None:
        resp.json.return_value = json_body
    return resp


def _make_sse_response(chunks: list[dict]) -> MagicMock:
    resp = MagicMock()
    resp.status_code = 200
    resp.text = ""
    resp.headers = {"Content-Type": "text/event-stream"}
    resp.__enter__.return_value = resp
    resp.__exit__.return_value = False
    lines = [f"data: {json.dumps(chunk)}" for chunk in chunks]
    lines.append("data: [DONE]")
    resp.iter_lines.return_value = iter(lines)
    return resp


def test_gemini_config_helpers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_BASE_URL", raising=False)
    monkeypatch.delenv("GEMINI_IMAGE_MODEL", raising=False)

    assert get_gemini_api_key() is None
    assert get_gemini_base_url() == DEFAULT_GEMINI_BASE_URL
    assert get_gemini_image_model() == DEFAULT_GEMINI_IMAGE_MODEL

    monkeypatch.setenv("GOOGLE_API_KEY", "  google-fallback-key  ")
    assert get_gemini_api_key() == "google-fallback-key"

    monkeypatch.setenv("GEMINI_API_KEY", "  gemini-primary-key  ")
    assert get_gemini_api_key() == "gemini-primary-key"

    monkeypatch.setenv("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/")
    assert get_gemini_base_url() == "https://generativelanguage.googleapis.com/v1beta"

    monkeypatch.setenv("GEMINI_BASE_URL", "https://proxy.example.com/custom/v1beta/")
    assert get_gemini_base_url() == "https://proxy.example.com/custom/v1beta"

    monkeypatch.setenv("GEMINI_IMAGE_MODEL", "nano-banana-2.1")
    assert get_gemini_image_model() == "nano-banana-2.1"


def test_resolve_gemini_image_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_IMAGE_MODEL", raising=False)

    mid, meta = resolve_gemini_image_model(None)
    assert mid == "gemini-nano-banana-3"
    assert meta["alias"] == "nano-banana-3"
    assert meta["supports_image_size"] is True
    assert meta["supports_background"] is True

    mid, meta = resolve_gemini_image_model("gemini-nano-banana-3")
    assert mid == "gemini-nano-banana-3"
    assert meta["alias"] == "nano-banana-3"
    assert meta["custom"] is False

    mid, meta = resolve_gemini_image_model("gemini-2.5-flash-image")
    assert mid == "gemini-2.5-flash-image"
    assert meta["supports_image_size"] is False
    assert meta["supports_background"] is False

    monkeypatch.setenv("GEMINI_IMAGE_MODEL", "nano-banana-2-lite")
    mid, meta = resolve_gemini_image_model(None)
    assert mid == "gemini-3.1-flash-lite-image"
    assert meta["alias"] == "nano-banana-2-lite"

    mid, meta = resolve_gemini_image_model("gemini-custom-exp-image")
    assert mid == "gemini-custom-exp-image"
    assert meta["custom"] is True
    assert meta["supports_image_size"] is True
    assert meta["supports_background"] is False


def test_generate_keyframe_gemini_nano_banana_3_payload_and_jpeg_to_png(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.delenv("GEMINI_BASE_URL", raising=False)
    monkeypatch.delenv("GEMINI_IMAGE_MODEL", raising=False)

    ref_png = tmp_path / "ref1.png"
    ref_jpg = tmp_path / "ref2.jpg"
    ref_png.write_bytes(_image_bytes("PNG", "RGB", (255, 0, 0)))
    ref_jpg.write_bytes(_image_bytes("JPEG", "RGB", (0, 255, 0)))

    out_png = tmp_path / "out" / "frame.png"
    returned_jpeg = base64.b64encode(_image_bytes("JPEG", "RGB", (10, 20, 30))).decode("ascii")
    mock_resp = _make_sse_response(
        [{"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/jpeg", "data": returned_jpeg}}]}}]}]
    )

    with patch("h3studio.media.load_dotenv_if_present"), patch("h3studio.media.requests.post", return_value=mock_resp) as mock_post:
        res = generate_keyframe_gemini(
            "Warm 35mm film still",
            out_png,
            ref_images=[ref_png, ref_jpg],
            aspect_ratio="16:9",
            image_size="2k",
            background="transparent",
        )

    assert res == out_png
    assert out_png.is_file()
    with Image.open(out_png) as img:
        assert img.format == "PNG"
        assert img.size == (32, 24)

    mock_post.assert_called_once()
    args, kwargs = mock_post.call_args
    assert args[0] == "https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:streamGenerateContent"
    assert kwargs["params"] == {"alt": "sse"}
    assert "key" not in kwargs["params"]
    assert kwargs["stream"] is True
    assert kwargs["headers"]["x-goog-api-key"] == "test-gemini-key"
    assert kwargs["headers"]["Connection"] == "close"
    assert kwargs["json"]["generationConfig"]["imageConfig"] == {
        "aspectRatio": "16:9",
        "imageSize": "2K",
        "background": "transparent",
    }
    parts = kwargs["json"]["contents"][0]["parts"]
    assert parts[0]["inlineData"]["mimeType"] == "image/png"
    assert parts[1]["inlineData"]["mimeType"] == "image/jpeg"
    assert parts[2] == {"text": "Warm 35mm film still"}


def test_generate_keyframe_gemini_preserves_rgba_alpha(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    rgba_b64 = base64.b64encode(_image_bytes("PNG", "RGBA", (10, 20, 30, 128))).decode("ascii")
    mock_resp = _make_response(
        200,
        {"candidates": [{"content": {"parts": [{"inline_data": {"mime_type": "image/png", "data": rgba_b64}}]}}]},
    )

    out_png = tmp_path / "sticker.png"
    with patch("h3studio.media.load_dotenv_if_present"), patch("h3studio.media.requests.post", return_value=mock_resp):
        generate_keyframe_gemini("Sticker", out_png, background="transparent")

    with Image.open(out_png) as img:
        assert img.format == "PNG"
        assert img.mode == "RGBA"


def test_generate_keyframe_gemini_25_omits_size_and_background(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    png_b64 = base64.b64encode(_image_bytes("PNG")).decode("ascii")
    mock_resp = _make_response(
        200,
        {"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/png", "data": png_b64}}]}}]},
    )

    out_png = tmp_path / "compat.png"
    with patch("h3studio.media.load_dotenv_if_present"), patch("h3studio.media.requests.post", return_value=mock_resp) as mock_post:
        generate_keyframe_gemini(
            "Classic shot",
            out_png,
            model="gemini-2.5-flash-image",
            aspect_ratio="9:16",
            image_size="4K",
            background="transparent",
        )

    image_cfg = mock_post.call_args.kwargs["json"]["generationConfig"]["imageConfig"]
    assert image_cfg == {"aspectRatio": "9:16"}


def test_generate_keyframe_gemini_retries_once_on_429_and_503(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    png_b64 = base64.b64encode(_image_bytes("PNG")).decode("ascii")
    r_429 = _make_response(429, text="rate limit")
    r_503 = _make_response(503, text="unavailable")
    r_200 = _make_sse_response(
        [{"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/png", "data": png_b64}}]}}]}]
    )

    out_png = tmp_path / "retry.png"
    with (
        patch("h3studio.media.load_dotenv_if_present"),
        patch("h3studio.media.time.sleep") as mock_sleep,
        patch("h3studio.media.requests.post", side_effect=[r_429, r_503, r_200]) as mock_post,
    ):
        generate_keyframe_gemini("Retry shot", out_png)

    assert mock_post.call_count == 3
    assert [c.args[0] for c in mock_sleep.call_args_list] == [2, 5]
    assert out_png.is_file()

    r_400 = _make_response(400, text="bad request")
    with (
        patch("h3studio.media.load_dotenv_if_present"),
        patch("h3studio.media.time.sleep") as mock_sleep,
        patch("h3studio.media.requests.post", return_value=r_400) as mock_post,
    ):
        with pytest.raises(RuntimeError, match="400"):
            generate_keyframe_gemini("Bad shot", tmp_path / "bad.png")
    assert mock_post.call_count == 1
    mock_sleep.assert_not_called()


def test_generate_keyframe_gemini_retries_on_proxy_error(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    png_b64 = base64.b64encode(_image_bytes("PNG")).decode("ascii")
    r_ok = _make_sse_response(
        [{"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/png", "data": png_b64}}]}}]}]
    )
    proxy_err = requests.exceptions.ProxyError("RemoteDisconnected('Remote end closed connection without response')")

    out_png = tmp_path / "proxy_retry.png"
    with (
        patch("h3studio.media.load_dotenv_if_present"),
        patch("h3studio.media.time.sleep") as mock_sleep,
        patch("h3studio.media.requests.post", side_effect=[proxy_err, r_ok]) as mock_post,
    ):
        generate_keyframe_gemini("Proxy retry shot", out_png)

    assert mock_post.call_count == 2
    mock_sleep.assert_called_once_with(2)
    assert out_png.is_file()


def test_encode_gemini_ref_image_compresses_large_opaque_and_keeps_alpha(tmp_path: Path) -> None:
    opaque_path = tmp_path / "big_opaque.png"
    alpha_path = tmp_path / "big_alpha.png"
    opaque_noise = os.urandom(600 * 600 * 3)
    opaque_img = Image.frombytes("RGB", (600, 600), opaque_noise)
    opaque_img.save(opaque_path, format="PNG")
    orig_bytes = opaque_path.read_bytes()
    assert len(orig_bytes) > 512 * 1024

    mime, b64 = _encode_gemini_ref_image(opaque_path)
    assert mime == "image/jpeg"
    assert len(base64.b64decode(b64)) < len(orig_bytes)
    assert opaque_path.read_bytes() == orig_bytes

    alpha_noise = bytearray(os.urandom(600 * 600 * 4))
    alpha_noise[3] = 0
    alpha_img = Image.frombytes("RGBA", (600, 600), bytes(alpha_noise))
    alpha_img.save(alpha_path, format="PNG")
    assert alpha_path.stat().st_size > 512 * 1024

    alpha_mime, _ = _encode_gemini_ref_image(alpha_path)
    assert alpha_mime == "image/png"


def test_generate_keyframe_gemini_skips_thought_image_part(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    thought_b64 = base64.b64encode(_image_bytes("PNG", "RGB", (255, 0, 0))).decode("ascii")
    final_b64 = base64.b64encode(_image_bytes("PNG", "RGB", (0, 200, 100))).decode("ascii")
    sse = _make_sse_response(
        [
            {"candidates": [{"content": {"parts": [{"thought": True, "inlineData": {"mimeType": "image/png", "data": thought_b64}}]}}]},
            {"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/png", "data": final_b64}}]}}]},
        ]
    )

    out_png = tmp_path / "final_only.png"
    with patch("h3studio.media.load_dotenv_if_present"), patch("h3studio.media.requests.post", return_value=sse):
        generate_keyframe_gemini("Thought skip", out_png)

    with Image.open(out_png) as img:
        assert img.getpixel((0, 0)) == (0, 200, 100)


def test_generate_keyframe_gemini_missing_key_raises(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)

    with patch("h3studio.media.load_dotenv_if_present"):
        with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
            generate_keyframe_gemini("Prompt", tmp_path / "x.png")


def test_check_gemini_status_states(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_BASE_URL", raising=False)
    monkeypatch.delenv("GEMINI_IMAGE_MODEL", raising=False)

    with patch("h3studio.media.load_dotenv_if_present"):
        missing = check_gemini_status()
        assert missing["authenticated"] is False
        assert missing["reason"] == "missing_gemini_api_key"
        assert missing["model"] == "gemini-nano-banana-3"

        monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
        with patch("h3studio.media.requests.get", return_value=_make_response(200, {"name": "models/gemini-nano-banana-3"})) as mock_get:
            ok = check_gemini_status()
            assert ok["authenticated"] is True
            assert ok["reason"] == "ok"
            assert mock_get.call_args.args[0] == "https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3"
            assert mock_get.call_args.kwargs["headers"] == {"x-goog-api-key": "test-gemini-key"}

        with patch("h3studio.media.requests.get", return_value=_make_response(403, text="forbidden")):
            bad = check_gemini_status()
            assert bad["authenticated"] is False
            assert bad["reason"].startswith("http_403")

        with patch("h3studio.media.requests.get", side_effect=requests.ConnectionError("offline")):
            net = check_gemini_status()
            assert net["authenticated"] is False
            assert net["reason"].startswith("network_error:")


def test_cli_gemini_commands(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    runner = CliRunner()
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)

    with patch("h3studio.cli.load_dotenv_if_present"), patch("h3studio.media.load_dotenv_if_present"):
        res_models = runner.invoke(app, ["models"])
        assert res_models.exit_code == 0, res_models.output
        assert "nano-banana-3" in res_models.output
        assert "gemini-nano-banana-3" in res_models.output

        res_missing = runner.invoke(app, ["gemini-status"])
        assert res_missing.exit_code == 2

        monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
        with patch("h3studio.media.requests.get", return_value=_make_response(200)):
            res_ok = runner.invoke(app, ["gemini-status", "--model", "nano-banana-3"])
            assert res_ok.exit_code == 0, res_ok.output
            assert "gemini-nano-banana-3" in res_ok.output

        png_b64 = base64.b64encode(_image_bytes("PNG")).decode("ascii")
        mock_resp = _make_response(
            200,
            {"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/png", "data": png_b64}}]}}]},
        )
        out_png = tmp_path / "cli_out.png"
        with patch("h3studio.media.requests.post", return_value=mock_resp) as mock_post:
            res_gen = runner.invoke(
                app,
                [
                    "generate-keyframe",
                    "--provider",
                    "gemini",
                    "--model",
                    "nano-banana-3",
                    "--aspect",
                    "16:9",
                    "--size",
                    "2K",
                    "--background",
                    "opaque",
                    "--prompt",
                    "CLI test",
                    "--out",
                    str(out_png),
                ],
            )
            assert res_gen.exit_code == 0, res_gen.output
            assert out_png.is_file()
            assert mock_post.call_args.kwargs["json"]["generationConfig"]["imageConfig"] == {
                "aspectRatio": "16:9",
                "imageSize": "2K",
                "background": "opaque",
            }


def test_load_dotenv_from_main_git_worktree(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    main_dir = tmp_path / "main_repo"
    wt_gitdir = main_dir / ".git" / "worktrees" / "wt1"
    wt_gitdir.mkdir(parents=True)
    (wt_gitdir / "commondir").write_text("../..\n", encoding="utf-8")
    (main_dir / ".env").write_text("GEMINI_API_KEY=from-main-worktree\n", encoding="utf-8")

    wt_dir = tmp_path / "linked_wt"
    wt_dir.mkdir()
    (wt_dir / ".git").write_text(f"gitdir: {wt_gitdir}\n", encoding="utf-8")

    loaded = load_dotenv_if_present(wt_dir)
    assert loaded == (main_dir / ".env").resolve()
    assert os.environ["GEMINI_API_KEY"] == "from-main-worktree"

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    (wt_dir / ".env").write_text("GEMINI_API_KEY=from-local-worktree\n", encoding="utf-8")
    loaded_local = load_dotenv_if_present(wt_dir)
    assert loaded_local == (wt_dir / ".env").resolve()
    assert os.environ["GEMINI_API_KEY"] == "from-local-worktree"
