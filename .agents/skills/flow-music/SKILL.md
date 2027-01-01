---
name: flow-music
description: Direct, generate, extend, edit, trim, split stems, and manage reusable Sound/Vocal/Lyrics Ingredients in Google Flow Music (www.flowmusic.app, Lyria 4 / Lyria 3.5) via the local `flow-music` MCP server (v0.2.0). Use whenever creating or refining songs, rap battles, cyphers, duets, BGMs, or vocal ingredients with Flow Music.
---

# Google Flow Music 制作指南（`flow-music` MCP v0.2.0）

本 Skill 固化了 Google Flow Music（`www.flowmusic.app`，底层 **Lyria 4 / Lyria 3.5**）的完整控制面、官方与社区（Producer.ai / Lyria 4 文档及 GitHub 工具生态）最佳实践，以及中文说唱/多人吐槽对战的实测避坑经验。

---

## 一、前置闸门与规范

1. **先查状态（禁止卡弹窗）**：调用生成或编辑工具前，先调用 `flow_music_status(detailed=false)`（`detailed=true` 仅在确实需要读取模型弹窗时使用），确认 `signed_in: true` 与 `queue.busy: false`。若未登录，提示用户在终端运行 `./.agents/run_flow_music_mcp.sh login` 手动登录。
2. **人工批准硬门禁**：**未经用户明确同意，严禁调用任何生成或改写类工具**（`flow_music_generate` / `remix` / `extend` / `edit` / `trim`）。先与用户对齐歌词、分段时长、BPM 与风格描述，获批后再提交。
3. **媒体上下文卫生（`.agents/rules/media-context-hygiene.md`）**：试听或质检产出音频时，**严禁在主会话直接 `read_file` `.wav` / `.mp3`**；先用 `uv run --no-sync python -m cineforge.workflows.media_proxy audio <input> -o <out.mp3>` 转为单声道 `64kbps MP3`，再交 `invoke_subagent(TypeName="research", Model="flash")` 隔离试听并返回纯文本时间戳质检报告。
4. **定稿入库**：确认定稿的音轨或分轨按 `AGENTS.md` 规范执行 `uv run --no-sync cineforge asset-ingest <path> --kind audio --provider flow_music --model lyria-4`。

---

## 二、`flow-music` MCP v0.2.0 完整工具矩阵（16 个工具）

| 工具 | 作用与核心参数 | 典型用途 |
| :--- | :--- | :--- |
| `flow_music_status` | 查登录态、当前会话、队列（推荐 `detailed=false`） | Pre-flight 检查 |
| `flow_music_sessions` / `flow_music_open_session` | 列出会话 / 切换或新建对话 | 会话管理 |
| `flow_music_tracks` | 列出当前会话所有曲目（`song_id` / `title` / `duration`） | 查曲目与 ID |
| `flow_music_generate` | 新建曲目：支持 `bpm`(50–200/`"auto"`), `duration_seconds`(15–300/`"auto"`), `model`(`Lyria 4`/`Lyria 3.5`), `sections`, `ingredients`, `style`, `lyrics`, `seed`, `instrumental`, `audio_file`, `image_file`, `prompt` | 单人片段或完整曲目生成 |
| `flow_music_remix` | 基于已有曲目 Remix（参数同上） | 换曲风（Genre Flip）、整体重塑 |
| `flow_music_extend` | 在 `Editor BETA` 无缝向后接力续写（`extend_seconds`: `15..120`，自动按 `15s` 步进，默认 `30s`），可挂载新角色 `ingredients` 与新 `sections` | 多人 Cypher / 接力对唱黄金主力 |
| `flow_music_edit` | 在 `Editor BETA` 针对时间窗（`start_seconds`/`end_seconds` + 可选 `add_waveform_comment: true`）局部重修 | 改词、换唱腔、修某 1 句翻车点而不重抽整首 |
| `flow_music_ingredients` | 只读列出右侧 `库 -> 素材` 下的 `sound` / `vocal` / `lyrics` | 查询可复用素材名 |
| `flow_music_save_ingredient` | 将已有曲目存为 `sound`/`vocal`/`lyrics` 素材，或上传本地音频采样（`sample_file`，仅限 `sound`/`vocal`），支持同一步 `trim_start_seconds` / `trim_end_seconds` | 锁死满意的伴奏质感或角色音色 |
| `flow_music_trim` | 调用网页原生波形 `Trim` 对曲目（另存新版本）或 `sound`/`vocal` 素材做首尾裁剪 | 截掉多余片尾纯伴奏、提纯 `10–25s` 干净人声参考 |
| `flow_music_split_stems` | 触发云端 `Split stems` 分轨，可选 `download: true` 立即下载分轨 ZIP | 预热分轨、避免冷启动直下 `stems` 超时 |
| `flow_music_producer_settings` | 读取/更新全局默认模型（`Lyria 4` / `Lyria 3.5`）与 `Instructions`（最高 10,000 字，所有新会话自动生效） | 固化全局制作规范 |
| `flow_music_wait` | 轮询队列任务或 `still_working` 的 `task_id`（单次 ~40s） | 异步回收产物 |
| `flow_music_download` | 下载 `wav` / `mp3` / `m4a` / `stems` / `best`（推荐自动生成时用 `mp3` 快速验收，定稿再下 `wav`） | 取回本地文件 |
| `flow_music_cancel` | 取消排队中的任务 | 任务止损 |

