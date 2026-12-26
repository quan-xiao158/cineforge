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
    desc: '必备防线：三层压胶抗 9 级阵风与冻雨侵袭',
    weightKg: 0.8,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqHardshell,
    effectTag: '防风 +38%',
    coldRatingC: 4,
    required: true,
  },
  {
    id: 'down',
    category: 'warmth',
    name: '800蓬羽绒服',
    desc: '高寒营地与夜间止步锁温核心，大幅延缓失温',
    weightKg: 1.2,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqDown,
    effectTag: '耐寒 -6℃',
    coldRatingC: 6,
  },
  {
    id: 'gloves',
    category: 'warmth',
    name: '防风保暖手套',
    desc: '防寒风冻僵手指，降低风寒系数与操作失误',
    weightKg: 0.35,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqGloves,
    effectTag: '风寒 -20%',
    coldRatingC: 2,
  },
  {
    id: 'crampons',
    category: 'warmth',
    name: '十齿金属冰爪',
    desc: '刃脊覆雪与冰坡抓地稳定，陡坡体能消耗降低',
    weightKg: 0.95,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqCrampons,
    effectTag: '冰坡稳行',
  },

  // 宿营炊事 (camp)
  {
    id: 'tent',
    category: 'camp',
    name: '抗风四季帐',
    desc: '必备庇护：交叉铝杆稳抗横风，隔绝 85% 风寒',
    weightKg: 3.2,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqTent,
    effectTag: '隔风 85%',
    coldRatingC: 5,
    required: true,
  },
  {
    id: 'sleepbag',
    category: 'camp',
    name: '-15℃羽绒睡袋',
    desc: '极寒过夜必备温层，保障次日体能满血恢复',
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
    desc: '含耐寒高山气罐，可在营地融雪化水快速回温',
    weightKg: 1.1,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqStove,
    effectTag: '融雪化水',
  },
  {
    id: 'pot',
    category: 'camp',
    name: '钛合金雪水锅',
    desc: '搭配气罐炉高效化雪煮沸，水分与体温收益翻倍',
    weightKg: 0.45,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqPot,
    effectTag: '沸水效率×2',
  },

  // 导航照明 (nav)
  {
    id: 'gps',
    category: 'nav',
    name: '离线轨迹仪',
    desc: '必备导航：白毛风浓雾下锁定红线防偏航迷途',
    weightKg: 0.38,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqGps,
    effectTag: '浓雾防迷',
    required: true,
  },
  {
    id: 'headlamp',
    category: 'nav',
    name: '强光防水头灯',
    desc: '必备光源：入夜照亮碎石刃脊并降低踩空风险',
    weightKg: 0.24,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqHeadlamp,
    effectTag: '寒夜照明',
    required: true,
  },
  {
    id: 'poles',
    category: 'nav',
    name: '碳纤登山杖',
    desc: '双杖分担重装冲击，陡坡体力消耗降低 18%',
    weightKg: 0.58,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqPoles,
    effectTag: '省力 -18%',
  },
  {
    id: 'radio',
    category: 'nav',
    name: '户外对讲机',
    desc: '提前捕捉暴雪气象预警，解锁安全协作方案',
    weightKg: 0.45,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqRadio,
    effectTag: '气象预警',
  },

  // 补给应急 (supply)
  {
    id: 'foil',
    category: 'supply',
    name: '铝箔急救毯',
    desc: '反射 90% 辐射热量，失温临界瞬间回温 +2.0℃',
    weightKg: 0.18,
    maxQty: 3,
    icon: AOTAI_ASSETS.eqFoil,
    effectTag: '急救 +2℃',
    consumable: true,
  },
  {
    id: 'ration',
    category: 'supply',
    name: '高能冻干路餐',
    desc: '高热量碳水补给，立即恢复体力 +40%、微回温',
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
    desc: '灌装热姜茶：水分 +34%、核心体温 +0.9℃',
    weightKg: 1.15,
    maxQty: 2,
    icon: AOTAI_ASSETS.eqThermos,
    effectTag: '补水 + 回温',
    consumable: true,
  },
  {
    id: 'filter',
    category: 'supply',
    name: '便携净水滤芯',
    desc: '可在水窝子直接过滤山涧活水，无炉头也能补水',
    weightKg: 0.32,
    maxQty: 1,
    icon: AOTAI_ASSETS.eqFilter,
    effectTag: '活水直饮',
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
  outcomeLog: string
  coreTempDelta?: number
  staminaDelta?: number
  hydrationDelta?: number
  visibilityDelta?: number
  windBoostSec?: number
  weatherChange?: WeatherKind
  triggerCampModal?: boolean
  triggerRetreat?: boolean
  advanceHours?: number
  animKind?: 'poles' | 'gps' | 'foil' | 'stove' | 'tent' | 'thermos' | 'headlamp'
}

