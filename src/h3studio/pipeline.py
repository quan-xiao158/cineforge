"""Core orchestration pipeline: init, validate, dry-run, dual-backend render, and stitch."""

from __future__ import annotations

import json
import re
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from rich.console import Console
from rich.table import Table

from h3studio.blender_previs import render_blender_script
from h3studio.colab_bridge import (
    ColabAuthRequiredError,
    ColabCommandError,
    ColabSessionGuard,
    check_auth_nonblocking,
    download_file,
    exec_python_file,
    upload_file,
)
from h3studio.comfy_graph import build_shot_comfy_prompt, required_hf_files
from h3studio.config import get_ark_api_key, get_tos_config
from h3studio.cost import estimate_storyboard_cost, format_estimate_line
from h3studio.media import (
    extract_frame,
    probe_audio_duration,
    probe_media,
    stitch_videos,
    wrap_audio_to_ref_mp4,
)
from h3studio.models import (
    Shot,
    Storyboard,
    align_frame_count,
    effective_duration_sec,
    format_effective_prompt,
)
from h3studio.library import apply_ip_to_story
from h3studio.remote_payloads import generate_bootstrap_script, generate_render_shot_script
from h3studio.render_progress import RenderProgressTracker, derive_story_key
from h3studio.review import inspect_storyboard_renders
from h3studio.takes import record_shot_take, snapshot_existing_take_if_untracked
from h3studio.volc_ark import (
    VolcAuthRequiredError,
    build_volc_task_payload,
    redact_payload_for_preview,
    resolve_volc_video_model,
    submit_and_wait_volc_video_task,
)

console = Console()
_H3_RUNNING_RE = re.compile(r"H3_RENDER_RUNNING=(\S+)(?:\s+elapsed=([\d.]+)s)?")


def load_storyboard(storyboard_path: Path) -> tuple[Storyboard, Path]:
    """Load and validate a storyboard.json file, returning (Storyboard, story_dir)."""
    resolved = storyboard_path.resolve()
    if not resolved.is_file():
        raise FileNotFoundError(f"Storyboard not found: {resolved}")
    raw = json.loads(resolved.read_text(encoding="utf-8"))
    sb = Storyboard.model_validate(raw)
    return sb, resolved.parent


