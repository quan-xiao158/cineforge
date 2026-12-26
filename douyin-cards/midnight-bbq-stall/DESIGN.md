# 深夜滋滋烤串摊 · DESIGN.md

Surface: both（兴趣卡 OpenCard + 兴趣卡落地页 MicroApp，个人页作品 `cardType=post`）
任务与核心交互：卡面 10 秒「炭火烤 3 串」火候挑战（点串翻面 / 撒孜然 / 刷秘制酱 / 提前出炉 → 食客点评结算）；落地页承接为完整「深夜大排档营业」经营玩法（多波食客点单、4–6 串并行微操、Fever、升级、图鉴、称号墙）。
运行形态：纯客户端，`server_deploy_mode: none`（`status --runtime` 已确认 `deployPolicy.deployMode=none`），持久化全部用本地存储，不请求任何外站或业务接口，不使用 WebView / iframe。

---

## 视觉方向

一句话目标：**深夜街口的一方炭火烤炉——深靛蓝夜色里，暖橙炭火把烤串照得油亮发光，复古红灯笼与旧木招牌框住画面；手绘质感插画 + 高对比精致排版，像一张会冒烟的深夜美食海报。**

核心关键词：炭火光 · 油星 · 烟雾 · 红灯笼 · 旧木纹 · 深夜靛蓝。

- **主视觉**：卡面第一眼是一台俯视 3/4 角度的铸铁炭火烤炉，炉膛里炭块暗红发亮，炉架上横躺 3 串招牌烤串（五花肉、爆浆年糕、焦香掌中宝），串上油光、炉口飘烟。烤炉 + 烤串占卡面 Body 的 **60–70% 高度**，宽度贴满内框，是绝对主角；不是角落小图或缩略图。
- **构图**：上—中—下三段，中部为主。上：一行细窄 HUD（左倒计时大数字、中连击、右唯一的「去开摊」入口胶囊）直接压在底板上；中：烤炉主体图铺满 Body 宽度，3 串烤串作为独立可点对象**叠在炉架前景**，每串下方贴一条火候条；炭火呼吸光晕在烤炉图**后方**、烟雾与油星粒子在烤串**前方**，形成「光晕 → 烤炉 → 烤串 → 烟/油星」四层前后景。下：一排调料动作按钮（撒孜然 / 刷秘制酱 / 提前出炉），木质暗面按钮 + 位图道具图标。
- **背景利用**：宿主 9:16 背景（深夜街口烧烤摊：红灯笼、木招牌、远处霓虹散景，底部 30% 为低纹理深靛蓝）在卡面四周露出约 8–12px 边缘与顶部宿主区；Widget 底板为**半透明烟熏深靛**（`--widget-bg: rgba(14,16,38,0.80)`），让背景灯笼暖光隐约透出。底板内**不再套任何二级大圆角面板**：HUD、烤炉、动作区直接落在底板上，用 1px 暖色分隔线、留白和明暗区分层级。
- **标题与关键字**：
  - 倒计时与得分用 `DIN Alternate` 粗数字，暖金 `#FFC46B`，加 `text-shadow: 0 2px 0 #6B2408, 0 0 10px rgba(255,122,26,.55)` 形成「炭火描边 + 外发光」。
  - 结算称号（如「炭火之神」）用 `DouYin Sans` 2rem，暖金字 + 深棕硬投影（`0 2px 0 #5A1E06`）+ 橙色外发光，两侧各一条 24px 渐隐金线做「招牌横幅」感。
  - 动作按钮字 `DouYin Sans` 1rem，主操作（提前出炉 / 去开摊营业）为炭火橙底 `#FF7A1A` + 深棕字 `#2A1206`；次操作为木色暗面 `rgba(58,32,20,.86)` + 米白字。
  - 禁止系统默认字体 + 纯色白字做高光文字；禁止 emoji 充当图标或主体。
- **高光动效**（仅 transform / opacity）：
  1. **翻面**：点串 → `scaleX 1 → 0`（120ms ease-in）切换正反面贴图 → `scaleX 0 → 1`（140ms ease-out），同时串下方迸出 6 颗油星（`translate(±18px, -24px)` + `opacity 1→0`，420ms）。
  2. **出炉揭晓**：结算层 `opacity 0→1 + scale .86→1`（280ms, cubic-bezier(.2,.9,.3,1.2)），称号字 `scale 1.25→1` 延迟 120ms 落定，食客头像 `translateY 12px→0` 轻弹。
  3. 常驻氛围：炭火光晕 `opacity .55↔.9` 1.6s 循环；3 缕烟 `translateY 0→-40px + opacity .5→0` 1.8s 错峰循环；撒孜然 = 金色粉粒 12 颗下落 500ms；刷酱 = 斜向高光条 `translateX -100%→100%` 600ms 扫过串身。
