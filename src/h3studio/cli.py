"""Typer CLI entry point for CineForge (Dual-Backend: Volcengine Ark + Colab GPU)."""

from __future__ import annotations

from pathlib import Path
import json
import os
from typing import Literal, Optional

import typer
from rich.console import Console
from rich.table import Table

from cineforge.assets.cas import LocalCAS
from cineforge.assets.pack import export_cfpack, import_cfpack
from cineforge.assets.registry import AssetRegistry
from cineforge.assets.store.sqlite import SQLiteStore
from cineforge.assets.vault.local_path import LocalPathVault
from cineforge.assets.vault.sync import pull_from_vault, push_to_vault
from cineforge.core.capabilities import RouteQuery
from cineforge.core.config import get_catalog_db_path, get_data_dir, get_vault_dir
from cineforge.core.doctor import run_doctor, setup_component
from cineforge.providers.router import recommend_providers
from cineforge.workflows.backfill import backfill_workspace_to_catalog
from cineforge.workflows.post_presets import HookOutroPresetConfig, run_hook_and_outro_preset
from h3studio.audio_studio import (
    clone_voice_line,
    dub_video_clip,
    list_voice_profiles,
    local_audio_model_status,
    register_voice_profile,
)
from h3studio.bella import (
    BELLA_IMAGE_MODELS,
    DEFAULT_BELLA_IMAGE_MODEL,
    BellaConfigError,
    check_bella_status,
    generate_bella_image,
    generate_bella_images,
)
from h3studio.blender_previs import check_blender_version
from h3studio.character_swap import (
    init_character_swap_job,
    load_character_swap_job,
    parse_point_option,
    preview_character_swap_mask,
    preview_character_swap_points,
    refine_character_swap_face,
    run_character_swap,
)
from h3studio.wan_animate import CharacterSwapJob
from h3studio.wan_infinitetalk import (
    InfiniteTalkConfig,
    run_infinitetalk,
    run_infinitetalk_batch,
)
from h3studio.wan_lora_train import WanLoraTrainConfig, run_wan_lora_training
from h3studio.wan_t2v import WanT2VJob, run_wan_t2v, slugify_t2v_job_id
from h3studio.wan_vace_swap import (
    WanVaceFaceSwapConfig,
    run_wan_vace_face_swap,
    run_wan_vace_face_swap_batch,
)
from h3studio.colab_bridge import (
    ColabAuthRequiredError,
    check_auth_nonblocking,
    list_sessions_raw,
    login_interactive,
    stop_all_sessions,
    stop_session,
)
from h3studio.config import load_dotenv_if_present
from h3studio.cost import estimate_storyboard_cost, format_estimate_line
from h3studio.library import ingest_assets, load_library_catalog, register_ip_asset
from h3studio.linter import lint_storyboard
from h3studio.media import (
    extract_frame,
    generate_keyframe,
    stitch_videos,
)
from h3studio.pipeline import (
    build_story_previs,
    dry_run_storyboard,
    init_story_project,
    load_storyboard,
    print_storyboard_summary,
    render_storyboard,
    sync_audio_durations,
)
from h3studio.post import build_edit_plan_template, execute_edit_plan
from h3studio.publish_bridge import queue_story_for_douyin
from h3studio.relay import run_warm_relay
from h3studio.review import inspect_storyboard_renders
from h3studio.subtitles import (
    generate_subtitles_for_storyboard,
    generate_subtitles_for_video,
)
from h3studio.takes import build_takes_compare_sheet, list_shot_takes, pick_shot_take
from h3studio.ui_server import serve_review_ui
from h3studio.voice_swap import inspect_video_speakers, swap_video_voice
from h3studio.volc_ark import (
    VOLC_IMAGE_PRESETS,
    VOLC_VIDEO_PRESETS,
    VolcAuthRequiredError,
    check_volc_status,
)

app = typer.Typer(help="CineForge: Agent-directed 3D Previs & Dual-Backend Story-to-Video CLI (Volcengine Seedance + Colab MiniMax-H3).")
console = Console()


@app.callback()
def _main_callback() -> None:
    load_dotenv_if_present()


def _default_stories_root() -> Path:
    return Path.cwd() / "stories"


@app.command()
def init(
    story_id: str = typer.Argument(..., help="Story identifier (used as directory name under stories/)."),
    title: Optional[str] = typer.Option(None, "--title", "-t", help="Human-readable story title."),
    aspect: str = typer.Option("16:9", "--aspect", help="Aspect preset: 16:9, 9:16, 1:1, 4:3, 3:4."),
    backend: Literal["colab_h3", "volcengine"] = typer.Option("colab_h3", "--backend", help="Default video backend: colab_h3 or volcengine."),
    volc_model: str = typer.Option("seedance-2.5", "--volc-model", help="Default Volcengine video model alias, Model ID, or ep-... Endpoint ID."),
    ip: Optional[str] = typer.Option(None, "--ip", help="Optional IP pack ID from library/catalog.json to copy into the new story."),
    stories_dir: Optional[Path] = typer.Option(None, "--stories-dir", help="Root stories directory."),
) -> None:
    """Initialize a new story project directory with template storyboard.json."""
    root = stories_dir or _default_stories_root()
    story_dir = init_story_project(
        root,
        story_id,
        title=title,
        aspect=aspect,
        backend=backend,
        volc_model=volc_model,
        ip_id=ip,
    )
    console.print(f"[green]Initialized story project:[/green] {story_dir}")


@app.command()
def models() -> None:
    """List supported Volcengine Ark (Seedance / Seedream) models and Colab GPU MiniMax-H3 modes."""
    v_table = Table(title="Volcengine Ark Video Models (--backend volcengine --volc-model ...)")
    v_table.add_column("Alias", style="cyan", no_wrap=True)
    v_table.add_column("Model ID", style="green")
    v_table.add_column("Audio", justify="center")
    v_table.add_column("Multi-Ref", justify="center")
    v_table.add_column("Description")
    for alias, meta in VOLC_VIDEO_PRESETS.items():
        v_table.add_row(
            alias,
            meta["model_id"],
            "Yes" if meta["supports_audio"] else "No",
            "Yes" if meta["supports_ref"] else "No",
            meta["desc"],
        )
    v_table.add_row("<custom>", "<Model ID or ep-...>", "Auto", "Auto", "支持直接传入任意火山方舟 Model ID 或推理接入点 ep-xxxx")
    console.print(v_table)

    i_table = Table(title="Volcengine Ark Keyframe Image Models (h3studio generate-keyframe --provider volcengine)")
    i_table.add_column("Alias", style="cyan", no_wrap=True)
    i_table.add_column("Model ID", style="green")
    i_table.add_column("Description")
    for alias, meta in VOLC_IMAGE_PRESETS.items():
        i_table.add_row(alias, meta["model_id"], meta["desc"])
    console.print(i_table)

    b_table = Table(title="Bella Image Models (cineforge bella-image / cineforge generate-keyframe --provider bella)")
    b_table.add_column("Model", style="cyan", no_wrap=True)
    b_table.add_column("Default Size", justify="center")
    b_table.add_column("Description")
    for model_name, meta in BELLA_IMAGE_MODELS.items():
        b_table.add_row(model_name, meta["default_size"], meta["desc"])
    console.print(b_table)

    console.print(
        "\n[bold]Colab GPU Backends:[/bold]\n"
        "  • [cyan]MiniMax-H3[/cyan] (--backend colab_h3): t2va / fl2va / ref2va + Blender Depth ControlNet on G4/A100/H100.\n"
        "  • [cyan]Wan2.2-Animate-14B / Animate-2-14B[/cyan] (`cineforge char-swap --engine animate1|animate2`): standalone video character replacement & end-to-end motion transfer on G4/A100/H100."
    )


@app.command("volc-status")
def volc_status() -> None:
    """Check ARK_API_KEY configuration and Volcengine Ark API reachability."""
    info = check_volc_status()
    if info["authenticated"]:
        tos_msg = "configured" if info["tos_configured"] else "not configured (local previs videos fall back to 3-keyframe reference_image)"
        console.print(
            f"[green]Volcengine Ark ready.[/green] base_url={info['base_url']} | TOS={tos_msg}"
        )
        return
    console.print(
        f"[yellow]Volcengine Ark NOT ready ({info['reason']}).[/yellow]\n"
        "Set ARK_API_KEY=... in `.env` (see `.env.example`) or export ARK_API_KEY in your shell."
    )
    raise typer.Exit(code=2)


@app.command("bella-status")
def bella_status() -> None:
    """Check BELLA_API_KEY configuration and Bella /models reachability."""
    info = check_bella_status()
    if info["authenticated"]:
        models_str = ", ".join(info["models"])
        console.print(
            f"[green]Bella Image API ready.[/green] base_url={info['base_url']} | models={models_str}"
        )
        return
    console.print(
        f"[yellow]Bella Image API NOT ready ({info['reason']}).[/yellow]\n"
        "Set BELLA_API_KEY=... in `.env` (see `.env.example`) or export BELLA_API_KEY in your shell."
    )
    raise typer.Exit(code=2)


@app.command()
def validate(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    allow_unbuilt_previs: bool = typer.Option(
        False,
        "--allow-unbuilt-previs",
        help="Warn instead of failing if previs/*.mp4 files have not been rendered from blender_script yet.",
    ),
    backend: Optional[Literal["colab_h3", "volcengine"]] = typer.Option(
        None, "--backend", help="Validate as if rendering with this backend."
    ),
) -> None:
    """Validate storyboard schema, resolutions, frame counts, and local asset files."""
    sb, story_dir = load_storyboard(storyboard)
    errors, warnings = sb.validate_assets(
        story_dir,
        allow_unbuilt_previs=allow_unbuilt_previs,
        backend_override=backend,
    )
    for w in warnings:
        console.print(f"[yellow]WARN:[/yellow] {w}")
    if errors:
        for e in errors:
            console.print(f"[red]ERROR:[/red] {e}")
        raise typer.Exit(code=1)
    w, h = sb.resolved_dimensions()
    console.print(
        f"[green]OK:[/green] '{sb.title}' ({len(sb.shots)} shots, {w}x{h} @ {sb.fps}fps) validated cleanly."
    )


@app.command()
def summary(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    backend: Optional[Literal["colab_h3", "volcengine"]] = typer.Option(None, "--backend", help="Preview effective backend."),
    volc_model: Optional[str] = typer.Option(None, "--volc-model", help="Preview Volcengine model override."),
) -> None:
    """Display the storyboard shot table, backend mapping, and asset wiring."""
    sb, story_dir = load_storyboard(storyboard)
    print_storyboard_summary(
        sb,
        story_dir,
        backend_override=backend,
        volc_model_override=volc_model,
    )


@app.command("auth-status")
def auth_status() -> None:
    """Check Colab CLI authentication without triggering an interactive browser OAuth flow."""
    info = check_auth_nonblocking()
    if info["authenticated"]:
        console.print("[green]Colab CLI authenticated.[/green]")
        if info["sessions_raw"]:
            console.print(info["sessions_raw"])
        return
    console.print(
        f"[yellow]Colab CLI is NOT authenticated ({info['reason']}).[/yellow]\n"
        "Run `uv run cineforge login` once in an interactive terminal to authorize Google Colab."
    )
    raise typer.Exit(code=2)


@app.command()
def login() -> None:
    """Launch interactive browser OAuth login for Colab CLI (run once in your terminal)."""
    code = login_interactive()
    if code != 0:
        raise typer.Exit(code=code)
    console.print("[green]Colab login completed.[/green]")


@app.command()
def status() -> None:
    """List active Colab GPU/CPU sessions on your account."""
    try:
        raw = list_sessions_raw()
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    console.print(raw or "No active Colab sessions.")


@app.command()
def stop(
    session: Optional[str] = typer.Option(None, "--session", "-s", help="Session name to stop."),
    all_sessions: bool = typer.Option(False, "--all", help="Stop all active Colab sessions."),
) -> None:
    """Stop one or all active Colab sessions to prevent idle Compute Unit burn."""
    try:
        if all_sessions:
            out = stop_all_sessions()
            console.print(out or "[green]Stopped all active Colab sessions.[/green]")
            return
        target = session or "h3-studio"
        stop_session(target)
        console.print(f"[green]Stopped session '{target}'.[/green]")
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)


@app.command("blender-check")
def blender_check() -> None:
    """Verify local headless Blender installation and print version."""
    ver = check_blender_version()
    console.print(f"[green]Detected:[/green] {ver}")


@app.command()
def previs(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    shots: Optional[str] = typer.Option(None, "--shots", help="Comma-separated shot IDs to render previs for."),
    scale: float = typer.Option(0.5, "--scale", help="Render resolution scale relative to storyboard canvas."),
    samples: int = typer.Option(8, "--samples", help="EEVEE TAA render samples for previs."),
) -> None:
    """Render local headless Blender 3D previs videos (shaded + depth + contact sheet)."""
    shot_filter = {s.strip() for s in shots.split(",") if s.strip()} if shots else None
    results = build_story_previs(storyboard, shot_filter=shot_filter, render_scale=scale, samples=samples, force=True)
    if not results:
        console.print("[yellow]No shots with 'blender_script' matched.[/yellow]")
        return
    for item in results:
        console.print(
            f"[green]Previs ready [{item['shot_id']}]:[/green] shaded={item.get('shaded_mp4')} | depth={item.get('depth_mp4')} | contact={item.get('contact_png')}"
        )


@app.command("extract-frame")
def extract_frame_cmd(
    video: Path = typer.Argument(..., help="Input video file path."),
    out: Path = typer.Option(..., "--out", "-o", help="Output PNG path."),
    position: Literal["first", "last"] = typer.Option("last", "--position", help="Frame position: first or last."),
) -> None:
    """Extract the first or last frame of an MP4 clip as a PNG."""
    result = extract_frame(video, out, position=position)
    console.print(f"[green]Saved {position} frame:[/green] {result}")


@app.command("bella-image")
def bella_image_cmd(
    prompt: str = typer.Option(..., "--prompt", "-p", help="Image generation or edit prompt."),
    out: Path = typer.Option(..., "--out", "-o", help="Output image path (or directory when --n > 1)."),
    ref: list[str] = typer.Option([], "--ref", help="Optional reference image path(s) or http(s):// URL(s)."),
    model: Literal["doubao-seedream-5.5-edits", "gpt-image-2-edits"] = typer.Option(
        DEFAULT_BELLA_IMAGE_MODEL,
        "--model",
        "-m",
        help="Bella image model: doubao-seedream-5.5-edits or gpt-image-2-edits.",
    ),
    size: Optional[str] = typer.Option(None, "--size", help="Optional image size (defaults per model)."),
    n: int = typer.Option(1, "--n", min=1, help="Number of images to generate."),
) -> None:
    """Generate or edit image(s) via Bella Image API."""
    try:
        if n == 1 and not out.is_dir():
            result = generate_bella_image(
                prompt,
                out,
                ref_images=ref or None,
                model=model,
                size=size,
            )
            console.print(f"[green]Generated Bella image:[/green] {result}")
            return
        if out.is_dir() or not out.suffix:
            out_dir, prefix = out, "bella"
        else:
            out_dir, prefix = out.parent, out.stem
        results = generate_bella_images(
            prompt,
            out_dir,
            ref_images=ref or None,
            model=model,
            size=size,
            n=n,
            prefix=prefix,
        )
        for path in results:
            console.print(f"[green]Generated Bella image:[/green] {path}")
    except BellaConfigError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)