def init_story_project(
    stories_root: Path,
    story_id: str,
    title: Optional[str] = None,
    aspect: str = "16:9",
    backend: str = "colab_h3",
    volc_model: str = "seedance-2.5",
    ip_id: Optional[str] = None,
    library_root: Optional[Path] = None,
) -> Path:
    """Scaffold a new story workspace under stories/<story_id>/."""
    story_dir = stories_root / story_id
    for sub in (
        "assets/characters",
        "assets/scenes",
        "assets/audio",
        "assets/models3d",
        "blender",
        "previs",
        "keyframes",
        "renders",
        "review",
        "final",
    ):
        (story_dir / sub).mkdir(parents=True, exist_ok=True)

    sb_path = story_dir / "storyboard.json"
    if not sb_path.exists():
        if backend == "volcengine":
            sample_prompt = (
                "广角固定开场镜头：黄昏雨后的霓虹城市天台，湿润的地面反射着青色与品红色霓虹灯光，"
                "薄雾缓缓飘过发光全息广告牌，雨滴轻敲金属通风口，伴随着轻柔的城市环境雨声与低沉合成器氛围音。"
            )
        else:
            sample_prompt = (
                "integrated_multimodal_description: [Shot 1] Wide establishing shot of a rain-slicked neon city rooftop at dusk, "
                "volumetric mist drifting across glowing holographic billboards as raindrops splash onto dark metal vents.\n\n"
                "overall_soundscape: Steady evening rain pattering on rooftop sheet metal and distant low-rumble urban traffic.\n\n"
                "non_diegetic_music: Subtle atmospheric synth pad swelling gently into the scene."
            )
        template = Storyboard(
            story_id=story_id,
            title=title or story_id,
            aspect=aspect,  # type: ignore[arg-type]
            backend=backend,  # type: ignore[arg-type]
            volc_model=volc_model,
            shots=[
                Shot(
                    id="shot_01",
                    mode="t2va",
                    duration_sec=5.0,
                    prompt=sample_prompt,
                )
            ],
        )
        sb_path.write_text(
            json.dumps(template.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    if ip_id:
        apply_ip_to_story(ip_id, story_dir, library_root=library_root)
    return story_dir


def print_storyboard_summary(
    sb: Storyboard,
    story_dir: Path,
    *,
    backend_override: Optional[str] = None,
    volc_model_override: Optional[str] = None,
    volc_resolution_override: Optional[str] = None,
) -> None:
    """Print a Rich summary table of all shots, effective backends, frame grids, and assets."""
    w, h = sb.resolved_dimensions()
    has_cast_or_loc = bool(sb.cast or sb.locations)
    table = Table(title=f"Storyboard: {sb.title} ({sb.story_id}) — {w}x{h} @ {sb.fps}fps")
    table.add_column("Shot ID", style="cyan", no_wrap=True)
    table.add_column("Backend / Model", style="green")
    table.add_column("Mode", style="magenta")
    table.add_column("Req (s)", justify="right")
    table.add_column("Output Grid", justify="right")
    if has_cast_or_loc:
        table.add_column("Cast / Loc")
    table.add_column("Assets / Chaining")

    total_eff = 0.0
    for s in sb.shots:
        eff_backend = sb.effective_shot_backend(s, backend_override=backend_override)
        if eff_backend == "volcengine":
            mid, _ = resolve_volc_video_model(volc_model_override or s.volc_model or sb.volc_model)
            res_tag = volc_resolution_override or s.volc_resolution or sb.volc_resolution
            backend_col = f"volc:{mid} ({res_tag})"
            dur_int = max(4, int(round(s.duration_sec)))
            total_eff += float(dur_int)
            grid_col = f"{dur_int}s ({sb.aspect})"
        else:
            backend_col = f"colab_h3 ({sb.quant})"
            frames = align_frame_count(s.duration_sec, fps=sb.fps)
            eff = effective_duration_sec(s.duration_sec, fps=sb.fps)
            total_eff += eff
            grid_col = f"{frames}f / {eff:.2f}s"

        if s.mode == "fl2va":
            parts = []
            if s.chain_from_previous:
                parts.append("first=prev_last_frame")
            elif s.first_frame:
                parts.append(f"first={s.first_frame}")
            if s.last_frame:
                parts.append(f"last={s.last_frame}")
            asset_desc = ", ".join(parts) or "(text-only fl2va)"
        elif s.mode == "ref2va":
            asset_desc = f"{len(s.ref_images)} ref(s), {len(s.guides)} guide(s)"
            if s.chain_from_previous:
                asset_desc += ", guide0=prev_last_frame"
            if s.ref_videos:
                asset_desc += f", {len(s.ref_videos)} ref_vid(s)"
        else:
            asset_desc = "(text + audio)"
        if s.control_video:
            asset_desc += f" + ctrl({s.control_strength:.2f})"
        if s.blender_script:
            asset_desc += f" [3D:{Path(s.blender_script).name}]"

        row: list[str] = [s.id, backend_col, s.mode, f"{s.duration_sec:.1f}", grid_col]
        if has_cast_or_loc:
            cast_str = ",".join(s.characters) if s.characters else "-"
            loc_str = f"@{s.location}" if s.location else ""
            row.append(f"{cast_str} {loc_str}".strip())
        row.append(asset_desc)
        table.add_row(*row)

    console.print(table)
    if has_cast_or_loc:
        console.print(
            f"Registered contracts: [bold]{len(sb.cast)}[/bold] character(s), [bold]{len(sb.locations)}[/bold] location(s)"
        )
    console.print(
        f"Total shots: [bold]{len(sb.shots)}[/bold] | Effective total duration: [bold]{total_eff:.2f}s[/bold] | Default backend: [bold]{backend_override or sb.backend}[/bold]"
    )
    est = estimate_storyboard_cost(
        sb,
        backend_override=backend_override,
        volc_model_override=volc_model_override,
        volc_resolution_override=volc_resolution_override,
    )
    console.print(f"[dim]Estimated cost/time: {format_estimate_line(est)}[/dim]")


def _remote_input_name(story_id: str, shot_id: str, tag: str, local_path: Path) -> str:
    safe_stem = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in local_path.stem)
    ext = local_path.suffix.lower() or ".png"
    return f"{story_id}_{shot_id}_{tag}_{safe_stem}{ext}"


def build_story_previs(
    storyboard_path: Path,
    *,
    shot_filter: Optional[set[str]] = None,
    render_scale: float = 0.5,
    samples: int = 8,
    force: bool = True,
) -> list[dict[str, Any]]:
    """Render local headless Blender 3D previs MP4s and contact sheets for shots with blender_script."""
    sb, story_dir = load_storyboard(storyboard_path)
    w, h = sb.resolved_dimensions()
    previs_dir = story_dir / "previs"
    blender_dir = story_dir / "blender"
    previs_dir.mkdir(parents=True, exist_ok=True)
    blender_dir.mkdir(parents=True, exist_ok=True)

    outputs: list[dict[str, Any]] = []
    for shot in sb.shots:
        if shot_filter and shot.id not in shot_filter:
            continue
        if not shot.blender_script:
            continue

        script_path = sb.resolve_asset_path(story_dir, shot.blender_script)
        shaded_mp4 = previs_dir / f"{shot.id}_shaded.mp4"
        depth_mp4 = previs_dir / f"{shot.id}_depth.mp4"
        contact_png = previs_dir / f"{shot.id}_contact.png"
        blend_file = blender_dir / f"{shot.id}.blend"

        if not force and shaded_mp4.is_file() and depth_mp4.is_file() and contact_png.is_file():
            outputs.append(
                {
                    "shot_id": shot.id,
                    "shaded_mp4": shaded_mp4,
                    "depth_mp4": depth_mp4,
                    "contact_png": contact_png,
                    "blend": blend_file,
                }
            )
            continue

        frame_count = align_frame_count(shot.duration_sec, fps=sb.fps)
        console.print(
            f"[cyan]Rendering Blender 3D previs for {shot.id} ({frame_count} frames @ {sb.fps}fps)...[/cyan]"
        )
        res = render_blender_script(
            script_path,
            output_shaded_mp4=shaded_mp4,
            output_depth_mp4=depth_mp4,
            output_contact_png=contact_png,
            save_blend_path=blend_file,
            width=w,
            height=h,
            fps=sb.fps,
            frame_count=frame_count,
            render_scale=render_scale,
            samples=samples,
            depth_near=shot.blender_depth_near,
            depth_far=shot.blender_depth_far,
        )
        outputs.append({"shot_id": shot.id, **res})
    return outputs


def _ensure_missing_previs_built(
    sb: Storyboard,
    story_dir: Path,
    storyboard_path: Path,
    shot_filter: Optional[set[str]],
) -> None:
    needs_build = False
    for shot in sb.shots:
        if shot_filter and shot.id not in shot_filter:
            continue
        if not shot.blender_script:
            continue
        for rel in [*(shot.ref_videos or []), *([shot.control_video] if shot.control_video else [])]:
            if rel.replace("\\", "/").startswith("previs/") and not sb.resolve_asset_path(story_dir, rel).is_file():
                needs_build = True
                break
        if needs_build:
            break
    if needs_build:
        build_story_previs(storyboard_path, shot_filter=shot_filter, force=False)


def _prepare_dialogue_runtime_shot(
    sb: Storyboard,
    story_dir: Path,
    idx: int,
    build_dir: Path,
) -> tuple[Storyboard, Optional[Path]]:
    """Wrap standalone dialogue_audio into a compact ref MP4 and return a non-mutating runtime Storyboard."""
    shot = sb.shots[idx]
    if not shot.dialogue_audio or shot.mode != "ref2va":
        return sb, None

    audio_path = sb.resolve_asset_path(story_dir, shot.dialogue_audio)
    if audio_path.suffix.lower() == ".mp4":
        ref_mp4 = audio_path
    else:
        ref_mp4 = build_dir / f"{shot.id}_dialogue_ref.mp4"
        wrap_audio_to_ref_mp4(audio_path, ref_mp4, fps=sb.fps)

    updates: dict[str, Any] = {"use_ref_video_audio": True}
    if shot.auto_fit_duration:
        try:
            audio_dur = probe_audio_duration(audio_path)
            updates["duration_sec"] = max(shot.duration_sec, audio_dur + 0.4)
        except Exception:
            pass
    runtime_shots = list(sb.shots)
    runtime_shots[idx] = shot.model_copy(update=updates)
    return sb.model_copy(update={"shots": runtime_shots}), ref_mp4


def sync_audio_durations(
    storyboard_path: Path,
    *,
    pad_sec: float = 0.4,
    write: bool = False,
) -> list[dict[str, Any]]:
    """Inspect shots with dialogue_audio and optionally update storyboard.json durations to the 17k+5 grid."""
    resolved = storyboard_path.resolve()
    raw = json.loads(resolved.read_text(encoding="utf-8"))
    sb = Storyboard.model_validate(raw)
    story_dir = resolved.parent

    changes: list[dict[str, Any]] = []
    for idx, shot in enumerate(sb.shots):
        if not shot.dialogue_audio:
            continue
        audio_path = sb.resolve_asset_path(story_dir, shot.dialogue_audio)
        audio_dur = probe_audio_duration(audio_path)
        recommended = round(effective_duration_sec(audio_dur + pad_sec, fps=sb.fps), 2)
        needs_update = abs(recommended - shot.duration_sec) > 0.01
        changes.append(
            {
                "shot_id": shot.id,
                "dialogue_audio": shot.dialogue_audio,
                "audio_duration_sec": round(audio_dur, 3),
                "current_duration_sec": shot.duration_sec,
                "recommended_duration_sec": recommended,
                "frames": align_frame_count(recommended, fps=sb.fps),
                "updated": bool(write and needs_update),
            }
        )
        if write and needs_update:
            raw["shots"][idx]["duration_sec"] = recommended

    if write and any(c["updated"] for c in changes):
        resolved.write_text(
            json.dumps(raw, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    return changes


def dry_run_storyboard(
    storyboard_path: Path,
    *,
    shot_filter: Optional[set[str]] = None,
    quant_override: Optional[str] = None,
    turbo_override: Optional[bool] = None,
    backend_override: Optional[str] = None,
    volc_model_override: Optional[str] = None,
    volc_resolution_override: Optional[str] = None,
) -> Path:
    """Validate storyboard and write backend payloads into .build/ without calling Colab or Volcengine."""
    sb, story_dir = load_storyboard(storyboard_path)
    _ensure_missing_previs_built(sb, story_dir, storyboard_path, shot_filter)
    errors, warnings = sb.validate_assets(story_dir, backend_override=backend_override)
    for w in warnings:
        console.print(f"[yellow]WARN:[/yellow] {w}")
    if errors:
        raise RuntimeError("Storyboard validation failed:\n" + "\n".join(f"  - {e}" for e in errors))

    build_dir = story_dir / ".build"
    build_dir.mkdir(parents=True, exist_ok=True)

    selected_pairs = [
        (idx, shot)
        for idx, shot in enumerate(sb.shots)
        if not shot_filter or shot.id in shot_filter
    ]
    colab_shot_ids = {
        shot.id
        for _, shot in selected_pairs
        if sb.effective_shot_backend(shot, backend_override=backend_override) == "colab_h3"
    }

    q_choice = quant_override or sb.quant
    if colab_shot_ids:
        hf_by_quant = {
            "int8": required_hf_files(sb, "int8", shot_ids=colab_shot_ids, turbo_override=turbo_override),
            "fp8": required_hf_files(sb, "fp8", shot_ids=colab_shot_ids, turbo_override=turbo_override),
            "bf16": required_hf_files(sb, "bf16", shot_ids=colab_shot_ids, turbo_override=turbo_override),
        }
        (build_dir / "bootstrap.py").write_text(
            generate_bootstrap_script(q_choice, hf_by_quant),
            encoding="utf-8",
        )

    sim_quant = q_choice if q_choice in ("int8", "fp8", "bf16") else "fp8"
    for idx, shot in selected_pairs:
        eff_backend = sb.effective_shot_backend(shot, backend_override=backend_override)
        if eff_backend == "volcengine":
            model_id, model_meta = resolve_volc_video_model(volc_model_override or shot.volc_model or sb.volc_model)
            eff_res = volc_resolution_override or shot.volc_resolution or sb.volc_resolution
            eff_audio = shot.volc_generate_audio if shot.volc_generate_audio is not None else sb.volc_generate_audio

            first_ref = shot.first_frame
            if shot.mode == "fl2va" and shot.chain_from_previous:
                # Use previous shot's keyframe or placeholder image only if needed; in dry-run pass synthetic URI
                first_ref = f"https://dry-run.local/{sb.story_id}_{shot.id}_chained_first.png"

            payload, notices = build_volc_task_payload(
                model_id=model_id,
                model_meta=model_meta,
                mode=shot.mode,
                prompt=shot.prompt,
                ratio=sb.aspect,
                resolution=eff_res,
                duration_sec=shot.duration_sec,
                story_dir=story_dir,
                first_frame=first_ref,
                last_frame=shot.last_frame,
                ref_images=shot.ref_images,
                ref_videos=shot.ref_videos,
                control_video=shot.control_video,
                seed=shot.seed,
                generate_audio=eff_audio,
                watermark=sb.volc_watermark,
                camera_fixed=shot.volc_camera_fixed,
                local_video_fallback=shot.volc_local_video_fallback,
                tos_cfg=None,
            )
            for n in notices:
                console.print(f"[cyan]INFO [{shot.id}]:[/cyan] {n}")
            (build_dir / f"{shot.id}_volc_request.json").write_text(
                json.dumps(redact_payload_for_preview(payload), indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
            continue

        remote_inputs: dict[str, Any] = {}
        if shot.control_video:
            p = sb.resolve_asset_path(story_dir, shot.control_video)
            remote_inputs["control_video"] = _remote_input_name(sb.story_id, shot.id, "ctrl", p)
        if shot.mode == "fl2va":
            if shot.chain_from_previous:
                remote_inputs["first_frame"] = f"{sb.story_id}_{shot.id}_first_chained.png"
            elif shot.first_frame:
                p = sb.resolve_asset_path(story_dir, shot.first_frame)
                remote_inputs["first_frame"] = _remote_input_name(sb.story_id, shot.id, "first", p)
            if shot.last_frame:
                p = sb.resolve_asset_path(story_dir, shot.last_frame)
                remote_inputs["last_frame"] = _remote_input_name(sb.story_id, shot.id, "last", p)
        runtime_sb, dialogue_ref_mp4 = _prepare_dialogue_runtime_shot(sb, story_dir, idx, build_dir)
        runtime_shot = runtime_sb.shots[idx]
        if shot.mode == "ref2va":
            remote_inputs["ref_images"] = [
                _remote_input_name(
                    sb.story_id,
                    shot.id,
                    f"ref{r_idx}",
                    sb.resolve_asset_path(story_dir, ref),
                )
                for r_idx, ref in enumerate(shot.ref_images)
            ]
            ref_video_names = [
                _remote_input_name(
                    sb.story_id,
                    shot.id,
                    f"refvid{v_idx}",
                    sb.resolve_asset_path(story_dir, rv),
                )
                for v_idx, rv in enumerate(shot.ref_videos)
            ]
            if dialogue_ref_mp4 is not None:
                ref_video_names.append(
                    _remote_input_name(
                        sb.story_id,
                        shot.id,
                        f"dialogue{len(ref_video_names)}",
                        dialogue_ref_mp4,
                    )
                )
            remote_inputs["ref_videos"] = ref_video_names
            guide_entries = [
                {
                    "image": _remote_input_name(
                        sb.story_id,
                        shot.id,
                        f"guide{g_idx}",
                        sb.resolve_asset_path(story_dir, g.image),
                    ),
                    "frame_idx": g.frame_idx,
                }
                for g_idx, g in enumerate(shot.guides)
            ]
            if shot.chain_from_previous:
                prev_shot = sb.shots[idx - 1]
                guide_entries.insert(
                    0,
                    {
                        "image": f"CHAINED_LAST_FRAME_OF_{prev_shot.id}.png",
                        "frame_idx": 0,
                    },
                )
            remote_inputs["guides"] = guide_entries

        graph = build_shot_comfy_prompt(
            runtime_sb,
            idx,
            quant=sim_quant,
            remote_inputs=remote_inputs,
            turbo_override=turbo_override,
        )
        (build_dir / f"{shot.id}_prompt.json").write_text(
            json.dumps(graph, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        (build_dir / f"{shot.id}_effective_prompt.txt").write_text(
            format_effective_prompt(runtime_shot, fps=sb.fps) + "\n",
            encoding="utf-8",
        )

    est = estimate_storyboard_cost(
        sb,
        shot_filter=shot_filter,
        quant_override=quant_override,
        turbo_override=turbo_override,
        backend_override=backend_override,
        volc_model_override=volc_model_override,
        volc_resolution_override=volc_resolution_override,
    )
    (build_dir / "cost_estimate.json").write_text(
        json.dumps(est, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    console.print(f"[dim]Estimated cost/time: {format_estimate_line(est)}[/dim]")

    return build_dir


def _parse_bootstrap_state(stdout: str) -> dict[str, Any]:
    for line in reversed(stdout.splitlines()):
        if line.startswith("H3_BOOTSTRAP_STATE="):
            return json.loads(line.split("=", 1)[1])
    raise RuntimeError(f"Bootstrap script did not emit H3_BOOTSTRAP_STATE marker.\nOutput:\n{stdout}")


def render_storyboard(
    storyboard_path: Path,
    *,
    shot_filter: Optional[set[str]] = None,
    skip_existing: bool = False,
    gpu: str = "G4",
    high_mem: bool = True,
    quant_override: Optional[str] = None,
    turbo_override: Optional[bool] = None,
    auto_stop: bool = True,
    session_name: str = "h3-studio",
    backend_override: Optional[str] = None,
    volc_model_override: Optional[str] = None,
    volc_resolution_override: Optional[str] = None,
) -> Path:
    """Execute the unified dual-backend render pipeline (Volcengine Ark + Colab GPU) and stitch locally."""
    sb, story_dir = load_storyboard(storyboard_path)
    _ensure_missing_previs_built(sb, story_dir, storyboard_path, shot_filter)
    errors, warnings = sb.validate_assets(story_dir, backend_override=backend_override)
    for w in warnings:
        console.print(f"[yellow]WARN:[/yellow] {w}")
    if errors:
        raise RuntimeError("Storyboard validation failed:\n" + "\n".join(f"  - {e}" for e in errors))

    selected_pairs = [
        (idx, shot)
        for idx, shot in enumerate(sb.shots)
        if not shot_filter or shot.id in shot_filter
    ]
    if not selected_pairs:
        raise RuntimeError("No shots matched the requested --shots filter.")

    if skip_existing:
        renders_check_dir = story_dir / "renders"
        skipped_ids = [
            shot.id
            for _, shot in selected_pairs
            if (renders_check_dir / f"{shot.id}.mp4").is_file()
            and (renders_check_dir / f"{shot.id}.mp4").stat().st_size > 1024
        ]
        if skipped_ids:
            console.print(
                f"[cyan]Skipping {len(skipped_ids)} already-rendered shot(s): {', '.join(skipped_ids)}[/cyan]"
            )
            skipped_set = set(skipped_ids)
            selected_pairs = [(idx, shot) for idx, shot in selected_pairs if shot.id not in skipped_set]

    colab_shot_ids = {
        shot.id
        for _, shot in selected_pairs
        if sb.effective_shot_backend(shot, backend_override=backend_override) == "colab_h3"
    }
    uses_volc = any(
        sb.effective_shot_backend(shot, backend_override=backend_override) == "volcengine"
        for _, shot in selected_pairs
    )

    # Pre-flight credential checks BEFORE allocating any GPU VM
    if uses_volc and not get_ark_api_key():
        raise VolcAuthRequiredError(
            "ARK_API_KEY is not set. Add ARK_API_KEY=... to .env or export it in your shell."
        )
    if colab_shot_ids:
        auth_info = check_auth_nonblocking()
        if not auth_info["authenticated"]:
            raise ColabAuthRequiredError(
                f"Colab authentication required ({auth_info['reason']}). Run `uv run cineforge login` in your terminal."
            )

    build_dir = story_dir / ".build"
    renders_dir = story_dir / "renders"
    keyframes_dir = story_dir / "keyframes"
    final_dir = story_dir / "final"
    for d in (build_dir, renders_dir, keyframes_dir, final_dir):
        d.mkdir(parents=True, exist_ok=True)

    q_choice = quant_override or sb.quant
    bootstrap_path = build_dir / "bootstrap.py"
    if colab_shot_ids:
        hf_by_quant = {
            "int8": required_hf_files(sb, "int8", shot_ids=colab_shot_ids, turbo_override=turbo_override),
            "fp8": required_hf_files(sb, "fp8", shot_ids=colab_shot_ids, turbo_override=turbo_override),
            "bf16": required_hf_files(sb, "bf16", shot_ids=colab_shot_ids, turbo_override=turbo_override),
        }
        bootstrap_path.write_text(
            generate_bootstrap_script(q_choice, hf_by_quant),
            encoding="utf-8",
        )

    tos_cfg = get_tos_config()
    shot_results: dict[str, dict[str, Any]] = {}
    colab_guard: Optional[ColabSessionGuard] = None
    colab_state: Optional[dict[str, Any]] = None
    resolved_sb_path = storyboard_path.resolve()
    tracker = RenderProgressTracker(
        story_dir,
        sb.story_id,
        story_key=derive_story_key(story_dir, resolved_sb_path),
        storyboard_path=resolved_sb_path,
        backend=backend_override or sb.backend,
        gpu_requested=gpu if colab_shot_ids else None,
        shot_ids=[s.id for _, s in selected_pairs],
    )
    active_shot_id: Optional[str] = None

    try:
        try:
            for idx, shot in selected_pairs:
                active_shot_id = shot.id
                shot_started_mono = time.monotonic()
                eff_backend = sb.effective_shot_backend(shot, backend_override=backend_override)
                local_mp4 = renders_dir / f"{shot.id}.mp4"

                # Resolve chain_from_previous locally regardless of which backend rendered shot idx-1
                chained_first_png: Optional[Path] = None
                if shot.chain_from_previous and shot.mode in ("fl2va", "ref2va"):
                    prev_shot = sb.shots[idx - 1]
                    prev_mp4 = renders_dir / f"{prev_shot.id}.mp4"
                    if not prev_mp4.is_file():
                        raise RuntimeError(
                            f"Shot '{shot.id}' has chain_from_previous=True, but previous render is missing: {prev_mp4}"
                        )
                    chained_first_png = keyframes_dir / f"{shot.id}_chained_first.png"
                    extract_frame(prev_mp4, chained_first_png, position="last")

                if eff_backend == "volcengine":
                    model_id, model_meta = resolve_volc_video_model(
                        volc_model_override or shot.volc_model or sb.volc_model
                    )
                    eff_res = volc_resolution_override or shot.volc_resolution or sb.volc_resolution
                    eff_audio = (
                        shot.volc_generate_audio
                        if shot.volc_generate_audio is not None
                        else sb.volc_generate_audio
                    )
                    first_ref = str(chained_first_png) if chained_first_png else shot.first_frame

                    payload, notices = build_volc_task_payload(
                        model_id=model_id,
                        model_meta=model_meta,
                        mode=shot.mode,
                        prompt=shot.prompt,
                        ratio=sb.aspect,
                        resolution=eff_res,
                        duration_sec=shot.duration_sec,
                        story_dir=story_dir,
                        first_frame=first_ref,
                        last_frame=shot.last_frame,
                        ref_images=shot.ref_images,
                        ref_videos=shot.ref_videos,
                        control_video=shot.control_video,
                        seed=shot.seed,
                        generate_audio=eff_audio,
                        watermark=sb.volc_watermark,
                        camera_fixed=shot.volc_camera_fixed,
                        local_video_fallback=shot.volc_local_video_fallback,
                        tos_cfg=tos_cfg,
                    )
                    for n in notices:
                        console.print(f"[cyan]INFO [{shot.id}]:[/cyan] {n}")
                    (build_dir / f"{shot.id}_volc_request.json").write_text(
                        json.dumps(redact_payload_for_preview(payload), indent=2, ensure_ascii=False) + "\n",
                        encoding="utf-8",
                    )

                    console.print(
                        f"[cyan]Submitting {shot.id} ({shot.mode}) to Volcengine Ark ({model_id}, {eff_res})...[/cyan]"
                    )
                    tracker.update_shot(
                        shot.id,
                        "rendering",
                        backend="volcengine",
                        phase="rendering",
                        message=f"Rendering via Volcengine Ark ({model_id}, {eff_res})",
                    )
                    snapshot_existing_take_if_untracked(story_dir, sb.story_id, shot, local_mp4)
                    volc_meta = submit_and_wait_volc_video_task(
                        payload,
                        local_mp4,
                        last_frame_out=keyframes_dir / f"{shot.id}_last_frame.png",
                    )
                    volc_model_name = str(volc_meta.get("model") or model_id)
                    take_rec = record_shot_take(
                        story_dir,
                        sb.story_id,
                        shot,
                        local_mp4,
                        backend="volcengine",
                        model=volc_model_name,
                    )
                    shot_results[shot.id] = {
                        "backend": "volcengine",
                        "model": volc_meta.get("model"),
                        "task_id": volc_meta.get("task_id"),
                        "usage": volc_meta.get("usage"),
                        "take_id": take_rec.take_id,
                    }
                    tracker.update_shot(
                        shot.id,
                        "done",
                        backend="volcengine",
                        phase="done",
                        elapsed_sec=time.monotonic() - shot_started_mono,
                        prompt_id=str(volc_meta.get("task_id") or "") or None,
                        take_id=take_rec.take_id,
                        message=f"Completed (take={take_rec.take_id})",
                    )
                    console.print(
                        f"[green]Downloaded {local_mp4} (take={take_rec.take_id}, task={volc_meta.get('task_id')})[/green]"
                    )
                    continue

                # Lazy allocation of Colab GPU session only when first colab_h3 shot is reached
                if colab_guard is None:
                    tracker.set_phase("provisioning_gpu", f"Allocating Colab GPU ({gpu})...")
                    colab_guard = ColabSessionGuard(
                        session_name=session_name,
                        gpu=gpu,
                        high_mem=high_mem,
                        auto_stop=auto_stop,
                    )
                    colab_guard.__enter__()
                    console.print(
                        f"[green]Allocated Colab session '{session_name}' ({colab_guard.allocated_gpu}). Bootstrapping ComfyUI + MiniMax-H3...[/green]"
                    )
                    tracker.set_phase(
                        "bootstrapping",
                        f"Bootstrapping ComfyUI + MiniMax-H3 on {colab_guard.allocated_gpu}",
                    )
                    boot_res = exec_python_file(session_name, bootstrap_path, timeout=3600)
                    colab_state = _parse_bootstrap_state(boot_res.stdout)
                    tracker.set_phase(
                        "bootstrapping",
                        f"Remote GPU ready: {colab_state.get('gpu_name')} ({colab_state.get('vram_gb')} GB), quant={colab_state['effective_quant']}",
                        gpu_name=colab_state.get("gpu_name"),
                        vram_gb=colab_state.get("vram_gb"),
                        effective_quant=colab_state.get("effective_quant"),
                    )
                    console.print(
                        f"[green]Remote GPU ready:[/green] {colab_state.get('gpu_name')} ({colab_state.get('vram_gb')} GB), quant={colab_state['effective_quant']}"
                    )

                assert colab_state is not None
                effective_quant = colab_state["effective_quant"]
                save_video_info = colab_state.get("save_video_info") or {}
                object_info = {"SaveVideo": save_video_info} if save_video_info else None

                remote_inputs: dict[str, Any] = {}
                uploads: list[tuple[Path, str]] = []

                if shot.control_video:
                    local_ctrl = sb.resolve_asset_path(story_dir, shot.control_video)
                    r_name = _remote_input_name(sb.story_id, shot.id, "ctrl", local_ctrl)
                    uploads.append((local_ctrl, r_name))
                    remote_inputs["control_video"] = r_name

                if shot.mode == "fl2va":
                    if chained_first_png is not None:
                        r_name = _remote_input_name(sb.story_id, shot.id, "first", chained_first_png)
                        uploads.append((chained_first_png, r_name))
                        remote_inputs["first_frame"] = r_name
                    elif shot.first_frame:
                        local_first = sb.resolve_asset_path(story_dir, shot.first_frame)
                        r_name = _remote_input_name(sb.story_id, shot.id, "first", local_first)
                        uploads.append((local_first, r_name))
                        remote_inputs["first_frame"] = r_name

                    if shot.last_frame:
                        local_last = sb.resolve_asset_path(story_dir, shot.last_frame)
                        r_name = _remote_input_name(sb.story_id, shot.id, "last", local_last)
                        uploads.append((local_last, r_name))
                        remote_inputs["last_frame"] = r_name

                runtime_sb, dialogue_ref_mp4 = _prepare_dialogue_runtime_shot(sb, story_dir, idx, build_dir)
                if shot.mode == "ref2va":
                    ref_names: list[str] = []
                    for r_idx, ref in enumerate(shot.ref_images):
                        local_ref = sb.resolve_asset_path(story_dir, ref)
                        r_name = _remote_input_name(sb.story_id, shot.id, f"ref{r_idx}", local_ref)
                        uploads.append((local_ref, r_name))
                        ref_names.append(r_name)
                    remote_inputs["ref_images"] = ref_names

                    ref_vid_names: list[str] = []
                    for v_idx, rv in enumerate(shot.ref_videos):
                        local_rv = sb.resolve_asset_path(story_dir, rv)
                        r_name = _remote_input_name(sb.story_id, shot.id, f"refvid{v_idx}", local_rv)
                        uploads.append((local_rv, r_name))
                        ref_vid_names.append(r_name)
                    if dialogue_ref_mp4 is not None:
                        r_name = _remote_input_name(
                            sb.story_id,
                            shot.id,
                            f"dialogue{len(ref_vid_names)}",
                            dialogue_ref_mp4,
                        )
                        uploads.append((dialogue_ref_mp4, r_name))
                        ref_vid_names.append(r_name)
                    remote_inputs["ref_videos"] = ref_vid_names

                    guide_entries: list[dict[str, Any]] = []
                    if chained_first_png is not None:
                        r_name = _remote_input_name(sb.story_id, shot.id, "guide_chain", chained_first_png)
                        uploads.append((chained_first_png, r_name))
                        guide_entries.append({"image": r_name, "frame_idx": 0})
                    for g_idx, g in enumerate(shot.guides):
                        local_g = sb.resolve_asset_path(story_dir, g.image)
                        r_name = _remote_input_name(sb.story_id, shot.id, f"guide{g_idx}", local_g)
                        uploads.append((local_g, r_name))
                        guide_entries.append({"image": r_name, "frame_idx": g.frame_idx})
                    remote_inputs["guides"] = guide_entries

                tracker.update_shot(
                    shot.id,
                    "uploading",
                    backend="colab_h3",
                    phase="uploading",
                    message=f"Uploading {len(uploads)} input file(s) to ComfyUI",
                )
                for local_p, remote_name in uploads:
                    upload_file(session_name, local_p, f"/content/ComfyUI/input/{remote_name}")

                prompt_graph = build_shot_comfy_prompt(
                    runtime_sb,
                    idx,
                    quant=effective_quant,
                    remote_inputs=remote_inputs,
                    turbo_override=turbo_override,
                    object_info=object_info,
                )
                (build_dir / f"{shot.id}_prompt.json").write_text(
                    json.dumps(prompt_graph, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8",
                )
                render_script = build_dir / f"render_{shot.id}.py"
                attempt_id = uuid.uuid4().hex[:12]
                render_script.write_text(
                    generate_render_shot_script(
                        shot.id,
                        prompt_graph,
                        attempt_id=attempt_id,
                        poll_window_sec=90,
                    ),
                    encoding="utf-8",
                )

                console.print(f"[cyan]Rendering {shot.id} ({shot.mode}) on Colab GPU...[/cyan]")
                tracker.update_shot(
                    shot.id,
                    "rendering",
                    backend="colab_h3",
                    phase="rendering",
                    message=f"Rendering {shot.id} ({shot.mode}) on Colab GPU",
                )
                comfy_restarts = 0
                last_prompt_id: Optional[str] = None
                while True:
                    try:
                        exec_res = exec_python_file(session_name, render_script, timeout=300)
                    except ColabCommandError as exc:
                        if "H3_COMFY_DEAD" in str(exc) and comfy_restarts < 1:
                            comfy_restarts += 1
                            console.print(
                                f"[yellow]ComfyUI process restarted during {shot.id}; re-bootstrapping once...[/yellow]"
                            )
                            tracker.add_event(
                                "ComfyUI process restarted; re-bootstrapping once",
                                level="warn",
                                shot_id=shot.id,
                            )
                            boot_res = exec_python_file(session_name, bootstrap_path, timeout=1800)
                            colab_state = _parse_bootstrap_state(boot_res.stdout)
                            attempt_id = uuid.uuid4().hex[:12]
                            render_script.write_text(
                                generate_render_shot_script(
                                    shot.id,
                                    prompt_graph,
                                    attempt_id=attempt_id,
                                    poll_window_sec=90,
                                ),
                                encoding="utf-8",
                            )
                            continue
                        raise

                    if "H3_RENDER_DONE=" in exec_res.stdout:
                        break
                    if "H3_RENDER_RUNNING=" in exec_res.stdout:
                        for line in exec_res.stdout.splitlines():
                            if line.startswith("[h3-render]") or line.startswith("H3_RENDER_RUNNING="):
                                console.print(f"  [dim]{line}[/dim]")
                            m_run = _H3_RUNNING_RE.search(line)
                            if m_run:
                                last_prompt_id = m_run.group(1)
                                elapsed_val = (
                                    float(m_run.group(2))
                                    if m_run.group(2)
                                    else (time.monotonic() - shot_started_mono)
                                )
                                tracker.update_shot(
                                    shot.id,
                                    "rendering",
                                    backend="colab_h3",
                                    phase="rendering",
                                    elapsed_sec=elapsed_val,
                                    prompt_id=last_prompt_id,
                                    message=f"Rendering on GPU ({elapsed_val:.0f}s elapsed)",
                                    log_event=False,
                                )
                        time.sleep(2)
                        continue
                    raise RuntimeError(
                        f"Render script for {shot.id} exited without H3_RENDER_DONE marker:\n{exec_res.stdout}"
                    )

                tracker.update_shot(
                    shot.id,
                    "downloading",
                    backend="colab_h3",
                    phase="downloading",
                    elapsed_sec=time.monotonic() - shot_started_mono,
                    prompt_id=last_prompt_id,
                    message="Downloading rendered MP4 from Colab",
                )
                snapshot_existing_take_if_untracked(story_dir, sb.story_id, shot, local_mp4)
                download_file(session_name, f"/content/h3_outputs/{shot.id}.mp4", local_mp4)
                h3_model_name = f"MiniMax-H3 ({effective_quant})"
                take_rec = record_shot_take(
                    story_dir,
                    sb.story_id,
                    shot,
                    local_mp4,
                    backend="colab_h3",
                    model=h3_model_name,
                )
                shot_results[shot.id] = {
                    "backend": "colab_h3",
                    "model": h3_model_name,
                    "gpu": colab_state.get("gpu_name"),
                    "take_id": take_rec.take_id,
                }
                tracker.update_shot(
                    shot.id,
                    "done",
                    backend="colab_h3",
                    phase="done",
                    elapsed_sec=time.monotonic() - shot_started_mono,
                    prompt_id=last_prompt_id,
                    take_id=take_rec.take_id,
                    message=f"Completed (take={take_rec.take_id})",
                )
                console.print(f"[green]Downloaded {local_mp4} (take={take_rec.take_id})[/green]")
        finally:
            if colab_guard is not None:
                colab_guard.__exit__(None, None, None)

        active_shot_id = None
        shot_mp4s = [renders_dir / f"{s.id}.mp4" for s in sb.shots if (renders_dir / f"{s.id}.mp4").is_file()]
        if not shot_mp4s:
            raise RuntimeError("No rendered shot MP4 files found to stitch.")

        tracker.set_phase("stitching", f"Stitching {len(shot_mp4s)} rendered shot(s)...")
        w, h = sb.resolved_dimensions()
        final_mp4 = final_dir / f"{sb.story_id}_final.mp4"
        stitch_videos(shot_mp4s, final_mp4, width=w, height=h, fps=sb.fps)

        tracker.set_phase("inspecting", "Generating visual QC contact & seam sheets...")
        review_report = inspect_storyboard_renders(
            storyboard_path,
            shot_filter=shot_filter,
            backend_override=backend_override,
            volc_model_override=volc_model_override,
        )
        review_by_shot = {item["shot_id"]: item for item in review_report.get("shots", [])}

        manifest = {
            "story_id": sb.story_id,
            "title": sb.title,
            "final_video": str(final_mp4),
            "final_probe": probe_media(final_mp4),
            "review_report": review_report.get("report_path"),
            "review_flagged_count": review_report.get("flagged_count", 0),
            "shots": [
                {
                    "id": s.id,
                    "mode": s.mode,
                    "render_file": str(renders_dir / f"{s.id}.mp4"),
                    "rendered": (renders_dir / f"{s.id}.mp4").is_file(),
                    **(
                        {
                            "sha256": review_by_shot[s.id].get("sha256"),
                            "contact_sheet": review_by_shot[s.id].get("contact_sheet"),
                            "auto_flags": review_by_shot[s.id].get("auto_flags", []),
                        }
                        if s.id in review_by_shot
                        else {}
                    ),
                    **(shot_results.get(s.id) or {}),
                }
                for s in sb.shots
            ],
        }
        (final_dir / "render_manifest.json").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        tracker.complete(f"Final video ready: {final_mp4.name}")
    except Exception as exc:
        tracker.fail(str(exc), shot_id=active_shot_id)
        raise

    console.print(f"[bold green]Final video ready:[/bold green] {final_mp4}")
    flagged_n = review_report.get("flagged_count", 0)
    review_dir = story_dir / "review"
    if flagged_n:
        console.print(
            f"[yellow]Review QC flagged {flagged_n} item(s). Inspect contact/seam sheets in {review_dir} and see {review_report.get('report_path')}.[/yellow]"
        )
    else:
        console.print(
            f"[cyan]Visual QC sheets generated in {review_dir} (0 auto flags). Inspect with read_file before final delivery.[/cyan]"
        )
    return final_mp4
