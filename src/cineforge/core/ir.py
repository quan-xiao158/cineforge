"""Canonical provider-neutral intermediate representation (IR) and legacy storyboard migrator."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

TaskType = Literal[
    "t2v",
    "i2v",
    "fl2v",
    "ref2v",
    "char_swap",
    "video_edit",
    "lip_sync",
    "image_gen",
]

_LEGACY_MODE_MAP: dict[str, TaskType] = {
    "t2va": "t2v",
    "fl2va": "fl2v",
    "ref2va": "ref2v",
}

_CANONICAL_TASK_TYPES: set[str] = {
    "t2v",
    "i2v",
    "fl2v",
    "ref2v",
    "char_swap",
    "video_edit",
    "lip_sync",
    "image_gen",
}

_STORYBOARD_VOLC_KEYS = {
    "volc_model": "model",
    "volc_resolution": "resolution",
    "volc_generate_audio": "generate_audio",
    "volc_watermark": "watermark",
}

_STORYBOARD_H3_KEYS = ("quant", "turbo")

_SHOT_VOLC_KEYS = {
    "volc_model": "model",
    "volc_resolution": "resolution",
    "volc_generate_audio": "generate_audio",
    "volc_camera_fixed": "camera_fixed",
    "volc_local_video_fallback": "local_video_fallback",
}

_SHOT_H3_KEYS = (
    "ref_image_size",
    "use_ref_video_audio",
    "dialogue_audio_mode",
    "auto_fit_duration",
    "steps",
    "turbo",
    "auto_alignment_header",
    "internal_final_shot_index",
)

_SHOT_CONTROL_KEYS = (
    "blender_script",
    "blender_depth_near",
    "blender_depth_far",
    "control_strength",
    "control_start_percent",
    "control_end_percent",
)

_KNOWN_SHOT_KEYS = (
    {
        "id",
        "mode",
        "task_type",
        "duration_sec",
        "aspect",
        "resolution",
        "fps",
        "prompt",
        "inputs",
        "first_frame",
        "last_frame",
        "chain_from_previous",
        "ref_images",
        "ref_videos",
        "dialogue_audio",
        "guides",
        "control_video",
        "mask_points",
        "seed",
        "backend",
        "provider",
        "model",
        "provider_options",
        "characters",
        "location",
        "continuity_note",
    }
    | set(_SHOT_VOLC_KEYS)
    | set(_SHOT_H3_KEYS)
    | set(_SHOT_CONTROL_KEYS)
)


class CharacterSpec(BaseModel):
    """Canonical character identity and wardrobe contract shared across shots."""

    id: str
    name: str
    identity_anchor: str
    wardrobe_lock: Optional[str] = None
    ref_images: list[str] = Field(default_factory=list)
    must_match_phrases: list[str] = Field(default_factory=list)


class LocationSpec(BaseModel):
    """Canonical location layout and lighting contract shared across shots."""

    id: str
    name: str
    spatial_layout: str
    lighting_lock: Optional[str] = None
    ref_images: list[str] = Field(default_factory=list)
    must_match_phrases: list[str] = Field(default_factory=list)


class GuideAnchor(BaseModel):
    """Timestamped image anchor placed along the video timeline."""

    image: str
    frame_idx: int = 0


class ShotInputs(BaseModel):
    """Provider-neutral media inputs attached to a shot or task."""

    first_frame: Optional[str] = None
    last_frame: Optional[str] = None
    ref_images: list[str] = Field(default_factory=list)
    ref_videos: list[str] = Field(default_factory=list)
    audio_ref: Optional[str] = None
    guides: list[GuideAnchor] = Field(default_factory=list)
    depth_video: Optional[str] = None
    mask_points: list[tuple[float, float]] = Field(default_factory=list)


class PromptSpec(BaseModel):
    """Structured prompt container decoupling raw text from optional audio tracks."""

    raw: str = ""
    dialogue: Optional[str] = None
    soundscape: Optional[str] = None
    music: Optional[str] = None


class ShotSpec(BaseModel):
    """Canonical single-shot or standalone generation task specification."""

    id: str
    task_type: TaskType
    prompt: PromptSpec = Field(default_factory=PromptSpec)
    duration_sec: float = Field(default=5.0, gt=0.0)
    aspect: str = "9:16"
    resolution: str = "720p"
    fps: Optional[int] = None

    inputs: ShotInputs = Field(default_factory=ShotInputs)
    characters: list[str] = Field(default_factory=list)
    location: Optional[str] = None
    chain_from_previous: bool = False
    seed: Optional[int] = None
    continuity_note: Optional[str] = None

    provider: Optional[str] = None
    model: Optional[str] = None
    provider_options: dict[str, Any] = Field(default_factory=dict)


TaskSpec = ShotSpec


class AssetContext(BaseModel):
    """Resolved workspace context supplied to providers during validation and execution."""

    base_dir: Path = Field(default_factory=lambda: Path("."))
    cast: dict[str, CharacterSpec] = Field(default_factory=dict)
    locations: dict[str, LocationSpec] = Field(default_factory=dict)
    extra: dict[str, Any] = Field(default_factory=dict)


class CanonicalStoryboard(BaseModel):
    """Top-level provider-neutral storyboard replacing legacy H3-specific fields."""

    story_id: str
    title: str
    aspect: str = "16:9"
    width: Optional[int] = None
    height: Optional[int] = None
    fps: Optional[int] = None
    default_provider: Optional[str] = None
    default_model: Optional[str] = None
    provider_options: dict[str, Any] = Field(default_factory=dict)
    cast: list[CharacterSpec] = Field(default_factory=list)
    locations: list[LocationSpec] = Field(default_factory=list)
    shots: list[ShotSpec] = Field(default_factory=list)

    def effective_provider(self, shot: ShotSpec, override: Optional[str] = None) -> str:
        """Resolve effective provider for a shot: override -> shot.provider -> default_provider -> colab_h3."""
        return override or shot.provider or self.default_provider or "colab_h3"

    def asset_context(self, base_dir: Path) -> AssetContext:
        """Build an AssetContext indexing this storyboard's cast and locations."""
        return AssetContext(
            base_dir=base_dir,
            cast={c.id: c for c in self.cast},
            locations={loc.id: loc for loc in self.locations},
        )


