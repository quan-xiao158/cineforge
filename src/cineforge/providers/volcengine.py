"""Thin Volcengine Ark (Seedance / Seedream) MediaProvider wrapping h3studio.volc_ark."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from cineforge.core.capabilities import AuthStatus, CostEstimate, JobResult, ProviderCapabilities
from cineforge.core.diagnostics import Diagnostic
from cineforge.core.ir import AssetContext, TaskSpec
from cineforge.providers.base import ProgressSink
from h3studio.config import get_tos_config
from h3studio.cost import VOLC_CNY_PER_SEC
from h3studio.volc_ark import (
    build_volc_task_payload,
    check_volc_status,
    generate_keyframe_volcengine,
    is_remote_uri,
    redact_payload_for_preview,
    resolve_volc_image_model,
    resolve_volc_video_model,
    submit_and_wait_volc_video_task,
)


def _volc_opts(task: TaskSpec) -> dict[str, Any]:
    nested = task.provider_options.get("volcengine")
    merged = dict(nested) if isinstance(nested, dict) else {}
    for key in ("model", "resolution", "generate_audio", "watermark", "camera_fixed", "local_video_fallback"):
        if key not in merged and key in task.provider_options:
            merged[key] = task.provider_options[key]
    return merged


def _volc_mode(task_type: str) -> str:
    return "ref2va" if task_type == "ref2v" else "fl2va"


class VolcengineProvider:
    """Direct API provider delegating HTTP/SigV4/payload logic to h3studio.volc_ark."""

    capabilities = ProviderCapabilities(
        provider_id="volcengine",
        display_name="Volcengine Ark (Seedance / Seedream)",
        execution_mode="direct_api",
        supported_tasks={"t2v", "i2v", "fl2v", "ref2v", "image_gen"},
        min_duration_sec=4.0,
        max_duration_sec=30.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="1080p",
        default_fps=24,
        supports_local_real_face=False,
        supports_first_last_frame=True,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=False,
        supports_3d_control=False,
        cost_unit="cny",
        notes=[
            "Seedance 2.x rejects raw local real faces unless uploaded as private asset:// URIs.",
            "Normal fl2v mode and ref2v mode are mutually exclusive; last_frame requires first_frame.",
        ],
    )

    def check_auth(self) -> AuthStatus:
        info = check_volc_status()
        ok = bool(info.get("authenticated"))
        reason = str(info.get("reason") or "")
        status = "ready" if ok else ("missing_auth" if reason == "missing_ark_api_key" else "unavailable")
        return AuthStatus(
            provider_id=self.capabilities.provider_id,
            authenticated=ok,
            status=status,
            message=reason or ("ready" if ok else "ARK_API_KEY check failed"),
            details=info,
        )

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = []
        if task.task_type not in self.capabilities.supported_tasks:
            findings.append(
                Diagnostic(
                    rule_id="VOLC_UNSUPPORTED_TASK",
                    severity="error",
                    shot_id=task.id,
                    message=f"Volcengine does not support task_type='{task.task_type}'.",
                    suggestion="Choose one of: t2v, i2v, fl2v, ref2v, image_gen.",
                )
            )
            return findings

        if task.task_type == "image_gen":
            return findings

        if task.duration_sec > self.capabilities.max_duration_sec:
            findings.append(
                Diagnostic(
                    rule_id="VOLC_DURATION_LIMIT",
                    severity="error",
                    shot_id=task.id,
                    message=f"duration_sec={task.duration_sec}s exceeds Seedance limit ({self.capabilities.max_duration_sec}s).",
                    suggestion="Split the shot or trim duration to <= 30s.",
                )
            )

        if task.inputs.last_frame and not task.inputs.first_frame and not task.chain_from_previous:
            findings.append(
                Diagnostic(
                    rule_id="VOLC_LAST_FRAME_ONLY",
                    severity="error",
                    shot_id=task.id,
                    message="Volcengine Ark does not support last_frame without first_frame.",
                    suggestion="Provide first_frame or set chain_from_previous=True.",
                )
            )

        if (task.inputs.first_frame or task.inputs.last_frame) and task.inputs.ref_images:
            findings.append(
                Diagnostic(
                    rule_id="VOLC_FL_REF_EXCLUSIVE",
                    severity="error",
                    shot_id=task.id,
                    message="Seedance normal mode cannot combine first/last frames with ref_images.",
                    suggestion="Use either fl2v (first_frame/last_frame) or ref2v (ref_images).",
                )
            )

        for ref in [task.inputs.first_frame, task.inputs.last_frame, *task.inputs.ref_images, *task.inputs.ref_videos]:
            if not ref or is_remote_uri(ref):
                continue
            p = Path(ref)
            resolved = p if p.is_absolute() else (ctx.base_dir / p).resolve()
            if not resolved.is_file():
                findings.append(
                    Diagnostic(
                        rule_id="VOLC_MISSING_ASSET",
                        severity="error",
                        shot_id=task.id,
                        message=f"Missing local asset: {ref}",
                        suggestion="Ensure the file exists or reference an asset:// / https:// URI.",
                    )
                )

        if task.inputs.depth_video and not is_remote_uri(task.inputs.depth_video):
            findings.append(
                Diagnostic(
                    rule_id="VOLC_CONTROL_VIDEO_FALLBACK",
                    severity="warning",
                    shot_id=task.id,
                    message="Volcengine Ark does not support H3 Depth ControlNet natively; local depth video falls back to TOS upload or keyframes.",
                    suggestion="Use colab_h3 when strict 3D depth camera control is required.",
                )
            )
        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        opts = _volc_opts(task)
        if task.task_type == "image_gen":
            model_id = resolve_volc_image_model(task.model or opts.get("model"))
            return CostEstimate(
                provider_id=self.capabilities.provider_id,
                amount=0.0,
                unit="cny",
                summary=f"Seedream image ({model_id}) — billed per image by ARK_API_KEY tier",
                breakdown={"model": model_id, "task_type": "image_gen"},
            )

        model_id, meta = resolve_volc_video_model(task.model or opts.get("model"))
        alias = str(meta.get("alias") or "default")
        resolution = str(opts.get("resolution") or task.resolution or "720p")
        billable_sec = float(max(4, int(round(task.duration_sec))))
        tier = VOLC_CNY_PER_SEC.get(alias, VOLC_CNY_PER_SEC["default"])
        rate = tier.get(resolution, tier["720p"])
        est_cny = round(billable_sec * rate, 2)
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=est_cny,
            unit="cny",
            summary=f"~¥{est_cny:.2f} ({billable_sec:.0f}s @ {resolution}, {alias})",
            breakdown={"model": model_id, "resolution": resolution, "billable_sec": billable_sec, "rate_cny_per_sec": rate},
        )

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
        opts = _volc_opts(task)
        if task.task_type == "image_gen":
            model_id = resolve_volc_image_model(task.model or opts.get("model"))
            return {
                "provider_id": self.capabilities.provider_id,
                "endpoint": "/images/generations",
                "payload": {
                    "model": model_id,
                    "prompt": task.prompt.raw,
                    "size": str(opts.get("size") or "2K"),
                    "ref_images": list(task.inputs.ref_images),
                },
                "notices": [],
                "estimated_cost": self.estimate_cost(task).model_dump(),
            }

        model_id, meta = resolve_volc_video_model(task.model or opts.get("model"))
        payload, notices = build_volc_task_payload(
            model_id=model_id,
            model_meta=meta,
            mode=_volc_mode(task.task_type),
            prompt=task.prompt.raw,
            ratio=task.aspect,
            resolution=str(opts.get("resolution") or task.resolution or "720p"),
            duration_sec=task.duration_sec,
            story_dir=ctx.base_dir,
            first_frame=task.inputs.first_frame,
            last_frame=task.inputs.last_frame,
            ref_images=task.inputs.ref_images,
            ref_videos=task.inputs.ref_videos,
            control_video=task.inputs.depth_video,
            seed=task.seed,
            generate_audio=bool(opts.get("generate_audio", True)),
            watermark=bool(opts.get("watermark", False)),
            camera_fixed=opts.get("camera_fixed"),
            local_video_fallback=str(opts.get("local_video_fallback") or "keyframes"),
            tos_cfg=get_tos_config(),
        )
        return {
            "provider_id": self.capabilities.provider_id,
            "endpoint": "/contents/generations/tasks",
            "payload": redact_payload_for_preview(payload),
            "notices": notices,
            "estimated_cost": self.estimate_cost(task).model_dump(),
        }

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        opts = _volc_opts(task)
        out_dir = ctx.base_dir / "renders"
        if progress:
            progress("prepare", 10.0, f"Preparing Volcengine task {task.id}")

        if task.task_type == "image_gen":
            out_png = out_dir / f"{task.id}.png"
            refs = [p if p.is_absolute() else (ctx.base_dir / p).resolve() for p in map(Path, task.inputs.ref_images)]
            generate_keyframe_volcengine(
                task.prompt.raw,
                out_png,
                ref_images=refs or None,
                model=task.model or opts.get("model"),
                size=str(opts.get("size") or "2K"),
                watermark=bool(opts.get("watermark", False)),
            )
            return JobResult(
                provider_id=self.capabilities.provider_id,
                status="succeeded",
                output_paths=[str(out_png)],
                cost=self.estimate_cost(task),
            )

        model_id, meta = resolve_volc_video_model(task.model or opts.get("model"))
        payload, notices = build_volc_task_payload(
            model_id=model_id,
            model_meta=meta,
            mode=_volc_mode(task.task_type),
            prompt=task.prompt.raw,
            ratio=task.aspect,
            resolution=str(opts.get("resolution") or task.resolution or "720p"),
            duration_sec=task.duration_sec,
            story_dir=ctx.base_dir,
            first_frame=task.inputs.first_frame,
            last_frame=task.inputs.last_frame,
            ref_images=task.inputs.ref_images,
            ref_videos=task.inputs.ref_videos,
            control_video=task.inputs.depth_video,
            seed=task.seed,
            generate_audio=bool(opts.get("generate_audio", True)),
            watermark=bool(opts.get("watermark", False)),
            camera_fixed=opts.get("camera_fixed"),
            local_video_fallback=str(opts.get("local_video_fallback") or "keyframes"),
            tos_cfg=get_tos_config(),
        )
        if progress:
            progress("submit", 30.0, f"Submitting Seedance task ({model_id})")
        out_mp4 = out_dir / f"{task.id}.mp4"
        res = submit_and_wait_volc_video_task(payload, out_mp4)
        if progress:
            progress("done", 100.0, f"Saved {out_mp4.name}")
        return JobResult(
            provider_id=self.capabilities.provider_id,
            status="succeeded",
            remote_task_id=str(res.get("task_id") or "") or None,
            output_paths=[str(out_mp4)],
            cost=self.estimate_cost(task),
            metadata={"model": res.get("model"), "usage": res.get("usage"), "notices": notices},
        )
