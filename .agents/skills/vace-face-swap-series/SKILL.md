---
name: vace-face-swap-series
description: Reusable end-to-end Wan2.1 VACE 14B + trained character LoRA face-swap workflow with nonstop hot-GPU batch queue (cineforge face-swap-batch), frame-accurate segment stitching with seam flash checks, local whole-line Seed-VC voice conversion, and original outdoor ambience/birdsong reconstruction. Use whenever the user provides a full video or a batch of clips and asks to swap faces using a trained character LoRA, run multiple face-swap clips continuously without restarting Colab GPU, stitch swapped clips back into a master video, or fix missing birdsong/room-tone after voice conversion.
---

# Wan2.1 VACE 14B + LoRA 批量换脸与声场重建工作流

将已验证跑通的 **《雍正王朝·弘历第一巴图鲁》** 影视级换脸全链路固化为标准 6 阶段流水线：**原片/切片建表 → 剧照级定妆图生成 → 单台热机不停机批量换脸（`face-swap-batch`） → 帧级无闪回回填拼接 → 本地整段保语调变声 + 原生户外底噪/鸟叫重建 → 质检与抖音四件套交付**。

- 核心引擎：Google Colab 远程 GPU（推荐 `G4` / `A100` / `H100`）原生 ComfyUI `Wan2.1 VACE 14B fp16` + 已训练角色 LoRA（如 `swaps/loras/gugugaga_face/gugugaga_face.safetensors`）。
- 与 `wan-character-swap` 的分工：
  - 本工作流（`face-swap` / `face-swap-batch`）：**已有角色 LoRA，仅替换头部/人脸**，影视级光影融合与 ID 一致性最强，且支持单会话不停机热跑多段切片。
  - [wan-character-swap](../wan-character-swap/SKILL.md)（`char-swap`）：**无 LoRA 通用全身换人 / 动作迁移**（Wan2.2-Animate-14B，`replace` 保背景 / `move` 换背景）。

---

## 标准六阶段流水线（Stage 0 – Stage 5）

### Stage 0 — 资产盘点与前置核验

1. **区分输入形态**：
   - **整片 + 若干切片**：保留原片作最终母带与音频基准，记录每个切片在原片中的精确起止帧区间。
   - **仅多条独立切片**：直接登记进批量清单 `batch_jobs.json`，逐条换脸后按需独立交付或串联拼接。
2. **核对三大核心资产**：
   - **角色 LoRA**：确认本地路径（如 `swaps/loras/gugugaga_face/gugugaga_face.safetensors`）。若想冷启动秒挂免上传，提前把 `.safetensors` 放到 Google Drive `/content/drive/MyDrive/cineforge/loras/` 下（`vace_bootstrap.py` 会自动零拷贝软链并标记 `lora_ready: true` 跳过上传），或传 `--lora-hf` 从 HuggingFace 拉取。
   - **IP 清洗人脸母版**：如 `swaps/datasets/gugugaga_face/masters/gugugaga_ref_01_finger.png` / `02_thinking.png`。
   - **纯净单人参考音**（如需换声）：如 `library/voices/gugugaga/samples/default.mp4`（务必确认无 BGM 与第二说话人）。
3. **非阻塞 Colab 授权检查**（严禁触发交互登录卡死）：
   ```bash
   uv run --no-sync cineforge auth-status
   ```
   退出码为 `2` 时立刻停下，提示用户在终端执行 `uv run --no-sync cineforge login`。

---

### Stage 1 — 切点建表与代表帧抽取

1. 对整片用 `ffprobe` 获取精确分辨率、帧率、总帧数与时长，逐镜定位：
   - **需要换脸的闭区间帧范围** `[start_frame, end_frame]`（如 `F000–F152`、`F224–F280`）；
   - **保留原片的反应镜/背影镜区间**（如 `F153–F223`、`F281–F674`）。
2. **标记跨镜连续台词起止区间（关键！）**：若角色台词跨过了切向配角反应镜的画面切点（如弘历 `0.00–11.55s` 跨越了 `6.12–8.96s` 胤禛反应镜），必须在记录中标记为**同一段连续人声**，严禁按视频切片切碎变声（否则必现劈字跳音）。
3. 为不同机位/妆造/光影的镜头各抽取 1 张清晰正脸/侧脸参考帧，用于 Stage 2 生成剧照级定妆图。

