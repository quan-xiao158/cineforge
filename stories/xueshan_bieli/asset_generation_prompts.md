# 《雪山别离》视觉资产免费 2K 生图提示词手册（Flow / Nano Banana 通用）

> **适配引擎**：优先走 **Google Flow MCP（`0 积分`：`flow_character` + `flow_agent_images` + `flow_download(quality="upscaled")` 免费拉 2K）**；单张需高精度多图垫图重绘或 Flow 失败时，无缝切 `gemini-media`（Nano Banana 3）。
> **画幅铁律**：所有场景母版、角色设定卡与 `Track A` 演唱基准帧统一 **`16:9` 横版**；道具设定图用 **`1:1` 方形**（纯白或浅灰底）。
> **画风锁定句（中英双语，逐字复用）**：
> - 中文：`真人实拍的写实照片质感，全画幅数字成像，细节清晰细腻，清透自然的高原色彩，冷白雪色、湛蓝天光与绛红织物形成沉稳对比，中等反差，高原自然天光与室内酥油灯暖光照明`
> - 英文：`Authentic live-action candid photograph, full-frame digital sensor clarity, natural high-altitude daylight colors, crisp snow white, clear cerulean sky, and deep crimson Tibetan wool contrast, medium contrast, natural realistic skin texture with visible pores, no cinematic black bars.`

---

## 一、核心角色资产（1 套母版 + 5 张同服演唱锚点帧）