> **关键底层机制提醒**：
> - `Style` 与 `Lyrics` 弹窗自动保存到输入区 Chip（仅 `Close` 按钮）；MCP v0.2.0 已修复重复写入聊天框问题，并在操作曲目/素材前自动展开右侧 `库 / Library` 抽屉。
> - `flow-music-mcp` 不暴露任何破坏性 `Delete` 工具；如需删除废稿请在浏览器手动操作。

---

## 三、Lyria 4 四层精准控制公式（官方 + 社区 + 实测沉淀）

### 第一层：先锁硬件旋钮（绝不留 `Auto` 盲盒）
- **`duration_seconds`（原生 `Song length`，`15–300s`）**：
  - 默认 `Auto` 会按 `120s+` 整曲规划，16 句说唱约 `48–55s` 唱完后必拖 1 分钟纯伴奏。
  - **换算经验**：高速中文 battle rap 约 **`3.0–3.5s / 句`**，16 句单人段直接硬锁 **`duration_seconds: 48` ～ `55`**；如需严格齐拍，用 `60 / BPM * 4 * 乐句数` 精确对齐小节。
- **`bpm`（原生 `BPM`，`50–200`）**：
  - Flow Music 内部预设把 **`72` 归类为 `Slow`**、`112` 为 `Medium`、`128` 为 `Upbeat`、**`160` 为 `Fast`**。
  - 炸裂高速说唱**必须硬锁 `150–162`**，不要只写 `"72 BPM half-time"`（容易被模型按慢速档渲染）。
- **模型选择**：
  - **`Lyria 4`**：主力首选，48 kHz 立体声、最长 5 分钟、支持结构化 Song Plan、音频参考、分轨与局部编辑。
  - **`Lyria 3.5`**：仅用于 3 分钟内快速灵感草稿（Text/Image-to-Song 轻试）。

### 第二层：声学信号链式 `Style` 提示词
套用 Producer 级公式，**禁止只写空泛曲风词，禁止点名受版权保护的歌手名**：

```text
[Primary Genre + Key/Pentatonic Mode]
+ [Recording Space & Signal Chain]
+ [Upfront Lead & Rhythm Instruments]
+ [Vocal Timbre & Delivery]
```

- **留白混音词**：希望中文咬字干脆贴耳时，加上 `dry upfront vocal booth, minimal reverb, mid-range pocket left open for crisp Mandarin consonants, parallel-compressed gunshot snares, tape-saturated sliding 808 sub-bass`（需要进 DAW 混音分轨时加 `dry tracks, minimal master bus compression`）。
- **国风 / 炸场编排铁律**：把中国传统主奏乐器**写在前面**（`piercing Chinese suona horn battle cries, rapid 16th-note plucked pipa and metallic guzheng celestial chime arpeggios, booming Chinese war drums (dagu), crashing bronze gong slams, menacing low orchestral brass stabs`）；明确拒绝 `80s retro analog synth / disco`。
- **说唱节奏词**：用 `aggressive double-time triplet flow, breathless staccato spitting, punchline stop-and-go dropouts, live arena crowd shouts ("Hey!", "Ha!", "Whoa!")` 拉满速度与攻击性；避免易把唱腔拽软的抒情/流行词。

### 第三层：官方原生 `Sections` 语法与歌词防唱穿铁律
实测扒出的 Flow Music `Lyrics` 面板原生解析语法为 **中圆点 `·` + 括号秒数**：

```text
[Verse 1 · sharp high-pitched male battle rap, piercing suona horn (48s)]
歌词第一句
歌词第二句
```

1. **优先传 `sections` 参数（自动序列化为上述官方语法）**：
   - 角色音色、情绪、吼叫方式、乐器切入、鼓点骤停**全部写进 `sound_cue`**，与歌词正文物理隔离——**绝不会被模型当成歌词唱出来！**