@app.command("generate-keyframe")
def generate_keyframe_cmd(
    prompt: str = typer.Option(..., "--prompt", "-p", help="Image generation prompt."),
    out: Path = typer.Option(..., "--out", "-o", help="Output PNG path."),
    ref: list[Path] = typer.Option([], "--ref", help="Optional reference image path(s)."),
    provider: Literal["auto", "volcengine", "bella"] = typer.Option(
        "volcengine",
        "--provider",
        help="Image API provider: volcengine, bella, or auto.",
    ),
    model: Optional[str] = typer.Option(None, "--model", help="Model alias or ID (e.g. seedream-5.5, doubao-seedream-5.5-edits, gpt-image-2-edits)."),
    size: Optional[str] = typer.Option(None, "--size", help="Optional image size (Volcengine defaults to 2K; Bella defaults per model)."),
) -> None:
    """Generate a keyframe image using Volcengine Ark Seedream or Bella Image API."""
    try:
        result = generate_keyframe(
            prompt,
            out,
            ref_images=ref or None,
            provider=provider,
            model=model,
            size=size,
        )
    except BellaConfigError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    console.print(f"[green]Generated keyframe:[/green] {result}")


@app.command()
def render(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Compile backend payloads locally without calling Colab or Volcengine."),
    backend: Optional[Literal["colab_h3", "volcengine"]] = typer.Option(None, "--backend", help="Override backend for all shots: colab_h3 or volcengine."),
    volc_model: Optional[str] = typer.Option(None, "--volc-model", help="Volcengine video model alias, Model ID, or ep-... Endpoint ID."),
    volc_resolution: Optional[Literal["480p", "720p", "1080p"]] = typer.Option(None, "--volc-resolution", help="Volcengine output resolution: 480p, 720p, or 1080p."),
    turbo: Optional[bool] = typer.Option(None, "--turbo/--no-turbo", help="Override Colab MiniMax-H3 Turbo LoRA setting."),
    quant: Optional[Literal["auto", "int8", "fp8", "bf16"]] = typer.Option(
        None,
        "--quant",
        help="Colab MiniMax-H3 quantization override: auto (VRAM-aware: >=64GB bf16, >=32GB fp8), bf16, fp8, or int8.",
    ),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU: G4, A100, H100, L4, T4."),
    high_mem: bool = typer.Option(True, "--high-mem/--standard-mem", help="Request high-RAM Colab machine shape."),
    shots: Optional[str] = typer.Option(None, "--shots", help="Comma-separated shot IDs to render (e.g. shot_01,shot_03)."),
    skip_existing: bool = typer.Option(False, "--skip-existing/--no-skip-existing", help="Skip shots whose renders/<shot_id>.mp4 already exist locally."),
    auto_stop: bool = typer.Option(True, "--auto-stop/--keep-alive", help="Automatically stop Colab GPU after render."),
    session: str = typer.Option("h3-studio", "--session", "-s", help="Colab session name."),
) -> None:
    """Render storyboard shots (Volcengine Ark API and/or Colab GPU) and stitch the final video locally."""
    shot_filter = {s.strip() for s in shots.split(",") if s.strip()} if shots else None
    if dry_run:
        build_dir = dry_run_storyboard(
            storyboard,
            shot_filter=shot_filter,
            quant_override=quant,
            turbo_override=turbo,
            backend_override=backend,
            volc_model_override=volc_model,
            volc_resolution_override=volc_resolution,
        )
        console.print(f"[green]Dry-run build generated:[/green] {build_dir}")
        return

    try:
        final_mp4 = render_storyboard(
            storyboard,
            shot_filter=shot_filter,
            skip_existing=skip_existing,
            gpu=gpu,
            high_mem=high_mem,
            quant_override=quant,
            turbo_override=turbo,
            auto_stop=auto_stop,
            session_name=session,
            backend_override=backend,
            volc_model_override=volc_model,
            volc_resolution_override=volc_resolution,
        )
        console.print(f"[bold green]Render complete:[/bold green] {final_mp4}")
    except (ColabAuthRequiredError, VolcAuthRequiredError) as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)


@app.command()
def stitch(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    out: Optional[Path] = typer.Option(None, "--out", "-o", help="Output MP4 path."),
) -> None:
    """Stitch already-rendered shot MP4s in stories/<story_id>/renders/ into final MP4."""
    sb, story_dir = load_storyboard(storyboard)
    renders_dir = story_dir / "renders"
    shot_mp4s = [renders_dir / f"{s.id}.mp4" for s in sb.shots if (renders_dir / f"{s.id}.mp4").is_file()]
    if not shot_mp4s:
        console.print(f"[red]No rendered shot MP4s found in {renders_dir}[/red]")
        raise typer.Exit(code=1)
    w, h = sb.resolved_dimensions()
    target = out or (story_dir / "final" / f"{sb.story_id}_final.mp4")
    stitch_videos(shot_mp4s, target, width=w, height=h, fps=sb.fps)
    console.print(f"[bold green]Stitched final video:[/bold green] {target}")


@app.command()
def inspect(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    shots: Optional[str] = typer.Option(None, "--shots", help="Comma-separated shot IDs to inspect."),
    samples: int = typer.Option(6, "--samples", min=2, max=12, help="Frames sampled per shot contact sheet."),
    backend: Optional[Literal["colab_h3", "volcengine"]] = typer.Option(None, "--backend", help="Effective backend override for expectation checks."),
    volc_model: Optional[str] = typer.Option(None, "--volc-model", help="Effective Volcengine model override for expectation checks."),
    strict: bool = typer.Option(False, "--strict", help="Exit with code 1 if any shot or seam raises an auto flag."),
) -> None:
    """Generate SHA-256 bound shot contact sheets, transition seam sheets, and anomaly flags."""
    shot_filter = {s.strip() for s in shots.split(",") if s.strip()} if shots else None
    report = inspect_storyboard_renders(
        storyboard,
        shot_filter=shot_filter,
        backend_override=backend,
        volc_model_override=volc_model,
        sample_count=samples,
    )

    s_table = Table(title=f"Visual QC Shots: {report['title']} ({report['story_id']})")
    s_table.add_column("Shot ID", style="cyan", no_wrap=True)
    s_table.add_column("SHA-256", no_wrap=True)
    s_table.add_column("Dur / Audio", justify="right")
    s_table.add_column("Motion MAE", justify="right")
    s_table.add_column("Flags")
    s_table.add_column("Contact Sheet")

    for item in report["shots"]:
        if not item.get("rendered"):
            s_table.add_row(
                item["shot_id"],
                "-",
                "-",
                "-",
                ", ".join(item.get("auto_flags", [])),
                "(missing)",
            )
            continue
        probe = item["probe"]
        dur_str = f"{probe['duration']:.2f}s / {'aud' if probe['has_audio'] else 'NO_AUD'}"
        flags_str = ", ".join(item.get("auto_flags", [])) or "OK"
        s_table.add_row(
            item["shot_id"],
            item["sha256"][:12],
            dur_str,
            f"{item['avg_motion_mae']:.2f}",
            flags_str,
            item["contact_sheet"],
        )
    console.print(s_table)

    if report["seams"]:
        seam_table = Table(title="Transition Seam Checks")
        seam_table.add_column("Transition", style="magenta", no_wrap=True)
        seam_table.add_column("Chained", justify="center")
        seam_table.add_column("Delta Y / MAE", justify="right")
        seam_table.add_column("Flags")
        seam_table.add_column("Seam Sheet")
        for seam in report["seams"]:
            flags_str = ", ".join(seam.get("auto_flags", [])) or "OK"
            seam_table.add_row(
                f"{seam['prev_shot_id']} -> {seam['next_shot_id']}",
                "Yes" if seam["chain_from_previous"] else "No",
                f"{seam['luma_delta']:.1f} / {seam['boundary_mae']:.1f}",
                flags_str,
                seam["seam_sheet"],
            )
        console.print(seam_table)

    console.print(
        f"Review report: [bold]{report['report_path']}[/bold] | Flagged items: [bold]{report['flagged_count']}[/bold]"
    )
    if strict and report["flagged_count"] > 0:
        raise typer.Exit(code=1)


@app.command("voice-list")
def voice_list() -> None:
    """List local offline audio models under models/ and registered VoiceProfiles under library/voices/."""
    m_table = Table(title="Local Offline Audio Models (models/)")
    m_table.add_column("Key", style="cyan", no_wrap=True)
    m_table.add_column("Status", justify="center")
    m_table.add_column("Description")
    m_table.add_column("Path")
    for key, info in local_audio_model_status().items():
        badge = "[green]READY[/green]" if info["available"] else "[yellow]MISSING[/yellow]"
        m_table.add_row(key, badge, info["description"], info["path"])
    console.print(m_table)

    profiles = list_voice_profiles()
    v_table = Table(title="Registered Voice Profiles (library/voices/)")
    v_table.add_column("Voice ID", style="cyan", no_wrap=True)
    v_table.add_column("Name")
    v_table.add_column("Default Emotion")
    v_table.add_column("Emotions")
    v_table.add_column("Path")
    for prof, pdir in profiles:
        v_table.add_row(
            prof.voice_id,
            prof.name,
            prof.default_emotion,
            ", ".join(sorted(prof.samples.keys())),
            str(pdir),
        )
    if profiles:
        console.print(v_table)
    else:
        console.print("[dim]No voice profiles registered yet. Use `cineforge voice-register` to add one.[/dim]")


@app.command("voice-register")
def voice_register(
    voice_id: str = typer.Argument(..., help="Voice profile ID (alphanumeric, -, _)."),
    audio: Path = typer.Option(..., "--audio", "-a", help="Reference audio clip (wav/mp3/m4a/mp4)."),
    name: str = typer.Option(..., "--name", "-n", help="Human-readable voice name."),
    emotion: str = typer.Option("default", "--emotion", "-e", help="Emotion/style slot name."),
    ref_text: str = typer.Option("", "--ref-text", help="Exact transcript of the reference audio."),
    language: str = typer.Option("zh", "--language", "-l", help="Primary language code."),
    notes: str = typer.Option("", "--notes", help="Optional notes for this emotion sample."),
    description: str = typer.Option("", "--description", help="Optional voice profile description."),
) -> None:
    """Register or update an emotion reference sample inside library/voices/<voice_id>/."""
    manifest = register_voice_profile(
        voice_id,
        name=name,
        audio_path=audio,
        emotion=emotion,
        ref_text=ref_text,
        language=language,
        notes=notes,
        description=description,
    )
    console.print(f"[green]Registered voice sample '{voice_id}/{emotion}':[/green] {manifest}")


@app.command("voice-clone")
def voice_clone_cmd(
    text: str = typer.Option(..., "--text", "-t", help="Target dialogue line to synthesize."),
    out: Path = typer.Option(..., "--out", "-o", help="Output WAV path."),
    ref: Optional[Path] = typer.Option(None, "--ref", help="Direct reference audio file."),
    voice: Optional[str] = typer.Option(None, "--voice", help="Registered voice profile ID."),
    emotion: Optional[str] = typer.Option(None, "--emotion", help="Emotion slot within voice profile."),
    ref_text: str = typer.Option("", "--ref-text", help="Transcript of reference audio (overrides profile)."),
    language: str = typer.Option("zh", "--language", "-l", help="Target language code."),
    speed: float = typer.Option(1.0, "--speed", help="Speech speed factor."),
    seed: Optional[int] = typer.Option(None, "--seed", help="Optional random seed."),
) -> None:
    """Synthesize speech preserving reference timbre, cadence, and tone using local Qwen3-TTS."""
    res = clone_voice_line(
        text=text,
        output_wav=out,
        ref_audio=ref,
        ref_text=ref_text,
        voice_id=voice,
        emotion=emotion,
        language=language,
        speed=speed,
        seed=seed,
    )
    console.print(
        f"[green]Generated voice clone:[/green] {res['output_wav']} ({res['duration_sec']:.2f}s)"
    )


@app.command("dub")
def dub_cmd(
    video: Path = typer.Option(..., "--video", "-v", help="Source video MP4."),
    out: Path = typer.Option(..., "--out", "-o", help="Output dubbed MP4."),
    audio: Optional[Path] = typer.Option(None, "--audio", "-a", help="Pre-generated dub WAV/audio path."),
    text: Optional[str] = typer.Option(None, "--text", "-t", help="Line to synthesize via Qwen3-TTS."),
    ref: Optional[Path] = typer.Option(None, "--ref", help="Reference audio path for synthesis."),
    voice: Optional[str] = typer.Option(None, "--voice", help="Registered voice profile ID."),
    emotion: Optional[str] = typer.Option(None, "--emotion", help="Emotion slot within voice profile."),
    ref_text: str = typer.Option("", "--ref-text", help="Transcript of reference audio."),
    keep_bg: bool = typer.Option(False, "--keep-bg", help="Separate and preserve original SFX/BGM stem."),
    offset: float = typer.Option(0.0, "--offset", help="Start offset in seconds for dubbed track."),
) -> None:
    """Replace or overdub a video's audio track losslessly (optional SFX/BGM preservation)."""
    res = dub_video_clip(
        video_path=video,
        output_mp4=out,
        audio_wav=audio,
        text=text,
        ref_audio=ref,
        ref_text=ref_text,
        voice_id=voice,
        emotion=emotion,
        keep_bg=keep_bg,
        offset_sec=offset,
    )
    console.print(f"[green]Dubbed video saved:[/green] {res['output_mp4']}")


@app.command("inspect-speakers")
def inspect_speakers_cmd(
    media: Path = typer.Argument(..., help="Input video or audio file."),
    out_dir: Path = typer.Option(..., "--out-dir", "-o", help="Directory for speakers.json and audition WAVs."),
    num_speakers: Optional[int] = typer.Option(None, "--num-speakers", help="Optional expected speaker count."),
    no_separate: bool = typer.Option(False, "--no-separate", help="Skip Demucs vocal separation (dry speech input)."),
) -> None:
    """Separate vocals, cluster speakers, and export audition WAV previews."""
    report = inspect_video_speakers(
        media,
        out_dir,
        separate_vocals=not no_separate,
        num_speakers=num_speakers,
    )
    table = Table(title=f"Discovered Speakers: {media.name} ({report.duration_sec:.2f}s)")
    table.add_column("Speaker", style="cyan", no_wrap=True)
    table.add_column("Segments", justify="right")
    table.add_column("Total (s)", justify="right")
    table.add_column("Preview WAV")
    for spk in report.speakers:
        table.add_row(spk.speaker_id, str(spk.segment_count), f"{spk.total_sec:.2f}", spk.preview_wav or "-")
    console.print(table)

    console.print(f"Report saved: [bold]{out_dir / 'speakers.json'}[/bold]")


