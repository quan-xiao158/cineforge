# 《六点钟的微光：咕咕嘎嘎考研记》（`gugugaga_postgrad`）实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 subagent-driven-development 或 executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

- **目标：** 构建并渲染一部五幕 11 镜、`9:16` 竖屏（`768x1344 @ 24fps`）、全程温暖治愈胶片氛围、咕咕嘎嘎随春夏秋冬四季真实换装并亲历“走进考点校门与坐进考场考试”的考研短剧（正片 `72.42s` / `1738` 帧，交付含尾帧 `0.8s` 温暖淡出的无配乐纯净同期声成片母带）。

**架构：** 在 `stories/gugugaga_postgrad/` 下复用实拍清洗人脸垫图与固定暖萌童声参考切片，由用户依据 `asset_generation_prompts.md` 生成 4 套咕咕嘎嘎四季服装设定图、1 套快递员设定图、7 张 `9:16` 温暖场景空镜（含 4 张同机位锁透视四季书房 + 大学考研考点校门口 + 阳光标准化考场教室 + 家门玄关）及 3 张基于真实参考图重绘的道具图；通过 `storyboard.json` 拆分四季独立 `cast` 契约驱动 11 个 MiniMax-H3 `ref2va` 镜头，经本地静态校验与 `--dry-run` 图编译后在 Colab GPU 渲染、完成视觉质检并导出纯净同期声成片。

**技术栈：** Python `>=3.12`（统一通过 `uv run` 调用）、`cineforge` CLI（`h3studio`）、OpenCode `tools.generate_image`（或 `cineforge generate-keyframe`）、ComfyUI MiniMax-H3（`colab_h3`）、FFmpeg / Pillow。

**规格：** `docs/superpowers/specs/2026-12-20-gugugaga-postgrad-design.md`


## 全局约束

- 所有 Python 与 CLI 命令统一通过 `uv run ...` 执行，严禁调用系统 `/usr/bin/python3`。
- 画幅与帧率全程锁定 `aspect: "9:16"`（`768x1344 @ 24fps`），正片共五幕 11 镜，对齐 `17k + 5` 帧网格后总计 `1738` 帧（`72.42s`）。
- 整体视觉锁死**温暖治愈 35mm 胶片影调**（`Kodak Vision 250D / 500T`，暖琥珀台灯光晕、蜜桃浅金晨曦、金黄秋阳、冬日考场金色晨光、金色春夏暖阳），严禁阴冷蓝黑恐怖调。
- 咕咕嘎嘎全程锁定 **3.5 岁约 3.5 头身圆润奶膘小毛寸幼童比例**，书桌椅与考场座椅均包含厚实加高坐垫；严禁串季穿错衣服。
- 全部 11 镜 `non_diegetic_music` 必须设为 `N/A`；`shot_02, 05, 07, 11` 为**闭嘴零口型内心独白**（`lips remain completely closed`），`shot_09` 为同步口型欢呼，均绑定 `assets/audio/gugugaga_voice_warm_ref.mp4`（`use_ref_video_audio: true`）。
- 严禁运行交互式 `colab auth`、`colab repl` 或不带命令的 `colab ssh`；动用 `colab_h3` 后必须运行 `uv run cineforge status` 确认零残留 GPU 实例。
- 工作区当前存在用户其他故事的未提交改动，任何阶段若需 Git 操作严禁使用 `git add -A` 或影响 `stories/gugugaga_postgrad/` 与 `docs/superpowers/` 以外的文件。

## 审查重点（Review Focus）

1. **生图真实格式后缀漂移（`.jpeg` vs `.png`）**：生图工具会按实际编码改写扩展名，若未归一化为真 PNG 文件会导致 `cineforge validate` 找不到 `*.png` 或 MIME 不一致；任务 2、3 必须通过 Pillow 校验格式并统一转存为标准 RGB `.png`。
2. **同机位四季书房透视跳轴**：若夏、秋、冬、春 4 张竖屏书房空镜独立纯文生图，窗户、书桌与台灯方位会漂移，破坏季节匹配剪辑；任务 3 必须先生成盛夏清晨母版图，再以母版图作为参考垫图生成秋、冬、春 3 张同机位变体。
3. **锁字道具图中文错字或笔画粘连**：`"复试结果：拟录取"`、`"录取通知书专递"`、`"硕士研究生录取通知书"` 若存在半个错别字会被视频模型直接放大；任务 3 必须逐张 `read` 目视核验笔画，若生图字体有瑕疵则用 Pillow 叠加标准中文字体精修封版。
4. **串季服装或内心独白误开口**：若某镜 `characters` / `ref_images` 绑错季节角色图，或独白镜漏写闭嘴锁词，会导致穿帮；任务 4 必须用自动化断言脚本逐镜校验季节角色绑定、`<Picture N>` / `<Video N>` 索引及闭嘴约束词。
5. **Colab 凭证缺失阻塞或渲染后 GPU 泄漏**：未登录时跑交互命令会卡死，异常退出未查状态会持续扣费；任务 5 渲染前先跑非阻塞 `auth-status`，渲染收尾强制核验 `cineforge status` 无运行中会话。

