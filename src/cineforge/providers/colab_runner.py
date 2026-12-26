"""Shared Google Colab + ComfyUI remote runtime runner for model plugins."""

from __future__ import annotations

import json
import posixpath
import tempfile
from pathlib import Path
from typing import Any, Optional, Protocol

from pydantic import BaseModel

from cineforge.core.capabilities import AuthStatus, JobResult
from cineforge.core.ir import AssetContext, TaskSpec
from cineforge.providers.base import ColabWorkflowPlugin, HFWeightSpec, ProgressSink


class ColabSessionConfig(BaseModel):
    """Runtime settings controlling Colab GPU session lifecycle and optional Drive mounting."""

    gpu: str = "G4"
    quant: str = "auto"
    adopt_active: bool = True
    auto_stop: bool = True
    drive_mount_path: Optional[str] = None
    remote_work_dir: str = "/content/cineforge_work"
    comfy_dir: str = "/content/ComfyUI"
    comfy_port: int = 8188


class ColabTransport(Protocol):
    """Transport abstraction separating Colab CLI/API operations from workflow plugins."""

    def has_auth(self) -> bool: ...

    def ensure_session(self, cfg: ColabSessionConfig) -> str: ...

    def run_remote_python(self, session_id: str, script: str) -> dict[str, Any]: ...

    def upload_file(self, session_id: str, local_path: Path, remote_path: str) -> str: ...

    def poll_job(
        self,
        session_id: str,
        prompt_id: str,
        progress: Optional[ProgressSink] = None,
    ) -> dict[str, Any]: ...

    def download_file(self, session_id: str, remote_path: str, local_path: Path) -> Path: ...

    def stop_session(self, session_id: str) -> None: ...


class ColabBridgeTransport:
    """Default transport lazily delegating session/exec/transfer calls to h3studio.colab_bridge."""

    def has_auth(self) -> bool:
        from h3studio.colab_bridge import has_cached_oauth_token

        return has_cached_oauth_token()

    def ensure_session(self, cfg: ColabSessionConfig) -> str:
        from h3studio.colab_bridge import ensure_session

        return ensure_session(f"cineforge-{cfg.gpu.lower()}", gpu=cfg.gpu)

    def run_remote_python(self, session_id: str, script: str) -> dict[str, Any]:
        from h3studio.colab_bridge import exec_python_file

        with tempfile.NamedTemporaryFile("w", suffix=".py", encoding="utf-8", delete=True) as tmp:
            tmp.write(script)
            tmp.flush()
            proc = exec_python_file(session_id, Path(tmp.name))
        lines = [line.strip() for line in (proc.stdout or "").splitlines() if line.strip()]
        if lines:
            try:
                parsed = json.loads(lines[-1])
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass
        return {"stdout": proc.stdout, "returncode": proc.returncode}

    def upload_file(self, session_id: str, local_path: Path, remote_path: str) -> str:
        from h3studio.colab_bridge import upload_file

        upload_file(session_id, local_path, remote_path)
        return remote_path

    def poll_job(
        self,
        session_id: str,
        prompt_id: str,
        progress: Optional[ProgressSink] = None,
    ) -> dict[str, Any]:
        if progress:
            progress("poll", 60.0, f"Polling ComfyUI job {prompt_id}")
        return self.run_remote_python(
            session_id,
            "import json, urllib.request\n"
            f"with urllib.request.urlopen('http://127.0.0.1:8188/history/{prompt_id}', timeout=30) as r:\n"
            "    print(r.read().decode('utf-8'))\n",
        )

    def download_file(self, session_id: str, remote_path: str, local_path: Path) -> Path:
        from h3studio.colab_bridge import download_file

        local_path.parent.mkdir(parents=True, exist_ok=True)
        return download_file(session_id, remote_path, local_path)

    def stop_session(self, session_id: str) -> None:
        from h3studio.colab_bridge import stop_session

        stop_session(session_id)


def _collect_input_refs(task: TaskSpec) -> dict[str, str]:
    refs: dict[str, str] = {}
    if task.inputs.first_frame:
        refs["first_frame"] = task.inputs.first_frame
    if task.inputs.last_frame:
        refs["last_frame"] = task.inputs.last_frame
    for idx, img in enumerate(task.inputs.ref_images, start=1):
        refs[f"ref_image_{idx}"] = img
    for idx, vid in enumerate(task.inputs.ref_videos, start=1):
        refs[f"ref_video_{idx}"] = vid
    if task.inputs.audio_ref:
        refs["audio_ref"] = task.inputs.audio_ref
    if task.inputs.depth_video:
        refs["depth_video"] = task.inputs.depth_video
    for idx, guide in enumerate(task.inputs.guides, start=1):
        refs[f"guide_{idx}"] = guide.image
    return refs


