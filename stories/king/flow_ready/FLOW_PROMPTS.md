# Google Flow (`flow.google`) 上传包与提示词手册 — 《拿破仑一世加冕大典》

本目录（`stories/king/flow_ready/`）已备齐 **方案 A（15 秒一镜到底 Video-to-Video）** 的全部本地上传素材。两版底片均已在 tail 减速微停顿段无损抽除 `f=358, 359` 两帧，严格压准为 **`15.000s`（360 帧 @ 24fps，无声轨）**，100% 保留 `f=0` 起幅与 `f=361` 大卫名画全景落幅，方便 Flow Omni 1.2 Flash 一次性重绘画面并重配纯净教堂环境音。

---

## 文件清单

| 文件名 | 规格 | 用途说明 |
| :--- | :--- | :--- |
| `h3_render_15.00s_360f.mp4` | `1344×768` · `24fps` · `360f` · `15.000s` · 无声（`21.68 MB`） | **首选 V2V 底片**：已有完整真人结构 + 15s 连续绕飞运镜 |
| `previs_shaded_15.00s_360f.mp4` | `1280×720` · `24fps` · `360f` · `15.000s` · 无声（`10.07 MB`） | **对照 V2V 底片**：本地 Blender 5.2.1 1:1 精确三维着色运镜视频 |
| `01_master_finale_wide.png` | `1344×768` RGB PNG（`1.7 MB`） | 全景定稿母版 / 名画构图落幅锚点 |
| `02_heroes_napoleon_josephine.png` | `1344×768` RGB PNG（`1.6 MB`） | 拿破仑 + 约瑟芬近景人脸、皇冠、白鼬皮与服饰锁定图 |
| `03_david_painting_ref.png` | `2048×1283` RGB PNG（`4.5 MB`） | 雅克-路易·大卫原画色彩与历史群像参考（可选辅助） |
| `04_h3_f000_opening.png` | `1344×768` RGB PNG（`1.3 MB`） | `f=0` 左侧低机位起幅真人质感锚点（从 H3 一镜底片提取） |
| `05_h3_f170_mid_arc.png` | `1344×768` RGB PNG（`1.3 MB`） | `f=170` 右后方中弧教皇挂毯视角真人质感锚点（从 H3 一镜底片提取） |

---

## 方案 A：15 秒一镜到底 Video-to-Video（推荐首选）

### 操作步骤（`flow.google` 网页端）

1. 打开 `flow.google` 新建/进入项目，将上述参考图（至少 `01_master_finale_wide`、`02_heroes_napoleon_josephine`；跑 Blender 对照组时额外加上 `04_h3_f000_opening`、`05_h3_f170_mid_arc`）拖入项目作为 **Ingredients**。
2. 选择 **Video-to-Video / Edit Video**（模型选 **`Omni 1.2 Flash`**，画幅 `16:9`），上传底片视频（**优先测试 A1**），在输入框中用 `@` 引用对应 Ingredient 图片名称并粘贴下方提示词。
3. **费用提醒**：Flow 网页端 Video-to-Video 编辑**无固定前置报价**（参考实测约 `4s ≈ 20` 积分，15s 预计消耗较高）。**点击生成前请务必先看页面实际积分提示**；成片满意后再点 **1080p / Upscale** 免费超分下载。

---

### A1（首选）：精修 `h3_render_15.00s_360f.mp4` — 真人底片统一五官/光影/细节

- **上传视频**：`h3_render_15.00s_360f.mp4`
- **引用 Ingredients**：`@01_master_finale_wide`、`@02_heroes_napoleon_josephine`（可按需加 `@03_david_painting_ref` 强化油画暖调）
- **Prompt**：
```text
Keep the exact continuous 15-second camera movement, framing, and completely frozen bullet-time poses of every single person in this video, no scene cuts. Unify and refine facial likeness, natural skin pores, Napoleon's golden laurel wreath, the 8-arched jeweled golden imperial crown held firmly with both hands, pure black-spotted white ermine fur, gold bullion embroidery, kneeling Empress Josephine's Medici lace ruff and pearl tiara, background marshals, clergy, and warm 35mm Kodak Vision3 500T candlelit cinematography to match @01_master_finale_wide and @02_heroes_napoleon_josephine. Faint drifting golden dust motes in diagonal amber sunbeams, hushed vaulted cathedral room tone, no dialogue, no music.
```

---

### A2（对照组）：`previs_shaded_15.00s_360f.mp4` — 纯 Blender 3D 运镜直转真人电影

