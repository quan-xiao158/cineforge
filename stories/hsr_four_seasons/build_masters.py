"""Build HSR Four Seasons 1080p Masters:
  1. hsr_four_seasons_1080p_native.mp4       — clean seamless dark-tunnel stitch (~29.8s, -14 LUFS)
  2. hsr_four_seasons_1080p_300kmh_glassfx.mp4 — window-masked exterior glass particles
                                                 (Sakura / Rain / Maple / Golden Spindrift Snow)
                                                 + selective Rizhao Jinshan golden highlight grade
                                                 + 1.55x high-speed Fuxing boost (~19.2s, -14 LUFS)
"""

from __future__ import annotations

import math
import os
import random
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent
RENDERS = ROOT / "renders"
DELIVERABLES = ROOT / "deliverables"
WORK = ROOT / ".build"

W, H, FPS = 1920, 1080, 24

# Exact trim / crossfade geometry verified by 4x isolated subagent QC (all clips 8.000s)
CLIPS = [
    {"name": "spring", "file": RENDERS / "clip_01_spring.mp4", "ss": 0.0, "dur": 8.0, "fx_on": 1.15, "fx_off": 6.45},
    {"name": "summer", "file": RENDERS / "clip_02_summer.mp4", "ss": 0.0, "dur": 8.0, "fx_on": 1.00, "fx_off": 6.40},
    {"name": "autumn", "file": RENDERS / "clip_03_autumn.mp4", "ss": 0.9, "dur": 7.1, "fx_on": 1.15, "fx_off": 5.85},  # relative to ss=0.9
    {"name": "winter", "file": RENDERS / "clip_04_winter.mp4", "ss": 0.0, "dur": 8.0, "fx_on": 1.35, "fx_off": 8.00},
]
XFADE_DURS = [0.35, 0.45, 0.45]  # Spring->Summer, Summer->Autumn, Autumn->Winter
SPEED_BOOST = 1.55


def build_cr400_glass_mask(inset_px: int = 8) -> np.ndarray:
    """Anti-aliased [0..1] float mask strictly inside the CR400 main panoramic glass pane."""
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    # Inset cleanly inside the black rubber gasket verified on cr400_coord_grid.jpg
    main_poly = [
        (1042, 0),
        (900, 96),
        (806, 154),
        (766, 200),
        (748, 248),
        (744, 294),
        (744, 694),
        (756, 748),
        (788, 796),
        (846, 836),
        (1505, 1080),
        (1920, 1080),
        (1920, 0),
    ]
    d.polygon(main_poly, fill=255)
    if inset_px > 0:
        mask = mask.filter(ImageFilter.MinFilter(inset_px * 2 - 1 if inset_px % 2 == 1 else inset_px * 2 + 1))
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.5))
    return np.asarray(mask, dtype=np.float32) / 255.0


def gate_alpha(t: float, t_on: float, t_off: float, fade_in: float = 0.35, fade_out: float = 0.25) -> float:
    if t <= t_on or t >= t_off + fade_out:
        return 0.0
    a = 1.0
    if t < t_on + fade_in:
        a = min(a, (t - t_on) / fade_in)
    if t > t_off - fade_out and t_off < 7.95:
        a = min(a, max(0.0, (t_off - t) / fade_out))
    return max(0.0, min(1.0, a))


