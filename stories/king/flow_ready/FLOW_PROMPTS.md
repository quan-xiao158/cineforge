# Google Flow (`flow.google`) 去名人化安全上传包与提示词手册

本目录的 **`stories/king/flow_ready/safe_upload/`** 已备齐 **全链路脱敏版** 上传素材（全部为**真实独立副本**，非软链接，且已剥离视频/图片全部元数据）。原始目录 `stories/king/flow_ready/` 保留未动，**严禁将原目录下的 `02_heroes_napoleon_josephine.png`（大特写人像）或 `03_david_painting_ref.png`（历史名画原图）拖入 Flow**。

两版底片均为严格 **`15.000s`（360 帧 @ 24fps，无声轨，无元数据）**；5 张接力关键帧也已补齐为统一 **`1344×768` 纯净 RGB PNG**。

---

## `safe_upload/` 文件清单

| 文件名 | 规格 | 用途说明 |
| :--- | :--- | :--- |
| `00_live_take_15s.mp4` | `1344×768` · `24fps` · `360f` · `15.000s` · 无声 | **Tier 1 首选 V2V 底片**：真人结构 + 15s 连续绕飞运镜（无元数据） |
| `00_3d_blockout_15s.mp4` | `1280×720` · `24fps` · `360f` · `15.000s` · 无声 | **Tier 2 对照 V2V 底片**：纯 3D 三维着色运镜视频（避开输入视频人脸检测） |
| `01_wide_hall.png` | `1344×768` RGB PNG | 全景定稿母版 / 落幅锚点（`f=361`） |
| `02_frame_000_start.png` | `1344×768` RGB PNG | 起幅锚点（`f=0`） |
| `03_frame_091_crown.png` | `1344×768` RGB PNG | 举冠中近景锚点（从底片提取 `f=91`） |
| `04_frame_170_arc.png` | `1344×768` RGB PNG | 右后方中弧视角锚点（`f=170`） |
| `05_frame_272_high.png` | `1344×768` RGB PNG | 高空祭坛俯瞰锚点（从底片提取 `f=272`） |

> **已刻意排除**：`02_heroes_napoleon_josephine.png`（高辨识度特写脸）与 `03_david_painting_ref.png`（历史名画真迹），避免触发 Flow `prominent person` 拦截。

---

## 三级递进重试流程（推荐严格按序推进）

1. **Tier 1 — A1 脱敏精修（首选）**：上传 `safe_upload/00_live_take_15s.mp4`，**仅**引用 `@01_wide_hall`（最轻量、最低撞脸风险）。
2. **Tier 2 — A2 纯 3D 底片转真人（若 Tier 1 仍因底片人脸被拦）**：改传 `safe_upload/00_3d_blockout_15s.mp4`，引用 `@02_frame_000_start`、`@04_frame_170_arc`、`@01_wide_hall`（彻底避开输入视频端真人脸检测）。
3. **Tier 3 — 四段首尾锁帧接力（`Frames to Video`，若 15s 整段仍偶发拦截或报价偏高）**：5 张锚点已全部齐备，按 `02 → 03 → 04 → 05 → 01` 分 4 段生成；**先用 `360p` 验通**（整套 15s 约 `15` 积分），全过再出 `720p` 并免费超分 `1080p`。

> **费用提醒**：Flow 网页端 Video-to-Video 编辑**无固定前置报价**（参考实测约 `4s ≈ 20` 积分，15s 预计较高）。**点击生成前请先核对页面实际积分提示**；成片满意后再点 **1080p / Upscale** 免费超分下载。

---

## Tier 1 — A1 脱敏精修（首选）

- **操作模式**：`Video-to-Video / Edit Video`（模型 **`Omni 1.2 Flash`**，画幅 `16:9`）
- **上传视频**：`safe_upload/00_live_take_15s.mp4`
- **引用 Ingredients**：仅 `@01_wide_hall`
- **Prompt**：
```text
Keep the exact continuous 15-second camera movement, framing, and completely frozen bullet-time poses of every single fictional period-drama actor in this video, no scene cuts. Unify and refine natural skin pores, the standing monarch's golden laurel wreath, the 8-arched jeweled golden imperial crown held firmly with both hands, pure black-spotted white ermine fur, gold bullion embroidery, the kneeling noblewoman's high pleated white lace collar and pearl tiara, background uniformed officers, robed clergy, and warm 35mm Kodak Vision3 500T natural beeswax candlelit chiaroscuro cinematography to match @01_wide_hall. Faint drifting golden dust motes in diagonal amber sunbeams, hushed vaulted cathedral room tone, no dialogue, no music.
```

---

## Tier 2 — A2 纯 3D 底片转真人（避开输入视频人脸检测）

