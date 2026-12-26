import type { AssetId, AudioAssetKey } from '@/assets/manifest'

export type IngredientId = 'corn' | 'rice' | 'ricecake'
export type SnackId =
  | 'corn'
  | 'rice'
  | 'ricecake'
  | 'cream_honey_corn'
  | 'caramel_ricecake'

export type NeighborId = 'grandpa' | 'boy' | 'girl' | 'student' | 'auntie'
export type TitleId = 'god' | 'master' | 'shy' | 'uneven' | 'early' | 'explode'
export type UpgradeId = 'megaphone' | 'steel_popper' | 'candy_tin'
export type FireTier = 'low' | 'mid' | 'high'

export interface IngredientDef {
  id: IngredientId
  name: string
  shortName: string
  surgeAt: number
  goldenMin: number
  goldenMax: number
  godMin: number
  bonusScore: number
  baseCoins: number
  hint: string
  accentColor: string
  basketAsset: AssetId
  iconAsset: AssetId
}

export interface SnackDef {
  id: SnackId
  name: string
  shortName: string
  station: string
  price: number
  cardUnlock?: boolean
  asset: AssetId
  lore: string
}

export interface NeighborDef {
  id: NeighborId
  name: string
  role: string
  tipBonus: number
  bio: string
  requestQuotes: string[]
  praiseQuotes: string[]
  angryQuotes: string[]
  happyAsset: AssetId
  shockedAsset: AssetId
}

export interface TitleDef {
  id: TitleId
  name: string
  subtitle: string
  condition: string
  neighborId: NeighborId
  mood: 'happy' | 'shocked'
  basketOverride: AssetId | null
  sfx: AudioAssetKey
  quote: string
  isLongVibrate: boolean
}

export interface UpgradeDef {
  id: UpgradeId
  name: string
  iconAsset: AssetId
  prices: [number, number, number]
  effectSummary: string
  levelDetails: [string, string, string, string]
}

export interface OwnerRankDef {
  name: string
  minRevenue: number
  tagline: string
}

export interface PotBlueprint {
  potNumber: number
  neighborId: NeighborId
  ingredientId: IngredientId
  codexSnackId: SnackId
  displayName: string
  isCardSpecial: boolean
  requestQuote: string
  bonusCoins: number
}

export interface PopResult {
  ingredientId: IngredientId
  ingredientName: string
  pressure: number
  exploded: boolean
  deltaFromBoom: number
  uniformity: number
  crankCount: number
  coalCount: number
  score: number
  donenessScore: number
  donenessLabel: string
  uniformityScore: number
  uniformityLabel: string
  ingredientBonus: number
  titleId: TitleId
  titleName: string
  neighborAsset: AssetId
  basketAsset: AssetId
  mood: 'happy' | 'shocked'
  sfx: AudioAssetKey
  isLongVibrate: boolean
  quote: string
  headline: string
  isGoodPot: boolean
}

// ===== Unified V1.3 Physics Constants (100% synced with opencard) =====
export const ROUND_DURATION_MS = 10000
export const LOOP_TICK_MS = 33
export const INITIAL_FIRE_LEVEL = 48
export const FIRE_DECAY_PER_SEC = 12
export const COAL_ADD_STEP = 25
export const CRANK_PRESSURE_NUDGE = 0
export const CRANK_UNIFORMITY_STEP = 18
export const SPIN_IMPULSE_DEG_PER_SEC = 520
export const SPIN_MAX_DEG_PER_SEC = 1320
export const SPIN_DAMPING_K = 1.44
export const SCORCH_FIRE_THRESHOLD = 45
export const SCORCH_IDLE_MS = 1400
export const UNEVEN_UNIFORMITY_THRESHOLD = 55
export const MIN_CRANKS_FOR_EVEN = 3
export const EARLY_THRESHOLD = 65
export const WARN_PRESSURE = 88
export const WARN_TIME_MS = 2800

export const POTS_PER_SHIFT = 5
export const FEVER_STREAK_TARGET = 3

