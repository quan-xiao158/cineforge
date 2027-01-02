---
name: video-engine-router
description: Route new video, music/MV, Douyin viral, and visual asset ideas to the optimal engine or hybrid pipeline across Google Flow MCP, Suno Official MCP (v6.1 / v6.1-wild), Volcengine Ark / Jimeng (Seedance, Seedream, Seed Audio), Kling AI MCP, Google Colab remote GPU (MiniMax-H3, Wan2.2-Animate, InfiniteTalk), and Gemini Media (Nano Banana 3). Use whenever the user pitches a creative idea, asks which generation tool/workflow to use, compares quality/duration/credits/feasibility, or onboards a new engine.
---

# 多引擎视频资产选型路由（Video Engine Router）

本文件是 CineForge 项目内所有视频/视觉生成引擎能力边界、成本口径与选型决策的**唯一事实来源（Single Source of Truth）**。每当用户提出新创意、抖音选题或询问“该用哪种方式/哪个工具做”时，按本协议评估并给出可执行方案。

---

## 一、标准选型决策与回复协议

### 1. 五维评估维度

收到创意或选型询问时，先逐项对照以下五个维度做判定：

1. **音频与口型需求**：是需要“本地指定音频驱动静态图精准对口型”、绑定专属参考音色、原生环境音 / ASMR，还是仅需画外音旁白 / 无声画面？
2. **真人肖像与一致性约束**：是否使用本地真人实拍人脸？是否需要跨多镜固定角色/多机位锁透视？是否需要 3D Blender 精确运镜控制？
3. **规格与动作形态**：目标画幅（`9:16` 竖屏或 `16:9` 横屏）、单镜时长、最高画质，以及形态属于首尾帧变形、参考视频动作迁移、多模态参考还是局部重绘？
4. **预算与额度口径**：优先最大化利用 0 积分免费项，并明确区分 Google AI 积分、Google Colab 远程 GPU 计算单元（CU）、火山方舟（`ARK_API_KEY`）额度与可灵积分。
5. **后期与交付形态**：是抖音成片直出（1080p 超分、去角标水印、`-14 LUFS` 手机响度、词级动态字幕），还是交付无配乐纯净同期声母带进《剪映》二创？

### 2. 回复输出结构

回答选型类问题时，必须按以下 5 块清晰输出，避免笼统罗列工具名：

1. **推荐方案**：明确给出首选单引擎或分阶段混合编排（例如“出图 → 视频 → 配音/剪辑”分别走哪条链路）。
2. **选型理由与对比**：说明为何优先该方案，以及与 1–2 个主要备选引擎的关键差距。
3. **硬边界与避坑提醒**：主动拦截不可行路径（例如 Flow 不支持外部音频驱动口型、Seedance 2.x 拒收本地真人脸直传、普通模式下首尾帧与参考图互斥等）。
4. **费用与免费项拆解**：分清 0 积分免费项与消耗积分/额度/CU 的付费项，给出可查验的计价参考。
5. **最低成本试跑下一步**：给出零成本或低成本验证动作（如免费出图、`max_credits: 0` 询价、360p/480p 草稿、`--dry-run` / `--preview-mask`）。

---

## 二、高频创意与抖音爆款场景速查表

