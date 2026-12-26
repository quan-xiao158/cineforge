"""RemoteVault abstraction and implementations for CineForge v2."""

from cineforge.assets.vault.local_path import LocalPathVault
from cineforge.assets.vault.protocol import RemoteVault, blob_rel_path, normalize_ext
from cineforge.assets.vault.sync import pull_from_vault, push_to_vault

__all__ = [
    "LocalPathVault",
    "RemoteVault",
    "blob_rel_path",
    "normalize_ext",
    "pull_from_vault",
    "push_to_vault",
]