export const POPCORN_INGREDIENTS: IngredientDef[] = [
  {
    id: 'corn',
    name: '甜玉米',
    shortName: '玉米',
    surgeAt: 75,
    goldenMin: 86,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 0,
    baseCoins: 24,
    hint: '稳火控温 · 95神区',
    accentColor: '#FFC65C',
    basketAsset: 'basket-corn',
    iconAsset: 'icon-corn',
  },
  {
    id: 'rice',
    name: '大米花',
    shortName: '米花',
    surgeAt: 72,
    goldenMin: 85,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 5,
    baseCoins: 30,
    hint: '后段飙压 · 奖+5',
    accentColor: '#FFE8B8',
    basketAsset: 'basket-rice',
    iconAsset: 'basket-rice',
  },
  {
    id: 'ricecake',
    name: '年糕片',
    shortName: '年糕',
    surgeAt: 78,
    goldenMin: 86,
    goldenMax: 95.9,
    godMin: 96.0,
    bonusScore: 8,
    baseCoins: 36,
    hint: '窄区高压 · 奖+8',
    accentColor: '#FF9F5A',
    basketAsset: 'basket-ricecake',
    iconAsset: 'basket-ricecake',
  },
]

export const POPCORN_MAP: Record<IngredientId, IngredientDef> = {
  corn: POPCORN_INGREDIENTS[0],
  rice: POPCORN_INGREDIENTS[1],
  ricecake: POPCORN_INGREDIENTS[2],
}

export const SNACKS: SnackDef[] = [
  {
    id: 'corn',
    name: '老式甜玉米花',
    shortName: '甜玉米花',
    station: '1号黑铁葫芦炉',
    price: 24,
    asset: 'basket-corn',
    lore: '村口黑铁葫芦炉现崩，黄油甜香顺着红砖巷子飘出三条街。',
  },
  {
    id: 'rice',
    name: '酥脆大米花',
    shortName: '大米花',
    station: '1号黑铁葫芦炉',
    price: 30,
    asset: 'basket-rice',
    lore: '雪白蓬松的大米花，后段气压飙升最考验摇炉师傅的胆量。',
  },
  {
    id: 'ricecake',
    name: '焦香膨化年糕片',
    shortName: '年糕片',
    station: '1号黑铁葫芦炉',
    price: 36,
    asset: 'basket-ricecake',
    lore: '薄切糯米年糕片经96红区爆开，入口咔嚓焦脆带着米甜。',
  },
  {
    id: 'cream_honey_corn',
    name: '奶油蜂蜜黄金玉米花',
    shortName: '奶油蜂蜜玉米',
    station: '卡面隐藏限定',
    price: 36,
    cardUnlock: true,
    asset: 'basket-corn',
    lore: '兴趣卡挑战联动限定！极限气压出锅裹上温热蜂蜜黄油，售价翻档。',
  },
  {
    id: 'caramel_ricecake',
    name: '焦糖膨化年糕片',
    shortName: '焦糖年糕',
    station: '卡面隐藏限定',
    price: 48,
    cardUnlock: true,
    asset: 'basket-ricecake',
    lore: '兴趣卡挑战联动限定！老冰糖融成琥珀焦糖衣，嘎嘣脆香透放学路。',
  },
]

export const SNACK_MAP: Record<SnackId, SnackDef> = SNACKS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<SnackId, SnackDef>,
)