| 创意 / 抖音爆款场景 | 推荐引擎与编排 | 成本特征 | 核心避坑提示 |
| :--- | :--- | :--- | :--- |
| **强反差首尾帧变形 / 一镜到底视觉奇观**（废墟变豪宅、穿越、四季/昼夜切换） | Flow 免费 2K 出首尾图 + Flow `first_frame` + `last_frame`（或 Seedance `fl2va` / Kling I2V） | 图片 0 积分；仅中间 4–8s 动态视频扣费 | Flow 与 Seedance 普通模式下，**首尾帧与参考图互斥** |
| **解压 / 治愈 / ASMR 原生环境音短片**（8–15s） | Flow Omni 1.2 Flash（原生环境音 + 1080p 免费超分 + 本地免费去水印/`-14 LUFS`）或 Seedance 2.5（反差切物系列见 [flow-asmr-contrast-series](../flow-asmr-contrast-series/SKILL.md)） | 720p 10s 约 30 积分，无需额外配音 | 需避免模型烧录乱码字幕（Flow 默认已禁 `on_screen_text`） |
| **固定 IP / 萌宠 / 抽象角色系列短剧** | 轻量日更：Flow `flow_character`（0 积分锁形象）+ 本地配音/旁白 + `flow_assemble`/`flow_captions`；写实长剧情 + 专属音色：`colab_h3`（可混编 `volcengine` 空镜） | 轻量路线成本极低；写实路线耗 Colab CU | 确认是否需要精准口型驱动；Flow 侧重表情动作+旁白或原生短台词 |
| **动态漫 / 故事悬疑 / 科普解说混剪**（高性价比日更） | Flow `flow_agent_images` 免费批量 2K 一致性分镜（占 ~70% 画面）+ 仅前 3 秒钩子与高潮镜转视频 + 本地中文配音 + `flow_assemble(duck_music)` + `flow_captions(language="zh")` | 全片大部分画面 0 积分，性价比最高 | 避免整片全程文生视频浪费积分；重点保住黄金前 3 秒动态钩子 |
| **画中画口播 / 产品种草 / 干货拆解** | 已有主播视频 + Flow `flow_presenter`（免费圆框/全屏切换 + B-roll 切入）+ Flow / Seedance / Kling 生成吸睛 B-roll | 合成封装 0 积分；仅按需为 B-roll 付视频费用 | 主播源视频需提前准备好；Flow 不负责用音频生成新口播人脸 |
| **真人实拍人脸主角 + 专属参考音色剧情**（如咕咕嘎嘎实拍脸 + 暖萌童声） | 必须优先 `colab_h3`（可按镜混编 `volcengine` 纯空镜/道具镜） | 消耗 Colab CU，冷启拉模耗时 | **避开 Seedance 2.x 本地真人脸直传限制**（无私有 `asset://` 会被拦截） |
| **参考视频驱动换人 / 换装 / 动作迁移 + 换声** | 端到端强身份动作迁移：Colab `cineforge char-swap --engine animate2`（Wan2.2-Animate-2-14B，`distill` 10 步 `lcm`，免骨架/SAM2，背景由 `--prompt` 生成）；保留原视频背景全身替换：`cineforge char-swap --engine animate1 --mode replace`（SAM2 + DWPose + Relighting LoRA）；或 Kling `motion_control`（免冷启）；**已有角色 LoRA 影视级批量换脸**：Colab `cineforge face-swap` / `face-swap-batch`（见 [vace-face-swap-series](../vace-face-swap-series/SKILL.md)） | Colab 耗 CU；Kling 耗可灵积分 | `animate2` 仅 `move` 模式且无 `fp8`（自动用 `bf16`/`int8`）；`animate1 --mode replace` 须先跑 `--dry-run` 与 `--preview-mask` |
| **15–45s 超长单镜 / 复杂多模态参考 / 视频二次修改 / HDR** | Kling（4.5 Preview 会员最长 45s/1080p；4.0 `omni_ref_video` 支持音视频/Elements/修改）或 Volcengine `seedance-2.5`（最长 30s/1080p） | 耗可灵积分或 `ARK_API_KEY` 额度 | Kling 会员与非会员规格差异大，以实时 `who_am_i` 为准；视频修改要求短边 ≥700px |
| **本地指定音频 + 静态图片 = 精准对口型数字人** | **Colab `colab_infinitetalk`**（`uv run cineforge lip-sync` / `lip-sync-batch`，基于 Wan2.1-I2V-14B-480P + Kijai `ComfyUI-WanVideoWrapper`）；**Flow 不支持** | 消耗 Colab CU（`fp8` + LightX2V 6 步加速） | `flow_assemble` **仅贴音轨，不会驱动画面口型**；首次上机建议先跑 1 条 5s PoC 验收口型 |
| **高精度 2D 角色三视图 / 透明底 / 1:1 真实道具重绘** | `gemini-media`（Nano Banana 3，2K/4K/透明底/多图垫图）或 Flow 免费出图（批量 50 张一致性组图、2K 免费超分） | Flow 0 积分；`gemini-media` 耗 `GEMINI_API_KEY` 额度 | 高敏文字道具坚持垫图 1:1 重绘，不做纯文生瞎编 |

---

## 三、各引擎能力、成本与硬边界档案

### 1. Google Flow MCP（`flow`）
- **接入状态**：已接入（`.agents/mcp_config.json`）。
- **免费项（0 积分）**：
  - 单张/批量出图：`flow_generate(type="image")`、`flow_agent_images`（一次最多 50 张，支持 `references` 锁角色/场景/道具，14 种画幅）。
  - 角色管理：`flow_character`、`flow_character_edit`（免费重绘角色并锁定一致性）。
  - 下载与超分：`flow_download(quality="upscaled")` 获取 **2K 图片** 或 **1080p 视频**（无额外积分消耗）。
  - 本地剪辑与封装：`flow_presenter`（全屏/圆框画中画 + B-roll）、`flow_assemble`（拼接、配乐闪避 `duck_music`、去右下角 sparkle 水印、`-14 LUFS` 响度均衡、片尾卡）。
  - 本地语音与字幕：`flow_transcribe`、`flow_captions`（whisper.cpp 本地运行，支持含中文约 100 种语言动态字幕）、`flow_narrate`（Kokoro 本地英文免费 / Google AI Studio 免费额度 TTS）。
