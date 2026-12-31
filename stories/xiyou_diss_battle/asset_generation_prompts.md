# 《西天大散伙》定制版视觉素材生图提示词手册
## 中英双语 · Stage-A（0 积分 2K 静态锁脸/锁场）与 Stage-B（动态运镜模板）

> **当前状态**：文档预备就绪，**暂未调用任何生图工具**。待收到新版修复音频并确认最终形式后，再按本手册分批生图并逐张像素质检归档至 `stories/xiyou_diss_battle/assets/`。
> **规范守则**：
> 1. 所有英文提示词严禁出现任何在世明星、演员或电影导演姓名（规避 Google Flow 肖像拦截）；
> 2. **Stage-A 静态提示词严禁混入运动动词**，专注锁定五官骨相、穿搭材质、光线色温与空间透视；
> 3. **Stage-B 动态提示词**强制 `Single continuous unbroken 35mm live-action shot, no camera cuts.` + 单一主导运镜 + `on_screen_text: false` 防模型烧录乱码字幕。

---

## 一、全局画风前缀与可切换插槽（Modular Style Prefix）

### 【默认激活槽位】电影级真人写实古装混搭街头潮牌风
- **EN**:
  ```text
  Photorealistic 35mm Kodak Vision3 500T anamorphic 16:9 widescreen live-action cinema still, East Asian underground hip-hop rap battle arena fusion of authentic ancient Chinese period craftsmanship and modern high-end streetwear, gritty lived-in textures, natural unretouched human skin pores, dramatic volumetric haze illuminated by stage spotlights, crisp anamorphic lens halation, rich natural shadows, subtle film grain, no text overlay, no watermarks.
  ```
- **CN**：电影级 35mm 柯达 Vision3 500T 变形宽银幕 `16:9` 实拍剧照质感，东方古代工艺材质与现代高端街头潮牌的地下说唱擂台跨界融合，真实未磨皮皮肤毛孔纹理，舞台追光穿透空气薄雾形成丁达尔光束，胶片轻微晕光与自然颗粒，无叠加字幕与水印。

### 【备选切换槽位】（若后续改变画风，仅替换此段前缀即可复用全部角色结构与场景机位）
- **备选 ① · 国潮赛博 3D CG 动画风**：
  ```text
  Feature-film quality stylized 3D CG animated still, 16:9 widescreen, high-craft modern Chinese mythology fused with cyberpunk streetwear, physically based fabrics and brushed metals, expressive theatrical proportions, dramatic volumetric arena rim lights, crisp subsurface scattering, no text overlay, no watermarks.
  ```
- **备选 ② · 高反差街头涂鸦国漫风**：
  ```text
  Bold high-contrast 2D graphic comic illustration, 16:9 widescreen, dynamic thick ink linework mixed with spray-paint neon street-art textures and traditional Chinese woodblock accents, dramatic cel-shading, underground rap battle poster aesthetic, no text overlay, no watermarks.
  ```

---

## 二、五位核心角色定妆提示词（中英双语）

> - **A 款（`flow_character`）**：用于在 Google Flow 中免费创建 `asset:<name>` 角色锚点。
> - **B 款（`16:9` 横版五格三视图设定板）**：左三格为正/侧/背全身，右两格为关键微表情特写，方便未来如需切 `colab_h3` 或 `gemini-media` 多图垫图接力时直接复用。

### 1. 孙悟空（`wukong`｜专属顶光：赤金火红）
- **A 款 · Flow `flow_character` (`describe`)**：
  ```text
  Photorealistic 35mm Kodak Vision3 500T cinema portrait of a fierce, sharp-featured East Asian male underground rapper in his mid-20s reimagining the Monkey King in period-meets-streetwear fashion. Subtle wild windswept dark-brown layered hair, slight golden-amber fierce irises, rugged natural skin texture, wearing a brushed antique-gold diamond-studded tight circlet headband, a matte black oversized technical utility jacket paneled with distressed amber tiger-fur trim, chunky antique brass chain-mail links layered as hip-hop necklaces, dark cargo trousers with red silk waist sash, fingerless leather gloves, resting a sleek shrunken metallic golden-ringed staff casually on one shoulder. Crimson-gold arena rim light cutting across dark moody fog, authentic live-action costume craftsmanship, no text.
  ```
  - **中文锚点**：二十多岁冷峻锐利东亚男 Rapper；微炸棕黑碎发、犀利深琥珀眼眸；镶钻做旧金箍头带、哑光黑机能夹克拼接虎皮纹滚边、锁子黄金链叠戴成嘻哈粗项链、深色工装裤束红绸腰带、露指皮手套，肩扛微缩金属金箍棒。