export interface TrekEvent {
  id: string
  title: string
  description: string
  zoneIds?: AotaiZoneDef['id'][]
  weatherKinds?: WeatherKind[]
  minProgressPct?: number
  maxProgressPct?: number
  requireNight?: boolean
  choices: TrekEventChoice[]
}

export const TREK_EVENTS: TrekEvent[] = [
  {
    id: 'maijie_gust',
    title: '麦秸岭 9 级横切阵风',
    description: '刀劈梁两侧毫无遮挡，狂风裹挟碎雪扑面而来，重心瞬间被横推半步。',
    zoneIds: ['maijie_ridge'],
    choices: [
      {
        id: 'brace_poles',
        label: '双杖低姿插岩顶风慢挪',
        detail: '碳纤登山杖建立三角支点，稳定通过风口',
        requiresGear: 'poles',
        badge: '装备破局',
        outcomeLog: '双杖稳稳卡进花岗岩缝隙，你压低重心顶着侧风挪过窄脊。',
        staminaDelta: -8,
        coreTempDelta: -0.15,
        animKind: 'poles',
      },
      {
        id: 'crouch_wait',
        label: '背风蹲伏等阵风间隙',
        detail: '损失少量体温，但稳妥守住中轴线',
        badge: '稳健',
        outcomeLog: '你紧贴岩脊蹲下等待十秒阵风回落，风势稍歇后平稳通过。',
        coreTempDelta: -0.45,
        staminaDelta: -5,
        advanceHours: 0.25,
      },
      {
        id: 'rush_across',
        label: '硬顶强风加速冲过',
        detail: '消耗大量体能且风寒骤降，风险偏高',
        badge: '高耗',
        outcomeLog: '阵风差点掀偏背包，体能与热量急剧流失，好在未踏偏刃脊。',
        staminaDelta: -20,
        coreTempDelta: -0.7,
        visibilityDelta: -10,
      },
    ],
  },
  {
    id: 'whiteout_fog',
    title: '白毛风能见度骤降',
    description: '秦岭南北冷暖气流猛烈对撞，云雾瞬间漫过梁顶，四周化作一片苍白。',
    minProgressPct: 14,
    maxProgressPct: 92,
    choices: [
      {
        id: 'gps_lock',
        label: '紧盯离线轨迹仪校航向',
        detail: '沿等高线红点稳步前行，零偏航损耗',
        requiresGear: 'gps',
        badge: '装备破局',
        outcomeLog: 'GPS 屏上红线笔直清晰，你在白茫茫浓雾中稳稳踩住下一座玛尼堆。',
        visibilityDelta: 16,
        staminaDelta: -4,
        animKind: 'gps',
      },
      {
        id: 'stop_shelter',
        label: '暂避背风岩后等雾散',
        detail: '耗费时间与微弱热量，避免走错支岔',
        outcomeLog: '你在岩石背风面收紧防风帽等候片刻，能见度勉强回升至可辨路线。',
        advanceHours: 0.4,
        coreTempDelta: -0.35,
        visibilityDelta: 18,
      },
      {
        id: 'blind_walk',
        label: '凭感觉盲目朝前推进',
        detail: '极大概率耗费体力且视野更混乱',
        outcomeLog: '雾里景物严重失真，绕了一段冤枉坡道才找回石堆路标。',
        staminaDelta: -18,
        visibilityDelta: -22,
        coreTempDelta: -0.4,
      },
    ],
  },
  {
    id: 'stone_sea_rock',
    title: '九重石海松动巨石',
    description: '脚下一块覆满冰壳的花岗岩突然微微翘动，沉闷摩擦声在石缝下回荡。',
    zoneIds: ['stone_sea', 'baxian_summit'],
    choices: [
      {
        id: 'crampon_grip',
        label: '冰爪咬稳冰面侧步跨离',
        detail: '十齿金属抓地，迅速稳住重心',
        requiresGear: 'crampons',
        badge: '装备破局',
        outcomeLog: '冰爪钢齿清脆咬合霜岩，你毫不慌乱地横跨到稳固母岩上。',
        staminaDelta: -5,
        animKind: 'poles',
      },
      {
        id: 'probe_poles',
        label: '先用登山杖探石再落脚',
        detail: '减速慢行确保每步承重可靠',
        requiresGear: 'poles',
        badge: '推荐',
        outcomeLog: '仗尖轻敲便听出底下空腔，你绕开松动石阵稳稳推进。',
        staminaDelta: -8,
        advanceHours: 0.2,
        animKind: 'poles',
      },
      {
        id: 'jump_over',
        label: '提气腾跃跨过石缝',
        detail: '重装起跳消耗极大体力并易失衡',
        outcomeLog: '重包在空中狠狠一拽，落地时大腿发酸消耗了不少体能。',
        staminaDelta: -20,
        hydrationDelta: -8,
      },
    ],
  },
  {
    id: 'dusk_hypothermia',
    title: '傍晚失温临界预警',
    description: '夕照落入云海，梁顶气温骤降至 -10℃ 以下，指尖开始发麻、说话略带颤音。',
    minProgressPct: 20,
    maxProgressPct: 95,
    choices: [
      {
        id: 'wrap_foil',
        label: '展开铝箔急救毯紧急锁温',
        detail: '消耗 1 张急救毯，核心体温 +2.0℃',
        requiresGear: 'foil',
        consumeGear: 'foil',
        badge: '消耗急救',
        outcomeLog: '银色反射毯裹紧肩背阻断辐射散热，寒颤很快平息下来。',
        coreTempDelta: 2.0,
        staminaDelta: 8,
        animKind: 'foil',
      },
      {
        id: 'drink_thermos',
        label: '急饮保温壶热姜水',
        detail: '消耗 1 份热水，由内而外快速复温',
        requiresGear: 'thermos',
        consumeGear: 'thermos',
        badge: '消耗急救',
        outcomeLog: '滚烫姜茶顺喉而下，胸口重新涌起一股踏实的暖流。',
        coreTempDelta: 1.1,
        hydrationDelta: 30,
        staminaDelta: 14,
        animKind: 'thermos',
      },
      {
        id: 'camp_now',
        label: '立即就地扎营避风',
        detail: '打开营地宿营面板，搭帐烧雪保暖',
        badge: '安全优先',
        outcomeLog: '你果断停步寻找平缓背风处，准备架起四季帐隔绝寒风。',
        triggerCampModal: true,
        staminaDelta: 4,
      },
    ],
  },
  {
    id: 'gas_pressure_drop',
    title: '高原气罐低温压降',
    description: '海拔突破 3300m 加之环境严寒，气罐出气压力骤降，蓝焰缩小到只剩微弱火苗。',
    minProgressPct: 26,
    maxProgressPct: 96,
    choices: [
      {
        id: 'warm_canister',
        label: '将气罐贴身捂暖并设防风圈',
        detail: '用雪水锅配风挡稳步提高沸水效率',
        requiresGear: 'pot',
        badge: '装备破局',
        outcomeLog: '预热后的高山气罐火力重燃，钛锅里很快翻起滚热雪水！',
        hydrationDelta: 26,
        coreTempDelta: 0.75,
        staminaDelta: 10,
        animKind: 'stove',
      },
      {
        id: 'eat_ration',
        label: '先啃高能冻干路餐应急',
        detail: '消耗 1 份路餐补充热量维持代谢',
        requiresGear: 'ration',
        consumeGear: 'ration',
        badge: '补给应急',
        outcomeLog: '虽然吃不到热饭，但高密度热量迅速顶住了体力下滑。',
        staminaDelta: 34,
        coreTempDelta: 0.45,
        hydrationDelta: -6,
      },
      {
        id: 'save_gas',
        label: '暂缓烧水节省气量继续走',
        detail: '保留物资但水分与体温略微下滑',
        outcomeLog: '你默默收起气罐顶风前行，嘴唇已开始发干。',
        hydrationDelta: -16,
        coreTempDelta: -0.3,
      },
    ],
  },
  {
    id: 'freezing_rime',
    title: '冻雨雾凇打湿外层',
    description: '过冷水雾在肩头与背包上结出晶亮雾凇，外衣渐渐变沉发硬，散热速度飙升。',
    minProgressPct: 18,
    maxProgressPct: 86,
    choices: [
      {
        id: 'seal_hardshell',
        label: '拉紧硬壳压胶风雪裙与帽兜',
        detail: '硬壳面料阻隔水汽，保持中层羽绒干燥',
        requiresGear: 'hardshell',
        badge: '装备破局',
        outcomeLog: '水汽在硬壳表面凝成冰晶滑落，贴身保暖层依然干爽。',
        coreTempDelta: -0.1,
        staminaDelta: -4,
      },
      {
        id: 'swap_gloves',
        label: '套上防风手套抖落肩头雾凇',
        detail: '保住手部温度与抓杖灵活性',
        requiresGear: 'gloves',
        badge: '推荐',
        outcomeLog: '抖净冰壳后身体轻松不少，手指依然灵活有力。',
        coreTempDelta: -0.25,
        staminaDelta: -6,
      },
      {
        id: 'ignore_rime',
        label: '咬牙继续走等体温烘烤',
        detail: '高海拔湿冷极易诱发急速失温',
        outcomeLog: '冷风吹过湿冷肩部令人打了个寒颤，核心体温显著下滑！',
        coreTempDelta: -0.85,
        staminaDelta: -10,
      },
    ],
  },
  {
    id: 'radio_storm_warn',
    title: '对讲机收到暴雪预警',
    description: '对讲机公共频道传来嘶嘶杂音，山下气象观测站播报：三小时内强冷锋将过境主脊！',
    minProgressPct: 16,
    maxProgressPct: 82,
    choices: [
      {
        id: 'listen_radio',
        label: '用对讲机复核风向提前改策略',
        detail: '掌握窗口期并稳步调整呼吸与配速',
        requiresGear: 'radio',
        badge: '装备破局',
        outcomeLog: '你记录下冷锋抵达时刻与阵风方向，提前收紧整套防寒系统。',
        visibilityDelta: 12,
        coreTempDelta: 0.25,
        staminaDelta: 8,
      },
      {
        id: 'head_to_camp',
        label: '趁锋面未到抓紧推进避风营地',
        detail: '稳步控速向下一处低洼营地靠拢',
        outcomeLog: '你收起情绪保持匀速步伐，密切关注天边铅灰云墙。',
        weatherChange: 'fog',
        staminaDelta: -6,
      },
      {
        id: 'retreat_early',
        label: '遵循预警主动安全下撤',
        detail: '体面收官并获得安全演练高评分',
        badge: '理性撤离',
        outcomeLog: '你确认冷锋强度超出安全余量，果断启动有序撤离预案。',
        triggerRetreat: true,
      },
    ],
  },
  {
    id: 'shuowozi_retreat',
    title: '水窝子理性下撤抉择',
    description: '水窝子右侧即是通往「白云峡保护站」的林下安全出口；前方则是拔高陡峭的九重石海。',
    zoneIds: ['shuowozi_camp'],
    choices: [
      {
        id: 'retreat_baiyun',
        label: '由白云峡安全下撤收官',
        detail: '敬畏自然，带回完整演练与气象观测',
        badge: 'A 级安全',
        outcomeLog: '你评估自身状态与冷锋云层后理性下撤，平安抵达保护站！',
        triggerRetreat: true,
      },
      {
        id: 'rest_and_push',
        label: '扎营补水后继续冲顶拔仙台',
        detail: '打开营地交互面板，恢复体能后再攀升',
        badge: '冲顶挑战',
        outcomeLog: '你决定先在水窝子避风休整补水，攒足状态再战飞机梁与石海。',
        triggerCampModal: true,
        hydrationDelta: 14,
      },
      {
        id: 'refill_filter',
        label: '滤芯直灌山涧活水快速出发',
        detail: '便携净水滤芯秒补 42% 水分，轻装抢窗口',
        requiresGear: 'filter',
        badge: '装备破局',
        outcomeLog: '清冽甘甜的山涧雪水经滤芯灌满水壶，体力与水分迅速恢复。',
        hydrationDelta: 42,
        staminaDelta: 12,
        animKind: 'thermos',
      },
    ],
  },
  {
    id: 'yaowang_shelter',
    title: '药王庙石墙避风',
    description: '风吹过青灰残墙发出低沉呼啸，半围石砌墙体刚好留出一片无风干燥碎石台。',
    zoneIds: ['yaowang_ridge'],
    choices: [
      {
        id: 'camp_at_wall',
        label: '借残墙搭帐宿营休整',
        detail: '防风效率提升，安心恢复体力与热量',
        badge: '推荐',
        outcomeLog: '背靠古老石墙展开四季帐，风声瞬间退到帐布之外。',
        triggerCampModal: true,
        coreTempDelta: 0.4,
      },
      {
        id: 'quick_thermos',
        label: '短暂休整喝口热水再过麦秸岭',
        detail: '消耗 1 份热水，体能状态更稳妥',
        requiresGear: 'thermos',
        consumeGear: 'thermos',
        badge: '补给应急',
        outcomeLog: '热气氤氲中眺望前方刃脊，你的判断与呼吸重新平稳。',
        hydrationDelta: 32,
        coreTempDelta: 0.85,
        staminaDelta: 18,
        animKind: 'thermos',
      },
      {
        id: 'pass_through',
        label: '记录坐标后趁晴继续赶路',
        detail: '保持节奏抢在日落前接近水窝子',
        outcomeLog: '你用指北针记下石墙位置，迎着山风迈向麦秸岭。',
        staminaDelta: -4,
      },
    ],
  },
  {
    id: 'snow_mist_branch',
    title: '飞来横雪迷途支岔',
    description: '风吹积雪掩盖了前方碎石踏迹，左侧洼地里隐约有一串模糊脚印偏离主脊。',
    zoneIds: ['stone_sea'],
    choices: [
      {
        id: 'verify_gps',
        label: '用轨迹仪核验主脊方向',
        detail: '识破偏航支岔，立即回到右侧玛尼堆',
        requiresGear: 'gps',
        badge: '装备破局',
        outcomeLog: '轨迹仪清晰提示左侧为闭塞死胡同，你果断转回主脊石堆！',
        visibilityDelta: 14,
        staminaDelta: -3,
        animKind: 'gps',
      },
      {
        id: 'check_cairn',
        label: '俯身寻找风化岩上的玛尼堆',
        detail: '稳步辨识户外路标，消耗少量体力',
        outcomeLog: '你在背风石缝后发现那抹鲜橙布条，确认了正确前进方向。',
        staminaDelta: -9,
        advanceHours: 0.25,
      },
      {
        id: 'follow_prints',
        label: '沿着模糊旧脚印往左探',
        detail: '易误入死胡同并浪费体力热量',
        outcomeLog: '走出一段才发现前方乱石封堵，只好气喘吁吁原路折回。',
        staminaDelta: -18,
        coreTempDelta: -0.4,
        visibilityDelta: -14,
      },
    ],
  },
  {
    id: 'night_battery_low',
    title: '寒夜头灯低温降压',
    description: '严寒令锂电池电压轻微下滑，主光束亮度出现肉眼可见的柔和暗淡。',
    requireNight: true,
    choices: [
      {
        id: 'switch_eco',
        label: '切入节能聚光档稳住照明',
        detail: '降低亮度延长续航，保持脚下清晰',
        requiresGear: 'headlamp',
        badge: '稳健',
        outcomeLog: '头灯切至省电聚光模式，光圈虽收窄但脚下石棱依然锐利。',
        visibilityDelta: 8,
        animKind: 'headlamp',
      },
      {
        id: 'camp_sleep_night',
        label: '寒夜停步立即搭帐过夜',
        detail: '夜间失温风险剧增，最安全选择是宿营等日出',
        badge: '安全优先',
        outcomeLog: '你果断放弃盲目夜行，打开营地面板准备搭帐过夜。',
        triggerCampModal: true,
        staminaDelta: 6,
      },
      {
        id: 'push_full_beam',
        label: '保持强光加速赶往下一地标',
        detail: '消耗较多体力且低温风险叠加',
        outcomeLog: '寒风拍打灯头，电量与体力都在急速消耗，必须尽快止步。',
        staminaDelta: -16,
        coreTempDelta: -0.5,
      },
    ],
  },
  {
    id: 'dayehai_sunrise',
    title: '大爷海日出云海科考记录',
    description: '金光刺破翻涌的秦岭云海，把万仙阵雪坡染成琥珀金色，大爷海宛如一块嵌在冰斗中的蓝宝石。',
    zoneIds: ['baxian_summit'],
    choices: [
      {
        id: 'log_science',
        label: '用轨迹仪记录冰斗湖海拔与气象',
        detail: '完成高精度科考档案，身心振奋回暖',
        requiresGear: 'gps',
        badge: '科考满分',
        outcomeLog: '海拔 3771.2m / 大爷海 3590m 数据归档！清晨暖阳让人重新充满力量。',
        staminaDelta: 18,
        coreTempDelta: 0.45,
        weatherChange: 'clear',
        animKind: 'gps',
      },
      {
        id: 'warm_celebrate',
        label: '饮一口温水静候最后冲顶步',
        detail: '稳住心率避免高反头晕，安全完成登顶',
        badge: '稳健',
        outcomeLog: '你放缓呼吸体会稀薄却甘冽的空气，静待前方古庙残垣终点。',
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
      '风寒效应与湿冷叠加使核心体温触及失温红线，系统已触发强制安全撤离复盘。常见诱因是缺少羽绒服/睡袋、暴雪中未及时扎营或缺少热饮。',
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
      '长距离重装爬升加之水分热量断档，体能彻底触底引发安全复盘。合理使用登山杖、路餐、炉头融雪与多日营地休息能大幅提升续航。',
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
