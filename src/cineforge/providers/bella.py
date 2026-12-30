"""Thin Bella Image API MediaProvider wrapping h3studio.bella."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

from cineforge.core.capabilities import AuthStatus, CostEstimate, JobResult, ProviderCapabilities
from cineforge.core.diagnostics import Diagnostic
from cineforge.core.ir import AssetContext, TaskSpec
from cineforge.providers.base import ProgressSink
from h3studio.bella import (
    BELLA_BASE_URL,
    check_bella_status,
    generate_bella_image,
    resolve_bella_image_model,
    resolve_bella_image_size,
)


def _bella_opts(task: TaskSpec) -> dict[str, Any]:
    nested = task.provider_options.get("bella")
    merged = dict(nested) if isinstance(nested, dict) else {}
    for key in ("model", "size", "user"):
        if key not in merged and key in task.provider_options:
            merged[key] = task.provider_options[key]
    return merged


def _is_http_url(value: str) -> bool:
    return urlparse(value.strip()).scheme in {"http", "https"}


class BellaImageProvider:
    """Direct API provider for Bella's selectable image models."""

    capabilities = ProviderCapabilities(
        provider_id="bella",
        display_name="Bella Image API (Seedream 5.5 / GPT Image 2)",
        execution_mode="direct_api",
        supported_tasks={"image_gen"},
        min_duration_sec=0.0,
        max_duration_sec=0.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="2K",
        default_fps=0,
        supports_local_real_face=True,
        supports_first_last_frame=False,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=False,
        supports_3d_control=False,
        cost_unit="cny",
        notes=[
            "Supports doubao-seedream-5.5-edits and gpt-image-2-edits via BELLA_API_KEY.",
            "Routes to /images/generations when ref_images is empty and /images/edits (multipart) when ref_images is set.",
        ],
    )

    def check_auth(self) -> AuthStatus:
        info = check_bella_status()
        ok = bool(info.get("authenticated"))
        reason = str(info.get("reason") or "")
        status = "ready" if ok else ("missing_auth" if reason == "missing_bella_api_key" else "unavailable")
        return AuthStatus(
            provider_id=self.capabilities.provider_id,
            authenticated=ok,
            status=status,
            message=reason or ("ready" if ok else "BELLA_API_KEY check failed"),
            details=info,
        )

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = []
        if task.task_type != "image_gen":
            findings.append(
                Diagnostic(
                    rule_id="BELLA_UNSUPPORTED_TASK",
                    severity="error",
                    shot_id=task.id,
                    message=f"Bella only supports task_type='image_gen', got '{task.task_type}'.",
                    suggestion="Route video tasks to colab_h3, volcengine, flow, or kling.",
                )
            )
            return findings

        opts = _bella_opts(task)
        try:
            resolve_bella_image_model(task.model or opts.get("model"))
        except ValueError as exc:
            findings.append(
                Diagnostic(
                    rule_id="BELLA_INVALID_MODEL",
                    severity="error",
                    shot_id=task.id,
                    message=str(exc),
                    suggestion="Use doubao-seedream-5.5-edits or gpt-image-2-edits.",
                )
            )

        for ref in task.inputs.ref_images:
            if not ref or _is_http_url(ref):
                continue
            p = Path(ref)
            resolved = p if p.is_absolute() else (ctx.base_dir / p).resolve()
            if not resolved.is_file():
                findings.append(
                    Diagnostic(
                        rule_id="BELLA_MISSING_ASSET",
                        severity="error",
                        shot_id=task.id,
                        message=f"Missing local reference image: {ref}",
                        suggestion="Ensure the file exists or pass an http(s):// URL.",
                    )
                )
        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        opts = _bella_opts(task)
        model_name = resolve_bella_image_model(task.model or opts.get("model"))
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=0.0,
            unit="cny",
            summary=f"Bella image ({model_name}) — billed by BELLA_API_KEY tier",
            breakdown={"model": model_name, "task_type": "image_gen"},
        )

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
        opts = _bella_opts(task)
        model_name = resolve_bella_image_model(task.model or opts.get("model"))
        size = resolve_bella_image_size(model_name, opts.get("size"))
        endpoint = "/images/edits" if task.inputs.ref_images else "/images/generations"
        return {
            "provider_id": self.capabilities.provider_id,
            "base_url": BELLA_BASE_URL,
            "endpoint": endpoint,
            "payload": {
                "model": model_name,
                "prompt": task.prompt.raw,
                "size": size,
                "ref_images": list(task.inputs.ref_images),
            },
            "notices": [],
            "estimated_cost": self.estimate_cost(task).model_dump(),
        }

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        opts = _bella_opts(task)
        model_name = resolve_bella_image_model(task.model or opts.get("model"))
        size = resolve_bella_image_size(model_name, opts.get("size"))
        out_png = ctx.base_dir / "renders" / f"{task.id}.png"
        if progress:
            progress("prepare", 10.0, f"Preparing Bella image task {task.id} ({model_name})")
        refs: list[str | Path] = [
            ref if _is_http_url(ref) else (Path(ref) if Path(ref).is_absolute() else (ctx.base_dir / ref).resolve())
            for ref in task.inputs.ref_images
        ]
        generate_bella_image(
            task.prompt.raw,
            out_png,
            ref_images=refs or None,
            model=model_name,
            size=size,
            user=opts.get("user"),
        )
        if progress:
            progress("done", 100.0, f"Saved {out_png.name}")
        return JobResult(
            provider_id=self.capabilities.provider_id,
            status="succeeded",
            output_paths=[str(out_png)],
            cost=self.estimate_cost(task),
            metadata={"model": model_name, "size": size},
        )
