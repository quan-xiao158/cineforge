"""Deterministic capability router producing ranked recommendations and cost estimates."""

from __future__ import annotations

from typing import Optional

from cineforge.core.capabilities import RouteQuery, RouteRecommendation
from cineforge.core.ir import PromptSpec, ShotInputs, TaskSpec
from cineforge.providers.registry import ProviderRegistry, default_registry


def _query_to_task(query: RouteQuery) -> TaskSpec:
    return TaskSpec(
        id="route_probe",
        task_type=query.task_type,  # type: ignore[arg-type]
        prompt=PromptSpec(raw=""),
        duration_sec=max(0.1, query.duration_sec),
        aspect=query.aspect,
        resolution=query.resolution,
        inputs=ShotInputs(
            first_frame="probe_first.png" if query.needs_first_last_frame else None,
            last_frame="probe_last.png" if query.needs_first_last_frame else None,
            ref_images=["probe_ref.png"] if query.needs_ref_images else [],
            audio_ref="probe_audio.wav" if query.needs_audio_lip_sync else None,
        ),
    )


def recommend_providers(
    query: RouteQuery,
    registry: Optional[ProviderRegistry] = None,
) -> list[RouteRecommendation]:
    """Filter and rank registered providers deterministically using declared capabilities."""
    reg = registry or default_registry()
    probe_task = _query_to_task(query)
    preferred = set(query.preferred_providers)
    recs: list[RouteRecommendation] = []

    for provider in reg.list_providers():
        caps = provider.capabilities
        blockers: list[str] = []
        reasons: list[str] = []
        warnings: list[str] = []
        score = 0.0

        if query.task_type not in caps.supported_tasks:
            blockers.append(f"Does not support task_type='{query.task_type}'.")
        else:
            reasons.append(f"Supports '{query.task_type}'.")
            score += 10.0

        if query.task_type != "image_gen":
            if query.duration_sec < caps.min_duration_sec or query.duration_sec > caps.max_duration_sec:
                blockers.append(
                    f"duration_sec={query.duration_sec}s outside [{caps.min_duration_sec}, {caps.max_duration_sec}]s."
                )
            else:
                reasons.append(f"Supports {query.duration_sec:g}s duration.")

            if query.aspect not in caps.allowed_aspects:
                blockers.append(f"Aspect '{query.aspect}' not in {sorted(caps.allowed_aspects)}.")

        if query.uses_local_real_face:
            if caps.supports_local_real_face:
                reasons.append("Allows local real-face images.")
                score += 5.0
            elif caps.provider_id == "volcengine" and query.has_ark_private_asset:
                reasons.append("Private Volcengine asset:// URI bypasses local real-face block.")
                score += 5.0
            else:
                blockers.append(
                    "Rejects raw local real-face uploads (requires private asset:// URI or a local-face-capable engine)."
                )

        if query.needs_first_last_frame and not caps.supports_first_last_frame:
            blockers.append("Does not support first/last frame anchoring.")

        if query.needs_first_last_frame and query.needs_ref_images and not caps.supports_ref_and_fl_together:
            blockers.append("First/last frames and reference images are mutually exclusive on this engine.")

        if query.needs_audio_lip_sync:
            if caps.supports_audio_lip_sync:
                reasons.append("Supports external audio-driven lip-sync.")
                score += 20.0
            else:
                blockers.append(
                    "Does not support external audio-driven lip-sync "
                    "(planned gap: dedicated Colab Audio-to-Video / Lip-Sync extension slot is pending integration)."
                )

        if query.needs_ref_voice_binding:
            if caps.supports_ref_voice_binding:
                reasons.append("Supports reference voice timbre binding.")
                score += 12.0
            else:
                blockers.append("Does not support reference voice timbre binding.")

        if query.needs_3d_control:
            if caps.supports_3d_control:
                reasons.append("Supports 3D depth ControlNet camera blocking.")
                score += 15.0
            else:
                blockers.append("Does not support 3D depth ControlNet control.")

        est = provider.estimate_cost(probe_task)
        if est.amount == 0.0 and caps.provider_id == "flow" and query.task_type == "image_gen":
            reasons.append("0 Google AI credits for image generation.")
            score += 10.0

        if caps.execution_mode == "direct_api":
            score += 5.0
        elif caps.execution_mode == "mcp_bridge":
            warnings.append("Executed via Agent MCP bridge (no direct Python HTTP execution).")

        if caps.provider_id in preferred:
            score += 50.0
            reasons.append("Explicitly preferred in RouteQuery.")

        recs.append(
            RouteRecommendation(
                provider_id=caps.provider_id,
                display_name=caps.display_name or caps.provider_id,
                execution_mode=caps.execution_mode,
                eligible=not blockers,
                score=score,
                reasons=reasons,
                blockers=blockers,
                warnings=warnings,
                estimated_cost=est,
            )
        )

    recs.sort(key=lambda r: (not r.eligible, -r.score, r.provider_id))
    return recs
