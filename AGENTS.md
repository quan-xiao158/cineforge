# CineForge（影铸）— Antigravity (`agy`) 操作守则与标准制片工作流

本项目专供 Antigravity (`agy`) 执行“创意构思与多引擎选型路由 → 定制生图提示词手册 → 素材逐像素质检归档 → 本地 Blender 3D 预演（可选） → 多镜头防穿帮精修分镜与人工终审 → 多引擎生成视频（Google Colab 远程 GPU（MiniMax-H3 / Wan2.2）、火山方舟 Seedance/Seedream、Google Flow、可灵 Kling） → 视觉质检与母带/高能开场切片交付”。

---

## 零、多引擎视频资产选型路由（构思创意 / 询问方案推荐时优先执行）

每当用户提出新的视频/抖音爆款创意、询问“建议用哪种方式/哪个工具做”，或评估不同引擎的可行性、画质、时长与积分/算力成本时：
- **必须先阅读 `.agents/skills/video-engine-router/SKILL.md`**，再给出推荐方案或创建任务。
- 回复时须按该 Skill 的标准结构输出：**推荐引擎或分阶段混合方案、对比理由、硬边界与避坑提醒（如 Flow 不支持外部音频驱动口型、Seedance 2.x 拒收本地真人脸直传）、免费/计费拆解、最低成本试跑步骤**。
- `video-engine-router/SKILL.md` 中标记为 `待接入` 的 Google Colab 远程 GPU 后续扩展槽位（如专用音频驱动口型数字人模型）仅作规划占位，**严禁在上线更新状态前作为可执行后端直接调用**；后续新增引擎或 Colab 模型时，统一更新该文件作为唯一事实来源。

---

## 标准八步制片工作流（收到新短剧/故事需求后必须严格按序推进）

### 1. 第一步：故事创意讨论与总体方案定调（先聊透再动手）
- **盘点既有 IP 资产与必读技能**：先检索仓库内可复用的角色与声音母带（如咕咕嘎嘎实拍清洗人脸垫图 `gugugaga_ref_01_finger.png` / `gugugaga_ref_02_thinking.png`、固定暖萌童声参考 `gugugaga_voice_warm_ref.mp4`、通用片尾等），并阅读 `.agents/skills/video-engine-router/SKILL.md`、`.agents/skills/h3-screenplay-methodology/SKILL.md` 与 `.agents/skills/h3-story-director/SKILL.md`（`colab_h3` 必读 `.agents/skills/h3-prompt-writing/SKILL.md`；`volcengine` 必读 `.agents/skills/volcengine-ark-video/SKILL.md`）。
- **与用户对齐核心创作设定**：通过对话确认**画幅比例**（`9:16` 竖屏或 `16:9` 横屏）、**整体影调氛围**（如全程温暖治愈 35mm 胶片调）、**幕次与镜头体量方案**（提供 2–3 套不同节奏/镜头数的方案供用户选择）、**角色随季节/剧情的换装需求**、**是否需要片头黄金高能冷开场（Cold-Open Hook）**以及**最终交付边界**（如交付无配乐纯净同期声母带供《剪映》后期配乐，或本地 FFmpeg 混音压字幕）。
- 在用户拍板故事方案与总体规格前，不提前进入大规模分镜代码构建或云端调用。

