"""Atomic render progress tracking (.build/render_status.json + optional DB dual-write) and log scanning."""

from __future__ import annotations

import json
import os
import tempfile
import uuid
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from h3studio.db import (
    append_render_event,
    get_latest_render_run,
    upsert_render_run,
    upsert_render_shot_state,
)

MAX_RECENT_EVENTS = 120
_SHOT_PHASE_WEIGHT = {
    "pending": 0.0,
    "uploading": 0.12,
    "rendering": 0.5,
    "downloading": 0.9,
    "done": 1.0,
    "skipped": 1.0,
    "failed": 0.0,
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def derive_story_key(story_dir: Path, storyboard_path: Optional[Path] = None) -> str:
    """Derive canonical story key (<dir> for storyboard.json, <dir>--<stem> for variants)."""
    if storyboard_path is not None and storyboard_path.name != "storyboard.json":
        return f"{story_dir.name}--{storyboard_path.stem}"
    return story_dir.name


class RenderProgressTracker:
    """Tracks render progress atomically to .build/render_status.json and optionally PostgreSQL."""

    def __init__(
        self,
        story_dir: Path,
        story_id: str,
        *,
        story_key: Optional[str] = None,
        storyboard_path: Optional[Path] = None,
        backend: str = "colab_h3",
        gpu_requested: Optional[str] = None,
        shot_ids: Optional[list[str]] = None,
        run_id: Optional[str] = None,
    ) -> None:
        self.story_dir = story_dir.resolve()
        self.status_path = self.story_dir / ".build" / "render_status.json"
        self.run_id = run_id or f"run_{uuid.uuid4().hex[:12]}"
        self.story_key = story_key or derive_story_key(self.story_dir, storyboard_path)
        now = _now_iso()

        shots_map: dict[str, dict[str, Any]] = {}
        for sid in shot_ids or []:
            shots_map[sid] = {
                "status": "pending",
                "backend": backend,
                "phase": "pending",
                "elapsed_sec": 0.0,
                "take_id": None,
                "prompt_id": None,
                "message": "",
                "started_at": None,
                "finished_at": None,
            }

        self._state: dict[str, Any] = {
            "run_id": self.run_id,
            "story_key": self.story_key,
            "story_id": story_id,
            "storyboard_path": str(storyboard_path.resolve()) if storyboard_path else None,
            "status": "running",
            "phase": "initializing",
            "backend": backend,
            "gpu_requested": gpu_requested,
            "gpu_name": None,
            "vram_gb": None,
            "effective_quant": None,
            "started_at": now,
            "updated_at": now,
            "finished_at": None,
            "current_shot_id": None,
            "completed_shots": 0,
            "total_shots": len(shots_map),
            "percent": 0.0,
            "message": "Initializing render pipeline",
            "error": None,
            "shots": shots_map,
            "recent_events": [],
        }
        self._append_event_locked("info", f"Started render run ({len(shots_map)} shot(s))", shot_id=None, ts=now)
        self._flush(persist_all_shots=True)

    def _recompute_progress(self) -> None:
        shots: dict[str, dict[str, Any]] = self._state["shots"]
        total = len(shots)
        self._state["total_shots"] = total
        completed = sum(1 for item in shots.values() if item.get("status") in ("done", "skipped"))
        self._state["completed_shots"] = completed

        status = self._state.get("status")
        phase = self._state.get("phase")
        if status == "completed":
            self._state["percent"] = 100.0
            return
        if phase == "stitching":
            self._state["percent"] = max(float(self._state.get("percent") or 0.0), 96.0)
            return
        if phase == "inspecting":
            self._state["percent"] = max(float(self._state.get("percent") or 0.0), 98.0)
            return
        if total <= 0:
            return

        weighted = sum(_SHOT_PHASE_WEIGHT.get(str(item.get("status") or ""), 0.0) for item in shots.values())
        self._state["percent"] = round(min(95.0, (weighted / float(total)) * 95.0), 1)

    def _append_event_locked(
        self,
        level: str,
        message: str,
        *,
        shot_id: Optional[str] = None,
        ts: Optional[str] = None,
    ) -> None:
        if not message:
            return
        stamp = ts or _now_iso()
        events: list[dict[str, Any]] = self._state["recent_events"]
        events.append(
            {
                "ts": stamp,
                "level": level,
                "shot_id": shot_id,
                "message": message,
            }
        )
        if len(events) > MAX_RECENT_EVENTS:
            del events[: len(events) - MAX_RECENT_EVENTS]
        append_render_event(self.run_id, level, message, shot_id=shot_id, created_at=stamp)

    def _write_atomic(self) -> None:
        self.status_path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(self._state, indent=2, ensure_ascii=False) + "\n"
        fd, tmp_name = tempfile.mkstemp(
            prefix=".render_status_",
            suffix=".tmp",
            dir=str(self.status_path.parent),
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
            os.replace(tmp_name, self.status_path)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def _flush(
        self,
        *,
        changed_shot_id: Optional[str] = None,
        persist_all_shots: bool = False,
    ) -> None:
        self._recompute_progress()
        self._state["updated_at"] = _now_iso()
        self._write_atomic()
        upsert_render_run(self._state)
        if persist_all_shots:
            for sid, sdata in self._state["shots"].items():
                upsert_render_shot_state(self.run_id, sid, sdata)
        elif changed_shot_id and changed_shot_id in self._state["shots"]:
            upsert_render_shot_state(self.run_id, changed_shot_id, self._state["shots"][changed_shot_id])

    def set_phase(
        self,
        phase: str,
        message: str = "",
        *,
        gpu_name: Optional[str] = None,
        vram_gb: Optional[float] = None,
        effective_quant: Optional[str] = None,
        status: Optional[str] = None,
        level: str = "info",
    ) -> None:
        """Transition top-level render phase and optionally record GPU metadata."""
        self._state["phase"] = phase
        if status is not None:
            self._state["status"] = status
        if message:
            self._state["message"] = message
        if gpu_name is not None:
            self._state["gpu_name"] = gpu_name
        if vram_gb is not None:
            self._state["vram_gb"] = float(vram_gb)
        if effective_quant is not None:
            self._state["effective_quant"] = effective_quant
        if message:
            self._append_event_locked(level, message, shot_id=self._state.get("current_shot_id"))
        self._flush()

    def update_shot(
        self,
        shot_id: str,
        status: str,
        *,
        backend: Optional[str] = None,
        phase: Optional[str] = None,
        elapsed_sec: Optional[float] = None,
        prompt_id: Optional[str] = None,
        take_id: Optional[str] = None,
        message: Optional[str] = None,
        level: str = "info",
        log_event: bool = True,
    ) -> None:
        """Update per-shot render state and flush atomically."""
        now = _now_iso()
        shot_entry = self._state["shots"].setdefault(
            shot_id,
            {
                "status": "pending",
                "backend": backend or self._state.get("backend"),
                "phase": "pending",
                "elapsed_sec": 0.0,
                "take_id": None,
                "prompt_id": None,
                "message": "",
                "started_at": None,
                "finished_at": None,
            },
        )
        shot_entry["status"] = status
        if backend is not None:
            shot_entry["backend"] = backend
        shot_entry["phase"] = phase or status
        if elapsed_sec is not None:
            shot_entry["elapsed_sec"] = round(float(elapsed_sec), 2)
        if prompt_id is not None:
            shot_entry["prompt_id"] = prompt_id
        if take_id is not None:
            shot_entry["take_id"] = take_id
        if message is not None:
            shot_entry["message"] = message

        if status in ("uploading", "rendering", "downloading") and shot_entry.get("started_at") is None:
            shot_entry["started_at"] = now
        if status in ("done", "failed", "skipped"):
            shot_entry["finished_at"] = now

        self._state["current_shot_id"] = shot_id
        if status in ("uploading", "rendering", "downloading"):
            self._state["phase"] = "rendering"
        if message:
            self._state["message"] = f"[{shot_id}] {message}"
            if log_event:
                self._append_event_locked(level, message, shot_id=shot_id, ts=now)
        self._flush(changed_shot_id=shot_id)

    def add_event(self, message: str, *, level: str = "info", shot_id: Optional[str] = None) -> None:
        """Record a lifecycle event without changing phase."""
        self._append_event_locked(level, message, shot_id=shot_id)
        self._flush()

    def complete(self, message: str = "Render complete") -> None:
        """Mark the render run completed."""
        now = _now_iso()
        self._state["status"] = "completed"
        self._state["phase"] = "completed"
        self._state["current_shot_id"] = None
        self._state["finished_at"] = now
        self._state["message"] = message
        self._append_event_locked("info", message, shot_id=None, ts=now)
        self._flush()

    def fail(self, error_message: str, *, shot_id: Optional[str] = None) -> None:
        """Mark the render run (and active shot if any) failed."""
        now = _now_iso()
        target_shot = shot_id or self._state.get("current_shot_id")
        if target_shot and target_shot in self._state["shots"]:
            shot_entry = self._state["shots"][target_shot]
            if shot_entry.get("status") not in ("done", "skipped"):
                shot_entry["status"] = "failed"
                shot_entry["phase"] = "failed"
                shot_entry["message"] = error_message
                shot_entry["finished_at"] = now
        self._state["status"] = "failed"
        self._state["phase"] = "failed"
        self._state["error"] = error_message
        self._state["message"] = error_message
        self._state["finished_at"] = now
        self._append_event_locked("error", error_message, shot_id=target_shot, ts=now)
        self._flush(changed_shot_id=target_shot)

    def snapshot(self) -> dict[str, Any]:
        """Return a shallow JSON-safe snapshot copy of current render state."""
        return json.loads(json.dumps(self._state))


def read_render_progress(story_dir: Path, story_key: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Read .build/render_status.json or fall back to the latest run in PostgreSQL."""
    status_path = story_dir / ".build" / "render_status.json"
    if status_path.is_file():
        try:
            data = json.loads(status_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return get_latest_render_run(story_key or story_dir.name)


def read_story_logs(
    story_dir: Path,
    selected_name: Optional[str] = None,
    max_lines: int = 250,
) -> tuple[list[dict[str, Any]], Optional[dict[str, Any]]]:
    """Scan *.log files in story_dir sorted by mtime desc and tail the selected log."""
    if not story_dir.is_dir():
        return [], None

    log_paths = sorted(
        (p for p in story_dir.glob("*.log") if p.is_file()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    log_files: list[dict[str, Any]] = []
    by_name: dict[str, tuple[Path, dict[str, Any]]] = {}
    for p in log_paths:
        st = p.stat()
        meta = {
            "name": p.name,
            "rel_path": p.name,
            "size_bytes": st.st_size,
            "mtime": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
        }
        log_files.append(meta)
        by_name[p.name] = (p, meta)

    chosen_name: Optional[str] = None
    if selected_name:
        if selected_name in by_name:
            chosen_name = selected_name
    elif log_files:
        chosen_name = log_files[0]["name"]

    if not chosen_name:
        return log_files, None

    target_path, meta = by_name[chosen_name]
    tail_buf: deque[str] = deque(maxlen=max(1, int(max_lines)))
    try:
        with target_path.open("r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                tail_buf.append(line.rstrip("\r\n"))
    except OSError:
        return log_files, None

    selected_log = {
        "name": meta["name"],
        "lines": list(tail_buf),
        "size_bytes": meta["size_bytes"],
        "mtime": meta["mtime"],
    }
    return log_files, selected_log
