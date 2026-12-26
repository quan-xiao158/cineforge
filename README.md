# CineForge (影铸)

> 由 Antigravity (`agy`) 自动化导演与执行的双引擎 AI 视频工坊：本地 Blender 3D 预演 + 火山引擎 Seedance/Seedream API + Google Colab GPU MiniMax-H3；同时内置**抖音兴趣卡（个人页作品）工坊（`douyin-cards/`）**分支。

面向 Antigravity (`agy`) 自动化导演与执行的**双引擎**故事生成视频工作台，支持 **Google Colab GPU（MiniMax-H3）** 与 **火山引擎火山方舟 API（Seedance / Seedream 及任意自定义 `ep-` 接入点）**。你只需告诉 `agy` 你的故事想法，并提供人物图、场景图或参考素材，`agy` 会自动完成：
1. 分析素材、规划多镜头分镜（`storyboard.json`）并按所选引擎编写提示词；
2. （可选，需要精确 3D 运镜或空间建模时）自动编写 Python 脚本调用你本地已安装的 **Blender 5.2.1**（`/Applications/Blender.app`）无界面建模、做动画并渲染 24fps 粗模参考视频与深度图视频（`previs/`）；
3. 必要时生成/补齐首尾帧（支持火山方舟即梦 **Seedream** API 或截取上一镜头尾帧续拍）；
4. 按镜头自动路由到 **火山引擎 Seedance API**（零开机等待、支持 1080p 与长镜头）或 **Google Colab Ultra GPU**（`G4`/`A100`/`H100` 跑开源 MiniMax-H3 + 3D 深度 ControlNet），也支持同一个故事里混用两个后端；
5. 下载所有分镜视频到本地并用 `ffmpeg` 拼接为完整成片，**自动生成绑定 SHA-256 的单镜审片拼图与接缝对比图**（`review/`），动用 Colab GPU 时结束后自动释放停机。

---

## 1. 在 Antigravity (`agy`) 中设置工作区

请将以下目录设为 Antigravity 的当前工作区（Active Workspace）：

```text
/Users/quanxingxiao/workspace/cineforge
```

设置好后，`agy` 会自动加载根目录的 `AGENTS.md` 以及 `.agents/skills/` 下的导演、提示词和 Colab 操作技能。

---

## 2. 首次使用：一次性授权登录 Colab（仅需做一次）

为了防止后台 Agent 触发浏览器授权导致卡死，请在**你自己的终端**里执行一次登录命令：

```bash
cd /Users/quanxingxiao/workspace/cineforge
uv run cineforge login
```

浏览器会弹出 Google 账号授权页，请使用开通了 **Google AI Ultra** 会员的个人 `@gmail.com` 账号登录并同意授权。令牌会保存在 macOS 钥匙串（Keychain）中，之后 `agy` 即可全程无界面自动操作。

随时检查当前登录与云端状态：

```bash
uv run cineforge auth-status     # 检查 Colab 登录
uv run cineforge status          # 检查 Colab 运行中的 GPU
uv run cineforge volc-status     # 检查火山方舟 ARK_API_KEY
uv run cineforge models          # 查看所有可用 Seedance / Seedream / Colab 模型
```

### 2.1 配置火山引擎火山方舟额度（可选，想用 Seedance / Seedream 时配置）

复制 `.env.example` 为 `.env`，填入你的火山方舟 API Key：

```bash
cp .env.example .env
# 编辑 .env，填入 ARK_API_KEY=你的方舟APIKey
```

配好后执行 `uv run cineforge volc-status` 验证连通性即可。以后和 `agy` 说「用火山引擎 Seedance 2.5 生成」或「用 Colab GPU 生成」就能自由切换或混用。

---

## 3. 日常怎么向 `agy` 下达拍片需求？

把你的人物图、场景图发给 `agy`（或告诉我本地路径），用自然语言描述故事即可，例如：

> 「我想做一个 15 秒的赛博朋克短片：主角是这只戴护目镜的橘猫，场景是雨夜霓虹天台。第 1 镜它从天台边缘回头看镜头，第 2 镜起跳穿过霓虹灯牌，第 3 镜稳稳落地并说一句中文台词“出发吧”。帮我写分镜并生成视频，先用 turbo 快速出片。」

`agy` 会自动执行：
- `uv run cineforge init <story_id>` 初始化故事目录 `stories/<story_id>/`
- 编写 `stories/<story_id>/storyboard.json`
- `uv run cineforge validate ...` 校验素材、分辨率与 MiniMax-H3 的 `17k+5` 帧数网格
- `uv run cineforge render ...` 自动开 Colab GPU 渲染、下载分段视频、本地拼接成片并停机

---

## 4. 常用手动命令（备查）

