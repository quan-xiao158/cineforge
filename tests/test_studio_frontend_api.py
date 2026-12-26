"""Comprehensive tests for CineForge Web Studio multi-story API, SSE progress, DB layer, and SPA serving."""

from __future__ import annotations

import http.client
import json
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from PIL import Image
from typer.testing import CliRunner

import h3studio.db as db_mod
from h3studio.audio_studio import write_wav_float32
from h3studio.cli import app
from h3studio.models import CharacterSpec, GuideAnchor, LocationSpec, Shot, Storyboard
from h3studio.render_progress import MAX_RECENT_EVENTS, RenderProgressTracker, read_render_progress, read_story_logs
from h3studio.takes import record_shot_take
from h3studio.ui_server import _parse_active_sessions, create_review_server, serve_review_ui


@pytest.fixture(autouse=True)
def _isolate_database_env(monkeypatch: pytest.MonkeyPatch) -> Any:
    """Prevent unit tests from reading a real .env DATABASE_URL and touching live PostgreSQL."""
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setattr(db_mod, "load_dotenv_if_present", lambda *args, **kwargs: None)
    db_mod.reset_db_state()
    yield
    db_mod.reset_db_state()


def _make_sample_mp4(out_mp4: Path, dur_sec: float = 0.8) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    wav_tmp = out_mp4.with_suffix(".tmp.wav")
    sr = 24000
    t = np.arange(int(round(dur_sec * sr)), dtype=np.float32) / float(sr)
    write_wav_float32(wav_tmp, np.sin(2 * np.pi * 220 * t) * 0.15, sr)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc=size=320x240:rate=24:duration={dur_sec}",
            "-i",
            str(wav_tmp),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            str(out_mp4),
        ],
        check=True,
        capture_output=True,
    )
    wav_tmp.unlink(missing_ok=True)
    return out_mp4


