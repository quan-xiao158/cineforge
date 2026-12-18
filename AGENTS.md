# CineForge（影铸）— Antigravity (`agy`) 操作守则

本项目专供 Antigravity (`agy`) 自动化执行“故事创意 + 素材 → 本地 Blender 3D 预演（可选） → 多镜头分镜 → 双引擎云端生成视频（火山方舟 Seedance/Seedream API 或 Google Colab GPU MiniMax-H3） → 本地拼接成片”。

## 核心工作流（收到用户的故事与素材后必须严格遵守）

1. **初始化与素材盘点**：
   - 使用 `uv run cineforge init <story_id> --title "<故事标题>"` 创建 `stories/<story_id>/`。
   - 将用户提供的人物图、场景图、参考图整理进 `stories/<story_id>/assets/` 或 `stories/<story_id>/keyframes/`。
   - **必须使用 `read_file` 实际查看每一张用户提供的图片**，提取准确的外貌、服装、配色、光线与场景特征，严禁凭空猜测图片内容。
   - 在 `storyboard.json` 顶层先固化 `cast`（角色身份/服装/参考图/必含锚点词契约）与 `locations`（空间布局/光影锁/参考图契约），再逐镜引用 `characters`、`location` 与 `continuity_note`。

2. **阅读项目内导演、3D 预演、火山方舟与提示词技能**：
   - 在编写分镜前，先阅读 `.agents/skills/h3-story-director/SKILL.md`；若使用 `colab_h3` 后端，阅读 `.agents/skills/h3-prompt-writing/SKILL.md`；若使用 `volcengine`（Seedance / Seedream）后端，阅读 `.agents/skills/volcengine-ark-video/SKILL.md`。
   - 如果故事需要精确的 3D 运镜、空间走位或 3D 建模参考：先阅读 `.agents/skills/blender-previs-builder/SKILL.md`，用 `import h3previs as hp` 在 `stories/<story_id>/blender/` 编写无界面 Blender 5.2.1 场景脚本，运行 `uv run cineforge previs stories/<story_id>/storyboard.json` 生成本地 `previs/<shot_id>_shaded.mp4`、`previs/<shot_id>_depth.mp4` 和 `previs/<shot_id>_contact.png`，并用 `read_file` 目视确认三帧拼接图无误后再上云。
   - 如果需要专门的 2D 首帧/尾帧而用户未提供：可使用内置 `image-generator` 子智能体或 `uv run cineforge generate-keyframe --provider auto`（已配 `ARK_API_KEY` 时自动用即梦 Seedream）生成关键帧保存到 `stories/<story_id>/keyframes/`，或使用 `chain_from_previous: true` 让下一镜头自动衔接上一镜头的最后一帧，或采用 `ref2va` 多图参考模式。

3. **编写分镜并做本地静态校验**：
   - 将分镜写入 `stories/<story_id>/storyboard.json`。
   - 必须依次运行：
     ```bash
     uv run cineforge validate stories/<story_id>/storyboard.json
     uv run cineforge summary stories/<story_id>/storyboard.json
     ```
   - 建议先跑一次 `uv run cineforge render stories/<story_id>/storyboard.json --dry-run` 确认 ComfyUI 图与对齐头生成无误（该操作完全本地执行，不占用 Colab GPU）。

4. **非阻塞检查后端授权（严禁直接触发交互式登录卡死）**：
   - 若本次分镜包含 `volcengine` 镜头：先运行 `uv run cineforge volc-status`；若返回退出码 `2`，立刻提示用户在 `.env` 中填入 `ARK_API_KEY`。
   - 若本次分镜包含 `colab_h3` 镜头：先运行 `uv run cineforge auth-status`；若返回退出码 `2`（未找到本地缓存的 OAuth 凭证），**立刻停下并提示用户**在本地终端运行一次 `uv run cineforge login` 完成浏览器授权，完成后再继续。
   - **绝对禁止**在 Agent 中运行交互式 `colab auth`、`colab repl` 或不带 `-- CMD` 的 `colab ssh`。

5. **云端渲染与 GPU 算力安全红线（极其重要）**：
   - 使用 `uv run cineforge render stories/<story_id>/storyboard.json` 执行渲染（自动按镜头路由到 `volcengine` API 或 `colab_h3` GPU；支持 `--backend` / `--volc-model` / `--volc-resolution` / `--turbo`）。
   - 当全部镜头都走 `volcengine` 时不会申请 Colab GPU；当包含 `colab_h3` 镜头时，命令会在结束或异常退出时自动执行 `colab stop` 释放云端 GPU。
   - **收尾必查**：凡是动用了 `colab_h3` 的任务，结束或中途失败后必须运行 `uv run cineforge status` 确认无残留运行中的 Colab GPU 实例；如发现有未关闭的会话，立即执行 `uv run cineforge stop --all` 避免浪费用户的计算单元（CU）。

6. **渲染后视觉质检与局部重拍闭环**：
   - `render` 结束后会自动生成绑定 `SHA-256` 的单镜抽帧拼图（`stories/<story_id>/review/<shot_id>_contact.png`）、相邻接缝对比图（`review/seam_*.png`）和 `review/review_report.json`（也可单独运行 `uv run cineforge inspect stories/<story_id>/storyboard.json`）。
   - **必须用 `read_file` 目视检查每一张拼图与接缝图**，结合“重拍经济学”（`Keep` / `Fix in post` / `Re-roll` 最多 2 次 / `Rewrite` 每次仅改一个变量），仅使用 `--shots shot_XX` 局部重拍问题镜头，不要盲目整片重跑。

7. **Python 环境约定**：
   - 所有命令统一通过 `uv run ...` 执行（`pyproject.toml` 锁定 Python `>=3.12`），**禁止**使用系统自带的 `/usr/bin/python3`（3.9.6）。