---

## 文件结构

- `stories/gugugaga_postgrad/storyboard.json`：9 镜 `9:16` MiniMax-H3 分镜定义（含 5 个 `cast` 契约、5 个 `locations` 契约与 9 条六段式英文 `ref2va` 提示词）。
- `stories/gugugaga_postgrad/screenplay_director_cut.md`：导演精剪分镜剧本与《剪映》三段温暖配乐卡点手册。
- `stories/gugugaga_postgrad/asset_generation_prompts.md`：13 张全新角色/场景/锁字道具资产的中英双语生图提示词归档手册。
- `stories/gugugaga_postgrad/assets/characters/source/gugugaga_ref_01_finger.png` & `gugugaga_ref_02_thinking.png`：自 `gugugaga_beef_noodles` 复制的实拍清洗人脸基准垫图。
- `stories/gugugaga_postgrad/assets/audio/gugugaga_voice_warm_ref.mp4`：自 `gugugaga_outro` 复制的固定暖萌童声参考切片。
- `stories/gugugaga_postgrad/assets/characters/*.png`：5 张全新角色设定板（`gugugaga_summer_tank.png`、`gugugaga_autumn_knit.png`、`gugugaga_winter_puffer.png`、`gugugaga_spring_shirt.png`、`courier.png`）。
- `stories/gugugaga_postgrad/assets/scenes/*_9x16.png`：5 张全新 `9:16` 竖屏温暖场景图（`study_summer_dawn_9x16.png`、`study_autumn_day_9x16.png`、`study_winter_night_9x16.png`、`study_spring_sun_9x16.png`、`home_entrance_warm_9x16.png`）。
- `stories/gugugaga_postgrad/assets/props/*_9x16.png`：3 张全新 `9:16` 锁字核心道具图（`prop_laptop_admitted_9x16.png`、`prop_ems_envelope_9x16.png`、`prop_admission_letter_9x16.png`）。
- `stories/gugugaga_postgrad/renders/shot_01.mp4 .. shot_09.mp4` & `stories/gugugaga_postgrad/review/*`：单镜云端渲染成片与 SHA-256 绑定质检拼图。
- `stories/gugugaga_postgrad/final/gugugaga_postgrad_master_fadeout.mp4`：含 `shot_09` 尾部 `0.8s` 音画同步温暖淡出的 `59.96s` 纯净同期声最终交付母带。

---

### 任务 1：初始化故事目录、归档基准母带并落盘导演剧本与生图手册

**文件：**
- 创建：`stories/gugugaga_postgrad/assets/characters/source/gugugaga_ref_01_finger.png`
- 创建：`stories/gugugaga_postgrad/assets/characters/source/gugugaga_ref_02_thinking.png`
- 创建：`stories/gugugaga_postgrad/assets/audio/gugugaga_voice_warm_ref.mp4`
- 创建：`stories/gugugaga_postgrad/screenplay_director_cut.md`
- 创建：`stories/gugugaga_postgrad/asset_generation_prompts.md`

- [ ] **步骤 1：运行 `cineforge init` 初始化 `gugugaga_postgrad` 目录结构并创建子目录**

运行：
```bash
uv run cineforge init gugugaga_postgrad --title "六点钟的微光：咕咕嘎嘎考研记"
mkdir -p stories/gugugaga_postgrad/assets/characters/source stories/gugugaga_postgrad/assets/props stories/gugugaga_postgrad/assets/audio
```
预期：创建 `stories/gugugaga_postgrad/` 及 `assets/characters/source`、`assets/scenes`、`assets/props`、`assets/audio`、`keyframes`、`renders`、`final`。

- [ ] **步骤 2：复制咕咕嘎嘎实拍清洗人脸垫图与固定暖萌童声切片**