- **记忆点**：**「双面火候」——每串都要看着火候条翻面，焦糊时会真的变黑冒黑烟，结算由一位深夜食客当面点评并授予称号（炭火之神 / 爆汁小能手 / 黑炭雕塑家）。**

禁止项：层层圆角套娃、每块一张卡、廉价 emoji 堆砌、大面积蓝紫渐变、玻璃拟态、示例文案/占位图。

---

## 素材清单

统一美术语言（所有生图 Prompt 共用）：`warm hand-painted night street-food illustration, gouache + ink texture, deep indigo night (#121633) with glowing amber charcoal light (#FF7A1A / #FFC46B), vintage red paper lanterns (#D7262E), weathered wooden signboards, rich food gloss, soft rim light from below (charcoal), consistent 3/4 top-down view for food & grill, NO text, NO letters, NO logos, NO watermarks`。

透明底素材按 `transparent-assets.md` 生成幕布 + 本地抠图：食物/道具类用**品红幕 #FF00FF**（避免葱花、茄子等绿色被抠掉），烤炉与食客用**绿幕 #00B140**。所有临时文件放 `.tmp/`，转存后只保留 URL 映射。

| ID | 用途 / 消费位置 | 比例 / 生图尺寸 | 显示尺寸 | 透明 | 朝向 / 锚点 | 目标文件 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `bg-hero` | 宿主 `CardBackgroundUrl`（走 `asset card-background` 生成 9:16） | 16:9 · 2560×1440 | 整张 Feed 底图 | 否 | 中心偏下为烧烤摊与红灯笼，四周铺满，底部为低纹理深靛蓝 | `.tmp/hero.png` | 可用 |
| `app-icon` | 项目图标（`publish config --icon`，不写进代码） | 1:1 · 1024×1024 | 200×200 可辨 | 否 | 居中一串油亮烤串斜跨 + 背后红灯笼 + 炭火光，深靛蓝底 | `.tmp/icon.png` | 可用 |
| `grill-stage` | 卡面中部主视觉烤炉；落地页营业关卡烤炉底座 | 16:10 · 1600×1000 | 卡面宽 100%（≈319px），高随槽高等比 | 是（绿幕） | 俯视 3/4，炉架水平居中，炉膛炭火可见，炉架上方留空放烤串 | `.tmp/grill.png` | 可用 |
| `stall-front` | 落地页首屏主图（深夜烤串摊门面：红灯笼、空白木招牌、炭炉冒烟、小马扎） | 3:4 · 1536×2048 | 落地页宽 100% 首屏上半 | 否 | 摊位居中，招牌区域保持**空白木板**（文字由代码叠加） | `.tmp/stall-front.png` | 可用 |
| `skewers-raw` | 7 种食材**生**态串图（卡面 3 串初始/翻面另一面；落地页烤炉） | 16:9 · 2560×1440 四宫格×2（4 列 2 行，7 格 + 1 空格） | 卡面单串 ≈64×200px，落地页 ≈48×150px | 是（品红幕） | 竖直竹签、食材在上 2/3、签柄朝下，统一基线与宽度，彼此不跨格 | `.tmp/skewers-raw.png` → 切 `skewer-<id>-raw.png` | 可用 |
| `skewers-golden` | 7 种食材**金黄烤熟**态串图（油亮、焦边、点缀孜然/酱汁） | 同上 | 同上 | 是（品红幕） | 与 raw 同格位、同构图、同尺寸，便于原位切换 | `.tmp/skewers-golden.png` → 切 `skewer-<id>-golden.png` | 可用 |
| `customers-happy` | 5 位食客**满意**表情胸像（卡面结算点评；落地页点单/出餐夸赞） | 16:9 · 2560×1440 五等分横排 | 卡面结算 72–140px，落地页 64px | 是（绿幕） | 正面略侧 3/4 胸像，头顶留安全边，统一肩线 | `.tmp/customers-happy.png` → 切 `customer-<id>-happy.png` | 可用 |
| `customers-angry` | 5 位食客**不满/吐槽**表情胸像（卡面低分结算；落地页耐心耗尽） | 同上，格位与 happy 一一对应 | 同上 | 是（绿幕） | 同上 | `.tmp/customers-angry.png` → 切 `customer-<id>-angry.png` | 可用 |
| `props-icons` | 8 枚道具/升级位图图标：孜然罐、辣椒罐、秘制酱刷、出餐盘、红灯笼招牌、备长炭炉、秘制蘸料台、铜钱金币 | 16:9 · 2560×1440 四宫格×2（4 列 2 行） | 卡面按钮 20px；落地页 24–56px | 是（品红幕） | 正面 3/4，主体占格 70%，留裁切安全边 | `.tmp/props.png` → 切 `icon-<id>.png` | 可用 |

