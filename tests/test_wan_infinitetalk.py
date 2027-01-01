"""Unit tests for the InfiniteTalk (Wan2.1-I2V-14B-480P) audio-driven lip-sync pipeline and provider."""

from __future__ import annotations

import json
import wave
from pathlib import Path
from typing import Any, Optional

import pytest
from PIL import Image

from cineforge.core.ir import AssetContext, PromptSpec, ShotInputs, ShotSpec
from cineforge.providers import (
    ColabComfyRunner,
    ColabInfiniteTalkProvider,
    ColabSessionConfig,
    ProgressSink,
)
from h3studio.wan_infinitetalk import (
    InfiniteTalkBatchManifest,
    InfiniteTalkConfig,
    build_infinitetalk_prompt,
    compute_infinitetalk_num_frames,
    generate_infinitetalk_bootstrap_script,
    generate_infinitetalk_runner_script,
    resolve_infinitetalk_dimensions,
    resolve_infinitetalk_weights,
    run_infinitetalk,
    run_infinitetalk_batch,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


def _make_dummy_image(path: Path, size: tuple[int, int] = (1920, 1080)) -> Path:
    Image.new("RGB", size, (30, 24, 20)).save(path, "PNG")
    return path


def _make_dummy_wav(path: Path, duration_sec: float = 2.0, sr: int = 16000) -> Path:
    n_frames = int(duration_sec * sr)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(b"\x00\x00" * n_frames)
    return path


def test_resolve_infinitetalk_weights_variants() -> None:
    fp8_single_turbo = resolve_infinitetalk_weights(quant="fp8", mode="single", turbo=True)
    assert fp8_single_turbo["base_model"]["filename"] == "I2V/Wan2_1-I2V-14B-480p_fp8_e4m3fn_scaled_KJ.safetensors"
    assert fp8_single_turbo["infinitetalk_adapter"]["filename"] == "InfiniteTalk/Wan2_1-InfiniteTalk-Single_fp8_e4m3fn_scaled_KJ.safetensors"
    assert "lightx2v_lora" in fp8_single_turbo
    assert fp8_single_turbo["wav2vec2"]["filename"] == "wav2vec2-chinese-base_fp16.safetensors"

    fp16_single = resolve_infinitetalk_weights(quant="fp16", mode="single", turbo=False)
    assert fp16_single["base_model"]["filename"] == "split_files/diffusion_models/wan2.1_i2v_480p_14B_fp16.safetensors"
    # Verify upstream capital 'T' in Wan2_1-InfiniTetalk-Single_fp16.safetensors
    assert fp16_single["infinitetalk_adapter"]["filename"] == "InfiniteTalk/Wan2_1-InfiniTetalk-Single_fp16.safetensors"
    assert "lightx2v_lora" not in fp16_single

    fp8_multi = resolve_infinitetalk_weights(quant="fp8", mode="multi", turbo=True)
    assert "Multi_fp8_e4m3fn_scaled_KJ" in fp8_multi["infinitetalk_adapter"]["filename"]

    fp16_multi = resolve_infinitetalk_weights(quant="fp16", mode="multi", turbo=False)
    assert fp16_multi["infinitetalk_adapter"]["filename"] == "InfiniteTalk/Wan2_1-InfiniteTalk-Multi_fp16.safetensors"


def test_dimensions_and_frame_calculation(tmp_path: Path) -> None:
    land = _make_dummy_image(tmp_path / "land.png", (2560, 1440))
    port = _make_dummy_image(tmp_path / "port.png", (1080, 1920))
    sq = _make_dummy_image(tmp_path / "sq.png", (1024, 1024))

    assert resolve_infinitetalk_dimensions(land, resolution="480p") == (832, 480)
    assert resolve_infinitetalk_dimensions(land, resolution="720p") == (1280, 720)
    assert resolve_infinitetalk_dimensions(port, resolution="480p") == (480, 832)
    assert resolve_infinitetalk_dimensions(sq, resolution="480p") == (640, 640)
    assert resolve_infinitetalk_dimensions(None, width=835, height=485) == (832, 480)
    assert compute_infinitetalk_num_frames(6.0, fps=25) == 158
    assert compute_infinitetalk_num_frames(0.1, fps=25) == 17


def test_graph_structure_and_scripts_compile() -> None:
    cfg_fp8 = InfiniteTalkConfig(
        job_id="wk_test",
        image="ref.png",
        audio="aud.wav",
        prompt="Sun Wukong rapping fiercely.",
        quant="fp8",
        turbo=True,
    )
    g_fp8 = build_infinitetalk_prompt(
        cfg_fp8,
        remote_image_name="it_wk.png",
        remote_audio_name="it_wk.wav",
        width=832,
        height=480,
        num_frames=158,
        filename_prefix="infinitetalk/wk_test",
        blocks_to_swap=0,
    )
    by_type = {node["class_type"]: node for node in g_fp8.values()}
    assert "WanVideoBlockSwap" not in by_type
    assert by_type["WanVideoLoraSelect"]["inputs"]["merge_loras"] is False
    assert by_type["WanVideoModelLoader"]["inputs"]["quantization"] == "fp8_e4m3fn_scaled"
    assert by_type["WanVideoModelLoader"]["inputs"]["attention_mode"] == "sdpa"
    assert by_type["WanVideoImageToVideoMultiTalk"]["inputs"]["mode"] == "infinitetalk"
    assert by_type["WanVideoSampler"]["inputs"]["steps"] == 6
    assert by_type["WanVideoSampler"]["inputs"]["scheduler"] == "dpm++_sde"
    # Verify every linked node reference exists in the graph
    for node in g_fp8.values():
        for val in node["inputs"].values():
            if isinstance(val, list) and len(val) == 2 and isinstance(val[0], str):
                assert val[0] in g_fp8

    # Verify chain: WanVideoSampler -> WanVideoPassImagesFromSamples -> CreateVideo -> SaveVideo
    pass_src = by_type["WanVideoPassImagesFromSamples"]["inputs"]["samples"][0]
    assert g_fp8[pass_src]["class_type"] == "WanVideoSampler"
    create_src = by_type["CreateVideo"]["inputs"]["images"][0]
    assert g_fp8[create_src]["class_type"] == "WanVideoPassImagesFromSamples"
    save_src = by_type["SaveVideo"]["inputs"]["video"][0]
    assert g_fp8[save_src]["class_type"] == "CreateVideo"

    cfg_fp16 = cfg_fp8.model_copy(update={"quant": "fp16", "turbo": True})
    g_fp16 = build_infinitetalk_prompt(
        cfg_fp16,
        remote_image_name="it_wk.png",
        remote_audio_name="it_wk.wav",
        width=832,
        height=480,
        num_frames=158,
        filename_prefix="infinitetalk/wk_test",
        blocks_to_swap=20,
    )
    by_type16 = {node["class_type"]: node for node in g_fp16.values()}
    assert "WanVideoBlockSwap" in by_type16
    assert by_type16["WanVideoBlockSwap"]["inputs"]["blocks_to_swap"] == 20
    assert by_type16["WanVideoLoraSelect"]["inputs"]["merge_loras"] is True
    assert by_type16["WanVideoModelLoader"]["inputs"]["quantization"] == "disabled"

    boot_src = generate_infinitetalk_bootstrap_script(quant="fp8", mode="single", turbo=True)
    run_src = generate_infinitetalk_runner_script(
        cfg_fp8,
        attempt_id="abc123",
        remote_image_name="it_wk.png",
        remote_audio_name="it_wk.wav",
        width=832,
        height=480,
        num_frames=158,
        gdrive_backup_dir="/content/drive/MyDrive/cineforge/renders/test_batch/infinitetalk",
    )
    assert "DRIVE_CACHE_ROOT" in boot_src
    assert "gdrive_backup_dir" in run_src
    assert "/content/drive/MyDrive/cineforge/renders/test_batch/infinitetalk" in run_src
    compile(boot_src, "bootstrap.py", "exec")
    compile(run_src, "runner.py", "exec")


def test_load_real_xiyou_manifest_and_filter() -> None:
    manifest_path = REPO_ROOT / "stories" / "xiyou_diss_battle" / "colab_lipsync_pack" / "colab_lipsync_manifest.json"
    manifest = InfiniteTalkBatchManifest.model_validate_json(manifest_path.read_text(encoding="utf-8"))
    all_cfgs = manifest.resolve_configs(manifest_path.parent)
    assert len(all_cfgs) == 31
    assert all_cfgs[0].job_id == "WK_01"
    assert all_cfgs[-1].job_id == "SS_07"
    assert all_cfgs[0].output_path is not None and all_cfgs[0].output_path.endswith("colab_lipsync_pack/renders/WK_01.mp4")

    filtered = manifest.resolve_configs(manifest_path.parent, only_jobs={"WK_01"})
    assert len(filtered) == 1
    assert filtered[0].job_id == "WK_01"


def test_dry_run_single_and_batch(tmp_path: Path) -> None:
    img = _make_dummy_image(tmp_path / "face.png")
    aud = _make_dummy_wav(tmp_path / "vocal.wav", duration_sec=2.0)

    cfg = InfiniteTalkConfig(
        job_id="poc_01",
        image=str(img),
        audio=str(aud),
        prompt="Rap battle close-up.",
    )
    single_res = run_infinitetalk(cfg, tmp_path / "runs", dry_run=True)
    assert single_res["dry_run"] is True
    assert single_res["width"] == 832 and single_res["height"] == 480
    assert Path(single_res["bootstrap_script"]).is_file()
    assert Path(single_res["graph_json"]).is_file()
    assert Path(single_res["runner_script"]).is_file()

    manifest_file = tmp_path / "batch.json"
    manifest_file.write_text(
        json.dumps(
            {
                "batch_id": "test_batch",
                "jobs": [
                    {"job_id": "c1", "image": str(img), "audio": str(aud), "prompt": "Line 1"},
                    {"job_id": "c2", "image": str(img), "audio": str(aud), "prompt": "Line 2"},
                ],
            }
        ),
        encoding="utf-8",
    )
    batch_res = run_infinitetalk_batch(manifest_file, tmp_path / "runs", only_jobs={"c1"}, dry_run=True)
    assert batch_res["counts"]["dry_run"] == 1
    assert len(batch_res["results"]) == 1
    assert batch_res["results"][0]["job_id"] == "c1"


def test_provider_validate_cost_dryrun_and_execute(tmp_path: Path) -> None:
    calls: list[tuple[str, Any]] = []

    class MockTransport:
        def has_auth(self) -> bool:
            return True

        def ensure_session(self, cfg: ColabSessionConfig) -> str:
            calls.append(("ensure_session", cfg.gpu))
            return "sess-it"

        def run_remote_python(self, session_id: str, script: str) -> dict[str, Any]:
            calls.append(("run_remote_python", session_id))
            if "CONFIG = json.loads" in script:
                return {"ok": True}
            return {"prompt_id": "pid-it-1"}

        def upload_file(self, session_id: str, local_path: Path, remote_path: str) -> str:
            calls.append(("upload_file", local_path.name))
            return remote_path

        def poll_job(
            self,
            session_id: str,
            prompt_id: str,
            progress: Optional[ProgressSink] = None,
        ) -> dict[str, Any]:
            calls.append(("poll_job", prompt_id))
            return {"remote_output": "/content/cineforge_work/outputs/it1.mp4"}

        def download_file(self, session_id: str, remote_path: str, local_path: Path) -> Path:
            calls.append(("download_file", remote_path))
            local_path.parent.mkdir(parents=True, exist_ok=True)
            local_path.write_bytes(b"mp4")
            return local_path

        def stop_session(self, session_id: str) -> None:
            calls.append(("stop_session", session_id))

    provider = ColabInfiniteTalkProvider(runner=ColabComfyRunner(transport=MockTransport()))
    ctx = AssetContext(base_dir=tmp_path)

    bad_task = ShotSpec(id="bad", task_type="lip_sync", duration_sec=5.0)
    bad_rules = {d.rule_id for d in provider.validate_task(bad_task, ctx)}
    assert "INFINITETALK_MISSING_IMAGE" in bad_rules
    assert "INFINITETALK_MISSING_AUDIO" in bad_rules

    img = _make_dummy_image(tmp_path / "p.png")
    aud = _make_dummy_wav(tmp_path / "a.wav", duration_sec=2.0)
    task = ShotSpec(
        id="it1",
        task_type="lip_sync",
        duration_sec=6.0,
        aspect="16:9",
        prompt=PromptSpec(raw="Speaking fiercely."),
        inputs=ShotInputs(first_frame=str(img), audio_ref=str(aud)),
    )
    assert provider.validate_task(task, ctx) == []

    dry = provider.build_dry_run(task, ctx)
    assert dry["custom_nodes"][0]["name"] == "ComfyUI-WanVideoWrapper"
    assert any(w["key"] == "infinitetalk_adapter" for w in dry["weights"])
    assert any(node["class_type"] == "MultiTalkWav2VecEmbeds" for node in dry["graph"].values())

    est = provider.estimate_cost(task)
    assert est.unit == "colab_cu" and est.amount > 0

    res = provider.execute(task, ctx)
    assert res.status == "succeeded"
    assert res.remote_task_id == "pid-it-1"
    assert ("upload_file", "p.png") in calls
    assert ("upload_file", "a.wav") in calls
    assert ("stop_session", "sess-it") in calls