### 2. 第二步：初始化项目并输出《定制版视觉素材生图提示词手册》
- 使用 `uv run cineforge init <story_id> --title "<故事标题>"` 创建 `stories/<story_id>/`，归档复用的清洗人脸垫图与固定参考音频。
- 当需要新增角色、场景或道具图时，**默认先编写中英双语生图提示词文档 `stories/<story_id>/asset_generation_prompts.md`**（同步落盘初版分镜剧本 `screenplay_director_cut.md`），方便用户先去生图（或按用户指示调用生图工具），严格遵守四大生图工程规范：
  1. **多套服装角色三视图接力垫图**：角色设定板统一采用 **`16:9` 横版五格构图**（正、侧、背全身 + 右侧两幅关键剧情表情特写，即使正片为 `9:16` 竖屏也保持 `16:9` 横版以获得 3 倍单人像素清晰度）；第 1 套用实拍清洗原图锁脸锁头身比，后续四季/换装款全部用“第 1 套三视图 + 实拍脸图”接力垫图；配角采用“先 `1:1` 正面定妆照锁脸 → 再垫图生全身三视图”两步法。
  2. **同空间多时段“母版锁透视”**：同一房间跨清晨/四季/夜晚的多张场景图，必须先文生第 1 张**母版基准机位图**，其余时段一律上传母版图做图生图，100% 锁死门窗、桌椅、灯具与镜头透视零跳轴。
  3. **多机位空镜 vs 单镜群像含主角首帧**：需跨全景、背影、正反打等多机位复用的室内场景保持 **0 人物纯空镜**；而“一图专供一镜”且含大量群演的大场面（如大学考点校门口、满座标准化考场），在 2D 生图阶段直接上传主角设定图**把主角与群演一起画入画面**作为 `ref2va + guides(frame_idx: 0)` 首帧锚点，提前锁死身高比例反差与坐姿透视，同时保留 `<Audio 1>` 音色绑定能力。
  4. **真实证件/网页/专递道具 1:1 质感重绘**：涉及查分网页、EMS 录取通知书封套、高校录取通知书等高敏文字道具，拒绝纯文生图瞎编假卡片，统一编写基于**用户真实截图/实拍图垫图的 1:1 胶片质感重绘提示词**，并在分镜中配合 `guides` 首帧或尾帧锁字。
- **生图 MCP 自动兜底规范（`agy` 内置生图失败 2 次切 `gemini-media` MCP / Nano Banana 3）**：
  - 使用 Antigravity 内置 `image-generator` 子代理生成图片时，单张图片最多允许失败 **2 次**（首次调用 + 1 次重试）。
  - 连续失败 2 次后（或需要 `2K/4K`、透明通道、多图精准垫图时），停止继续重试 `image-generator`，立即切换为工作区已配置的 **`gemini-media` MCP**（`@chrischall/gemini-mcp`，定义于 `.agents/mcp_config.json`，自动读取 `.env` 中的 `GEMINI_API_KEY`，默认模型已锁定为 `gemini-nano-banana-3`）：
    1. **纯文生图**：调用 `gemini_image_generate`（传入 `prompt`、`aspect_ratio` 如 `"16:9"`、`image_size` 如 `"2K"`、`output_dir` 如 `"stories/<story_id>/assets"`、`filename` 如 `"<name>"`；需透明底时加 `background: "transparent"`）。
    2. **垫图生图（角色三视图接力 / 母版锁透视 / 道具 1:1 重绘）**：调用 `gemini_image_edit`，通过 `images` 数组直接传本地参考图路径（严禁传 `images_base64` 烧上下文 Token；若首次调用返回 `confirmToken` 预览，携带该 `confirmToken` 立即执行二次确认调用即可）。
    3. **批量一致性组图与连续微调**：同角色多场景组图可用 `gemini_image_set`；基于上一版微调可用 `gemini_interact`（注意 `gemini_interact` 输出 JPEG，且该 MCP 默认同名不覆盖而是追加 `-2`/`-3` 后缀）。
    4. 生成后按第三步规范用 `read_file` 对产出图片逐张质检，并统一归一化/重命名为标准 RGB `.png` 归档至目标路径（若 MCP 报错提示缺少 `GEMINI_API_KEY`，立即停下提示用户在 `.env` 中配置）。

