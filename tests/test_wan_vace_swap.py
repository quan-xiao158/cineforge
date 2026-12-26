"""Focused unit tests for native ComfyUI Wan2.1 VACE 14B head-inpaint face-swap pipeline."""

from __future__ import annotations

import ast
import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image
from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.media import ffmpeg_bin
from h3studio.wan_vace_swap import (
    WanVaceBatchManifest,
    WanVaceFaceSwapConfig,
    _parse_marker_json,
    build_wan_vace_chunk_prompt,
    generate_vace_bootstrap_script,
    generate_vace_runner_script,
    run_wan_vace_face_swap,
    run_wan_vace_face_swap_batch,
)


def _make_tiny_video(path: Path, width: int = 320, height: int = 180) -> Path:
    cmd = [
        ffmpeg_bin(), "-y", "-v", "error",
        "-f", "lavfi", "-i", f"color=c=navy:s={width}x{height}:r=16:d=0.5",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path),
    ]
    subprocess.run(cmd, check=True)
    return path


def test_build_wan_vace_chunk_prompt_wiring() -> None:
    cfg = WanVaceFaceSwapConfig(
        job_id="vace_test",
        video="src.mp4",
        lora_path="gugugaga_face.safetensors",
        face_ref="ref.png",
        trigger_word="gugugaga_face",
        steps=25,
        cfg=4.5,
        shift=8.0,
        lora_strength=0.9,
    )
    g = build_wan_vace_chunk_prompt(
        cfg,
        remote_ctrl_video="ctrl.mp4",
        remote_mask_video="mask.mp4",
        remote_ref_image="ref.png",
        remote_lora_name="gugugaga_face.safetensors",
        width=1024,
        height=560,
        length=80,
        chunk_seed=42,
        filename_prefix="vace_swap/test",
    )
    assert len(g) == 19
    assert g["1"]["class_type"] == "UNETLoader"
    assert g["1"]["inputs"]["unet_name"] == "wan2.1_vace_14B_fp16.safetensors"
    assert g["2"]["class_type"] == "LoraLoaderModelOnly"
    assert g["2"]["inputs"]["model"] == ["1", 0]
    assert g["2"]["inputs"]["lora_name"] == "gugugaga_face.safetensors"
    assert g["3"]["class_type"] == "ModelSamplingSD3"
    assert g["3"]["inputs"]["model"] == ["2", 0]
    assert g["14"]["class_type"] == "WanVaceToVideo"
    assert g["14"]["inputs"]["length"] == 81  # aligned 4k+1
    assert g["14"]["inputs"]["control_video"] == ["9", 0]
    assert g["14"]["inputs"]["control_masks"] == ["12", 0]
    assert g["14"]["inputs"]["reference_image"] == ["13", 0]
    assert g["15"]["class_type"] == "KSampler"
    assert g["15"]["inputs"]["model"] == ["3", 0]
    assert g["15"]["inputs"]["positive"] == ["14", 0]
    assert g["15"]["inputs"]["negative"] == ["14", 1]
    assert g["15"]["inputs"]["latent_image"] == ["14", 2]
    assert g["16"]["class_type"] == "TrimVideoLatent"
    assert g["16"]["inputs"]["samples"] == ["15", 0]
    assert g["16"]["inputs"]["trim_amount"] == ["14", 3]
    assert g["17"]["class_type"] == "VAEDecode"
    assert g["19"]["class_type"] == "SaveVideo"


