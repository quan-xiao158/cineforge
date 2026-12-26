# 咕咕嘎嘎播客脱口秀 · 首批 5 条抖音口播文案与生产手册

> 本手册配套 **播客/脱口秀微演播室首帧图** + **本地离线 `Qwen3-TTS-12Hz-1.7B-Base-8bit`（已注册 `gugugaga` 3 情绪槽位）** + **无缝循环母版脚本 `make_loop_base.py`**，全程零 Colab 算力占用。

---

## 一、演播室首帧图与商业 API I2V 提示词

### 已就绪首帧图
- **`9:16` 竖屏穿搭 1（米白毛衣 + 深蓝领）**：`swaps/assets/gugugaga_podcast_firstframe_9x16.png`
- **`16:9` 横屏穿搭 1（米白毛衣 + 深蓝领）**：`swaps/assets/gugugaga_podcast_firstframe_16x9.png`
- **`9:16` 竖屏穿搭 2（炭灰连帽卫衣 + 白 T）**：`swaps/assets/gugugaga_podcast_outfit02_hoodie_9x16.png`

### 喂即梦 / Seedance / 可灵 I2V（5 秒无声母版）推荐提示词
> **中文**：固定三脚架机位完全静止，画面中的小男孩正对镜头自然安静地坐着，保持眼神专注看着镜头，自然眨眼两次，有轻微真实的呼吸起伏，头部极轻微地微倾或轻点一下，嘴唇全程保持自然放松微闭不张嘴说话，双手不抬起遮挡脸部和麦克风，背景灯光和构图全程保持稳定不变，35mm 电影实拍质感。
>
> **English**：Completely locked-off static tripod camera with zero camera movement. The toddler boy sits calmly facing the camera at eye level, maintaining steady eye contact, blinking naturally twice, subtle realistic breathing, a very gentle tiny head tilt and micro nod, keeping his lips softly and completely closed the entire time, hands staying low below frame away from his face and microphone, stable studio lighting and background bokeh throughout, candid 35mm cinema footage.

---

## 二、首批 5 条爆款脱口秀文案（20–30 秒，短句气口优化）

### EP01 · 打工人周一综合征吐槽
- **推荐情绪槽位**：`whine`（委屈吐槽奶音反差最强）
- **黄金前 3 秒钩子**：大人真的好奇怪，周末比上班还累。
- **完整口播文案**：
  > 大人真的好奇怪，周末比上班还累。周五晚上信誓旦旦说，明天我要早起健身看书。结果周六中午十二点，才睁开一只眼。周天晚上躺床上刷手机，突然一拍大腿，完了，明天又要周一了。其实你们讨厌的不是周一，你们是讨厌那个，昨天啥也没干的自己。对吧？

```bash
uv run cineforge voice-clone --voice gugugaga --emotion whine \
  --text "大人真的好奇怪，周末比上班还累。周五晚上信誓旦旦说，明天我要早起健身看书。结果周六中午十二点，才睁开一只眼。周天晚上躺床上刷手机，突然一拍大腿，完了，明天又要周一了。其实你们讨厌的不是周一，你们是讨厌那个，昨天啥也没干的自己。对吧？" \
  --out swaps/podcast_studio/audio/ep01_monday.wav
```

---

### EP02 · 成年人买东西“为了凑满减”
- **推荐情绪槽位**：`talk`（自然聊天科普口吻）
- **黄金前 3 秒钩子**：我算了一笔账，大人才是真的不会算账。
- **完整口播文案**：
  > 我算了一笔账，大人才是真的不会算账。本来只想买一包十块钱的纸巾。看到满两百减三十，眼睛一下子就亮了。为了省这三十块，硬生生又凑了一百九十块用不着的东西。付款那一刻还挺骄傲，觉得自己赚到了。听我一句劝，不买立省百分百，这数学比我幼儿园还难教吗？

```bash
uv run cineforge voice-clone --voice gugugaga --emotion talk \
  --text "我算了一笔账，大人才是真的不会算账。本来只想买一包十块钱的纸巾。看到满两百减三十，眼睛一下子就亮了。为了省这三十块，硬生生又凑了一百九十块用不着的东西。付款那一刻还挺骄傲，觉得自己赚到了。听我一句劝，不买立省百分百，这数学比我幼儿园还难教吗？" \
  --out swaps/podcast_studio/audio/ep02_discount.wav
```

---

### EP03 · 为什么大人总说“早点睡”却熬到两点
- **推荐情绪槽位**：`default`（一本正经小大人暖萌音）
- **黄金前 3 秒钩子**：爸爸妈妈每天九点就催我睡觉，结果他们自己熬到两点。
- **完整口播文案**：
  > 爸爸妈妈每天九点就催我睡觉，结果他们自己熬到两点。白天困得像刚出土的文物，一到晚上十一点，精神得像换了颗电池。嘴里说着，我就再刷最后五分钟。结果一抬头，窗外天都快亮了。原来大人不睡觉，是在报复白天的时间不属于自己。那行吧，今晚我准你们多玩十分钟。