```bash
# 查看分镜表与预计帧数/时长
uv run cineforge summary stories/demo_cyber_cat/storyboard.json

# 检查本地 Blender 并生成 3D 粗模参考视频与深度视频（不启动 Colab GPU，不消耗 CU）
uv run cineforge blender-check
uv run cineforge previs stories/demo_cyber_cat/storyboard.json

# 本地空跑校验并生成各后端请求载荷（不启动 Colab GPU，也不消耗火山方舟额度）
uv run cineforge render stories/demo_cyber_cat/storyboard.json --dry-run
uv run cineforge render stories/demo_cyber_cat/storyboard.json --backend volcengine --volc-model seedance-2.5-flash --dry-run

# 使用火山引擎 Seedance API 生成视频（需在 .env 配置 ARK_API_KEY）
uv run cineforge render stories/demo_cyber_cat/storyboard.json --backend volcengine --volc-model seedance-2.5

# 使用 Colab GPU MiniMax-H3 生成视频（默认 --gpu G4 --high-mem --auto-stop）
uv run cineforge render stories/demo_cyber_cat/storyboard.json --backend colab_h3

# 使用 Turbo LoRA 快速出片（4-8 步，速度显著加快）
uv run cineforge render stories/demo_cyber_cat/storyboard.json --turbo

# 单独重跑某几个镜头，跑完重新拼接成片
uv run cineforge render stories/demo_cyber_cat/storyboard.json --shots shot_02,shot_03

# 渲染后视觉质检：生成单镜抽帧拼图、相邻接缝对比图与异常标记（review/）
uv run cineforge inspect stories/demo_cyber_cat/storyboard.json
uv run cineforge inspect stories/demo_cyber_cat/storyboard.json --strict

# 紧急检查或强制关闭所有云端 Colab 会话，停止计费
uv run cineforge status
uv run cineforge stop --all
```

### 4.1 扩展工坊命令速查（音频换声 / 质检 / 后期 / 审片台 / 分发）

```bash
# 音频工坊（所有离线模型统一存放在项目 models/ 下）
uv run --no-sync cineforge voice-list                                   # 查看本地音频模型与音色库
uv run --no-sync cineforge voice-register gugugaga --audio ref.wav --name 咕咕嘎嘎 --emotion warm --ref-text "早上六点啦"
uv run --no-sync cineforge voice-clone --voice gugugaga --emotion warm --text "今天也要加油呀" --out line.wav
uv run --no-sync cineforge dub --video shot_05.mp4 --out shot_05_dub.mp4 --voice gugugaga --text "换一句话说" --keep-bg
uv run --no-sync cineforge inspect-speakers input.mp4 --out-dir insp/   # 分轨 + 多人说话人聚类试听
uv run --no-sync cineforge voice-swap --video input.mp4 --target-voice target.wav --out out.mp4 --speaker speaker_1
uv run --no-sync cineforge subtitle stories/<id>/storyboard.json -o out.srt --out-json cues.json
uv run --no-sync cineforge sync-audio-durations stories/<id>/storyboard.json --write

# 静态防穿帮 lint、Takes 版本池与跨故事 IP 库
uv run --no-sync cineforge lint stories/<id>/storyboard.json
uv run --no-sync cineforge takes stories/<id>/storyboard.json --compare
uv run --no-sync cineforge pick stories/<id>/storyboard.json shot_01 take_001 --stitch
uv run --no-sync cineforge library-list
uv run --no-sync cineforge ingest raw_imgs/ --story <id> --category characters

# 声明式后期剪辑、费用预估与热机接力
uv run --no-sync cineforge post-init stories/<id>/storyboard.json
uv run --no-sync cineforge post stories/<id>/edit_plan.json
uv run --no-sync cineforge estimate stories/<id>/storyboard.json --gpu G4
uv run --no-sync cineforge relay stories/<id>/storyboard.json --shots shot_01 --dry-run

# 本地 Web 审片台与抖音视频发布入队
uv run --no-sync cineforge ui stories/<id>/storyboard.json
uv run --no-sync cineforge queue-douyin stories/<id>/storyboard.json --title "咕咕嘎嘎考研记" --tag 咕咕嘎嘎
```

### 4.2 独立视频人物替换工作流（Wan2.2-Animate-14B on Colab G4 / A100 / H100）

支持直接输入一条参考视频和一张目标人物图，在 Colab GPU 上全自动完成 DWPose 骨骼/表情提取、SAM2 主体分割、Relighting LoRA 环境光影融合、长视频原生滑窗续拍与原音轨无损回贴：

```bash
# 本地校验并预览分块/分辨率/ComfyUI 节点图（不占用 GPU）
uv run --no-sync cineforge char-swap --video ref.mp4 --character hero.png --mode replace --gpu G4 --dry-run

# 模式 A：只换人物，100% 保留原视频背景 + 自动重打光 + 跑完自动停机
uv run --no-sync cineforge char-swap --video ref.mp4 --character hero.png --mode replace --gpu A100 --turbo --auto-stop

# 模式 B：动作迁移（换人 + 换新背景，character 图可直接带新背景）
uv run --no-sync cineforge char-swap --video ref.mp4 --character hero_new_bg.png --mode move --gpu H100 --turbo --auto-stop

# 一站式换人 + 换声（在同台 Colab GPU 上顺手跑 Demucs 分离原 BGM + Seed-VC 音色转换，零本机配置）
uv run --no-sync cineforge char-swap --video ref.mp4 --character hero.png --voice-ref hero_voice.wav --mode replace --gpu G4 --turbo --auto-stop

# 多人视频可显式指定主体坐标（归一化 0..1）或先初始化 swap_job.json 微调参数
uv run --no-sync cineforge char-swap-init --video ref.mp4 --character hero.png --target-point 0.5,0.45 --job-id viral_01
uv run --no-sync cineforge char-swap --job swaps/viral_01/swap_job.json --gpu G4 --auto-stop
```

