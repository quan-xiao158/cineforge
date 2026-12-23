"""Pydantic models, frame-grid alignment, and storyboard validation for MiniMax-H3."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

FPS_DEFAULT = 24
MAX_AREA = 1344 * 768
CANVAS_MULTIPLE = 32

ASPECT_PRESETS: dict[str, tuple[int, int]] = {
    "16:9": (1344, 768),
    "9:16": (768, 1344),
    "1:1": (1024, 1024),
    "4:3": (1152, 864),
    "3:4": (864, 1152),
}

_PICTURE_TAG_RE = re.compile(r"<Picture\s+(\d+)>")
_VIDEO_TAG_RE = re.compile(r"<Video\s+(\d+)>")


def align_frame_count(duration_sec: float, fps: int = FPS_DEFAULT) -> int:
    """Snap a requested duration in seconds up to MiniMax-H3's 17k + 5 frame grid."""
    if duration_sec <= 0:
        raise ValueError(f"duration_sec must be positive, got {duration_sec}")
    n = max(5, round(duration_sec * fps))
    while n % 17 != 5:
        n += 1
    return n


def effective_duration_sec(duration_sec: float, fps: int = FPS_DEFAULT) -> float:
    """Return the exact duration in seconds corresponding to the snapped 17k + 5 frame grid."""
    return align_frame_count(duration_sec, fps=fps) / float(fps)


class CharacterSpec(BaseModel):
    """Canonical character identity and wardrobe contract shared across shots."""

    id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(..., min_length=1)
    identity_anchor: str = Field(..., min_length=1)
    wardrobe_lock: Optional[str] = None
    ref_images: list[str] = Field(default_factory=list)
    must_match_phrases: list[str] = Field(default_factory=list)


class LocationSpec(BaseModel):
    """Canonical location layout and lighting contract shared across shots."""

    id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(..., min_length=1)
    spatial_layout: str = Field(..., min_length=1)
    lighting_lock: Optional[str] = None
    ref_images: list[str] = Field(default_factory=list)
    must_match_phrases: list[str] = Field(default_factory=list)


class GuideAnchor(BaseModel):
    """Timestamped image anchor applied via MiniMaxH3AddGuide in ref2va mode."""

    image: str
    frame_idx: int = 0