def test_generated_vace_scripts_parse_and_contain_key_logic() -> None:
    boot = generate_vace_bootstrap_script()
    ast.parse(boot)
    assert "wan2.1_vace_14B_fp16.safetensors" in boot
    assert "VACE_BOOTSTRAP_STATE=" in boot
    assert '"lora_ready": bool(lora_ready)' in boot
    assert "--prefer-binary" in boot
    assert "wan_lora_models" in boot
    assert "ThreadPoolExecutor" in boot
    assert "os.symlink" in boot
    assert '"uv"' in boot
    assert "/content/drive/MyDrive/cineforge/loras" in boot

    boot_hf = generate_vace_bootstrap_script(
        lora_name="gugugaga_face.safetensors",
        lora_hf="user/repo/gugugaga_face.safetensors",
    )
    ast.parse(boot_hf)
    assert '"repo_id": "user/repo"' in boot_hf
    assert '"filename": "gugugaga_face.safetensors"' in boot_hf

    with pytest.raises(ValueError, match="Invalid lora_hf spec"):
        WanVaceFaceSwapConfig(
            job_id="vace_bad_hf",
            video="src.mp4",
            lora_path="gugugaga_face.safetensors",
            lora_hf="not-a-valid-spec",
            face_ref="ref.png",
        )

    cfg = WanVaceFaceSwapConfig(
        job_id="vace_parse",
        video="src.mp4",
        lora_path="gugugaga_face.safetensors",
        face_ref="ref.png",
        target_point=(0.365, 0.43),
    )
    runner = generate_vace_runner_script(
        cfg,
        attempt_id="a1b2c3",
        remote_video_name="src.mp4",
        remote_ref_name="ref.png",
        remote_lora_name="gugugaga_face.safetensors",
        width=1024,
        height=560,
        total_frames=120,
    )
    tree = ast.parse(runner)
    assert "os.waitpid" in runner
    assert "/proc/{pid}/stat" in runner
    # Extract and parse embedded WORKER_CODE string to catch escaping typos
    worker_code = None
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == "WORKER_CODE" for t in node.targets
        ):
            worker_code = ast.literal_eval(node.value)
            break
    assert worker_code is not None
    ast.parse(worker_code)
    assert "ctrl_chunk[active_region] = 128" in worker_code
    assert "mask_chunk[:lock_n] = 0" in worker_code
    assert "masks_soft" in worker_code
    assert "VACE_SWAP_DONE=" in runner
    assert 'json.dumps(json.loads(RESULT_PATH.read_text(encoding="utf-8")))' in runner
    assert '"poll_window_sec": 20' in runner
    assert "/content/comfyui_vace.log" in runner
    assert '"comfy_progress"' in runner


def test_parse_marker_json_single_and_multiline() -> None:
    single = 'noise\nVACE_SWAP_DONE={"chunks": 1, "total_frames": 35}\n'
    assert _parse_marker_json(single, "VACE_SWAP_DONE=") == {"chunks": 1, "total_frames": 35}

    multi = (
        'log line\nVACE_SWAP_DONE={\n'
        '  "output_video": "/content/vace_outputs/test_raw.mp4",\n'
        '  "tracked_frames": 35,\n'
        '  "total_frames": 35,\n'
        '  "chunks": 1,\n'
        '  "elapsed_s": 316.2\n'
        '}\n'
    )
    parsed = _parse_marker_json(multi, "VACE_SWAP_DONE=")
    assert parsed is not None
    assert parsed["output_video"] == "/content/vace_outputs/test_raw.mp4"
    assert parsed["tracked_frames"] == 35
    assert parsed["elapsed_s"] == 316.2


def test_vace_dry_run_and_cli(tmp_path: Path) -> None:
    vid = _make_tiny_video(tmp_path / "src.mp4")
    ref = tmp_path / "ref.png"
    Image.new("RGB", (256, 256), (120, 100, 90)).save(ref, format="PNG")
    lora = tmp_path / "gugugaga_face.safetensors"

    cfg = WanVaceFaceSwapConfig(
        job_id="vace_dry",
        video=str(vid),
        lora_path=str(lora),
        face_ref=str(ref),
    )
    res = run_wan_vace_face_swap(cfg, tmp_path / "swaps", dry_run=True)
    assert res["dry_run"] is True
    assert Path(res["padded_ref_png"]).is_file()
    with Image.open(res["padded_ref_png"]) as im:
        assert im.size == (res["width"], res["height"])
    assert Path(res["graph_json"]).is_file()
    assert Path(res["bootstrap_script"]).is_file()
    assert Path(res["runner_script"]).is_file()

    # Non-dry-run must reject missing LoRA file
    with pytest.raises(FileNotFoundError, match="LoRA file not found"):
        run_wan_vace_face_swap(cfg, tmp_path / "swaps", dry_run=False)

    runner = CliRunner()
    cli_res = runner.invoke(
        app,
        [
            "face-swap",
            "--job-id", "vace_cli_dry",
            "--video", str(vid),
            "--lora", str(lora),
            "--lora-hf", "user/repo:loras/gugugaga_face.safetensors",
            "--face-ref", str(ref),
            "--target-point", "0.4,0.5",
            "--swaps-dir", str(tmp_path / "swaps"),
            "--dry-run",
        ],
    )
    assert cli_res.exit_code == 0, cli_res.output
    assert "VACE face-swap dry-run ready:" in cli_res.output


