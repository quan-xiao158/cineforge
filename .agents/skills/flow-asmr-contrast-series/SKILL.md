---
name: flow-asmr-contrast-series
description: Reusable end-to-end Google Flow MCP workflow for producing the viral Douyin "Anti-Physics Tactile Contrast ASMR (反差切物 ASMR)" short-video series (e.g., glass/crystal soft-looking fruits that slice rock-hard, or hard-rind objects that slice like jiggly jelly). Use whenever the user asks to run the 反差切物工作流, 切水果 ASMR, 软硬反差解压短视频, glass/crystal fruit cutting, or create a new episode/trilogy in this Flow ASMR series.
---

# 反差切物 ASMR 系列工作流（Google Flow）

将已验证跑通的 **“软貌硬切 × 硬貌软切”** 抖音爆款短视频系列固化为标准 6 步流水线：免费 2K 首帧定妆 → 8 秒 `720p` 原生立体声 ASMR 视频（免费 1080p 超分）→ `ffprobe` 防误抓门禁与无水印 `-14 LUFS` 拼接 → 一键双尺寸满幅封面与抖音发布四件套交付。

- 复用 Flow 工程：`Douyin_ASMR_CrystalCut`（或按系列新建独立项目）
- 默认画幅与规格：`9:16` 竖屏｜`1080×1920`｜`24fps`｜`48kHz` 立体声｜`-14 LUFS`｜无角标水印

---

## 一、核心创意公式与爆款选题库

### 1. 软硬双反差公式

| 公式 | 视觉预期（切前） | 听觉/物理反转（切时） | 代表案例 |
| :--- | :--- | :--- | :--- |
| **公式 A：软貌 → 硬切** | 日常认知很软的食物（莓果、蜜桃、甜品）保留柔润/绒毛外形，但呈半透明水晶、玻璃或釉瓷光泽 | 刀锋触碰先响清脆玻璃鸣音，一刀切开迸发**硬脆水晶/冰裂声**与高透焦散折射 | 红宝石玻璃草莓、毛绒粉水晶水蜜桃 |
| **公式 B：硬貌 → 软切** | 日常认知厚重坚硬的物体（硬壳水果、石材、坚果）呈现 **100% 写实哑光硬壳**质感 | 轻敲先响沉实空心硬壳声，下刀瞬间**零阻力陷落**成超软颤动果冻/布丁 | 厚皮硬壳小西瓜 → 水润软果冻 |

### 2. 默认三连击爆款编排（`24s = 3 × 8s`）

`00:00–00:08` **硬脆强钩子开场**（公式 A，最快立住反差） → `00:08–00:16` **质感升级奇观**（公式 A，如绒面水晶/双色釉瓷） → `00:16–00:24` **硬壳变超软极致反转收尾**（公式 B，拉高完播与评论）。

### 3. 下期爆款选题库（可直接点选）

- **水果篇**：软貌硬切（芒果 → 琥珀黄晶、荔枝 → 白玉冰晶、树莓 → 紫晶簇、无花果 → 玫红琉璃）；硬貌软切（老椰子 → 颤动椰汁冻、菠萝 → 焦糖布丁、石榴 → 晶莹爆汁软冻、牛油果 → 抹茶慕斯冻）。
- **硬物反差篇**：鹅卵石 → 抹茶流心果冻、核桃 → 焦糖奶冻、粉水晶原石 → Q 弹蜜桃冻、红砖块 → 丝绒红丝绒蛋糕/果冻。
- **甜品奇观篇**：棉花糖 → 哑光白瓷脆响、奶油泡芙 → 琥珀琉璃脆壳、麻薯 → 翡翠硬玉、生吐司 → 透明冰块砖。

---

## 二、标准六步流水线（Step 0 – Step 5）

### Step 0 — 状态检查与预算闸门

1. 先调用 `flow_status(detailed=True)`，确认登录状态、已打开项目与 `credits_remaining`。若返回修复提示，立即转达用户并停下。
2. 开拍前向用户报清预期积分（未获明确批准绝不提交付费视频任务）：
   - **0 积分免费项**：Nano Banana 3 2K 首帧生图、`1080p` 超分下载、`flow_assemble` 去水印/响度均衡/拼接、本地双封面合成。
   - **付费视频项（Omni 1.2 Flash `720p`）**：`8s = 24 积分/条`（三连击 `24s = 72 积分`）；`6s = 18 积分/条`；测创意草稿 `360p 8s = 8 积分/条`。

### Step 1 — 选品与播放顺序拍板

给用户 1–2 组 3 件套方案（标明公式 A / B 与播放顺序），确认主题与顺序后再出图。

### Step 2 — 免费 2K 首帧批量出图（0 积分）

统一固定摄影棚语言，确保多条成片无缝拼接零跳戏：
- **台面**：`dark matte slate cutting board`
- **刀具**：`gleaming thin silver blade of a sleek Japanese chef's knife resting gently on top, poised to slice straight down`
- **机位与构图**：`static locked-off 45-degree macro angle, vertical 9:16 framing with clean dark space above and below`
- **灯光**：`rich studio side-rim lighting`

