"""Zero-side-effect environment diagnostics and scripted component setup."""

from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any, Optional

from cineforge.core.config import get_catalog_db_path, get_data_dir, get_vault_dir

DEFAULT_MAC_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
COLAB_SETTINGS_PATH = Path("~/.config/colab-cli/settings.json").expanduser()
COLAB_LEGACY_TOKEN_PATH = Path("~/.config/colab-cli/token.json").expanduser()
AUDIO_MODEL_DIRNAME = "Qwen3-TTS-12Hz-1.7B-Base-8bit"
VAULT_SUBDIRS = (
    "blobs/sha256",
    "manifests/assets",
    "manifests/ips",
    "manifests/lineage",
    "manifests/stories",
    "manifests/jobs",
    "loras",
)


def _read_dotenv_passive(base_dir: Path) -> dict[str, str]:
    """Parse .env without mutating os.environ."""
    env_file = base_dir / ".env"
    if not env_file.is_file():
        return {}
    parsed: dict[str, str] = {}
    for raw_line in env_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip()
        if val and val[0] in ('"', "'"):
            end = val.find(val[0], 1)
            if end != -1:
                val = val[1:end]
        elif " #" in val:
            val = val.split(" #", 1)[0].strip()
        if key:
            parsed[key] = val
    return parsed


def _env_lookup(env_map: dict[str, str], *keys: str) -> Optional[str]:
    for key in keys:
        val = env_map.get(key, "").strip()
        if val:
            return val
    return None


def _item(name: str, ok: bool, status: str, detail: str, hint: str = "") -> dict[str, Any]:
    return {"name": name, "ok": ok, "status": status, "detail": detail, "hint": hint}


def _check_path_writable(target: Path) -> tuple[bool, str]:
    if target.exists():
        if target.is_file() and os.access(target, os.R_OK | os.W_OK):
            return True, f"Writable file: {target}"
        if target.is_dir() and os.access(target, os.R_OK | os.W_OK):
            return True, f"Writable directory: {target}"
        return False, f"Not writable: {target}"
    probe = target.parent
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    if probe.exists() and os.access(probe, os.W_OK):
        return True, f"Will be created under writable path: {probe}"
    return False, f"No writable ancestor found for: {target}"


def _has_cached_colab_token() -> bool:
    if COLAB_LEGACY_TOKEN_PATH.is_file():
        return True
    try:
        import keyring

        return bool(keyring.get_password("google-colab-cli", "oauth_token"))
    except Exception:
        return False