export const NEIGHBORS: NeighborDef[] = [
  {
    id: 'boy',
    name: '小明',
    role: '红领巾小学生',
    tipBonus: 0.2,
    bio: '每天下午四点半准时冲出校门，攥着五毛铝币蹲在炭炉旁捂耳朵。',
    requestQuotes: ['来一炉金黄甜玉米，我先捂好耳朵！'],
    praiseQuotes: ['哇！好脆好甜，分我同桌一半！', '99极限开炮太爽啦！'],
    angryQuotes: ['怎么糊成炭啦，回家妈妈要说我！'],
    happyAsset: 'char-boy-happy',
    shockedAsset: 'char-boy-shocked',
  },
  {
    id: 'girl',
    name: '小雨',
    role: '羊角辫小姑娘',
    tipBonus: 0.3,
    bio: '既害怕「嘭」那一响，又最爱闻刚出炉爆米花满巷子的香味。',
    requestQuotes: ['大米花要蓬松雪白，记得勤摇炉呀！'],
    praiseQuotes: ['太香啦！雪白圆滚滚的好好看！', '香飘半条胡同，我最喜欢你这一炉！'],
    angryQuotes: ['吓我一跳，耳朵嗡嗡响呢！'],
    happyAsset: 'char-girl-happy',
    shockedAsset: 'char-girl-shocked',
  },
  {
    id: 'grandpa',
    name: '白胡子爷爷',
    role: '巷口老摇炉匠',
    tipBonus: 0.25,
    bio: '摇了三十年黑铁葫芦炉，耳朵最灵，一听气压哨音就知道熟没熟。',
    requestQuotes: ['老朽瞧瞧你这炉摇得匀不匀称！'],
    praiseQuotes: ['这火候拿捏得死死的，满巷子都飘香！', '好家伙，比我年轻时候摇得还匀！'],
    angryQuotes: ['太急啦，生豆子差点硌掉牙！'],
    happyAsset: 'char-grandpa-happy',
    shockedAsset: 'char-grandpa-shocked',
  },
  {
    id: 'student',
    name: '阿强',
    role: '运动服中学生',
    tipBonus: 0.35,
    bio: '刚打完篮球满头大汗，胃口最大，就爱咔嚓脆的焦香年糕片。',
    requestQuotes: ['老板来炉高压年糕片，冲96神区！'],
    praiseQuotes: ['过瘾！打球回来整这一筐太顶了！', '手稳火准，下把球赛还来！'],
    angryQuotes: ['一面夹生一面黑，光烧火不摇炉啊！'],
    happyAsset: 'char-student-happy',
    shockedAsset: 'char-student-shocked',
  },
  {
    id: 'auntie',
    name: '张阿姨',
    role: '红星小卖部邻居',
    tipBonus: 0.4,
    bio: '在红砖胡同开了二十年小卖部，嘴最挑但给赏最敞亮。',
    requestQuotes: ['收官最后一炉，可别震飞胡同大鹅！'],
    praiseQuotes: ['金黄酥脆满当当一柳筐，生意肯定红火！', '小老板这手艺，十里八乡数第一！'],
    angryQuotes: ['轰隆一声响，三条胡同的大鹅都飞啦！'],
    happyAsset: 'char-auntie-happy',
    shockedAsset: 'char-auntie-shocked',
  },
]

export const NEIGHBOR_MAP: Record<NeighborId, NeighborDef> = NEIGHBORS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<NeighborId, NeighborDef>,
)

