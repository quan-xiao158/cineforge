"""Tests for headless Blender 5.2.1 previs, ref_videos, and MiniMaxH3FunControlNetApply."""

from __future__ import annotations

from pathlib import Path

from h3studio.blender_previs import check_blender_version, render_blender_script
from h3studio.comfy_graph import build_shot_comfy_prompt, required_hf_files
from h3studio.media import probe_media
from h3studio.models import Shot, Storyboard


def test_comfy_graph_ref_videos_and_controlnet() -> None:
    sb = Storyboard(
        story_id="ctrl_test",
        title="ControlNet + RefVideo Test",
        turbo=False,
        shots=[
            Shot(
                id="s_refvid",
                mode="ref2va",
                duration_sec=5.0,
                ref_images=["assets/char.png"],
                ref_videos=["previs/s1_shaded.mp4"],
                use_ref_video_audio=False,
                control_video="previs/s1_depth.mp4",
                control_strength=0.8,
                control_start_percent=0.0,
                control_end_percent=0.85,
                prompt=(
                    "subject_definitions:\n<Subject 1> from <Picture 1> in <Video 1>\n\n"
                    "detailed_description:\n[Shot 1] <Subject 1> follows <Video 1>."
                ),
            ),
            Shot(
                id="s_refvid_aud",
                mode="ref2va",
                duration_sec=5.0,
                ref_videos=["previs/s2_shaded.mp4"],
                use_ref_video_audio=True,
                prompt="subject_definitions:\n<Video 1>\n\ndetailed_description:\n[Shot 1] <Video 1>.",
            ),
        ],
    )

    files_int8 = required_hf_files(sb, quant="int8")
    assert "model_patches/minimax_h3_fun_controlnet_union_2.0_pruned_int8_convrot.safetensors" in files_int8
    files_fp8 = required_hf_files(sb, quant="fp8")
    assert "model_patches/minimax_h3_fun_controlnet_union_2.0_pruned_bf16.safetensors" in files_fp8

    g0 = build_shot_comfy_prompt(
        sb,
        0,
        quant="int8",
        remote_inputs={
            "ref_images": ["char.png"],
            "ref_videos": ["shaded.mp4"],
            "control_video": "depth.mp4",
        },
    )
    classes0 = [n["class_type"] for n in g0.values()]
    assert "ModelPatchLoader" in classes0
    assert "MiniMaxH3FunControlNetApply" in classes0
    assert classes0.count("LoadVideo") == 2
    assert classes0.count("GetVideoComponents") == 2

    ctrl_id = next(nid for nid, n in g0.items() if n["class_type"] == "MiniMaxH3FunControlNetApply")
    sched = next(n["inputs"] for n in g0.values() if n["class_type"] == "BasicScheduler")
    guider = next(n["inputs"] for n in g0.values() if n["class_type"] == "BasicGuider")
    assert sched["model"] == [ctrl_id, 0]
    assert guider["model"] == [ctrl_id, 0]

    ref0 = next(n["inputs"] for n in g0.values() if n["class_type"] == "MiniMaxH3ReferenceToVideo")
    assert "ref_videos.ref_video_0" in ref0
    assert "ref_video_audios.ref_video_audio_0" not in ref0

    g1 = build_shot_comfy_prompt(
        sb,
        1,
        quant="int8",
        remote_inputs={"ref_videos": ["shaded2.mp4"]},
    )
    ref1 = next(n["inputs"] for n in g1.values() if n["class_type"] == "MiniMaxH3ReferenceToVideo")
    assert "ref_videos.ref_video_0" in ref1
    assert "ref_video_audios.ref_video_audio_0" in ref1


def test_blender_previs_end_to_end(tmp_path: Path) -> None:
    ver = check_blender_version()
    assert "Blender" in ver

    script = tmp_path / "scene.py"
    script.write_text(
        "import h3previs as hp\n"
        "hp.reset_scene()\n"
        "hp.add_ground(size=20.0)\n"
        "hero = hp.add_character_proxy('Hero', location=(0, 0, 0), color=(0.9, 0.4, 0.2))\n"
        "hp.keyframe(hero, t=0.0, location=(0.0, -0.5, 0.0))\n"
        "hp.keyframe(hero, t=1.0, location=(0.0, 0.5, 0.0))\n"
        "hp.setup_three_point_lighting()\n"
        "hp.animate_camera([\n"
        "    {'t': 0.0, 'location': (2.0, -3.5, 1.5)},\n"
        "    {'t': 1.0, 'location': (-1.5, -3.5, 1.5)},\n"
        "], look_at=hero)\n",
        encoding="utf-8",
    )

    shaded_mp4 = tmp_path / "shaded.mp4"
    depth_mp4 = tmp_path / "depth.mp4"
    contact_png = tmp_path / "contact.png"

    res = render_blender_script(
        script,
        output_shaded_mp4=shaded_mp4,
        output_depth_mp4=depth_mp4,
        output_contact_png=contact_png,
        width=640,
        height=384,
        fps=24,
        frame_count=22,
        render_scale=0.5,
        samples=2,
        depth_near=0.5,
        depth_far=15.0,
    )
    assert res["shaded_mp4"].is_file()
    assert res["depth_mp4"].is_file()
    assert res["contact_png"].is_file()

    s_info = probe_media(shaded_mp4)
    d_info = probe_media(depth_mp4)
    assert s_info["width"] == 320 and s_info["height"] == 192
    assert s_info["nb_frames"] == 22
    assert d_info["width"] == 320 and d_info["height"] == 192
    assert d_info["nb_frames"] == 22