### 3. 第三步：用户生图逐张像素质检与无损归档
- 用户生好素材后，**必须使用 `read_file` 逐张放大查看每一张真实图片**，提取准确的外貌、服装、配色、文字、光线与空间布局，严禁凭空猜测图片内容！
- **逐像素质检并如实汇报**：重点核查角色头身比与手指数量（5 指 vs 6 指）、同机位场景的遗留元素（如电子钟时间、台灯亮灭、夜晚地板是否残留白天日照光条、门窗初始是关闭还是已 90° 敞开）、以及真实道具上的汉字/公章/英文是否有错漏，向用户提交清晰质检报告（区分满分通过项、建议微修项与剧本顺应实图的适配项）。
- 确认定稿的图片统一通过 Pillow 无损归一化转存为标准 RGB `.png` 归档至 `stories/<story_id>/assets/`（防止 `.jpeg/.webp` 后缀与 `storyboard.json` 不一致）。
- *(可选 3D 预演)*：若个别镜头需要复杂 3D 运镜或空间走位，先阅读 `.agents/skills/blender-previs-builder/SKILL.md`，在 `stories/<story_id>/blender/` 编写 `import h3previs as hp` 无界面 Blender 5.2.1 脚本，运行 `uv run cineforge previs stories/<story_id>/storyboard.json` 并用 `read_file` 核验 `previs/<shot_id>_contact.png`。

### 4. 第四步：精修分镜剧本、`storyboard.json` 组装与七维防穿帮强制自审
- 在 `storyboard.json` 顶层固化 `cast`（不同季节/服装拆分为独立 `cast` ID 与 `must_match_phrases` 防串服）与 `locations`。
- **分镜切分与片段衔接铁律（连续动作禁拆 · 镜头转换才分 · 动接动咬合）**：
  - **连续动作禁拆与零切镜延时渐变**：同一机位、同一景别下连续一气呵成的动作**必须合并在同一个视频镜头内一次生成**；特别注意——若要实现**“镜头完全不转换的一镜到底四季/时间/换装连续渐变”**，提示词中**绝对禁止出现 `[Shot 2]` 等切点标签**（写 `[Shot 2]` 必触发硬切跳景！只能保留唯一一个 `[Shot 1]` + `completely locked static shot`，并用第 1 张含人母版帧图生图产出 2–3 张 **100% 像素级同构图同姿势关键帧**通过 `guides` 钉在时间轴首/中/后段，期间人物只做稳态写字等小动作，严禁短时间内大幅度挥臂翻书防鬼畜；且当单镜传入 4 张及以上参考图时将 `ref_image_size` 设为 `"match"` 避免耗时暴涨 3 倍）。
  - **纵深进门/进场防“原地兜圈踏步”铁律**：凡拍角色“走进校门/走进走廊/向纵深跑入”的镜头，① 首帧锚点图中角色的**双脚与后背必须直接正对大门中轴线**（严禁横站起幅导致原地转弯兜圈）；② **相机必须死锁静止（`completely locked static shot`，严禁写 `tracks forward` 跟推抵消纵深位移）**，明确描述人物随透视近大远小显著变小跑过门线（时长宜紧凑控制在 `3–5s` 或辅以门内远景尾帧锚定）。
  - **有镜头转换才分两个视频**：仅在明确的机位角度切换（如后方全景切前侧 45° 特写）、景别跳切（如桌面微距切人物胸上特写）或时空/场景转换时，才拆分为两个视频生成。
  - **动接动（Match-on-Action）/ 态接态（Pose-Match）咬合**：同场景相邻切镜必须让上一镜的落幅姿态/手部运动方向与下一镜起幅严丝合缝（如桌面微距首帧定格通知书 2 秒后双手托角向上捧起 → 切人物胸上特写顺势贴抱入怀，严禁“物品平放桌面无人碰、下一帧瞬移到怀里”的断层跳切）。