- **B 款 · `16:9` 横版五格角色三视图**：
  ```text
  [DEFAULT STYLE PREFIX]. Horizontal 16:9 five-panel character turnaround reference sheet on a neutral dark-slate studio cyclorama. Left three panels show exact same fierce East Asian male Monkey King streetwear rapper in full-body FRONT, SIDE PROFILE, and REAR views displaying consistent antique-gold diamond-studded headband, black tech jacket with distressed tiger-fur trim, brass chain-mail hip-hop chains, red silk sash, cargo pants, and combat boots with anatomically accurate five-fingered hands. Right two large close-up panels show two distinct expressions: top-right furious aggressive snarling rap face gripping a vintage chrome mic near lower chin; bottom-right exasperated jaw-clenched eye-roll with cheeks puffed in suppressed anger. Even neutral studio key light for wardrobe clarity, no text labels, no watermarks.
  ```

### 2. 唐僧（`tangseng`｜专属顶光：紫金佛光）
- **A 款 · Flow `flow_character` (`describe`)**：
  ```text
  Photorealistic 35mm Kodak Vision3 500T cinema portrait of a composed, aristocratic East Asian male lead in his early 30s reimagining the Tang Monk as a sharp-tongued corporate boss rapper. Ultra-clean closely shaved bald head with subtle natural scalp texture, sleek thin gold-rimmed round eyeglasses, calm calculating dark eyes, wearing a tailored ivory-white ribbed turtleneck sweater and sharp slim charcoal blazer draped asymmetrically under an ornate crimson-and-gold brocade monastic kasaya cloak, a strand of modern matte-black electronic prayer beads around his left wrist, holding a slim matte-black vintage remote control with a single glowing red button in one five-fingered hand. Royal purple-and-gold overhead volumetric spotlight, realistic silk embroidery texture, no text.
  ```
  - **中文锚点**：三十出头清冷腹黑东亚男主理人；光头真实头皮纹理、细边金丝圆框眼镜；白高领针织配修身炭黑西装，外斜披繁复红金织锦袈裟，左手腕缠现代电子佛珠，手持带红按钮的「紧箍咒遥控器」。
- **B 款 · `16:9` 横版五格角色三视图**：
  ```text
  [DEFAULT STYLE PREFIX]. Horizontal 16:9 five-panel character turnaround reference sheet on a neutral dark-slate studio cyclorama. Left three panels show the exact same bald East Asian male Tang Monk streetwear boss in full-body FRONT, SIDE PROFILE, and REAR views showing gold-rimmed glasses, white turtleneck, slim charcoal blazer, crimson-gold embroidered brocade kasaya draped across one shoulder, electronic black prayer beads, tailored trousers, and polished leather boots with natural five-fingered hands. Right two close-up panels: top-right cold sneering condescending smirk adjusting glasses; bottom-right flustered blushing humiliated expression with slight steamy fog inside eyeglasses lenses and tight closed lips. Even studio key light, no text labels, no watermarks.
  ```

### 3. 猪八戒（`bajie`｜专属顶光：霓虹骚粉）
- **A 款 · Flow `flow_character` (`describe`)**：
  ```text
  Photorealistic 35mm Kodak Vision3 500T cinema portrait of a charismatic heavyset East Asian male comic funk rapper in his early 30s reimagining Zhu Bajie in flamboyant street fashion. Expressive grinning round face with subtle rosy cheeks and faint stylized prosthetic boar-like nose bridge and subtle ear tips while remaining grounded photorealistic live-action, tinted rose-gold sunglasses perched jauntily, wearing an unbuttoned black silk vintage floral camp-collar shirt over a fitted black tank, massive thick gold medallion chain necklace, dark pleated wide-leg trousers with embroidered pig-cloud belt, resting a sleek blackened-steel nine-tooth rake across his broad shoulder like an electric bass guitar. Vibrant neon hot-pink disco rim light, authentic sweat sheen and silk reflections, no text.
  ```
  - **中文锚点**：三十岁出头微胖油滑喜剧男 Rapper；电影级写实微特化立体鼻头与耳型（绝不廉价塑料感）、玫瑰金墨镜；敞怀黑丝绸暗花衬衫内搭黑背心、硕大“天蓬”大金链、阔腿裤，肩扛九齿钉耙如电贝斯。
