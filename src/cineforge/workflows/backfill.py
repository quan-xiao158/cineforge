"""Idempotent workspace backfill into LocalCAS and SQLiteStore."""

from __future__ import annotations

import mimetypes
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from cineforge.assets.cas import LocalCAS
from cineforge.assets.store.sqlite import SQLiteStore
from cineforge.core.config import get_catalog_db_path

_IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".webp"})
_VIDEO_EXTS = frozenset({".mp4", ".mov", ".webm", ".mkv"})
_AUDIO_EXTS = frozenset({".wav", ".mp3", ".m4a", ".flac", ".aac"})
_LORA_EXTS = frozenset({".safetensors", ".ckpt", ".pt", ".pth"})
_MODEL3D_EXTS = frozenset({".blend"})

SUPPORTED_EXTENSIONS = _IMAGE_EXTS | _VIDEO_EXTS | _AUDIO_EXTS | _LORA_EXTS | _MODEL3D_EXTS

_EXTRA_MIME: dict[str, str] = {
    ".webp": "image/webp",
    ".m4a": "audio/mp4",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
    ".safetensors": "application/octet-stream",
    ".ckpt": "application/octet-stream",
    ".pt": "application/octet-stream",
    ".pth": "application/octet-stream",
    ".blend": "application/x-blender",
}

_SKIP_DIR_NAMES = frozenset({"__pycache__", ".build"})
_SWAP_SHARED_DIRS = frozenset({"loras", "assets", "raw", "datasets"})


def _guess_mime(ext: str) -> str:
    if ext in _EXTRA_MIME:
        return _EXTRA_MIME[ext]
    guessed, _ = mimetypes.guess_type(f"file{ext}")
    return guessed or "application/octet-stream"


def _classify(
    section: str,
    rel_parts: tuple[str, ...],
    ext: str,
    default_sync_tier: Optional[str],
) -> tuple[str, Optional[str], str]:
    """Infer (kind, project_id, sync_tier) from relative path inside section."""
    project_id: Optional[str] = None
    if section == "stories" and len(rel_parts) >= 2:
        project_id = rel_parts[0]
        dir_tokens = {p.lower() for p in rel_parts[1:-1]}
    elif section == "swaps" and len(rel_parts) >= 2 and rel_parts[0].lower() not in _SWAP_SHARED_DIRS:
        project_id = rel_parts[0]
        dir_tokens = {p.lower() for p in rel_parts[1:-1]}
    else:
        dir_tokens = {p.lower() for p in rel_parts[:-1]}

    if ext in _LORA_EXTS or "loras" in dir_tokens:
        kind, tier = "lora", "hot"
    elif ext in _MODEL3D_EXTS or "previs" in dir_tokens or "blender" in dir_tokens:
        kind, tier = "previs", "warm"
    elif "characters" in dir_tokens:
        kind, tier = "character", "hot"
    elif "scenes" in dir_tokens or "locations" in dir_tokens:
        kind, tier = "location", "hot"
    elif "props" in dir_tokens:
        kind, tier = "prop", "hot"
    elif "voices" in dir_tokens or "voice" in dir_tokens or "audio" in dir_tokens:
        kind, tier = "voice", "hot"
    elif "final" in dir_tokens or "finals" in dir_tokens:
        kind, tier = "deliverable", "hot"
    elif "renders" in dir_tokens:
        kind, tier = "video_clip", "warm"
    elif "keyframes" in dir_tokens or "review" in dir_tokens:
        kind, tier = "keyframe", "warm"
    elif ext in _AUDIO_EXTS:
        kind, tier = "voice", "hot"
    elif ext in _VIDEO_EXTS:
        kind, tier = "video_clip", "warm"
    elif ext in _IMAGE_EXTS:
        kind, tier = "keyframe", "warm"
    else:
        kind, tier = "prop", "warm"

    if default_sync_tier is not None:
        tier = default_sync_tier
    return kind, project_id, tier


def _iter_candidate_files(root: Path) -> list[Path]:
    """Walk root deterministically, pruning dotfiles, .build/, and __pycache__."""
    if not root.is_dir():
        return []
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(
            d for d in dirnames if not d.startswith(".") and d not in _SKIP_DIR_NAMES
        )
        base = Path(dirpath)
        for name in sorted(filenames):
            if name.startswith("."):
                continue
            path = base / name
            if path.is_file():
                found.append(path)
    return found


def backfill_workspace_to_catalog(
    workspace_root: Path,
    data_dir: Path,
    *,
    stories_root: Optional[Path] = None,
    default_sync_tier: Optional[str] = None,
) -> dict[str, Any]:
    """Idempotently ingest media/model/LoRA files from library/, stories/, and swaps/ into CAS + SQLite."""
    ws_root = Path(workspace_root).resolve()
    d_dir = Path(data_dir).resolve()
    s_root = Path(stories_root).resolve() if stories_root is not None else (ws_root / "stories")

    cas = LocalCAS(d_dir)
    db_path = get_catalog_db_path(d_dir)
    store = SQLiteStore(db_path)

    # Scan library/ first so global reusable assets claim canonical project_id=None on dedup.
    scan_roots = [
        ("library", ws_root / "library"),
        ("stories", s_root),
        ("swaps", ws_root / "swaps"),
    ]

    scanned = 0
    ingested = 0
    deduplicated = 0
    skipped = 0
    now_iso = datetime.now(timezone.utc).isoformat()

    for section, root in scan_roots:
        for src in _iter_candidate_files(root):
            ext = src.suffix.lower()
            if ext not in SUPPORTED_EXTENSIONS:
                skipped += 1
                continue

            scanned += 1
            sha256, norm_ext, size_bytes, _blob_path = cas.put_file(src)
            if store.find_assets_by_sha256(sha256):
                deduplicated += 1
                continue

            rel_parts = src.relative_to(root).parts
            kind, project_id, sync_tier = _classify(
                section, rel_parts, norm_ext, default_sync_tier
            )
            asset_id = f"{kind}_{sha256[:16]}"
            store.upsert_asset(
                {
                    "asset_id": asset_id,
                    "kind": kind,
                    "ip_id": None,
                    "project_id": project_id,
                    "title": src.stem,
                    "sha256": sha256,
                    "ext": norm_ext,
                    "mime_type": _guess_mime(norm_ext),
                    "size_bytes": size_bytes,
                    "source_provider": "local",
                    "media_meta_json": "{}",
                    "semantic_json": "{}",
                    "sync_tier": sync_tier,
                    "status": "verified",
                    "created_at": now_iso,
                    "updated_at": now_iso,
                }
            )
            ingested += 1

    return {
        "scanned": scanned,
        "ingested": ingested,
        "deduplicated": deduplicated,
        "skipped": skipped,
        "total_assets": len(store.list_assets()),
        "blobs_dir": str(cas.blobs_dir),
        "db_path": str(db_path),
    }
