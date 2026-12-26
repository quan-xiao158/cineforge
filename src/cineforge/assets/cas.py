"""Read-only SHA-256 content-addressed storage (CAS) with hardlink workspace views."""

from __future__ import annotations

import errno
import hashlib
import os
import tempfile
from pathlib import Path
from typing import Any

_CHUNK_SIZE = 1024 * 1024


def normalize_ext(ext: str) -> str:
    """Normalize a file extension to lowercase with a leading dot when non-empty."""
    cleaned = ext.strip().lower()
    if not cleaned:
        return ""
    if "/" in cleaned or "\\" in cleaned:
        raise ValueError(f"Invalid extension: {ext!r}")
    return cleaned if cleaned.startswith(".") else f".{cleaned}"


def compute_sha256(path: Path) -> tuple[str, int]:
    """Compute hex SHA-256 digest and byte size of a file."""
    hasher = hashlib.sha256()
    size = 0
    with path.open("rb") as fh:
        while chunk := fh.read(_CHUNK_SIZE):
            hasher.update(chunk)
            size += len(chunk)
    return hasher.hexdigest(), size


class LocalCAS:
    """Immutable, read-only (0444) SHA-256 blob store rooted at <data_dir>/blobs/sha256."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = Path(data_dir)
        self.blobs_dir = self.data_dir / "blobs" / "sha256"

    def blob_path(self, sha256: str, ext: str) -> Path:
        digest = sha256.strip().lower()
        if len(digest) < 4 or "/" in digest or "\\" in digest or ".." in digest:
            raise ValueError(f"Invalid sha256 digest: {sha256!r}")
        norm_ext = normalize_ext(ext)
        return self.blobs_dir / digest[:2] / digest[2:4] / f"{digest}{norm_ext}"

    def has_blob(self, sha256: str, ext: str) -> bool:
        return self.blob_path(sha256, ext).is_file()

    def put_file(self, src: Path) -> tuple[str, str, int, Path]:
        """Store src atomically in CAS as read-only 0o444 without overwriting existing blobs."""
        src_path = Path(src)
        norm_ext = normalize_ext(src_path.suffix)
        self.blobs_dir.mkdir(parents=True, exist_ok=True)

        hasher = hashlib.sha256()
        size_bytes = 0
        tmp_path: Path | None = None
        try:
            fd, raw_tmp = tempfile.mkstemp(prefix=".tmp_", dir=self.blobs_dir)
            tmp_path = Path(raw_tmp)
            with os.fdopen(fd, "wb") as dst_fh, src_path.open("rb") as src_fh:
                while chunk := src_fh.read(_CHUNK_SIZE):
                    hasher.update(chunk)
                    size_bytes += len(chunk)
                    dst_fh.write(chunk)

            digest = hasher.hexdigest()
            dest = self.blob_path(digest, norm_ext)
            if dest.exists():
                tmp_path.unlink()
                tmp_path = None
                return digest, norm_ext, dest.stat().st_size, dest

            dest.parent.mkdir(parents=True, exist_ok=True)
            os.chmod(tmp_path, 0o444)
            os.replace(tmp_path, dest)
            tmp_path = None
            return digest, norm_ext, size_bytes, dest
        finally:
            if tmp_path is not None and tmp_path.exists():
                tmp_path.unlink()

    def link_blob(self, sha256: str, ext: str, dest: Path) -> Path:
        """Create a hardlink at dest pointing to the CAS blob, falling back to symlink on EXDEV."""
        src = self.blob_path(sha256, ext)
        if not src.is_file():
            raise FileNotFoundError(f"CAS blob not found: {src}")

        target = Path(dest)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.is_symlink() or target.exists():
            if target.exists() and os.path.samefile(src, target):
                return target
            target.unlink()

        try:
            os.link(src, target)
        except OSError as exc:
            if exc.errno != errno.EXDEV:
                raise
            os.symlink(src.resolve(), target)
        return target

    def verify_all(self) -> dict[str, Any]:
        """Re-hash every blob under blobs_dir and report corrupted entries."""
        checked = 0
        ok = 0
        corrupted: list[str] = []
        if not self.blobs_dir.exists():
            return {"checked": 0, "ok": 0, "corrupted": []}

        for path in sorted(self.blobs_dir.rglob("*")):
            if not path.is_file() or path.name.startswith("."):
                continue
            expected = path.name.split(".", 1)[0].lower()
            actual, _ = compute_sha256(path)
            checked += 1
            if actual == expected:
                ok += 1
            else:
                corrupted.append(str(path))
        return {"checked": checked, "ok": ok, "corrupted": corrupted}