```bash
uv run cineforge voice-clone --voice gugugaga --emotion default \
  --text "爸爸妈妈每天九点就催我睡觉，结果他们自己熬到两点。白天困得像刚出土的文物，一到晚上十一点，精神得像换了颗电池。嘴里说着，我就再刷最后五分钟。结果一抬头，窗外天都快亮了。原来大人不睡觉，是在报复白天的时间不属于自己。那行吧，今晚我准你们多玩十分钟。" \
  --out swaps/podcast_studio/audio/ep03_stayup.wav
```

---

### EP04 · 父母催婚 / 相亲现场神点评
- **推荐情绪槽位**：`talk`（老练主持人拆台感）
- **黄金前 3 秒钩子**：别催啦，你们以为找对象是菜市场挑土豆吗？
- **完整口播文案**：
  > 别催啦，你们以为找对象是菜市场挑土豆吗？二十岁的时候不让早恋，怕影响学习。二十五岁刚毕业，突然问怎么还没带对象回家。你们这进度条拉得也太快了吧。见面第一句话问工资，第二句问买房没，这哪是相亲，这分明是现场背调。爱情要慢慢来，先吃口饭，别把人吓跑了。

```bash
uv run cineforge voice-clone --voice gugugaga --emotion talk \
  --text "别催啦，你们以为找对象是菜市场挑土豆吗？二十岁的时候不让早恋，怕影响学习。二十五岁刚毕业，突然问怎么还没带对象回家。你们这进度条拉得也太快了吧。见面第一句话问工资，第二句问买房没，这哪是相亲，这分明是现场背调。爱情要慢慢来，先吃口饭，别把人吓跑了。" \
  --out swaps/podcast_studio/audio/ep04_dating.wav
```

---

### EP05 · 减肥永远从明天开始
- **推荐情绪槽位**：`whine`（带点自嘲的委屈吐槽）
- **黄金前 3 秒钩子**：大人嘴里最不可信的一句话，就是“我今晚不吃晚饭了”。
- **完整口播文案**：
  > 大人嘴里最不可信的一句话，就是我今晚不吃晚饭了。下午六点，喝口水都觉得自己在掉秤。晚上九点半，鼻子突然比警犬还灵。烧烤味一飘过来，意志力直接宣布投降。边吃边安慰自己，今天太累了，吃饱了才有力气明天减肥。算了吧，我喝奶都比你们自律。

```bash
uv run cineforge voice-clone --voice gugugaga --emotion whine \
  --text "大人嘴里最不可信的一句话，就是我今晚不吃晚饭了。下午六点，喝口水都觉得自己在掉秤。晚上九点半，鼻子突然比警犬还灵。烧烤味一飘过来，意志力直接宣布投降。边吃边安慰自己，今天太累了，吃饱了才有力气明天减肥。算了吧，我喝奶都比你们自律。" \
  --out swaps/podcast_studio/audio/ep05_diet.wav
```

---

## 三、拿到商业 API 5 秒母版后的本地一键无缝扩长命令

```bash
# 按生成的配音时长自动匹配无缝循环无声底片（25fps，适配 MuseTalk 默认帧率）
uv run python swaps/podcast_studio/make_loop_base.py \
  --input swaps/podcast_studio/base/podcast_9x16_5s.mp4 \
  --audio swaps/podcast_studio/audio/ep01_monday.wav \
  --output swaps/podcast_studio/loops/ep01_loop_base.mp4 \
  --mode pingpong

# 也可以切换 crossfade 柔化叠化模式
uv run python swaps/podcast_studio/make_loop_base.py \
  --input swaps/podcast_studio/base/podcast_9x16_5s.mp4 \
  --audio swaps/podcast_studio/audio/ep01_monday.wav \
  --output swaps/podcast_studio/loops/ep01_loop_crossfade.mp4 \
  --mode crossfade
```

---

## 四、M4 MacBook Air 本地对口型（MuseTalk / LatentSync）环境说明

1. **当前 `.venv` 状态**：本项目主 `.venv` 为保持轻量并适配 Apple Silicon **MLX** 推理（本地离线 `Qwen3-TTS-12Hz-1.7B-Base-8bit` 已 `READY`），**未安装 `torch`**。
2. **本地对口型两条推荐路径**：
   - **路径 A（独立 M4 MPS 虚拟环境跑 MuseTalk，零云费）**：单独建一个隔离目录（不要往 `cineforge/.venv` 混装 PyTorch，避免依赖冲突），用 `uv venv --python 3.11` 安装 PyTorch MPS 版 + MuseTalk v1.5，直接吃 `ep01_loop_base.mp4` + `ep01_monday.wav` 即可。注意 M4 Air 无风扇，建议单条控制在 20–40 秒，批次之间留 1–2 分钟散热。
   - **路径 B（追求最快出片 / 零环境折腾）**：把 `ep01_loop_base.mp4` + `ep01_monday.wav` 直接喂给即梦/可灵对口型或后续 Colab 快速推理脚本（`L4` / `G4` 上几十秒一条）。
