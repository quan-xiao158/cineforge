"""Provider registry enabling zero-invasion registration of new engine plugins."""

from __future__ import annotations

from cineforge.core.capabilities import ProviderCapabilities
from cineforge.providers.base import MediaProvider
from cineforge.providers.bella import BellaImageProvider
from cineforge.providers.colab_plugins import ColabH3Provider, ColabInfiniteTalkProvider, ColabWanProvider
from cineforge.providers.mcp_bridges import FlowProvider, GeminiMediaProvider, KlingProvider
from cineforge.providers.volcengine import VolcengineProvider


class ProviderRegistry:
    """In-memory registry mapping provider_id -> MediaProvider plugin."""

    def __init__(self) -> None:
        self._providers: dict[str, MediaProvider] = {}

    def register(self, provider: MediaProvider, *, replace: bool = False) -> None:
        pid = provider.capabilities.provider_id
        if pid in self._providers and not replace:
            raise ValueError(f"Provider '{pid}' is already registered.")
        self._providers[pid] = provider

    def get(self, provider_id: str) -> MediaProvider:
        if provider_id not in self._providers:
            known = ", ".join(sorted(self._providers))
            raise KeyError(f"Unknown provider '{provider_id}'. Registered: {known}")
        return self._providers[provider_id]

    def list_providers(self) -> list[MediaProvider]:
        return [self._providers[pid] for pid in sorted(self._providers)]

    def capabilities_map(self) -> dict[str, ProviderCapabilities]:
        return {pid: self._providers[pid].capabilities for pid in sorted(self._providers)}


def default_registry() -> ProviderRegistry:
    """Create a fresh registry pre-populated with all built-in CineForge v2 providers."""
    registry = ProviderRegistry()
    for provider in (
        VolcengineProvider(),
        BellaImageProvider(),
        ColabH3Provider(),
        ColabInfiniteTalkProvider(),
        ColabWanProvider(),
        FlowProvider(),
        KlingProvider(),
        GeminiMediaProvider(),
    ):
        registry.register(provider)
    return registry
