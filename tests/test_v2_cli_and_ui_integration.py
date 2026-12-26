"""Integration tests for CineForge v2 CLI commands, /api/overview, and /media/blob/<sha256>."""

from __future__ import annotations

import json
import os
import subprocess
import threading
import urllib.error
import urllib.request
from pathlib import Path

import pytest
from typer.testing import CliRunner

from cineforge.assets.cas import LocalCAS
from cineforge.assets.store.sqlite import SQLiteStore
from h3studio.cli import app
from h3studio.media import ffmpeg_bin
from h3studio.ui_pages import render_dashboard_html
from h3studio.ui_server import create_review_server

runner = CliRunner()


def _make_synthetic_mp4(path: Path, duration: float = 2.0) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c=blue:s=320x240:r=24:d={duration}",
        "-f",
        "lavfi",
        "-i",
        f"sine=frequency=440:sample_rate=48000:duration={duration}",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(path),
    ]
    subprocess.run(cmd, check=True, capture_output=True)


def _http_get(url: str, headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, {k.lower(): v for k, v in exc.headers.items()}, exc.read()


def test_cli_v2_doctor_setup_and_route(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    data_dir = tmp_path / "data"
    vault_dir = tmp_path / "vault"
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("CINEFORGE_VAULT_DIR", str(vault_dir))
    monkeypatch.chdir(tmp_path)

    res_doc = runner.invoke(app, ["doctor"])
    assert res_doc.exit_code == 0, res_doc.output
    assert "python" in res_doc.output
    assert "ffmpeg" in res_doc.output
    assert not (data_dir / "catalog.db").exists()

    res_setup_vault = runner.invoke(app, ["setup", "vault"])
    assert res_setup_vault.exit_code == 0, res_setup_vault.output
    assert (vault_dir / "blobs" / "sha256").is_dir()
    assert (vault_dir / "manifests" / "assets").is_dir()

    res_setup_flow = runner.invoke(app, ["setup", "flow"])
    assert res_setup_flow.exit_code == 0, res_setup_flow.output
    assert "flow-mcp" in res_setup_flow.output

    res_setup_audio = runner.invoke(app, ["setup", "audio-models"])
    assert res_setup_audio.exit_code == 0, res_setup_audio.output
    assert "Qwen3-TTS" in res_setup_audio.output

    res_route = runner.invoke(
        app,
        ["route", "--task", "ref2v", "--aspect", "9:16", "--duration", "6", "--real-face", "--ref-voice", "--json"],
    )
    assert res_route.exit_code == 0, res_route.output
    recs = json.loads(res_route.output)
    assert isinstance(recs, list) and recs
    by_id = {r["provider_id"]: r for r in recs}
    assert by_id["colab_h3"]["eligible"] is True
    assert by_id["volcengine"]["eligible"] is False

    res_route_table = runner.invoke(
        app,
        ["route", "--task", "t2v", "--lip-sync", "--fl-and-ref"],
    )
    assert res_route_table.exit_code == 0, res_route_table.output
    assert "Provider Route" in res_route_table.output


def test_cli_v2_assets_takes_sync_pack_and_backfill(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    src_data = tmp_path / "src_data"
    dst_data = tmp_path / "dst_data"
    pack_data = tmp_path / "pack_data"
    vault_dir = tmp_path / "vault"
    ws_dir = tmp_path / "ws"
    (ws_dir / "library" / "characters").mkdir(parents=True)
    hero_lib = ws_dir / "library" / "characters" / "hero_lib.png"
    hero_lib.write_bytes(b"library-hero-bytes")

    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(src_data))
    monkeypatch.setenv("CINEFORGE_VAULT_DIR", str(vault_dir))

    # asset-ingest (+ job recording via --model/--cost/--cost-unit)
    hero = tmp_path / "hero.png"
    hero.write_bytes(b"hero-png-data")
    r_ing = runner.invoke(
        app,
        [
            "asset-ingest",
            str(hero),
            "--kind",
            "character",
            "--id",
            "char_hero",
            "--title",
            "Hero Sheet",
            "--ip",
            "demo_ip",
            "--project",
            "story_a",
            "--provider",
            "gemini_media",
            "--sync-tier",
            "hot",
            "--model",
            "nano-banana-3",
            "--cost",
            "0.04",
            "--cost-unit",
            "usd",
        ],
    )
    assert r_ing.exit_code == 0, r_ing.output
    assert "asset://char_hero" in r_ing.output

    # asset-list (--json + filters)
    r_list = runner.invoke(app, ["asset-list", "--kind", "character", "--provider", "gemini_media", "--json"])
    assert r_list.exit_code == 0, r_list.output
    listed = json.loads(r_list.output)
    assert [a["asset_id"] for a in listed] == ["char_hero"]

    # asset-bind
    r_bind = runner.invoke(
        app,
        [
            "asset-bind",
            "char_hero",
            "--provider",
            "flow",
            "--remote-kind",
            "flow_character",
            "--remote-id",
            "flow_char_01",
            "--account-scope",
            "personal",
            "--expires-at",
            "2099-01-01T00:00:00+00:00",
        ],
    )
    assert r_bind.exit_code == 0, r_bind.output
    assert "flow_char_01" in r_bind.output

    # take-import
    take_file = tmp_path / "shot01_take1.mp4"
    take_file.write_bytes(b"fake-take-video")
    r_take = runner.invoke(
        app,
        [
            "take-import",
            str(take_file),
            "--project",
            "story_a",
            "--shot",
            "shot_01",
            "--provider",
            "kling",
            "--model",
            "kling-v4.5",
            "--remote-id",
            "kling_task_9",
            "--cost",
            "15",
            "--cost-unit",
            "kling_credits",
            "--prompt-hash",
            "deadbeef",
            "--sync-tier",
            "warm",
        ],
    )
    assert r_take.exit_code == 0, r_take.output
    assert "Take imported:" in r_take.output

    # asset-verify
    r_ver = runner.invoke(app, ["asset-verify"])
    assert r_ver.exit_code == 0, r_ver.output
    assert "corrupted=0" in r_ver.output

    # sync-push (default hot only -> char_hero only, warm take skipped)
    r_push = runner.invoke(app, ["sync-push", "--project", "story_a"])
    assert r_push.exit_code == 0, r_push.output
    assert "assets=1" in r_push.output

    # sync-pull into fresh data dir (no bindings leaked)
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(dst_data))
    r_pull = runner.invoke(app, ["sync-pull", "--vault-dir", str(vault_dir), "--project", "story_a"])
    assert r_pull.exit_code == 0, r_pull.output
    assert "assets=1" in r_pull.output
    dst_store = SQLiteStore(dst_data / "catalog.db")
    assert dst_store.get_asset("char_hero") is not None
    assert dst_store.list_bindings() == []

    # pack-export from src_data (includes warm, strips bindings)
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(src_data))
    zip_path = tmp_path / "story_a.cfpack.zip"
    r_exp = runner.invoke(app, ["pack-export", "-o", str(zip_path), "--project", "story_a"])
    assert r_exp.exit_code == 0, r_exp.output
    assert zip_path.is_file()

    # pack-import into pack_data
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(pack_data))
    r_imp = runner.invoke(app, ["pack-import", str(zip_path)])
    assert r_imp.exit_code == 0, r_imp.output
    assert "assets=2" in r_imp.output
    assert SQLiteStore(pack_data / "catalog.db").list_bindings() == []

    # asset-backfill (idempotent)
    bf_data = tmp_path / "bf_data"
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(bf_data))
    r_bf1 = runner.invoke(app, ["asset-backfill", "--workspace-dir", str(ws_dir)])
    assert r_bf1.exit_code == 0, r_bf1.output
    assert "ingested=1" in r_bf1.output
    r_bf2 = runner.invoke(app, ["asset-backfill", "--workspace-dir", str(ws_dir)])
    assert r_bf2.exit_code == 0, r_bf2.output
    assert "ingested=0" in r_bf2.output
    assert "deduplicated=1" in r_bf2.output


