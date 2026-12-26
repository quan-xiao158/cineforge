# 极地冰河渔场大亨 — 视觉与玩法设计规范

Surface: both
项目标识：`card_7722907433546844968_ext`（个人页作品，`cardType: "post"`，无服务端）

## 视觉方向

- **主视觉**：45 度等轴测极地冰河渔场立体舞台，以清冽冰川蓝白河道与白雾瀑布为冷色大基底，用暖琥珀色篝火铁锅、橙白相间鲜鱼排、金黄热气鱼汤、滋滋炭火烤鱼串与翠绿现金钞票堆形成强冷暖对冲；第一眼焦点落在木栈道网桩、冰河银鱼与渔夫背筐，占据卡面主体面积 65% 以上。
- **构图**：OpenCard 采用满幅场景舞台加底部紧凑交互 HUD 的上下分层构图，核心舞台居视觉中心，渔夫、网桩、绞肉鱼排机与黄衣食客按左网、中机、右客的动线落位，现金堆与产线提示浮层贴合场景边缘而不遮挡动作轴；落地页首页为 3:4 竖版渔场主插画加底部开始入口，进入游戏后展开完整三区 2.5D 等轴测全景。
- **背景利用**：9:16 宿主信息流背景以冰原雪山、极光微光与冰河远景铺底，上沿与底部自然留暗以托住宿主标题与底部操作按钮；卡面底板采用深极地靛蓝半透冰霜质感，信息块直接落于底板与舞台边界，通过冷暖明暗对比与 1px 冰晶描边区分层级，杜绝多层套娃圆角面板。
- **标题与关键字**：标题、收益数字与阶段播报采用加粗圆体搭配深海蓝描边与暖金高光渐变，现金与收益增量统一使用翠绿高饱和字色加微投影；交互按钮采用暖琥珀橙与冰蓝双态对比，清晰传达“拉网收鱼”“加工出餐”“解锁新营区”的核心反馈。
- **高光动效**：仅使用 `transform` 与 `opacity` 驱动两类高光瞬间——其一为“收网爆鱼”瞬间，渔网摇把回弹缩放（`scale 0.92 -> 1.06 -> 1.0`，280ms）并触发多条银鱼弧线跃入背筐（`translateY` 与透明度渐隐，360ms）；其二为“出餐收钞”瞬间，鱼排/鱼汤/烤鱼串落盘弹跳（220ms）伴随翠绿现金飘字上浮淡出（`translateY(0 -> -24px)`、`opacity 1 -> 0`，450ms）。
- **记忆点**：清冷冰河拉网捕鱼与极地暖火现做鱼排、鱼汤、石板炭烤鱼串的三段式热气经营反差，让玩家在 3 秒内体验“捕捞—加工—热食收钞”的完整解压循环。

### 双端主题语义 Token

| Token | 最终值 | 用途 |
| --- | --- | --- |
| `--widget-bg` | `#0B2239` | OpenCard 极地深海靛蓝底板 |
| `--widget-surface` | `rgba(16, 48, 76, 0.88)` | 卡内 HUD 轻量信息条 |
| `--widget-border` | `rgba(147, 213, 245, 0.28)` | 冰晶描边与分割线 |
| `--text-primary` | `#F4FAFF` | 主数字、状态文字 |
| `--text-secondary` | `#A9D2EA` | 辅助说明与节点提示 |
| `--accent-warm` | `#FF9636` | 篝火暖橙、主行动按钮 |
| `--accent-gold` | `#FFD15C` | 鱼汤/烤鱼高光与升级标记 |
| `--accent-cash` | `#2EE58B` | 翠绿钞票收益与解锁进度 |

## 三区核心玩法与双端构图

### OpenCard 轻量试玩（双档适配）

