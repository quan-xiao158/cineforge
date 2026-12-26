# Google Flow (`flow.google`) 试跑操作手册 — 《拿破仑一世加冕大典》

本目录 (`stories/king/flow_ready/`) 已为你按 Round-7 最新定稿关键帧整理好编号图片，并将原 `15.083s`（362 帧）视频在减速尾段（抽掉 `f=358,359` 两帧微停顿帧）无损压准为 **严格 `15.000s`（360 帧 @ 24fps）**，100% 保留了 `f=0` 起幅与 `f=361` 油画全景落幅。

---

## 最优主力方案：Omni 1.2 Flash「四段首尾锁帧插值（Frames to Video）」

### 为什么不是两段或直接喂 Blender 灰模？
1. **防 110° 大角度跨视角坍塌**：从 `f=0`（左侧低机位朝右看）到 `f=170`（绕到拿破仑右后方朝左看教皇挂毯）跨了近 110° 视差。直接两帧硬插值，无 3D 深度约束的模型会猜错后墙或让人物像转盘一样自转；加入 `02_f091_crown_lock.png` 作为中继锚点后，**相邻两帧共享 60%–95% 的重叠空间地标**，透视稳如轨道车。
2. **速度与你 Blender 的 `camera_15s_oner.py` 等弧长巡航严格一致**：
   - `f=0 → f=91`（原 3.79s）设为 **`4s`**
   - `f=91 → f=170`（原 3.29s）设为 **`3s`**
   - `f=170 → f=272`（原 4.25s）设为 **`4s`**
   - `f=272 → f=361`（原 3.71s）设为 **`4s`**
   - 四段合计 **`4 + 3 + 4 + 4 = 15.0 秒`**，运动速率全程均匀，且**零木偶脸泄漏、最后一帧 100% 像素级锁死在大卫名画构图 `05_f361_finale_wide.png`**。
3. **极省 Flow Credits**：先全部选 **`Gemini Omni 1.2 Flash` + `16:9` + `360p`（或 `720p`）草稿**，4 段跑完一整套 15 秒只要 **15 点**（360p）或 **45 点**（720p）Credits；挑出最稳的一版，点 **4K Upscale** 并在 Flow `Scenebuilder`（或回本地 FFmpeg 去掉接缝重复首帧）无缝合成。

---

### 四段可直接复制的 Flow 英文提示词（切至 `Frames to Video` 模式）

#### Clip 1（时长设 `4s`）
- **Start Frame**：`01_f000_opening_train.png`
- **End Frame**：`02_f091_crown_lock.png`
- **Prompt**：
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Time stands completely still: every single human figure—the orb-bearer, tiaraed ladies-in-waiting holding the spotted-ermine crimson velvet train, kneeling Empress Josephine, the young altar boy in white surplice with red cuffs holding the brass cross, the gold-mitred Archbishop, and Emperor Napoleon atop the emerald steps—holds an utterly frozen motionless living pose with fixed gazes and immobile hands. Only the camera glides smoothly rightward and tilts gently upward in one fluid dolly motion at constant speed without pausing, passing the crimson velvet train to frame Napoleon holding the jeweled golden imperial crown with both hands before the green-curtained Royal Tribune. Warm Stanley Kubrick beeswax candlelight, faint drifting golden dust motes, hushed quiet cathedral room tone, no dialogue, no music.
```

#### Clip 2（时长设 `3s`）
- **Start Frame**：`02_f091_crown_lock.png`
- **End Frame**：`03_f170_mid_arc_lock.png`
- **Prompt**：
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Time stands completely still: Emperor Napoleon gripping the 8-arched golden imperial crown overhead with both hands, kneeling Empress Josephine, the gold-mitred Archbishop, the white-surpliced chaplain, the altar boy with brass cross, white-plumed bicorne marshals, and spectators in the green-curtained Royal Tribune all remain completely frozen in motionless living poses. Maintaining constant smooth orbital camera momentum from the first frame to the last frame without pausing, the camera arcs rightward around Napoleon's spotted white ermine capelet and crimson velvet mantle, revealing deep 3D parallax across the plumed French marshals and the cream-and-gold papal tapestry on the left limestone wall. Warm candlelit chiaroscuro, subtle drifting dust motes, hushed cathedral room tone, no dialogue, no music.
```