def test_cli_v2_post_preset(tmp_path: Path) -> None:
    master = tmp_path / "master.mp4"
    _make_synthetic_mp4(master, duration=2.0)
    out_dir = tmp_path / "out"

    res = runner.invoke(
        app,
        [
            "post-preset",
            str(master),
            "--hook-start",
            "0.5",
            "--hook-duration",
            "0.6",
            "--out-dir",
            str(out_dir),
            "--name-prefix",
            "demo",
            "--black-gap",
            "0.2",
            "--tail-fade",
            "0.3",
        ],
    )
    assert res.exit_code == 0, res.output
    assert (out_dir / "demo_hook.mp4").is_file()
    assert (out_dir / "demo_with_hook.mp4").is_file()


def test_ui_overview_and_blob_streaming(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ws_dir = tmp_path / "ws"
    stories_dir = ws_dir / "stories"
    stories_dir.mkdir(parents=True)
    data_dir = tmp_path / "data"
    missing_vault = tmp_path / "missing_vault"
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(data_dir))
    monkeypatch.setenv("CINEFORGE_VAULT_DIR", str(missing_vault))
    monkeypatch.setattr(
        "h3studio.ui_server._collect_runtime_status",
        lambda force_db_check=False: {
            "colab": {"authenticated": True, "active_sessions": ["sess-g4"]},
            "volcengine": {"configured": False},
            "blender": {"installed": False},
            "database": {"connected": False},
        },
    )

    server = create_review_server(
        stories_root=stories_dir,
        workspace_root=ws_dir,
        host="127.0.0.1",
        port=0,
    )
    port = server.server_address[1]
    base = f"http://127.0.0.1:{port}"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        # 1. No DB yet -> must NOT create catalog.db
        code, _, raw = _http_get(f"{base}/api/overview")
        assert code == 200
        overview = json.loads(raw)
        assert overview == {
            "colab_active_count": 1,
            "catalog_db_exists": False,
            "catalog_asset_count": 0,
            "vault_configured": True,
            "vault_mounted": False,
            "active_runs_count": 0,
        }
        assert not (data_dir / "catalog.db").exists()

        # 2. Populate DB + CAS + mount vault
        missing_vault.mkdir(parents=True)
        store = SQLiteStore(data_dir / "catalog.db")
        cas = LocalCAS(data_dir)
        sample = tmp_path / "clip.mp4"
        payload = b"0123456789abcdef" * 4
        sample.write_bytes(payload)
        sha, ext, size, _ = cas.put_file(sample)
        store.upsert_asset(
            {
                "asset_id": "clip_01",
                "kind": "video_clip",
                "title": "Clip 01",
                "sha256": sha,
                "ext": ext,
                "mime_type": "video/mp4",
                "size_bytes": size,
            }
        )
        store.upsert_render_run({"run_id": "run_01", "project_id": "p1", "status": "running"})

        code, _, raw = _http_get(f"{base}/api/overview")
        assert code == 200
        overview2 = json.loads(raw)
        assert overview2["catalog_db_exists"] is True
        assert overview2["catalog_asset_count"] == 1
        assert overview2["vault_configured"] is True
        assert overview2["vault_mounted"] is True
        assert overview2["active_runs_count"] == 1

        # 3. /media/blob/<sha256> 200 full
        code, hdrs, body = _http_get(f"{base}/media/blob/{sha}")
        assert code == 200
        assert hdrs.get("accept-ranges") == "bytes"
        assert body == payload

        # 4. /media/blob/<sha256> 206 Range
        code, hdrs, body = _http_get(f"{base}/media/blob/{sha}", headers={"Range": "bytes=4-11"})
        assert code == 206
        assert hdrs.get("content-range") == f"bytes 4-11/{len(payload)}"
        assert body == payload[4:12]

        # 5. 400 invalid hash (short, uppercase, traversal)
        for bad in ("deadbeef", sha.upper(), "../secret"):
            code, _, _ = _http_get(f"{base}/media/blob/{bad}")
            assert code == 400, bad

        # 6. 404 missing valid hash
        missing_sha = ("0" if sha[0] != "0" else "1") * 64
        code, _, _ = _http_get(f"{base}/media/blob/{missing_sha}")
        assert code == 404

        # 7. Dashboard HTML exposes overview badge hooks
        html = render_dashboard_html()
        assert "/api/overview" in html
        assert "assetCountBadge" in html
        assert "vaultStatusBadge" in html
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)