export const TITLES: TitleDef[] = [
  {
    id: 'god',
    name: '童年爆米花之神',
    subtitle: '95–99.9极限红区稳准开炮',
    condition: '10秒到点未炸且均匀度达标，停在神级红区（玉米/米花95+，年糕96+）',
    neighborId: 'boy',
    mood: 'happy',
    basketOverride: null,
    sfx: 'sfx_pop_god',
    quote: '小明眼睛放光：99极限卡点开炮，满巷子小孩都馋哭啦！',
    isLongVibrate: true,
  },
  {
    id: 'master',
    name: '十里飘香老师傅',
    subtitle: '满当当一柳筐金黄酥脆',
    condition: '10秒到点未炸且均匀度达标，气压落在黄金区',
    neighborId: 'grandpa',
    mood: 'happy',
    basketOverride: null,
    sfx: 'sfx_pop_good',
    quote: '爷爷直竖大拇指：金黄酥脆满当当一柳筐，火候摇得真匀！',
    isLongVibrate: false,
  },
  {
    id: 'shy',
    name: '捂耳小怂包',
    subtitle: '安全偏稳开炮也挺香',
    condition: '10秒到点未炸且均匀度达标，气压在 65.0 至黄金区之前',
    neighborId: 'girl',
    mood: 'happy',
    basketOverride: null,
    sfx: 'sfx_pop_shy',
    quote: '小雨捂耳朵：挺香挺安全，下回敢不敢多添一勺炭冲95？',
    isLongVibrate: false,
  },
  {
    id: 'uneven',
    name: '半边黑锅侠',
    subtitle: '光烧火不摇把，半生半焦',
    condition: '65.0–99.9 开炮但摇炉不足3次或均匀度<55%',
    neighborId: 'student',
    mood: 'shocked',
    basketOverride: 'basket-halfburnt',
    sfx: 'sfx_pop_uneven',
    quote: '阿强挠头乐：一面夹生一面黑成炭！光烧火不摇炉可不行！',
    isLongVibrate: false,
  },
  {
    id: 'early',
    name: '硌牙铁齿王',
    subtitle: '火力不够没熟全是硬生豆',
    condition: '10秒到点自动开炮但气压低于 65.0',
    neighborId: 'grandpa',
    mood: 'shocked',
    basketOverride: 'basket-raw',
    sfx: 'sfx_pop_early',
    quote: '爷爷捂腮帮：火力不够没熟！生玉米豆差点崩掉大爷假牙！',
    isLongVibrate: false,
  },
  {
    id: 'explode',
    name: '村口拆迁队长',
    subtitle: '超压炸炉震飞三条胡同大鹅',
    condition: '倒计时结束前气压达到或超过 100.0 自动炸炉',
    neighborId: 'auntie',
    mood: 'shocked',
    basketOverride: 'basket-burnt',
    sfx: 'sfx_pop_explode',
    quote: '张阿姨黑着脸：轰隆一声响，三条胡同的大鹅都被你震飞啦！',
    isLongVibrate: true,
  },
]

export const TITLE_MAP: Record<TitleId, TitleDef> = TITLES.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<TitleId, TitleDef>,
)

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'megaphone',
    name: '村口高音大喇叭',
    iconAsset: 'icon-megaphone',
    prices: [100, 240, 480],
    effectSummary: '炭火衰减-10%/级 · 基础赏钱+12%/级',
    levelDetails: [
      '老式手喊 · 炭火衰减 -0% · 赏钱 +0%',
      '红漆铁皮喇叭 · 炭火衰减 -10% · 赏钱 +12%',
      '电线杆高音喇叭 · 炭火衰减 -20% · 赏钱 +24%',
      '全村广播金嗓子 · 炭火衰减 -30% · 赏钱 +36%',
    ],
  },
  {
    id: 'steel_popper',
    name: '厚壁精钢防爆炉',
    iconAsset: 'icon-crank',
    prices: [120, 280, 560],
    effectSummary: '烈火飙压-8% · 黄金区-1.0 · 焦衰减-15%/级',
    levelDetails: [
      '生铁葫芦炉 · 标准烈火与黄金区',
      '加厚锻铁炉 · 飙压-8% · 黄金区-1.0 · 焦-15%',
      '双层精钢炉 · 飙压-16% · 黄金区-2.0 · 焦-30%',
      '特种防爆金炉 · 飙压-24% · 黄金区-3.0 · 焦-45%',
    ],
  },
  {
    id: 'candy_tin',
    name: '搪瓷百宝箱糖罐',
    iconAsset: 'icon-mug',
    prices: [90, 220, 450],
    effectSummary: '黄金/神区额外赏钱每级 +15%',
    levelDetails: [
      '粗纸三角袋 · 黄金/神区加赏 +0%',
      '花纹铁糖盒 · 黄金/神区加赏 +15%',
      '牡丹红搪瓷罐 · 黄金/神区加赏 +30%',
      '百宝箱镇店罐 · 黄金/神区加赏 +45%',
    ],
  },
]

