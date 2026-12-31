# 《66号公路：最后一盏霓虹》EP01：《双车库的牢笼》
## Google Flow `Nano Banana 3` (Stage-A 0 积分 2K) 与 `Omni 1.2 Flash` (Stage-B 视频) 提示词手册

严格执行 **`ai-camera-choreography` + Flow `PLAYBOOK`** 两阶段工程隔离：
- **Stage-A（静态 2K 首帧 · 0 积分）**：锁定全部五官骨相、服装肌理、光影色温、道具文字与前景虚化构图，**严禁包含运动动词**；
- **Stage-B（动态 I2V · 须经人工审图批准后方可开拍）**：剥离重复外貌描述，单镜固定 `Single continuous unbroken 35mm live-action shot, no camera cuts.` + **唯一主导运镜** + **单一连贯核心动作** + `[LIVE]` 台词秒级时间轴 + `Z1–Z3` 近景 `zero camera rotation`。

---

## 一、 Stage-A：三位核心角色定妆卡（`flow_character`，0 积分）

> 严禁上传外部真人照片，全部通过 `describe` 由 Flow 原生绘制并锁定 `asset:<name>`。

### 1. `Hank`（`asset:Hank`｜默认音色 `Charon`）
```text
Photorealistic 35mm Kodak Vision3 500T film portrait of Hank Miller, a 62-year-old weathered white American retired long-haul truck driver in New Mexico. Salt-and-pepper stubble beard, deep sun-creased crow's feet, tanned leathery skin with authentic natural pores, calm observant hazel-gray eyes. Wearing a worn dark-brown mesh-back trucker cap with a faded blank leather patch, a faded navy-and-rust plaid flannel work shirt with sleeves rolled to rugged forearms showing a scratched vintage steel Casio watch, and faded blue denim jeans. Warm tungsten motel light, natural live-action cinema look, no text.
```

### 2. `Claire`（`asset:Claire`｜默认音色 `Aoede`）
```text
Photorealistic 35mm Kodak Vision3 500T film portrait of Claire, a 26-year-old slender natural-featured white American woman. Slightly windswept shoulder-length chestnut-brown hair, expressive tired hazel-brown eyes with faint smudged evening eyeliner, authentic unretouched skin texture with slight desert-cold flush. Wearing an elegant floor-length ivory-white silk slip rehearsal dinner dress layered underneath an oversized faded vintage medium-blue denim trucker jacket, thin-strap silver evening sandals. Moody motel neon and warm tungsten rim light, natural live-action indie film look, no text.
```

### 3. `Evan`（`asset:Evan`）
```text
Photorealistic 35mm Kodak Vision3 500T film portrait of Evan, a 29-year-old clean-cut handsome white American suburban dentist. Neat sandy-blond hair, kind anxious blue-gray eyes, clean-shaven natural skin texture. Wearing a tailored beige linen-blend dinner blazer over a crisp white dress shirt with the top collar button undone and no tie, charcoal dress slacks. Natural live-action indie cinema look, no text.
```

---

## 二、 Stage-A：五大全季母版空镜（`16:9` 2K · 0 积分 · 0 人物）

### 1. `loc_01_motel_exterior_night.png`（深夜荒漠旅馆母版外景）
```text
Photorealistic 35mm Kodak Vision3 500T anamorphic 16:9 widescreen film still, completely empty uninhabited New Mexico desert motel along Route 66 at 2:15 a.m. A weathered single-story L-shaped mid-century stucco motel beside an empty dark gravel parking lot and flat desert highway under a vast deep-indigo starry night sky and distant dark mesa silhouettes. A rusted metal pole sign reads "EL CAMINO MOTEL" with a vintage glowing hot-pink neon tube sign underneath reading "_ACANCY" where the first letter "V" is unlit and broken. Warm amber tungsten light glows softly from the small front office window and covered walkway sconces. Authentic 35mm film grain, subtle halation on neon tubes, Wim Wenders Paris Texas cinematography, no people, no cars, no watermarks.
```

