"""Provider and Colab workflow plugin protocols."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Callable, Optional, Protocol, runtime_checkable

from pydantic import BaseModel

from cineforge.core.capabilities import AuthStatus, CostEstimate, JobResult, ProviderCapabilities
from cineforge.core.diagnostics import Diagnostic
from cineforge.core.ir import AssetContext, TaskSpec

ProgressSink = Callable[[str, float, str], None]


class HFWeightSpec(BaseModel):
    """Declarative HuggingFace weight entry consumed by ColabComfyRunner."""

    key: str
    repo_id: str
    filename: str
    comfy_path: str
    quant: Optional[str] = None


@runtime_checkable
class MediaProvider(Protocol):
    """Uniform contract implemented by every direct API, Colab GPU, or MCP-bridge engine."""

    capabilities: ProviderCapabilities

    def check_auth(self) -> AuthStatus: ...

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]: ...

    def estimate_cost(self, task: TaskSpec) -> CostEstimate: ...

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]: ...

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult: ...


@runtime_checkable
class ColabWorkflowPlugin(Protocol):
    """Thin model-specific plugin executed inside the shared ColabComfyRunner runtime."""

    plugin_id: str
    model_family: str

    def weight_manifest(self, task: TaskSpec, quant: str) -> list[HFWeightSpec]: ...

    def custom_nodes(self, task: TaskSpec) -> list[dict[str, str]]: ...

    def build_comfy_graph(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        remote_inputs: dict[str, str],
    ) -> dict[str, Any]: ...

    def postprocess(self, task: TaskSpec, local_output: Path) -> Path: ...
