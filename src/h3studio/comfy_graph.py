"""ComfyUI API prompt graph builder and minimal HuggingFace weight resolver for MiniMax-H3."""

from __future__ import annotations

from typing import Any, Optional

from h3studio.models import Storyboard, align_frame_count, format_effective_prompt

HF_REPO_ID = "Comfy-Org/MiniMax-H3"

WEIGHT_MAP: dict[str, dict[str, str]] = {
    "int8": {
        "clip": "text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
        "video_vae": "vae/minimax_h3_video_vae_int8_convrot.safetensors",
        "audio_vae": "vae/minimax_h3_audio_vae_fp32.safetensors",
        "fl2va_unet": "diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors",
        "ref2va_unet": "diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors",
        "fl2va_turbo_lora": "loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors",
        "ref2va_turbo_lora": "loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
        "controlnet_patch": "model_patches/minimax_h3_fun_controlnet_union_2.0_pruned_int8_convrot.safetensors",
    },
    "fp8": {
        "clip": "text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
        "video_vae": "vae/minimax_h3_video_vae_fp16.safetensors",
        "audio_vae": "vae/minimax_h3_audio_vae_fp32.safetensors",
        "fl2va_unet": "diffusion_models/minimax_h3_fl2va_pruned_fp8_scaled.safetensors",
        "ref2va_unet": "diffusion_models/minimax_h3_ref2va_pruned_fp8_scaled.safetensors",
        "fl2va_turbo_lora": "loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors",
        "ref2va_turbo_lora": "loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
        "controlnet_patch": "model_patches/minimax_h3_fun_controlnet_union_2.0_pruned_bf16.safetensors",
    },
    "bf16": {
        "clip": "text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
        "video_vae": "vae/minimax_h3_video_vae_fp16.safetensors",
        "audio_vae": "vae/minimax_h3_audio_vae_fp32.safetensors",
        "fl2va_unet": "diffusion_models/minimax_h3_fl2va_pruned_bf16.safetensors",
        "ref2va_unet": "diffusion_models/minimax_h3_ref2va_pruned_bf16.safetensors",
        "fl2va_turbo_lora": "loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors",
        "ref2va_turbo_lora": "loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
        "controlnet_patch": "model_patches/minimax_h3_fun_controlnet_union_2.0_pruned_bf16.safetensors",
    },
}


def _resolve_weight_key(quant: str) -> str:
    return quant if quant in WEIGHT_MAP else "int8"


def _basename(repo_path: str) -> str:
    return repo_path.rsplit("/", 1)[-1]


def required_hf_files(
    storyboard: Storyboard,
    quant: str,
    shot_ids: Optional[set[str]] = None,
    turbo_override: Optional[bool] = None,
) -> list[str]:
    """Return deduplicated Comfy-Org/MiniMax-H3 paths needed for the selected shots."""
    q_key = _resolve_weight_key(quant)
    table = WEIGHT_MAP[q_key]
    files: list[str] = [table["clip"], table["video_vae"], table["audio_vae"]]

    selected = [s for s in storyboard.shots if shot_ids is None or s.id in shot_ids]
    for shot in selected:
        use_turbo = storyboard.turbo if turbo_override is None else turbo_override
        if shot.turbo is not None:
            use_turbo = shot.turbo
        if shot.mode in ("t2va", "fl2va"):
            files.append(table["fl2va_unet"])
            if use_turbo:
                files.append(table["fl2va_turbo_lora"])
        elif shot.mode == "ref2va":
            files.append(table["ref2va_unet"])
            if use_turbo:
                files.append(table["ref2va_turbo_lora"])
        if shot.control_video and shot.control_strength > 0:
            files.append(table["controlnet_patch"])

    deduped: list[str] = []
    seen: set[str] = set()
    for f in files:
        if f not in seen:
            seen.add(f)
            deduped.append(f)
    return deduped