def _normalize_task_type(raw_shot: dict[str, Any]) -> TaskType:
    if "task_type" in raw_shot and raw_shot["task_type"] is not None:
        val = str(raw_shot["task_type"])
        if val in _LEGACY_MODE_MAP:
            return _LEGACY_MODE_MAP[val]
        if val in _CANONICAL_TASK_TYPES:
            return val  # type: ignore[return-value]
        raise ValueError(f"Unsupported task_type '{val}' in shot '{raw_shot.get('id')}'.")
    legacy_mode = str(raw_shot.get("mode", "t2va"))
    if legacy_mode in _LEGACY_MODE_MAP:
        return _LEGACY_MODE_MAP[legacy_mode]
    if legacy_mode in _CANONICAL_TASK_TYPES:
        return legacy_mode  # type: ignore[return-value]
    raise ValueError(f"Unsupported legacy mode '{legacy_mode}' in shot '{raw_shot.get('id')}'.")


def _migrate_prompt(raw_prompt: Any) -> PromptSpec:
    if isinstance(raw_prompt, dict):
        return PromptSpec.model_validate(raw_prompt)
    return PromptSpec(raw="" if raw_prompt is None else str(raw_prompt))


def _migrate_shot(raw_shot: dict[str, Any], raw_sb: dict[str, Any]) -> ShotSpec:
    task_type = _normalize_task_type(raw_shot)

    if isinstance(raw_shot.get("inputs"), dict):
        inputs = ShotInputs.model_validate(raw_shot["inputs"])
    else:
        inputs = ShotInputs(
            first_frame=raw_shot.get("first_frame"),
            last_frame=raw_shot.get("last_frame"),
            ref_images=list(raw_shot.get("ref_images") or []),
            ref_videos=list(raw_shot.get("ref_videos") or []),
            audio_ref=raw_shot.get("dialogue_audio"),
            guides=[GuideAnchor.model_validate(g) for g in (raw_shot.get("guides") or [])],
            depth_video=raw_shot.get("control_video"),
            mask_points=[tuple(pt) for pt in (raw_shot.get("mask_points") or [])],
        )

    provider_opts: dict[str, Any] = dict(raw_shot.get("provider_options") or {})

    volc_opts: dict[str, Any] = dict(provider_opts.get("volcengine") or {})
    for legacy_key, new_key in _SHOT_VOLC_KEYS.items():
        if legacy_key in raw_shot and raw_shot[legacy_key] is not None:
            volc_opts[new_key] = raw_shot[legacy_key]
    if volc_opts:
        provider_opts["volcengine"] = volc_opts

    h3_opts: dict[str, Any] = dict(provider_opts.get("colab_h3") or {})
    for key in _SHOT_H3_KEYS:
        if key in raw_shot and raw_shot[key] is not None:
            h3_opts[key] = raw_shot[key]
    if h3_opts:
        provider_opts["colab_h3"] = h3_opts

    ctrl_opts: dict[str, Any] = dict(provider_opts.get("control") or {})
    for key in _SHOT_CONTROL_KEYS:
        if key in raw_shot and raw_shot[key] is not None:
            ctrl_opts[key] = raw_shot[key]
    if ctrl_opts:
        provider_opts["control"] = ctrl_opts

    extra_keys = {k: v for k, v in raw_shot.items() if k not in _KNOWN_SHOT_KEYS and v is not None}
    if extra_keys:
        merged_extra = dict(provider_opts.get("extra") or {})
        merged_extra.update(extra_keys)
        provider_opts["extra"] = merged_extra

    provider = raw_shot.get("provider") or raw_shot.get("backend")
    eff_provider = provider or raw_sb.get("default_provider") or raw_sb.get("backend") or "colab_h3"
    model = raw_shot.get("model")
    if model is None and eff_provider == "volcengine":
        model = raw_shot.get("volc_model")

    return ShotSpec(
        id=str(raw_shot["id"]),
        task_type=task_type,
        prompt=_migrate_prompt(raw_shot.get("prompt")),
        duration_sec=float(raw_shot.get("duration_sec", 5.0)),
        aspect=str(raw_shot.get("aspect") or raw_sb.get("aspect") or "16:9"),
        resolution=str(raw_shot.get("resolution") or raw_shot.get("volc_resolution") or raw_sb.get("volc_resolution") or "720p"),
        fps=raw_shot.get("fps") if raw_shot.get("fps") is not None else raw_sb.get("fps"),
        inputs=inputs,
        characters=list(raw_shot.get("characters") or []),
        location=raw_shot.get("location"),
        chain_from_previous=bool(raw_shot.get("chain_from_previous", False)),
        seed=raw_shot.get("seed"),
        continuity_note=raw_shot.get("continuity_note"),
        provider=provider,
        model=model,
        provider_options=provider_opts,
    )


