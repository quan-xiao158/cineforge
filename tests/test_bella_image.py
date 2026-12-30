"""Tests for Bella image generation client, CineForge v2 provider, media helper, and CLI."""

from __future__ import annotations

import base64
import io
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
import requests
from PIL import Image
from typer.testing import CliRunner

from cineforge.core.capabilities import RouteQuery
from cineforge.core.ir import AssetContext, PromptSpec, ShotInputs, TaskSpec
from cineforge.providers import BellaImageProvider, MediaProvider, default_registry, recommend_providers
from h3studio.bella import (
    BELLA_BASE_URL,
    BELLA_MAX_IMAGE_BYTES,
    BellaAPIError,
    BellaConfigError,
    BellaImageClient,
    check_bella_status,
    generate_bella_image,
    generate_bella_images,
    resolve_bella_image_model,
    resolve_bella_image_size,
    save_bella_images,
)
from h3studio.cli import app
from h3studio.media import generate_keyframe


def _make_png_bytes(color: tuple[int, int, int] = (20, 120, 220), size: tuple[int, int] = (8, 8)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


class _FakeResponse:
    def __init__(
        self,
        status_code: int = 200,
        json_data: Any = None,
        content: bytes = b"",
        headers: dict[str, str] | None = None,
        text: str = "",
    ) -> None:
        self.status_code = status_code
        self._json_data = json_data
        self.content = content
        self.headers = headers or {}
        self.text = text
        self.closed = False

    def json(self) -> Any:
        if isinstance(self._json_data, Exception):
            raise self._json_data
        return self._json_data

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}")

    def iter_content(self, chunk_size: int = 1024):
        if self.content:
            yield self.content

    def close(self) -> None:
        self.closed = True


class _FakeSession:
    def __init__(self, get_handler=None, post_handler=None) -> None:
        self._get = get_handler
        self._post = post_handler
        self.get_calls: list[dict[str, Any]] = []
        self.post_calls: list[dict[str, Any]] = []

    def get(self, url: str, **kwargs: Any) -> _FakeResponse:
        self.get_calls.append({"url": url, **kwargs})
        if self._get is None:
            raise AssertionError(f"Unexpected GET {url}")
        return self._get(url, **kwargs)

    def post(self, url: str, **kwargs: Any) -> _FakeResponse:
        self.post_calls.append({"url": url, **kwargs})
        if self._post is None:
            raise AssertionError(f"Unexpected POST {url}")
        return self._post(url, **kwargs)


def test_model_resolution_and_hardcoded_base_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BELLA_BASE_URL", "https://should-be-ignored.example/v1")
    monkeypatch.setenv("BELLA_API_KEY", "sk-bella-test")

    assert resolve_bella_image_model(None) == "doubao-seedream-5.5-edits"
    assert resolve_bella_image_model("") == "doubao-seedream-5.5-edits"
    assert resolve_bella_image_model("doubao-seedream-5.5-edits") == "doubao-seedream-5.5-edits"
    assert resolve_bella_image_model("gpt-image-2-edits") == "gpt-image-2-edits"

    assert resolve_bella_image_size("doubao-seedream-5.5-edits", None) == "2048x2048"
    assert resolve_bella_image_size("gpt-image-2-edits", None) == "1024x1024"
    assert resolve_bella_image_size("gpt-image-2-edits", "1536x1024") == "1536x1024"

    with pytest.raises(ValueError, match="Unsupported Bella image model"):
        resolve_bella_image_model("doubao-seedream-4.5-gen")

    session = _FakeSession(
        get_handler=lambda url, **kw: _FakeResponse(200, {"data": [{"id": "gpt-image-2-edits"}]}),
    )
    client = BellaImageClient(session=session)
    client.list_models()
    assert session.get_calls[0]["url"] == f"{BELLA_BASE_URL}/models"
    assert "should-be-ignored" not in session.get_calls[0]["url"]


def test_auth_header_quirk_bearer_only_for_list_models() -> None:
    png_b64 = base64.b64encode(_make_png_bytes()).decode("ascii")
    session = _FakeSession(
        get_handler=lambda url, **kw: _FakeResponse(200, {"data": []}),
        post_handler=lambda url, **kw: _FakeResponse(200, {"data": [{"b64_json": png_b64}]}),
    )
    client = BellaImageClient(api_key="raw-secret-key", session=session)

    client.list_models()
    client.generate_image("a sunlit room", model="doubao-seedream-5.5-edits")
    assert session.get_calls[0]["headers"] == {"Authorization": "Bearer raw-secret-key"}
    assert session.post_calls[0]["headers"] == {"Authorization": "raw-secret-key"}
    assert session.post_calls[0]["url"] == f"{BELLA_BASE_URL}/images/generations"