- **B 款 · `16:9` 横版五格角色三视图**：
  ```text
  [DEFAULT STYLE PREFIX]. Horizontal 16:9 five-panel character turnaround reference sheet on a neutral dark-slate studio cyclorama. Left three panels show the exact same heavyset East Asian male Zhu Bajie streetwear rapper in full-body FRONT, SIDE PROFILE, and REAR views displaying consistent facial features, rose-gold sunglasses, unbuttoned black floral silk shirt, chunky gold medallion chain, wide-leg dark trousers, sneakers, and natural five-fingered hands. Right two close-up panels: top-right cocky cheeky wide grin singing playfully; bottom-right shocked wide-eyed frozen panic with tiny baked flatbread crumbs resting near the corner of his mouth. Even studio key light, no text labels, no watermarks.
  ```

### 4. 沙僧（`shaseng`｜专属顶光：流沙青雷）
- **A 款 · Flow `flow_character` (`describe`)**：
  ```text
  Photorealistic 35mm Kodak Vision3 500T cinema portrait of a towering muscular broad-shouldered East Asian male heavy-bass rapper in his late 30s reimagining Sha Wujing as an exhausted blue-collar powerhouse. Stoic square jaw, short cropped dark beard stubble, deep weary eyes under heavy brows, wearing a faded olive-canvas patched heavy-duty utility work vest over a distressed charcoal thermal henley, oversized dark carved wooden skull-bead hip-hop neck chain draped across his chest, weathered work trousers and heavy steel-toe boots, a crumpled white plastic work badge lanyard clipped to his chest pocket, gripping a massive weathered black-iron carrying pole wrapped with old paper seals. Cold cyan-thunder rim light carving gritty dust and sweat on skin, no text.
  ```
  - **中文锚点**：三十七八岁魁梧压迫感东亚壮汉；方颌胡茬、深邃疲惫重眉；旧橄榄帆布补丁重型工装马甲、硕大深色雕花骷髅木质佛珠粗链、工装裤与钢头靴，胸前挂皱巴工牌绳，单手紧握贴满旧封条的八百斤玄铁扁担。
- **B 款 · `16:9` 横版五格角色三视图**：
  ```text
  [DEFAULT STYLE PREFIX]. Horizontal 16:9 five-panel character turnaround reference sheet on a neutral dark-slate studio cyclorama. Left three panels show the exact same towering muscular East Asian male Sha Wujing workwear rapper in full-body FRONT, SIDE PROFILE, and REAR views showing patched olive utility vest, charcoal henley, giant dark carved skull-bead necklace, work badge lanyard, cargo pants, steel-toe boots, and natural five-fingered hands. Right two close-up panels: top-right stoic deadpan blank-stare expression enduring silence; bottom-right explosive raging roar with flared neck veins and eyes locked fiercely forward under harsh cyan light. Even studio key light, no text labels, no watermarks.
  ```

### 5. 白龙马 DJ（`bailongma_dj`｜高台吃瓜控场）
- **A 款 · Flow `flow_character` (`describe`)**：
  ```text
  Photorealistic 35mm Kodak Vision3 500T cinema portrait of a sleek aloof East Asian male electronic DJ in his mid-20s reimagining the White Dragon Horse. Effortlessly cool textured silver-white layered hair with subtle delicate translucent white dragon-horn hairpiece studs nestled near his temples, dark mirrored rectangular DJ sunglasses, silver over-ear monitor headphones resting around his neck, wearing an iridescent pearl-white cropped bomber jacket with subtle embroidered dragon-scale sleeves over a sleek black knit tee. Cool cyan-and-silver booth reflection light against blurred arena sparks, natural live-action cinema realism, no text.
  ```
  - **中文锚点**：二十多岁冷酷高颜值银白发男 DJ；发间隐现精致半透白龙角饰件、深色矩形墨镜、颈挂银色监听耳机、珠光白短款刺绣龙鳞飞行员夹克，坐镇高台电古筝混音台。