- **MiniMax-H3 官方提示词规范（`BasicGuider cfg=1`）**：
  - **零负面禁用词清单**：H3 在 ComfyUI 中无负向分支，严禁写 `never look at camera / without crumpling / no messy crying / zero mouth movement` 等负面词（会把违禁词直接注入正向条件编码），必须全部改写为正向物理状态描述；**唯一保留**画外音 `</d>` 后的官方训练定式句 `while his/her lips remain completely closed.`。
  - **严禁文学修辞直译诱发奇幻特效眼**：真人写实短剧中，中文“眼里闪着光 / 眼底星光”**绝对禁止**直译为 `starlight / sparkle like stars / shining brightly`（会导致眼珠中央发出金色激光灯泡特效！），必须写为摄影光学事实：`realistic natural dark-brown irises and normal dark pupils with tiny pinpoint daylight catchlights`。
  - **五格角色图显式格位索引**：多面板设定图必须在提示词中指明具体面板格位（如 `center rear panel of <Picture 1>`、`fourth beaming-smile close-up panel of <Picture 1>` vs `far-right tear-glistening closed-lip smile panel of <Picture 1>`）。
  - **对白与纯净同期声母带**：`<d>[Language] ...</d>` 内严禁使用省略号 `...` / `……` 或表情符号，仅用标准 `, . ? !`；全片默认 `non_diegetic_music: N/A` 绑定固定参考音频（`use_ref_video_audio: true`）输出 100% 纯净同期声母带。
- **上云前强制七维防穿帮自审与本地三件套校验**：逐镜对照实图像素自审（① 时钟读数/台灯开关/地面光影条；② 门窗初始开合与物理接触可达性——**已 90° 敞开的门严禁写“敲门”防敲空气穿帮**；③ 正反打大型道具如笔记本电脑存续；④ 左右手入画/撤出屏幕方向与 180° 窗户空间轴线防窗户瞬移到背后；⑤ 道具真实字样/颜色如深蓝字 vs 烫金字与台词语义一致；⑥ 首尾锁帧图瑕疵的手位/构图遮挡；⑦ 四要素 `continuity_note` 接力链），随后依次运行本地校验（完全本地执行，不占 GPU）：
  ```bash
  uv run cineforge validate stories/<story_id>/storyboard.json
  uv run cineforge summary stories/<story_id>/storyboard.json
  uv run cineforge render stories/<story_id>/storyboard.json --dry-run
  ```

### 5. 第五步：人工剧本终审硬门禁（未经用户明确批准严禁启动云端渲染 · 绝对红线）
- 本地 `validate` 与 `--dry-run` 通过**绝不等于获准启动云端渲染**！
- **必须先将防穿帮自审报告与完整终审分镜表（逐镜时长、绑定实图、具体动作、台词/独白与切点衔接说明）清晰呈交用户审阅**，支持用户多轮微调镜头节奏与台词；**只有当用户明确批准“剧本审查通过 / 开始渲染”后**，才允许执行正式渲染命令！在此之前，绝对禁止以“顺手跑完计划”为由擅自申请 Colab GPU 或调用付费视频接口。

### 6. 第六步：非阻塞授权核验、网页实例零等待接管与算力安全红线（极其重要）
- **非阻塞授权检查（严禁触发交互式登录卡死）**：
  - 若包含 `volcengine` 镜头：先运行 `uv run cineforge volc-status`；退出码为 `2` 时立刻提示用户在 `.env` 中填入 `ARK_API_KEY`。
  - 若包含 `colab_h3` 镜头：先运行 `uv run cineforge auth-status`；退出码为 `2` 时**立刻停下并提示用户**在终端运行一次 `uv run cineforge login` 完成浏览器授权。**绝对禁止**在 Agent 中运行交互式 `colab auth`、`colab repl` 或不带 `-- CMD` 的 `colab ssh`。
