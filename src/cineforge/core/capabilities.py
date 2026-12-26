"""Provider capability descriptors, routing queries, auth, cost, and job result models."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class ProviderCapabilities(BaseModel):
    """Static capability and boundary declaration owned by each MediaProvider plugin."""

    provider_id: str
    display_name: str = ""
    execution_mode: Literal["direct_api", "remote_gpu", "mcp_bridge"]
    supported_tasks: set[str] = Field(default_factory=set)
    min_duration_sec: float = 1.0
    max_duration_sec: float = 15.0
    allowed_aspects: set[str] = Field(default_factory=lambda: {"16:9", "9:16"})
    max_resolution: str = "1080p"
    default_fps: int = 24
    supports_local_real_face: bool = False
    supports_first_last_frame: bool = True
    supports_last_frame_only: bool = False
    supports_ref_and_fl_together: bool = False
    supports_audio_lip_sync: bool = False
    supports_ref_voice_binding: bool = False
    supports_3d_control: bool = False
    cost_unit: str = "usd"
    notes: list[str] = Field(default_factory=list)


class AuthStatus(BaseModel):
    """Non-blocking provider authentication and readiness snapshot."""

    provider_id: str
    authenticated: bool
    status: Literal["ready", "missing_auth", "manual_mcp", "unavailable"] = "ready"
    message: str = ""
    details: dict[str, Any] = Field(default_factory=dict)


class CostEstimate(BaseModel):
    """Estimated cost in the provider's native billing unit."""

    provider_id: str
    amount: float = 0.0
    unit: str
    summary: str = ""
    breakdown: dict[str, Any] = Field(default_factory=dict)


class JobResult(BaseModel):
    """Standardized execution outcome returned by MediaProvider.execute()."""

    provider_id: str
    status: Literal["succeeded", "failed", "manual_required", "dry_run", "cancelled"]
    remote_task_id: Optional[str] = None
    output_paths: list[str] = Field(default_factory=list)
    cost: Optional[CostEstimate] = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    error: Optional[str] = None


class RouteQuery(BaseModel):
    """Input constraints for deterministic provider selection and cost comparison."""

    task_type: str = "t2v"
    duration_sec: float = 5.0
    aspect: str = "9:16"
    resolution: str = "720p"
    uses_local_real_face: bool = False
    has_ark_private_asset: bool = False
    needs_first_last_frame: bool = False
    needs_ref_images: bool = False
    needs_audio_lip_sync: bool = False
    needs_ref_voice_binding: bool = False
    needs_3d_control: bool = False
    preferred_providers: list[str] = Field(default_factory=list)


class RouteRecommendation(BaseModel):
    """Ranked routing decision for a single registered provider."""

    provider_id: str
    display_name: str
    execution_mode: Literal["direct_api", "remote_gpu", "mcp_bridge"]
    eligible: bool
    score: float = 0.0
    reasons: list[str] = Field(default_factory=list)
    blockers: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    estimated_cost: Optional[CostEstimate] = None