---

## 三、四大同空间“母版锁透视”纯空镜提示词（`16:9` · 0 人物）

> **工程规范**：先文生第 1 张 `loc_01_octagon_stage_master.png` 母版空镜，后续 4 色灯光变体与 `loc_04` 狼藉散伙版**一律上传母版做图生图（img2img）**，100% 锁死八角铁笼、盘龙立麦、音箱与顶部霓虹牌位置零跳轴！

### 1. `loc_01_octagon_stage_master.png`（八角擂台主唱区 · 中性基准母版）
```text
[DEFAULT STYLE PREFIX]. Completely empty uninhabited underground Chinese rap battle octagon cage arena viewed from a low-angle 16:9 widescreen hero position looking slightly center-left. Black matte rubber octagon stage floor inlaid with subtle distressed gold auspicious-cloud lines, heavy chain-link steel cage fencing wrapping the perimeter, two black stage wedge monitor speakers along the front lip, and a single ornate carved-bronze dragon chrome vintage standing microphone at center stage. Overhead truss holds a glowing glitchy neon-tube Chinese signboard reading "西天取经项目组". Low swirling dry-ice stage fog, warm amber and cool slate architectural bounce light, zero people, zero text overlays other than the overhead sign, no watermarks.
```

#### 同机位 4 色灯光变体（基于 `loc_01` 母版做 img2img，锁死几何透视）
- **`loc_01_wukong_crimson.png`（悟空赤金火红）**：`Keep the exact camera angle, octagon stage floor, bronze dragon standing microphone, monitors, steel cage, and overhead sign from the reference image. Transform all overhead volumetric spotlights strictly to blazing crimson-red and molten amber-gold concert beams slashing through thick swirling dry-ice haze. Zero people.`
- **`loc_01_tangseng_purple.png`（唐僧紫金佛光）**：`Keep the exact same stage geometry and camera crop from the reference image. Transform all overhead spotlights strictly to regal royal-purple and sacred pale-gold cathedral beams casting symmetrical dramatic floor pools. Zero people.`
- **`loc_01_bajie_pink.png`（八戒霓虹骚粉）**：`Keep the exact same stage geometry and camera crop from the reference image. Lower a sparkling mirrored disco ball above the mic and transform all lighting strictly to vibrant neon hot-pink, magenta, and cyan retro club beams flaring across the fog. Zero people.`
- **`loc_01_shaseng_cyan.png`（沙僧流沙青雷）**：`Keep the exact same stage geometry and camera crop from the reference image. Extinguish warm ambient lights into near darkness, leaving only one piercing cold cyan-white overhead spotlight beam striking straight down onto the center microphone amidst dense dusty haze and faint electric-blue rim glow. Zero people.`

### 2. `loc_02_vip_roast_sofa_zone.png`（台下右侧 · VIP 挨骂破皮沙发候场席）
```text
[DEFAULT STYLE PREFIX]. Completely empty uninhabited side-ringside VIP waiting corner located immediately to the right beneath the elevated octagon rap stage, framed at eye level facing slightly right with the elevated stage edge glowing softly from the upper-left off-frame. A worn distressed dark-brown tufted leather three-seater sofa surrounded by strapped antique wooden travel trunks, coiled black XLR audio cables, metal barricade fence, and scattered plastic water bottles. Directional stage spill light rakes diagonally from upper-left onto the scuffed leather cushions while the steel cage background falls into dark atmospheric bokeh. Zero people, no text overlays, no watermarks.
```

### 3. `loc_03_dj_booth_monster_cage.png`（擂台后方高台 · 白龙马电古筝 DJ 台与看台）
```text
[DEFAULT STYLE PREFIX]. Completely empty uninhabited elevated DJ booth perched behind an underground Chinese rap battle steel cage arena. Center console features a modern backlit Pioneer-style DJ turntable mixer seamlessly fused with a sleek electric-black wooden guzheng zither instrumented with glowing pickup strips and patch cables. Surrounding chain-link fencing and industrial brick walls glow with dim amber and magenta bokeh bulbs, thick stage smoke drifting across the booth lip. Zero people, no readable brand logos, no text overlays, no watermarks.
```

