"""Typer CLI entry point for CineForge (Dual-Backend: Volcengine Ark + Colab GPU)."""

from __future__ import annotations

from pathlib import Path
from typing import Literal, Optional

import typer
from rich.console import Console
from rich.table import Table

from h3studio.blender_previs import check_blender_version
from h3studio.colab_bridge import (
    ColabAuthRequiredError,
    check_auth_nonblocking,
    list_sessions_raw,
    login_interactive,
    stop_all_sessions,
    stop_session,
)
from h3studio.config import load_dotenv_if_present
from h3studio.media import extract_frame, generate_keyframe, stitch_videos
from h3studio.pipeline import (
    build_story_previs,
    dry_run_storyboard,
    init_story_project,
    load_storyboard,
    print_storyboard_summary,
    render_storyboard,
)
from h3studio.review import inspect_storyboard_renders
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

    console.print(
        "\n[bold]Colab GPU Backend (--backend colab_h3):[/bold] Open-weights [cyan]MiniMax-H3[/cyan] (t2va / fl2va / ref2va + Blender Depth ControlNet) on G4/A100/H100."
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


@app.command("generate-keyframe")
def generate_keyframe_cmd(
    prompt: str = typer.Option(..., "--prompt", "-p", help="Image generation prompt."),
    out: Path = typer.Option(..., "--out", "-o", help="Output PNG path."),
    ref: list[Path] = typer.Option([], "--ref", help="Optional reference image path(s)."),
    provider: Literal["auto", "volcengine", "gemini"] = typer.Option("auto", "--provider", help="Image API provider: auto, volcengine, or gemini."),
    model: Optional[str] = typer.Option(None, "--model", help="Model alias or ID (e.g. seedream-5.5 or gemini-2.5-flash-image)."),
    size: str = typer.Option("2K", "--size", help="Image size for Seedream (e.g. 2K, 1K, 1280x720)."),
) -> None:
    """Generate a keyframe image using Volcengine Seedream or Gemini Image API."""
    result = generate_keyframe(
        prompt,
        out,
        ref_images=ref or None,
        provider=provider,
        model=model,
        size=size,
    )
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