def _build_demo_stories(stories_root: Path) -> tuple[Path, Path, Path]:
    # Story 1: alpha with storyboard.json + storyboard_15s_oner.json + rich pre-prod files
    alpha = stories_root / "alpha"
    for sub in (
        "assets/characters",
        "assets/scenes",
        "assets/props",
        "assets/audio",
        "assets/models3d",
        "keyframes",
        "previs",
        "blender",
        "renders",
        "review",
        "final",
        ".build",
    ):
        (alpha / sub).mkdir(parents=True, exist_ok=True)

    Image.new("RGB", (128, 128), (120, 80, 60)).save(alpha / "assets/characters/hero.png")
    Image.new("RGB", (128, 128), (30, 50, 90)).save(alpha / "assets/scenes/room.png")
    Image.new("RGB", (128, 128), (90, 90, 30)).save(alpha / "assets/props/letter.png")
    Image.new("RGB", (128, 128), (50, 90, 60)).save(alpha / "keyframes/kf_01.png")
    Image.new("RGB", (128, 128), (60, 60, 60)).save(alpha / "previs/shot_01_contact.png")
    Image.new("RGB", (128, 128), (70, 70, 70)).save(alpha / "review/shot_01_contact.png")
    Image.new("RGB", (256, 128), (80, 50, 50)).save(alpha / "review/seam_shot_01__shot_02.png")
    write_wav_float32(alpha / "assets/audio/voice_ref.wav", np.zeros(2400, dtype=np.float32), 24000)
    (alpha / "blender/shot_01.py").write_text("import h3previs as hp\nprint('ok')\n", encoding="utf-8")
    (alpha / "screenplay_director_cut.md").write_text("# Alpha Screenplay\nScene 1.\n", encoding="utf-8")
    (alpha / "full_render.log").write_text("line 1\nline 2\nH3_RENDER_DONE=shot_01.mp4\n", encoding="utf-8")
    (alpha / ".build/shot_01_prompt.json").write_text(json.dumps({"1": {"class_type": "Demo"}}), encoding="utf-8")
    (alpha / ".build/shot_01_effective_prompt.txt").write_text("Compiled effective prompt", encoding="utf-8")
    (alpha / "review/review_report.json").write_text(
        json.dumps(
            {
                "story_id": "alpha",
                "flagged_count": 0,
                "shots": [{"shot_id": "shot_01", "avg_motion_mae": 12.3, "auto_flags": []}],
            }
        ),
        encoding="utf-8",
    )
    (alpha / "final/render_manifest.json").write_text(json.dumps({"story_id": "alpha", "shots": []}), encoding="utf-8")

    _make_sample_mp4(alpha / "previs/shot_01_shaded.mp4", dur_sec=0.6)
    _make_sample_mp4(alpha / "previs/shot_01_depth.mp4", dur_sec=0.6)
    _make_sample_mp4(alpha / "final/alpha_final.mp4", dur_sec=0.6)

    sb_alpha = Storyboard(
        story_id="alpha",
        title="Alpha Story",
        aspect="16:9",
        cast=[
            CharacterSpec(
                id="hero",
                name="Hero",
                identity_anchor="Warm red coat",
                wardrobe_lock="Red coat and scarf",
                ref_images=["assets/characters/hero.png"],
                must_match_phrases=["red coat"],
            )
        ],
        locations=[
            LocationSpec(
                id="room",
                name="Study Room",
                spatial_layout="Desk by left window",
                lighting_lock="Warm tungsten desk lamp",
                ref_images=["assets/scenes/room.png"],
                must_match_phrases=["study room"],
            )
        ],
        shots=[
            Shot(
                id="shot_01",
                mode="ref2va",
                duration_sec=5.0,
                prompt=(
                    "subject_definitions: <Picture 1> Hero in red coat. <Picture 2> study room.\n"
                    "detailed_description: [Shot 1] Hero walks into the study room in red coat without white-model proxy."
                ),
                ref_images=["assets/characters/hero.png", "assets/scenes/room.png"],
                guides=[GuideAnchor(image="keyframes/kf_01.png", frame_idx=0)],
                blender_script="blender/shot_01.py",
                control_video="previs/shot_01_depth.mp4",
                characters=["hero"],
                location="room",
                continuity_note="Enters from right.",
            ),
            Shot(
                id="shot_02",
                mode="t2va",
                duration_sec=4.0,
                prompt="integrated_multimodal_description: [Shot 1] Wide exterior view.",
            ),
        ],
    )
    sb_alpha_path = alpha / "storyboard.json"
    sb_alpha_path.write_text(json.dumps(sb_alpha.model_dump(mode="json"), indent=2), encoding="utf-8")

    # Record a take for alpha shot_01
    t1 = _make_sample_mp4(stories_root / "_tmp_t1.mp4", dur_sec=0.6)
    record_shot_take(alpha, "alpha", sb_alpha.shots[0], t1, backend="colab_h3")

    # Variant storyboard inside alpha
    sb_variant = Storyboard(
        story_id="alpha_oner",
        title="Alpha 15s Oner",
        aspect="16:9",
        shots=[Shot(id="shot_oner", mode="t2va", duration_sec=6.0, prompt="integrated_multimodal_description: [Shot 1] Oner.")],
    )
    sb_variant_path = alpha / "storyboard_15s_oner.json"
    sb_variant_path.write_text(json.dumps(sb_variant.model_dump(mode="json"), indent=2), encoding="utf-8")

    # Story 2: beta
    beta = stories_root / "beta"
    beta.mkdir(parents=True, exist_ok=True)
    sb_beta = Storyboard(
        story_id="beta",
        title="Beta Story",
        aspect="9:16",
        backend="volcengine",
        shots=[Shot(id="b_01", mode="t2va", duration_sec=5.0, prompt="Warm sunset over rooftops.")],
    )
    sb_beta_path = beta / "storyboard.json"
    sb_beta_path.write_text(json.dumps(sb_beta.model_dump(mode="json"), indent=2), encoding="utf-8")

    return sb_alpha_path, sb_variant_path, sb_beta_path


def _start_server(server: Any) -> tuple[str, threading.Thread]:
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return f"http://127.0.0.1:{port}", thread