在**同一次** `flow_generate` 调用中批量提交（`type="image"`, `aspect_ratio="9:16"`, `download_quality="upscaled"`, `max_credits=0`），等 `flow_wait` 完成后用 `read_file` 逐张放大质检并交用户拍板。

**公式 A 首帧模板（软貌水晶/玻璃质感）**：
```text
Macro food photography of a single hyper-realistic translucent {COLOR_AND_CRYSTAL_MATERIAL} {OBJECT} with {SURFACE_DETAIL_e.g._frosted_leaves_or_velvety_satin_fuzz_sheen}, resting centered on a dark matte slate cutting board. The gleaming thin silver blade of a sleek Japanese chef's knife rests gently against the top of the {OBJECT}, poised to slice straight down. Static locked-off 45-degree macro angle, vertical 9:16 framing with clean dark space above and below. Rich studio side-rim lighting casting vivid glowing {CAUSTIC_COLOR} light caustics across the dark slate texture, razor-sharp 8K optical detail.
```

**公式 B 首帧模板（100% 写实硬壳）**：
```text
Macro food photography of a single heavy, solid, ultra-realistic {OBJECT} with a {THICK_HARD_RIND_OR_STONE_TEXTURE}, resting centered on a dark matte slate cutting board. The gleaming thin silver blade of a sleek Japanese chef's knife rests gently against the top of the {OBJECT}, poised to slice straight down. Static locked-off 45-degree macro angle, vertical 9:16 framing with clean dark space above and below. Rich studio side-rim lighting highlighting the tough matte surface texture and dark slate grain, razor-sharp 8K optical detail.
```

### Step 3 — 付费视频生成（Omni 1.2 Flash `720p` 8s，`24` 积分/条）

获用户明确批准后，传入 Step 2 定稿首帧的 Flow 资产名（如 `douyin_asmr_contrast_pair-scene-02`）调用 `flow_generate`：
- `type: "video"`, `resolution: "720p"`, `duration: 8`, `download_quality: "upscaled"`, `max_credits: <精确预算>`。
- **固定四段黄金时间轴**：`0.0–1.0s` 轻触/敲击建立预期 → `1.0–4.2s` 稳定一刀到底 → `4.2–6.5s` 触板落音 + 抬刀 + 双半倒开/颤动 → `6.5–8.0s` 静置折射/回弹收尾。
- **硬性避坑清单**：
  1. 严禁写飞溅细碎玻璃渣、碎屑或爆裂碎片（模型易崩溃），坚持干净利落一刀两半。
  2. 保持无画面文字（Prompt 显式声明 `NO SUBTITLES, NO CAPTIONS, NO TEXT OF ANY KIND ON SCREEN.`）。
  3. 普通视频模式中 `first_frame` 与 `reference_images` 互斥，不要混传。
  4. 若某个下载任务异常卡死在 `running` 阻塞串行队列，提示用户重启 `flow` MCP 服务即可清空内存队列（网页刷新无效）。
  5. 不要擅自对付费视频自动重试；先检查失败原因并请用户确认。

**公式 A 视频模板（硬脆切割 + 原生玻璃/水晶 ASMR）**：
```text
NO SUBTITLES, NO CAPTIONS, NO TEXT OF ANY KIND ON SCREEN. 0.0-1.0 s: The gleaming silver blade of the Japanese chef's knife presses gently onto the top of the {CRYSTAL_OBJECT} on the dark matte slate cutting board. 1.0-4.2 s: With one steady, firm, decisive downward motion, the sharp silver blade slices cleanly straight down through the center of the solid hard {CRYSTAL_OBJECT} from top to bottom, splitting it into two clean symmetrical halves. 4.2-6.5 s: The blade reaches the dark slate board with a crisp solid stone tap, then lifts slowly upward out of the cut as the two hard {CRYSTAL_OBJECT} halves tilt and fall crisply open onto the dark slate surface, revealing a luminous glistening {FACETED_INTERIOR} catching vivid {CAUSTIC_COLOR} light caustics. 6.5-8.0 s: Both halves rest solidly open on the dark slate board glowing with rich refracted light. Static locked-off 45-degree macro shot, vertical 9:16 framing, hyper-realistic 8K macro studio photography, rich dark slate texture, dramatic warm studio side-rim lighting casting vivid glowing {CAUSTIC_COLOR} caustics. Crisp intimate ASMR stereo soundscape: a startled high-pitched crystalline glass chime as the blade touches the surface, followed by a deeply satisfying hard brittle crystal-and-ice slicing crunch as the blade cleaves smoothly through, a sharp solid stone tap when the blade meets the slate board, and a clear resonant hard-glass clink as the two halves settle open onto the slate. NO TEXT ON SCREEN: never add subtitles, captions, titles, speech transcripts, words or letters anywhere in the picture, at any moment; any speech is heard only, never written.
```

