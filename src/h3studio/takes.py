"""Non-destructive multi-version take archive, active take switcher, and comparison sheets."""

from __future__ import annotations

import hashlib
import json
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw
from pydantic import BaseModel, Field

from h3studio.media import (
    extract_frame,
    extract_frame_at_time,
    file_sha256,
    probe_media,
)
from h3studio.models import Shot


class TakeRecord(BaseModel):
    """Metadata for one archived render take of a shot."""

    take_id: str
    file: str
    sha256: str
    created_at: str
    duration_sec: float
    width: int
    height: int
    has_audio: bool
    backend: str = ""
    model: str = ""
    seed: Optional[int] = None
    prompt_hash: str = ""
    note: str = ""


class ShotTakesState(BaseModel):
    """All archived takes and active selection for one shot."""

    active_take: Optional[str] = None
    takes: list[TakeRecord] = Field(default_factory=list)


class TakesManifest(BaseModel):
    """Story-level manifest persisted at renders/takes/takes_manifest.json."""

    story_id: str
    shots: dict[str, ShotTakesState] = Field(default_factory=dict)


def _takes_root(story_dir: Path) -> Path:
    return story_dir / "renders" / "takes"


def _manifest_path(story_dir: Path) -> Path:
    return _takes_root(story_dir) / "takes_manifest.json"


def _prompt_sha256_short(prompt: str) -> str:
    return hashlib.sha256(prompt.encode("utf-8")).hexdigest()[:12]


def _next_take_id(state: ShotTakesState) -> str:
    max_num = 0
    for rec in state.takes:
        if rec.take_id.startswith("take_"):
            suffix = rec.take_id.split("_", 1)[1]
            if suffix.isdigit():
                max_num = max(max_num, int(suffix))
    return f"take_{max_num + 1:03d}"


def load_takes_manifest(story_dir: Path, story_id: str) -> TakesManifest:
    """Load renders/takes/takes_manifest.json or return an empty manifest."""
    path = _manifest_path(story_dir)
    if not path.is_file():
        return TakesManifest(story_id=story_id)
    raw = json.loads(path.read_text(encoding="utf-8"))
    return TakesManifest.model_validate(raw)


def save_takes_manifest(story_dir: Path, manifest: TakesManifest) -> Path:
    """Write renders/takes/takes_manifest.json atomically."""
    path = _manifest_path(story_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(manifest.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return path


def _archive_file(
    story_dir: Path,
    manifest: TakesManifest,
    shot: Shot,
    source_mp4: Path,
    *,
    backend: str = "",
    model: str = "",
    note: str = "",
    set_active: bool = True,
) -> TakeRecord:
    state = manifest.shots.setdefault(shot.id, ShotTakesState())
    take_id = _next_take_id(state)
    rel_file = f"renders/takes/{shot.id}/{take_id}.mp4"
    dst = story_dir / rel_file
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source_mp4, dst)

    info = probe_media(dst)
    record = TakeRecord(
        take_id=take_id,
        file=rel_file,
        sha256=file_sha256(dst),
        created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        duration_sec=round(float(info["duration"]), 4),
        width=int(info["width"]),
        height=int(info["height"]),
        has_audio=bool(info["has_audio"]),
        backend=backend,
        model=model,
        seed=shot.seed,
        prompt_hash=_prompt_sha256_short(shot.prompt),
        note=note,
    )
    state.takes.append(record)
    if set_active:
        state.active_take = take_id
    save_takes_manifest(story_dir, manifest)
    return record


def snapshot_existing_take_if_untracked(
    story_dir: Path,
    story_id: str,
    shot: Shot,
    active_mp4: Path,
) -> Optional[TakeRecord]:
    """Archive an existing renders/<shot>.mp4 if its SHA-256 is not yet recorded."""
    if not active_mp4.is_file() or active_mp4.stat().st_size == 0:
        return None
    manifest = load_takes_manifest(story_dir, story_id)
    state = manifest.shots.get(shot.id)
    cur_sha = file_sha256(active_mp4)
    if state and any(rec.sha256 == cur_sha for rec in state.takes):
        return None
    return _archive_file(
        story_dir,
        manifest,
        shot,
        active_mp4,
        note="pre-existing render",
        set_active=True,
    )


def record_shot_take(
    story_dir: Path,
    story_id: str,
    shot: Shot,
    rendered_mp4: Path,
    *,
    backend: str = "",
    model: str = "",
    note: str = "",
) -> TakeRecord:
    """Save rendered_mp4 as the next numbered take and make it renders/<shot_id>.mp4."""
    if not rendered_mp4.is_file():
        raise FileNotFoundError(f"Rendered shot MP4 not found: {rendered_mp4}")
    manifest = load_takes_manifest(story_dir, story_id)
    record = _archive_file(
        story_dir,
        manifest,
        shot,
        rendered_mp4,
        backend=backend,
        model=model,
        note=note,
        set_active=True,
    )
    active_mp4 = story_dir / "renders" / f"{shot.id}.mp4"
    active_mp4.parent.mkdir(parents=True, exist_ok=True)
    if rendered_mp4.resolve() != active_mp4.resolve():
        shutil.copy2(rendered_mp4, active_mp4)
    return record


def list_shot_takes(
    story_dir: Path,
    story_id: str,
    shot_id: Optional[str] = None,
) -> dict[str, ShotTakesState]:
    """Return take histories for all shots or one specific shot_id."""
    manifest = load_takes_manifest(story_dir, story_id)
    if shot_id is None:
        return dict(manifest.shots)
    state = manifest.shots.get(shot_id)
    return {shot_id: state} if state is not None else {}


def pick_shot_take(
    story_dir: Path,
    story_id: str,
    shot_id: str,
    take_id: str,
) -> Path:
    """Switch active render renders/<shot_id>.mp4 to the selected take_id."""
    manifest = load_takes_manifest(story_dir, story_id)
    state = manifest.shots.get(shot_id)
    if state is None:
        raise ValueError(f"No takes recorded for shot '{shot_id}'.")
    target = next((rec for rec in state.takes if rec.take_id == take_id), None)
    if target is None:
        available = ", ".join(rec.take_id for rec in state.takes)
        raise ValueError(f"Take '{take_id}' not found for shot '{shot_id}'. Available: {available}")

    src_mp4 = story_dir / target.file
    if not src_mp4.is_file():
        raise FileNotFoundError(f"Archived take file missing: {src_mp4}")

    active_mp4 = story_dir / "renders" / f"{shot_id}.mp4"
    active_mp4.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src_mp4, active_mp4)
    state.active_take = take_id
    save_takes_manifest(story_dir, manifest)
    return active_mp4


