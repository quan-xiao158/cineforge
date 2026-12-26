"""Local-filesystem RemoteVault for Google Drive for Desktop, NAS, or external SSD."""

from __future__ import annotations

import json
import os
import shutil
import tempfile
from pathlib import Path, PurePosixPath
from typing import Any

from cineforge.assets.vault.protocol import blob_rel_path


def _atomic_write_bytes(target: Path, payload: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=target.parent)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(payload)
        os.replace(tmp_name, target)
    except Exception:
        Path(tmp_name).unlink(missing_ok=True)
        raise


def _atomic_copy_file(src: Path, target: Path) -> None:
    if not src.is_file():
        raise FileNotFoundError(f"Source file not found: {src}")
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=target.parent)
    try:
        with src.open("rb") as reader, os.fdopen(fd, "wb") as writer:
            shutil.copyfileobj(reader, writer, length=1024 * 1024)
        os.replace(tmp_name, target)
    except Exception:
        Path(tmp_name).unlink(missing_ok=True)
        raise


class LocalPathVault:
    """RemoteVault backed by a mounted directory (no active catalog.db allowed)."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root).expanduser().resolve()

    def _safe_path(self, rel_path: str) -> Path:
        if not rel_path or "\\" in rel_path or "\x00" in rel_path:
            raise ValueError(f"Unsafe vault relative path: {rel_path!r}")
        posix = PurePosixPath(rel_path)
        if posix.is_absolute() or ".." in posix.parts:
            raise ValueError(f"Unsafe vault relative path: {rel_path!r}")
        candidate = (self.root / posix).resolve()
        if not candidate.is_relative_to(self.root):
            raise ValueError(f"Vault path escapes root: {rel_path!r}")
        return candidate

    def exists(self, rel_path: str) -> bool:
        return self._safe_path(rel_path).exists()

    def put_blob(self, sha256: str, ext: str, local_path: Path) -> str:
        rel = blob_rel_path(sha256, ext)
        target = self._safe_path(rel)
        if not target.is_file():
            _atomic_copy_file(Path(local_path), target)
        return rel

    def get_blob(self, sha256: str, ext: str, dest_path: Path) -> Path:
        rel = blob_rel_path(sha256, ext)
        src = self._safe_path(rel)
        if not src.is_file():
            raise FileNotFoundError(f"Vault blob missing: {rel}")
        dest = Path(dest_path)
        _atomic_copy_file(src, dest)
        return dest

    def list_manifests(self, prefix: str) -> list[str]:
        base = self.root if prefix == "" else self._safe_path(prefix)
        if not base.exists():
            return []
        found = [
            p.relative_to(self.root).as_posix()
            for p in base.rglob("*.json")
            if p.is_file() and not p.name.startswith(".")
        ]
        found.sort()
        return found

    def read_manifest(self, rel_path: str) -> dict[str, Any]:
        target = self._safe_path(rel_path)
        data = json.loads(target.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError(f"Manifest must be a JSON object: {rel_path}")
        return data

    def write_manifest(self, rel_path: str, data: dict[str, Any]) -> None:
        target = self._safe_path(rel_path)
        payload = (json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")
        _atomic_write_bytes(target, payload)
