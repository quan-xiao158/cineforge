"""Tiered push/pull sync between LocalCAS + SQLiteStore and a RemoteVault."""

from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Any, Optional

from cineforge.assets.cas import LocalCAS, compute_sha256
from cineforge.assets.store.protocol import CatalogStore
from cineforge.assets.vault.protocol import RemoteVault, blob_rel_path, normalize_ext, validate_safe_id

_PUBLIC_SYNC_TIERS = frozenset({"hot", "warm"})
_PRIVATE_KEYS = frozenset({"bindings", "asset_platform_bindings"})


def _strip_private_keys(record: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in record.items() if k not in _PRIVATE_KEYS}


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


def _pull_blob_into_cas(
    cas: LocalCAS,
    vault: RemoteVault,
    sha256: str,
    ext: str,
    tmp_dir: Path,
) -> bool:
    """Download blob into CAS if missing; return True if downloaded, False if skipped."""
    digest = validate_safe_id(sha256.strip().lower(), "sha256")
    norm_ext = normalize_ext(ext)
    if cas.has_blob(digest, norm_ext):
        return False
    tmp_file = tmp_dir / f"{digest}{norm_ext}"
    vault.get_blob(digest, norm_ext, tmp_file)
    actual, _ = compute_sha256(tmp_file)
    if actual != digest:
        tmp_file.unlink(missing_ok=True)
        raise ValueError(f"Vault blob SHA-256 mismatch: expected {digest}, got {actual}")
    cas.put_file(tmp_file)
    tmp_file.unlink(missing_ok=True)
    return True


def push_to_vault(
    cas: LocalCAS,
    store: CatalogStore,
    vault: RemoteVault,
    *,
    include_warm: bool = False,
    ip_id: Optional[str] = None,
    project_id: Optional[str] = None,
) -> dict[str, int]:
    """Push eligible blobs and split JSON manifests to Vault (never bindings or catalog.db)."""
    allowed_tiers = _PUBLIC_SYNC_TIERS if include_warm else frozenset({"hot"})
    all_assets = store.list_assets(ip_id=ip_id, project_id=project_id)

    selected_assets: list[dict[str, Any]] = []
    skipped_tier = 0
    for asset in all_assets:
        tier = str(asset.get("sync_tier") or "hot")
        if tier == "local_only" or tier not in allowed_tiers:
            skipped_tier += 1
            continue
        selected_assets.append(asset)

    ip_packs = _select_ip_packs(
        store.list_ip_packs(),
        selected_assets,
        ip_id=ip_id,
        project_id=project_id,
    )
    ips_pushed = 0
    for pack in ip_packs:
        pid = validate_safe_id(str(pack["ip_id"]), "ip_id")
        vault.write_manifest(f"manifests/ips/{pid}.json", _strip_private_keys(pack))
        ips_pushed += 1

    seen_blobs: set[tuple[str, str]] = set()
    blobs_uploaded = 0
    blobs_skipped = 0
    assets_pushed = 0
    lineage_pushed = 0

    for asset in selected_assets:
        aid = validate_safe_id(str(asset["asset_id"]), "asset_id")
        digest = validate_safe_id(str(asset["sha256"]).strip().lower(), "sha256")
        norm_ext = normalize_ext(str(asset.get("ext") or ""))
        key = (digest, norm_ext)
        if key not in seen_blobs:
            seen_blobs.add(key)
            rel = blob_rel_path(digest, norm_ext)
            if vault.exists(rel):
                blobs_skipped += 1
            else:
                local_blob = cas.blob_path(digest, norm_ext)
                if not local_blob.is_file():
                    raise FileNotFoundError(f"Local CAS blob missing for asset {aid}: {local_blob}")
                vault.put_blob(digest, norm_ext, local_blob)
                blobs_uploaded += 1

        vault.write_manifest(f"manifests/assets/{aid}.json", _strip_private_keys(asset))
        assets_pushed += 1

        child_edges = [
            {
                "child_asset_id": edge["child_asset_id"],
                "parent_asset_id": edge["parent_asset_id"],
                "relation": edge["relation"],
            }
            for edge in store.list_lineage(aid)
            if edge.get("child_asset_id") == aid
        ]
        if child_edges:
            vault.write_manifest(
                f"manifests/lineage/{aid}.json",
                {"child_asset_id": aid, "edges": child_edges},
            )
            lineage_pushed += len(child_edges)

    return {
        "assets_pushed": assets_pushed,
        "blobs_uploaded": blobs_uploaded,
        "blobs_skipped": blobs_skipped,
        "ips_pushed": ips_pushed,
        "lineage_pushed": lineage_pushed,
        "skipped_tier": skipped_tier,
    }


def pull_from_vault(
    cas: LocalCAS,
    store: CatalogStore,
    vault: RemoteVault,
    *,
    ip_id: Optional[str] = None,
    project_id: Optional[str] = None,
) -> dict[str, int]:
    """Pull blobs and split JSON manifests from Vault into local CAS + SQLiteStore."""
    selected_assets: list[dict[str, Any]] = []
    for rel in vault.list_manifests("manifests/assets"):
        asset = _strip_private_keys(vault.read_manifest(rel))
        if str(asset.get("sync_tier") or "hot") == "local_only":
            continue
        if ip_id is not None and asset.get("ip_id") != ip_id:
            continue
        if project_id is not None and asset.get("project_id") != project_id:
            continue
        selected_assets.append(asset)

    all_ip_manifests = [_strip_private_keys(vault.read_manifest(rel)) for rel in vault.list_manifests("manifests/ips")]
    ip_packs = _select_ip_packs(all_ip_manifests, selected_assets, ip_id=ip_id, project_id=project_id)
    ips_pulled = 0
    for pack in ip_packs:
        store.upsert_ip_pack(pack)
        ips_pulled += 1

    blobs_downloaded = 0
    blobs_skipped = 0
    assets_pulled = 0
    pulled_ids: set[str] = set()
    seen_blobs: set[tuple[str, str]] = set()

    with tempfile.TemporaryDirectory(prefix="cineforge_vault_pull_") as tmp:
        tmp_dir = Path(tmp)
        for asset in selected_assets:
            aid = validate_safe_id(str(asset["asset_id"]), "asset_id")
            digest = validate_safe_id(str(asset["sha256"]).strip().lower(), "sha256")
            norm_ext = normalize_ext(str(asset.get("ext") or ""))
            key = (digest, norm_ext)
            if key not in seen_blobs:
                seen_blobs.add(key)
                if _pull_blob_into_cas(cas, vault, digest, norm_ext, tmp_dir):
                    blobs_downloaded += 1
                else:
                    blobs_skipped += 1
            store.upsert_asset(asset)
            pulled_ids.add(aid)
            assets_pulled += 1

    lineage_added = 0
    lineage_skipped = 0
    filtered = ip_id is not None or project_id is not None
    for rel in vault.list_manifests("manifests/lineage"):
        doc = vault.read_manifest(rel)
        for edge in doc.get("edges", []):
            child_id = str(edge["child_asset_id"])
            parent_id = str(edge["parent_asset_id"])
            if filtered and child_id not in pulled_ids:
                continue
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
        "assets_pulled": assets_pulled,
        "blobs_downloaded": blobs_downloaded,
        "blobs_skipped": blobs_skipped,
        "ips_pulled": ips_pulled,
        "lineage_added": lineage_added,
        "lineage_skipped": lineage_skipped,
    }
