import { AOTAI_ASSETS } from '@/assets/manifest'
import type { AotaiZoneDef } from './aotai-map'

export type GearCategory = 'warmth' | 'camp' | 'nav' | 'supply'

export type GearId =
  | 'hardshell'
  | 'down'
  | 'gloves'
  | 'crampons'
  | 'tent'
  | 'sleepbag'
  | 'stove'
  | 'pot'
  | 'gps'
  | 'headlamp'
  | 'poles'
  | 'radio'
  | 'foil'
  | 'ration'
  | 'thermos'
  | 'filter'

export type WeatherKind = 'clear' | 'fog' | 'blizzard' | 'night'
export type DaylightPeriod = 'dawn_golden' | 'day' | 'dusk_golden' | 'night'

export interface GearItem {
  id: GearId
  category: GearCategory
  name: string
  desc: string
  weightKg: number
  maxQty: number
  icon: string
  effectTag: string
  coldRatingC?: number
  required?: boolean
  consumable?: boolean
}

export interface StarterBonusDef {
  id: 'gps' | 'foil' | 'stove'
  name: string
  shortBadge: string
  desc: string
}

export const STARTER_BONUSES: Record<'gps' | 'foil' | 'stove', StarterBonusDef> = {
  gps: {
    id: 'gps',
    name: '高精星历专精',
    shortBadge: '星历专精',
    desc: '开局赠碳纤登山杖 ×1，白毛风/暴雪中导航视野额外 +14%',
  },
  foil: {
    id: 'foil',
    name: '应急反射专精',
    shortBadge: '锁温专精',
    desc: '开局配发铝箔急救毯 ×2，单次锁温回热提升至 +2.4℃',
  },
  stove: {
    id: 'stove',
    name: '热源沸雪专精',
    shortBadge: '沸雪专精',
    desc: '开局赠钛合金雪水锅 ×1，任意雪面均可随时点火双倍回温',
  },
}

export const GEAR_CATEGORIES: { id: GearCategory; label: string }[] = [
  { id: 'warmth', label: '防风保暖' },
  { id: 'camp', label: '宿营炊事' },
  { id: 'nav', label: '导航照明' },
  { id: 'supply', label: '补给应急' },
]

export const GEAR_ITEMS: GearItem[] = [
  // 防风保暖 (warmth)
  {
    id: 'hardshell',
    category: 'warmth',
    name: '硬壳冲锋衣',
    desc: '必备防线：实时削减风寒穿透 -38%，阻断湿冷雾凇额外失温',
    weightKg: 0.8,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqHardshell,
    effectTag: '风寒 -38%',
    coldRatingC: 4,
    required: true,
  },
  {
    id: 'down',
    category: 'warmth',
    name: '800蓬羽绒服',
    desc: '徒步可随时穿脱：暴雪/严寒穿上散热再降 -48%，晴天疾行易闷汗耗水',
    weightKg: 1.2,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqDown,
    effectTag: '主动穿脱锁温',
    coldRatingC: 6,
  },
  {
    id: 'gloves',
    category: 'warmth',
    name: '防风保暖手套',
    desc: '-4℃ 以下防冻僵，降低低温失温并解锁雾凇/岩脊抓杖破局',
    weightKg: 0.35,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqGloves,
    effectTag: '严寒防冻',
    coldRatingC: 2,
  },
  {
    id: 'crampons',
    category: 'warmth',
    name: '十齿金属冰爪',
    desc: '积雪与陡坡彻底免疫打滑减速，陡坡体能消耗降低 -25%',
    weightKg: 0.95,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqCrampons,
    effectTag: '雪坡防滑',
  },

  // 宿营炊事 (camp)
  {
    id: 'tent',
    category: 'camp',
    name: '抗风四季帐',
    desc: '必备庇护：3D 实地搭设隔绝 85% 风寒，立刻逆转暴雪失温并回暖',
    weightKg: 3.2,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqTent,
    effectTag: '隔风回暖 85%',
    coldRatingC: 5,
    required: true,
  },
  {
    id: 'sleepbag',
    category: 'camp',
    name: '-15℃羽绒睡袋',
    desc: '极寒长夜过夜核心温层，无睡袋在营地过夜极易跌破失温红线',
    weightKg: 2.1,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqSleepbag,
    effectTag: '过夜保暖',
    coldRatingC: 8,
  },
  {
    id: 'stove',
    category: 'camp',
    name: '高原气罐炉',
    desc: '不仅营地可用，积雪路段打开背包即可原地融雪煮热饮回温补水',
    weightKg: 1.1,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqStove,
    effectTag: '随时融雪',
  },
  {
    id: 'pot',
    category: 'camp',
    name: '钛合金雪水锅',
    desc: '协同气罐炉使用，沸雪补水、体力与核心体温回升效果翻倍',
    weightKg: 0.45,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqPot,
    effectTag: '沸水收益×2',
  },

  // 导航照明 (nav)
  {
    id: 'gps',
    category: 'nav',
    name: '离线轨迹仪',
    desc: '必备导航：大雾暴雪实时指引主脊偏左/偏右方位，识破迷途死胡同',
    weightKg: 0.38,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqGps,
    effectTag: '航向指引',
    required: true,
  },
  {
    id: 'headlamp',
    category: 'nav',
    name: '强光防水头灯',
    desc: '必备光源：入夜自动激活 3D 光锥照亮碎石刃脊，避免黑夜降速',
    weightKg: 0.24,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqHeadlamp,
    effectTag: '3D 寒夜照明',
    required: true,
  },
  {
    id: 'poles',
    category: 'nav',
    name: '碳纤登山杖',
    desc: '第一人称双杖实装！上坡提速 +12%、体耗 -20%、横风侧推 -42%',
    weightKg: 0.58,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqPoles,
    effectTag: '提速抗横风',
  },
  {
    id: 'radio',
    category: 'nav',
    name: '户外对讲机',
    desc: '实装冷锋雷达：暴雪/大雾来临前 18 秒提前播报预警抢占营地',
    weightKg: 0.45,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqRadio,
    effectTag: '提前18s预警',
  },

  // 补给应急 (supply)
  {
    id: 'foil',
    category: 'supply',
    name: '铝箔急救毯',
    desc: '失温预警时 HUD 一键启用，瞬间回温 +2.0℃（专精 +2.4℃）',
    weightKg: 0.18,
    maxQty: 3,
    icon: AOTAI_ASSETS.eqFoil,
    effectTag: '急救 +2.0℃',
    consumable: true,
  },
  {
    id: 'ration',
    category: 'supply',
    name: '高能冻干路餐',
    desc: '高热量碳水补给，立即恢复体力 +40%、体温 +0.5℃，支持疾行冲刺',
    weightKg: 0.85,
    maxQty: 4,
    icon: AOTAI_ASSETS.eqRation,
    effectTag: '体力 +40%',
    consumable: true,
  },
  {
    id: 'thermos',
    category: 'supply',
    name: '保温热水壶',
    desc: '热姜茶由内而外升温：水分 +34%、核心体温 +1.0℃、体力 +16%',
    weightKg: 1.15,
    maxQty: 2,
    icon: AOTAI_ASSETS.eqThermos,
    effectTag: '补水 +1.0℃',
    consumable: true,
  },
  {
    id: 'filter',
    category: 'supply',
    name: '便携净水滤芯',
    desc: '在水窝子山涧或大爷海冰斗湖边可无限直饮补水',
    weightKg: 0.32,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqFilter,
    effectTag: '水源直饮',
  },
]

