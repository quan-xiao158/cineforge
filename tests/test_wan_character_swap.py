"""Unit & integration tests for standalone Wan2.2-Animate video character replacement workflow."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from PIL import Image
from typer.testing import CliRunner

from h3studio.character_swap import (
    build_mask_preview_artifacts,
    build_point_preview_image,
    build_swap_review_artifacts,
    init_character_swap_job,
    load_character_swap_job,
    mux_original_audio,
    normalize_character_image,
    normalize_voice_reference,
    parse_point_option,
    prepare_source_video,
    preview_character_swap_mask,
    refine_character_swap_face,
    run_character_swap,
)
from h3studio.cli import app
from h3studio.media import ffmpeg_bin, probe_media
from h3studio.wan_animate import (
    AUTO_POSITIVE_POINTS_TOKEN,
    CharacterSwapJob,
    align_wan_length,
    build_wan_animate_comfy_prompt,
    build_wan_mask_preview_comfy_prompt,
    face_video_name_for,
    plan_wan_chunks,
    required_wan_weights,
    resolve_wan_dimensions,
)
from h3studio.wan_remote_payloads import (
    generate_wan_bootstrap_script,
    generate_wan_face_refine_script,
    generate_wan_render_script,
    generate_wan_voice_swap_script,
)


def _make_sample_video(path: Path, *, width: int = 320, height: int = 180, duration: float = 2.0, with_audio: bool = True) -> Path:
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"testsrc=duration={duration}:size={width}x{height}:rate=24",
    ]
    if with_audio:
        cmd.extend(["-f", "lavfi", "-i", f"sine=frequency=440:duration={duration}"])
    cmd.extend(["-c:v", "libx264", "-pix_fmt", "yuv420p"])
    if with_audio:
        cmd.extend(["-c:a", "aac", "-shortest"])
    cmd.append(str(path))
    subprocess.run(cmd, capture_output=True, text=True, check=True)
    return path


def _make_sample_image(path: Path, *, size: tuple[int, int] = (256, 384), color: tuple[int, int, int] = (80, 140, 210)) -> Path:
    img = Image.new("RGB", size, color=color)
    img.save(path, format="PNG")
    return path


def test_wan_length_dimensions_and_chunk_planner() -> None:
    assert align_wan_length(1) == 5
    assert align_wan_length(5) == 5
    assert align_wan_length(48) == 49
    assert align_wan_length(77) == 77

    # 16:9 landscape -> multiples of 16 capped at 832
    w_land, h_land = resolve_wan_dimensions(1920, 1080, max_side=832)
    assert w_land == 832 and h_land == 464
    assert w_land % 16 == 0 and h_land % 16 == 0

    # 9:16 portrait -> multiples of 16 capped at 832
    w_port, h_port = resolve_wan_dimensions(1080, 1920, max_side=832)
    assert w_port == 464 and h_port == 832

    # Explicit dims validated
    assert resolve_wan_dimensions(1920, 1080, width=640, height=640) == (640, 640)
    with pytest.raises(ValueError):
        resolve_wan_dimensions(1920, 1080, width=650, height=640)

    # Short single chunk trims length to save GPU time
    c_short = plan_wan_chunks(48, chunk_frames=77, overlap_frames=5)
    assert len(c_short) == 1
    assert c_short[0]["length"] == 49
    assert c_short[0]["expected_offset"] == 0

    # Multi-chunk sliding window (100f -> 77 + 29(net 24) = 101 >= 100)
    c_two = plan_wan_chunks(100, chunk_frames=77, overlap_frames=5)
    assert len(c_two) == 2
    assert c_two[0]["length"] == 77
    assert c_two[1]["expected_offset"] == 77
    assert c_two[1]["length"] == 29
    assert c_two[1]["covered_end"] == 101

    # Long clip (200f -> 77 + 72 + 52(len=57) = 201 >= 200)
    c_three = plan_wan_chunks(200, chunk_frames=77, overlap_frames=5)
    assert len(c_three) == 3
    assert c_three[-1]["covered_end"] >= 200


def test_job_schema_defaults_and_weights() -> None:
    rep = CharacterSwapJob(job_id="dance_01", video="in.mp4", character="char.png", mode="replace")
    assert rep.effective_relight() is True
    assert rep.effective_steps() == 6
    assert rep.effective_cfg() == 1.0

    mov = CharacterSwapJob(job_id="move_01", video="in.mp4", character="char.png", mode="move", turbo=False)
    assert mov.effective_relight() is False
    assert mov.effective_steps() == 20
    assert mov.effective_cfg() == 1.0
    assert mov.model_copy(update={"cfg": 2.0}).effective_cfg() == 2.0

    w_rep_bf16 = required_wan_weights(rep, "bf16")
    paths_rep = [w["comfy_path"] for w in w_rep_bf16]
    assert "diffusion_models/wan2.2_animate_14B_bf16.safetensors" in paths_rep
    assert "loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors" in paths_rep
    assert "loras/WanAnimate_relight_lora_fp16.safetensors" in paths_rep

    w_mov_fp8 = required_wan_weights(mov, "fp8")
    paths_mov = [w["comfy_path"] for w in w_mov_fp8]
    assert "diffusion_models/Wan2_2-Animate-14B_fp8_e4m3fn_scaled_KJ.safetensors" in paths_mov
    assert all("lightx2v" not in p for p in paths_mov)
    assert all("relight" not in p for p in paths_mov)

    assert parse_point_option("0.5, 0.42") == (0.5, 0.42)
    with pytest.raises(ValueError):
        parse_point_option("1.5,0.5")


def test_comfy_graph_replace_move_and_multichunk() -> None:
    # 1. Replace mode with auto protagonist token + multi-chunk (120 frames)
    job_rep = CharacterSwapJob(
        job_id="rep_long",
        video="src.mp4",
        character="char.png",
        mode="replace",
        turbo=True,
        negative_points=[(0.1, 0.1)],
    )
    g_rep = build_wan_animate_comfy_prompt(
        job_rep,
        quant="fp8",
        remote_video="src.mp4",
        remote_character="char.png",
        width=480,
        height=832,
        total_frames=120,
        has_audio=True,
    )
    classes = [n["class_type"] for n in g_rep.values()]
    assert "DownloadAndLoadSAM2Model" in classes
    assert "Sam2Segmentation" in classes
    assert "GrowMask" in classes
    assert "BlockifyMask" in classes
    assert "DrawMaskOnImage" in classes
    assert classes.count("DWPreprocessor") == 1
    assert classes.count("LoadVideo") == 2
    loaded_files = {n["inputs"]["file"] for n in g_rep.values() if n["class_type"] == "LoadVideo"}
    assert loaded_files == {"src.mp4", "src_face512.mp4"}
    assert classes.count("WanAnimateToVideo") == 2
    assert classes.count("ImageBatch") == 1
    assert classes.count("LoraLoaderModelOnly") == 2  # LightX2V + Relight

    # Auto positive points token injected in PrimitiveString
    prim_vals = [n["inputs"]["value"] for n in g_rep.values() if n["class_type"] == "PrimitiveString"]
    assert AUTO_POSITIVE_POINTS_TOKEN in prim_vals
    assert any('"x": 48' in v for v in prim_vals)

    # Second WanAnimateToVideo links video_frame_offset=[wan0, 5] & continue_motion
    wan_nodes = [(nid, n["inputs"]) for nid, n in g_rep.items() if n["class_type"] == "WanAnimateToVideo"]
    face_comp = g_rep[wan_nodes[0][1]["face_video"][0]]
    assert face_comp["class_type"] == "GetVideoComponents"
    face_loader = g_rep[face_comp["inputs"]["video"][0]]
    assert face_loader["class_type"] == "LoadVideo" and face_loader["inputs"]["file"] == "src_face512.mp4"
    pose_node = g_rep[wan_nodes[0][1]["pose_video"][0]]
    assert pose_node["class_type"] == "DWPreprocessor"
    assert pose_node["inputs"]["detect_body"] == "enable"
    assert pose_node["inputs"]["detect_hand"] == "enable"
    assert pose_node["inputs"]["detect_face"] == "disable"
    assert "background_video" in wan_nodes[0][1]
    assert "character_mask" in wan_nodes[0][1]
    assert wan_nodes[0][1]["video_frame_offset"] == 0
    assert wan_nodes[1][1]["video_frame_offset"] == [wan_nodes[0][0], 5]
    assert "continue_motion" in wan_nodes[1][1]

    # Final ImageFromBatch trims to exact 120 frames
    final_slice = [n["inputs"] for n in g_rep.values() if n["class_type"] == "ImageFromBatch"][-1]
    assert final_slice["batch_index"] == 0
    assert final_slice["length"] == 120

    # 2. Move mode disconnects background_video & character_mask and omits SAM2
    job_mov = CharacterSwapJob(
        job_id="mov_short",
        video="src.mp4",
        character="char.png",
        mode="move",
        turbo=True,
        target_point=(0.5, 0.5),
    )
    g_mov = build_wan_animate_comfy_prompt(
        job_mov,
        quant="bf16",
        remote_video="src.mp4",
        remote_character="char.png",
        width=832,
        height=464,
        total_frames=40,
        has_audio=False,
        object_info={"SaveVideo": {"input": {"required": {"codec": ["COMBO"]}}}},
    )
    mov_classes = [n["class_type"] for n in g_mov.values()]
    assert "Sam2Segmentation" not in mov_classes
    assert "DownloadAndLoadSAM2Model" not in mov_classes
    assert mov_classes.count("WanAnimateToVideo") == 1
    assert mov_classes.count("LoraLoaderModelOnly") == 1  # LightX2V only, no Relight
    wan_in = next(n["inputs"] for n in g_mov.values() if n["class_type"] == "WanAnimateToVideo")
    assert "background_video" not in wan_in
    assert "character_mask" not in wan_in
    assert wan_in["length"] == 41  # aligned from 40 -> 41
    save_in = next(n["inputs"] for n in g_mov.values() if n["class_type"] == "SaveVideo")
    assert save_in["codec"] == "auto"


def test_generated_remote_scripts_are_valid_python() -> None:
    job = CharacterSwapJob(job_id="syntax_chk", video="v.mp4", character="c.png", mode="replace")
    boot_src = generate_wan_bootstrap_script(
        "auto",
        {q: required_wan_weights(job, q) for q in ("fp8", "bf16", "int8")},
        need_sam2=True,
    )
    compile(boot_src, "wan_bootstrap.py", "exec")
    assert "ComfyUI-segment-anything-2" in boot_src
    assert "yoloface_8n.onnx" in boot_src
    assert "WAN_BOOTSTRAP_STATE=" in boot_src

    graph = build_wan_animate_comfy_prompt(
        job,
        quant="fp8",
        remote_video="v.mp4",
        remote_character="c.png",
        width=640,
        height=480,
        total_frames=32,
    )
    render_src = generate_wan_render_script(
        job.job_id,
        graph,
        remote_video_name="v.mp4",
        remote_face_video_name="v_face512.mp4",
        width=640,
        height=480,
        fps=16,
        anchor_point_px=(320, 200),
        auto_detect_target=True,
        attempt_id="abc123",
    )
    compile(render_src, "wan_render.py", "exec")
    assert "WAN_RENDER_DONE=" in render_src
    assert "WAN_TARGET_POINT=" in render_src
    assert "WAN_FACE_CROP_STATS=" in render_src


def test_local_prep_mux_review_and_cli_dry_run(tmp_path: Path) -> None:
    src_video = _make_sample_video(tmp_path / "viral.mp4", width=360, height=640, duration=2.0, with_audio=True)
    src_char = _make_sample_image(tmp_path / "hero.png")
    swaps_root = tmp_path / "swaps"

    # CLI char-swap-init
    runner = CliRunner()
    res_init = runner.invoke(
        app,
        [
            "char-swap-init",
            "--video",
            str(src_video),
            "--character",
            str(src_char),
            "--job-id",
            "demo_swap",
            "--mode",
            "replace",
            "--swaps-dir",
            str(swaps_root),
        ],
    )
    assert res_init.exit_code == 0, res_init.output
    job_json = swaps_root / "demo_swap" / "swap_job.json"
    assert job_json.is_file()
    loaded_job, loaded_dir = load_character_swap_job(job_json)
    assert loaded_job.job_id == "demo_swap"

    # Dry-run via CLI using --job
    res_dry = runner.invoke(
        app,
        ["char-swap", "--job", str(job_json), "--gpu", "A100", "--dry-run"],
    )
    assert res_dry.exit_code == 0, res_dry.output
    assert (loaded_dir / ".build" / "wan_bootstrap.py").is_file()
    assert (loaded_dir / ".build" / "wan_graph.json").is_file()
    assert (loaded_dir / ".build" / "wan_render.py").is_file()

    # Local video prep + audio mux + side-by-side compare + contact sheet
    prep = prepare_source_video(
        src_video,
        loaded_dir / "inputs" / "prep.mp4",
        width=288,
        height=512,
        fps=16,
        duration_sec=1.5,
    )
    assert prep["width"] == 288 and prep["height"] == 512
    assert prep["has_audio"] is True
    assert 20 <= prep["total_frames"] <= 28

    # Simulate silent raw render from ComfyUI and verify original audio muxes cleanly
    raw_silent = _make_sample_video(loaded_dir / "renders" / "raw.mp4", width=288, height=512, duration=1.5, with_audio=False)
    final_mp4 = mux_original_audio(raw_silent, prep["path"], loaded_dir / "final" / "demo_swap.mp4", keep_audio=True)
    final_info = probe_media(final_mp4)
    assert final_info["has_audio"] is True

    review = build_swap_review_artifacts(
        prep["path"],
        final_mp4,
        loaded_dir / "review",
        "demo_swap",
        side_by_side=True,
    )
    assert review["compare_mp4"] is not None and review["compare_mp4"].is_file()
    cmp_info = probe_media(review["compare_mp4"])
    assert cmp_info["width"] == 288 * 2
    assert review["contact_png"] is not None and review["contact_png"].is_file()


def test_run_character_swap_mocked_colab_e2e(tmp_path: Path) -> None:
    src_video = _make_sample_video(tmp_path / "dance.mp4", width=320, height=576, duration=1.5, with_audio=True)
    src_char = _make_sample_image(tmp_path / "girl.png")
    job, job_dir = init_character_swap_job(
        tmp_path / "swaps",
        video_path=src_video,
        character_path=src_char,
        job_id="e2e_mock",
        mode="replace",
        max_side=320,
    )

    fake_remote_mp4 = _make_sample_video(tmp_path / "fake_out.mp4", width=176, height=320, duration=1.5, with_audio=False)

    class _FakeCompleted:
        def __init__(self, stdout: str) -> None:
            self.returncode = 0
            self.stdout = stdout
            self.stderr = ""

    exec_calls: list[str] = []

    def _fake_exec(session_name: str, script_path: Path, timeout: int = 3600) -> _FakeCompleted:
        exec_calls.append(script_path.name)
        if script_path.name == "wan_bootstrap.py":
            state = {
                "effective_quant": "bf16",
                "gpu_name": "NVIDIA A100-SXM4-80GB",
                "vram_gb": 80.0,
                "save_video_info": {},
                "nodes": {"WanAnimateToVideo": True},
            }
            return _FakeCompleted("WAN_BOOTSTRAP_STATE=" + json.dumps(state) + "\n")
        return _FakeCompleted(
            'WAN_TARGET_POINT={"x": 88, "y": 140, "source": "fasterrcnn_person"}\n'
            'WAN_FACE_CROP_STATS={"total_frames": 24, "detected_frames": 24, "held_frames": 0, "blank_frames": 0}\n'
            "WAN_RENDER_DONE=/content/wan_outputs/e2e_mock.mp4\n"
        )

    def _fake_download(session_name: str, remote_path: str, local_path: Path) -> Path:
        local_path.parent.mkdir(parents=True, exist_ok=True)
        local_path.write_bytes(fake_remote_mp4.read_bytes())
        return local_path

    uploaded: list[str] = []

    def _fake_upload(session_name: str, local_path: Path, remote_path: str) -> None:
        uploaded.append(remote_path)

    with (
        patch("h3studio.character_swap.check_auth_nonblocking", return_value={"authenticated": True, "reason": "ok"}),
        patch("h3studio.colab_bridge.ensure_session", return_value="A100"),
        patch("h3studio.colab_bridge.stop_session") as mock_stop,
        patch("h3studio.character_swap.exec_python_file", side_effect=_fake_exec),
        patch("h3studio.character_swap.upload_file", side_effect=_fake_upload),
        patch("h3studio.character_swap.download_file", side_effect=_fake_download),
    ):
        manifest = run_character_swap(
            job,
            job_dir,
            gpu="A100",
            auto_stop=True,
            session_name="wan-test",
        )

    assert mock_stop.called
    assert exec_calls == ["wan_bootstrap.py", "wan_render.py"]
    assert len(uploaded) == 2
    assert manifest["engine"] == "wan2.2-animate-14b"
    assert manifest["gpu_allocated"] == "A100"
    assert manifest["effective_quant"] == "bf16"
    assert manifest["detected_target_point"]["source"] == "fasterrcnn_person"
    assert manifest["face_crop_stats"]["detected_frames"] == 24
    assert Path(manifest["final_mp4"]).is_file()
    assert Path(manifest["compare_mp4"]).is_file()
    assert Path(manifest["contact_png"]).is_file()
    assert (job_dir / "final" / "swap_manifest.json").is_file()


def test_review_regressions_audio_strip_overrides_and_guards(tmp_path: Path) -> None:
    src_video = _make_sample_video(tmp_path / "clip.mp4", width=320, height=180, duration=2.0, with_audio=True)
    src_char = _make_sample_image(tmp_path / "char.png")
    swaps_root = tmp_path / "swaps"

    # 1. Invalid job_id must not create stray directories
    with pytest.raises(Exception):
        init_character_swap_job(swaps_root, video_path=src_video, character_path=src_char, job_id="../escape")
    assert not (tmp_path / "escape").exists()

    # 2. keep_audio=False strips audio even if rendered video carries an audio stream
    rendered_with_audio = _make_sample_video(tmp_path / "raw_aud.mp4", width=320, height=180, duration=1.5, with_audio=True)
    silent_out = mux_original_audio(rendered_with_audio, src_video, tmp_path / "silent.mp4", keep_audio=False)
    assert probe_media(silent_out)["has_audio"] is False

    # 3. --job with CLI overrides (--mode move, --no-audio, --seed 99) applies overrides to graph
    job, job_dir = init_character_swap_job(swaps_root, video_path=src_video, character_path=src_char, job_id="ovr_test", mode="replace")
    runner = CliRunner()
    res = runner.invoke(
        app,
        [
            "char-swap",
            "--job",
            str(job_dir / "swap_job.json"),
            "--mode",
            "move",
            "--no-audio",
            "--seed",
            "99",
            "--dry-run",
        ],
    )
    assert res.exit_code == 0, res.output
    graph = json.loads((job_dir / ".build" / "wan_graph.json").read_text(encoding="utf-8"))
    classes = [n["class_type"] for n in graph.values()]
    assert "Sam2Segmentation" not in classes
    ks = next(n["inputs"] for n in graph.values() if n["class_type"] == "KSampler")
    assert ks["seed"] == 99
    cv = next(n["inputs"] for n in graph.values() if n["class_type"] == "CreateVideo")
    assert "audio" not in cv

    # 4. total_frames > 4096 and start_sec >= duration raise clear ValueError
    with pytest.raises(ValueError, match="4096"):
        build_wan_animate_comfy_prompt(
            job,
            quant="fp8",
            remote_video="clip.mp4",
            remote_character="char.png",
            width=320,
            height=176,
            total_frames=5000,
        )
    bad_start_job = job.model_copy(update={"start_sec": 5.0})
    with pytest.raises(ValueError, match="start_sec"):
        run_character_swap(bad_start_job, job_dir, dry_run=True)

    # 5. move mode bootstrap skips ComfyUI-KJNodes and SAM2
    boot_move = generate_wan_bootstrap_script("auto", {q: required_wan_weights(job, q) for q in ("fp8", "bf16", "int8")}, need_sam2=False)
    assert "ComfyUI-KJNodes" not in boot_move
    assert "ComfyUI-segment-anything-2" not in boot_move


def _make_sample_wav(path: Path, *, duration: float = 1.5, freq: int = 330) -> Path:
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"sine=frequency={freq}:duration={duration}",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-acodec",
        "pcm_s16le",
        str(path),
    ]
    subprocess.run(cmd, capture_output=True, text=True, check=True)
    return path


def test_colab_voice_swap_script_dry_run_and_mocked_e2e(tmp_path: Path) -> None:
    # 1. Generated voice swap script is valid Python
    vc_src_speech = generate_wan_voice_swap_script(
        "vs_01",
        remote_video_name="wan_vs_01_source.mp4",
        remote_voice_ref_path="/content/ComfyUI/input/wan_vs_01_voice_ref.wav",
        keep_bg=True,
        steps=25,
        cfg_rate=0.7,
        pitch_shift=0,
        f0_condition=False,
    )
    compile(vc_src_speech, "wan_voice_swap.py", "exec")
    assert "WAN_VOICE_SWAP_DONE=" in vc_src_speech
    assert "Plachtaa/seed-vc" in vc_src_speech
    assert "proxies: Optional[Dict] = None," in vc_src_speech
    assert "resume_download: bool = False," in vc_src_speech

    # 2. Schema rejects voice_ref with keep_audio=False
    with pytest.raises(ValueError, match="keep_audio"):
        CharacterSwapJob(job_id="bad_va", video="a.mp4", character="c.png", keep_audio=False, voice_ref="v.wav")

    # 3. normalize_voice_reference works on both WAV and MP4 reference clips
    src_video = _make_sample_video(tmp_path / "talk.mp4", width=320, height=576, duration=1.5, with_audio=True)
    src_char = _make_sample_image(tmp_path / "hero.png")
    voice_mp4_ref = _make_sample_video(tmp_path / "hero_voice_ref.mp4", width=160, height=160, duration=2.0, with_audio=True)
    norm_wav = normalize_voice_reference(voice_mp4_ref, tmp_path / "norm_ref.wav", sample_rate=24000)
    assert norm_wav.is_file() and norm_wav.stat().st_size > 1000

    # 4. CLI char-swap --voice-ref --dry-run emits wan_voice_swap.py and omits raw audio in CreateVideo
    runner = CliRunner()
    swaps_root = tmp_path / "swaps"
    res_dry = runner.invoke(
        app,
        [
            "char-swap",
            "--video",
            str(src_video),
            "--character",
            str(src_char),
            "--voice-ref",
            str(voice_mp4_ref),
            "--job-id",
            "voice_demo",
            "--max-side",
            "320",
            "--swaps-dir",
            str(swaps_root),
            "--dry-run",
        ],
    )
    assert res_dry.exit_code == 0, res_dry.output
    job_dir = swaps_root / "voice_demo"
    assert (job_dir / ".build" / "wan_voice_swap.py").is_file()
    graph = json.loads((job_dir / ".build" / "wan_graph.json").read_text(encoding="utf-8"))
    cv = next(n["inputs"] for n in graph.values() if n["class_type"] == "CreateVideo")
    assert "audio" not in cv

    # 5. Mocked E2E Colab run executes wan_bootstrap.py -> wan_render.py -> wan_voice_swap.py and muxes swapped audio
    job, job_dir = load_character_swap_job(job_dir / "swap_job.json")
    fake_remote_mp4 = _make_sample_video(tmp_path / "fake_vid.mp4", width=176, height=320, duration=1.5, with_audio=False)
    fake_swapped_wav = _make_sample_wav(tmp_path / "fake_swapped.wav", duration=1.5, freq=520)

    class _FakeCompleted:
        def __init__(self, stdout: str) -> None:
            self.returncode = 0
            self.stdout = stdout
            self.stderr = ""

    exec_calls: list[str] = []
    uploaded: list[str] = []

    def _fake_exec(session_name: str, script_path: Path, timeout: int = 3600) -> _FakeCompleted:
        exec_calls.append(script_path.name)
        if script_path.name == "wan_bootstrap.py":
            return _FakeCompleted(
                "WAN_BOOTSTRAP_STATE="
                + json.dumps({"effective_quant": "bf16", "gpu_name": "G4", "vram_gb": 96.0, "save_video_info": {}})
                + "\n"
            )
        if script_path.name == "wan_render.py":
            return _FakeCompleted("WAN_RENDER_DONE=/content/wan_outputs/voice_demo.mp4\n")
        return _FakeCompleted("WAN_VOICE_SWAP_DONE=/content/wan_outputs/voice_demo_swapped_audio.wav\n")

    def _fake_download(session_name: str, remote_path: str, local_path: Path) -> Path:
        local_path.parent.mkdir(parents=True, exist_ok=True)
        src_bytes = fake_swapped_wav.read_bytes() if remote_path.endswith(".wav") else fake_remote_mp4.read_bytes()
        local_path.write_bytes(src_bytes)
        return local_path

    def _fake_upload(session_name: str, local_path: Path, remote_path: str) -> None:
        uploaded.append(remote_path)

    with (
        patch("h3studio.character_swap.check_auth_nonblocking", return_value={"authenticated": True, "reason": "ok"}),
        patch("h3studio.colab_bridge.ensure_session", return_value="G4"),
        patch("h3studio.colab_bridge.stop_session") as mock_stop,
        patch("h3studio.character_swap.exec_python_file", side_effect=_fake_exec),
        patch("h3studio.character_swap.upload_file", side_effect=_fake_upload),
        patch("h3studio.character_swap.download_file", side_effect=_fake_download),
    ):
        manifest = run_character_swap(job, job_dir, gpu="G4", auto_stop=True, session_name="wan-voice-test")

    assert mock_stop.called
    assert exec_calls == ["wan_bootstrap.py", "wan_render.py", "wan_voice_swap.py"]
    assert len(uploaded) == 3
    assert any(p.endswith("_voice_ref.wav") for p in uploaded)
    assert manifest["voice_swapped"] is True
    assert manifest["voice_keep_bg"] is True
    assert Path(manifest["swapped_audio_wav"]).is_file()
    assert probe_media(Path(manifest["final_mp4"]))["has_audio"] is True

    # 6. Silent source video with --voice-ref skips voice swap cleanly
    silent_video = _make_sample_video(tmp_path / "silent_src.mp4", width=320, height=180, duration=1.5, with_audio=False)
    job_silent, dir_silent = init_character_swap_job(
        swaps_root,
        video_path=silent_video,
        character_path=src_char,
        voice_ref=voice_mp4_ref,
        job_id="silent_voice_skip",
    )
    dry_silent = run_character_swap(job_silent, dir_silent, dry_run=True)
    assert dry_silent["voice_swap_enabled"] is False
    assert dry_silent["voice_swap_script"] is None


def _make_mask_video(path: Path, masks: list[bytes], *, width: int = 320, height: int = 176, fps: int = 16) -> Path:
    """Encode raw grayscale frames (H*W bytes each) into an MP4 mask video."""
    raw = b"".join(masks)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "-s",
        f"{width}x{height}",
        "-r",
        str(fps),
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-crf",
        "0",
        "-pix_fmt",
        "yuv420p",
        str(path),
    ]
    subprocess.run(cmd, input=raw, capture_output=True, check=True)
    return path


def test_mask_preview_graph_and_bootstrap_mask_only() -> None:
    job_rep = CharacterSwapJob(
        job_id="mask_prev_ok",
        video="src.mp4",
        character="char.png",
        mode="replace",
        target_point=(0.4, 0.6),
        negative_points=[(0.8, 0.5)],
    )
    graph = build_wan_mask_preview_comfy_prompt(
        job_rep,
        remote_video="wan_mask_prev_ok_source.mp4",
        width=640,
        height=352,
        total_frames=80,
    )
    classes = [n["class_type"] for n in graph.values()]
    for expected in (
        "LoadVideo",
        "GetVideoComponents",
        "ImageScale",
        "DownloadAndLoadSAM2Model",
        "Sam2Segmentation",
        "GrowMask",
        "BlockifyMask",
        "MaskToImage",
        "CreateVideo",
        "SaveVideo",
    ):
        assert expected in classes
    for forbidden in ("WanAnimateToVideo", "DWPreprocessor", "KSampler", "UNETLoader", "DrawMaskOnImage"):
        assert forbidden not in classes

    job_mov = CharacterSwapJob(job_id="mask_prev_move", video="src.mp4", character="char.png", mode="move")
    with pytest.raises(ValueError, match="replace mode"):
        build_wan_mask_preview_comfy_prompt(
            job_mov,
            remote_video="src.mp4",
            width=640,
            height=352,
            total_frames=40,
        )

    boot_mask = generate_wan_bootstrap_script(
        "auto",
        {"fp8": [], "bf16": [], "int8": []},
        need_sam2=True,
        mask_only=True,
    )
    compile(boot_mask, "wan_mask_bootstrap.py", "exec")
    assert "comfyui_controlnet_aux" not in boot_mask
    assert "yoloface_8n.onnx" not in boot_mask
    assert "ComfyUI-segment-anything-2" in boot_mask
    assert "MaskToImage" in boot_mask
    assert "No diffusion weights requested" in boot_mask


def test_point_preview_mask_artifacts_and_cli_prechecks(tmp_path: Path) -> None:
    src_video = _make_sample_video(tmp_path / "scene.mp4", width=320, height=176, duration=1.0, with_audio=True)
    src_char = _make_sample_image(tmp_path / "actor.png")
    swaps_root = tmp_path / "swaps"
    runner = CliRunner()

    # 1. Direct build_point_preview_image (explicit points & auto-detect mode)
    pts_explicit = build_point_preview_image(
        src_video,
        tmp_path / "pts_explicit.png",
        width=320,
        height=176,
        target_point=(0.43, 0.65),
        negative_points=[(0.8, 0.5)],
    )
    with Image.open(pts_explicit) as im:
        assert im.size == (320, 176 + 26)

    pts_auto = build_point_preview_image(
        src_video,
        tmp_path / "pts_auto.png",
        width=320,
        height=176,
        target_point=None,
    )
    with Image.open(pts_auto) as im:
        assert im.size == (320, 176 + 26)

    # 2. Healthy mask vs broken (empty + oversized) mask artifacts
    import numpy as np

    prep = prepare_source_video(src_video, tmp_path / "prep.mp4", width=320, height=176, fps=16)
    n_frames = prep["total_frames"]

    good_frame = np.zeros((176, 320), dtype=np.uint8)
    good_frame[40:140, 110:210] = 255  # ~17.8% coverage
    good_mask_mp4 = _make_mask_video(tmp_path / "good_mask.mp4", [good_frame.tobytes()] * n_frames)
    rep_ok = build_mask_preview_artifacts(
        prep["path"],
        good_mask_mp4,
        tmp_path / "rev_ok",
        "ok_job",
        width=320,
        height=176,
        target_point=(0.5, 0.5),
    )
    assert rep_ok["status"] == "OK"
    assert rep_ok["empty_frames"] == 0
    assert rep_ok["oversized_frames"] == 0
    assert rep_ok["warnings"] == []
    assert Path(rep_ok["mask_preview_png"]).is_file()
    assert Path(rep_ok["report_json"]).is_file()

    empty_frame = np.zeros((176, 320), dtype=np.uint8)
    huge_frame = np.full((176, 320), 255, dtype=np.uint8)
    bad_masks = [empty_frame.tobytes()] * 4 + [huge_frame.tobytes()] * max(1, n_frames - 4)
    bad_mask_mp4 = _make_mask_video(tmp_path / "bad_mask.mp4", bad_masks)
    rep_warn = build_mask_preview_artifacts(
        prep["path"],
        bad_mask_mp4,
        tmp_path / "rev_warn",
        "warn_job",
        width=320,
        height=176,
        target_point=(0.1, 0.1),
    )
    assert rep_warn["status"] == "WARN"
    assert rep_warn["empty_frames"] == 4
    assert rep_warn["oversized_frames"] >= 1
    assert any("Frame 0 mask is empty" in w for w in rep_warn["warnings"])
    assert any("empty mask" in w for w in rep_warn["warnings"])
    assert any("oversized mask" in w for w in rep_warn["warnings"])

    # 3. CLI --preview-points, --dry-run auto-points, --preview-mask --dry-run, mutual exclusion, move rejection
    job, job_dir = init_character_swap_job(
        swaps_root,
        video_path=src_video,
        character_path=src_char,
        job_id="cli_precheck",
        mode="replace",
        max_side=320,
        target_point=(0.5, 0.5),
    )
    res_pts = runner.invoke(app, ["char-swap", "--job", str(job_dir / "swap_job.json"), "--preview-points"])
    assert res_pts.exit_code == 0, res_pts.output
    assert (job_dir / "review" / "cli_precheck_points_preview.png").is_file()

    (job_dir / "review" / "cli_precheck_points_preview.png").unlink()
    res_dry = runner.invoke(app, ["char-swap", "--job", str(job_dir / "swap_job.json"), "--dry-run"])
    assert res_dry.exit_code == 0, res_dry.output
    assert (job_dir / "review" / "cli_precheck_points_preview.png").is_file()

    res_mask_dry = runner.invoke(
        app,
        ["char-swap", "--job", str(job_dir / "swap_job.json"), "--preview-mask", "--dry-run"],
    )
    assert res_mask_dry.exit_code == 0, res_mask_dry.output
    assert (job_dir / ".build" / "wan_mask_bootstrap.py").is_file()
    assert (job_dir / ".build" / "wan_mask_graph.json").is_file()
    assert (job_dir / ".build" / "wan_mask_render.py").is_file()

    res_both = runner.invoke(
        app,
        ["char-swap", "--job", str(job_dir / "swap_job.json"), "--preview-points", "--preview-mask"],
    )
    assert res_both.exit_code != 0

    res_move_pts = runner.invoke(
        app,
        ["char-swap", "--job", str(job_dir / "swap_job.json"), "--mode", "move", "--preview-points"],
    )
    assert res_move_pts.exit_code == 2

    res_move_mask = runner.invoke(
        app,
        ["char-swap", "--job", str(job_dir / "swap_job.json"), "--mode", "move", "--preview-mask", "--dry-run"],
    )
    assert res_move_mask.exit_code == 2

    # 4. Mocked Colab E2E for preview_character_swap_mask (distinct remote job_id, auto-detect redraw)
    auto_job, auto_dir = init_character_swap_job(
        swaps_root,
        video_path=src_video,
        character_path=src_char,
        job_id="mask_e2e_mock",
        mode="replace",
        max_side=320,
        target_point=None,
    )

    class _FakeCompleted:
        def __init__(self, stdout: str) -> None:
            self.returncode = 0
            self.stdout = stdout
            self.stderr = ""

    exec_calls: list[str] = []

    def _fake_exec(session_name: str, script_path: Path, timeout: int = 3600) -> _FakeCompleted:
        exec_calls.append(script_path.name)
        if script_path.name == "wan_mask_bootstrap.py":
            return _FakeCompleted(
                "WAN_BOOTSTRAP_STATE="
                + json.dumps({"effective_quant": "fp8", "gpu_name": "G4", "vram_gb": 96.0, "save_video_info": {}})
                + "\n"
            )
        assert "JOB_ID = 'mask_e2e_mock_mask_preview'" in script_path.read_text(encoding="utf-8")
        return _FakeCompleted(
            'WAN_TARGET_POINT={"x": 160, "y": 88, "source": "fasterrcnn_person"}\n'
            "WAN_RENDER_DONE=/content/wan_outputs/mask_e2e_mock_mask_preview.mp4\n"
        )

    def _fake_download(session_name: str, remote_path: str, local_path: Path) -> Path:
        local_path.parent.mkdir(parents=True, exist_ok=True)
        local_path.write_bytes(good_mask_mp4.read_bytes())
        return local_path

    with (
        patch("h3studio.character_swap.check_auth_nonblocking", return_value={"authenticated": True, "reason": "ok"}),
        patch("h3studio.colab_bridge.ensure_session", return_value="G4"),
        patch("h3studio.colab_bridge.stop_session") as mock_stop,
        patch("h3studio.character_swap.exec_python_file", side_effect=_fake_exec),
        patch("h3studio.character_swap.upload_file"),
        patch("h3studio.character_swap.download_file", side_effect=_fake_download),
    ):
        mask_res = preview_character_swap_mask(auto_job, auto_dir, gpu="G4", auto_stop=True, session_name="wan-mask-test")

    assert mock_stop.called
    assert exec_calls == ["wan_mask_bootstrap.py", "wan_mask_render.py"]
    assert mask_res["status"] == "OK"
    assert mask_res["detected_target_point"]["source"] == "fasterrcnn_person"
    assert Path(mask_res["mask_preview_png"]).is_file()
    assert Path(mask_res["report_json"]).is_file()
    assert Path(mask_res["points_preview_png"]).is_file()


def test_multi_positive_points_schema_graph_cli_and_preview(tmp_path: Path) -> None:
    # 1. Deduplicated ordered positive points & bounds validation
    job = CharacterSwapJob(
        job_id="multi_pts",
        video="v.mp4",
        character="c.png",
        mode="replace",
        target_point=(0.43, 0.66),
        positive_points=[(0.435, 0.56), (0.43, 0.66), (0.43, 0.83)],
    )
    assert job.effective_positive_points() == [(0.43, 0.66), (0.435, 0.56), (0.43, 0.83)]

    with pytest.raises(ValueError, match="positive_points"):
        CharacterSwapJob(job_id="bad_pos", video="v.mp4", character="c.png", positive_points=[(1.2, 0.5)])

    # 2. Both full and mask-preview graphs serialize all positive points
    g_full = build_wan_animate_comfy_prompt(
        job,
        quant="fp8",
        remote_video="v.mp4",
        remote_character="c.png",
        width=832,
        height=448,
        total_frames=40,
    )
    g_mask = build_wan_mask_preview_comfy_prompt(
        job,
        remote_video="v.mp4",
        width=832,
        height=448,
        total_frames=40,
    )
    for g in (g_full, g_mask):
        sam = next(n["inputs"] for n in g.values() if n["class_type"] == "Sam2Segmentation")
        pos_id = sam["coordinates_positive"][0]
        coords = json.loads(g[pos_id]["inputs"]["value"])
        assert len(coords) == 3
        assert coords[0] == {"x": 357, "y": 295}
        assert coords[1] == {"x": 361, "y": 250}
        assert coords[2] == {"x": 357, "y": 371}

    # 3. Repeatable --target-point in CLI init, --job override clears old positive_points, & multi-point preview PNG
    src_video = _make_sample_video(tmp_path / "mp.mp4", width=320, height=176, duration=1.0, with_audio=False)
    src_char = _make_sample_image(tmp_path / "actor.png")
    swaps_root = tmp_path / "swaps"
    runner = CliRunner()

    res_init = runner.invoke(
        app,
        [
            "char-swap-init",
            "--video",
            str(src_video),
            "--character",
            str(src_char),
            "--job-id",
            "mp_cli",
            "--target-point",
            "0.43,0.66",
            "--target-point",
            "0.435,0.56",
            "--target-point",
            "0.43,0.83",
            "--swaps-dir",
            str(swaps_root),
        ],
    )
    assert res_init.exit_code == 0, res_init.output
    loaded, loaded_dir = load_character_swap_job(swaps_root / "mp_cli" / "swap_job.json")
    assert loaded.target_point == (0.43, 0.66)
    assert loaded.positive_points == [(0.435, 0.56), (0.43, 0.83)]

    # Overriding --job with a single --target-point clears previous positive_points
    res_ovr = runner.invoke(
        app,
        [
            "char-swap",
            "--job",
            str(loaded_dir / "swap_job.json"),
            "--target-point",
            "0.5,0.5",
            "--preview-mask",
            "--dry-run",
        ],
    )
    assert res_ovr.exit_code == 0, res_ovr.output
    mask_graph = json.loads((loaded_dir / ".build" / "wan_mask_graph.json").read_text(encoding="utf-8"))
    sam = next(n["inputs"] for n in mask_graph.values() if n["class_type"] == "Sam2Segmentation")
    ovr_coords = json.loads(mask_graph[sam["coordinates_positive"][0]]["inputs"]["value"])
    assert len(ovr_coords) == 1

    pts_multi = build_point_preview_image(
        src_video,
        tmp_path / "pts_multi.png",
        width=320,
        height=176,
        target_point=(0.43, 0.66),
        positive_points=[(0.435, 0.56), (0.43, 0.83)],
    )
    with Image.open(pts_multi) as im:
        assert im.size == (320, 176 + 26)


def test_normalize_character_image_pads_portrait_for_landscape_and_clip_crop(tmp_path: Path) -> None:
    import numpy as np

    # Portrait 300x400 with neutral beige backdrop and bright red band at top (hat/head)
    arr = np.full((400, 300, 3), (200, 195, 185), dtype=np.uint8)
    arr[20:80, 100:200] = (230, 30, 30)  # top 5%..20% (would be sliced off by center-crop!)
    src = tmp_path / "portrait_char.png"
    Image.fromarray(arr).save(src)

    out = tmp_path / "padded_char.png"
    normalize_character_image(src, out, target_width=1024, target_height=560)
    with Image.open(out) as im:
        assert im.size == (1024, 560)
        out_arr = np.asarray(im)
        # Side margins seamlessly match outer border median color
        assert tuple(out_arr[280, 10]) == (200, 195, 185)
        assert tuple(out_arr[280, 1010]) == (200, 195, 185)
        # Top red hat/head band is preserved intact (not cropped off)
        assert (out_arr[:, :, 0] > 200).any() and (out_arr[:120, 512, 0] > 200).any()

    job = CharacterSwapJob(job_id="clip_crop_chk", video="v.mp4", character="c.png", mode="replace")
    g = build_wan_animate_comfy_prompt(
        job,
        quant="bf16",
        remote_video="v.mp4",
        remote_character="c.png",
        width=1024,
        height=560,
        total_frames=40,
        clip_vision_crop="center",
    )
    clip_enc = next(n["inputs"] for n in g.values() if n["class_type"] == "CLIPVisionEncode")
    assert clip_enc["crop"] == "center"


def test_face_refine_script_dry_run_and_mocked_e2e(tmp_path: Path) -> None:
    # 1. Script compiles cleanly & references public facefusion ONNX weights + done marker
    src = generate_wan_face_refine_script(
        "fr_01",
        remote_video_path="/content/wan_face_refine/fr_01_in.mp4",
        remote_face_ref_path="/content/wan_face_refine/fr_01_face_ref.png",
        remote_mask_path="/content/wan_face_refine/fr_01_mask.mp4",
        enhance_weight=0.65,
    )
    compile(src, "wan_face_refine.py", "exec")
    assert "inswapper_128.onnx" in src
    assert "gfpgan_1.4.onnx" in src
    assert "WAN_FACE_REFINE_DONE=" in src
    assert "WAN_FACE_REFINE_STATS=" in src

    # 2. Setup rendered swap job with audio + prepared source + mask
    src_video = _make_sample_video(tmp_path / "src.mp4", width=320, height=176, duration=1.0, with_audio=True)
    src_char = _make_sample_image(tmp_path / "char.png")
    face_ref = _make_sample_image(tmp_path / "face_closeup.png", size=(256, 256))
    swaps_root = tmp_path / "swaps"
    job, job_dir = init_character_swap_job(swaps_root, video_path=src_video, character_path=src_char, job_id="fr_job", max_side=320)
    prep = prepare_source_video(src_video, job_dir / "inputs" / "fr_job_prepared.mp4", width=320, height=176, fps=16)
    shutil_target = job_dir / "final" / "fr_job.mp4"
    shutil_target.write_bytes(prep["path"].read_bytes())
    mask_mp4 = _make_mask_video(job_dir / "review" / "fr_job_mask.mp4", [b"\xff" * (320 * 176)] * prep["total_frames"])
    assert mask_mp4.is_file()

    # 3. CLI --refine-face --dry-run
    runner = CliRunner()
    res_dry = runner.invoke(
        app,
        [
            "char-swap",
            "--job",
            str(job_dir / "swap_job.json"),
            "--refine-face",
            "--face-ref",
            str(face_ref),
            "--dry-run",
        ],
    )
    assert res_dry.exit_code == 0, res_dry.output
    assert (job_dir / ".build" / "wan_face_refine.py").is_file()
    assert (job_dir / "inputs" / "fr_job_face_ref.png").is_file()

    # 4. Mocked Colab E2E preserves audio, backs up pre-refine video, updates review & manifest
    fake_silent_out = _make_sample_video(tmp_path / "refined_silent.mp4", width=320, height=176, duration=1.0, with_audio=False)

    class _FakeCompleted:
        def __init__(self, stdout: str) -> None:
            self.returncode = 0
            self.stdout = stdout
            self.stderr = ""

    uploaded: list[str] = []

    with (
        patch("h3studio.character_swap.check_auth_nonblocking", return_value={"authenticated": True, "reason": "ok"}),
        patch("h3studio.colab_bridge.ensure_session", return_value="G4"),
        patch("h3studio.character_swap.upload_file", side_effect=lambda s, l, r: uploaded.append(r)),
        patch(
            "h3studio.character_swap.exec_python_file",
            return_value=_FakeCompleted(
                'WAN_FACE_REFINE_STATS={"total_frames": 16, "swapped_frames": 16, "skipped_frames": 0}\n'
                "WAN_FACE_REFINE_DONE=/content/wan_outputs/fr_job_face_refined.mp4\n"
            ),
        ),
        patch(
            "h3studio.character_swap.download_file",
            side_effect=lambda s, r, l: l.write_bytes(fake_silent_out.read_bytes()),
        ),
    ):
        manifest = refine_character_swap_face(job, job_dir, face_ref=face_ref, gpu="G4", auto_stop=False)

    assert len(uploaded) == 3
    assert any(p.endswith("_mask.mp4") for p in uploaded)
    assert manifest["face_refined"] is True
    assert manifest["face_refine_stats"]["swapped_frames"] == 16
    assert (job_dir / "renders" / "fr_job_pre_face_refine.mp4").is_file()
    assert probe_media(job_dir / "final" / "fr_job.mp4")["has_audio"] is True
    assert (job_dir / "review" / "fr_job_contact.png").is_file()


def test_rgb_face_crop_helpers_and_filename() -> None:
    import numpy as np

    assert face_video_name_for("wan_girl_dance_source.mp4") == "wan_girl_dance_source_face512.mp4"

    job = CharacterSwapJob(job_id="fc_helper", video="v.mp4", character="c.png", mode="move")
    graph = build_wan_animate_comfy_prompt(
        job,
        quant="fp8",
        remote_video="v.mp4",
        remote_character="c.png",
        width=720,
        height=1280,
        total_frames=32,
    )
    render_src = generate_wan_render_script(
        job.job_id,
        graph,
        remote_video_name="v.mp4",
        remote_face_video_name="v_face512.mp4",
        width=720,
        height=1280,
    )
    ns: dict[str, object] = {}
    exec(compile(render_src, "wan_render.py", "exec"), ns)

    # Edge crop pads outside frame bounds with black and resizes cleanly to 512x512 RGB.
    frame = np.full((200, 200, 3), (180, 120, 60), dtype=np.uint8)
    cropped = ns["_crop_square_face_512"](frame, 10.0, 10.0, 100.0)
    assert cropped.shape == (512, 512, 3)
    assert cropped.dtype == np.uint8
    assert tuple(cropped[0, 0]) == (0, 0, 0)
    assert tuple(cropped[400, 400]) == (180, 120, 60)

    # Anchor locks onto the aligned person at t=0, and prev_center tracks continuously at t>0.
    left_face = (80.0, 100.0, 180.0, 220.0, 0.90)
    right_face = (500.0, 110.0, 600.0, 230.0, 0.92)
    picked_t0 = ns["_select_target_face"]([left_face, right_face], 720, 1280, prev_center=None, anchor_px=(130, 350))
    assert picked_t0 == left_face
    picked_t1 = ns["_select_target_face"]([left_face, right_face], 720, 1280, prev_center=(545.0, 165.0), anchor_px=(130, 350))
    assert picked_t1 == right_face


def test_character_lora_slot_graph_dryrun_and_cli(tmp_path: Path) -> None:
    lora_file = tmp_path / "qinghe_wan21_animate.safetensors"
    lora_file.write_bytes(b"FAKE_LORA")
    src_video = _make_sample_video(tmp_path / "dance.mp4", width=320, height=560, duration=1.0, with_audio=False)
    src_char = _make_sample_image(tmp_path / "char.png", size=(320, 560))
    swaps_root = tmp_path / "swaps"

    # 1. ComfyUI graph places custom LoraLoaderModelOnly before ModelSamplingSD3
    job = CharacterSwapJob(
        job_id="lora_slot",
        video=str(src_video),
        character=str(src_char),
        mode="move",
        relight=True,
        character_lora=str(lora_file),
        character_lora_strength=0.65,
    )
    g = build_wan_animate_comfy_prompt(
        job,
        quant="bf16",
        remote_video="v.mp4",
        remote_character="c.png",
        width=320,
        height=560,
        total_frames=16,
        remote_character_lora="char_lora_slot_qinghe_wan21_animate.safetensors",
    )
    sd3_nodes = [n for n in g.values() if n["class_type"] == "ModelSamplingSD3"]
    assert len(sd3_nodes) == 1
    upstream_id = sd3_nodes[0]["inputs"]["model"][0]
    assert g[upstream_id]["class_type"] == "LoraLoaderModelOnly"
    assert g[upstream_id]["inputs"]["lora_name"] == "char_lora_slot_qinghe_wan21_animate.safetensors"
    assert g[upstream_id]["inputs"]["strength_model"] == pytest.approx(0.65)

    # Skipped when strength == 0 or remote_character_lora is None
    g_zero = build_wan_animate_comfy_prompt(
        job.model_copy(update={"character_lora_strength": 0.0}),
        quant="bf16",
        remote_video="v.mp4",
        remote_character="c.png",
        width=320,
        height=560,
        total_frames=16,
        remote_character_lora="char_lora_slot_qinghe_wan21_animate.safetensors",
    )
    lora_names_zero = [n["inputs"]["lora_name"] for n in g_zero.values() if n["class_type"] == "LoraLoaderModelOnly"]
    assert "char_lora_slot_qinghe_wan21_animate.safetensors" not in lora_names_zero

    # 2. Missing LoRA raises FileNotFoundError before Colab
    with pytest.raises(FileNotFoundError, match="Character LoRA file not found"):
        init_character_swap_job(
            swaps_root,
            video_path=src_video,
            character_path=src_char,
            job_id="missing_lora",
            character_lora=tmp_path / "nope.safetensors",
        )

    # 3. CLI char-swap-init + char-swap --dry-run wiring
    runner = CliRunner()
    r_init = runner.invoke(
        app,
        [
            "char-swap-init",
            "--video", str(src_video),
            "--character", str(src_char),
            "--job-id", "cli_lora",
            "--mode", "move",
            "--character-lora", str(lora_file),
            "--character-lora-strength", "0.7",
            "--swaps-dir", str(swaps_root),
        ],
    )
    assert r_init.exit_code == 0, r_init.output
    job_json = swaps_root / "cli_lora" / "swap_job.json"
    r_dry = runner.invoke(
        app,
        ["char-swap", "--job", str(job_json), "--character-lora-strength", "0.6", "--dry-run"],
    )
    assert r_dry.exit_code == 0, r_dry.output
    saved_graph = json.loads((swaps_root / "cli_lora" / ".build" / "wan_graph.json").read_text(encoding="utf-8"))
    char_loras = [
        n["inputs"]
        for n in saved_graph.values()
        if n["class_type"] == "LoraLoaderModelOnly" and n["inputs"]["lora_name"].startswith("char_cli_lora_")
    ]
    assert len(char_loras) == 1
    assert char_loras[0]["strength_model"] == pytest.approx(0.6)


def test_remote_character_lora_dryrun_and_reuse(tmp_path: Path) -> None:
    from h3studio.character_swap import _stage_character_lora_remote

    src_video = _make_sample_video(tmp_path / "dance.mp4", width=320, height=560, duration=1.0, with_audio=False)
    src_char = _make_sample_image(tmp_path / "char.png", size=(320, 560))
    swaps_root = tmp_path / "swaps"
    remote_lora = "/content/drive/MyDrive/cineforge/loras/qinghe_face/qinghe_face_wan21_animate.safetensors"

    # 1. CLI accepts remote /content/... path with no local file check
    runner = CliRunner()
    r_init = runner.invoke(
        app,
        [
            "char-swap-init",
            "--video", str(src_video),
            "--character", str(src_char),
            "--job-id", "remote_lora",
            "--mode", "move",
            "--character-lora", remote_lora,
            "--character-lora-strength", "0.65",
            "--swaps-dir", str(swaps_root),
        ],
    )
    assert r_init.exit_code == 0, r_init.output
    job_json = swaps_root / "remote_lora" / "swap_job.json"
    r_dry = runner.invoke(app, ["char-swap", "--job", str(job_json), "--dry-run"])
    assert r_dry.exit_code == 0, r_dry.output
    saved_graph = json.loads((swaps_root / "remote_lora" / ".build" / "wan_graph.json").read_text(encoding="utf-8"))
    char_loras = [
        n["inputs"]
        for n in saved_graph.values()
        if n["class_type"] == "LoraLoaderModelOnly" and n["inputs"]["lora_name"].startswith("char_remote_lora_")
    ]
    assert len(char_loras) == 1
    assert char_loras[0]["lora_name"] == "char_remote_lora_qinghe_face_wan21_animate.safetensors"

    # 2. _stage_character_lora_remote reuses matching local LoRA found on VM (no upload)
    local_lora = tmp_path / "qinghe_face_wan21_animate.safetensors"
    local_lora.write_bytes(b"FAKE_MATCHING_LORA")
    build_dir = swaps_root / "remote_lora" / ".build"
    fake_done = type("R", (), {"returncode": 0, "stdout": "LORA_STAGED=REUSED:/content/lora_work/qinghe_face/out/wan21_animate/qinghe_face_wan21_animate.safetensors\n", "stderr": ""})()
    with patch("h3studio.character_swap.exec_python_file", return_value=fake_done) as mock_exec:
        reused = _stage_character_lora_remote(
            "sess",
            build_dir,
            target_remote_path="/content/ComfyUI/models/loras/char_test.safetensors",
            local_lora_path=local_lora,
        )
    assert reused is True
    assert mock_exec.call_count == 1
    script_text = (build_dir / "stage_char_lora.py").read_text(encoding="utf-8")
    assert "/content/drive/MyDrive/cineforge" in script_text


def test_animate2_schema_defaults_validation_and_weights() -> None:
    from h3studio.wan_animate import resolve_wan_quant_key

    job = CharacterSwapJob(job_id="a2_default", video="in.mp4", character="char.png", engine="animate2")
    assert job.mode == "move"
    assert job.chunk_frames == 81
    assert job.overlap_frames == 1
    assert job.shift == 5.0
    assert job.prompt == ""
    assert job.effective_relight() is False
    assert job.effective_animate2_variant() == "distill"
    assert job.effective_steps() == 10
    assert job.effective_sampler() == "lcm"

    # Base + turbo uses LightX2V 6-step lcm; no-turbo forces base 20-step euler
    j_base_turbo = CharacterSwapJob(
        job_id="a2_base_turbo",
        video="in.mp4",
        character="char.png",
        engine="animate2",
        animate2_variant="base",
        turbo=True,
    )
    assert j_base_turbo.effective_animate2_variant() == "base"
    assert j_base_turbo.effective_steps() == 6
    assert j_base_turbo.effective_sampler() == "lcm"

    j_base_full = CharacterSwapJob(
        job_id="a2_base_full",
        video="in.mp4",
        character="char.png",
        engine="animate2",
        turbo=False,
    )
    assert j_base_full.effective_animate2_variant() == "base"
    assert j_base_full.effective_steps() == 20
    assert j_base_full.effective_sampler() == "euler"

    # Quant resolution maps fp8 / auto / int8 -> int8 for animate2
    assert resolve_wan_quant_key("bf16", engine="animate2") == "bf16"
    assert resolve_wan_quant_key("int8", engine="animate2") == "int8"
    assert resolve_wan_quant_key("fp8", engine="animate2") == "int8"
    assert resolve_wan_quant_key("auto", engine="animate2") == "int8"

    # Weight lists per variant
    w_distill_bf16 = [w["comfy_path"] for w in required_wan_weights(job, "bf16")]
    assert "diffusion_models/wan_animate_2_distill_bf16.safetensors" in w_distill_bf16
    assert "vae/Wan2_1_VAE_bf16.safetensors" in w_distill_bf16
    assert all("lightx2v" not in p for p in w_distill_bf16)

    w_distill_fp8 = [w["comfy_path"] for w in required_wan_weights(job, "fp8")]
    assert "diffusion_models/wan_animate_2_distill_int8_convrot.safetensors" in w_distill_fp8

    w_base_turbo = [w["comfy_path"] for w in required_wan_weights(j_base_turbo, "int8")]
    assert "diffusion_models/wan_animate_2_int8_convrot.safetensors" in w_base_turbo
    assert "loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors" in w_base_turbo

    w_base_full = [w["comfy_path"] for w in required_wan_weights(j_base_full, "bf16")]
    assert "diffusion_models/wan_animate_2_bf16.safetensors" in w_base_full
    assert all("lightx2v" not in p for p in w_base_full)

    # Validation guards
    with pytest.raises(ValueError, match="mode='move'"):
        CharacterSwapJob(job_id="bad_mode", video="in.mp4", character="char.png", engine="animate2", mode="replace")
    with pytest.raises(ValueError, match="overlap_frames=1"):
        CharacterSwapJob(job_id="bad_ov", video="in.mp4", character="char.png", engine="animate2", overlap_frames=5)
    with pytest.raises(ValueError, match="pose_start_percent"):
        CharacterSwapJob(
            job_id="bad_pct",
            video="in.mp4",
            character="char.png",
            engine="animate2",
            pose_start_percent=0.8,
            pose_end_percent=0.2,
        )
    with pytest.raises(ValueError, match="prompt must be non-empty"):
        CharacterSwapJob(job_id="empty_v1_prompt", video="in.mp4", character="char.png", engine="animate1", prompt="   ")


def test_animate2_comfy_graph_single_multichunk_and_options() -> None:
    # 1. Short single chunk (40f -> length=41) with distill + cache + pose_prompt
    job_short = CharacterSwapJob(
        job_id="a2_short",
        video="src.mp4",
        character="char.png",
        engine="animate2",
        prompt="人物外观描述：红衣少女。背景描述：纯白色。",
        pose_prompt="a person dancing happily",
    )
    g_short = build_wan_animate_comfy_prompt(
        job_short,
        quant="int8",
        remote_video="src.mp4",
        remote_character="char.png",
        width=480,
        height=832,
        total_frames=40,
        has_audio=True,
    )
    classes = [n["class_type"] for n in g_short.values()]
    assert "WanAnimate2ToVideo" in classes
    assert "WanAnimate2Cache" in classes
    assert "SamplerCustom" in classes
    assert "BasicScheduler" in classes
    assert "KSamplerSelect" in classes
    assert "ModelSamplingSD3" in classes
    assert classes.count("CLIPVisionEncode") == 2
    assert classes.count("LoadVideo") == 1
    assert "DWPreprocessor" not in classes
    assert "Sam2Segmentation" not in classes
    assert "WanAnimateToVideo" not in classes
    assert "LoraLoaderModelOnly" not in classes

    cache_in = next(n["inputs"] for n in g_short.values() if n["class_type"] == "WanAnimate2Cache")
    assert cache_in["device"] == "cpu" and cache_in["dtype"] == "int8"

    sd3_id, sd3_node = next((nid, n) for nid, n in g_short.items() if n["class_type"] == "ModelSamplingSD3")
    assert sd3_node["inputs"]["shift"] == 5.0
    sched_in = next(n["inputs"] for n in g_short.values() if n["class_type"] == "BasicScheduler")
    assert sched_in["model"] == [sd3_id, 0]
    assert sched_in["steps"] == 10
    assert sched_in["scheduler"] == "simple"
    ksel_in = next(n["inputs"] for n in g_short.values() if n["class_type"] == "KSamplerSelect")
    assert ksel_in["sampler_name"] == "lcm"

    wan_in = next(n["inputs"] for n in g_short.values() if n["class_type"] == "WanAnimate2ToVideo")
    assert wan_in["length"] == 41
    assert "positive_pose" in wan_in
    assert "clip_vision_output_pose" in wan_in
    assert "background_video" not in wan_in
    assert "character_mask" not in wan_in
    assert "continue_motion" not in wan_in

    # 2. 22-second one-take @ 16fps (352 frames -> 5 chunks: 81, 81, 81, 81, 33)
    job_22s = CharacterSwapJob(
        job_id="a2_22s",
        video="long.mp4",
        character="char.png",
        engine="animate2",
        animate2_cache_device="none",
    )
    g_22s = build_wan_animate_comfy_prompt(
        job_22s,
        quant="bf16",
        remote_video="long.mp4",
        remote_character="char.png",
        width=480,
        height=832,
        total_frames=352,
        has_audio=False,
    )
    c22 = [n["class_type"] for n in g_22s.values()]
    assert "WanAnimate2Cache" not in c22
    assert c22.count("WanAnimate2ToVideo") == 5
    assert c22.count("ImageBatch") == 4

    wan_nodes = [(nid, n["inputs"]) for nid, n in g_22s.items() if n["class_type"] == "WanAnimate2ToVideo"]
    assert [inp["length"] for _, inp in wan_nodes] == [81, 81, 81, 81, 33]
    assert wan_nodes[0][1]["video_frame_offset"] == 0
    assert "continue_motion" not in wan_nodes[0][1]
    for idx in range(1, 5):
        prev_id = wan_nodes[idx - 1][0]
        assert wan_nodes[idx][1]["video_frame_offset"] == [prev_id, 5]
        assert "continue_motion" in wan_nodes[idx][1]
    # Trim batch_index references WanAnimate2ToVideo output slot 4 (trim_image)
    trim_batches = [
        n["inputs"]
        for n in g_22s.values()
        if n["class_type"] == "ImageFromBatch" and isinstance(n["inputs"]["batch_index"], list)
    ]
    assert len(trim_batches) == 5
    assert all(b["batch_index"][1] == 4 for b in trim_batches)
    # Final slice trims 353 -> 352 exact frames
    final_slice = [n["inputs"] for n in g_22s.values() if n["class_type"] == "ImageFromBatch"][-1]
    assert final_slice["batch_index"] == 0 and final_slice["length"] == 352

    # 3. turbo=False uses base bf16 + euler + 20 steps + no LoraLoaderModelOnly
    job_full = CharacterSwapJob(
        job_id="a2_full",
        video="src.mp4",
        character="char.png",
        engine="animate2",
        turbo=False,
    )
    g_full = build_wan_animate_comfy_prompt(
        job_full,
        quant="bf16",
        remote_video="src.mp4",
        remote_character="char.png",
        width=480,
        height=832,
        total_frames=81,
    )
    unet_in = next(n["inputs"] for n in g_full.values() if n["class_type"] == "UNETLoader")
    assert unet_in["unet_name"] == "wan_animate_2_bf16.safetensors"
    assert next(n["inputs"] for n in g_full.values() if n["class_type"] == "KSamplerSelect")["sampler_name"] == "euler"
    assert next(n["inputs"] for n in g_full.values() if n["class_type"] == "BasicScheduler")["steps"] == 20
    assert all(n["class_type"] != "LoraLoaderModelOnly" for n in g_full.values())


def test_animate2_remote_scripts_and_cli_dry_run(tmp_path: Path) -> None:
    src_video = _make_sample_video(tmp_path / "dance.mp4", width=360, height=640, duration=2.0, with_audio=True)
    src_char = _make_sample_image(tmp_path / "hero.png")
    swaps_root = tmp_path / "swaps"

    # 1. Bootstrap & render scripts compile cleanly with zero custom nodes and no YOLO face crop
    job = CharacterSwapJob(job_id="a2_scr", video="v.mp4", character="c.png", engine="animate2")
    boot_src = generate_wan_bootstrap_script(
        "auto",
        {q: required_wan_weights(job, q) for q in ("bf16", "int8")},
        engine="animate2",
        need_sam2=False,
    )
    compile(boot_src, "wan_bootstrap_v2.py", "exec")
    assert "WanAnimate2ToVideo" in boot_src
    assert "ComfyUI-segment-anything-2" not in boot_src
    assert "comfyui_controlnet_aux" not in boot_src
    assert "yoloface_8n.onnx" not in boot_src

    graph = build_wan_animate_comfy_prompt(
        job,
        quant="bf16",
        remote_video="v.mp4",
        remote_character="c.png",
        width=480,
        height=832,
        total_frames=32,
    )
    render_src = generate_wan_render_script(
        job.job_id,
        graph,
        remote_video_name="v.mp4",
        remote_face_video_name=None,
        width=480,
        height=832,
        fps=16,
        auto_detect_target=False,
        attempt_id="v2test",
    )
    compile(render_src, "wan_render_v2.py", "exec")
    assert "REMOTE_FACE_VIDEO_NAME = None" in render_src
    assert "WanAnimate2 prepared for dynamic VRAM loading" in render_src

    # 2. CLI char-swap-init --engine animate2 auto-selects mode=move
    runner = CliRunner()
    r_init = runner.invoke(
        app,
        [
            "char-swap-init",
            "--video", str(src_video),
            "--character", str(src_char),
            "--job-id", "a2_cli",
            "--engine", "animate2",
            "--swaps-dir", str(swaps_root),
        ],
    )
    assert r_init.exit_code == 0, r_init.output
    job_json = swaps_root / "a2_cli" / "swap_job.json"
    saved = json.loads(job_json.read_text(encoding="utf-8"))
    assert saved["engine"] == "animate2"
    assert saved["mode"] == "move"
    assert saved["chunk_frames"] == 81
    assert saved["overlap_frames"] == 1
    assert saved["shift"] == 5.0

    # 3. CLI char-swap --job ... --dry-run emits valid v2 graph + scripts
    r_dry = runner.invoke(app, ["char-swap", "--job", str(job_json), "--gpu", "G4", "--dry-run"])
    assert r_dry.exit_code == 0, r_dry.output
    g_out = json.loads((swaps_root / "a2_cli" / ".build" / "wan_graph.json").read_text(encoding="utf-8"))
    assert any(n["class_type"] == "WanAnimate2ToVideo" for n in g_out.values())
    assert all(n["class_type"] != "DWPreprocessor" for n in g_out.values())
    render_disk = (swaps_root / "a2_cli" / ".build" / "wan_render.py").read_text(encoding="utf-8")
    assert "REMOTE_FACE_VIDEO_NAME = None" in render_disk

    # 4. CLI char-swap --engine animate2 --mode replace fails cleanly with helpful error
    r_bad = runner.invoke(
        app,
        [
            "char-swap",
            "--video", str(src_video),
            "--character", str(src_char),
            "--engine", "animate2",
            "--mode", "replace",
            "--dry-run",
            "--swaps-dir", str(swaps_root),
        ],
    )
    assert r_bad.exit_code != 0
    assert "mode='move'" in r_bad.output
