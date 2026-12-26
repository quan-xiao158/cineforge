"""High-level AssetRegistry coordinating LocalCAS and CatalogStore."""

from __future__ import annotations

import json
import mimetypes
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional
from uuid import uuid4

from cineforge.assets.cas import LocalCAS
from cineforge.assets.store.sqlite import SQLiteStore
from cineforge.core.config import get_catalog_db_path, get_data_dir


def _parse_iso_utc(raw: str) -> datetime:
    parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=timezone.utc)


class AssetRegistry:
    """Facade for ingesting assets, tracking remote bindings, jobs, takes, and lineage."""

    def __init__(
        self,
        data_dir: Optional[Path] = None,
        cas: Optional[LocalCAS] = None,
        store: Optional[SQLiteStore] = None,
    ) -> None:
        self.data_dir = Path(data_dir) if data_dir is not None else get_data_dir()
        self.cas = cas if cas is not None else LocalCAS(self.data_dir)
        self.store = store if store is not None else SQLiteStore(get_catalog_db_path(self.data_dir))

    def ingest_asset(
        self,
        src_path: Path,
        *,
        kind: str,
        asset_id: Optional[str] = None,
        title: Optional[str] = None,
        ip_id: Optional[str] = None,
        project_id: Optional[str] = None,
        source_provider: str = "local",
        sync_tier: str = "hot",
        status: str = "verified",
        mime_type: Optional[str] = None,
        media_meta: Optional[dict[str, Any]] = None,
        semantic: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        src = Path(src_path)
        sha256, ext, size_bytes, _ = self.cas.put_file(src)
        resolved_id = asset_id or f"{kind}_{sha256[:12]}"
        resolved_mime = mime_type or mimetypes.guess_type(f"asset{ext}")[0] or "application/octet-stream"
        return self.store.upsert_asset(
            {
                "asset_id": resolved_id,
                "kind": kind,
                "ip_id": ip_id,
                "project_id": project_id,
                "title": title or src.stem,
                "sha256": sha256,
                "ext": ext,
                "mime_type": resolved_mime,
                "size_bytes": size_bytes,
                "source_provider": source_provider,
                "media_meta_json": media_meta or {},
                "semantic_json": semantic or {},
                "sync_tier": sync_tier,
                "status": status,
            }
        )

    def bind_remote(
        self,
        asset_id: str,
        *,
        provider: str,
        remote_kind: str,
        remote_id: str,
        account_scope: str = "default",
        extra: Optional[dict[str, Any]] = None,
        expires_at: Optional[str] = None,
    ) -> dict[str, Any]:
        asset = self.store.get_asset(asset_id)
        if asset is None:
            raise KeyError(f"Unknown asset_id: {asset_id}")
        return self.store.upsert_binding(
            {
                "asset_id": asset_id,
                "sha256": asset["sha256"],
                "provider": provider,
                "remote_kind": remote_kind,
                "remote_id": remote_id,
                "account_scope": account_scope,
                "extra_json": extra or {},
                "expires_at": expires_at,
            }
        )

    def get_valid_binding(
        self,
        asset_id: str,
        *,
        provider: str,
        remote_kind: Optional[str] = None,
        account_scope: str = "default",
        now: Optional[datetime] = None,
    ) -> Optional[dict[str, Any]]:
        """Return a fresh, unexpired binding whose sha256 matches the current asset content."""
        asset = self.store.get_asset(asset_id)
        if asset is None:
            return None
        current_sha = asset["sha256"].lower()
        ref_now = now if now is not None else datetime.now(timezone.utc)
        if ref_now.tzinfo is None:
            ref_now = ref_now.replace(tzinfo=timezone.utc)

        for binding in self.store.list_bindings(asset_id=asset_id, provider=provider):
            if binding["account_scope"] != account_scope:
                continue
            if remote_kind is not None and binding["remote_kind"] != remote_kind:
                continue
            if binding["sha256"].lower() != current_sha:
                continue
            expires_at = binding.get("expires_at")
            if expires_at and _parse_iso_utc(expires_at) <= ref_now:
                continue
            return binding
        return None

    def record_job(
        self,
        *,
        task_type: str,
        provider: str,
        status: str,
        job_id: Optional[str] = None,
        project_id: Optional[str] = None,
        shot_id: Optional[str] = None,
        model_id: str = "",
        request: Optional[dict[str, Any]] = None,
        prompt_hash: str = "",
        remote_task_id: Optional[str] = None,
        cost_amount: Optional[float] = None,
        cost_unit: Optional[str] = None,
        output_asset_id: Optional[str] = None,
        error_message: Optional[str] = None,
        started_at: Optional[str] = None,
        finished_at: Optional[str] = None,
    ) -> dict[str, Any]:
        return self.store.upsert_job(
            {
                "job_id": job_id or f"job_{uuid4().hex[:12]}",
                "project_id": project_id,
                "shot_id": shot_id,
                "task_type": task_type,
                "provider": provider,
                "model_id": model_id,
                "status": status,
                "request_json": request or {},
                "prompt_hash": prompt_hash,
                "remote_task_id": remote_task_id,
                "cost_amount": cost_amount,
                "cost_unit": cost_unit,
                "output_asset_id": output_asset_id,
                "error_message": error_message,
                "started_at": started_at,
                "finished_at": finished_at,
            }
        )

    def import_take(
        self,
        src_path: Path,
        *,
        project_id: str,
        shot_id: str,
        provider: str,
        kind: str = "video_clip",
        model_id: str = "",
        task_type: str = "video_gen",
        asset_id: Optional[str] = None,
        title: Optional[str] = None,
        ip_id: Optional[str] = None,
        remote_task_id: Optional[str] = None,
        cost_amount: Optional[float] = None,
        cost_unit: Optional[str] = None,
        request: Optional[dict[str, Any]] = None,
        prompt_hash: str = "",
        parent_assets: Optional[list[tuple[str, str]]] = None,
        sync_tier: str = "warm",
        media_meta: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Ingest a generated take file, record its job, and link parent lineage edges."""
        asset = self.ingest_asset(
            src_path,
            kind=kind,
            asset_id=asset_id,
            title=title or f"{project_id}_{shot_id}",
            ip_id=ip_id,
            project_id=project_id,
            source_provider=provider,
            sync_tier=sync_tier,
            media_meta=media_meta,
        )
        now = datetime.now(timezone.utc).isoformat()
        job = self.record_job(
            task_type=task_type,
            provider=provider,
            status="succeeded",
            project_id=project_id,
            shot_id=shot_id,
            model_id=model_id,
            request=request,
            prompt_hash=prompt_hash,
            remote_task_id=remote_task_id,
            cost_amount=cost_amount,
            cost_unit=cost_unit,
            output_asset_id=asset["asset_id"],
            started_at=now,
            finished_at=now,
        )
        for parent_id, relation in parent_assets or []:
            self.add_lineage(asset["asset_id"], parent_id, relation, job_id=job["job_id"])
        return {"asset": asset, "job": job}

    def add_lineage(
        self,
        child_asset_id: str,
        parent_asset_id: str,
        relation: str,
        *,
        job_id: Optional[str] = None,
    ) -> None:
        self.store.add_lineage(child_asset_id, parent_asset_id, relation, job_id=job_id)

    def export_json(self, out_path: Optional[Path] = None) -> dict[str, Any]:
        snapshot = self.store.export_snapshot()
        if out_path is not None:
            dest = Path(out_path)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
        return snapshot
