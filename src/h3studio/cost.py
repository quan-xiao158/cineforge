"""Calibrated runtime, Colab Compute Unit (CU), and Volcengine Seedance cost estimator."""

from __future__ import annotations

from typing import Any, Optional

from h3studio.models import Storyboard, align_frame_count
from h3studio.volc_ark import resolve_volc_video_model

# Google Colab Compute Units per hour (calibrated for late-2026 rates; G4 = RTX PRO 6000 Blackwell 96GB)
COLAB_CU_PER_HOUR: dict[str, float] = {
    "T4": 1.5,
    "L4": 1.9,
    "G4": 9.0,
    "A100": 9.5,
    "H100": 18.0,
}

# Seconds per generated frame at 20 steps, fp8/int8 (H100 < G4 Blackwell 96GB < A100 < L4 < T4)
COLAB_SEC_PER_FRAME: dict[str, float] = {
    "T4": 4.0,
    "L4": 2.3,
    "A100": 1.4,
    "G4": 0.85,
    "H100": 0.7,
}

QUANT_MULTIPLIER: dict[str, float] = {
    "bf16": 1.35,
    "fp8": 1.0,
    "int8": 0.92,
    "auto": 1.0,
}

HIGH_VRAM_BF16_GPUS: frozenset[str] = frozenset({"G4", "A100", "H100"})

# Approximate RMB per output second for Seedance API tiers (estimates only)
VOLC_CNY_PER_SEC: dict[str, dict[str, float]] = {
    "seedance-2.5": {"480p": 0.45, "720p": 0.90, "1080p": 1.65},
    "seedance-2.5-flash": {"480p": 0.25, "720p": 0.50, "1080p": 0.95},
    "seedance-2.0": {"480p": 0.35, "720p": 0.70, "1080p": 1.30},
    "seedance-1.5-pro": {"480p": 0.28, "720p": 0.55, "1080p": 1.05},
    "seedance-1.0-pro": {"480p": 0.22, "720p": 0.45, "1080p": 0.85},
    "default": {"480p": 0.30, "720p": 0.60, "1080p": 1.15},
}


def resolve_effective_quant_for_estimate(quant: str, gpu: str) -> str:
    """Resolve 'auto' quantization against known >=64GB Colab GPUs (G4 96GB, A100/H100 80GB)."""
    if quant == "auto":
        return "bf16" if gpu.upper() in HIGH_VRAM_BF16_GPUS else "fp8"
    return quant


def estimate_storyboard_cost(
    sb: Storyboard,
    *,
    shot_filter: Optional[set[str]] = None,
    gpu: str = "G4",
    quant_override: Optional[str] = None,
    turbo_override: Optional[bool] = None,
    backend_override: Optional[str] = None,
    volc_model_override: Optional[str] = None,
    volc_resolution_override: Optional[str] = None,
) -> dict[str, Any]:
    """Estimate render wall time, Colab CU, and Volcengine RMB cost per shot and overall."""
    gpu_key = gpu.upper()
    cu_rate = COLAB_CU_PER_HOUR.get(gpu_key, COLAB_CU_PER_HOUR["G4"])
    base_spf = COLAB_SEC_PER_FRAME.get(gpu_key, COLAB_SEC_PER_FRAME["G4"])
    quant_key = quant_override or sb.quant
    eff_quant = resolve_effective_quant_for_estimate(quant_key, gpu_key)
    quant_mult = QUANT_MULTIPLIER.get(eff_quant, 1.0)

    breakdown: list[dict[str, Any]] = []
    colab_sec_total = 0.0
    colab_cu_total = 0.0
    colab_shots = 0
    volc_shots = 0
    volc_sec_total = 0.0
    volc_cny_total = 0.0
    total_eff_sec = 0.0

    for shot in sb.shots:
        if shot_filter and shot.id not in shot_filter:
            continue
        eff_backend = sb.effective_shot_backend(shot, backend_override=backend_override)
        if eff_backend == "volcengine":
            model_id, meta = resolve_volc_video_model(volc_model_override or shot.volc_model or sb.volc_model)
            alias = str(meta.get("alias") or "default")
            res = volc_resolution_override or shot.volc_resolution or sb.volc_resolution
            dur_bill = float(max(4, int(round(shot.duration_sec))))
            tier = VOLC_CNY_PER_SEC.get(alias, VOLC_CNY_PER_SEC["default"])
            rate = tier.get(res, tier["720p"])
            est_cny = dur_bill * rate

            volc_shots += 1
            volc_sec_total += dur_bill
            volc_cny_total += est_cny
            total_eff_sec += dur_bill
            breakdown.append(
                {
                    "shot_id": shot.id,
                    "backend": "volcengine",
                    "model": model_id,
                    "resolution": res,
                    "billable_sec": dur_bill,
                    "est_cny": round(est_cny, 2),
                }
            )
            continue

        frames = align_frame_count(shot.duration_sec, fps=sb.fps)
        eff_sec = frames / float(sb.fps)
        use_turbo = sb.turbo if turbo_override is None else turbo_override
        if shot.turbo is not None:
            use_turbo = shot.turbo
        default_steps = (4 if shot.mode == "ref2va" else 8) if use_turbo else 20
        steps = shot.steps if shot.steps is not None else default_steps

        ref_penalty = 2.5 if (shot.mode == "ref2va" and len(shot.ref_images) >= 4 and shot.ref_image_size == "max") else 1.0
        est_sec = frames * base_spf * (steps / 20.0) * quant_mult * ref_penalty
        est_cu = (est_sec / 3600.0) * cu_rate

        colab_shots += 1
        colab_sec_total += est_sec
        colab_cu_total += est_cu
        total_eff_sec += eff_sec
        breakdown.append(
            {
                "shot_id": shot.id,
                "backend": "colab_h3",
                "gpu": gpu_key,
                "quant": quant_key,
                "frames": frames,
                "steps": steps,
                "ref_penalty": ref_penalty,
                "est_sec": round(est_sec, 1),
                "est_cu": round(est_cu, 3),
            }
        )

    return {
        "gpu": gpu_key,
        "quant": quant_key,
        "colab_shots": colab_shots,
        "colab_est_minutes": round(colab_sec_total / 60.0, 2),
        "colab_est_cu": round(colab_cu_total, 2),
        "volc_shots": volc_shots,
        "volc_billable_sec": round(volc_sec_total, 1),
        "volc_est_cny": round(volc_cny_total, 2),
        "total_effective_sec": round(total_eff_sec, 2),
        "shots": breakdown,
    }


def format_estimate_line(est: dict[str, Any]) -> str:
    """Render a compact one-line summary string for CLI tables and dry-run logs."""
    parts: list[str] = []
    if est["colab_shots"]:
        parts.append(
            f"Colab {est['gpu']} ({est['colab_shots']} shot(s)): ~{est['colab_est_minutes']:.1f} min, ~{est['colab_est_cu']:.2f} CU"
        )
    if est["volc_shots"]:
        parts.append(
            f"Volcengine ({est['volc_shots']} shot(s), {est['volc_billable_sec']:.0f}s): ~¥{est['volc_est_cny']:.2f}"
        )
    return " | ".join(parts) if parts else "0 shots selected"