### 1.1 主角母版：`char_yangjin_master`（`16:9` · 对应 `cast/央金.md` · 基于用户两张参考照去水印定制）
- **用途**：全片唯一锁脸、锁头身比、锁固定藏式盛装母版（砖红褶皱棉麻立领斜襟绿松石盘扣衬衣 + 大颗红珊瑚桶珠长串项链 + 白羊羔绒内衬黑褐色粗呢半披藏袍 + 低挽松散黑发 + 左耳银色四芒星耳钉）。
- **中文提示词**：完整复用 [cast/央金.md](file:///Users/quanxingxiao/workspace/cineforge/stories/xueshan_bieli/cast/央金.md) 中 `## 默认` 全文。
- **英文提示词（Flow 兼容版）**：
  > Authentic live-action full-frame character turnaround reference sheet on a clean seamless neutral light-gray studio background, 16:9 horizontal, zero text, zero labels, zero borders. Depicting the exact same young Tibetan woman from the reference photos: refined oval face, thick natural dark eyebrows, calm soulful almond dark-brown eyes, straight nose bridge, subtle natural light-brown highland sun freckles across nose and cheeks, tiny faint beauty mark below right nostril, natural rose-terracotta lips, jet-black hair tied loosely low at the nape with wispy wind-blown strands across forehead and cheek, tiny silver four-point star stud earring on left ear. Three views side by side: (1) full-body front standing view; (2) full-body rear-side 3/4 view; (3) large close-up head-and-shoulders portrait. Exact outfit: crinkled rust-crimson linen-cotton traditional Tibetan diagonal-lapel stand-collar shirt with turquoise bead frog buttons, long necklace of large barrel-shaped red coral prayer beads with tiny black spacer beads, heavy charcoal-black coarse wool Tibetan chuba robe lined with thick cream-white shearling lambskin half-draped diagonally across shoulder, traditional black leather Tibetan boots. Soft natural studio lighting, unretouched realistic skin pores and fabric weave.

### 1.2 `Track A` 演唱基准锚点帧（全部上传 `char_yangjin_master` 垫图派生，100% 锁同一张脸与同一套藏袍）

| 资产 ID | 对应镜头 | 垫图参考 | 英文提示词（`16:9` · 供 Colab `InfiniteTalk` 喂纯女声干声） |
| :--- | :--- | :--- | :--- |
| **`kf_yangjin_pass_mcu`** | `M03`, `M11` | `char_yangjin_master` + `sc_pass_day` | Authentic live-action full-frame photograph, 16:9 horizontal, medium close-up chest-up portrait of the Tibetan woman from reference 1 wearing the exact same deep crimson pulu wool chuba robe with cream lambskin collar, dark braids with turquoise and red coral beads. She stands before weathered five-color Tibetan prayer flags and snow-capped peaks from reference 2, 3/4 body angled slightly left, looking past the camera with calm longing, lips softly parted slightly ready to sing, fine wisps of hair moved by gentle highland wind, crisp natural daylight, realistic skin texture and pores, full headroom above braids, shallow depth of field softly blurring distant peaks. |
| **`kf_yangjin_pass_3q`** | `M09`, `M13` | `char_yangjin_master` + `sc_pass_day` | Same Tibetan woman and exact crimson wool robe from reference 1, 3/4 front-right medium close-up beside frosted slate mani stone pile from reference 2, light snowflakes resting on her dark braids and cream lambskin collar, natural slightly knitted brows and serene determined dark-brown eyes looking right-of-lens toward the mountain valley, crisp cold daylight, full headroom, natural skin texture with highland rosy cheeks, lips neutral slightly relaxed. |
| **`kf_yangjin_pass_close`** | `M05`, `M15`, `M16`, `M42`, `M45` | `char_yangjin_master` + `sc_pass_day` | Tight shoulders-and-head close-up portrait of the same Tibetan woman from reference 1 at the snow mountain pass from reference 2, front facing slightly left, crisp full headroom, realistic dark brown irises with tiny natural daylight catchlights, delicate frosted tips on lashes, subtle redness around eyes from cold highland wind, gentle closed lips, faded prayer flags softly blurred behind under clear blue sky, natural unretouched skin texture, full-frame sharp photography. |
| **`kf_yangjin_glacier_low`** | `M18`, `M22`, `M23` | `char_yangjin_master` + `sc_glacier_default` | Low-angle medium close-up portrait of the same Tibetan woman from reference 1 standing on the snow-dusted granite ledge overlooking the vast blue frozen glacier river and towering snow peaks from reference 2, 3/4 front view, head slightly tilted up toward the open sky, braids and crimson wool robe ruffled by crisp high-altitude wind, crisp bright daylight illuminating her face naturally, full headroom, clear dark-brown eyes, sharp photography. |
| **`kf_yangjin_glacier_tear`** | `M19` | `kf_yangjin_glacier_low` | Exact same framing, lighting, outfit, and woman from reference 1 at the blue glacier river valley, intimate 3/4 close-up portrait, one single crisp clear glistening teardrop trembling near the outer corner of her right eye against her warm highland rosy cheek, natural unretouched dark brown irises with pinpoint daylight catchlights, stoic longing expression, crisp cold sunlight, full headroom. |
| **`kf_yangjin_hut_warm`** | `M29`, `M35` | `char_yangjin_master` + `sc_hut_night` | Authentic live-action interior photograph at night, 16:9, medium close-up of the same Tibetan woman from reference 1 seated beside the low weathered dark-wood table inside the stone cabin from reference 2, 3/4 front-right angle, single warm amber brass butter lamp flame out-of-focus in lower foreground casting soft warm candlelight across her rosy cheek, lambskin collar, and silver turquoise earrings; deep muted blue-gray stone wall shadows behind, quiet wistful gaze toward the tiny flame, natural realistic skin pores, full headroom. |
| **`kf_yangjin_dawn_mcu`** | `M33` | `char_yangjin_master` + `sc_yard_morning` + `prop_scarf` | Early morning golden highland light medium close-up outdoors, same Tibetan woman from reference 1 standing beside weathered wooden fence posts and the dark wooden Tibetan saddle draped with the muted dark-crimson coarse wool scarf from reference 3 at the stone cabin yard from reference 2, looking gently upward toward high drifting clouds over snowline peaks, soft morning side-light warming her cheek, realistic natural skin and fabric fibers, full headroom. |
| **`kf_yangjin_bell_chest`** | `M37` | `char_yangjin_master` + `sc_yard_morning` + `prop_brass_bell` | Morning highland outdoor close-up portrait, same Tibetan woman from reference 1 holding the small palm-sized antique hammered brass horse bell with faded red braided cord from reference 3 cupped firmly against her chest collar with both cold slightly flushed hands, warm faint breath mist rising near the bell, soft pale golden dawn light from the right across snow plains behind, tender enduring gaze past camera, full headroom. |
| **`kf_yangjin_spring_breeze`** | `M41` | `char_yangjin_master` + `sc_glacier_spring` | Bright clear early-spring highland medium close-up, same Tibetan woman from reference 1 standing on the pebble bank beside the melting turquoise mountain stream with small floating ice chunks from reference 2, crisp spring breeze gently sweeping her fine dark braids and crimson robe sleeve sideways, soft gentle closed-eye serenity catching the sun with natural realistic lashes and skin texture, full headroom. |
| **`kf_yangjin_pass_hero`** | `M44` | `char_yangjin_master` + `sc_pass_day` | Monumental low-angle chest-up hero portrait of the same Tibetan woman from reference 1 centered before whipping five-color prayer flags and soaring white snow peaks from reference 2 under vivid cerulean sky, crimson robe flaring in brisk wind, subtle glistening tear trace on rosy cheek, radiant dignified expression facing slightly upward toward distant peaks, clear natural daylight, full headroom, crisp 35mm equivalent full-frame photograph. |

---

## 二、纯空镜场景资产（4 张母版 + 2 张换光/状态派生）

> **铁律**：所有场景母版严格 **0 人物纯空镜**；派生图（`sc_glacier_spring`、`sc_glacier_dusk`）必须上传 `sc_glacier_default` 垫图锁死山体河谷轮廓！

| 资产 ID | 对应 `cast/` 卡 | 垫图参考 | 比例与生成要点 |
| :--- | :--- | :--- | :--- |
| **`sc_pass_day`** | `雪山山口经幡台.md` | 纯文生母版 | `16:9` · 结霜灰青玛尼石堆（前景右）+ 原木五彩褪色经幡架（中景）+ 通向深谷覆雪青灰石阶 + 对面云杉松林与远景雪峰，湛蓝天光，0 人物。 |
| **`sc_pine_valley_snow`** | `雪山山口经幡台.md`（补充镜） | `sc_pass_day` | `16:9` · 从山口经幡台望向对面挂雪高原云杉松林山坡的宽阔远景，阵风吹动松枝雪雾，0 人物。 |
| **`sc_glacier_default`** | `冰河雪峰河谷.md` | 纯文生母版 | `16:9` · 辽阔 U 形冰川河谷，前景左覆雪花岗岩石台，中景深幽冰蓝厚冰封冻河道（含白色冰裂纹），两侧万丈灰白雪峰，0 人物。 |
| **`sc_glacier_spring`** | `冰河雪峰河谷.md#春融溪流` | **`sc_glacier_default`** | `16:9` · **锁死两侧雪峰与左侧石台轮廓**，仅把冰封河面改为暖春裂开消融的清澈湍急融雪溪流、碎浮冰与浅褐初春草尖，0 人物。 |
| **`sc_glacier_dusk`** | `冰河雪峰河谷.md#薄暮青蓝` | **`sc_glacier_default`** | `16:9` · **锁死同一河谷山脊轮廓**，仅把光照改为日落蓝调时刻，厚重云影低垂、山色冷灰蓝、天边极淡灰白余光，0 人物。 |
| **`sc_hut_night`** | `藏式石木屋夜帐.md` | 纯文生母版 | `16:9` · 传统藏式毛石木梁民居内室，左厚木门框挂暗红粗毛呢门帘，中央矮褐木桌置一盏燃暖橙火苗的高脚黄铜酥油灯与桌右角旧红铜烧水壶，单点灯光衰减，0 人物。 |
| **`sc_yard_morning`** | `石屋木栏马厩雪坡.md` | 纯文生母版 | `16:9` · 清晨淡金阳光，左低矮毛石屋厚木门挂冰凌，右风化原木栅栏马厩拐角横木架着**空置深褐旧木藏式马鞍**，远处平坦辽阔雪原与雪线游云，0 人物。 |

---

## 三、关键道具资产（2 件 `1:1` 独立参考图）

| 资产 ID | 对应 `cast/` 卡 | 背景与构图 |
| :--- | :--- | :--- |
| **`prop_brass_bell`** | `黄铜旧马铃.md` | `1:1` 纯白无缝底 · 45° 斜俯视 · 圆拱扁鼓形手工锤纹氧化黄铜马铃 + 顶部旧红棉编绳，无手无杂物。 |
| **`prop_scarf`** | `暗红粗纺旧围巾.md` | `1:1` 浅中性灰无缝底 · 45° 斜俯视 · 暗酒红粗纺羊毛旧围巾夹杂浅褐杂线与手工短流苏，半折叠松弛放置，无手无杂物。 |

---

## 四、专用留白与动作穿插首帧（2 张）

| 资产 ID | 对应镜头 | 垫图参考 | 提示词要点 |
| :--- | :--- | :--- | :--- |
| **`kf_hand_bell_handoff`** | `M04` | `char_yangjin_master` + `prop_brass_bell` + `sc_pass_day` | `16:9` 极近景特写：前景左侧一只包裹深灰粗布藏袍袖口的年轻男性右手腕（**手腕以上严格在画外，0 第二张脸**）正将带旧红编绳的黄铜旧马铃轻轻放入央金摊开的温暖双手中，虚化背景为经幡雪山。 |
| **`kf_yangjin_saddle_scarf`** | `M32` | `char_yangjin_master` + `sc_yard_morning` + `prop_scarf` | `16:9` 中近景：清晨石木屋外木栏马厩拐角，央金侧身站在空置深褐色旧木藏式马鞍旁，双手正将暗红粗纺旧围巾轻柔平铺搭上木鞍头，双唇自然闭合。 |
