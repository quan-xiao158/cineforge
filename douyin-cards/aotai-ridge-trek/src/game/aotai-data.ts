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
  completeSummit?: boolean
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
  requireNearBaiyunExit?: boolean
  requireInDeadEnd?: boolean
  requireNearDayehaiOverlook?: boolean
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

export const CH3_INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  shuowozi_spring: {
    id: 'interact_shuowozi_spring',
    title: '水窝子活水山涧',
    triggerTag: '第三章补给点 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh1Stream,
    sceneCaption: '水窝子谷底活水山涧 · 3104m',
    description:
      '全线最珍贵的山涧活水顺着花岗岩浅滩缓缓流淌。在这里可用便携净水滤芯直接饮用，或搭配气罐炉与钛锅煮沸热姜茶回温排湿。',
    choices: [
      {
        id: 'swz_spring_filter',
        label: '滤芯直饮甘冽雪水',
        detail: '便携净水滤芯直滤山涧活水，快速补水并恢复体力',
        requiresGear: 'filter',
        badge: '装备破局',
        effectChips: ['水分 +50%', '体力 +10%'],
        outcomeLog: '山涧雪水清冽甘甜，滤芯直饮瞬间补充了大量水分！',
        hydrationDelta: 50,
        staminaDelta: 10,
        animKind: 'filter',
      },
      {
        id: 'swz_spring_boil',
        label: '气罐炉+钛锅烧沸热姜茶',
        detail: '煮沸活水驱散寒意并烘排内层潮气（需炉头，配钛锅更佳）',
        requiresGear: 'stove',
        badge: '推荐协同',
        effectChips: ['水分 +38%', '体温 +1.0℃', '湿度 -12%'],
        outcomeLog: '炉焰呼呼作响，热姜茶下肚后体温回升、内层也干爽许多！',
        hydrationDelta: 38,
        coreTempDelta: 1.0,
        moistureDelta: -12,
        animKind: 'stove',
      },
      {
        id: 'swz_spring_sip',
        label: '捧起冷雪水应急浅饮',
        detail: '解渴但冰凉刺骨，会轻微拉低核心体温并增加潮意',
        badge: '应急补水',
        effectChips: ['水分 +20%', '体温 -0.4℃', '湿度 +4%'],
        outcomeLog: '喝了几口冰水稍解干渴，但冷意直往胃里钻，需尽快保暖。',
        hydrationDelta: 20,
        coreTempDelta: -0.4,
        moistureDelta: 4,
      },
    ],
  },
  baiyun_exit_sign: {
    id: 'interact_baiyun_exit_sign',
    title: '白云峡安全下撤口路牌',
    triggerTag: '第三章安全出口 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '白云峡保护站下撤岔口 · 3102m',
    description:
      '右侧风化木牌与橙色箭头清晰指向白云峡林道。现实中若遇天气恶化或体能不足，果断选择理性下撤同样是高水准户外决策（A 级「敬畏自然者」）。',
    choices: [
      {
        id: 'by_sign_retreat',
        label: '顺白云峡林道平安撤离',
        detail: '敬畏自然理性止步，以 A 级评价安全收官',
        badge: 'A 级安全',
        effectChips: ['理性下撤', 'A 级称号'],
        outcomeLog: '山永远在那里，平安归家才是完整旅程！你沿白云峡林道稳步撤离。',
        unlockAlbumId: 'album_ch3_shuowozi',
        triggerRetreat: true,
      },
      {
        id: 'by_sign_camp',
        label: '留守水窝子扎营评估明日天气',
        detail: '先打开营地面板搭帐排湿，待天色明朗再做决定',
        badge: '稳健休整',
        effectChips: ['打开营地', '避风 88%'],
        outcomeLog: '你决定先回水窝子扎帐整备，观察冷湖降温与明日气象窗口。',
        triggerCampModal: true,
      },
    ],
  },
}

