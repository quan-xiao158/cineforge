"""Zero-dependency local Web Review Studio for CineForge storyboards."""

from __future__ import annotations

import json
import mimetypes
import re
import threading
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Optional

from h3studio.cost import estimate_storyboard_cost
from h3studio.linter import lint_storyboard
from h3studio.media import probe_media
from h3studio.pipeline import load_storyboard
from h3studio.post import EditPlan, execute_edit_plan
from h3studio.takes import list_shot_takes, pick_shot_take

VALID_DECISION_STATUSES = {"", "keep", "fix_in_post", "reroll", "rewrite"}
_RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")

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


def _safe_story_file(story_dir: Path, rel_path: str) -> Optional[Path]:
    decoded = urllib.parse.unquote(rel_path).lstrip("/")
    if not decoded or ".." in Path(decoded).parts:
        return None
    root = story_dir.resolve()
    candidate = (root / decoded).resolve()
    if not candidate.is_relative_to(root):
        return None
    if not candidate.is_file():
        return None
    return candidate


def build_ui_state(storyboard_path: Path) -> dict[str, Any]:
    """Assemble full JSON payload consumed by the local Review Studio frontend."""
    sb, story_dir = load_storyboard(storyboard_path)
    takes_map = list_shot_takes(story_dir, sb.story_id)
    lint_rep = lint_storyboard(storyboard_path)
    est = estimate_storyboard_cost(sb)
    decisions = load_review_decisions(story_dir)

    lint_by_shot: dict[str, list[dict[str, Any]]] = {}
    for finding in lint_rep.findings:
        if finding.shot_id:
            lint_by_shot.setdefault(finding.shot_id, []).append(finding.model_dump(mode="json"))

    shots_out: list[dict[str, Any]] = []
    for shot in sb.shots:
        render_rel = f"renders/{shot.id}.mp4"
        render_path = story_dir / render_rel
        rendered = render_path.is_file()
        probe = probe_media(render_path) if rendered else None
        st = takes_map.get(shot.id)
        shots_out.append(
            {
                "id": shot.id,
                "mode": shot.mode,
                "duration_sec": shot.duration_sec,
                "prompt": shot.prompt,
                "continuity_note": shot.continuity_note,
                "rendered": rendered,
                "render_rel": render_rel,
                "probe": probe,
                "active_take": st.active_take if st else None,
                "takes": [rec.model_dump(mode="json") for rec in st.takes] if st else [],
                "lint": lint_by_shot.get(shot.id, []),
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

    return {
        "story_id": sb.story_id,
        "title": sb.title,
        "storyboard_path": str(storyboard_path.resolve()),
        "shots": shots_out,
        "seams": seams,
        "lint": {
            "error_count": lint_rep.error_count,
            "warning_count": lint_rep.warning_count,
            "info_count": lint_rep.info_count,
        },
        "estimate": est,
        "decisions": decisions,
        "reshoot_command": build_reshoot_command(storyboard_path.resolve(), decisions),
        "edit_plan_text": edit_plan_text,
    }


def create_review_server(
    storyboard_path: Path,
    *,
    host: str = "127.0.0.1",
    port: int = 8765,
) -> ThreadingHTTPServer:
    """Create a configured ThreadingHTTPServer bound to host:port."""
    resolved_sb = storyboard_path.resolve()
    sb, story_dir = load_storyboard(resolved_sb)
    story_id = sb.story_id

    class _Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return  # keep console clean

        def _send_json(self, code: int, payload: Any) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0") or 0)
            body = self.rfile.read(length) if length > 0 else b"{}"
            return json.loads(body.decode("utf-8"))

        def _serve_media(self, raw_rel: str) -> None:
            # Explicit traversal guard returns 403 before 404
            decoded = urllib.parse.unquote(raw_rel)
            if ".." in Path(decoded).parts or decoded.startswith("/"):
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Path traversal blocked"})
                return
            candidate = (story_dir.resolve() / decoded).resolve()
            if not candidate.is_relative_to(story_dir.resolve()):
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Path traversal blocked"})
                return
            file_path = _safe_story_file(story_dir, raw_rel)
            if file_path is None:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Media not found"})
                return

            file_size = file_path.stat().st_size
            ctype = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
            range_hdr = self.headers.get("Range")
            if range_hdr:
                match = _RANGE_RE.match(range_hdr.strip())
                if match:
                    start_s, end_s = match.group(1), match.group(2)
                    start = int(start_s) if start_s else 0
                    end = int(end_s) if end_s else file_size - 1
                    end = min(end, file_size - 1)
                    if start > end or start >= file_size:
                        self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                        self.send_header("Content-Range", f"bytes */{file_size}")
                        self.end_headers()
                        return
                    chunk_len = end - start + 1
                    self.send_response(HTTPStatus.PARTIAL_CONTENT)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Accept-Ranges", "bytes")
                    self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                    self.send_header("Content-Length", str(chunk_len))
                    self.end_headers()
                    with file_path.open("rb") as f:
                        f.seek(start)
                        self.wfile.write(f.read(chunk_len))
                    return

            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(file_size))
            self.end_headers()
            with file_path.open("rb") as f:
                self.wfile.write(f.read())

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            if path == "/" or path == "/index.html":
                raw = _INDEX_HTML.encode("utf-8")
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
                return
            if path == "/api/state":
                self._send_json(HTTPStatus.OK, build_ui_state(resolved_sb))
                return
            if path.startswith("/media/"):
                self._serve_media(path[len("/media/") :])
                return
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            try:
                if parsed.path == "/api/pick":
                    body = self._read_json()
                    pick_shot_take(story_dir, story_id, str(body["shot_id"]), str(body["take_id"]))
                    self._send_json(HTTPStatus.OK, build_ui_state(resolved_sb))
                    return
                if parsed.path == "/api/decision":
                    body = self._read_json()
                    sid = str(body.get("shot_id") or "").strip()
                    status = str(body.get("status") or "").strip()
                    note = str(body.get("note") or "")
                    if not sid or status not in VALID_DECISION_STATUSES:
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid shot_id or status"})
                        return
                    decisions = load_review_decisions(story_dir)
                    if status or note:
                        decisions[sid] = {"status": status, "note": note}
                    else:
                        decisions.pop(sid, None)
                    save_review_decisions(story_dir, decisions)
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "decisions": decisions,
                            "reshoot_command": build_reshoot_command(resolved_sb, decisions),
                        },
                    )
                    return
                if parsed.path == "/api/edit-plan":
                    body = self._read_json()
                    content = str(body.get("content") or "")
                    EditPlan.model_validate(json.loads(content))
                    (story_dir / "edit_plan.json").write_text(content.rstrip() + "\n", encoding="utf-8")
                    self._send_json(HTTPStatus.OK, {"ok": True})
                    return
                if parsed.path == "/api/run-post":
                    plan_path = story_dir / "edit_plan.json"
                    if not plan_path.is_file():
                        self._send_json(HTTPStatus.BAD_REQUEST, {"error": "edit_plan.json not found"})
                        return
                    result = execute_edit_plan(plan_path)
                    self._send_json(HTTPStatus.OK, result)
                    return
            except Exception as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    return ThreadingHTTPServer((host, port), _Handler)


def serve_review_ui(
    storyboard_path: Path,
    *,
    host: str = "127.0.0.1",
    port: int = 8765,
    open_browser: bool = True,
) -> None:
    """Run the local Review Studio until Ctrl-C."""
    server = create_review_server(storyboard_path, host=host, port=port)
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