运行：
```bash
cp stories/gugugaga_beef_noodles/assets/characters/source/gugugaga_ref_01_finger.png stories/gugugaga_postgrad/assets/characters/source/
cp stories/gugugaga_beef_noodles/assets/characters/source/gugugaga_ref_02_thinking.png stories/gugugaga_postgrad/assets/characters/source/
cp stories/gugugaga_outro/assets/audio/gugugaga_voice_warm_ref.mp4 stories/gugugaga_postgrad/assets/audio/
```
并使用 `read` 工具实际查看两张 `gugugaga_ref_*.png`，确认无黑边且五官清晰。

- [ ] **步骤 3：编写 `stories/gugugaga_postgrad/screenplay_director_cut.md` 与 `asset_generation_prompts.md`**

按照规格 `docs/superpowers/specs/2026-12-20-gugugaga-postgrad-design.md` 第三至五节：
1. 在 `screenplay_director_cut.md` 完整记录项目参数（`9:16` `768x1344 @ 24fps`、温暖治愈 35mm 胶片光学体系、纯净同期声母带策略）、5 个角色契约、四幕 9 镜分镜详表与《剪映》三段温暖配乐卡点表；
2. 在 `asset_generation_prompts.md` 为全部 13 张新增图像编写包含 35mm 温暖胶片前缀、3.5 头身比例锁、同机位垫图说明与精确中文锁字要求的中英双语生图提示词手册。

- [ ] **步骤 4：验证基准资产完整性与音频流可读**

运行：
```bash
uv run python -c "
from pathlib import Path
import subprocess
base = Path('stories/gugugaga_postgrad')
for rel in [
    'assets/characters/source/gugugaga_ref_01_finger.png',
    'assets/characters/source/gugugaga_ref_02_thinking.png',
    'assets/audio/gugugaga_voice_warm_ref.mp4',
    'screenplay_director_cut.md',
    'asset_generation_prompts.md',
]:
    p = base / rel
    assert p.is_file() and p.stat().st_size > 1000, f'Missing or empty: {p}'
probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', str(base / 'assets/audio/gugugaga_voice_warm_ref.mp4')], capture_output=True, text=True, check=True)
assert probe.stdout.strip(), 'No audio stream in voice reference'
print('TASK1_OK')
"
```
预期：输出 `TASK1_OK`。

---

### 任务 2：生成并目视质检 5 张全新角色设定图（咕咕嘎嘎四季换装 + 快递员）

**文件：**
- 创建：`stories/gugugaga_postgrad/assets/characters/gugugaga_summer_tank.png`
- 创建：`stories/gugugaga_postgrad/assets/characters/gugugaga_autumn_knit.png`
- 创建：`stories/gugugaga_postgrad/assets/characters/gugugaga_winter_puffer.png`
- 创建：`stories/gugugaga_postgrad/assets/characters/gugugaga_spring_shirt.png`
- 创建：`stories/gugugaga_postgrad/assets/characters/courier.png`

- [ ] **步骤 1：以两张实拍清洗原图为参考垫图，并行生成咕咕嘎嘎春夏秋冬 4 套服装三视图及快递员三视图**

通过 Code Mode `execute` 调用 `tools.generate_image`（`aspect: "16:9"`, `resolution: "2K"`，角色三视图采用横向正/侧/背 + 右侧特写排版最利于展现全身三角度与表情，其中咕咕嘎嘎 4 张均传入 `images: ["stories/gugugaga_postgrad/assets/characters/source/gugugaga_ref_01_finger.png", "stories/gugugaga_postgrad/assets/characters/source/gugugaga_ref_02_thinking.png"]`；若环境倾向 CLI 则用 `uv run cineforge generate-keyframe`）：
1. `gugugaga_summer_tank.png`：纯白罗纹棉儿童跨栏小背心（露圆润小藕节胳膊）+ 宽松深蓝棉短裤 + 居家软底小凉拖；
2. `gugugaga_autumn_knit.png`：温暖焦糖驼色粗针织 V 领小毛衣开衫 + 米白圆领长袖内搭 + 暖卡其灯芯绒小长裤 + 白魔术贴童鞋；
3. `gugugaga_winter_puffer.png`：蓬松圆润暖奶黄色（Warm Butter-Yellow）连帽小羽绒服 + 暖米灰高领毛衣领口 + 深藏青厚棉裤 + 保暖童鞋；
4. `gugugaga_spring_shirt.png`：清爽暖杏色棉麻长袖小衬衫（袖口微挽，内搭奶白圆领 T 恤）+ 浅蓝软牛仔长裤 + 白魔术贴童鞋；
5. `courier.png`：25 岁温暖亲切中国年轻男快递员，深绿配米白边速递鸭舌帽 + 邮政绿拼米白 Polo 短袖工装 + 深色长裤。

