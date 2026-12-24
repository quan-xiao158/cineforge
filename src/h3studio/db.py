"""Optional PostgreSQL persistence layer for CineForge Web Studio.

Reads DATABASE_URL from the environment (after loading .env if present) and
degrades cleanly to disabled/no-op mode whenever DATABASE_URL is unset,
psycopg is unavailable, or the database cannot be reached.
"""

from __future__ import annotations

import os
import threading
import time
from datetime import datetime, timezone
from typing import Any, Optional

from h3studio.config import load_dotenv_if_present

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:  # pragma: no cover - optional runtime guard
    psycopg = None  # type: ignore[assignment]
    dict_row = None  # type: ignore[assignment]

SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS stories (
        story_key TEXT PRIMARY KEY,
        story_id TEXT,
        title TEXT,
        storyboard_rel TEXT,
        aspect TEXT,
        backend TEXT,
        shot_count INT,
        rendered_count INT,
        updated_at TIMESTAMPTZ
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS render_runs (
        run_id TEXT PRIMARY KEY,
        story_key TEXT,
        story_id TEXT,
        status TEXT,
        phase TEXT,
        backend TEXT,
        gpu_requested TEXT,
        gpu_name TEXT,
        vram_gb DOUBLE PRECISION,
        effective_quant TEXT,
        current_shot_id TEXT,
        completed_shots INT,
        total_shots INT,
        percent DOUBLE PRECISION,
        message TEXT,
        error TEXT,
        started_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ,
        finished_at TIMESTAMPTZ
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS render_shot_states (
        run_id TEXT,
        shot_id TEXT,
        status TEXT,
        backend TEXT,
        phase TEXT,
        elapsed_sec DOUBLE PRECISION,
        prompt_id TEXT,
        take_id TEXT,
        message TEXT,
        started_at TIMESTAMPTZ,
        finished_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ,
        PRIMARY KEY (run_id, shot_id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS render_events (
        id BIGSERIAL PRIMARY KEY,
        run_id TEXT,
        shot_id TEXT,
        level TEXT,
        message TEXT,
        created_at TIMESTAMPTZ
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS review_decisions (
        story_key TEXT,
        shot_id TEXT,
        status TEXT,
        note TEXT,
        active_take TEXT,
        updated_at TIMESTAMPTZ,
        PRIMARY KEY (story_key, shot_id)
    )
    """,
)

_LOCK = threading.Lock()
_SCHEMA_INITIALIZED_FOR_URL: Optional[str] = None
_LAST_URL: Optional[str] = None
_LAST_CHECK_AT: float = 0.0
_LAST_CONNECTED: bool = False
_LAST_ERROR: Optional[str] = None
_FAILURE_RETRY_COOLDOWN_SEC = 10.0


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _serialize_val(val: Any) -> Any:
    if isinstance(val, datetime):
        return val.isoformat()
    return val


def _serialize_row(row: dict[str, Any]) -> dict[str, Any]:
    return {k: _serialize_val(v) for k, v in row.items()}


def get_database_url() -> Optional[str]:
    """Return configured DATABASE_URL or None."""
    load_dotenv_if_present()
    url = os.environ.get("DATABASE_URL", "").strip()
    return url or None


def reset_db_state() -> None:
    """Clear cached connection/schema status (useful for tests or config reload)."""
    global _SCHEMA_INITIALIZED_FOR_URL, _LAST_URL, _LAST_CHECK_AT, _LAST_CONNECTED, _LAST_ERROR
    with _LOCK:
        _SCHEMA_INITIALIZED_FOR_URL = None
        _LAST_URL = None
        _LAST_CHECK_AT = 0.0
        _LAST_CONNECTED = False
        _LAST_ERROR = None


def _ensure_schema(conn: Any, dsn: str) -> None:
    global _SCHEMA_INITIALIZED_FOR_URL
    if _SCHEMA_INITIALIZED_FOR_URL == dsn:
        return
    with conn.cursor() as cur:
        for stmt in SCHEMA_STATEMENTS:
            cur.execute(stmt)
    conn.commit()
    _SCHEMA_INITIALIZED_FOR_URL = dsn


def _open_connection(*, force_check: bool = False) -> Optional[Any]:
    """Open a short-lived PostgreSQL connection or return None when disabled/unreachable."""
    global _LAST_URL, _LAST_CHECK_AT, _LAST_CONNECTED, _LAST_ERROR, _SCHEMA_INITIALIZED_FOR_URL
    dsn = get_database_url()
    if not dsn:
        with _LOCK:
            _LAST_URL = None
            _LAST_CONNECTED = False
            _LAST_ERROR = None
            _LAST_CHECK_AT = time.monotonic()
        return None

    if psycopg is None:
        with _LOCK:
            _LAST_URL = dsn
            _LAST_CONNECTED = False
            _LAST_ERROR = "psycopg is not installed"
            _LAST_CHECK_AT = time.monotonic()
        return None

    now = time.monotonic()
    with _LOCK:
        if _LAST_URL != dsn:
            _SCHEMA_INITIALIZED_FOR_URL = None
            _LAST_CONNECTED = False
            _LAST_ERROR = None
            _LAST_CHECK_AT = 0.0
            _LAST_URL = dsn
        if (
            not force_check
            and not _LAST_CONNECTED
            and _LAST_ERROR is not None
            and (now - _LAST_CHECK_AT) < _FAILURE_RETRY_COOLDOWN_SEC
        ):
            return None

    try:
        conn = psycopg.connect(dsn, connect_timeout=3, row_factory=dict_row)
        with _LOCK:
            _ensure_schema(conn, dsn)
            _LAST_CONNECTED = True
            _LAST_ERROR = None
            _LAST_CHECK_AT = time.monotonic()
        return conn
    except Exception as exc:
        with _LOCK:
            _LAST_CONNECTED = False
            _LAST_ERROR = str(exc)
            _LAST_CHECK_AT = time.monotonic()
        return None


def get_db_status(*, force_check: bool = False) -> dict[str, Any]:
    """Return non-raising database connectivity status."""
    global _LAST_CONNECTED, _LAST_ERROR, _LAST_CHECK_AT
    dsn = get_database_url()
    if not dsn:
        return {
            "configured": False,
            "connected": False,
            "dialect": "postgresql",
            "error": None,
        }

    now = time.monotonic()
    with _LOCK:
        if (
            not force_check
            and _LAST_URL == dsn
            and _LAST_CHECK_AT > 0.0
            and (now - _LAST_CHECK_AT) < _FAILURE_RETRY_COOLDOWN_SEC
        ):
            return {
                "configured": True,
                "connected": _LAST_CONNECTED,
                "dialect": "postgresql",
                "error": _LAST_ERROR,
            }

    conn = _open_connection(force_check=True)
    if conn is not None:
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
            return {
                "configured": True,
                "connected": True,
                "dialect": "postgresql",
                "error": None,
            }
        except Exception as exc:
            with _LOCK:
                _LAST_CONNECTED = False
                _LAST_ERROR = str(exc)
                _LAST_CHECK_AT = time.monotonic()
            return {
                "configured": True,
                "connected": False,
                "dialect": "postgresql",
                "error": str(exc),
            }
        finally:
            conn.close()

    with _LOCK:
        err = _LAST_ERROR
    return {
        "configured": True,
        "connected": False,
        "dialect": "postgresql",
        "error": err,
    }


def upsert_story_summary(
    story_key: str,
    *,
    story_id: str,
    title: str,
    storyboard_rel: str,
    aspect: str,
    backend: str,
    shot_count: int,
    rendered_count: int,
    updated_at: Optional[str] = None,
) -> bool:
    """Upsert a story summary row into PostgreSQL if connected."""
    conn = _open_connection()
    if conn is None:
        return False
    ts = updated_at or _now_iso()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO stories (
                        story_key, story_id, title, storyboard_rel, aspect,
                        backend, shot_count, rendered_count, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (story_key) DO UPDATE SET
                        story_id = EXCLUDED.story_id,
                        title = EXCLUDED.title,
                        storyboard_rel = EXCLUDED.storyboard_rel,
                        aspect = EXCLUDED.aspect,
                        backend = EXCLUDED.backend,
                        shot_count = EXCLUDED.shot_count,
                        rendered_count = EXCLUDED.rendered_count,
                        updated_at = EXCLUDED.updated_at
                    """,
                    (
                        story_key,
                        story_id,
                        title,
                        storyboard_rel,
                        aspect,
                        backend,
                        int(shot_count),
                        int(rendered_count),
                        ts,
                    ),
                )
        return True
    except Exception:
        return False
    finally:
        conn.close()


def upsert_render_run(run_data: dict[str, Any]) -> bool:
    """Upsert a render run record into render_runs."""
    conn = _open_connection()
    if conn is None:
        return False
    now = _now_iso()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO render_runs (
                        run_id, story_key, story_id, status, phase, backend,
                        gpu_requested, gpu_name, vram_gb, effective_quant,
                        current_shot_id, completed_shots, total_shots, percent,
                        message, error, started_at, updated_at, finished_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s, %s
                    )
                    ON CONFLICT (run_id) DO UPDATE SET
                        story_key = EXCLUDED.story_key,
                        story_id = EXCLUDED.story_id,
                        status = EXCLUDED.status,
                        phase = EXCLUDED.phase,
                        backend = EXCLUDED.backend,
                        gpu_requested = EXCLUDED.gpu_requested,
                        gpu_name = EXCLUDED.gpu_name,
                        vram_gb = EXCLUDED.vram_gb,
                        effective_quant = EXCLUDED.effective_quant,
                        current_shot_id = EXCLUDED.current_shot_id,
                        completed_shots = EXCLUDED.completed_shots,
                        total_shots = EXCLUDED.total_shots,
                        percent = EXCLUDED.percent,
                        message = EXCLUDED.message,
                        error = EXCLUDED.error,
                        started_at = EXCLUDED.started_at,
                        updated_at = EXCLUDED.updated_at,
                        finished_at = EXCLUDED.finished_at
                    """,
                    (
                        run_data["run_id"],
                        run_data.get("story_key"),
                        run_data.get("story_id"),
                        run_data.get("status"),
                        run_data.get("phase"),
                        run_data.get("backend"),
                        run_data.get("gpu_requested"),
                        run_data.get("gpu_name"),
                        run_data.get("vram_gb"),
                        run_data.get("effective_quant"),
                        run_data.get("current_shot_id"),
                        int(run_data.get("completed_shots") or 0),
                        int(run_data.get("total_shots") or 0),
                        float(run_data.get("percent") or 0.0),
                        run_data.get("message"),
                        run_data.get("error"),
                        run_data.get("started_at") or now,
                        run_data.get("updated_at") or now,
                        run_data.get("finished_at"),
                    ),
                )
        return True
    except Exception:
        return False
    finally:
        conn.close()


def upsert_render_shot_state(run_id: str, shot_id: str, shot_state: dict[str, Any]) -> bool:
    """Upsert per-shot progress into render_shot_states."""
    conn = _open_connection()
    if conn is None:
        return False
    now = _now_iso()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO render_shot_states (
                        run_id, shot_id, status, backend, phase, elapsed_sec,
                        prompt_id, take_id, message, started_at, finished_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (run_id, shot_id) DO UPDATE SET
                        status = EXCLUDED.status,
                        backend = EXCLUDED.backend,
                        phase = EXCLUDED.phase,
                        elapsed_sec = EXCLUDED.elapsed_sec,
                        prompt_id = EXCLUDED.prompt_id,
                        take_id = EXCLUDED.take_id,
                        message = EXCLUDED.message,
                        started_at = EXCLUDED.started_at,
                        finished_at = EXCLUDED.finished_at,
                        updated_at = EXCLUDED.updated_at
                    """,
                    (
                        run_id,
                        shot_id,
                        shot_state.get("status"),
                        shot_state.get("backend"),
                        shot_state.get("phase"),
                        float(shot_state.get("elapsed_sec") or 0.0),
                        shot_state.get("prompt_id"),
                        shot_state.get("take_id"),
                        shot_state.get("message"),
                        shot_state.get("started_at"),
                        shot_state.get("finished_at"),
                        shot_state.get("updated_at") or now,
                    ),
                )
        return True
    except Exception:
        return False
    finally:
        conn.close()


def append_render_event(
    run_id: str,
    level: str,
    message: str,
    *,
    shot_id: Optional[str] = None,
    created_at: Optional[str] = None,
) -> bool:
    """Append a structured render lifecycle event."""
    conn = _open_connection()
    if conn is None:
        return False
    ts = created_at or _now_iso()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO render_events (run_id, shot_id, level, message, created_at)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (run_id, shot_id, level, message, ts),
                )
        return True
    except Exception:
        return False
    finally:
        conn.close()


def list_recent_runs(story_key: Optional[str] = None, limit: int = 10) -> list[dict[str, Any]]:
    """Return recent render runs ordered newest-first."""
    conn = _open_connection()
    if conn is None:
        return []
    try:
        with conn.cursor() as cur:
            if story_key:
                cur.execute(
                    """
                    SELECT * FROM render_runs
                    WHERE story_key = %s
                    ORDER BY started_at DESC NULLS LAST, updated_at DESC NULLS LAST
                    LIMIT %s
                    """,
                    (story_key, max(1, int(limit))),
                )
            else:
                cur.execute(
                    """
                    SELECT * FROM render_runs
                    ORDER BY started_at DESC NULLS LAST, updated_at DESC NULLS LAST
                    LIMIT %s
                    """,
                    (max(1, int(limit)),),
                )
            rows = cur.fetchall() or []
            return [_serialize_row(dict(r)) for r in rows]
    except Exception:
        return []
    finally:
        conn.close()


def get_latest_render_run(story_key: str) -> Optional[dict[str, Any]]:
    """Return the newest render run with nested shots and recent_events for story_key."""
    conn = _open_connection()
    if conn is None:
        return None
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT * FROM render_runs
                WHERE story_key = %s
                ORDER BY started_at DESC NULLS LAST, updated_at DESC NULLS LAST
                LIMIT 1
                """,
                (story_key,),
            )
            row = cur.fetchone()
            if not row:
                return None
            run = _serialize_row(dict(row))
            run_id = run["run_id"]

            cur.execute(
                """
                SELECT shot_id, status, backend, phase, elapsed_sec,
                       prompt_id, take_id, message, started_at, finished_at
                FROM render_shot_states
                WHERE run_id = %s
                ORDER BY shot_id ASC
                """,
                (run_id,),
            )
            shot_rows = cur.fetchall() or []
            shots: dict[str, dict[str, Any]] = {}
            for sr in shot_rows:
                item = _serialize_row(dict(sr))
                sid = item.pop("shot_id")
                shots[sid] = item

            cur.execute(
                """
                SELECT created_at AS ts, level, shot_id, message
                FROM render_events
                WHERE run_id = %s
                ORDER BY id DESC
                LIMIT 120
                """,
                (run_id,),
            )
            event_rows = list(reversed(cur.fetchall() or []))
            events = [_serialize_row(dict(er)) for er in event_rows]

            run["shots"] = shots
            run["recent_events"] = events
            return run
    except Exception:
        return None
    finally:
        conn.close()


def upsert_review_decision(
    story_key: str,
    shot_id: str,
    status: str,
    note: str = "",
    active_take: Optional[str] = None,
) -> bool:
    """Persist a shot review decision (or delete it when cleared)."""
    conn = _open_connection()
    if conn is None:
        return False
    now = _now_iso()
    try:
        with conn:
            with conn.cursor() as cur:
                if not status and not note and active_take is None:
                    cur.execute(
                        "DELETE FROM review_decisions WHERE story_key = %s AND shot_id = %s",
                        (story_key, shot_id),
                    )
                else:
                    cur.execute(
                        """
                        INSERT INTO review_decisions (
                            story_key, shot_id, status, note, active_take, updated_at
                        )
                        VALUES (%s, %s, %s, %s, %s, %s)
                        ON CONFLICT (story_key, shot_id) DO UPDATE SET
                            status = EXCLUDED.status,
                            note = EXCLUDED.note,
                            active_take = COALESCE(EXCLUDED.active_take, review_decisions.active_take),
                            updated_at = EXCLUDED.updated_at
                        """,
                        (story_key, shot_id, status, note, active_take, now),
                    )
        return True
    except Exception:
        return False
    finally:
        conn.close()


def load_review_decisions_from_db(story_key: str) -> dict[str, dict[str, Any]]:
    """Load persisted review decisions for story_key from PostgreSQL."""
    conn = _open_connection()
    if conn is None:
        return {}
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT shot_id, status, note, active_take, updated_at
                FROM review_decisions
                WHERE story_key = %s
                ORDER BY shot_id ASC
                """,
                (story_key,),
            )
            rows = cur.fetchall() or []
            out: dict[str, dict[str, Any]] = {}
            for r in rows:
                item = _serialize_row(dict(r))
                sid = str(item["shot_id"])
                out[sid] = {
                    "status": str(item.get("status") or ""),
                    "note": str(item.get("note") or ""),
                }
                if item.get("active_take"):
                    out[sid]["active_take"] = item["active_take"]
            return out
    except Exception:
        return {}
    finally:
        conn.close()
