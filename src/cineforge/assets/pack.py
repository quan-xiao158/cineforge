"""Offline .cfpack.zip export/import with SHA-256 deduplication and binding stripping."""

from __future__ import annotations

import json
import os
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Optional

from cineforge.assets.cas import LocalCAS, compute_sha256
from cineforge.assets.store.protocol import CatalogStore
from cineforge.assets.vault.protocol import blob_rel_path, normalize_ext, validate_safe_id

CFPACK_FORMAT = "cineforge.cfpack"
CFPACK_VERSION = 1
_PRIVATE_KEYS = frozenset({"bindings", "asset_platform_bindings"})


def _select_ip_packs(
    all_packs: list[dict[str, Any]],
    assets: list[dict[str, Any]],
    *,
    ip_id: Optional[str],
    project_id: Optional[str],
) -> list[dict[str, Any]]:
    if ip_id is not None:
        return [p for p in all_packs if p.get("ip_id") == ip_id]
    if project_id is not None:
        referenced = {a.get("ip_id") for a in assets if a.get("ip_id")}
        return [p for p in all_packs if p.get("ip_id") in referenced]
    return all_packs


def export_cfpack(
    cas: LocalCAS,
    store: CatalogStore,
    out_zip: Path,
    *,
    ip_id: Optional[str] = None,
    project_id: Optional[str] = None,
) -> dict[str, int]:
    """Export non-local_only assets, IP packs, lineage, and blobs to a .cfpack.zip archive."""
    all_assets = store.list_assets(ip_id=ip_id, project_id=project_id)
    assets = [
        {k: v for k, v in asset.items() if k not in _PRIVATE_KEYS}
        for asset in all_assets
        if str(asset.get("sync_tier") or "hot") != "local_only"
    ]
    ip_packs = [
        {k: v for k, v in pack.items() if k not in _PRIVATE_KEYS}
        for pack in _select_ip_packs(store.list_ip_packs(), assets, ip_id=ip_id, project_id=project_id)
    ]

    lineage: list[dict[str, Any]] = []
    for asset in assets:
        aid = str(asset["asset_id"])
        for edge in store.list_lineage(aid):
            if edge.get("child_asset_id") == aid:
                lineage.append(
                    {
                        "child_asset_id": edge["child_asset_id"],
                        "parent_asset_id": edge["parent_asset_id"],
                        "relation": edge["relation"],
                    }
                )

    manifest = {
        "format": CFPACK_FORMAT,
        "version": CFPACK_VERSION,
        "ip_packs": ip_packs,
        "assets": assets,
        "lineage": lineage,
    }

    dest = Path(out_zip)
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{dest.name}.", suffix=".tmp", dir=dest.parent)
    os.close(fd)
    written_blobs: set[tuple[str, str]] = set()
    try:
        with zipfile.ZipFile(tmp_name, "w") as zf:
            zf.writestr(
                "manifest.json",
                json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                compress_type=zipfile.ZIP_DEFLATED,
            )
            for asset in assets:
                digest = validate_safe_id(str(asset["sha256"]).strip().lower(), "sha256")
                norm_ext = normalize_ext(str(asset.get("ext") or ""))
                key = (digest, norm_ext)
                if key in written_blobs:
                    continue
                written_blobs.add(key)
                blob_file = cas.blob_path(digest, norm_ext)
                if not blob_file.is_file():
                    raise FileNotFoundError(f"Local CAS blob missing for export: {blob_file}")
                zf.write(blob_file, arcname=blob_rel_path(digest, norm_ext), compress_type=zipfile.ZIP_STORED)
        os.replace(tmp_name, dest)
    except Exception:
        Path(tmp_name).unlink(missing_ok=True)
        raise

    return {
        "ip_packs_exported": len(ip_packs),
        "assets_exported": len(assets),
        "blobs_exported": len(written_blobs),
        "lineage_exported": len(lineage),
    }


def import_cfpack(
    cas: LocalCAS,
    store: CatalogStore,
    zip_path: Path,
) -> dict[str, int]:
    """Import a .cfpack.zip archive, deduplicating blobs by SHA-256 and stripping private bindings."""
    bindings_stripped = 0
    ip_packs_imported = 0
    assets_imported = 0
    blobs_imported = 0
    blobs_skipped = 0
    lineage_added = 0
    lineage_skipped = 0

    with zipfile.ZipFile(Path(zip_path), "r") as zf:
        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        if not isinstance(manifest, dict) or manifest.get("format") != CFPACK_FORMAT:
            raise ValueError(f"Invalid cfpack manifest format in {zip_path}")

        for key in _PRIVATE_KEYS:
            removed = manifest.pop(key, None)
            if isinstance(removed, list):
                bindings_stripped += len(removed)
            elif removed:
                bindings_stripped += 1

        for raw_pack in manifest.get("ip_packs", []):
            pack = dict(raw_pack)
            for key in _PRIVATE_KEYS:
                if key in pack:
                    removed = pack.pop(key)
                    bindings_stripped += len(removed) if isinstance(removed, list) else 1
            store.upsert_ip_pack(pack)
            ip_packs_imported += 1

        seen_blobs: set[tuple[str, str]] = set()
        with tempfile.TemporaryDirectory(prefix="cineforge_cfpack_import_") as tmp:
            tmp_dir = Path(tmp)
            for raw_asset in manifest.get("assets", []):
                asset = dict(raw_asset)
                for key in _PRIVATE_KEYS:
                    if key in asset:
                        removed = asset.pop(key)
                        bindings_stripped += len(removed) if isinstance(removed, list) else 1
                if str(asset.get("sync_tier") or "hot") == "local_only":
                    continue
                digest = validate_safe_id(str(asset["sha256"]).strip().lower(), "sha256")
                norm_ext = normalize_ext(str(asset.get("ext") or ""))
                key = (digest, norm_ext)
                if key not in seen_blobs:
                    seen_blobs.add(key)
                    if cas.has_blob(digest, norm_ext):
                        blobs_skipped += 1
                    else:
                        member = blob_rel_path(digest, norm_ext)
                        tmp_file = tmp_dir / f"{digest}{norm_ext}"
                        with zf.open(member, "r") as src, tmp_file.open("wb") as dst:
                            for chunk in iter(lambda: src.read(1024 * 1024), b""):
                                dst.write(chunk)
                        actual, _ = compute_sha256(tmp_file)
                        if actual != digest:
                            tmp_file.unlink(missing_ok=True)
                            raise ValueError(f"cfpack blob SHA-256 mismatch: expected {digest}, got {actual}")
                        cas.put_file(tmp_file)
                        tmp_file.unlink(missing_ok=True)
                        blobs_imported += 1
                store.upsert_asset(asset)
                assets_imported += 1

        for edge in manifest.get("lineage", []):
            child_id = str(edge["child_asset_id"])
            parent_id = str(edge["parent_asset_id"])
            if store.get_asset(child_id) is None or store.get_asset(parent_id) is None:
                lineage_skipped += 1
                continue
            store.add_lineage(
                child_id,
                parent_id,
                str(edge["relation"]),
                job_id=None,
            )
            lineage_added += 1

    return {
        "ip_packs_imported": ip_packs_imported,
        "assets_imported": assets_imported,
        "blobs_imported": blobs_imported,
        "blobs_skipped": blobs_skipped,
        "lineage_added": lineage_added,
        "lineage_skipped": lineage_skipped,
        "bindings_stripped": bindings_stripped,
    }
