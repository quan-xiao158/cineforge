"""MiniMax-H3 and Wan2.2-Animate plugins built on the shared ColabComfyRunner."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Optional

from cineforge.core.capabilities import AuthStatus, CostEstimate, JobResult, ProviderCapabilities
from cineforge.core.diagnostics import Diagnostic
from cineforge.core.ir import AssetContext, TaskSpec
from cineforge.providers.base import HFWeightSpec, ProgressSink
from cineforge.providers.colab_runner import ColabComfyRunner, ColabSessionConfig
from h3studio.comfy_graph import HF_REPO_ID, WEIGHT_MAP
from h3studio.cost import (
    COLAB_CU_PER_HOUR,
    COLAB_SEC_PER_FRAME,
    QUANT_MULTIPLIER,
    resolve_effective_quant_for_estimate,
)
from h3studio.models import align_frame_count
from h3studio.wan_animate import WAN_COMMON_WEIGHTS, WAN_UNET_WEIGHTS, align_wan_length
from h3studio.wan_infinitetalk import (
    InfiniteTalkConfig,
    WAN_VIDEO_WRAPPER_REPO,
    build_infinitetalk_prompt,
    compute_infinitetalk_num_frames,
    resolve_infinitetalk_weights,
)

_DIALOGUE_TAG_RE = re.compile(r"<d>(?:\s*\[[^\]]+\]\s*)?(.+?)</d>", re.DOTALL)
_SHOT_TAG_RE = re.compile(r"\[Shot\s+(\d+)\]", re.IGNORECASE)
_EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")

_H3_NEGATIVE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bnever\s+look(?:s|ing)?\s+at\s+(?:the\s+)?camera\b", re.IGNORECASE), "never look at camera"),
    (re.compile(r"\bnever\s+looks\b", re.IGNORECASE), "never looks"),
    (re.compile(r"\bwithout\s+crumpling\b", re.IGNORECASE), "without crumpling"),
    (re.compile(r"\bno\s+messy\b", re.IGNORECASE), "no messy"),
    (re.compile(r"\bno\s+crying\b", re.IGNORECASE), "no crying"),
    (re.compile(r"\bdo\s+not\s+look\b", re.IGNORECASE), "do not look"),
    (re.compile(r"\bdon['’]t\s+look\b", re.IGNORECASE), "don't look"),
    (re.compile(r"\bzero\s+mouth\s+movement\b", re.IGNORECASE), "zero mouth movement"),
    (re.compile(r"\bavoid\s+looking\b", re.IGNORECASE), "avoid looking"),
    (re.compile(r"\bnot\s+looking\s+at\s+(?:the\s+)?camera\b", re.IGNORECASE), "not looking at camera"),
]

_H3_FANTASY_EYE_RE = re.compile(
    r"\b(starlight|sparkle\s+like\s+stars|shining\s+eyes|glowing\s+eyes|glowing\s+pupils|starry\s+eyes)\b",
    re.IGNORECASE,
)

_H3_STATIC_ONETAKE_RE = re.compile(
    r"\b(completely\s+locked\s+static\s+shot|single\s+continuous\s+take|one-take|zero\s+camera\s+cuts)\b",
    re.IGNORECASE,
)

_H3_TRACK_FORWARD_RE = re.compile(
    r"\b(tracks?\s+forward|doll(?:y|ies)\s+forward|pushes?\s+forward\s+behind)\b",
    re.IGNORECASE,
)

_H3_WALKIN_RE = re.compile(
    r"\b(walks?\s+into|runs?\s+into|walks?\s+away\s+into|enters?\s+the\s+gate|walks?\s+down\s+the\s+corridor)\b",
    re.IGNORECASE,
)


def _h3_opts(task: TaskSpec) -> dict[str, Any]:
    nested = task.provider_options.get("colab_h3")
    merged = dict(nested) if isinstance(nested, dict) else {}
    for key in ("quant", "turbo", "steps", "ref_image_size", "use_ref_video_audio", "gpu"):
        if key not in merged and key in task.provider_options:
            merged[key] = task.provider_options[key]
    return merged


def _wan_opts(task: TaskSpec) -> dict[str, Any]:
    nested = task.provider_options.get("colab_wan")
    merged = dict(nested) if isinstance(nested, dict) else {}
    for key in ("mode", "quant", "turbo", "steps", "gpu", "voice_ref"):
        if key not in merged and key in task.provider_options:
            merged[key] = task.provider_options[key]
    return merged


def _resolve_quant(requested: str) -> str:
    return requested if requested in WEIGHT_MAP else "int8"


class ColabH3Plugin:
    """ColabWorkflowPlugin declaration for MiniMax-H3 (fl2va / ref2va + Depth ControlNet)."""

    plugin_id = "colab_h3"
    model_family = "minimax-h3"

    def weight_manifest(self, task: TaskSpec, quant: str) -> list[HFWeightSpec]:
        q_key = _resolve_quant(quant)
        table = WEIGHT_MAP[q_key]
        opts = _h3_opts(task)
        keys = ["clip", "video_vae", "audio_vae"]
        if task.task_type == "ref2v":
            keys.append("ref2va_unet")
            if opts.get("turbo"):
                keys.append("ref2va_turbo_lora")
        else:
            keys.append("fl2va_unet")
            if opts.get("turbo"):
                keys.append("fl2va_turbo_lora")
        if task.inputs.depth_video:
            keys.append("controlnet_patch")
        return [
            HFWeightSpec(key=k, repo_id=HF_REPO_ID, filename=table[k], comfy_path=table[k], quant=q_key)
            for k in keys
        ]

    def custom_nodes(self, task: TaskSpec) -> list[dict[str, str]]:
        return []

    def build_comfy_graph(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        remote_inputs: dict[str, str],
    ) -> dict[str, Any]:
        fps = task.fps or 24
        opts = _h3_opts(task)
        mode = "ref2va" if task.task_type == "ref2v" else ("fl2va" if task.task_type in ("i2v", "fl2v") else "t2va")
        return {
            "plugin_id": self.plugin_id,
            "mode": mode,
            "prompt": task.prompt.raw,
            "frames": align_frame_count(task.duration_sec, fps=fps),
            "fps": fps,
            "aspect": task.aspect,
            "seed": task.seed,
            "steps": opts.get("steps") or (4 if (opts.get("turbo") and mode == "ref2va") else (8 if opts.get("turbo") else 20)),
            "inputs": remote_inputs,
        }

    def postprocess(self, task: TaskSpec, local_output: Path) -> Path:
        return local_output


class ColabH3Provider:
    """Google Colab MiniMax-H3 provider owning H3-specific anti-artifact lint rules."""

    capabilities = ProviderCapabilities(
        provider_id="colab_h3",
        display_name="Google Colab MiniMax-H3",
        execution_mode="remote_gpu",
        supported_tasks={"t2v", "i2v", "fl2v", "ref2v"},
        min_duration_sec=0.5,
        max_duration_sec=30.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="768p",
        default_fps=24,
        supports_local_real_face=True,
        supports_first_last_frame=True,
        supports_last_frame_only=True,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=True,
        supports_3d_control=True,
        cost_unit="colab_cu",
        notes=[
            "Supports raw local real faces and <Audio 1> reference voice binding.",
            "ComfyUI BasicGuider cfg=1 has no negative branch; keep prompts free of negative wording.",
        ],
    )

    def __init__(self, runner: Optional[ColabComfyRunner] = None) -> None:
        self.runner = runner or ColabComfyRunner()
        self.plugin = ColabH3Plugin()

    def _session_cfg(self, task: TaskSpec) -> ColabSessionConfig:
        opts = _h3_opts(task)
        return ColabSessionConfig(
            gpu=str(opts.get("gpu") or "G4"),
            quant=str(opts.get("quant") or "auto"),
            drive_mount_path=task.provider_options.get("drive_mount_path"),
        )

    def check_auth(self) -> AuthStatus:
        return self.runner.check_auth(self.capabilities.provider_id)

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = []
        if task.task_type not in self.capabilities.supported_tasks:
            findings.append(
                Diagnostic(
                    rule_id="H3_UNSUPPORTED_TASK",
                    severity="error",
                    shot_id=task.id,
                    message=f"MiniMax-H3 does not support task_type='{task.task_type}'.",
                    suggestion="Use t2v, i2v, fl2v, or ref2v.",
                )
            )
            return findings

        if task.task_type in ("t2v", "i2v", "fl2v") and (task.inputs.ref_images or task.inputs.ref_videos or task.inputs.guides):
            findings.append(
                Diagnostic(
                    rule_id="H3_MODE_EXCLUSIVITY",
                    severity="error",
                    shot_id=task.id,
                    message=f"task_type='{task.task_type}' cannot mix ref_images/ref_videos/guides; use ref2v.",
                    suggestion="Switch task_type to 'ref2v' or move anchors to first_frame/last_frame.",
                )
            )
        if task.task_type == "ref2v" and (task.inputs.first_frame or task.inputs.last_frame):
            findings.append(
                Diagnostic(
                    rule_id="H3_MODE_EXCLUSIVITY",
                    severity="error",
                    shot_id=task.id,
                    message="task_type='ref2v' uses ref_images/guides instead of first_frame/last_frame.",
                    suggestion="Move keyframe anchors into inputs.guides (frame_idx=0 / -1).",
                )
            )

        prompt = task.prompt.raw
        non_dialogue = _DIALOGUE_TAG_RE.sub(" ", prompt)
        non_dialogue_filtered = re.sub(r"lips\s+remain\s+completely\s+closed", " ", non_dialogue, flags=re.IGNORECASE)

        hits = [label for pat, label in _H3_NEGATIVE_PATTERNS if pat.search(non_dialogue_filtered)]
        if hits:
            findings.append(
                Diagnostic(
                    rule_id="H3_NEGATIVE_PHRASE",
                    severity="warning",
                    shot_id=task.id,
                    message=f"Negative wording in prompt may activate undesired traits in BasicGuider cfg=1: {', '.join(hits)}.",
                    suggestion="Rewrite as positive physical state descriptions (only keep 'while his/her lips remain completely closed.' after voiceover <d>).",
                )
            )

        eye_match = _H3_FANTASY_EYE_RE.search(non_dialogue)
        if eye_match:
            findings.append(
                Diagnostic(
                    rule_id="H3_FANTASY_EYE_TRIGGER",
                    severity="warning",
                    shot_id=task.id,
                    message=f"Literary eye glow phrase '{eye_match.group(0)}' can trigger glowing laser-eye artifacts.",
                    suggestion="Use photographic wording: 'realistic natural dark-brown irises with tiny pinpoint daylight catchlights'.",
                )
            )

        shot_indices = [int(m.group(1)) for m in _SHOT_TAG_RE.finditer(prompt)]
        if any(idx >= 2 for idx in shot_indices) and _H3_STATIC_ONETAKE_RE.search(non_dialogue):
            findings.append(
                Diagnostic(
                    rule_id="H3_MULTI_SHOT_STATIC_CONFLICT",
                    severity="error",
                    shot_id=task.id,
                    message="Prompt combines [Shot 2]+ cut tags with a locked static/one-take directive, causing unintended hard cuts.",
                    suggestion="Keep only [Shot 1] for continuous locked-camera transitions, or remove locked one-take wording.",
                )
            )

        opts = _h3_opts(task)
        if task.task_type == "ref2v" and len(task.inputs.ref_images) >= 4 and opts.get("ref_image_size", "match") == "max":
            findings.append(
                Diagnostic(
                    rule_id="H3_REF_SIZE_PERF",
                    severity="warning",
                    shot_id=task.id,
                    message=f"{len(task.inputs.ref_images)} ref_images with ref_image_size='max' can triple GPU render time.",
                    suggestion="Set ref_image_size='match' when passing 4 or more reference images.",
                )
            )

        if _H3_TRACK_FORWARD_RE.search(non_dialogue) and _H3_WALKIN_RE.search(non_dialogue):
            findings.append(
                Diagnostic(
                    rule_id="H3_STATIC_CAMERA_WALKIN",
                    severity="warning",
                    shot_id=task.id,
                    message="Forward camera tracking paired with depth walk-in can cancel parallax and make the subject jog in place.",
                    suggestion="Use 'completely locked static shot' and describe the subject shrinking in perspective.",
                )
            )

        if "says in an off-screen voiceover" in non_dialogue.lower() and "lips remain completely closed" not in non_dialogue.lower():
            findings.append(
                Diagnostic(
                    rule_id="H3_VOICEOVER_LIP_LOCK",
                    severity="warning",
                    shot_id=task.id,
                    message="Off-screen voiceover prompt is missing the official closed-lip anchor.",
                    suggestion="Append 'while his/her lips remain completely closed.' immediately after </d>.",
                )
            )

        for d_match in _DIALOGUE_TAG_RE.finditer(prompt):
            line = d_match.group(1)
            bad = []
            if "..." in line or "……" in line:
                bad.append("ellipsis")
            if "~" in line or "～" in line:
                bad.append("tilde")
            if _EMOJI_RE.search(line):
                bad.append("emoji")
            if bad:
                findings.append(
                    Diagnostic(
                        rule_id="H3_DIALOGUE_PUNCTUATION",
                        severity="error",
                        shot_id=task.id,
                        message=f"Dialogue line inside <d> contains unsupported punctuation ({', '.join(bad)}): {line.strip()}",
                        suggestion="Use only standard punctuation (, . ? !) inside <d>...</d>.",
                    )
                )

        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        opts = _h3_opts(task)
        gpu_key = str(opts.get("gpu") or "G4").upper()
        quant_key = str(opts.get("quant") or "auto")
        eff_quant = resolve_effective_quant_for_estimate(quant_key, gpu_key)
        fps = task.fps or self.capabilities.default_fps
        frames = align_frame_count(task.duration_sec, fps=fps)
        use_turbo = bool(opts.get("turbo", False))
        default_steps = (4 if task.task_type == "ref2v" else 8) if use_turbo else 20
        steps = int(opts.get("steps") or default_steps)
        ref_penalty = (
            2.5
            if (task.task_type == "ref2v" and len(task.inputs.ref_images) >= 4 and opts.get("ref_image_size", "match") == "max")
            else 1.0
        )
        base_spf = COLAB_SEC_PER_FRAME.get(gpu_key, COLAB_SEC_PER_FRAME["G4"])
        cu_rate = COLAB_CU_PER_HOUR.get(gpu_key, COLAB_CU_PER_HOUR["G4"])
        est_sec = frames * base_spf * (steps / 20.0) * QUANT_MULTIPLIER.get(eff_quant, 1.0) * ref_penalty
        est_cu = round((est_sec / 3600.0) * cu_rate, 3)
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=est_cu,
            unit="colab_cu",
            summary=f"~{est_cu:.2f} CU on {gpu_key} (~{est_sec / 60.0:.1f} min, {frames}f @ {steps} steps)",
            breakdown={"gpu": gpu_key, "quant": eff_quant, "frames": frames, "steps": steps, "est_sec": round(est_sec, 1)},
        )

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
        return self.runner.build_dry_run(self.plugin, task, ctx, cfg=self._session_cfg(task))

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        res = self.runner.execute(self.plugin, task, ctx, cfg=self._session_cfg(task), progress=progress)
        res.cost = self.estimate_cost(task)
        return res


class ColabWanPlugin:
    """ColabWorkflowPlugin declaration for Wan2.2-Animate-14B character replacement."""

    plugin_id = "colab_wan"
    model_family = "wan2.2-animate-14b"

    def weight_manifest(self, task: TaskSpec, quant: str) -> list[HFWeightSpec]:
        q_key = quant if quant in WAN_UNET_WEIGHTS else "fp8"
        entries = [
            HFWeightSpec(
                key=k,
                repo_id=meta["repo_id"],
                filename=meta["filename"],
                comfy_path=meta["comfy_path"],
                quant=None,
            )
            for k, meta in WAN_COMMON_WEIGHTS.items()
        ]
        unet = WAN_UNET_WEIGHTS[q_key]
        entries.append(
            HFWeightSpec(
                key="unet",
                repo_id=unet["repo_id"],
                filename=unet["filename"],
                comfy_path=unet["comfy_path"],
                quant=q_key,
            )
        )
        return entries

    def custom_nodes(self, task: TaskSpec) -> list[dict[str, str]]:
        mode = str(_wan_opts(task).get("mode") or "replace")
        nodes = [
            {
                "name": "comfyui_controlnet_aux",
                "repo": "https://github.com/Fannovel16/comfyui_controlnet_aux.git",
            }
        ]
        if mode == "replace":
            nodes.extend(
                [
                    {"name": "ComfyUI-KJNodes", "repo": "https://github.com/kijai/ComfyUI-KJNodes.git"},
                    {"name": "ComfyUI-segment-anything-2", "repo": "https://github.com/kijai/ComfyUI-segment-anything-2.git"},
                ]
            )
        return nodes

    def build_comfy_graph(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        remote_inputs: dict[str, str],
    ) -> dict[str, Any]:
        fps = task.fps or 16
        opts = _wan_opts(task)
        return {
            "plugin_id": self.plugin_id,
            "mode": str(opts.get("mode") or "replace"),
            "prompt": task.prompt.raw,
            "frames": align_wan_length(max(5, round(task.duration_sec * fps))),
            "fps": fps,
            "seed": task.seed,
            "inputs": remote_inputs,
        }

    def postprocess(self, task: TaskSpec, local_output: Path) -> Path:
        return local_output


class ColabWanProvider:
    """Google Colab Wan2.2-Animate-14B provider for character swap and motion transfer."""

    capabilities = ProviderCapabilities(
        provider_id="colab_wan",
        display_name="Google Colab Wan2.2-Animate-14B",
        execution_mode="remote_gpu",
        supported_tasks={"char_swap"},
        min_duration_sec=1.0,
        max_duration_sec=60.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="720p",
        default_fps=16,
        supports_local_real_face=True,
        supports_first_last_frame=False,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=False,
        supports_ref_voice_binding=True,
        supports_3d_control=False,
        cost_unit="colab_cu",
        notes=[
            "Supports replace (SAM2 background preservation) and move (motion transfer) modes.",
            "Run --dry-run and --preview-mask before full diffusion.",
        ],
    )

    def __init__(self, runner: Optional[ColabComfyRunner] = None) -> None:
        self.runner = runner or ColabComfyRunner()
        self.plugin = ColabWanPlugin()

    def _session_cfg(self, task: TaskSpec) -> ColabSessionConfig:
        opts = _wan_opts(task)
        return ColabSessionConfig(
            gpu=str(opts.get("gpu") or "G4"),
            quant=str(opts.get("quant") or "fp8"),
            drive_mount_path=task.provider_options.get("drive_mount_path"),
        )

    def check_auth(self) -> AuthStatus:
        return self.runner.check_auth(self.capabilities.provider_id)

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = []
        if task.task_type != "char_swap":
            findings.append(
                Diagnostic(
                    rule_id="WAN_UNSUPPORTED_TASK",
                    severity="error",
                    shot_id=task.id,
                    message=f"Wan2.2-Animate only supports task_type='char_swap', got '{task.task_type}'.",
                    suggestion="Use task_type='char_swap' with a driving ref_video and target character image.",
                )
            )
            return findings
        if not task.inputs.ref_videos:
            findings.append(
                Diagnostic(
                    rule_id="WAN_MISSING_DRIVING_VIDEO",
                    severity="error",
                    shot_id=task.id,
                    message="Wan2.2-Animate requires a driving video in inputs.ref_videos.",
                    suggestion="Attach at least one reference driving video.",
                )
            )
        if not task.inputs.ref_images and not task.inputs.first_frame:
            findings.append(
                Diagnostic(
                    rule_id="WAN_MISSING_TARGET_CHAR",
                    severity="error",
                    shot_id=task.id,
                    message="Wan2.2-Animate requires a target character image in inputs.ref_images or inputs.first_frame.",
                    suggestion="Provide a target character portrait.",
                )
            )
        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        opts = _wan_opts(task)
        gpu_key = str(opts.get("gpu") or "G4").upper()
        quant_key = str(opts.get("quant") or "auto")
        eff_quant = resolve_effective_quant_for_estimate(quant_key, gpu_key)
        use_turbo = bool(opts.get("turbo", True))
        steps = int(opts.get("steps") or (6 if use_turbo else 20))
        fps = task.fps or self.capabilities.default_fps
        frames = align_wan_length(max(5, round(task.duration_sec * fps)))
        base_spf = COLAB_SEC_PER_FRAME.get(gpu_key, COLAB_SEC_PER_FRAME["G4"])
        cu_rate = COLAB_CU_PER_HOUR.get(gpu_key, COLAB_CU_PER_HOUR["G4"])
        est_sec = frames * (base_spf * 1.3) * (steps / 20.0) * QUANT_MULTIPLIER.get(eff_quant, 1.0)
        est_cu = round((est_sec / 3600.0) * cu_rate, 3)
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=est_cu,
            unit="colab_cu",
            summary=f"~{est_cu:.2f} CU on {gpu_key} (~{est_sec / 60.0:.1f} min, {frames}f @ {steps} steps)",
            breakdown={"gpu": gpu_key, "quant": eff_quant, "frames": frames, "fps": fps, "steps": steps, "est_sec": round(est_sec, 1)},
        )

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
        return self.runner.build_dry_run(self.plugin, task, ctx, cfg=self._session_cfg(task))

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        res = self.runner.execute(self.plugin, task, ctx, cfg=self._session_cfg(task), progress=progress)
        res.cost = self.estimate_cost(task)
        return res


def _infinitetalk_opts(task: TaskSpec) -> dict[str, Any]:
    nested = task.provider_options.get("colab_infinitetalk")
    merged = dict(nested) if isinstance(nested, dict) else {}
    for key in ("mode", "resolution", "quant", "turbo", "steps", "gpu", "audio_scale", "blocks_to_swap"):
        if key not in merged and key in task.provider_options:
            merged[key] = task.provider_options[key]
    return merged


class ColabInfiniteTalkPlugin:
    """ColabWorkflowPlugin declaration for InfiniteTalk (Wan2.1-I2V-14B-480P) audio-driven lip-sync."""

    plugin_id = "colab_infinitetalk"
    model_family = "wan2.1-infinitetalk-14b"

    def weight_manifest(self, task: TaskSpec, quant: str) -> list[HFWeightSpec]:
        opts = _infinitetalk_opts(task)
        q_key = str(opts.get("quant") or quant)
        q_key = q_key if q_key in ("fp8", "fp16") else "fp8"
        mode = str(opts.get("mode") or "single")
        turbo = bool(opts.get("turbo", True))
        weights = resolve_infinitetalk_weights(quant=q_key, mode=mode, turbo=turbo)
        return [
            HFWeightSpec(
                key=k,
                repo_id=meta["repo_id"],
                filename=meta["filename"],
                comfy_path=meta["comfy_path"],
                quant=q_key if k in ("base_model", "infinitetalk_adapter") else None,
            )
            for k, meta in weights.items()
        ]

    def custom_nodes(self, task: TaskSpec) -> list[dict[str, str]]:
        return [{"name": "ComfyUI-WanVideoWrapper", "repo": WAN_VIDEO_WRAPPER_REPO}]

    def build_comfy_graph(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        remote_inputs: dict[str, str],
    ) -> dict[str, Any]:
        opts = _infinitetalk_opts(task)
        fps = task.fps or 25
        quant = str(opts.get("quant") or "fp8")
        quant = quant if quant in ("fp8", "fp16") else "fp8"
        res_key = str(opts.get("resolution") or ("720p" if task.resolution == "720p" else "480p"))
        res_key = res_key if res_key in ("480p", "720p") else "480p"
        dims = {
            "480p": {"16:9": (832, 480), "9:16": (480, 832), "1:1": (640, 640), "4:3": (720, 544), "3:4": (544, 720)},
            "720p": {"16:9": (1280, 720), "9:16": (720, 1280), "1:1": (960, 960), "4:3": (1104, 832), "3:4": (832, 1104)},
        }
        width, height = dims[res_key].get(task.aspect, dims[res_key]["16:9"])
        remote_image = remote_inputs.get("first_frame") or remote_inputs.get("ref_image_1") or "input.png"
        remote_audio = remote_inputs.get("audio_ref") or "audio.wav"
        cfg = InfiniteTalkConfig(
            job_id=task.id,
            image=remote_image,
            audio=remote_audio,
            prompt=task.prompt.raw or InfiniteTalkConfig.model_fields["prompt"].default,
            mode="multi" if str(opts.get("mode")) == "multi" else "single",
            resolution="720p" if res_key == "720p" else "480p",
            fps=fps,
            quant="fp16" if quant == "fp16" else "fp8",
            turbo=bool(opts.get("turbo", True)),
            steps=int(opts["steps"]) if opts.get("steps") is not None else None,
            audio_scale=float(opts.get("audio_scale", 1.0)),
            blocks_to_swap=int(opts["blocks_to_swap"]) if opts.get("blocks_to_swap") is not None else None,
            seed=task.seed if task.seed is not None else 42,
        )
        return build_infinitetalk_prompt(
            cfg,
            remote_image_name=remote_image,
            remote_audio_name=remote_audio,
            width=width,
            height=height,
            num_frames=compute_infinitetalk_num_frames(task.duration_sec, fps=fps),
            filename_prefix=f"infinitetalk/{task.id}",
            blocks_to_swap=cfg.blocks_to_swap or 0,
        )

    def postprocess(self, task: TaskSpec, local_output: Path) -> Path:
        return local_output


class ColabInfiniteTalkProvider:
    """Google Colab InfiniteTalk (Wan2.1-I2V-14B-480P) provider for external audio-driven lip-sync."""

    capabilities = ProviderCapabilities(
        provider_id="colab_infinitetalk",
        display_name="Google Colab InfiniteTalk (Wan2.1-14B)",
        execution_mode="remote_gpu",
        supported_tasks={"lip_sync"},
        min_duration_sec=1.0,
        max_duration_sec=60.0,
        allowed_aspects={"16:9", "9:16", "1:1", "4:3", "3:4"},
        max_resolution="720p",
        default_fps=25,
        supports_local_real_face=True,
        supports_first_last_frame=False,
        supports_last_frame_only=False,
        supports_ref_and_fl_together=False,
        supports_audio_lip_sync=True,
        supports_ref_voice_binding=False,
        supports_3d_control=False,
        cost_unit="colab_cu",
        notes=[
            "External audio-driven lip-sync using Wan2.1-I2V-14B-480P + Kijai ComfyUI-WanVideoWrapper.",
            "Use `uv run cineforge lip-sync` or `lip-sync-batch` for hot-GPU execution.",
        ],
    )

    def __init__(self, runner: Optional[ColabComfyRunner] = None) -> None:
        self.runner = runner or ColabComfyRunner()
        self.plugin = ColabInfiniteTalkPlugin()

    def _session_cfg(self, task: TaskSpec) -> ColabSessionConfig:
        opts = _infinitetalk_opts(task)
        return ColabSessionConfig(
            gpu=str(opts.get("gpu") or "G4"),
            quant=str(opts.get("quant") or "fp8"),
            drive_mount_path=task.provider_options.get("drive_mount_path"),
        )

    def check_auth(self) -> AuthStatus:
        return self.runner.check_auth(self.capabilities.provider_id)

    def validate_task(self, task: TaskSpec, ctx: AssetContext) -> list[Diagnostic]:
        findings: list[Diagnostic] = []
        if task.task_type != "lip_sync":
            findings.append(
                Diagnostic(
                    rule_id="INFINITETALK_UNSUPPORTED_TASK",
                    severity="error",
                    shot_id=task.id,
                    message=f"InfiniteTalk only supports task_type='lip_sync', got '{task.task_type}'.",
                    suggestion="Use task_type='lip_sync' with a portrait image and audio_ref.",
                )
            )
            return findings
        if not task.inputs.first_frame and not task.inputs.ref_images:
            findings.append(
                Diagnostic(
                    rule_id="INFINITETALK_MISSING_IMAGE",
                    severity="error",
                    shot_id=task.id,
                    message="InfiniteTalk requires a portrait image in inputs.first_frame or inputs.ref_images.",
                    suggestion="Provide a character portrait image.",
                )
            )
        if not task.inputs.audio_ref:
            findings.append(
                Diagnostic(
                    rule_id="INFINITETALK_MISSING_AUDIO",
                    severity="error",
                    shot_id=task.id,
                    message="InfiniteTalk requires an audio track in inputs.audio_ref.",
                    suggestion="Attach a WAV/MP3 vocal audio file.",
                )
            )
        return findings

    def estimate_cost(self, task: TaskSpec) -> CostEstimate:
        opts = _infinitetalk_opts(task)
        gpu_key = str(opts.get("gpu") or "G4").upper()
        quant_key = str(opts.get("quant") or "fp8")
        use_turbo = bool(opts.get("turbo", True))
        steps = int(opts.get("steps") or (6 if use_turbo else 20))
        fps = task.fps or self.capabilities.default_fps
        frames = compute_infinitetalk_num_frames(task.duration_sec, fps=fps)
        base_spf = COLAB_SEC_PER_FRAME.get(gpu_key, COLAB_SEC_PER_FRAME["G4"])
        cu_rate = COLAB_CU_PER_HOUR.get(gpu_key, COLAB_CU_PER_HOUR["G4"])
        quant_mult = 1.0 if quant_key == "fp8" else 1.25
        est_sec = frames * (base_spf * 1.15) * (steps / 20.0) * quant_mult
        est_cu = round((est_sec / 3600.0) * cu_rate, 3)
        return CostEstimate(
            provider_id=self.capabilities.provider_id,
            amount=est_cu,
            unit="colab_cu",
            summary=f"~{est_cu:.2f} CU on {gpu_key} (~{est_sec / 60.0:.1f} min, {frames}f @ {steps} steps)",
            breakdown={
                "gpu": gpu_key,
                "quant": quant_key,
                "frames": frames,
                "fps": fps,
                "steps": steps,
                "est_sec": round(est_sec, 1),
            },
        )

    def build_dry_run(self, task: TaskSpec, ctx: AssetContext) -> dict[str, Any]:
        return self.runner.build_dry_run(self.plugin, task, ctx, cfg=self._session_cfg(task))

    def execute(
        self,
        task: TaskSpec,
        ctx: AssetContext,
        progress: Optional[ProgressSink] = None,
    ) -> JobResult:
        res = self.runner.execute(self.plugin, task, ctx, cfg=self._session_cfg(task), progress=progress)
        res.cost = self.estimate_cost(task)
        return res