### 2. `loc_02_front_desk_interior.png`（温暖复古胡桃木前台母版）
```text
Photorealistic 35mm Kodak Vision3 500T 16:9 widescreen film still, completely empty uninhabited interior of a small vintage 1970s Route 66 motel front desk office at night. Scratched dark walnut check-in counter illuminated by one warm amber green-banker or pleated-shade tungsten desk lamp, a small vintage brass service bell, an old black wired credit card reader terminal, a glass carafe drip coffee maker on a warmer plate, a folded crossword newspaper, and a beige rotary desk phone. Behind the counter hangs a wood pegboard with numbered brass room keys on plastic tags beside a small framed desert map. On the opposite side, a glass-paned entrance door with a tiny brass bell overhead and half-open aluminum Venetian blinds look out onto the dark desert parking lot glowing faintly pink from exterior neon. Warm amber chiaroscuro, dusty authentic lived-in texture, subtle film grain, no people, no text overlay.
```

### 3. `loc_03_walkway_vending_night.png`（室外走廊老售货机与制冰机母版）
```text
Photorealistic 35mm Kodak Vision3 500T 16:9 widescreen film still, completely empty uninhabited exterior covered concrete walkway of a vintage New Mexico Route 66 motel at 2:50 a.m. Against the weathered pale-stucco wall sits an old 1980s beige-and-brown glass-front snack vending machine glowing with cool pale fluorescent light illuminating rows of snack coils and a metal selection keypad, directly next to a humming brushed stainless-steel commercial motel ice machine labeled "ICE" in faded blue letters. Faded turquoise painted steel pipe railing lines the walkway overlooking the dark gravel lot and faint pink neon reflections. Two old weathered white plastic patio chairs sit further down beside painted wooden room doors with brass numbers. Crisp cool fluorescent vs warm amber-pink night contrast, authentic 35mm film grain, no people, no watermarks.
```

### 4. `loc_04_room4_interior_night.png`（4 号标准客房母版）
```text
Photorealistic 35mm Kodak Vision3 500T 16:9 widescreen film still, completely empty uninhabited interior of Room 4 in a modest vintage 1970s New Mexico Route 66 motel at night. A double bed neatly made with a faded olive-green quilted chenille bedspread, dark faux-wood headboard and nightstand holding one warm amber shaded table lamp, a narrow laminate desk with a vintage wooden chair, a cream wall-mounted window AC unit, and a partially opened aluminum Venetian blind casting soft horizontal slices of cool indigo and faint hot-pink neon exterior light across pale paneled walls and worn beige carpet. Quiet lonely Wim Wenders motel mood, authentic 35mm film grain, no people, no watermarks.
```

### 5. `loc_05_motel_exterior_dawn.png`（破晓黄金时刻外景 · 挂载 `loc_01` 母版锁透视）
```text
Keep the exact same single-story L-shaped stucco motel building, rusted pole sign structure reading "EL CAMINO MOTEL" with unlit "_ACANCY" neon tubes, gravel parking lot layout, distant mesas, Route 66 asphalt highway, and exact 16:9 camera framing from the reference image. Transform the lighting completely from night to peaceful New Mexico golden-hour sunrise just after dawn: warm low amber sunlight raking across weathered cream stucco walls, soft rose-gold and pale blue desert sky, long quiet morning shadows across empty gravel, exterior neon tubes fully switched off in morning light. Authentic 35mm Kodak Vision3 250D film texture, no people, no cars, no watermarks.
```

---

## 三、 Stage-A：上篇 `p1_s01` – `p1_s16` 首帧描述（`flow_agent_images`，0 积分 2K）