- [ ] **步骤 2：归一化图像格式为真 `.png`（防 `.jpeg` 后缀漂移）**

等待后台生图全部落盘后，运行归一化脚本将任何 `.jpg/.jpeg/.webp` 同名输出无损转存为标准 RGB `.png` 并清理非 `.png` 副本：
```bash
uv run python -c "
from pathlib import Path
from PIL import Image
cdir = Path('stories/gugugaga_postgrad/assets/characters')
names = ['gugugaga_summer_tank', 'gugugaga_autumn_knit', 'gugugaga_winter_puffer', 'gugugaga_spring_shirt', 'courier']
for name in names:
    matches = [p for p in cdir.glob(f'{name}.*') if p.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp'}]
    assert matches, f'No generated file for {name}'
    src = matches[0]
    dst = cdir / f'{name}.png'
    with Image.open(src) as im:
        im.convert('RGB').save(dst, format='PNG')
    if src != dst:
        src.unlink()
    with Image.open(dst) as check:
        assert check.format == 'PNG' and check.width >= 1024, f'Invalid PNG: {dst} {check.size}'
print('CHAR_PNG_NORMALIZED')
"
```
预期：输出 `CHAR_PNG_NORMALIZED`。

- [ ] **步骤 3：使用 `read` 工具逐张目视质检全部 5 张角色设定图**

逐张读取 5 张 `.png`，严格核验：
1. 咕咕嘎嘎 4 张设定图的面部五官、小毛寸、圆脑门、奶膘圆脸与 **3.5 头身幼童比例**是否高度一致（绝无 8 岁瘦长儿童感）；
2. 夏（跨栏背心）、秋（暖驼开衫）、冬（暖奶黄羽绒服）、春（暖杏小衬衫）服饰准确无串味，背景干净无乱码文字；
3. 若任一张比例偏大或五官漂移，微调提示词重新生成并再次通过步骤 2–3 质检。

---

### 任务 3：生成并目视质检 5 张 `9:16` 温暖场景图与 3 张锁字核心道具图

**文件：**
- 创建：`stories/gugugaga_postgrad/assets/scenes/study_summer_dawn_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/scenes/study_autumn_day_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/scenes/study_winter_night_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/scenes/study_spring_sun_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/scenes/home_entrance_warm_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/props/prop_laptop_admitted_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/props/prop_ems_envelope_9x16.png`
- 创建：`stories/gugugaga_postgrad/assets/props/prop_admission_letter_9x16.png`

- [ ] **步骤 1：先生成 `9:16` 书房母版基准图 `study_summer_dawn_9x16.png` 与玄关/道具图**

使用 `tools.generate_image`（全部锁定 `aspect: "9:16"`, `resolution: "2K"`）：
1. **母版书房 `study_summer_dawn_9x16.png`**（0 人物）：`9:16` 竖屏温暖 35mm 胶片卧室书桌，画面上方高大木框玻璃窗透进盛夏清晨六点温柔的蜜桃浅金微光与翠绿枝叶，中部深胡桃木书桌左侧电子钟显示 `"06:00"`、两摞考研资料书山与笔筒，桌右复古暖琥珀色台灯散发温暖光晕与 `"300"` 倒计时台历，下方木书桌椅绑着厚实暖色碎花加高坐垫；
2. **`home_entrance_warm_9x16.png`**（0 人物）：`9:16` 竖屏温馨中国家庭入户门厅，右侧入户门敞开，金色午后暖阳从楼道斜洒在暖木地板上；
3. **3 张 `9:16` 锁字道具图**：
   - `prop_laptop_admitted_9x16.png`：温暖阳光木桌上的银灰笔记本电脑屏幕近景，屏幕简洁蓝白卡片正中显示清晰端庄大号黑体汉字 **`"复试结果：拟录取"`**（禁止周围出现杂乱小字伪表格）；
   - `prop_ems_envelope_9x16.png`：红金配色硬质特快专递大号封套特写，正面印有清晰端庄金色大字 **`"录取通知书专递"`**；
   - `prop_admission_letter_9x16.png`：正红色丝绒质感硬壳对折通知书封面特写，正中央压印闪耀立体烫金大字 **`"硕士研究生录取通知书"`**。

- [ ] **步骤 2：以母版书房 `study_summer_dawn_9x16.png` 为参考垫图，生成秋、冬、春 3 张同机位 `9:16` 书房图**