2. **严禁在歌词行内写多词舞台提示**：如 `(孙悟空尖吼!)`、`(Crowd Laughs & Roars)` 会被原字念唱；**唯一安全**的是单音节/单词战吼助威 `(Hey!)` / `(Ha!)` / `(Whoa!)` / `(Ooooh!)`。
3. **短片段省略 `[Break]` / `[Outro]`**：单人试水或 `≤ 60s` 片段只放单个 `[Verse 1 · ... (48s)]`，彻底杜绝 30–50 秒死伴奏过门。
4. **中文说唱防踩坑四检**：
   - **同音/近音词核查**：避开易误读的冷僻口语搭配（如 `“话撂”` 曾被误读成 `“化疗”`，`“哼哧哼哧”` 被误读成 `“科技横行”`）。
   - **拒绝强行凑韵尾字**：每 4 句自然换韵，绝不为了死守同一韵母硬塞 `“打手帮”`、`“脸皮真厚派”` 等尴尬凑字。
   - **多人轮唱禁同行**：两位角色交替对怼必须分行并独立标注 `[Verse]` / `[Character]` 段，写在同一行会被模型合成大合唱。
   - **节奏停顿符号**：可用破折号 `—` 或短句断行制造气口与停顿。

### 第四层：固化全局 `Producer Instructions`
通过 `flow_music_producer_settings` 写入并保存（所有新会话自动生效），推荐基线模板：
```text
Default production rules:
1. Strictly follow the locked BPM and Song length; never pad extra instrumental intros, breaks, or long BGM tails after the final lyric line.
2. Never sing, speak, or vocalize text inside [section headers] or after the middle dot (·) sound cues — treat them strictly as performance and arrangement directions.
3. For Mandarin rap/battle tracks: prioritize razor-sharp staccato diction, upfront dry vocals, aggressive double-time rhythm, zero melodic pop-ballad tail sustain, and zero sentimental sections.
4. Keep distinct character vocal timbres strictly isolated per section with zero unintended choir blending.
```

---

## 四、三种多人说唱 / 对唱最佳实践工作流

### 方案 A（黄金标准）：`Sound + Vocal Ingredients` 锁素材 + `flow_music_extend` 接力续写
适合**四人西游 Cypher、双人擂台 Battle** 等要求**音色鲜明区分 + 伴奏鼓点无缝统一**的作品：
1. **锁伴奏母版（`Sound` Ingredient）**：从已满意的国风炸场曲目执行 `flow_music_save_ingredient(kind="sound", track="...")`，并用 `trim_start_seconds`/`trim_end_seconds` 截取最炸的 `15–25s` 纯高能律动。
2. **先出第 1 角色并锁声（`Vocal` Ingredient）**：硬锁 `bpm`（如 `156`）与 `duration_seconds`（如 `50`）+ `sections` 单段，生成第 1 角色满意后存为 `vocal` 素材（或直接上传无版权拦截的干净干声采样 `sample_file`，再裁剪至 `10–25s` 清晰发声段）。
3. **逐段 `flow_music_extend` 无缝接力**：每扩写下一位角色时，调用 `flow_music_extend(track=上一版, extend_seconds=45, ingredients=[新角色 vocal], sections=[{ section: "Verse 2", sound_cue: "...", lyrics: "..." }])`。全程保持同一调性、速度与声场，无外部硬拼断层。

### 方案 B：整曲蓝图 + `flow_music_edit` 波形局部手术
适合已有整体节奏很炸的整首版本（如《西天大散伙》）：
- **绝不整首盲抽重来**！先通过子代理 MP3 审听定位问题时间窗（如 `01:54–01:56` 或 `03:24–03:45`）。
- 词句/唱腔需重写：用 `flow_music_edit(track=..., start_seconds=..., end_seconds=..., add_waveform_comment=true, prompt="...")` 局部替换该区间（Prompt 里写明“保持原 phrasing 与鼓点，仅把 X 改为 Y”）。
- `< 2s` 轻微杂音/漏唱提示词：直接走本地 `htdemucs` 干声轨静音手术，0 等待且不破坏其他段落。

### 方案 C：独立单人短切片 + 本地 FFmpeg 铜锣卡点拼接
适合四段节奏差异大、或需要绝对独立重抽单角色的场景：
- 共用同一个 `Sound` Ingredient + 同一 `bpm` + 硬锁 `duration_seconds: 50` 生成 4 个单人短切片。
- 如尾部仍多出 `2–5s` 伴奏尾音，先用 `flow_music_trim` 或本地 FFmpeg 紧贴最后一句重音截断，再在铜锣重击拍点处做无缝交叉拼接。

---

## 五、分轨、上传限制与 MV 口型硬边界