export const CH4_INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  feijiliang_memorial: {
    id: 'interact_feijiliang_memorial',
    title: '3481m 飞机梁石台',
    triggerTag: '第四章地标 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '飞机梁垭口玛尼石台 · 3481m',
    description:
      '告别落叶松林线后，裸露花岗岩与高空强风铺满视野。远方层层叠叠的灰色巨石阵便是九重石海，起雾时务必盯紧玛尼堆与离线轨迹。',
    choices: [
      {
        id: 'fj_log_survey',
        label: '记录冰川石海坡度与风速数据',
        detail: '更新气象冷锋雷达并振奋恢复少量状态',
        badge: '科考推荐',
        effectChips: ['冷锋预警', '能见 +8%', '体力 +4%'],
        outcomeLog: '已归档飞机梁地貌与风速样本，雷达已更新前方雾区变化！',
        triggerWeatherForecast: true,
        visibilityDelta: 8,
        staminaDelta: 4,
        animKind: 'gps',
      },
      {
        id: 'fj_check_crampons',
        label: '顺便核查冰爪与登山杖扣具',
        detail: '切回 1x 稳步姿态并微幅散去内层潮气',
        badge: '防滑整备',
        effectChips: ['切回 1x', '湿度 -3%'],
        outcomeLog: '扣具锁紧完毕，已做好踏入覆冰石海的准备。',
        setPaceMode: 1,
        moistureDelta: -3,
      },
    ],
  },
  stone_sea_ring: {
    id: 'interact_stone_sea_ring',
    title: '石海避风石阵环',
    triggerTag: '第四章营地 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '九重石海干砌石环营地 · 3518m',
    description:
      '花岗岩巨石围成的半封闭 C 型避风石圈恰好挡住主脊寒风，内径宽敞平整，是冲顶拔仙台前最后一座可稳固扎帐的正式营地。',
    choices: [
      {
        id: 'ss_ring_camp',
        label: '在干砌石环内搭四季帐避风休整',
        detail: '打开营地面板，营帐将稳固落于避风石圈中央',
        badge: '稳健推荐',
        effectChips: ['打开营地', '避风石圈'],
        outcomeLog: '避风石环内风势明显减弱，准备搭帐烤干湿气蓄力冲顶。',
        unlockAlbumId: 'album_ch4_stonesea',
        triggerCampModal: true,
      },
      {
        id: 'ss_ring_pause',
        label: '仅短暂避风喝口热水继续',
        detail: '靠石墙回暖喘口气，保持节奏推进万仙阵',
        badge: '轻度休整',
        effectChips: ['体温 +0.2℃', '体力 +5%'],
        outcomeLog: '背靠花岗岩墙歇了两分钟，体温与精神略有回稳。',
        unlockAlbumId: 'album_ch4_stonesea',
        coreTempDelta: 0.2,
        staminaDelta: 5,
      },
    ],
  },
}

export const CH5_INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  wanxian_monolith: {
    id: 'interact_wanxian_monolith',
    title: '万仙阵风口石塔',
    triggerTag: '第五章地标 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '万仙阵冰川石塔风口 · 3655m',
    description:
      '叠层花岗岩石塔与高寒风标矗立在 3655m 无植被风口，空气已明显稀薄。前方右侧支岔通往大爷海观景石屋，正前方则是拔仙台终极雪脊。',
    choices: [
      {
        id: 'wx_monolith_radar',
        label: '核对万仙阵风标与冷锋方向',
        detail: '刷新气象冷锋雷达并小幅提升视野与信心',
        badge: '科考推荐',
        effectChips: ['冷锋预警', '能见 +10%', '体力 +4%'],
        outcomeLog: '已核对万仙阵风标与高空冷锋方向，雷达窗口已更新！',
        triggerWeatherForecast: true,
        visibilityDelta: 10,
        staminaDelta: 4,
        animKind: 'gps',
      },
      {
        id: 'wx_monolith_pace',
        label: '调整呼吸切回 1x 匀步适应稀薄空气',
        detail: '低氧区放缓配速能显著降低体能与水分消耗',
        badge: '稳健节奏',
        effectChips: ['切回 1x', '湿度 -3%'],
        outcomeLog: '已放慢步频改为深呼深吸，呼吸节奏平稳许多。',
        setPaceMode: 1,
        moistureDelta: -3,
      },
    ],
  },
  dayehai_overlook_board: {
    id: 'interact_dayehai_overlook_board',
    title: '大爷海 3590m 观测牌',
    triggerTag: '第五章冰斗湖 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh5Dayehai,
    sceneCaption: '大爷海冰斗湖观景台 · 3625m',
    description:
      '脚下冰斗洼地里静卧着秦岭最高冰川湖——大爷海（3590m）。干砌石屋背风面可搭帐整备，也可使用便携净水滤芯直饮冰融水补足状态。',
    choices: [
      {
        id: 'dyh_board_filter',
        label: '便携滤芯直饮大爷海冰融水',
        detail: '补满高海拔流失水分并小幅恢复体力',
        requiresGear: 'filter',
        badge: '装备破局',
        effectChips: ['水分 +52%', '体力 +10%'],
        outcomeLog: '冰斗湖融水清冽甘甜，直饮后状态迅速满格回稳！',
        hydrationDelta: 52,
        staminaDelta: 10,
        animKind: 'filter',
      },
      {
        id: 'dyh_board_camp',
        label: '进科考石屋旁扎营休整',
        detail: '打开营地面板，搭帐排湿迎接终章拔仙台',
        badge: '稳健休整',
        effectChips: ['打开营地', '避风石屋'],
        outcomeLog: '石屋旁平整开阔且近水源，是冲顶前绝佳的整备点。',
        triggerCampModal: true,
      },
      {
        id: 'dyh_board_log',
        label: '抄录 3590m 冰斗湖水文数据',
        detail: '归档大爷海珍贵科考照片与湖盆观测笔记',
        badge: '解锁相册',
        effectChips: ['解锁剧照', '体力 +6%'],
        outcomeLog: '已将大爷海 3590m 水文观测与影像归档至科考相册！',
        unlockAlbumId: 'album_ch5_dayehai',
        staminaDelta: 6,
      },
    ],
  },
}