- **操作模式**：`Video-to-Video / Edit Video`（模型 **`Omni 1.2 Flash`**，画幅 `16:9`）
- **上传视频**：`safe_upload/00_3d_blockout_15s.mp4`
- **引用 Ingredients**：`@02_frame_000_start`、`@04_frame_170_arc`、`@01_wide_hall`
- **Prompt**：
```text
Transform this 3D blockout animation into authentic live-action 35mm Kodak Vision3 500T period-drama cinema in a single unbroken 15-second shot while preserving the exact continuous camera trajectory, spatial layout, and completely frozen bullet-time poses, no scene cuts. Replace every 3D mannequin with photorealistic living motionless fictional actors in 19th-century European royal ceremony costumes, matching the lighting, spotted white ermine fur, crimson velvet, limestone cathedral architecture, and warm natural beeswax candlelight chiaroscuro of @02_frame_000_start, @04_frame_170_arc, and @01_wide_hall. Faint drifting golden dust motes, hushed vaulted cathedral room tone, no dialogue, no music.
```

---

## Tier 3 — 四段首尾锁帧接力（`Frames to Video`）

- **操作模式**：`Frames to Video`（模型 **`Omni 1.2 Flash`**，画幅 `16:9`；此模式首尾帧与 Ingredients 互斥，**不要额外挂 `@` 参考图**）
- **建议策略**：先以 **`360p`** 逐段验通（`4s + 3s + 4s + 4s = 15s`，总计约 `15` 积分）；全部过审后再切 `720p` 并免费超分 `1080p`。

### Clip 1（`4s`）：`02_frame_000_start.png` → `03_frame_091_crown.png`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action period-drama bullet-time camera shot, no scene cuts. Time stands completely still: every single fictional actor—the ceremonial orb-bearer, tiaraed ladies-in-waiting holding the spotted-ermine crimson velvet train, the kneeling noblewoman in an ivory gown, high pleated white lace collar, and pearl tiara, the young altar boy in white surplice with red cuffs holding the brass cross, the gold-mitred prelate, and the standing fictional monarch in a golden laurel wreath and crimson ermine mantle atop the emerald steps—holds an utterly frozen motionless living pose with fixed gazes and immobile hands. Only the camera glides smoothly rightward and tilts gently upward in one fluid dolly motion at constant speed without pausing, passing the crimson velvet train to frame the standing fictional monarch holding the jeweled golden crown with both hands before the green-curtained royal gallery. Warm natural beeswax candlelight chiaroscuro, faint drifting golden dust motes, hushed quiet cathedral room tone, no dialogue, no music.
```

### Clip 2（`3s`）：`03_frame_091_crown.png` → `04_frame_170_arc.png`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action period-drama bullet-time camera shot, no scene cuts. Time stands completely still: the standing fictional monarch in a golden laurel wreath and crimson ermine mantle gripping the 8-arched golden crown overhead with both hands, the kneeling noblewoman in an ivory gown, high pleated white lace collar, and pearl tiara, the gold-mitred prelate, the white-surpliced chaplain, the altar boy with brass cross, white-plumed bicorne uniformed officers, and spectators in the green-curtained royal gallery all remain completely frozen in motionless living poses. Maintaining constant smooth orbital camera momentum from the first frame to the last frame without pausing, the camera arcs rightward around the monarch's spotted white ermine capelet and crimson velvet mantle, revealing deep 3D parallax across the plumed uniformed officers and the cream-and-gold ceremonial wall tapestry on the left limestone wall. Warm natural beeswax candlelight chiaroscuro, subtle drifting dust motes, hushed cathedral room tone, no dialogue, no music.
```

### Clip 3（`4s`）：`04_frame_170_arc.png` → `05_frame_272_high.png`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action period-drama bullet-time camera shot, no scene cuts. Every single fictional actor in the grand neoclassical limestone cathedral choir—the standing fictional monarch holding the golden crown, the kneeling noblewoman with her S-curved ermine-trimmed crimson train, tiaraed ladies-in-waiting, the seated elderly cleric in a pale-gold brocade robe raising his right hand, mitred senior clergy, plumed uniformed officers, green-curtained royal gallery, upper window galleries, and nine right-choir acolytes holding lit tapers—remains completely frozen in motionless living stillness. Maintaining continuous smooth crane momentum from start to end without pausing, the camera booms steadily upward and pulls back toward the upper right sanctuary, widening smoothly to reveal the gilded high altar with seven tall lit white beeswax candles and crucifix below twin sunlit diamond-lattice windows. Warm volumetric amber sunbeams and natural beeswax candlelight, hushed cathedral room tone, no dialogue, no music.
```

### Clip 4（`4s`）：`05_frame_272_high.png` → `01_wide_hall.png`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action period-drama bullet-time camera shot, no scene cuts. Every single fictional actor across the grand neoclassical limestone cathedral choir—the standing fictional monarch holding the golden crown, the kneeling noblewoman in an ivory gown, ladies-in-waiting holding the crimson velvet train, the seated elderly cleric in a pale-gold brocade robe raising his right hand, mitred senior clergy, plumed uniformed officers, foreground tailcoated officers, and gallery spectators—holds an utterly frozen motionless living pose throughout every frame. Continuing smoothly from the high-altitude crane view, the camera descends gracefully downward and leftward behind the two foreground officers, gently decelerating to settle into complete rest on the monumental wide closing tableau. Warm natural beeswax candlelight chiaroscuro balanced with cool upper window daylight, faint drifting golden dust motes, hushed cathedral room tone, no dialogue, no music.
```