def test_multistory_discovery_rich_state_media_file_and_actions(tmp_path: Path) -> None:
    stories_root = tmp_path / "stories"
    sb_alpha_path, _, _ = _build_demo_stories(stories_root)

    # Also test large text file truncation (>512KB)
    big_txt = stories_root / "alpha" / "big_notes.txt"
    big_txt.write_text("A" * (600 * 1024), encoding="utf-8")

    server = create_review_server(stories_root=stories_root, host="127.0.0.1", port=0)
    base, thread = _start_server(server)
    try:
        # GET /api/stories
        with urllib.request.urlopen(f"{base}/api/stories", timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            assert data["db_connected"] is False
            keys = [s["key"] for s in data["stories"]]
            assert keys == ["alpha", "alpha--storyboard_15s_oner", "beta"]
            assert data["default_key"] == "alpha"
            alpha_item = data["stories"][0]
            assert alpha_item["shot_count"] == 2
            assert alpha_item["rendered_count"] == 1
            assert alpha_item["previs_count"] == 1
            assert alpha_item["final_count"] == 1
            assert alpha_item["cover_media_rel"] == "keyframes/kf_01.png"

        # GET /api/stories/alpha/state
        with urllib.request.urlopen(f"{base}/api/stories/alpha/state", timeout=5) as resp:
            st = json.loads(resp.read().decode("utf-8"))
            assert st["key"] == "alpha"
            assert st["dimensions"] == [1344, 768]
            assert len(st["cast"]) == 1 and st["cast"][0]["id"] == "hero"
            assert len(st["locations"]) == 1 and st["locations"][0]["id"] == "room"
            assert len(st["assets"]["characters"]) == 1
            assert len(st["assets"]["scenes"]) == 1
            assert len(st["assets"]["props"]) == 1
            assert len(st["assets"]["audio"]) == 1
            assert len(st["keyframes"]) == 1
            assert len(st["previs"]) >= 3
            assert len(st["blender_scripts"]) == 1
            assert len(st["finals"]) == 1 and st["finals"][0]["probe"] is not None
            assert any(d["name"] == "screenplay_director_cut.md" for d in st["documents"])
            assert any(lg["name"] == "full_render.log" for lg in st["logs"])
            assert st["review_report"]["story_id"] == "alpha"
            assert st["render_manifest"]["story_id"] == "alpha"
            assert "errors" in st["validation"] and "warnings" in st["validation"]

            s1 = st["shots"][0]
            assert s1["effective_backend"] == "colab_h3"
            assert s1["aligned_frames"] == 124
            assert s1["effective_prompt"] == "Compiled effective prompt"
            assert s1["has_built_prompt"] is True
            assert s1["comfy_prompt_rel"] == ".build/shot_01_prompt.json"
            assert s1["previs_shaded_rel"] == "previs/shot_01_shaded.mp4"
            assert s1["previs_depth_rel"] == "previs/shot_01_depth.mp4"
            assert s1["previs_contact_rel"] == "previs/shot_01_contact.png"
            assert s1["review_contact_rel"] == "review/shot_01_contact.png"
            assert s1["review_metrics"]["avg_motion_mae"] == 12.3
            assert s1["guides"] == [{"image": "keyframes/kf_01.png", "frame_idx": 0}]

        # GET /api/state?story=beta
        with urllib.request.urlopen(f"{base}/api/state?story=beta", timeout=5) as resp:
            beta_st = json.loads(resp.read().decode("utf-8"))
            assert beta_st["story_id"] == "beta"
            assert beta_st["backend"] == "volcengine"

        # Multi-story media Range 206 + traversal 403
        range_req = urllib.request.Request(
            f"{base}/api/stories/alpha/media/renders/shot_01.mp4",
            headers={"Range": "bytes=0-255", "Origin": "http://localhost:5173"},
        )
        with urllib.request.urlopen(range_req, timeout=5) as resp:
            assert resp.status == 206
            assert len(resp.read()) == 256
            assert resp.headers.get("Access-Control-Allow-Origin") == "http://localhost:5173"

        with pytest.raises(urllib.error.HTTPError) as exc_trav:
            urllib.request.urlopen(f"{base}/api/stories/alpha/media/%2e%2e/%2e%2e/etc/passwd", timeout=5)
        assert exc_trav.value.code == 403

        # GET /api/stories/alpha/file security & truncation
        with urllib.request.urlopen(
            f"{base}/api/stories/alpha/file?path={urllib.parse.quote('blender/shot_01.py')}",
            timeout=5,
        ) as resp:
            f_data = json.loads(resp.read().decode("utf-8"))
            assert f_data["kind"] == "python"
            assert f_data["truncated"] is False
            assert "import h3previs" in f_data["content"]

        with urllib.request.urlopen(f"{base}/api/stories/alpha/file?path=big_notes.txt", timeout=5) as resp:
            big_data = json.loads(resp.read().decode("utf-8"))
            assert big_data["truncated"] is True
            assert len(big_data["content"]) == 512 * 1024

        with pytest.raises(urllib.error.HTTPError) as exc_bin:
            urllib.request.urlopen(f"{base}/api/stories/alpha/file?path=keyframes/kf_01.png", timeout=5)
        assert exc_bin.value.code == 400

        with pytest.raises(urllib.error.HTTPError) as exc_ftrav:
            urllib.request.urlopen(f"{base}/api/stories/alpha/file?path=../../etc/passwd", timeout=5)
        assert exc_ftrav.value.code == 403

        # OPTIONS CORS preflight
        opt_req = urllib.request.Request(
            f"{base}/api/stories",
            headers={"Origin": "http://127.0.0.1:5173"},
            method="OPTIONS",
        )
        with urllib.request.urlopen(opt_req, timeout=5) as resp:
            assert resp.status == 204
            assert resp.headers.get("Access-Control-Allow-Origin") == "http://127.0.0.1:5173"

        # POST /api/stories/beta/actions/init-edit-plan
        init_req = urllib.request.Request(
            f"{base}/api/stories/beta/actions/init-edit-plan",
            data=b"{}",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(init_req, timeout=5) as resp:
            init_res = json.loads(resp.read().decode("utf-8"))
            assert init_res["ok"] is True
            assert (stories_root / "beta" / "edit_plan.json").is_file()

        # POST /api/stories/alpha/actions/dry-run -> runs locally in background thread
        dry_req = urllib.request.Request(
            f"{base}/api/stories/alpha/actions/dry-run",
            data=b"{}",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(dry_req, timeout=5) as resp:
            assert resp.status == 202
            job_res = json.loads(resp.read().decode("utf-8"))
            assert job_res["ok"] is True
            assert job_res["job"]["action"] == "dry-run"

        # Wait briefly for local dry-run thread to finish
        deadline = time.monotonic() + 10.0
        final_job = None
        while time.monotonic() < deadline:
            with urllib.request.urlopen(f"{base}/api/stories/alpha/progress", timeout=5) as resp:
                prog = json.loads(resp.read().decode("utf-8"))
                final_job = prog["active_local_job"]
                if final_job and final_job["status"] in ("completed", "failed"):
                    break
            time.sleep(0.1)
        assert final_job is not None and final_job["status"] == "completed", final_job

        # GET /api/runtime/status
        with urllib.request.urlopen(f"{base}/api/runtime/status", timeout=10) as resp:
            rt = json.loads(resp.read().decode("utf-8"))
            assert "colab" in rt and "volcengine" in rt and "blender" in rt and "database" in rt
            assert rt["database"]["configured"] is False
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)

    # Single-story isolation check: when storyboard_path is NOT inside a "stories/" dir, do not scan siblings
    isolated_parent = tmp_path / "custom_workspace"
    s1_dir = isolated_parent / "one"
    s2_dir = isolated_parent / "two"
    s1_dir.mkdir(parents=True)
    s2_dir.mkdir(parents=True)
    s1_sb = s1_dir / "storyboard.json"
    s2_sb = s2_dir / "storyboard.json"
    s1_sb.write_text(sb_alpha_path.read_text(encoding="utf-8"), encoding="utf-8")
    s2_sb.write_text(sb_alpha_path.read_text(encoding="utf-8"), encoding="utf-8")

    iso_server = create_review_server(s1_sb, host="127.0.0.1", port=0)
    iso_base, iso_thread = _start_server(iso_server)
    try:
        with urllib.request.urlopen(f"{iso_base}/api/stories", timeout=5) as resp:
            iso_data = json.loads(resp.read().decode("utf-8"))
            assert [s["key"] for s in iso_data["stories"]] == ["one"]
    finally:
        iso_server.shutdown()
        iso_server.server_close()
        iso_thread.join(timeout=3)


def test_render_progress_tracker_and_sse_stream(tmp_path: Path) -> None:
    stories_root = tmp_path / "stories"
    story_dir = stories_root / "sse_story"
    story_dir.mkdir(parents=True)
    sb = Storyboard(
        story_id="sse_story",
        title="SSE Test Story",
        shots=[
            Shot(id="shot_01", mode="t2va", duration_sec=4.0, prompt="integrated_multimodal_description: [Shot 1] A."),
            Shot(id="shot_02", mode="t2va", duration_sec=4.0, prompt="integrated_multimodal_description: [Shot 1] B."),
        ],
    )
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2), encoding="utf-8")
    (story_dir / "run.log").write_text("boot\nrender shot_01\n", encoding="utf-8")

    tracker = RenderProgressTracker(
        story_dir,
        "sse_story",
        storyboard_path=sb_path,
        backend="colab_h3",
        gpu_requested="G4",
        shot_ids=["shot_01", "shot_02"],
    )
    tracker.set_phase("bootstrapping", "GPU ready", gpu_name="NVIDIA L4", vram_gb=24.0, effective_quant="fp8")
    tracker.update_shot("shot_01", "rendering", backend="colab_h3", elapsed_sec=12.5, prompt_id="pid-1", message="Rendering")
    for i in range(MAX_RECENT_EVENTS + 15):
        tracker.add_event(f"evt-{i}")

    snap = read_render_progress(story_dir, story_key="sse_story")
    assert snap is not None
    assert snap["gpu_name"] == "NVIDIA L4"
    assert snap["effective_quant"] == "fp8"
    assert snap["shots"]["shot_01"]["prompt_id"] == "pid-1"
    assert len(snap["recent_events"]) == MAX_RECENT_EVENTS

    log_files, selected_log = read_story_logs(story_dir)
    assert len(log_files) == 1 and log_files[0]["name"] == "run.log"
    assert selected_log is not None and selected_log["lines"] == ["boot", "render shot_01"]

    server = create_review_server(stories_root=stories_root, host="127.0.0.1", port=0)
    port = server.server_address[1]
    base, thread = _start_server(server)
    try:
        # Read first SSE event via http.client and verify server.shutdown() does not hang
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request("GET", "/api/stories/sse_story/progress/stream")
        resp = conn.getresponse()
        assert resp.status == 200
        assert "text/event-stream" in (resp.getheader("Content-Type") or "")

        event_line = resp.readline().decode("utf-8").strip()
        data_line = resp.readline().decode("utf-8").strip()
        assert event_line == "event: progress"
        assert data_line.startswith("data: ")
        payload = json.loads(data_line[len("data: ") :])
        assert payload["story_key"] == "sse_story"
        assert payload["render_progress"]["gpu_name"] == "NVIDIA L4"
        assert payload["selected_log"]["name"] == "run.log"
        conn.close()

        # Verify complete() and fail() transitions
        tracker.complete("All shots done")
        done_snap = read_render_progress(story_dir)
        assert done_snap is not None and done_snap["status"] == "completed" and done_snap["percent"] == 100.0
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)
        assert not thread.is_alive()