待 `study_summer_dawn_9x16.png` 落盘并通过 `read` 确认构图理想后，将其传入 `images: ["stories/gugugaga_postgrad/assets/scenes/study_summer_dawn_9x16.png"]`（`aspect: "9:16"`）并行生成其余三季同透视空镜（0 人物）：
1. `study_autumn_day_9x16.png`：保持完全相同的窗户、书桌、台灯与加高坐垫木椅机位，上方窗外变为灿烂金黄与暖橙色梧桐落叶，温暖金秋斜阳洒满桌面，试卷山增高一截，笔筒攒满大半筒空笔芯，倒计时 `"120"`；
2. `study_winter_night_9x16.png`：完全相同机位，上方窗外轻柔飘雪，室内由桌右暖琥珀色台灯烘托得浓郁温暖（金橘暖光包裹木桌与书山，绝不阴冷），书山与草稿纸堆至最高，笔筒插满整整一筒透明空笔芯，倒计时 `"015"`；
3. `study_spring_sun_9x16.png`：完全相同机位，上方窗外春日新绿盎然，明媚温暖的金色阳光穿过微风轻拂的米白纱帘倾泻在整洁温暖的胡桃木书桌上，空气浮动金色微尘。

- [ ] **步骤 3：归一化全部 10 张 `9:16` 图像（7 张场景 + 3 张真实重绘道具）为真 `.png` 并校验竖屏比例**

运行：
```bash
uv run python -c "
from pathlib import Path
from PIL import Image
targets = [
    ('assets/scenes', 'study_summer_dawn_9x16'),
    ('assets/scenes', 'study_autumn_day_9x16'),
    ('assets/scenes', 'study_winter_night_9x16'),
    ('assets/scenes', 'study_spring_sun_9x16'),
    ('assets/scenes', 'exam_campus_gate_9x16'),
    ('assets/scenes', 'exam_classroom_warm_9x16'),
    ('assets/scenes', 'home_entrance_warm_9x16'),
    ('assets/props', 'prop_laptop_admitted_9x16'),
    ('assets/props', 'prop_ems_envelope_9x16'),
    ('assets/props', 'prop_admission_letter_9x16'),
]
base = Path('stories/gugugaga_postgrad')
for subdir, name in targets:
    d = base / subdir
    matches = [p for p in d.glob(f'{name}.*') if p.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp'}]
    assert matches, f'Missing generated asset: {subdir}/{name}'
    src = matches[0]
    dst = d / f'{name}.png'
    with Image.open(src) as im:
        im.convert('RGB').save(dst, format='PNG')
    if src != dst:
        src.unlink()
    with Image.open(dst) as check:
        ratio = check.height / check.width
        assert check.format == 'PNG' and ratio > 1.5, f'Expected vertical 9:16 PNG for {dst}, got {check.size}'
print('SCENES_AND_PROPS_9X16_OK')
"
```
预期：输出 `SCENES_AND_PROPS_9X16_OK`。

- [ ] **步骤 4：使用 `read` 工具逐张目视核验同机位透视、考场细节、温暖氛围与真实道具字迹（含精修兜底）**

逐张读取全部 10 张 `.png`：
1. 核对 4 张四季书房空镜是否**0 人物、同机位透视严格对齐、全程温暖治愈影调**；
2. 核对新增考点校门口（`"硕士研究生招生考试考点"`、前景留空且中远景带自然入场考生背影）与阳光标准化考场教室（`08:30` 挂钟、前景主角加高坐垫考位留空且周围后排坐满浅景深低头答题考生与监考老师）是否构图合理、无乱码文字；
3. 放大核对 3 张基于真实参考图重绘的道具图（研招网拟录取页面、邮政 EMS 封套、高校硕士研究生录取通知书）版式与汉字是否清晰真实；若有细小文字轻微糊化，用 `assets/props/source/` 中的真实原图做透视嵌合精修后用 `read` 复核确认。

---

### 任务 4：编写五幕 11 镜 `9:16` `storyboard.json` 并通过静态契约校验与 Dry-Run 编译

**文件：**
- 修改：`stories/gugugaga_postgrad/storyboard.json`

- [ ] **步骤 1：编写契约与提示词自检测试脚本（验证四季服饰隔离、考场衔接、闭嘴独白锁与 `17k+5` 时长）**

