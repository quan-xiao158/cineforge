"""Tests for Phase A Vault sync, .cfpack.zip export/import, and doctor/setup."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

import pytest

from cineforge.assets.cas import LocalCAS
from cineforge.assets.pack import export_cfpack, import_cfpack
from cineforge.assets.store.sqlite import SQLiteStore
from cineforge.assets.vault import LocalPathVault, pull_from_vault, push_to_vault
from cineforge.core.config import get_catalog_db_path
from cineforge.core.doctor import run_doctor, setup_component


def _make_asset(
    cas: LocalCAS,
    store: SQLiteStore,
    tmp_path: Path,
    *,
    asset_id: str,
    content: bytes,
    ext: str = ".png",
    kind: str = "character",
    ip_id: str | None = "ip_demo",
    project_id: str | None = "story_a",
    sync_tier: str = "hot",
) -> str:
    src = tmp_path / f"{asset_id}{ext}"
    src.write_bytes(content)
    sha256, norm_ext, size_bytes, _ = cas.put_file(src)
    store.upsert_asset(
        {
            "asset_id": asset_id,
            "kind": kind,
            "ip_id": ip_id,
            "project_id": project_id,
            "title": asset_id,
            "sha256": sha256,
            "ext": norm_ext,
            "mime_type": "image/png" if norm_ext == ".png" else "video/mp4",
            "size_bytes": size_bytes,
            "source_provider": "local",
            "media_meta_json": "{}",
            "semantic_json": "{}",
            "sync_tier": sync_tier,
            "status": "verified",
        }
    )
    return sha256


def test_local_path_vault_traversal_and_atomic_io(tmp_path: Path) -> None:
    vault = LocalPathVault(tmp_path / "vault")

    with pytest.raises(ValueError):
        vault.exists("../escape")
    with pytest.raises(ValueError):
        vault.write_manifest("/abs/path.json", {"a": 1})
    with pytest.raises(ValueError):
        vault.read_manifest("manifests/../../secret.json")
    with pytest.raises(ValueError):
        vault.list_manifests("../outside")
    with pytest.raises(ValueError):
        vault.write_manifest("manifests\\bad.json", {"a": 1})

    vault.write_manifest("manifests/assets/a1.json", {"asset_id": "a1", "title": "测试"})
    assert vault.exists("manifests/assets/a1.json")
    assert vault.list_manifests("manifests/assets") == ["manifests/assets/a1.json"]
    assert vault.read_manifest("manifests/assets/a1.json") == {"asset_id": "a1", "title": "测试"}
    assert not list((tmp_path / "vault").rglob("*.tmp"))

    src = tmp_path / "blob.bin"
    src.write_bytes(b"hello-vault")
    digest = "ab" * 32
    rel = vault.put_blob(digest, "PNG", src)
    assert rel == f"blobs/sha256/ab/ab/{digest}.png"

    # Existing immutable blob is not overwritten
    src.write_bytes(b"mutated-data")
    vault.put_blob(digest, ".png", src)
    out = tmp_path / "out.png"
    vault.get_blob(digest, ".png", out)
    assert out.read_bytes() == b"hello-vault"


def test_vault_tiered_sync_and_no_bindings_or_db(tmp_path: Path) -> None:
    src_data = tmp_path / "src_data"
    dst_data = tmp_path / "dst_data"
    vault_dir = tmp_path / "gdrive_vault"
    src_files = tmp_path / "files"
    src_files.mkdir()

    cas1 = LocalCAS(src_data)
    store1 = SQLiteStore(get_catalog_db_path(src_data))
    vault = LocalPathVault(vault_dir)

    store1.upsert_ip_pack(
        {
            "ip_id": "ip_demo",
            "name": "Demo IP",
            "description": "Hero cast",
            "meta_json": "{}",
        }
    )
    hot_sha = _make_asset(cas1, store1, src_files, asset_id="char_hot", content=b"hot-bytes")
    warm_sha = _make_asset(cas1, store1, src_files, asset_id="take_warm", content=b"warm-bytes", ext=".mp4", kind="video_clip", sync_tier="warm")
    local_sha = _make_asset(cas1, store1, src_files, asset_id="debug_local", content=b"local-only-bytes", sync_tier="local_only")
    child_sha = _make_asset(cas1, store1, src_files, asset_id="kf_hot_child", content=b"child-bytes", kind="keyframe", sync_tier="hot")

    store1.upsert_job(
        {
            "job_id": "job_local_1",
            "project_id": "story_a",
            "task_type": "image_gen",
            "provider": "gemini_media",
            "status": "succeeded",
        }
    )
    store1.add_lineage("kf_hot_child", "char_hot", "ref_image", job_id="job_local_1")
    store1.upsert_binding(
        {
            "asset_id": "char_hot",
            "sha256": hot_sha,
            "provider": "volcengine",
            "remote_kind": "ark_asset",
            "remote_id": "asset://private-123",
            "account_scope": "acct_a",
        }
    )

    # Default push: hot only
    res = push_to_vault(cas1, store1, vault)
    assert res["assets_pushed"] == 2
    assert res["blobs_uploaded"] == 2
    assert res["ips_pushed"] == 1
    assert res["lineage_pushed"] == 1
    assert res["skipped_tier"] == 2

    assert vault.exists("manifests/assets/char_hot.json")
    assert vault.exists("manifests/assets/kf_hot_child.json")
    assert vault.exists("manifests/ips/ip_demo.json")
    assert vault.exists("manifests/lineage/kf_hot_child.json")
    assert not vault.exists("manifests/assets/take_warm.json")
    assert not vault.exists("manifests/assets/debug_local.json")
    assert not list(vault_dir.rglob("catalog.db"))
    assert not list(vault_dir.rglob("*binding*"))

    # Ensure no private remote_id leaked into any manifest JSON
    for manifest_file in vault_dir.rglob("*.json"):
        assert "private-123" not in manifest_file.read_text(encoding="utf-8")

    # include_warm=True adds warm, still never local_only
    res_warm = push_to_vault(cas1, store1, vault, include_warm=True)
    assert res_warm["assets_pushed"] == 3
    assert res_warm["blobs_uploaded"] == 1
    assert res_warm["blobs_skipped"] == 2
    assert res_warm["skipped_tier"] == 1
    assert vault.exists("manifests/assets/take_warm.json")
    assert not vault.exists("manifests/assets/debug_local.json")

    # Pull into a fresh local CAS + SQLiteStore
    cas2 = LocalCAS(dst_data)
    store2 = SQLiteStore(get_catalog_db_path(dst_data))
    pulled = pull_from_vault(cas2, store2, vault)
    assert pulled["assets_pulled"] == 3
    assert pulled["blobs_downloaded"] == 3
    assert pulled["ips_pulled"] == 1
    assert pulled["lineage_added"] == 1
    assert pulled["lineage_skipped"] == 0

    assert cas2.blob_path(hot_sha, ".png").read_bytes() == b"hot-bytes"
    assert cas2.blob_path(warm_sha, ".mp4").read_bytes() == b"warm-bytes"
    assert cas2.blob_path(child_sha, ".png").read_bytes() == b"child-bytes"
    assert not cas2.has_blob(local_sha, ".png")
    assert store2.get_asset("char_hot") is not None
    assert store2.get_asset("debug_local") is None
    assert store2.list_bindings(asset_id="char_hot") == []
    assert store2.list_lineage("kf_hot_child") == [
        {
            "child_asset_id": "kf_hot_child",
            "parent_asset_id": "char_hot",
            "job_id": None,
            "relation": "ref_image",
        }
    ]
    assert cas2.verify_all()["corrupted"] == []


def test_cfpack_export_import_dedup_and_strip_bindings(tmp_path: Path) -> None:
    src_data = tmp_path / "src_data"
    dst_data = tmp_path / "dst_data"
    files = tmp_path / "files"
    files.mkdir()

    cas1 = LocalCAS(src_data)
    store1 = SQLiteStore(get_catalog_db_path(src_data))
    store1.upsert_ip_pack({"ip_id": "ip_pack", "name": "Pack IP", "description": "", "meta_json": "{}"})
    sha_a = _make_asset(cas1, store1, files, asset_id="a_hero", content=b"same-bytes", ip_id="ip_pack")
    _make_asset(cas1, store1, files, asset_id="a_dup", content=b"same-bytes", ip_id="ip_pack")
    _make_asset(cas1, store1, files, asset_id="a_local", content=b"secret-local", ip_id="ip_pack", sync_tier="local_only")
    store1.upsert_job(
        {
            "job_id": "job_pack_local",
            "project_id": "story_a",
            "task_type": "image_gen",
            "provider": "local",
            "status": "succeeded",
        }
    )
    store1.add_lineage("a_dup", "a_hero", "edited_from", job_id="job_pack_local")
    store1.upsert_binding(
        {
            "asset_id": "a_hero",
            "sha256": sha_a,
            "provider": "kling",
            "remote_kind": "kling_element",
            "remote_id": "elem_secret_999",
            "account_scope": "default",
        }
    )

    pack_path = tmp_path / "demo.cfpack.zip"
    exp = export_cfpack(cas1, store1, pack_path, ip_id="ip_pack")
    assert exp == {
        "ip_packs_exported": 1,
        "assets_exported": 2,
        "blobs_exported": 1,
        "lineage_exported": 1,
    }

    with zipfile.ZipFile(pack_path, "r") as zf:
        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        assert "asset_platform_bindings" not in manifest
        assert "elem_secret_999" not in json.dumps(manifest)

    # Inject fake private bindings into a tampered archive to verify import strips them
    tampered = tmp_path / "tampered.cfpack.zip"
    with zipfile.ZipFile(pack_path, "r") as src_z, zipfile.ZipFile(tampered, "w") as dst_z:
        for info in src_z.infolist():
            if info.filename == "manifest.json":
                m = json.loads(src_z.read(info.filename).decode("utf-8"))
                m["asset_platform_bindings"] = [{"asset_id": "a_hero", "remote_id": "evil"}]
                m["assets"][0]["bindings"] = [{"remote_id": "evil2"}]
                dst_z.writestr("manifest.json", json.dumps(m))
            else:
                dst_z.writestr(info, src_z.read(info.filename))

    cas2 = LocalCAS(dst_data)
    store2 = SQLiteStore(get_catalog_db_path(dst_data))
    imp1 = import_cfpack(cas2, store2, tampered)
    assert imp1["assets_imported"] == 2
    assert imp1["blobs_imported"] == 1
    assert imp1["blobs_skipped"] == 0
    assert imp1["lineage_added"] == 1
    assert imp1["bindings_stripped"] == 2
    assert store2.list_bindings() == []
    assert store2.get_asset("a_local") is None

    # Re-importing deduplicates existing blobs by SHA-256
    imp2 = import_cfpack(cas2, store2, pack_path)
    assert imp2["blobs_imported"] == 0
    assert imp2["blobs_skipped"] == 1


def test_doctor_zero_side_effect_and_setup(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for var in (
        "CINEFORGE_DATA_DIR",
        "CINEFORGE_VAULT_DIR",
        "ARK_API_KEY",
        "VOLC_ARK_API_KEY",
        "BELLA_API_KEY",
        "GEMINI_API_KEY",
        "COLAB_QUOTA_PROJECT",
        "BLENDER_BIN",
    ):
        monkeypatch.delenv(var, raising=False)

    monkeypatch.setattr("cineforge.core.doctor._has_cached_colab_token", lambda: False)
    report = run_doctor(base_dir=tmp_path)

    # Zero side effect: data/ and catalog.db were not created
    assert not (tmp_path / "data").exists()
    assert {item["name"] for item in report["required"]} == {"python", "ffmpeg", "catalog_db"}
    assert {item["name"] for item in report["optional"]} == {
        "volcengine",
        "bella",
        "colab",
        "gemini_media",
        "flow",
        "vault",
        "blender",
        "audio_models",
    }
    # Missing optional items do not fail required health
    assert report["ok"] is True

    # Setup without CINEFORGE_VAULT_DIR reports actionable status
    unconfigured = setup_component("vault", base_dir=tmp_path)
    assert unconfigured["ok"] is False
    assert unconfigured["status"] == "not_configured"
    assert "CINEFORGE_VAULT_DIR" in unconfigured["command"]

    # Setup with configured vault creates standard layout
    vault_root = tmp_path / "my_vault"
    monkeypatch.setenv("CINEFORGE_VAULT_DIR", str(vault_root))
    initialized = setup_component("vault", base_dir=tmp_path)
    assert initialized["ok"] is True
    assert initialized["status"] == "initialized"
    assert (vault_root / "blobs" / "sha256").is_dir()
    assert (vault_root / "manifests" / "assets").is_dir()
    assert (vault_root / "manifests" / "ips").is_dir()
    assert (vault_root / "manifests" / "lineage").is_dir()
    assert (vault_root / "loras").is_dir()

    # Flow & audio-models return actionable commands without network calls
    flow_res = setup_component("flow", base_dir=tmp_path)
    assert flow_res["ok"] is False
    assert flow_res["status"] == "manual_action_required"
    assert "flow-mcp" in flow_res["command"]

    audio_res = setup_component("audio-models", base_dir=tmp_path)
    assert audio_res["ok"] is False
    assert audio_res["status"] == "manual_action_required"
    assert "Qwen3-TTS" in audio_res["command"]

    with pytest.raises(ValueError):
        setup_component("unknown_thing", base_dir=tmp_path)

    # Relative CINEFORGE_DATA_DIR in .env resolves against base_dir, not cwd
    (tmp_path / ".env").write_text("CINEFORGE_DATA_DIR=custom_data\n", encoding="utf-8")
    rel_report = run_doctor(base_dir=tmp_path)
    db_check = next(item for item in rel_report["required"] if item["name"] == "catalog_db")
    assert db_check["ok"] is True
    rel_audio = setup_component("audio-models", base_dir=tmp_path)
    assert rel_audio["path"] == str((tmp_path / "custom_data" / "models" / "Qwen3-TTS-12Hz-1.7B-Base-8bit").resolve())
