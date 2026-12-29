"""Focused unit tests for Wan2.1-T2V-14B musubi-tuner LoRA training pipeline."""

from __future__ import annotations

import ast
import json
import tarfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image
from typer.testing import CliRunner

from h3studio.cli import app
from h3studio.wan_lora_train import (
    WanLoraTrainConfig,
    build_musubi_dataset_toml,
    generate_lora_bootstrap_script,
    generate_lora_sample_script,
    generate_lora_train_runner_script,
    package_lora_dataset_tarball,
    run_wan_lora_training,
    validate_lora_dataset,
)


def _make_dataset(root: Path, count: int = 5) -> Path:
    ds = root / "ds"
    ds.mkdir(parents=True, exist_ok=True)
    for i in range(1, count + 1):
        img = ds / f"img_{i:02d}.png"
        Image.new("RGB", (64, 64), (i * 30, 80, 120)).save(img, format="PNG")
        (ds / f"img_{i:02d}.txt").write_text(f"gugugaga_face, portrait shot {i}\n", encoding="utf-8")
    return ds


def test_validate_lora_dataset_valid_and_errors(tmp_path: Path) -> None:
    ds = _make_dataset(tmp_path, count=4)
    pairs = validate_lora_dataset(ds)
    assert len(pairs) == 4

    # Missing caption
    (ds / "img_02.txt").unlink()
    with pytest.raises(ValueError, match="Missing caption"):
        validate_lora_dataset(ds)

    # Empty caption
    (ds / "img_02.txt").write_text("   \n", encoding="utf-8")
    with pytest.raises(ValueError, match="empty"):
        validate_lora_dataset(ds)

    # Fewer than 4 images
    small = _make_dataset(tmp_path / "small", count=3)
    with pytest.raises(ValueError, match="at least 4"):
        validate_lora_dataset(small)


def test_package_tarball_and_generated_scripts(tmp_path: Path) -> None:
    ds = _make_dataset(tmp_path, count=4)
    pairs = validate_lora_dataset(ds)
    tar_path = tmp_path / "pack.tar.gz"
    info = package_lora_dataset_tarball(pairs, tar_path)
    assert info["count"] == 4
    assert len(info["sha256"]) == 64
    assert info["size_bytes"] > 0
    with tarfile.open(tar_path, "r:gz") as tf:
        names = set(tf.getnames())
    assert "img_01.png" in names and "img_01.txt" in names

    toml_txt = build_musubi_dataset_toml("/content/d", "/content/c", resolution=768)
    assert "resolution = [768, 768]" in toml_txt
    assert 'image_directory = "/content/d"' in toml_txt
    assert 'cache_directory = "/content/c"' in toml_txt

    cfg = WanLoraTrainConfig(name="gugugaga_face", dataset_dir=str(ds))
    boot = generate_lora_bootstrap_script(
        cfg,
        dataset_sha256=info["sha256"],
        remote_tar_path="/content/lora_ds_gugugaga_face.tar.gz",
    )
    assert "wan2.1_t2v_14B_bf16.safetensors" in boot
    assert "models_t5_umt5-xxl-enc-bf16.pth" in boot
    assert "wan_2.1_vae.safetensors" in boot
    assert "hatchling" in boot
    assert '"av"' in boot
    assert "--prefer-binary" in boot
    assert "import musubi_tuner" in boot
    assert "fp8_scaled" not in boot
    assert "LORA_BOOTSTRAP_STATE=" in boot

    runner_fp8 = generate_lora_train_runner_script(
        cfg,
        attempt_id="abc123",
        use_fp8_base=True,
        blocks_to_swap=20,
    )
    assert "t2v-14B" in runner_fp8
    assert "networks.lora_wan" in runner_fp8
    assert "--sdpa" in runner_fp8
    assert "--fp8_base" in runner_fp8
    assert "--blocks_to_swap" in runner_fp8
    assert "fp8_scaled" not in runner_fp8
    assert "LORA_TRAIN_DONE=" in runner_fp8
    ast.parse(runner_fp8)
    assert "os.waitpid" in runner_fp8
    assert "/proc/{pid}/stat" in runner_fp8

    sample_py = generate_lora_sample_script(
        cfg,
        remote_lora_path="/content/lora_work/gugugaga_face/out/gugugaga_face.safetensors",
    )
    assert "wan_generate_video.py" in sample_py
    assert "gugugaga_face" in sample_py
    assert "LORA_SAMPLES_DONE=" in sample_py
    ast.parse(sample_py)
    assert "run_dir.rglob" in sample_py