def test_edit_image_fails_fast_before_downloading_remote_ref() -> None:
    session = _FakeSession()
    client = BellaImageClient(api_key="", session=session)
    with pytest.raises(BellaConfigError, match="BELLA_API_KEY"):
        client.edit_image(["https://example.com/ref.png"], "edit this")
    assert session.get_calls == []
    assert session.post_calls == []


def test_generate_image_payload_and_save_variants(tmp_path: Path) -> None:
    png_bytes = _make_png_bytes((255, 0, 0))
    png_b64 = base64.b64encode(png_bytes).decode("ascii")
    data_uri = f"data:image/png;base64,{png_b64}"

    session = _FakeSession(
        post_handler=lambda url, **kw: _FakeResponse(
            200,
            {"data": [{"b64_json": data_uri}, {"b64_json": png_b64}, {"url": "https://cdn.example/out.jpg"}]},
        ),
        get_handler=lambda url, **kw: _FakeResponse(
            200,
            content=b"\xff\xd8\xff\xe0fakejpeg",
            headers={"content-type": "image/jpeg"},
        ),
    )
    client = BellaImageClient(api_key="bella-key", session=session)
    resp = client.generate_image("warm living room", model="gpt-image-2-edits", n=3, user="u1")

    assert session.post_calls[0]["json"] == {
        "model": "gpt-image-2-edits",
        "prompt": "warm living room",
        "n": 3,
        "size": "1024x1024",
        "user": "u1",
    }

    saved = save_bella_images(resp, tmp_path / "out", prefix="gen", session=session)
    assert [p.name for p in saved] == ["gen-1.png", "gen-2.png", "gen-3.jpg"]
    assert saved[0].read_bytes() == png_bytes
    assert saved[1].read_bytes() == png_bytes
    assert saved[2].read_bytes().startswith(b"\xff\xd8\xff")