@app.command("voice-swap")
def voice_swap_cmd(
    video: Path = typer.Option(..., "--video", "-v", help="Source video MP4."),
    target_voice: Path = typer.Option(..., "--target-voice", help="Target speaker reference audio/video."),
    out: Path = typer.Option(..., "--out", "-o", help="Output swapped video MP4."),
    speaker: str = typer.Option("all", "--speaker", help="Speaker ID from inspect-speakers, or 'all'."),
    match_source: Optional[Path] = typer.Option(None, "--match-source", help="Sample audio of the speaker to replace."),
    segments: Optional[str] = typer.Option(None, "--segments", help="Explicit time ranges, e.g. '0.5-3.2, 5.8-8.4'."),
    speakers_json: Optional[Path] = typer.Option(None, "--speakers-json", help="Reuse cached speakers.json."),
    pitch_shift: str = typer.Option("auto", "--pitch-shift", help="'auto' or integer semitones."),
    steps: int = typer.Option(25, "--steps", help="Diffusion steps for Seed-VC."),
    work_dir: Optional[Path] = typer.Option(None, "--work-dir", help="Keep intermediate stems and previews here."),
    no_separate: bool = typer.Option(False, "--no-separate", help="Skip Demucs vocal/SFX separation."),
) -> None:
    """Replace one speaker's (or all speakers') voice in a video preserving timing, emotion, lip-sync, and SFX."""
    parsed_pitch: str | int = pitch_shift if pitch_shift == "auto" else int(pitch_shift)
    report = swap_video_voice(
        video,
        target_voice,
        out,
        speaker=speaker,
        match_source=match_source,
        segments_spec=segments,
        speakers_json=speakers_json,
        separate_vocals=not no_separate,
        pitch_shift=parsed_pitch,
        steps=steps,
        work_dir=work_dir,
    )
    console.print(
        f"[green]Voice swap complete:[/green] {report.output_video} "
        f"(speaker={report.selected_speaker}, segments={len(report.replaced_segments)})"
    )


@app.command("subtitle")
def subtitle_cmd(
    target: Path = typer.Argument(..., help="Video/audio file or storyboard.json."),
    out_srt: Path = typer.Option(..., "--out-srt", "-o", help="Output .srt file path."),
    out_json: Optional[Path] = typer.Option(None, "--out-json", help="Optional cues.json export path."),
    burn: Optional[Path] = typer.Option(None, "--burn", help="Optional MP4 output path with burned-in subtitles."),
    language: Optional[str] = typer.Option("zh", "--language", "-l", help="Language code for Whisper ASR."),
    model_size: str = typer.Option("medium", "--model-size", help="faster-whisper model size."),
) -> None:
    """Generate timed .srt / cues.json subtitles for a video or storyboard (with optional PNG burn-in)."""
    if target.suffix.lower() == ".json":
        cues = generate_subtitles_for_storyboard(
            target,
            output_srt=out_srt,
            output_json=out_json,
            language=language,
            model_size=model_size,
        )
    else:
        cues = generate_subtitles_for_video(
            target,
            output_srt=out_srt,
            output_json=out_json,
            burn_output_mp4=burn,
            language=language,
            model_size=model_size,
        )
    console.print(f"[green]Generated {len(cues)} subtitle cue(s):[/green] {out_srt}")


@app.command("sync-audio-durations")
def sync_audio_durations_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    pad_sec: float = typer.Option(0.4, "--pad-sec", help="Tail breathing room after dialogue ends."),
    write: bool = typer.Option(False, "--write", help="Write recommended durations back into storyboard.json."),
) -> None:
    """Align shot durations with local dialogue_audio lengths on MiniMax-H3's 17k+5 frame grid."""
    changes = sync_audio_durations(storyboard, pad_sec=pad_sec, write=write)
    if not changes:
        console.print("[yellow]No shots with dialogue_audio found.[/yellow]")
        return
    table = Table(title="Audio-First Shot Duration Alignment")
    table.add_column("Shot ID", style="cyan", no_wrap=True)
    table.add_column("Audio (s)", justify="right")
    table.add_column("Current (s)", justify="right")
    table.add_column("Aligned (s)", justify="right")
    table.add_column("Frames", justify="right")
    table.add_column("Updated", justify="center")
    for ch in changes:
        table.add_row(
            ch["shot_id"],
            f"{ch['audio_duration_sec']:.2f}",
            f"{ch['current_duration_sec']:.2f}",
            f"{ch['recommended_duration_sec']:.2f}",
            str(ch["frames"]),
            "Yes" if ch["updated"] else "No",
        )
    console.print(table)


@app.command("lint")
def lint_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    backend: Optional[Literal["colab_h3", "volcengine"]] = typer.Option(
        None, "--backend", help="Lint as if rendering with this backend."
    ),
    strict: bool = typer.Option(False, "--strict", help="Exit with code 1 if any warning or error is found."),
    json_out: Optional[Path] = typer.Option(None, "--json-out", help="Optional path to save full JSON lint report."),
) -> None:
    """Run static anti-artifact lint checks over a storyboard before rendering."""
    report = lint_storyboard(storyboard, backend_override=backend)
    if json_out is not None:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(
            json.dumps(report.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    if not report.findings:
        console.print(f"[green]Lint OK:[/green] '{report.title}' — 0 findings.")
        return

    table = Table(title=f"Storyboard Lint: {report.title} ({report.story_id})")
    table.add_column("Severity", no_wrap=True)
    table.add_column("Rule", style="cyan", no_wrap=True)
    table.add_column("Shot", no_wrap=True)
    table.add_column("Message")
    table.add_column("Suggestion")
    sev_style = {"error": "red", "warning": "yellow", "info": "dim"}
    for f in report.findings:
        style = sev_style[f.severity]
        table.add_row(f"[{style}]{f.severity.upper()}[/{style}]", f.rule_id, f.shot_id or "-", f.message, f.suggestion)
    console.print(table)
    console.print(
        f"Summary: [red]{report.error_count} error(s)[/red], "
        f"[yellow]{report.warning_count} warning(s)[/yellow], "
        f"[dim]{report.info_count} info[/dim]"
    )
    if report.error_count > 0 or (strict and report.warning_count > 0):
        raise typer.Exit(code=1)


@app.command("takes")
def takes_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    shot: Optional[str] = typer.Option(None, "--shot", help="Filter to a single shot ID."),
    compare: bool = typer.Option(False, "--compare", help="Generate row-per-take comparison PNGs under review/."),
) -> None:
    """List archived render takes for a storyboard and optionally generate comparison sheets."""
    sb, story_dir = load_storyboard(storyboard)
    states = list_shot_takes(story_dir, sb.story_id, shot_id=shot)
    if not states:
        console.print("[dim]No archived takes found yet.[/dim]")
        return

    table = Table(title=f"Archived Takes: {sb.title} ({sb.story_id})")
    table.add_column("Shot ID", style="cyan", no_wrap=True)
    table.add_column("Take ID", no_wrap=True)
    table.add_column("Active", justify="center")
    table.add_column("SHA-256", no_wrap=True)
    table.add_column("Dur (s)", justify="right")
    table.add_column("Backend / Model")
    table.add_column("Note")
    for sid, st in states.items():
        for rec in st.takes:
            active_badge = "[green]YES[/green]" if rec.take_id == st.active_take else ""
            table.add_row(
                sid,
                rec.take_id,
                active_badge,
                rec.sha256[:10],
                f"{rec.duration_sec:.2f}",
                f"{rec.backend} {rec.model}".strip() or "-",
                rec.note or "-",
            )
    console.print(table)

    if compare:
        for sid, st in states.items():
            if not st.takes:
                continue
            out_png = story_dir / "review" / f"{sid}_takes_compare.png"
            build_takes_compare_sheet(story_dir, sb.story_id, sid, out_png)
            console.print(f"[green]Compare sheet:[/green] {out_png}")


@app.command("pick")
def pick_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    shot_id: str = typer.Argument(..., help="Target shot ID."),
    take_id: str = typer.Argument(..., help="Take ID to activate (e.g. take_001)."),
    stitch_after: bool = typer.Option(False, "--stitch", help="Re-stitch final MP4 after switching take."),
) -> None:
    """Switch a shot's active render (renders/<shot_id>.mp4) to an archived take."""
    sb, story_dir = load_storyboard(storyboard)
    active_mp4 = pick_shot_take(story_dir, sb.story_id, shot_id, take_id)
    console.print(f"[green]Activated {shot_id} -> {take_id}:[/green] {active_mp4}")
    if stitch_after:
        renders_dir = story_dir / "renders"
        shot_mp4s = [renders_dir / f"{s.id}.mp4" for s in sb.shots if (renders_dir / f"{s.id}.mp4").is_file()]
        w, h = sb.resolved_dimensions()
        final_mp4 = story_dir / "final" / f"{sb.story_id}_final.mp4"
        stitch_videos(shot_mp4s, final_mp4, width=w, height=h, fps=sb.fps)
        console.print(f"[bold green]Re-stitched final video:[/bold green] {final_mp4}")


@app.command("library-list")
def library_list_cmd() -> None:
    """List reusable IP asset packs registered in library/catalog.json."""
    catalog = load_library_catalog()
    if not catalog.ips:
        console.print("[dim]No IP packs registered yet. Use `cineforge library-register` to add one.[/dim]")
        return
    table = Table(title="Cross-Story IP Library (library/catalog.json)")
    table.add_column("IP ID", style="cyan", no_wrap=True)
    table.add_column("Name")
    table.add_column("Characters")
    table.add_column("Locations")
    table.add_column("Voice")
    table.add_column("Outro")
    for pack in catalog.ips.values():
        table.add_row(
            pack.ip_id,
            pack.name,
            ", ".join(c.id for c in pack.characters) or "-",
            ", ".join(loc.id for loc in pack.locations) or "-",
            pack.voice_id or "-",
            Path(pack.outro_video).name if pack.outro_video else "-",
        )
    console.print(table)


@app.command("library-register")
def library_register_cmd(
    ip_id: str = typer.Argument(..., help="IP pack identifier."),
    kind: Literal["character", "location", "outro", "asset"] = typer.Option(..., "--kind", "-k", help="Asset kind."),
    item_id: str = typer.Option(..., "--id", help="Character/location/item ID."),
    name: str = typer.Option(..., "--name", "-n", help="Display name."),
    file: list[Path] = typer.Option(..., "--file", "-f", help="Asset file path(s) to copy into library."),
    ip_name: Optional[str] = typer.Option(None, "--ip-name", help="Display name for the IP pack."),
    description: str = typer.Option("", "--description", help="Optional IP description."),
    identity_anchor: str = typer.Option("", "--identity-anchor", help="Character identity anchor text."),
    wardrobe_lock: Optional[str] = typer.Option(None, "--wardrobe-lock", help="Character wardrobe lock text."),
    spatial_layout: str = typer.Option("", "--spatial-layout", help="Location spatial layout text."),
    lighting_lock: Optional[str] = typer.Option(None, "--lighting-lock", help="Location lighting lock text."),
    phrase: list[str] = typer.Option([], "--phrase", help="must_match_phrases entry (repeatable)."),
    voice_id: Optional[str] = typer.Option(None, "--voice-id", help="Linked voice profile ID."),
) -> None:
    """Register reusable character, location, outro, or asset files into library/ips/<ip_id>/."""
    cat_path = register_ip_asset(
        ip_id,
        kind=kind,
        item_id=item_id,
        name=name,
        files=file,
        ip_name=ip_name,
        description=description,
        identity_anchor=identity_anchor,
        wardrobe_lock=wardrobe_lock,
        spatial_layout=spatial_layout,
        lighting_lock=lighting_lock,
        must_match_phrases=phrase or None,
        voice_id=voice_id,
    )
    console.print(f"[green]Registered {kind} '{item_id}' in IP '{ip_id}':[/green] {cat_path}")


@app.command("ingest")
def ingest_cmd(
    input_path: Path = typer.Argument(..., help="Image file or folder of images to normalize."),
    story: str = typer.Option(..., "--story", "-s", help="Story ID under stories/ or path to story directory."),
    category: Literal["characters", "scenes", "props", "keyframes"] = typer.Option("characters", "--category", "-c"),
    max_side: Optional[int] = typer.Option(None, "--max-side", help="Optional max width/height cap preserving aspect ratio."),
    raw: bool = typer.Option(False, "--raw", help="Copy files as-is without converting to RGB PNG."),
) -> None:
    """Normalize incoming image assets to EXIF-corrected RGB PNGs and update ingest_manifest.json."""
    candidate = Path(story)
    story_dir = candidate.resolve() if candidate.is_dir() else (_default_stories_root() / story).resolve()
    entries = ingest_assets(
        input_path,
        story_dir,
        category=category,
        normalize_rgb=not raw,
        max_side=max_side,
    )
    if not entries:
        console.print("[yellow]No supported image files found to ingest.[/yellow]")
        return
    table = Table(title=f"Ingested Assets -> {story_dir.name}/{category}")
    table.add_column("Output", style="cyan")
    table.add_column("Size", justify="right")
    table.add_column("SHA-256", no_wrap=True)
    table.add_column("Warnings")
    for e in entries:
        table.add_row(
            e["output"],
            f"{e['width']}x{e['height']}",
            e["sha256"][:10],
            "; ".join(e["warnings"]) or "OK",
        )
    console.print(table)


@app.command("post-init")
def post_init_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    out: Optional[Path] = typer.Option(None, "--out", "-o", help="Output edit_plan.json path."),
) -> None:
    """Scaffold a declarative edit_plan.json from storyboard.json."""
    target = out or (storyboard.resolve().parent / "edit_plan.json")
    result = build_edit_plan_template(storyboard, target)
    console.print(f"[green]Created edit plan template:[/green] {result}")


@app.command("post")
def post_cmd(
    edit_plan: Path = typer.Argument(..., help="Path to edit_plan.json."),
) -> None:
    """Execute declarative post-production (hook, trims, speed, epilogue, subtitles, BGM)."""
    result = execute_edit_plan(edit_plan)
    console.print(f"[bold green]Post-production complete ({result['duration_sec']:.2f}s):[/bold green] {result['master_mp4']}")
    if result.get("hook_mp4"):
        console.print(f"  Hook: {result['hook_mp4']}")
    if result.get("bgm_mp4"):
        console.print(f"  BGM Mix: {result['bgm_mp4']}")
    console.print(f"  SRT ({result['cue_count']} cues): {result['srt']}")