def test_db_disabled_and_mocked_sql_crud(monkeypatch: pytest.MonkeyPatch) -> None:
    db_mod.reset_db_state()
    st = db_mod.get_db_status(force_check=True)
    assert st == {"configured": False, "connected": False, "dialect": "postgresql", "error": None}
    assert db_mod.upsert_story_summary(
        "alpha",
        story_id="alpha",
        title="Alpha",
        storyboard_rel="storyboard.json",
        aspect="16:9",
        backend="colab_h3",
        shot_count=1,
        rendered_count=0,
    ) is False
    assert db_mod.list_recent_runs("alpha") == []
    assert db_mod.get_latest_render_run("alpha") is None
    assert db_mod.load_review_decisions_from_db("alpha") == {}

    # Mock psycopg.connect to verify schema auto-creation + CRUD SQL execution
    executed: list[tuple[str, Any]] = []

    class _FakeCursor:
        def __init__(self) -> None:
            self._last_sql = ""

        def __enter__(self) -> "_FakeCursor":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

        def execute(self, sql: str, params: Any = None) -> None:
            self._last_sql = sql.strip()
            executed.append((self._last_sql, params))

        def fetchone(self) -> Any:
            if "FROM render_runs" in self._last_sql:
                return {"run_id": "run_1", "story_key": "alpha", "status": "completed", "percent": 100.0}
            return None

        def fetchall(self) -> list[dict[str, Any]]:
            if "FROM render_shot_states" in self._last_sql:
                return [{"shot_id": "shot_01", "status": "done", "elapsed_sec": 9.5}]
            if "FROM render_events" in self._last_sql:
                return [{"ts": "2026-01-01T00:00:00+00:00", "level": "info", "shot_id": None, "message": "ok"}]
            if "FROM review_decisions" in self._last_sql:
                return [{"shot_id": "shot_01", "status": "keep", "note": "great", "active_take": "take_001"}]
            if "FROM render_runs" in self._last_sql:
                return [{"run_id": "run_1", "story_key": "alpha", "status": "completed"}]
            return []

    class _FakeConn:
        def __enter__(self) -> "_FakeConn":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

        def cursor(self) -> _FakeCursor:
            return _FakeCursor()

        def commit(self) -> None:
            return None

        def close(self) -> None:
            return None

    class _FakePsycopg:
        @staticmethod
        def connect(dsn: str, **kwargs: Any) -> _FakeConn:
            return _FakeConn()

    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:5432/cineforge")
    monkeypatch.setattr(db_mod, "psycopg", _FakePsycopg)
    db_mod.reset_db_state()

    st_conn = db_mod.get_db_status(force_check=True)
    assert st_conn["configured"] is True and st_conn["connected"] is True

    ddl_sql = [sql for sql, _ in executed if "CREATE TABLE IF NOT EXISTS" in sql]
    assert len(ddl_sql) == 5
    for tbl in ("stories", "render_runs", "render_shot_states", "render_events", "review_decisions"):
        assert any(f"CREATE TABLE IF NOT EXISTS {tbl}" in sql for sql in ddl_sql)

    assert db_mod.upsert_render_run({"run_id": "run_1", "story_key": "alpha", "story_id": "alpha", "status": "running"})
    assert db_mod.upsert_render_shot_state("run_1", "shot_01", {"status": "done", "elapsed_sec": 9.5})
    assert db_mod.append_render_event("run_1", "info", "started", shot_id="shot_01")
    assert db_mod.upsert_review_decision("alpha", "shot_01", "keep", "great", active_take="take_001")

    latest = db_mod.get_latest_render_run("alpha")
    assert latest is not None
    assert latest["shots"]["shot_01"]["status"] == "done"
    assert latest["recent_events"][0]["message"] == "ok"

    runs = db_mod.list_recent_runs("alpha")
    assert len(runs) == 1 and runs[0]["run_id"] == "run_1"

    decs = db_mod.load_review_decisions_from_db("alpha")
    assert decs["shot_01"]["status"] == "keep" and decs["shot_01"]["active_take"] == "take_001"


