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
    WanVaceFaceSwapConfig,
    _parse_marker_json,
    build_wan_vace_chunk_prompt,
    generate_vace_bootstrap_script,
    generate_vace_runner_script,
    run_wan_vace_face_swap,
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