export const CH6_INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  baxian_summit_stele: {
    id: 'interact_baxian_summit_stele',
    title: '3771.2m 拔仙台测绘顶标方碑',
    triggerTag: '第六章顶峰 · 可交互',
    scenePhoto: AOTAI_ASSETS.panoCh6Baxian,
    sceneCaption: '秦岭最高峰测绘顶标 · 3771.2m',
    description:
      '花岗岩方碑与三角测绘觇标巍然矗立于秦岭屋脊之上。请牢记现实中太白山国家级自然保护区核心区严禁非法穿越，本作品仅作冰川地貌科考与防失温安全演练。',
    choices: [
      {
        id: 'bx_stele_log',
        label: '核对 3771.2m 海拔坐标并留影',
        detail: '归档秦岭最高峰测绘影像至科考相册',
        badge: '解锁相册',
        effectChips: ['解锁剧照', '海拔归档'],
        outcomeLog: '3771.2m 测绘顶标坐标已写入科考影像相册！',
        unlockAlbumId: 'album_ch6_baxian',
        animKind: 'gps',
      },
      {
        id: 'bx_stele_respect',
        label: '默念保护区公约致敬秦岭',
        detail: '怀抱敬畏之心欣赏四向雪峰与云海',
        badge: '敬畏自然',
        effectChips: ['体力 +5%'],
        outcomeLog: '心怀敬畏，静看秦岭群峰与大爷海碧波尽收眼底。',
        staminaDelta: 5,
      },
    ],
  },
}

