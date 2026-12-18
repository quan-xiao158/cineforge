# CineForge (影铸)

> 由 Antigravity (`agy`) 自动化导演与执行的双引擎 AI 视频工坊：本地 Blender 3D 预演 + 火山引擎 Seedance/Seedream API + Google Colab GPU MiniMax-H3。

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
- `.agents/skills/`：`agy` 专用的故事导演、MiniMax-H3 提示词规范与 Colab CLI 技能