- **计费项（消耗 Google AI 积分）**：
  - `flow_generate(type="video")`：
    - Omni 1.2 Flash（默认，3–15s 整秒）：720p 下前 10s 为 **3 积分/s**，超出 10s 部分为 **6 积分/s**（10s = 30，15s = 60）；360p 为 1/3。
    - Veo 3.1 - Lite（4/6/8s，默认 8s）：约 **5–10 积分**（依套餐而定）。
    - 支持 `max_credits: 0` 仅查报价不扣费。
  - `flow_extend`（已有视频无缝续延 +3–10s，可多次链式续延，需付费 Google AI 套餐）：360p 为 **1 积分/s**，720p 为 **3 积分/s**。
  - `flow_continue`（Agent 续拍）：消耗积分，**无预先报价**（需 `acknowledge_cost: true`）。
  - `flow_edit`（视频重绘/改光照/换背景/去物体）：消耗积分，**无预先报价**（参考实测：4s 约 20 积分）。
- **硬边界**：
  - **不支持传入外部音频驱动人物口型**（Audio-driven Lip-Sync）。
  - 视频仅支持 `16:9` 与 `9:16`；原生最高 **720p**（1080p 需超分下载）。
  - 普通 `flow_generate` 视频模式中，首尾帧与 `reference_images` 互斥。

### 2. 火山引擎 / 即梦（`volcengine`）
- **接入状态**：已接入，详见 [volcengine-ark-video](../volcengine-ark-video/SKILL.md) 与全局 `arkcli-gen` Skill。
- **核心能力**：
  - API 秒启无 GPU 冷启；支持与 `colab_h3` 在同一 `storyboard.json` 按镜混编。
  - 视频模型：`seedance-2.5`（4–30s、1080p、原生音频、首尾帧/多模态参考）、`seedance-2.5-flash`（更快更省）、`seedance-2.0`（4–15s）、`seedance-1.5-pro`、`seedance-1.0-pro`（无声 1080p）。
  - 图片模型：`seedream-5.5` 关键帧生成。
  - 音频能力（`arkcli +gen --modality audio`）：Seed TTS 2.0 朗读、Seed Audio 1.5 多模态参考音频生成、人声分离（`separate:`）、视频译配与字幕（`dubbing:`），同步返回。
- **硬边界**：
  - **真人实拍人脸拦截**：Seedance 2.0/2.5 拒收直接 base64 / 公网 URL 的真人人脸，除非已上传至火山私有素材库（`asset://<ASSET_ID>`）；无 `asset://` 时必须改走 `colab_h3`。
  - `fl2va`（首帧 / 首尾帧）与 `ref2va`（多参考）互斥，且不支持“仅尾帧无首帧”。
  - 长视频渲染耗时常超 10 分钟（使用 `--wait` 时需调大如 `--timeout 30m`），且消耗 `ARK_API_KEY` 额度。

### 3. 可灵 Kling AI（`kling-ai-cn_kling-ai` MCP）
- **接入状态**：已接入（全局 `kling-ai` 插件，中国区远端 MCP `https://klingai.com/mcp/plugin`）。
- **核心能力**：
  - `kling-video-v4_5_preview`：支持文生视频及首帧 / 首尾帧图生视频（不支持仅尾帧）；会员默认 `1080p` + `30s`（支持 3–45s），非会员默认 `480p` + `10s`；支持 `draft_to_final_video`（将未过期 `480p` 草稿升档为 `1080p`，受会员门禁控制）。
  - `kling-video-v4_0`（最高 30s / `1080p`）与 `kling-video-v4_0_flash`（最高 20s / `720p`）。
  - `omni_ref_video`：支持主体库 Elements、音频 / `VOICE_ID` 参考、中间关键帧 `keyframe_*`、HDR，以及视频二次修改（要求输入视频短边 ≥700px 且时长 3–30s，`480p` 草稿不可直接修改）。
  - `motion_control`：主体图 + 单一动作源（动作库 ID 或参考视频）动作迁移。
  - Audio 1.0：快速模式（最多 3 音色混音）与专业模式（分轨、编辑、4+ 音色）。