export function getNextUpgradePrice(
  upgrade: UpgradeDef,
  level: 0 | 1 | 2 | 3,
): number | null {
  if (level === 0) return upgrade.prices[0]
  if (level === 1) return upgrade.prices[1]
  if (level === 2) return upgrade.prices[2]
  return null
}

export const OWNER_RANKS: OwnerRankDef[] = [
  { name: '胡同摇炉工', minRevenue: 0, tagline: '支起红泥炉，放学铃声初响' },
  { name: '校门口孩子王', minRevenue: 600, tagline: '一条胡同都抢着捂耳朵排队' },
  { name: '什锦零食大亨', minRevenue: 2200, tagline: '五炉接力香飘十里巷子' },
  { name: '90年代童年传说', minRevenue: 6000, tagline: '放学小卖部的金色记忆地标' },
]

export function getOwnerRank(totalRevenue: number): {
  current: OwnerRankDef
  next: OwnerRankDef | null
} {
  let idx = 0
  for (let i = OWNER_RANKS.length - 1; i >= 0; i -= 1) {
    if (totalRevenue >= OWNER_RANKS[i].minRevenue) {
      idx = i
      break
    }
  }
  return {
    current: OWNER_RANKS[idx],
    next: idx < OWNER_RANKS.length - 1 ? OWNER_RANKS[idx + 1] : null,
  }
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10
}

export function getFireTier(fireLevel: number): FireTier {
  if (fireLevel > 68) return 'high'
  if (fireLevel >= 30) return 'mid'
  return 'low'
}

export function getFireLabel(fireLevel: number): string {
  const tier = getFireTier(fireLevel)
  if (tier === 'high') return '烈火'
  if (tier === 'mid') return '旺火'
  return '微火'
}

export function getFirePressureTag(fireLevel: number): string {
  const tier = getFireTier(fireLevel)
  if (tier === 'high') return '烈火(飙压)'
  if (tier === 'mid') return '旺火(升压)'
  return '微火(降压)'
}

export function getPressureRate(
  ingredient: IngredientDef,
  fireLevel: number,
  pressure: number,
  steelLevel = 0,
): number {
  let base: number
  if (fireLevel < 30) {
    const t = (30 - fireLevel) / 30
    base = -(1.5 + t * 5.5)
    return base
  }
  if (fireLevel <= 68) {
    const t = (fireLevel - 30) / 38
    base = 5.5 + t * 9.5
  } else {
    const t = (fireLevel - 68) / 32
    const highSurgeMult = Math.max(0.76, 1 - steelLevel * 0.08)
    base = (15.5 + t * 10.5) * highSurgeMult
  }

  let ingScale = 1.0
  if (ingredient.id === 'rice') {
    ingScale = pressure >= ingredient.surgeAt ? 1.18 : 0.96
  } else if (ingredient.id === 'ricecake') {
    ingScale = pressure >= ingredient.surgeAt ? 1.12 : 1.04
  }
  return base * ingScale
}

export function getUniformityDecayPerSec(fireLevel: number, steelLevel = 0): number {
  const base = fireLevel >= 68 ? 14 : fireLevel >= 45 ? 9.5 : 4.5
  return base * Math.max(0.55, 1 - steelLevel * 0.15)
}

export function pressureToAngleDeg(pressure: number): number {
  const clamped = Math.max(0, Math.min(103.5, pressure))
  return -120 + (clamped / 100) * 240
}

export function angleToFrameIndex(angleDeg: number): number {
  const raw = Math.round(angleDeg / 22.5)
  return ((raw % 16) + 16) % 16
}

export function getEffectiveGoldenMin(ingredient: IngredientDef, steelLevel = 0): number {
  return round1(ingredient.goldenMin - steelLevel * 1.0)
}