在编写 `storyboard.json` 前明确验收断言（将在步骤 3 执行）：
- `aspect == "9:16"`，`fps == 24`，`backend == "colab_h3"`，`len(shots) == 11`；
- 5 个 `cast` ID（`gugugaga_summer`, `gugugaga_autumn`, `gugugaga_winter`, `gugugaga_spring`, `courier`）与 7 个 `locations` ID 全部被准确引用且零未使用警告；
- 季节角色映射严格等于：`shot_01,02 -> gugugaga_summer`；`shot_03 -> gugugaga_autumn`；`shot_04,05,06,07 -> gugugaga_winter`；`shot_08,09,11 -> gugugaga_spring`；`shot_10 -> gugugaga_spring + courier`；
- 内心独白镜 `shot_02, 05, 07, 11` 均启用 `use_ref_video_audio: true` 且 `prompt` 同时包含 `<d>[Chinese]` 与 `"lips remain completely closed"`；同步口型镜 `shot_09` 启用 `use_ref_video_audio: true` 且不含闭嘴锁；全部 11 镜结尾均为 `non_diegetic_music:\nN/A`。

- [ ] **步骤 2：编写完整的 `stories/gugugaga_postgrad/storyboard.json`**

严格遵循 `stories/gugugaga_postgrad/screenplay_director_cut.md` 与 `.agents/skills/h3-prompt-writing/references/ref-en.txt` 六段式结构填入 11 镜配置：
- `shot_01`（`duration_sec: 5.0` → `5.17s` / `124f`, `seed: 3001`）：盛夏 `06:00` 暖曦书房，白色跨栏背心咕咕嘎嘎拧亮暖琥珀色台灯；
- `shot_02`（`duration_sec: 5.8` → `5.88s` / `141f`, `seed: 3002`）：`85mm` 特写跨栏背心小藕臂握笔起笔、坚定点头，闭嘴内心独白 `<d>[Chinese] 早上六点啦, 从今天起, 咕咕嘎嘎一定要考上研究生!</d>`；
- `shot_03`（`duration_sec: 6.5` → `6.58s` / `158f`, `seed: 3003`）：同机位金秋暖阳书房，暖驼色针织开衫咕咕嘎嘎麻利翻卷疾书，大半筒空笔芯；
- `shot_04`（`duration_sec: 6.5` → `6.58s` / `158f`, `seed: 3004`）：寒冬飘雪暖灯书房左后方背影，暖奶黄蓬松小羽绒服咕咕嘎嘎放下笔揉捏酸痛右小肩膀两下，轻叹后挺直腰板继续刷题；
- `shot_05`（`duration_sec: 6.5` → `6.58s` / `158f`, `seed: 3005`）：反打 `85mm` 暖灯特写，暖奶黄羽绒服咕咕嘎嘎面对红叉错题放下托腮小手、闭眼温暖深呼吸释然，睁眼稳稳画下对勾，闭嘴内心独白 `<d>[Chinese] 做错题也没关系, 肩膀酸了就揉一揉, 咕咕嘎嘎不怕慢.</d>`；
- `shot_06`（`duration_sec: 5.8` → `5.88s` / `141f`, `seed: 3006`, `guides: [{"image": "assets/scenes/exam_campus_gate_9x16.png", "frame_idx": 0}]`）：以含冬装咕咕嘎嘎与考生人流的 `exam_campus_gate_9x16.png` 钉死第 0 帧起幅，咕咕嘎嘎双手抱着透明考试文具袋仰望校门后，迈着坚定的小短腿跟随高大青年考生人流迎着冬日金色朝阳走进大学考点校门；
- `shot_07`（`duration_sec: 6.5` → `6.58s` / `158f`, `seed: 3007`, `guides: [{"image": "assets/scenes/exam_classroom_warm_9x16.png", "frame_idx": 0}]`）：以含端坐考位冬装咕咕嘎嘎与满座考生的 `exam_classroom_warm_9x16.png` 钉死第 0 帧起幅，`08:30` 开考电铃响起，咕咕嘎嘎深吸一口气，小八字眉沉着专注，小胖手握紧黑笔落在试卷与答题卡上稳稳疾书，闭嘴内心独白 `<d>[Chinese] 终于坐进考场啦, 每一道题, 咕咕嘎嘎都会认真写完!</d>`；
- `shot_08`（`duration_sec: 5.8` → `5.88s` / `141f`, `seed: 3008`）：春日金阳书房过肩近景，暖杏小衬衫咕咕嘎嘎点击鼠标，屏幕（绑定 `prop_laptop_admitted_9x16.png`）清晰跳出真实研招网成绩查询与拟录取界面；
- `shot_09`（`duration_sec: 6.5` → `6.58s` / `158f`, `seed: 3009`）：`85mm` 怼脸慢推，阳光与屏幕微光映亮瞳孔星光，放下捂嘴小胖手同步口型雀跃欢呼 `<d>[Chinese] 拟录取, 咕咕嘎嘎考上研究生啦!</d>`，双拳胸前轻振；
- `shot_10`（`duration_sec: 6.5` → `6.58s` / `158f`, `seed: 3010`）：温暖阳光玄关，三声敲门后拉开房门，快递员（`courier`）微笑弯腰双手递上真实 EMS 录取通知书专递封套（`prop_ems_envelope_9x16.png`）并说 `<d>[Chinese] 你好同学, 你的研究生录取通知书到啦!</d>`，暖杏小衬衫咕咕嘎嘎双手郑重接过；
- `shot_11`（`duration_sec: 10.0` → `10.13s` / `243f`, `seed: 3011`）：金色暖阳白纱帘书房，`0–4.2s` 从桌面已揭封口 EMS 封套中双手缓缓抽出真实烫金《硕士研究生录取通知书》（`prop_admission_letter_9x16.png`），`4.2–10.13s` 慢推近景，小短胳膊把通知书紧抱胸前、眼闪晶莹温暖泪光吸鼻子微笑，闭嘴内心独白 `<d>[Chinese] 原来天黑路远的时候, 每一盏熬过的灯, 真的都会有回响呀.</d>`。

