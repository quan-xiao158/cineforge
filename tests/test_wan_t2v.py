"""Unit & integration tests for standalone Wan2.2-T2V-A14B dual-expert LoRA CLI workflow."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.media import ffmpeg_bin
from h3studio.wan_t2v import (
    DEFAULT_WAN_T2V_NEGATIVE_PROMPT,
    WAN_T2V_ASPECT_PRESETS,
    WanT2VJob,
    build_wan_t2v_comfy_prompt,
    generate_wan_t2v_bootstrap_script,
    generate_wan_t2v_render_script,
    required_wan_t2v_weights,
    resolve_t2v_lora_sources,
    resolve_wan_t2v_quant_key,
    run_wan_t2v,
    slugify_t2v_job_id,
)


def _make_sample_video(path: Path, *, width: int = 160, height: int = 288, duration: float = 1.0) -> Path:
    subprocess.run(
        [
            ffmpeg_bin(),
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc=duration={duration}:size={width}x{height}:rate=16",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return path


def test_wan_t2v_schema_defaults_and_presets() -> None:
    for tier, mapping in WAN_T2V_ASPECT_PRESETS.items():
        for aspect, (w, h) in mapping.items():
            assert w % 16 == 0 and h % 16 == 0, f"{tier} {aspect} not /16: {w}x{h}"

    hq = WanT2VJob(job_id="snow_01", prompt="qinghe_face, snow")
    assert hq.effective_dimensions() == (720, 1280)
    assert hq.effective_frames() == 81
    assert hq.effective_steps() == 20
    assert hq.effective_split_step() == 10
    assert hq.effective_cfg() == 3.5
    assert hq.negative_prompt == DEFAULT_WAN_T2V_NEGATIVE_PROMPT

    fast = WanT2VJob(job_id="snow_turbo", prompt="qinghe_face, snow", aspect="16:9", resolution="480p", turbo=True)
    assert fast.effective_dimensions() == (832, 480)
    assert fast.effective_steps() == 4
    assert fast.effective_split_step() == 2
    assert fast.effective_cfg() == 1.0

    assert resolve_wan_t2v_quant_key("auto", gpu="G4") == "fp16"
    assert resolve_wan_t2v_quant_key("auto", gpu="A100") == "fp8"
    assert slugify_t2v_job_id("hello", name="qinghe snow!") == "qinghe_snow"
    assert slugify_t2v_job_id("雪落红墙").startswith("t2v_")

    with pytest.raises(ValueError):
        WanT2VJob(job_id="bad_w", prompt="x", width=720)
    with pytest.raises(ValueError):
        WanT2VJob(job_id="bad_mod", prompt="x", width=700, height=1280)
    with pytest.raises(ValueError):
        WanT2VJob(job_id="bad_f", prompt="x", frames=80)
    with pytest.raises(ValueError):
        WanT2VJob(job_id="bad_split", prompt="x", steps=10, split_step=10)


def test_wan_t2v_weights_use_wan21_vae() -> None:
    hq = WanT2VJob(job_id="w_hq", prompt="test", turbo=False)
    paths_hq = [w["comfy_path"] for w in required_wan_t2v_weights(hq, "fp16")]
    assert "diffusion_models/wan2.2_t2v_high_noise_14B_fp16.safetensors" in paths_hq
    assert "diffusion_models/wan2.2_t2v_low_noise_14B_fp16.safetensors" in paths_hq
    assert "vae/wan_2.1_vae.safetensors" in paths_hq
    assert not any("wan2.2_vae" in p for p in paths_hq)
    assert not any("lightx2v" in p for p in paths_hq)

    turbo = WanT2VJob(job_id="w_turbo", prompt="test", turbo=True)
    paths_turbo = [w["comfy_path"] for w in required_wan_t2v_weights(turbo, "fp8")]
    assert "diffusion_models/wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors" in paths_turbo
    assert "loras/wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise.safetensors" in paths_turbo
    assert "loras/wan2.2_t2v_lightx2v_4steps_lora_v1.1_low_noise.safetensors" in paths_turbo


def test_resolve_t2v_lora_sources(tmp_path: Path) -> None:
    no_lora = WanT2VJob(job_id="n0", prompt="p")
    assert resolve_t2v_lora_sources(no_lora) == {"high": None, "low": None}

    lora_dir = tmp_path / "qinghe_face"
    lora_dir.mkdir()
    hi = lora_dir / "qinghe_face_high_noise.safetensors"
    lo = lora_dir / "qinghe_face_low_noise.safetensors"
    hi.write_bytes(b"hi")
    lo.write_bytes(b"lo")

    local_job = WanT2VJob(job_id="l1", prompt="p", lora_dir=str(lora_dir))
    resolved = resolve_t2v_lora_sources(local_job)
    assert resolved["high"] == {"kind": "local_file", "path": hi.resolve()}
    assert resolved["low"] == {"kind": "local_file", "path": lo.resolve()}

    override = tmp_path / "alt_low.safetensors"
    override.write_bytes(b"alt")
    ov_job = WanT2VJob(job_id="l2", prompt="p", lora_dir=str(lora_dir), lora_low=str(override))
    resolved_ov = resolve_t2v_lora_sources(ov_job)
    assert resolved_ov["high"]["path"] == hi.resolve()
    assert resolved_ov["low"]["path"] == override.resolve()

    # Ambiguous directory fails cleanly
    (lora_dir / "extra_high_noise.safetensors").write_bytes(b"dup")
    with pytest.raises(ValueError):
        resolve_t2v_lora_sources(local_job)

    # Missing directory fails cleanly
    with pytest.raises(FileNotFoundError):
        resolve_t2v_lora_sources(WanT2VJob(job_id="miss", prompt="p", lora_dir=str(tmp_path / "nope")))

    # Remote /content paths bypass local filesystem checks
    rem_job = WanT2VJob(
        job_id="r1",
        prompt="p",
        lora_dir="/content/drive/MyDrive/cineforge/loras/qinghe_face/",
        lora_high="/content/custom/hi.safetensors",
    )
    resolved_rem = resolve_t2v_lora_sources(rem_job)
    assert resolved_rem["high"] == {"kind": "remote_file", "path": "/content/custom/hi.safetensors"}
    assert resolved_rem["low"] == {
        "kind": "remote_dir",
        "dir": "/content/drive/MyDrive/cineforge/loras/qinghe_face",
        "pattern": "*_low_noise.safetensors",
    }


def test_build_wan_t2v_comfy_prompt_dual_experts() -> None:
    job = WanT2VJob(
        job_id="snow_graph",
        prompt="qinghe_face, snow turning back",
        turbo=True,
        lora_high_strength=0.8,
        lora_low_strength=0.9,
        seed=123,
    )
    graph = build_wan_t2v_comfy_prompt(
        job,
        quant="fp16",
        remote_lora_high="t2v_snow_graph_high.safetensors",
        remote_lora_low="t2v_snow_graph_low.safetensors",
    )
    by_type: dict[str, list[dict]] = {}
    for nid, node in graph.items():
        by_type.setdefault(node["class_type"], []).append({"id": nid, **node["inputs"]})

    assert len(by_type["UNETLoader"]) == 2
    assert len(by_type["LoraLoaderModelOnly"]) == 4  # 2 lightx2v + 2 character LoRAs
    assert len(by_type["ModelSamplingSD3"]) == 2
    assert by_type["CLIPLoader"][0]["type"] == "wan"
    assert by_type["VAELoader"][0]["vae_name"] == "wan_2.1_vae.safetensors"
    assert by_type["EmptyHunyuanLatentVideo"][0]["width"] == 720
    assert by_type["EmptyHunyuanLatentVideo"][0]["height"] == 1280
    assert by_type["EmptyHunyuanLatentVideo"][0]["length"] == 81

    ks = by_type["KSamplerAdvanced"]
    assert len(ks) == 2
    stage1, stage2 = ks[0], ks[1]
    assert stage1["add_noise"] == "enable"
    assert stage1["noise_seed"] == 123
    assert stage1["start_at_step"] == 0 and stage1["end_at_step"] == 2
    assert stage1["return_with_leftover_noise"] == "enable"
    assert stage2["add_noise"] == "disable"
    assert stage2["latent_image"] == [stage1["id"], 0]
    assert stage2["start_at_step"] == 2 and stage2["end_at_step"] == 4
    assert stage2["return_with_leftover_noise"] == "disable"
    assert by_type["CreateVideo"][0]["fps"] == 16.0
    assert by_type["SaveVideo"][0]["filename_prefix"] == "wan_t2v/snow_graph"


def test_generated_scripts_compile_and_contain_markers() -> None:
    job = WanT2VJob(job_id="compile_chk", prompt="qinghe_face, test", gdrive_dir="/content/drive/MyDrive/cineforge/renders")
    boot_src = generate_wan_t2v_bootstrap_script("auto", {"fp16": required_wan_t2v_weights(job, "fp16"), "fp8": required_wan_t2v_weights(job, "fp8")})
    compile(boot_src, "wan_t2v_bootstrap.py", "exec")
    assert "WAN_T2V_BOOTSTRAP_STATE=" in boot_src
    assert "/content/wan_lora_models" in boot_src

    graph = build_wan_t2v_comfy_prompt(job, quant="fp16")
    render_src = generate_wan_t2v_render_script(job.job_id, graph, attempt_id="abc123", gdrive_dir=job.gdrive_dir)
    compile(render_src, "wan_t2v_render.py", "exec")
    assert "WAN_T2V_RENDER_DONE=" in render_src
    assert "WAN_T2V_RENDER_RUNNING=" in render_src
    assert "WAN_T2V_GDRIVE_SAVED=" in render_src


def test_cli_wan_t2v_dry_run_local_and_remote(tmp_path: Path) -> None:
    runner = CliRunner()
    lora_dir = tmp_path / "loras"
    lora_dir.mkdir()
    (lora_dir / "qinghe_face_high_noise.safetensors").write_bytes(b"h")
    (lora_dir / "qinghe_face_low_noise.safetensors").write_bytes(b"l")

    res_local = runner.invoke(
        app,
        [
            "wan-t2v",
            "--prompt",
            "qinghe_face, snow turning back",
            "--name",
            "local_dry",
            "--lora-dir",
            str(lora_dir),
            "--turbo",
            "--dry-run",
            "--output-dir",
            str(tmp_path / "out"),
        ],
    )
    assert res_local.exit_code == 0, res_local.output
    assert "Wan2.2-T2V dry-run ready" in res_local.output
    graph = json.loads((tmp_path / "out" / "local_dry" / ".build" / "wan_t2v_graph.json").read_text(encoding="utf-8"))
    assert any(n["class_type"] == "KSamplerAdvanced" for n in graph.values())

    res_remote = runner.invoke(
        app,
        [
            "wan-t2v",
            "--prompt",
            "qinghe_face, crimson wall",
            "--name",
            "remote_dry",
            "--lora-dir",
            "/content/drive/MyDrive/cineforge/loras/qinghe_face",
            "--dry-run",
            "--output-dir",
            str(tmp_path / "out"),
        ],
    )
    assert res_remote.exit_code == 0, res_remote.output
    assert "remote_dry" in res_remote.output


def test_run_wan_t2v_mocked_end_to_end(tmp_path: Path) -> None:
    sample_mp4 = _make_sample_video(tmp_path / "fake_out.mp4")
    job = WanT2VJob(
        job_id="e2e_mock",
        prompt="qinghe_face, snow wall",
        lora_dir="/content/drive/MyDrive/cineforge/loras/qinghe_face",
        gdrive_dir="/content/drive/MyDrive/cineforge/renders",
    )

    class _FakeExecResult:
        def __init__(self, stdout: str) -> None:
            self.stdout = stdout
            self.stderr = ""

    exec_calls: list[str] = []
    poll_count = 0

    def _fake_exec(_session: str, script_path: Path, **_kwargs) -> _FakeExecResult:
        nonlocal poll_count
        name = script_path.name
        exec_calls.append(name)
        if name == "wan_t2v_bootstrap.py":
            return _FakeExecResult(
                'WAN_T2V_BOOTSTRAP_STATE={"effective_quant": "fp16", "save_video_info": {}}\n'
            )
        if name == "stage_t2v_lora_high.py":
            return _FakeExecResult("LORA_STAGED=REMOTE_DIR:/content/drive/MyDrive/cineforge/loras/qinghe_face/hi.safetensors\n")
        if name == "stage_t2v_lora_low.py":
            return _FakeExecResult("LORA_STAGED=REMOTE_DIR:/content/drive/MyDrive/cineforge/loras/qinghe_face/lo.safetensors\n")
        if name == "wan_t2v_render.py":
            poll_count += 1
            if poll_count == 1:
                return _FakeExecResult("WAN_T2V_RENDER_RUNNING=pid-1 elapsed=30s\n")
            return _FakeExecResult(
                "WAN_T2V_GDRIVE_SAVED=/content/drive/MyDrive/cineforge/renders/e2e_mock/e2e_mock.mp4\n"
                "WAN_T2V_RENDER_DONE=/content/wan_t2v_outputs/e2e_mock.mp4\n"
            )
        raise AssertionError(f"Unexpected script: {name}")

    def _fake_download(_session: str, _remote: str, local_dst: Path) -> Path:
        local_dst.write_bytes(sample_mp4.read_bytes())
        return local_dst

    with (
        patch("h3studio.wan_t2v.check_auth_nonblocking", return_value={"authenticated": True, "reason": ""}),
        patch("h3studio.wan_t2v.ColabSessionGuard") as mock_guard_cls,
        patch("h3studio.wan_t2v.exec_python_file", side_effect=_fake_exec),
        patch("h3studio.wan_t2v.download_file", side_effect=_fake_download),
    ):
        mock_guard = mock_guard_cls.return_value.__enter__.return_value
        mock_guard.allocated_gpu = "G4"
        res = run_wan_t2v(job, tmp_path / "runs", gpu="G4", session_name="test-t2v", auto_stop=False)

    assert Path(res["final_mp4"]).is_file()
    assert Path(res["contact_png"]).is_file()
    assert Path(res["manifest_json"]).is_file()
    assert res["gdrive_saved"] == "/content/drive/MyDrive/cineforge/renders/e2e_mock/e2e_mock.mp4"
    assert poll_count == 2
    assert "stage_t2v_lora_high.py" in exec_calls and "stage_t2v_lora_low.py" in exec_calls