格位映射（切图必须按此顺序，左→右、上→下）：

- `skewers-raw` / `skewers-golden`：`pork` 五花肉 · `wing` 鸡中翅 · `ricecake` 爆浆年糕 · `shrimp` 蒜蓉大虾 / `eggplant` 烤茄子 · `mantou` 焦香馒头片 · `gizzard` 焦香掌中宝 · （空格）
- `customers-*`：`driver` 老周 · `coder` 小林 · `blogger` 阿糖 · `runner` 阿杰 · `auntie` 王阿姨
- `props-icons`：`cumin` · `chili` · `brush` · `plate` / `lantern` · `stove` · `sauce` · `coin`

**焦糊态不单独生图**：在 golden 贴图上叠加 CSS `filter: brightness(.35) saturate(.4)`（若 Lynx 不支持 filter，则叠一层 `rgba(20,12,10,.72)` 同形遮罩）+ 黑烟粒子。**生态 → 鲜嫩**用 raw 贴图叠 30% 暖橙色调层过渡；≥70 切 golden 贴图。

资源映射位置（URL 只写这里，DESIGN.md 不记 URL）：

- 兴趣卡：`opencard/src/assets/manifest.ts`（card-dev 创建，`export const ASSETS = { 'grill-stage': 'https://…', 'skewer-pork-raw': 'https://…', … }`，key 即上表 ID / 切图名）
- 落地页：`src/assets/manifest.ts`（landing-dev 创建，同一 key 约定）
- `bg-hero` → `feed/feed-card.json` 的 `CardBackgroundUrl` + `PrimaryColor`（architect 写）；`app-icon` → `publish config`（art-assets 写）。

代表素材先行：先生成 `skewers-golden` 并在 64×200px 实际尺寸下核对可辨性，再批量生成其余串图与食客。

---

## OpenCard 主题 token（写入 `opencard/src/app.css` `:root`）

面板材质：**烟熏深靛半透明底板**，与 `CardBackgroundUrl` 的深靛夜色同色相，透出背景灯笼暖光；交互项为旧木暗面，选中/主操作为炭火橙实色。

```css
--widget-bg: rgba(14,16,38,0.80);
--widget-border: rgba(255,170,90,0.28);
--widget-shadow: 0 8px 24px rgba(0,0,0,0.45);
--text-primary: #FFF4E2;
--text-secondary: rgba(255,236,214,0.84);
--text-tertiary: rgba(255,226,196,0.64);
--text-quaternary: rgba(255,226,196,0.42);
--text-disabled: rgba(255,226,196,0.30);
--text-inverse: #2A1206;
--line-primary: rgba(255,170,90,0.60);
--line-default: rgba(255,220,180,0.16);
--line-subtle: rgba(255,220,180,0.08);
--bg-primary: rgba(255,140,50,0.22);
--bg-default: rgba(255,255,255,0.07);
--bg-subtle: rgba(255,255,255,0.04);
--item-bg: rgba(58,32,20,0.86);
--item-border: rgba(255,170,90,0.24);
--item-text: #FFF4E2;
--item-selected-bg: #FF8A2A;
--item-selected-border: #FFC46B;
--item-selected-text: #2A1206;
--result-bg: rgba(18,10,8,0.86);
--result-border: rgba(255,196,107,0.45);
--cta-bg: #FF7A1A;
--cta-fg: #2A1206;
--status-warning: #FFC23D;
--status-success: #7BD88F;
--status-info: #6FB7FF;
--status-error: #FF4D3D;
--status-success-bg: rgba(123,216,143,0.18);
--status-success-border: rgba(123,216,143,0.60);
--status-error-bg: rgba(255,77,61,0.18);
--status-error-border: rgba(255,77,61,0.60);
```

