# 《一碗红烧牛肉面的“大案”》—— 定制版视觉素材生图提示词手册

本手册已根据你放入的两张**咕咕嘎嘎实拍原图**完成 **100% 实拍特征校准**：
1. **已为你清洗并生成两张无手机黑边标准垫图**（保留原文件未删）：
   - [gugugaga_ref_01_finger.png](file:///Users/quanxingxiao/workspace/cineforge/stories/gugugaga_beef_noodles/assets/characters/source/gugugaga_ref_01_finger.png)（已裁掉原截图上下黑边与底部横条，竖小胖食指奶凶讲道理表情）
   - [gugugaga_ref_02_thinking.png](file:///Users/quanxingxiao/workspace/cineforge/stories/gugugaga_beef_noodles/assets/characters/source/gugugaga_ref_02_thinking.png)（灰绿毛衣托腮点太阳穴苦恼思考表情）
   - **生咕咕嘎嘎三视图时，请务必上传这两张清洗后的无黑边 PNG 作为主体参考垫图**，避免手机黑边污染生图模型！
2. **全片画风已直接焊入每条提示词（无需手动替换前缀）**：统一锁定为与咕咕嘎嘎原图严丝合缝的 **「1990年代中国 35mm 胶片真人写实电影质感（Kodak Vision3 500T）」**，复制即用。
3. **头身比精准校准**：严格锁定咕咕嘎嘎为 **3.5岁圆润幼童（约3.5头身小豆丁身材、贴头皮细软小毛寸露饱满大脑门、奶膘圆脸、微蹙小八字眉、黑葡萄大圆眼、下抿小樱桃嘴、短胖小肉手）**，彻底杜绝“幼童脸配8岁瘦长身体”的大头违和感。

> **关于后续视频渲染后端的提前提醒**：
> 由于全片采用**超写实真人电影风**，后续进入视频渲染阶段时：
> - 走 **Google Colab GPU（`colab_h3` MiniMax-H3）**：本地真人三视图可 **100% 零限制直传**；
> - 走 **火山引擎 API（`volcengine` Seedance 2.5）**：火山接口对真人脸图片有隐私校验，届时只需把真人角色图上传至火山方舟私有素材库换取 `asset://` ID 即可使用。

---

## 零、 4 位配角“AI 选角定妆参考图”（共 4 张 · `1:1` 高清正面肖像 · 存入 `assets/characters/source/`）

> **为什么配角也推荐先让 AI 生一张单人定妆照，再去生三视图？**
> 直接从文字一步生成“正侧背+多表情三视图”，像素会被 4~5 个小人平分，五官不够精细且正侧脸容易微漂；而采用**「导演选角两步法」**——先用 AI 文生一张 `1:1` 高清正面半身定妆照（满意即锁脸，不满意几秒重抽），再把这张定妆照作为垫图去生三视图和换装版，**效果和咕咕嘎嘎有原图垫图一样稳！**
> *(注：场景空镜和道具图本身就是单张基准图，直接按后文提示词一步文生图即可，无需前置参考图。)*

### 0-1. 青年警察小张 · 选角定妆参考图
- **保存路径**：`assets/characters/source/officer_zhang_ref.png`
- **操作方式**：AI 文生图（`1:1` 方形高清肖像）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影演员定妆肖像照，柯达Vision3 35mm胶片真实人像摄影，85mm定焦镜头，真实细腻亚洲青年皮肤肌理，1:1构图。一位24岁的1998年中国基层年轻男片警（小张）胸部以上正面半身肖像：清爽干净的黑色短碎发，眉眼阳光帅气又带着邻家大哥哥的憨厚温和感，嘴角带着自然温暖的浅笑，眼神清澈真诚。身穿1990年代末中国老式浅蓝色长袖衬衣式警服，系深蓝色领带与简洁肩章，不戴警帽。纯净浅灰色摄影棚无缝背景，柔和均匀自然光，高清五官细节，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema actor casting portrait, shot on Kodak Vision3 35mm film, 85mm prime lens, authentic natural Asian young man skin texture, 1:1 square framing. Chest-up front portrait of a 24-year-old Chinese neighborhood police officer in 1998: neat short black hair, sunny handsome features with a warm gentle brotherly charm, natural warm slight smile, clear sincere dark eyes. Wearing a vintage late-1990s light-blue long-sleeve police uniform shirt with a dark navy tie and simple dark shoulder epaulettes, bareheaded without cap. Clean solid light-gray studio backdrop, soft even natural lighting, crisp facial detail, no text, no watermark.

### 0-2. 老所长老王 · 选角定妆参考图
- **保存路径**：`assets/characters/source/chief_wang_ref.png`
- **操作方式**：AI 文生图（`1:1` 方形高清肖像）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影演员定妆肖像照，柯达Vision3 35mm胶片真实人像摄影，85mm定焦镜头，真实细腻中年皮肤纹理，1:1构图。一位52岁的1998年中国小城派出所老所长（老王）胸部以上正面半身肖像：浓眉国字脸，黑色短发两鬓自然微白，眼角与法令纹深刻真实，眼神如老刑警般犀利威严、不怒自威，但眉宇间透着一身正气与心疼孩子的长辈慈祥。身穿规整的1990年代浅蓝色长袖衬衣式警服，系深蓝领带，不戴警帽。纯净浅灰色摄影棚无缝背景，柔和均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema actor casting portrait, shot on Kodak Vision3 35mm film, 85mm prime lens, authentic aging skin texture, 1:1 square framing. Chest-up front portrait of a 52-year-old veteran Chinese police station chief in 1998: square face, thick dark eyebrows, short hair naturally graying at the temples, deep realistic facial lines, sharp authoritative detective gaze with underlying grandfatherly warmth and integrity. Wearing a neat 1990s light-blue long-sleeve police uniform shirt and dark navy tie, no cap. Clean solid light-gray studio backdrop, soft even lighting, no text, no watermark.

### 0-3. 妈妈 · 选角定妆参考图
- **保存路径**：`assets/characters/source/mom_ref.png`
- **操作方式**：AI 文生图（`1:1` 方形高清肖像）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影演员定妆肖像照，柯达Vision3 35mm胶片真实人像摄影，85mm定焦镜头，真实自然皮肤肌理，1:1构图。一位30岁的1998年中国普通城镇年轻母亲胸部以上正面半身肖像：烫着极具90年代生活气息的微卷齐耳短发，素颜感五官清秀干练，眼神里透着典型的中国式“刀子嘴豆腐心”严母慈母气质。身穿暖米色细碎花翻领长袖衬衣。纯净浅暖灰色摄影棚无缝背景，柔和均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema actress casting portrait, shot on Kodak Vision3 35mm film, 85mm prime lens, authentic natural skin texture, 1:1 square framing. Chest-up front portrait of a 30-year-old young Chinese mother in 1998: nostalgic ear-length soft wavy permed short hair, unadorned pretty yet sharp and capable maternal features, classic strict-on-the-outside tender-on-the-inside Chinese mom aura. Wearing a warm beige small-floral collared long-sleeve blouse. Clean solid light warm-gray studio backdrop, soft even lighting, no text, no watermark.

### 0-4. 爸爸 · 选角定妆参考图
- **保存路径**：`assets/characters/source/dad_ref.png`
- **操作方式**：AI 文生图（`1:1` 方形高清肖像）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影演员定妆肖像照，柯达Vision3 35mm胶片真实人像摄影，85mm定焦镜头，真实自然皮肤肌理，1:1构图。一位32岁的1998年中国普通年轻工薪父亲胸部以上正面半身肖像：规整的三七分黑色短发，鼻梁上架着一副90年代标志性的黑色粗框方形近视眼镜，表面故作严肃端着家长架子，但眼神里透着老实温和与一点喜剧憨怂感。身穿深铁灰色90年代翻领拉链夹克衫，内搭浅蓝灰格子衬衫。纯净浅灰色摄影棚无缝背景，柔和均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema actor casting portrait, shot on Kodak Vision3 35mm film, 85mm prime lens, authentic skin texture, 1:1 square framing. Chest-up front portrait of a 32-year-old Chinese working-class father in 1998: neat side-parted short black hair, wearing iconic 1990s thick black-rimmed rectangular eyeglasses, putting on a mildly stern dad face that betrays a gentle timid comedic warmth underneath. Wearing a vintage dark charcoal-gray collared zip-up windbreaker jacket over a light blue-gray plaid shirt. Clean solid light-gray studio backdrop, soft even lighting, no text, no watermark.

---

## 一、 核心角色三视图设定图（共 8 张 · `16:9` 横版 · 存入 `assets/characters/`）

### 1. 主角咕咕嘎嘎 · A款：幼儿园放学背黄书包版
- **保存路径**：`assets/characters/gugugaga_schoolbag.png`
- **操作方式**：**双图参考 / 主体一致生图**（同时传入 `assets/characters/source/gugugaga_ref_01_finger.png` 与 `gugugaga_ref_02_thinking.png`）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，细腻真实人类皮肤肌理，16:9横版构图。**严格保持参考图中3.5岁中国小萌娃的面部五官、饱满大脑门、贴头皮细软黑褐超短小毛寸发型、两颊鼓鼓的奶膘苹果肌圆脸、乌黑透亮的大圆眼、微蹙的小八字眉与粉嫩下抿的奶凶小嘴完全一致**，约3.5头身圆滚滚小豆丁幼童体态，短短胖胖的小肉手。服装：内搭浅灰绿色粗针圆领毛衣，外穿1990年代复古红白拼色宽松小运动夹克园服（拉链拉至胸口露出灰绿毛衣圆领）、深蓝色宽松小运动长裤、白色魔术贴小童鞋，双肩背着一个圆鼓鼓的旧式亮黄色帆布迷你小书包。画面从左至右依次排列同一小萌娃的：全身正面自然站姿、全身侧面站姿、全身背面站姿（清晰展示背后的亮黄色小书包），最右侧附两张面部半身特写（一幅复刻竖起一根短胖小食指、微蹙眉头严肃讲道理的奶凶表情；一幅大眼睛亮晶晶咽口水的馋嘴表情）。纯净浅暖灰摄影棚无缝背景，柔和均匀自然平光，无强烈阴影，无任何文字、字母、标尺线或水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, shot on Kodak Vision3 35mm film, authentic natural skin texture, 16:9 widescreen layout. Strictly preserve the exact face, chubby milk-fat cheeks, high rounded forehead, ultra-short soft dark buzz-cut baby hair, big glossy dark eyes, serious slightly furrowed brows, and tiny downward-pursed pouty lips of the 3.5-year-old Chinese toddler boy from the reference images, authentic chubby 3.5-head-tall toddler proportions with short plump little hands. Wardrobe: a pale sage-green chunky knit crew-neck sweater layered under a vintage 1990s red-and-white colorblock zip-up toddler tracksuit jacket zipped halfway, loose dark navy sweatpants, small white velcro sneakers, wearing a plump vintage bright-yellow canvas mini backpack on both shoulders. Left to right: full-body front view, full-body side view, full-body back view showing the yellow mini backpack, plus two close-up portraits on the right (one holding up a single chubby index finger with a serious furrowed-brow expression; one starry-eyed hungry craving look). Clean solid light warm-gray seamless studio backdrop, soft even lighting, no text, no labels, no watermark.

### 2. 主角咕咕嘎嘎 · B款：居家无书包版
- **保存路径**：`assets/characters/gugugaga_home.png`
- **操作方式**：**图生图 / 主体参考**（传入刚生成的 `gugugaga_schoolbag.png` + `gugugaga_ref_02_thinking.png`）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，16:9横版构图。**严格保持参考图中同一位3.5岁小毛寸奶膘圆脸中国小萌娃的五官头身比，以及身上的浅灰绿圆领毛衣内搭、90年代红白拼色运动小夹克外套、深蓝小运动裤、白色小童鞋完全一致，彻底摘除背上的黄色小书包（双肩无书包、无肩带）**。从左至右依次排列：全身正面站姿、全身侧面站姿、全身背面站姿（完整展示红白拼色小外套背部），最右侧附两张半身表情特写（一幅复刻一只小胖手托腮、另一只小胖手食指点太阳穴小脑门的深沉苦恼表情；一幅歪着小脑袋得意挑眉的狐假虎威表情）。纯净浅暖灰无缝背景，柔和均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, Kodak Vision3 35mm film aesthetic, 16:9 layout. Strictly keep the exact same 3.5-year-old chubby buzz-cut Chinese toddler boy's face, proportions, sage-green crew-neck sweater under the 1990s red-and-white tracksuit jacket, dark navy sweatpants, and white toddler sneakers from the reference image, completely removing the yellow backpack (no backpack, no shoulder straps). Left to right: full-body front view, full-body side view, full-body back view showing the clean back of the red-and-white jacket, plus two close-up portraits on the right (one resting right cheek in one chubby hand while touching temple with the other index finger in deep toddler contemplation; one smug triumphant raised-eyebrow expression). Clean solid light warm-gray backdrop, soft even lighting, no text, no watermark.

### 3. 青年警察小张 · A款：值班室脱帽版
- **保存路径**：`assets/characters/officer_zhang_indoor.png`
- **操作方式**：**图生图 / 主体参考**（传入 `assets/characters/source/officer_zhang_ref.png` 锁脸；也可直接文生图）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，真实亚洲青年皮肤肌理，16:9横版构图。**严格保持参考图中24岁中国年轻男片警（小张）的面部五官与清爽黑色短碎发完全一致**，五官阳光俊朗又带着邻家大哥哥的温和憨厚气质，身形挺拔匀称。身穿1990年代末中国老式浅蓝色长袖衬衣式警服（配深蓝色领带与简洁深色肩章，衬衣下摆规整扎进腰带）、深藏青色警用西裤、黑色牛皮鞋，**不戴警帽**。画面从左至右依次排列：全身正面自然站姿、全身侧面站姿、全身背面站姿，最右侧附两张面部特写（一幅眼神温柔宠溺的治愈笑容，一幅忍俊不禁哭笑不得的松一口气表情）。纯净浅灰色摄影棚无缝背景，均匀柔和自然光，无任何文字、徽章乱码字或水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, shot on Kodak Vision3 35mm film, authentic natural skin texture, 16:9 layout. A 24-year-old young Chinese neighborhood police officer in 1998, neat short black hair, sunny handsome face with a warm gentle brotherly charm, lean upright build. Wearing a vintage late-1990s light-blue long-sleeve police uniform shirt tucked into dark navy uniform trousers, dark navy tie, simple dark shoulder epaulettes, black leather shoes, bareheaded without cap. Left to right: full-body front view, full-body side view, full-body back view, plus two facial close-ups on the right (one warm affectionate gentle smile, one amused relieved chuckle). Clean solid light-gray studio backdrop, soft even lighting, no text, no watermark.

### 4. 青年警察小张 · B款：外勤上门戴大檐警帽版
- **保存路径**：`assets/characters/officer_zhang_capped.png`
- **操作方式**：**图生图 / 主体参考**（传入刚生成的 `officer_zhang_indoor.png` 锁脸！）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，16:9横版构图。**严格保持参考图中同一位24岁中国青年警察小张的面部五官、身形以及浅蓝色长袖衬衣警服、深蓝领带、深藏青警裤完全一致，仅在头顶佩戴一顶规整的1990年代深藏青色大檐警帽（黑色漆皮帽檐）**。从左至右依次排列：戴警帽全身正面站姿、全身侧面站姿、全身背面站姿，最右侧附一张电影感半身特写（他用右手两根手指潇洒地轻轻推起黑色警帽檐，嘴角歪起一抹看穿一切、散漫又护短的帅气微笑）。纯净浅灰色无缝背景，柔和均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, Kodak Vision3 35mm film aesthetic, 16:9 layout. Strictly keep the exact same 24-year-old young Chinese police officer's face, build, and 1990s light-blue long-sleeve police shirt, navy tie, and dark navy trousers from the reference image, now wearing a matching 1990s dark navy peaked police cap with a black visor. Left to right: full-body front view, full-body side view, full-body back view, plus a half-body close-up on the right tipping his cap visor slightly up with two fingers while flashing a cool, knowing, protective crooked smirk. Clean solid light-gray backdrop, soft even lighting, no text, no watermark.

### 5. 老所长老王 · 标准三视图
- **保存路径**：`assets/characters/chief_wang.png`
- **操作方式**：**图生图 / 主体参考**（传入 `assets/characters/source/chief_wang_ref.png` 锁脸；也可直接文生图）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，16:9横版构图。**严格保持参考图中52岁中国小城派出所老所长（老王）的浓眉国字脸、两鬓微白短发与深刻法令纹五官完全一致**，眼神如老刑警般犀利威严，但骨子里透着正气与心疼孩子的长辈慈祥。身穿规整的1990年代浅蓝色长袖衬衣式警服（深蓝领带、简洁肩章）、深藏青色警裤、擦得乌亮的黑皮鞋，不戴警帽。从左至右依次排列：全身正面沉稳站姿、全身侧面站姿、全身背面站姿，右侧附两张特写（一幅浓眉紧锁犀利审视的威严表情，一幅手持90年代白底红边旧搪瓷茶缸凝重思索的半身特写）。纯净浅灰色无缝背景，柔和均匀光线，无任何文字或水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, shot on Kodak Vision3 35mm film, authentic aging skin detail, 16:9 layout. A 52-year-old veteran Chinese police station chief in 1998, square face, thick dark eyebrows, short hair graying at the temples, deep facial lines, authoritative detective gaze with underlying grandfatherly warmth. Wearing a neat 1990s light-blue long-sleeve police shirt, dark navy tie, dark navy uniform trousers, polished black leather shoes, no cap. Left to right: full-body front view, full-body side view, full-body back view, plus two close-ups on the right (one stern furrowed-brow questioning look, one half-body shot holding a vintage white-and-red chipped enamel tea mug). Clean solid light-gray studio backdrop, even lighting, no text, no watermark.

### 6. 妈妈 · A款：居家格子围裙版
- **保存路径**：`assets/characters/mom_apron.png`
- **操作方式**：**图生图 / 主体参考**（传入 `assets/characters/source/mom_ref.png` 锁脸；也可直接文生图）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，16:9横版构图。**严格保持参考图中30岁中国年轻母亲的五官与微卷齐耳短发完全一致**，素颜感五官清秀干练，典型的中国式“刀子嘴豆腐心”年轻妈妈气质。身穿暖米色细碎花翻领长袖衬衣、深褐色直筒长裤、居家深色布鞋，腰间系着一条蓝白细格子棉布围裙。从左至右依次排列：全身正面站姿、全身侧面站姿、全身背面站姿，右侧附两张面部特写（一幅叉腰严肃训话的表情，一幅额头微汗、强装温柔和蔼的模范母亲慈祥假笑表情）。纯净浅暖灰无缝背景，柔和均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, Kodak Vision3 35mm film texture, 16:9 layout. A 30-year-old young Chinese mother in 1998, nostalgic ear-length soft wavy permed short hair, natural unadorned pretty yet strict maternal features. Wearing a warm beige small-floral collared long-sleeve blouse, dark brown straight trousers, indoor cloth shoes, with a blue-and-white checkered cotton apron tied around her waist. Left to right: full-body front view, full-body side view, full-body back view, plus two facial close-ups on the right (one strict lecturing expression, one awkwardly polite forced cheerful smile with slight nervous sweat). Clean solid light warm-gray backdrop, even lighting, no text, no watermark.

### 7. 妈妈 · B款：去幼儿园办公室开衫版
- **保存路径**：`assets/characters/mom_school.png`
- **操作方式**：**图生图 / 主体参考**（传入刚生成的 `mom_apron.png` 锁脸！）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，16:9横版构图。**严格保持参考图中同一位30岁微卷短发年轻妈妈的面部五官、发型以及内搭的暖米色细碎花衬衣、深褐色直筒长裤完全一致，摘除腰间的格子围裙，在碎花衬衣外穿一件得体的90年代深酒红色V领针织毛衣开衫，脚穿黑色低跟皮鞋**。从左至右依次排列：全身正面站姿、全身侧面站姿、全身背面站姿，右侧附一张焦急冤枉、连连摆手解释的面部特写。纯净浅暖灰无缝背景，均匀自然光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, Kodak Vision3 35mm film aesthetic, 16:9 layout. Strictly keep the exact same 30-year-old wavy-haired young Chinese mother's face, hairstyle, beige floral blouse, and dark brown trousers from the reference image; remove the apron, layer a neat 1990s burgundy V-neck knit cardigan over the blouse, and wear low black leather shoes. Left to right: full-body front view, full-body side view, full-body back view, plus an anxious flustered explaining facial close-up on the right. Clean solid light warm-gray backdrop, even lighting, no text, no watermark.

### 8. 爸爸 · 标准三视图
- **保存路径**：`assets/characters/dad.png`
- **操作方式**：**图生图 / 主体参考**（传入 `assets/characters/source/dad_ref.png` 锁脸；也可直接文生图）
- **中文提示词（直接复制）**：
  > 1990年代中国年代电影写实人物设定板，柯达Vision3 35mm胶片真实摄影质感，16:9横版构图。**严格保持参考图中32岁戴黑色粗框方形眼镜、三七分短发中国年轻父亲的面部五官完全一致**，平时在家爱端着严肃家长的架子，一遇警察立刻秒怂冒汗，极具生活喜剧反差感。身穿深铁灰色90年代老式翻领拉链夹克衫（微敞露出里面的浅蓝灰格子衬衫）、深灰色宽松西裤、黑色旧皮鞋。从左至右依次排列：全身正面站姿、全身侧面站姿、全身背面站姿，右侧附两张面部特写（一幅推着黑框眼镜故作冷峻威严的表情，一幅黑框眼镜滑到鼻梁中间、满头大汗尴尬陪笑求饶的喜剧表情）。纯净浅灰色无缝背景，柔和均匀光线，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema character turnaround sheet, shot on Kodak Vision3 35mm film, 16:9 layout. A 32-year-old Chinese father in 1998, neat side-parted short black hair, wearing iconic 1990s thick black-rimmed rectangular eyeglasses, projecting a faux-stern dad posture that instantly melts into timid flustered panic. Wearing a vintage dark charcoal-gray collared zip-up windbreaker jacket slightly open over a light blue-gray plaid shirt, loose dark gray slacks, worn black leather shoes. Left to right: full-body front view, full-body side view, full-body back view, plus two facial close-ups on the right (one pseudo-stern glare, one sweating nervously with black glasses slipping down his nose and an awkward pleading smile). Clean solid light-gray backdrop, even lighting, no text, no watermark.

---

## 二、 电影级纯空镜场景基准图（共 6 张 · `16:9` 宽画幅 · 存入 `assets/scenes/`）

> **注意**：全部采用 90 年代 35mm 胶片电影实景美术，且**画面中绝对无人（Empty set plate）**，保证合成时角色干净纯粹。

### 1. 90年代小城傍晚老街巷与低处泡面海报墙
- **保存路径**：`assets/scenes/street_poster_dusk.png`
- **中文提示词（直接复制）**：
  > 1990年代中国怀旧电影宽银幕实景空镜剧照，柯达Vision3 500T 35mm电影胶片拍摄，35mm定焦镜头浅景深，16:9画幅，**画面中完全无人**。暮春傍晚的小城青砖老街巷，斑驳的砖墙、水泥电线杆与高大的法国梧桐树枝叶。画面中景右侧的青砖墙面**偏低位置（约一米高，适合三四岁幼童平视仰望的高度）**，贴着一张色彩浓郁饱满、边角微微卷起的90年代大红色方便面宣传画（画面中心是一大碗热气腾腾、铺满大块红烧牛肉与翠绿葱花的牛肉面写实插画，干净复古，不要出现杂乱变形小字）。街角远处停着一辆老式二八大杠黑自行车。低角度金色落日余晖斜穿过树叶，在石板路与墙面投下温暖琥珀色光斑与细微浮尘，电影质感拉满，无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese nostalgic cinema widescreen empty location plate, shot on Kodak Vision3 500T 35mm film, 16:9 aspect ratio, completely uninhabited, zero people. A quiet 1990s small-town Chinese brick alleyway at golden hour sunset, weathered brick walls, utility poles, plane tree branches. Pasted at toddler eye-level (about 1 meter high) on the mid-right brick wall is a vibrant vintage 1990s crimson-red instant noodle poster featuring a rich appetizing illustration of a steaming bowl of braised beef noodles with slightly curled corners (clean graphic, no garbled text). A vintage black 1990s bicycle leans against a distant corner wall. Low golden-amber sunlight filters through leaves casting warm dappled light and dust motes, authentic 35mm film grain, no watermark.

### 2. 咕咕嘎嘎家·暖光客餐厅（餐桌主视角，供第 03 镜与第 23 镜首尾镜像）
- **保存路径**：`assets/scenes/home_dining_warm.png`
- **中文提示词（直接复制）**：
  > 1990年代中国家庭电影宽银幕室内实景空镜剧照，柯达Vision3 500T 35mm电影胶片拍摄，小津安二郎式低机位正面对称电影构图，16:9画幅，**画面中完全无人**。温馨朴素的1998年中国普通城镇家属楼客餐厅：画面正中央是一张油漆温润的老式方形木餐桌，桌旁围着三把木凳（其中一把木凳上绑着一个厚实的碎花布小坐垫，专为三岁半幼童加高准备）；餐桌正上方垂下一盏散发温暖橘黄光晕的玻璃罩吊灯。背景墙下半截刷着90年代经典的浅豆绿色墙裙，上方白灰墙挂着一本厚手撕日历与圆形挂钟，靠墙木餐边柜上摆着搪瓷杯和玻璃调料罐，右侧厨房门框挂着半透珠帘。温润醇厚的钨丝灯琥珀色电影布光，浓郁人间烟火气，无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese family cinema interior empty set plate, shot on Kodak Vision3 500T 35mm film, Ozu-inspired low-angle symmetrical composition, 16:9 widescreen, no people. A warm modest 1998 Chinese apartment dining area: center frame sits a worn wooden square dining table with three wooden stools (one stool topped with a thick floral fabric booster cushion for a toddler), lit from above by a warm amber glass pendant lamp. Background wall features pale sage-green painted lower wainscoting, a vintage tear-off wall calendar and clock on white plaster, a wooden sideboard with enamel mugs and jars, and a beaded curtain in the kitchen doorway. Rich nostalgic tungsten film lighting, lived-in 90s texture, no watermark.

### 3. 咕咕嘎嘎家·客厅沙发与深绿铁防盗门视角
- **保存路径**：`assets/scenes/home_living_door.png`
- **中文提示词（直接复制）**：
  > 1990年代中国家庭电影宽银幕室内实景空镜剧照，柯达Vision3 500T 35mm电影胶片拍摄，16:9画幅，**画面中完全无人**。与餐桌同属一套1998年中国家属楼住宅的客厅侧（同样是浅豆绿半高墙裙配白墙、水磨石地面与温暖橘黄色钨丝灯光）。画面左侧至中央摆放着90年代经典木扶手布艺三人沙发（沙发靠背铺着洁白的钩花蕾丝巾），沙发前是一张压着透明玻璃板的老式木茶几；沙发角落矮柜上放着一只插着塑料迎春花的瓷花瓶；画面右侧是通往走廊的深墨绿色老式铁皮防盗门（门上有黄铜旋钮暗锁与猫眼）。空间纵深真实自然，电影级暗部层次与琥珀暖光，无人物无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema interior empty set plate, shot on Kodak Vision3 500T 35mm film, 16:9 widescreen, no people. The living room side of the same 1998 Chinese apartment (matching pale sage-green lower wall wainscoting, terrazzo floor, warm tungsten lighting). Left-to-center sits a vintage wooden-armrest fabric sofa topped with white crocheted lace doilies, a glass-topped wooden coffee table in front, and a porcelain vase on a corner stand. On the right stands the heavy dark-green painted metal apartment entrance security door with a brass deadbolt latch and peephole. Rich cinematic depth and moody warm domestic lighting, no watermark.

### 4. 城南派出所玻璃大门外景（黄昏蓝调冷暖反差）
- **保存路径**：`assets/scenes/police_gate_bluehour.png`
- **中文提示词（直接复制）**：
  > 1990年代中国电影宽银幕建筑外景实景空镜剧照，柯达Vision3 500T 35mm电影胶片拍摄，16:9画幅，**画面中完全无人**。日落后黄昏蓝调时刻（Blue Hour）的1990年代中国小城基层派出所大门口。两三级水泥台阶之上，是两扇老式深棕色木框透明玻璃双开门（其中一扇微微虚掩留出一道缝隙），门旁白砖墙上挂着一块柔和发光的白底蓝边老式竖版灯箱牌（极简干净，不要杂乱变形文字）。室外街巷笼罩在静谧微凉的深青蓝色暮色中，而透明玻璃门内的值班室透出格外温暖醇厚的橘黄色台灯光芒，冷暖光影在门前台阶上交汇，极具叙事电影张力，无人物无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema exterior empty location plate at twilight blue hour, shot on Kodak Vision3 500T 35mm film, 16:9 widescreen, no people. Entrance of a modest 1990s small-town Chinese neighborhood police station. Worn concrete steps lead up to vintage dark-brown wood-framed clear glass double doors slightly ajar by a narrow gap, with a softly glowing minimalist vintage vertical white-and-blue lightbox plaque mounted on the wall beside the door (no garbled text). Cool tranquil twilight-blue outdoor street atmosphere contrasting richly against cozy warm golden-orange tungsten light spilling through the glass doors from the duty room inside. Cinematic color contrast, no watermark.

### 5. 派出所值班室内景（绿罩台灯与长条木椅）
- **保存路径**：`assets/scenes/police_duty_room.png`
- **中文提示词（直接复制）**：
  > 1990年代中国电影宽银幕室内实景空镜剧照，柯达Vision3 500T 35mm电影胶片拍摄，16:9画幅，**画面中完全无人**。1998年中国小城老派出所值班室内部：画面中景偏左是一张厚重磨旧的深棕色木办公桌，桌上亮着一盏经典的绿玻璃罩黄铜台灯，放着老式黑色按键座机电话与牛皮纸值班登记簿；桌前右侧靠墙摆放着一条擦得温润发亮的老式长条木靠背椅；后方靠墙立着灰绿色铁皮文件柜，窗外是深蓝色的静谧夜色。绿罩台灯与室内暖光营造出温柔安心的电影光影层次，无人物无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema interior empty set plate, shot on Kodak Vision3 500T 35mm film, 16:9 widescreen, no people. Inside a cozy 1998 small-town Chinese police station duty room at evening: a sturdy worn dark-brown wooden office desk mid-left illuminated by a classic emerald-green glass banker's lamp, vintage black landline telephone, and paper duty logbook; across on the right against the wall sits a long polished wooden bench; olive-gray metal filing cabinets stand against the back wall with deep blue evening sky outside the window. Warm comforting tungsten film lighting, authentic 90s texture, no watermark.

### 6. 90年代红星幼儿园·园长办公室（百叶窗戏剧条纹光）
- **保存路径**：`assets/scenes/school_office_blinds.png`
- **中文提示词（直接复制）**：
  > 1990年代中国电影宽银幕室内实景空镜剧照，柯达Vision3 500T 35mm电影胶片拍摄，16:9画幅，**画面中完全无人**。1998年中国小城老式幼儿园园长办公室，具有黑色幽默侦探片反差感的戏剧光影：侧面高窗挂着半拉的米色旧百叶窗，午后强烈的金色阳光穿过百叶窗缝隙，在深色长木办公桌、木椅与水磨石地面上切割出明暗交错的平行光束，光束中微尘轻浮。墙面下半截是90年代标志性的暗绿色油漆墙裙，墙角柜子上摆着一排小红花奖状本与一台老式手风琴，后方是一扇带玻璃亮窗的棕红色旧木门通往走廊。电影级景深与光影张力，无人物无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema interior empty set plate, shot on Kodak Vision3 500T 35mm film, 16:9 widescreen, no people. A 1998 Chinese town kindergarten principal's office lit with dramatic film-noir-style afternoon golden sunbeams slicing through venetian blinds, casting crisp parallel stripes of warm light and shadow across a wooden office desk, wooden chairs, and terrazzo floor with floating dust motes. Classic 90s dark-green painted lower wall wainscoting, a wooden cabinet in the corner holding a vintage accordion and small red paper flower awards, and a reddish-brown vintage wooden door in the background. Rich cinematic contrast, no watermark.

---

## 三、 核心年代叙事道具设定图（共 3 张 · `16:9` · 存入 `assets/props/`）

### 1. 90年代掉漆大红铁皮暖水壶
- **保存路径**：`assets/props/prop_red_thermos.png`
- **中文提示词（直接复制）**：
  > 1990年代中国电影写实道具摄影设定图，柯达35mm胶片质感，16:9横构图，浅暖灰纯净摄影棚背景。一只极具1998年中国年代生活质感的掉漆大红色铁皮外壳暖水壶（老式开水瓶）：饱满浓郁的正红色烤漆壶身带有真实的轻微磕碰掉漆痕迹与淡金色传统暗纹，银色铝制壶肩与弯折提梁把手，瓶口塞着老式黄褐色软木塞。画面并排展示正面与四分之三侧面两个角度，金属与软木材质极其真实，柔和自然布光，无任何文字标签或水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema hero prop sheet, Kodak 35mm film texture, 16:9 layout on a clean solid light warm-gray backdrop. A vintage 1998 Chinese crimson-red painted tin-shell thermos flask with authentic subtle paint chips and faint gold floral motif, brushed aluminum shoulder and carry handle, plugged with a classic tapered cork stopper. Presented side-by-side in front view and three-quarter view, tactile realistic materials, soft studio lighting, no text, no watermark.

### 2. 90年代经典大红包装“红烧牛肉面”（纸碗装 + 整箱装）
- **保存路径**：`assets/props/prop_beef_noodles.png`
- **中文提示词（直接复制）**：
  > 1990年代中国电影写实道具摄影设定图，柯达35mm胶片质感，16:9横构图，浅暖灰纯净背景。1990年代经典大红配金边包装的“红烧牛肉方便面”写实道具组合：左侧是一个封口完整的大红色瓦楞纸箱整箱装（箱体印有红烧牛肉面图案与复古红金装饰条纹，**不要出现任何真实注册商标或易乱码的细小文字**）；右侧是一只同款大红色大号圆纸碗装泡面，锡纸金箔碗盖掀开一半，露出里面浸泡在浓郁琥珀色红油牛肉汤里的金黄卷曲面条、大块炖牛肉粒与翠绿葱花，正飘起真实的白色热蒸汽。色彩醇厚诱人，电影微距摄影质感，无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema hero prop sheet, Kodak 35mm film macro aesthetic, 16:9 layout on a clean light warm-gray backdrop. Vintage 1990s crimson-red and gold instant braised beef noodles prop set: on the left, a sealed full red corrugated cardboard carton printed with an appetizing beef noodle bowl photograph and classic red-gold stripes (clean prop graphic, no real brand logos or garbled small text); on the right, a matching large red paper noodle bowl with its foil lid peeled halfway back, revealing curly golden noodles, braised beef chunks, and green scallions in glossy rich red-amber broth with gentle white steam rising. Appetizing photorealistic detail, no watermark.

### 3. 90年代老式竹柄鸡毛掸子
- **保存路径**：`assets/props/prop_feather_duster.png`
- **中文提示词（直接复制）**：
  > 1990年代中国电影写实道具摄影设定图，柯达35mm胶片质感，16:9横构图，浅暖灰纯净背景。一根1990年代中国家庭常见的传统手工竹柄鸡毛掸子：下半截是摩挲得温润发亮的黄褐色细长老竹竿手柄（尾端系着一小圈旧红绳），上半截密实缠绕捆扎着蓬松油亮的深棕褐色与古铜色公鸡羽毛。斜向完整展示全貌，羽毛纹理与竹节质感真实清晰，柔和摄影棚平光，无文字无水印。
- **English Prompt**:
  > Photorealistic 1990s Chinese cinema hero prop sheet, Kodak 35mm film texture, 16:9 layout on a clean light warm-gray backdrop. A traditional 1990s Chinese household feather duster: a smooth polished slender natural bamboo rod handle with a small red cord loop at the tail, tightly bound along the upper half with fluffy glossy dark-brown and copper rooster feathers. Full-length diagonal view, crisp realistic feather and bamboo textures, soft studio lighting, no text, no watermark.

---

## 四、 素材归档位置速查表

当你（或由我调用内置生图智能体）生成完素材后，按以下文件名放入对应目录即可正式进入 `storyboard.json` 组装阶段：

- **已就绪清洗垫图（直接拿去垫图生咕咕嘎嘎）**：
  - `stories/gugugaga_beef_noodles/assets/characters/source/gugugaga_ref_01_finger.png`
  - `stories/gugugaga_beef_noodles/assets/characters/source/gugugaga_ref_02_thinking.png`
- **4 位配角选角定妆参考图（4 张，先用 AI 文生锁脸 → `stories/gugugaga_beef_noodles/assets/characters/source/`）**：
  - `officer_zhang_ref.png`、`chief_wang_ref.png`、`mom_ref.png`、`dad_ref.png`
- **角色三视图（8 张 → `stories/gugugaga_beef_noodles/assets/characters/`）**：
  - `gugugaga_schoolbag.png`、`gugugaga_home.png`
  - `officer_zhang_indoor.png`、`officer_zhang_capped.png`
  - `chief_wang.png`、`mom_apron.png`、`mom_school.png`、`dad.png`
- **电影场景空镜（6 张，直接文生图即可 → `stories/gugugaga_beef_noodles/assets/scenes/`）**：
  - `street_poster_dusk.png`、`home_dining_warm.png`、`home_living_door.png`
  - `police_gate_bluehour.png`、`police_duty_room.png`、`school_office_blinds.png`
- **年代核心道具（3 张，直接文生图即可 → `stories/gugugaga_beef_noodles/assets/props/`）**：
  - `prop_red_thermos.png`、`prop_beef_noodles.png`、`prop_feather_duster.png`

---

## 五、 33 镜导演精剪版·防串色增补素材（已全部归档就位 · 4 张）

> 以下 4 张增补高清图（`2688x1512`）已归档至 `assets/scenes/` 与 `assets/props/` 并正式接入 `storyboard.json`：

### 1. 【推荐新增 #1】幼儿园办公室门外·阳光水磨石走廊空镜（供 `shot_15, 20, 21` 使用）
- **保存路径**：`assets/scenes/school_corridor_sunlit.png`（建议以 `assets/scenes/school_office_blinds.png` 作为材质与年代风格垫图，16:9 无人空镜）
- **English Prompt**:
  > Empty 1998 Chinese small-town kindergarten indoor corridor outside the principal's office, 16:9 wide architectural still, no people. Speckled gray-white terrazzo stone floor, dark-green painted lower wall wainscoting with subtle age wear and off-white plaster upper wall matching the reference image. On the right wall stands the closed weathered reddish-brown wooden office door with a frosted upper glass pane and vintage brass latch. On the left corridor wall, tall wooden windows fitted with beige venetian blinds cast crisp parallel golden-amber afternoon sunbeams and shadow stripes across the terrazzo floor with floating dust motes. Authentic 1998 Kodak 250D 35mm film photography, natural practical daylight, subtle film grain, no watermark.

### 2. 【推荐新增 #2】城南派出所门口·晴朗午后暖阳版空镜（供 `shot_12` 昼夜跳切蒙太奇使用）
- **保存路径**：`assets/scenes/police_gate_sunny.png`（务必以 `assets/scenes/police_gate_bluehour.png` 图生图保持建筑 100% 一致，16:9 无人空镜）
- **English Prompt**:
  > Exact same 1998 Chinese neighborhood police station entrance from the reference image—identical three concrete steps, metal handrails, dark wood-framed clear glass double doors half-open, blue "光明路 24号" plate, vertical "公安派出所" sign (unlit in daytime), and parked vintage black bicycle—transposed to bright, warm golden late-afternoon sunlight on a clear 1998 day, no people. Slanting warm afternoon sun casts crisp natural tree-branch shadows across the white exterior wall and concrete steps, clear pale-blue afternoon sky, natural shaded interior visible through the open glass door. Authentic 1998 Kodak 250D 35mm film still, organic film grain, no watermark.

### 3. 【可选新增 #3】家用瓷碗“煎荷包蛋+青菜升级版红烧牛肉面”（供 `shot_32` 餐桌大结局使用）
- **保存路径**：`assets/props/prop_home_egg_noodles.png`（16:9 浅暖灰背景道具图）
- **English Prompt**:
  > 1990s Chinese home-cooked bowl of instant braised beef noodles served in a vintage white porcelain bowl with a subtle traditional floral rim, isolated on a clean neutral warm-gray studio backdrop, 16:9. Rich amber-red beef broth, curly wheat noodles, tender braised beef cubes, lovingly topped with one golden crispy-edged sunny-side-up fried egg and two fresh blanched green bok-choy stalks, delicate wisps of white steam rising, a pair of home bamboo chopsticks resting beside the bowl. Authentic 35mm film prop reference, natural food texture, no watermark.

### 4. 【可选新增 #4】家用素白瓷碗“清汤青菜豆腐”（供 `shot_05` 与 `shot_32` 形成首尾镜像对比）
- **保存路径**：`assets/props/prop_veggie_soup.png`（16:9 浅暖灰背景道具图）
- **English Prompt**:
  > Modest 1990s Chinese household white porcelain bowl filled with plain clear vegetable soup containing a few pieces of green bok-choy and plain white tofu cubes in clear light broth, a pair of plain wooden chopsticks resting beside it, isolated on a clean neutral warm-gray studio backdrop, 16:9. Thin subtle steam, authentic 35mm film prop reference, unretouched realistic food texture, no watermark.