- **核心玩法**：离散路径点拉网捕鱼微循环。用户点击舞台内高亮路径点（网桩摇把 -> 双滚筒鱼排加工机 -> 黄衣顾客交付台 -> 现金收银点），驱动渔夫在冰河栈道移动，体验“拉网捕银鱼 -> 加工橙白鲜鱼排 -> 交付赚翠绿现金”的即时爽感，达到里程碑后引导点击宿主底部“开网捕鱼”按钮进入完整三区渔场。
- **小档（343x300）**：顶部仅保留一行紧凑指标栏（现金数 + 渔获数），中部 `card-river-stage` 舞台按等比完整呈现网桩、绞肉机与顾客位，底部压缩为单行一步操作提示，无多余卡片外框与文本截断。
- **中档（370x442）**：保持同样上中下骨架，余高全部分配给冰河渔场舞台与交互热区放大，并展示 3 步任务进度胶囊（拉网 / 制鱼排 / 收现金），不出现空带或冗余说明栏。

### 落地页完整三区 2.5D 等轴测经营（MicroApp）

- **首屏大厅**：顶部安全区与 `home-stall-front`（3:4 冰河渔摊主视觉）无缝衔接，下方提供“开始经营”主按钮与三区玩法亮点简述，点击进入全屏 Canvas 2D 实时经营场。
- **三区递进闭环**：
  1. **一区·冰河拉网与鱼排台（初始开放）**：冰河瀑布木栈道网桩摇把拉网产银鱼 -> 双滚筒木质加工机产出橙白鲜鱼排 -> 供黄衣极地居民队列消费并掉落翠绿现金堆。
  2. **二区·篝火铁锅鱼汤营（200 现金解锁）**：解锁暖琥珀篝火铁锅，将新鲜渔获熬制成热气金黄鱼汤碗，吸引蓝衣极地顾客排队点单，单价显著提升。
  3. **三区·极地石板烧烤营（300 现金解锁，完整可玩闭环）**：解锁极地石板炭火烧烤架，现烤滋滋金黄极地烤鱼串，开启第 3 条暖橙红探险服顾客专属队列，形成三线并行的满血经营体验。
- **自动化与携带上限**：支持在左右两侧各花 150 现金解锁传送带自动运鱼/运餐，并可雇佣棕棉袄 AI 助手自动搬运；主角与助手采用 **3 槽独立品类携带堆叠**（分别清晰叠放银鱼、鱼排、鱼汤、烤鱼串），避免品类混淆并提升操作节奏感。

## 素材清单

共规划 18 张风格统一的 2.5D 极地手绘/轻立体插画素材（美术风格统一为明快 Q 版等轴测、暖光描边、无文字水印）；地址在生成转存后分别写入 `feed/feed-card.json`、`opencard/src/assets/manifest.ts` 与 `src/assets/manifest.ts`（设计稿不写 URL）。