**公式 B 视频模板（敲壳立预期 → 零阻力软果冻 + 原生果冻 ASMR）**：
```text
NO SUBTITLES, NO CAPTIONS, NO TEXT OF ANY KIND ON SCREEN. 0.0-1.0 s: The gleaming silver blade of the Japanese chef's knife taps gently onto the top of the heavy, hard {OBJECT} on the dark matte slate cutting board. 1.0-4.2 s: With one effortless, ultra-smooth downward glide, the sharp silver blade sinks straight through the {OBJECT} with zero resistance as the entire piece compresses and yields softly like delicate jiggly jelly pudding, splitting cleanly down the center. 4.2-6.5 s: The blade lifts slowly upward out of the cut as both halves gently slump and fall open onto the dark slate board, visibly wobbling and jiggling like soft translucent gelatin pudding to reveal a glistening, bouncy, ultra-soft translucent {JELLY_INTERIOR}. 6.5-8.0 s: Both soft translucent jelly halves settle with a gentle final wobble on the dark slate board catching vivid light refractions. Static locked-off 45-degree macro shot, vertical 9:16 framing, hyper-realistic 8K macro studio photography, rich dark slate texture, warm studio side-rim lighting. Crisp intimate ASMR stereo soundscape: a single solid hollow knock as the blade taps the tough exterior, immediately transforming into an ultra-smooth whisper-soft squishy gelatin slicing sound, a soft cushioned thud onto the slate, and a deeply satisfying bouncy wet jelly wobble and gentle plop as both halves jiggle open. NO TEXT ON SCREEN: never add subtitles, captions, titles, speech transcripts, words or letters anywhere in the picture, at any moment; any speech is heard only, never written.
```

### Step 4 — `ffprobe` 防误抓门禁 + 去水印与三连击合成（0 积分）

> [!WARNING]
> `.tools/flow-mcp/dist/flow.js` 的下载监听会同时扫描 `~/.flow-mcp/downloads` 与 `~/Downloads`。若用户浏览器同时有其他下载完成，Flow 可能误抓外部文件并改名为 `scene-XX.mp4`。

1. **每次下载 `.mp4` 后、调用 `flow_assemble` 前，必须逐条跑 `ffprobe` 核验**：
   ```bash
   ffprobe -v error -show_entries format=duration:stream=codec_type,width,height -of json <clip.mp4>
   ```
   必须同时满足：`duration` 在目标时长 `±1.5s`（8s 片约 `7–9s`）、竖屏 `height > width`（如 `1080×1920`）、存在 `audio` 流。若异常，立刻把被误抓的文件移回 `~/Downloads/`，再调用 `flow_download(quality="upscaled")` 免费重下真实素材。
2. 校验通过后，调用 `flow_assemble`（去右下角角标 + `-14 LUFS` 响度均衡 + 按约定顺序拼接，0 积分），生成无水印单条或 `24s` 三连击母带。
3. 对最终母带再跑一次 `ffprobe`；如需人工视觉/听觉抽查画面与音轨，须遵守 `.agents/rules/media-context-hygiene.md`，先用 `uv run --no-sync python -m cineforge.workflows.media_proxy`（`sheet` / `audio` / `video`）生成轻量审查副本，再通过 `invoke_subagent` 隔离执行 `read_file` 并返回纯文本报告（确认切点顺滑、无黑帧与爆音），严禁在主会话直接读取完整母带 `.mp4`。

### Step 5 — 一键交付抖音发布四件套（0 积分）

严格遵守 `AGENTS.md` 第七步「抖音发布配套四件套同步交付铁律」，在同一目录落盘：

1. **调用本 Skill 脚本合成双尺寸满幅封面**（纯等比裁切，零拉伸、零边缘涂抹）：
   ```bash
   uv run python .agents/skills/flow-asmr-contrast-series/scripts/build_douyin_covers.py \
     --video <成片.mp4> \
     --timestamps 6.5,14.5,22.5 \
     --hero-ts 2.8 \
     --centers-y 0.55,0.52,0.56 \
     --out-dir <成片所在目录>
   ```
   - 产出 `cover_vertical_3x4.png`（`1080×1440` 三格纵叠）和 `cover_horizontal_4x3.png`（`1440×1080` 杂志感 Bento：左竖长下刀瞬间 + 右上/右下展开切面）；支持 1–3 格成片，也可改传 `--frames` + `--hero`。
   - **必须用 `read_file` 肉眼质检两张封面**：若主体偏高/偏低或切掉关键特征，微调 `--centers-y` / `--hero-center` 后重跑。
2. **编写 `publish_package.md`**：
   - 2 个备选作品标题（**严格 ≤ 20 字**，含反差悬念款与关键词解压款）；
   - 带时间轴的作品简介 + 3–5 个精准 `#话题标签` + 提醒勾选 **「内容由 AI 生成」**；
   - 两张封面文件与构图说明。