@app.command("estimate")
def estimate_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    gpu: str = typer.Option("G4", "--gpu", help="Target Colab GPU: T4, L4, G4, A100, H100."),
    backend: Optional[Literal["colab_h3", "volcengine"]] = typer.Option(None, "--backend"),
    volc_model: Optional[str] = typer.Option(None, "--volc-model"),
    volc_resolution: Optional[Literal["480p", "720p", "1080p"]] = typer.Option(None, "--volc-resolution"),
    turbo: Optional[bool] = typer.Option(None, "--turbo/--no-turbo"),
    quant: Optional[Literal["auto", "int8", "fp8", "bf16"]] = typer.Option(None, "--quant"),
    shots: Optional[str] = typer.Option(None, "--shots", help="Comma-separated shot IDs."),
    json_out: Optional[Path] = typer.Option(None, "--json-out", help="Optional JSON export path."),
) -> None:
    """Estimate render wall time, Colab CU, and Volcengine API cost."""
    sb, _story_dir = load_storyboard(storyboard)
    shot_filter = {s.strip() for s in shots.split(",") if s.strip()} if shots else None
    est = estimate_storyboard_cost(
        sb,
        shot_filter=shot_filter,
        gpu=gpu,
        quant_override=quant,
        turbo_override=turbo,
        backend_override=backend,
        volc_model_override=volc_model,
        volc_resolution_override=volc_resolution,
    )
    if json_out is not None:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(json.dumps(est, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    table = Table(title=f"Cost & Runtime Estimate: {sb.title} ({sb.story_id})")
    table.add_column("Shot ID", style="cyan", no_wrap=True)
    table.add_column("Backend")
    table.add_column("Detail")
    table.add_column("Est. Time / Bill", justify="right")
    table.add_column("Est. Cost", justify="right")
    for item in est["shots"]:
        if item["backend"] == "volcengine":
            table.add_row(
                item["shot_id"],
                "volcengine",
                f"{item['model']} ({item['resolution']})",
                f"{item['billable_sec']:.0f}s",
                f"¥{item['est_cny']:.2f}",
            )
        else:
            pen = f" x{item['ref_penalty']:.1f}" if item["ref_penalty"] > 1.0 else ""
            table.add_row(
                item["shot_id"],
                f"colab_h3 ({item['gpu']})",
                f"{item['frames']}f / {item['steps']}st / {item['quant']}{pen}",
                f"{item['est_sec'] / 60.0:.1f} min",
                f"{item['est_cu']:.2f} CU",
            )
    console.print(table)
    console.print(f"[bold]Total:[/bold] {format_estimate_line(est)}")


@app.command("relay")
def relay_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    shots: Optional[str] = typer.Option(None, "--shots", help="Comma-separated shot IDs to render."),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU."),
    high_mem: bool = typer.Option(True, "--high-mem/--standard-mem"),
    quant: Optional[Literal["auto", "int8", "fp8", "bf16"]] = typer.Option(None, "--quant"),
    turbo: Optional[bool] = typer.Option(None, "--turbo/--no-turbo"),
    session: str = typer.Option("h3-studio", "--session", "-s"),
    keep_alive: bool = typer.Option(False, "--keep-alive", help="Keep GPU warm after relay (protected by idle watchdog)."),
    idle_timeout: float = typer.Option(900.0, "--idle-timeout", help="Idle watchdog timeout in seconds when --keep-alive is set."),
    no_caffeinate: bool = typer.Option(False, "--no-caffeinate", help="Disable macOS caffeinate sleep prevention."),
    no_resume_inflight: bool = typer.Option(False, "--no-resume-inflight", help="Skip resuming .build/resume_active_*.py scripts."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Preview relay plan and cost estimate without allocating GPU."),
) -> None:
    """Run guarded warm-GPU relay rendering with caffeinate, cleanup trap, and idle watchdog."""
    shot_filter = {s.strip() for s in shots.split(",") if s.strip()} if shots else None
    result = run_warm_relay(
        storyboard,
        shot_filter=shot_filter,
        gpu=gpu,
        high_mem=high_mem,
        quant_override=quant,
        turbo_override=turbo,
        session_name=session,
        keep_alive=keep_alive,
        idle_timeout_sec=idle_timeout,
        use_caffeinate=not no_caffeinate,
        resume_inflight=not no_resume_inflight,
        dry_run=dry_run,
    )
    if dry_run:
        console.print(f"[green]Relay dry-run:[/green] session={result['session_name']} gpu={result['gpu']} keep_alive={result['keep_alive']} idle_timeout={result['idle_timeout_sec']}s")
        console.print(f"  In-flight resume scripts: {len(result['inflight_scripts'])}")
        console.print(f"  Estimate: {format_estimate_line(result['estimate'])}")
        return
    console.print(f"[bold green]Relay complete:[/bold green] {result['final_mp4']}")


@app.command("ui")
def ui_cmd(
    storyboard: Optional[Path] = typer.Argument(None, help="Optional default storyboard.json path."),
    stories_dir: Optional[Path] = typer.Option(
        None,
        "--stories-dir",
        help="Root stories directory (defaults to CINEFORGE_STORIES_DIR env or ./stories).",
    ),
    host: str = typer.Option("127.0.0.1", "--host", help="Bind host address."),
    port: int = typer.Option(8765, "--port", help="Bind TCP port."),
    no_open: bool = typer.Option(False, "--no-open", help="Do not automatically open the browser."),
) -> None:
    """Launch the pure-Python CineForge dashboard for Colab/render monitoring, workspace asset browsing, and shot review."""
    resolved_stories_dir = stories_dir
    if resolved_stories_dir is None:
        env_dir = os.environ.get("CINEFORGE_STORIES_DIR", "").strip()
        if env_dir:
            resolved_stories_dir = Path(env_dir)
        elif storyboard is None:
            resolved_stories_dir = _default_stories_root()
    serve_review_ui(
        storyboard,
        stories_root=resolved_stories_dir,
        host=host,
        port=port,
        open_browser=not no_open,
    )


@app.command("queue-douyin")
def queue_douyin_cmd(
    storyboard: Path = typer.Argument(..., help="Path to storyboard.json."),
    video: Optional[Path] = typer.Option(None, "--video", "-v", help="Explicit deliverable MP4 path."),
    title: Optional[str] = typer.Option(None, "--title", "-t", help="Douyin post title (<=20 chars)."),
    caption: str = typer.Option("", "--caption", help="Douyin post caption text."),
    tag: list[str] = typer.Option([], "--tag", help="Hashtag (repeatable)."),
    cover_title: Optional[str] = typer.Option(None, "--cover-title", help="Optional banner title drawn on auto cover."),
    no_ai_tag: bool = typer.Option(False, "--no-ai-tag", help="Disable AI-generated content declaration."),
    queue_dir: Optional[Path] = typer.Option(None, "--queue-dir", help="Override douyin_pipeline/queue directory."),
) -> None:
    """Package a finished CineForge video + auto cover + meta.json into douyin_pipeline/queue/."""
    res = queue_story_for_douyin(
        storyboard,
        video_path=video,
        title=title,
        caption=caption,
        tags=tag or None,
        cover_title=cover_title,
        ai_generated=not no_ai_tag,
        queue_root=queue_dir,
    )
    console.print(f"[green]Queued Douyin video post:[/green] {res['queue_dir']}")
    console.print(f"  Video: {res['video']} | Cover: {res['cover']}")


def _default_swaps_root() -> Path:
    return Path.cwd() / "swaps"


def _normalize_character_lora_arg(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    cleaned = raw.strip()
    if cleaned.startswith("/content/"):
        return cleaned
    return str(Path(cleaned).expanduser().resolve())


@app.command("char-swap-init")
def char_swap_init_cmd(
    video: Path = typer.Option(..., "--video", "-v", help="Source reference video (.mp4/.mov)."),
    character: Path = typer.Option(..., "--character", "-c", help="Target replacement character image (.png/.jpg/.webp)."),
    job_id: Optional[str] = typer.Option(None, "--job-id", help="Optional job directory identifier under swaps/."),
    engine: Literal["animate1", "animate2"] = typer.Option(
        "animate1",
        "--engine",
        help="animate1 = Wan2.2-Animate-14B (SAM2 + DWPose + Relight); animate2 = Wan2.2-Animate-2-14B (end-to-end motion transfer).",
    ),
    animate2_variant: Literal["distill", "base"] = typer.Option(
        "distill",
        "--animate2-variant",
        help="Wan2.2-Animate-2 UNET variant: distill (10-step lcm, no LightX2V) or base (LightX2V 6-step / 20-step euler).",
    ),
    mode: Optional[Literal["replace", "move"]] = typer.Option(
        None,
        "--mode",
        help="replace = keep original background (animate1 default, SAM2 + Relight); move = motion transfer (animate2 default).",
    ),
    prompt: Optional[str] = typer.Option(None, "--prompt", "-p", help="Optional positive appearance/background/motion guidance prompt."),
    pose_prompt: Optional[str] = typer.Option(None, "--pose-prompt", help="Optional animate2 pose-branch prompt describing motion only."),
    pose_strength: float = typer.Option(1.0, "--pose-strength", min=0.0, max=10.0, help="Wan2.2-Animate-2 pose video influence strength."),
    pose_start: float = typer.Option(0.0, "--pose-start", min=0.0, max=1.0, help="Wan2.2-Animate-2 sampling percent where pose influence starts."),
    pose_end: float = typer.Option(1.0, "--pose-end", min=0.0, max=1.0, help="Wan2.2-Animate-2 sampling percent where pose influence ends."),
    ref_strength: float = typer.Option(1.0, "--ref-strength", min=0.0, max=10.0, help="Wan2.2-Animate-2 reference image attention strength."),
    cache_device: Literal["cpu", "gpu", "none"] = typer.Option("cpu", "--cache-device", help="WanAnimate2Cache storage device (cpu recommended, gpu, or none)."),
    cache_dtype: Literal["default", "int8", "int4"] = typer.Option("int8", "--cache-dtype", help="WanAnimate2Cache precision (default, int8, or int4)."),
    max_side: int = typer.Option(832, "--max-side", help="Max width/height in pixels (auto-aligned to multiples of 16)."),
    fps: int = typer.Option(16, "--fps", help="Working FPS for Wan2.2-Animate (default 16)."),
    start: float = typer.Option(0.0, "--start", help="Optional trim start time in seconds."),
    duration: Optional[float] = typer.Option(None, "--duration", help="Optional trim duration in seconds."),
    quant: Literal["auto", "fp8", "bf16", "int8"] = typer.Option("auto", "--quant", help="Model precision: auto, bf16, fp8, int8."),
    turbo: bool = typer.Option(True, "--turbo/--no-turbo", help="Enable LightX2V 6-step acceleration LoRA."),
    relight: Optional[bool] = typer.Option(None, "--relight/--no-relight", help="Enable/disable Relighting LoRA (defaults on for replace, off for move)."),
    relight_strength: float = typer.Option(0.8, "--relight-strength", help="Relighting LoRA weight (default 0.8)."),
    character_lora: Optional[str] = typer.Option(
        None,
        "--character-lora",
        help="Optional custom single-14B character face LoRA (.safetensors): local path or remote Colab path (/content/drive/MyDrive/...).",
    ),
    character_lora_strength: float = typer.Option(
        0.65,
        "--character-lora-strength",
        min=0.0,
        max=1.5,
        help="Custom character LoRA strength (default 0.65; keep moderate to avoid locking motion).",
    ),
    seed: int = typer.Option(42, "--seed", help="Base random seed."),
    target_point: list[str] = typer.Option(
        [],
        "--target-point",
        help="Optional normalized 'x,y' (0..1) positive point(s) on frame 0 to lock SAM2 onto the full subject (repeatable, e.g. head + torso + legs).",
    ),
    negative_point: list[str] = typer.Option(
        [],
        "--negative-point",
        help="Optional normalized 'x,y' background/other-person point to exclude from SAM2 mask (repeatable).",
    ),
    keep_audio: bool = typer.Option(True, "--keep-audio/--no-audio", help="Preserve original video audio in final output."),
    voice_ref: Optional[Path] = typer.Option(
        None,
        "--voice-ref",
        help="Optional reference voice audio/video (.wav/.mp3/.mp4) for one-stop Colab GPU voice replacement (Demucs + Seed-VC).",
    ),
    voice_keep_bg: bool = typer.Option(
        True,
        "--voice-keep-bg/--voice-no-bg",
        help="Separate & preserve original BGM/SFX with Demucs before Seed-VC voice conversion.",
    ),
    voice_singing: bool = typer.Option(
        False,
        "--voice-singing/--voice-speech",
        help="Use 44.1kHz F0 singing model (--voice-singing) instead of 22kHz natural speech model (--voice-speech).",
    ),
    voice_pitch: int = typer.Option(0, "--voice-pitch", help="Optional semitone pitch shift for voice swap (-24..24)."),
    voice_steps: int = typer.Option(25, "--voice-steps", help="Seed-VC diffusion steps (default 25)."),
    side_by_side: bool = typer.Option(True, "--compare/--no-compare", help="Generate side-by-side comparison MP4 & contact sheet."),
    swaps_dir: Optional[Path] = typer.Option(None, "--swaps-dir", help="Root directory for character swap workspaces (default ./swaps)."),
) -> None:
    """Initialize a standalone Wan2.2-Animate character replacement workspace (swap_job.json)."""
    try:
        pos_pts = [parse_point_option(p) for p in target_point]
        neg_pts = [parse_point_option(p) for p in negative_point]
    except ValueError as exc:
        raise typer.BadParameter(str(exc)) from exc
    try:
        job, job_dir = init_character_swap_job(
            swaps_dir or _default_swaps_root(),
            video_path=video,
            character_path=character,
            job_id=job_id,
            engine=engine,
            animate2_variant=animate2_variant,
            mode=mode,
            prompt=prompt,
            pose_prompt=pose_prompt,
            pose_strength=pose_strength,
            pose_start_percent=pose_start,
            pose_end_percent=pose_end,
            reference_image_strength=ref_strength,
            animate2_cache_device=cache_device,
            animate2_cache_dtype=cache_dtype,
            max_side=max_side,
            fps=fps,
            start_sec=start,
            duration_sec=duration,
            quant=quant,
            turbo=turbo,
            relight=relight,
            relight_strength=relight_strength,
            character_lora=_normalize_character_lora_arg(character_lora),
            character_lora_strength=character_lora_strength,
            seed=seed,
            target_point=pos_pts[0] if pos_pts else None,
            positive_points=pos_pts[1:],
            negative_points=neg_pts,
            keep_audio=keep_audio,
            voice_ref=voice_ref,
            voice_keep_bg=voice_keep_bg,
            voice_steps=voice_steps,
            voice_pitch_shift=voice_pitch,
            voice_f0_condition=voice_singing,
            side_by_side=side_by_side,
        )
    except ValueError as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)
    label = "Wan2.2-Animate-2" if job.engine == "animate2" else "Wan2.2-Animate"
    console.print(f"[green]Initialized {label} swap workspace:[/green] {job_dir}")
    console.print(f"  Job config: {job_dir / 'swap_job.json'} (engine={job.engine}, mode={job.mode}, turbo={job.turbo})")


@app.command("char-swap")
def char_swap_cmd(
    job_file: Optional[Path] = typer.Option(None, "--job", "-j", help="Existing swap_job.json to execute."),
    video: Optional[Path] = typer.Option(None, "--video", "-v", help="Source reference video (.mp4/.mov)."),
    character: Optional[Path] = typer.Option(None, "--character", "-c", help="Target replacement character image (.png/.jpg/.webp)."),
    job_id: Optional[str] = typer.Option(None, "--job-id", help="Optional job identifier under swaps/."),
    engine: Optional[Literal["animate1", "animate2"]] = typer.Option(
        None,
        "--engine",
        help="animate1 = Wan2.2-Animate-14B (default); animate2 = Wan2.2-Animate-2-14B (end-to-end motion transfer).",
    ),
    animate2_variant: Optional[Literal["distill", "base"]] = typer.Option(
        None,
        "--animate2-variant",
        help="Override Wan2.2-Animate-2 UNET variant: distill (10-step lcm) or base (LightX2V 6-step / 20-step euler).",
    ),
    mode: Optional[Literal["replace", "move"]] = typer.Option(
        None,
        "--mode",
        help="replace = keep original background (animate1 default, SAM2 + Relight); move = motion transfer (animate2 default).",
    ),
    prompt: Optional[str] = typer.Option(None, "--prompt", "-p", help="Optional positive appearance/background/motion guidance prompt."),
    pose_prompt: Optional[str] = typer.Option(None, "--pose-prompt", help="Optional animate2 pose-branch prompt describing motion only."),
    pose_strength: Optional[float] = typer.Option(None, "--pose-strength", min=0.0, max=10.0, help="Override Wan2.2-Animate-2 pose strength."),
    pose_start: Optional[float] = typer.Option(None, "--pose-start", min=0.0, max=1.0, help="Override Wan2.2-Animate-2 pose start percent."),
    pose_end: Optional[float] = typer.Option(None, "--pose-end", min=0.0, max=1.0, help="Override Wan2.2-Animate-2 pose end percent."),
    ref_strength: Optional[float] = typer.Option(None, "--ref-strength", min=0.0, max=10.0, help="Override Wan2.2-Animate-2 reference image strength."),
    cache_device: Optional[Literal["cpu", "gpu", "none"]] = typer.Option(None, "--cache-device", help="Override WanAnimate2Cache storage device (cpu, gpu, none)."),
    cache_dtype: Optional[Literal["default", "int8", "int4"]] = typer.Option(None, "--cache-dtype", help="Override WanAnimate2Cache precision (default, int8, int4)."),
    max_side: Optional[int] = typer.Option(None, "--max-side", help="Max width/height in pixels (auto-aligned to multiples of 16, default: 832)."),
    fps: Optional[int] = typer.Option(None, "--fps", help="Working FPS for Wan2.2-Animate (default: 16)."),
    start: Optional[float] = typer.Option(None, "--start", help="Optional trim start time in seconds."),
    duration: Optional[float] = typer.Option(None, "--duration", help="Optional trim duration in seconds."),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU: G4, A100, H100."),
    high_mem: bool = typer.Option(True, "--high-mem/--standard-mem", help="Request high-RAM VM when supported."),
    quant: Optional[Literal["auto", "fp8", "bf16", "int8"]] = typer.Option(None, "--quant", help="Override model precision: auto, bf16, fp8, int8."),
    turbo: Optional[bool] = typer.Option(None, "--turbo/--no-turbo", help="Enable/disable LightX2V 6-step acceleration LoRA."),
    relight: Optional[bool] = typer.Option(None, "--relight/--no-relight", help="Enable/disable Relighting LoRA."),
    relight_strength: Optional[float] = typer.Option(None, "--relight-strength", help="Relighting LoRA weight (default: 0.8)."),
    character_lora: Optional[str] = typer.Option(
        None,
        "--character-lora",
        help="Optional custom single-14B character face LoRA (.safetensors): local path or remote Colab path (/content/drive/MyDrive/...).",
    ),
    character_lora_strength: Optional[float] = typer.Option(
        None,
        "--character-lora-strength",
        min=0.0,
        max=1.5,
        help="Override custom character LoRA strength (default: 0.65).",
    ),
    seed: Optional[int] = typer.Option(None, "--seed", help="Base random seed (default: 42)."),
    target_point: list[str] = typer.Option(
        [],
        "--target-point",
        help="Optional normalized 'x,y' (0..1) positive point(s) on frame 0 to lock SAM2 onto the full subject (repeatable, e.g. head + torso + legs).",
    ),
    negative_point: list[str] = typer.Option(
        [],
        "--negative-point",
        help="Optional normalized 'x,y' point to exclude from SAM2 mask (repeatable).",
    ),
    keep_audio: Optional[bool] = typer.Option(None, "--keep-audio/--no-audio", help="Preserve original audio in final MP4 (default: keep)."),
    voice_ref: Optional[Path] = typer.Option(
        None,
        "--voice-ref",
        help="Optional reference voice audio/video (.wav/.mp3/.mp4) for one-stop Colab GPU voice swap (Demucs + Seed-VC).",
    ),
    voice_keep_bg: Optional[bool] = typer.Option(
        None,
        "--voice-keep-bg/--voice-no-bg",
        help="Separate & preserve original BGM/SFX with Demucs before Seed-VC voice conversion (default: keep BGM).",
    ),
    voice_singing: Optional[bool] = typer.Option(
        None,
        "--voice-singing/--voice-speech",
        help="Use 44.1kHz F0 singing model instead of 22kHz natural speech model (default: speech).",
    ),
    voice_pitch: Optional[int] = typer.Option(None, "--voice-pitch", help="Optional semitone pitch shift for voice swap (-24..24)."),
    voice_steps: Optional[int] = typer.Option(None, "--voice-steps", help="Seed-VC diffusion steps (default: 25)."),
    side_by_side: Optional[bool] = typer.Option(None, "--compare/--no-compare", help="Generate side-by-side comparison MP4 & contact sheet (default: compare)."),
    session: str = typer.Option("wan-animate", "--session", "-s", help="Colab session name."),
    auto_stop: bool = typer.Option(True, "--auto-stop/--keep-alive", help="Automatically stop Colab GPU session when finished."),
    preview_points: bool = typer.Option(
        False,
        "--preview-points",
        help="Extract scaled frame 0 with normalized coordinate grid & SAM2 point markers locally (zero GPU) and exit.",
    ),
    preview_mask: bool = typer.Option(
        False,
        "--preview-mask",
        help="Run SAM2 segmentation only on Colab GPU (no 14B weights) to generate a multi-frame mask contact sheet & coverage report.",
    ),
    refine_face: bool = typer.Option(
        False,
        "--refine-face",
        help="Run SAM2-masked InsightFace (inswapper_128 + GFPGAN) face-ID refinement on an existing rendered swap video on Colab GPU.",
    ),
    face_ref: Optional[Path] = typer.Option(
        None,
        "--face-ref",
        help="Optional close-up reference face image for --refine-face (defaults to job character image).",
    ),
    face_enhance_weight: float = typer.Option(
        0.65,
        "--face-enhance-weight",
        min=0.0,
        max=1.0,
        help="GFPGAN 512px restoration blend weight for --refine-face (0=off, default 0.65).",
    ),
    dry_run: bool = typer.Option(False, "--dry-run", help="Validate inputs and emit ComfyUI graph + Colab scripts locally without allocating GPU."),
    swaps_dir: Optional[Path] = typer.Option(None, "--swaps-dir", help="Root directory for character swap workspaces (default ./swaps)."),
) -> None:
    """Run standalone Wan2.2-Animate (v1/v2) video character replacement on Colab GPU (G4 / A100 / H100)."""
    if sum((bool(preview_points), bool(preview_mask), bool(refine_face))) > 1:
        raise typer.BadParameter("Cannot combine --preview-points, --preview-mask, and --refine-face.")
    try:
        pos_pts = [parse_point_option(p) for p in target_point]
        neg_pts = [parse_point_option(p) for p in negative_point]
    except ValueError as exc:
        raise typer.BadParameter(str(exc)) from exc

    if job_file is not None:
        job, job_dir = load_character_swap_job(job_file)
        overrides: dict[str, object] = {}
        for field_name, val in (
            ("engine", engine),
            ("animate2_variant", animate2_variant),
            ("mode", mode),
            ("prompt", prompt),
            ("pose_prompt", pose_prompt),
            ("pose_strength", pose_strength),
            ("pose_start_percent", pose_start),
            ("pose_end_percent", pose_end),
            ("reference_image_strength", ref_strength),
            ("animate2_cache_device", cache_device),
            ("animate2_cache_dtype", cache_dtype),
            ("max_side", max_side),
            ("fps", fps),
            ("start_sec", start),
            ("duration_sec", duration),
            ("quant", quant),
            ("turbo", turbo),
            ("relight", relight),
            ("relight_strength", relight_strength),
            ("character_lora", _normalize_character_lora_arg(character_lora)),
            ("character_lora_strength", character_lora_strength),
            ("seed", seed),
            ("keep_audio", keep_audio),
            ("voice_ref", str(voice_ref.resolve()) if voice_ref is not None else None),
            ("voice_keep_bg", voice_keep_bg),
            ("voice_f0_condition", voice_singing),
            ("voice_pitch_shift", voice_pitch),
            ("voice_steps", voice_steps),
            ("side_by_side", side_by_side),
        ):
            if val is not None:
                overrides[field_name] = val
        if pos_pts:
            overrides["target_point"] = pos_pts[0]
            overrides["positive_points"] = pos_pts[1:]
        if neg_pts:
            overrides["negative_points"] = neg_pts
        if overrides:
            try:
                job = CharacterSwapJob.model_validate({**job.model_dump(mode="python"), **overrides})
            except ValueError as exc:
                console.print(f"[red]ERROR:[/red] {exc}")
                raise typer.Exit(code=2)
    else:
        if video is None or character is None:
            console.print("[red]ERROR:[/red] Provide either --job <swap_job.json> OR both --video and --character.")
            raise typer.Exit(code=2)
        try:
            job, job_dir = init_character_swap_job(
                swaps_dir or _default_swaps_root(),
                video_path=video,
                character_path=character,
                job_id=job_id,
                engine=engine or "animate1",
                animate2_variant=animate2_variant or "distill",
                mode=mode,
                prompt=prompt,
                pose_prompt=pose_prompt,
                pose_strength=1.0 if pose_strength is None else pose_strength,
                pose_start_percent=0.0 if pose_start is None else pose_start,
                pose_end_percent=1.0 if pose_end is None else pose_end,
                reference_image_strength=1.0 if ref_strength is None else ref_strength,
                animate2_cache_device="cpu" if cache_device is None else cache_device,
                animate2_cache_dtype="int8" if cache_dtype is None else cache_dtype,
                max_side=max_side if max_side is not None else 832,
                fps=fps if fps is not None else 16,
                start_sec=start if start is not None else 0.0,
                duration_sec=duration,
                quant=quant or "auto",
                turbo=True if turbo is None else turbo,
                relight=relight,
                relight_strength=relight_strength if relight_strength is not None else 0.8,
                character_lora=_normalize_character_lora_arg(character_lora),
                character_lora_strength=character_lora_strength if character_lora_strength is not None else 0.65,
                seed=seed if seed is not None else 42,
                target_point=pos_pts[0] if pos_pts else None,
                positive_points=pos_pts[1:],
                negative_points=neg_pts,
                keep_audio=True if keep_audio is None else keep_audio,
                voice_ref=voice_ref,
                voice_keep_bg=True if voice_keep_bg is None else voice_keep_bg,
                voice_steps=voice_steps if voice_steps is not None else 25,
                voice_pitch_shift=voice_pitch if voice_pitch is not None else 0,
                voice_f0_condition=False if voice_singing is None else voice_singing,
                side_by_side=True if side_by_side is None else side_by_side,
            )
        except ValueError as exc:
            console.print(f"[red]ERROR:[/red] {exc}")
            raise typer.Exit(code=2)

    if preview_points:
        try:
            pts_res = preview_character_swap_points(job, job_dir)
        except ValueError as exc:
            console.print(f"[red]ERROR:[/red] {exc}")
            raise typer.Exit(code=2)
        console.print(f"[green]Points preview:[/green] {pts_res['points_preview_png']}")
        return

    if preview_mask:
        try:
            mask_res = preview_character_swap_mask(
                job,
                job_dir,
                gpu=gpu,
                high_mem=high_mem,
                auto_stop=auto_stop,
                session_name=session,
                dry_run=dry_run,
            )
        except ColabAuthRequiredError as exc:
            console.print(f"[yellow]{exc}[/yellow]")
            raise typer.Exit(code=2)
        except ValueError as exc:
            console.print(f"[red]ERROR:[/red] {exc}")
            raise typer.Exit(code=2)
        if dry_run:
            console.print(
                f"[green]Mask preview dry-run ready:[/green] graph={mask_res['graph_json']} | "
                f"bootstrap={mask_res['bootstrap_script']}"
            )
            console.print(f"  Points preview: {mask_res['points_preview_png']}")
            return
        console.print(f"[bold green]SAM2 mask preview complete ({mask_res['status']}):[/bold green] {mask_res['mask_preview_png']}")
        console.print(f"  Points preview: {mask_res['points_preview_png']}")
        console.print(f"  Report JSON:    {mask_res['report_json']}")
        return

    if refine_face:
        try:
            ref_res = refine_character_swap_face(
                job,
                job_dir,
                face_ref=face_ref,
                enhance_weight=face_enhance_weight,
                gpu=gpu,
                high_mem=high_mem,
                auto_stop=auto_stop,
                session_name=session,
                dry_run=dry_run,
            )
        except ColabAuthRequiredError as exc:
            console.print(f"[yellow]{exc}[/yellow]")
            raise typer.Exit(code=2)
        except (FileNotFoundError, ValueError) as exc:
            console.print(f"[red]ERROR:[/red] {exc}")
            raise typer.Exit(code=2)
        if dry_run:
            console.print(
                f"[green]Face refine dry-run ready:[/green] script={ref_res['refine_script']} | "
                f"mask_locked={ref_res['mask_locked']} | enhance_weight={ref_res['enhance_weight']}"
            )
            return
        stats = ref_res.get("face_refine_stats") or {}
        console.print(
            f"[bold green]Face refinement complete:[/bold green] {ref_res['final_mp4']} "
            f"(swapped={stats.get('swapped_frames')}/{stats.get('total_frames')} frames)"
        )
        if ref_res.get("compare_mp4"):
            console.print(f"  Side-by-side compare: {ref_res['compare_mp4']}")
        if ref_res.get("contact_png"):
            console.print(f"  QC contact sheet:     {ref_res['contact_png']}")
        return

    try:
        result = run_character_swap(
            job,
            job_dir,
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
            quant_override=quant,
            turbo_override=turbo,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)

    if dry_run:
        console.print(
            f"[green]Dry-run ready:[/green] graph={result['graph_json']} | chunks={result['chunks']} | quant={result['preview_quant']}"
        )
        if result.get("points_preview_png"):
            console.print(f"  Points preview: {result['points_preview_png']}")
        return

    console.print(f"[bold green]Character swap complete:[/bold green] {result['final_mp4']}")
    if result.get("voice_swapped"):
        console.print(f"  Voice swapped audio:  {result.get('swapped_audio_wav')}")
    if result.get("compare_mp4"):
        console.print(f"  Side-by-side compare: {result['compare_mp4']}")
    if result.get("contact_png"):
        console.print(f"  QC contact sheet:     {result['contact_png']}")


@app.command("lora-train")
def lora_train(
    dataset: Path = typer.Option(..., "--dataset", help="Directory containing paired images and .txt captions."),
    name: str = typer.Option(..., "--name", help="LoRA output slug (e.g. gugugaga_face)."),
    model_version: Literal["wan2.1", "wan2.2", "both"] = typer.Option(
        "wan2.1",
        "--model-version",
        help="Base Wan architecture: wan2.1 (single 14B DiT), wan2.2 (dual A14B experts), or both (all 3 in one session).",
    ),
    enable_bucket: bool = typer.Option(
        True,
        "--bucket/--no-bucket",
        help="Enable aspect-ratio bucketing for mixed portrait/square datasets.",
    ),
    trigger: Optional[str] = typer.Option(None, "--trigger", help="Trigger word in captions (defaults to --name)."),
    output_dir: Optional[Path] = typer.Option(None, "--output-dir", help="Root directory for trained LoRA outputs (defaults to swaps/loras)."),
    resolution: int = typer.Option(768, "--resolution", help="Training square resolution (multiple of 16, 256-1024)."),
    steps: int = typer.Option(1200, "--steps", help="Total training steps."),
    save_every: int = typer.Option(400, "--save-every", help="Save intermediate checkpoint every N steps."),
    rank: int = typer.Option(32, "--rank", help="LoRA network_dim rank."),
    alpha: int = typer.Option(16, "--alpha", help="LoRA network_alpha."),
    lr: float = typer.Option(1e-4, "--lr", help="Learning rate for AdamW8bit."),
    seed: int = typer.Option(42, "--seed", help="Random seed."),
    precision: Literal["auto", "bf16", "fp8"] = typer.Option("auto", "--precision", help="Training precision: auto, bf16, or fp8."),
    samples: bool = typer.Option(True, "--samples/--no-samples", help="Render 2 unseen-scene preview images after training."),
    download_checkpoints: bool = typer.Option(
        True,
        "--download-checkpoints/--no-download-checkpoints",
        help="Download intermediate step checkpoints after each training pass (disable to save transfer time on large 14B LoRAs).",
    ),
    gdrive_dir: Optional[str] = typer.Option(
        None,
        "--gdrive-dir",
        help="Optional mounted Google Drive directory on Colab (e.g. /content/drive/MyDrive/cineforge/loras) for fast ~3s internal backup.",
    ),
    skip_local_download: bool = typer.Option(
        False,
        "--skip-local-download/--download-local",
        help="Skip downloading large .safetensors to local disk when --gdrive-dir copy succeeds.",
    ),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU type: G4, A100, H100, or L4."),
    high_mem: bool = typer.Option(True, "--high-mem/--no-high-mem", help="Request high-RAM Colab runtime."),
    auto_stop: bool = typer.Option(True, "--auto-stop/--keep-alive", help="Auto-stop Colab runtime after training finishes."),
    session: str = typer.Option("h3-studio", "--session", help="Colab session name."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Validate dataset and emit remote scripts without starting Colab GPU."),
) -> None:
    """Train a Wan2.1/Wan2.2 14B character face LoRA on Colab via musubi-tuner."""
    cfg = WanLoraTrainConfig(
        name=name,
        dataset_dir=str(dataset.resolve()),
        model_version=model_version,
        enable_bucket=enable_bucket,
        trigger_word=trigger or name,
        resolution=resolution,
        max_train_steps=steps,
        save_every_n_steps=save_every,
        network_dim=rank,
        network_alpha=alpha,
        learning_rate=lr,
        seed=seed,
        precision=precision,
        generate_samples=samples,
        download_checkpoints=download_checkpoints,
        gdrive_dir=gdrive_dir,
        skip_local_download=skip_local_download,
    )
    root = output_dir or (_default_swaps_root() / "loras")
    try:
        res = run_wan_lora_training(
            cfg,
            root,
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    except (FileNotFoundError, ValueError) as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)

    if dry_run:
        hp = res["hyperparams"]
        console.print(
            f"[green]LoRA dry-run ready:[/green] name={res['name']} | model={cfg.model_version} | images={res['dataset_count']} | "
            f"res={hp['resolution']} | bucket={hp['enable_bucket']} | steps={hp['max_train_steps']} | rank={hp['network_dim']}/{hp['network_alpha']}"
        )
        console.print(f"  Dataset tarball: {res['dataset_tar']}")
        console.print(f"  Bootstrap:       {res['bootstrap_script']}")
        if res.get("train_runner_scripts"):
            for expert, path in res["train_runner_scripts"].items():
                console.print(f"  Train ({expert}): {path}")
        else:
            console.print(f"  Train runner:    {res['train_runner_script']}")
        if res.get("sample_scripts"):
            for key, path in res["sample_scripts"].items():
                console.print(f"  Sample ({key}):  {path}")
        else:
            console.print(f"  Sample script:   {res['sample_script']}")
        return

    if res.get("final_loras"):
        console.print(f"[bold green]LoRA training complete ({cfg.model_version}):[/bold green]")
        for expert, path in res["final_loras"].items():
            console.print(f"  {expert:14s}: {path}")
    else:
        console.print(f"[bold green]LoRA training complete ({cfg.model_version}):[/bold green] {res['final_lora']}")
    if res.get("checkpoints"):
        console.print(f"  Checkpoints:     {len(res['checkpoints'])} saved")
    if res.get("samples_previews"):
        for key, path in res["samples_previews"].items():
            if path:
                console.print(f"  Sample ({key}):  {path}")
    elif res.get("samples_preview_png"):
        console.print(f"  Sample preview:  {res['samples_preview_png']}")
    console.print(f"  Manifest JSON:   {res['manifest_json']}")


@app.command("wan-t2v")
def wan_t2v(
    prompt: str = typer.Option(..., "--prompt", "-p", help="Positive text prompt (include trigger word e.g. qinghe_face)."),
    negative_prompt: Optional[str] = typer.Option(None, "--negative-prompt", help="Optional negative prompt override."),
    name: Optional[str] = typer.Option(None, "--name", help="Job output slug (defaults to a slug derived from prompt)."),
    output_dir: Optional[Path] = typer.Option(None, "--output-dir", help="Root directory for outputs (defaults to swaps/)."),
    aspect: Literal["9:16", "16:9", "3:4", "4:3", "1:1"] = typer.Option("9:16", "--aspect", help="Aspect ratio preset."),
    resolution: Literal["480p", "720p"] = typer.Option("720p", "--resolution", help="Resolution tier preset."),
    width: Optional[int] = typer.Option(None, "--width", help="Explicit width (multiple of 16, must pair with --height)."),
    height: Optional[int] = typer.Option(None, "--height", help="Explicit height (multiple of 16, must pair with --width)."),
    duration: float = typer.Option(5.0, "--duration", help="Target clip duration in seconds (default 5.0 -> 81f @ 16fps)."),
    fps: int = typer.Option(16, "--fps", help="Output video FPS (default 16)."),
    frames: Optional[int] = typer.Option(None, "--frames", help="Explicit frame count (4k+1, overrides --duration)."),
    quant: Literal["auto", "fp16", "fp8"] = typer.Option("auto", "--quant", help="Diffusion model precision: auto, fp16, or fp8."),
    turbo: bool = typer.Option(False, "--turbo/--no-turbo", help="Enable LightX2V 4-step dual LoRAs (default: 20-step HQ)."),
    steps: Optional[int] = typer.Option(None, "--steps", help="Total sampling steps (defaults to 4 turbo / 20 HQ)."),
    split_step: Optional[int] = typer.Option(None, "--split-step", help="High->low noise expert switch step (defaults to steps//2)."),
    cfg: Optional[float] = typer.Option(None, "--cfg", help="Guidance scale (defaults to 1.0 turbo / 3.5 HQ)."),
    shift: float = typer.Option(5.0, "--shift", help="ModelSamplingSD3 flow shift (default 5.0)."),
    seed: int = typer.Option(42, "--seed", help="Random seed."),
    lora_dir: Optional[str] = typer.Option(
        None,
        "--lora-dir",
        help="Local or remote /content/... directory containing *_high_noise.safetensors & *_low_noise.safetensors.",
    ),
    lora_high: Optional[str] = typer.Option(None, "--lora-high", help="Explicit local or remote /content/... high-noise LoRA path."),
    lora_low: Optional[str] = typer.Option(None, "--lora-low", help="Explicit local or remote /content/... low-noise LoRA path."),
    lora_strength: float = typer.Option(0.85, "--lora-strength", help="Shared strength for both high/low character LoRAs."),
    lora_high_strength: Optional[float] = typer.Option(None, "--lora-high-strength", help="Override high-noise LoRA strength."),
    lora_low_strength: Optional[float] = typer.Option(None, "--lora-low-strength", help="Override low-noise LoRA strength."),
    gdrive_dir: Optional[str] = typer.Option(
        None,
        "--gdrive-dir",
        help="Optional mounted Google Drive directory on Colab (e.g. /content/drive/MyDrive/cineforge/renders).",
    ),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU type: G4, H100, or A100."),
    high_mem: bool = typer.Option(True, "--high-mem/--no-high-mem", help="Request high-RAM Colab runtime."),
    auto_stop: bool = typer.Option(True, "--auto-stop/--keep-alive", help="Auto-stop Colab runtime after render finishes."),
    session: str = typer.Option("wan-t2v", "--session", help="Colab session name."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Validate inputs and emit .build/ scripts without starting Colab GPU."),
) -> None:
    """Generate a Wan2.2-T2V-A14B dual-expert text-to-video clip with optional character LoRAs on Colab."""
    job_kwargs: dict[str, object] = {
        "job_id": slugify_t2v_job_id(prompt, name),
        "prompt": prompt,
        "aspect": aspect,
        "resolution": resolution,
        "width": width,
        "height": height,
        "duration_sec": duration,
        "fps": fps,
        "frames": frames,
        "quant": quant,
        "turbo": turbo,
        "steps": steps,
        "split_step": split_step,
        "cfg": cfg,
        "shift": shift,
        "seed": seed,
        "lora_dir": lora_dir,
        "lora_high": lora_high,
        "lora_low": lora_low,
        "lora_high_strength": lora_strength if lora_high_strength is None else lora_high_strength,
        "lora_low_strength": lora_strength if lora_low_strength is None else lora_low_strength,
        "gdrive_dir": gdrive_dir,
    }
    if negative_prompt is not None:
        job_kwargs["negative_prompt"] = negative_prompt

    root = output_dir or _default_swaps_root()
    try:
        job = WanT2VJob(**job_kwargs)
        res = run_wan_t2v(
            job,
            root,
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    except (FileNotFoundError, ValueError) as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)

    if dry_run:
        console.print(
            f"[green]Wan2.2-T2V dry-run ready:[/green] job={res['job_id']} | "
            f"{res['width']}x{res['height']} | {res['frames']}f@{res['fps']}fps | "
            f"quant={res['preview_quant']} | steps={res['steps']} (split={res['split_step']}, cfg={res['cfg']})"
        )
        console.print(f"  Bootstrap: {res['bootstrap_script']}")
        console.print(f"  Graph:     {res['graph_json']}")
        console.print(f"  Render:    {res['render_script']}")
        return

    console.print(f"[bold green]Wan2.2-T2V complete:[/bold green] {res['final_mp4']}")
    console.print(f"  QC contact sheet: {res['contact_png']}")
    if res.get("gdrive_saved"):
        console.print(f"  Google Drive:     {res['gdrive_saved']}")
    console.print(f"  Manifest JSON:    {res['manifest_json']}")


@app.command("face-swap")
def face_swap(
    video: Path = typer.Option(..., "--video", help="Source video clip to face-swap."),
    lora: Path = typer.Option(..., "--lora", help="Path to trained Wan2.1-T2V-14B character face LoRA (.safetensors)."),
    lora_hf: Optional[str] = typer.Option(None, "--lora-hf", help="Optional HuggingFace LoRA source ('owner/repo/file.safetensors' or 'owner/repo:file.safetensors') downloaded directly on Colab to skip local upload."),
    face_ref: Path = typer.Option(..., "--face-ref", help="Close-up reference portrait image for VACE conditioning."),
    job_id: str = typer.Option(..., "--job-id", help="Output job identifier under swaps/."),
    trigger: str = typer.Option("gugugaga_face", "--trigger", help="LoRA trigger word."),
    prompt: str = typer.Option("", "--prompt", help="Positive prompt (defaults to trigger + candid 35mm portrait)."),
    target_point: Optional[str] = typer.Option(None, "--target-point", help="Normalized x,y anchor point on frame 0 (e.g. 0.365,0.43)."),
    max_side: int = typer.Option(1024, "--max-side", help="Max output video side (multiple of 16)."),
    fps: int = typer.Option(16, "--fps", help="Target output FPS."),
    start: float = typer.Option(0.0, "--start", help="Trim start time in seconds."),
    duration: Optional[float] = typer.Option(None, "--duration", help="Trim duration in seconds."),
    steps: int = typer.Option(25, "--steps", help="KSampler inference steps."),
    cfg: float = typer.Option(4.5, "--cfg", help="KSampler CFG scale."),
    shift: float = typer.Option(8.0, "--shift", help="ModelSamplingSD3 shift."),
    lora_strength: float = typer.Option(0.9, "--lora-strength", help="LoRA strength_model."),
    head_expand_w: float = typer.Option(1.45, "--head-expand-w", help="Horizontal head mask expansion ratio."),
    head_expand_h: float = typer.Option(1.55, "--head-expand-h", help="Vertical head mask expansion ratio."),
    voice_ref: Optional[Path] = typer.Option(None, "--voice-ref", help="Optional target voice reference audio/video for Colab GPU Demucs+Seed-VC voice swap."),
    voice_keep_bg: bool = typer.Option(True, "--voice-keep-bg/--voice-no-bg", help="Separate vocals with Demucs and preserve original BGM/SFX."),
    voice_steps: int = typer.Option(25, "--voice-steps", help="Seed-VC diffusion steps."),
    voice_pitch: int = typer.Option(0, "--voice-pitch", help="Seed-VC semitone pitch shift."),
    voice_f0: bool = typer.Option(False, "--voice-singing/--voice-speech", help="Use F0 44kHz singing model instead of 22kHz speech model."),
    swaps_dir: Optional[Path] = typer.Option(None, "--swaps-dir", help="Root directory for swap jobs (defaults to swaps/)."),
    gpu: str = typer.Option("A100", "--gpu", help="Preferred Colab GPU type: A100, G4, or H100."),
    high_mem: bool = typer.Option(True, "--high-mem/--no-high-mem", help="Request high-RAM Colab runtime."),
    auto_stop: bool = typer.Option(True, "--auto-stop/--keep-alive", help="Auto-stop Colab runtime when finished."),
    session: str = typer.Option("h3-studio", "--session", help="Colab session name."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Prepare padded face ref and emit scripts without starting Colab GPU."),
) -> None:
    """Replace only the target character's head/face in a video via native ComfyUI Wan2.1 VACE 14B + LoRA."""
    pt = parse_point_option(target_point) if target_point else None
    swap_cfg = WanVaceFaceSwapConfig(
        job_id=job_id,
        video=str(video.resolve()),
        lora_path=str(lora.resolve()),
        lora_hf=lora_hf,
        face_ref=str(face_ref.resolve()),
        trigger_word=trigger,
        prompt=prompt,
        max_side=max_side,
        fps=fps,
        start_sec=start,
        duration_sec=duration,
        steps=steps,
        cfg=cfg,
        shift=shift,
        lora_strength=lora_strength,
        target_point=pt,
        head_expand_w=head_expand_w,
        head_expand_h=head_expand_h,
        voice_ref=str(voice_ref.resolve()) if voice_ref is not None else None,
        voice_keep_bg=voice_keep_bg,
        voice_steps=voice_steps,
        voice_pitch_shift=voice_pitch,
        voice_f0_condition=voice_f0,
    )
    root = swaps_dir or _default_swaps_root()
    try:
        res = run_wan_vace_face_swap(
            swap_cfg,
            root,
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    except (FileNotFoundError, ValueError) as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)

    if dry_run:
        console.print(
            f"[green]VACE face-swap dry-run ready:[/green] {res['job_id']} | "
            f"{res['width']}x{res['height']} (~{res['estimated_frames']} frames)"
        )
        console.print(f"  Padded face ref: {res['padded_ref_png']}")
        console.print(f"  Graph JSON:      {res['graph_json']}")
        console.print(f"  Bootstrap:       {res['bootstrap_script']}")
        console.print(f"  Runner script:   {res['runner_script']}")
        if res.get("voice_swap_script"):
            console.print(f"  Voice swap script: {res['voice_swap_script']}")
        return

    stats = res.get("vace_stats") or {}
    console.print(
        f"[bold green]VACE face-swap complete:[/bold green] {res['final_mp4']} "
        f"(tracked={stats.get('tracked_frames')}/{stats.get('total_frames')} frames, chunks={stats.get('chunks')})"
    )
    if res.get("swapped_audio_wav"):
        console.print(f"  Swapped audio WAV:    {res['swapped_audio_wav']}")
    if res.get("head_mask_preview_png"):
        console.print(f"  Head mask preview:    {res['head_mask_preview_png']}")
    if res.get("compare_mp4"):
        console.print(f"  Side-by-side compare: {res['compare_mp4']}")
    if res.get("contact_png"):
        console.print(f"  QC contact sheet:     {res['contact_png']}")


@app.command("face-swap-batch")
def face_swap_batch(
    manifest: Path = typer.Option(..., "--manifest", help="Path to batch JSON manifest describing clips to face-swap."),
    jobs: Optional[str] = typer.Option(None, "--jobs", help="Comma-separated subset of job_ids to run (e.g. shot_a,shot_b)."),
    swaps_dir: Optional[Path] = typer.Option(None, "--swaps-dir", help="Root directory for swap jobs (defaults to swaps/)."),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU type: G4, A100, or H100."),
    high_mem: bool = typer.Option(True, "--high-mem/--standard-mem", help="Request high-RAM Colab runtime."),
    auto_stop: bool = typer.Option(False, "--auto-stop/--keep-alive", help="Keep Colab runtime alive by default for fast QC/re-rolls."),
    force: bool = typer.Option(False, "--force", help="Re-run clips even if final MP4 and manifest already exist."),
    continue_on_error: bool = typer.Option(True, "--continue-on-error/--fail-fast", help="Continue remaining clips if one fails."),
    session: str = typer.Option("h3-studio", "--session", help="Colab session name."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Validate manifest, normalize refs, and emit scripts without starting Colab GPU."),
) -> None:
    """Run a queue of Wan2.1 VACE 14B + LoRA face-swap clips nonstop on one warm Colab GPU session."""
    only_jobs = {j.strip() for j in jobs.split(",") if j.strip()} if jobs else None
    root = swaps_dir or _default_swaps_root()
    try:
        summary = run_wan_vace_face_swap_batch(
            manifest,
            root,
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
            force=force,
            continue_on_error=continue_on_error,
            only_jobs=only_jobs,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    except (FileNotFoundError, ValueError) as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)

    table = Table(title=f"VACE Batch Face-Swap: {summary['batch_id']}")
    table.add_column("Job ID")
    table.add_column("Status")
    table.add_column("Resolution")
    table.add_column("Elapsed")
    table.add_column("Output / Error")
    for item in summary["results"]:
        st = item["status"]
        color = {"done": "green", "skipped": "cyan", "dry_run": "blue", "failed": "red"}.get(st, "white")
        res_txt = f"{item['width']}x{item['height']}" if item.get("width") and item.get("height") else "-"
        elapsed_txt = f"{item['elapsed_s']:.1f}s" if item.get("elapsed_s") is not None else "-"
        detail = item.get("error") or item.get("final_mp4") or item.get("padded_ref_png") or "-"
        table.add_row(item["job_id"], f"[{color}]{st}[/{color}]", res_txt, elapsed_txt, detail)
    console.print(table)
    console.print(f"  Batch summary: {summary['summary_json']}")

    if not dry_run and not auto_stop and summary.get("session_started"):
        console.print("[yellow]Colab GPU session left alive (--keep-alive). Run `uv run cineforge stop --all` when done.[/yellow]")
    if not dry_run and summary.get("counts", {}).get("failed", 0) > 0:
        raise typer.Exit(code=1)


def _default_lipsync_root() -> Path:
    return Path.cwd() / "lipsync_runs"


@app.command("lip-sync")
def lip_sync_cmd(
    image: str = typer.Option(..., "--image", help="Portrait image path driving identity/framing."),
    audio: str = typer.Option(..., "--audio", help="Audio track path (WAV/MP3) driving lip-sync."),
    prompt: str = typer.Option(
        InfiniteTalkConfig.model_fields["prompt"].default,
        "--prompt",
        help="Performance prompt describing rap/speech style and expression.",
    ),
    job_id: str = typer.Option("lipsync_01", "--job-id", help="Job identifier."),
    output: Optional[Path] = typer.Option(None, "--output", "-o", help="Optional destination path for the final muxed MP4."),
    mode: Literal["single", "multi"] = typer.Option("single", "--mode", help="InfiniteTalk speaker mode: single or multi."),
    resolution: Literal["480p", "720p"] = typer.Option("480p", "--resolution", help="Generation resolution preset: 480p or 720p."),
    quant: Literal["fp8", "fp16"] = typer.Option("fp8", "--quant", help="Weight precision: fp8 (default) or fp16."),
    turbo: bool = typer.Option(True, "--turbo/--no-turbo", help="Use LightX2V 6-step distill LoRA for fast rendering."),
    steps: Optional[int] = typer.Option(None, "--steps", help="Override sampling steps (default: 6 turbo / 20 standard)."),
    audio_scale: float = typer.Option(1.0, "--audio-scale", help="Audio conditioning strength."),
    blocks_to_swap: Optional[int] = typer.Option(None, "--blocks-to-swap", help="Override WanVideoBlockSwap count (auto by VRAM if omitted)."),
    seed: int = typer.Option(42, "--seed", help="Random seed."),
    work_dir: Optional[Path] = typer.Option(None, "--work-dir", help="Workspace directory (defaults to lipsync_runs/)."),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU type: G4, A100, or H100."),
    high_mem: bool = typer.Option(True, "--high-mem/--standard-mem", help="Request high-RAM Colab runtime."),
    auto_stop: bool = typer.Option(True, "--auto-stop/--keep-alive", help="Automatically terminate Colab runtime when finished."),
    session: str = typer.Option("h3-studio", "--session", help="Colab session name."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Prepare inputs and emit ComfyUI graph/scripts without starting Colab GPU."),
) -> None:
    """Generate audio-driven lip-sync video via InfiniteTalk (Wan2.1-I2V-14B-480P) on Google Colab."""
    try:
        cfg = InfiniteTalkConfig(
            job_id=job_id,
            image=image,
            audio=audio,
            prompt=prompt,
            output_path=str(output) if output else None,
            mode=mode,
            resolution=resolution,
            quant=quant,
            turbo=turbo,
            steps=steps,
            audio_scale=audio_scale,
            blocks_to_swap=blocks_to_swap,
            seed=seed,
        )
        res = run_infinitetalk(
            cfg,
            work_dir or _default_lipsync_root(),
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    except (FileNotFoundError, ValueError) as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)

    if dry_run:
        console.print(
            f"[green]InfiniteTalk dry-run OK[/green] ({res['job_id']}): "
            f"{res['width']}x{res['height']}, ~{res['audio_duration_sec']:.2f}s / {res['num_frames']}f"
        )
        console.print(f"  Graph:     {res['graph_json']}")
        console.print(f"  Bootstrap: {res['bootstrap_script']}")
        console.print(f"  Runner:    {res['runner_script']}")
        return

    console.print(f"[green]InfiniteTalk done[/green] ({res['job_id']}): {res['final_mp4']}")
    if res.get("contact_jpg"):
        console.print(f"  Contact sheet: {res['contact_jpg']}")
    if not auto_stop:
        console.print("[yellow]Colab GPU session left alive (--keep-alive). Run `uv run cineforge stop --all` when done.[/yellow]")


@app.command("lip-sync-batch")
def lip_sync_batch_cmd(
    manifest: Path = typer.Option(..., "--manifest", help="Path to InfiniteTalk batch manifest JSON."),
    jobs: Optional[str] = typer.Option(None, "--jobs", help="Comma-separated subset of job_ids/shot_ids to run (e.g. WK_01,WK_02)."),
    work_dir: Optional[Path] = typer.Option(None, "--work-dir", help="Workspace directory (defaults to lipsync_runs/)."),
    resolution: Optional[Literal["480p", "720p"]] = typer.Option(None, "--resolution", help="Override resolution preset for all jobs."),
    quant: Optional[Literal["fp8", "fp16"]] = typer.Option(None, "--quant", help="Override weight precision for all jobs."),
    turbo: Optional[bool] = typer.Option(None, "--turbo/--no-turbo", help="Override LightX2V 6-step distill LoRA setting."),
    gpu: str = typer.Option("G4", "--gpu", help="Preferred Colab GPU type: G4, A100, or H100."),
    high_mem: bool = typer.Option(True, "--high-mem/--standard-mem", help="Request high-RAM Colab runtime."),
    auto_stop: bool = typer.Option(False, "--auto-stop/--keep-alive", help="Keep Colab runtime alive by default for fast QC/re-rolls."),
    force: bool = typer.Option(False, "--force", help="Re-run clips even if output MP4 already exists."),
    continue_on_error: bool = typer.Option(True, "--continue-on-error/--fail-fast", help="Continue remaining clips if one fails."),
    session: str = typer.Option("h3-studio", "--session", help="Colab session name."),
    dry_run: bool = typer.Option(False, "--dry-run", help="Validate manifest, prepare inputs, and emit ComfyUI graphs without starting Colab GPU."),
) -> None:
    """Run a queue of InfiniteTalk lip-sync clips nonstop on one warm Colab GPU session."""
    only_jobs = {j.strip() for j in jobs.split(",") if j.strip()} if jobs else None
    try:
        summary = run_infinitetalk_batch(
            manifest,
            work_dir or _default_lipsync_root(),
            gpu=gpu,
            high_mem=high_mem,
            auto_stop=auto_stop,
            session_name=session,
            dry_run=dry_run,
            force=force,
            continue_on_error=continue_on_error,
            only_jobs=only_jobs,
            resolution=resolution,
            quant=quant,
            turbo=turbo,
        )
    except ColabAuthRequiredError as exc:
        console.print(f"[yellow]{exc}[/yellow]")
        raise typer.Exit(code=2)
    except (FileNotFoundError, ValueError) as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)

    table = Table(title=f"InfiniteTalk Batch: {summary['batch_id']}")
    table.add_column("Job ID")
    table.add_column("Status")
    table.add_column("Resolution")
    table.add_column("Elapsed")
    table.add_column("Output / Error")
    for item in summary["results"]:
        st = item["status"]
        color = {"done": "green", "skipped": "cyan", "dry_run": "blue", "failed": "red"}.get(st, "white")
        res_txt = f"{item['width']}x{item['height']}" if item.get("width") and item.get("height") else "-"
        elapsed_txt = f"{item['elapsed_s']:.1f}s" if item.get("elapsed_s") is not None else "-"
        detail = item.get("error") or item.get("final_mp4") or "-"
        table.add_row(item["job_id"], f"[{color}]{st}[/{color}]", res_txt, elapsed_txt, detail)
    console.print(table)
    console.print(f"  Batch summary: {summary['summary_json']}")

    if not dry_run and not auto_stop and summary.get("session_started"):
        console.print("[yellow]Colab GPU session left alive (--keep-alive). Run `uv run cineforge stop --all` when done.[/yellow]")
    if not dry_run and summary.get("counts", {}).get("failed", 0) > 0:
        raise typer.Exit(code=1)


# ---------------------------------------------------------------------------
# CineForge v2 commands (Local-First CAS, Vault, routing, doctor/setup, post)
# ---------------------------------------------------------------------------


def _resolve_cli_vault_dir(vault_dir: Optional[Path]) -> Path:
    resolved = vault_dir.expanduser() if vault_dir is not None else get_vault_dir()
    if resolved is None:
        console.print("[red]ERROR:[/red] Set CINEFORGE_VAULT_DIR or pass --vault-dir.")
        raise typer.Exit(code=2)
    return resolved


@app.command("doctor")
def doctor_cmd() -> None:
    """Run zero-side-effect environment checks (required vs optional)."""
    report = run_doctor()
    table = Table(title="CineForge Doctor")
    table.add_column("Scope")
    table.add_column("Component")
    table.add_column("Status")
    table.add_column("Detail")
    for scope, key in (("required", "required"), ("optional", "optional")):
        for item in report[key]:
            style = "green" if item["ok"] else ("red" if scope == "required" else "yellow")
            table.add_row(scope, item["name"], f"[{style}]{item['status']}[/{style}]", item["detail"])
    console.print(table)
    if not report["ok"]:
        raise typer.Exit(code=1)


@app.command("setup")
def setup_cmd(
    component: str = typer.Argument(..., help="Component to initialize or inspect: vault, flow, audio-models."),
) -> None:
    """Scaffold vault directories or print actionable setup commands."""
    try:
        res = setup_component(component)
    except ValueError as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=2)
    console.print(f"{res['component']}: {res['status']} — {res['message']}")
    if res.get("command"):
        console.print(f"  Command: {res['command']}")
    if not res["ok"] and res["status"] != "manual_action_required":
        raise typer.Exit(code=1)


@app.command("route")
def route_cmd(
    task: str = typer.Option("t2v", "--task", help="Task type: t2v, i2v, fl2v, ref2v, char_swap, video_edit, lip_sync, image_gen."),
    aspect: str = typer.Option("9:16", "--aspect", help="Aspect ratio (e.g. 9:16, 16:9, 1:1)."),
    duration: float = typer.Option(5.0, "--duration", help="Shot duration in seconds."),
    real_face: bool = typer.Option(False, "--real-face", help="Input contains local real-face photos."),
    has_ark_asset: bool = typer.Option(False, "--has-ark-asset", help="Private Volcengine asset:// URI is available."),
    lip_sync: bool = typer.Option(False, "--lip-sync", help="Requires external audio-driven lip-sync."),
    ref_voice: bool = typer.Option(False, "--ref-voice", help="Requires reference voice timbre binding."),
    control_3d: bool = typer.Option(False, "--control-3d", help="Requires 3D depth ControlNet blocking."),
    fl_and_ref: bool = typer.Option(False, "--fl-and-ref", help="Requires first/last frame AND reference images together."),
    as_json: bool = typer.Option(False, "--json", help="Emit JSON output."),
) -> None:
    """Recommend eligible video/image providers using deterministic capability rules."""
    query = RouteQuery(
        task_type=task,
        duration_sec=duration,
        aspect=aspect,
        uses_local_real_face=real_face,
        has_ark_private_asset=has_ark_asset,
        needs_first_last_frame=fl_and_ref,
        needs_ref_images=fl_and_ref,
        needs_audio_lip_sync=lip_sync,
        needs_ref_voice_binding=ref_voice,
        needs_3d_control=control_3d,
    )
    recs = recommend_providers(query)
    if as_json:
        typer.echo(json.dumps([r.model_dump(mode="json") for r in recs], ensure_ascii=False, indent=2))
        return
    table = Table(title=f"Provider Route ({task}, {aspect}, {duration:g}s)")
    table.add_column("Provider")
    table.add_column("Mode")
    table.add_column("Eligible")
    table.add_column("Score")
    table.add_column("Est. Cost")
    table.add_column("Reasons / Blockers")
    for rec in recs:
        cost = f"{rec.estimated_cost.amount:g} {rec.estimated_cost.unit}" if rec.estimated_cost else "-"
        note = "; ".join(rec.reasons if rec.eligible else rec.blockers)
        elig = "[green]yes[/green]" if rec.eligible else "[red]no[/red]"
        table.add_row(rec.provider_id, rec.execution_mode, elig, f"{rec.score:g}", cost, note)
    console.print(table)


@app.command("asset-ingest")
def asset_ingest_cmd(
    path: Path = typer.Argument(..., help="Local file path to ingest into CAS + SQLite."),
    kind: str = typer.Option(..., "--kind", help="Asset kind: character, location, prop, voice, lora, keyframe, video_clip, previs, deliverable."),
    asset_id: Optional[str] = typer.Option(None, "--id", help="Optional logical asset_id."),
    title: Optional[str] = typer.Option(None, "--title", help="Optional display title."),
    ip: Optional[str] = typer.Option(None, "--ip", help="Optional IP pack ID."),
    project: Optional[str] = typer.Option(None, "--project", help="Optional story_id or job_id."),
    provider: str = typer.Option("local", "--provider", help="Source provider (local, volcengine, colab_h3, flow, kling, gemini_media)."),
    sync_tier: str = typer.Option("hot", "--sync-tier", help="Vault sync tier: hot, warm, or local_only."),
    model: Optional[str] = typer.Option(None, "--model", help="Optional model ID to record in generation_jobs."),
    cost: Optional[float] = typer.Option(None, "--cost", help="Optional cost amount to record in generation_jobs."),
    cost_unit: Optional[str] = typer.Option(None, "--cost-unit", help="Optional cost unit to record in generation_jobs."),
) -> None:
    """Ingest a local file into the read-only CAS and SQLite catalog."""
    registry = AssetRegistry()
    if ip and registry.store.get_ip_pack(ip) is None:
        registry.store.upsert_ip_pack({"ip_id": ip, "name": ip})
    asset = registry.ingest_asset(
        path,
        kind=kind,
        asset_id=asset_id,
        title=title,
        ip_id=ip,
        project_id=project,
        source_provider=provider,
        sync_tier=sync_tier,
    )
    job = None
    if model is not None or cost is not None or cost_unit is not None:
        job = registry.record_job(
            task_type="image_gen" if kind in ("character", "location", "prop", "keyframe") else "video_gen",
            provider=provider,
            status="succeeded",
            project_id=project,
            model_id=model or "",
            cost_amount=cost,
            cost_unit=cost_unit,
            output_asset_id=asset["asset_id"],
        )
    console.print(f"[green]Ingested:[/green] asset://{asset['asset_id']} (sha256={asset['sha256'][:12]}, tier={asset['sync_tier']})")
    if job is not None:
        console.print(f"  Job recorded: {job['job_id']} ({job['provider']} / {job['model_id'] or '-'})")


@app.command("asset-list")
def asset_list_cmd(
    kind: Optional[str] = typer.Option(None, "--kind", help="Filter by asset kind."),
    ip: Optional[str] = typer.Option(None, "--ip", help="Filter by IP pack ID."),
    project: Optional[str] = typer.Option(None, "--project", help="Filter by project_id."),
    provider: Optional[str] = typer.Option(None, "--provider", help="Filter by source_provider."),
    q: Optional[str] = typer.Option(None, "--q", help="Search asset_id, title, or semantic metadata."),
    sync_tier: Optional[str] = typer.Option(None, "--sync-tier", help="Filter by sync_tier."),
    as_json: bool = typer.Option(False, "--json", help="Emit JSON output."),
) -> None:
    """List assets in the local SQLite catalog."""
    rows = AssetRegistry().store.list_assets(
        kind=kind,
        ip_id=ip,
        project_id=project,
        provider=provider,
        q=q,
        sync_tier=sync_tier,
    )
    if as_json:
        typer.echo(json.dumps(rows, ensure_ascii=False, indent=2))
        return
    table = Table(title=f"Catalog Assets ({len(rows)})")
    table.add_column("Asset ID")
    table.add_column("Kind")
    table.add_column("Provider")
    table.add_column("Project")
    table.add_column("Tier")
    table.add_column("SHA256")
    for row in rows:
        table.add_row(
            row["asset_id"],
            row["kind"],
            row["source_provider"],
            row.get("project_id") or "-",
            row["sync_tier"],
            row["sha256"][:12],
        )
    console.print(table)


@app.command("asset-bind")
def asset_bind_cmd(
    asset_id: str = typer.Argument(..., help="Logical asset_id in catalog.db."),
    provider: str = typer.Option(..., "--provider", help="Remote provider (volcengine, kling, flow, etc.)."),
    remote_kind: str = typer.Option(..., "--remote-kind", help="Remote identifier kind (ark_asset, kling_element, flow_character, etc.)."),
    remote_id: str = typer.Option(..., "--remote-id", help="Remote ID or URI."),
    account_scope: str = typer.Option("default", "--account-scope", help="Account/region scope."),
    expires_at: Optional[str] = typer.Option(None, "--expires-at", help="Optional ISO-8601 expiry timestamp."),
) -> None:
    """Bind a local asset to a remote platform ID stamped with the current content SHA-256."""
    try:
        binding = AssetRegistry().bind_remote(
            asset_id,
            provider=provider,
            remote_kind=remote_kind,
            remote_id=remote_id,
            account_scope=account_scope,
            expires_at=expires_at,
        )
    except KeyError as exc:
        console.print(f"[red]ERROR:[/red] {exc}")
        raise typer.Exit(code=1)
    console.print(
        f"[green]Bound:[/green] {binding['asset_id']} -> {binding['provider']}:{binding['remote_kind']}={binding['remote_id']} "
        f"(sha256={binding['sha256'][:12]})"
    )


@app.command("asset-verify")
def asset_verify_cmd() -> None:
    """Re-hash every blob in LocalCAS and report integrity status."""
    report = LocalCAS(get_data_dir()).verify_all()
    console.print(
        f"CAS verify: checked={report['checked']} ok={report['ok']} corrupted={len(report['corrupted'])}"
    )
    for item in report["corrupted"]:
        console.print(f"  [red]CORRUPTED:[/red] {item}")
    if report["corrupted"]:
        raise typer.Exit(code=1)


@app.command("asset-backfill")
def asset_backfill_cmd(
    workspace_dir: Optional[Path] = typer.Option(None, "--workspace-dir", help="Workspace root containing library/, stories/, swaps/."),
    stories_dir: Optional[Path] = typer.Option(None, "--stories-dir", help="Optional custom stories directory."),
    default_sync_tier: Optional[str] = typer.Option(None, "--default-sync-tier", help="Override inferred sync_tier for newly ingested assets."),
) -> None:
    """Idempotently backfill library/, stories/, and swaps/ media into LocalCAS + SQLite."""
    ws_root = (workspace_dir or Path.cwd()).resolve()
    res = backfill_workspace_to_catalog(
        ws_root,
        get_data_dir(ws_root),
        stories_root=stories_dir,
        default_sync_tier=default_sync_tier,
    )
    console.print(
        f"[green]Backfill complete:[/green] scanned={res['scanned']} ingested={res['ingested']} "
        f"deduplicated={res['deduplicated']} skipped={res['skipped']} total_assets={res['total_assets']}"
    )


@app.command("take-import")
def take_import_cmd(
    path: Path = typer.Argument(..., help="Generated take file to import."),
    project: str = typer.Option(..., "--project", help="Story or job ID."),
    shot: str = typer.Option(..., "--shot", help="Shot ID."),
    provider: str = typer.Option(..., "--provider", help="Provider name (colab_h3, volcengine, flow, kling, etc.)."),
    model: str = typer.Option("", "--model", help="Optional model ID."),
    remote_id: Optional[str] = typer.Option(None, "--remote-id", help="Optional remote task ID."),
    cost: Optional[float] = typer.Option(None, "--cost", help="Optional cost amount."),
    cost_unit: Optional[str] = typer.Option(None, "--cost-unit", help="Optional cost unit."),
    prompt_hash: str = typer.Option("", "--prompt-hash", help="Optional prompt hash."),
    sync_tier: str = typer.Option("warm", "--sync-tier", help="Vault sync tier (hot, warm, local_only)."),
) -> None:
    """Import a generated shot take into CAS + SQLite with job and cost tracking."""
    res = AssetRegistry().import_take(
        path,
        project_id=project,
        shot_id=shot,
        provider=provider,
        model_id=model,
        remote_task_id=remote_id,
        cost_amount=cost,
        cost_unit=cost_unit,
        prompt_hash=prompt_hash,
        sync_tier=sync_tier,
    )
    console.print(
        f"[green]Take imported:[/green] asset://{res['asset']['asset_id']} "
        f"job={res['job']['job_id']} sha256={res['asset']['sha256'][:12]}"
    )


@app.command("sync-push")
def sync_push_cmd(
    vault_dir: Optional[Path] = typer.Option(None, "--vault-dir", help="Local Vault path (defaults to CINEFORGE_VAULT_DIR)."),
    include_warm: bool = typer.Option(False, "--include-warm", help="Also push warm-tier assets."),
    ip: Optional[str] = typer.Option(None, "--ip", help="Filter by IP pack ID."),
    project: Optional[str] = typer.Option(None, "--project", help="Filter by project_id."),
) -> None:
    """Push eligible CAS blobs and split JSON manifests to the Vault."""
    data_dir = get_data_dir()
    vault = LocalPathVault(_resolve_cli_vault_dir(vault_dir))
    res = push_to_vault(
        LocalCAS(data_dir),
        SQLiteStore(get_catalog_db_path(data_dir)),
        vault,
        include_warm=include_warm,
        ip_id=ip,
        project_id=project,
    )
    console.print(
        f"[green]Sync push complete:[/green] assets={res['assets_pushed']} "
        f"blobs_uploaded={res['blobs_uploaded']} blobs_skipped={res['blobs_skipped']} "
        f"ips={res['ips_pushed']} lineage={res['lineage_pushed']} skipped_tier={res['skipped_tier']}"
    )


@app.command("sync-pull")
def sync_pull_cmd(
    vault_dir: Optional[Path] = typer.Option(None, "--vault-dir", help="Local Vault path (defaults to CINEFORGE_VAULT_DIR)."),
    ip: Optional[str] = typer.Option(None, "--ip", help="Filter by IP pack ID."),
    project: Optional[str] = typer.Option(None, "--project", help="Filter by project_id."),
) -> None:
    """Pull CAS blobs and split JSON manifests from the Vault into the local catalog."""
    data_dir = get_data_dir()
    vault = LocalPathVault(_resolve_cli_vault_dir(vault_dir))
    res = pull_from_vault(
        LocalCAS(data_dir),
        SQLiteStore(get_catalog_db_path(data_dir)),
        vault,
        ip_id=ip,
        project_id=project,
    )
    console.print(
        f"[green]Sync pull complete:[/green] assets={res['assets_pulled']} "
        f"blobs_downloaded={res['blobs_downloaded']} blobs_skipped={res['blobs_skipped']} "
        f"ips={res['ips_pulled']} lineage_added={res['lineage_added']}"
    )


@app.command("pack-export")
def pack_export_cmd(
    out: Path = typer.Option(..., "--out", "-o", help="Output .cfpack.zip archive path."),
    ip: Optional[str] = typer.Option(None, "--ip", help="Filter by IP pack ID."),
    project: Optional[str] = typer.Option(None, "--project", help="Filter by project_id."),
) -> None:
    """Export non-local_only assets, IP packs, lineage, and blobs to an offline .cfpack.zip."""
    data_dir = get_data_dir()
    res = export_cfpack(
        LocalCAS(data_dir),
        SQLiteStore(get_catalog_db_path(data_dir)),
        out,
        ip_id=ip,
        project_id=project,
    )
    console.print(
        f"[green]Pack exported:[/green] {out} "
        f"(assets={res['assets_exported']}, blobs={res['blobs_exported']}, ips={res['ip_packs_exported']}, lineage={res['lineage_exported']})"
    )


@app.command("pack-import")
def pack_import_cmd(
    zip_path: Path = typer.Argument(..., help="Input .cfpack.zip archive path."),
) -> None:
    """Import an offline .cfpack.zip archive (deduplicates blobs and strips private bindings)."""
    data_dir = get_data_dir()
    res = import_cfpack(
        LocalCAS(data_dir),
        SQLiteStore(get_catalog_db_path(data_dir)),
        zip_path,
    )
    console.print(
        f"[green]Pack imported:[/green] assets={res['assets_imported']} "
        f"blobs_imported={res['blobs_imported']} blobs_skipped={res['blobs_skipped']} "
        f"bindings_stripped={res['bindings_stripped']}"
    )


@app.command("post-preset")
def post_preset_cmd(
    master_mp4: Path = typer.Argument(..., help="Source master MP4 file."),
    hook_start: float = typer.Option(..., "--hook-start", help="Cold-open hook start time in seconds."),
    hook_duration: float = typer.Option(..., "--hook-duration", help="Cold-open hook duration in seconds."),
    out_dir: Path = typer.Option(..., "--out-dir", help="Output directory for hook and hooked master MP4s."),
    name_prefix: str = typer.Option("master", "--name-prefix", help="Output filename prefix."),
    black_gap: float = typer.Option(0.35, "--black-gap", help="Silent black transition gap in seconds."),
    tail_fade: float = typer.Option(0.8, "--tail-fade", help="Tail audio+video fade-out duration in seconds."),
    outro: Optional[Path] = typer.Option(None, "--outro", help="Optional outro MP4 normalized and concatenated at the end."),
) -> None:
    """Run the reusable hook_and_outro post-production preset."""
    cfg = HookOutroPresetConfig(
        master_mp4=master_mp4,
        hook_start_sec=hook_start,
        hook_duration_sec=hook_duration,
        out_dir=out_dir,
        name_prefix=name_prefix,
        black_gap_sec=black_gap,
        tail_fade_sec=tail_fade,
        outro_mp4=outro,
    )
    res = run_hook_and_outro_preset(cfg)
    console.print(
        f"[green]Post preset complete:[/green] hook={res['hook_mp4']} master={res['master_mp4']} "
        f"(duration={res['duration_sec']}s)"
    )