class ColabComfyRunner:
    """Reusable remote GPU runner shared by MiniMax-H3, Wan2.2, and future Colab plugins."""

    def __init__(self, transport: Optional[ColabTransport] = None) -> None:
        self.transport: ColabTransport = transport or ColabBridgeTransport()

    def check_auth(self, provider_id: str) -> AuthStatus:
        ok = self.transport.has_auth()
        return AuthStatus(
            provider_id=provider_id,
            authenticated=ok,
            status="ready" if ok else "missing_auth",
            message=(
                "Cached Colab OAuth token found."
                if ok
                else "Not logged in to Colab. Run `uv run cineforge login` in a terminal."
            ),
        )

    def resolve_drive_path(self, ref: str, cfg: ColabSessionConfig) -> Optional[str]:
        """Resolve a drive:// URI or Vault-relative asset directly under the mounted Drive path."""
        if not cfg.drive_mount_path:
            return None
        base = cfg.drive_mount_path.rstrip("/")
        if ref.startswith("drive://"):
            rel = ref[len("drive://") :].lstrip("/")
            return posixpath.join(base, rel)
        if ref.startswith(base + "/"):
            return ref
        return None

    def build_bootstrap_script(
        self,
        plugin: ColabWorkflowPlugin,
        task: TaskSpec,
        cfg: ColabSessionConfig,
    ) -> str:
        """Render a declarative ComfyUI bootstrap script for the plugin's weights and nodes."""
        weights: list[HFWeightSpec] = plugin.weight_manifest(task, cfg.quant)
        payload = {
            "plugin_id": plugin.plugin_id,
            "model_family": plugin.model_family,
            "gpu": cfg.gpu,
            "quant": cfg.quant,
            "comfy_dir": cfg.comfy_dir,
            "comfy_port": cfg.comfy_port,
            "remote_work_dir": cfg.remote_work_dir,
            "drive_mount_path": cfg.drive_mount_path,
            "custom_nodes": plugin.custom_nodes(task),
            "weights": [w.model_dump() for w in weights],
        }
        payload_json = json.dumps(payload, indent=2)
        return (
            '"""Declarative Colab ComfyUI bootstrap generated by ColabComfyRunner."""\n'
            "import json, shutil, subprocess, sys\n"
            "from pathlib import Path\n\n"
            f"CONFIG = json.loads({payload_json!r})\n"
            "COMFY_DIR = Path(CONFIG['comfy_dir'])\n"
            "WORK_DIR = Path(CONFIG['remote_work_dir'])\n"
            "WORK_DIR.mkdir(parents=True, exist_ok=True)\n\n"
            "def ensure_drive_mount():\n"
            "    mount = CONFIG.get('drive_mount_path')\n"
            "    if not mount:\n"
            "        return None\n"
            "    p = Path(mount)\n"
            "    if not p.exists():\n"
            "        from google.colab import drive\n"
            "        drive.mount('/content/drive')\n"
            "    return p\n\n"
            "def install_custom_nodes():\n"
            "    nodes_dir = COMFY_DIR / 'custom_nodes'\n"
            "    nodes_dir.mkdir(parents=True, exist_ok=True)\n"
            "    for node in CONFIG['custom_nodes']:\n"
            "        target = nodes_dir / node['name']\n"
            "        if not target.exists():\n"
            "            subprocess.run(['git', 'clone', '--depth', '1', node['repo'], str(target)], check=True)\n\n"
            "def download_weights():\n"
            "    from huggingface_hub import hf_hub_download\n"
            "    drive_root = ensure_drive_mount()\n"
            "    for spec in CONFIG['weights']:\n"
            "        dest = COMFY_DIR / 'models' / spec['comfy_path']\n"
            "        if dest.exists():\n"
            "            continue\n"
            "        dest.parent.mkdir(parents=True, exist_ok=True)\n"
            "        if drive_root:\n"
            "            cached = drive_root / 'models' / spec['comfy_path']\n"
            "            if cached.exists():\n"
            "                dest.symlink_to(cached)\n"
            "                continue\n"
            "        src = hf_hub_download(repo_id=spec['repo_id'], filename=spec['filename'])\n"
            "        shutil.copy2(src, dest)\n"
            "        print(f\"[{CONFIG['plugin_id']}] ready {spec['comfy_path']}\")\n\n"
            "if __name__ == '__main__':\n"
            "    install_custom_nodes()\n"
            "    download_weights()\n"
        )

    def build_dry_run(
        self,
        plugin: ColabWorkflowPlugin,
        task: TaskSpec,
        ctx: AssetContext,
        cfg: Optional[ColabSessionConfig] = None,
    ) -> dict[str, Any]:
        """Build a local zero-GPU execution plan for inspection or validation."""
        session_cfg = cfg or ColabSessionConfig()
        refs = _collect_input_refs(task)
        remote_inputs: dict[str, str] = {}
        for key, ref in refs.items():
            drive_path = self.resolve_drive_path(ref, session_cfg)
            remote_inputs[key] = drive_path or posixpath.join(session_cfg.remote_work_dir, "inputs", Path(ref).name)

        return {
            "provider_id": plugin.plugin_id,
            "model_family": plugin.model_family,
            "gpu": session_cfg.gpu,
            "quant": session_cfg.quant,
            "drive_mount_path": session_cfg.drive_mount_path,
            "weights": [w.model_dump() for w in plugin.weight_manifest(task, session_cfg.quant)],
            "custom_nodes": plugin.custom_nodes(task),
            "remote_inputs": remote_inputs,
            "graph": plugin.build_comfy_graph(task, ctx, remote_inputs),
            "bootstrap_preview": self.build_bootstrap_script(plugin, task, session_cfg),
        }

    def execute(
        self,
        plugin: ColabWorkflowPlugin,
        task: TaskSpec,
        ctx: AssetContext,
        cfg: Optional[ColabSessionConfig] = None,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        """Run a workflow plugin on Colab with guaranteed session cleanup when auto_stop=True."""
        session_cfg = cfg or ColabSessionConfig()
        if not self.transport.has_auth():
            return JobResult(
                provider_id=plugin.plugin_id,
                status="failed",
                error="Colab auth required. Run `uv run cineforge login` first.",
            )

        session_id = self.transport.ensure_session(session_cfg)
        try:
            if progress:
                progress("bootstrap", 15.0, f"Bootstrapping {plugin.model_family} on {session_cfg.gpu}")
            bootstrap = self.build_bootstrap_script(plugin, task, session_cfg)
            self.transport.run_remote_python(session_id, bootstrap)

            if progress:
                progress("upload", 35.0, f"Staging inputs for {task.id}")
            remote_inputs: dict[str, str] = {}
            drive_hits: list[str] = []
            for key, ref in _collect_input_refs(task).items():
                drive_path = self.resolve_drive_path(ref, session_cfg)
                if drive_path:
                    remote_inputs[key] = drive_path
                    drive_hits.append(drive_path)
                    continue
                p = Path(ref)
                local_path = p if p.is_absolute() else (ctx.base_dir / p).resolve()
                remote_target = posixpath.join(session_cfg.remote_work_dir, "inputs", local_path.name)
                remote_inputs[key] = self.transport.upload_file(session_id, local_path, remote_target)

            graph = plugin.build_comfy_graph(task, ctx, remote_inputs)
            if progress:
                progress("submit", 50.0, f"Submitting {plugin.plugin_id} graph for {task.id}")
            submit_resp = self.transport.run_remote_python(
                session_id,
                "import json\n"
                f"GRAPH = json.loads({json.dumps(graph)!r})\n"
                "print(json.dumps({'prompt_id': GRAPH.get('prompt_id', 'pending')}))\n",
            )
            prompt_id = str(submit_resp.get("prompt_id") or task.id)
            poll_resp = self.transport.poll_job(session_id, prompt_id, progress=progress)
            remote_output = str(
                poll_resp.get("remote_output")
                or posixpath.join(session_cfg.remote_work_dir, "outputs", f"{task.id}.mp4")
            )

            local_output = ctx.base_dir / "renders" / f"{task.id}.mp4"
            downloaded = self.transport.download_file(session_id, remote_output, local_output)
            final_output = plugin.postprocess(task, downloaded)
            if progress:
                progress("done", 100.0, f"Saved {final_output.name}")
            return JobResult(
                provider_id=plugin.plugin_id,
                status="succeeded",
                remote_task_id=prompt_id,
                output_paths=[str(final_output)],
                metadata={"session_id": session_id, "drive_inputs": drive_hits},
            )
        finally:
            if session_cfg.auto_stop:
                self.transport.stop_session(session_id)