- **硬边界**：
  - 全系生图、生视频、480p→1080p 升档、动作迁移、音频生成/编辑**均消耗可灵积分**。
  - 模型可见性、分辨率/时长上限与会员功能严格以实时 `who_am_i` 返回为准；提交前必须遵循插件规范完成 `who_am_i`、`query_membership_and_credits` 检查并获用户明确确认。

### 4. Google Colab 远程 GPU — MiniMax-H3（`colab_h3`）
- **接入状态**：已接入，详见 [h3-story-director](../h3-story-director/SKILL.md)、[h3-prompt-writing](../h3-prompt-writing/SKILL.md)、[colab-operator](../colab-operator/SKILL.md) 与 [blender-previs-builder](../blender-previs-builder/SKILL.md)。
- **核心能力**：
  - 本地真人实拍人脸直传无限制；原生支持 `<Audio 1>` 固定参考音色绑定（纯净同期声母带）。
  - 支持 Blender 3D Depth ControlNet 精确运镜与走位控制，以及 `guides` 多点关键帧锁定连续渐变。
  - 支持零等待接管网页端已连接的 Colab GPU（G4 / A100 / H100）及热机零重载接力重拍。
- **硬边界**：
  - 消耗 Colab 计算单元（CU），冷启动需拉取 42–60GB 权重。
  - ComfyUI `BasicGuider cfg=1` 无负向分支，提示词须零负面词。
  - 任务结束/中断后必查 `uv run cineforge status`，必要时 `uv run cineforge stop --all` 防算力泄漏。

### 5. Google Colab 远程 GPU — Wan2.2-Animate-14B / Animate-2-14B（`char-swap`）
- **接入状态**：已接入，详见 [wan-character-swap](../wan-character-swap/SKILL.md)。
- **核心能力**：
  - `--engine animate2`（**Wan2.2-Animate-2-14B**，原生 ComfyUI `WanAnimate2ToVideo` + `WanAnimate2Cache`）：免 DWPose/SAM2/人脸裁剪、零自定义节点，端到端直吃驱动视频 + 参考图，默认 `distill` 10 步 `lcm`，支持 `81f` / 固定 `1f` 重叠滑窗（22s@16fps=5 段），`mode=move` 背景随 `--prompt` 生成。
  - `--engine animate1`（**Wan2.2-Animate-14B**，默认）：`--mode replace`（SAM2 分割 + DWPose + Relighting LoRA，100% 保留原背景）与 `--mode move`（仅迁移表情动作，可换背景）；超过 77 帧滑窗续写。
  - 两者均内置 `--voice-ref`（Demucs 人声/伴奏分离 + Seed-VC 零样本换声）。
- **硬边界**：
  - 消耗 Colab CU，必须具备参考驱动视频。
  - `animate2` 当前原生节点**不支持 `background_video`/`character_mask`（仅 `mode=move`）**且无 `fp8` 权重（自动选 `bf16` 或 `int8_convrot`）；需保留原视频背景请用 `--engine animate1 --mode replace`。
  - `animate1 --mode replace` 正式扩散前应先跑 `--dry-run`（本地 0 GPU）与 `--preview-mask` 目视校验 SAM2 遮罩锁人结果。
- **配套 LoRA 批量换脸通道（Wan2.1 VACE 14B）**：已有训练好的角色 LoRA（如 `gugugaga_face.safetensors`）且需只替换头部/人脸并连续不停机批跑多段切片时，使用 `cineforge face-swap` / `face-swap-batch`，完整六阶段工作流与原声鸟叫声场重建见 [vace-face-swap-series](../vace-face-swap-series/SKILL.md)。

### 6. 2D 专用生图（`gemini-media` / Nano Banana 3）
- **接入状态**：已接入（`.agents/mcp_config.json`，使用 `.env` 中 `GEMINI_API_KEY`）。
- **核心能力**：`gemini_image_generate`、`gemini_image_edit`、`gemini_image_set`、`gemini_interact`，支持 `2K/4K`、透明底、多图本地路径精准垫图（角色五格三视图接力、同空间母版锁透视、真实证件/道具 1:1 胶片重绘）。作为内置 `image-generator` 连续失败 2 次后的自动兜底主力。
- **硬边界**：仅负责 2D 图像产出与编辑；注意 `gemini_interact` 输出 JPEG 且默认追加 `-2`/`-3` 后缀，入库前须统一归一化为标准 RGB `.png`。

### 7. Google Colab 远程 GPU — InfiniteTalk 音频驱动口型（`colab_infinitetalk`）