export function calcPopResult(params: {
  ingredientId: IngredientId
  pressure: number
  uniformity: number
  crankCount: number
  coalCount: number
  steelLevel?: number
}): PopResult {
  const ing = POPCORN_MAP[params.ingredientId]
  const steelLevel = params.steelLevel ?? 0
  const effGoldenMin = getEffectiveGoldenMin(ing, steelLevel)
  const pressure = round1(Math.max(0, params.pressure))
  const uniformity = Math.round(Math.max(0, Math.min(100, params.uniformity)))
  const exploded = pressure >= 100
  const ingredientBonus = ing.bonusScore
  const deltaFromBoom = exploded
    ? round1(pressure - 100)
    : round1(100 - pressure)

  let titleId: TitleId = 'shy'
  let headline = ''
  let donenessScore = 8
  let donenessLabel = '爆炉焦黑'

  if (exploded) {
    titleId = 'explode'
    donenessScore = 8
    donenessLabel = '爆炉焦黑'
    headline = `本炉定格气压：${pressure.toFixed(1)}（已爆炉超压 +${deltaFromBoom.toFixed(1)} · 提前崩飞！）`
  } else if (pressure < EARLY_THRESHOLD) {
    titleId = 'early'
    donenessScore = Math.round(8 + (pressure / EARLY_THRESHOLD) * 28)
    donenessLabel = '火力不足·夹生'
    headline = `本炉定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)} · 火力不够没熟！）`
  } else {
    if (pressure >= ing.godMin) {
      donenessScore = Math.round(
        61 + ((pressure - ing.godMin) / Math.max(0.1, 99.9 - ing.godMin)) * 4,
      )
      donenessLabel = '极限神火'
    } else if (pressure >= effGoldenMin) {
      donenessScore = Math.round(
        53 + ((pressure - effGoldenMin) / Math.max(0.1, ing.godMin - effGoldenMin)) * 7,
      )
      donenessLabel = '金黄熟透'
    } else {
      donenessScore = Math.round(
        40 + ((pressure - EARLY_THRESHOLD) / Math.max(0.1, effGoldenMin - EARLY_THRESHOLD)) * 12,
      )
      donenessLabel = '微熟欠火'
    }

    if (params.crankCount < MIN_CRANKS_FOR_EVEN || uniformity < UNEVEN_UNIFORMITY_THRESHOLD) {
      titleId = 'uneven'
      headline = `本炉定格气压：${pressure.toFixed(1)}（一面夹生一面黑成炭 · 均匀度${uniformity}%）`
    } else if (pressure >= ing.godMin) {
      titleId = 'god'
      headline = `本炉定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)}）`
    } else if (pressure >= effGoldenMin) {
      titleId = 'master'
      headline = `本炉定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)}）`
    } else {
      titleId = 'shy'
      headline = `本炉定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)}）`
    }
  }

  const effU =
    params.crankCount === 0
      ? Math.min(uniformity, 25)
      : params.crankCount < MIN_CRANKS_FOR_EVEN
        ? Math.min(uniformity, 48)
        : uniformity
  const uniformityScore = Math.round((effU / 100) * 35)
  const uniformityLabel =
    effU >= 80 ? '粒粒匀称' : effU >= 55 ? '火候尚匀' : '半生半焦'
  const isGoodPot = titleId === 'god' || titleId === 'master'
  const rawTotal = donenessScore + uniformityScore + (isGoodPot ? ingredientBonus : 0)

  let rawScore = rawTotal
  if (titleId === 'explode') {
    rawScore = Math.min(28, Math.max(8, rawTotal))
  } else if (titleId === 'early') {
    rawScore = Math.min(54, Math.max(12, rawTotal))
  } else if (titleId === 'uneven') {
    rawScore = Math.min(64, Math.max(24, rawTotal))
  } else if (titleId === 'shy') {
    rawScore = Math.min(84, Math.max(55, rawTotal))
  } else if (titleId === 'master') {
    rawScore = Math.min(94, Math.max(76, rawTotal))
  } else {
    rawScore = Math.min(100, Math.max(90, rawTotal))
  }

  const spec = TITLE_MAP[titleId]
  const basketAsset = spec.basketOverride ?? ing.basketAsset
  const neighborAsset = (
    spec.mood === 'happy'
      ? NEIGHBOR_MAP[spec.neighborId].happyAsset
      : NEIGHBOR_MAP[spec.neighborId].shockedAsset
  ) as AssetId

  return {
    ingredientId: params.ingredientId,
    ingredientName: ing.name,
    pressure,
    exploded,
    deltaFromBoom,
    uniformity,
    crankCount: params.crankCount,
    coalCount: params.coalCount,
    score: Math.max(0, Math.min(100, rawScore)),
    donenessScore,
    donenessLabel,
    uniformityScore,
    uniformityLabel,
    ingredientBonus,
    titleId: spec.id,
    titleName: spec.name,
    neighborAsset,
    basketAsset,
    mood: spec.mood,
    sfx: spec.sfx,
    isLongVibrate: spec.isLongVibrate,
    quote: spec.quote,
    headline,
    isGoodPot,
  }
}