- [ ] **步骤 3：运行 `cineforge validate`、`summary`、`render --dry-run` 及零警告契约断言**

运行：
```bash
uv run cineforge validate stories/gugugaga_postgrad/storyboard.json
uv run cineforge summary stories/gugugaga_postgrad/storyboard.json
uv run cineforge render stories/gugugaga_postgrad/storyboard.json --dry-run
uv run python -c "
from pathlib import Path
from h3studio.models import Storyboard, align_frame_count
sb_path = Path('stories/gugugaga_postgrad/storyboard.json')
sb = Storyboard.model_validate_json(sb_path.read_text())
errs, warns = sb.validate_assets(sb_path.parent)
assert not errs, f'Errors: {errs}'
assert not warns, f'Warnings must be zero: {warns}'
assert sb.resolved_dimensions() == (768, 1344)
total_frames = sum(align_frame_count(s.duration_sec, sb.fps) for s in sb.shots)
assert total_frames == 1738, f'Expected 1738 frames (72.42s), got {total_frames}'
expected_cast = {
    'shot_01': ['gugugaga_summer'],
    'shot_02': ['gugugaga_summer'],
    'shot_03': ['gugugaga_autumn'],
    'shot_04': ['gugugaga_winter'],
    'shot_05': ['gugugaga_winter'],
    'shot_06': ['gugugaga_winter'],
    'shot_07': ['gugugaga_winter'],
    'shot_08': ['gugugaga_spring'],
    'shot_09': ['gugugaga_spring'],
    'shot_10': ['gugugaga_spring', 'courier'],
    'shot_11': ['gugugaga_spring'],
}
for s in sb.shots:
    assert s.characters == expected_cast[s.id], f'{s.id}: {s.characters}'
    assert s.prompt.strip().endswith('non_diegetic_music:\nN/A'), f'{s.id} missing N/A music lock'
    if s.id in {'shot_02', 'shot_05', 'shot_07', 'shot_11'}:
        assert s.use_ref_video_audio and 'lips remain completely closed' in s.prompt.lower(), f'{s.id} VO lock failed'
print('STORYBOARD_CONTRACT_100_OK')
"
```
预期：`validate` 提示通过且 0 错误 0 警告，`--dry-run` 成功编译全部 11 镜 ComfyUI 图，脚本输出 `STORYBOARD_CONTRACT_100_OK`。

---

### 任务 5：Colab MiniMax-H3 云端渲染、视觉质检闭环、尾帧淡出母带导出与算力收尾核查

**文件：**
- 创建：`stories/gugugaga_postgrad/renders/shot_01.mp4 .. shot_11.mp4`
- 创建：`stories/gugugaga_postgrad/review/review_report.json`（及各镜 `*_contact.png`、`seam_*.png`）
- 创建：`stories/gugugaga_postgrad/final/gugugaga_postgrad_final.mp4`
- 创建：`stories/gugugaga_postgrad/final/gugugaga_postgrad_master_fadeout.mp4`

- [ ] **步骤 1：非阻塞检查 Colab OAuth 授权状态**