def test_vace_voice_ref_dry_run_and_cli(tmp_path: Path) -> None:
    vid = _make_tiny_video(tmp_path / "src_v.mp4")
    ref = tmp_path / "ref_v.png"
    Image.new("RGB", (256, 256), (120, 100, 90)).save(ref, format="PNG")
    lora = tmp_path / "gugugaga_face.safetensors"
    missing_voice = tmp_path / "missing.wav"
    voice_ref = tmp_path / "voice.wav"
    voice_ref.write_bytes(b"fake-wav")

    cfg_missing = WanVaceFaceSwapConfig(
        job_id="vace_voice_missing",
        video=str(vid),
        lora_path=str(lora),
        face_ref=str(ref),
        voice_ref=str(missing_voice),
    )
    with pytest.raises(FileNotFoundError, match="Voice reference file not found"):
        run_wan_vace_face_swap(cfg_missing, tmp_path / "swaps", dry_run=True)

    cfg = WanVaceFaceSwapConfig(
        job_id="vace_voice_dry",
        video=str(vid),
        lora_path=str(lora),
        face_ref=str(ref),
        voice_ref=str(voice_ref),
        voice_steps=30,
        voice_pitch_shift=2,
    )
    res = run_wan_vace_face_swap(cfg, tmp_path / "swaps", dry_run=True)
    voice_py = Path(res["voice_swap_script"])
    assert voice_py.is_file()
    voice_src = voice_py.read_text(encoding="utf-8")
    ast.parse(voice_src)
    assert "WAN_VOICE_SWAP_DONE=" in voice_src
    assert "vace_vace_voice_dry_voice_ref.wav" in voice_src

    runner = CliRunner()
    cli_res = runner.invoke(
        app,
        [
            "face-swap",
            "--job-id", "vace_cli_voice",
            "--video", str(vid),
            "--lora", str(lora),
            "--lora-hf", "user/repo:loras/gugugaga_face.safetensors",
            "--face-ref", str(ref),
            "--voice-ref", str(voice_ref),
            "--voice-no-bg",
            "--voice-steps", "20",
            "--voice-pitch", "1",
            "--voice-speech",
            "--swaps-dir", str(tmp_path / "swaps"),
            "--dry-run",
        ],
    )
    assert cli_res.exit_code == 0, cli_res.output
    assert "Voice swap script:" in cli_res.output


def test_vace_batch_manifest_and_cli_dry_run(tmp_path: Path) -> None:
    (tmp_path / "clips").mkdir()
    vid_a = _make_tiny_video(tmp_path / "clips" / "a.mp4")
    vid_b = _make_tiny_video(tmp_path / "clips" / "b.mp4")
    ref = tmp_path / "ref.png"
    Image.new("RGB", (256, 256), (120, 100, 90)).save(ref, format="PNG")
    lora = tmp_path / "gugugaga_face.safetensors"
    lora.write_bytes(b"fake-lora")

    manifest_path = tmp_path / "batch_jobs.json"
    manifest_data = {
        "batch_id": "hongli_batch",
        "defaults": {
            "lora_path": "gugugaga_face.safetensors",
            "face_ref": "ref.png",
            "trigger_word": "gugugaga_face",
            "steps": 20,
        },
        "jobs": [
            {"job_id": "shot_a", "video": "clips/a.mp4", "target_point": [0.3, 0.4]},
            {"job_id": "shot_b", "video": str(vid_b), "steps": 30},
            {"job_id": "shot_off", "video": "clips/a.mp4", "enabled": False},
        ],
    }
    manifest_path.write_text(json.dumps(manifest_data), encoding="utf-8")

    manifest = WanVaceBatchManifest.model_validate_json(manifest_path.read_text(encoding="utf-8"))
    resolved = manifest.resolve_configs(manifest_path.parent)
    assert [c.job_id for c in resolved] == ["shot_a", "shot_b"]
    assert resolved[0].video == str(vid_a.resolve())
    assert resolved[0].lora_path == str(lora.resolve())
    assert resolved[0].steps == 20
    assert resolved[1].steps == 30

    only_off = manifest.resolve_configs(manifest_path.parent, only_jobs={"shot_off"})
    assert [c.job_id for c in only_off] == ["shot_off"]

    with pytest.raises(ValueError, match="Duplicate job_id"):
        WanVaceBatchManifest(
            batch_id="dup",
            jobs=[
                {"job_id": "same", "video": "a.mp4"},
                {"job_id": "same", "video": "b.mp4"},
            ],
        )

    runner = CliRunner()
    cli_res = runner.invoke(
        app,
        [
            "face-swap-batch",
            "--manifest", str(manifest_path),
            "--swaps-dir", str(tmp_path / "swaps"),
            "--dry-run",
        ],
    )
    assert cli_res.exit_code == 0, cli_res.output
    summary_file = tmp_path / "swaps" / "hongli_batch" / "batch_summary.json"
    assert summary_file.is_file()
    summary = json.loads(summary_file.read_text(encoding="utf-8"))
    assert summary["counts"]["dry_run"] == 2
    assert "hongli_batch" in cli_res.output


