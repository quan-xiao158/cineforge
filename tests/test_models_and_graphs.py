"""Unit tests for MiniMax-H3 models, frame alignment, prompt headers, and ComfyUI graph compilation."""

from __future__ import annotations

import pytest

from h3studio.comfy_graph import build_shot_comfy_prompt, required_hf_files
from h3studio.models import (
    GuideAnchor,
    Shot,
    Storyboard,
    align_frame_count,
    format_effective_prompt,
)
from h3studio.remote_payloads import generate_bootstrap_script


def test_align_frame_count_grid() -> None:
    assert align_frame_count(5.0) == 124
    assert align_frame_count(10.0) == 243
    assert align_frame_count(15.0) == 362
    assert align_frame_count(0.2) == 5
    for dur in (2.0, 4.0, 5.0, 7.5, 10.0, 15.0):
        frames = align_frame_count(dur)
        assert frames % 17 == 5


def test_alignment_headers_i2va_fl2va_l2va() -> None:
    i2va = Shot(
        id="s1",
        mode="fl2va",
        duration_sec=5.0,
        first_frame="keyframes/a.png",
        prompt="integrated_multimodal_description: [Shot 1] Test.\n\noverall_soundscape: Rain.\n\nnon_diegetic_music: None.",
    )
    out_i2va = format_effective_prompt(i2va)
    assert out_i2va.startswith(
        "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n\n"
    )

    fl2va = Shot(
        id="s2",
        mode="fl2va",
        duration_sec=5.0,
        first_frame="keyframes/a.png",
        last_frame="keyframes/b.png",
        internal_final_shot_index=2,
        prompt="integrated_multimodal_description: [Shot 1] Test.\n\noverall_soundscape: Rain.\n\nnon_diegetic_music: None.",
    )
    out_fl2va = format_effective_prompt(fl2va)
    assert out_fl2va.startswith(
        "How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 2) aligns with the 5.17-second mark of the target video.\n\n"
    )

    l2va = Shot(
        id="s3",
        mode="fl2va",
        duration_sec=5.0,
        last_frame="keyframes/b.png",
        prompt="integrated_multimodal_description: [Shot 1] Test.\n\noverall_soundscape: Rain.\n\nnon_diegetic_music: None.",
    )
    out_l2va = format_effective_prompt(l2va)
    assert out_l2va.startswith(
        "How the reference pictures align with the target video — <Picture 1> (from [Shot 1]) aligns with the 5.17-second mark of the target video.\n\n"
    )


def test_build_shot_comfy_prompt_modes_and_turbo() -> None:
    sb = Storyboard(
        story_id="unit_story",
        title="Unit Test Story",
        aspect="16:9",
        turbo=True,
        shots=[
            Shot(
                id="shot_t2va",
                mode="t2va",
                duration_sec=5.0,
                prompt="integrated_multimodal_description: [Shot 1] City.\n\noverall_soundscape: Wind.\n\nnon_diegetic_music: Synth.",
            ),
            Shot(
                id="shot_fl2va",
                mode="fl2va",
                duration_sec=5.0,
                first_frame="keyframes/a.png",
                last_frame="keyframes/b.png",
                turbo=False,
                prompt="integrated_multimodal_description: [Shot 1] Move.\n\noverall_soundscape: Steps.\n\nnon_diegetic_music: None.",
            ),
            Shot(
                id="shot_ref2va",
                mode="ref2va",
                duration_sec=5.0,
                ref_images=["assets/char.png", "assets/scene.png"],
                guides=[GuideAnchor(image="assets/scene.png", frame_idx=-1)],
                prompt="subject_definitions:\n<Subject 1> <Picture 1> <Picture 2>\n\ndetailed_description:\n[Shot 1] Talk.",
            ),
        ],
    )

    # 1. t2va with turbo=True (int8)
    g0 = build_shot_comfy_prompt(sb, 0, quant="int8", remote_inputs={})
    classes0 = [n["class_type"] for n in g0.values()]
    assert "MiniMaxH3ImageToVideo" in classes0
    assert "LoraLoaderModelOnly" in classes0
    sched0 = next(n["inputs"] for n in g0.values() if n["class_type"] == "BasicScheduler")
    assert sched0["steps"] == 8
    unet0 = next(n["inputs"] for n in g0.values() if n["class_type"] == "UNETLoader")
    assert unet0["unet_name"] == "minimax_h3_fl2va_pruned_int8_convrot.safetensors"

    # 2. fl2va with turbo=False (fp8) + SaveVideo legacy codec schema adaptation
    g1 = build_shot_comfy_prompt(
        sb,
        1,
        quant="fp8",
        remote_inputs={"first_frame": "a.png", "last_frame": "b.png"},
        object_info={"SaveVideo": {"input": {"required": {"codec": ["COMBO"]}}}},
    )
    classes1 = [n["class_type"] for n in g1.values()]
    assert "LoraLoaderModelOnly" not in classes1
    sched1 = next(n["inputs"] for n in g1.values() if n["class_type"] == "BasicScheduler")
    assert sched1["steps"] == 20
    unet1 = next(n["inputs"] for n in g1.values() if n["class_type"] == "UNETLoader")
    assert unet1["unet_name"] == "minimax_h3_fl2va_pruned_fp8_scaled.safetensors"
    cond1 = next(n["inputs"] for n in g1.values() if n["class_type"] == "MiniMaxH3ImageToVideo")
    assert "first_frame" in cond1 and "last_frame" in cond1
    sv1 = next(n["inputs"] for n in g1.values() if n["class_type"] == "SaveVideo")
    assert sv1["codec"] == "auto" and "format.codec" not in sv1

    # 3. ref2va with turbo=True (4 steps) + Autogrow ref_images + MiniMaxH3AddGuide
    g2 = build_shot_comfy_prompt(
        sb,
        2,
        quant="int8",
        remote_inputs={
            "ref_images": ["r0.png", "r1.png"],
            "guides": [{"image": "g0.png", "frame_idx": -1}],
        },
    )
    ref_node = next(n["inputs"] for n in g2.values() if n["class_type"] == "MiniMaxH3ReferenceToVideo")
    assert "ref_images.ref_image_0" in ref_node
    assert "ref_images.ref_image_1" in ref_node
    guide_node = next(n["inputs"] for n in g2.values() if n["class_type"] == "MiniMaxH3AddGuide")
    assert guide_node["frame_idx"] == -1
    sched2 = next(n["inputs"] for n in g2.values() if n["class_type"] == "BasicScheduler")
    assert sched2["steps"] == 4