| # | Asset Key | 用途 / 消费端 | 比例 / 尺寸 | 透明与朝向规范 | 映射位置 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `bg-hero` | Feed 9:16 宿主背景图 | 16:9 转 9:16 | 非透明，冰河远景与极光微光 | `feed/feed-card.json` | 待生成 |
| 2 | `app-icon` | 创作者中心项目图标 | 1:1 (1024x1024) | 非透明，渔夫与银鱼高辨识徽标 | `publish config` | 待生成 |
| 3 | `home-stall-front` | 落地页首屏主视觉插画 | 3:4 | 非透明，冰河木栈道渔摊与篝火全景 | `src/assets/manifest.ts` | 待生成 |
| 4 | `card-river-stage` | OpenCard 冰河瀑布木栈道底图 | 16:10 | 非透明，45 度俯视冰河瀑布与木栈道 | `opencard` & `src` | 待生成 |
| 5 | `fisherman-hero` | 主角极地渔夫角色 | 1:1 | 透明 PNG，45 度等轴测持网背筐 | `opencard` & `src` | 待生成 |
| 6 | `worker-ai` | 雇佣棕棉袄棉帽 AI 工人 | 1:1 | 透明 PNG，45 度等轴测搬运姿态 | `src/assets/manifest.ts` | 待生成 |
| 7 | `citizen-yellow` | 一区黄冲锋衣极地顾客 | 1:1 | 透明 PNG，45 度等轴测排队姿态 | `opencard` & `src` | 待生成 |
| 8 | `citizen-blue` | 二区蓝冲锋衣极地顾客 | 1:1 | 透明 PNG，45 度等轴测等待鱼汤 | `src/assets/manifest.ts` | 待生成 |
| 9 | `citizen-orange` | 三区暖橙红探险服顾客 | 1:1 | 透明 PNG，45 度等轴测等待烤鱼串 | `src/assets/manifest.ts` | 待生成 |
| 10 | `fish-silver` | 冰河亮泽蓝银色鲜鱼 | 1:1 | 透明 PNG，微仰弧线饱满轮廓 | `opencard` & `src` | 待生成 |
| 11 | `prop-grinder` | 一区木质双滚筒鱼排加工机 | 1:1 | 透明 PNG，带手摇曲柄 45 度透视 | `opencard` & `src` | 待生成 |
| 12 | `prop-food-steak` | 橙白鲜鱼排成品 | 1:1 | 透明 PNG，厚切橙红鱼肉与白色纹理 | `opencard` & `src` | 待生成 |
| 13 | `prop-food-soup` | 二区热气金黄鱼汤碗 | 1:1 | 透明 PNG，木碗盛浓金鱼汤与白雾 | `src/assets/manifest.ts` | 待生成 |
| 14 | `prop-food-skewer` | 三区滋滋金黄烤鱼串 | 1:1 | 透明 PNG，木签穿焦香极地烤鱼块 | `src/assets/manifest.ts` | 待生成 |
| 15 | `prop-cauldron` | 二区篝火铁锅鱼汤灶 | 1:1 | 透明 PNG，木架铁锅与暖橙燃烧火焰 | `src/assets/manifest.ts` | 待生成 |
| 16 | `prop-bbq-grill` | 三区极地石板炭火烧烤架 | 1:1 | 透明 PNG，石板烤台与通红炭火余烬 | `src/assets/manifest.ts` | 待生成 |
| 17 | `prop-cash-stack` | 翠绿现金钞票堆 | 1:1 | 透明 PNG，厚实绑带绿钞票叠放 | `opencard` & `src` | 待生成 |
| 18 | `prop-net-stake` | 木质拉网桩与立体十字摇把 | 1:1 | 透明 PNG，木桩配 3D 十字手摇杆 | `opencard` & `src` | 待生成 |

## 视觉交接契约

18 张 2.5D 等轴测极地冰河渔场素材已全部完成生成、品红幕布（`#FF00FF`）透明抠图与三底色（棋盘格 / 深极地靛蓝 `#0B2239` / 纯白 `#FFFFFF`）逐张目视质检，边缘干净无品红残边、无透明破洞、无多余投影与文字水印；全部 18 项素材已串行上传至平台并回填至 `feed/feed-card.json`、`opencard/src/assets/manifest.ts`、`src/assets/manifest.ts` 及创作者中心项目基础配置（`app-icon`）。