export const INTERACTABLE_EVENTS: Record<string, TrekEvent> = {
  ...CH1_INTERACTABLE_EVENTS,
  ...CH2_INTERACTABLE_EVENTS,
  ...CH3_INTERACTABLE_EVENTS,
  ...CH4_INTERACTABLE_EVENTS,
  ...CH5_INTERACTABLE_EVENTS,
  ...CH6_INTERACTABLE_EVENTS,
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
        unlockAlbumId: 'album_ch2_maijie',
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
        unlockAlbumId: 'album_ch2_maijie',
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
    zoneIds: ['stone_sea'],
    minZ: -505,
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
    priority: 89,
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
        unlockAlbumId: 'album_ch3_shuowozi',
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
    id: 'ch3_valley_cold_pool',
    title: '谷底冷湖降温 · 辐射散寒预警',
    triggerTag: '第三章 · 水窝子冷湖效应',
    priority: 91,
    zoneIds: ['shuowozi_camp'],
    minHourOfDay: 17.2,
    maxHourOfDay: 6.5,
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '水窝子冷湖夜寒 · 3100m',
    description:
      '虽挡住了高空横风，但傍晚晴冷空气下沉聚集形成典型「冷湖效应」，谷底降温反而比半山更狠！如果内层仍带潮气，必须尽快保暖避风。',
    choices: [
      {
        id: 'cold_pool_camp',
        label: '立即搭四季帐并点炉烘衣',
        detail: '打开营地面板搭建庇护所并排掉内层湿气',
        badge: '稳健推荐',
        effectChips: ['打开营地', '湿度 -6%'],
        outcomeLog: '你在落叶松谷底选定平地，迅速展开四季帐阻隔冷湖寒气。',
        triggerCampModal: true,
        moistureDelta: -6,
      },
      {
        id: 'cold_pool_down',
        label: '加穿羽绒服守住核心体温',
        detail: '立刻穿起保暖层，抵御谷底沉降冷气',
        requiresGear: 'down',
        badge: '装备联动',
        effectChips: ['开启羽绒层', '体温 +0.4℃'],
        outcomeLog: '800蓬羽绒及时锁住热量，冷湖寒意被牢牢隔在衣外。',
        wearDown: true,
        coreTempDelta: 0.4,
      },
      {
        id: 'cold_pool_endure',
        label: '省下气量干扛谷底夜寒',
        detail: '低温与潮意叠加消耗核心体温与体能',
        badge: '失温隐患',
        effectChips: ['体温 -0.75℃', '体力 -10%'],
        outcomeLog: '谷底寒气直透衣缝，体温与体力双双下滑，务必尽快补热！',
        coreTempDelta: -0.75,
        staminaDelta: -10,
      },
    ],
  },
  {
    id: 'ch3_baiyun_farewell',
    title: '抵达白云峡保护站 · 平安下撤',
    triggerTag: '第三章支岔终点 · 安全仪式',
    priority: 99,
    requireNearBaiyunExit: true,
    scenePhoto: AOTAI_ASSETS.panoCh3Camp2800,
    sceneCaption: '白云峡安全下撤出口 · 3042m',
    description:
      '你沿林道稳步抵达白云峡保护站界桩。理性评估天气与体能后主动下撤，同样是高水准户外决策——山永远在那里，平安归家才是完整旅程！',
    choices: [
      {
        id: 'baiyun_confirm_exit',
        label: '抵达白云峡保护站，平安结束演练',
        detail: '授予 A 级「敬畏自然者」高安全评分称号',
        badge: 'A 级安全',
        effectChips: ['平安收官', '敬畏自然者'],
        outcomeLog: '已抵达白云峡保护站安全出口！理性下撤，山海长存，平安归家。',
        unlockAlbumId: 'album_ch3_shuowozi',
        triggerRetreat: true,
      },
      {
        id: 'baiyun_turn_back',
        label: '临时折返回营地继续观察',
        detail: '返回主脊水窝子营地，消耗少量体力',
        badge: '继续演练',
        effectChips: ['体力 -4%'],
        outcomeLog: '你记录下保护站位置，转身返回水窝子营地继续评估窗口。',
        staminaDelta: -4,
      },
    ],
  },
  {
    id: 'ch3_shuowozi_depart',
    title: '出谷陡攀 · 第三章完成',
    triggerTag: 'D3 里程碑 · 告别林线遮蔽',
    priority: 94,
    maxZ: -422,
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '飞机梁与九重石海前缘 · 3255m',
    description:
      '告别最后一片落叶松谷荫，前方突然铺开无遮蔽的裸岩巨石与冰川遗迹。第四章将迎战飞机梁强风与九重石海雾区导航考验。',
    choices: [
      {
        id: 'ch3_depart_steady',
        label: '切稳健配速迎战飞机梁与石海',
        detail: '点亮第三章里程碑并切回 1x 稳步蓄力',
        badge: '稳健推荐',
        effectChips: ['第三章达成', '切回 1x', '体力 +5%'],
        outcomeLog: '已点亮 D3 水窝子里程碑！稳步踏入飞机梁与九重石海荒原。',
        unlockAlbumId: 'album_ch3_shuowozi',
        chapterMilestone: 3,
        setPaceMode: 1,
        staminaDelta: 5,
      },
      {
        id: 'ch3_depart_push',
        label: '回头扎好防风拉链直接强推',
        detail: '保留当前节奏冲上飞机梁，微耗少量热量',
        badge: '节奏推进',
        effectChips: ['第三章达成', '体温 -0.15℃'],
        outcomeLog: '已点亮 D3 水窝子里程碑！迎面冷风骤强，留意冰爪与轨迹仪。',
        unlockAlbumId: 'album_ch3_shuowozi',
        chapterMilestone: 3,
        coreTempDelta: -0.15,
      },
    ],
  },
  {
    id: 'ch4_feijiliang_ascent',
    title: '飞机梁碎石陡升 · 冰爪检验',
    triggerTag: '第四章 · 3481m 巨石风口',
    priority: 92,
    zoneIds: ['stone_sea'],
    minZ: -458,
    maxZ: -432,
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '飞机梁碎石陡攀段 · 3481m',
    description:
      '离开林线后坡面铺满松动花岗岩与薄冰霜层，高空横风骤然拉满。稳住每一次落脚重心、控制汗量是穿越石海的关键。',
    choices: [
      {
        id: 'fj_ascent_crampons',
        label: '踩稳十齿冰爪稳步攀上垭口',
        detail: '金属钢齿紧咬冰岩，极低体力与湿度损耗',
        requiresGear: 'crampons',
        badge: '装备破局',
        effectChips: ['体力 -4%', '湿度 +4%'],
        outcomeLog: '十齿冰爪在霜岩上稳稳咬合，你从容登上 3481m 飞机梁！',
        staminaDelta: -4,
        moistureDelta: 4,
        animKind: 'poles',
      },
      {
        id: 'fj_ascent_poles',
        label: '碳纤双杖三点支撑缓升',
        detail: '借双杖探稳石缝，均衡分配重心通过坡面',
        requiresGear: 'poles',
        badge: '装备联动',
        effectChips: ['体力 -7%', '湿度 +8%'],
        outcomeLog: '双杖稳稳探清松石间隙，平稳登顶飞机梁垭口。',
        staminaDelta: -7,
        moistureDelta: 8,
        animKind: 'poles',
      },
      {
        id: 'fj_ascent_rush',
        label: '重装快步强冲碎石陡坡',
        detail: '体能与水分剧烈流失，内层迅速闷汗',
        badge: '高耗警示',
        effectChips: ['体力 -16%', '水分 -10%', '湿度 +18%'],
        outcomeLog: '一路喘息冲上垭口，后背潮湿且双腿明显发沉。',
        staminaDelta: -16,
        hydrationDelta: -10,
        moistureDelta: 18,
      },
    ],
  },
  {
    id: 'ch4_deadend_trap',
    title: '乱石封堵 · 误入迷途死胡同',
    triggerTag: '第四章支岔 · 雾区导航演练',
    priority: 98,
    requireInDeadEnd: true,
    scenePhoto: AOTAI_ASSETS.panoCh2Nav,
    sceneCaption: '九重石海迷途支岔终点 · 3542m',
    description:
      '乱石封堵无法通行，已启动安全轨迹折返提示！雾中误跟旧布条偏离主脊会白白耗费宝贵体力与体温，切记紧盯离线轨迹与玛尼堆。',
    choices: [
      {
        id: 'deadend_gps',
        label: '用离线轨迹仪锁定最近主脊玛尼堆',
        detail: '迅速校正方位并安全退回右侧主脊线',
        requiresGear: 'gps',
        badge: '装备破局',
        effectChips: ['能见 +14%', '体力 -4%'],
        outcomeLog: 'GPS 精确指明主脊方位，你迅速折返重回正途！',
        visibilityDelta: 14,
        staminaDelta: -4,
        animKind: 'gps',
      },
      {
        id: 'deadend_backtrack',
        label: '俯身找回脚印沿原路折返',
        detail: '耗费时间、体力与部分体温退回岔口',
        badge: '稳妥折返',
        effectChips: ['体力 -12%', '体温 -0.4℃', '推进 15min'],
        outcomeLog: '费了些力气寻回原路印记，务必退回右侧玛尼堆主脊！',
        staminaDelta: -12,
        coreTempDelta: -0.4,
        advanceHours: 0.25,
      },
    ],
  },
  {
    id: 'ch4_stone_sea_complete',
    title: '穿越九重石海 · 第四章完成',
    triggerTag: 'D4 里程碑 · 万仙阵入口',
    priority: 95,
    maxZ: -502,
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '万仙阵前缘 · 3540m',
    description:
      '你稳稳越过无植被的第四纪冰川巨石群与雾区岔口！前方便是海拔 3540m 以上的万仙阵极寒雪坡与冰斗湖大爷海方向。',
    choices: [
      {
        id: 'ch4_prep_warm',
        label: '整备防寒迎战第五章大爷海雪坡',
        detail: '点亮第四章里程碑并穿上羽绒锁温蓄力',
        badge: '稳健推荐',
        effectChips: ['第四章达成', '开启羽绒层', '体力 +6%'],
        outcomeLog: '已点亮 D4 九重石海里程碑！锁住暖温准备迎接第五章极寒雪坡。',
        unlockAlbumId: 'album_ch4_stonesea',
        chapterMilestone: 4,
        wearDown: true,
        staminaDelta: 6,
      },
      {
        id: 'ch4_save_energy',
        label: '切回 1x 保存体能准备冲顶',
        detail: '点亮第四章里程碑，调整呼吸并补稳水分',
        badge: '节能节奏',
        effectChips: ['第四章达成', '切回 1x', '水分 +6%'],
        outcomeLog: '已点亮 D4 九重石海里程碑！切换稳步保持状态向拔仙台进发。',
        unlockAlbumId: 'album_ch4_stonesea',
        chapterMilestone: 4,
        setPaceMode: 1,
        hydrationDelta: 6,
      },
    ],
  },
  {
    id: 'ch5_wanxian_altitude',
    title: '3600m+ 高原低氧 · 呼吸调频',
    triggerTag: '第五章 · 万仙阵稀薄空气层',
    priority: 93,
    zoneIds: ['wanxian_array'],
    minZ: -524,
    maxZ: -509,
    scenePhoto: AOTAI_ASSETS.panoCh4StoneSea,
    sceneCaption: '万仙阵极寒雪坡 · 3600m+',
    description:
      '跨入海拔 3600m 以上稀薄空气层后，呼吸明显加深、强行军耗能大幅攀升。放缓配速或补口热水，是在高海拔稳住心肺节奏的关键。',
    choices: [
      {
        id: 'wx_alt_steady',
        label: '立刻切 1x 深呼深吸稳住心率',
        detail: '放慢节奏适应稀薄空气并散去微汗',
        badge: '科考推荐',
        effectChips: ['切回 1x', '体力 +6%', '湿度 -4%'],
        outcomeLog: '切换 1x 匀步后喘息渐渐平复，高海拔适应感好了很多。',
        setPaceMode: 1,
        staminaDelta: 6,
        moistureDelta: -4,
      },
      {
        id: 'wx_alt_thermos',
        label: '停步喝热水暖肺提神',
        detail: '消耗 1 壶热姜茶快速补水回暖并提振体能',
        requiresGear: 'thermos',
        consumeGear: 'thermos',
        badge: '补给联动',
        effectChips: ['热水壶 -1', '水分 +30%', '体温 +0.9℃', '体力 +14%'],
        outcomeLog: '温热姜茶润开干冷呼吸道，体能与核心体温同步回升！',
        hydrationDelta: 30,
        coreTempDelta: 0.9,
        staminaDelta: 14,
        animKind: 'thermos',
      },
      {
        id: 'wx_alt_rush',
        label: '维持 3x 快冲一口气翻越风口',
        detail: '低氧下强冲会导致体力、水分急剧下滑且易闷汗',
        badge: '高耗警示',
        effectChips: ['体力 -18%', '水分 -12%', '湿度 +14%'],
        outcomeLog: '稀薄空气里硬冲消耗极大，必须赶紧放慢步频调整呼吸。',
        staminaDelta: -18,
        hydrationDelta: -12,
        moistureDelta: 14,
      },
    ],
  },
  {
    id: 'ch5_dayehai_cirque_survey',
    title: '大爷海冰斗湖水文科考',
    triggerTag: '第五章支岔 · 3590m 冰川湖',
    priority: 96,
    requireNearDayehaiOverlook: true,
    scenePhoto: AOTAI_ASSETS.panoCh5Dayehai,
    sceneCaption: '大爷海冰斗湖观测台 · 3625m',
    description:
      '晨光映照下的大爷海静卧于花岗岩冰斗碗盆之中，湖面泛着冷冽深蓝光泽。完成水文测绘即可解锁第五章珍贵科考影像！',
    choices: [
      {
        id: 'dyh_survey_gps',
        label: '用轨迹仪测绘 3590m 冰斗湖档案',
        detail: '记录冰川湖坐标与水温并振奋回温',
        requiresGear: 'gps',
        badge: '科考满分',
        effectChips: ['解锁剧照', '体力 +12%', '体温 +0.4℃'],
        outcomeLog: '大爷海 3590m 水文档案归档成功，科考相册已点亮！',
        unlockAlbumId: 'album_ch5_dayehai',
        staminaDelta: 12,
        coreTempDelta: 0.4,
        animKind: 'gps',
      },
      {
        id: 'dyh_survey_view',
        label: '在避风石屋旁驻足静赏日照金山',
        detail: '缓解呼吸疲劳并散去内层潮气，解锁剧照',
        badge: '解锁相册',
        effectChips: ['解锁剧照', '体力 +8%', '湿度 -5%'],
        outcomeLog: '背靠石屋静看湖光雪峰，呼吸与心境彻底平稳下来。',
        unlockAlbumId: 'album_ch5_dayehai',
        staminaDelta: 8,
        moistureDelta: -5,
      },
    ],
  },
  {
    id: 'ch5_wanxian_complete',
    title: '翻越万仙阵 · 第五章完成',
    triggerTag: 'D5 里程碑 · 冲顶前缘',
    priority: 95,
    maxZ: -530,
    scenePhoto: AOTAI_ASSETS.panoCh5Dayehai,
    sceneCaption: '拔仙台终章雪脊南口 · 3689m',
    description:
      '你已完成万仙阵高海拔雪脊考验，前方仅剩最后 14 米陡雪脊便可抵达秦岭最高峰拔仙台 3771.2m！做好最终保暖与配速整备。',
    choices: [
      {
        id: 'ch5_prep_down',
        label: '穿上羽绒迎战终章拔仙台 3771.2m',
        detail: '点亮第五章里程碑，锁定暖温冲顶',
        badge: '稳健推荐',
        effectChips: ['第五章达成', '开启羽绒层', '体力 +6%'],
        outcomeLog: '已点亮 D5 万仙阵里程碑！锁住核心体温迈向拔仙台古庙。',
        chapterMilestone: 5,
        wearDown: true,
        staminaDelta: 6,
      },
      {
        id: 'ch5_prep_pace',
        label: '切稳健节奏保存体力冲顶',
        detail: '点亮第五章里程碑，切回 1x 并补稳水分',
        badge: '节奏推进',
        effectChips: ['第五章达成', '切回 1x', '水分 +6%'],
        outcomeLog: '已点亮 D5 万仙阵里程碑！稳步迎战最后一段终极雪脊。',
        chapterMilestone: 5,
        setPaceMode: 1,
        hydrationDelta: 6,
      },
    ],
  },
  {
    id: 'ch6_final_ridge_wind',
    title: '拔仙台终极横风检核',
    triggerTag: '第六章 · 最后十米冲顶雪脊',
    priority: 94,
    zoneIds: ['baxian_summit'],
    minZ: -543,
    maxZ: -535,
    scenePhoto: AOTAI_ASSETS.panoCh6Baxian,
    sceneCaption: '拔仙台冲顶陡雪脊 · 3742m',
    description:
      '距离 3771.2m 古庙平顶台地仅一步之遥！高空横风掠过陡雪脊呼啸作响，守住重心与核心体温即可完成全线收官。',
    choices: [
      {
        id: 'ch6_wind_poles',
        label: '冰爪+双杖低姿顶住最后十米横风',
        detail: '三点支撑稳健踏上秦岭最高峰',
        requiresGear: 'poles',
        badge: '装备破局',
        effectChips: ['双杖稳行', '体力 -5%'],
        outcomeLog: '双杖稳稳扎进雪脊，你从容穿过最后十米强风带！',
        staminaDelta: -5,
        animKind: 'poles',
      },
      {
        id: 'ch6_wind_down',
        label: '紧拉羽绒风帽稳步贴轴挪进',
        detail: '锁住核心体温，稳稳踏上古庙台地',
        requiresGear: 'down',
        badge: '保暖推荐',
        effectChips: ['开启羽绒层', '体温 +0.2℃', '体力 -8%'],
        outcomeLog: '羽绒与风帽隔绝了终极横风，前方已看见古庙残垣！',
        wearDown: true,
        coreTempDelta: 0.2,
        staminaDelta: -8,
      },
      {
        id: 'ch6_wind_push',
        label: '咬牙无缓冲硬顶强风冲刺',
        detail: '体力与体温骤降，仍接近峰顶平台',
        badge: '高耗警示',
        effectChips: ['体力 -16%', '体温 -0.6℃'],
        outcomeLog: '顶着狂风喘息登坡，寒意直扑面颊，幸好古庙近在眼前。',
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
    minZ: -543,
    maxZ: -535,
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

export const SUMMIT_CEREMONY_EVENT: TrekEvent = {
  id: 'ch6_baxian_summit_ceremony',
  title: '登顶拔仙台 · 3771.2m',
  triggerTag: '第六章终章 · 封顶仪式',
  priority: 100,
  albumId: 'album_ch6_baxian',
  scenePhoto: AOTAI_ASSETS.panoCh6Baxian,
  sceneCaption: '秦岭主峰拔仙台古庙 · 3771.2m',
  description:
    '你已稳稳站上秦岭最高峰拔仙台 3771.2m！此刻气温与时间已为你安全冻结，可以留驻峰顶自由环视 360° 日照金山与大爷海，随时点击右下角金色按钮完成封顶结算。',
  choices: [
    {
      id: 'summit_free_roam',
      label: '留驻峰顶自由环视 360° 日照金山',
      detail: '无失温扣血、通透金光视角俯瞰雪峰与大爷海，随时可结算',
      badge: '推荐体验',
      effectChips: ['冻结消耗', '通透金光', '360° 环视'],
      outcomeLog: '已开启拔仙台 3771.2m 自由环视模式！拖动视角欣赏秦岭云海与大爷海吧。',
      unlockAlbumId: 'album_ch6_baxian',
    },
    {
      id: 'summit_finish_now',
      label: '立即完成 3771.2m S 级封顶结算',
      detail: '进入结业复盘页查看流派徽章与全六章科考相册',
      badge: 'S 级荣耀',
      effectChips: ['封顶结算', '解锁相册'],
      outcomeLog: '已完成秦岭主峰拔仙台 3771.2m 科考演练封顶结算！',
      unlockAlbumId: 'album_ch6_baxian',
      completeSummit: true,
    },
  ],
}

export interface ExpeditionBadge {
  id:
    | 'rational_guardian'
    | 'alpine_scientist'
    | 'ultralight_runner'
    | 'fortress_survivor'
    | 'iron_will_hiker'
  name: string
  comment: string
}

export interface ExpeditionBadgeInput {
  outcome: TrekOutcomeId | null
  unlockedAlbumIds: string[]
  inspectedInteractables: string[]
  totalWeightKg: number
  coldProtectionC: number
  minCoreTempC: number
}

export function evaluateExpeditionBadge(state: ExpeditionBadgeInput): ExpeditionBadge {
  if (state.outcome === 'wise_retreat') {
    return {
      id: 'rational_guardian',
      name: '理性避险派',
      comment: '读懂山风预警及时转身，安全归家即满分智慧',
    }
  }
  if (state.unlockedAlbumIds.length >= 5 || state.inspectedInteractables.length >= 6) {
    return {
      id: 'alpine_scientist',
      name: '全图科考家',
      comment: '完整归档秦岭垂直带地貌与水文科考影像',
    }
  }
  if (state.outcome === 'summit_master' && state.totalWeightKg < 14.0) {
    return {
      id: 'ultralight_runner',
      name: '轻量快穿派',
      comment: '极简背负控制优异，高海拔体能分配游刃有余',
    }
  }
  if (state.coldProtectionC >= 20 && state.minCoreTempC >= 35.9) {
    return {
      id: 'fortress_survivor',
      name: '重装堡垒派',
      comment: '防风保暖体系完备，全程核心体温稳如磐石',
    }
  }
  return {
    id: 'iron_will_hiker',
    name: '稳健穿越者',
    comment: '遵循科学配速与扎营节奏完成本次演练',
  }
}

export interface AlbumCardDef {
  id: string
  chapterLabel: string
  title: string
  photo: string
  unlockHint: string
}

export const AOTAI_ALBUM_CARDS: AlbumCardDef[] = [
  {
    id: 'album_ch1_tangkou',
    chapterLabel: 'D1',
    title: '塘口禁穿界碑与盆景园云海',
    photo: AOTAI_ASSETS.panoCh1Bonsai,
    unlockHint: '检视 2560m 警示牌或完成第一章',
  },
  {
    id: 'album_ch2_maijie',
    chapterLabel: 'D2',
    title: '鳌山导航架与刀劈梁刃脊',
    photo: AOTAI_ASSETS.panoCh2Nav,
    unlockHint: '跨越麦秸岭刀劈梁完成第二章',
  },
  {
    id: 'album_ch3_shuowozi',
    chapterLabel: 'D3',
    title: '水窝子落叶松避风谷底',
    photo: AOTAI_ASSETS.panoCh3Camp2800,
    unlockHint: '完成第三章或在白云峡安全下撤',
  },
  {
    id: 'album_ch4_stonesea',
    chapterLabel: 'D4',
    title: '九重石海第四纪花岗岩海',
    photo: AOTAI_ASSETS.panoCh4StoneSea,
    unlockHint: '完成第四章或检视石海避风石阵环',
  },
  {
    id: 'album_ch5_dayehai',
    chapterLabel: 'D5',
    title: '大爷海冰斗湖 3590m',
    photo: AOTAI_ASSETS.panoCh5Dayehai,
    unlockHint: '完成大爷海水文科考或检视观测牌',
  },
  {
    id: 'album_ch6_baxian',
    chapterLabel: 'D6',
    title: '拔仙台古庙顶峰 3771.2m',
    photo: AOTAI_ASSETS.panoCh6Baxian,
    unlockHint: '登顶拔仙台或检视测绘顶标方碑',
  },
]

export interface PersistedAlbumStore {
  version: 1
  unlockedIds: string[]
  bestElevationM: number
  lowestSafeTempC: number
  summitCount: number
  retreatCount: number
  lastUpdatedAt: string
}

export const ALL_ENDING_IDS: TrekOutcomeId[] = [
  'summit_master',
  'wise_retreat',
  'ridge_scout',
  'abort_hypothermia',
  'abort_whiteout',
  'abort_exhaustion',
]