class Shot(BaseModel):
    """A single shot inside a MiniMax-H3 storyboard."""

    id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    mode: Literal["t2va", "fl2va", "ref2va"]
    duration_sec: float = Field(default=5.0, gt=0.2, le=30.0)
    prompt: str = Field(..., min_length=1)

    first_frame: Optional[str] = None
    last_frame: Optional[str] = None
    chain_from_previous: bool = False

    ref_images: list[str] = Field(default_factory=list)
    ref_image_size: Literal["match", "max"] = "match"
    ref_videos: list[str] = Field(default_factory=list)
    use_ref_video_audio: bool = False
    dialogue_audio: Optional[str] = None
    dialogue_audio_mode: Literal["reuse", "reference"] = "reuse"
    auto_fit_duration: bool = False
    guides: list[GuideAnchor] = Field(default_factory=list)

    blender_script: Optional[str] = None
    blender_depth_near: float = Field(default=0.5, gt=0.0)
    blender_depth_far: float = Field(default=25.0, gt=0.1)

    control_video: Optional[str] = None
    control_strength: float = Field(default=0.85, ge=0.0, le=2.0)
    control_start_percent: float = Field(default=0.0, ge=0.0, le=1.0)
    control_end_percent: float = Field(default=0.85, ge=0.0, le=1.0)

    seed: Optional[int] = None
    steps: Optional[int] = Field(default=None, ge=1, le=100)
    turbo: Optional[bool] = None
    auto_alignment_header: bool = True
    internal_final_shot_index: int = Field(default=1, ge=1)

    backend: Optional[Literal["colab_h3", "volcengine"]] = None
    volc_model: Optional[str] = None
    volc_resolution: Optional[Literal["480p", "720p", "1080p"]] = None
    volc_generate_audio: Optional[bool] = None
    volc_camera_fixed: Optional[bool] = None
    volc_local_video_fallback: Literal["keyframes", "error"] = "keyframes"

    characters: list[str] = Field(default_factory=list)
    location: Optional[str] = None
    continuity_note: Optional[str] = None

    @model_validator(mode="after")
    def _validate_mode_fields(self) -> "Shot":
        if len(set(self.characters)) != len(self.characters):
            raise ValueError(f"Shot '{self.id}': duplicate character id in characters={self.characters}.")
        if self.blender_depth_near >= self.blender_depth_far:
            raise ValueError(
                f"Shot '{self.id}': blender_depth_near ({self.blender_depth_near}) must be < blender_depth_far ({self.blender_depth_far})."
            )
        if self.control_start_percent > self.control_end_percent:
            raise ValueError(
                f"Shot '{self.id}': control_start_percent ({self.control_start_percent}) must be <= control_end_percent ({self.control_end_percent})."
            )
        if self.dialogue_audio and self.mode != "ref2va":
            raise ValueError(
                f"Shot '{self.id}': dialogue_audio requires mode='ref2va'."
            )
        if self.mode == "t2va":
            if self.first_frame or self.last_frame or self.chain_from_previous:
                raise ValueError(
                    f"Shot '{self.id}': mode='t2va' cannot use first_frame, last_frame, or chain_from_previous; use mode='fl2va'."
                )
            if self.ref_images or self.ref_videos or self.guides:
                raise ValueError(
                    f"Shot '{self.id}': mode='t2va' cannot use ref_images, ref_videos, or guides; use mode='ref2va'."
                )
        elif self.mode == "fl2va":
            if self.chain_from_previous and self.first_frame:
                raise ValueError(
                    f"Shot '{self.id}': cannot set both chain_from_previous=True and first_frame."
                )
            if self.ref_images or self.ref_videos or self.guides:
                raise ValueError(
                    f"Shot '{self.id}': mode='fl2va' does not accept ref_images/ref_videos/guides; use mode='ref2va'."
                )
        elif self.mode == "ref2va":
            if len(self.ref_images) > 9:
                raise ValueError(
                    f"Shot '{self.id}': mode='ref2va' supports at most 9 ref_images, got {len(self.ref_images)}."
                )
            if len(self.ref_videos) > 3:
                raise ValueError(
                    f"Shot '{self.id}': mode='ref2va' supports at most 3 ref_videos, got {len(self.ref_videos)}."
                )
            if self.first_frame or self.last_frame:
                raise ValueError(
                    f"Shot '{self.id}': mode='ref2va' uses ref_images/ref_videos/guides instead of first_frame/last_frame."
                )
        return self


def format_effective_prompt(shot: Shot, fps: int = FPS_DEFAULT) -> str:
    """Prepend MiniMax-H3's official keyframe alignment header when appropriate."""
    body = shot.prompt.strip()
    if shot.mode != "fl2va" or not shot.auto_alignment_header:
        return body

    already_prefixed = body.startswith("For the target video, at 0.00 seconds") or body.startswith(
        "How the reference pictures align with the target video"
    )
    if already_prefixed:
        return body

    has_first = bool(shot.first_frame or shot.chain_from_previous)
    has_last = bool(shot.last_frame)
    if not has_first and not has_last:
        return body

    s_ss = f"{effective_duration_sec(shot.duration_sec, fps=fps):.2f}"
    n_shot = shot.internal_final_shot_index
    if has_first and has_last:
        header = (
            f"How the reference pictures align with the target video — "
            f"Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; "
            f"Picture 2 (from Shot {n_shot}) aligns with the {s_ss}-second mark of the target video."
        )
    elif has_first:
        header = (
            "For the target video, at 0.00 seconds into the target video, "
            "<Picture 1> (from [Shot 1]) is fully referenced."
        )
    else:
        header = (
            f"How the reference pictures align with the target video — "
            f"<Picture 1> (from [Shot {n_shot}]) aligns with the {s_ss}-second mark of the target video."
        )
    return f"{header}\n\n{body}"