- **支持网页端连接 GPU + 本地零等待接管渲染**：
  - 支持用户先在 Colab 网页端连接好 GPU 实例（如 `G4` / `H100` / `A100`），再由本地 `uv run cineforge render` 自动识别并零等待接管该活跃实例（`Adopted active Colab runtime`），不重复开新机器。
  - 若用户要求“自动释放且无需持续监控”，采用 `PYTHONUNBUFFERED=1` + `caffeinate -i` + `--auto-stop` + Shell `trap 'uv run cineforge stop --all' EXIT INT TERM` 双重自动释放保护脚本独立后台运行，并立即告知用户实时日志路径（`stories/<story_id>/full_render.log`）。
  - **边跑边审与热机零重载无缝接力重拍**：长片首轮渲染期间可对已落盘的前序 `renders/shot_XX.mp4` 提前抽帧预检，尽早汇总需微调的镜头；在首轮最后一镜结束销毁实例前，经用户授权可通过热机接力脚本按原 `attempt_id` 无损接完在途镜头后，直接在同一台已加载 60GB 模型的热机上 0 秒续跑 `--shots <重拍列表> --auto-stop` 并重切母带，省去二次冷启动拉模型耗时。
- **收尾必查（防算力泄漏铁律）**：凡动用了 `colab_h3` 的任务，正常结束、人为中断或异常失败后，必须运行 `uv run cineforge status`（中断时须同步排查本地是否有残留 `colab new` 子进程）确认云端无残留运行中的 Colab GPU 实例；如发现未关闭会话，立即执行 `uv run cineforge stop --all` 避免浪费计算单元（CU）。

### 7. 第七步：渲染后视觉质检、局部重拍与母带/高能开场切片交付
- `render` 结束后自动生成绑定 `SHA-256` 的单镜抽帧拼图（`stories/<story_id>/review/<shot_id>_contact.png`）、相邻接缝对比图（`review/seam_*.png`）和 `review/review_report.json`（也可单独运行 `uv run cineforge inspect stories/<story_id>/storyboard.json`）。
- 当需要审片质检时，**必须用 `read_file` 目视检查每一张拼图与接缝图**，结合四级“重拍经济学”（`Keep` / `Fix in post` / `Re-roll` 最多 2 次 / `Rewrite` 每次仅改一个变量），仅使用 `--shots shot_XX` 局部重拍问题镜头，不要盲目整片重跑。
- **媒体上下文卫生硬门禁**：涉及**视频动态查看、无损 `.wav` 音频试听，或同批超过 4 张高清原图逐张精查**时，必须遵守 `.agents/rules/media-context-hygiene.md`——先用 `uv run --no-sync python -m cineforge.workflows.media_proxy` 压缩生成关键帧拼图、`≤ 1.5 MB` 预览视频或 `64kbps` 单声道 MP3，再交由 `invoke_subagent` 隔离执行 `read_file` 并只返回纯文本报告，严禁把大视频或无损 `.wav` 直接读入主会话。
- **成片与前置高能冷开场（Cold-Open Hook）交付**：按约定导出尾部带 `0.8s` 音画同步温暖淡出的纯净同期声母带；若剧本设计了片头黄金高能冷开场，直接通过本地 FFmpeg 从已渲染正片高潮片段无损截取（零额外 GPU 消耗），同时交付**独立高能 Hook 切片**与**“高能 Hook 前置 + 短黑场回溯 + 正片”完整母带**，供用户直接发布或拖入《剪映》铺设整曲 BGM。
- **抖音发布配套四件套同步交付铁律（发片前必出，不漏项）**：凡面向抖音平台交付成片时，在交片/发布前必须**同步生成并落盘**以下 4 项发布配套资产（保存在成片同目录的 `publish_package.md` 与对应封面文件，**严禁只给视频不给封面或标题简介**）：
  1. **作品标题**：提炼 1–2 个高点击标题（严格控制在 **20 字以内**，兼容抖音创作者中心与 `douyin_pipeline/publisher.py` 标题栏长度上限）。
  2. **作品简介**：给出可直接粘贴的正文简介 + 3–5 个精准 `#话题标签`，并提醒按平台规范勾选“内容由 AI 生成”标识。
  3. **竖屏封面（`3:4`，推荐 `1080×1440`）**：输出为 `cover_vertical_3x4.png`，主体居中清晰、避开底部字幕/头像遮挡区；优先基于成片高光帧合成或用 Flow 免费 2K（`aspect_ratio: "3:4"`）/ `gemini-media` 生成，产出后必须用 `read_file` 肉眼质检。
  4. **横屏封面（`4:3`，推荐 `1440×1080`；横屏作品可按需出 `16:9`）**：输出为 `cover_horizontal_4x3.png`，保证横版构图主视觉完整无裁切，产出后同样必须用 `read_file` 肉眼质检。

