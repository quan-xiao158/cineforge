"""SQLite WAL implementation of CatalogStore (local-first SSOT)."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS ip_packs (
    ip_id           TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    voice_asset_id  TEXT,
    outro_asset_id  TEXT,
    meta_json       TEXT NOT NULL DEFAULT '{}',
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assets (
    asset_id        TEXT PRIMARY KEY,
    kind            TEXT NOT NULL,
    ip_id           TEXT REFERENCES ip_packs(ip_id) ON DELETE SET NULL,
    project_id      TEXT,
    title           TEXT NOT NULL,
    sha256          TEXT NOT NULL,
    ext             TEXT NOT NULL,
    mime_type       TEXT NOT NULL,
    size_bytes      INTEGER NOT NULL DEFAULT 0,
    source_provider TEXT NOT NULL DEFAULT 'local',
    media_meta_json TEXT NOT NULL DEFAULT '{}',
    semantic_json   TEXT NOT NULL DEFAULT '{}',
    sync_tier       TEXT NOT NULL DEFAULT 'hot',
    status          TEXT NOT NULL DEFAULT 'verified',
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assets_sha256 ON assets(sha256);
CREATE INDEX IF NOT EXISTS idx_assets_kind_ip ON assets(kind, ip_id);
CREATE INDEX IF NOT EXISTS idx_assets_project ON assets(project_id);

CREATE TABLE IF NOT EXISTS asset_platform_bindings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id        TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
    sha256          TEXT NOT NULL,
    provider        TEXT NOT NULL,
    remote_kind     TEXT NOT NULL,
    remote_id       TEXT NOT NULL,
    account_scope   TEXT NOT NULL DEFAULT 'default',
    extra_json      TEXT NOT NULL DEFAULT '{}',
    expires_at      TEXT,
    synced_at       TEXT NOT NULL,
    UNIQUE(asset_id, provider, remote_kind, account_scope)
);
CREATE INDEX IF NOT EXISTS idx_bindings_lookup ON asset_platform_bindings(provider, remote_id);

CREATE TABLE IF NOT EXISTS generation_jobs (
    job_id          TEXT PRIMARY KEY,
    project_id      TEXT,
    shot_id         TEXT,
    task_type       TEXT NOT NULL,
    provider        TEXT NOT NULL,
    model_id        TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL,
    request_json    TEXT NOT NULL DEFAULT '{}',
    prompt_hash     TEXT NOT NULL DEFAULT '',
    remote_task_id  TEXT,
    cost_amount     REAL,
    cost_unit       TEXT,
    output_asset_id TEXT REFERENCES assets(asset_id) ON DELETE SET NULL,
    error_message   TEXT,
    started_at      TEXT NOT NULL,
    finished_at     TEXT,
    updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_project_shot ON generation_jobs(project_id, shot_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON generation_jobs(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS asset_lineage (
    child_asset_id  TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
    parent_asset_id TEXT NOT NULL REFERENCES assets(asset_id) ON DELETE CASCADE,
    job_id          TEXT REFERENCES generation_jobs(job_id) ON DELETE SET NULL,
    relation        TEXT NOT NULL,
    PRIMARY KEY (child_asset_id, parent_asset_id, relation)
);
CREATE INDEX IF NOT EXISTS idx_lineage_parent ON asset_lineage(parent_asset_id);

CREATE TABLE IF NOT EXISTS render_runs (
    run_id          TEXT PRIMARY KEY,
    project_id      TEXT NOT NULL,
    job_kind        TEXT NOT NULL DEFAULT 'story_render',
    status          TEXT NOT NULL,
    phase           TEXT NOT NULL DEFAULT '',
    provider        TEXT NOT NULL DEFAULT '',
    gpu_requested   TEXT,
    gpu_name        TEXT,
    vram_gb         REAL,
    effective_quant TEXT,
    current_shot_id TEXT,
    completed_units INTEGER NOT NULL DEFAULT 0,
    total_units     INTEGER NOT NULL DEFAULT 0,
    percent         REAL NOT NULL DEFAULT 0.0,
    message         TEXT NOT NULL DEFAULT '',
    error           TEXT,
    started_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    finished_at     TEXT
);

CREATE TABLE IF NOT EXISTS render_shot_states (
    run_id          TEXT NOT NULL REFERENCES render_runs(run_id) ON DELETE CASCADE,
    shot_id         TEXT NOT NULL,
    status          TEXT NOT NULL,
    provider        TEXT NOT NULL DEFAULT '',
    phase           TEXT NOT NULL DEFAULT '',
    elapsed_sec     REAL NOT NULL DEFAULT 0.0,
    prompt_id       TEXT,
    take_id         TEXT,
    output_asset_id TEXT REFERENCES assets(asset_id) ON DELETE SET NULL,
    message         TEXT NOT NULL DEFAULT '',
    started_at      TEXT,
    finished_at     TEXT,
    updated_at      TEXT NOT NULL,
    PRIMARY KEY (run_id, shot_id)
);

CREATE TABLE IF NOT EXISTS render_events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id          TEXT NOT NULL REFERENCES render_runs(run_id) ON DELETE CASCADE,
    shot_id         TEXT,
    level           TEXT NOT NULL DEFAULT 'info',
    message         TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_run ON render_events(run_id, id DESC);

CREATE TABLE IF NOT EXISTS review_decisions (
    project_id      TEXT NOT NULL,
    shot_id         TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    active_take     TEXT,
    active_asset_id TEXT REFERENCES assets(asset_id) ON DELETE SET NULL,
    updated_at      TEXT NOT NULL,
    PRIMARY KEY (project_id, shot_id)
);
"""

