"""Unit tests for Phase A config, LocalCAS, SQLiteStore, and AssetRegistry."""

from __future__ import annotations

import errno
import json
import os
import sqlite3
import stat
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import pytest

from cineforge.assets.cas import LocalCAS
from cineforge.assets.registry import AssetRegistry
from cineforge.assets.store.protocol import CatalogStore
from cineforge.assets.store.sqlite import SQLiteStore
from cineforge.core.config import get_catalog_db_path, get_data_dir, get_vault_dir


def test_config_env_and_defaults(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CINEFORGE_DATA_DIR", raising=False)
    monkeypatch.delenv("CINEFORGE_VAULT_DIR", raising=False)

    assert get_data_dir(tmp_path) == tmp_path / "data"
    assert get_catalog_db_path(tmp_path / "custom") == tmp_path / "custom" / "catalog.db"
    assert get_vault_dir() is None

    env_data = tmp_path / "env_data"
    env_vault = tmp_path / "vault"
    monkeypatch.setenv("CINEFORGE_DATA_DIR", str(env_data))
    monkeypatch.setenv("CINEFORGE_VAULT_DIR", str(env_vault))
    assert get_data_dir(tmp_path) == env_data
    assert get_catalog_db_path() == env_data / "catalog.db"
    assert get_vault_dir() == env_vault

    monkeypatch.setenv("CINEFORGE_DATA_DIR", "rel_data")
    assert get_data_dir(tmp_path) == tmp_path / "rel_data"


def test_cas_put_dedup_readonly_link_and_verify(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    cas = LocalCAS(data_dir)
    src = tmp_path / "sample.PNG"
    src.write_bytes(b"hello-cineforge-cas")

    sha, ext, size, blob = cas.put_file(src)
    assert ext == ".png"
    assert size == len(b"hello-cineforge-cas")
    assert blob == cas.blob_path(sha, "PNG")
    assert blob == data_dir / "blobs" / "sha256" / sha[:2] / sha[2:4] / f"{sha}.png"
    assert cas.has_blob(sha, ".png")
    assert stat.S_IMODE(blob.stat().st_mode) == 0o444

    # Second put of identical bytes returns existing blob without overwriting.
    inode_before = blob.stat().st_ino
    sha2, ext2, size2, blob2 = cas.put_file(src)
    assert (sha2, ext2, size2, blob2) == (sha, ext, size, blob)
    assert blob2.stat().st_ino == inode_before

    # Hardlink creation reuses the same inode.
    link_dest = tmp_path / "workspace" / "view.png"
    cas.link_blob(sha, ".png", link_dest)
    assert os.path.samefile(blob, link_dest)
    # Re-linking the same file is a no-op.
    assert cas.link_blob(sha, ".png", link_dest) == link_dest

    # EXDEV falls back to symlink.
    sym_dest = tmp_path / "workspace" / "sym.png"
    with patch("cineforge.assets.cas.os.link", side_effect=OSError(errno.EXDEV, "cross-device")):
        cas.link_blob(sha, ".png", sym_dest)
    assert sym_dest.is_symlink()
    assert sym_dest.read_bytes() == b"hello-cineforge-cas"

    # Verify passes cleanly, then catches bit-rot corruption.
    assert cas.verify_all() == {"checked": 1, "ok": 1, "corrupted": []}
    os.chmod(blob, 0o644)
    blob.write_bytes(b"corrupted-content")
    report = cas.verify_all()
    assert report["checked"] == 1
    assert report["ok"] == 0
    assert report["corrupted"] == [str(blob)]


def test_sqlite_wal_fk_all_tables_and_crud(tmp_path: Path) -> None:
    db_path = tmp_path / "catalog.db"
    store = SQLiteStore(db_path)
    assert isinstance(store, CatalogStore)

    conn = sqlite3.connect(db_path)
    try:
        mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
    finally:
        conn.close()

    assert mode.lower() == "wal"
    expected_tables = {
        "ip_packs",
        "assets",
        "asset_platform_bindings",
        "generation_jobs",
        "asset_lineage",
        "render_runs",
        "render_shot_states",
        "render_events",
        "review_decisions",
    }
    assert expected_tables.issubset(tables)

    # Foreign keys are enforced.
    with pytest.raises(sqlite3.IntegrityError):
        store.upsert_binding(
            {
                "asset_id": "missing_asset",
                "sha256": "abcd1234",
                "provider": "volcengine",
                "remote_kind": "ark_asset",
                "remote_id": "asset://nope",
            }
        )

    pack = store.upsert_ip_pack({"ip_id": "gugugaga", "name": "Gugugaga", "meta_json": {"tier": "core"}})
    assert store.get_ip_pack("gugugaga") == pack
    assert len(store.list_ip_packs()) == 1

    parent = store.upsert_asset(
        {
            "asset_id": "char_gugugaga",
            "kind": "character",
            "ip_id": "gugugaga",
            "project_id": "story_01",
            "title": "Hero Sheet",
            "sha256": "a" * 64,
            "ext": ".png",
            "mime_type": "image/png",
            "size_bytes": 123,
            "source_provider": "gemini_media",
            "semantic_json": {"wardrobe": "winter"},
            "sync_tier": "hot",
        }
    )
    child = store.upsert_asset(
        {
            "asset_id": "clip_s01",
            "kind": "video_clip",
            "ip_id": "gugugaga",
            "project_id": "story_01",
            "title": "Shot 01",
            "sha256": "b" * 64,
            "ext": ".mp4",
            "mime_type": "video/mp4",
            "size_bytes": 456,
            "source_provider": "colab_h3",
            "sync_tier": "warm",
        }
    )
    assert store.get_asset("char_gugugaga")["created_at"] == parent["created_at"]
    assert [a["asset_id"] for a in store.find_assets_by_sha256("A" * 64)] == ["char_gugugaga"]
    assert [a["asset_id"] for a in store.list_assets(kind="character", ip_id="gugugaga", q="winter")] == [
        "char_gugugaga"
    ]
    assert [a["asset_id"] for a in store.list_assets(provider="colab_h3", sync_tier="warm")] == ["clip_s01"]

    store.upsert_binding(
        {
            "asset_id": "char_gugugaga",
            "sha256": parent["sha256"],
            "provider": "kling",
            "remote_kind": "kling_element",
            "remote_id": "el_123",
        }
    )
    assert len(store.list_bindings(asset_id="char_gugugaga", provider="kling")) == 1

    job = store.upsert_job(
        {
            "job_id": "job_01",
            "project_id": "story_01",
            "shot_id": "shot_01",
            "task_type": "video_gen",
            "provider": "colab_h3",
            "status": "succeeded",
            "output_asset_id": child["asset_id"],
            "cost_amount": 0.4,
            "cost_unit": "colab_cu",
        }
    )
    assert len(store.list_jobs(project_id="story_01", status="succeeded", limit=10)) == 1

    store.add_lineage(child["asset_id"], parent["asset_id"], "ref_image", job_id=job["job_id"])
    assert len(store.list_lineage(child["asset_id"])) == 1
    assert len(store.list_lineage(parent["asset_id"])) == 1

    store.upsert_render_run({"run_id": "run_1", "project_id": "story_01", "status": "running", "total_units": 3})
    store.upsert_render_shot_state(
        {"run_id": "run_1", "shot_id": "shot_01", "status": "done", "output_asset_id": child["asset_id"]}
    )
    event_id = store.append_render_event({"run_id": "run_1", "shot_id": "shot_01", "message": "Rendered"})
    assert event_id >= 1
    assert [r["run_id"] for r in store.list_render_runs(limit=5)] == ["run_1"]

    store.upsert_review_decision(
        {"project_id": "story_01", "shot_id": "shot_01", "status": "keep", "active_asset_id": child["asset_id"]}
    )
    decisions = store.load_review_decisions("story_01")
    assert decisions["shot_01"]["status"] == "keep"

    snap = store.export_snapshot()
    for table in expected_tables:
        assert len(snap[table]) == (2 if table == "assets" else 1)


def test_registry_stale_expiry_take_and_export(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    registry = AssetRegistry(data_dir=data_dir)

    char_v1 = tmp_path / "hero_v1.png"
    char_v1.write_bytes(b"hero-image-v1")
    asset = registry.ingest_asset(char_v1, kind="character", asset_id="hero_sheet", source_provider="gemini_media")
    assert asset["mime_type"] == "image/png"

    now = datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)
    future = (now + timedelta(hours=1)).isoformat()
    past = (now - timedelta(hours=1)).isoformat()

    registry.bind_remote(
        "hero_sheet",
        provider="volcengine",
        remote_kind="tos_url",
        remote_id="https://example.com/v1.png",
        expires_at=future,
    )
    valid = registry.get_valid_binding("hero_sheet", provider="volcengine", remote_kind="tos_url", now=now)
    assert valid is not None and valid["remote_id"] == "https://example.com/v1.png"

    # Expired binding is rejected.
    registry.bind_remote(
        "hero_sheet",
        provider="volcengine",
        remote_kind="tos_url",
        remote_id="https://example.com/expired.png",
        expires_at=past,
    )
    assert registry.get_valid_binding("hero_sheet", provider="volcengine", remote_kind="tos_url", now=now) is None

    # Fresh permanent binding becomes stale after asset content changes.
    registry.bind_remote(
        "hero_sheet",
        provider="flow",
        remote_kind="flow_character",
        remote_id="char_abc",
    )
    assert registry.get_valid_binding("hero_sheet", provider="flow", now=now) is not None

    char_v2 = tmp_path / "hero_v2.png"
    char_v2.write_bytes(b"hero-image-v2")
    registry.ingest_asset(char_v2, kind="character", asset_id="hero_sheet")
    assert registry.get_valid_binding("hero_sheet", provider="flow", now=now) is None

    # import_take creates asset + succeeded job + lineage.
    take_file = tmp_path / "take1.mp4"
    take_file.write_bytes(b"fake-mp4-bytes")
    result = registry.import_take(
        take_file,
        project_id="demo_story",
        shot_id="shot_01",
        provider="kling",
        model_id="kling-v4.5",
        cost_amount=15.0,
        cost_unit="kling_credits",
        parent_assets=[("hero_sheet", "ref_image")],
    )
    assert result["job"]["status"] == "succeeded"
    assert result["job"]["output_asset_id"] == result["asset"]["asset_id"]
    lineage = registry.store.list_lineage(result["asset"]["asset_id"])
    assert len(lineage) == 1
    assert lineage[0]["parent_asset_id"] == "hero_sheet"
    assert lineage[0]["job_id"] == result["job"]["job_id"]

    # export_json writes readable snapshot.
    out_json = tmp_path / "snapshots" / "catalog.json"
    snap = registry.export_json(out_json)
    loaded = json.loads(out_json.read_text(encoding="utf-8"))
    assert loaded["exported_at"] == snap["exported_at"]
    assert len(loaded["assets"]) == 2
    assert len(loaded["generation_jobs"]) == 1