---

### Stage 2 — 剧照级换脸参考图生成与人工拍板

1. **生成 `1024×1024` 剧照级定妆照**：传入原片代表帧 + IP 清洗人脸母版，保留原片服化道、帽饰、发式、光线色温与背景虚化，仅将面部替换为目标 IP 角色。
   - 优先使用内置 `image-generator` 子代理；连续失败 2 次或需多图精准垫图时，立即切换 `gemini-media` MCP（Nano Banana 3 `gemini_image_edit`）。
2. **质检与拍板**：用 `read_file` 放大检查五官比例、肤质光影、帽饰细节是否自然融入原剧，获用户拍板后归一化为标准 RGB `.png` 存档（如 `swaps/assets/<project>_face_ref.png`）。
3. **多人物镜头锚定**：若切片画面中存在多名角色，提取第 0 帧计算目标人物头部的归一化坐标 `target_point: [x, y]`（`0..1`），填入对应 `job` 条目防止 InsightFace 锁错人。

---

### Stage 3 — 不停机批量 VACE 14B + LoRA 热机换脸

`cineforge face-swap-batch` 支持**单次冷启接管 GPU、ComfyUI 与 14B 模型常驻显存、LoRA 同会话零重复上传、已完成条目自动断点跳过、单镜异常不中断整批队列、默认 `--keep-alive` 保活热机便于随时重拍**。

#### 1. 编写批量队列清单 `swaps/<batch_id>/batch_jobs.json`

```json
{
  "batch_id": "hongli_baturu_batch",
  "defaults": {
    "lora_path": "../../loras/gugugaga_face/gugugaga_face.safetensors",
    "face_ref": "../../assets/hongli_gugugaga_face_ref.png",
    "trigger_word": "gugugaga_face",
    "max_side": 1024,
    "fps": 16,
    "steps": 25,
    "cfg": 4.5,
    "shift": 8.0,
    "lora_strength": 0.9,
    "head_expand_w": 1.45,
    "head_expand_h": 1.55,
    "feather_px": 10,
    "keep_audio": true,
    "side_by_side": true
  },
  "jobs": [
    {
      "job_id": "hongli_pilot_b",
      "video": "../../raw/hongli_baturu/03_hongli_baturu_closeup_b_2s_src.mp4",
      "target_point": [0.48, 0.36]
    },
    {
      "job_id": "hongli_shot_a",
      "video": "../../raw/hongli_baturu/02_hongli_closeup_a_6s_src.mp4",
      "target_point": [0.51, 0.38]
    }
  ]
}
```

> [!TIP]
> `video`、`face_ref`、`lora_path`、`voice_ref` 均支持相对清单文件所在目录的相对路径或绝对路径；`enabled: false` 可临时跳过某条；若某镜需独立换妆造/参数，直接在对应 `job` 对象内覆盖 `face_ref`、`steps`、`lora_strength`、`head_expand_w`、`target_point` 等字段即可。

#### 2. 标准执行节奏（先干跑 → 先试最短 1 镜 → 热机直跑全量）

```bash
# 1) 零 GPU 本地干跑校验（生成规范化参考图、工作流 JSON 与 batch_summary.json）
uv run --no-sync cineforge face-swap-batch \
  --manifest swaps/<batch_id>/batch_jobs.json --dry-run

# 2) 支持网页端先连好 G4/A100/H100；先试跑最短切片验证遮罩与效果（默认 --keep-alive 保活热机）
uv run --no-sync cineforge face-swap-batch \
  --manifest swaps/<batch_id>/batch_jobs.json \
  --jobs hongli_pilot_b --gpu G4 --keep-alive
```

试跑完成后，**必须用 `read_file` 目视核查** `swaps/<job_id>/review/<job_id>_head_mask_preview.png` 与 `<job_id>_contact.png`。获用户拍板后，直接在同一台热机上无缝跑完剩余全部片段（已完成的 `hongli_pilot_b` 会自动 `skipped`）：