业务局部色（火候条，卡面与落地页共用）：生 `#E9B7A6` · 鲜嫩 `#FFB25B` · 金黄黄金区 `#FFC23D`（带 `0 0 8px rgba(255,194,61,.7)` 发光）· 焦糊 `#3A2A24`。品牌辅色：灯笼红 `#D7262E`、炭火橙 `#FF7A1A`、余烬金 `#FFC46B`、夜靛 `#121633`、木棕 `#5A3420`。

可读性组合：米白 `#FFF4E2` on `rgba(14,16,38,.80)` ≥ 12:1；深棕 `#2A1206` on `#FF7A1A` ≥ 6:1；选中项深棕 on `#FF8A2A` ≥ 6:1。success / error 同时用文案（「黄金火候」「烤糊了」）+ 火候条位置表达，不只靠颜色。

---

## OpenCard（兴趣卡卡面）

Layout: 无（按 widget 最小骨架自定义；不套 Test/Vote 等示例）
Components: `button`（仅参考按钮层级与按压反馈，路径 `.agents/skills/douyin-interest-card-design/assets/component/button/example.tsx`、`example.css`）
宿主边界：宿主已展示标题「深夜烤串火候大师」与底部按钮「开摊营业」，卡内**不重复标题**，不做宿主底部按钮。

### 分区

```text
widget-root（唯一底板，padding 10px 12px，圆角 12px）
  widget-header   HUD：左「10.0s」倒计时（DIN 大数字）· 中 连击 ×N · 右 唯一落地页入口胶囊「去开摊 ›」
  widget-body     烤炉舞台（唯一接收余高，挂 __lynx_timing_actual_fmp）
                    层 1 炭火光晕（径向橙色，opacity 呼吸）
                    层 2 grill-stage 烤炉图（宽 100%，aspectFit，底部对齐）
                    层 3 3 串烤串（横向等分三列，竖直摆在炉架上，可点击翻面）+ 每串下方火候条 + 食材名
                    层 4 烟雾 / 油星 / 孜然金粉 / 酱汁高光 粒子
  widget-footer   动作区：撒孜然 · 刷秘制酱 · 提前出炉（idle 态为单个主按钮「点火开烤」）
```

结算态时 Body 内容替换为结算层（同一 Body 内状态切换，不弹宿主弹窗），Header 的入口胶囊隐藏、改由结算层主按钮承担（**任何状态下卡内落地页入口恰好 1 个**）。

### 状态与交互

| 状态 | 主要内容 | 交互区 | 动作 | 可见反馈 |
| --- | --- | --- | --- | --- |
| idle（初始） | 烤炉 + 3 串生串（已有烟雾与炭火呼吸，3 秒钩子）+ 火候条全空 + Footer「点火开烤」 | Footer 主按钮 / 点任意串 | 开始 10s 回合 | 炭火光晕瞬间增亮 `opacity .55→1`，倒计时开始跳动 |
| playing | 3 串实时受热，下侧面火候累积；火候条显示当前朝下面进度，条右侧小圆点显示另一面状态 | 点串 | 翻面（交换朝下面） | scaleX 翻转 + 油星迸溅；连击 +1（2 秒内连续有效操作） |
|  |  | 撒孜然 | 给当前**火候最高且未焦**的串撒孜然 | 金色粉粒下落 + 「+孜然」浮字 |
|  |  | 刷秘制酱 | 给当前**火候最高且未焦**的串刷酱 | 斜向油光扫过 + 「+秘制酱」浮字 |
|  |  | 提前出炉 | 立即结算 | 进入结算层 |
| 焦糊 | 任一面 ≥90 → 串贴图压暗 + 黑烟粒子 + 火候条变焦黑「烤糊了」 | — | — | 短促抖动 `translateX ±2px` 200ms |
| result（结算） | 食客头像（满意/吐槽按分数）+ 综合火候分（DIN 2.5rem）+ 称号横幅 + 一句食客金句 + 「本局最佳 N」 | 「再来一轮」/「去摊位营业」 | 重开 / 跳落地页（唯一入口） | 揭晓 pop 动效；称号字落定 |
| Loading/Error | 本卡无接口，首屏直接 idle；素材加载中显示烤炉剪影底色，不出「加载中」占位文案 | — | — | — |

所有交互仅 `onClick`/`onTap`；禁止长按、touch、拖拽、滑动、Swiper/Slider、scroll、`openSchema`、`ChannelVideo`、`navigateToVideoView`。

### 两档布局