### 4.3 抖音兴趣卡 / 个人页作品工坊（`douyin-cards/`）

独立管理抖音兴趣卡与个人页作品（含兴趣卡与兴趣卡落地页），通过全局 `interest-card-cli` 完成同步、校验、封面制作与发布，详见 [douyin-cards/README.md](douyin-cards/README.md)。

当前已纳入的作品工程：
- `douyin-cards/midnight-bbq-stall/`：深夜滋滋烤串摊
- `douyin-cards/polar-fishing-tycoon/`：极地冰河渔场大亨

*(提示：若 `.venv` 中同时装有 `douyin_pipeline` 所需的 `playwright`，建议统一使用 `uv run --no-sync ...` 运行命令以免重新同步环境时移出未写入主依赖的包。)*

---

## 5. 目录结构说明

- `src/h3studio/`：核心调度 CLI（数据模型、ComfyUI API 图构建、`ffmpeg` 抽帧与拼接、`colab` 桥接与远端引导脚本）
- `stories/<story_id>/`：每个故事的独立工作目录
  - `assets/`：用户提供的原始人物、场景、3D 模型与音频素材
  - `blender/`：由 `agy` 生成的本地无界面 Blender 建模与运镜脚本（`.py` / `.blend`）
  - `previs/`：Blender 渲染出的本地参考视频（`*_shaded.mp4`、`*_depth.mp4` 与三帧预览图 `*_contact.png`）
  - `keyframes/`：生成或截取的首尾帧 PNG
  - `storyboard.json`：多镜头分镜脚本（支持顶层 `cast` 角色契约与 `locations` 空间锁）
  - `renders/`：云端下载回来的单镜 `.mp4`
  - `review/`：绑定 `SHA-256` 的单镜审片拼图（`*_contact.png`）、接缝对比图（`seam_*.png`）与 `review_report.json`
  - `final/`：`ffmpeg` 拼接后的完整成片与 `render_manifest.json`
- `douyin-cards/`：抖音兴趣卡（个人页作品）工坊，包含各独立作品工程（兴趣卡、兴趣卡落地页、配置与 `DESIGN.md`）
- `.agents/skills/`：`agy` 专用的故事导演、MiniMax-H3 提示词规范与 Colab CLI 技能

---

## 6. CineForge Web Studio（纯 Python 极简 3 页看板 + 单容器 Docker 部署）

Web Studio 采用**纯 Python 实现**（零 Node.js / 零前端构建），提供暗色极简 3 页看板：
- **运行监控**：实时查看 Colab GPU 活跃会话（防漏关烧 CU）、火山方舟/Blender 就绪状态、SSE 渲染进度与折叠式实时日志；
- **项目资产**：浏览并筛选当前项目或全部工作区（`stories/`、`library/`、`swaps/`）的素材，支持一键复制路径给 Agent；
- **项目看片**：直接播放成片与分镜视频（支持 HTTP Range 拖拽），并可在多 Take 时快速切换。

### 6.1 本地一键启动（零构建）

```bash
uv run --no-sync cineforge ui
```

默认自动扫描 `./stories`（及工作区下 `library/`、`swaps/`）并打开 `http://127.0.0.1:8765`；也可通过 `--stories-dir <目录>` 或直接传入单个 `stories/<id>/storyboard.json` 启动。

### 6.2 接入阿里云 PostgreSQL（可选）

在项目根目录 `.env` 中配置外部阿里云 PostgreSQL 连接串：

```bash
DATABASE_URL=postgresql://user:pass@<aliyun-ip>:5432/cineforge?sslmode=prefer
```

后端启动后会自动建表（`stories`、`render_runs`、`render_shot_states`、`render_events`、`review_decisions`），将渲染进度、历史任务与审片决策双写同步至数据库；未配置 `DATABASE_URL` 或数据库暂不可达时，自动降级为纯本地文件模式。

### 6.3 Docker Compose 单容器部署

```bash
docker compose up --build -d
```

- **Web Studio 访问地址**：`http://127.0.0.1:8765`（可通过环境变量 `STUDIO_PORT` 自定义宿主机端口）
- **数据共享**：容器自动挂载 `./stories:/app/stories`、`./library:/app/library`、`./swaps:/app/swaps` 并读取 `.env` 中的 `DATABASE_URL` / `ARK_API_KEY`；宿主机上的本地 Blender 预演与 Colab GPU 渲染命令可继续照常运行，与容器内看板实时共享素材文件与进度状态。