def test_vace_batch_nonstop_single_session_and_resume(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import h3studio.wan_vace_swap as mod

    vid1 = _make_tiny_video(tmp_path / "s1.mp4")
    vid2 = _make_tiny_video(tmp_path / "s2.mp4")
    vid3 = _make_tiny_video(tmp_path / "s3.mp4")
    vid4 = _make_tiny_video(tmp_path / "s4.mp4")
    ref = tmp_path / "ref.png"
    Image.new("RGB", (256, 256), (120, 100, 90)).save(ref, format="PNG")
    lora = tmp_path / "gugugaga_face.safetensors"
    lora.write_bytes(b"fake-lora")

    swaps_root = tmp_path / "swaps"
    # Pre-populate shot_done to verify resume skip
    done_dir = swaps_root / "shot_done" / "final"
    done_dir.mkdir(parents=True)
    (done_dir / "shot_done.mp4").write_bytes(b"done")
    (done_dir / "vace_manifest.json").write_text("{}", encoding="utf-8")

    manifest_path = tmp_path / "batch.json"
    manifest_path.write_text(
        json.dumps({
            "batch_id": "nonstop_test",
            "defaults": {"lora_path": str(lora), "face_ref": str(ref)},
            "jobs": [
                {"job_id": "shot_done", "video": str(vid1)},
                {"job_id": "shot_ok1", "video": str(vid2)},
                {"job_id": "shot_fail", "video": str(vid3)},
                {"job_id": "shot_ok2", "video": str(vid4)},
            ],
        }),
        encoding="utf-8",
    )

    events = {"guard_enters": 0, "bootstraps": 0, "lora_uploads": 0, "runs": []}

    class _FakeGuard:
        def __init__(self, **kwargs):
            self.allocated_gpu = kwargs.get("gpu", "G4")

        def __enter__(self):
            events["guard_enters"] += 1
            return self

        def __exit__(self, exc_type, exc, tb):
            return None

    def _fake_exec(session_name: str, script_path: Path, timeout: int = 0):
        if script_path.name == "vace_bootstrap.py":
            events["bootstraps"] += 1
            return SimpleNamespace(
                stdout='VACE_BOOTSTRAP_STATE={"gpu":"RTX PRO 6000","vram_gb":96.0,"lora_ready":true,"save_video_info":{}}\n',
                stderr="",
            )
        job_id = script_path.parent.parent.name
        events["runs"].append(job_id)
        if job_id == "shot_fail":
            return SimpleNamespace(stdout="VACE_SWAP_FAILED=oom on chunk 0\n", stderr="")
        return SimpleNamespace(
            stdout=(
                'VACE_SWAP_DONE={"output_video":"/content/out.mp4",'
                '"mask_preview_png":"/content/mask.png","tracked_frames":8,"total_frames":8,"chunks":1,"elapsed_s":1.2}\n'
            ),
            stderr="",
        )

    def _fake_upload(session_name: str, local_path: Path, remote_path: str):
        if "models/loras/" in remote_path:
            events["lora_uploads"] += 1

    def _fake_download(session_name: str, remote_path: str, local_path: Path):
        local_path.parent.mkdir(parents=True, exist_ok=True)
        local_path.write_bytes(b"fake")

    def _fake_mux(raw_mp4: Path, prepared_mp4: Path, final_mp4: Path, **kwargs):
        final_mp4.write_bytes(b"final")

    def _fake_review(prepared_mp4: Path, final_mp4: Path, review_dir: Path, job_id: str, side_by_side: bool = True):
        return {"compare_mp4": None, "contact_png": None}

    monkeypatch.setattr(mod, "check_auth_nonblocking", lambda: {"authenticated": True, "reason": "ok"})
    monkeypatch.setattr(mod, "ColabSessionGuard", _FakeGuard)
    monkeypatch.setattr(mod, "exec_python_file", _fake_exec)
    monkeypatch.setattr(mod, "upload_file", _fake_upload)
    monkeypatch.setattr(mod, "download_file", _fake_download)
    monkeypatch.setattr(mod, "mux_original_audio", _fake_mux)
    monkeypatch.setattr(mod, "build_swap_review_artifacts", _fake_review)

    summary = run_wan_vace_face_swap_batch(
        manifest_path,
        swaps_root,
        gpu="G4",
        auto_stop=False,
        continue_on_error=True,
    )
    assert events["guard_enters"] == 1
    assert events["bootstraps"] == 1
    assert events["lora_uploads"] == 0
    assert events["runs"] == ["shot_ok1", "shot_fail", "shot_ok2"]
    assert summary["counts"] == {"done": 2, "skipped": 1, "failed": 1, "dry_run": 0}
    saved = json.loads((swaps_root / "nonstop_test" / "batch_summary.json").read_text(encoding="utf-8"))
    assert saved["counts"] == {"done": 2, "skipped": 1, "failed": 1, "dry_run": 0}
    assert (swaps_root / "shot_ok2" / "final" / "vace_manifest.json").is_file()