- **小档 343×300**：高度预算 = padding 20 + HUD 24 + gap 6 + Body(≥174) + gap 6 + Footer 40 = 270 ≤ 300。Body 内烤炉图按宽度等比（≈319×200 → 实际取可用高 aspectFit），3 串高 ≈150px（保持 1:3 竖条比例，不压扁）；食材名收为 10px 单行，火候条 6px。结算层改**左图右文**：左侧食客头像 72×72，右侧分数 + 称号 + 金句 1 行，下方两按钮同行。
- **中档 370×442**：Body 接收全部余高（≈320px），烤炉图与烤串随高度等比放大（串高 ≈220px），火候条 8px 并显示分区刻度（生/鲜嫩/金黄/焦），食材名 12px + 熟速提示。结算层改**上图下文**：食客头像 140×140 居上，下方分数、称号横幅、2 行金句、三串各自火候小结（每串一行「五花肉 · 金黄 92」），按钮贴底成组。不出现无内容空带。
- 实现侧需用 `taro.createSelectorQuery()` 测 `widget-body` 真实高度，≥260px 用中档结算构图；测不到时用小档默认。

---

## 交互与数据契约（卡面 ↔ 落地页 · 全员遵守）

### 1. 食材参数表（卡面与落地页共用同一数值）

火候按**每一面**独立计 0–100，只累积当前朝下那面。分区统一：`0–39 生` · `40–69 鲜嫩` · `70–89 金黄（黄金区）` · `≥90 焦糊`（封顶 100）。

| id | 名称 | 熟速（火候/秒，基础火力） | 售价（金币） | 偏好调料 | 出现位置 | 特点 |
| --- | --- | --- | --- | --- | --- | --- |
| `pork` | 五花肉 | 14 | 8 | 孜然 | 卡面 + 落地页 | 中速，油星最多 |
| `wing` | 鸡中翅 | 9 | 10 | 秘制酱 | 落地页 | 慢熟，要耐心 |
| `ricecake` | 爆浆年糕 | 18 | 6 | 秘制酱 | 卡面 + 落地页 | 快熟，易焦 |
| `shrimp` | 蒜蓉大虾 | 12 | 15 | 秘制酱（蒜蓉） | 落地页 | 高价，黄金区出餐小费 ×1.5 |
| `eggplant` | 烤茄子 | 10 | 9 | 秘制酱 + 辣椒 | 落地页 | 慢熟，单面即可（只算朝下面） |
| `mantou` | 焦香馒头片 | 20 | 4 | 辣椒 | 落地页 | 最快熟，Fever 连击神器 |
| `gizzard` | 焦香掌中宝 | 13 | 9 | 孜然 + 辣椒 | 卡面招牌；落地页图鉴中「卡面招牌」，`from=card` 进入时解锁上架 | 中速，脆骨口感 |

卡面单串得分：`sideScore(v) = v<40 ? 20 : v<70 ? 70 : v<90 ? 100 : 0`；`skewerScore = (sideA + sideB)/2 + (撒孜然?5:0) + (刷酱?5:0)`（上限 100；焦糊串调料不加分）。综合分 = 3 串平均 + `min(连击最大值, 10)`，四舍五入并封顶 100。卡面 3 串为 `pork`、`ricecake`、`gizzard`，回合 10 秒。

### 2. 称号体系（卡面结算与落地页单局结算共用）

| titleId | 称号 | 条件（按顺序匹配） | 食客表情 |
| --- | --- | --- | --- |
| `charcoal` | 黑炭雕塑家 | 焦糊串 ≥ 2（卡面）/ 本局焦糊率 ≥ 40%（落地页） | angry |
| `god` | 炭火之神 | 综合分 ≥ 95 | happy |
| `master` | 金牌串神 | 85–94 | happy |
| `juicy` | 爆汁小能手 | 70–84 | happy |
| `apprentice` | 烟火学徒 | 50–69 | happy |
| `raw` | 夹生大侠 | < 50 | angry |

卡面结算点评食客：按 `titleId` 固定映射 `god→auntie`、`master→coder`、`juicy→blogger`、`apprentice→runner`、`raw→driver`、`charcoal→driver`（老周吐槽「师傅，这是煤还是串？」）。金句由各端文案自定，禁止 emoji。

落地页摊位段位（按累计营业额）：`路边小摊`(0) → `夜市红摊`(800) → `街口招牌`(3000) → `深夜传说`(8000)。

### 3. 五类特色食客（落地页点单；卡面结算点评复用形象）

