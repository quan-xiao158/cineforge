"""Environment and path configuration for CineForge v2."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional


def get_data_dir(base_dir: Optional[Path] = None) -> Path:
    """Return the local data directory (CINEFORGE_DATA_DIR or <base_dir|cwd>/data)."""
    root = Path(base_dir) if base_dir is not None else Path.cwd()
    raw = os.environ.get("CINEFORGE_DATA_DIR", "").strip()
    if raw:
        candidate = Path(raw).expanduser()
        return candidate if candidate.is_absolute() else root / candidate
    return root / "data"


def get_catalog_db_path(data_dir: Optional[Path] = None) -> Path:
    """Return the SQLite catalog database path."""
    target = Path(data_dir) if data_dir is not None else get_data_dir()
    return target / "catalog.db"


def get_vault_dir() -> Optional[Path]:
    """Return the configured RemoteVault local path from CINEFORGE_VAULT_DIR, if set."""
    raw = os.environ.get("CINEFORGE_VAULT_DIR", "").strip()
    if not raw:
        return None
    return Path(raw).expanduser()