def test_edit_image_multipart_repeated_fields_limit_and_5xx_retry(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("h3studio.bella.time.sleep", lambda _s: None)
    local_img = tmp_path / "local.png"
    local_bytes = _make_png_bytes((0, 200, 0))
    local_img.write_bytes(local_bytes)
    remote_bytes = _make_png_bytes((0, 0, 200))
    out_b64 = base64.b64encode(_make_png_bytes((200, 200, 0))).decode("ascii")

    seen_attempts: list[dict[str, Any]] = []

    def fake_post(url: str, **kw: Any) -> _FakeResponse:
        files = kw["files"]
        img_entries = [(name, val[0], val[1].read(), val[2]) for name, val in files if name == "image"]
        fields = {name: val[1] for name, val in files if name != "image"}
        seen_attempts.append({"url": url, "headers": kw["headers"], "fields": fields, "images": img_entries})
        if len(seen_attempts) == 1:
            return _FakeResponse(503, {"error": "temporary"}, text="temporary")
        return _FakeResponse(200, {"data": [{"b64_json": out_b64}]})

    session = _FakeSession(
        get_handler=lambda url, **kw: _FakeResponse(200, content=remote_bytes),
        post_handler=fake_post,
    )
    client = BellaImageClient(api_key="bella-key", session=session)
    client.edit_image(
        [local_img, "https://example.com/style.png"],
        "combine refs",
        model="doubao-seedream-5.5-edits",
        size="2048x1152",
        extra_flag=True,
    )

    assert len(seen_attempts) == 2
    # Both attempts must read full image bytes from offset 0
    for attempt in seen_attempts:
        assert attempt["url"] == f"{BELLA_BASE_URL}/images/edits"
        assert attempt["headers"] == {"Authorization": "bella-key"}
        assert attempt["fields"] == {
            "prompt": "combine refs",
            "model": "doubao-seedream-5.5-edits",
            "n": "1",
            "size": "2048x1152",
            "extra_flag": "true",
        }
        assert len(attempt["images"]) == 2
        assert attempt["images"][0][0] == "image"
        assert attempt["images"][0][2] == local_bytes
        assert attempt["images"][1][0] == "image"
        assert attempt["images"][1][2] == remote_bytes

    oversized = tmp_path / "huge.png"
    with oversized.open("wb") as fh:
        fh.truncate(BELLA_MAX_IMAGE_BYTES + 1)
    with pytest.raises(ValueError, match="exceeds"):
        client.edit_image([oversized], "too big")


def test_high_level_single_and_multi_edit_batch(tmp_path: Path) -> None:
    ref = tmp_path / "ref.png"
    ref.write_bytes(_make_png_bytes((10, 10, 10)))
    out_b64 = base64.b64encode(_make_png_bytes((120, 60, 30))).decode("ascii")

    session = _FakeSession(
        post_handler=lambda url, **kw: _FakeResponse(200, {"data": [{"b64_json": out_b64}]}),
    )
    client = BellaImageClient(api_key="bella-key", session=session)

    # T2I single file
    t2i_out = tmp_path / "t2i.png"
    assert generate_bella_image("cat", t2i_out, model="gpt-image-2-edits", client=client) == t2i_out
    assert t2i_out.is_file()
    assert session.post_calls[-1]["url"].endswith("/images/generations")

    # I2I single file
    i2i_out = tmp_path / "i2i.png"
    assert generate_bella_image("restyle", i2i_out, ref_images=[ref], client=client) == i2i_out
    assert i2i_out.is_file()
    assert session.post_calls[-1]["url"].endswith("/images/edits")

    # I2I batch n=2 sends 2 separate n=1 edit calls
    before = len(session.post_calls)
    batch = generate_bella_images(
        "variant",
        tmp_path / "batch",
        ref_images=[ref],
        model="doubao-seedream-5.5-edits",
        n=2,
        prefix="shot",
        client=client,
    )
    assert len(session.post_calls) - before == 2
    assert [p.name for p in batch] == ["shot-1.png", "shot-2.png"]
    for call in session.post_calls[before:]:
        n_values = [val[1] for name, val in call["files"] if name == "n"]
        assert n_values == ["1"]


def test_check_bella_status_variants(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("h3studio.bella.load_dotenv_if_present", lambda *a, **kw: None)
    monkeypatch.delenv("BELLA_API_KEY", raising=False)
    missing = check_bella_status()
    assert missing["authenticated"] is False
    assert missing["reason"] == "missing_bella_api_key"
    assert missing["base_url"] == BELLA_BASE_URL

    monkeypatch.setenv("BELLA_API_KEY", "k-test")
    ok_session = _FakeSession(get_handler=lambda url, **kw: _FakeResponse(200, {"data": []}))
    ok = check_bella_status(session=ok_session)
    assert ok["authenticated"] is True
    assert ok_session.get_calls[0]["headers"] == {"Authorization": "Bearer k-test"}

    unauth_session = _FakeSession(get_handler=lambda url, **kw: _FakeResponse(401, text="bad key"))
    unauth = check_bella_status(session=unauth_session)
    assert unauth["authenticated"] is False
    assert unauth["reason"].startswith("http_401")

    def _boom(url: str, **kw: Any) -> _FakeResponse:
        raise requests.ConnectionError("offline")

    net_err = check_bella_status(session=_FakeSession(get_handler=_boom))
    assert net_err["authenticated"] is False
    assert net_err["reason"].startswith("network_error")


def test_bella_provider_adapter_registry_and_router(tmp_path: Path) -> None:
    provider = BellaImageProvider()
    assert isinstance(provider, MediaProvider)
    reg = default_registry()
    assert reg.get("bella").capabilities.provider_id == "bella"

    recs = recommend_providers(RouteQuery(task_type="image_gen", aspect="16:9", uses_local_real_face=True), registry=reg)
    by_id = {r.provider_id: r for r in recs}
    assert by_id["bella"].eligible is True

    ctx = AssetContext(base_dir=tmp_path)
    bad_task = TaskSpec(id="v1", task_type="t2v", prompt=PromptSpec(raw="video"))
    assert [d.rule_id for d in provider.validate_task(bad_task, ctx)] == ["BELLA_UNSUPPORTED_TASK"]

    bad_model = TaskSpec(id="i1", task_type="image_gen", model="unknown", prompt=PromptSpec(raw="pic"))
    assert any(d.rule_id == "BELLA_INVALID_MODEL" for d in provider.validate_task(bad_model, ctx))

    ref = tmp_path / "ref.png"
    ref.write_bytes(_make_png_bytes())
    task = TaskSpec(
        id="kf1",
        task_type="image_gen",
        model="gpt-image-2-edits",
        prompt=PromptSpec(raw="make it golden hour"),
        inputs=ShotInputs(ref_images=["ref.png"]),
    )
    assert provider.validate_task(task, ctx) == []
    dry = provider.build_dry_run(task, ctx)
    assert dry["base_url"] == BELLA_BASE_URL
    assert dry["endpoint"] == "/images/edits"
    assert dry["payload"]["model"] == "gpt-image-2-edits"

    with patch("cineforge.providers.bella.generate_bella_image") as mock_gen:
        result = provider.execute(task, ctx)
    assert result.status == "succeeded"
    assert result.output_paths == [str(tmp_path / "renders" / "kf1.png")]
    assert mock_gen.call_args.kwargs["model"] == "gpt-image-2-edits"
    assert mock_gen.call_args.kwargs["ref_images"] == [ref.resolve()]


def test_generate_keyframe_media_helper_bella_and_auto(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    out_png = tmp_path / "kf.png"
    monkeypatch.setattr("h3studio.config.load_dotenv_if_present", lambda *a, **kw: None)
    monkeypatch.delenv("ARK_API_KEY", raising=False)
    monkeypatch.delenv("VOLC_ARK_API_KEY", raising=False)
    monkeypatch.setenv("BELLA_API_KEY", "bella-auto")

    with patch("h3studio.bella.generate_bella_image", return_value=out_png) as mock_bella:
        assert generate_keyframe("hero", out_png, provider="bella", model="gpt-image-2-edits") == out_png
        assert mock_bella.call_args.kwargs["model"] == "gpt-image-2-edits"

        assert generate_keyframe("hero auto", out_png, provider="auto") == out_png
        assert mock_bella.call_count == 2

    monkeypatch.delenv("BELLA_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="BELLA_API_KEY"):
        generate_keyframe("hero none", out_png, provider="auto")


def test_cli_bella_commands_and_models(tmp_path: Path) -> None:
    runner = CliRunner()

    res_models = runner.invoke(app, ["models"])
    assert res_models.exit_code == 0, res_models.output
    assert "doubao-seedream-5.5-edits" in res_models.output
    assert "gpt-image-2-edits" in res_models.output

    with patch("h3studio.cli.check_bella_status", return_value={"authenticated": False, "reason": "missing_bella_api_key", "base_url": BELLA_BASE_URL, "models": []}):
        res_st_missing = runner.invoke(app, ["bella-status"])
    assert res_st_missing.exit_code == 2

    with patch("h3studio.cli.check_bella_status", return_value={"authenticated": True, "reason": "ok", "base_url": BELLA_BASE_URL, "models": ["doubao-seedream-5.5-edits", "gpt-image-2-edits"]}):
        res_st_ok = runner.invoke(app, ["bella-status"])
    assert res_st_ok.exit_code == 0

    out_png = tmp_path / "single.png"
    with patch("h3studio.cli.generate_bella_image", return_value=out_png) as mock_single:
        res_img = runner.invoke(app, ["bella-image", "-p", "sky", "-o", str(out_png), "-m", "gpt-image-2-edits"])
    assert res_img.exit_code == 0, res_img.output
    assert mock_single.call_args.kwargs["model"] == "gpt-image-2-edits"

    with patch("h3studio.cli.generate_bella_images", return_value=[tmp_path / "out-1.png", tmp_path / "out-2.png"]) as mock_batch:
        res_batch = runner.invoke(app, ["bella-image", "-p", "sky", "-o", str(tmp_path / "out.png"), "--n", "2"])
    assert res_batch.exit_code == 0, res_batch.output
    assert mock_batch.call_args.kwargs["n"] == 2
    assert mock_batch.call_args.kwargs["prefix"] == "out"

    with patch("h3studio.cli.generate_keyframe", side_effect=BellaConfigError("BELLA_API_KEY missing")):
        res_kf_err = runner.invoke(app, ["generate-keyframe", "-p", "sky", "-o", str(out_png), "--provider", "bella"])
    assert res_kf_err.exit_code == 2

    with patch("h3studio.cli.generate_keyframe", return_value=out_png) as mock_kf:
        res_kf_ok = runner.invoke(
            app,
            ["generate-keyframe", "-p", "sky", "-o", str(out_png), "--provider", "bella", "--model", "doubao-seedream-5.5-edits"],
        )
    assert res_kf_ok.exit_code == 0, res_kf_ok.output
    assert mock_kf.call_args.kwargs["provider"] == "bella"
    assert mock_kf.call_args.kwargs["model"] == "doubao-seedream-5.5-edits"

    # Bad payload raises BellaAPIError
    bad_session = _FakeSession(post_handler=lambda url, **kw: _FakeResponse(400, {"error": "bad prompt"}))
    with pytest.raises(BellaAPIError, match="HTTP 400"):
        BellaImageClient(api_key="k", session=bad_session).generate_image("bad")