### 4. `loc_04_wrecked_stage_outro.png`（散伙尾声 · 基于 `loc_01` 母版锁透视的狼藉空镜）
```text
Keep the exact same octagon stage geometry, steel cage fence, speakers, and wide camera perspective from the reference image loc_01_octagon_stage_master. Transform the arena into an exhausted post-battle aftermath: the standing microphone lies toppled on the floor, splintered wooden luggage trunks sit cracked open across the stage surrounded by scattered ancient scrolled paper sheets, crumbled flatbread crumbs, torn printed reports, and settled golden confetti dust drifting through dim cool morning-blue emergency work lights. On the overhead truss, the original sign flickers dimly dark while a sharp glowing crimson neon stamp banner beside it reads "今日正式散伙". Zero people, no watermarks.
```

---

## 四、五大高敏中文梗道具 2K 精修提示词（`gemini-media` Nano Banana 3）

> 对汉字清晰度要求极高的特写道具，建议交由 `gemini-media`（`gemini_image_generate`，`2K`，`16:9` 或 `4:3`）生成，产出后必须用 `read_file` 逐字检查汉字无错漏。

| 文件名 | 对应镜号 | 核心道具中文要求与英文 prompt |
| :--- | :---: | :--- |
| **`prop_01_inspection_and_dossier.png`** | `s14, s15, s20` | 叠得半米高的泛黄《大唐取经闯祸检查报告》与红印绸面《大唐编制通关文牒》<br>EN: `Photorealistic 35mm macro cinema still on a dark scuffed leather sofa beside arena stage bokeh: a towering half-meter stack of slightly crumpled aged cream paper incident reports topped with a bold printed Chinese header "大唐取经闯祸检查报告", next to a formal crimson silk-bound folded official passport booklet embossed in gold reading "大唐编制通关文牒" stamped with a crisp vermilion seal. Dramatic purple-gold rim light, natural paper fibers, no watermarks.` |
| **`prop_02_headband_remote_megaphone.png`** | `s07, s21, s41` | 带红色 `MAX` 旋钮的「紧箍咒遥控器」& 镀金扩音大喇叭<br>EN: `Photorealistic 35mm close-up studio prop shot on dark rubber arena matting: a sleek retro-industrial matte-black handheld wireless volume controller featuring one prominent brushed-red rotary dial knob clearly labeled "MAX" with tiny Chinese label "紧箍咒", resting beside a glossy slightly scratched gold-plated handheld electric megaphone bullhorn. Crisp purple-gold specular highlights, shallow depth of field, no watermarks.` |
| **`prop_03_bajie_phone_and_abacus.png`** | `s09, s36` | 弹出红叹号「高翠兰已开启好友验证」的智能手机 & 崩断散珠的老式木算盘<br>EN: `Photorealistic 35mm macro still on weathered dark leather sofa cushion: left side shows a scratched modern smartphone screen brightly illuminated displaying a stark white chat alert card with a crisp red exclamation icon and clean Chinese text "高翠兰已开启好友验证"; right side shows a shattered antique dark-rosewood Chinese wooden abacus split across its middle frame with glossy loose wooden beads scattered across the leather. Moody neon-pink side light, no watermarks.` |
| **`prop_04_shaseng_badge_and_pole.png`** | `s11, s30, s37` | 皱巴「取经全勤奖（奖金0元）」工牌 & 贴封条八百斤玄铁行李扁担<br>EN: `Photorealistic 35mm cinematic close-up prop shot resting on scuffed black arena floor: a crumpled scratched clear-plastic conference lanyard ID badge displaying clean Chinese printed text "取经全勤奖" and beneath it "奖金0元", lying beside the heavy textured forged black-iron end of an ancient luggage carrying pole wrapped in peeling weathered cream paper seals, faint dust sparks in cold cyan rim light, no watermarks.` |
| **`prop_05_kidnap_vip_led_sign.png`** | `s33, s34` | 妖怪看台手持发光灯牌「妖怪绑架唐僧 VIP 畅享年卡（今日第8次）」<br>EN: `Photorealistic 35mm live-action concert still photographed from across a dark underground cage fence in smoky cyan haze: blurred silhouette hands of mischievous grinning concert spectators hold aloft a bright glowing rectangular amber-and-red LED fan signboard displaying bold crisp glowing Chinese characters reading "妖怪绑架唐僧 VIP 畅享年卡 今日第8次". Authentic LED pixel bloom and lens halation, cinema depth of field, no watermarks.` |

