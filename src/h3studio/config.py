"""Environment and credential configuration loader (.env + environment variables)."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Optional
from urllib.parse import urlsplit

DEFAULT_ARK_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3"
DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
DEFAULT_GEMINI_IMAGE_MODEL = "nano-banana-3"
COLAB_CLI_SETTINGS_PATH = Path("~/.config/colab-cli/settings.json").expanduser()


def _strip_quotes(val: str) -> str:
    if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
        return val[1:-1]
    return val


def _resolve_main_git_worktree_root(repo_root: Path) -> Optional[Path]:
    """Return the main repository root when repo_root is a linked git worktree."""
    git_file = repo_root / ".git"
    if not git_file.is_file():
        return None
    try:
        first_line = git_file.read_text(encoding="utf-8").splitlines()[0].strip()
        if not first_line.startswith("gitdir:"):
            return None
        raw_gitdir = first_line[len("gitdir:") :].strip()
        gitdir = Path(raw_gitdir)
        if not gitdir.is_absolute():
            gitdir = (repo_root / gitdir).resolve()
        commondir_file = gitdir / "commondir"
        if not commondir_file.is_file():
            return None
        raw_common = commondir_file.read_text(encoding="utf-8").strip()
        common_dir = Path(raw_common)
        if not common_dir.is_absolute():
            common_dir = (gitdir / common_dir).resolve()
        return common_dir.parent
    except (OSError, IndexError):
        return None


def load_dotenv_if_present(search_dir: Optional[Path] = None) -> Optional[Path]:
    """Load key=value pairs from .env without overriding already-set shell env vars."""
    candidates: list[Path] = []
    if search_dir is not None:
        candidates.append(search_dir / ".env")
        main_for_search = _resolve_main_git_worktree_root(search_dir)
        if main_for_search is not None:
            candidates.append(main_for_search / ".env")
    candidates.append(Path.cwd() / ".env")
    repo_root = Path(__file__).resolve().parent.parent.parent
    candidates.append(repo_root / ".env")
    main_root = _resolve_main_git_worktree_root(repo_root)
    if main_root is not None:
        candidates.append(main_root / ".env")

    seen: set[Path] = set()
    for path in candidates:
        resolved = path.resolve()
        if resolved in seen:
            continue
        seen.add(resolved)
        if not resolved.is_file():
            continue
        for raw_line in resolved.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[len("export ") :].strip()
            if "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip()
            if value and value[0] in ('"', "'"):
                quote_char = value[0]
                end_idx = value.find(quote_char, 1)
                if end_idx != -1:
                    value = value[1:end_idx]
            else:
                if " #" in value:
                    value = value.split(" #", 1)[0].strip()
                value = _strip_quotes(value)
            if key:
                os.environ.setdefault(key, value)
        return resolved
    return None


def get_ark_api_key() -> Optional[str]:
    """Return Volcengine Ark API key from ARK_API_KEY or VOLC_ARK_API_KEY."""
    for name in ("ARK_API_KEY", "VOLC_ARK_API_KEY"):
        val = os.environ.get(name, "").strip()
        if val:
            return val
    return None


def get_ark_base_url() -> str:
    """Return Volcengine Ark v3 base URL."""
    val = os.environ.get("ARK_BASE_URL", "").strip()
    return val.rstrip("/") if val else DEFAULT_ARK_BASE_URL


def get_gemini_api_key() -> Optional[str]:
    """Return Google AI Studio API key from GEMINI_API_KEY or GOOGLE_API_KEY."""
    for name in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        val = os.environ.get(name, "").strip()
        if val:
            return val
    return None


def get_gemini_base_url() -> str:
    """Return Google AI Studio / Gemini API base URL (appending /v1beta only for bare hosts)."""
    val = os.environ.get("GEMINI_BASE_URL", "").strip()
    if not val:
        return DEFAULT_GEMINI_BASE_URL
    cleaned = val.rstrip("/")
    if not urlsplit(cleaned).path:
        return f"{cleaned}/v1beta"
    return cleaned


def get_gemini_image_model() -> str:
    """Return default Gemini image model alias or ID from GEMINI_IMAGE_MODEL."""
    val = os.environ.get("GEMINI_IMAGE_MODEL", "").strip()
    return val or DEFAULT_GEMINI_IMAGE_MODEL


def get_tos_config() -> Optional[dict[str, str]]:
    """Return Volcengine TOS S3-compatible upload credentials if fully configured."""
    bucket = os.environ.get("VOLC_TOS_BUCKET", "").strip()
    ak = os.environ.get("VOLC_ACCESS_KEY", "").strip()
    sk = os.environ.get("VOLC_SECRET_KEY", "").strip()
    region = os.environ.get("VOLC_TOS_REGION", "cn-beijing").strip() or "cn-beijing"
    if bucket and ak and sk:
        return {"bucket": bucket, "access_key": ak, "secret_key": sk, "region": region}
    return None


def get_colab_quota_project() -> Optional[str]:
    """Return GCP quota project ID for the official Colab Public API (colaboratory.googleapis.com).

    Resolution order:
      1. ``COLAB_QUOTA_PROJECT`` environment variable (or ``.env``)
      2. ``quota_project`` saved in ``~/.config/colab-cli/settings.json`` (forward-compatible with colab-cli 1.0)
    """
    load_dotenv_if_present()
    env_val = os.environ.get("COLAB_QUOTA_PROJECT", "").strip()
    if env_val:
        return env_val
    if COLAB_CLI_SETTINGS_PATH.is_file():
        try:
            data = json.loads(COLAB_CLI_SETTINGS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                qp = str(data.get("quota_project") or "").strip()
                if qp:
                    return qp
        except Exception:
            pass
    return None


def is_colab_public_api_enabled() -> bool:
    """Return False only if the user explicitly opted out via COLAB_USE_PUBLIC_API=0/false."""
    load_dotenv_if_present()
    raw = os.environ.get("COLAB_USE_PUBLIC_API", "").strip().lower()
    return raw not in {"0", "false", "no", "off"}