def make_petal_sprite(kind: str, size: int, angle_deg: float, rng: random.Random) -> Image.Image:
    """Create a realistic directional-motion-blurred sprite for exterior glass grazing."""
    canvas_w = int(size * 3.8)
    canvas_h = int(size * 1.8)
    img = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = canvas_w // 2, canvas_h // 2

    if kind == "sakura":
        # Delicate blush-pink oval cherry petal with tiny notch
        r = size * 0.42
        pts = []
        for i in range(16):
            th = (i / 16.0) * 2 * math.pi
            rx = r * (1.28 + 0.14 * math.cos(th))
            ry = r * (0.76 + 0.08 * math.sin(2 * th))
            if abs(th - 0.0) < 0.25:
                rx *= 0.78
            pts.append((cx + rx * math.cos(th), cy + ry * math.sin(th)))
        col = (rng.randint(248, 255), rng.randint(196, 222), rng.randint(212, 232), rng.randint(195, 240))
        d.polygon(pts, fill=col)
        # Soft directional blur trail along horizontal airflow
        img = img.rotate(angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
        arr = np.asarray(img, dtype=np.float32)
        # 1D horizontal motion blur simulating high-speed glass skim
        k = max(5, int(size * 0.65))
        kernel = np.zeros((1, k), dtype=np.float32)
        kernel[0, :] = np.linspace(0.2, 1.0, k)
        kernel /= kernel.sum()
        blurred = np.zeros_like(arr)
        pad = k // 2
        padded = np.pad(arr, ((0, 0), (pad, pad), (0, 0)), mode="constant")
        for dx in range(k):
            blurred += padded[:, dx : dx + arr.shape[1], :] * kernel[0, dx]
        img = Image.fromarray(np.clip(blurred, 0, 255).astype(np.uint8), "RGBA")
        return img.filter(ImageFilter.GaussianBlur(radius=0.8))

    if kind == "maple":
        # Classic crisp scarlet-orange five-pointed maple leaf silhouette
        r = size * 0.46
        pts = []
        lobes = [(-1.35, 0.78), (-0.75, 0.34), (-0.42, 0.98), (0.0, 0.40), (0.0, 1.15),
                 (0.0, 0.40), (0.42, 0.98), (0.75, 0.34), (1.35, 0.78), (0.90, 0.16),
                 (0.20, -0.35), (0.0, -0.45), (-0.20, -0.35), (-0.90, 0.16)]
        # Build clean symmetric maple leaf
        for i in range(10):
            ang = -math.pi / 2 + i * (2 * math.pi / 10)
            rad = r * (1.15 if i % 2 == 0 else 0.46)
            if i == 5:
                rad = r * 0.38
            pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
        palette = [(218, 46, 28, 232), (235, 86, 30, 225), (195, 32, 24, 238), (242, 128, 36, 218)]
        d.polygon(pts, fill=rng.choice(palette))
        img = img.rotate(angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
        arr = np.asarray(img, dtype=np.float32)
        k = max(7, int(size * 0.55))
        kernel = np.linspace(0.25, 1.0, k).astype(np.float32)
        kernel /= kernel.sum()
        blurred = np.zeros_like(arr)
        pad = k // 2
        padded = np.pad(arr, ((0, 0), (pad, pad), (0, 0)), mode="constant")
        for dx in range(k):
            blurred += padded[:, dx : dx + arr.shape[1], :] * kernel[dx]
        return Image.fromarray(np.clip(blurred, 0, 255).astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(radius=0.7))

    if kind == "rain":
        # Translucent glistening high-speed raindrop streak racing right along glass
        length = int(size * rng.uniform(3.2, 5.8))
        rw = max(14, int(size * 0.45))
        img = Image.new("RGBA", (length + 20, rw), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        mid_y = rw // 2
        # Tail fade left -> bright tiny bead right
        for x in range(8, length + 8):
            frac = (x - 8) / max(1, length)
            alpha = int(18 + 115 * (frac ** 1.8))
            thick = 1 if frac < 0.72 else 2
            d.line([(x, mid_y - thick // 2), (x, mid_y + thick // 2)], fill=(225, 240, 252, alpha), width=1)
        # Tiny bright refracted droplet bead at trailing edge
        d.ellipse([length + 4, mid_y - 2, length + 10, mid_y + 2], fill=(240, 248, 255, rng.randint(120, 175)))
        return img.rotate(rng.uniform(-11, -5), resample=Image.Resampling.BICUBIC, expand=True).filter(ImageFilter.GaussianBlur(radius=0.5))

    # winter spindrift: sunlit molten-gold & ice-white dry powder snow streaks
    length = int(size * rng.uniform(1.8, 3.6))
    rw = max(12, int(size * 0.65))
    img = Image.new("RGBA", (length + 12, rw), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    mid_y = rw // 2
    warm = rng.random() < 0.55
    rgb = (255, 240, 198) if warm else (240, 248, 255)
    for x in range(4, length + 4):
        frac = (x - 4) / max(1, length)
        a = int(rng.randint(85, 165) * math.sin(frac * math.pi))
        d.line([(x, mid_y), (x + 1, mid_y)], fill=(*rgb, a), width=max(1, int(size * 0.14)))
    return img.rotate(rng.uniform(-14, -7), resample=Image.Resampling.BICUBIC, expand=True).filter(ImageFilter.GaussianBlur(radius=0.6))


def build_particle_tracks(kind: str, seed: int) -> list[dict]:
    rng = random.Random(seed)
    tracks = []
    if kind == "sakura":
        count, t_lo, t_hi = 26, 0.9, 6.7
        for _ in range(count):
            t0 = rng.uniform(t_lo, t_hi)
            size = rng.randint(18, 40)
            tracks.append({
                "t0": t0,
                "dur": rng.uniform(0.28, 0.52),
                "x0": rng.uniform(735, 1180),
                "y0": rng.uniform(120, 920),
                "vx": rng.uniform(2200, 3400),  # px/s left->right (matches catenary pole direction!)
                "vy": rng.uniform(220, 560),
                "alpha": rng.uniform(0.68, 0.94),
                "sprite": make_petal_sprite("sakura", size, rng.uniform(-35, 35), rng),
            })
    elif kind == "summer":
        count, t_lo, t_hi = 85, 0.8, 6.6
        for _ in range(count):
            t0 = rng.uniform(t_lo, t_hi)
            size = rng.randint(18, 34)
            tracks.append({
                "t0": t0,
                "dur": rng.uniform(0.18, 0.34),
                "x0": rng.uniform(700, 1550),
                "y0": rng.uniform(40, 1020),
                "vx": rng.uniform(2600, 4200),
                "vy": rng.uniform(240, 620),
                "alpha": rng.uniform(0.32, 0.58),
                "sprite": make_petal_sprite("rain", size, 0, rng),
            })
    elif kind == "autumn":
        count, t_lo, t_hi = 20, 1.0, 6.0
        for _ in range(count):
            t0 = rng.uniform(t_lo, t_hi)
            size = rng.randint(30, 56)
            tracks.append({
                "t0": t0,
                "dur": rng.uniform(0.26, 0.48),
                "x0": rng.uniform(730, 1200),
                "y0": rng.uniform(120, 880),
                "vx": rng.uniform(2400, 3600),
                "vy": rng.uniform(180, 520),
                "alpha": rng.uniform(0.75, 0.96),
                "sprite": make_petal_sprite("maple", size, rng.uniform(-45, 45), rng),
            })
    else:  # winter sunlit blowing snow spindrift
        count, t_lo, t_hi = 95, 1.2, 8.0
        for _ in range(count):
            t0 = rng.uniform(t_lo, t_hi)
            size = rng.randint(12, 26)
            tracks.append({
                "t0": t0,
                "dur": rng.uniform(0.20, 0.42),
                "x0": rng.uniform(720, 1550),
                "y0": rng.uniform(40, 990),
                "vx": rng.uniform(2200, 3600),
                "vy": rng.uniform(180, 480),
                "alpha": rng.uniform(0.36, 0.72),
                "sprite": make_petal_sprite("winter", size, 0, rng),
            })
    return tracks


def apply_winter_golden_alpenglow(frame_rgb: np.ndarray, mask: np.ndarray, strength: float) -> np.ndarray:
    """Selectively warm sunlit snow peaks into molten-gold Rizhao Jinshan while preserving deep blue sky."""
    if strength <= 0.0:
        return frame_rgb
    arr = frame_rgb.astype(np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    # Target sunlit snow peaks: bright (luma > 135) and NOT saturated sky-blue (b - r < 35)
    # and restrict spatially to upper-middle mountain band (y in 22%..64%) so foreground snow stays crisp white-gold
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    y_band = np.clip((yy - 0.18) / 0.12, 0.0, 1.0) * np.clip((0.68 - yy) / 0.14, 0.0, 1.0)
    bright = np.clip((luma - 120.0) / 95.0, 0.0, 1.0)
    not_sky = np.clip((38.0 - (b - r)) / 42.0, 0.0, 1.0)
    w = (mask * y_band * bright * not_sky * strength)[..., None]

    # Rich sunlit golden-amber alpenglow shift (warm red+, soft amber green+, cool blue-)
    out = arr.copy()
    out[..., 0] = r + w[..., 0] * 48.0
    out[..., 1] = g + w[..., 0] * 14.0
    out[..., 2] = b - w[..., 0] * 46.0
    # Subtle warm rim lift across whole open window
    subtle = (mask * strength * 0.10)[..., None]
    out[..., 0] += subtle[..., 0] * 18.0
    out[..., 2] -= subtle[..., 0] * 12.0
    return np.clip(out, 0, 255).astype(np.uint8)


def process_clip_glassfx(clip_cfg: dict, mask: np.ndarray, out_mp4: Path) -> None:
    """Decode clip frames, composite window-masked exterior glass particles (+ Winter golden grade), re-encode."""
    kind = clip_cfg["name"]
    tracks = build_particle_tracks(
        "sakura" if kind == "spring" else kind,
        seed={"spring": 11, "summer": 22, "autumn": 33, "winter": 44}[kind],
    )

    dec = subprocess.Popen(
        [
            "ffmpeg", "-v", "error",
            "-ss", f"{clip_cfg['ss']:.3f}",
            "-t", f"{clip_cfg['dur']:.3f}",
            "-i", str(clip_cfg["file"]),
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
        ],
        stdout=subprocess.PIPE,
    )
    enc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
            "-ss", f"{clip_cfg['ss']:.3f}",
            "-t", f"{clip_cfg['dur']:.3f}",
            "-i", str(clip_cfg["file"]),
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            str(out_mp4),
        ],
        stdin=subprocess.PIPE,
    )

    frame_bytes = W * H * 3
    idx = 0
    assert dec.stdout is not None and enc.stdin is not None
    while True:
        raw = dec.stdout.read(frame_bytes)
        if len(raw) < frame_bytes:
            break
        t = idx / FPS
        frame = np.frombuffer(raw, dtype=np.uint8).reshape((H, W, 3)).copy()
        g = gate_alpha(t, clip_cfg["fx_on"], clip_cfg["fx_off"], fade_in=0.35, fade_out=0.30)

        if kind == "winter" and g > 0.0:
            frame = apply_winter_golden_alpenglow(frame, mask, strength=g * 0.92)

        if g > 0.0:
            layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            for tr in tracks:
                dt = t - tr["t0"]
                if 0.0 <= dt <= tr["dur"]:
                    px = int(tr["x0"] + tr["vx"] * dt)
                    py = int(tr["y0"] + tr["vy"] * dt)
                    sp = tr["sprite"]
                    sw, sh = sp.size
                    # Fade gently at start/end of track life
                    edge = min(dt / 0.05, (tr["dur"] - dt) / 0.05, 1.0)
                    a_scale = g * tr["alpha"] * edge
                    if px + sw < 400 or px > W + 100 or py + sh < 0 or py > H + 100:
                        continue
                    sp_arr = np.asarray(sp, dtype=np.float32).copy()
                    sp_arr[..., 3] *= a_scale
                    sp_mod = Image.fromarray(np.clip(sp_arr, 0, 255).astype(np.uint8), "RGBA")
                    layer.alpha_composite(sp_mod, dest=(px, py))

            l_arr = np.asarray(layer, dtype=np.float32)
            # Strictly clip particle alpha by the CR400 window glass mask!
            alpha = (l_arr[..., 3] / 255.0) * mask
            if np.any(alpha > 0.002):
                a3 = alpha[..., None]
                frame = np.clip(frame.astype(np.float32) * (1.0 - a3) + l_arr[..., :3] * a3, 0, 255).astype(np.uint8)

        enc.stdin.write(frame.tobytes())
        idx += 1

    enc.stdin.close()
    dec.stdout.close()
    dec.wait()
    enc.wait()
    if dec.returncode != 0 or enc.returncode != 0:
        raise RuntimeError(f"FFmpeg error on {kind}: dec={dec.returncode} enc={enc.returncode}")
    print(f"Processed {kind} ({idx} frames) -> {out_mp4.name}")


def stitch_clips(clip_paths: list[Path], trims: list[tuple[float, float]] | None, out_mp4: Path, speed: float = 1.0) -> None:
    """Stitch 4 clips with dark-tunnel xfade/acrossfade, optional speed boost, smooth 0.6s outro fade, and -14 LUFS."""
    inputs: list[str] = []
    fc_parts: list[str] = []
    durs: list[float] = []

    for i, p in enumerate(clip_paths):
        if trims is not None:
            ss, dur = trims[i]
            inputs += ["-ss", f"{ss:.3f}", "-t", f"{dur:.3f}", "-i", str(p)]
            durs.append(dur)
        else:
            inputs += ["-i", str(p)]
            durs.append(CLIPS[i]["dur"])
        fc_parts.append(f"[{i}:v]fps={FPS},format=yuv420p,setpts=PTS-STARTPTS[v{i}]")
        fc_parts.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a{i}]")

    cur_v = "v0"
    cur_a = "a0"
    cum = durs[0]
    for i in range(1, len(clip_paths)):
        xd = XFADE_DURS[i - 1]
        offset = cum - xd
        nv = f"vx{i}"
        na = f"ax{i}"
        fc_parts.append(f"[{cur_v}][v{i}]xfade=transition=fade:duration={xd:.3f}:offset={offset:.3f}[{nv}]")
        fc_parts.append(f"[{cur_a}][a{i}]acrossfade=d={xd:.3f}:c1=tri:c2=tri[{na}]")
        cur_v, cur_a = nv, na
        cum = offset + durs[i]

    final_dur = cum / speed
    fade_d = 0.65
    fade_st = max(0.0, final_dur - fade_d)
    if abs(speed - 1.0) > 1e-3:
        fc_parts.append(f"[{cur_v}]setpts=PTS/{speed:.4f},fps={FPS},fade=t=out:st={fade_st:.3f}:d={fade_d:.3f}[vout]")
        fc_parts.append(f"[{cur_a}]atempo={speed:.4f},afade=t=out:st={fade_st:.3f}:d={fade_d:.3f},loudnorm=I=-14:TP=-1.5:LRA=11[aout]")
    else:
        fc_parts.append(f"[{cur_v}]fade=t=out:st={fade_st:.3f}:d={fade_d:.3f}[vout]")
        fc_parts.append(f"[{cur_a}]afade=t=out:st={fade_st:.3f}:d={fade_d:.3f},loudnorm=I=-14:TP=-1.5:LRA=11[aout]")

    cmd = [
        "ffmpeg", "-y", "-v", "error",
        *inputs,
        "-filter_complex", ";".join(fc_parts),
        "-map", "[vout]", "-map", "[aout]",
        "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True)
    print(f"Stitched -> {out_mp4.name} (expected ~{final_dur:.2f}s)")


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    DELIVERABLES.mkdir(parents=True, exist_ok=True)

    # 1) Master A: Clean native-speed seamless stitch (~29.8s)
    native_out = DELIVERABLES / "hsr_four_seasons_1080p_native.mp4"
    stitch_clips(
        [c["file"] for c in CLIPS],
        [(c["ss"], c["dur"]) for c in CLIPS],
        native_out,
        speed=1.0,
    )

    # 2) Master B: Window-masked exterior glass particles + Winter golden alpenglow + 1.55x high-speed boost (~19.2s)
    mask = build_cr400_glass_mask(inset_px=8)
    fx_paths: list[Path] = []
    for c in CLIPS:
        out_p = WORK / f"fx_{c['name']}.mp4"
        process_clip_glassfx(c, mask, out_p)
        fx_paths.append(out_p)

    fast_out = DELIVERABLES / "hsr_four_seasons_1080p_300kmh_glassfx.mp4"
    stitch_clips(fx_paths, None, fast_out, speed=SPEED_BOOST)


if __name__ == "__main__":
    main()