def test_required_hf_files_minimal_download() -> None:
    sb = Storyboard(
        story_id="only_fl2va",
        title="Only FL2VA",
        turbo=False,
        shots=[
            Shot(
                id="s1",
                mode="t2va",
                duration_sec=5.0,
                prompt="integrated_multimodal_description: [Shot 1] Rain.",
            )
        ],
    )
    files = required_hf_files(sb, quant="int8")
    assert "diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors" in files
    assert all("ref2va" not in f for f in files)
    assert all("turbo" not in f for f in files)


def test_first_shot_cannot_chain_from_previous() -> None:
    with pytest.raises(ValueError, match="chain_from_previous"):
        Storyboard(
            story_id="bad_chain",
            title="Bad Chain",
            shots=[
                Shot(
                    id="s1",
                    mode="fl2va",
                    duration_sec=5.0,
                    chain_from_previous=True,
                    prompt="integrated_multimodal_description: [Shot 1] Bad.",
                )
            ],
        )


def test_bf16_weights_graph_and_bootstrap_vram_selection() -> None:
    sb = Storyboard(
        story_id="bf16_story",
        title="BF16 Story",
        quant="bf16",
        turbo=False,
        shots=[
            Shot(
                id="s_fl",
                mode="t2va",
                duration_sec=5.0,
                prompt="integrated_multimodal_description: [Shot 1] Rain.",
            ),
            Shot(
                id="s_ref",
                mode="ref2va",
                duration_sec=5.0,
                ref_images=["assets/char.png"],
                prompt="subject_definitions:\n<Subject 1> <Picture 1>\n\ndetailed_description:\n[Shot 1] Talk.",
            ),
        ],
    )
    files = required_hf_files(sb, quant="bf16")
    assert "diffusion_models/minimax_h3_fl2va_pruned_bf16.safetensors" in files
    assert "diffusion_models/minimax_h3_ref2va_pruned_bf16.safetensors" in files
    assert "vae/minimax_h3_video_vae_fp16.safetensors" in files

    g_fl = build_shot_comfy_prompt(sb, 0, quant="bf16", remote_inputs={})
    unet_fl = next(n["inputs"] for n in g_fl.values() if n["class_type"] == "UNETLoader")
    assert unet_fl["unet_name"] == "minimax_h3_fl2va_pruned_bf16.safetensors"
    vae_fl = [n["inputs"]["vae_name"] for n in g_fl.values() if n["class_type"] == "VAELoader"]
    assert "minimax_h3_video_vae_fp16.safetensors" in vae_fl

    g_ref = build_shot_comfy_prompt(sb, 1, quant="bf16", remote_inputs={"ref_images": ["r0.png"]})
    unet_ref = next(n["inputs"] for n in g_ref.values() if n["class_type"] == "UNETLoader")
    assert unet_ref["unet_name"] == "minimax_h3_ref2va_pruned_bf16.safetensors"
    vae_ref = [n["inputs"]["vae_name"] for n in g_ref.values() if n["class_type"] == "VAELoader"]
    assert "minimax_h3_video_vae_fp16.safetensors" in vae_ref

    hf_by_quant = {q: required_hf_files(sb, quant=q) for q in ("int8", "fp8", "bf16")}
    boot_auto = generate_bootstrap_script("auto", hf_by_quant)
    assert "minimax_h3_ref2va_pruned_bf16.safetensors" in boot_auto
    assert "vram_gb >= 64.0" in boot_auto
    assert "vram_gb >= 32.0" in boot_auto

    boot_bf16 = generate_bootstrap_script("bf16", hf_by_quant)
    assert "Requested bf16 requires >=64GB VRAM" in boot_bf16
    assert "falling back to fp8" in boot_bf16