def _save_video_inputs(
    video_ref: list[Any],
    filename_prefix: str,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Build SaveVideo inputs, adapting to live /object_info/SaveVideo if present."""
    inputs: dict[str, Any] = {
        "video": video_ref,
        "filename_prefix": filename_prefix,
        "format": "mp4",
    }
    sv_info = (object_info or {}).get("SaveVideo", {})
    req_inputs = sv_info.get("input", {}).get("required", {})
    opt_inputs = sv_info.get("input", {}).get("optional", {})
    all_keys = set(req_inputs.keys()) | set(opt_inputs.keys())

    if "format.codec" in all_keys or not all_keys:
        inputs["format.codec"] = "auto"
    elif "codec" in all_keys:
        inputs["codec"] = "auto"
    return inputs


def build_shot_comfy_prompt(
    storyboard: Storyboard,
    shot_index: int,
    quant: str,
    remote_inputs: dict[str, Any],
    turbo_override: Optional[bool] = None,
    object_info: Optional[dict[str, Any]] = None,
) -> dict[str, dict[str, Any]]:
    """Compile one storyboard Shot into a ComfyUI /prompt API graph dictionary."""
    shot = storyboard.shots[shot_index]
    width, height = storyboard.resolved_dimensions()
    frame_count = align_frame_count(shot.duration_sec, fps=storyboard.fps)
    prompt_text = format_effective_prompt(shot, fps=storyboard.fps)

    q_key = _resolve_weight_key(quant)
    table = WEIGHT_MAP[q_key]

    use_turbo = storyboard.turbo if turbo_override is None else turbo_override
    if shot.turbo is not None:
        use_turbo = shot.turbo

    is_ref = shot.mode == "ref2va"
    unet_name = _basename(table["ref2va_unet"] if is_ref else table["fl2va_unet"])
    lora_name = _basename(table["ref2va_turbo_lora"] if is_ref else table["fl2va_turbo_lora"])
    default_steps = (4 if is_ref else 8) if use_turbo else 20
    steps = shot.steps if shot.steps is not None else default_steps
    seed = shot.seed if shot.seed is not None else (100001 + shot_index)

    graph: dict[str, dict[str, Any]] = {}
    next_id = 1

    def alloc(class_type: str, inputs: dict[str, Any]) -> str:
        nonlocal next_id
        nid = str(next_id)
        next_id += 1
        graph[nid] = {"class_type": class_type, "inputs": inputs}
        return nid

    clip_id = alloc(
        "CLIPLoader",
        {
            "clip_name": _basename(table["clip"]),
            "type": "minimax",
            "device": "default",
        },
    )
    video_vae_id = alloc("VAELoader", {"vae_name": _basename(table["video_vae"])})
    audio_vae_id = alloc("VAELoader", {"vae_name": _basename(table["audio_vae"])})
    unet_id = alloc(
        "UNETLoader",
        {
            "unet_name": unet_name,
            "weight_dtype": "default",
        },
    )

    model_ref: list[Any] = [unet_id, 0]
    if use_turbo:
        lora_id = alloc(
            "LoraLoaderModelOnly",
            {
                "model": model_ref,
                "lora_name": lora_name,
                "strength_model": 1.0,
            },
        )
        model_ref = [lora_id, 0]

    ctrl_video_name = remote_inputs.get("control_video")
    if shot.control_video and ctrl_video_name and shot.control_strength > 0:
        patch_id = alloc("ModelPatchLoader", {"name": _basename(table["controlnet_patch"])})
        ctrl_vid_id = alloc("LoadVideo", {"file": ctrl_video_name})
        ctrl_comp_id = alloc("GetVideoComponents", {"video": [ctrl_vid_id, 0]})
        ctrl_apply_id = alloc(
            "MiniMaxH3FunControlNetApply",
            {
                "model": model_ref,
                "model_patch": [patch_id, 0],
                "vae": [video_vae_id, 0],
                "strength": float(shot.control_strength),
                "start_percent": float(shot.control_start_percent),
                "end_percent": float(shot.control_end_percent),
                "control_video": [ctrl_comp_id, 0],
            },
        )
        model_ref = [ctrl_apply_id, 0]

    if not is_ref:
        cond_inputs: dict[str, Any] = {
            "clip": [clip_id, 0],
            "vae": [video_vae_id, 0],
            "prompt": prompt_text,
            "width": width,
            "height": height,
            "length": frame_count,
        }
        first_name = remote_inputs.get("first_frame")
        if first_name:
            first_loader = alloc("LoadImage", {"image": first_name})
            cond_inputs["first_frame"] = [first_loader, 0]
        last_name = remote_inputs.get("last_frame")
        if last_name:
            last_loader = alloc("LoadImage", {"image": last_name})
            cond_inputs["last_frame"] = [last_loader, 0]

        cond_node = alloc("MiniMaxH3ImageToVideo", cond_inputs)
        positive_ref: list[Any] = [cond_node, 0]
        latent_ref: list[Any] = [cond_node, 1]
    else:
        ref_names: list[str] = list(remote_inputs.get("ref_images") or [])
        ref_inputs: dict[str, Any] = {
            "clip": [clip_id, 0],
            "vae": [video_vae_id, 0],
            "audio_vae": [audio_vae_id, 0],
            "prompt": prompt_text,
            "width": width,
            "height": height,
            "length": frame_count,
            "ref_image_size": shot.ref_image_size,
        }
        for idx, rname in enumerate(ref_names):
            loader_id = alloc("LoadImage", {"image": rname})
            ref_inputs[f"ref_images.ref_image_{idx}"] = [loader_id, 0]

        ref_vid_names: list[str] = list(remote_inputs.get("ref_videos") or [])
        for v_idx, rv_name in enumerate(ref_vid_names):
            rv_vid_id = alloc("LoadVideo", {"file": rv_name})
            rv_comp_id = alloc("GetVideoComponents", {"video": [rv_vid_id, 0]})
            ref_inputs[f"ref_videos.ref_video_{v_idx}"] = [rv_comp_id, 0]
            if shot.use_ref_video_audio:
                ref_inputs[f"ref_video_audios.ref_video_audio_{v_idx}"] = [rv_comp_id, 1]

        cond_node = alloc("MiniMaxH3ReferenceToVideo", ref_inputs)
        positive_ref = [cond_node, 0]
        latent_ref = [cond_node, 1]

        for guide_item in remote_inputs.get("guides") or []:
            g_loader = alloc("LoadImage", {"image": guide_item["image"]})
            guide_node = alloc(
                "MiniMaxH3AddGuide",
                {
                    "positive": positive_ref,
                    "vae": [video_vae_id, 0],
                    "latent": latent_ref,
                    "image": [g_loader, 0],
                    "frame_idx": int(guide_item["frame_idx"]),
                },
            )
            positive_ref = [guide_node, 0]

    noise_id = alloc("RandomNoise", {"noise_seed": int(seed)})
    sampler_id = alloc("KSamplerSelect", {"sampler_name": "res_multistep"})
    sched_id = alloc(
        "BasicScheduler",
        {
            "model": model_ref,
            "scheduler": "simple",
            "steps": int(steps),
            "denoise": 1.0,
        },
    )
    guider_id = alloc(
        "BasicGuider",
        {
            "model": model_ref,
            "conditioning": positive_ref,
        },
    )
    sampler_adv_id = alloc(
        "SamplerCustomAdvanced",
        {
            "noise": [noise_id, 0],
            "guider": [guider_id, 0],
            "sampler": [sampler_id, 0],
            "sigmas": [sched_id, 0],
            "latent_image": latent_ref,
        },
    )
    vae_dec_vid = alloc(
        "VAEDecode",
        {
            "samples": [sampler_adv_id, 0],
            "vae": [video_vae_id, 0],
        },
    )
    vae_dec_aud = alloc(
        "VAEDecodeAudio",
        {
            "samples": [sampler_adv_id, 0],
            "vae": [audio_vae_id, 0],
        },
    )
    create_vid = alloc(
        "CreateVideo",
        {
            "images": [vae_dec_vid, 0],
            "audio": [vae_dec_aud, 0],
            "fps": float(storyboard.fps),
        },
    )
    alloc(
        "SaveVideo",
        _save_video_inputs(
            video_ref=[create_vid, 0],
            filename_prefix=f"h3studio/{storyboard.story_id}_{shot.id}",
            object_info=object_info,
        ),
    )
    return graph