def _find_colab_quota_project(env_map: dict[str, str]) -> Optional[str]:
    qp = _env_lookup(env_map, "COLAB_QUOTA_PROJECT")
    if qp:
        return qp
    if COLAB_SETTINGS_PATH.is_file():
        try:
            data = json.loads(COLAB_SETTINGS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                val = str(data.get("quota_project") or "").strip()
                return val or None
        except (OSError, json.JSONDecodeError):
            return None
    return None


def _find_blender(env_map: dict[str, str]) -> Optional[str]:
    env_bin = _env_lookup(env_map, "BLENDER_BIN")
    if env_bin:
        p = Path(env_bin)
        if p.is_file():
            return str(p)
        found = shutil.which(env_bin)
        if found:
            return found
    if Path(DEFAULT_MAC_BLENDER).is_file():
        return DEFAULT_MAC_BLENDER
    return shutil.which("blender")


def _find_audio_model(root: Path, data_dir: Path) -> Optional[Path]:
    for candidate in (data_dir / "models" / AUDIO_MODEL_DIRNAME, root / "models" / AUDIO_MODEL_DIRNAME):
        if candidate.is_dir():
            return candidate
    return None


def _resolve_data_dir(root: Path, env_map: dict[str, str]) -> Path:
    raw = _env_lookup(env_map, "CINEFORGE_DATA_DIR")
    if raw:
        candidate = Path(raw).expanduser()
        return (candidate if candidate.is_absolute() else root / candidate).resolve()
    return get_data_dir(root)


def _resolve_vault_dir(dotenv_map: dict[str, str]) -> Optional[Path]:
    configured = get_vault_dir()
    if configured is not None:
        return configured
    raw = _env_lookup(dotenv_map, "CINEFORGE_VAULT_DIR")
    return Path(raw).expanduser() if raw else None


def run_doctor(base_dir: Optional[Path] = None) -> dict[str, Any]:
    """Run zero-side-effect health checks separating required vs optional components."""
    root = (base_dir or Path.cwd()).resolve()
    env_map = {**_read_dotenv_passive(root), **os.environ}

    data_dir = _resolve_data_dir(root, env_map)
    catalog_db = get_catalog_db_path(data_dir)

    py_ok = sys.version_info >= (3, 12)
    py_ver = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
    ff_bin = shutil.which("ffmpeg") or ("/opt/homebrew/bin/ffmpeg" if Path("/opt/homebrew/bin/ffmpeg").is_file() else None)
    fp_bin = shutil.which("ffprobe") or ("/opt/homebrew/bin/ffprobe" if Path("/opt/homebrew/bin/ffprobe").is_file() else None)
    db_ok, db_detail = _check_path_writable(catalog_db)

    required = [
        _item(
            "python",
            py_ok,
            "ok" if py_ok else "error",
            f"Python {py_ver}",
            "" if py_ok else "Install Python >= 3.12 and run via `uv run`.",
        ),
        _item(
            "ffmpeg",
            bool(ff_bin and fp_bin),
            "ok" if (ff_bin and fp_bin) else "error",
            f"ffmpeg={ff_bin or 'missing'}, ffprobe={fp_bin or 'missing'}",
            "" if (ff_bin and fp_bin) else "Install ffmpeg (e.g. `brew install ffmpeg`).",
        ),
        _item(
            "catalog_db",
            db_ok,
            "ok" if db_ok else "error",
            db_detail,
            "" if db_ok else "Check write permissions on CINEFORGE_DATA_DIR.",
        ),
    ]

    ark_key = _env_lookup(env_map, "ARK_API_KEY", "VOLC_ARK_API_KEY")
    bella_key = _env_lookup(env_map, "BELLA_API_KEY")
    has_colab_tok = _has_cached_colab_token()
    colab_qp = _find_colab_quota_project(env_map)
    gemini_key = _env_lookup(env_map, "GEMINI_API_KEY")
    npx_bin = shutil.which("npx")
    flow_entry = root / ".tools" / "flow-mcp" / "dist" / "index.js"
    vault_dir = _resolve_vault_dir(env_map)
    if vault_dir is None:
        vault_item = _item(
            "vault",
            False,
            "not_configured",
            "CINEFORGE_VAULT_DIR is not set",
            "Set CINEFORGE_VAULT_DIR in .env and run setup('vault').",
        )
    elif not vault_dir.is_dir():
        vault_item = _item(
            "vault",
            False,
            "missing",
            f"Directory not found: {vault_dir}",
            "Mount Google Drive / NAS or run setup('vault').",
        )
    else:
        rw_ok = os.access(vault_dir, os.R_OK | os.W_OK)
        vault_item = _item(
            "vault",
            rw_ok,
            "ok" if rw_ok else "error",
            f"Vault dir {'readable/writable' if rw_ok else 'not accessible'}: {vault_dir}",
            "" if rw_ok else "Check mount permissions for CINEFORGE_VAULT_DIR.",
        )

    blender_bin = _find_blender(env_map)
    audio_model = _find_audio_model(root, data_dir)

    optional = [
        _item(
            "volcengine",
            bool(ark_key),
            "ok" if ark_key else "not_configured",
            "ARK_API_KEY configured" if ark_key else "ARK_API_KEY not set",
            "" if ark_key else "Set ARK_API_KEY in .env to enable Seedance/Seedream.",
        ),
        _item(
            "bella",
            bool(bella_key),
            "ok" if bella_key else "not_configured",
            "BELLA_API_KEY configured" if bella_key else "BELLA_API_KEY not set",
            "" if bella_key else "Set BELLA_API_KEY in .env to enable Bella image generation.",
        ),
        _item(
            "colab",
            has_colab_tok,
            "ok" if has_colab_tok else "not_configured",
            f"oauth_token={'present' if has_colab_tok else 'missing'}, quota_project={colab_qp or 'unset'}",
            "" if has_colab_tok else "Run `uv run cineforge login` in an interactive terminal.",
        ),
        _item(
            "gemini_media",
            bool(gemini_key and npx_bin),
            "ok" if (gemini_key and npx_bin) else "not_configured",
            f"GEMINI_API_KEY={'set' if gemini_key else 'unset'}, npx={npx_bin or 'missing'}",
            "" if (gemini_key and npx_bin) else "Set GEMINI_API_KEY in .env and ensure Node.js/npx is installed.",
        ),
        _item(
            "flow",
            flow_entry.is_file(),
            "ok" if flow_entry.is_file() else "not_installed",
            str(flow_entry) if flow_entry.is_file() else f"Missing {flow_entry}",
            "" if flow_entry.is_file() else "Run setup('flow') for installation instructions.",
        ),
        vault_item,
        _item(
            "blender",
            bool(blender_bin),
            "ok" if blender_bin else "not_installed",
            blender_bin or "Blender executable not found",
            "" if blender_bin else "Install Blender or set BLENDER_BIN for 3D previs.",
        ),
        _item(
            "audio_models",
            audio_model is not None,
            "ok" if audio_model is not None else "not_installed",
            str(audio_model) if audio_model is not None else f"{AUDIO_MODEL_DIRNAME} not found",
            "" if audio_model is not None else "Run setup('audio-models') for download instructions.",
        ),
    ]

    return {
        "ok": all(item["ok"] for item in required),
        "required": required,
        "optional": optional,
    }


def setup_component(component: str, base_dir: Optional[Path] = None) -> dict[str, Any]:
    """Scaffold local vault directories or return actionable setup commands."""
    root = (base_dir or Path.cwd()).resolve()
    env_map = {**_read_dotenv_passive(root), **os.environ}
    data_dir = _resolve_data_dir(root, env_map)
    key = component.strip().lower().replace("-", "_")

    if key == "vault":
        vault_dir = _resolve_vault_dir(env_map)
        if vault_dir is None:
            return {
                "component": "vault",
                "ok": False,
                "status": "not_configured",
                "message": "CINEFORGE_VAULT_DIR is not set.",
                "command": "export CINEFORGE_VAULT_DIR='/path/to/CineForge_Vault' && uv run cineforge setup vault",
            }
        created: list[str] = []
        vault_dir.mkdir(parents=True, exist_ok=True)
        for sub in VAULT_SUBDIRS:
            target = vault_dir / sub
            if not target.exists():
                target.mkdir(parents=True, exist_ok=True)
                created.append(sub)
        return {
            "component": "vault",
            "ok": True,
            "status": "initialized",
            "path": str(vault_dir.resolve()),
            "created_dirs": created,
            "message": f"Vault layout ready at {vault_dir.resolve()}.",
        }

    if key == "flow":
        flow_entry = root / ".tools" / "flow-mcp" / "dist" / "index.js"
        if flow_entry.is_file():
            return {
                "component": "flow",
                "ok": True,
                "status": "already_installed",
                "path": str(flow_entry),
                "message": "Flow MCP build found.",
            }
        return {
            "component": "flow",
            "ok": False,
            "status": "manual_action_required",
            "path": str(flow_entry),
            "message": "Flow MCP is not built yet. Install and build it in .tools/flow-mcp.",
            "command": "mkdir -p .tools && git clone <flow-mcp-repo> .tools/flow-mcp && (cd .tools/flow-mcp && npm install && npm run build)",
        }

    if key == "audio_models":
        model_dir = _find_audio_model(root, data_dir)
        target_dir = data_dir / "models" / AUDIO_MODEL_DIRNAME
        if model_dir is not None:
            return {
                "component": "audio_models",
                "ok": True,
                "status": "already_installed",
                "path": str(model_dir),
                "message": f"Found {AUDIO_MODEL_DIRNAME}.",
            }
        return {
            "component": "audio_models",
            "ok": False,
            "status": "manual_action_required",
            "path": str(target_dir),
            "message": f"{AUDIO_MODEL_DIRNAME} is not downloaded yet. Install audio extras and download into {target_dir}.",
            "command": f"uv sync --extra audio-tts && hf download mlx-community/{AUDIO_MODEL_DIRNAME} --local-dir {target_dir}",
        }

    raise ValueError(f"Unknown setup component: {component!r} (expected: vault, flow, audio-models)")
