"""Cross-story IP asset library catalog and EXIF-aware lossless RGB PNG ingest."""

from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Optional

from PIL import Image, ImageOps
from pydantic import BaseModel, Field

from h3studio.audio_studio import resolve_library_root
from h3studio.media import file_sha256
from h3studio.models import CharacterSpec, LocationSpec

SUPPORTED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


class IPPackSpec(BaseModel):
    """Reusable IP asset bundle shared across multiple stories."""

    ip_id: str = Field(..., min_length=1, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(..., min_length=1)
    description: str = ""
    voice_id: Optional[str] = None
    characters: list[CharacterSpec] = Field(default_factory=list)
    locations: list[LocationSpec] = Field(default_factory=list)
    outro_video: Optional[str] = None
    extra_assets: list[str] = Field(default_factory=list)


class LibraryCatalog(BaseModel):
    """Root catalog stored at library/catalog.json."""

    ips: dict[str, IPPackSpec] = Field(default_factory=dict)


def _catalog_path(library_root: Optional[Path] = None) -> Path:
    return (library_root or resolve_library_root()) / "catalog.json"


def load_library_catalog(library_root: Optional[Path] = None) -> LibraryCatalog:
    """Load library/catalog.json or return an empty catalog."""
    path = _catalog_path(library_root)
    if not path.is_file():
        return LibraryCatalog()
    return LibraryCatalog.model_validate(json.loads(path.read_text(encoding="utf-8")))


def save_library_catalog(catalog: LibraryCatalog, library_root: Optional[Path] = None) -> Path:
    """Persist library/catalog.json."""
    path = _catalog_path(library_root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(catalog.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return path


def register_ip_asset(
    ip_id: str,
    *,
    kind: Literal["character", "location", "outro", "asset"],
    item_id: str,
    name: str,
    files: list[Path],
    ip_name: Optional[str] = None,
    description: str = "",
    identity_anchor: str = "",
    wardrobe_lock: Optional[str] = None,
    spatial_layout: str = "",
    lighting_lock: Optional[str] = None,
    must_match_phrases: Optional[list[str]] = None,
    voice_id: Optional[str] = None,
    library_root: Optional[Path] = None,
) -> Path:
    """Copy asset files into library/ips/<ip_id>/ and merge into catalog.json."""
    if not files:
        raise ValueError("Provide at least one file to register.")
    for src in files:
        if not src.is_file():
            raise FileNotFoundError(f"Asset file not found: {src}")

    lib_root = (library_root or resolve_library_root()).resolve()
    catalog = load_library_catalog(lib_root)
    pack = catalog.ips.get(ip_id) or IPPackSpec(
        ip_id=ip_id,
        name=ip_name or ip_id,
        description=description,
        voice_id=voice_id,
    )
    if ip_name:
        pack.name = ip_name
    if description:
        pack.description = description
    if voice_id:
        pack.voice_id = voice_id

    subdir_map = {
        "character": "characters",
        "location": "locations",
        "outro": "outros",
        "asset": "assets",
    }
    target_dir = lib_root / "ips" / ip_id / subdir_map[kind]
    target_dir.mkdir(parents=True, exist_ok=True)

    rel_paths: list[str] = []
    for src in files:
        dst = target_dir / src.name
        if src.resolve() != dst.resolve():
            shutil.copy2(src, dst)
        rel_paths.append(str(dst.relative_to(lib_root)).replace("\\", "/"))

    if kind == "character":
        spec = CharacterSpec(
            id=item_id,
            name=name,
            identity_anchor=identity_anchor or name,
            wardrobe_lock=wardrobe_lock,
            ref_images=rel_paths,
            must_match_phrases=list(must_match_phrases or []),
        )
        existing_idx = next((i for i, c in enumerate(pack.characters) if c.id == item_id), None)
        if existing_idx is not None:
            pack.characters[existing_idx] = spec
        else:
            pack.characters.append(spec)
    elif kind == "location":
        spec = LocationSpec(
            id=item_id,
            name=name,
            spatial_layout=spatial_layout or name,
            lighting_lock=lighting_lock,
            ref_images=rel_paths,
            must_match_phrases=list(must_match_phrases or []),
        )
        existing_idx = next((i for i, loc in enumerate(pack.locations) if loc.id == item_id), None)
        if existing_idx is not None:
            pack.locations[existing_idx] = spec
        else:
            pack.locations.append(spec)
    elif kind == "outro":
        pack.outro_video = rel_paths[0]
    else:
        for rp in rel_paths:
            if rp not in pack.extra_assets:
                pack.extra_assets.append(rp)

    catalog.ips[ip_id] = pack
    return save_library_catalog(catalog, lib_root)


def apply_ip_to_story(
    ip_id: str,
    story_dir: Path,
    *,
    library_root: Optional[Path] = None,
) -> dict[str, Any]:
    """Copy registered IP assets into story_dir/assets/ and merge cast/locations into storyboard.json."""
    lib_root = (library_root or resolve_library_root()).resolve()
    catalog = load_library_catalog(lib_root)
    pack = catalog.ips.get(ip_id)
    if pack is None:
        avail = ", ".join(sorted(catalog.ips)) or "(none)"
        raise ValueError(f"IP pack '{ip_id}' not found in library. Available: {avail}")

    sb_path = story_dir / "storyboard.json"
    if not sb_path.is_file():
        raise FileNotFoundError(f"storyboard.json not found in {story_dir}")
    sb_raw = json.loads(sb_path.read_text(encoding="utf-8"))

    copied_files: list[str] = []

    def _copy_asset(lib_rel: str, dst_subdir: str) -> str:
        src = lib_root / lib_rel
        if not src.is_file():
            raise FileNotFoundError(f"Library asset missing on disk: {src}")
        dst_rel = f"assets/{dst_subdir}/{src.name}"
        dst = story_dir / dst_rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.resolve() != dst.resolve():
            shutil.copy2(src, dst)
        copied_files.append(dst_rel)
        return dst_rel

    cast_list = list(sb_raw.get("cast") or [])
    cast_ids = {c.get("id") for c in cast_list}
    added_chars = 0
    for c in pack.characters:
        if c.id in cast_ids:
            continue
        rewritten_refs = [_copy_asset(ref, "characters") for ref in c.ref_images]
        cast_list.append(c.model_copy(update={"ref_images": rewritten_refs}).model_dump(mode="json"))
        cast_ids.add(c.id)
        added_chars += 1

    loc_list = list(sb_raw.get("locations") or [])
    loc_ids = {loc.get("id") for loc in loc_list}
    added_locs = 0
    for loc in pack.locations:
        if loc.id in loc_ids:
            continue
        rewritten_refs = [_copy_asset(ref, "scenes") for ref in loc.ref_images]
        loc_list.append(loc.model_copy(update={"ref_images": rewritten_refs}).model_dump(mode="json"))
        loc_ids.add(loc.id)
        added_locs += 1

    if pack.outro_video:
        _copy_asset(pack.outro_video, "outros")
    for extra in pack.extra_assets:
        _copy_asset(extra, "ip_extras")

    sb_raw["cast"] = cast_list
    sb_raw["locations"] = loc_list
    sb_path.write_text(
        json.dumps(sb_raw, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return {
        "ip_id": ip_id,
        "added_characters": added_chars,
        "added_locations": added_locs,
        "copied_files": copied_files,
        "voice_id": pack.voice_id,
    }


def ingest_assets(
    input_path: Path,
    story_dir: Path,
    *,
    category: Literal["characters", "scenes", "props", "keyframes"] = "characters",
    normalize_rgb: bool = True,
    max_side: Optional[int] = None,
) -> list[dict[str, Any]]:
    """Normalize input image(s) to EXIF-corrected RGB PNGs and record assets/ingest_manifest.json."""
    if not input_path.exists():
        raise FileNotFoundError(f"Ingest input path not found: {input_path}")

    if input_path.is_dir():
        sources = sorted(
            p for p in input_path.iterdir()
            if p.is_file() and p.suffix.lower() in SUPPORTED_IMAGE_EXTS
        )
    else:
        if input_path.suffix.lower() not in SUPPORTED_IMAGE_EXTS:
            raise ValueError(f"Unsupported image extension: {input_path.suffix}")
        sources = [input_path]

    if not sources:
        return []

    target_dir = story_dir / "keyframes" if category == "keyframes" else story_dir / "assets" / category
    target_dir.mkdir(parents=True, exist_ok=True)

    manifest_path = story_dir / "assets" / "ingest_manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    if manifest_path.is_file():
        existing_entries: list[dict[str, Any]] = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        existing_entries = []

    results: list[dict[str, Any]] = []
    for src in sources:
        warnings: list[str] = []
        dst_name = f"{src.stem}.png" if normalize_rgb else src.name
        dst_path = target_dir / dst_name
        rel_out = str(dst_path.relative_to(story_dir)).replace("\\", "/")

        with Image.open(src) as raw_im:
            im = ImageOps.exif_transpose(raw_im)
            if normalize_rgb:
                if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                    rgba = im.convert("RGBA")
                    bg = Image.new("RGBA", rgba.size, (24, 26, 32, 255))
                    im = Image.alpha_composite(bg, rgba).convert("RGB")
                elif im.mode != "RGB":
                    im = im.convert("RGB")

            if max_side is not None and max(im.size) > max_side:
                im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)

            w, h = im.size
            if min(w, h) < 512:
                warnings.append(f"Low resolution ({w}x{h}); recommend >= 512px short side.")

            if normalize_rgb:
                im.save(dst_path, format="PNG")
            else:
                shutil.copy2(src, dst_path)

        entry = {
            "source": str(src.resolve()),
            "output": rel_out,
            "category": category,
            "width": w,
            "height": h,
            "aspect_ratio": round(w / float(max(1, h)), 3),
            "sha256": file_sha256(dst_path),
            "warnings": warnings,
            "ingested_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        existing_entries = [e for e in existing_entries if e.get("output") != rel_out]
        existing_entries.append(entry)
        results.append(entry)

    manifest_path.write_text(
        json.dumps(existing_entries, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return results
