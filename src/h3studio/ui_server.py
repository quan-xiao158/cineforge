"""CineForge Web Studio HTTP server: multi-story API, live SSE progress, media Range streaming, and SPA host."""

from __future__ import annotations

import errno
import json
import mimetypes
import os
import re
import sys
import threading
import time
import urllib.parse
import uuid
import webbrowser
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Optional

from h3studio.blender_previs import check_blender_version, resolve_blender_bin
from h3studio.colab_bridge import check_auth_nonblocking
from h3studio.config import get_ark_api_key, get_ark_base_url, load_dotenv_if_present
from h3studio.cost import estimate_storyboard_cost
from h3studio.db import (
    get_db_status,
    list_recent_runs,
    load_review_decisions_from_db,
    upsert_review_decision,
    upsert_story_summary,
)
from h3studio.linter import lint_storyboard
from h3studio.media import probe_media
from h3studio.models import align_frame_count, effective_duration_sec, format_effective_prompt
from h3studio.pipeline import (
    build_story_previs,
    dry_run_storyboard,
    load_storyboard,
)
from h3studio.post import EditPlan, build_edit_plan_template, execute_edit_plan
from h3studio.render_progress import derive_story_key, read_render_progress, read_story_logs
from h3studio.review import inspect_storyboard_renders
from h3studio.takes import list_shot_takes, pick_shot_take