| 镜号 | 挂载参考图 (`scene_references`) | 4D 编码 | Stage-A 静态首帧要点 |
| :--- | :--- | :--- | :--- |
| **`p1_s01`** | `["motel lot"]` | `[Z6/Y2/X1/24mm]` | 荒漠公路夜间大全景，`_ACANCY` 粉红霓虹倒映空旷碎石地，极远地平线星夜辽阔。 |
| **`p1_s02`** | `["motel lot"]` | `[Z5/Y1/X2/35mm]` | 1998 款掉漆深绿本田雅阁轿车斜停入空旷碎石停车场，车灯微弱映射粉红霓虹，0 人物露脸。 |
| **`p1_s03`** | `["Claire", "motel lot"]` | `[Z4/Y1/X2/50mm]` | 克莱尔立于深绿老本田敞开的车门旁，旧牛仔夹克下象牙白真丝礼服裙摆被夜风轻拂，抱臂望向前台暖光。 |
| **`p1_s04`** | `["Hank", "Claire", "front desk"]` | `[Z4/Y2/X4/35mm]` | 室内老汉克虚化格子衬衫右肩越肩构图，玻璃推门半掩，克莱尔立于暖琥珀台灯门框处。 |
| **`p1_s05`** | `["Hank", "front desk"]` | `[Z3/Y2/X2/85mm]` | 胡桃木柜台后老汉克戴老花镜于鼻梁下方，手按填字游戏报纸，冷静温和抬眸观察前方。 |
| **`p1_s06`** | `["Claire", "front desk"]` | `[Z2/Y3/X2/85mm]` | 微距俯拍克莱尔白皙右手（严格五指自然），捏着无字银色白金信用卡悬停在黑旧刷卡机上方一寸。 |
| **`p1_s07`** | `["Claire", "front desk"]` | `[Z3/Y2/X2/85mm]` | 温暖台灯侧光下的克莱尔胸肩近景，手将信用卡收回小手包口，局促微苦笑直视前方。 |
| **`p1_s08`** | `["front desk"]` | `[Z2/Y3/X1/100mm]` | 严格垂直顶拍划痕胡桃木柜台：皱巴五元与一元纸币、十四枚美国 25 美分硬币平摊，一只女手食指轻触最后一枚硬币。 |
| **`p1_s09`** | `["Hank", "Claire", "front desk"]` | `[Z4/Y2/X3/50mm]` | 正侧双人中景隔木柜台而立：老汉克左、克莱尔右，桌面躺着一把编号 `4` 的黄铜钥匙牌与那堆零钱。 |
| **`p1_s10`** | `["Claire", "walkway"]` | `[Z4/Y2/X2/35mm]` | 外廊冷荧光灯下，右前景锈栏杆虚化，克莱尔穿白真丝礼服配牛仔夹克站在 80 年代售货机前伸右手指按 `B4`。 |
| **`p1_s11`** | `["walkway"]` | `[Z1/Y2/X1/100mm]` | 透过略显陈旧的售货机玻璃极微距拍摄：黄色花生巧克力豆袋卡死在螺旋金属圈上，玻璃隐映克莱尔发愣的眼睛。 |
| **`p1_s12`** | `["Claire", "walkway"]` | `[Z5/Y2/X3/35mm]` | 外廊侧面全景：克莱尔背靠泛冷光的售货机席地坐在水泥地面，白真丝裙摆散开，双手掩面微仰苦笑。 |
| **`p1_s13`** | `["Hank", "Claire", "walkway"]` | `[Z4/Y1/X2/50mm]` | 低机位双人中景：老汉克立于敞开侧门的售货机旁，手持一字螺丝刀与黄色花生巧克力袋俯身递向坐地的克莱尔。 |
| **`p1_s14`** | `["Hank", "walkway"]` | `[Z3/Y2/X2/85mm]` | 老汉克手肘靠在青色掉漆钢管护栏上，背景是深绿老本田与暗夜碎石地，眼神敏锐微侧望向下方。 |
| **`p1_s15`** | `["Claire", "walkway"]` | `[Z2/Y2/X2/85mm]` | 紧致近景：克莱尔席地手中捏着已撕开的黄色糖袋，下颌微停、眼神瞬间警醒惊愕，冷荧光映亮瞳孔细小反光。 |
| **`p1_s16`** | `["motel lot"]` | `[Z6/Y1/X1/35mm]` | 贴近 66 号公路柏油地低机位远眺漆黑西向匝道：远处坡顶一对极其雪亮的白色现代 SUV LED 远光灯刺破黑暗。 |

---

## 四、 Stage-B：上篇 `p1_s01` – `p1_s16` `Omni 1.2 Flash` I2V 视频提示词（审图通过后使用）

> **费用预估（开拍前需用户明确批准）**：上篇 16 镜 = `120s`，`Omni 1.2 Flash 720p` 按 `3 积分/秒` 计 = **`360 积分`**（`360p` 草稿仅 **`120 积分`**）；所有视频均通过 `flow_download(quality="upscaled")` 免费超分至 `1080p`。