export const GEAR_MAP: Record<GearId, GearItem> = GEAR_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<GearId, GearItem>,
)

export const REQUIRED_GEAR_IDS: GearId[] = ['hardshell', 'tent', 'gps', 'headlamp']
export const RECOMMENDED_MAX_WEIGHT_KG = 20

export const RESERVE_COMPLIANCE_NOTICE =
  '现实中鳌太线属太白山国家级自然保护区核心区，严禁非法穿越。本作品仅作冰川地貌科考与防失温安全演练。'

export const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear: '晴空云海',
  fog: '白毛风浓雾',
  blizzard: '初冬暴雪',
  night: '寒夜星空',
}

export const DAYLIGHT_LABELS: Record<DaylightPeriod, string> = {
  dawn_golden: '日照金山·晨',
  day: '高海拔晴昼',
  dusk_golden: '日照金山·暮',
  night: '极寒长夜',
}

export function getDaylightPeriod(hourOfDay: number): DaylightPeriod {
  const h = ((hourOfDay % 24) + 24) % 24
  if (h >= 6.0 && h < 8.2) return 'dawn_golden'
  if (h >= 8.2 && h < 17.2) return 'day'
  if (h >= 17.2 && h < 19.3) return 'dusk_golden'
  return 'night'
}

export interface TrekEventChoice {
  id: string
  label: string
  detail: string
  requiresGear?: GearId
  consumeGear?: GearId
  badge?: string
  effectChips: string[]
  outcomeLog: string
  coreTempDelta?: number
  staminaDelta?: number
  hydrationDelta?: number
  visibilityDelta?: number
  moistureDelta?: number
  unlockAlbumId?: string
  chapterMilestone?: 1 | 2 | 3 | 4 | 5 | 6
  windBoostSec?: number
  weatherChange?: WeatherKind
  wearDown?: boolean
  triggerCampModal?: boolean
  triggerRetreat?: boolean
  advanceHours?: number
  setPaceMode?: 1 | 2 | 3
  triggerWeatherForecast?: boolean
  animKind?: 'poles' | 'gps' | 'foil' | 'stove' | 'tent' | 'thermos' | 'headlamp' | 'ration' | 'filter'
}

export interface TrekEvent {
  id: string
  title: string
  triggerTag: string
  description: string
  priority?: number
  zoneIds?: AotaiZoneDef['id'][]
  weatherKinds?: WeatherKind[]
  minProgressPct?: number
  maxProgressPct?: number
  minZ?: number
  maxZ?: number
  minSlopeDeg?: number
  minMoisturePct?: number
  maxCoreTempC?: number
  minHourOfDay?: number
  maxHourOfDay?: number
  requireNight?: boolean
  requiresAnyGear?: GearId[]
  albumId?: string
  scenePhoto?: string
  sceneCaption?: string
  choices: TrekEventChoice[]
}

export const CH1_INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  ban_sign_2560: {
    id: 'interact_ban_sign_2560',
    title: '2560m 保护区禁穿警示牌',
    triggerTag: '现实敬畏地标 · 可交互',
    albumId: 'album_ch1_tangkou',
    scenePhoto: AOTAI_ASSETS.panoCh1BanSign,
    sceneCaption: '2560m 保护区禁穿界碑实景',
    description:
      '风化的红白铁牌立在林道转角：「严禁非法穿越 · 太白山国家级自然保护区核心区 · 塘口线海拔 2560M · 违者依法追责」。山友常以它作为起点坐标，但它真正提醒的是荒野的风险与法律底线。本作品仅作冰川地貌科考与防失温安全演练。',
    choices: [
      {
        id: 'ban_sign_retreat',
        label: '敬畏自然，原地折返平安下撤',
        detail: '严格遵守保护区规定，安全结束本次演练并获 A 级称号',
        badge: 'A 级安全',
        effectChips: ['解锁剧照', '平安收官'],
        outcomeLog: '你在 2560m 禁穿牌前停步折返，将敬畏自然放在第一位。',
        unlockAlbumId: 'album_ch1_tangkou',
        triggerRetreat: true,
      },
      {
        id: 'ban_sign_continue',
        label: '确认仅作虚拟科考演练，继续上攀',
        detail: '记录警示牌坐标与地形数据，继续火烧坡湿度失温教学段',
        badge: '继续演练',
        effectChips: ['解锁剧照', '体力 +5%'],
        outcomeLog: '已归档 2560m 警示牌影像！前方火烧坡陡峭，请留意内层湿度排汗。',
        unlockAlbumId: 'album_ch1_tangkou',
        staminaDelta: 5,
      },
    ],
  },
}

export const CH2_INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  nav_tower_plaque: {
    id: 'interact_nav_tower_plaque',
    title: '3476m 鳌山导航架',
    triggerTag: '第二章地标 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '鳌山导航架 · 3476m 主脊风口',
    description:
      '锈蚀的钢桁架测绘塔矗立在无遮蔽的 3476m 梁顶风口，是鳌太线上极具辨识度的坐标锚点。从这里向北便是连绵起伏的西跑马梁与药王庙。',
    choices: [
      {
        id: 'nav_log_weather',
        label: '测绘当前风速并预报冷锋窗口',
        detail: '提前探测下一轮天气突变，并振奋恢复少量体力',
        badge: '科考推荐',
        effectChips: ['冷锋预警', '体力 +4%'],
        outcomeLog: '已记录 3476m 导航架气象数据，雷达已锁定下一轮云雾变化！',
        triggerWeatherForecast: true,
        staminaDelta: 4,
        animKind: 'gps',
      },
      {
        id: 'nav_check_layers',
        label: '原地拉紧硬壳风帽排湿整备',
        detail: '整理防风层减少湿气滞留，迎战高空横风',
        badge: '防风整备',
        effectChips: ['湿度 -4%', '能见 +6%'],
        outcomeLog: '风帽与拉链全部密封就绪，内层潮气略微散去。',
        moistureDelta: -4,
        visibilityDelta: 6,
      },
    ],
  },
  yaowang_wall_shrine: {
    id: 'interact_yaowang_wall_shrine',
    title: '药王庙青灰石墙遗址',
    triggerTag: '第二章营地 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '药王庙背风石墙 · 3361m',
    description:
      '古老的青灰片岩残墙恰好挡住西北横风，墙后碎石台是翻越麦秸岭“刀劈梁”之前最宝贵的避风休整营地。',
    choices: [
      {
        id: 'yaowang_open_camp',
        label: '借残墙背风扎帐排湿休整',
        detail: '打开营地面板，搭帐烤干湿衣并补足热量',
        badge: '稳健推荐',
        effectChips: ['打开营地', '避风 85%'],
        outcomeLog: '你在药王庙残墙背风面选定平地，准备扎帐排湿。',
        triggerCampModal: true,
      },
      {
        id: 'yaowang_keep_going',
        label: '核对坐标继续扑向麦秸岭',
        detail: '趁天气尚稳迅速通过前方刃脊',
        badge: '推进节奏',
        effectChips: ['体力 +4%'],
        outcomeLog: '已核对药王庙坐标，前方麦秸岭刀劈梁请留意阵风预警！',
        staminaDelta: 4,
      },
    ],
  },
  maijie_warning_post: {
    id: 'interact_maijie_warning_post',
    title: '麦秸岭“刀劈梁”风口警示',
    triggerTag: '第二章险段 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '麦秸岭刃脊南口 · 3465m',
    description:
      '前方山脊骤然收窄至仅约 2.25m 宽的“刀劈梁”，两侧深壑毫无遮蔽。强横切阵风会按周期突发侧推，建议切回 1x 稳步并持碳纤双杖建立三角支点。',
    choices: [
      {
        id: 'maijie_slow_down',
        label: '切回 1x 稳步并压低重心',
        detail: '立刻降速降低横风侧推，并小幅恢复稳定度',
        badge: '安全推荐',
        effectChips: ['切回 1x', '抗推增强'],
        outcomeLog: '已切换 1x 稳步姿态，留意红布条风标与阵风预警箭头！',
        setPaceMode: 1,
        animKind: 'poles',
      },
      {
        id: 'maijie_proceed_alert',
        label: '确认风向周期直接踏入刃脊',
        detail: '保持警惕并留意每次阵风前摇提示',
        badge: '继续演练',
        effectChips: ['保持当前配速'],
        outcomeLog: '踏上刀劈梁刃脊！阵风来袭时请向迎风侧微调抵消。',
      },
    ],
  },
}