```bash
# 3) 不停机热跑全量队列（单镜失败自动跳过继续，随时落盘 batch_summary.json）
uv run --no-sync cineforge face-swap-batch \
  --manifest swaps/<batch_id>/batch_jobs.json \
  --gpu G4 --keep-alive

# 4) 如需单独重拍某条问题切片（同一热机秒级开跑）
uv run --no-sync cineforge face-swap-batch \
  --manifest swaps/<batch_id>/batch_jobs.json \
  --jobs hongli_shot_a --force --gpu G4 --keep-alive

# 5) 全部收工且质检通过后，立即关停释放 GPU 并核查零残留（防算力泄漏铁律）
uv run --no-sync cineforge stop --all && uv run --no-sync cineforge status
```

---

### Stage 4 — 帧级无缝回填母带与 0 闪回验缝

VACE 输出为 `16fps`，回填到 `25fps` 原片母带时切点首尾常因帧率重采样差 1 帧而闪现原演员人脸。使用附带脚本 `scripts/stitch_swapped_segments.py` 自动缩放、`tpad` 首尾各克隆补 1 帧、精确按闭区间帧号拼接，并生成切点前后 `[-2, -1, 0, +1, +2]` 帧对比拼图。

编写 `stitch_plan.json`：

```json
{
  "source_video": "swaps/raw/hongli_baturu/01_hongli_baturu_full_27s.mp4",
  "output_video": "swaps/hongli_baturu_full/final/hongli_baturu_gugugaga_27s.mp4",
  "seam_check_png": "swaps/hongli_baturu_full/review/seam_check.png",
  "crf": 16,
  "segments": [
    {
      "start_frame": 0,
      "end_frame": 152,
      "swapped_video": "swaps/hongli_baturu_vace_shot_a/final/hongli_baturu_vace_shot_a.mp4",
      "pad_start_frames": 1,
      "pad_end_frames": 1
    },
    {
      "start_frame": 224,
      "end_frame": 280,
      "swapped_video": "swaps/hongli_baturu_vace_pilot_b/final/hongli_baturu_vace_pilot_b.mp4",
      "pad_start_frames": 1,
      "pad_end_frames": 1
    }
  ]
}
```

运行合并并验缝：

```bash
uv run --no-sync python .agents/skills/vace-face-swap-series/scripts/stitch_swapped_segments.py \
  --config swaps/<batch_id>/stitch_plan.json
```

**必须用 `read_file` 查看 `seam_check.png`**：确认每一个切入/切出点零原脸闪回、零黑帧、总帧数与原片一致。

---

### Stage 5 — 本地整段保语调变声 + 原生户外环境音/鸟叫重建（可选）

当需要把角色声音也替换为 IP 音色（如咕咕嘎嘎 `default.mp4`）且**100% 保留原演员语调、情绪与口型节奏**时，严格遵循以下 5 条实证铁律（纯本地 Apple Silicon 运行，无需开 GPU）：

1. **整段不切碎**：按 Stage 1 标记的连续台词区间一次性提取（如 `0.00–11.60s`），哪怕中间画面切去了配角反应镜也绝不拆开变声。
2. **首选 Seed-VC v1 `speech_22k` 完整参考**：
   - **适用边界红线（严禁用于高速说唱/演唱换声）**：Seed-VC 仅限慢速影视对白/口播换声，**绝不用于 `120–160 BPM` 快嘴说唱或强爆发演唱**（`speech_22k` 的 `22 kHz` 频宽会压糊高频、破坏气口与嘶吼并产生电音杂音，`f0_44k` 又换不动声纹）。
   - 在实测 A/B 盲评中，**`--f0-condition False --diffusion-steps 50 --inference-cfg-rate 1.0`** + 完整未裁边 `default.mp4` 表现为基频与频谱质心最贴近幼童参考、零削波、咬字最清晰；
   - 避坑：`f0_44k` 偏保留原片大男孩声道；`Seed-VC v2` 高相似度 CFG 易过饱和削波并吞字；裁边参考音频易在 `00:00` 触发爆音。