### `p1_s01` (`8s` · `[Z6/Y2/X1/24mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Locked-off static camera on a tripod framing the desolate desert motel at night. The vintage pink neon tube sign reading _ACANCY buzzes with subtle faint electrical flickers while soft desert night wind stirs sparse dry brush along the roadside edge and tiny distant headlights stay absent from the empty highway. Quiet howling New Mexico night wind, electrical neon hum, and a faint distant freight train horn echoing across the valley, no dialogue, no background music.
```

### `p1_s02` (`7s` · `[Z5/Y1/X2/35mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Slow steady linear dolly push-in along the dark gravel parking lot. The faded dark-green 1998 sedan rolls straight forward slowly to a gentle stop beneath the pink neon sign, then at 4.0 seconds its warm headlights click completely off, leaving the car bathed in faint pink neon reflection. Soft crunch of tires on loose desert gravel, engine idling down and shutting off, no dialogue, no background music.
```

### `p1_s03` (`8s` · `[Z4/Y1/X2/50mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Subtle handheld documentary float with tiny natural breathing sway. Standing beside the open sedan door in cold desert air, she pulls the faded denim jacket tighter around her chest as a cool breeze ripples the hem of the ivory silk skirt beneath it, then steps carefully past the car door toward the warm amber motel office glow. Soft crunching gravel footsteps and chilly desert wind, no dialogue, no background music.
```

### `p1_s04` (`7s` · `[Z4/Y2/X4/35mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Slow smooth lateral truck right inside the warm amber office past his blurred plaid shoulder in the foreground. She pushes the glass-paned entrance door steadily open, triggering a gentle swing of the tiny brass bell overhead, and steps quietly inside toward the walnut counter as the door swings softly closed behind her. Soft creak of the wooden door frame, delicate brass bell chime, faint distant country guitar radio murmur, no dialogue, no background music.
```

### `p1_s05` (`7s` · `[Z3/Y2/X2/85mm]`) — `zero camera rotation`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Locked-off static camera at eye level across the warm counter. Seated over the crossword newspaper, he slowly lifts his gaze over the rim of his reading glasses, studies the doorway quietly for two calm beats, and rests his weathered forearm lightly on the paper with a faint measured exhale. Quiet indoor room tone, soft newspaper rustle, faint ticking wall clock, no dialogue, no background music.
```

### `p1_s06` (`8s` · `[Z2/Y3/X2/85mm]`) — `zero camera rotation`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Ultra-slow steady optical push-in toward the card reader on the scratched walnut counter. Her steady five-fingered hand hovers the silver credit card one inch above the terminal slot, pauses completely still in sudden hesitation from 2.0 to 5.0 seconds, and then quietly retracts the card backward off frame toward her chest. Hushed quiet office air and faint fluorescent desk lamp hum, no dialogue, no background music.
```

### `p1_s07` (`7s` · `[Z3/Y2/X2/85mm]`) — `zero camera rotation` `[LIVE]`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Locked-off static camera at eye level in warm tungsten desk light. 0.0-1.2 s: she slips the silver card smoothly inside her small clutch purse and raises her tired hazel eyes forward with a restrained apologetic half-smile; 1.2-5.8 s: she looks across the counter and speaks quietly and clearly: "Sorry. Joint account. If I swipe it, his phone lights up." 5.8-7.0 s: her lips close gently as she lowers her gaze in quiet embarrassment. Quiet motel office room tone, clear intimate American English voice, no background music.
```

### `p1_s08` (`8s` · `[Z2/Y3/X1/100mm]`) — `zero camera rotation`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Strict top-down overhead locked-off camera looking straight down at the scratched walnut counter. Her fingertip gently slides one last silver quarter forward across the dark wood to sit beside crumpled five- and one-dollar bills and thirteen other quarters, then her hand rests calmly still beside the loose change. Crisp metallic clink of quarters settling on heavy wood, hushed warm room tone, no dialogue, no background music.
```

### `p1_s09` (`8s` · `[Z4/Y2/X3/50mm]`) `[LIVE]`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Locked-off static camera in a clean side profile two-shot across the walnut counter. 0.0-1.8 s: he gently sweeps the scattered bills and quarters toward his side of the counter with one weathered hand while sliding the brass room key numbered 4 forward to her; 1.8-6.4 s: he glances up at her calmly and speaks in a low gravelly American voice: "Close enough for government work. Ice machine's down the hall." 6.4-8.0 s: she picks up the brass key gently and nods once while he turns back slightly toward his paper. Soft sliding brass key across wood, quiet office room tone, clear American English voice, no background music.
```

### `p1_s10` (`8s` · `[Z4/Y2/X2/35mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Slow smooth lateral dolly left parallel along the covered concrete walkway, a blurred painted steel railing passing gracefully across the foreground edge for subtle depth. Standing in cool pale fluorescent glow beside the humming 1980s vending machine, she presses a worn metal button with her index finger and leans slightly forward peering through the glass door waiting for the snack to drop. Low vending compressor hum, metallic button click, faint cool night breeze, no dialogue, no background music.
```

### `p1_s11` (`7s` · `[Z1/Y2/X1/100mm]`) — `zero camera rotation`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Locked-off static macro shot pressed close to the vending machine glass. Inside, the metal spiral coil rotates half a turn with a strained metallic twitch and stops dead, leaving the bright yellow peanut candy bag wedged crookedly between the wire and the glass while her tired faintly reflected eyes blink once across the glass surface. Strained electric motor whir stopping abruptly, soft hollow plastic tap against glass, no dialogue, no background music.
```

### `p1_s12` (`8s` · `[Z5/Y2/X3/35mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Locked-off static camera in a wide side profile along the quiet walkway. 0.0-1.6 s: she delivers one brief tired kick with her sandal heel against the lower front steel panel of the vending machine; 1.6-5.2 s: exhaling, she sinks slowly straight down with her back against the illuminated machine to sit on the concrete floor, ivory silk pooling around her knees; 5.2-8.0 s: she drops her forehead briefly into her hands with a quiet helpless shuddering laugh. Hollow metal thud, whisper of silk on concrete, quiet breathless laugh, desert night air, no dialogue, no background music.
```

### `p1_s13` (`8s` · `[Z4/Y1/X2/50mm]`) `[LIVE]`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Slow gentle low-angle dolly push-in along the walkway. Holding a worn flathead screwdriver down at his side beside the swung-open vending door, he leans gently forward offering the yellow peanut candy packet toward her upturned hand. 0.8-5.6 s: he says softly in a dry gravelly American voice: "Damn thing's been robbing folks since the Reagan administration." 5.6-8.0 s: she takes the yellow bag and lets out a small tired grateful smile while he straightens up slightly. Crisp candy wrapper crinkle, gentle night breeze, clear American English voice, no background music.
```

### `p1_s14` (`7s` · `[Z3/Y2/X2/85mm]`) — `zero camera rotation`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Locked-off static camera at eye level along the walkway railing. Leaning his weathered forearm on the faded turquoise pipe rail looking quietly out toward the dark parked sedan, he turns only his eyes and chin slightly downward toward her at 1.0 s. 1.2-5.4 s: he speaks calmly in a low observant American voice: "How far back did you use that card for gas?" 5.4-7.0 s: he holds his calm steady gaze in silence waiting for her answer. Quiet desert night breeze, faint ice machine hum, clear American English voice, no background music.
```

### `p1_s15` (`7s` · `[Z2/Y2/X2/85mm]`) — `zero camera rotation`
```text
Single continuous unbroken 35mm live-action shot, no camera cuts, zero camera rotation. Ultra-slow steady linear dolly in strictly along her eyeline axis in cool vending fluorescent light. Holding the torn yellow candy bag frozen in her fingers beside her knee, her slow chewing stops abruptly at 1.2 seconds; her tired hazel eyes widen slightly and lock straight ahead in sudden silent realization, holding perfectly still through the end of the shot. Tiny wrapper crinkle cutting straight to hushed tense night air, no dialogue, no background music.
```

### `p1_s16` (`7s` · `[Z6/Y1/X1/35mm]`)
```text
Single continuous unbroken 35mm live-action shot, no camera cuts. Locked-off low asphalt-level camera staring straight down the dark straight two-lane desert highway exit ramp at night. Far along the horizon rise, blazing pure-white modern LED headlights of a full-size SUV crest the dark hill and drive straight steadily toward the camera lens, expanding smoothly in brightness until cool white glare stretches across the dry asphalt at the cliffhanger close. Quiet desert silence rising into distant rushing tires and steady engine approach, no dialogue, no background music.
```
