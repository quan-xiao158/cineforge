"""Colab musubi-tuner Wan2.1-T2V-14B character face LoRA training pipeline."""

from __future__ import annotations

import hashlib
import json
import re
import tarfile
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal, Optional

from PIL import Image, ImageDraw
from pydantic import BaseModel, Field, field_validator
from rich.console import Console

from h3studio.colab_bridge import (
    ColabAuthRequiredError,
    ColabCommandError,
    ColabSessionGuard,
    check_auth_nonblocking,
    download_file,
    exec_python_file,
    upload_file,
)

console = Console()

IMAGE_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".webp"})

WAN_LORA_WEIGHTS: dict[str, dict[str, str]] = {
    "dit": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/diffusion_models/wan2.1_t2v_14B_bf16.safetensors",
        "local_name": "wan2.1_t2v_14B_bf16.safetensors",
    },
    "vae": {
        "repo_id": "Comfy-Org/Wan_2.1_ComfyUI_repackaged",
        "filename": "split_files/vae/wan_2.1_vae.safetensors",
        "local_name": "wan_2.1_vae.safetensors",
    },
    "t5": {
        "repo_id": "Wan-AI/Wan2.1-T2V-14B",
        "filename": "models_t5_umt5-xxl-enc-bf16.pth",
        "local_name": "models_t5_umt5-xxl-enc-bf16.pth",
    },
}


WAN22_LORA_WEIGHTS: dict[str, dict[str, str]] = {
    "dit_low": {
        "repo_id": "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "filename": "split_files/diffusion_models/wan2.2_t2v_low_noise_14B_fp16.safetensors",
        "local_name": "wan2.2_t2v_low_noise_14B_fp16.safetensors",
    },
    "dit_high": {
        "repo_id": "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "filename": "split_files/diffusion_models/wan2.2_t2v_high_noise_14B_fp16.safetensors",
        "local_name": "wan2.2_t2v_high_noise_14B_fp16.safetensors",
    },
    "vae": WAN_LORA_WEIGHTS["vae"],
    "t5": WAN_LORA_WEIGHTS["t5"],
}


WAN_BOTH_LORA_WEIGHTS: dict[str, dict[str, str]] = {
    "dit_low": WAN22_LORA_WEIGHTS["dit_low"],
    "dit_high": WAN22_LORA_WEIGHTS["dit_high"],
    "dit": WAN_LORA_WEIGHTS["dit"],
    "vae": WAN_LORA_WEIGHTS["vae"],
    "t5": WAN_LORA_WEIGHTS["t5"],
}


def _weights_for_version(model_version: str) -> dict[str, dict[str, str]]:
    if model_version == "both":
        return WAN_BOTH_LORA_WEIGHTS
    return WAN22_LORA_WEIGHTS if model_version == "wan2.2" else WAN_LORA_WEIGHTS