---

## 五、Stage-B 动态运镜模板 & 本地 FFmpeg `[2K-MOTION]` 卡点配方

### 1. Google Flow I2V Stage-B 提示词模板（`on_screen_text: false`）

- **模板 A · 台上主唱抓麦快嘴律动（例：`s04`）**：
  ```text
  Single continuous unbroken 35mm live-action shot, no camera cuts. Low-angle subtle handheld documentary push-in swaying gently to a heavy hip-hop beat. Anchored on the crimson-gold octagon stage, the Monkey King rapper leans aggressively forward over his bronze dragon standing microphone, holding the mic grille close across his lower face while nodding sharply on beat and slamming the tip of his metallic golden staff once onto the stage floor, kicking up a crisp shower of tiny amber sparks and swirling red-lit dry ice fog. Punchy bass vibration ambience, no dialogue, no background music, no subtitles.
  ```
- **模板 B · 极速右甩台下破防反应（例：`s05`）**：
  ```text
  Single continuous unbroken 35mm live-action shot, no camera cuts. Starts on the crimson-lit stage rapper pointing fiercely toward the right frame edge, then executes a crisp fast horizontal whip-pan camera move straight right into the worn brown leather sofa below the stage where the bald monk boss sits holding a stainless thermos cup; stunned as two fashionable spectators blow heart gestures outside the background cage fence, his trembling hand slightly splashes hot water over the rim while his glasses flash sharply. Realistic crowd cheer roar, no dialogue, no background music, no subtitles.
  ```
- **模板 C · 沙僧重砸铁担 360° 爆发 / 终极慢动作高潮（例：`s43`）**：
  ```text
  Single continuous unbroken 35mm live-action slow-motion shot, no camera cuts. Wide low-angle static-to-slight-pull-back framing the entire octagon steel cage arena. The towering workwear warrior leaps high downward slamming his massive black-iron carrying pole forcefully onto the center rubber floor; wooden luggage trunks burst open in a dramatic shockwave of fluttering ancient paper scrolls, crumbs, golden sparks, and backlit dust clouds as the three other rappers stumble backward off their feet in mid-air surprise. Deep sub-bass impact thud and roaring crowd gasps, no dialogue, no background music, no subtitles.
  ```

### 2. 本地 FFmpeg `[2K-MOTION]` 四类免费卡点滤镜配方（Stage-C 使用）

| 动效代号 | 视觉效果 | 推荐参数区间 | 典型适用镜号 |
| :--- | :--- | :--- | :--- |
| **`Whip-Pan Right`** | 高速水平动态模糊 + 向右切入缓停（模拟实拍甩镜切台下挨骂者） | `0.18–0.28s` 水平 `avgblur=sizeX=32:sizeY=1` + 横向偏移 ease-out | `s15, s35, s36` |
| **`Crash-Zoom`** | 轴向指数急推（卡重鼓点瞬间猛怼破防微表情或道具文字） | `zoompan` 从 `1.0×` 在 `0.25s` 内指数急推至 `1.38×` 并缓hold微移 | `s06, s07, s10, s11, s18, s21, s33, s37` |
| **`Dutch-Punch`** | 荷兰角微倾冲击 + 轻微色散 RGB 抖动（滑稽讽刺/情绪暴怒踩拍） | 瞬间旋转 `±4°` 回弹 `0°` + `rgbashift` `±3px` 持续 3 帧 | `s08, s23, s25, s27, s38` |
| **`Bass-Shake`** | 808 重低音衰减震屏（配合战鼓、翻白眼、灯牌暴击与散伙齐喊） | `crop` 窗口叠加指数衰减 `sin(t*55)*12px` 随机微震 `0.3s` | `s02, s16, s34, s44` |