运行：
```bash
uv run cineforge auth-status
```
预期：退出码为 `0`（已缓存有效凭证）。若返回退出码 `2`，**立即停止**并提示用户在终端手动运行一次 `uv run cineforge login` 完成浏览器授权后再继续，严禁运行交互式登录命令。

- [ ] **步骤 2：执行 Colab GPU MiniMax-H3 11 镜全量渲染（开启 `--auto-stop` 与防休眠）**

运行：
```bash
caffeinate -i uv run cineforge render stories/gugugaga_postgrad/storyboard.json --gpu G4 --auto-stop
```
预期：自动下载/加载 MiniMax-H3 权重，逐镜渲染 `renders/shot_01.mp4 .. shot_11.mp4`，拼接 `final/gugugaga_postgrad_final.mp4`，自动生成 `review/` 抽帧拼图并自动执行 `colab stop`。

- [ ] **步骤 3：目视检查全部 11 张抽帧拼图与 10 张相邻接缝图，执行四级重拍经济学**

使用 `read` 工具逐张查看 `stories/gugugaga_postgrad/review/shot_01_contact.png .. shot_11_contact.png` 及 `seam_shot_01__shot_02.png .. seam_shot_10__shot_11.png`，重点核查：
1. 咕咕嘎嘎每季服装（跨栏背心 → 暖驼开衫 → 暖奶黄羽绒服进考场 → 暖杏小衬衫查分收通知书）与 3.5 头身奶膘萌娃外貌是否稳定；
2. 全片是否保持温暖治愈影调；
3. `shot_06` 考点指示牌、`shot_08` 真实拟录取屏幕与 `shot_11` 真实《硕士研究生录取通知书》字迹是否清晰可辨；
4. `shot_02, 05, 07, 11` 独白时嘴巴是否保持闭合，`shot_09, 10` 说话口型与肢体是否自然无崩手。
若个别镜头抽卡异常，按 `Re-roll`（改 `seed` 最多 2 次）或 `Rewrite`（单变量简化动作）仅用 `caffeinate -i uv run cineforge render stories/gugugaga_postgrad/storyboard.json --shots <shot_id> --auto-stop` 局部重拍并重新 `inspect` 目视复核。

- [ ] **步骤 4：生成带 `0.8s` 尾帧音画同步温暖黑场淡出的最终交付母带并校验规格**

对质检通过的 `final/gugugaga_postgrad_final.mp4` 施加尾部 `0.8s`（自 `71.62s` 起）音画平滑淡出，输出 `final/gugugaga_postgrad_master_fadeout.mp4`：
```bash
uv run python -c "
import json, subprocess
from pathlib import Path
src = Path('stories/gugugaga_postgrad/final/gugugaga_postgrad_final.mp4')
dst = Path('stories/gugugaga_postgrad/final/gugugaga_postgrad_master_fadeout.mp4')
probe = json.loads(subprocess.check_output([
    'ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate',
    '-of', 'json', str(src)
], text=True))
dur = float(probe['format']['duration'])
fade_start = round(max(0.0, dur - 0.8), 3)
subprocess.run([
    'ffmpeg', '-y', '-i', str(src),
    '-vf', f'fade=t=out:st={fade_start}:d=0.8',
    '-af', f'afade=t=out:st={fade_start}:d=0.8',
    '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', str(dst)
], check=True)
out_probe = json.loads(subprocess.check_output([
    'ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height',
    '-of', 'json', str(dst)
], text=True))
v_streams = [s for s in out_probe['streams'] if s['codec_type'] == 'video']
a_streams = [s for s in out_probe['streams'] if s['codec_type'] == 'audio']
assert v_streams[0]['width'] == 768 and v_streams[0]['height'] == 1344, v_streams
assert len(a_streams) == 1 and abs(float(out_probe['format']['duration']) - 72.42) < 0.2, out_probe
print('MASTER_FADEOUT_VERIFIED:', dst, out_probe['format']['duration'])
"
```
预期：输出 `MASTER_FADEOUT_VERIFIED: stories/gugugaga_postgrad/final/gugugaga_postgrad_master_fadeout.mp4 72.41...`。

- [ ] **步骤 5：GPU 算力安全红线收尾核查（强制执行）**

运行：
```bash
uv run cineforge status
```
预期：确认当前**没有任何活跃运行中的 Colab GPU 会话**；若发现任何残留运行实例，立即运行 `uv run cineforge stop --all` 并再次 `uv run cineforge status` 复核归零。