export const INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  ...CH1_INTERACTABLE_EVENTS,
  ...CH2_INTERACTABLE_EVENTS,
}

export const TREK_EVENTS: TrekEvent[] = [
  {
    id: 'ch1_swollen_stream',
    title: '暴涨山涧 · 涉水湿鞋抉择',
    triggerTag: '第一章 · 2120m 涉水浅滩',
    priority: 92,
    zoneIds: ['tangkou_forest'],
    minZ: -32,
    maxZ: -18,
    scenePhoto: AOTAI_ASSETS.panoCh1Stream,
    sceneCaption: '秦岭山溪涉水段 · 1980m',
    description: '连日秋雨让塘口山涧水位暴涨，冰冷溪水漫过湿滑卵石与原木独木桥。一旦鞋袜渗水，内层湿度会在爬升中放大风寒抽热！',
    choices: [
      {
        id: 'stream_poles',
        label: '双杖探水踩稳踏脚石过溪',
        detail: '三点支撑稳过独木桥，几乎零湿鞋损耗',
        requiresGear: 'poles',
        badge: '装备破局',
        effectChips: ['湿度 +0%', '体力 -5%'],
        outcomeLog: '碳纤双杖稳稳撑住溪边湿石，你干爽地踏过暴涨山涧！',
        moistureDelta: 0,
        staminaDelta: -5,
        animKind: 'poles',
      },
      {
        id: 'stream_hardshell',
        label: '拉紧硬壳裤脚低重心涉浅滩',
        detail: '压胶阻断大片水花，仅鞋口微潮',
        requiresGear: 'hardshell',
        badge: '装备联动',
        effectChips: ['湿度 +6%', '体力 -8%'],
        outcomeLog: '冰冷溪水漫过鞋面但很快滑落，内层仅有轻微潮气。',
        moistureDelta: 6,
        staminaDelta: -8,
      },
      {
        id: 'stream_rush',
        label: '不降步速直接硬冲趟水',
        detail: '溅湿裤管与袜筒，湿度飙升并骤降体温',
        badge: '高湿隐患',
        effectChips: ['湿度 +20%', '体力 -14%', '体温 -0.35℃'],
        outcomeLog: '冰水灌进鞋筒湿透内袜！湿冷贴脚让热量散失明显加快。',
        moistureDelta: 20,
        staminaDelta: -14,
        coreTempDelta: -0.35,
      },
    ],
  },
  {
    id: 'ch1_huoshaopo_sweat',
    title: '火烧坡陡升 · 闷汗涨湿预警',
    triggerTag: '第一章 · 失温机制核心教学',
    priority: 91,
    zoneIds: ['tangkou_forest'],
    minZ: -98,
    maxZ: -60,
    scenePhoto: AOTAI_ASSETS.panoCh1Huoshaopo,
    sceneCaption: '火烧坡持续陡攀段 · 2750m',
    description: '海拔突破 2600m 后连续泥泞急升让人大汗淋漓。鳌太线最反直觉的危险在于：排汗闷湿内层衣物，一旦翻上风口遭遇横风，失温速度会成倍放大！',
    choices: [
      {
        id: 'huoshaopo_vent',
        label: '脱羽绒切 1x 稳步散热爬升',
        detail: '主动透气排湿，是最专业的山地节律控制',
        badge: '科考推荐',
        effectChips: ['湿度 -12%', '切回 1x', '体力 -6%'],
        outcomeLog: '你拉开散热拉链脱下羽绒、放慢步频，汗气顺着微风迅速排空。',
        moistureDelta: -12,
        staminaDelta: -6,
      },
      {
        id: 'huoshaopo_thermos',
        label: '停步饮热水调整呼吸节律',
        detail: '补充温水缓解燥热出汗并稳住体能',
        requiresGear: 'thermos',
        consumeGear: 'thermos',
        badge: '补给联动',
        effectChips: ['热水壶 -1', '水分 +28%', '湿度 -5%', '体温 +0.8℃'],
        outcomeLog: '几口热姜茶让紊乱的呼吸平稳下来，背心潮意也渐渐散去。',
        hydrationDelta: 28,
        coreTempDelta: 0.8,
        moistureDelta: -5,
        animKind: 'thermos',
      },
      {
        id: 'huoshaopo_push',
        label: '闷头 3x 硬冲一口气拿下垭口',
        detail: '剧烈出汗令内层湿度暴涨，为风口失温埋雷',
        badge: '湿冷警示',
        effectChips: ['湿度 +26%', '体力 -18%'],
        outcomeLog: '冲上陡坡时内衣已经湿透贴背，一旦遭遇林线横风将极易失温！',
        moistureDelta: 26,
        staminaDelta: -18,
      },
    ],
  },
  {
    id: 'ch1_bonsai_overlook',
    title: '抵达盆景园 · 第一章完成',
    triggerTag: 'D1 里程碑 · 3250m 林线营地',
    priority: 96,
    albumId: 'album_ch1_tangkou',
    scenePhoto: AOTAI_ASSETS.panoCh1Bonsai,
    sceneCaption: '盆景园落叶松营地 · 3250m',
    zoneIds: ['bonsai_garden'],
    maxZ: -144,
    description: '冲出密林垭口的一瞬间，金黄苍劲的太白红杉与万丈秦岭云海铺满视野！你已征服从塘口 1800m 到盆景园 3250m 的连续极限爬升。接下来将正式踏入无树木遮蔽的 3400m 主脊。',
    choices: [
      {
        id: 'ch1_rest_camp',
        label: '原地扎营烘烤排湿并休整',
        detail: '打开营地面板，搭帐煮水把内层衣物烤干再战第二章',
        badge: '稳健推荐',
        effectChips: ['解锁剧照', '打开营地', '第一章达成'],
        outcomeLog: '你在盆景园草甸选定避风平地，准备扎帐排湿迎接明日主脊考验。',
        unlockAlbumId: 'album_ch1_tangkou',
        chapterMilestone: 1,
        triggerCampModal: true,
      },
      {
        id: 'ch1_push_ch2',
        label: '趁视野极佳直上鳌山导航架',
        detail: '不作停留立即踏入第二章开阔高山脊线',
        badge: '节奏推进',
        effectChips: ['解锁剧照', '第一章达成', '体力 +6%'],
        outcomeLog: '已点亮 D1 盆景园里程碑！迎着秦岭云海向海拔 3476m 鳌山导航架进发。',
        unlockAlbumId: 'album_ch1_tangkou',
        chapterMilestone: 1,
        staminaDelta: 6,
      },
    ],
  },
  {
    id: 'ch2_timberline_wind',
    title: '离林线迎风 · 湿衣导热检验',
    triggerTag: '第二章 · 3350m 高空风口',
    priority: 93,
    zoneIds: ['nav_tower'],
    minZ: -228,
    maxZ: -195,
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '盆景园出林线 · 高空迎风面',
    description:
      '告别最后一片太白红杉掩护，主脊横风毫无保留地扑向胸背！如果第一章火烧坡积攒了内层汗湿，此时导热失温速度会明显放大。',
    choices: [
      {
        id: 'ch2_wind_down',
        label: '加穿 800蓬羽绒服阻隔风寒',
        detail: '开启保暖层，强风环境下散热骤降 -48%',
        requiresGear: 'down',
        badge: '装备联动',
        effectChips: ['开启羽绒层', '体温 +0.3℃'],
        outcomeLog: '羽绒层及时隔绝高空冷风，体温曲线立刻趋于平稳！',
        wearDown: true,
        coreTempDelta: 0.3,
      },
      {
        id: 'ch2_wind_dry_pace',
        label: '切 1x 稳步散热排湿',
        detail: '避免出汗叠加吹风，循序适应 3400m 高海拔',
        badge: '科考推荐',
        effectChips: ['切回 1x', '湿度 -8%', '体力 -4%'],
        outcomeLog: '放缓节奏后风干透气，内层湿度下降至安全区间。',
        setPaceMode: 1,
        moistureDelta: -8,
        staminaDelta: -4,
      },
      {
        id: 'ch2_wind_push',
        label: '不调整衣物顶风快步赶往导航架',
        detail: '迎风散热加快，体温与体能双损',
        badge: '湿冷风险',
        effectChips: ['体温 -0.5℃', '体力 -10%'],
        outcomeLog: '湿冷气流透衣带走热量，务必尽快到达背风处整理着装。',
        coreTempDelta: -0.5,
        staminaDelta: -10,
      },
    ],
  },
  {
    id: 'ch2_xipaoma_mist',
    title: '西跑马梁 · 开阔草甸雾区辨向',
    triggerTag: '第二章 · 3422m 梁顶',
    priority: 87,
    zoneIds: ['yaowang_ridge'],
    minZ: -282,
    maxZ: -252,
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '西跑马梁开阔主脊 · 3422m',
    description:
      '宽阔的西跑马梁地势平缓却极少地标参照，低云贴地掠过时极易偏离主脊。沿途暗橙红布条风标杆与离线轨迹是最可靠的引导。',
    choices: [
      {
        id: 'xipaoma_gps',
        label: '离线轨迹仪核对红布条方位',
        detail: '精准咬住主脊航向，零偏航损耗',
        requiresGear: 'gps',
        badge: '装备破局',
        effectChips: ['能见 +14%', '体力 -3%'],
        outcomeLog: 'GPS 航迹与前方红布条风标重合，你从容穿过西跑马梁。',
        visibilityDelta: 14,
        staminaDelta: -3,
        animKind: 'gps',
      },
      {
        id: 'xipaoma_radio',
        label: '用对讲机核实冷锋抵近时间',
        detail: '提前获悉下一轮风雪变化，从容规划营地',
        requiresGear: 'radio',
        badge: '对讲联动',
        effectChips: ['冷锋预警', '能见 +10%'],
        outcomeLog: '对讲频道传回气象播报，你提前掌握了药王庙前的天气窗口。',
        triggerWeatherForecast: true,
        visibilityDelta: 10,
      },
      {
        id: 'xipaoma_blind',
        label: '低头盲追模糊草径赶往药王庙',
        detail: '绕行消耗额外体力与热量',
        badge: '偏航风险',
        effectChips: ['体力 -12%', '体温 -0.3℃'],
        outcomeLog: '偏离了缓坡多绕出一段碎石坡才看到药王庙石墙。',
        staminaDelta: -12,
        coreTempDelta: -0.3,
      },
    ],
  },
  {
    id: 'ch2_maijie_complete',
    title: '跨越刀劈梁 · 第二章完成',
    triggerTag: 'D2 里程碑 · 俯瞰水窝子',
    priority: 95,
    zoneIds: ['maijie_ridge', 'shuowozi_camp'],
    maxZ: -376,
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '麦秸岭北端 · 远眺水窝子营地',
    description:
      '你稳稳走过仅约 2.25m 宽的麦秸岭“刀劈梁”并扛住高空横切阵风！脚下是落叶松掩映的水窝子避风谷底，右侧支岔通往白云峡安全下撤口。',
    choices: [
      {
        id: 'ch2_descend_camp',
        label: '降入水窝子营地补水排湿',
        detail: '打开营地面板提前规划宿营，衔接第三章',
        badge: '稳健推荐',
        effectChips: ['第二章达成', '打开营地'],
        outcomeLog: '已点亮 D2 麦秸岭里程碑！准备降入水窝子避风谷底休整。',
        chapterMilestone: 2,
        triggerCampModal: true,
      },
      {
        id: 'ch2_continue_ch3',
        label: '保持节奏直下水窝子与白云峡口',
        detail: '小幅回稳状态并继续第三章科考行程',
        badge: '推进第三章',
        effectChips: ['第二章达成', '体力 +6%'],
        outcomeLog: '已点亮 D2 麦秸岭里程碑！前方水窝子将迎来“安全下撤 vs 冲顶”抉择。',
        chapterMilestone: 2,
        staminaDelta: 6,
      },
    ],
  },
  {
    id: 'blizzard_hypothermia_strike',
    title: '暴雪侵袭 · 体温迅速下滑',
    triggerTag: '当前初冬暴雪触发',
    priority: 100,
    weatherKinds: ['blizzard'],
    description: '刺骨暴雪顺着领口与风缝疯狂灌入，体表热量正在被狂风迅速抽干，必须立刻处置防失温！',
    choices: [
      {
        id: 'put_on_down',
        label: '立即加穿 800蓬羽绒服锁温',
        detail: '开启羽绒保暖层，户外散热速率骤降 -48%',
        requiresGear: 'down',
        badge: '装备联动',
        effectChips: ['开启羽绒层', '体温 +0.5℃', '抗寒大增'],
        outcomeLog: '蓬松羽绒瞬间锁住胸背暖空气，暴雪抽热速度大幅放缓！',
        wearDown: true,
        coreTempDelta: 0.5,
      },
      {
        id: 'wrap_foil_blizz',
        label: '撕开铝箔急救毯紧急裹身',
        detail: '消耗 1 张急救毯反射热量，迅速拉回核心体温',
        requiresGear: 'foil',
        consumeGear: 'foil',
        badge: '消耗急救',
        effectChips: ['急救毯 -1', '体温 +2.0℃'],
        outcomeLog: '银色急救毯牢牢锁住辐射热，你从寒颤边缘迅速稳住体温！',
        coreTempDelta: 2.0,
        staminaDelta: 8,
        animKind: 'foil',
      },
      {
        id: 'pitch_tent_blizz',
        label: '果断原地搭四季帐避雪',
        detail: '打开营地面板架帐隔绝 85% 寒风，彻底止住失温',
        badge: '安全优先',
        effectChips: ['打开营地', '隔风 85%'],
        outcomeLog: '你顶着暴雪选定背风凹地，立刻打开扎营面板搭建四季帐。',
        triggerCampModal: true,
      },
      {
        id: 'push_blizz',
        label: '切换强行军硬顶暴雪冲坡',
        detail: '高风险加速赶路，体温与体能双双剧烈流失',
        badge: '极危',
        effectChips: ['体温 -0.8℃', '体力 -18%'],
        outcomeLog: '迎风狂奔让你喘息剧烈，冷汗蒸发导致体温迅速滑落！',
        coreTempDelta: -0.8,
        staminaDelta: -18,
      },
    ],
  },
  {
    id: 'hypothermia_onset_crisis',
    title: '失温先兆 · 指尖发麻寒颤',
    triggerTag: '核心体温跌破 35.9℃ 触发',
    priority: 95,
    maxCoreTempC: 35.9,
    description: '你的核心体温明显低于安全线，肌肉开始不自主轻颤、握杖发僵，再不复温将逼近 35.0℃ 警戒线！',
    choices: [
      {
        id: 'drink_thermos_crisis',
        label: '急饮保温壶热姜水复温',
        detail: '由内而外提升核心体温并补充水分热量',
        requiresGear: 'thermos',
        consumeGear: 'thermos',
        badge: '消耗急救',
        effectChips: ['热水壶 -1', '体温 +1.2℃', '水分 +30%'],
        outcomeLog: '滚烫姜茶暖透胸腹，发抖的手指重新恢复握力！',
        coreTempDelta: 1.2,
        hydrationDelta: 30,
        staminaDelta: 12,
        animKind: 'thermos',
      },
      {
        id: 'wrap_foil_crisis',
        label: '展开铝箔急救毯快速回热',
        detail: '反射体表热量，快速脱离失温先兆',
        requiresGear: 'foil',
        consumeGear: 'foil',
        badge: '消耗急救',
        effectChips: ['急救毯 -1', '体温 +2.0℃'],
        outcomeLog: '铝箔毯包裹肩背阻隔对流散热，寒颤很快平息。',
        coreTempDelta: 2.0,
        staminaDelta: 6,
        animKind: 'foil',
      },
      {
        id: 'camp_warm_crisis',
        label: '停步扎帐烧雪回温',
        detail: '打开营地面板搭建庇护所并用炉头化水',
        badge: '稳健保命',
        effectChips: ['打开营地', '止住失温'],
        outcomeLog: '你果断放弃继续硬扛，立即寻址扎营复温。',
        triggerCampModal: true,
      },
      {
        id: 'eat_ration_crisis',
        label: '强塞高能路餐靠代谢生热',
        detail: '消耗 1 份冻干路餐，补充热量微微回温',
        requiresGear: 'ration',
        consumeGear: 'ration',
        badge: '补给应急',
        effectChips: ['路餐 -1', '体力 +32%', '体温 +0.5℃'],
        outcomeLog: '高碳水热能入胃，身体略微回暖但仍需防风。',
        staminaDelta: 32,
        coreTempDelta: 0.5,
        animKind: 'ration',
      },
    ],
  },
  {
    id: 'whiteout_fog',
    title: '白毛风浓雾 · 视野骤降',
    triggerTag: '当前白毛风浓雾触发',
    priority: 85,
    weatherKinds: ['fog'],
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '鳌山导航架 · 3476m 白毛风',
    description: '冷暖气流对撞掀起浓白水雾，十米外石堆与山脊轮廓瞬间消失，湿冷空气持续带走热量。',
    choices: [
      {
        id: 'gps_lock',
        label: '用离线轨迹仪锁定红线航向',
        detail: '精准辨明主脊玛尼堆方位，零迷途损耗',
        requiresGear: 'gps',
        badge: '装备破局',
        effectChips: ['能见 +18%', '体力 -4%'],
        outcomeLog: 'GPS 屏上红线笔直清晰，你在白茫茫浓雾中稳稳踩住下一座玛尼堆。',
        visibilityDelta: 18,
        staminaDelta: -4,
        animKind: 'gps',
      },
      {
        id: 'wear_down_fog',
        label: '加穿羽绒服背风等雾散',
        detail: '穿好保暖层抵御湿冷，等待能见度略回升',
        requiresGear: 'down',
        badge: '装备联动',
        effectChips: ['开启羽绒层', '能见 +16%', '体温 +0.3℃'],
        outcomeLog: '套上羽绒后湿冷感顿消，雾隙中隐约现出前方主脊轮廓。',
        wearDown: true,
        coreTempDelta: 0.3,
        visibilityDelta: 16,
        advanceHours: 0.25,
      },
      {
        id: 'blind_walk',
        label: '凭感觉盲目朝前推进',
        detail: '极易偏航多走冤枉坡并大幅散失热量',
        badge: '高危',
        effectChips: ['体力 -16%', '体温 -0.55℃', '能见 -18%'],
        outcomeLog: '浓雾让纵深感彻底失真，绕了一段湿冷陡坡才摸回石堆路标。',
        staminaDelta: -16,
        visibilityDelta: -18,
        coreTempDelta: -0.55,
      },
    ],
  },
  {
    id: 'freezing_rime',
    title: '湿冷雾凇凝结打湿外层',
    triggerTag: '雾/雪高湿低温触发',
    priority: 72,
    weatherKinds: ['fog', 'blizzard'],
    minProgressPct: 30,
    choices: [
      {
        id: 'seal_hardshell',
        label: '拉紧硬壳压胶风雪裙隔湿',
        detail: '三层压胶阻断水汽渗入中层保温绒',
        requiresGear: 'hardshell',
        badge: '装备破局',
        effectChips: ['硬壳锁干', '体温 -0.1℃'],
        outcomeLog: '冰晶在硬壳表面结壳滑落，贴身保暖层保持干爽。',
        coreTempDelta: -0.1,
        staminaDelta: -4,
      },
      {
        id: 'swap_gloves',
        label: '戴防风手套清掉肩头雾凇',
        detail: '双手不冻僵且迅速抖落湿重冰霜',
        requiresGear: 'gloves',
        badge: '装备联动',
        effectChips: ['保住手温', '体温 -0.2℃'],
        outcomeLog: '手套护住指关节，抖净肩头雾凇后行进轻松许多。',
        coreTempDelta: -0.2,
        staminaDelta: -5,
      },
      {
        id: 'ignore_rime',
        label: '不管雾凇硬走靠体温烘干',
        detail: '湿冷极速抽热，核心体温明显下滑',
        badge: '危险',
        effectChips: ['体温 -0.9℃', '体力 -10%'],
        outcomeLog: '冷风吹透湿冷肩背让你连续寒颤，核心体温骤降！',
        coreTempDelta: -0.9,
        staminaDelta: -10,
      },
    ],
    description: '过冷水雾在肩头、手套与背包上迅速结出冰壳，衣表湿度上升会让散热速度成倍飙升。',
  },
  {
    id: 'maijie_gust',
    title: '麦秸岭 9 级横切阵风',
    triggerTag: '到达麦秸岭刃脊主线触发',
    priority: 88,
    zoneIds: ['maijie_ridge'],
    description: '刀劈梁两侧毫无遮挡，狂风裹挟碎雪横向撕扯，重心瞬间被推偏半步。',
    choices: [
      {
        id: 'brace_poles',
        label: '双杖低姿插岩顶风慢挪',
        detail: '登山杖建立三角支点，大幅抵消横风侧推',
        requiresGear: 'poles',
        badge: '装备破局',
        effectChips: ['双杖稳行', '体力 -7%'],
        outcomeLog: '双杖稳稳卡进花岗岩缝隙，你压低重心顶过横风口。',
        staminaDelta: -7,
        coreTempDelta: -0.15,
        animKind: 'poles',
      },
      {
        id: 'crouch_wait',
        label: '背风蹲伏等待阵风间隙',
        detail: '守住中轴线但会吹掉部分热量',
        badge: '稳健',
        effectChips: ['体温 -0.45℃', '推进 15min'],
        outcomeLog: '紧贴岩脊蹲等十秒阵风回落，风势稍歇后平稳通过。',
        coreTempDelta: -0.45,
        staminaDelta: -5,
        advanceHours: 0.25,
      },
      {
        id: 'rush_across',
        label: '硬顶阵风加速冲过刃脊',
        detail: '消耗剧烈且风寒骤增，失衡风险偏高',
        badge: '高耗',
        effectChips: ['体力 -20%', '体温 -0.75℃'],
        outcomeLog: '阵风几乎掀偏重包，体能与体温大幅流失，好在未踏偏刃脊。',
        staminaDelta: -20,
        coreTempDelta: -0.75,
        visibilityDelta: -10,
      },
    ],
  },
  {
    id: 'stone_sea_rock',
    title: '九重石海冰壳松石',
    triggerTag: '到达九重石海主线触发',
    priority: 82,
    zoneIds: ['stone_sea', 'baxian_summit'],
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '九重石海冰川碎石坡',
    description: '脚下一块覆满冰壳的花岗岩巨石突然微微翘动，沉闷摩擦声在石缝深处回荡。',
    choices: [
      {
        id: 'crampon_grip',
        label: '冰爪钢齿咬稳侧步跨离',
        detail: '十齿金属抓地稳如磐石',
        requiresGear: 'crampons',
        badge: '装备破局',
        effectChips: ['冰爪防滑', '体力 -4%'],
        outcomeLog: '钢齿清脆咬合霜岩，你毫不慌乱地跨上稳固母岩。',
        staminaDelta: -4,
        animKind: 'poles',
      },
      {
        id: 'probe_poles',
        label: '先用登山杖敲探再落脚',
        detail: '减速慢行辨明底下空腔',
        requiresGear: 'poles',
        badge: '推荐',
        effectChips: ['双杖探石', '体力 -7%'],
        outcomeLog: '杖尖轻敲便听出底下空腔，绕开松动石阵稳稳推进。',
        staminaDelta: -7,
        advanceHours: 0.2,
        animKind: 'poles',
      },
      {
        id: 'jump_over',
        label: '提气腾跃跨过石缝',
        detail: '重装起跳消耗极大且容易打滑',
        badge: '风险',
        effectChips: ['体力 -19%', '水分 -8%'],
        outcomeLog: '重包在空中狠狠一拽，落地大腿发酸体能大损。',
        staminaDelta: -19,
        hydrationDelta: -8,
      },
    ],
  },
  {
    id: 'snow_mist_branch',
    title: '飞雪掩迹 · 迷途支岔',
    triggerTag: '石海白雾/暴雪触发',
    priority: 80,
    zoneIds: ['stone_sea'],
    weatherKinds: ['fog', 'blizzard'],
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '主脊雾区迷途支岔 · 3476m',
    description: '积雪抹平了碎石踏迹，左侧洼地里隐约有一串模糊脚印偏离了主脊方向。',
    choices: [
      {
        id: 'verify_gps',
        label: '离线轨迹仪核验主脊红线',
        detail: '立即识破闭塞死胡同支岔',
        requiresGear: 'gps',
        badge: '装备破局',
        effectChips: ['识破偏航', '能见 +14%'],
        outcomeLog: '轨迹仪清晰提示左侧为闭塞死胡同，你果断转回右侧玛尼堆！',
        visibilityDelta: 14,
        staminaDelta: -3,
        animKind: 'gps',
      },
      {
        id: 'check_cairn',
        label: '俯身寻找风化岩上的布条',
        detail: '稳步辨识户外路标，消耗少量体力',
        effectChips: ['体力 -9%', '推进 15min'],
        outcomeLog: '在背风石缝后找到鲜橙布条，确认了正确前进方向。',
        staminaDelta: -9,
        advanceHours: 0.25,
      },
      {
        id: 'follow_prints',
        label: '沿模糊旧脚印往左探索',
        detail: '误入死胡同并白白浪费体温体能',
        effectChips: ['体力 -18%', '体温 -0.45℃'],
        outcomeLog: '走出一段才发现乱石封堵，只好气喘吁吁原路折回。',
        staminaDelta: -18,
        coreTempDelta: -0.45,
        visibilityDelta: -14,
      },
    ],
  },
  {
    id: 'gas_pressure_drop',
    title: '高原气罐低温压降',
    triggerTag: '携炉头且处于低温路段触发',
    priority: 65,
    requiresAnyGear: ['stove'],
    minProgressPct: 38,
    weatherKinds: ['fog', 'blizzard', 'night'],
    description: '海拔突破 3300m 加之低温侵袭，气罐出气压力下降，蓝焰微弱跳跃。',
    choices: [
      {
        id: 'warm_canister',
        label: '贴身捂暖气罐 + 钛锅防风沸雪',
        detail: '炉锅协同迅速煮沸热雪水复温',
        requiresGear: 'pot',
        badge: '装备联动',
        effectChips: ['水分 +30%', '体温 +0.9℃', '体力 +12%'],
        outcomeLog: '预热后的气罐火力重燃，钛锅里很快翻起滚热雪水！',
        hydrationDelta: 30,
        coreTempDelta: 0.9,
        staminaDelta: 12,
        animKind: 'stove',
      },
      {
        id: 'eat_ration',
        label: '暂改啃高能冻干路餐应急',
        detail: '消耗 1 份路餐补充热量维持代谢',
        requiresGear: 'ration',
        consumeGear: 'ration',
        badge: '补给应急',
        effectChips: ['路餐 -1', '体力 +34%', '体温 +0.45℃'],
        outcomeLog: '高密度碳水迅速顶住了寒冷下的体力下滑。',
        staminaDelta: 34,
        coreTempDelta: 0.45,
        hydrationDelta: -6,
        animKind: 'ration',
      },
      {
        id: 'save_gas',
        label: '收起炉头节省气量继续走',
        detail: '水分与核心体温略微下滑',
        effectChips: ['水分 -14%', '体温 -0.35℃'],
        outcomeLog: '嘴唇逐渐发干，必须留意下个营地或晴暖窗口补水。',
        hydrationDelta: -14,
        coreTempDelta: -0.35,
      },
    ],
  },
  {
    id: 'radio_storm_warn',
    title: '对讲机截获冷锋暴雪预警',
    triggerTag: '携带对讲机实时播报',
    priority: 76,
    requiresAnyGear: ['radio'],
    weatherKinds: ['clear', 'fog'],
    minProgressPct: 28,
    maxProgressPct: 88,
    description: '对讲机公共频道响起气象站急报：强冷锋即将在主脊爆发短时暴雪，请提前穿好保暖层或靠拢营地！',
    choices: [
      {
        id: 'prep_down_radio',
        label: '立即加穿羽绒服并收紧风帽',
        detail: '抢在冷锋抵达前进入最佳保暖态',
        requiresGear: 'down',
        badge: '装备联动',
        effectChips: ['开启羽绒层', '能见 +10%', '体温 +0.3℃'],
        outcomeLog: '提前完成防寒切换，冷锋压境也从容得多。',
        wearDown: true,
        visibilityDelta: 10,
        coreTempDelta: 0.3,
      },
      {
        id: 'head_to_camp',
        label: '核对风向加快节奏找营地',
        detail: '提升警觉并保持稳健配速',
        badge: '稳健',
        effectChips: ['体力 +8%', '能见 +12%'],
        outcomeLog: '你记录下冷锋抵达方位，开始留心沿途背风营地。',
        visibilityDelta: 12,
        staminaDelta: 8,
      },
      {
        id: 'retreat_early',
        label: '遵循预警主动安全下撤',
        detail: '理性避险收官，获得高安全评分',
        badge: '理性撤离',
        effectChips: ['安全收官'],
        outcomeLog: '你确认冷锋强度超出安全余量，果断启动有序撤离。',
        triggerRetreat: true,
      },
    ],
  },
  {
    id: 'yaowang_shelter',
    title: '药王庙青灰石墙避风点',
    triggerTag: '到达药王庙营地主线触发',
    priority: 84,
    zoneIds: ['yaowang_ridge'],
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '药王庙与高寒营地实景',
    description: '山风掠过古老残墙发出低沉呼啸，半围石墙背后是一处难得的无风干燥碎石营台。',
    choices: [
      {
        id: 'camp_at_wall',
        label: '借残墙搭四季帐休整复温',
        detail: '打开营地面板，风寒隔绝 85% 并可烧雪',
        badge: '推荐',
        effectChips: ['打开营地', '体温 +0.4℃'],
        outcomeLog: '背靠石墙展开四季帐，风声瞬间退到帐布之外。',
        triggerCampModal: true,
        coreTempDelta: 0.4,
      },
      {
        id: 'quick_thermos',
        label: '饮热水短暂歇脚直扑麦秸岭',
        detail: '消耗 1 份热水快速补水回暖',
        requiresGear: 'thermos',
        consumeGear: 'thermos',
        badge: '补给应急',
        effectChips: ['热水壶 -1', '水分 +32%', '体温 +0.9℃'],
        outcomeLog: '热气氤氲中眺望前方刃脊，呼吸与体力重回平稳。',
        hydrationDelta: 32,
        coreTempDelta: 0.9,
        staminaDelta: 18,
        animKind: 'thermos',
      },
      {
        id: 'pass_through',
        label: '记录坐标继续赶往水窝子',
        detail: '趁天气窗口期保留推进节奏',
        effectChips: ['体力 -4%'],
        outcomeLog: '记下石墙位置，稳步迈向麦秸岭刃脊。',
        staminaDelta: -4,
      },
    ],
  },
  {
    id: 'shuowozi_retreat',
    title: '水窝子营地 · 下撤还是冲顶',
    triggerTag: '到达水窝子主线岔口触发',
    priority: 90,
    zoneIds: ['shuowozi_camp'],
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '水窝子营地 · 避风下撤岔口',
    description: '水窝子右侧即是通往「白云峡保护站」的安全林道出口；正前方则是海拔骤升的九重石海与拔仙台。',
    choices: [
      {
        id: 'retreat_baiyun',
        label: '由白云峡安全下撤收官',
        detail: '敬畏自然，带回完整气象与地貌观测',
        badge: 'A 级安全',
        effectChips: ['平安返程'],
        outcomeLog: '评估冷锋与体力后理性下撤，平安抵达保护站！',
        triggerRetreat: true,
      },
      {
        id: 'rest_and_push',
        label: '扎营补水后继续冲顶拔仙台',
        detail: '打开营地面板，蓄满状态再战九重石海',
        badge: '冲顶挑战',
        effectChips: ['打开营地', '水分 +14%'],
        outcomeLog: '决定在水窝子避风休整，养足精神再闯石海。',
        triggerCampModal: true,
        hydrationDelta: 14,
      },
      {
        id: 'refill_filter',
        label: '滤芯直饮山涧活水快速出发',
        detail: '便携净水滤芯直接补满水分与精力',
        requiresGear: 'filter',
        badge: '装备破局',
        effectChips: ['水分 +45%', '体力 +12%'],
        outcomeLog: '清冽甘甜的山涧雪水经滤芯灌满水壶，状态迅速回升。',
        hydrationDelta: 45,
        staminaDelta: 12,
        animKind: 'filter',
      },
    ],
  },
  {
    id: 'night_battery_low',
    title: '极寒长夜 · 头灯低温降压',
    triggerTag: '寒夜时段触发',
    priority: 86,
    requireNight: true,
    description: '零下十几度严寒导致锂电池电压下滑，前方光束亮度出现轻微衰减。',
    choices: [
      {
        id: 'camp_sleep_night',
        label: '立刻搭帐睡袋过夜等日出',
        detail: '寒夜失温速度极快，宿营是最安全选择',
        badge: '安全优先',
        effectChips: ['打开营地', '体力 +6%'],
        outcomeLog: '果断放弃盲目夜行，打开营地面板准备搭帐过夜。',
        triggerCampModal: true,
        staminaDelta: 6,
      },
      {
        id: 'switch_eco',
        label: '切换节能聚光档稳步推进',
        detail: '保护剩余电量并维持脚下石棱清晰',
        requiresGear: 'headlamp',
        badge: '稳健',
        effectChips: ['能见 +10%'],
        outcomeLog: '光圈收窄但脚下岩石依然锐利，请尽快寻找营地。',
        visibilityDelta: 10,
        animKind: 'headlamp',
      },
      {
        id: 'push_full_beam',
        label: '维持强光强行军赶路',
        detail: '寒夜高耗体能并加重低温侵袭',
        badge: '危险',
        effectChips: ['体力 -16%', '体温 -0.6℃'],
        outcomeLog: '寒风扑打灯头，体力与热量都在快速流失！',
        staminaDelta: -16,
        coreTempDelta: -0.6,
      },
    ],
  },
  {
    id: 'dayehai_sunrise',
    title: '大爷海日照云海科考时刻',
    triggerTag: '晴空抵达拔仙台前触发',
    priority: 75,
    zoneIds: ['baxian_summit'],
    weatherKinds: ['clear'],
    scenePhoto: AOTAI_ASSETS.panoCh5Dayehai,
    sceneCaption: '大爷海冰斗湖 · 3590m',
    description: '金色晨光刺破翻涌的秦岭云海，万仙阵雪坡染成琥珀金，大爷海宛如一颗嵌在冰斗中的蓝宝石。',
    choices: [
      {
        id: 'log_science',
        label: '用轨迹仪记录冰斗湖海拔与气象',
        detail: '完成高精度科考档案，身心振奋回暖',
        requiresGear: 'gps',
        badge: '科考满分',
        effectChips: ['体力 +18%', '体温 +0.5℃'],
        outcomeLog: '海拔 3771.2m / 大爷海 3590m 数据归档！暖阳令人充满力量。',
        staminaDelta: 18,
        coreTempDelta: 0.5,
        animKind: 'gps',
      },
      {
        id: 'warm_celebrate',
        label: '平复呼吸稳步完成登顶',
        detail: '缓解高反消耗，保持安全心率冲顶',
        badge: '稳健',
        effectChips: ['体力 +12%', '水分 +12%', '体温 +0.3℃'],
        outcomeLog: '放缓呼吸感受稀薄清冽空气，古庙残垣已近在眼前。',
        staminaDelta: 12,
        hydrationDelta: 12,
        coreTempDelta: 0.3,
      },
    ],
  },
]