def test_python_dashboard_and_workspace_assets_api(tmp_path: Path) -> None:
    stories_root = tmp_path / "stories"
    sdir = stories_root / "spa_demo"
    (sdir / "assets" / "characters").mkdir(parents=True)
    sb = Storyboard(story_id="spa_demo", title="SPA Demo", shots=[Shot(id="shot_01", mode="t2va", prompt="hi")])
    (sdir / "storyboard.json").write_text(json.dumps(sb.model_dump(mode="json")), encoding="utf-8")
    Image.new("RGB", (64, 64), (10, 120, 200)).save(sdir / "assets" / "characters" / "cat.png")

    (tmp_path / "library" / "voices" / "gugu").mkdir(parents=True)
    write_wav_float32(tmp_path / "library" / "voices" / "gugu" / "warm.wav", np.zeros(1200, dtype=np.float32), 24000)

    (tmp_path / "swaps" / "loras").mkdir(parents=True)
    (tmp_path / "swaps" / "loras" / "hero_lora.safetensors").write_bytes(b"fake-lora-weights-1234567890")

    # Sensitive & non-media files that must never be listed or served
    (tmp_path / ".env").write_text("ARK_API_KEY=secret\n", encoding="utf-8")
    (sdir / "secret.txt").write_text("not a media file\n", encoding="utf-8")

    server = create_review_server(
        stories_root=stories_root,
        workspace_root=tmp_path,
        host="127.0.0.1",
        port=0,
    )
    base, thread = _start_server(server)
    try:
        # Pure-Python 3-tab dashboard HTML
        with urllib.request.urlopen(f"{base}/", timeout=5) as resp:
            assert resp.status == 200
            html = resp.read().decode("utf-8")
            assert "CineForge Review Studio" in html
            assert "运行监控" in html
            assert "项目资产" in html
            assert "项目看片" in html
            assert "<dialog" in html and 'closedby="any"' in html

        # Unknown route returns 404 (no SPA fallback)
        with pytest.raises(urllib.error.HTTPError) as exc_404:
            urllib.request.urlopen(f"{base}/nonexistent-page", timeout=5)
        assert exc_404.value.code == 404

        # Workspace asset aggregator spans stories/, library/, swaps/ and excludes .env / .txt
        with urllib.request.urlopen(f"{base}/api/workspace/assets", timeout=5) as resp:
            ws_data = json.loads(resp.read().decode("utf-8"))
            assert ws_data["total"] == 3
            rels = {item["rel_path"] for item in ws_data["items"]}
            assert rels == {
                "stories/spa_demo/assets/characters/cat.png",
                "library/voices/gugu/warm.wav",
                "swaps/loras/hero_lora.safetensors",
            }
            assert ws_data["counts_by_category"]["characters"] == 1
            assert ws_data["counts_by_category"]["audio"] == 1
            assert ws_data["counts_by_category"]["loras"] == 1

        # Filter by category and query
        with urllib.request.urlopen(f"{base}/api/workspace/assets?category=loras", timeout=5) as resp:
            loras_data = json.loads(resp.read().decode("utf-8"))
            assert loras_data["total"] == 1
            assert loras_data["items"][0]["name"] == "hero_lora.safetensors"

        with urllib.request.urlopen(f"{base}/api/workspace/assets?q=warm", timeout=5) as resp:
            q_data = json.loads(resp.read().decode("utf-8"))
            assert q_data["total"] == 1
            assert q_data["items"][0]["scope"] == "library"

        # Workspace media serving: 200 and 206 Range
        with urllib.request.urlopen(f"{base}/api/workspace/media/stories/spa_demo/assets/characters/cat.png", timeout=5) as resp:
            assert resp.status == 200
            assert resp.headers.get("Content-Type", "").startswith("image/png")

        range_req = urllib.request.Request(
            f"{base}/api/workspace/media/swaps/loras/hero_lora.safetensors",
            headers={"Range": "bytes=0-9"},
        )
        with urllib.request.urlopen(range_req, timeout=5) as resp:
            assert resp.status == 206
            assert resp.read() == b"fake-lora-"

        # Block traversal, dotfiles, and non-media files with 403
        for blocked in (
            "%2e%2e/.env",
            "stories/../../.env",
            ".env",
            "stories/spa_demo/secret.txt",
            "stories/spa_demo/storyboard.json",
        ):
            with pytest.raises(urllib.error.HTTPError) as exc_blk:
                urllib.request.urlopen(f"{base}/api/workspace/media/{blocked}", timeout=5)
            assert exc_blk.value.code == 403, f"Expected 403 for {blocked}, got {exc_blk.value.code}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)

    # CLI help check
    runner = CliRunner()
    res = runner.invoke(app, ["ui", "--help"])
    assert res.exit_code == 0, res.stdout
    assert "--stories-dir" in res.stdout
    assert "--port" in res.stdout