def _resize_width(img: Image.Image, tile_width: int) -> Image.Image:
    rgb = img.convert("RGB")
    w, h = rgb.size
    if w <= 0 or h <= 0:
        return rgb
    th = max(2, int(round(h * (tile_width / float(w)))))
    return rgb.resize((tile_width, th), Image.Resampling.LANCZOS)


def build_takes_compare_sheet(
    story_dir: Path,
    story_id: str,
    shot_id: str,
    output_png: Path,
    *,
    samples_per_take: int = 4,
    tile_width: int = 320,
) -> Path:
    """Build a row-per-take contact sheet comparing all archived takes of shot_id."""
    manifest = load_takes_manifest(story_dir, story_id)
    state = manifest.shots.get(shot_id)
    if state is None or not state.takes:
        raise ValueError(f"No takes recorded for shot '{shot_id}'.")

    cols = max(2, int(samples_per_take))
    pad = 8
    label_h = 28
    rows_data: list[tuple[str, list[Image.Image]]] = []

    with tempfile.TemporaryDirectory(prefix=f"cf_takes_{shot_id}_") as td:
        td_path = Path(td)
        for rec in state.takes:
            mp4 = story_dir / rec.file
            if not mp4.is_file():
                continue
            dur = max(0.05, rec.duration_sec)
            tiles: list[Image.Image] = []
            for i in range(cols):
                ts = dur * (i / float(cols - 1))
                fp = td_path / f"{rec.take_id}_{i}.png"
                if i == 0:
                    extract_frame(mp4, fp, position="first")
                elif i == cols - 1:
                    extract_frame(mp4, fp, position="last")
                else:
                    extract_frame_at_time(mp4, fp, ts)
                with Image.open(fp) as im:
                    tiles.append(_resize_width(im, tile_width))
            active_tag = " [ACTIVE]" if rec.take_id == state.active_take else ""
            header = (
                f"{rec.take_id}{active_tag} | sha256={rec.sha256[:10]} | "
                f"{rec.duration_sec:.2f}s | {rec.backend or '-'} {rec.model or ''}"
            ).strip()
            if rec.note:
                header += f" | {rec.note}"
            rows_data.append((header, tiles))

    if not rows_data:
        raise RuntimeError(f"No readable take MP4 files found for shot '{shot_id}'.")

    row_h = max(tile.height for _, tiles in rows_data for tile in tiles)
    sheet_w = cols * tile_width + (cols + 1) * pad
    sheet_h = pad + len(rows_data) * (label_h + row_h + pad)
    sheet = Image.new("RGB", (sheet_w, sheet_h), (16, 18, 24))
    draw = ImageDraw.Draw(sheet)

    for r_idx, (header, tiles) in enumerate(rows_data):
        y = pad + r_idx * (label_h + row_h + pad)
        draw.text((pad, y + 6), header, fill=(235, 240, 250))
        for c_idx, tile in enumerate(tiles):
            x = pad + c_idx * (tile_width + pad)
            sheet.paste(tile, (x, y + label_h))

    output_png.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output_png)
    return output_png