export type TrekOutcomeId =
  | 'summit_master'
  | 'wise_retreat'
  | 'ridge_scout'
  | 'abort_hypothermia'
  | 'abort_whiteout'
  | 'abort_exhaustion'

export interface TrekEndingInfo {
  id: TrekOutcomeId
  title: string
  subtitle: string
  rating: 'S' | 'A' | 'B' | 'C'
  success: boolean
  summary: string
  safetyTip: string
}

export const TREK_ENDINGS: Record<TrekOutcomeId, TrekEndingInfo> = {
  summit_master: {
    id: 'summit_master',
    title: '秦岭之巅',
    subtitle: '安全抵达拔仙台 3771.2m 并完成冰斗湖科考',
    rating: 'S',
    success: true,
    summary:
      '你依托科学的防风保暖配装、理性的扎营节奏与精确的导航判断，完整跨越鳌山导航架、麦秸岭刀劈梁、水窝子与九重石海，稳稳站上拔仙台俯瞰大爷海。',
    safetyTip: `${RESERVE_COMPLIANCE_NOTICE}高海拔徒步核心铁律：宁肯提前止步搭帐，绝不硬顶暴雪夜行。`,
  },
  wise_retreat: {
    id: 'wise_retreat',
    title: '敬畏自然者',
    subtitle: '主动通过安全下撤口或预警窗口平安返程',
    rating: 'A',
    success: true,
    summary:
      '面对风云骤变与失温红线，你没有被“登顶执念”裹挟，而是在水窝子或冷锋来临前果断转身。真正的户外精神永远是安全归家。',
    safetyTip: `${RESERVE_COMPLIANCE_NOTICE}在野外，懂得在合适时机下撤的人，永远比盲目推进走得更远。`,
  },
  ridge_scout: {
    id: 'ridge_scout',
    title: '主脊勘察员',
    subtitle: '完成阶段性高海拔地貌演练并安全中止',
    rating: 'B',
    success: true,
    summary:
      '你已实地体验了秦岭冰川主脊的横切风、昼夜温差与营地选址逻辑，并及时控制风险退出。下次可完善睡袋、炉头与锅具协同再战全程。',
    safetyTip: `${RESERVE_COMPLIANCE_NOTICE}合理将背负控制在 20kg 以内，同时配齐“防风+保暖+干燥+热食”四要素。`,
  },
  abort_hypothermia: {
    id: 'abort_hypothermia',
    title: '失温警戒中止',
    subtitle: '安全演练强制复盘 · 核心体温逼近 35.0℃',
    rating: 'C',
    success: false,
    summary:
      '风寒效应与暴雪湿冷叠加使核心体温触及失温红线，系统已触发强制安全撤离复盘。暴雪来临请务必及时穿羽绒、搭帐篷避风或饮热饮/裹急救毯。',
    safetyTip: `${RESERVE_COMPLIANCE_NOTICE}预防失温记住三字诀：挡风、保暖、补热。核心体温低于 35.6℃ 务必立刻止步避风！`,
  },
  abort_whiteout: {
    id: 'abort_whiteout',
    title: '白毛风迷途预警',
    subtitle: '安全演练强制复盘 · 极低能见度导航警报',
    rating: 'C',
    success: false,
    summary:
      '强白毛风令能见度骤降并伴随着严重偏航风险，演练自动中止。在秦岭无人区一旦丧失参考物，原地停步保命永远优于盲目奔走。',
    safetyTip: `${RESERVE_COMPLIANCE_NOTICE}能见度低于 10 米时严禁盲走，立即依靠轨迹仪核对或扎营等待窗口期放晴。`,
  },
  abort_exhaustion: {
    id: 'abort_exhaustion',
    title: '体能透支中止',
    subtitle: '安全演练强制复盘 · 严重脱水与体能枯竭',
    rating: 'C',
    success: false,
    summary:
      '长距离重装爬升加之水分热量断档，体能彻底触底引发安全复盘。合理切换 1x 稳步、使用登山杖、路餐、炉头融雪与多日营地休息能大幅提升续航。',
    safetyTip: `${RESERVE_COMPLIANCE_NOTICE}高海拔低温下口渴感会迟钝，须定时补水与高碳水路餐，避免糖原耗尽诱发次生失温。`,
  },
}

export const ALL_ENDING_IDS: TrekOutcomeId[] = [
  'summit_master',
  'wise_retreat',
  'ridge_scout',
  'abort_hypothermia',
  'abort_whiteout',
  'abort_exhaustion',
]
