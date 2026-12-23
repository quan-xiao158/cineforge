# CineForge Phase 4 Design Spec: Local Web Review UI & Douyin Video Pipeline

**Date:** 2026-12-23
**Scope:** Stdlib local Web Review Studio (`cineforge ui`), CineForge-to-Douyin video packaging bridge (`cineforge queue-douyin`), hardened Douyin video/image publisher with timeout retries & webhook alerts (`douyin_pipeline/publisher.py`), `.gitignore` hygiene, and `README.md` command reference.

---

## 1. Goals, Non-Goals & Anti-Goals

### Goals
- Provide a zero-dependency local browser review workbench (`cineforge ui`) for watching every shot video with seeking (`206 Partial Content`), checking lint warnings & seam sheets, switching archived takes, recording 4-tier retake decisions (`keep` / `fix_in_post` / `reroll` / `rewrite`), copying the generated `--shots ...` reshoot command, and editing/running `edit_plan.json`.
- Bridge CineForge final deliverables directly into `douyin_pipeline/queue/` (`cineforge queue-douyin`) with auto-selected sharp cover frames and optional title banner.
- Add video upload mode, transient-timeout retries (`--retries`), and failure/login-expiry notifications (macOS + optional Feishu/Lark or generic webhook via `DOUYIN_ALERT_WEBHOOK_URL`) to `douyin_pipeline/publisher.py` without breaking existing single/multi-image publishing.

### Non-Goals
- Heavy JS/Node frontend build toolchains (single-file HTML/CSS/JS served by stdlib `http.server.ThreadingHTTPServer`).
- Multi-user remote hosting (bound to `127.0.0.1` by default).

### Anti-Goals
- Serving files outside `story_dir` via `/media/` (must return `403` for `..`, URL-encoded `%2e%2e`, or absolute path escapes).
- Committing runtime personal artifacts under `douyin_pipeline/` (`logs/`, `published/`, `queue/`, `history.json`, `*.plist`, `weekly_plan.json`).

---

## 2. Module Designs

### 2.1 `src/h3studio/ui_server.py` (`cineforge ui`)
- Persistence: `review/decisions.json` storing `{shot_id: {status, note}}`.
- Endpoints:
  - `GET /`: dark-cinema single-page review UI.
  - `GET /api/state`: returns storyboard shots, probe metadata, takes, lint findings, cost estimate, decisions, generated reshoot command, seam sheet paths, and `edit_plan.json` text.
  - `GET /media/<rel_path>`: strict `is_relative_to(story_dir)` check + HTTP `Range` (`206 Partial Content`) streaming for smooth `<video>` seeking.
  - `POST /api/pick`: switches active take via `pick_shot_take()` and returns updated state.
  - `POST /api/decision`: validates status (`keep`, `fix_in_post`, `reroll`, `rewrite`, `""`), saves `review/decisions.json`, returns `{decisions, reshoot_command}`.
  - `POST /api/edit-plan`: validates JSON against `EditPlan` and persists `edit_plan.json`.
  - `POST /api/run-post`: executes `execute_edit_plan(story_dir / "edit_plan.json")`.

### 2.2 `src/h3studio/publish_bridge.py` (`cineforge queue-douyin`)
- `select_best_cover_frame()`: samples frames across `[10%, 90%]`, scores edge-gradient sharpness with luminance penalty outside `[45, 225]`, and optionally draws a translucent banner + bold Pillow title.
- `find_default_deliverable_mp4()`: locates best master MP4 under `story_dir/final/`.
- `queue_story_for_douyin()`: writes `video.mp4`, `cover.png`, and `meta.json` (`type: "video"`) under `<queue_root>/<YYYYMMDD_HHMMSS>_<story_id>/`.

### 2.3 `douyin_pipeline/publisher.py` Hardening
- Adds `VIDEO_EXTS = {".mp4", ".mov", ".m4v"}` and `video` queue item discovery ahead of image fallback while keeping `folder` and `single` modes intact.
- Adds `_send_alert(title, message)` combining macOS desktop notification with optional `DOUYIN_ALERT_WEBHOOK_URL` (auto-formats Feishu/Lark text payload when URL contains `feishu` or `lark`).
- Wraps `_publish_once()` in a retry loop (`--retries`, default `2`) retrying only transient timeout errors (`code == 4`), never retrying `login_expired` (`code == 2`), and alerting on login expiry or exhausted retries.

---

## 3. Verification Plan

1. Tests in `tests/test_phase4_ui_and_douyin.py` verifying ephemeral HTTP server (`GET /`, `/api/state`, `206` Range media, `403` path traversal, `POST /api/decision`, `POST /api/pick`, `POST /api/edit-plan`), `select_best_cover_frame` + `queue_story_for_douyin`, `douyin_pipeline/publisher.py` queue discovery & Feishu webhook payload, and CLI smoke tests (`queue-douyin`, `ui --help`).
2. Full suite check: `uv run --no-sync pytest -q && uv run --no-sync cineforge --help && .venv/bin/python douyin_pipeline/publisher.py --help`.