def test_dry_run_and_cli(tmp_path: Path) -> None:
    ds = _make_dataset(tmp_path, count=4)
    out_root = tmp_path / "loras"
    cfg = WanLoraTrainConfig(name="test_face", dataset_dir=str(ds))
    res = run_wan_lora_training(cfg, out_root, dry_run=True)
    assert res["dry_run"] is True
    assert res["dataset_count"] == 4
    assert Path(res["dataset_tar"]).is_file()
    assert Path(res["bootstrap_script"]).is_file()
    assert Path(res["train_runner_script"]).is_file()
    assert Path(res["sample_script"]).is_file()

    runner = CliRunner()
    cli_res = runner.invoke(
        app,
        [
            "lora-train",
            "--dataset", str(ds),
            "--name", "cli_face",
            "--output-dir", str(out_root),
            "--dry-run",
        ],
    )
    assert cli_res.exit_code == 0, cli_res.output
    assert "LoRA dry-run ready:" in cli_res.output


def test_mocked_colab_e2e_training(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ds = _make_dataset(tmp_path, count=4)
    out_root = tmp_path / "loras"
    uploads: list[tuple[str, str]] = []
    exec_calls: list[str] = []
    poll_count = 0

    class DummyGuard:
        def __init__(self, **kwargs):
            self.allocated_gpu = kwargs.get("gpu", "G4")

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return None

    def fake_upload(session: str, local_path: Path, remote_path: str):
        uploads.append((str(local_path), remote_path))

    def fake_exec(session: str, script_path: Path, timeout: int = 3600):
        nonlocal poll_count
        exec_calls.append(script_path.name)
        if script_path.name == "lora_bootstrap.py":
            state = {
                "gpu": "NVIDIA RTX PRO 6000",
                "vram_gb": 96.0,
                "mode": "bf16",
                "use_fp8_base": False,
                "blocks_to_swap": 0,
                "cached_files": 8,
                "dataset_count": 4,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_BOOTSTRAP_STATE={json.dumps(state)}\n", stderr="")
        if script_path.name == "lora_train_runner.py":
            poll_count += 1
            if poll_count == 1:
                info = {"pid": 999, "last_line": "step 400/1200 loss=0.05", "checkpoints": [], "elapsed_s": 90.0}
                return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_RUNNING={json.dumps(info)}\n", stderr="")
            info = {
                "final_lora": "/content/lora_work/mock_face/out/mock_face.safetensors",
                "checkpoints": [
                    "/content/lora_work/mock_face/out/mock_face-000400.safetensors",
                    "/content/lora_work/mock_face/out/mock_face.safetensors",
                ],
                "elapsed_s": 600.0,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_DONE={json.dumps(info)}\n", stderr="")
        if script_path.name == "lora_sample.py":
            info = {
                "samples": [
                    "/content/lora_work/mock_face/samples/sample_01_lobby.png",
                    "/content/lora_work/mock_face/samples/sample_02_outdoor.png",
                ]
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_SAMPLES_DONE={json.dumps(info)}\n", stderr="")
        raise AssertionError(f"Unexpected script: {script_path.name}")

    def fake_download(session: str, remote_path: str, local_path: Path):
        local_path.parent.mkdir(parents=True, exist_ok=True)
        if local_path.suffix == ".png":
            Image.new("RGB", (64, 64), (100, 140, 180)).save(local_path, format="PNG")
        else:
            local_path.write_bytes(b"SAFETENSORS_STUB")
        return local_path

    import h3studio.wan_lora_train as mod

    monkeypatch.setattr(mod, "check_auth_nonblocking", lambda: {"authenticated": True, "reason": "ok"})
    monkeypatch.setattr(mod, "ColabSessionGuard", DummyGuard)
    monkeypatch.setattr(mod, "upload_file", fake_upload)
    monkeypatch.setattr(mod, "exec_python_file", fake_exec)
    monkeypatch.setattr(mod, "download_file", fake_download)

    cfg = WanLoraTrainConfig(name="mock_face", dataset_dir=str(ds))
    res = run_wan_lora_training(cfg, out_root, gpu="G4", dry_run=False)

    assert len(uploads) == 1
    assert uploads[0][1] == "/content/lora_ds_mock_face.tar.gz"
    assert exec_calls == ["lora_bootstrap.py", "lora_train_runner.py", "lora_train_runner.py", "lora_sample.py"]
    assert Path(res["final_lora"]).is_file()
    assert len(res["checkpoints"]) == 1
    assert Path(res["checkpoints"][0]).name == "mock_face-000400.safetensors"
    assert Path(res["samples_preview_png"]).is_file()
    manifest = json.loads(Path(res["manifest_json"]).read_text(encoding="utf-8"))
    assert manifest["dataset_count"] == 4
    assert manifest["gpu_state"]["mode"] == "bf16"


def test_wan22_generated_scripts(tmp_path: Path) -> None:
    ds = _make_dataset(tmp_path, count=4)
    pairs = validate_lora_dataset(ds)
    tar_path = tmp_path / "pack22.tar.gz"
    info = package_lora_dataset_tarball(pairs, tar_path)

    cfg = WanLoraTrainConfig(
        name="gugugaga_face_wan22",
        dataset_dir=str(ds),
        model_version="wan2.2",
        max_train_steps=1000,
        save_every_n_steps=500,
    )
    boot = generate_lora_bootstrap_script(
        cfg,
        dataset_sha256=info["sha256"],
        remote_tar_path="/content/lora_ds_gugugaga_face_wan22.tar.gz",
    )
    assert "wan2.2_t2v_low_noise_14B_fp16.safetensors" in boot
    assert "wan2.2_t2v_high_noise_14B_fp16.safetensors" in boot
    assert "wan_2.1_vae.safetensors" in boot
    assert "models_t5_umt5-xxl-enc-bf16.pth" in boot
    assert "shutil.move" in boot
    assert "shutil.copy2" not in boot

    low_runner = generate_lora_train_runner_script(
        cfg,
        attempt_id="low1",
        use_fp8_base=False,
        expert="low_noise",
    )
    assert '"--task",\\n    "t2v-A14B"' in low_runner
    assert '"--mixed_precision",\\n    "fp16"' in low_runner
    assert '"--min_timestep",\\n    "0"' in low_runner
    assert '"--max_timestep",\\n    "875"' in low_runner
    assert "--preserve_distribution_shape" in low_runner
    assert "wan2.2_t2v_low_noise_14B_fp16.safetensors" in low_runner

    high_runner = generate_lora_train_runner_script(
        cfg,
        attempt_id="high1",
        use_fp8_base=False,
        expert="high_noise",
    )
    assert '"--task",\\n    "t2v-A14B"' in high_runner
    assert '"--mixed_precision",\\n    "fp16"' in high_runner
    assert '"--min_timestep",\\n    "875"' in high_runner
    assert '"--max_timestep",\\n    "1000"' in high_runner
    assert "--preserve_distribution_shape" in high_runner
    assert "wan2.2_t2v_high_noise_14B_fp16.safetensors" in high_runner

    for label, script in (("<low>", low_runner), ("<high>", high_runner)):
        compile(script, label, "exec")
        assert "os.waitpid(pid, os.WNOHANG)" in script
        assert 'f"/proc/{pid}/stat"' in script
        assert '== "Z"' in script

    sample_no_swap = generate_lora_sample_script(
        cfg,
        remote_lora_path="/content/lora_work/gugugaga_face_wan22/out/low_noise/gugugaga_face_wan22_low_noise.safetensors",
        remote_lora_high_noise_path="/content/lora_work/gugugaga_face_wan22/out/high_noise/gugugaga_face_wan22_high_noise.safetensors",
        blocks_to_swap=0,
    )
    assert '"task": "t2v-A14B"' in sample_no_swap
    assert "--dit_high_noise" in sample_no_swap
    assert "--lora_weight_high_noise" in sample_no_swap
    assert '"blocks_to_swap": 0' in sample_no_swap
    assert 'elif CFG.get("dit_high_noise"):\n        cmd.append("--offload_inactive_dit")' in sample_no_swap
    assert 'if CFG.get("dit_high_noise"):\n            cmd.append("--lazy_loading")' in sample_no_swap

    sample_swap = generate_lora_sample_script(
        cfg,
        remote_lora_path="/content/lora_work/gugugaga_face_wan22/out/low_noise/gugugaga_face_wan22_low_noise.safetensors",
        remote_lora_high_noise_path="/content/lora_work/gugugaga_face_wan22/out/high_noise/gugugaga_face_wan22_high_noise.safetensors",
        blocks_to_swap=20,
    )
    assert '"blocks_to_swap": 20' in sample_swap


def test_wan22_dry_run_and_mocked_e2e(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ds = _make_dataset(tmp_path, count=4)
    out_root = tmp_path / "loras"

    runner = CliRunner()
    cli_res = runner.invoke(
        app,
        [
            "lora-train",
            "--model-version", "wan2.2",
            "--dataset", str(ds),
            "--name", "cli_wan22",
            "--output-dir", str(out_root),
            "--dry-run",
        ],
    )
    assert cli_res.exit_code == 0, cli_res.output
    assert "model=wan2.2" in cli_res.output
    assert "Train (low_noise):" in cli_res.output
    assert "Train (high_noise):" in cli_res.output

    exec_calls: list[str] = []

    class DummyGuard:
        def __init__(self, **kwargs):
            self.allocated_gpu = kwargs.get("gpu", "G4")

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return None

    def fake_exec(session: str, script_path: Path, timeout: int = 3600):
        exec_calls.append(script_path.name)
        if script_path.name == "lora_bootstrap.py":
            state = {
                "gpu": "NVIDIA RTX PRO 6000",
                "vram_gb": 96.0,
                "mode": "bf16",
                "use_fp8_base": False,
                "blocks_to_swap": 0,
                "cached_files": 8,
                "dataset_count": 4,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_BOOTSTRAP_STATE={json.dumps(state)}\n", stderr="")
        if script_path.name == "lora_train_runner_low_noise.py":
            info = {
                "final_lora": "/content/lora_work/mock_w22/out/low_noise/mock_w22_low_noise.safetensors",
                "checkpoints": [
                    "/content/lora_work/mock_w22/out/low_noise/mock_w22_low_noise-000500.safetensors",
                    "/content/lora_work/mock_w22/out/low_noise/mock_w22_low_noise.safetensors",
                ],
                "elapsed_s": 500.0,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_DONE={json.dumps(info)}\n", stderr="")
        if script_path.name == "lora_train_runner_high_noise.py":
            info = {
                "final_lora": "/content/lora_work/mock_w22/out/high_noise/mock_w22_high_noise.safetensors",
                "checkpoints": [
                    "/content/lora_work/mock_w22/out/high_noise/mock_w22_high_noise-000500.safetensors",
                    "/content/lora_work/mock_w22/out/high_noise/mock_w22_high_noise.safetensors",
                ],
                "elapsed_s": 500.0,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_DONE={json.dumps(info)}\n", stderr="")
        if script_path.name == "lora_sample.py":
            info = {
                "samples": [
                    "/content/lora_work/mock_w22/samples/sample_01_lobby.png",
                    "/content/lora_work/mock_w22/samples/sample_02_outdoor.png",
                ]
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_SAMPLES_DONE={json.dumps(info)}\n", stderr="")
        raise AssertionError(f"Unexpected script: {script_path.name}")

    def fake_download(session: str, remote_path: str, local_path: Path):
        local_path.parent.mkdir(parents=True, exist_ok=True)
        if local_path.suffix == ".png":
            Image.new("RGB", (64, 64), (100, 140, 180)).save(local_path, format="PNG")
        else:
            local_path.write_bytes(b"SAFETENSORS_STUB")
        return local_path

    import h3studio.wan_lora_train as mod

    monkeypatch.setattr(mod, "check_auth_nonblocking", lambda: {"authenticated": True, "reason": "ok"})
    monkeypatch.setattr(mod, "ColabSessionGuard", DummyGuard)
    monkeypatch.setattr(mod, "upload_file", lambda session, lp, rp: None)
    monkeypatch.setattr(mod, "exec_python_file", fake_exec)
    monkeypatch.setattr(mod, "download_file", fake_download)

    cfg = WanLoraTrainConfig(
        name="mock_w22",
        dataset_dir=str(ds),
        model_version="wan2.2",
        max_train_steps=1000,
        save_every_n_steps=500,
    )
    res = run_wan_lora_training(cfg, out_root, gpu="G4", dry_run=False)

    assert exec_calls == [
        "lora_bootstrap.py",
        "lora_train_runner_low_noise.py",
        "lora_train_runner_high_noise.py",
        "lora_sample.py",
    ]
    assert Path(res["final_loras"]["low_noise"]).name == "mock_w22_low_noise.safetensors"
    assert Path(res["final_loras"]["high_noise"]).name == "mock_w22_high_noise.safetensors"
    assert Path(res["final_loras"]["low_noise"]).is_file()
    assert Path(res["final_loras"]["high_noise"]).is_file()
    assert len(res["checkpoints"]) == 2
    manifest = json.loads(Path(res["manifest_json"]).read_text(encoding="utf-8"))
    assert manifest["model_version"] == "wan2.2"
    assert manifest["final_loras"] == res["final_loras"]


def test_bucket_toml_and_both_generated_scripts(tmp_path: Path) -> None:
    toml_on = build_musubi_dataset_toml("/content/d", "/content/c", resolution=768, enable_bucket=True)
    assert "enable_bucket = true" in toml_on
    assert "bucket_no_upscale = false" in toml_on

    toml_off = build_musubi_dataset_toml("/content/d", "/content/c", resolution=768, enable_bucket=False)
    assert "enable_bucket = false" in toml_off
    assert "bucket_no_upscale" not in toml_off

    ds = _make_dataset(tmp_path, count=4)
    pairs = validate_lora_dataset(ds)
    info = package_lora_dataset_tarball(pairs, tmp_path / "pack_both.tar.gz")

    cfg = WanLoraTrainConfig(
        name="qinghe_both",
        dataset_dir=str(ds),
        model_version="both",
        enable_bucket=True,
        max_train_steps=1000,
        save_every_n_steps=500,
    )
    boot = generate_lora_bootstrap_script(
        cfg,
        dataset_sha256=info["sha256"],
        remote_tar_path="/content/lora_ds_qinghe_both.tar.gz",
    )
    assert "wan2.2_t2v_low_noise_14B_fp16.safetensors" in boot
    assert "wan2.2_t2v_high_noise_14B_fp16.safetensors" in boot
    assert "wan2.1_t2v_14B_bf16.safetensors" in boot
    assert "wan_2.1_vae.safetensors" in boot
    assert "models_t5_umt5-xxl-enc-bf16.pth" in boot
    assert "enable_bucket = true" in boot

    for expert, exp_task, exp_prec, exp_dit in (
        ("low_noise", "t2v-A14B", "fp16", "wan2.2_t2v_low_noise_14B_fp16.safetensors"),
        ("high_noise", "t2v-A14B", "fp16", "wan2.2_t2v_high_noise_14B_fp16.safetensors"),
        ("wan21_animate", "t2v-14B", "bf16", "wan2.1_t2v_14B_bf16.safetensors"),
    ):
        script = generate_lora_train_runner_script(
            cfg,
            attempt_id=f"att_{expert}",
            use_fp8_base=False,
            expert=expert,
        )
        compile(script, f"<{expert}>", "exec")
        assert f'"--task",\\n    "{exp_task}"' in script
        assert f'"--mixed_precision",\\n    "{exp_prec}"' in script
        assert exp_dit in script
        if expert == "wan21_animate":
            assert "--min_timestep" not in script
            assert "--max_timestep" not in script
        else:
            assert "--min_timestep" in script
            assert "--max_timestep" in script


def test_both_dry_run_and_mocked_e2e(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ds = _make_dataset(tmp_path, count=4)
    out_root = tmp_path / "loras"

    runner = CliRunner()
    cli_res = runner.invoke(
        app,
        [
            "lora-train",
            "--model-version", "both",
            "--dataset", str(ds),
            "--name", "cli_both",
            "--output-dir", str(out_root),
            "--dry-run",
        ],
    )
    assert cli_res.exit_code == 0, cli_res.output
    assert "model=both" in cli_res.output
    assert "bucket=True" in cli_res.output
    assert "Train (low_noise):" in cli_res.output
    assert "Train (high_noise):" in cli_res.output
    assert "Train (wan21_animate):" in cli_res.output
    assert "Sample (wan22):" in cli_res.output
    assert "Sample (wan21):" in cli_res.output

    toml_txt = (out_root / "cli_both" / ".build" / "dataset.toml").read_text(encoding="utf-8")
    assert "enable_bucket = true" in toml_txt

    exec_calls: list[str] = []

    class DummyGuard:
        def __init__(self, **kwargs):
            self.allocated_gpu = kwargs.get("gpu", "G4")

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return None

    def fake_exec(session: str, script_path: Path, timeout: int = 3600):
        exec_calls.append(script_path.name)
        if script_path.name == "lora_bootstrap.py":
            state = {
                "gpu": "NVIDIA RTX PRO 6000",
                "vram_gb": 96.0,
                "mode": "bf16",
                "use_fp8_base": False,
                "blocks_to_swap": 0,
                "cached_files": 8,
                "dataset_count": 4,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_BOOTSTRAP_STATE={json.dumps(state)}\n", stderr="")
        for expert in ("low_noise", "high_noise", "wan21_animate"):
            if script_path.name == f"lora_train_runner_{expert}.py":
                info = {
                    "final_lora": f"/content/lora_work/mock_both/out/{expert}/mock_both_{expert}.safetensors",
                    "checkpoints": [
                        f"/content/lora_work/mock_both/out/{expert}/mock_both_{expert}-000500.safetensors",
                        f"/content/lora_work/mock_both/out/{expert}/mock_both_{expert}.safetensors",
                    ],
                    "elapsed_s": 400.0,
                }
                return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_DONE={json.dumps(info)}\n", stderr="")
        if script_path.name == "lora_sample_wan22.py":
            info = {
                "samples": [
                    "/content/lora_work/mock_both/samples_wan22/sample_01_lobby.png",
                    "/content/lora_work/mock_both/samples_wan22/sample_02_outdoor.png",
                ]
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_SAMPLES_DONE={json.dumps(info)}\n", stderr="")
        if script_path.name == "lora_sample_wan21.py":
            info = {
                "samples": [
                    "/content/lora_work/mock_both/samples_wan21/sample_01_lobby.png",
                    "/content/lora_work/mock_both/samples_wan21/sample_02_outdoor.png",
                ]
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_SAMPLES_DONE={json.dumps(info)}\n", stderr="")
        raise AssertionError(f"Unexpected script: {script_path.name}")

    def fake_download(session: str, remote_path: str, local_path: Path):
        local_path.parent.mkdir(parents=True, exist_ok=True)
        if local_path.suffix == ".png":
            Image.new("RGB", (64, 64), (100, 140, 180)).save(local_path, format="PNG")
        else:
            local_path.write_bytes(b"SAFETENSORS_STUB")
        return local_path

    import h3studio.wan_lora_train as mod

    monkeypatch.setattr(mod, "check_auth_nonblocking", lambda: {"authenticated": True, "reason": "ok"})
    monkeypatch.setattr(mod, "ColabSessionGuard", DummyGuard)
    monkeypatch.setattr(mod, "upload_file", lambda session, lp, rp: None)
    monkeypatch.setattr(mod, "exec_python_file", fake_exec)
    monkeypatch.setattr(mod, "download_file", fake_download)

    cfg = WanLoraTrainConfig(
        name="mock_both",
        dataset_dir=str(ds),
        model_version="both",
        max_train_steps=1000,
        save_every_n_steps=500,
    )
    res = run_wan_lora_training(cfg, out_root, gpu="G4", dry_run=False)

    assert exec_calls == [
        "lora_bootstrap.py",
        "lora_train_runner_low_noise.py",
        "lora_train_runner_high_noise.py",
        "lora_train_runner_wan21_animate.py",
        "lora_sample_wan22.py",
        "lora_sample_wan21.py",
    ]
    assert set(res["final_loras"].keys()) == {"low_noise", "high_noise", "wan21_animate"}
    for path in res["final_loras"].values():
        assert Path(path).is_file()
    assert len(res["checkpoints"]) == 3
    assert Path(res["samples_previews"]["wan22"]).is_file()
    assert Path(res["samples_previews"]["wan21"]).is_file()
    manifest = json.loads(Path(res["manifest_json"]).read_text(encoding="utf-8"))
    assert manifest["model_version"] == "both"
    assert manifest["final_loras"] == res["final_loras"]
    assert manifest["samples_previews"] == res["samples_previews"]


def test_lora_both_resume_and_skip_checkpoints(tmp_path: Path, monkeypatch) -> None:
    ds = _make_dataset(tmp_path, count=4)
    out_root = tmp_path / "loras"
    preexisting_dir = out_root / "mock_resume"
    preexisting_dir.mkdir(parents=True, exist_ok=True)
    preexisting_low = preexisting_dir / "mock_resume_low_noise.safetensors"
    preexisting_low.write_bytes(b"EXISTING_LOW_NOISE_LORA")

    exec_calls: list[str] = []
    downloaded_paths: list[str] = []

    class DummyGuard:
        def __init__(self, **kwargs) -> None:
            self.allocated_gpu = "G4"

        def __enter__(self):
            return self

        def __exit__(self, *args) -> None:
            return None

    def fake_exec(session: str, script_path: Path, timeout: int = 3600):
        exec_calls.append(script_path.name)
        if script_path.name == "lora_bootstrap.py":
            state = {
                "gpu": "RTX PRO 6000 Blackwell",
                "vram_gb": 95.0,
                "mode": "bf16",
                "use_fp8_base": False,
                "blocks_to_swap": 0,
                "cached_files": 8,
                "dataset_count": 4,
            }
            return SimpleNamespace(returncode=0, stdout=f"LORA_BOOTSTRAP_STATE={json.dumps(state)}\n", stderr="")
        for expert in ("low_noise", "high_noise", "wan21_animate"):
            if script_path.name == f"lora_train_runner_{expert}.py":
                info = {
                    "final_lora": f"/content/lora_work/mock_resume/out/{expert}/mock_resume_{expert}.safetensors",
                    "checkpoints": [
                        f"/content/lora_work/mock_resume/out/{expert}/mock_resume_{expert}-000400.safetensors",
                        f"/content/lora_work/mock_resume/out/{expert}/mock_resume_{expert}.safetensors",
                    ],
                    "elapsed_s": 400.0,
                }
                return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_DONE={json.dumps(info)}\n", stderr="")
        raise AssertionError(f"Unexpected script call: {script_path.name}")

    def fake_download(session: str, remote_path: str, local_path: Path):
        downloaded_paths.append(remote_path)
        local_path.parent.mkdir(parents=True, exist_ok=True)
        local_path.write_bytes(b"SAFETENSORS_STUB")
        return local_path

    import h3studio.wan_lora_train as mod

    monkeypatch.setattr(mod, "check_auth_nonblocking", lambda: {"authenticated": True, "reason": "ok"})
    monkeypatch.setattr(mod, "ColabSessionGuard", DummyGuard)
    monkeypatch.setattr(mod, "upload_file", lambda session, lp, rp: None)
    monkeypatch.setattr(mod, "exec_python_file", fake_exec)
    monkeypatch.setattr(mod, "download_file", fake_download)

    cfg = WanLoraTrainConfig(
        name="mock_resume",
        dataset_dir=str(ds),
        model_version="both",
        generate_samples=False,
        download_checkpoints=False,
    )
    res = run_wan_lora_training(cfg, out_root, gpu="G4", dry_run=False)

    assert exec_calls == [
        "lora_bootstrap.py",
        "lora_train_runner_high_noise.py",
        "lora_train_runner_wan21_animate.py",
    ]
    assert downloaded_paths == [
        "/content/lora_work/mock_resume/out/high_noise/mock_resume_high_noise.safetensors",
        "/content/lora_work/mock_resume/out/wan21_animate/mock_resume_wan21_animate.safetensors",
    ]
    assert preexisting_low.read_bytes() == b"EXISTING_LOW_NOISE_LORA"
    assert res["checkpoints"] == []
    assert set(res["final_loras"].keys()) == {"low_noise", "high_noise", "wan21_animate"}


def test_lora_gdrive_sync_and_fallback(tmp_path: Path, monkeypatch) -> None:
    ds = _make_dataset(tmp_path, count=4)
    out_root = tmp_path / "loras"

    class DummyGuard:
        def __init__(self, **kwargs) -> None:
            self.allocated_gpu = "G4"

        def __enter__(self):
            return self

        def __exit__(self, *args) -> None:
            return None

    def make_exec(drive_mounted: bool):
        def fake_exec(session: str, script_path: Path, timeout: int = 3600, **kwargs):
            if script_path.name == "lora_bootstrap.py":
                state = {
                    "gpu": "RTX PRO 6000 Blackwell",
                    "vram_gb": 95.0,
                    "mode": "bf16",
                    "use_fp8_base": False,
                    "blocks_to_swap": 0,
                    "cached_files": 8,
                    "dataset_count": 4,
                }
                return SimpleNamespace(returncode=0, stdout=f"LORA_BOOTSTRAP_STATE={json.dumps(state)}\n", stderr="")
            if script_path.name == "check_exists.py":
                return SimpleNamespace(returncode=0, stdout="REMOTE_EXISTS=0\n", stderr="")
            if script_path.name == "sync_to_gdrive.py":
                marker = "GDRIVE_SYNC=OK" if drive_mounted else "GDRIVE_SYNC=NOT_MOUNTED"
                return SimpleNamespace(returncode=0, stdout=marker + "\n", stderr="")
            if script_path.name == "lora_train_runner.py":
                info = {
                    "final_lora": "/content/lora_work/mock_gd/out/mock_gd.safetensors",
                    "checkpoints": [],
                    "elapsed_s": 300.0,
                }
                return SimpleNamespace(returncode=0, stdout=f"LORA_TRAIN_DONE={json.dumps(info)}\n", stderr="")
            raise AssertionError(f"Unexpected script call: {script_path.name}")

        return fake_exec

    import h3studio.wan_lora_train as mod

    monkeypatch.setattr(mod, "check_auth_nonblocking", lambda: {"authenticated": True, "reason": "ok"})
    monkeypatch.setattr(mod, "ColabSessionGuard", DummyGuard)
    monkeypatch.setattr(mod, "upload_file", lambda session, lp, rp: None)

    # Case 1: Drive mounted + skip_local_download=True -> zero local download
    dl_calls_1: list[str] = []
    monkeypatch.setattr(mod, "exec_python_file", make_exec(drive_mounted=True))
    monkeypatch.setattr(mod, "download_file", lambda s, rp, lp: dl_calls_1.append(rp) or lp)
    cfg1 = WanLoraTrainConfig(
        name="mock_gd",
        dataset_dir=str(ds),
        generate_samples=False,
        download_checkpoints=False,
        gdrive_dir="/content/drive/MyDrive/cineforge/loras",
        skip_local_download=True,
    )
    res1 = run_wan_lora_training(cfg1, out_root, gpu="G4", dry_run=False)
    assert dl_calls_1 == []
    assert res1["final_lora"] == "/content/drive/MyDrive/cineforge/loras/mock_gd/mock_gd.safetensors"
    assert res1["gdrive_loras"]["default"] == res1["final_lora"]

    # Case 2: Drive NOT mounted -> gracefully falls back to download_file
    dl_calls_2: list[str] = []
    monkeypatch.setattr(mod, "exec_python_file", make_exec(drive_mounted=False))

    def fake_dl(session: str, rp: str, lp: Path):
        dl_calls_2.append(rp)
        lp.parent.mkdir(parents=True, exist_ok=True)
        lp.write_bytes(b"FALLBACK")
        return lp

    monkeypatch.setattr(mod, "download_file", fake_dl)
    res2 = run_wan_lora_training(cfg1, out_root / "fallback", gpu="G4", dry_run=False)
    assert dl_calls_2 == ["/content/lora_work/mock_gd/out/mock_gd.safetensors"]
    assert Path(res2["final_lora"]).is_file()
    assert "gdrive_loras" not in res2