| id | 食客 | 点单偏好（判定条件） | 耐心 | 每单串数 | 满意加成 | 夸赞 / 吐槽示例 |
| --- | --- | --- | --- | --- | --- | --- |
| `driver` | 夜班出租车师傅 老周 | **重孜然**：每串撒孜然 ≥ 1 且至少一串撒 2 次 | 30s | 3–4 | 小费 +20% | 「够味儿！跑完这趟就靠它了」/「孜然呢？没味儿啊」 |
| `coder` | 加班程序员 小林 | **双面焦香**：两面火候都在 80–89 | 22s | 2–3 | 小费 +30% | 「两面金黄，比我的代码还完美」/「一面生一面熟，像我的需求」 |
| `blogger` | 美食博主 阿糖 | **微辣爆汁**：辣椒恰好 1 次 + 刷酱 ≥ 1 | 18s | 2 | 小费 +40% | 「这油光，镜头都在发亮」/「太辣了，没法出片」 |
| `runner` | 夜跑大学生 阿杰 | **鲜嫩多汁**：两面都在 55–79，不能焦 | 15s | 2–3 | 出餐速度奖励 | 「嫩！跑十公里都值了」/「烤太老啦，咬不动」 |
| `auntie` | 隔壁摊主 王阿姨 | **不要辣 + 恰好黄金区**：两面 70–89 且无辣椒 | 25s | 3–5 | 小费 +50%，最挑剔 | 「小伙子手艺不赖」/「放辣椒了？阿姨不吃辣的呀」 |

落地页出餐判定：满足偏好 = 完美出餐（金币 = 售价合计 × (1 + 加成)，Fever 期间 ×2）；只满足「无焦糊且 ≥ 鲜嫩」= 普通出餐（金币 = 售价合计）；含焦糊或耐心耗尽 = 差评（0 金币，连击清零）。**连续 5 次完美出餐 → Fever 爆燃 8 秒**（火力 ×1.3、金币 ×2、炉膛火焰动效）。

### 4. 摊位升级（落地页）

| id | 名称 | 等级 | 效果 | 价格（金币，Lv1/2/3） |
| --- | --- | --- | --- | --- |
| `lantern` | 红灯笼霓虹招牌 | 0–3 | 食客耐心 +10% / 级 | 120 / 300 / 600 |
| `stove` | 备长炭火力炉 | 0–3 | 烤位 4 → 5 → 6 → 6 且火力 ×1.1 | 150 / 360 / 720 |
| `sauce` | 秘制蘸料台 | 0–3 | 完美出餐金币 +10% / 级 | 100 / 260 / 520 |

### 5. 跳转参数

- **宿主底部按钮「开摊营业」** → `pages/index/index?from=feed`（已写入 `feed/feed-card.json` 的 `ContentInfoList[0].PageIndex`，`PageURL` 已用 share-link 生成）。
- **卡内唯一入口**（idle/playing 的 HUD「去开摊 ›」，result 的「去摊位营业」，同一个 handler）：
  ```ts
  import { navigateToMiniProgram } from "@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard";
  navigateToMiniProgram(taro, { path: `pages/index/index?from=card&score=${score}&title=${titleId}&burnt=${burntCount}` });
  ```
  未结算时 `score`/`title`/`burnt` 省略，只传 `from=card`。页面存在该跳转，须按 `references/opencard/api.md` 补 `preloadMiniApp`。
- **落地页解析**：`from ∈ {feed, card}`；`score` 0–100 整数；`title ∈ {god, master, juicy, apprentice, raw, charcoal}`；`burnt` 0–3 整数。非法值一律忽略（视为无卡面战绩）。`from=card` 且有 `score` 时首屏顶部显示「卡面战绩承接」横幅（称号 + 分数 + 「把这手艺带到摊上」），并解锁 `gizzard`、把卡面称号写入称号墙。
- 落地页只有 `pages/index/index` 一个页面，首页 / 营业 / 结算 / 升级 / 图鉴 用**同页状态切换 + 顶部标签**，禁止 tabBar 与自绘底部常驻导航。

### 6. 本地存档 key（各端只写自己的 key；卡面与落地页存储不共享，跨端只靠跳转参数）

- 兴趣卡：`taro.setStorageSync('bbq_card_v1', …)`（通过 `useCardTaro` 实例调用）
  ```ts
  type CardSave = { best: number; lastScore: number; lastTitle: string; plays: number };
  ```