| 模型 / 能力 | 当前状态 | 调用入口 | 擅长场景 | 分辨率与时长 | 算力成本口径 | 说明 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **InfiniteTalk（Wan2.1-I2V-14B-480P + `ComfyUI-WanVideoWrapper`）** | `已接入（待首次真机实测验收）` | `uv run cineforge lip-sync` / `uv run cineforge lip-sync-batch`（`provider_id="colab_infinitetalk"`） | **本地指定音频 + 静态图片精准对口型数字人 / 说唱 MV** | `480p` / `720p`、`25fps`、`1–60s`（`81f` 滑窗续写） | Google Colab CU（默认 `fp8` + LightX2V 6 步加速） | 仅需 1 个自定义节点仓库 `ComfyUI-WanVideoWrapper`，支持 `single`/`multi`、自动显存 `blocks_to_swap` 与热机批跑清单；`merge_loras` 在 scaled `fp8` 下自动置为 `False` |

### 8. 官方音乐、主题曲与说唱配乐主力引擎 — Suno Official MCP（`suno`）
- **接入状态**：已接入（`.agents/mcp_config.json` → `.agents/run_suno_mcp.sh` 桥接官方 `https://api.suno.com/mcp`，OAuth 账号授权免 API Key）。
- **协同技能链**：开新歌或拆解参考音频/抖音链接先走 [suno-song-workflow](../suno-song-workflow/SKILL.md) 五步黄金流程；古风唱词联合 [gufeng-lyrics](../gufeng-lyrics/SKILL.md)；底层 v6.1 / v6.1-wild 标签编译、MCP 调用与 `-14 LUFS` 母带遵循 [suno-music](../suno-music/SKILL.md)。
- **免费项（0 积分、0 下载配额）**：`account-usage` 查双钱包余额、网页 `song_url` 在线试听、`audio-listen` 云端 AI 听审质检、`audio-analysis` 提取实测 BPM / 调性 / 逐拍卡点时间戳（直供 `build_beat_cut.py`）、`audio-lyrics-alignment` 提取逐字字幕轴、`audio-full-song` 续写拼合，以及已解锁歌曲的静态图滚动歌词视频 `video-assemble`。
- **计费与双钱包红线**：
  - **歌曲积分（`credits_remaining`）**：`audio-create` / `audio-covers-create` / `audio-extensions-create` 每次 `10` 积分（出 2 版；开启 `Max Mode` 为 `20` 积分）；拆 2 轨 `10` 积分、拆 12 轨 `50` 积分；短音效 `sounds-create` `2` 积分。
  - **月度下载配额（`download_credits_remaining`）**：Pro 每月仅 `20` 首、Premier 每月 `60` 首（首次 `audio-download` 扣 `1` 次，同曲复下及分轨下载 `0` 次；Premier 在网页 Suno Studio 导 WAV 不计次）。**严禁对未定稿候选曲自动调用 `audio-download`**，必须先经用户明确批准。
- **硬边界**：Suno 导出的音频不能在 Google Flow 视频端驱动人物口型（精准对口型说唱/唱歌数字人须走上方 `colab_infinitetalk`）；严禁将第三方受版权保护商业原曲直接 `audio-upload-create` 上传至 Suno（参考曲一律走本地 `douyin_downloader` + `media_proxy` 提取声学 DNA）。

---

## 四、低成本验证与混合编排守则

1. **视觉定稿尽量 0 成本前置**：优先用 Flow 免费出图（`flow_character` + `flow_agent_images`）快速锁定构图与分镜；需 4K、透明底或高精多图垫图重绘时切 `gemini-media`。
2. **先零成本 / 草稿级验动作，再上高规格**：
   - Flow：`max_credits: 0` 先询价；不确定运镜先跑 `360p`（1 积分/s）验动作，确认满意再出 `720p` 并免费超分 `1080p`。
   - Kling：先看 `who_am_i` 账号档位；符合条件时可先 `480p` 草稿验证节奏再决定是否升档 `1080p`。
   - CineForge（`colab_h3` / `volcengine` / `char-swap`）：强制先过 `validate`、`--dry-run`（以及 `char-swap` 的 `--preview-mask`）再申请云端算力。
3. **只给核心镜头花视频算力**：抖音解说、动态漫和知识科普类账号，把动态视频预算集中在“黄金前 3 秒钩子 + 关键反转/高潮镜头”，其余过渡段用免费 2K 系列分镜或现成 B-roll 承接。
4. **后期优先走免费闭环**：抖音直出优先使用 Flow 本地免费工具链（`flow_download(upscaled)` 拿 1080p → `flow_assemble` 去角标水印、`-14 LUFS`、`duck_music` → `flow_captions` 烧录词级高亮字幕）；精修短剧按 CineForge 约定输出无配乐纯净同期声母带进《剪映》。