export function createPotQueue(cardUnlocked: boolean): PotBlueprint[] {
  const slots: Array<{ neighborId: NeighborId; ingredientId: IngredientId }> = [
    { neighborId: 'boy', ingredientId: 'corn' },
    { neighborId: 'girl', ingredientId: 'rice' },
    { neighborId: 'grandpa', ingredientId: 'corn' },
    { neighborId: 'student', ingredientId: 'ricecake' },
    { neighborId: 'auntie', ingredientId: 'ricecake' },
  ]

  return slots.map((slot, idx) => {
    const nb = NEIGHBOR_MAP[slot.neighborId]
    const ing = POPCORN_MAP[slot.ingredientId]
    const useCreamCorn = cardUnlocked && slot.ingredientId === 'corn'
    const useCaramelCake = cardUnlocked && slot.ingredientId === 'ricecake'
    const isCardSpecial = useCreamCorn || useCaramelCake
    const codexSnackId: SnackId = useCreamCorn
      ? 'cream_honey_corn'
      : useCaramelCake
        ? 'caramel_ricecake'
        : slot.ingredientId
    const displayName = useCreamCorn
      ? '奶油蜂蜜玉米'
      : useCaramelCake
        ? '焦糖年糕'
        : ing.name
    const bonusCoins = useCreamCorn ? 12 : useCaramelCake ? 14 : 0

    return {
      potNumber: idx + 1,
      neighborId: slot.neighborId,
      ingredientId: slot.ingredientId,
      codexSnackId,
      displayName,
      isCardSpecial,
      requestQuote: nb.requestQuotes[0],
      bonusCoins,
    }
  })
}

export function calcPotCoins(params: {
  result: PopResult
  pot: PotBlueprint
  megaphoneLevel: number
  candyLevel: number
  feverActive: boolean
}): number {
  if (params.result.exploded) return 0

  const ing = POPCORN_MAP[params.pot.ingredientId]
  const nb = NEIGHBOR_MAP[params.pot.neighborId]
  const megaphoneMult = 1 + params.megaphoneLevel * 0.12
  const baseWithSpecial = ing.baseCoins + params.pot.bonusCoins

  let qualityMult = 0.25
  let candyMult = 1
  if (params.result.titleId === 'god') {
    qualityMult = 1.65
    candyMult = 1 + params.candyLevel * 0.15
  } else if (params.result.titleId === 'master') {
    qualityMult = 1.25
    candyMult = 1 + params.candyLevel * 0.15
  } else if (params.result.titleId === 'shy') {
    qualityMult = 0.85
  } else if (params.result.titleId === 'uneven') {
    qualityMult = 0.35
  } else if (params.result.titleId === 'early') {
    qualityMult = 0.2
  }

  const feverMult = params.feverActive ? 2 : 1
  const payout = baseWithSpecial * qualityMult * (1 + nb.tipBonus) * megaphoneMult * candyMult * feverMult
  return Math.max(4, Math.round(payout))
}

export function rankTitlePriority(id: TitleId): number {
  const order: Record<TitleId, number> = {
    god: 6,
    master: 5,
    shy: 4,
    uneven: 3,
    early: 2,
    explode: 1,
  }
  return order[id]
}
