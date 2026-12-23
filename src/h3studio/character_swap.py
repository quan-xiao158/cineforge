"""Standalone Wan2.2-Animate video character replacement workflow & Colab GPU orchestrator."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageDraw
from rich.console import Console
from rich.table import Table

from h3studio.colab_bridge import (
    ColabAuthRequiredError,
    ColabCommandError,
    ColabSessionGuard,
    check_auth_nonblocking,
    download_file,
    exec_python_file,
    upload_file,
)
from h3studio.media import (
    extract_multi_keyframes,
    ffmpeg_bin,
    ffprobe_bin,
    file_sha256,
    probe_media,
)
from h3studio.wan_animate import (
    CharacterSwapJob,
    build_wan_animate_comfy_prompt,
    plan_wan_chunks,
    required_wan_weights,
    resolve_wan_dimensions,
    resolve_wan_quant_key,
)
from h3studio.wan_remote_payloads import (
    generate_wan_bootstrap_script,
    generate_wan_render_script,
    generate_wan_voice_swap_script,
)

console = Console()


def parse_point_option(raw: str) -> tuple[float, float]:
    """Parse a normalized 'x,y' coordinate string (0..1) into a float tuple."""
    parts = [p.strip() for p in raw.split(",")]
    if len(parts) != 2:
        raise ValueError(f"Point must be formatted as 'x,y' (e.g. '0.5,0.45'), got '{raw}'.")
    try:
        x, y = float(parts[0]), float(parts[1])
    except ValueError as exc:
        raise ValueError(f"Point coordinates must be numeric ('x,y'), got '{raw}'.") from exc
    if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
        raise ValueError(f"Point coordinates must be normalized in [0, 1], got ({x}, {y}).")
    return (x, y)


def slugify_job_id(video_path: Path, character_path: Path) -> str:
    """Build a safe job_id slug from video and character file stems."""
    raw = f"{video_path.stem}_{character_path.stem}"
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", raw).strip("_-")
    return slug[:64] or "char_swap"


def load_character_swap_job(job_json_path: Path) -> tuple[CharacterSwapJob, Path]:
    """Load and validate a swap_job.json file, returning (CharacterSwapJob, job_dir)."""
    resolved = job_json_path.resolve()
    if not resolved.is_file():
        raise FileNotFoundError(f"Character swap job file not found: {resolved}")
    raw = json.loads(resolved.read_text(encoding="utf-8"))
    job = CharacterSwapJob.model_validate(raw)
    return job, resolved.parent


def init_character_swap_job(
    swaps_root: Path,
    *,
    video_path: Path,
    character_path: Path,
    job_id: Optional[str] = None,
    mode: str = "replace",
    prompt: Optional[str] = None,
    max_side: int = 832,
    fps: int = 16,
    start_sec: float = 0.0,
    duration_sec: Optional[float] = None,
    quant: str = "auto",
    turbo: bool = True,
    relight: Optional[bool] = None,
    relight_strength: float = 0.8,
    seed: int = 42,
    target_point: Optional[tuple[float, float]] = None,
    negative_points: Optional[list[tuple[float, float]]] = None,
    keep_audio: bool = True,
    voice_ref: Optional[Path] = None,
    voice_keep_bg: bool = True,
    voice_steps: int = 25,
    voice_cfg_rate: float = 0.7,
    voice_pitch_shift: int = 0,
    voice_f0_condition: bool = False,
    side_by_side: bool = True,
) -> tuple[CharacterSwapJob, Path]:
    """Create a standalone swap workspace under swaps/<job_id>/ and write swap_job.json."""
    resolved_video = video_path.resolve()
    resolved_char = character_path.resolve()
    if not resolved_video.is_file():
        raise FileNotFoundError(f"Source video not found: {resolved_video}")
    if not resolved_char.is_file():
        raise FileNotFoundError(f"Reference character image not found: {resolved_char}")
    resolved_voice: Optional[Path] = None
    if voice_ref is not None:
        resolved_voice = voice_ref.resolve()
        if not resolved_voice.is_file():
            raise FileNotFoundError(f"Voice reference file not found: {resolved_voice}")

    jid = job_id or slugify_job_id(resolved_video, resolved_char)
    kwargs: dict[str, Any] = {
        "job_id": jid,
        "video": str(resolved_video),
        "character": str(resolved_char),
        "mode": mode,
        "max_side": max_side,
        "fps": fps,
        "start_sec": start_sec,
        "duration_sec": duration_sec,
        "quant": quant,
        "turbo": turbo,
        "relight": relight,
        "relight_strength": relight_strength,
        "seed": seed,
        "target_point": target_point,
        "negative_points": negative_points or [],
        "keep_audio": keep_audio,
        "voice_ref": str(resolved_voice) if resolved_voice is not None else None,
        "voice_keep_bg": voice_keep_bg,
        "voice_steps": voice_steps,
        "voice_cfg_rate": voice_cfg_rate,
        "voice_pitch_shift": voice_pitch_shift,
        "voice_f0_condition": voice_f0_condition,
        "side_by_side": side_by_side,
    }
    if prompt is not None:
        kwargs["prompt"] = prompt

    # Validate before creating workspace directories to prevent stray folders on invalid input.
    job = CharacterSwapJob(**kwargs)
    job_dir = (swaps_root / job.job_id).resolve()
    for sub in ("inputs", "renders", "review", "final", ".build"):
        (job_dir / sub).mkdir(parents=True, exist_ok=True)

    job_json = job_dir / "swap_job.json"
    job_json.write_text(
        json.dumps(job.model_dump(mode="json"), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return job, job_dir


def normalize_character_image(src_image: Path, out_png: Path) -> Path:
    """Convert any reference character image to clean RGB PNG for ComfyUI."""
    if not src_image.is_file():
        raise FileNotFoundError(f"Reference character image not found: {src_image}")
    out_png.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src_image) as img:
        rgb = img.convert("RGB")
        rgb.save(out_png, format="PNG")
    return out_png


def normalize_voice_reference(
    src_voice: Path,
    out_wav: Path,
    *,
    sample_rate: int = 24000,
    max_sec: float = 30.0,
) -> Path:
    """Extract and normalize any reference audio/video clip into a clean mono PCM16 WAV for Seed-VC."""
    if not src_voice.is_file():
        raise FileNotFoundError(f"Voice reference file not found: {src_voice}")
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(src_voice),
        "-t",
        f"{max_sec:.2f}",
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(int(sample_rate)),
        "-acodec",
        "pcm_s16le",
        str(out_wav),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0 or not out_wav.is_file() or out_wav.stat().st_size == 0:
        raise RuntimeError(
            f"Failed to normalize voice reference '{src_voice}' to WAV:\n{res.stderr.strip()}"
        )
    return out_wav


def _count_video_frames(video_path: Path, fallback_fps: int) -> int:
    info = probe_media(video_path)
    if info.get("nb_frames"):
        return int(info["nb_frames"])
    res = subprocess.run(
        [
            ffprobe_bin(),
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_frames",
            "-of",
            "default=nokey=1:noprint_wrappers=1",
            str(video_path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode == 0 and res.stdout.strip().isdigit():
        return int(res.stdout.strip())
    return max(1, int(round(float(info.get("duration") or 1.0) * fallback_fps)))


def prepare_source_video(
    src_video: Path,
    out_mp4: Path,
    *,
    width: int,
    height: int,
    fps: int,
    start_sec: float = 0.0,
    duration_sec: Optional[float] = None,
) -> dict[str, Any]:
    """Trim, center-crop/scale to exact Wan2.2 dimensions, and resample FPS cleanly via ffmpeg."""
    if not src_video.is_file():
        raise FileNotFoundError(f"Source video not found: {src_video}")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    src_info = probe_media(src_video)

    cmd: list[str] = [ffmpeg_bin(), "-y"]
    if start_sec > 0:
        cmd.extend(["-ss", f"{start_sec:.3f}"])
    cmd.extend(["-i", str(src_video)])
    if duration_sec is not None:
        cmd.extend(["-t", f"{duration_sec:.3f}"])

    vf = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1,fps={fps},format=yuv420p"
    )
    cmd.extend(
        [
            "-vf",
            vf,
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
        ]
    )
    if src_info["has_audio"]:
        cmd.extend(["-c:a", "aac", "-b:a", "192k"])
    else:
        cmd.append("-an")
    cmd.extend(["-movflags", "+faststart", str(out_mp4)])
    subprocess.run(cmd, capture_output=True, text=True, check=True)

    prepared_info = probe_media(out_mp4)
    total_frames = _count_video_frames(out_mp4, fallback_fps=fps)
    return {
        "path": out_mp4,
        "width": int(prepared_info["width"]),
        "height": int(prepared_info["height"]),
        "duration": float(prepared_info["duration"]),
        "total_frames": int(total_frames),
        "has_audio": bool(prepared_info["has_audio"]),
    }


def mux_original_audio(
    rendered_video: Path,
    prepared_source: Path,
    output_mp4: Path,
    *,
    keep_audio: bool = True,
    override_audio: Optional[Path] = None,
) -> Path:
    """Attach original or voice-swapped audio onto rendered video, or strip audio when keep_audio=False."""
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    if not keep_audio:
        rendered_info = probe_media(rendered_video)
        if not rendered_info["has_audio"]:
            shutil.copy2(rendered_video, output_mp4)
            return output_mp4
        cmd = [
            ffmpeg_bin(),
            "-y",
            "-i",
            str(rendered_video),
            "-c:v",
            "copy",
            "-an",
            "-movflags",
            "+faststart",
            str(output_mp4),
        ]
        subprocess.run(cmd, capture_output=True, text=True, check=True)
        return output_mp4

    audio_input: Optional[Path] = None
    if override_audio is not None:
        if not override_audio.is_file():
            raise FileNotFoundError(f"Override audio file not found: {override_audio}")
        audio_input = override_audio
    else:
        src_info = probe_media(prepared_source)
        if src_info["has_audio"]:
            audio_input = prepared_source

    if audio_input is None:
        shutil.copy2(rendered_video, output_mp4)
        return output_mp4

    cmd = [
        ffmpeg_bin(),
        "-y",
        "-i",
        str(rendered_video),
        "-i",
        str(audio_input),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        str(output_mp4),
    ]
    subprocess.run(cmd, capture_output=True, text=True, check=True)
    return output_mp4


def build_swap_review_artifacts(
    prepared_source: Path,
    final_video: Path,
    review_dir: Path,
    job_id: str,
    *,
    side_by_side: bool = True,
) -> dict[str, Optional[Path]]:
    """Build side-by-side comparison MP4 and 2-row visual QC contact sheet PNG."""
    review_dir.mkdir(parents=True, exist_ok=True)
    compare_mp4: Optional[Path] = None

    if side_by_side:
        compare_mp4 = review_dir / f"{job_id}_compare.mp4"
        final_info = probe_media(final_video)
        cmd = [
            ffmpeg_bin(),
            "-y",
            "-i",
            str(prepared_source),
            "-i",
            str(final_video),
            "-filter_complex",
            "[0:v][1:v]scale2ref=w=iw:h=ih[v0][v1];[v0][v1]hstack=inputs=2[v]",
            "-map",
            "[v]",
        ]
        if final_info["has_audio"]:
            cmd.extend(["-map", "1:a:0", "-c:a", "aac", "-b:a", "192k"])
        else:
            cmd.append("-an")
        cmd.extend(
            [
                "-c:v",
                "libx264",
                "-crf",
                "18",
                "-preset",
                "fast",
                "-pix_fmt",
                "yuv420p",
                "-shortest",
                "-movflags",
                "+faststart",
                str(compare_mp4),
            ]
        )
        subprocess.run(cmd, capture_output=True, text=True, check=True)

    # 4-column x 2-row contact sheet (top: source, bottom: character swapped)
    tmp_kf = review_dir / ".kf_tmp"
    src_kfs = extract_multi_keyframes(prepared_source, tmp_kf, f"{job_id}_src", count=4)
    out_kfs = extract_multi_keyframes(final_video, tmp_kf, f"{job_id}_out", count=4)
    contact_png = review_dir / f"{job_id}_contact.png"

    tile_w = 320
    with Image.open(src_kfs[0]) as sample:
        tile_h = max(120, int(round(tile_w * (sample.height / float(max(1, sample.width))))))
    header_h = 28
    pad = 8
    cols = len(src_kfs)
    canvas_w = cols * tile_w + (cols + 1) * pad
    canvas_h = 2 * (tile_h + header_h) + 3 * pad
    sheet = Image.new("RGB", (canvas_w, canvas_h), color=(18, 18, 22))
    draw = ImageDraw.Draw(sheet)

    for row_idx, (label, paths) in enumerate((("SOURCE", src_kfs), ("SWAPPED", out_kfs))):
        y_top = pad + row_idx * (tile_h + header_h + pad)
        for col_idx, p in enumerate(paths):
            x_left = pad + col_idx * (tile_w + pad)
            draw.text((x_left + 4, y_top + 6), f"{label} #{col_idx + 1}", fill=(235, 235, 240))
            with Image.open(p) as im:
                thumb = im.convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
                sheet.paste(thumb, (x_left, y_top + header_h))

    sheet.save(contact_png, format="PNG")
    shutil.rmtree(tmp_kf, ignore_errors=True)
    return {"compare_mp4": compare_mp4, "contact_png": contact_png}


def _estimate_source_clip(job: CharacterSwapJob, job_dir: Path) -> dict[str, Any]:
    src_video = job.resolve_path(job_dir, job.video)
    src_char = job.resolve_path(job_dir, job.character)
    if not src_video.is_file():
        raise FileNotFoundError(f"Source video not found: {src_video}")
    if not src_char.is_file():
        raise FileNotFoundError(f"Reference character image not found: {src_char}")
    src_voice: Optional[Path] = None
    if job.voice_ref is not None:
        src_voice = job.resolve_path(job_dir, job.voice_ref)
        if not src_voice.is_file():
            raise FileNotFoundError(f"Voice reference file not found: {src_voice}")

    info = probe_media(src_video)
    width, height = resolve_wan_dimensions(
        int(info["width"]),
        int(info["height"]),
        width=job.width,
        height=job.height,
        max_side=job.max_side,
    )
    src_dur = float(info["duration"])
    if job.start_sec >= src_dur:
        raise ValueError(
            f"start_sec ({job.start_sec:.2f}s) must be less than source video duration ({src_dur:.2f}s)."
        )
    avail_dur = max(0.2, src_dur - float(job.start_sec))
    eff_dur = min(avail_dur, float(job.duration_sec)) if job.duration_sec is not None else avail_dur
    est_frames = max(5, int(round(eff_dur * job.fps)))
    return {
        "src_video": src_video,
        "src_char": src_char,
        "src_voice": src_voice,
        "width": width,
        "height": height,
        "duration_sec": eff_dur,
        "total_frames": est_frames,
        "has_audio": bool(info["has_audio"]),
    }


def print_character_swap_summary(
    job: CharacterSwapJob,
    *,
    width: int,
    height: int,
    total_frames: int,
    duration_sec: float,
    has_audio: bool,
    gpu: str,
) -> None:
    """Print a concise Rich summary table for a Wan2.2-Animate character swap job."""
    chunks = plan_wan_chunks(
        total_frames,
        chunk_frames=job.chunk_frames,
        overlap_frames=job.overlap_frames,
    )
    table = Table(title=f"Wan2.2-Animate Character Swap: {job.job_id}")
    table.add_column("Field", style="cyan", no_wrap=True)
    table.add_column("Value", style="green")
    table.add_row("Mode", f"{job.mode} ({'keep background + SAM2' if job.mode == 'replace' else 'motion transfer / new scene'})")
    table.add_row("GPU / Quant", f"{gpu.upper()} / {job.quant}")
    table.add_row("Resolution & FPS", f"{width}x{height} @ {job.fps}fps ({duration_sec:.2f}s, {total_frames} frames)")
    table.add_row("Sliding Window Chunks", f"{len(chunks)} chunk(s) (chunk={job.chunk_frames}f, overlap={job.overlap_frames}f)")
    table.add_row("Sampling", f"turbo={job.turbo} (steps={job.effective_steps()}, cfg={job.effective_cfg()}, shift={job.shift})")
    table.add_row(
        "Relighting LoRA",
        f"{'enabled' if job.effective_relight() else 'disabled'} (strength={job.relight_strength:.2f})",
    )
    if job.mode == "replace":
        pt_desc = (
            f"normalized {job.target_point}"
            if job.target_point is not None
            else "auto-detect protagonist on frame 0"
        )
        table.add_row("Target Mask Anchor", f"{pt_desc} (SAM2={job.sam2_model}, block={job.mask_block_size}px)")
    if job.voice_ref is not None and has_audio:
        v_mode = "singing (f0 44kHz)" if job.voice_f0_condition else "speech (22kHz)"
        bg_desc = "Demucs keep BGM" if job.voice_keep_bg else "full-track VC"
        table.add_row(
            "Audio / Voice Swap",
            f"Colab GPU Seed-VC ({v_mode}, {bg_desc}, steps={job.voice_steps}, ref={Path(job.voice_ref).name})",
        )
    elif job.voice_ref is not None and not has_audio:
        table.add_row("Audio / Voice Swap", "source video has no audio track (voice swap skipped)")
    else:
        table.add_row("Audio", "preserve original audio" if (job.keep_audio and has_audio) else "silent")
    console.print(table)


def _weights_by_quant(job: CharacterSwapJob) -> dict[str, list[dict[str, str]]]:
    return {q: required_wan_weights(job, q) for q in ("fp8", "bf16", "int8")}


def dry_run_character_swap(
    job: CharacterSwapJob,
    job_dir: Path,
    *,
    gpu: str = "G4",
) -> dict[str, Any]:
    """Validate inputs, resolve dimensions & chunks, and emit .build/ scripts without allocating GPU."""
    meta = _estimate_source_clip(job, job_dir)
    build_dir = job_dir / ".build"
    build_dir.mkdir(parents=True, exist_ok=True)

    preview_quant = "bf16" if job.quant == "auto" and gpu.upper() in ("G4", "A100", "H100") else resolve_wan_quant_key(job.quant)
    bootstrap_py = build_dir / "wan_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_bootstrap_script(
            job.quant,
            _weights_by_quant(job),
            need_sam2=(job.mode == "replace"),
        ),
        encoding="utf-8",
    )

    remote_vid = f"{job.job_id}_source.mp4"
    remote_char = f"{job.job_id}_character.png"
    will_swap_voice = bool(job.voice_ref is not None and meta["has_audio"])
    graph = build_wan_animate_comfy_prompt(
        job,
        quant=preview_quant,
        remote_video=remote_vid,
        remote_character=remote_char,
        width=meta["width"],
        height=meta["height"],
        total_frames=meta["total_frames"],
        has_audio=bool(meta["has_audio"] and job.keep_audio and not will_swap_voice),
    )
    graph_json = build_dir / "wan_graph.json"
    graph_json.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    render_py = build_dir / "wan_render.py"
    render_py.write_text(
        generate_wan_render_script(
            job.job_id,
            graph,
            remote_video_name=remote_vid,
            width=meta["width"],
            height=meta["height"],
            auto_detect_target=(job.mode == "replace" and job.target_point is None),
            attempt_id="dryrun",
        ),
        encoding="utf-8",
    )

    voice_swap_py: Optional[Path] = None
    if will_swap_voice:
        voice_swap_py = build_dir / "wan_voice_swap.py"
        voice_swap_py.write_text(
            generate_wan_voice_swap_script(
                job.job_id,
                remote_video_name=remote_vid,
                remote_voice_ref_path=f"/content/ComfyUI/input/{job.job_id}_voice_ref.wav",
                keep_bg=job.voice_keep_bg,
                steps=job.voice_steps,
                cfg_rate=job.voice_cfg_rate,
                pitch_shift=job.voice_pitch_shift,
                f0_condition=job.voice_f0_condition,
            ),
            encoding="utf-8",
        )

    print_character_swap_summary(
        job,
        width=meta["width"],
        height=meta["height"],
        total_frames=meta["total_frames"],
        duration_sec=meta["duration_sec"],
        has_audio=meta["has_audio"],
        gpu=gpu,
    )
    chunks = plan_wan_chunks(
        meta["total_frames"],
        chunk_frames=job.chunk_frames,
        overlap_frames=job.overlap_frames,
    )
    return {
        "job_id": job.job_id,
        "job_dir": str(job_dir),
        "mode": job.mode,
        "width": meta["width"],
        "height": meta["height"],
        "total_frames": meta["total_frames"],
        "chunks": len(chunks),
        "preview_quant": preview_quant,
        "voice_swap_enabled": will_swap_voice,
        "bootstrap_script": str(bootstrap_py),
        "graph_json": str(graph_json),
        "render_script": str(render_py),
        "voice_swap_script": str(voice_swap_py) if voice_swap_py else None,
    }


def _parse_marker_json(stdout: str, prefix: str) -> Optional[dict[str, Any]]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            try:
                return json.loads(line.split("=", 1)[1].strip())
            except Exception:
                return None
    return None


def _parse_marker_value(stdout: str, prefix: str) -> Optional[str]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            return line.split("=", 1)[1].strip()
    return None


def run_character_swap(
    job: CharacterSwapJob,
    job_dir: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "wan-animate",
    dry_run: bool = False,
    quant_override: Optional[str] = None,
    turbo_override: Optional[bool] = None,
    max_wait_sec: int = 3600,
) -> dict[str, Any]:
    """Execute end-to-end Wan2.2-Animate character replacement on Colab GPU (G4 / A100 / H100)."""
    effective_job = job.model_copy(
        update={
            "quant": quant_override if quant_override is not None else job.quant,
            "turbo": turbo_override if turbo_override is not None else job.turbo,
        }
    )

    if dry_run:
        return dry_run_character_swap(effective_job, job_dir, gpu=gpu)

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    meta = _estimate_source_clip(effective_job, job_dir)
    inputs_dir = job_dir / "inputs"
    renders_dir = job_dir / "renders"
    review_dir = job_dir / "review"
    final_dir = job_dir / "final"
    build_dir = job_dir / ".build"
    for d in (inputs_dir, renders_dir, review_dir, final_dir, build_dir):
        d.mkdir(parents=True, exist_ok=True)

    console.print("[cyan]Preparing normalized source video and character image locally...[/cyan]")
    prepared_video_path = inputs_dir / f"{effective_job.job_id}_prepared.mp4"
    prepared_char_path = inputs_dir / f"{effective_job.job_id}_character.png"

    normalize_character_image(meta["src_char"], prepared_char_path)
    prep = prepare_source_video(
        meta["src_video"],
        prepared_video_path,
        width=meta["width"],
        height=meta["height"],
        fps=effective_job.fps,
        start_sec=effective_job.start_sec,
        duration_sec=effective_job.duration_sec,
    )

    will_swap_voice = bool(meta["src_voice"] is not None and prep["has_audio"])
    prepared_voice_ref_path: Optional[Path] = None
    if meta["src_voice"] is not None and not prep["has_audio"]:
        console.print("[yellow]WARN: Source video has no audio track; skipping Colab voice swap.[/yellow]")
    elif will_swap_voice:
        prepared_voice_ref_path = inputs_dir / f"{effective_job.job_id}_voice_ref.wav"
        normalize_voice_reference(
            meta["src_voice"],
            prepared_voice_ref_path,
            sample_rate=44100 if effective_job.voice_f0_condition else 24000,
        )

    print_character_swap_summary(
        effective_job,
        width=prep["width"],
        height=prep["height"],
        total_frames=prep["total_frames"],
        duration_sec=prep["duration"],
        has_audio=prep["has_audio"],
        gpu=gpu,
    )

    bootstrap_py = build_dir / "wan_bootstrap.py"
    bootstrap_py.write_text(
        generate_wan_bootstrap_script(
            effective_job.quant,
            _weights_by_quant(effective_job),
            need_sam2=(effective_job.mode == "replace"),
        ),
        encoding="utf-8",
    )

    t0 = time.time()
    detected_target: Optional[dict[str, Any]] = None
    raw_render_mp4 = renders_dir / f"{effective_job.job_id}_raw.mp4"
    swapped_audio_wav: Optional[Path] = None

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        console.print("[cyan]Bootstrapping ComfyUI + Wan2.2-Animate-14B weights & custom nodes...[/cyan]")
        boot_res = exec_python_file(session_name, bootstrap_py, timeout=2400)
        boot_state = _parse_marker_json(boot_res.stdout, "WAN_BOOTSTRAP_STATE=")
        if not boot_state:
            raise ColabCommandError(
                f"Wan bootstrap did not emit WAN_BOOTSTRAP_STATE.\nSTDOUT:\n{boot_res.stdout}\nSTDERR:\n{boot_res.stderr}"
            )

        effective_quant = str(boot_state["effective_quant"])
        save_video_info = boot_state.get("save_video_info") or {}
        console.print(
            f"[green]Remote Wan2.2-Animate ready:[/green] {boot_state.get('gpu_name')} "
            f"({boot_state.get('vram_gb')}GB) | quant={effective_quant}"
        )

        remote_vid_name = f"wan_{effective_job.job_id}_source.mp4"
        remote_char_name = f"wan_{effective_job.job_id}_char.png"
        upload_file(session_name, prepared_video_path, f"/content/ComfyUI/input/{remote_vid_name}")
        upload_file(session_name, prepared_char_path, f"/content/ComfyUI/input/{remote_char_name}")

        graph = build_wan_animate_comfy_prompt(
            effective_job,
            quant=effective_quant,
            remote_video=remote_vid_name,
            remote_character=remote_char_name,
            width=prep["width"],
            height=prep["height"],
            total_frames=prep["total_frames"],
            has_audio=bool(prep["has_audio"] and effective_job.keep_audio and not will_swap_voice),
            object_info=save_video_info,
        )
        (build_dir / "wan_graph.json").write_text(
            json.dumps(graph, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        attempt_id = uuid.uuid4().hex[:10]
        render_py = build_dir / "wan_render.py"
        render_py.write_text(
            generate_wan_render_script(
                effective_job.job_id,
                graph,
                remote_video_name=remote_vid_name,
                width=prep["width"],
                height=prep["height"],
                auto_detect_target=(effective_job.mode == "replace" and effective_job.target_point is None),
                attempt_id=attempt_id,
                poll_window_sec=90,
            ),
            encoding="utf-8",
        )

        console.print("[cyan]Submitting Wan2.2-Animate job to ComfyUI (reconnect-safe polling)...[/cyan]")
        deadline = time.time() + max_wait_sec
        remote_out_path: Optional[str] = None
        while time.time() < deadline:
            r_res = exec_python_file(session_name, render_py, timeout=180)
            pt_info = _parse_marker_json(r_res.stdout, "WAN_TARGET_POINT=")
            if pt_info:
                detected_target = pt_info
                console.print(f"[dim]Auto-detected protagonist point: {pt_info}[/dim]")
            done_val = _parse_marker_value(r_res.stdout, "WAN_RENDER_DONE=")
            if done_val:
                remote_out_path = done_val
                break
            running_val = _parse_marker_value(r_res.stdout, "WAN_RENDER_RUNNING=")
            if running_val:
                console.print(f"[dim]Wan2.2-Animate running: {running_val}[/dim]")
                continue
            raise ColabCommandError(
                f"Unexpected Wan render output (no DONE/RUNNING marker).\nSTDOUT:\n{r_res.stdout}\nSTDERR:\n{r_res.stderr}"
            )

        if not remote_out_path:
            raise ColabCommandError(
                f"Wan2.2-Animate job '{effective_job.job_id}' exceeded max_wait_sec={max_wait_sec}s."
            )

        console.print(f"[cyan]Downloading rendered video from {remote_out_path}...[/cyan]")
        download_file(session_name, remote_out_path, raw_render_mp4)

        if will_swap_voice and prepared_voice_ref_path is not None:
            remote_voice_path = f"/content/ComfyUI/input/wan_{effective_job.job_id}_voice_ref.wav"
            upload_file(session_name, prepared_voice_ref_path, remote_voice_path)
            voice_swap_py = build_dir / "wan_voice_swap.py"
            voice_swap_py.write_text(
                generate_wan_voice_swap_script(
                    effective_job.job_id,
                    remote_video_name=remote_vid_name,
                    remote_voice_ref_path=remote_voice_path,
                    keep_bg=effective_job.voice_keep_bg,
                    steps=effective_job.voice_steps,
                    cfg_rate=effective_job.voice_cfg_rate,
                    pitch_shift=effective_job.voice_pitch_shift,
                    f0_condition=effective_job.voice_f0_condition,
                ),
                encoding="utf-8",
            )
            console.print("[cyan]Running one-stop Colab GPU voice swap (Demucs + Seed-VC)...[/cyan]")
            v_res = exec_python_file(session_name, voice_swap_py, timeout=900)
            remote_audio_out = _parse_marker_value(v_res.stdout, "WAN_VOICE_SWAP_DONE=")
            if not remote_audio_out:
                raise ColabCommandError(
                    f"Colab voice swap did not emit WAN_VOICE_SWAP_DONE.\nSTDOUT:\n{v_res.stdout}\nSTDERR:\n{v_res.stderr}"
                )
            swapped_audio_wav = renders_dir / f"{effective_job.job_id}_swapped_audio.wav"
            download_file(session_name, remote_audio_out, swapped_audio_wav)

    final_mp4 = final_dir / f"{effective_job.job_id}.mp4"
    mux_original_audio(
        raw_render_mp4,
        prepared_video_path,
        final_mp4,
        keep_audio=effective_job.keep_audio,
        override_audio=swapped_audio_wav,
    )
    review = build_swap_review_artifacts(
        prepared_video_path,
        final_mp4,
        review_dir,
        effective_job.job_id,
        side_by_side=effective_job.side_by_side,
    )

    elapsed_sec = round(time.time() - t0, 2)
    chunks = plan_wan_chunks(
        prep["total_frames"],
        chunk_frames=effective_job.chunk_frames,
        overlap_frames=effective_job.overlap_frames,
    )
    manifest: dict[str, Any] = {
        "job_id": effective_job.job_id,
        "engine": "wan2.2-animate-14b",
        "mode": effective_job.mode,
        "gpu_requested": gpu,
        "gpu_allocated": guard.allocated_gpu or gpu,
        "effective_quant": effective_quant,
        "width": prep["width"],
        "height": prep["height"],
        "fps": effective_job.fps,
        "total_frames": prep["total_frames"],
        "chunks": len(chunks),
        "turbo": effective_job.turbo,
        "relight": effective_job.effective_relight(),
        "voice_swapped": swapped_audio_wav is not None,
        "voice_ref": effective_job.voice_ref,
        "voice_keep_bg": effective_job.voice_keep_bg if swapped_audio_wav is not None else None,
        "swapped_audio_wav": str(swapped_audio_wav) if swapped_audio_wav else None,
        "detected_target_point": detected_target,
        "elapsed_sec": elapsed_sec,
        "final_mp4": str(final_mp4),
        "final_sha256": file_sha256(final_mp4),
        "compare_mp4": str(review["compare_mp4"]) if review["compare_mp4"] else None,
        "contact_png": str(review["contact_png"]) if review["contact_png"] else None,
    }
    manifest_path = final_dir / "swap_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest
