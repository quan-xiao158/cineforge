import { CAVE_ASSETS } from '@/assets/manifest'

export type GearCategory = 'supply' | 'nav' | 'gear' | 'emergency'

export type GearId =
  | 'tank_main'
  | 'tank_pony'
  | 'tank_nitrox'
  | 'reg_backup'
  | 'light_main'
  | 'light_backup'
  | 'reel'
  | 'arrows'
  | 'drysuit'
  | 'helmet'
  | 'knife'
  | 'fins'
  | 'glowstick'
  | 'computer'
  | 'gel'
  | 'weight'

export interface GearItem {
  id: GearId
  category: GearCategory
  name: string
  desc: string
  weightKg: number
  maxQty: number
  icon: string
  effectTag?: string
  airBar?: number
  required?: boolean
  consumable?: boolean
}

export const GEAR_CATEGORIES: { id: GearCategory; label: string }[] = [
  { id: 'supply', label: '气瓶供气' },
  { id: 'nav', label: '照明导航' },
  { id: 'gear', label: '防寒防护' },
  { id: 'emergency', label: '应急物资' },
]

export const GEAR_ITEMS: GearItem[] = [
  // Supply
  {
    id: 'tank_main',
    category: 'supply',
    name: '钢制主气瓶',
    desc: '单瓶提供 200 bar 呼吸气量',
    weightKg: 6.2,
    maxQty: 2,
    icon: CAVE_ASSETS.eqTankMain,
    effectTag: '+200 bar',
    airBar: 200,
    required: true,
  },
  {
    id: 'tank_pony',
    category: 'supply',
    name: '侧挂备用气瓶',
    desc: '应急冗余瓶，潜行中随时切换补气',
    weightKg: 2.8,
    maxQty: 2,
    icon: CAVE_ASSETS.eqTankPony,
    effectTag: '+110 bar 应急',
    consumable: true,
  },
  {
    id: 'tank_nitrox',
    category: 'supply',
    name: '高氧混气瓶',
    desc: '富氧配比，减缓长途呼吸疲劳',
    weightKg: 4.5,
    maxQty: 1,
    icon: CAVE_ASSETS.eqTankNitrox,
    effectTag: '+150 bar 减疲',
    airBar: 150,
  },
  {
    id: 'reg_backup',
    category: 'supply',
    name: '备用二级头',
    desc: '主阀低温结冰或呛水时稳压止漏',
    weightKg: 0.65,
    maxQty: 1,
    icon: CAVE_ASSETS.eqRegBackup,
    effectTag: '防自由出气',
  },
  // Nav & Lighting
  {
    id: 'light_main',
    category: 'nav',
    name: '罐式洞潜主灯',
    desc: '必备强光，宽束冷白穿透暗河水体',
    weightKg: 1.4,
    maxQty: 1,
    icon: CAVE_ASSETS.eqLightMain,
    effectTag: '强光主束',
    required: true,
  },
  {
    id: 'light_backup',
    category: 'nav',
    name: '强光备用副灯',
    desc: '主灯失效时秒切，防止零光致盲',
    weightKg: 0.38,
    maxQty: 2,
    icon: CAVE_ASSETS.eqLightBackup,
    effectTag: '双光源冗余',
  },
  {
    id: 'reel',
    category: 'nav',
    name: '主引导绳轮',
    desc: '必备生命线，零能见度下指引湖厅出口',
    weightKg: 0.55,
    maxQty: 1,
    icon: CAVE_ASSETS.eqReel,
    effectTag: '防迷失生命线',
    required: true,
  },
  {
    id: 'arrows',
    category: 'nav',
    name: '夜光方向箭标',
    desc: '标记分岔洞口出口方向，显著降低回程迷路',
    weightKg: 0.12,
    maxQty: 4,
    icon: CAVE_ASSETS.eqArrows,
    effectTag: '分岔定向',
    consumable: true,
  },
  // Protection
  {
    id: 'drysuit',
    category: 'gear',
    name: '7mm 干式防寒服',
    desc: '大幅减缓 7.2℃ 冰冷暗河的体温流失',
    weightKg: 2.6,
    maxQty: 1,
    icon: CAVE_ASSETS.eqDrysuit,
    effectTag: '保暖 +60%',
  },
  {
    id: 'helmet',
    category: 'gear',
    name: '防撞洞潜头盔',
    desc: '穿越“胸部压缩机”狭缝抵御顶部撞击',
    weightKg: 0.72,
    maxQty: 1,
    icon: CAVE_ASSETS.eqHelmet,
    effectTag: '狭缝护头',
  },
  {
    id: 'knife',
    category: 'gear',
    name: '钛合金割线刀',
    desc: '快速切断废弃渔线与缠绕绳索，防止耗氧失控',
    weightKg: 0.24,
    maxQty: 1,
    icon: CAVE_ASSETS.eqKnife,
    effectTag: '防缠绕脱困',
  },
  {
    id: 'fins',
    category: 'gear',
    name: '短硬防淤泥蛙鞋',
    desc: '蛙踢控水更稳，显著降低保利暗道扬泥速度',
    weightKg: 1.15,
    maxQty: 1,
    icon: CAVE_ASSETS.eqFins,
    effectTag: '扬泥 -45%',
  },
  // Emergency
  {
    id: 'glowstick',
    category: 'emergency',
    name: '水下荧光棒',
    desc: '掰亮释放翠绿微光，应急照明并沉稳心态',
    weightKg: 0.08,
    maxQty: 3,
    icon: CAVE_ASSETS.eqGlowstick,
    effectTag: '应急微光',
    consumable: true,
  },
  {
    id: 'computer',
    category: 'emergency',
    name: '潜水电脑表',
    desc: '实时校准三分法则折返线，优化巡航耗气',
    weightKg: 0.16,
    maxQty: 1,
    icon: CAVE_ASSETS.eqComputer,
    effectTag: '耗气 -12%',
  },
  {
    id: 'gel',
    category: 'emergency',
    name: '高能补给胶',
    desc: '快速恢复体力 +28%、体温 +26%',
    weightKg: 0.1,
    maxQty: 3,
    icon: CAVE_ASSETS.eqGel,
    effectTag: '体力/回温',
    consumable: true,
  },
  {
    id: 'weight',
    category: 'emergency',
    name: '微调配重铅带',
    desc: '稳定中性浮力，降低湍流与扬泥影响',
    weightKg: 1.6,
    maxQty: 1,
    icon: CAVE_ASSETS.eqWeight,
    effectTag: '浮力稳流',
  },
]

export const GEAR_MAP: Record<GearId, GearItem> = GEAR_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<GearId, GearItem>,
)

export const REQUIRED_GEAR_IDS: GearId[] = ['tank_main', 'reel', 'light_main']

export const RECOMMENDED_MAX_WEIGHT_KG = 18

export type DiveOutcomeId =
  | 'master'
  | 'thirds_safe'
  | 'scout_safe'
  | 'abort_air'
  | 'abort_cold'
  | 'abort_silt'

export interface DiveEndingInfo {
  id: DiveOutcomeId
  title: string
  subtitle: string
  rating: 'S' | 'A' | 'B' | 'C'
  success: boolean
  summary: string
  safetyTip: string
}

export const DIVE_ENDINGS: Record<DiveOutcomeId, DiveEndingInfo> = {
  master: {
    id: 'master',
    title: '极境洞潜大师',
    subtitle: '穿过终点天窗出口并成功升水通关',
    rating: 'S',
    success: true,
    summary: '你凭借冷静控气与冗余装备化解沿途危机，循着终点天窗亮光成功冲出另一端水面，完成了一次教科书级洞穴穿越。',
    safetyTip: '洞穴潜水铁律「三分法则」：1/3 气量去程、1/3 气量返程、最后 1/3 永远留作处理狭缝卡滞与同伴共享的应急冗余。',
  },
  thirds_safe: {
    id: 'thirds_safe',
    title: '三分法则守护者',
    subtitle: '理性触发折返并安全出洞',
    rating: 'A',
    success: true,
    summary: '在深处最诱人的时刻，你没有被好奇心绑架，而是果断遵循气量红线及时转身。真正的探险家永远把“活着回到水面”放在第一位。',
    safetyTip: '没有到达最深处从来不是失败。只要在触发三分法则后安全出洞，就是一次教科书级的合格洞穴潜水。',
  },
  scout_safe: {
    id: 'scout_safe',
    title: '谨慎探路者',
    subtitle: '完成浅段水文勘察并平安折返',
    rating: 'B',
    success: true,
    summary: '你在狭缝与暗河前选择了稳妥撤离，带回了准确的水文与能见度观察。下次可以优化保暖与副瓶冗余后再冲刺深处。',
    safetyTip: '真实克拉克斯维尔洞（Clarksville Cave）包含狭缝与零能见度暗河，严禁在无专业洞潜资质、无引导绳与冗余气源时贸然下潜。',
  },
  abort_air: {
    id: 'abort_air',
    title: '气量警戒中止',
    subtitle: '安全演练强制中止 · 供气耗尽前复盘',
    rating: 'C',
    success: false,
    summary: '本次模拟中氧气余量触及安全底线，系统已触发强制撤离复盘。常见诱因是未及时响应三分法则、负重超标或狭缝猛蹬。',
    safetyTip: '永远不要把气瓶吸干才转身！携带侧挂备用瓶、减重至 18kg 以内并在 66% 余气线果断折返，能消除绝大多数缺气风险。',
  },
  abort_cold: {
    id: 'abort_cold',
    title: '低温失温中止',
    subtitle: '安全演练强制中止 · 7.2℃ 寒流预警',
    rating: 'C',
    success: false,
    summary: '冰冷暗河持续带走核心体温，模拟判断你已进入轻度失温警戒区。手部僵硬会令打绳结与切备用气源动作失灵。',
    safetyTip: '北美与高纬度溶洞水温常年仅 6–9℃，7mm 干式防寒服与途中补给热能是维持判断力的硬性条件。',
  },
  abort_silt: {
    id: 'abort_silt',
    title: '淤泥迷途警报',
    subtitle: '安全演练强制中止 · 零能见度警戒',
    rating: 'C',
    success: false,
    summary: '剧烈踢水掀起了保利暗道的粉状钙华淤泥，视野彻底归零且心率失控。在封闭洞顶下无法直接垂直上浮逃生。',
    safetyTip: '进入易扬泥溶洞务必改用轻柔「蛙踢」或「悬停稳流」，绝不盲目加速，并时刻确保主引导绳在触手可及之处。',
  },
}

export const ALL_ENDING_IDS: DiveOutcomeId[] = [
  'master',
  'thirds_safe',
  'scout_safe',
  'abort_air',
  'abort_cold',
  'abort_silt',
]