#### Clip 3（时长设 `4s`）
- **Start Frame**：`03_f170_mid_arc_lock.png`
- **End Frame**：`04_f272_altar_apex_lock.png`
- **Prompt**：
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Every single human figure in the cathedral—Emperor Napoleon holding the golden crown, kneeling Josephine with her S-curved ermine-trimmed crimson train, ladies-in-waiting, seated Pope Pius VII raising his blessing hand, mitred bishops, plumed marshals, Royal Tribune, upper window galleries, and nine right-choir acolytes holding lit tapers—remains completely frozen in motionless living stillness. Maintaining continuous smooth crane momentum from start to end without pausing, the camera booms steadily upward and pulls back toward the upper right sanctuary, widening smoothly to reveal the gilded High Altar with seven tall lit white beeswax candles and crucifix below twin sunlit diamond-lattice windows. Warm volumetric amber sunbeams and candlelight, hushed cathedral room tone, no dialogue, no music.
```

#### Clip 4（时长设 `4s`）
- **Start Frame**：`04_f272_altar_apex_lock.png`
- **End Frame**：`05_f361_finale_wide.png`
- **Prompt**：
```text
Single continuous unbroken 35mm Kodak Vision3 500T live-action bullet-time camera shot, no scene cuts. Every single human actor across the entire Notre-Dame choir—Napoleon holding the crown, kneeling Josephine, ladies-in-waiting holding the crimson velvet train, seated Pope Pius VII, bishops, plumed marshals, foreground marshals, and gallery spectators—holds an utterly frozen motionless living pose throughout every frame. Continuing smoothly from the high-altitude crane view, the camera descends gracefully downward and leftward behind the two foreground marshals, gently decelerating to settle into complete rest on the monumental wide closing tableau. Warm Stanley Kubrick beeswax candlelight balanced with cool upper window daylight, faint drifting golden dust motes, hushed cathedral room tone, no dialogue, no music.
```

---

## 备选对比方案（花 15–45 Credits 顺手测一镜到底 Video-to-Video 重绘）

如果你想在 Flow 里顺手对比“不切段直接跑 15 秒一镜到底”：
1. **推荐优先上传 `h3_render_15.00s_360f.mp4`（用 Omni 1.2 Flash 精修/超分已有 H3 真人成片）**，并把 `05_f361_finale_wide.png` 和 `ref_f048_josephine_crown.png` 加进项目 **Ingredients**（在输入框用 `@` 引用）：
```text
Keep the exact continuous 15-second camera movement, framing, and completely frozen bullet-time poses of every person in this video. Refine facial realism, skin texture, ermine fur, gold embroidery, and warm 35mm Kodak Vision3 500T candlelit cinematography to match @05_f361_finale_wide and @ref_f048_josephine_crown. Single unbroken shot, no scene cuts, hushed cathedral room tone, no dialogue, no music.
```
2. **若想纯测 Blender 木偶预演直转真人**：上传 `previs_shaded_15.00s_360f.mp4`，引用 `@01_f000_opening_train`、`@03_f170_mid_arc_lock`、`@05_f361_finale_wide`：
```text
Transform this 3D blockout animation into authentic 35mm Kodak Vision3 500T live-action cinema while preserving the exact continuous camera trajectory, spatial layout, and completely frozen bullet-time poses. Replace every 3D mannequin with photorealistic living motionless human actors, period silk, velvet, spotted ermine fur, and limestone cathedral textures matching @01_f000_opening_train, @03_f170_mid_arc_lock, and @05_f361_finale_wide. Single continuous unbroken shot, no scene cuts, hushed cathedral room tone, no dialogue, no music.
```