def test_ref2va_allows_chain_from_previous_with_guide_anchor() -> None:
    sb = Storyboard(
        story_id="ref_chain_story",
        title="Ref Chain Story",
        shots=[
            Shot(
                id="s1",
                mode="ref2va",
                duration_sec=5.0,
                ref_images=["assets/room.png"],
                prompt="subject_definitions:\n<Subject 1> <Picture 1>\n\ndetailed_description:\n[Shot 1] Empty room.",
            ),
            Shot(
                id="s2",
                mode="ref2va",
                chain_from_previous=True,
                duration_sec=6.0,
                ref_images=["assets/char.png", "assets/room.png"],
                prompt="subject_definitions:\n<Subject 1> <Picture 1>\n<Subject 2> <Picture 2>\n\ndetailed_description:\n[Shot 1] Enter room.",
            ),
        ],
    )
    g = build_shot_comfy_prompt(
        sb,
        1,
        quant="bf16",
        remote_inputs={
            "ref_images": ["r0.png", "r1.png"],
            "guides": [{"image": "chained_s1_last.png", "frame_idx": 0}],
        },
    )
    guide_nodes = [n for n in g.values() if n["class_type"] == "MiniMaxH3AddGuide"]
    assert len(guide_nodes) == 1
    assert guide_nodes[0]["inputs"]["frame_idx"] == 0


def test_bootstrap_parallelizes_comfy_setup_and_weight_downloads(
    tmp_path: pytest.TempPathFactory,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys
    import threading
    import types

    needed = [
        "text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
        "diffusion_models/minimax_h3_ref2va_pruned_bf16.safetensors",
    ]
    script_src = generate_bootstrap_script(
        "bf16",
        {"int8": needed, "fp8": needed, "bf16": needed},
    )

    mod = types.ModuleType("_test_h3_bootstrap_mod")
    exec(compile(script_src, "<bootstrap>", "exec"), mod.__dict__)

    comfy_dir = tmp_path / "ComfyUI"
    state_dir = tmp_path / "h3_state"
    output_dir = tmp_path / "h3_outputs"
    models_cache_dir = tmp_path / "h3_models"
    log_file = tmp_path / "comfyui.log"

    mod.COMFY_DIR = comfy_dir
    mod.STATE_DIR = state_dir
    mod.OUTPUT_DIR = output_dir
    if hasattr(mod, "MODELS_CACHE_DIR"):
        mod.MODELS_CACHE_DIR = models_cache_dir
    mod.LOG_FILE = log_file

    overlap_barrier = threading.Barrier(2, timeout=1.5)
    download_started = threading.Event()

    def fake_hf_hub_download(*, repo_id: str, filename: str, local_dir: str) -> str:
        assert repo_id == "Comfy-Org/MiniMax-H3"
        out = tmp_path.__class__(local_dir) / filename
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(b"x" * 2048)
        if not download_started.is_set():
            download_started.set()
            overlap_barrier.wait()
        return str(out)

    fake_hf_mod = types.ModuleType("huggingface_hub")
    fake_hf_mod.hf_hub_download = fake_hf_hub_download
    monkeypatch.setitem(sys.modules, "huggingface_hub", fake_hf_mod)

    def fake_run(cmd, cwd=None, check=True, capture=False, env=None):
        cmd_list = [str(c) for c in cmd]
        if cmd_list[:2] == ["git", "clone"]:
            # Give download worker a chance to write first to prove it cannot collide with git clone target
            download_started.wait(timeout=0.3)
            assert not comfy_dir.exists(), "Weight download pre-created COMFY_DIR and would break git clone!"
            (comfy_dir / "comfy_extras").mkdir(parents=True, exist_ok=True)
            (comfy_dir / "comfy_extras" / "nodes_minimax_h3.py").write_text("# stub\n", encoding="utf-8")
            (comfy_dir / "requirements.txt").write_text("einops\n", encoding="utf-8")
            (comfy_dir / "main.py").write_text("# stub\n", encoding="utf-8")
        elif "-r" in cmd_list and any("requirements.txt" in c for c in cmd_list):
            overlap_barrier.wait()
        return types.SimpleNamespace(returncode=0, stdout="", stderr="")

    mod.run = fake_run
    mod.ensure_uv = lambda: None
    mod.get_driver_cuda_version = lambda: "13.0"
    mod.get_torch_info = lambda: {"cuda": "12.8", "gpu": "NVIDIA G4", "vram_gb": 96.0}
    mod.comfy_alive = lambda: True
    mod.fetch_object_info = lambda name: {name: {"input": {"required": {}}}}

    mod.main()

    for rel in needed:
        final_weight = comfy_dir / "models" / rel
        assert final_weight.is_file() and final_weight.stat().st_size == 2048, f"Missing linked weight: {final_weight}"