_TABLES = (
    "ip_packs",
    "assets",
    "asset_platform_bindings",
    "generation_jobs",
    "asset_lineage",
    "render_runs",
    "render_shot_states",
    "render_events",
    "review_decisions",
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _dump_json(value: Any, default: str = "{}") -> str:
    if value is None:
        return default
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False)


class SQLiteStore:
    """Thread- and process-safe SQLite WAL catalog implementing all 9 v2 tables."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.executescript(_SCHEMA_SQL)

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=5.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute("PRAGMA busy_timeout = 5000;")
            with conn:
                yield conn
        finally:
            conn.close()

    def upsert_ip_pack(self, pack: dict[str, Any]) -> dict[str, Any]:
        updated_at = pack.get("updated_at") or _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO ip_packs (ip_id, name, description, voice_asset_id, outro_asset_id, meta_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(ip_id) DO UPDATE SET
                    name = excluded.name,
                    description = excluded.description,
                    voice_asset_id = excluded.voice_asset_id,
                    outro_asset_id = excluded.outro_asset_id,
                    meta_json = excluded.meta_json,
                    updated_at = excluded.updated_at
                """,
                (
                    pack["ip_id"],
                    pack["name"],
                    pack.get("description", ""),
                    pack.get("voice_asset_id"),
                    pack.get("outro_asset_id"),
                    _dump_json(pack.get("meta_json")),
                    updated_at,
                ),
            )
            row = conn.execute("SELECT * FROM ip_packs WHERE ip_id = ?", (pack["ip_id"],)).fetchone()
        return dict(row)

    def get_ip_pack(self, ip_id: str) -> Optional[dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM ip_packs WHERE ip_id = ?", (ip_id,)).fetchone()
        return dict(row) if row else None

    def list_ip_packs(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM ip_packs ORDER BY ip_id ASC").fetchall()
        return [dict(r) for r in rows]

    def upsert_asset(self, asset: dict[str, Any]) -> dict[str, Any]:
        now = _utc_now()
        created_at = asset.get("created_at") or now
        updated_at = asset.get("updated_at") or now
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO assets (
                    asset_id, kind, ip_id, project_id, title, sha256, ext, mime_type,
                    size_bytes, source_provider, media_meta_json, semantic_json,
                    sync_tier, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(asset_id) DO UPDATE SET
                    kind = excluded.kind,
                    ip_id = excluded.ip_id,
                    project_id = excluded.project_id,
                    title = excluded.title,
                    sha256 = excluded.sha256,
                    ext = excluded.ext,
                    mime_type = excluded.mime_type,
                    size_bytes = excluded.size_bytes,
                    source_provider = excluded.source_provider,
                    media_meta_json = excluded.media_meta_json,
                    semantic_json = excluded.semantic_json,
                    sync_tier = excluded.sync_tier,
                    status = excluded.status,
                    updated_at = excluded.updated_at
                """,
                (
                    asset["asset_id"],
                    asset["kind"],
                    asset.get("ip_id"),
                    asset.get("project_id"),
                    asset["title"],
                    asset["sha256"].lower(),
                    asset["ext"],
                    asset["mime_type"],
                    int(asset.get("size_bytes", 0)),
                    asset.get("source_provider", "local"),
                    _dump_json(asset.get("media_meta_json")),
                    _dump_json(asset.get("semantic_json")),
                    asset.get("sync_tier", "hot"),
                    asset.get("status", "verified"),
                    created_at,
                    updated_at,
                ),
            )
            row = conn.execute("SELECT * FROM assets WHERE asset_id = ?", (asset["asset_id"],)).fetchone()
        return dict(row)

    def get_asset(self, asset_id: str) -> Optional[dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM assets WHERE asset_id = ?", (asset_id,)).fetchone()
        return dict(row) if row else None

    def find_assets_by_sha256(self, sha256: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM assets WHERE sha256 = ? ORDER BY created_at ASC, asset_id ASC",
                (sha256.lower(),),
            ).fetchall()
        return [dict(r) for r in rows]

    def list_assets(
        self,
        *,
        kind: Optional[str] = None,
        ip_id: Optional[str] = None,
        project_id: Optional[str] = None,
        provider: Optional[str] = None,
        q: Optional[str] = None,
        sync_tier: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if kind is not None:
            clauses.append("kind = ?")
            params.append(kind)
        if ip_id is not None:
            clauses.append("ip_id = ?")
            params.append(ip_id)
        if project_id is not None:
            clauses.append("project_id = ?")
            params.append(project_id)
        if provider is not None:
            clauses.append("source_provider = ?")
            params.append(provider)
        if sync_tier is not None:
            clauses.append("sync_tier = ?")
            params.append(sync_tier)
        if q:
            like = f"%{q}%"
            clauses.append("(asset_id LIKE ? OR title LIKE ? OR semantic_json LIKE ?)")
            params.extend([like, like, like])

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM assets {where} ORDER BY updated_at DESC, asset_id ASC"
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def upsert_binding(self, binding: dict[str, Any]) -> dict[str, Any]:
        account_scope = binding.get("account_scope", "default")
        synced_at = binding.get("synced_at") or _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO asset_platform_bindings (
                    asset_id, sha256, provider, remote_kind, remote_id,
                    account_scope, extra_json, expires_at, synced_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(asset_id, provider, remote_kind, account_scope) DO UPDATE SET
                    sha256 = excluded.sha256,
                    remote_id = excluded.remote_id,
                    extra_json = excluded.extra_json,
                    expires_at = excluded.expires_at,
                    synced_at = excluded.synced_at
                """,
                (
                    binding["asset_id"],
                    binding["sha256"].lower(),
                    binding["provider"],
                    binding["remote_kind"],
                    binding["remote_id"],
                    account_scope,
                    _dump_json(binding.get("extra_json")),
                    binding.get("expires_at"),
                    synced_at,
                ),
            )
            row = conn.execute(
                """
                SELECT * FROM asset_platform_bindings
                WHERE asset_id = ? AND provider = ? AND remote_kind = ? AND account_scope = ?
                """,
                (binding["asset_id"], binding["provider"], binding["remote_kind"], account_scope),
            ).fetchone()
        return dict(row)

    def list_bindings(
        self,
        *,
        asset_id: Optional[str] = None,
        provider: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if asset_id is not None:
            clauses.append("asset_id = ?")
            params.append(asset_id)
        if provider is not None:
            clauses.append("provider = ?")
            params.append(provider)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM asset_platform_bindings {where} ORDER BY synced_at DESC, id DESC"
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def upsert_job(self, job: dict[str, Any]) -> dict[str, Any]:
        now = _utc_now()
        started_at = job.get("started_at") or now
        updated_at = job.get("updated_at") or now
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO generation_jobs (
                    job_id, project_id, shot_id, task_type, provider, model_id, status,
                    request_json, prompt_hash, remote_task_id, cost_amount, cost_unit,
                    output_asset_id, error_message, started_at, finished_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(job_id) DO UPDATE SET
                    project_id = excluded.project_id,
                    shot_id = excluded.shot_id,
                    task_type = excluded.task_type,
                    provider = excluded.provider,
                    model_id = excluded.model_id,
                    status = excluded.status,
                    request_json = excluded.request_json,
                    prompt_hash = excluded.prompt_hash,
                    remote_task_id = excluded.remote_task_id,
                    cost_amount = excluded.cost_amount,
                    cost_unit = excluded.cost_unit,
                    output_asset_id = excluded.output_asset_id,
                    error_message = excluded.error_message,
                    finished_at = excluded.finished_at,
                    updated_at = excluded.updated_at
                """,
                (
                    job["job_id"],
                    job.get("project_id"),
                    job.get("shot_id"),
                    job["task_type"],
                    job["provider"],
                    job.get("model_id", ""),
                    job["status"],
                    _dump_json(job.get("request_json")),
                    job.get("prompt_hash", ""),
                    job.get("remote_task_id"),
                    job.get("cost_amount"),
                    job.get("cost_unit"),
                    job.get("output_asset_id"),
                    job.get("error_message"),
                    started_at,
                    job.get("finished_at"),
                    updated_at,
                ),
            )
            row = conn.execute("SELECT * FROM generation_jobs WHERE job_id = ?", (job["job_id"],)).fetchone()
        return dict(row)

    def list_jobs(
        self,
        *,
        project_id: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if project_id is not None:
            clauses.append("project_id = ?")
            params.append(project_id)
        if status is not None:
            clauses.append("status = ?")
            params.append(status)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM generation_jobs {where} ORDER BY updated_at DESC, job_id ASC LIMIT ?"
        params.append(int(limit))
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def add_lineage(
        self,
        child_asset_id: str,
        parent_asset_id: str,
        relation: str,
        *,
        job_id: Optional[str] = None,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO asset_lineage (child_asset_id, parent_asset_id, job_id, relation)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(child_asset_id, parent_asset_id, relation) DO UPDATE SET
                    job_id = COALESCE(excluded.job_id, asset_lineage.job_id)
                """,
                (child_asset_id, parent_asset_id, job_id, relation),
            )

    def list_lineage(self, asset_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM asset_lineage
                WHERE child_asset_id = ? OR parent_asset_id = ?
                ORDER BY child_asset_id ASC, parent_asset_id ASC, relation ASC
                """,
                (asset_id, asset_id),
            ).fetchall()
        return [dict(r) for r in rows]

    def upsert_render_run(self, run: dict[str, Any]) -> dict[str, Any]:
        now = _utc_now()
        started_at = run.get("started_at") or now
        updated_at = run.get("updated_at") or now
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO render_runs (
                    run_id, project_id, job_kind, status, phase, provider,
                    gpu_requested, gpu_name, vram_gb, effective_quant, current_shot_id,
                    completed_units, total_units, percent, message, error,
                    started_at, updated_at, finished_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(run_id) DO UPDATE SET
                    project_id = excluded.project_id,
                    job_kind = excluded.job_kind,
                    status = excluded.status,
                    phase = excluded.phase,
                    provider = excluded.provider,
                    gpu_requested = excluded.gpu_requested,
                    gpu_name = excluded.gpu_name,
                    vram_gb = excluded.vram_gb,
                    effective_quant = excluded.effective_quant,
                    current_shot_id = excluded.current_shot_id,
                    completed_units = excluded.completed_units,
                    total_units = excluded.total_units,
                    percent = excluded.percent,
                    message = excluded.message,
                    error = excluded.error,
                    updated_at = excluded.updated_at,
                    finished_at = excluded.finished_at
                """,
                (
                    run["run_id"],
                    run["project_id"],
                    run.get("job_kind", "story_render"),
                    run["status"],
                    run.get("phase", ""),
                    run.get("provider", ""),
                    run.get("gpu_requested"),
                    run.get("gpu_name"),
                    run.get("vram_gb"),
                    run.get("effective_quant"),
                    run.get("current_shot_id"),
                    int(run.get("completed_units", 0)),
                    int(run.get("total_units", 0)),
                    float(run.get("percent", 0.0)),
                    run.get("message", ""),
                    run.get("error"),
                    started_at,
                    updated_at,
                    run.get("finished_at"),
                ),
            )
            row = conn.execute("SELECT * FROM render_runs WHERE run_id = ?", (run["run_id"],)).fetchone()
        return dict(row)

    def upsert_render_shot_state(self, state: dict[str, Any]) -> dict[str, Any]:
        updated_at = state.get("updated_at") or _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO render_shot_states (
                    run_id, shot_id, status, provider, phase, elapsed_sec,
                    prompt_id, take_id, output_asset_id, message,
                    started_at, finished_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(run_id, shot_id) DO UPDATE SET
                    status = excluded.status,
                    provider = excluded.provider,
                    phase = excluded.phase,
                    elapsed_sec = excluded.elapsed_sec,
                    prompt_id = excluded.prompt_id,
                    take_id = excluded.take_id,
                    output_asset_id = excluded.output_asset_id,
                    message = excluded.message,
                    started_at = excluded.started_at,
                    finished_at = excluded.finished_at,
                    updated_at = excluded.updated_at
                """,
                (
                    state["run_id"],
                    state["shot_id"],
                    state["status"],
                    state.get("provider", ""),
                    state.get("phase", ""),
                    float(state.get("elapsed_sec", 0.0)),
                    state.get("prompt_id"),
                    state.get("take_id"),
                    state.get("output_asset_id"),
                    state.get("message", ""),
                    state.get("started_at"),
                    state.get("finished_at"),
                    updated_at,
                ),
            )
            row = conn.execute(
                "SELECT * FROM render_shot_states WHERE run_id = ? AND shot_id = ?",
                (state["run_id"], state["shot_id"]),
            ).fetchone()
        return dict(row)

    def append_render_event(self, event: dict[str, Any]) -> int:
        created_at = event.get("created_at") or _utc_now()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO render_events (run_id, shot_id, level, message, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    event["run_id"],
                    event.get("shot_id"),
                    event.get("level", "info"),
                    event["message"],
                    created_at,
                ),
            )
            return int(cur.lastrowid)

    def list_render_runs(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM render_runs ORDER BY updated_at DESC, run_id ASC LIMIT ?",
                (int(limit),),
            ).fetchall()
        return [dict(r) for r in rows]

    def upsert_review_decision(self, decision: dict[str, Any]) -> dict[str, Any]:
        updated_at = decision.get("updated_at") or _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO review_decisions (
                    project_id, shot_id, status, note, active_take, active_asset_id, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(project_id, shot_id) DO UPDATE SET
                    status = excluded.status,
                    note = excluded.note,
                    active_take = excluded.active_take,
                    active_asset_id = excluded.active_asset_id,
                    updated_at = excluded.updated_at
                """,
                (
                    decision["project_id"],
                    decision["shot_id"],
                    decision.get("status", ""),
                    decision.get("note", ""),
                    decision.get("active_take"),
                    decision.get("active_asset_id"),
                    updated_at,
                ),
            )
            row = conn.execute(
                "SELECT * FROM review_decisions WHERE project_id = ? AND shot_id = ?",
                (decision["project_id"], decision["shot_id"]),
            ).fetchone()
        return dict(row)

    def load_review_decisions(self, project_id: str) -> dict[str, dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM review_decisions WHERE project_id = ? ORDER BY shot_id ASC",
                (project_id,),
            ).fetchall()
        return {row["shot_id"]: dict(row) for row in rows}

    def export_snapshot(self) -> dict[str, Any]:
        snapshot: dict[str, Any] = {"exported_at": _utc_now()}
        with self._connect() as conn:
            for table in _TABLES:
                rows = conn.execute(f"SELECT * FROM {table}").fetchall()
                snapshot[table] = [dict(r) for r in rows]
        return snapshot