- 落地页：`Taro.setStorageSync('bbq_stall_v1', …)`
  ```ts
  type StallSave = {
    coins: number; totalRevenue: number; bestRevenue: number;
    upgrades: { lantern: 0|1|2|3; stove: 0|1|2|3; sauce: 0|1|2|3 };
    codex: { ingredients: string[]; customers: string[] };   // 已解锁/已遇见 id
    titles: string[];                                          // 已获得 titleId（含卡面带入）
    cardBest: number;                                          // 卡面带入的最高分
  };
  ```
  读档失败或结构不符时回退默认值（coins 0、升级全 0 级、codex 与 titles 为空数组，食材首次上架 / 食客首次遇见时写入；`gizzard` 仅在 `from=card` 进入时写入）。

---

## MicroApp（兴趣卡落地页）

风格：与卡面同一套「深夜炭火插画」语言——整页深靛夜色 `#121633` → 底部 `#0B0D22` 纵向渐变为连续视觉面，导航避让区与首屏主图连成一片（导航前景用浅色）。暖橙炭火为主强调色，灯笼红只做点缀（段位徽记、差评提示），木棕做按钮暗面。

页面结构（单页 `pages/index/index`，同页状态切换）：

1. **首页（开摊前）**：`stall-front` 主图占首屏上半（宽 100%，底部渐隐融入夜色），空白木招牌上用代码叠加「深夜滋滋烤串摊」（DouYin Sans，暖金 + 深棕硬投影）；下方紧接：段位 + 累计营业额（DIN 数字）+ 历史最佳 + 已获称号数，一行排开不套卡；主 CTA「开摊营业」（炭火橙大按钮）；其下为「摊位升级」「食材图鉴」「食客图鉴」「称号墙」四个 Hub 入口（`props-icons` 图标 + 文案，横排，点击进入同页二级状态，有返回）。`from=card` 时首屏顶部插入「卡面战绩承接」横幅。
2. **营业关卡**：顶部 HUD（波次 / 金币 / Fever 槽）；中部食客区（当前 1–2 位食客胸像 + 偏好气泡 + 耐心条）；下部 `grill-stage` 烤炉 + 4–6 个烤位（串图 + 双面火候条）；底部操作栏（下单食材选择 6 枚 + 孜然 / 辣椒 / 刷酱 / 一键装盘出餐）——这是业务操作栏，不含页面切换入口。Fever 时炉膛叠火焰光效、背景橙光脉冲。
3. **单局结算**：食客评价汇总、营业额、完美率、本局称号（复用称号横幅样式）、新解锁图鉴，按钮「再开一摊」「回到摊位」。
4. **升级 / 图鉴 / 称号墙**：同页二级状态，顶部返回 + 标题；列表直接落在夜色底上，用分隔线区分行，不每行一张卡。

与兴趣卡共享：素材 ID、火候条四色、称号横幅样式、数字字体、按钮层级、token 色值（落地页按页面尺度重排，不复制卡面布局）。
375×812 与 390×844 视口零溢出、零白屏；首屏主图使用 `preloadDataList` 预加载。

---

## 验收交接（实现侧运行后补实测，未运行项为「待验证」）

功能 / 几何：
- 卡面 idle → 点火开烤 → 翻面 / 撒孜然 / 刷酱 → 10 秒或提前出炉 → 结算 → 再来一轮 全链路可点、有反馈；任一状态卡内落地页入口恰好 1 个且可跳转。
- 小档 343×300：烤串不被压成宽扁条，HUD / Footer 不出底板；中档 370×442：烤炉与串放大，无大块空带。
- 落地页：`from=card&score=96&title=god` 打开时出现承接横幅且称号墙含「炭火之神」；营业关卡 4 串并行可操作、Fever 可触发；升级后刷新页面数据仍在。

视觉：
- 同一业务状态下并排看卡面小档、中档、落地页首屏：炭火烤炉/烤串是唯一视觉焦点，双端风格连贯；透明素材无绿边/品红边；无 emoji、无占位文案、无层层圆角面板。

---

## 视觉交接契约

> 全套 36 项素材已完成生图、逐张读图、三底透明抠图质检与平台转存，映射分别落位在 `opencard/src/assets/manifest.ts` 与 `src/assets/manifest.ts`，背景与主色已回填 `feed/feed-card.json`。

