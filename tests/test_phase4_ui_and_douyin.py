"""Tests for Phase 4: local Review Studio HTTP server, Douyin video bridge, and publisher alerts/discovery."""

from __future__ import annotations

import importlib.util
import json
import subprocess
import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from PIL import Image
from typer.testing import CliRunner

from h3studio.audio_studio import write_wav_float32
from h3studio.cli import app
from h3studio.media import file_sha256
from h3studio.models import Shot, Storyboard
from h3studio.publish_bridge import queue_story_for_douyin, select_best_cover_frame
from h3studio.takes import record_shot_take
from h3studio.ui_server import create_review_server


def _make_sample_mp4(out_mp4: Path, color: str = "navy", dur_sec: float = 1.2) -> Path:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    wav_tmp = out_mp4.with_suffix(".tmp.wav")
    sr = 24000
    t = np.arange(int(round(dur_sec * sr)), dtype=np.float32) / float(sr)
    write_wav_float32(wav_tmp, np.sin(2 * np.pi * 240 * t) * 0.2, sr)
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


def _load_publisher_module() -> Any:
    pub_path = Path(__file__).resolve().parent.parent / "douyin_pipeline" / "publisher.py"
    spec = importlib.util.spec_from_file_location("douyin_publisher_mod", pub_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_review_ui_server_range_traversal_decision_pick_and_edit_plan(tmp_path: Path) -> None:
    story_dir = tmp_path / "ui_story"
    (story_dir / "renders").mkdir(parents=True)
    (story_dir / "review").mkdir(parents=True)
    Image.new("RGB", (640, 240), (40, 50, 70)).save(story_dir / "review" / "seam_shot_01__shot_02.png")

    sb = Storyboard(
        story_id="ui_story",
        title="UI Test Story",
        aspect="9:16",
        shots=[
            Shot(id="shot_01", mode="t2va", duration_sec=4.0, prompt="first shot"),
            Shot(id="shot_02", mode="t2va", duration_sec=4.0, prompt="second shot"),
        ],
    )
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    # Create 2 takes so /api/pick can revert from take_002 to take_001
    t1_src = _make_sample_mp4(tmp_path / "t1.mp4", dur_sec=0.8)
    t1_sha = file_sha256(t1_src)
    record_shot_take(story_dir, "ui_story", sb.shots[0], t1_src, backend="colab_h3")

    t2_src = _make_sample_mp4(tmp_path / "t2.mp4", dur_sec=1.2)
    record_shot_take(story_dir, "ui_story", sb.shots[0], t2_src, backend="colab_h3")

    server = create_review_server(sb_path, host="127.0.0.1", port=0)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{port}"

    try:
        # GET /
        with urllib.request.urlopen(f"{base}/", timeout=5) as resp:
            assert resp.status == 200
            html = resp.read().decode("utf-8")
            assert "CineForge Review Studio" in html

        # GET /api/state
        with urllib.request.urlopen(f"{base}/api/state", timeout=5) as resp:
            state = json.loads(resp.read().decode("utf-8"))
            assert state["story_id"] == "ui_story"
            assert len(state["shots"]) == 2
            assert state["shots"][0]["active_take"] == "take_002"
            assert state["seams"] == ["review/seam_shot_01__shot_02.png"]

        # GET /media with HTTP Range -> 206 Partial Content
        req = urllib.request.Request(f"{base}/media/renders/shot_01.mp4", headers={"Range": "bytes=0-511"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            assert resp.status == 206
            body = resp.read()
            assert len(body) == 512
            assert resp.headers.get("Content-Range", "").startswith("bytes 0-511/")

        # Path traversal attempt -> 403
        with pytest.raises(urllib.error.HTTPError) as exc_info:
            urllib.request.urlopen(f"{base}/media/../../etc/passwd", timeout=5)
        assert exc_info.value.code == 403

        # POST /api/decision -> persists review/decisions.json & reshoot command
        dec_req = urllib.request.Request(
            f"{base}/api/decision",
            data=json.dumps({"shot_id": "shot_01", "status": "reroll", "note": "hand jitter"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(dec_req, timeout=5) as resp:
            dec_data = json.loads(resp.read().decode("utf-8"))
            assert "--shots shot_01" in dec_data["reshoot_command"]
            assert (story_dir / "review" / "decisions.json").is_file()

        # POST /api/pick -> switches active render back to take_001
        pick_req = urllib.request.Request(
            f"{base}/api/pick",
            data=json.dumps({"shot_id": "shot_01", "take_id": "take_001"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(pick_req, timeout=5) as resp:
            picked_state = json.loads(resp.read().decode("utf-8"))
            assert picked_state["shots"][0]["active_take"] == "take_001"
            assert file_sha256(story_dir / "renders" / "shot_01.mp4") == t1_sha

        # POST /api/edit-plan -> validates & saves edit_plan.json
        plan_json = json.dumps({"story_id": "ui_story", "clips": [{"shot_id": "shot_01"}]})
        plan_req = urllib.request.Request(
            f"{base}/api/edit-plan",
            data=json.dumps({"content": plan_json}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(plan_req, timeout=5) as resp:
            assert resp.status == 200
            assert (story_dir / "edit_plan.json").is_file()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def test_cover_selector_and_queue_story_for_douyin(tmp_path: Path) -> None:
    story_dir = tmp_path / "stories" / "demo_dy"
    (story_dir / "final").mkdir(parents=True)
    mp4 = _make_sample_mp4(story_dir / "final" / "demo_dy_master.mp4", dur_sec=1.5)
    sb = Storyboard(story_id="demo_dy", title="测试标题视频", shots=[Shot(id="shot_01", mode="t2va", prompt="hi")])
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    cover = select_best_cover_frame(mp4, tmp_path / "cover.png", title_banner="考研上岸啦")
    assert cover.is_file()
    with Image.open(cover) as im:
        assert im.mode == "RGB" and im.size == (320, 240)

    q_root = tmp_path / "dy_queue"
    queued = queue_story_for_douyin(
        sb_path,
        title="咕咕嘎嘎测试",
        caption="加油！",
        tags=["咕咕嘎嘎"],
        queue_root=q_root,
    )
    qdir = Path(queued["queue_dir"])
    assert (qdir / "video.mp4").is_file()
    assert (qdir / "cover.png").is_file()
    meta = json.loads((qdir / "meta.json").read_text(encoding="utf-8"))
    assert meta["type"] == "video" and meta["title"] == "咕咕嘎嘎测试"


def test_douyin_publisher_discovery_and_feishu_webhook(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    pub = _load_publisher_module()
    q_dir = tmp_path / "queue"
    q_dir.mkdir()
    monkeypatch.setattr(pub, "QUEUE_DIR", q_dir)

    # Single-image item
    Image.new("RGB", (64, 64), (10, 20, 30)).save(q_dir / "01_single.png")
    (q_dir / "01_single.json").write_text(json.dumps({"title": "Single"}), encoding="utf-8")

    # Multi-image folder item
    multi = q_dir / "02_multi"
    multi.mkdir()
    Image.new("RGB", (64, 64), (40, 50, 60)).save(multi / "a.png")
    Image.new("RGB", (64, 64), (70, 80, 90)).save(multi / "b.png")
    (multi / "meta.json").write_text(json.dumps({"title": "Multi"}), encoding="utf-8")

    # Video folder item
    vid = q_dir / "03_video"
    vid.mkdir()
    _make_sample_mp4(vid / "video.mp4", dur_sec=0.5)
    Image.new("RGB", (64, 64), (90, 80, 70)).save(vid / "cover.png")
    (vid / "meta.json").write_text(json.dumps({"type": "video", "title": "Video", "cover": "cover.png"}), encoding="utf-8")

    items = pub.discover_queue_items()
    assert [it["kind"] for it in items] == ["single", "folder", "video"]
    assert items[2]["video"].name == "video.mp4"
    assert items[2]["cover"].name == "cover.png"

    # Webhook alert format check (mocked urlopen)
    captured: dict[str, Any] = {}

    class _FakeResp:
        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    def _fake_urlopen(req: urllib.request.Request, timeout: int = 8) -> _FakeResp:
        captured["url"] = req.full_url
        captured["body"] = json.loads(req.data.decode("utf-8"))
        return _FakeResp()

    monkeypatch.setattr(pub, "_notify_macos", lambda *args: None)
    monkeypatch.setattr(pub.urllib.request, "urlopen", _fake_urlopen)
    monkeypatch.setenv("DOUYIN_ALERT_WEBHOOK_URL", "https://open.feishu.cn/open-apis/bot/v2/hook/test")
    pub._send_alert("测试标题", "测试内容")
    assert captured["body"]["msg_type"] == "text"
    assert "测试标题" in captured["body"]["content"]["text"]


def test_cli_phase4_commands(tmp_path: Path) -> None:
    runner = CliRunner()
    r_ui = runner.invoke(app, ["ui", "--help"])
    assert r_ui.exit_code == 0 and "--port" in r_ui.stdout

    story_dir = tmp_path / "cli_dy"
    _make_sample_mp4(story_dir / "final" / "cli_dy_master.mp4", dur_sec=0.8)
    sb = Storyboard(story_id="cli_dy", title="CLI Video", shots=[Shot(id="shot_01", mode="t2va", prompt="hi")])
    sb_path = story_dir / "storyboard.json"
    sb_path.write_text(json.dumps(sb.model_dump(mode="json"), indent=2, ensure_ascii=False), encoding="utf-8")

    r_q = runner.invoke(
        app,
        ["queue-douyin", str(sb_path), "--title", "测试入队", "--tag", "AI短剧", "--queue-dir", str(tmp_path / "q")],
    )
    assert r_q.exit_code == 0, r_q.stdout
    assert "Queued Douyin video post:" in r_q.stdout