- **上传视频**：`previs_shaded_15.00s_360f.mp4`
- **引用 Ingredients**：`@04_h3_f000_opening`、`@05_h3_f170_mid_arc`、`@01_master_finale_wide`、`@02_heroes_napoleon_josephine`
- **Prompt**：
```text
Transform this 3D blockout animation into authentic live-action 35mm Kodak Vision3 500T cinema in a single unbroken 15-second shot while preserving the exact continuous camera trajectory, spatial layout, and completely frozen bullet-time poses, no scene cuts. Replace every 3D mannequin with photorealistic living motionless human actors, matching the likenesses, costumes, spotted white ermine fur, crimson velvet, limestone cathedral architecture, and Stanley Kubrick beeswax candlelight of @04_h3_f000_opening, @05_h3_f170_mid_arc, @01_master_finale_wide, and @02_heroes_napoleon_josephine. Faint drifting golden dust motes, hushed vaulted cathedral room tone, no dialogue, no music.
```

> **选型建议**：先跑 **A1**（底片已是真人结构，最不易残留蜡像/木偶质感，能以最低试错成本验证人物一致性是否达标）；只有当你想对比纯 3D 轨迹重建或觉得 A1 继承了 H3 原本的局部构图瑕疵时，再跑 **A2** 对照。

---

## 备选回退方案（历史留档）：Omni 1.2 Flash 四段首尾锁帧插值（`Frames to Video`）

> 如网页端 15s V2V 报价偏高或想改走 `flow` MCP 自动报价保护模式（`360p` 整套 15s 仅约 `15` 积分、`720p` 约 `45` 积分），可补齐对应的 5 张关键帧图片（当前磁盘仅保留 `01_master_finale_wide.png`、`04_h3_f000_opening.png`、`05_h3_f170_mid_arc.png`，缺 `f091` 与 `f272` 两张锚点）后切回以下四段接力提示词：

- **Clip 1（`4s`）**：`f=0` → `f=91`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Time stands completely still: every single human figure—the orb-bearer, tiaraed ladies-in-waiting holding the spotted-ermine crimson velvet train, kneeling Empress Josephine, the young altar boy in white surplice with red cuffs holding the brass cross, the gold-mitred Archbishop, and Emperor Napoleon atop the emerald steps—holds an utterly frozen motionless living pose with fixed gazes and immobile hands. Only the camera glides smoothly rightward and tilts gently upward in one fluid dolly motion at constant speed without pausing, passing the crimson velvet train to frame Napoleon holding the jeweled golden imperial crown with both hands before the green-curtained Royal Tribune. Warm Stanley Kubrick beeswax candlelight, faint drifting golden dust motes, hushed quiet cathedral room tone, no dialogue, no music.
```

- **Clip 2（`3s`）**：`f=91` → `f=170`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Time stands completely still: Emperor Napoleon gripping the 8-arched golden imperial crown overhead with both hands, kneeling Empress Josephine, the gold-mitred Archbishop, the white-surpliced chaplain, the altar boy with brass cross, white-plumed bicorne marshals, and spectators in the green-curtained Royal Tribune all remain completely frozen in motionless living poses. Maintaining constant smooth orbital camera momentum from the first frame to the last frame without pausing, the camera arcs rightward around Napoleon's spotted white ermine capelet and crimson velvet mantle, revealing deep 3D parallax across the plumed French marshals and the cream-and-gold papal tapestry on the left limestone wall. Warm candlelit chiaroscuro, subtle drifting dust motes, hushed cathedral room tone, no dialogue, no music.
```

- **Clip 3（`4s`）**：`f=170` → `f=272`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Every single human figure in the cathedral—Emperor Napoleon holding the golden crown, kneeling Josephine with her S-curved ermine-trimmed crimson train, ladies-in-waiting, seated Pope Pius VII raising his blessing hand, mitred bishops, plumed marshals, Royal Tribune, upper window galleries, and nine right-choir acolytes holding lit tapers—remains completely frozen in motionless living stillness. Maintaining continuous smooth crane momentum from start to end without pausing, the camera booms steadily upward and pulls back toward the upper right sanctuary, widening smoothly to reveal the gilded High Altar with seven tall lit white beeswax candles and crucifix below twin sunlit diamond-lattice windows. Warm volumetric amber sunbeams and candlelight, hushed cathedral room tone, no dialogue, no music.
```

- **Clip 4（`4s`）**：`f=272` → `f=361`
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Every single human actor across the entire Notre-Dame choir—Napoleon holding the crown, kneeling Josephine, ladies-in-waiting holding the crimson velvet train, seated Pope Pius VII, bishops, plumed marshals, foreground marshals, and gallery spectators—holds an utterly frozen motionless living pose throughout every frame. Continuing smoothly from the high-altitude crane view, the camera descends gracefully downward and leftward behind the two foreground marshals, gently decelerating to settle into complete rest on the monumental wide closing tableau. Warm Stanley Kubrick beeswax candlelight balanced with cool upper window daylight, faint drifting golden dust motes, hushed cathedral room tone, no dialogue, no music.
```