class WanLoraTrainConfig(BaseModel):
    """Configuration for training a Wan2.1/Wan2.2 14B character face LoRA via musubi-tuner."""

    name: str
    dataset_dir: str
    model_version: Literal["wan2.1", "wan2.2", "both"] = "wan2.1"
    enable_bucket: bool = True
    timestep_boundary: int = Field(default=875, ge=100, le=950)
    trigger_word: str = "gugugaga_face"
    resolution: int = Field(default=768, ge=256, le=1024)
    max_train_steps: int = Field(default=1200, ge=100)
    save_every_n_steps: int = Field(default=400, ge=50)
    network_dim: int = Field(default=32, ge=4)
    network_alpha: int = Field(default=16, ge=1)
    learning_rate: float = Field(default=1e-4, gt=0.0)
    lr_warmup_steps: int = Field(default=50, ge=0)
    discrete_flow_shift: float = Field(default=3.0, gt=0.0)
    seed: int = 42
    precision: Literal["auto", "bf16", "fp8"] = "auto"
    generate_samples: bool = True
    download_checkpoints: bool = True
    gdrive_dir: Optional[str] = None
    skip_local_download: bool = False

    @field_validator("name")
    @classmethod
    def _sanitize_name(cls, v: str) -> str:
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", v.strip()).strip("_-")
        if not slug:
            raise ValueError(f"Invalid LoRA name: {v!r}")
        return slug

    @field_validator("trigger_word")
    @classmethod
    def _require_trigger(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("trigger_word must be non-empty.")
        return cleaned

    @field_validator("resolution")
    @classmethod
    def _validate_resolution(cls, v: int) -> int:
        if v % 16 != 0:
            raise ValueError(f"resolution must be a multiple of 16, got {v}.")
        return v


def validate_lora_dataset(dataset_dir: Path) -> list[tuple[Path, Path]]:
    """Validate that dataset_dir contains >= 4 images each paired with a non-empty .txt caption."""
    if not dataset_dir.is_dir():
        raise ValueError(f"Dataset directory not found: {dataset_dir}")

    images = sorted(
        p for p in dataset_dir.iterdir()
        if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    )
    if len(images) < 4:
        raise ValueError(f"LoRA dataset requires at least 4 images, found {len(images)} in {dataset_dir}.")

    pairs: list[tuple[Path, Path]] = []
    for img_path in images:
        cap_path = img_path.with_suffix(".txt")
        if not cap_path.is_file():
            raise ValueError(f"Missing caption file for image '{img_path.name}': expected '{cap_path.name}'.")
        if not cap_path.read_text(encoding="utf-8").strip():
            raise ValueError(f"Caption file is empty: '{cap_path}'.")
        pairs.append((img_path, cap_path))
    return pairs


def package_lora_dataset_tarball(pairs: list[tuple[Path, Path]], dest_tar_gz: Path) -> dict[str, Any]:
    """Pack (image, caption) pairs flat into a .tar.gz archive and return count/sha256/size_bytes."""
    dest_tar_gz.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(dest_tar_gz, mode="w:gz") as tf:
        for img_path, cap_path in pairs:
            tf.add(img_path, arcname=img_path.name)
            tf.add(cap_path, arcname=cap_path.name)

    h = hashlib.sha256()
    with dest_tar_gz.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return {
        "count": len(pairs),
        "sha256": h.hexdigest(),
        "size_bytes": dest_tar_gz.stat().st_size,
    }


def build_musubi_dataset_toml(
    remote_image_dir: str,
    remote_cache_dir: str,
    *,
    resolution: int,
    enable_bucket: bool = True,
) -> str:
    """Build a musubi-tuner image dataset TOML configuration."""
    bucket_lines = (
        "enable_bucket = true\nbucket_no_upscale = false\n"
        if enable_bucket
        else "enable_bucket = false\n"
    )
    return (
        "[general]\n"
        f"resolution = [{resolution}, {resolution}]\n"
        'caption_extension = ".txt"\n'
        "batch_size = 1\n"
        f"{bucket_lines}"
        "\n"
        "[[datasets]]\n"
        f'image_directory = "{remote_image_dir}"\n'
        f'cache_directory = "{remote_cache_dir}"\n'
        "num_repeats = 1\n"
    )


def _resolve_train_mode_for_vram(precision: str, vram_gb: float) -> tuple[str, bool, int]:
    """Return (mode_label, use_fp8_base, blocks_to_swap)."""
    if precision == "bf16":
        return "bf16", False, 0
    if precision == "fp8":
        swap = 20 if vram_gb < 36.0 else 0
        return ("fp8_base_swap" if swap else "fp8_base"), True, swap
    if vram_gb >= 70.0:
        return "bf16", False, 0
    if vram_gb >= 36.0:
        return "fp8_base", True, 0
    return "fp8_base_swap", True, 20


def generate_lora_bootstrap_script(
    cfg: WanLoraTrainConfig,
    *,
    dataset_sha256: str,
    remote_tar_path: str,
) -> str:
    """Generate a self-contained Colab bootstrap + weight download + pre-caching script."""
    work_dir = f"/content/lora_work/{cfg.name}"
    dataset_dir = f"{work_dir}/dataset"
    cache_dir = f"{work_dir}/cache"
    toml_content = build_musubi_dataset_toml(
        dataset_dir,
        cache_dir,
        resolution=cfg.resolution,
        enable_bucket=cfg.enable_bucket,
    )
    payload = {
        "name": cfg.name,
        "resolution": cfg.resolution,
        "enable_bucket": cfg.enable_bucket,
        "precision": cfg.precision,
        "dataset_sha256": dataset_sha256,
        "remote_tar_path": remote_tar_path,
        "work_dir": work_dir,
        "dataset_dir": dataset_dir,
        "cache_dir": cache_dir,
        "toml_content": toml_content,
        "weights": _weights_for_version(cfg.model_version),
    }
    payload_json = json.dumps(payload, indent=2)
    return f'''"""Remote Colab musubi-tuner Wan2.1-T2V-14B LoRA bootstrap script generated by cineforge."""
import json
import os
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path

CFG = json.loads({payload_json!r})
REPO_DIR = Path("/content/musubi-tuner")
MODELS_DIR = Path("/content/wan_lora_models")
WORK_DIR = Path(CFG["work_dir"])
DATASET_DIR = Path(CFG["dataset_dir"])
CACHE_DIR = Path(CFG["cache_dir"])
TOML_PATH = WORK_DIR / "dataset.toml"
OUT_DIR = WORK_DIR / "out"
STAMP_PATH = CACHE_DIR / ".cache_stamp.json"


def run(cmd, cwd=None, check=True, env=None, capture=False):
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    if check and not capture:
        res = subprocess.run(
            cmd,
            cwd=str(cwd) if cwd else None,
            check=False,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            env=merged_env,
        )
        if res.returncode != 0:
            tail = "\\n".join((res.stdout or "").splitlines()[-60:])
            print(f"[cmd FAILED rc={{res.returncode}}] {{' '.join(map(str, cmd))}}\\n{{tail}}", flush=True)
            raise subprocess.CalledProcessError(res.returncode, cmd, output=res.stdout)
        return res
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        check=check,
        text=True,
        capture_output=capture,
        env=merged_env,
    )


def get_gpu_info():
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is not available on this Colab runtime.")
    props = torch.cuda.get_device_properties(0)
    return torch.cuda.get_device_name(0), round(props.total_memory / (1024 ** 3), 1)


def resolve_mode(precision, vram_gb):
    if precision == "bf16":
        return "bf16", False, 0
    if precision == "fp8":
        swap = 20 if vram_gb < 36.0 else 0
        return ("fp8_base_swap" if swap else "fp8_base"), True, swap
    if vram_gb >= 70.0:
        return "bf16", False, 0
    if vram_gb >= 36.0:
        return "fp8_base", True, 0
    return "fp8_base_swap", True, 20


def ensure_musubi():
    stamp = REPO_DIR / ".cineforge_deps_ok"
    if not REPO_DIR.exists():
        run(["git", "clone", "--depth", "1", "https://github.com/kohya-ss/musubi-tuner.git", str(REPO_DIR)])
    elif not stamp.is_file():
        run(["git", "-C", str(REPO_DIR), "pull", "--ff-only"], check=False)

    if stamp.is_file():
        print("[setup] musubi-tuner deps already installed (stamp found).", flush=True)
        return

    deps = [
        "hatchling",
        "av",
        "bitsandbytes",
        "accelerate",
        "safetensors",
        "einops",
        "easydict",
        "ftfy",
        "sentencepiece",
        "transformers",
        "diffusers",
        "toml",
        "voluptuous",
        "huggingface_hub",
        "hf_transfer",
        "pillow",
        "opencv-python-headless",
        "tqdm",
    ]
    run([sys.executable, "-m", "pip", "install", "--prefer-binary", "-q", *deps])
    # Skip editable install (hatchling metadata fails on some Colab builds);
    # all commands run with cwd=REPO_DIR and PYTHONPATH=REPO_DIR/src.
    run([sys.executable, "-c", "import musubi_tuner"], env={{"PYTHONPATH": str(REPO_DIR / "src")}})
    stamp.write_text("ok\\n", encoding="utf-8")


def unpack_dataset():
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    tar_path = Path(CFG["remote_tar_path"])
    if not tar_path.is_file():
        raise FileNotFoundError(f"Uploaded dataset tarball missing: {{tar_path}}")
    if DATASET_DIR.exists():
        shutil.rmtree(DATASET_DIR)
    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    with tarfile.open(tar_path, "r:gz") as tf:
        tf.extractall(DATASET_DIR)
    TOML_PATH.write_text(CFG["toml_content"], encoding="utf-8")
    imgs = sorted(p for p in DATASET_DIR.iterdir() if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"))
    return len(imgs)


def download_weights():
    from huggingface_hub import hf_hub_download
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    hf_tmp_root = MODELS_DIR / "_hf"
    if hf_tmp_root.exists():
        shutil.rmtree(hf_tmp_root, ignore_errors=True)
    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    paths = {{}}
    for key, spec in CFG["weights"].items():
        dest = MODELS_DIR / spec["local_name"]
        if not dest.is_file() or dest.stat().st_size == 0:
            key_tmp = hf_tmp_root / key
            print(f"[download] {{spec['repo_id']}}/{{spec['filename']}} -> {{dest}}", flush=True)
            dl = hf_hub_download(
                repo_id=spec["repo_id"],
                filename=spec["filename"],
                local_dir=str(key_tmp),
            )
            shutil.move(os.path.realpath(dl), dest)
            shutil.rmtree(key_tmp, ignore_errors=True)
        paths[key] = str(dest)
    shutil.rmtree(hf_tmp_root, ignore_errors=True)
    return paths


def run_precaching(weight_paths, vram_gb):
    desired_stamp = {{
        "dataset_sha256": CFG["dataset_sha256"],
        "resolution": CFG["resolution"],
        "enable_bucket": CFG["enable_bucket"],
    }}
    if STAMP_PATH.is_file():
        try:
            existing = json.loads(STAMP_PATH.read_text(encoding="utf-8"))
            if existing == desired_stamp:
                cached = sorted(p.name for p in CACHE_DIR.glob("*.safetensors"))
                if cached:
                    print(f"[cache] Reusing valid cache ({{len(cached)}} files).", flush=True)
                    return len(cached)
        except Exception:
            pass

    for old in CACHE_DIR.glob("*.safetensors"):
        old.unlink()

    env = {{"PYTHONPATH": str(REPO_DIR / "src")}}
    lat_cmd = [
        sys.executable,
        "src/musubi_tuner/wan_cache_latents.py",
        "--dataset_config", str(TOML_PATH),
        "--vae", weight_paths["vae"],
    ]
    if vram_gb < 36.0:
        lat_cmd.append("--vae_cache_cpu")
    print("[cache] Running wan_cache_latents.py ...", flush=True)
    run(lat_cmd, cwd=REPO_DIR, env=env)

    t5_cmd = [
        sys.executable,
        "src/musubi_tuner/wan_cache_text_encoder_outputs.py",
        "--dataset_config", str(TOML_PATH),
        "--t5", weight_paths["t5"],
        "--batch_size", "8",
    ]
    if vram_gb < 36.0:
        t5_cmd.append("--fp8_t5")
    print("[cache] Running wan_cache_text_encoder_outputs.py ...", flush=True)
    run(t5_cmd, cwd=REPO_DIR, env=env)

    cached = sorted(p.name for p in CACHE_DIR.glob("*.safetensors"))
    STAMP_PATH.write_text(json.dumps(desired_stamp, indent=2), encoding="utf-8")
    return len(cached)


def main():
    gpu_name, vram_gb = get_gpu_info()
    mode, use_fp8_base, blocks_to_swap = resolve_mode(CFG["precision"], vram_gb)
    ensure_musubi()
    dataset_count = unpack_dataset()
    weight_paths = download_weights()
    cached_files = run_precaching(weight_paths, vram_gb)
    state = {{
        "gpu": gpu_name,
        "vram_gb": vram_gb,
        "mode": mode,
        "use_fp8_base": use_fp8_base,
        "blocks_to_swap": blocks_to_swap,
        "cached_files": cached_files,
        "dataset_count": dataset_count,
    }}
    print("LORA_BOOTSTRAP_STATE=" + json.dumps(state), flush=True)


if __name__ == "__main__":
    main()
'''


def generate_lora_train_runner_script(
    cfg: WanLoraTrainConfig,
    *,
    attempt_id: str,
    use_fp8_base: bool,
    blocks_to_swap: int = 0,
    poll_window_sec: int = 90,
    expert: Optional[Literal["low_noise", "high_noise", "wan21_animate"]] = None,
) -> str:
    """Generate an idempotent background launcher + poller for musubi-tuner wan_train_network.py."""
    work_dir = f"/content/lora_work/{cfg.name}"
    if cfg.model_version == "wan2.2" or (
        cfg.model_version == "both" and expert in (None, "low_noise", "high_noise")
    ):
        resolved_expert = expert or "low_noise"
        if resolved_expert not in ("low_noise", "high_noise"):
            raise ValueError(f"Invalid Wan2.2 expert: {resolved_expert!r}")
        run_name = f"{cfg.name}_{resolved_expert}"
        out_subdir = f"{work_dir}/out/{resolved_expert}"
        log_path = f"{work_dir}/train_{resolved_expert}.log"
        state_path = f"{work_dir}/train_state_{resolved_expert}.json"
        task = "t2v-A14B"
        dit_key = "dit_low" if resolved_expert == "low_noise" else "dit_high"
        dit_path = f"/content/wan_lora_models/{WAN22_LORA_WEIGHTS[dit_key]['local_name']}"
        min_ts, max_ts = (0, cfg.timestep_boundary) if resolved_expert == "low_noise" else (cfg.timestep_boundary, 1000)
        extra_args = [
            "--min_timestep",
            str(min_ts),
            "--max_timestep",
            str(max_ts),
            "--preserve_distribution_shape",
        ]
        mixed_precision = "fp16"
        script_title = f"Wan2.2-T2V-A14B ({resolved_expert})"
    elif cfg.model_version == "both" and expert == "wan21_animate":
        run_name = f"{cfg.name}_wan21_animate"
        out_subdir = f"{work_dir}/out/wan21_animate"
        log_path = f"{work_dir}/train_wan21_animate.log"
        state_path = f"{work_dir}/train_state_wan21_animate.json"
        task = "t2v-14B"
        dit_path = f"/content/wan_lora_models/{WAN_LORA_WEIGHTS['dit']['local_name']}"
        extra_args = []
        mixed_precision = "bf16"
        script_title = "Wan2.1-T2V-14B (wan21_animate)"
    elif cfg.model_version == "both":
        raise ValueError(f"Invalid expert for model_version='both': {expert!r}")
    else:
        run_name = cfg.name
        out_subdir = f"{work_dir}/out"
        log_path = f"{work_dir}/train.log"
        state_path = f"{work_dir}/train_state.json"
        task = "t2v-14B"
        dit_path = f"/content/wan_lora_models/{WAN_LORA_WEIGHTS['dit']['local_name']}"
        extra_args = []
        mixed_precision = "bf16"
        script_title = "Wan2.1-T2V-14B"

    cmd = [
        "accelerate",
        "launch",
        "--num_cpu_threads_per_process",
        "1",
        "--mixed_precision",
        mixed_precision,
        "src/musubi_tuner/wan_train_network.py",
        "--task",
        task,
        "--dit",
        dit_path,
        "--dataset_config",
        f"{work_dir}/dataset.toml",
        *extra_args,
        "--sdpa",
        "--mixed_precision",
        mixed_precision,
        "--optimizer_type",
        "adamw8bit",
        "--learning_rate",
        str(cfg.learning_rate),
        "--lr_scheduler",
        "cosine",
        "--lr_warmup_steps",
        str(cfg.lr_warmup_steps),
        "--gradient_checkpointing",
        "--max_data_loader_n_workers",
        "2",
        "--persistent_data_loader_workers",
        "--network_module",
        "networks.lora_wan",
        "--network_dim",
        str(cfg.network_dim),
        "--network_alpha",
        str(cfg.network_alpha),
        "--timestep_sampling",
        "shift",
        "--discrete_flow_shift",
        str(cfg.discrete_flow_shift),
        "--max_train_steps",
        str(cfg.max_train_steps),
        "--save_every_n_steps",
        str(cfg.save_every_n_steps),
        "--seed",
        str(cfg.seed),
        "--output_dir",
        out_subdir,
        "--output_name",
        run_name,
    ]
    if use_fp8_base:
        cmd.append("--fp8_base")
    if blocks_to_swap > 0:
        cmd.extend(["--blocks_to_swap", str(blocks_to_swap)])

    payload = {
        "name": cfg.name,
        "output_name": run_name,
        "attempt_id": attempt_id,
        "work_dir": work_dir,
        "out_dir": out_subdir,
        "log_path": log_path,
        "state_path": state_path,
        "poll_window_sec": poll_window_sec,
        "cmd": cmd,
    }
    payload_json = json.dumps(payload, indent=2)
    return f'''"""Remote Colab idempotent {script_title} LoRA training runner generated by cineforge."""
import json
import os
import subprocess
import time
from pathlib import Path

CFG = json.loads({payload_json!r})
REPO_DIR = Path("/content/musubi-tuner")
WORK_DIR = Path(CFG["work_dir"])
OUT_DIR = Path(CFG["out_dir"])
LOG_PATH = Path(CFG["log_path"])
STATE_PATH = Path(CFG["state_path"])


def pid_alive(pid):
    pid = int(pid)
    try:
        wpid, _ = os.waitpid(pid, os.WNOHANG)
        if wpid == pid:
            return False
    except ChildProcessError:
        pass
    stat_path = Path(f"/proc/{{pid}}/stat")
    if stat_path.is_file():
        try:
            stat_text = stat_path.read_text(encoding="utf-8", errors="replace")
            rparen = stat_text.rfind(")")
            if rparen != -1 and stat_text[rparen + 1 :].strip().split(" ", 1)[0] == "Z":
                return False
        except OSError:
            pass
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def tail_lines(path, n=12):
    if not path.is_file():
        return []
    text = path.read_text(encoding="utf-8", errors="replace")
    return [line for line in text.splitlines() if line.strip()][-n:]


def last_progress_line(path):
    lines = tail_lines(path, n=40)
    for line in reversed(lines):
        if any(tok in line.lower() for tok in ("steps:", "step ", "avr_loss", "loss=", "epoch", "saving")):
            return line[-240:]
    return lines[-1][-240:] if lines else ""


def list_checkpoints():
    if not OUT_DIR.is_dir():
        return []
    return sorted(str(p) for p in OUT_DIR.glob("*.safetensors"))


def launch_if_needed():
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if STATE_PATH.is_file():
        st = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        if st.get("attempt_id") == CFG["attempt_id"]:
            return st

    env = os.environ.copy()
    env["PYTHONPATH"] = str(REPO_DIR / "src")
    env["PYTHONUNBUFFERED"] = "1"
    log_fh = open(LOG_PATH, "w", encoding="utf-8")
    proc = subprocess.Popen(
        CFG["cmd"],
        cwd=str(REPO_DIR),
        env=env,
        stdout=log_fh,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    st = {{
        "attempt_id": CFG["attempt_id"],
        "pid": proc.pid,
        "started_at": time.time(),
    }}
    STATE_PATH.write_text(json.dumps(st, indent=2), encoding="utf-8")
    return st


def main():
    st = launch_if_needed()
    pid = int(st["pid"])
    started_at = float(st["started_at"])
    final_lora = OUT_DIR / f"{{CFG['output_name']}}.safetensors"
    deadline = time.time() + int(CFG["poll_window_sec"])

    while time.time() < deadline:
        if not pid_alive(pid):
            break
        time.sleep(5)

    ckpts = list_checkpoints()
    if pid_alive(pid):
        info = {{
            "pid": pid,
            "last_line": last_progress_line(LOG_PATH),
            "checkpoints": ckpts,
            "elapsed_s": round(time.time() - started_at, 1),
        }}
        print("LORA_TRAIN_RUNNING=" + json.dumps(info), flush=True)
        return

    if final_lora.is_file() and final_lora.stat().st_size > 0:
        info = {{
            "final_lora": str(final_lora),
            "checkpoints": ckpts,
            "elapsed_s": round(time.time() - started_at, 1),
        }}
        print("LORA_TRAIN_DONE=" + json.dumps(info), flush=True)
        return

    tail = "\\n".join(tail_lines(LOG_PATH, n=30))
    print("LORA_TRAIN_FAILED=" + tail, flush=True)
    raise SystemExit(1)


if __name__ == "__main__":
    main()
'''


def generate_lora_sample_script(
    cfg: WanLoraTrainConfig,
    *,
    remote_lora_path: str,
    remote_lora_high_noise_path: Optional[str] = None,
    use_fp8: bool = False,
    blocks_to_swap: int = 0,
    sample_target: Optional[Literal["wan2.1", "wan2.2"]] = None,
    sample_subdir: str = "samples",
) -> str:
    """Generate a Colab script that renders 2 unseen-scene portrait test images with the trained LoRA."""
    sample_dir = f"/content/lora_work/{cfg.name}/{sample_subdir}"
    prompts = [
        (
            "sample_01_lobby",
            f"{cfg.trigger_word}, head-and-shoulders candid 35mm film portrait inside a warm "
            "classic hotel lobby, chandelier tungsten bokeh lighting, curious slightly open mouth",
        ),
        (
            "sample_02_outdoor",
            f"{cfg.trigger_word}, head-and-shoulders candid 35mm film portrait outdoors in soft "
            "natural daylight, warm happy smile looking toward the camera, softly blurred city trees",
        ),
    ]
    resolved_target = sample_target or ("wan2.2" if cfg.model_version == "wan2.2" else "wan2.1")
    if resolved_target == "wan2.2":
        if not remote_lora_high_noise_path:
            raise ValueError("remote_lora_high_noise_path is required for wan2.2 sample generation.")
        payload = {
            "task": "t2v-A14B",
            "dit": f"/content/wan_lora_models/{WAN22_LORA_WEIGHTS['dit_low']['local_name']}",
            "dit_high_noise": f"/content/wan_lora_models/{WAN22_LORA_WEIGHTS['dit_high']['local_name']}",
            "timestep_boundary": round(cfg.timestep_boundary / 1000.0, 4),
            "vae": f"/content/wan_lora_models/{WAN22_LORA_WEIGHTS['vae']['local_name']}",
            "t5": f"/content/wan_lora_models/{WAN22_LORA_WEIGHTS['t5']['local_name']}",
            "lora_path": remote_lora_path,
            "lora_high_noise_path": remote_lora_high_noise_path,
            "sample_dir": sample_dir,
            "prompts": prompts,
            "seed": cfg.seed,
            "use_fp8": use_fp8,
            "blocks_to_swap": blocks_to_swap,
        }
        script_title = "Wan2.2-T2V-A14B"
    else:
        payload = {
            "task": "t2v-14B",
            "dit": f"/content/wan_lora_models/{WAN_LORA_WEIGHTS['dit']['local_name']}",
            "vae": f"/content/wan_lora_models/{WAN_LORA_WEIGHTS['vae']['local_name']}",
            "t5": f"/content/wan_lora_models/{WAN_LORA_WEIGHTS['t5']['local_name']}",
            "lora_path": remote_lora_path,
            "sample_dir": sample_dir,
            "prompts": prompts,
            "seed": cfg.seed,
            "use_fp8": use_fp8,
            "blocks_to_swap": blocks_to_swap,
        }
        script_title = "Wan2.1-T2V-14B"

    payload_json = json.dumps(payload, indent=2)
    return f'''"""Remote Colab {script_title} LoRA sample preview script generated by cineforge."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

CFG = json.loads({payload_json!r})
REPO_DIR = Path("/content/musubi-tuner")
SAMPLE_DIR = Path(CFG["sample_dir"])
SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
env = os.environ.copy()
env["PYTHONPATH"] = str(REPO_DIR / "src")

generated = []
for stem, prompt in CFG["prompts"]:
    run_dir = SAMPLE_DIR / stem
    run_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable,
        "src/musubi_tuner/wan_generate_video.py",
        "--task", CFG["task"],
        "--video_size", "768", "768",
        "--video_length", "1",
        "--infer_steps", "20",
        "--flow_shift", "5.0",
        "--attn_mode", "torch",
        "--output_type", "images",
        "--seed", str(CFG["seed"]),
        "--prompt", prompt,
        "--save_path", str(run_dir),
        "--dit", CFG["dit"],
        "--vae", CFG["vae"],
        "--t5", CFG["t5"],
        "--lora_weight", CFG["lora_path"],
        "--lora_multiplier", "1.0",
    ]
    if CFG.get("dit_high_noise"):
        cmd.extend([
            "--dit_high_noise", CFG["dit_high_noise"],
            "--timestep_boundary", str(CFG["timestep_boundary"]),
            "--guidance_scale", "4.0",
            "--guidance_scale_high_noise", "4.0",
            "--lora_weight_high_noise", CFG["lora_high_noise_path"],
            "--lora_multiplier_high_noise", "1.0",
        ])
    else:
        cmd.extend(["--guidance_scale", "5.0"])
    if CFG["use_fp8"]:
        cmd.append("--fp8")
    if CFG["blocks_to_swap"] > 0:
        cmd.extend(["--blocks_to_swap", str(CFG["blocks_to_swap"])])
        if CFG.get("dit_high_noise"):
            cmd.append("--lazy_loading")
    elif CFG.get("dit_high_noise"):
        cmd.append("--offload_inactive_dit")
    subprocess.run(cmd, cwd=str(REPO_DIR), env=env, check=True)
    matches = sorted(p for p in run_dir.rglob("*.png") if p.is_file())
    if matches:
        target = SAMPLE_DIR / f"{{stem}}.png"
        shutil.copy2(matches[-1], target)
        generated.append(str(target))

print("LORA_SAMPLES_DONE=" + json.dumps({{"samples": generated}}), flush=True)
'''


def _parse_marker_json(stdout: str, prefix: str) -> Optional[dict[str, Any]]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            try:
                return json.loads(line.split("=", 1)[1].strip())
            except json.JSONDecodeError:
                return None
    return None


def _parse_marker_value(stdout: str, prefix: str) -> Optional[str]:
    for line in reversed(stdout.splitlines()):
        if line.startswith(prefix):
            return line.split("=", 1)[1].strip()
    return None


def _check_remote_file_exists(session_name: str, remote_path: str) -> bool:
    with tempfile.TemporaryDirectory(prefix="cineforge_rcheck_") as tmp_dir_str:
        script = Path(tmp_dir_str) / "check_exists.py"
        script.write_text(
            "from pathlib import Path\n"
            f"p = Path({remote_path!r})\n"
            "print('REMOTE_EXISTS=' + ('1' if (p.is_file() and p.stat().st_size > 0) else '0'), flush=True)\n",
            encoding="utf-8",
        )
        res = exec_python_file(session_name, script, timeout=60, max_retries=2)
    return _parse_marker_value(res.stdout, "REMOTE_EXISTS=") == "1"


def _sync_remote_file_to_gdrive(session_name: str, remote_src: str, gdrive_dst: str) -> bool:
    with tempfile.TemporaryDirectory(prefix="cineforge_gsync_") as tmp_dir_str:
        script = Path(tmp_dir_str) / "sync_to_gdrive.py"
        script.write_text(
            "import os, shutil\n"
            "from pathlib import Path\n"
            "drive_root = Path('/content/drive/MyDrive')\n"
            "if not drive_root.is_dir():\n"
            "    print('GDRIVE_SYNC=NOT_MOUNTED', flush=True)\n"
            "    raise SystemExit(0)\n"
            f"src = Path({remote_src!r})\n"
            f"dst = Path({gdrive_dst!r})\n"
            "if not src.is_file() or src.stat().st_size == 0:\n"
            "    print('GDRIVE_SYNC=SRC_MISSING', flush=True)\n"
            "    raise SystemExit(0)\n"
            "dst.parent.mkdir(parents=True, exist_ok=True)\n"
            "tmp = dst.with_suffix(dst.suffix + '.part')\n"
            "shutil.copy2(src, tmp)\n"
            "os.replace(tmp, dst)\n"
            "print('GDRIVE_SYNC=OK', flush=True)\n",
            encoding="utf-8",
        )
        res = exec_python_file(session_name, script, timeout=300, max_retries=2)
    return _parse_marker_value(res.stdout, "GDRIVE_SYNC=") == "OK"


def _build_samples_preview(sample_paths: list[Path], out_path: Path) -> Optional[Path]:
    valid = [p for p in sample_paths if p.is_file()]
    if not valid:
        return None
    tile = 512
    pad = 16
    label_h = 32
    canvas_w = pad + len(valid) * (tile + pad)
    canvas_h = pad + tile + label_h + pad
    canvas = Image.new("RGB", (canvas_w, canvas_h), (24, 24, 28))
    draw = ImageDraw.Draw(canvas)
    for idx, p in enumerate(valid):
        with Image.open(p) as im:
            im = im.convert("RGB").resize((tile, tile), Image.Resampling.LANCZOS)
            x = pad + idx * (tile + pad)
            canvas.paste(im, (x, pad))
            draw.text((x + 4, pad + tile + 8), p.stem, fill=(235, 235, 240))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG")
    return out_path


def run_wan_lora_training(
    cfg: WanLoraTrainConfig,
    output_root: Path,
    *,
    gpu: str = "G4",
    high_mem: bool = True,
    auto_stop: bool = True,
    session_name: str = "h3-studio",
    dry_run: bool = False,
    max_wait_sec: int = 7200,
) -> dict[str, Any]:
    """Validate dataset, generate musubi-tuner payloads, and train a Wan2.1/Wan2.2 14B LoRA on Colab."""
    dataset_dir = Path(cfg.dataset_dir).resolve()
    pairs = validate_lora_dataset(dataset_dir)

    out_dir = output_root.resolve() / cfg.name
    build_dir = out_dir / ".build"
    ckpt_dir = out_dir / "checkpoints"
    samples_dir = out_dir / "samples"
    build_dir.mkdir(parents=True, exist_ok=True)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    samples_dir.mkdir(parents=True, exist_ok=True)

    tar_path = build_dir / f"{cfg.name}_dataset.tar.gz"
    pack_info = package_lora_dataset_tarball(pairs, tar_path)
    remote_tar_path = f"/content/lora_ds_{cfg.name}.tar.gz"

    toml_preview = build_dir / "dataset.toml"
    toml_preview.write_text(
        build_musubi_dataset_toml(
            f"/content/lora_work/{cfg.name}/dataset",
            f"/content/lora_work/{cfg.name}/cache",
            resolution=cfg.resolution,
            enable_bucket=cfg.enable_bucket,
        ),
        encoding="utf-8",
    )
    bootstrap_py = build_dir / "lora_bootstrap.py"
    bootstrap_py.write_text(
        generate_lora_bootstrap_script(
            cfg,
            dataset_sha256=pack_info["sha256"],
            remote_tar_path=remote_tar_path,
        ),
        encoding="utf-8",
    )

    _, preview_fp8, preview_swap = _resolve_train_mode_for_vram(
        cfg.precision,
        96.0 if gpu.upper() == "G4" else (80.0 if gpu.upper() in ("A100", "H100") else 24.0),
    )
    is_wan22 = cfg.model_version == "wan2.2"
    is_both = cfg.model_version == "both"
    model_label = (
        "Wan2.2-T2V-A14B + Wan2.1-T2V-14B (wan21_animate)"
        if is_both
        else ("Wan2.2-T2V-A14B" if is_wan22 else "Wan2.1-T2V-14B")
    )
    train_runner_scripts: dict[str, str] = {}
    sample_scripts: dict[str, str] = {}
    if is_both:
        for expert in ("low_noise", "high_noise", "wan21_animate"):
            runner_py = build_dir / f"lora_train_runner_{expert}.py"
            runner_py.write_text(
                generate_lora_train_runner_script(
                    cfg,
                    attempt_id="dryrun",
                    use_fp8_base=preview_fp8,
                    blocks_to_swap=preview_swap,
                    expert=expert,
                ),
                encoding="utf-8",
            )
            train_runner_scripts[expert] = str(runner_py)
        train_runner_py = Path(train_runner_scripts["low_noise"])
        sample_wan22_py = build_dir / "lora_sample_wan22.py"
        sample_wan22_py.write_text(
            generate_lora_sample_script(
                cfg,
                remote_lora_path=f"/content/lora_work/{cfg.name}/out/low_noise/{cfg.name}_low_noise.safetensors",
                remote_lora_high_noise_path=f"/content/lora_work/{cfg.name}/out/high_noise/{cfg.name}_high_noise.safetensors",
                use_fp8=preview_fp8,
                blocks_to_swap=preview_swap,
                sample_target="wan2.2",
                sample_subdir="samples_wan22",
            ),
            encoding="utf-8",
        )
        sample_wan21_py = build_dir / "lora_sample_wan21.py"
        sample_wan21_py.write_text(
            generate_lora_sample_script(
                cfg,
                remote_lora_path=f"/content/lora_work/{cfg.name}/out/wan21_animate/{cfg.name}_wan21_animate.safetensors",
                use_fp8=preview_fp8,
                blocks_to_swap=preview_swap,
                sample_target="wan2.1",
                sample_subdir="samples_wan21",
            ),
            encoding="utf-8",
        )
        sample_scripts = {"wan22": str(sample_wan22_py), "wan21": str(sample_wan21_py)}
        sample_py = sample_wan22_py
    elif is_wan22:
        for expert in ("low_noise", "high_noise"):
            runner_py = build_dir / f"lora_train_runner_{expert}.py"
            runner_py.write_text(
                generate_lora_train_runner_script(
                    cfg,
                    attempt_id="dryrun",
                    use_fp8_base=preview_fp8,
                    blocks_to_swap=preview_swap,
                    expert=expert,
                ),
                encoding="utf-8",
            )
            train_runner_scripts[expert] = str(runner_py)
        train_runner_py = Path(train_runner_scripts["low_noise"])
        sample_py = build_dir / "lora_sample.py"
        sample_py.write_text(
            generate_lora_sample_script(
                cfg,
                remote_lora_path=f"/content/lora_work/{cfg.name}/out/low_noise/{cfg.name}_low_noise.safetensors",
                remote_lora_high_noise_path=f"/content/lora_work/{cfg.name}/out/high_noise/{cfg.name}_high_noise.safetensors",
                use_fp8=preview_fp8,
                blocks_to_swap=preview_swap,
            ),
            encoding="utf-8",
        )
    else:
        train_runner_py = build_dir / "lora_train_runner.py"
        train_runner_py.write_text(
            generate_lora_train_runner_script(
                cfg,
                attempt_id="dryrun",
                use_fp8_base=preview_fp8,
                blocks_to_swap=preview_swap,
            ),
            encoding="utf-8",
        )
        sample_py = build_dir / "lora_sample.py"
        sample_py.write_text(
            generate_lora_sample_script(
                cfg,
                remote_lora_path=f"/content/lora_work/{cfg.name}/out/{cfg.name}.safetensors",
                use_fp8=preview_fp8,
                blocks_to_swap=preview_swap,
            ),
            encoding="utf-8",
        )

    if dry_run:
        res: dict[str, Any] = {
            "dry_run": True,
            "name": cfg.name,
            "model_version": cfg.model_version,
            "trigger_word": cfg.trigger_word,
            "out_dir": str(out_dir),
            "dataset_count": pack_info["count"],
            "dataset_tar": str(tar_path),
            "dataset_sha256": pack_info["sha256"],
            "dataset_toml": str(toml_preview),
            "bootstrap_script": str(bootstrap_py),
            "train_runner_script": str(train_runner_py),
            "sample_script": str(sample_py),
            "hyperparams": {
                "resolution": cfg.resolution,
                "enable_bucket": cfg.enable_bucket,
                "max_train_steps": cfg.max_train_steps,
                "save_every_n_steps": cfg.save_every_n_steps,
                "network_dim": cfg.network_dim,
                "network_alpha": cfg.network_alpha,
                "learning_rate": cfg.learning_rate,
                "lr_warmup_steps": cfg.lr_warmup_steps,
                "discrete_flow_shift": cfg.discrete_flow_shift,
                "precision": cfg.precision,
                "preview_fp8_base": preview_fp8,
                "preview_blocks_to_swap": preview_swap,
            },
        }
        if is_wan22 or is_both:
            res["train_runner_scripts"] = train_runner_scripts
            res["hyperparams"]["timestep_boundary"] = cfg.timestep_boundary
        if is_both:
            res["sample_scripts"] = sample_scripts
        return res

    auth = check_auth_nonblocking()
    if not auth["authenticated"]:
        raise ColabAuthRequiredError(
            f"Colab authentication required ({auth['reason']}). Run `uv run cineforge login` in your terminal."
        )

    t0 = time.time()
    downloaded_ckpts: list[str] = []
    downloaded_samples: list[Path] = []
    samples_preview_png: Optional[Path] = None
    samples_previews: dict[str, Optional[str]] = {}
    final_lora_local = out_dir / f"{cfg.name}.safetensors"
    final_lora_reported: Optional[str] = None
    final_loras: dict[str, str] = {}
    gdrive_loras: dict[str, str] = {}
    remote_finals: dict[str, str] = {}

    with ColabSessionGuard(
        session_name=session_name,
        gpu=gpu,
        high_mem=high_mem,
        auto_stop=auto_stop,
    ) as guard:
        console.print(
            f"[green]Colab GPU session ready:[/green] '{session_name}' ({guard.allocated_gpu or gpu}) | auto_stop={auto_stop}"
        )
        console.print(f"[cyan]Uploading {pack_info['count']}-image dataset tarball to {remote_tar_path}...[/cyan]")
        upload_file(session_name, tar_path, remote_tar_path)

        console.print(f"[cyan]Bootstrapping musubi-tuner, downloading {model_label} weights & pre-caching...[/cyan]")
        boot_res = exec_python_file(session_name, bootstrap_py, timeout=2400)
        boot_state = _parse_marker_json(boot_res.stdout, "LORA_BOOTSTRAP_STATE=")
        if not boot_state:
            raise ColabCommandError(
                f"LoRA bootstrap did not emit LORA_BOOTSTRAP_STATE.\nSTDOUT:\n{boot_res.stdout}\nSTDERR:\n{boot_res.stderr}"
            )
        console.print(
            f"[green]Bootstrap ready:[/green] {boot_state['gpu']} ({boot_state['vram_gb']}GB) | "
            f"mode={boot_state['mode']} | fp8_base={boot_state['use_fp8_base']} | "
            f"blocks_to_swap={boot_state['blocks_to_swap']} | cached={boot_state['cached_files']}"
        )

        use_fp8_base = bool(boot_state["use_fp8_base"])
        blocks_to_swap = int(boot_state["blocks_to_swap"])
        passes: list[tuple[Optional[Literal["low_noise", "high_noise", "wan21_animate"]], Path, Path, str]] = (
            [
                (
                    "low_noise",
                    build_dir / "lora_train_runner_low_noise.py",
                    out_dir / f"{cfg.name}_low_noise.safetensors",
                    f"{cfg.name}_low_noise.safetensors",
                ),
                (
                    "high_noise",
                    build_dir / "lora_train_runner_high_noise.py",
                    out_dir / f"{cfg.name}_high_noise.safetensors",
                    f"{cfg.name}_high_noise.safetensors",
                ),
                (
                    "wan21_animate",
                    build_dir / "lora_train_runner_wan21_animate.py",
                    out_dir / f"{cfg.name}_wan21_animate.safetensors",
                    f"{cfg.name}_wan21_animate.safetensors",
                ),
            ]
            if is_both
            else (
                [
                    (
                        "low_noise",
                        build_dir / "lora_train_runner_low_noise.py",
                        out_dir / f"{cfg.name}_low_noise.safetensors",
                        f"{cfg.name}_low_noise.safetensors",
                    ),
                    (
                        "high_noise",
                        build_dir / "lora_train_runner_high_noise.py",
                        out_dir / f"{cfg.name}_high_noise.safetensors",
                        f"{cfg.name}_high_noise.safetensors",
                    ),
                ]
                if is_wan22
                else [(None, train_runner_py, final_lora_local, f"{cfg.name}.safetensors")]
            )
        )

        for expert, runner_path, local_final, final_name in passes:
            expected_remote_final = (
                f"/content/lora_work/{cfg.name}/out/{expert}/{final_name}"
                if expert
                else f"/content/lora_work/{cfg.name}/out/{final_name}"
            )
            gdrive_final_remote = (
                f"{cfg.gdrive_dir.rstrip('/')}/{cfg.name}/{final_name}"
                if cfg.gdrive_dir
                else None
            )
            pass_label = f"{model_label} [{expert}]" if expert else model_label
            if local_final.is_file() and local_final.stat().st_size > 0:
                size_mb = local_final.stat().st_size / (1024 * 1024)
                console.print(
                    f"[green]Reusing existing local LoRA {local_final.name} ({size_mb:.1f} MB); "
                    f"skipping {pass_label} re-training.[/green]"
                )
                if gdrive_final_remote and _check_remote_file_exists(session_name, gdrive_final_remote):
                    gdrive_loras[expert or "default"] = gdrive_final_remote
                if expert:
                    final_loras[expert] = str(local_final)
                    remote_finals[expert] = expected_remote_final
                else:
                    final_lora_reported = str(local_final)
                    remote_finals["default"] = expected_remote_final
                continue

            if gdrive_final_remote and _check_remote_file_exists(session_name, gdrive_final_remote):
                console.print(
                    f"[green]Reusing existing Google Drive LoRA {gdrive_final_remote}; "
                    f"skipping {pass_label} re-training.[/green]"
                )
                gdrive_loras[expert or "default"] = gdrive_final_remote
                if expert:
                    final_loras[expert] = gdrive_final_remote
                    remote_finals[expert] = gdrive_final_remote
                else:
                    final_lora_reported = gdrive_final_remote
                    remote_finals["default"] = gdrive_final_remote
                continue

            attempt_id = uuid.uuid4().hex[:10]
            runner_path.write_text(
                generate_lora_train_runner_script(
                    cfg,
                    attempt_id=attempt_id,
                    use_fp8_base=use_fp8_base,
                    blocks_to_swap=blocks_to_swap,
                    poll_window_sec=90,
                    expert=expert,
                ),
                encoding="utf-8",
            )
            console.print(
                f"[cyan]Starting {pass_label} LoRA training ({cfg.max_train_steps} steps, "
                f"rank={cfg.network_dim}, alpha={cfg.network_alpha}, lr={cfg.learning_rate})...[/cyan]"
            )
            deadline = time.time() + max_wait_sec
            done_info: Optional[dict[str, Any]] = None
            while time.time() < deadline:
                r_res = exec_python_file(session_name, runner_path, timeout=240)
                done_info = _parse_marker_json(r_res.stdout, "LORA_TRAIN_DONE=")
                if done_info:
                    break
                running_info = _parse_marker_json(r_res.stdout, "LORA_TRAIN_RUNNING=")
                if running_info:
                    line = running_info.get("last_line") or ""
                    console.print(
                        f"[dim]Training {expert or 'wan2.1'} running ({running_info.get('elapsed_s')}s, "
                        f"ckpts={len(running_info.get('checkpoints') or [])}): {line}[/dim]"
                    )
                    continue
                fail_val = _parse_marker_value(r_res.stdout, "LORA_TRAIN_FAILED=")
                raise ColabCommandError(
                    f"LoRA training failed ({pass_label}):\n{fail_val or r_res.stdout}\nSTDERR:\n{r_res.stderr}"
                )

            if not done_info:
                raise TimeoutError(f"LoRA training ({pass_label}) exceeded max_wait_sec={max_wait_sec}s.")

            remote_final = str(done_info["final_lora"])
            synced_to_gdrive = False
            if gdrive_final_remote:
                if _sync_remote_file_to_gdrive(session_name, remote_final, gdrive_final_remote):
                    synced_to_gdrive = True
                    gdrive_loras[expert or "default"] = gdrive_final_remote
                    console.print(f"[green]Backed up LoRA to Google Drive:[/green] {gdrive_final_remote}")
                else:
                    console.print(
                        "[yellow]WARN:[/yellow] /content/drive/MyDrive is not mounted on Colab; "
                        "falling back to local download."
                    )

            if cfg.skip_local_download and synced_to_gdrive:
                console.print(f"[cyan]Skipping local download for {final_name} (saved on Google Drive).[/cyan]")
                if expert:
                    final_loras[expert] = gdrive_final_remote or remote_final
                else:
                    final_lora_reported = gdrive_final_remote or remote_final
            else:
                console.print(f"[cyan]Downloading final LoRA {remote_final}...[/cyan]")
                download_file(session_name, remote_final, local_final)
                if expert:
                    final_loras[expert] = str(local_final)
                else:
                    final_lora_reported = str(local_final)

            if expert:
                remote_finals[expert] = remote_final
            else:
                remote_finals["default"] = remote_final

            if cfg.download_checkpoints:
                for remote_ckpt in done_info.get("checkpoints") or []:
                    ckpt_name = Path(remote_ckpt).name
                    if ckpt_name == final_name:
                        continue
                    local_ckpt = ckpt_dir / ckpt_name
                    download_file(session_name, remote_ckpt, local_ckpt)
                    downloaded_ckpts.append(str(local_ckpt))

        if cfg.generate_samples:
            if is_both:
                sample_jobs: list[tuple[str, Path, Literal["wan2.1", "wan2.2"], str, str, Optional[str], Path]] = [
                    (
                        "wan22",
                        build_dir / "lora_sample_wan22.py",
                        "wan2.2",
                        "samples_wan22",
                        remote_finals["low_noise"],
                        remote_finals["high_noise"],
                        samples_dir / "samples_preview_wan22.png",
                    ),
                    (
                        "wan21",
                        build_dir / "lora_sample_wan21.py",
                        "wan2.1",
                        "samples_wan21",
                        remote_finals["wan21_animate"],
                        None,
                        samples_dir / "samples_preview_wan21.png",
                    ),
                ]
                for key, s_path, s_target, s_subdir, r_low, r_high, preview_out in sample_jobs:
                    s_path.write_text(
                        generate_lora_sample_script(
                            cfg,
                            remote_lora_path=r_low,
                            remote_lora_high_noise_path=r_high,
                            use_fp8=use_fp8_base,
                            blocks_to_swap=blocks_to_swap,
                            sample_target=s_target,
                            sample_subdir=s_subdir,
                        ),
                        encoding="utf-8",
                    )
                    try:
                        console.print(f"[cyan]Generating 2 unseen-scene LoRA sample previews ({key})...[/cyan]")
                        s_res = exec_python_file(session_name, s_path, timeout=900)
                        s_info = _parse_marker_json(s_res.stdout, "LORA_SAMPLES_DONE=") or {}
                        batch_samples: list[Path] = []
                        for remote_sample in s_info.get("samples") or []:
                            local_sample = samples_dir / f"{key}_{Path(remote_sample).name}"
                            download_file(session_name, remote_sample, local_sample)
                            batch_samples.append(local_sample)
                            downloaded_samples.append(local_sample)
                            if cfg.gdrive_dir:
                                _sync_remote_file_to_gdrive(
                                    session_name,
                                    remote_sample,
                                    f"{cfg.gdrive_dir.rstrip('/')}/{cfg.name}/samples/{local_sample.name}",
                                )
                        preview_path = _build_samples_preview(batch_samples, preview_out)
                        samples_previews[key] = str(preview_path) if preview_path else None
                        if samples_preview_png is None and preview_path is not None:
                            samples_preview_png = preview_path
                    except Exception as exc:
                        samples_previews[key] = None
                        console.print(
                            f"[yellow]WARN:[/yellow] Sample preview generation ({key}) failed "
                            f"(trained LoRA weights are safe): {exc}"
                        )
            else:
                sample_py.write_text(
                    generate_lora_sample_script(
                        cfg,
                        remote_lora_path=remote_finals["low_noise" if is_wan22 else "default"],
                        remote_lora_high_noise_path=remote_finals.get("high_noise"),
                        use_fp8=use_fp8_base,
                        blocks_to_swap=blocks_to_swap,
                    ),
                    encoding="utf-8",
                )
                try:
                    console.print("[cyan]Generating 2 unseen-scene LoRA sample previews...[/cyan]")
                    s_res = exec_python_file(session_name, sample_py, timeout=900)
                    s_info = _parse_marker_json(s_res.stdout, "LORA_SAMPLES_DONE=") or {}
                    for remote_sample in s_info.get("samples") or []:
                        local_sample = samples_dir / Path(remote_sample).name
                        download_file(session_name, remote_sample, local_sample)
                        downloaded_samples.append(local_sample)
                    samples_preview_png = _build_samples_preview(
                        downloaded_samples,
                        samples_dir / "samples_preview.png",
                    )
                except Exception as exc:
                    console.print(
                        f"[yellow]WARN:[/yellow] Sample preview generation failed (trained LoRA weights are safe): {exc}"
                    )

    manifest: dict[str, Any] = {
        "name": cfg.name,
        "model_version": cfg.model_version,
        "trigger_word": cfg.trigger_word,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "elapsed_s": round(time.time() - t0, 1),
        "dataset_dir": str(dataset_dir),
        "dataset_count": pack_info["count"],
        "dataset_sha256": pack_info["sha256"],
        "config": cfg.model_dump(mode="json"),
        "gpu_state": boot_state,
        "final_lora": final_loras["low_noise"] if (is_wan22 or is_both) else (final_lora_reported or str(final_lora_local)),
        "checkpoints": downloaded_ckpts,
        "samples": [str(p) for p in downloaded_samples],
        "samples_preview_png": str(samples_preview_png) if samples_preview_png else None,
    }
    if gdrive_loras:
        manifest["gdrive_loras"] = gdrive_loras
    if is_wan22 or is_both:
        manifest["final_loras"] = final_loras
    if is_both:
        manifest["samples_previews"] = samples_previews
    manifest_path = out_dir / "train_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {**manifest, "manifest_json": str(manifest_path)}
