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
    build_swap_review_artifacts,
    init_character_swap_job,
    load_character_swap_job,
    mux_original_audio,
    normalize_voice_reference,
    parse_point_option,
    prepare_source_video,
    run_character_swap,
)
from h3studio.cli import app
from h3studio.media import ffmpeg_bin, probe_media
from h3studio.wan_animate import (
    AUTO_POSITIVE_POINTS_TOKEN,
    CharacterSwapJob,
    align_wan_length,
    build_wan_animate_comfy_prompt,
    plan_wan_chunks,
    required_wan_weights,
    resolve_wan_dimensions,
)
from h3studio.wan_remote_payloads import (
    generate_wan_bootstrap_script,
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
    assert mov.effective_cfg() == 4.0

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
    assert classes.count("DWPreprocessor") == 2
    assert classes.count("WanAnimateToVideo") == 2
    assert classes.count("ImageBatch") == 1
    assert classes.count("LoraLoaderModelOnly") == 2  # LightX2V + Relight

    # Auto positive points token injected in PrimitiveString
    prim_vals = [n["inputs"]["value"] for n in g_rep.values() if n["class_type"] == "PrimitiveString"]
    assert AUTO_POSITIVE_POINTS_TOKEN in prim_vals
    assert any('"x": 48' in v for v in prim_vals)

    # Second WanAnimateToVideo links video_frame_offset=[wan0, 5] & continue_motion
    wan_nodes = [(nid, n["inputs"]) for nid, n in g_rep.items() if n["class_type"] == "WanAnimateToVideo"]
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
        width=640,
        height=480,
        auto_detect_target=True,
        attempt_id="abc123",
    )
    compile(render_src, "wan_render.py", "exec")
    assert "WAN_RENDER_DONE=" in render_src
    assert "WAN_TARGET_POINT=" in render_src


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