def test_parse_active_sessions_filters_colab_empty_messages() -> None:
    assert _parse_active_sessions("[colab] No active sessions found on server.") == []
    assert _parse_active_sessions("No active sessions.\n") == []
    sample = (
        "Name       GPU   Status\n"
        "------------------------\n"
        "h3-studio  G4    RUNNING\n"
    )
    assert _parse_active_sessions(sample) == ["h3-studio  G4    RUNNING"]


def test_stability_connection_close_error_suppression_malformed_story_and_port_in_use(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    stories_root = tmp_path / "stories"
    # 1. Malformed storyboard placed alphabetically BEFORE valid story
    bad_dir = stories_root / "aaa_broken"
    bad_dir.mkdir(parents=True)
    (bad_dir / "storyboard.json").write_text("{not valid json", encoding="utf-8")
    (bad_dir / "storyboard_bad_schema.json").write_text(json.dumps({"story_id": "bad"}), encoding="utf-8")

    # 2. Valid story with missing asset ref (should still list cleanly) + rendered clip
    good_dir = stories_root / "zzz_good"
    (good_dir / "renders").mkdir(parents=True)
    sb = Storyboard(
        story_id="zzz_good",
        title="Good Story",
        shots=[Shot(id="shot_01", mode="t2va", duration_sec=4.0, prompt="integrated_multimodal_description: [Shot 1] Ok.")],
    )
    (good_dir / "storyboard.json").write_text(json.dumps(sb.model_dump(mode="json")), encoding="utf-8")
    _make_sample_mp4(good_dir / "renders" / "shot_01.mp4", dur_sec=0.5)

    server = create_review_server(stories_root=stories_root, host="127.0.0.1", port=0)
    port = server.server_address[1]
    base, thread = _start_server(server)
    try:
        # /api/stories skips malformed storyboards and picks valid default_key
        with urllib.request.urlopen(f"{base}/api/stories", timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            assert [s["key"] for s in data["stories"]] == ["zzz_good"]
            assert data["default_key"] == "zzz_good"

        # Media responses send Connection: close on both 200 and 206 Range
        with urllib.request.urlopen(f"{base}/api/stories/zzz_good/media/renders/shot_01.mp4", timeout=5) as resp:
            assert resp.status == 200
            assert (resp.headers.get("Connection") or "").lower() == "close"

        range_req = urllib.request.Request(
            f"{base}/api/stories/zzz_good/media/renders/shot_01.mp4",
            headers={"Range": "bytes=0-127"},
        )
        with urllib.request.urlopen(range_req, timeout=5) as resp:
            assert resp.status == 206
            assert (resp.headers.get("Connection") or "").lower() == "close"

        # _StudioHTTPServer.handle_error silently suppresses client-disconnect errors
        capsys.readouterr()
        for err_cls in (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError):
            try:
                raise err_cls("simulated client disconnect")
            except err_cls:
                server.handle_error(None, ("127.0.0.1", 12345))
        captured = capsys.readouterr()
        assert captured.err == "" and captured.out == ""

        # serve_review_ui raises a friendly RuntimeError when port is already occupied
        with pytest.raises(RuntimeError) as exc_info:
            serve_review_ui(stories_root=stories_root, host="127.0.0.1", port=port, open_browser=False)
        msg = str(exc_info.value)
        assert str(port) in msg and "--port" in msg
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)