### 8. 第八步：Python 环境与工程约定
- 所有命令统一通过 `uv run ...` 执行（`pyproject.toml` 锁定 Python `>=3.12`），**禁止**使用系统自带的 `/usr/bin/python3`（3.9.6）。

---

### 附：外部 MCP 产出的统一入库规范（Local-First CAS + SQLite Catalog）
- 凡通过外部 MCP（`flow`、`kling-ai-cn_kling-ai`、`gemini-media`、`suno`）生成并确认定稿的图像、视频、音频母带或云端角色/音色 ID，应统一登记入本地只读 CAS 与 SQLite 目录（`data/blobs/` + `data/catalog.db`），沉淀跨引擎 Takes 血缘与成本账本：
  - **定稿素材入库**（角色/场景/道具/关键帧/音乐母带）：`uv run --no-sync cineforge asset-ingest <path> --kind <kind> --provider <flow|kling|gemini_media|suno> [--model <model_id>] [--cost <amount> --cost-unit <unit>]`
  - **生成镜头 Take 入库**（自动创建资产 + `generation_jobs` 记录）：`uv run --no-sync cineforge take-import <path> --project <story_id> --shot <shot_id> --provider <flow|kling|gemini_media> [--model <model_id>] [--remote-id <task_id>] [--cost <amount> --cost-unit <unit>]`
  - **跨平台云端 ID 绑定**（防重复上传并按内容哈希自动失鲜）：`uv run --no-sync cineforge asset-bind <asset_id> --provider <flow|kling|volcengine> --remote-kind <remote_kind> --remote-id <remote_id>`

---

### 附二：抖音无水印音视频与纯净原声提取工具（`douyin_downloader`）
- 当用户粘贴抖音分享口令或短链/直链（兼容单条视频、图文笔记与 `/music/` 音乐原声页）需提取动作参考片、分镜参考或 BGM 时，直接通过单文件工具模块 `src/cineforge/workflows/douyin_downloader.py` 非阻塞调用（免 Cookie，标准输出直接返回结构化 JSON）：
  ```bash
  # 1) 只读探测链接类型、作者、标题、时长与是否有官方未混音 ies-music 纯净流
  uv run --no-sync python -m cineforge.workflows.douyin_downloader "<抖音分享口令或链接>" --inspect-only

  # 2) 下载 1080p 无水印视频（图文则存全套无水印原图）和/或 MP3（-m video | audio | both）
  uv run --no-sync python -m cineforge.workflows.douyin_downloader "<抖音分享口令或链接>" \
    -m both --inbox "<想法名>" --sheet

  # 3) 提取纯净原声 BGM 归档至 library/bgm/ 并校准至 -14 LUFS（或用 -o swaps/<job_id>/inputs 指定目录）
  uv run --no-sync python -m cineforge.workflows.douyin_downloader "<抖音分享口令或链接>" \
    -m audio --to-bgm --pure-bgm --lufs -14 --name "<自定义文件名前缀>"
  ```
- **媒体上下文卫生联动**：下载参考视频后如需在主会话查看画面，统一加 `--sheet` 并只对 JSON 返回的 `contact_sheet_jpg`（`*_sheet.jpg`）调用 `read_file`，严禁主会话直接读取 `.mp4`；需同步登记入本地 CAS 资产库时追加 `--ingest [--project <id>]`。