```json
{
  "surface": "both",
  "mode": "image",
  "basis": "极地冰河拉网捕鱼与三区熟食经营依赖清晰等轴测角色、设备、食物与场景辨识度，全套采用定制插画与透明精灵素材。",
  "visualFocus": "45 度等轴测极地冰河渔场木栈道与冷暖对冲的三区鱼获加工台。",
  "assets": [
    {
      "id": "bg-hero",
      "role": "scene",
      "status": "ready",
      "resourceFile": "feed/feed-card.json",
      "observation": "16:9 转 9:16 极地冰河远景插画，顶部叠加平滑极地暮夜深蓝渐隐压暗层以保障抖音顶部白色状态栏与导航字（9:41/经验同城关注商城推荐）高对比清晰可读，中景保留翠青极光、暖光木屋渔营与小渔船，下方 35% 平滑过渡为深极地冰海蓝（baseColor #0d3455），无文字水印。"
    },
    {
      "id": "world-map-base",
      "role": "scene",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "700x1200（7:12 严格匹配 1120x1920 三区大世界比例，173KB）手绘 2.5D 等轴测极地三区地形底图：上区斜向晶莹蓝绿冰河直泻左中白雾瀑布，右侧为暖木栈道与四角微光灯笼；中区木桥衔接覆雪宽阔木平台与中央圆石炉基（二区鱼汤区）；下区木梯衔接暖木哨站台与中央深灰石板烤场（三区烧烤区），四周雪松冰岩环绕，全程零人物零机器零文字，供 Canvas 2D 动态精灵无缝叠层。"
    },
    {
      "id": "home-stall-front",
      "role": "scene",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "3:4 连续无割裂竖版主视觉，顶部开阔深蓝星空与青绿极光为标题预留充足暗部空间，中下景由雪峰瀑布顺畅延展至冰河木栈道网车、木质鱼摊、金黄篝火铁锅与石板烧烤架，暖灯与冷雪对比鲜明，无文字水印。"
    },
    {
      "id": "card-river-stage",
      "role": "scene",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "16:10 45 度俯视等轴测冰河舞台，晶莹蓝绿冰河自右上斜流向左下白雾瀑布，两岸洁白雪坡干净通透，右侧木栈道与服务台木板面完全空置，无人物或多余杂物，可直接叠加精灵层。"
    },
    {
      "id": "fisherman-hero",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度朝右下 Q 版极地男渔夫，穿深海蓝白毛领棉服、暖橙针织帽与雪靴，背木质盛银鱼背筐，右手拎盘绳左手持钓线，三底色质检边缘锐利无品红残留。"
    },
    {
      "id": "worker-ai",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度朝右下棕棉袄极地助手，戴带小熊徽标棕色护耳棉帽与深棕手套，双手前伸呈干练搬运姿态，三底色质检边缘洁净无破洞。"
    },
    {
      "id": "citizen-yellow",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度朝左下人类 Q 版极地顾客，穿明黄白毛领连帽冲锋衣、蓝橙条纹围巾与深蓝雪裤，神情乖巧微笑排队，轮廓与角色体系完全统一。"
    },
    {
      "id": "citizen-blue",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度朝左下人类 Q 版极地顾客，栗棕发、钴蓝白毛领棉服配浅冰蓝围巾，双手微拢满怀期待热鱼汤，脚底与头发无残影或破洞。"
    },
    {
      "id": "citizen-orange",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度朝左下人类 Q 版极地探险顾客，穿亮橘橙毛领探险服、黑针织帽配护目镜，手持保温杯微笑等待烤鱼串，边缘清晰无阴影残留。"
    },
    {
      "id": "fish-silver",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "256x256 透明 PNG，饱满弧线跃起姿冰河蓝银鲜鱼，金属银腹与冰钢蓝背鳍高光通透，轮廓清晰易识别。"
    },
    {
      "id": "prop-grinder",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度等轴测橡木框架双滚筒鱼排加工机，顶部漏斗可见双不锈钢纹路滚筒，右侧带齿轮木曲柄，前方带不锈钢斜出料盘，结构扎实。"
    },
    {
      "id": "prop-food-steak",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "256x256 透明 PNG，圆木盘盛放厚切鲜橙白纹鱼排，橙金肉质与白色脂肪纹理清晰诱人，无偏粉或品红溢色。"
    },
    {
      "id": "prop-food-soup",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "256x256 透明 PNG，雕花深橡木碗盛浓稠金黄鱼汤，表面浮有大块橙金鱼肉与翠绿香草叶，上方点缀两缕凝实奶白热气卷，无发灰模糊烟边。"
    },
    {
      "id": "prop-food-skewer",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "256x256 透明 PNG，双支并排斜放竹签极地炭烤鱼串，焦香琥珀金鱼块带清晰炭烤纹与翠绿葱花点缀，食欲感突出。"
    },
    {
      "id": "prop-cauldron",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度等轴测木质 A 字三角支架悬吊铸铁大锅，锅内金黄鱼汤滚沸，下方石圈柴堆燃起凝实亮橙黄篝火火焰，镂空处背景抠净无残边。"
    },
    {
      "id": "prop-bbq-grill",
      "role": "subject",
      "status": "ready",
      "resourceFile": "src/assets/manifest.ts",
      "observation": "320x320 透明 PNG，45 度等轴测覆雪深灰石板炭火烧烤台，炉膛内琥珀红炭火明亮，顶部石板烤网架着两串金黄滋滋烤鱼，冷雪与热炭反差鲜明。"
    },
    {
      "id": "prop-cash-stack",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "256x256 透明 PNG，三叠整齐翠绿钞票厚捆配金色扎带，薄荷绿高光醒目，缩放至小尺寸仍高辨识。"
    },
    {
      "id": "prop-net-stake",
      "role": "subject",
      "status": "ready",
      "resourceFile": "opencard/src/assets/manifest.ts",
      "observation": "256x256 透明 PNG，45 度等轴测木栈道底座拉网桩，带立体十字四柄摇把轮、缠绕麻绳滚筒与垂挂铁钩，细节饱满。"
    }
  ],
  "states": [
    {
      "surface": "OpenCard",
      "state": "initial",
      "focalContent": "冰河瀑布木栈道全景、渔夫、网桩、鱼排加工机与等待中的黄衣顾客。",
      "small": "顶部单行现金与渔获指标，中部完整展示 16:10 冰河舞台，底部紧凑路径操作条。",
      "larger": "余高分配给等轴测舞台放大与三步任务胶囊，无冗余留白。",
      "assetIds": [
        "bg-hero",
        "card-river-stage",
        "fisherman-hero",
        "prop-net-stake",
        "fish-silver",
        "prop-grinder",
        "citizen-yellow"
      ]
    },
    {
      "surface": "OpenCard",
      "state": "result",
      "focalContent": "拉网爆出银鱼、加工成橙白鱼排并向黄衣顾客交付爆出翠绿现金堆的高光反馈。",
      "small": "现金飘字与阶段奖励浮条贴舞台下沿，不遮挡角色与设备主体。",
      "larger": "展示累计收益总结与前往完整三区渔场的行动引导。",
      "assetIds": [
        "card-river-stage",
        "fisherman-hero",
        "fish-silver",
        "prop-food-steak",
        "prop-cash-stack",
        "citizen-yellow"
      ]
    },
    {
      "surface": "MicroApp",
      "state": "result",
      "focalContent": "落地页 3:4 渔摊主视觉及全屏 2.5D 等轴测三区冰河渔场（鱼排、篝火鱼汤、石板烤鱼串与双传送带）。",
      "small": "竖屏首屏主视觉直达开局，画布内自适应缩放三区镜头与底部轻量化控制。",
      "larger": "大屏展开更宽广的冰河三区视野，同时呈现三队列食客、AI 工人与三槽独立携带栈。",
      "assetIds": [
        "home-stall-front",
        "world-map-base",
        "card-river-stage",
        "fisherman-hero",
        "worker-ai",
        "citizen-yellow",
        "citizen-blue",
        "citizen-orange",
        "fish-silver",
        "prop-grinder",
        "prop-food-steak",
        "prop-food-soup",
        "prop-food-skewer",
        "prop-cauldron",
        "prop-bbq-grill",
        "prop-cash-stack",
        "prop-net-stake"
      ]
    }
  ]
}
```