VALID_DECISION_STATUSES = {"", "keep", "fix_in_post", "reroll", "rewrite"}
_RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")
_LOCAL_CORS_ORIGIN_RE = re.compile(r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$", re.IGNORECASE)

MAX_FILE_PREVIEW_BYTES = 512 * 1024
_MEDIA_STREAM_CHUNK_BYTES = 64 * 1024
_RUNTIME_CACHE_TTL_SEC = 15.0

_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"}
_VIDEO_EXTS = {".mp4", ".mov", ".webm", ".mkv", ".avi"}
_AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg"}
_MODEL3D_EXTS = {".blend", ".glb", ".gltf", ".fbx", ".obj", ".stl", ".usd", ".usdz"}
_BINARY_EXTS = (
    _IMAGE_EXTS
    | _VIDEO_EXTS
    | _AUDIO_EXTS
    | _MODEL3D_EXTS
    | {".zip", ".tar", ".gz", ".bz2", ".xz", ".7z", ".pdf", ".pyc", ".so", ".dylib", ".dll", ".exe", ".bin", ".woff", ".woff2"}
)
_TEXT_KIND_BY_EXT = {
    ".md": "markdown",
    ".markdown": "markdown",
    ".json": "json",
    ".py": "python",
    ".sh": "shell",
    ".bash": "shell",
    ".zsh": "shell",
    ".log": "log",
    ".txt": "text",
    ".srt": "subtitle",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".toml": "toml",
}

_PROBE_CACHE_LOCK = threading.Lock()
_PROBE_CACHE: dict[tuple[str, int, int], Optional[dict[str, Any]]] = {}

_INDEX_HTML = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CineForge Review Studio</title>
<style>
  :root {
    --bg: #0d1016; --panel: #161b24; --border: #273041;
    --text: #e8eef8; --muted: #93a1b8; --accent: #4f9cf9;
    --keep: #2ea043; --fix: #d29922; --reroll: #f85149; --rewrite: #bc8cff;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; background: var(--bg); color: var(--text); }
  header { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; padding: 14px 20px; background: rgba(13,16,22,.95); border-bottom: 1px solid var(--border); backdrop-filter: blur(8px); }
  header h1 { margin: 0; font-size: 18px; }
  .meta { color: var(--muted); font-size: 13px; }
  .toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  button, select, textarea, input { font: inherit; color: var(--text); background: #10141c; border: 1px solid var(--border); border-radius: 6px; padding: 6px 10px; }
  button { cursor: pointer; }
  button:hover { border-color: var(--accent); }
  button.active-keep { background: rgba(46,160,67,.25); border-color: var(--keep); }
  button.active-fix_in_post { background: rgba(210,153,34,.25); border-color: var(--fix); }
  button.active-reroll { background: rgba(248,81,73,.25); border-color: var(--reroll); }
  button.active-rewrite { background: rgba(188,140,255,.25); border-color: var(--rewrite); }
  main { max-width: 1400px; margin: 0 auto; padding: 20px; display: grid; gap: 20px; }
  .reshoot-bar { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 12px 16px; display: flex; gap: 12px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .reshoot-bar code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; color: #a5d6ff; word-break: break-all; }
  .shots { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: 16px; }
  .card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
  .card-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .shot-id { font-weight: 700; color: #79c0ff; }
  video { width: 100%; max-height: 360px; background: #000; border-radius: 8px; }
  .badge { display: inline-block; padding: 2px 7px; border-radius: 99px; font-size: 11px; border: 1px solid var(--border); margin-right: 4px; }
  .badge.error { border-color: var(--reroll); color: #ffa198; }
  .badge.warning { border-color: var(--fix); color: #f2cc60; }
  .badge.info { color: var(--muted); }
  .row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  details { border-top: 1px solid var(--border); padding-top: 8px; font-size: 12px; color: var(--muted); }
  details pre { white-space: pre-wrap; word-break: break-word; color: #cbd5e1; margin: 6px 0 0; max-height: 180px; overflow: auto; }
  .seams { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 12px; }
  .seams img { width: 100%; border-radius: 8px; border: 1px solid var(--border); }
  .panel { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
  .panel h2 { margin: 0 0 10px; font-size: 16px; }
  textarea#editPlanText { width: 100%; min-height: 240px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }
  .toast { position: fixed; bottom: 18px; right: 18px; background: #1f2937; border: 1px solid var(--accent); padding: 10px 14px; border-radius: 8px; display: none; }
</style>
</head>
<body>
<header>
  <div>
    <h1 id="title">CineForge Review Studio</h1>
    <div class="meta" id="metaLine">Loading...</div>
  </div>
  <div class="toolbar">
    <button id="refreshBtn">Refresh</button>
    <button id="copyCmdBtn">Copy Reshoot Cmd</button>
  </div>
</header>
<main>
  <section class="reshoot-bar">
    <div><strong>Reshoot Command:</strong> <code id="reshootCmd">(none marked)</code></div>
  </section>
  <section class="shots" id="shotsGrid"></section>
  <section class="panel" id="seamsPanel" style="display:none">
    <h2>Transition Seams</h2>
    <div class="seams" id="seamsGrid"></div>
  </section>
  <section class="panel">
    <h2>edit_plan.json</h2>
    <textarea id="editPlanText" placeholder="edit_plan.json not created yet"></textarea>
    <div class="row" style="margin-top:10px">
      <button id="savePlanBtn">Save Edit Plan</button>
      <button id="runPostBtn">Run Post</button>
      <span class="meta" id="postStatus"></span>
    </div>
  </section>
</main>
<div class="toast" id="toast"></div>
<script>
const $ = (id) => document.getElementById(id);
let STATE = null;

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(window._t);
  window._t = setTimeout(() => el.style.display = "none", 2600);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

async function fetchState() {
  const res = await fetch("/api/state");
  STATE = await res.json();
  renderState();
}

function renderState() {
  $("title").textContent = `${STATE.title} (${STATE.story_id})`;
  const est = STATE.estimate || {};
  const estParts = [];
  if (est.colab_shots) estParts.push(`Colab ${est.gpu}: ~${est.colab_est_minutes}m / ${est.colab_est_cu} CU`);
  if (est.volc_shots) estParts.push(`Volc: ~¥${est.volc_est_cny}`);
  $("metaLine").textContent = `${STATE.shots.length} shots · ${STATE.lint.error_count} lint err · ${STATE.lint.warning_count} warn · ${estParts.join(" | ")}`;
  $("reshootCmd").textContent = STATE.reshoot_command || "(mark shots as Re-roll or Rewrite)";
  if (STATE.edit_plan_text !== null && $("editPlanText").dataset.loaded !== "1") {
    $("editPlanText").value = STATE.edit_plan_text;
    $("editPlanText").dataset.loaded = "1";
  }

  const grid = $("shotsGrid");
  grid.innerHTML = "";
  for (const s of STATE.shots) {
    const dec = STATE.decisions[s.id] || {status: "", note: ""};
    const card = document.createElement("article");
    card.className = "card";
    const badges = (s.lint || []).map(f => `<span class="badge ${esc(f.severity)}" title="${esc(f.suggestion)}">${esc(f.rule_id)}</span>`).join("");
    const videoHtml = s.rendered
      ? `<video controls preload="metadata" src="/media/${encodeURI(s.render_rel)}?v=${encodeURIComponent(s.active_take || s.duration_sec)}"></video>`
      : `<div class="meta">Not rendered yet</div>`;
    let takeHtml = "";
    if (s.takes && s.takes.length) {
      const opts = s.takes.map(t => `<option value="${esc(t.take_id)}" ${t.take_id === s.active_take ? "selected" : ""}>${esc(t.take_id)} (${t.duration_sec.toFixed(1)}s)</option>`).join("");
      takeHtml = `<div class="row"><select data-take-select="${esc(s.id)}">${opts}</select><button data-pick="${esc(s.id)}">Activate</button></div>`;
    }
    const statusBtns = [["keep","Keep"],["fix_in_post","Fix"],["reroll","Re-roll"],["rewrite","Rewrite"]]
      .map(([k, lbl]) => `<button class="${dec.status===k ? "active-"+k : ""}" data-dec-shot="${esc(s.id)}" data-dec-val="${k}">${lbl}</button>`).join("");
    card.innerHTML = `
      <div class="card-head">
        <div><span class="shot-id">${esc(s.id)}</span> <span class="meta">${esc(s.mode)} · ${s.duration_sec.toFixed(1)}s</span></div>
        <div class="meta">${s.rendered ? (s.probe.duration.toFixed(2)+"s") : "-"}</div>
      </div>
      ${videoHtml}
      <div class="row">${badges || '<span class="badge info">Lint OK</span>'}</div>
      ${takeHtml}
      <div class="row">${statusBtns}</div>
      <input type="text" placeholder="Review note..." value="${esc(dec.note || "")}" data-note="${esc(s.id)}">
      <details><summary>Prompt &amp; Continuity</summary><pre>${esc(s.prompt)}</pre>${s.continuity_note ? `<div class="meta" style="margin-top:6px">Continuity: ${esc(s.continuity_note)}</div>` : ""}</details>
    `;
    grid.appendChild(card);
  }

  const sp = $("seamsPanel");
  const sg = $("seamsGrid");
  if (STATE.seams && STATE.seams.length) {
    sp.style.display = "block";
    sg.innerHTML = STATE.seams.map(rel => `<div><div class="meta">${esc(rel)}</div><img src="/media/${encodeURI(rel)}" loading="lazy"></div>`).join("");
  } else {
    sp.style.display = "none";
  }
}

$("shotsGrid").addEventListener("click", async (ev) => {
  const pickBtn = ev.target.closest("[data-pick]");
  if (pickBtn) {
    const sid = pickBtn.dataset.pick;
    const sel = document.querySelector(`[data-take-select="${sid}"]`);
    const res = await fetch("/api/pick", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({shot_id: sid, take_id: sel.value})});
    if (!res.ok) return toast("Pick failed");
    STATE = await res.json();
    renderState();
    return toast(`Activated ${sid} -> ${sel.value}`);
  }
  const decBtn = ev.target.closest("[data-dec-shot]");
  if (decBtn) {
    const sid = decBtn.dataset.decShot;
    const cur = (STATE.decisions[sid] || {}).status;
    const val = cur === decBtn.dataset.decVal ? "" : decBtn.dataset.decVal;
    const note = (document.querySelector(`[data-note="${sid}"]`) || {}).value || "";
    const res = await fetch("/api/decision", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({shot_id: sid, status: val, note})});
    const data = await res.json();
    STATE.decisions = data.decisions;
    STATE.reshoot_command = data.reshoot_command;
    renderState();
    toast(`Saved ${sid}: ${val || "cleared"}`);
  }
});

$("shotsGrid").addEventListener("change", async (ev) => {
  const noteInput = ev.target.closest("[data-note]");
  if (noteInput) {
    const sid = noteInput.dataset.note;
    const status = (STATE.decisions[sid] || {}).status || "";
    const res = await fetch("/api/decision", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({shot_id: sid, status, note: noteInput.value})});
    const data = await res.json();
    STATE.decisions = data.decisions;
    toast(`Note saved for ${sid}`);
  }
});

$("refreshBtn").addEventListener("click", fetchState);
$("copyCmdBtn").addEventListener("click", async () => {
  const txt = STATE && STATE.reshoot_command ? STATE.reshoot_command : "";
  if (!txt) return toast("No shots marked for reshoot");
  try { await navigator.clipboard.writeText(txt); toast("Copied reshoot command"); }
  catch { toast(txt); }
});
$("savePlanBtn").addEventListener("click", async () => {
  const res = await fetch("/api/edit-plan", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({content: $("editPlanText").value})});
  const data = await res.json();
  $("postStatus").textContent = res.ok ? "Saved edit_plan.json" : (data.error || "Save failed");
  toast(res.ok ? "Saved edit_plan.json" : "Invalid edit_plan.json");
});
$("runPostBtn").addEventListener("click", async () => {
  $("postStatus").textContent = "Running post...";
  const res = await fetch("/api/run-post", {method:"POST"});
  const data = await res.json();
  $("postStatus").textContent = res.ok ? `Done (${data.duration_sec}s): ${data.master_mp4}` : (data.error || "Post failed");
  toast(res.ok ? "Post-production complete" : "Post failed");
});

fetchState();
</script>
</body>
</html>
"""


@dataclass(frozen=True)
class StoryEntry:
    """Resolved story workspace descriptor."""

    key: str
    dir_name: str
    storyboard_file: str
    storyboard_path: Path
    story_dir: Path


class _StudioHTTPServer(ThreadingHTTPServer):
    """Multi-threaded HTTP server with clean SSE shutdown signaling."""

    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, server_address: tuple[str, int], handler_cls: type[BaseHTTPRequestHandler]) -> None:
        self.shutdown_event = threading.Event()
        super().__init__(server_address, handler_cls)

    def shutdown(self) -> None:
        self.shutdown_event.set()
        super().shutdown()

    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError)):
            return
        if isinstance(exc, OSError) and exc.errno in (errno.EPIPE, errno.ECONNRESET, errno.ECONNABORTED):
            return
        super().handle_error(request, client_address)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _probe_media_cached(path: Path) -> Optional[dict[str, Any]]:
    try:
        st = path.stat()
    except OSError:
        return None
    cache_key = (str(path.resolve()), st.st_mtime_ns, st.st_size)
    with _PROBE_CACHE_LOCK:
        if cache_key in _PROBE_CACHE:
            return _PROBE_CACHE[cache_key]
    try:
        info = probe_media(path)
    except Exception:
        info = None
    with _PROBE_CACHE_LOCK:
        if len(_PROBE_CACHE) > 2048:
            _PROBE_CACHE.clear()
        _PROBE_CACHE[cache_key] = info
    return info


def load_review_decisions(story_dir: Path) -> dict[str, dict[str, str]]:
    """Load persisted review/decisions.json or return empty dict."""
    path = story_dir / "review" / "decisions.json"
    if not path.is_file():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def save_review_decisions(story_dir: Path, decisions: dict[str, dict[str, str]]) -> Path:
    """Save review/decisions.json cleanly."""
    path = story_dir / "review" / "decisions.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(decisions, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def build_reshoot_command(storyboard_path: Path, decisions: dict[str, dict[str, str]]) -> str:
    """Generate a ready-to-run render --shots command for reroll/rewrite shots."""
    targets = [
        sid for sid, item in decisions.items()
        if str(item.get("status") or "") in ("reroll", "rewrite")
    ]
    if not targets:
        return ""
    return f"uv run cineforge render {storyboard_path} --shots {','.join(targets)}"


def _resolve_safe_story_path(story_dir: Path, raw_rel: str) -> tuple[Optional[Path], HTTPStatus]:
    """Resolve a relative path within story_dir, returning 403 on traversal and 404 when missing."""
    decoded = urllib.parse.unquote(raw_rel)
    normalized = decoded.replace("\\", "/")
    if not normalized or normalized.startswith("/") or ".." in Path(normalized).parts:
        return None, HTTPStatus.FORBIDDEN
    root = story_dir.resolve()
    candidate = (root / normalized).resolve()
    if not candidate.is_relative_to(root):
        return None, HTTPStatus.FORBIDDEN
    if not candidate.is_file():
        return None, HTTPStatus.NOT_FOUND
    return candidate, HTTPStatus.OK


def _safe_story_file(story_dir: Path, rel_path: str) -> Optional[Path]:
    candidate, status = _resolve_safe_story_path(story_dir, rel_path)
    return candidate if status == HTTPStatus.OK else None


def _file_kind(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in _IMAGE_EXTS:
        return "image"
    if ext in _VIDEO_EXTS:
        return "video"
    if ext in _AUDIO_EXTS:
        return "audio"
    if ext in _MODEL3D_EXTS:
        return "model3d"
    return _TEXT_KIND_BY_EXT.get(ext, "other")


def _file_entry(story_dir: Path, file_path: Path, *, include_probe: bool = False) -> dict[str, Any]:
    st = file_path.stat()
    rel = file_path.relative_to(story_dir).as_posix()
    entry: dict[str, Any] = {
        "name": file_path.name,
        "rel_path": rel,
        "size_bytes": st.st_size,
        "mtime": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
        "kind": _file_kind(file_path),
    }
    if include_probe:
        entry["probe"] = _probe_media_cached(file_path)
    return entry


def _scan_dir_files(
    story_dir: Path,
    directory: Path,
    *,
    exts: Optional[set[str]] = None,
    recursive: bool = False,
    include_probe: bool = False,
    sort_by_mtime_desc: bool = False,
) -> list[dict[str, Any]]:
    if not directory.is_dir():
        return []
    iterator = directory.rglob("*") if recursive else directory.iterdir()
    files = [
        p
        for p in iterator
        if p.is_file()
        and not p.name.startswith(".")
        and (exts is None or p.suffix.lower() in exts)
    ]
    if sort_by_mtime_desc:
        files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    else:
        files.sort(key=lambda p: p.relative_to(story_dir).as_posix())
    return [_file_entry(story_dir, p, include_probe=include_probe) for p in files]


def _pick_cover_media_rel(story_dir: Path) -> Optional[str]:
    candidates = [
        story_dir / "keyframes",
        story_dir / "assets" / "characters",
        story_dir / "assets" / "scenes",
        story_dir / "review",
        story_dir / "previs",
    ]
    for folder in candidates:
        if not folder.is_dir():
            continue
        imgs = sorted(
            p for p in folder.iterdir()
            if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in _IMAGE_EXTS
        )
        if imgs:
            return imgs[0].relative_to(story_dir).as_posix()
    root_imgs = sorted(
        p for p in story_dir.iterdir()
        if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in _IMAGE_EXTS
    )
    if root_imgs:
        return root_imgs[0].relative_to(story_dir).as_posix()
    return None


def _parse_active_sessions(sessions_raw: str) -> list[str]:
    sessions: list[str] = []
    for raw_line in sessions_raw.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        cleaned = re.sub(r"^\[[^\]]+\]\s*", "", line).strip()
        low = cleaned.lower()
        if (
            not low
            or low.startswith("no active")
            or low.startswith("no sessions")
            or "no active session" in low
            or "no sessions found" in low
            or low.startswith("name ")
            or low.startswith("session ")
            or set(line) <= {"-", "=", " ", "|", "+"}
        ):
            continue
        sessions.append(line)
    return sessions


def _collect_runtime_status(*, force_db_check: bool = False) -> dict[str, Any]:
    load_dotenv_if_present()
    # 1. Colab (strictly non-blocking!)
    try:
        colab_raw = check_auth_nonblocking()
        sessions_str = str(colab_raw.get("sessions_raw") or "")
        colab_info = {
            "authenticated": bool(colab_raw.get("authenticated")),
            "reason": str(colab_raw.get("reason") or ""),
            "sessions_raw": sessions_str,
            "active_sessions": _parse_active_sessions(sessions_str),
        }
    except Exception as exc:
        colab_info = {
            "authenticated": False,
            "reason": f"colab_cli_unavailable: {exc}",
            "sessions_raw": "",
            "active_sessions": [],
        }

    # 2. Volcengine Ark (local env check only — never blocks on remote HTTP)
    ark_key = get_ark_api_key()
    volc_info = {
        "configured": bool(ark_key),
        "endpoint_hint": get_ark_base_url(),
    }

    # 3. Blender
    try:
        blender_path = resolve_blender_bin()
        blender_ver = check_blender_version()
        blender_info = {
            "installed": True,
            "version": blender_ver,
            "path": blender_path,
        }
    except Exception:
        blender_info = {
            "installed": False,
            "version": None,
            "path": None,
        }

    # 4. PostgreSQL
    db_info = get_db_status(force_check=force_db_check)

    return {
        "colab": colab_info,
        "volcengine": volc_info,
        "blender": blender_info,
        "database": db_info,
        "checked_at": _now_iso(),
    }


def discover_stories(
    storyboard_path: Optional[Path] = None,
    stories_root: Optional[Path] = None,
) -> tuple[dict[str, StoryEntry], Optional[str], Optional[Path]]:
    """Discover storyboard*.json workspaces and return (entries_by_key, default_key, effective_root)."""
    entries: dict[str, StoryEntry] = {}
    default_key: Optional[str] = None
    effective_root: Optional[Path] = None

    resolved_sb = storyboard_path.resolve() if storyboard_path is not None else None

    if stories_root is not None:
        effective_root = stories_root.resolve()
    elif resolved_sb is not None:
        parent_parent = resolved_sb.parent.parent
        if parent_parent.name == "stories" and parent_parent.is_dir():
            effective_root = parent_parent
    else:
        env_root = os.environ.get("CINEFORGE_STORIES_DIR", "").strip()
        effective_root = Path(env_root).resolve() if env_root else (Path.cwd() / "stories").resolve()

    if effective_root is not None and effective_root.is_dir():
        try:
            dir_candidates = sorted(
                (d for d in effective_root.iterdir() if d.is_dir() and not d.name.startswith(".")),
                key=lambda d: d.name,
            )
        except OSError:
            dir_candidates = []
        for sdir in dir_candidates:
            try:
                sb_files = sorted(
                    (p for p in sdir.glob("storyboard*.json") if p.is_file()),
                    key=lambda p: (0 if p.name == "storyboard.json" else 1, p.name),
                )
            except OSError:
                continue
            for sbf in sb_files:
                try:
                    resolved_file = sbf.resolve()
                    resolved_dir = sdir.resolve()
                except OSError:
                    continue
                key = derive_story_key(sdir, sbf)
                entries[key] = StoryEntry(
                    key=key,
                    dir_name=sdir.name,
                    storyboard_file=sbf.name,
                    storyboard_path=resolved_file,
                    story_dir=resolved_dir,
                )

    if resolved_sb is not None:
        explicit_dir = resolved_sb.parent
        explicit_key = derive_story_key(explicit_dir, resolved_sb)
        if explicit_key not in entries:
            entries[explicit_key] = StoryEntry(
                key=explicit_key,
                dir_name=explicit_dir.name,
                storyboard_file=resolved_sb.name,
                storyboard_path=resolved_sb,
                story_dir=explicit_dir,
            )
        default_key = explicit_key
    elif entries:
        default_key = next(iter(entries.keys()))

    return entries, default_key, effective_root


def _resolve_shot_previs_rels(story_dir: Path, shot: Any) -> tuple[Optional[str], Optional[str], Optional[str]]:
    shaded_rel: Optional[str] = None
    depth_rel: Optional[str] = None
    contact_rel: Optional[str] = None

    def _existing_rel(rel: Optional[str]) -> Optional[str]:
        if not rel:
            return None
        norm = rel.replace("\\", "/")
        p = (story_dir / norm).resolve()
        if p.is_relative_to(story_dir.resolve()) and p.is_file():
            return p.relative_to(story_dir.resolve()).as_posix()
        return None

    shaded_rel = _existing_rel(f"previs/{shot.id}_shaded.mp4")
    depth_rel = _existing_rel(f"previs/{shot.id}_depth.mp4")
    contact_rel = _existing_rel(f"previs/{shot.id}_contact.png")

    if depth_rel is None and shot.control_video and shot.control_video.replace("\\", "/").startswith("previs/"):
        depth_rel = _existing_rel(shot.control_video)
    if shaded_rel is None:
        for rv in shot.ref_videos or []:
            if rv.replace("\\", "/").startswith("previs/"):
                shaded_rel = _existing_rel(rv)
                if shaded_rel:
                    break
    if shaded_rel is None and depth_rel and depth_rel.endswith("_depth.mp4"):
        shaded_rel = _existing_rel(depth_rel[: -len("_depth.mp4")] + "_shaded.mp4")
    if contact_rel is None and shaded_rel and shaded_rel.endswith("_shaded.mp4"):
        contact_rel = _existing_rel(shaded_rel[: -len("_shaded.mp4")] + "_contact.png")

    return shaded_rel, depth_rel, contact_rel


def _collect_story_assets(story_dir: Path) -> dict[str, list[dict[str, Any]]]:
    assets_dir = story_dir / "assets"
    known_subdirs = ("characters", "scenes", "props", "audio", "models3d")
    grouped: dict[str, list[dict[str, Any]]] = {k: [] for k in known_subdirs}
    grouped["other"] = []

    if assets_dir.is_dir():
        for sub in known_subdirs:
            grouped[sub] = _scan_dir_files(story_dir, assets_dir / sub, recursive=True)
        known_set = set(known_subdirs)
        for item in sorted(assets_dir.iterdir(), key=lambda p: p.name):
            if item.name.startswith("."):
                continue
            if item.is_file():
                grouped["other"].append(_file_entry(story_dir, item))
            elif item.is_dir() and item.name not in known_set:
                grouped["other"].extend(_scan_dir_files(story_dir, item, recursive=True))

    # Also expose loose image/audio/3D assets stored at the story root (e.g. historical paintings)
    for item in sorted(story_dir.iterdir(), key=lambda p: p.name):
        if item.is_file() and not item.name.startswith("."):
            if item.suffix.lower() in (_IMAGE_EXTS | _AUDIO_EXTS | _MODEL3D_EXTS):
                grouped["other"].append(_file_entry(story_dir, item))

    return grouped


def _collect_story_documents(story_dir: Path) -> list[dict[str, Any]]:
    doc_exts = {".md", ".markdown", ".txt", ".json", ".py", ".sh", ".yaml", ".yml"}
    docs: list[dict[str, Any]] = []
    for item in sorted(story_dir.iterdir(), key=lambda p: (0 if p.suffix.lower() == ".md" else 1, p.name)):
        if item.is_file() and not item.name.startswith(".") and item.suffix.lower() in doc_exts:
            docs.append(_file_entry(story_dir, item))
    return docs


def _read_optional_json(path: Path) -> Optional[dict[str, Any]]:
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _build_story_list_item(entry: StoryEntry, *, sync_db: bool = False) -> Optional[dict[str, Any]]:
    try:
        sb, story_dir = load_storyboard(entry.storyboard_path)
        renders_dir = story_dir / "renders"
        rendered_count = sum(1 for s in sb.shots if (renders_dir / f"{s.id}.mp4").is_file())
        previs_dir = story_dir / "previs"
        previs_count = (
            len([p for p in previs_dir.glob("*_shaded.mp4") if p.is_file()])
            if previs_dir.is_dir()
            else 0
        )
        final_dir = story_dir / "final"
        final_count = (
            len([p for p in final_dir.glob("*.mp4") if p.is_file()])
            if final_dir.is_dir()
            else 0
        )
        progress = read_render_progress(story_dir, story_key=entry.key)
        render_status = str(progress.get("status") or "idle") if isinstance(progress, dict) else "idle"
        sb_mtime = datetime.fromtimestamp(entry.storyboard_path.stat().st_mtime, tz=timezone.utc).isoformat()
        cover_rel = _pick_cover_media_rel(story_dir)
    except Exception:
        return None

    if sync_db:
        upsert_story_summary(
            entry.key,
            story_id=sb.story_id,
            title=sb.title,
            storyboard_rel=entry.storyboard_file,
            aspect=sb.aspect,
            backend=sb.backend,
            shot_count=len(sb.shots),
            rendered_count=rendered_count,
            updated_at=sb_mtime,
        )

    return {
        "key": entry.key,
        "story_id": sb.story_id,
        "dir_name": entry.dir_name,
        "storyboard_file": entry.storyboard_file,
        "storyboard_path": str(entry.storyboard_path),
        "title": sb.title,
        "aspect": sb.aspect,
        "fps": sb.fps,
        "backend": sb.backend,
        "shot_count": len(sb.shots),
        "rendered_count": rendered_count,
        "previs_count": previs_count,
        "final_count": final_count,
        "render_status": render_status,
        "cover_media_rel": cover_rel,
        "updated_at": sb_mtime,
    }


def build_ui_state(storyboard_path: Path, *, story_key: Optional[str] = None) -> dict[str, Any]:
    """Assemble full JSON payload consumed by the CineForge Web Studio frontend."""
    resolved_sb = storyboard_path.resolve()
    sb, story_dir = load_storyboard(resolved_sb)
    key = story_key or derive_story_key(story_dir, resolved_sb)

    takes_map = list_shot_takes(story_dir, sb.story_id)
    lint_rep = lint_storyboard(resolved_sb)
    val_errors, val_warnings = sb.validate_assets(story_dir, allow_unbuilt_previs=True)
    est = estimate_storyboard_cost(sb)

    decisions = load_review_decisions(story_dir)
    if not decisions:
        db_decisions = load_review_decisions_from_db(key)
        if db_decisions:
            decisions = {
                sid: {"status": str(v.get("status") or ""), "note": str(v.get("note") or "")}
                for sid, v in db_decisions.items()
            }

    review_report = _read_optional_json(story_dir / "review" / "review_report.json")
    review_by_shot: dict[str, dict[str, Any]] = {}
    if isinstance(review_report, dict):
        for item in review_report.get("shots", []) or []:
            if isinstance(item, dict) and item.get("shot_id"):
                review_by_shot[str(item["shot_id"])] = item

    render_manifest = _read_optional_json(story_dir / "final" / "render_manifest.json")
    render_progress = read_render_progress(story_dir, story_key=key)

    lint_by_shot: dict[str, list[dict[str, Any]]] = {}
    lint_findings_all: list[dict[str, Any]] = []
    for finding in lint_rep.findings:
        dumped = finding.model_dump(mode="json")
        lint_findings_all.append(dumped)
        if finding.shot_id:
            lint_by_shot.setdefault(finding.shot_id, []).append(dumped)

    build_dir = story_dir / ".build"
    shots_out: list[dict[str, Any]] = []
    for shot in sb.shots:
        render_rel = f"renders/{shot.id}.mp4"
        render_path = story_dir / render_rel
        rendered = render_path.is_file()
        probe = _probe_media_cached(render_path) if rendered else None
        st = takes_map.get(shot.id)

        eff_prompt_file = build_dir / f"{shot.id}_effective_prompt.txt"
        if eff_prompt_file.is_file():
            effective_prompt = eff_prompt_file.read_text(encoding="utf-8", errors="replace").strip()
        else:
            effective_prompt = format_effective_prompt(shot, fps=sb.fps)

        comfy_prompt_rel = f".build/{shot.id}_prompt.json" if (build_dir / f"{shot.id}_prompt.json").is_file() else None
        volc_request_rel = (
            f".build/{shot.id}_volc_request.json" if (build_dir / f"{shot.id}_volc_request.json").is_file() else None
        )
        previs_shaded_rel, previs_depth_rel, previs_contact_rel = _resolve_shot_previs_rels(story_dir, shot)
        review_contact_rel = (
            f"review/{shot.id}_contact.png" if (story_dir / "review" / f"{shot.id}_contact.png").is_file() else None
        )

        shots_out.append(
            {
                "id": shot.id,
                "mode": shot.mode,
                "duration_sec": shot.duration_sec,
                "aligned_frames": align_frame_count(shot.duration_sec, fps=sb.fps),
                "effective_duration_sec": round(effective_duration_sec(shot.duration_sec, fps=sb.fps), 3),
                "effective_backend": sb.effective_shot_backend(shot),
                "prompt": shot.prompt,
                "effective_prompt": effective_prompt,
                "has_built_prompt": bool(comfy_prompt_rel or volc_request_rel),
                "comfy_prompt_rel": comfy_prompt_rel,
                "volc_request_rel": volc_request_rel,
                "continuity_note": shot.continuity_note,
                "rendered": rendered,
                "render_rel": render_rel,
                "probe": probe,
                "active_take": st.active_take if st else None,
                "takes": [rec.model_dump(mode="json") for rec in st.takes] if st else [],
                "lint": lint_by_shot.get(shot.id, []),
                "first_frame": shot.first_frame,
                "last_frame": shot.last_frame,
                "chain_from_previous": shot.chain_from_previous,
                "ref_images": shot.ref_images,
                "ref_image_size": shot.ref_image_size,
                "ref_videos": shot.ref_videos,
                "use_ref_video_audio": shot.use_ref_video_audio,
                "dialogue_audio": shot.dialogue_audio,
                "dialogue_audio_mode": shot.dialogue_audio_mode,
                "guides": [g.model_dump(mode="json") for g in shot.guides],
                "blender_script": shot.blender_script,
                "blender_depth_near": shot.blender_depth_near,
                "blender_depth_far": shot.blender_depth_far,
                "control_video": shot.control_video,
                "control_strength": shot.control_strength,
                "control_start_percent": shot.control_start_percent,
                "control_end_percent": shot.control_end_percent,
                "previs_shaded_rel": previs_shaded_rel,
                "previs_depth_rel": previs_depth_rel,
                "previs_contact_rel": previs_contact_rel,
                "review_contact_rel": review_contact_rel,
                "review_metrics": review_by_shot.get(shot.id),
                "seed": shot.seed,
                "steps": shot.steps,
                "turbo": shot.turbo,
                "characters": shot.characters,
                "location": shot.location,
            }
        )

    review_dir = story_dir / "review"
    seams = (
        sorted(f"review/{p.name}" for p in review_dir.glob("seam_*.png"))
        if review_dir.is_dir()
        else []
    )
    edit_plan_path = story_dir / "edit_plan.json"
    edit_plan_text = edit_plan_path.read_text(encoding="utf-8") if edit_plan_path.is_file() else None
    w, h = sb.resolved_dimensions()
    log_files, _ = read_story_logs(story_dir, max_lines=1)

    return {
        "key": key,
        "story_id": sb.story_id,
        "dir_name": story_dir.name,
        "storyboard_file": resolved_sb.name,
        "storyboard_path": str(resolved_sb),
        "title": sb.title,
        "aspect": sb.aspect,
        "dimensions": [w, h],
        "fps": sb.fps,
        "quant": sb.quant,
        "turbo": sb.turbo,
        "backend": sb.backend,
        "volc_model": sb.volc_model,
        "volc_resolution": sb.volc_resolution,
        "cast": [c.model_dump(mode="json") for c in sb.cast],
        "locations": [loc.model_dump(mode="json") for loc in sb.locations],
        "assets": _collect_story_assets(story_dir),
        "keyframes": _scan_dir_files(story_dir, story_dir / "keyframes", exts=_IMAGE_EXTS),
        "previs": _scan_dir_files(story_dir, story_dir / "previs", exts=_VIDEO_EXTS | _IMAGE_EXTS),
        "blender_scripts": _scan_dir_files(story_dir, story_dir / "blender", exts={".py"}),
        "finals": _scan_dir_files(
            story_dir,
            story_dir / "final",
            exts=_VIDEO_EXTS,
            include_probe=True,
            sort_by_mtime_desc=True,
        ),
        "documents": _collect_story_documents(story_dir),
        "logs": log_files,
        "shots": shots_out,
        "seams": seams,
        "lint": {
            "error_count": lint_rep.error_count,
            "warning_count": lint_rep.warning_count,
            "info_count": lint_rep.info_count,
        },
        "lint_findings": lint_findings_all,
        "validation": {
            "errors": val_errors,
            "warnings": val_warnings,
        },
        "estimate": est,
        "decisions": decisions,
        "reshoot_command": build_reshoot_command(resolved_sb, decisions),
        "edit_plan_text": edit_plan_text,
        "review_report": review_report,
        "render_manifest": render_manifest,
        "render_progress": render_progress,
    }


def _default_web_dist_dir() -> Path:
    return Path(__file__).resolve().parent.parent.parent / "web" / "dist"


def create_review_server(
    storyboard_path: Optional[Path] = None,
    *,
    stories_root: Optional[Path] = None,
    web_dist_dir: Optional[Path] = None,
    host: str = "127.0.0.1",
    port: int = 8765,
) -> ThreadingHTTPServer:
    """Create a configured _StudioHTTPServer bound to host:port."""
    load_dotenv_if_present()
    dist_dir = (web_dist_dir or _default_web_dist_dir()).resolve()

    runtime_lock = threading.Lock()
    runtime_cache: dict[str, Any] = {"ts": 0.0, "data": None}

    jobs_lock = threading.Lock()
    local_jobs: dict[str, dict[str, Any]] = {}

    def _get_stories_index() -> tuple[dict[str, StoryEntry], Optional[str], Optional[Path]]:
        return discover_stories(storyboard_path=storyboard_path, stories_root=stories_root)

    def _resolve_story(requested_key: Optional[str]) -> Optional[StoryEntry]:
        entries, default_key, _ = _get_stories_index()
        if requested_key:
            return entries.get(requested_key)
        if default_key:
            return entries.get(default_key)
        return None

    def _get_runtime_status(refresh: bool = False) -> dict[str, Any]:
        now = time.monotonic()
        with runtime_lock:
            if not refresh and runtime_cache["data"] is not None and (now - runtime_cache["ts"]) < _RUNTIME_CACHE_TTL_SEC:
                return runtime_cache["data"]
        data = _collect_runtime_status(force_db_check=refresh)
        with runtime_lock:
            runtime_cache["data"] = data
            runtime_cache["ts"] = time.monotonic()
        return data

    def _get_active_local_job(story_key: str) -> Optional[dict[str, Any]]:
        with jobs_lock:
            job = local_jobs.get(story_key)
            return dict(job) if job else None

    def _start_local_job(
        entry: StoryEntry,
        action: str,
        fn: Any,
    ) -> tuple[bool, dict[str, Any]]:
        with jobs_lock:
            existing = local_jobs.get(entry.key)
            if existing and existing.get("status") == "running":
                return False, dict(existing)
            job_state: dict[str, Any] = {
                "job_id": f"job_{uuid.uuid4().hex[:10]}",
                "action": action,
                "status": "running",
                "started_at": _now_iso(),
                "finished_at": None,
                "message": f"Running local {action}...",
                "error": None,
            }
            local_jobs[entry.key] = job_state

        def _runner() -> None:
            try:
                result = fn()
                with jobs_lock:
                    local_jobs[entry.key].update(
                        {
                            "status": "completed",
                            "finished_at": _now_iso(),
                            "message": f"Local {action} completed.",
                            "error": None,
                            "result": result,
                        }
                    )
            except Exception as exc:
                with jobs_lock:
                    local_jobs[entry.key].update(
                        {
                            "status": "failed",
                            "finished_at": _now_iso(),
                            "message": f"Local {action} failed: {exc}",
                            "error": str(exc),
                        }
                    )

        threading.Thread(target=_runner, daemon=True).start()
        return True, dict(job_state)

    def _build_progress_payload(entry: StoryEntry, selected_log_name: Optional[str] = None) -> dict[str, Any]:
        log_files, selected_log = read_story_logs(entry.story_dir, selected_name=selected_log_name, max_lines=250)
        return {
            "story_key": entry.key,
            "render_progress": read_render_progress(entry.story_dir, story_key=entry.key),
            "recent_runs": list_recent_runs(story_key=entry.key, limit=10),
            "active_local_job": _get_active_local_job(entry.key),
            "log_files": log_files,
            "selected_log": selected_log,
        }

    class _Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:
            return  # keep console clean

        def _send_cors_headers(self) -> None:
            origin = self.headers.get("Origin", "").strip()
            if origin and _LOCAL_CORS_ORIGIN_RE.match(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")

        def _send_json(self, code: int, payload: Any) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            try:
                self.send_response(code)
                self._send_cors_headers()
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                self.close_connection = True

        def _send_bytes(self, code: int, content_type: str, data: bytes) -> None:
            try:
                self.send_response(code)
                self._send_cors_headers()
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                self.close_connection = True

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length <= 0:
                return {}
            body = self.rfile.read(length)
            if not body.strip():
                return {}
            parsed = json.loads(body.decode("utf-8"))
            if not isinstance(parsed, dict):
                raise ValueError("JSON body must be an object.")
            return parsed

        def _serve_media(self, story_dir: Path, raw_rel: str) -> None:
            self.close_connection = True
            file_path, status = _resolve_safe_story_path(story_dir, raw_rel)
            if status == HTTPStatus.FORBIDDEN:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Path traversal blocked"})
                return
            if file_path is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Media not found"})
                return

            file_size = file_path.stat().st_size
            ctype = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
            range_hdr = self.headers.get("Range")
            try:
                if range_hdr:
                    match = _RANGE_RE.match(range_hdr.strip())
                    if match:
                        start_s, end_s = match.group(1), match.group(2)
                        if start_s == "" and end_s != "":
                            suffix_len = int(end_s)
                            start = max(0, file_size - suffix_len)
                            end = file_size - 1
                        else:
                            start = int(start_s) if start_s else 0
                            end = int(end_s) if end_s else file_size - 1
                        end = min(end, file_size - 1)
                        if start > end or start >= file_size:
                            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                            self._send_cors_headers()
                            self.send_header("Connection", "close")
                            self.send_header("Content-Range", f"bytes */{file_size}")
                            self.send_header("Content-Length", "0")
                            self.end_headers()
                            return
                        chunk_len = end - start + 1
                        self.send_response(HTTPStatus.PARTIAL_CONTENT)
                        self._send_cors_headers()
                        self.send_header("Connection", "close")
                        self.send_header("Content-Type", ctype)
                        self.send_header("Accept-Ranges", "bytes")
                        self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                        self.send_header("Content-Length", str(chunk_len))
                        self.end_headers()
                        with file_path.open("rb") as f:
                            f.seek(start)
                            remaining = chunk_len
                            while remaining > 0:
                                buf = f.read(min(_MEDIA_STREAM_CHUNK_BYTES, remaining))
                                if not buf:
                                    break
                                self.wfile.write(buf)
                                remaining -= len(buf)
                        return

                self.send_response(HTTPStatus.OK)
                self._send_cors_headers()
                self.send_header("Connection", "close")
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Length", str(file_size))
                self.end_headers()
                with file_path.open("rb") as f:
                    while True:
                        buf = f.read(_MEDIA_STREAM_CHUNK_BYTES)
                        if not buf:
                            break
                        self.wfile.write(buf)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                return

        def _serve_text_file(self, entry: StoryEntry, raw_rel: str) -> None:
            file_path, status = _resolve_safe_story_path(entry.story_dir, raw_rel)
            if status == HTTPStatus.FORBIDDEN:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Path traversal blocked"})
                return
            if file_path is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "File not found"})
                return

            if file_path.suffix.lower() in _BINARY_EXTS:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Binary file preview is not supported"})
                return

            size_bytes = file_path.stat().st_size
            with file_path.open("rb") as fh:
                sample = fh.read(MAX_FILE_PREVIEW_BYTES + 1)
            if b"\x00" in sample[:8192]:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Binary file preview is not supported"})
                return

            truncated = len(sample) > MAX_FILE_PREVIEW_BYTES
            raw_text_bytes = sample[:MAX_FILE_PREVIEW_BYTES]
            content = raw_text_bytes.decode("utf-8", errors="replace")
            rel_posix = file_path.relative_to(entry.story_dir.resolve()).as_posix()
            self._send_json(
                HTTPStatus.OK,
                {
                    "path": rel_posix,
                    "content": content,
                    "size_bytes": size_bytes,
                    "truncated": truncated,
                    "kind": _TEXT_KIND_BY_EXT.get(file_path.suffix.lower(), "text"),
                },
            )

        def _serve_sse_progress(self, entry: StoryEntry, selected_log_name: Optional[str]) -> None:
            self.close_connection = True
            self.send_response(HTTPStatus.OK)
            self._send_cors_headers()
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()

            shutdown_ev: threading.Event = getattr(self.server, "shutdown_event", threading.Event())
            last_serialized: Optional[str] = None
            last_sent = time.monotonic()

            try:
                while not shutdown_ev.is_set():
                    payload = _build_progress_payload(entry, selected_log_name)
                    serialized = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
                    now = time.monotonic()
                    if serialized != last_serialized:
                        chunk = f"event: progress\ndata: {serialized}\n\n".encode("utf-8")
                        self.wfile.write(chunk)
                        self.wfile.flush()
                        last_serialized = serialized
                        last_sent = now
                    elif now - last_sent >= 15.0:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
                        last_sent = now
                    if shutdown_ev.wait(timeout=1.0):
                        break
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                return

        def _serve_spa_or_fallback(self, url_path: str) -> None:
            dist_index = dist_dir / "index.html"
            if dist_index.is_file():
                rel = urllib.parse.unquote(url_path).lstrip("/")
                if rel and ".." not in Path(rel).parts:
                    static_candidate = (dist_dir / rel).resolve()
                    if static_candidate.is_relative_to(dist_dir) and static_candidate.is_file():
                        ctype = mimetypes.guess_type(str(static_candidate))[0] or "application/octet-stream"
                        self._send_bytes(HTTPStatus.OK, ctype, static_candidate.read_bytes())
                        return
                # Serve SPA index.html for root and client-side routes
                self._send_bytes(HTTPStatus.OK, "text/html; charset=utf-8", dist_index.read_bytes())
                return

            if url_path in ("/", "/index.html"):
                self._send_bytes(HTTPStatus.OK, "text/html; charset=utf-8", _INDEX_HTML.encode("utf-8"))
                return
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

        def do_OPTIONS(self) -> None:
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)

            if path == "/api/stories":
                entries, default_key, eff_root = _get_stories_index()
                db_connected = bool(get_db_status().get("connected"))
                stories_list: list[dict[str, Any]] = []
                for entry in entries.values():
                    item = _build_story_list_item(entry, sync_db=db_connected)
                    if item is not None:
                        stories_list.append(item)
                valid_keys = {item["key"] for item in stories_list}
                effective_default_key = (
                    default_key if default_key in valid_keys else (stories_list[0]["key"] if stories_list else None)
                )
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "default_key": effective_default_key,
                        "stories_root": str(eff_root) if eff_root else None,
                        "db_connected": db_connected,
                        "stories": stories_list,
                    },
                )
                return

            if path == "/api/runtime/status":
                refresh = (qs.get("refresh", ["0"])[0] or "").lower() in ("1", "true", "yes")
                self._send_json(HTTPStatus.OK, _get_runtime_status(refresh=refresh))
                return

            if path == "/api/state":
                story_param = qs.get("story", [None])[0]
                entry = _resolve_story(story_param)
                if entry is None:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Story not found"})
                    return
                self._send_json(HTTPStatus.OK, build_ui_state(entry.storyboard_path, story_key=entry.key))
                return

            if path.startswith("/api/stories/"):
                rest = path[len("/api/stories/") :]
                slash_idx = rest.find("/")
                if slash_idx == -1:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
                    return
                story_key = urllib.parse.unquote(rest[:slash_idx])
                subpath = rest[slash_idx + 1 :]
                entry = _resolve_story(story_key)
                if entry is None:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Story '{story_key}' not found"})
                    return

                if subpath == "state":
                    self._send_json(HTTPStatus.OK, build_ui_state(entry.storyboard_path, story_key=entry.key))
                    return
                if subpath.startswith("media/"):
                    self._serve_media(entry.story_dir, subpath[len("media/") :])
                    return
                if subpath == "file":
                    rel_param = qs.get("path", [""])[0]
                    self._serve_text_file(entry, rel_param)
                    return
                if subpath == "progress":
                    log_param = qs.get("log", [None])[0]
                    self._send_json(HTTPStatus.OK, _build_progress_payload(entry, log_param))
                    return
                if subpath == "progress/stream":
                    log_param = qs.get("log", [None])[0]
                    self._serve_sse_progress(entry, log_param)
                    return
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
                return

            if path.startswith("/media/"):
                entry = _resolve_story(None)
                if entry is None:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Story not found"})
                    return
                self._serve_media(entry.story_dir, path[len("/media/") :])
                return

            if path.startswith("/api/"):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
                return

            self._serve_spa_or_fallback(path)

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            try:
                if path == "/api/pick":
                    body = self._read_json()
                    entry = _resolve_story(body.get("story"))
                    if entry is None:
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Story not found"})
                        return
                    sb, _ = load_storyboard(entry.storyboard_path)
                    sid = str(body["shot_id"])
                    tid = str(body["take_id"])
                    pick_shot_take(entry.story_dir, sb.story_id, sid, tid)
                    cur_dec = load_review_decisions(entry.story_dir).get(sid) or {}
                    upsert_review_decision(
                        entry.key,
                        sid,
                        str(cur_dec.get("status") or ""),
                        str(cur_dec.get("note") or ""),
                        active_take=tid,
                    )
                    self._send_json(HTTPStatus.OK, build_ui_state(entry.storyboard_path, story_key=entry.key))
                    return

                if path == "/api/decision":
                    body = self._read_json()
                    entry = _resolve_story(body.get("story"))
                    if entry is None:
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Story not found"})
                        return
                    sid = str(body.get("shot_id") or "").strip()
                    status = str(body.get("status") or "").strip()
                    note = str(body.get("note") or "")
                    if not sid or status not in VALID_DECISION_STATUSES:
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid shot_id or status"})
                        return
                    decisions = load_review_decisions(entry.story_dir)
                    if status or note:
                        decisions[sid] = {"status": status, "note": note}
                    else:
                        decisions.pop(sid, None)
                    save_review_decisions(entry.story_dir, decisions)
                    upsert_review_decision(entry.key, sid, status, note)
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "decisions": decisions,
                            "reshoot_command": build_reshoot_command(entry.storyboard_path, decisions),
                        },
                    )
                    return

                if path == "/api/edit-plan":
                    body = self._read_json()
                    entry = _resolve_story(body.get("story"))
                    if entry is None:
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Story not found"})
                        return
                    content = str(body.get("content") or "")
                    EditPlan.model_validate(json.loads(content))
                    (entry.story_dir / "edit_plan.json").write_text(content.rstrip() + "\n", encoding="utf-8")
                    self._send_json(HTTPStatus.OK, {"ok": True, "path": "edit_plan.json"})
                    return

                if path == "/api/run-post":
                    body = self._read_json()
                    entry = _resolve_story(body.get("story"))
                    if entry is None:
                        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Story not found"})
                        return
                    plan_path = entry.story_dir / "edit_plan.json"
                    if not plan_path.is_file():
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "edit_plan.json not found"})
                        return
                    result = execute_edit_plan(plan_path)
                    self._send_json(HTTPStatus.OK, result)
                    return

                if path.startswith("/api/stories/"):
                    rest = path[len("/api/stories/") :]
                    parts = rest.split("/")
                    if len(parts) == 3 and parts[1] == "actions":
                        story_key = urllib.parse.unquote(parts[0])
                        action = parts[2]
                        entry = _resolve_story(story_key)
                        if entry is None:
                            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Story '{story_key}' not found"})
                            return
                        body = self._read_json()

                        if action == "init-edit-plan":
                            out_path = entry.story_dir / "edit_plan.json"
                            build_edit_plan_template(entry.storyboard_path, out_path)
                            self._send_json(
                                HTTPStatus.OK,
                                {
                                    "ok": True,
                                    "path": "edit_plan.json",
                                    "edit_plan_text": out_path.read_text(encoding="utf-8"),
                                },
                            )
                            return

                        if action == "dry-run":
                            started, job = _start_local_job(
                                entry,
                                "dry-run",
                                lambda: {"build_dir": str(dry_run_storyboard(entry.storyboard_path))},
                            )
                            code = HTTPStatus.ACCEPTED if started else HTTPStatus.CONFLICT
                            self._send_json(code, {"ok": started, "job": job})
                            return

                        if action == "previs":
                            raw_shots = body.get("shots")
                            shot_filter = (
                                {str(s).strip() for s in raw_shots if str(s).strip()}
                                if isinstance(raw_shots, list) and raw_shots
                                else None
                            )
                            started, job = _start_local_job(
                                entry,
                                "previs",
                                lambda: {
                                    "count": len(
                                        build_story_previs(
                                            entry.storyboard_path,
                                            shot_filter=shot_filter,
                                            force=True,
                                        )
                                    )
                                },
                            )
                            code = HTTPStatus.ACCEPTED if started else HTTPStatus.CONFLICT
                            self._send_json(code, {"ok": started, "job": job})
                            return

                        if action == "inspect":
                            started, job = _start_local_job(
                                entry,
                                "inspect",
                                lambda: {
                                    "flagged_count": inspect_storyboard_renders(entry.storyboard_path).get(
                                        "flagged_count", 0
                                    )
                                },
                            )
                            code = HTTPStatus.ACCEPTED if started else HTTPStatus.CONFLICT
                            self._send_json(code, {"ok": started, "job": job})
                            return

            except Exception as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    return _StudioHTTPServer((host, port), _Handler)


def serve_review_ui(
    storyboard_path: Optional[Path] = None,
    *,
    stories_root: Optional[Path] = None,
    web_dist_dir: Optional[Path] = None,
    host: str = "127.0.0.1",
    port: int = 8765,
    open_browser: bool = True,
) -> None:
    """Run the CineForge Web Studio HTTP server until Ctrl-C."""
    try:
        server = create_review_server(
            storyboard_path,
            stories_root=stories_root,
            web_dist_dir=web_dist_dir,
            host=host,
            port=port,
        )
    except OSError as exc:
        if exc.errno == errno.EADDRINUSE or getattr(exc, "winerror", None) == 10048:
            suggested_port = port + 1 if port > 0 else 8766
            raise RuntimeError(
                f"Port {port} on {host} is already in use. "
                f"Stop the existing server or restart with `--port {suggested_port}` "
                f"(e.g. `uv run cineforge ui --port {suggested_port}`)."
            ) from exc
        raise
    actual_host, actual_port = server.server_address[:2]
    url = f"http://{actual_host}:{actual_port}/"
    print(f"CineForge Review Studio running at {url} (Ctrl-C to stop)", flush=True)
    if open_browser:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