def migrate_legacy_storyboard_dict(raw: dict[str, Any]) -> CanonicalStoryboard:
    """Losslessly convert a legacy h3studio storyboard dict (or canonical dict) to CanonicalStoryboard."""
    default_provider = raw.get("default_provider") or raw.get("backend") or "colab_h3"
    default_model = raw.get("default_model")
    if default_model is None and default_provider == "volcengine":
        default_model = raw.get("volc_model")

    sb_opts: dict[str, Any] = dict(raw.get("provider_options") or {})

    volc_sb: dict[str, Any] = dict(sb_opts.get("volcengine") or {})
    for legacy_key, new_key in _STORYBOARD_VOLC_KEYS.items():
        if legacy_key in raw and raw[legacy_key] is not None:
            volc_sb[new_key] = raw[legacy_key]
    if volc_sb:
        sb_opts["volcengine"] = volc_sb

    h3_sb: dict[str, Any] = dict(sb_opts.get("colab_h3") or {})
    for key in _STORYBOARD_H3_KEYS:
        if key in raw and raw[key] is not None:
            h3_sb[key] = raw[key]
    if h3_sb:
        sb_opts["colab_h3"] = h3_sb

    return CanonicalStoryboard(
        story_id=str(raw["story_id"]),
        title=str(raw["title"]),
        aspect=str(raw.get("aspect", "16:9")),
        width=raw.get("width"),
        height=raw.get("height"),
        fps=raw.get("fps"),
        default_provider=default_provider,
        default_model=default_model,
        provider_options=sb_opts,
        cast=[CharacterSpec.model_validate(c) for c in (raw.get("cast") or [])],
        locations=[LocationSpec.model_validate(loc) for loc in (raw.get("locations") or [])],
        shots=[_migrate_shot(s, raw) for s in (raw.get("shots") or [])],
    )


def load_canonical_storyboard(path: Path) -> CanonicalStoryboard:
    """Read a storyboard JSON file from disk and migrate it into CanonicalStoryboard."""
    return migrate_legacy_storyboard_dict(json.loads(path.read_text(encoding="utf-8")))
