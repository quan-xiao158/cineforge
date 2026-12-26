"""Protocol and path helpers for RemoteVault implementations."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Protocol


def normalize_ext(ext: str) -> str:
    """Return lowercase extension prefixed with '.' when non-empty."""
    cleaned = ext.strip().lower()
    if not cleaned:
        return ""
    if not cleaned.startswith("."):
        cleaned = f".{cleaned}"
    if any(ch in cleaned for ch in ("/", "\\", "\x00")) or cleaned in (".", ".."):
        raise ValueError(f"Unsafe file extension: {ext!r}")
    return cleaned


def validate_safe_id(value: str, label: str = "identifier") -> str:
    """Validate that a manifest key or SHA-256 is a single safe path segment."""
    if (
        not value
        or value in (".", "..")
        or any(ch in value for ch in ("/", "\\", "\x00"))
    ):
        raise ValueError(f"Unsafe {label}: {value!r}")
    return value


def blob_rel_path(sha256: str, ext: str) -> str:
    """Return canonical Vault relative path for a content-addressed blob."""
    digest = validate_safe_id(sha256.strip().lower(), "sha256")
    if len(digest) < 4:
        raise ValueError(f"Invalid sha256 digest: {sha256!r}")
    norm_ext = normalize_ext(ext)
    return f"blobs/sha256/{digest[:2]}/{digest[2:4]}/{digest}{norm_ext}"


class RemoteVault(Protocol):
    """Abstract immutable-blob + split-JSON-manifest storage backend."""

    def exists(self, rel_path: str) -> bool: ...

    def put_blob(self, sha256: str, ext: str, local_path: Path) -> str: ...

    def get_blob(self, sha256: str, ext: str, dest_path: Path) -> Path: ...

    def list_manifests(self, prefix: str) -> list[str]: ...

    def read_manifest(self, rel_path: str) -> dict[str, Any]: ...

    def write_manifest(self, rel_path: str, data: dict[str, Any]) -> None: ...