```json
{
  "surface": "both",
  "mode": "image",
  "nativeReason": null,
  "basis": "题材是具象的炭火烤串与深夜食客，核心玩法是看着烤串火候翻面调味，必须由真实插画烤炉、烤串（生/金黄两态）和食客胸像承载主体，不符合任何无图条件。",
  "visualFocus": "卡面：俯视 3/4 炭火烤炉上 3 串可点击翻面的油亮烤串占 Body 60-70%，前景烟雾油星、后景炭火光晕；落地页：首屏烤串摊门面主图延续同一炭火插画语言，营业关卡复用同一烤炉与串图放大为 4-6 串经营。",
  "assets": [
    {"id": "grill-stage", "role": "scene", "status": "ready", "resourceFile": "opencard/src/assets/manifest.ts", "observation": "842x447 透明PNG，俯视3/4黑铸铁炭火炉，炉膛橙金炭块与空铁丝烤架清晰，绿幕抠图三底零绿边。"},
    {"id": "skewers-raw", "role": "subject", "status": "ready", "resourceFile": "opencard/src/assets/manifest.ts", "observation": "7串 160x400 透明PNG，与金黄态像素级同位对齐（含茄子绿葱花完整保留），64x160 实测轮廓与食材特征清晰可辨，品红幕三底零杂边。"},
    {"id": "skewers-golden", "role": "subject", "status": "ready", "resourceFile": "opencard/src/assets/manifest.ts", "observation": "7串 160x400 透明PNG，金黄油亮焦边质感统一，与生态同画布像素对齐，64x160 卡面尺寸清晰可辨，品红幕三底零杂边。"},
    {"id": "customers-happy", "role": "subject", "status": "ready", "resourceFile": "opencard/src/assets/manifest.ts", "observation": "5位食客 320x320 贴底透明PNG，统一头身比与温暖水粉画风，满意夸赞神态鲜明，绿幕三底零杂边。"},
    {"id": "customers-angry", "role": "subject", "status": "ready", "resourceFile": "opencard/src/assets/manifest.ts", "observation": "5位食客 320x320 贴底透明PNG，与满意态严格同造型对应，吐槽嫌弃表情鲜明，邻格碎边已精修清除，绿幕三底零杂边。"},
    {"id": "stall-front", "role": "scene", "status": "ready", "resourceFile": "src/assets/manifest.ts", "observation": "864x1152 3:4 深夜烤串摊门面插画，中上方旧木招牌空白供代码叠字，左右红灯笼与炭炉暖光协调，底部平滑过渡至深靛夜色。"}
  ],
  "states": [
    {
      "surface": "OpenCard",
      "state": "initial",
      "focalContent": "炭火烤炉 + 3 串生串（五花肉/爆浆年糕/焦香掌中宝）冒烟待烤，Footer 主按钮点火开烤",
      "assetIds": ["grill-stage", "skewers-raw", "skewers-golden"],
      "small": "343x300：HUD 24px 与 Footer 40px 保持自然高度，Body 约 174px 由烤炉图 aspectFit 接收，3 串保持 1:3 竖条约 150px 高不压扁，食材名 10px 单行，火候条 6px，收起刻度说明",
      "larger": "370x442：Body 接收约 320px 余高，烤炉与烤串等比放大到串高约 220px，火候条加分区刻度，食材名下显示熟速提示，无空带"
    },
    {
      "surface": "OpenCard",
      "state": "result",
      "focalContent": "食客当面点评：头像（按称号满意/吐槽）+ 综合火候分 + 称号横幅 + 金句 + 再来一轮 / 去摊位营业",
      "assetIds": ["customers-happy", "customers-angry"],
      "small": "343x300：左图右文，左侧食客头像 72x72 定比例，右侧分数 2.5rem + 称号 + 金句 1 行，两按钮同行置底，不显示三串小结",
      "larger": "370x442：上图下文，头像放大到 140x140，下方分数、称号横幅、2 行金句、三串火候小结逐行展开，按钮贴底成组"
    },
    {
      "surface": "MicroApp",
      "state": "result",
      "focalContent": "首屏烤串摊门面主图 + 代码叠加招牌字 + 段位/营业额/最佳 + 开摊营业主按钮；from=card 时顶部卡面战绩承接横幅",
      "assetIds": ["stall-front", "grill-stage", "skewers-golden", "customers-happy"],
      "small": "375x812：主图宽 100% 约占首屏 48%，数据行单行排开，开摊按钮与四个 Hub 入口在首屏内可见",
      "larger": "390x844：主图等比放大，Hub 入口图标放大到 56px 并显示一行说明，首屏内容连续不出现空高区"
    }
  ]
}
```