class Storyboard(BaseModel):
    """Top-level story definition written by the agent and executed by h3studio."""

    story_id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    title: str = Field(..., min_length=1)
    aspect: Literal["16:9", "9:16", "1:1", "4:3", "3:4"] = "16:9"
    width: Optional[int] = None
    height: Optional[int] = None
    fps: int = Field(default=FPS_DEFAULT, ge=24, le=24)
    quant: Literal["auto", "int8", "fp8", "bf16"] = "auto"
    turbo: bool = False
    backend: Literal["colab_h3", "volcengine"] = "colab_h3"
    volc_model: str = "seedance-2.5"
    volc_resolution: Literal["480p", "720p", "1080p"] = "720p"
    volc_generate_audio: bool = True
    volc_watermark: bool = False
    cast: list[CharacterSpec] = Field(default_factory=list)
    locations: list[LocationSpec] = Field(default_factory=list)
    shots: list[Shot] = Field(..., min_length=1)

    @model_validator(mode="after")
    def _validate_shots_and_canvas(self) -> "Storyboard":
        cast_ids: set[str] = set()
        for c in self.cast:
            if c.id in cast_ids:
                raise ValueError(f"Duplicate character id in cast: '{c.id}'")
            cast_ids.add(c.id)

        loc_ids: set[str] = set()
        for loc in self.locations:
            if loc.id in loc_ids:
                raise ValueError(f"Duplicate location id in locations: '{loc.id}'")
            loc_ids.add(loc.id)

        seen_ids: set[str] = set()
        for idx, shot in enumerate(self.shots):
            if shot.id in seen_ids:
                raise ValueError(f"Duplicate shot id: '{shot.id}'")
            seen_ids.add(shot.id)
            if idx == 0 and shot.chain_from_previous:
                raise ValueError(
                    f"First shot '{shot.id}' cannot set chain_from_previous=True."
                )
            for cid in shot.characters:
                if cid not in cast_ids:
                    raise ValueError(
                        f"Shot '{shot.id}' references unknown character '{cid}'; define it in top-level 'cast'."
                    )
            if shot.location is not None and shot.location not in loc_ids:
                raise ValueError(
                    f"Shot '{shot.id}' references unknown location '{shot.location}'; define it in top-level 'locations'."
                )
        self.resolved_dimensions()
        return self

    def resolved_dimensions(self) -> tuple[int, int]:
        """Return validated (width, height) multiples of 32 within MiniMax-H3's pixel cap."""
        if (self.width is None) != (self.height is None):
            raise ValueError("Specify both 'width' and 'height', or omit both to use 'aspect'.")
        if self.width is not None and self.height is not None:
            w, h = self.width, self.height
        else:
            w, h = ASPECT_PRESETS[self.aspect]
        if w < CANVAS_MULTIPLE or h < CANVAS_MULTIPLE:
            raise ValueError(f"Dimensions must be >= {CANVAS_MULTIPLE}, got {w}x{h}.")
        if w % CANVAS_MULTIPLE != 0 or h % CANVAS_MULTIPLE != 0:
            raise ValueError(f"Dimensions must be multiples of {CANVAS_MULTIPLE}, got {w}x{h}.")
        if w * h > MAX_AREA:
            raise ValueError(
                f"Canvas pixel area {w}x{h}={w*h} exceeds MiniMax-H3 max area {MAX_AREA} (1344x768)."
            )
        return w, h

    def effective_shot_backend(
        self,
        shot: Shot,
        backend_override: Optional[str] = None,
    ) -> Literal["colab_h3", "volcengine"]:
        """Resolve effective backend for a shot: CLI override -> shot.backend -> storyboard.backend."""
        val = backend_override or shot.backend or self.backend
        if val not in ("colab_h3", "volcengine"):
            raise ValueError(f"Unsupported backend '{val}'. Expected 'colab_h3' or 'volcengine'.")
        return val  # type: ignore[return-value]

    def resolve_asset_path(self, story_dir: Path, rel_or_abs: str) -> Path:
        """Resolve a shot asset path relative to story_dir."""
        p = Path(rel_or_abs)
        return p if p.is_absolute() else (story_dir / p).resolve()

    def validate_assets(
        self,
        story_dir: Path,
        *,
        allow_unbuilt_previs: bool = False,
        backend_override: Optional[str] = None,
    ) -> tuple[list[str], list[str]]:
        """Validate asset files and prompt structure; returns (errors, warnings)."""
        errors: list[str] = []
        warnings: list[str] = []

        def _is_remote_uri(val: str) -> bool:
            low = val.strip().lower()
            return low.startswith("https://") or low.startswith("http://") or low.startswith("asset://") or low.startswith("data:")

        def _is_pending_previs(shot: Shot, rel_path: str) -> bool:
            return (
                allow_unbuilt_previs
                and bool(shot.blender_script)
                and rel_path.replace("\\", "/").startswith("previs/")
            )

        def _norm_ref(val: str) -> str:
            if _is_remote_uri(val):
                return val.strip()
            return str(self.resolve_asset_path(story_dir, val))

        cast_map = {c.id: c for c in self.cast}
        loc_map = {loc.id: loc for loc in self.locations}
        used_cast: set[str] = set()
        used_locs: set[str] = set()

        for c in self.cast:
            for ref in c.ref_images:
                if _is_remote_uri(ref):
                    continue
                if not self.resolve_asset_path(story_dir, ref).is_file():
                    errors.append(f"[cast:{c.id}] Missing ref_image: {ref}")

        for loc in self.locations:
            for ref in loc.ref_images:
                if _is_remote_uri(ref):
                    continue
                if not self.resolve_asset_path(story_dir, ref).is_file():
                    errors.append(f"[location:{loc.id}] Missing ref_image: {ref}")

        for shot in self.shots:
            eff_backend = self.effective_shot_backend(shot, backend_override=backend_override)
            is_volc = eff_backend == "volcengine"

            if shot.blender_script and not self.resolve_asset_path(story_dir, shot.blender_script).is_file():
                errors.append(f"[{shot.id}] Missing blender_script: {shot.blender_script}")

            if shot.control_video and not (is_volc and _is_remote_uri(shot.control_video)):
                if not self.resolve_asset_path(story_dir, shot.control_video).is_file():
                    if _is_pending_previs(shot, shot.control_video):
                        warnings.append(
                            f"[{shot.id}] control_video '{shot.control_video}' not rendered yet; will be generated from {shot.blender_script}."
                        )
                    else:
                        errors.append(f"[{shot.id}] Missing control_video: {shot.control_video}")

            if shot.mode == "fl2va":
                if shot.first_frame and not (is_volc and _is_remote_uri(shot.first_frame)):
                    if not self.resolve_asset_path(story_dir, shot.first_frame).is_file():
                        errors.append(f"[{shot.id}] Missing first_frame: {shot.first_frame}")
                if shot.last_frame and not (is_volc and _is_remote_uri(shot.last_frame)):
                    if not self.resolve_asset_path(story_dir, shot.last_frame).is_file():
                        errors.append(f"[{shot.id}] Missing last_frame: {shot.last_frame}")
                if is_volc and shot.last_frame and not shot.first_frame and not shot.chain_from_previous:
                    errors.append(
                        f"[{shot.id}] Volcengine Ark does not support last_frame without first_frame/chain_from_previous."
                    )
                if not is_volc and "integrated_multimodal_description:" not in shot.prompt:
                    warnings.append(
                        f"[{shot.id}] Prompt is missing 'integrated_multimodal_description:' section recommended by h3-prompt-writing."
                    )
            elif shot.mode == "t2va":
                if not is_volc and "integrated_multimodal_description:" not in shot.prompt:
                    warnings.append(
                        f"[{shot.id}] Prompt is missing 'integrated_multimodal_description:' section recommended by h3-prompt-writing."
                    )
            elif shot.mode == "ref2va":
                if not shot.ref_images and not shot.ref_videos and not shot.dialogue_audio:
                    errors.append(
                        f"[{shot.id}] mode='ref2va' requires at least 1 item in ref_images, ref_videos, or dialogue_audio."
                    )
                if shot.dialogue_audio:
                    da_path = self.resolve_asset_path(story_dir, shot.dialogue_audio)
                    if not da_path.is_file():
                        errors.append(f"[{shot.id}] Missing dialogue_audio: {shot.dialogue_audio}")
                    elif not shot.auto_fit_duration:
                        try:
                            from h3studio.media import probe_audio_duration

                            audio_dur = probe_audio_duration(da_path)
                            eff_dur = effective_duration_sec(shot.duration_sec, fps=self.fps)
                            if audio_dur > eff_dur + 0.05:
                                warnings.append(
                                    f"[{shot.id}] dialogue_audio duration ({audio_dur:.2f}s) exceeds snapped shot duration ({eff_dur:.2f}s); run `sync-audio-durations --write` or set auto_fit_duration=true."
                                )
                        except Exception:
                            pass
                for ref in shot.ref_images:
                    if is_volc and _is_remote_uri(ref):
                        continue
                    if not self.resolve_asset_path(story_dir, ref).is_file():
                        errors.append(f"[{shot.id}] Missing ref_image: {ref}")
                for rv in shot.ref_videos:
                    if is_volc and _is_remote_uri(rv):
                        continue
                    if not self.resolve_asset_path(story_dir, rv).is_file():
                        if _is_pending_previs(shot, rv):
                            warnings.append(
                                f"[{shot.id}] ref_video '{rv}' not rendered yet; will be generated from {shot.blender_script}."
                            )
                        else:
                            errors.append(f"[{shot.id}] Missing ref_video: {rv}")
                for g in shot.guides:
                    if not self.resolve_asset_path(story_dir, g.image).is_file():
                        errors.append(f"[{shot.id}] Missing guide image: {g.image}")
                if not is_volc:
                    referenced_pics = [int(m.group(1)) for m in _PICTURE_TAG_RE.finditer(shot.prompt)]
                    for pic_idx in referenced_pics:
                        if pic_idx < 1 or pic_idx > len(shot.ref_images):
                            errors.append(
                                f"[{shot.id}] Prompt references <Picture {pic_idx}> but ref_images has {len(shot.ref_images)} item(s)."
                            )
                    referenced_vids = [int(m.group(1)) for m in _VIDEO_TAG_RE.finditer(shot.prompt)]
                    for vid_idx in referenced_vids:
                        if vid_idx < 1 or vid_idx > len(shot.ref_videos):
                            errors.append(
                                f"[{shot.id}] Prompt references <Video {vid_idx}> but ref_videos has {len(shot.ref_videos)} item(s)."
                            )
                    for req_sec in ("subject_definitions:", "detailed_description:"):
                        if req_sec not in shot.prompt:
                            warnings.append(
                                f"[{shot.id}] ref2va prompt is missing '{req_sec}' section from h3-prompt-writing."
                            )

            if shot.duration_sec < 4.0 or shot.duration_sec > 15.0:
                if not is_volc or shot.duration_sec > 30.0:
                    warnings.append(
                        f"[{shot.id}] duration_sec={shot.duration_sec}s is outside the typical 4-15s sweet spot."
                    )

            shot_norm_refs = {_norm_ref(r) for r in shot.ref_images}
            prompt_lower = shot.prompt.lower()

            for cid in shot.characters:
                used_cast.add(cid)
                cspec = cast_map[cid]
                if shot.mode == "ref2va" and cspec.ref_images:
                    canonical_char_refs = {_norm_ref(r) for r in cspec.ref_images}
                    if not (shot_norm_refs & canonical_char_refs):
                        warnings.append(
                            f"[{shot.id}] Character '{cid}' is listed in characters, but ref_images does not include any canonical ref_image from cast.{cid} (risks identity drift)."
                        )
                for phrase in cspec.must_match_phrases:
                    clean_phrase = phrase.strip()
                    if clean_phrase and clean_phrase.lower() not in prompt_lower:
                        warnings.append(
                            f"[{shot.id}] Prompt is missing character '{cid}' anchor phrase '{clean_phrase}'."
                        )

            if shot.location is not None:
                used_locs.add(shot.location)
                lspec = loc_map[shot.location]
                if shot.mode == "ref2va" and lspec.ref_images:
                    canonical_loc_refs = {_norm_ref(r) for r in lspec.ref_images}
                    if not (shot_norm_refs & canonical_loc_refs):
                        warnings.append(
                            f"[{shot.id}] Location '{shot.location}' is set, but ref_images does not include any canonical ref_image from locations.{shot.location}."
                        )
                for phrase in lspec.must_match_phrases:
                    clean_phrase = phrase.strip()
                    if clean_phrase and clean_phrase.lower() not in prompt_lower:
                        warnings.append(
                            f"[{shot.id}] Prompt is missing location '{shot.location}' anchor phrase '{clean_phrase}'."
                        )

            if len(shot.characters) >= 3:
                warnings.append(
                    f"[{shot.id}] {len(shot.characters)} characters in one shot: enforce the Three-Tier Action Hierarchy (1 hero beat, micro-motion for background cast) to avoid limb/face artifacts."
                )

            if any("shaded.mp4" in rv for rv in shot.ref_videos):
                anti_leak_tokens = ("white-model", "white model", "proxy", "clay", "viewport", "白模", "粗模")
                if not any(tok in prompt_lower for tok in anti_leak_tokens):
                    warnings.append(
                        f"[{shot.id}] Uses shaded 3D previs in ref_videos without an explicit proxy-replacement / anti-white-model lock in prompt."
                    )

        for c in self.cast:
            if c.id not in used_cast:
                warnings.append(f"[cast:{c.id}] Character '{c.name}' is defined in cast but never referenced by any shot.")
        for loc in self.locations:
            if loc.id not in used_locs:
                warnings.append(f"[location:{loc.id}] Location '{loc.name}' is defined in locations but never referenced by any shot.")

        return errors, warnings