1. **云端分轨防超时**：不要对刚生成完的曲目直接 `download(format="stems")`；先调 `flow_music_split_stems(track=..., download=false)` 预热云端拆轨，或直接下载无损 `wav` 后在本地跑 `htdemucs --two-stems=vocals`（仅需约 15–20s）。
2. **音频上传版权拦截**：直接上传商业发行原曲（如知名游戏/电影原声 MP3）会触发 Flow Music 弹窗拒收；应改用**自录哼唱/干声、站内已生成的 `Sound`/`Vocal` 素材**，或通过文本拆解目标曲目的调式/乐器/BPM/编曲 DNA（不绕过拦截）。
3. **视频与口型边界**（权威规则见 [video-engine-router](../video-engine-router/SKILL.md)）：
   - Flow Music 内置 `Create video` 仅产出 **`8s` / `15s` 的社交视觉切片或播放器动态卡**，不是多人对口型剧情 MV。
   - **Flow Music 导出的音频不能在视频版 Google Flow 中驱动人物精准对口型**（`flow_assemble` 仅贴音轨）。需完整对口型 MV 时，先参考 `video-engine-router` 评估可灵 `omni_ref_video`、火山/H3 原生台词方案，或等待 Colab 专用 Lip-Sync 后端接入。

---

## 六、换音色三通道分工、专业声学词库与防串声铁律（官方指南 + 实测固化）

### 1. 换音色三通道决策分工（按场景选，不混用）

| 场景 | 官方首选通道 | 关键操作要点 |
| :--- | :--- | :--- |
| **每期全新主角** | **通道 1：`Style` 声学/声乐提示词直控**（主力首选） | 必须 `new_session: true` 开全新空白会话，**不挂无关 `Vocal` 素材**；按公式 **`性别与声部 + 共鸣位置 + 频谱特征 + 发声质感 + 拾音环境 + 显式排除项`** 写透声线。 |
| **已有成品换主唱** | **通道 2：对话式 `flow_music_remix` 换声** | 基于原曲 `Remix`（确认 `resetComposerMode()` 已清零旧 chip），**不挂旧角色 `Vocal`**，在 `Style` 与 Producer 指令明确写 `"Change ONLY the lead vocalist to ... keeping the exact same BPM, beat, and lyrics"`。 |
| **老角色跨期返场 / 多人接力** | **通道 3：`Vocal Ingredient` 音色库锚定** | 从 [catalog.json](../../../library/voices/rap_archetypes/catalog.json)（`V01–V10`）挂载单个原生说唱 `Vocal` 素材，**且 `Style` 中的音域/质感描述必须与该素材完全一致**（禁素材沉稳却写 `Explosive/breathless` 导致互相打架飘回默认腔）。 |

### 2. 常用专业声学/声乐术语速查表（直接复用进 `/style` 与 `sound_cue`）

| 目标声线 | 推荐声学 / 声乐描述词（英文直投最稳） |
| :--- | :--- |
| **清脆明亮年轻男声** | `bright light lyric male tenor (early 20s), prominent forward mask placement (pharyngeal resonance), ringing singer's formant (~2.8–3.5 kHz), clean modal phonation, crisp plosive/consonant transients, bright upper-frequency sheen, close-mic'd large-diaphragm condenser dry booth; zero vocal fry, zero gravel, zero dark low baritone weight` |
| **低沉压迫枭雄男低音** | `deep gravelly bass-baritone, heavy chest resonance, dark brooding authority, raspy texture, close-mic'd dry booth` |
| **冷艳御姐女中音** | `icy commanding female alto-mezzo, cool aristocratic poise, razor-sharp crisp consonants, dry studio booth` |
| **甜酷脆亮少女** | `bright crisp young female soprano, agile double-time staccato diction, playful fierce edge` |
| **慵懒气泡音松弛男** | `laid-back low-baritone, heavy vocal fry, behind-the-beat conversational boom-bap cadence, zero shouting` |
| **沧桑说书老生 / 戏腔青衣** | `weathered raspy elder Lao-Sheng storyteller grit` / `Peking Opera Dan theatrical falsetto-inflected phrasing` |

### 3. 防踩坑与防串声硬红线

1. **严禁用 Seed-VC 给高速说唱/强爆发演唱换声**：Seed-VC 仅适用于慢速影视对白；对 `120–160 BPM` 快嘴说唱 + Demucs 干声使用 `speech_22k` 会严重压糊高频、破坏爆破音与嘶吼气口并产生电音杂音，`f0_44k` 又锁死原音高曲线换不动声纹。
2. **勿用慢速 TTS 朗读干声直接硬套高能说唱**：如需沉淀 `Vocal` 音色库，统一在 Flow Music（Lyria 4）内原生生成 `15s` 清唱说唱（`a cappella rap`）或从定稿说唱干声提纯，全程保持 `48 kHz` 原生音质与说唱张力。
3. **切换新主角 / 新曲目防串声硬门禁**：必须开全新会话（`new_session: true`）切断旧歌上下文；发片前由 `resetComposerMode()` 清空输入框残留的所有旧 Ingredient / Audio / Style / Lyrics chips，严禁同段混挂两个 `Vocal` 素材。
