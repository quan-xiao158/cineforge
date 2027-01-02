"""Tests for CineForge v2 Canonical IR, Provider Registry/Router, ColabComfyRunner, and adapters."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

import pytest

from cineforge.core.capabilities import AuthStatus, CostEstimate, JobResult, ProviderCapabilities, RouteQuery
from cineforge.core.diagnostics import Diagnostic
from cineforge.core.ir import (
    AssetContext,
    CanonicalStoryboard,
    GuideAnchor,
    PromptSpec,
    ShotInputs,
    ShotSpec,
    TaskSpec,
    load_canonical_storyboard,
    migrate_legacy_storyboard_dict,
)
from cineforge.providers import (
    ColabComfyRunner,
    ColabH3Provider,
    ColabSessionConfig,
    ColabWanProvider,
    FlowProvider,
    GeminiMediaProvider,
    KlingProvider,
    MediaProvider,
    ProgressSink,
    ProviderRegistry,
    VolcengineProvider,
    default_registry,
    recommend_providers,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_migrate_real_demo_cyber_cat_and_outro_storyboards() -> None:
    cyber_path = REPO_ROOT / "stories" / "demo_cyber_cat" / "storyboard.json"
    sb = load_canonical_storyboard(cyber_path)

    assert isinstance(sb, CanonicalStoryboard)
    assert sb.story_id == "demo_cyber_cat"
    assert sb.default_provider == "colab_h3"
    assert len(sb.shots) == 3

    s1, s2, s3 = sb.shots
    assert s1.task_type == "fl2v"
    assert s1.inputs.first_frame == "keyframes/shot_01_first.png"
    assert s1.seed == 1001
    assert s2.chain_from_previous is True
    assert s3.task_type == "ref2v"
    assert s3.inputs.depth_video == "previs/shot_03_depth.mp4"
    assert s3.inputs.guides == [GuideAnchor(image="assets/scenes/neon_rooftop.png", frame_idx=-1)]
    assert s3.provider_options["control"]["blender_script"] == "blender/shot_03_scene.py"
    assert s3.provider_options["control"]["blender_depth_near"] == 1.0
    assert s3.provider_options["control"]["blender_depth_far"] == 22.0
    assert s3.provider_options["colab_h3"]["ref_image_size"] == "match"

    outro_path = REPO_ROOT / "stories" / "gugugaga_outro" / "storyboard.json"
    outro = load_canonical_storyboard(outro_path)
    assert outro.provider_options["volcengine"]["model"] == "seedance-2.5"
    assert outro.shots[0].task_type == "ref2v"
    assert outro.shots[0].inputs.ref_videos == ["assets/audio/gugugaga_voice_warm_ref.mp4"]
    assert outro.shots[0].provider_options["colab_h3"]["use_ref_video_audio"] is True
    assert outro.shots[0].provider_options["colab_h3"]["steps"] == 30


def test_migrate_all_repo_storyboards_and_volc_legacy_fields() -> None:
    paths = sorted((REPO_ROOT / "stories").glob("*/storyboard.json"))
    assert paths
    for p in paths:
        sb = load_canonical_storyboard(p)
        assert sb.story_id
        assert len(sb.shots) >= 1

    raw = {
        "story_id": "volc_mix",
        "title": "Mixed",
        "aspect": "9:16",
        "backend": "volcengine",
        "volc_model": "seedance-2.5-flash",
        "volc_resolution": "1080p",
        "volc_generate_audio": False,
        "volc_watermark": True,
        "shots": [
            {
                "id": "s1",
                "mode": "t2va",
                "duration_sec": 6.0,
                "prompt": "A serene dawn lake.",
                "volc_camera_fixed": True,
                "volc_local_video_fallback": "error",
            },
            {
                "id": "s2",
                "mode": "ref2va",
                "duration_sec": 5.0,
                "prompt": "Speaking shot",
                "backend": "colab_h3",
                "dialogue_audio": "audio/line.wav",
                "dialogue_audio_mode": "reference",
                "auto_fit_duration": True,
                "kling_extra_flag": "keep-me",
            },
        ],
    }
    sb = migrate_legacy_storyboard_dict(raw)
    assert sb.default_provider == "volcengine"
    assert sb.default_model == "seedance-2.5-flash"
    assert sb.provider_options["volcengine"] == {
        "model": "seedance-2.5-flash",
        "resolution": "1080p",
        "generate_audio": False,
        "watermark": True,
    }
    assert sb.shots[0].task_type == "t2v"
    assert sb.shots[0].resolution == "1080p"
    assert sb.shots[0].provider_options["volcengine"]["camera_fixed"] is True
    assert sb.shots[0].provider_options["volcengine"]["local_video_fallback"] == "error"
    assert sb.shots[1].provider == "colab_h3"
    assert sb.shots[1].inputs.audio_ref == "audio/line.wav"
    assert sb.shots[1].provider_options["colab_h3"]["dialogue_audio_mode"] == "reference"
    assert sb.shots[1].provider_options["colab_h3"]["auto_fit_duration"] is True
    assert sb.shots[1].provider_options["extra"]["kling_extra_flag"] == "keep-me"

    # Canonical dict round-trip remains idempotent
    round_trip = migrate_legacy_storyboard_dict(json.loads(sb.model_dump_json()))
    assert round_trip == sb


def test_zero_invasion_custom_provider_registration_and_routing() -> None:
    class MockLipSyncProvider:
        capabilities = ProviderCapabilities(
            provider_id="colab_lipsync_mock",
            display_name="Mock Colab LipSync",
            execution_mode="remote_gpu",
            supported_tasks={"lip_sync"},
            min_duration_sec=1.0,
            max_duration_sec=60.0,
            allowed_aspects={"9:16", "16:9"},
            supports_local_real_face=True,
            supports_first_last_frame=False,
            supports_audio_lip_sync=True,
            supports_ref_voice_binding=True,
            cost_unit="colab_cu",
        )

        def check_auth(self) -> AuthStatus:
            return AuthStatus(provider_id=self.capabilities.provider_id, authenticated=True)

        def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
            return []

        def estimate_cost(self, task: TaskSpec) -> CostEstimate:
            return CostEstimate(provider_id=self.capabilities.provider_id, amount=0.25, unit="colab_cu")

        def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
            return {"mock": True}

        def execute(
            self,
            task: TaskSpec,
            ctx: AssetContext,
            progress: Optional[ProgressSink] = None,
        ) -> JobResult:
            return JobResult(provider_id=self.capabilities.provider_id, status="succeeded")

    reg = default_registry()
    assert {p.capabilities.provider_id for p in reg.list_providers()} == {
        "bella",
        "colab_h3",
        "colab_infinitetalk",
        "colab_wan",
        "flow",
        "gemini_media",
        "kling",
        "volcengine",
    }

    base_recs = recommend_providers(
        RouteQuery(task_type="lip_sync", duration_sec=8.0, aspect="9:16", needs_audio_lip_sync=True),
        registry=reg,
    )
    assert base_recs[0].provider_id == "colab_infinitetalk"
    assert base_recs[0].eligible is True

    mock = MockLipSyncProvider()
    assert isinstance(mock, MediaProvider)
    reg.register(mock)
    assert reg.get("colab_lipsync_mock") is mock

    recs = recommend_providers(
        RouteQuery(
            task_type="lip_sync",
            duration_sec=8.0,
            aspect="9:16",
            needs_audio_lip_sync=True,
            preferred_providers=["colab_lipsync_mock"],
        ),
        registry=reg,
    )
    assert recs[0].provider_id == "colab_lipsync_mock"
    assert recs[0].eligible is True
    assert recs[0].estimated_cost is not None and recs[0].estimated_cost.amount == 0.25

    by_id = {r.provider_id: r for r in recs}
    assert by_id["flow"].eligible is False
    assert any("lip-sync" in b.lower() and "colab" in b.lower() for b in by_id["flow"].blockers)


def test_router_capability_rules_and_cost_estimates() -> None:
    # Local real face blocks volcengine without asset://, allows colab_h3
    real_face_recs = {
        r.provider_id: r
        for r in recommend_providers(
            RouteQuery(task_type="ref2v", duration_sec=5.0, aspect="9:16", uses_local_real_face=True)
        )
    }
    assert real_face_recs["volcengine"].eligible is False
    assert real_face_recs["colab_h3"].eligible is True

    # Private asset:// bypasses Seedance local real-face block
    ark_asset_recs = {
        r.provider_id: r
        for r in recommend_providers(
            RouteQuery(
                task_type="ref2v",
                duration_sec=5.0,
                aspect="9:16",
                uses_local_real_face=True,
                has_ark_private_asset=True,
            )
        )
    }
    assert ark_asset_recs["volcengine"].eligible is True

    # First/last + ref_images mutual exclusivity blocks flow/volc/h3, allows kling
    combo_recs = {
        r.provider_id: r
        for r in recommend_providers(
            RouteQuery(
                task_type="ref2v",
                duration_sec=6.0,
                aspect="9:16",
                needs_first_last_frame=True,
                needs_ref_images=True,
            )
        )
    }
    assert combo_recs["flow"].eligible is False
    assert combo_recs["volcengine"].eligible is False
    assert combo_recs["colab_h3"].eligible is False
    assert combo_recs["kling"].eligible is True

    # Duration > 15s and 1:1 aspect block flow
    flow_limit_recs = {
        r.provider_id: r
        for r in recommend_providers(RouteQuery(task_type="t2v", duration_sec=20.0, aspect="1:1"))
    }
    assert flow_limit_recs["flow"].eligible is False
    assert flow_limit_recs["kling"].eligible is True
    assert flow_limit_recs["volcengine"].eligible is True

    # Flow credit math from SKILL.md
    flow = FlowProvider()
    assert flow.estimate_cost(ShotSpec(id="i", task_type="image_gen")).amount == 0.0
    assert flow.estimate_cost(ShotSpec(id="v10", task_type="t2v", duration_sec=10.0)).amount == 30.0
    assert flow.estimate_cost(ShotSpec(id="v15", task_type="t2v", duration_sec=15.0)).amount == 60.0


def test_h3_lint_rules() -> None:
    h3 = ColabH3Provider()
    ctx = AssetContext()

    bad = ShotSpec(
        id="shot_bad",
        task_type="ref2v",
        prompt=PromptSpec(
            raw=(
                "completely locked static shot. [Shot 2] The boy never look at camera "
                "with starlight in his eyes, tracks forward as he walks into the gate, "
                "and says in an off-screen voiceover <d>[Chinese] 你好……~</d>"
            )
        ),
        inputs=ShotInputs(ref_images=["a.png", "b.png", "c.png", "d.png"]),
        provider_options={"colab_h3": {"ref_image_size": "max"}},
    )
    rules = {f.rule_id: f.severity for f in h3.validate_task(bad, ctx)}
    assert rules["H3_NEGATIVE_PHRASE"] == "warning"
    assert rules["H3_FANTASY_EYE_TRIGGER"] == "warning"
    assert rules["H3_MULTI_SHOT_STATIC_CONFLICT"] == "error"
    assert rules["H3_REF_SIZE_PERF"] == "warning"
    assert rules["H3_STATIC_CAMERA_WALKIN"] == "warning"
    assert rules["H3_VOICEOVER_LIP_LOCK"] == "warning"
    assert rules["H3_DIALOGUE_PUNCTUATION"] == "error"

    # Closed-lip anchor phrase itself must NOT trigger H3_NEGATIVE_PHRASE
    clean_vo = ShotSpec(
        id="shot_ok",
        task_type="ref2v",
        prompt=PromptSpec(
            raw="He says in an off-screen voiceover <d>[Chinese] 出发吧!</d> while his lips remain completely closed."
        ),
        inputs=ShotInputs(ref_images=["a.png"]),
    )
    clean_rules = {f.rule_id for f in h3.validate_task(clean_vo, ctx)}
    assert "H3_NEGATIVE_PHRASE" not in clean_rules
    assert "H3_VOICEOVER_LIP_LOCK" not in clean_rules


def test_colab_comfy_runner_and_plugins_with_mock_transport(tmp_path: Path) -> None:
    calls: list[tuple[str, Any]] = []

    class MockTransport:
        def has_auth(self) -> bool:
            return True

        def ensure_session(self, cfg: ColabSessionConfig) -> str:
            calls.append(("ensure_session", cfg.gpu))
            return "sess-1"

        def run_remote_python(self, session_id: str, script: str) -> dict[str, Any]:
            calls.append(("run_remote_python", session_id))
            if "CONFIG = json.loads" in script:
                return {"ok": True}
            return {"prompt_id": "pid-99"}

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
            return {"remote_output": "/content/cineforge_work/outputs/s1.mp4"}

        def download_file(self, session_id: str, remote_path: str, local_path: Path) -> Path:
            calls.append(("download_file", remote_path))
            local_path.parent.mkdir(parents=True, exist_ok=True)
            local_path.write_bytes(b"mp4")
            return local_path

        def stop_session(self, session_id: str) -> None:
            calls.append(("stop_session", session_id))

    local_ref = tmp_path / "local_char.png"
    local_ref.write_bytes(b"png")
    runner = ColabComfyRunner(transport=MockTransport())
    h3 = ColabH3Provider(runner=runner)

    task = ShotSpec(
        id="s1",
        task_type="ref2v",
        duration_sec=5.0,
        prompt=PromptSpec(raw="Walks calmly."),
        inputs=ShotInputs(
            ref_images=[str(local_ref), "drive://assets/scene.png"],
            depth_video="drive://previs/depth.mp4",
        ),
        provider_options={"drive_mount_path": "/content/drive/MyDrive/CineForge_Vault", "colab_h3": {"turbo": True}},
    )
    dry = h3.build_dry_run(task, AssetContext(base_dir=tmp_path))
    assert dry["remote_inputs"]["ref_image_2"] == "/content/drive/MyDrive/CineForge_Vault/assets/scene.png"
    assert "minimax_h3_fun_controlnet_union_2.0" in dry["bootstrap_preview"]
    assert "drive.mount('/content/drive')" in dry["bootstrap_preview"]

    result = h3.execute(task, AssetContext(base_dir=tmp_path))
    assert result.status == "succeeded"
    assert result.remote_task_id == "pid-99"
    assert result.cost is not None and result.cost.unit == "colab_cu"
    assert ("upload_file", "local_char.png") in calls
    # Drive-mounted inputs skip upload
    assert not any(c[0] == "upload_file" and c[1] in ("scene.png", "depth.mp4") for c in calls)
    assert ("stop_session", "sess-1") in calls

    wan = ColabWanProvider(runner=runner)
    wan_task = ShotSpec(
        id="swap_1",
        task_type="char_swap",
        duration_sec=4.0,
        inputs=ShotInputs(ref_images=[str(local_ref)], ref_videos=["drive://videos/drive.mp4"]),
    )
    wan_dry = wan.build_dry_run(wan_task, AssetContext(base_dir=tmp_path))
    node_names = {n["name"] for n in wan_dry["custom_nodes"]}
    assert "ComfyUI-segment-anything-2" in node_names
    assert any(w["key"] == "relight_lora" for w in wan_dry["weights"])

    wan_secs = {
        g: wan.estimate_cost(
            ShotSpec(
                id=f"swap_{g}",
                task_type="char_swap",
                duration_sec=5.0,
                provider_options={"colab_wan": {"gpu": g, "quant": "bf16", "turbo": False}},
            )
        ).breakdown["est_sec"]
        for g in ("H100", "G4", "A100")
    }
    assert wan_secs["H100"] < wan_secs["G4"] < wan_secs["A100"]


def test_volcengine_dry_run_and_mcp_bridges_do_not_fake_live_exec(tmp_path: Path) -> None:
    img = tmp_path / "first.png"
    img.write_bytes(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
        b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\xc9\xfe\x92\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    volc = VolcengineProvider()
    task = ShotSpec(
        id="v1",
        task_type="fl2v",
        duration_sec=5.0,
        aspect="16:9",
        resolution="720p",
        prompt=PromptSpec(raw="Sunset horizon."),
        inputs=ShotInputs(first_frame="first.png"),
    )
    dry = volc.build_dry_run(task, AssetContext(base_dir=tmp_path))
    assert dry["endpoint"] == "/contents/generations/tasks"
    assert dry["payload"]["duration"] == 5
    assert dry["estimated_cost"]["unit"] == "cny"
    assert dry["estimated_cost"]["amount"] > 0

    for provider in (FlowProvider(), KlingProvider(), GeminiMediaProvider()):
        t = ShotSpec(id="m1", task_type="image_gen" if provider.capabilities.provider_id == "gemini_media" else "t2v")
        res = provider.execute(t, AssetContext(base_dir=tmp_path))
        assert res.status == "manual_required"
        assert "ingest_command" in res.metadata
