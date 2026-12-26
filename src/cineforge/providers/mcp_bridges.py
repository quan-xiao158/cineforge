"""MCP-bridged engine descriptors and unified ingest adapters (Flow, Kling, Gemini-Media)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Optional

from cineforge.core.capabilities import AuthStatus, CostEstimate, JobResult, ProviderCapabilities
from cineforge.core.diagnostics import Diagnostic
from cineforge.core.ir import AssetContext, TaskSpec
from cineforge.providers.base import ProgressSink


class _MCPBridgeProvider:
    """Base adapter for MCP-driven tools; never fakes live MCP execution."""

    capabilities: ProviderCapabilities
    mcp_server: str = ""
    mcp_tool_hint: str = ""

    def _ingest_command(self, task: TaskSpec) -> str:
        pid = self.capabilities.provider_id
        if task.task_type == "image_gen":
            return f"uv run cineforge asset ingest <output_png> --kind keyframe --provider {pid}"
        return f"uv run cineforge take import <output_mp4> --project <story_id> --shot {task.id} --provider {pid}"

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
        return {
            "provider_id": self.capabilities.provider_id,
            "execution_mode": "mcp_bridge",
            "mcp_server": self.mcp_server,
            "mcp_tool_hint": self.mcp_tool_hint,
            "task": {
                "id": task.id,
                "task_type": task.task_type,
                "duration_sec": task.duration_sec,
                "aspect": task.aspect,
                "resolution": task.resolution,
                "prompt": task.prompt.raw,
                "inputs": task.inputs.model_dump(),
            },
            "estimated_cost": self.estimate_cost(task).model_dump(),
            "ingest_command": self._ingest_command(task),
            "guidance": (
                f"Execute via {self.mcp_server} ({self.mcp_tool_hint}) inside the Agent host, "
                "then register the verified output with the ingest command."
            ),
        }

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        plan = self.build_dry_run(task, ctx)
        return JobResult(
            provider_id=self.capabilities.provider_id,
            status="manual_required",
            cost=self.estimate_cost(task),
            metadata=plan,
            error=None,
        )


class FlowProvider(_MCPBridgeProvider):
    """Google Flow MCP descriptor (free 2K images/characters, Omni 1.2 Flash video credits)."""

    mcp_server = "flow"
    mcp_tool_hint = "flow_generate / flow_agent_images / flow_download(upscaled)"
    capabilities = ProviderCapabilities(
        provider_id="flow",
        display_name="Google Flow MCP",
        execution_mode="mcp_bridge",
        supported_tasks={"t2v", "i2v", "fl2v", "ref2v", "video_edit", "image_gen"},
        min_duration_sec=3.0,
        max_duration_sec=15.0,
        allowed_aspects={"16:9", "9:16"},
        max_resolution="1080p",
        default_fps=24,
        supports_local_real_face=True,
        supports_first_last_frame=True,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=False,
        supports_3d_control=False,
        cost_unit="google_credits",
        notes=[
            "Image generation (up to 50 consistent stills), 2K/1080p upscaling, and local assemble/captions are 0 credits.",
            "Video supports 16:9 and 9:16 only (native 720p + free 1080p upscale); first/last frame and reference_images are mutually exclusive.",
            "Does not support external audio-driven lip-sync (flow_assemble only overlays audio).",
        ],
    )

    def check_auth(self) -> AuthStatus:
        entry = Path(".tools/flow-mcp/dist/index.js")
        if entry.is_file():
            return AuthStatus(
                provider_id=self.capabilities.provider_id,
                authenticated=True,
                status="manual_mcp",
                message="Flow MCP bundle detected (.tools/flow-mcp/dist/index.js); invoke via Agent MCP.",
                details={"entry": str(entry)},
            )
        return AuthStatus(
            provider_id=self.capabilities.provider_id,
            authenticated=False,
            status="unavailable",
            message="Missing .tools/flow-mcp/dist/index.js. Run `cineforge setup flow`.",
        )

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = []
        if task.task_type not in self.capabilities.supported_tasks:
            findings.append(
                Diagnostic(
                    rule_id="FLOW_UNSUPPORTED_TASK",
                    severity="error",
                    shot_id=task.id,
                    message=f"Flow does not support task_type='{task.task_type}'.",
                    suggestion="Use t2v, i2v, fl2v, ref2v, video_edit, or image_gen.",
                )
            )
            return findings
        if task.task_type != "image_gen":
            if task.aspect not in self.capabilities.allowed_aspects:
                findings.append(
                    Diagnostic(
                        rule_id="FLOW_VIDEO_ASPECT",
                        severity="error",
                        shot_id=task.id,
                        message=f"Flow video supports 16:9 or 9:16 only, got '{task.aspect}'.",
                        suggestion="Switch aspect to 16:9 or 9:16 for Flow video generation.",
                    )
                )
            if (task.inputs.first_frame or task.inputs.last_frame) and task.inputs.ref_images:
                findings.append(
                    Diagnostic(
                        rule_id="FLOW_FL_REF_EXCLUSIVE",
                        severity="error",
                        shot_id=task.id,
                        message="Flow normal video mode cannot mix first/last frames with reference_images.",
                        suggestion="Use either first_frame/last_frame or ref_images.",
                    )
                )
        if task.inputs.audio_ref:
            findings.append(
                Diagnostic(
                    rule_id="FLOW_NO_AUDIO_LIP_SYNC",
                    severity="warning",
                    shot_id=task.id,
                    message="Flow does not support external audio-driven lip-sync; flow_assemble only overlays audio.",
                    suggestion="Use colab_h3 for reference voice binding or wait for the planned Colab Lip-Sync slot.",
                )
            )
        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        if task.task_type == "image_gen":
            return CostEstimate(
                provider_id=self.capabilities.provider_id,
                amount=0.0,
                unit="google_credits",
                summary="0 Google AI credits (free image gen + 2K upscale)",
                breakdown={"task_type": "image_gen"},
            )
        sec = max(3, int(round(task.duration_sec)))
        credits_720 = min(sec, 10) * 3 + max(0, sec - 10) * 6
        credits = round(credits_720 / 3.0, 1) if task.resolution == "360p" else float(credits_720)
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=credits,
            unit="google_credits",
            summary=f"~{credits:g} credits (Omni 1.2 Flash {task.resolution}, {sec}s; verify via max_credits=0)",
            breakdown={"resolution": task.resolution, "seconds": sec},
        )


class KlingProvider(_MCPBridgeProvider):
    """Kling AI China remote MCP descriptor (up to 45s / 1080p, omni_ref_video, motion_control)."""

    mcp_server = "kling-ai-cn_kling-ai"
    mcp_tool_hint = "who_am_i -> query_membership_and_credits -> generate_video / omni_ref_video / motion_control"
    capabilities = ProviderCapabilities(
        provider_id="kling",
        display_name="Kling AI MCP",
        execution_mode="mcp_bridge",
        supported_tasks={"t2v", "i2v", "fl2v", "ref2v", "char_swap", "video_edit", "image_gen"},
        min_duration_sec=3.0,
        max_duration_sec=45.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="1080p",
        default_fps=24,
        supports_local_real_face=True,
        supports_first_last_frame=True,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=True,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=True,
        supports_3d_control=False,
        cost_unit="kling_credits",
        notes=[
            "Check live entitlements with who_am_i and query_membership_and_credits before submission.",
            "Member tier unlocks 4.5 Preview up to 45s/1080p; omni_ref_video supports Elements, VOICE_ID, and edits (3-30s, short edge >=700px).",
        ],
    )

    def check_auth(self) -> AuthStatus:
        return AuthStatus(
            provider_id=self.capabilities.provider_id,
            authenticated=True,
            status="manual_mcp",
            message="Remote Kling MCP plugin requires live host check via who_am_i and query_membership_and_credits.",
        )

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = [
            Diagnostic(
                rule_id="KLING_PREFLIGHT_CHECK",
                severity="info",
                shot_id=task.id,
                message="Confirm live model limits and credit balance via who_am_i and query_membership_and_credits before submitting.",
                suggestion="Get user confirmation on credit cost before calling Kling generation tools.",
            )
        ]
        if task.inputs.last_frame and not task.inputs.first_frame and not task.chain_from_previous:
            findings.append(
                Diagnostic(
                    rule_id="KLING_LAST_FRAME_ONLY",
                    severity="error",
                    shot_id=task.id,
                    message="Kling does not support last_frame without first_frame.",
                    suggestion="Provide first_frame or switch to omni_ref_video keyframes.",
                )
            )
        if task.task_type == "video_edit" and task.duration_sec > 30.0:
            findings.append(
                Diagnostic(
                    rule_id="KLING_EDIT_DURATION",
                    severity="error",
                    shot_id=task.id,
                    message=f"Kling video_edit requires 3-30s input video, got {task.duration_sec}s.",
                    suggestion="Trim the source clip to <= 30s (short edge >= 700px).",
                )
            )
        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=0.0,
            unit="kling_credits",
            summary="Live credit quote required via query_membership_and_credits (varies by tier & model)",
            breakdown={"task_type": task.task_type, "duration_sec": task.duration_sec, "resolution": task.resolution},
        )


class GeminiMediaProvider(_MCPBridgeProvider):
    """Gemini Media (Nano Banana 3) 2D image generation/edit MCP descriptor."""

    mcp_server = "gemini-media"
    mcp_tool_hint = "gemini_image_generate / gemini_image_edit / gemini_image_set"
    capabilities = ProviderCapabilities(
        provider_id="gemini_media",
        display_name="Gemini Media (Nano Banana 3)",
        execution_mode="mcp_bridge",
        supported_tasks={"image_gen"},
        min_duration_sec=0.0,
        max_duration_sec=0.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="4K",
        default_fps=0,
        supports_local_real_face=True,
        supports_first_last_frame=False,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=False,
        supports_3d_control=False,
        cost_unit="usd",
        notes=[
            "2D image generation/editing only (supports 2K/4K, transparent background, multi-image local path refs).",
            "Normalize gemini_interact JPEG outputs to RGB .png before ingesting.",
        ],
    )

    def check_auth(self) -> AuthStatus:
        ok = bool(os.environ.get("GEMINI_API_KEY", "").strip())
        return AuthStatus(
            provider_id=self.capabilities.provider_id,
            authenticated=ok,
            status="manual_mcp" if ok else "missing_auth",
            message=(
                "GEMINI_API_KEY found; invoke via gemini-media MCP."
                if ok
                else "GEMINI_API_KEY not set in environment/.env."
            ),
        )

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        if task.task_type != "image_gen":
            return [
                Diagnostic(
                    rule_id="GEMINI_IMAGE_ONLY",
                    severity="error",
                    shot_id=task.id,
                    message=f"gemini_media only handles 2D image_gen tasks, got '{task.task_type}'.",
                    suggestion="Route video tasks to colab_h3, volcengine, flow, or kling.",
                )
            ]
        return []

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=0.04,
            unit="usd",
            summary="~$0.04/image (billed to GEMINI_API_KEY)",
            breakdown={"resolution": task.resolution},
        )
