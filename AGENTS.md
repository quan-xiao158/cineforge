# CineForge（影铸）— Antigravity (`agy`) 操作守则

本项目专供 Antigravity (`agy`) 自动化执行“故事创意 + 素材 → 本地 Blender 3D 预演（可选） → 多镜头分镜 → 双引擎云端生成视频（火山方舟 Seedance/Seedream API 或 Google Colab GPU MiniMax-H3） → 本地拼接成片”。

## 核心工作流（收到用户的故事与素材后必须严格遵守）

1. **初始化与素材盘点**：
   - 使用 `uv run cineforge init <story_id> --title "<故事标题>"` 创建 `stories/<story_id>/`。
   - 将用户提供的人物图、场景图、参考图整理进 `stories/<story_id>/assets/` 或 `stories/<story_id>/keyframes/`。
   - **必须使用 `read_file` 实际查看每一张用户提供的图片**，提取准确的外貌、服装、配色、光线与场景特征，严禁凭空猜测图片内容。
   - 在 `storyboard.json` 顶层先固化 `cast`（角色身份/服装/参考图/必含锚点词契约）与 `locations`（空间布局/光影锁/参考图契约），再逐镜引用 `characters`、`location` 与 `continuity_note`。

2. **阅读项目内剧本方法论、导演、3D 预演、火山方舟与提示词技能**：
   - 在构思剧本、编写生图手册与组装分镜前，**必须先阅读 `.agents/skills/h3-screenplay-methodology/SKILL.md` 与 `.agents/skills/h3-story-director/SKILL.md`**；若使用 `colab_h3` 后端，阅读 `.agents/skills/h3-prompt-writing/SKILL.md`；若使用 `volcengine`（Seedance / Seedream）后端，阅读 `.agents/skills/volcengine-ark-video/SKILL.md`。
   - **生图手册先行与真实道具垫图默认规则**：当需要新增角色/场景/道具图时，默认先参照既定模板编写 `stories/<story_id>/asset_generation_prompts.md`（多季/多套角色三视图统一用 `16:9` 横版五格接力垫图锁脸锁头身比，并按季节/服装拆分为独立 `cast` ID 防串服；同空间多时段空镜用“母版基准图”图生图锁死机位透视；多机位室内保持无人，单镜群像大场面采用“含主角首帧锚点 `frame_idx: 0`”防身高比例被成人带偏；涉及真实查分网页、EMS 快递封套、录取通知书等高敏文字道具一律采用真实参考图 1:1 质感重绘 + `guides` 锁帧）。
   - 如果故事需要精确的 3D 运镜、空间走位或 3D 建模参考：先阅读 `.agents/skills/blender-previs-builder/SKILL.md`，用 `import h3previs as hp` 在 `stories/<story_id>/blender/` 编写无界面 Blender 5.2.1 场景脚本，运行 `uv run cineforge previs stories/<story_id>/storyboard.json` 生成本地 `previs/<shot_id>_shaded.mp4`、`previs/<shot_id>_depth.mp4` 和 `previs/<shot_id>_contact.png`，并用 `read_file` 目视确认三帧拼接图无误后再上云。
   - 如果需要专门的 2D 首帧/尾帧而用户未提供：可使用内置 `image-generator` 子智能体或 `uv run cineforge generate-keyframe --provider auto`（已配 `ARK_API_KEY` 时自动用即梦 Seedream）生成关键帧保存到 `stories/<story_id>/keyframes/`，或使用 `chain_from_previous: true` 让下一镜头自动衔接上一镜头的最后一帧，或采用 `ref2va` 多图参考模式。

3. **编写分镜、连续动作与衔接规范、七维防穿帮强制自审与本地静态校验**：
   - **分镜切分与片段衔接铁律（连续动作不拆分 · 镜头转换才分镜 · 动接动/态接态咬合）**：
     - **连续动作禁拆**：同一机位、同一景别下连续一气呵成的动作（在 MiniMax-H3 `4–15s` 单镜时长甜区内，或仅需平滑推拉摇移即可完成的连续表演）**必须合并在同一个视频镜头内一次生成**，严禁人为劈成两段独立视频生成导致接缝跳帧！
     - **有镜头转换才分两个视频**：仅在发生**明确的机位角度切换（如全景切正反打特写）、景别跳切（如桌面微距切人物怼脸）、或时空/场景转换**时，才拆分为独立视频片段生成。
     - **相邻片段无缝咬合（Match-on-Action / Pose-Match）**：凡是同一时空内因机位/景别转换拆开的两个相邻镜头，上一镜的**落幅姿态/手部位置/运动方向**必须与下一镜的**起幅状态**严丝合缝（如桌面特写尾帧双手捧起通知书向上抬 → 人物近景起幅顺势将通知书贴抱入怀，严禁“上一帧物品平放桌面无人碰、下一帧突然瞬移到怀里”的断层跳切；同一空间需跨镜零跳帧续接时优先评估 `chain_from_previous: true` 或 `guides` 首尾帧锚点）。
   - 遵循 MiniMax-H3 `BasicGuider (cfg=1)` 官方规范：**严禁在提示词中堆砌负面禁用词清单**（如 `never look at camera / without crumpling / no messy crying`，负面词在无负向分支的 `cfg=1` 下会反向污染正向编码，必须全部改写为正向物理状态描述；仅保留画外音官方固定触发句 `while his/her lips remain completely closed.`）；多格角色三视图必须在提示词中显式指明对应格位（如 `center back-view panel of <Picture 1>`）；`<d>` 标签内对白严禁使用省略号 `...` / `……` 或表情符号，仅用标准 `, . ? !`；全片默认 `non_diegetic_music: N/A` 输出 100% 纯净同期声母带；若需片头黄金高能冷开场（Cold-Open Hook），默认直接从渲染好的正片高潮片段无损截取前置并单独导出一份切片，不重复渲染浪费算力。
   - **上云前强制七维防穿帮对账自审**：将分镜写入 `stories/<story_id>/storyboard.json` 前后，**必须逐镜对照用户实图的真实像素**完成七维自审（① 实图时钟数字/台灯开关/地面日照光条是否与剧本时段冲突；② 实图门窗初始开合状态是否与“开门/推窗”动作冲突；③ 正反打切换时桌面大型道具如笔记本电脑是否丢失；④ 画面左右侧与人物左右手入画/撤出方向是否一致；⑤ 真实道具文字如分数/通知书材质与台词语义是否 100% 一致；⑥ 首尾锚点帧手指数量与公章文字瑕疵排查及遮挡调度；⑦ 相邻镜头视线与轴线接力链闭环），并向用户如实汇报所有自审发现与修正措施。
   - 必须依次运行：
     ```bash
     uv run cineforge validate stories/<story_id>/storyboard.json
     uv run cineforge summary stories/<story_id>/storyboard.json
     uv run cineforge render stories/<story_id>/storyboard.json --dry-run
     ```
     确认零错误、零警告且 ComfyUI 图与对齐头本地预编译无误。

3.5. **人工剧本终审硬门禁（未经用户明确批准严禁启动云端渲染 · 绝对红线）**：
   - 本地 `validate` 与 `--dry-run` 通过**绝不等于获准上云渲染**！
   - **必须先将经过防穿帮自审后的完整分镜剧本（逐镜画面调度、绑定实图、台词/独白、时长及防穿帮自审报告）清晰呈交用户审阅**，只有当用户明确回复“剧本审查通过 / 开始渲染”后，才允许执行正式的 `uv run cineforge render`！在获得该明确指令前，绝对禁止以“一气呵成执行计划”为由擅自启动 Colab GPU 或消耗云端算力。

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