3. **绝不盲信 Demucs 对纯对白片的 `no_vocals.wav`**：对于没有配乐的实景电影片段，`htdemucs` 会把风声、空气底噪和鸟叫全部归入 `vocals.wav`，导致 `no_vocals.wav` 响度低至 `-70 dB`（近乎死寂），一旦直接混入变声后干声就会出现“前段棚内真空、切回原片配角瞬间鸟叫跳出”的声场割裂。
4. **提取原片停顿区纯净底噪与真实鸟鸣重建声场**：
   - 从原片无台词停顿区间切出空气底噪与鸟鸣片段，**放大试听排雷**（剔除含轻微吸气声/笑声的片段）；
   - 运行附带脚本 `scripts/rebuild_outdoor_ambience.py`：用 `60ms` 等功率交叉淡变铺满底噪床，对真实鸟鸣施加 `2.2 kHz` 四阶高通滤除低频残留后错落正向叠加（避免机械倒放与重复），对变声人声施加 `110 Hz` 高通模拟户外挑杆麦、线性对齐原片 RMS、在纯静音停顿区 `30ms` 平滑门控回接原片真实环境音，最后以 `30ms` 三角交叉淡变无缝衔接后半段原声并用 `-c:v copy` 无损封装。

编写 `audio_mix_plan.json`：

```json
{
  "original_video": "swaps/raw/hongli_baturu/01_hongli_baturu_full_27s.mp4",
  "converted_vocals_wav": "path/to/seedvc_speech22k_cfg10.wav",
  "original_vocals_wav": "path/to/demucs_vocals.wav",
  "mix_end_sec": 11.58,
  "crossfade_sec": 0.03,
  "target_air_db": -53.5,
  "vocal_hp_hz": 110,
  "air_clips": [
    {"start": 0.00, "end": 0.40, "gain_db": 0.0},
    {"start": 8.20, "end": 8.71, "gain_db": 0.0},
    {"start": 11.46, "end": 11.82, "gain_db": -3.5},
    {"start": 13.10, "end": 13.54, "gain_db": 0.0}
  ],
  "sfx_clips": [
    {"name": "bird_15", "start": 15.72, "end": 16.01, "hp_hz": 2200},
    {"name": "bird_19", "start": 19.86, "end": 20.38, "hp_hz": 2200}
  ],
  "sfx_placements": [
    {"clip": "bird_19", "at_sec": 0.18, "gain_db": 2.5, "pan": -0.22},
    {"clip": "bird_15", "at_sec": 2.05, "gain_db": 3.5, "pan": 0.25},
    {"clip": "bird_19", "at_sec": 4.65, "gain_db": 1.2, "pan": 0.20},
    {"clip": "bird_15", "at_sec": 6.48, "gain_db": 4.0, "pan": -0.18},
    {"clip": "bird_19", "at_sec": 9.72, "gain_db": 3.0, "pan": 0.24}
  ],
  "orig_pause_passthrough": [[0.00, 0.39], [8.21, 8.70], [11.46, 11.58]],
  "vocal_mute_pauses": [[0.00, 0.41], [3.56, 3.78], [6.50, 6.78], [8.20, 8.71], [11.45, 11.58]],
  "output_audio_wav": "swaps/hongli_baturu_full/renders/full27_sts_outdoor_audio.wav",
  "visual_master_video": "swaps/hongli_baturu_full/final/hongli_baturu_gugugaga_27s.mp4",
  "output_video": "swaps/hongli_baturu_full/final/hongli_baturu_gugugaga_27s_sts_outdoor.mp4"
}
```

运行声场重建与无损封装：

```bash
uv run --no-sync python .agents/skills/vace-face-swap-series/scripts/rebuild_outdoor_ambience.py \
  --config swaps/<batch_id>/audio_mix_plan.json
```

5. **交付验收**：须遵守 `.agents/rules/media-context-hygiene.md`，**严禁在主会话直接 `read_file` 无损 `.wav`**；先执行 `uv run --no-sync python -m cineforge.workflows.media_proxy audio <output_audio_wav> -o <tmp_preview.mp3>` 转为单声道 `64kbps MP3`，再交由 `invoke_subagent` 隔离调用 `read_file` 试听该 MP3（覆盖变声段与接缝后数秒）并返回纯文本验收报告，确认底噪/鸟叫自然融合、无爆音与人声泄漏后，执行 `open -a "QuickTime Player" <output_video>` 打开给用户试听。面向抖音发布时，同步按 `AGENTS.md` 补齐发布四件套（≤20 字标题、简介+话题、`3:4` 竖屏与 `4:3` 横屏封面）。
