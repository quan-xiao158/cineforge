import type { AssetId, AudioAssetKey } from '@/assets/manifest'

export type IngredientId = 'corn' | 'rice' | 'ricecake'
export type SnackId =
  | 'corn'
  | 'rice'
  | 'ricecake'
  | 'sausage'
  | 'maltsugar'
  | 'cream_honey_corn'
  | 'caramel_ricecake'

export type NeighborId = 'grandpa' | 'boy' | 'girl' | 'student' | 'auntie'
export type TitleId = 'god' | 'master' | 'shy' | 'uneven' | 'early' | 'explode'
export type UpgradeId = 'megaphone' | 'steel_popper' | 'candy_tin'

export interface IngredientDef {
  id: IngredientId
  name: string
  shortName: string
  rateSlow: number
  rateFast: number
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
  patience: number
  tipBonus: number
  bio: string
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
  mood: 'happy' | 'shocked'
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

export const POPCORN_INGREDIENTS: IngredientDef[] = [
  {
    id: 'corn',
    name: '甜玉米',
    shortName: '玉米',
    rateSlow: 5.2,
    rateFast: 10.5,
    surgeAt: 75,
    goldenMin: 86,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 0,
    baseCoins: 18,
    hint: '稳步升温 · 95神区',
    accentColor: '#FFC65C',
    basketAsset: 'basket-corn',
    iconAsset: 'icon-corn',
  },
  {
    id: 'rice',
    name: '大米花',
    shortName: '米花',
    rateSlow: 4.8,
    rateFast: 14.0,
    surgeAt: 72,
    goldenMin: 85,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 5,
    baseCoins: 24,
    hint: '后段狂飙 · 奖+5',
    accentColor: '#FFE8B8',
    basketAsset: 'basket-rice',
    iconAsset: 'basket-rice',
  },
  {
    id: 'ricecake',
    name: '年糕片',
    shortName: '年糕',
    rateSlow: 5.8,
    rateFast: 12.5,
    surgeAt: 78,
    goldenMin: 86,
    goldenMax: 95.9,
    godMin: 96.0,
    bonusScore: 8,
    baseCoins: 28,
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
    station: '1号爆米花转炉',
    price: 18,
    asset: 'basket-corn',
    lore: '村口黑铁葫芦炉现崩，黄油甜香顺着红砖巷子飘出三条街。',
  },
  {
    id: 'rice',
    name: '酥脆大米花',
    shortName: '大米花',
    station: '1号爆米花转炉',
    price: 24,
    asset: 'basket-rice',
    lore: '雪白蓬松的大米花，后段气压飙升最考验摇炉师傅的胆量。',
  },
  {
    id: 'ricecake',
    name: '焦香膨化年糕片',
    shortName: '年糕片',
    station: '1号爆米花转炉',
    price: 28,
    asset: 'basket-ricecake',
    lore: '薄切糯米年糕片经96红区爆开，入口咔嚓焦脆带着米甜。',
  },
  {
    id: 'sausage',
    name: '滚轮滋滋烤肠',
    shortName: '烤肠',
    station: '2号滚轮烤肠机',
    price: 16,
    asset: 'icon-sausage',
    lore: '放学门口两块钱一根的淀粉肠，脆皮爆油花是小学生最爱。',
  },
  {
    id: 'maltsugar',
    name: '竹签琥珀麦芽糖',
    shortName: '麦芽糖',
    station: '3号搅麦芽糖罐',
    price: 14,
    asset: 'icon-maltsugar',
    lore: '缠三圈拉出金亮糖丝，一边舔一边等爆米花响炮的童年标配。',
  },
  {
    id: 'cream_honey_corn',
    name: '奶油蜂蜜黄金玉米花',
    shortName: '蜂蜜玉米',
    station: '卡面隐藏限定',
    price: 26,
    cardUnlock: true,
    asset: 'basket-corn',
    lore: '兴趣卡挑战联动限定！99极限气压出锅裹上温热蜂蜜黄油，售价翻档。',
  },
  {
    id: 'caramel_ricecake',
    name: '焦糖膨化年糕片',
    shortName: '焦糖年糕',
    station: '卡面隐藏限定',
    price: 34,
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
    id: 'grandpa',
    name: '白胡子爷爷',
    role: '巷口老摇炉匠',
    patience: 28,
    tipBonus: 0.25,
    bio: '摇了三十年黑铁葫芦炉，耳朵最灵，一听气压哨音就知道熟没熟。',
    praiseQuotes: ['这火候拿捏得死死的，满巷子都飘香！', '好家伙，比我年轻时候摇得还匀！'],
    angryQuotes: ['太急啦，生豆子差点硌掉牙！', '哎呀，三条胡同的大鹅都震飞了！'],
    happyAsset: 'char-grandpa-happy',
    shockedAsset: 'char-grandpa-shocked',
  },
  {
    id: 'boy',
    name: '小明',
    role: '红领巾小学生',
    patience: 20,
    tipBonus: 0.2,
    bio: '每天下午四点半准时冲出校门，攥着五毛铝币蹲在炭炉旁捂耳朵。',
    praiseQuotes: ['哇！好脆好甜，分我同桌一半！', '明天放学我还第一个来排队！'],
    angryQuotes: ['等得上课铃都要响啦！', '全糊黑啦，回家妈妈要说我！'],
    happyAsset: 'char-boy-happy',
    shockedAsset: 'char-boy-shocked',
  },
  {
    id: 'girl',
    name: '小雨',
    role: '羊角辫小姑娘',
    patience: 22,
    tipBonus: 0.3,
    bio: '既害怕「嘭」那一响，又最爱闻麦芽糖和爆米花混在一起的香味。',
    praiseQuotes: ['太香啦！麦芽糖缠得像小太阳！', '这筐爆米花圆滚滚的好可爱！'],
    angryQuotes: ['吓我一跳，耳朵嗡嗡响呢！', '烤肠怎么还没好呀？'],
    happyAsset: 'char-girl-happy',
    shockedAsset: 'char-girl-shocked',
  },
  {
    id: 'student',
    name: '阿强',
    role: '运动服中学生',
    patience: 18,
    tipBonus: 0.35,
    bio: '刚打完篮球满头大汗，胃口最大，喜欢烤肠配大米花一次吃个爽。',
    praiseQuotes: ['过瘾！打球回来整这一套太顶了！', '老板手速够快，下把球赛还来！'],
    angryQuotes: ['哥，再慢我晚自习要迟到啦！', '这年糕焦得像炭块儿！'],
    happyAsset: 'char-student-happy',
    shockedAsset: 'char-student-shocked',
  },
  {
    id: 'auntie',
    name: '张阿姨',
    role: '红星小卖部邻居',
    patience: 26,
    tipBonus: 0.4,
    bio: '在红砖胡同开了二十年小卖部，嘴最挑但给赏最敞亮。',
    praiseQuotes: ['金黄酥脆满当当一柳筐，生意肯定红火！', '小老板这手艺，十里八乡数第一！'],
    angryQuotes: ['火太猛啦，留神别炸坏我玻璃糖罐！', '忙糊涂啦？客人都在等呢！'],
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
    condition: '摇炉≥3次且停在神级红区（玉米/米花95+，年糕96+）',
    mood: 'happy',
  },
  {
    id: 'master',
    name: '十里飘香老师傅',
    subtitle: '满当当一柳筐金黄酥脆',
    condition: '摇炉≥3次且气压落在黄金区（85/86–94.9/95.9）',
    mood: 'happy',
  },
  {
    id: 'shy',
    name: '捂耳小怂包',
    subtitle: '安全提前开炮也挺香',
    condition: '摇炉≥3次且气压在 65.0 至黄金区之前',
    mood: 'happy',
  },
  {
    id: 'uneven',
    name: '半边黑锅侠',
    subtitle: '光烧火不摇把，半生半焦',
    condition: '65.0–99.9 开炮但摇炉不足 3 次',
    mood: 'shocked',
  },
  {
    id: 'early',
    name: '硌牙铁齿王',
    subtitle: '心急开炉全是硬生豆',
    condition: '气压低于 65.0 提前开炮',
    mood: 'shocked',
  },
  {
    id: 'explode',
    name: '村口拆迁队长',
    subtitle: '超压炸炉震飞三条胡同大鹅',
    condition: '气压达到或超过 100.0 自动炸炉',
    mood: 'shocked',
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
    effectSummary: '街坊耐心每级 +12%',
    levelDetails: [
      '老式手喊 · 耐心 +0%',
      '红漆铁皮喇叭 · 耐心 +12%',
      '电线杆高音喇叭 · 耐心 +24%',
      '全村广播金嗓子 · 耐心 +36%',
    ],
  },
  {
    id: 'steel_popper',
    name: '厚壁精钢防爆炉',
    iconAsset: 'icon-crank',
    prices: [120, 280, 560],
    effectSummary: '后段飙压放缓，黄金区更宽',
    levelDetails: [
      '生铁葫芦炉 · 标准升压',
      '加厚锻铁炉 · 飙压 -10%',
      '双层精钢炉 · 飙压 -20% · 黄金区-1.5',
      '特种防爆金炉 · 飙压 -30% · 黄金区-3.0',
    ],
  },
  {
    id: 'candy_tin',
    name: '搪瓷百宝箱糖罐',
    iconAsset: 'icon-mug',
    prices: [90, 220, 450],
    effectSummary: '所有出餐与小费每级 +15%',
    levelDetails: [
      '粗纸三角袋 · 收益 +0%',
      '花纹铁糖盒 · 收益 +15%',
      '牡丹红搪瓷罐 · 收益 +30%',
      '百宝箱镇店罐 · 收益 +45%',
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
  { name: '什锦零食大亨', minRevenue: 2200, tagline: '爆米花烤肠麦芽糖样样红火' },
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

export function pressureToAngleDeg(pressure: number): number {
  const clamped = Math.max(0, Math.min(103.5, pressure))
  return -120 + (clamped / 100) * 240
}

export function evalPopInShop(params: {
  ingredientId: IngredientId
  pressure: number
  crankCount: number
  sugarUsed: boolean
  steelLevel: number
}): {
  titleId: TitleId
  sfx: AudioAssetKey
  quality: 'god' | 'good' | 'bad'
  label: string
  longVibrate: boolean
} {
  const ing = POPCORN_MAP[params.ingredientId]
  const goldenShift = params.steelLevel >= 3 ? 3.0 : params.steelLevel >= 2 ? 1.5 : 0
  const effGoldenMin = ing.goldenMin - goldenShift
  if (params.pressure >= 100) {
    return {
      titleId: 'explode',
      sfx: 'sfx_pop_explode',
      quality: 'bad',
      label: '炸炉超压！',
      longVibrate: true,
    }
  }
  if (params.pressure < 65) {
    return {
      titleId: 'early',
      sfx: 'sfx_pop_early',
      quality: 'bad',
      label: '开早生豆',
      longVibrate: false,
    }
  }
  if (params.crankCount < 2) {
    return {
      titleId: 'uneven',
      sfx: 'sfx_pop_uneven',
      quality: 'bad',
      label: '摇炉太少',
      longVibrate: false,
    }
  }
  if (params.pressure >= ing.godMin) {
    return {
      titleId: 'god',
      sfx: 'sfx_pop_god',
      quality: 'god',
      label: `${ing.name}·神级99`,
      longVibrate: true,
    }
  }
  if (params.pressure >= effGoldenMin) {
    return {
      titleId: 'master',
      sfx: 'sfx_pop_good',
      quality: 'good',
      label: `${ing.name}·金黄`,
      longVibrate: false,
    }
  }
  return {
    titleId: 'shy',
    sfx: 'sfx_pop_good',
    quality: 'good',
    label: `${ing.name}·清香`,
    longVibrate: false,
  }
}

export type OrderItemKey = 'corn' | 'rice' | 'ricecake' | 'sausage' | 'maltsugar'

export const ORDER_ITEM_LABEL: Record<OrderItemKey, string> = {
  corn: '甜玉米',
  rice: '大米花',
  ricecake: '年糕片',
  sausage: '烤肠',
  maltsugar: '麦芽糖',
}

export interface ShopOrderBlueprint {
  neighborId: NeighborId
  needs: OrderItemKey[]
}

export const SHIFT_DURATION_SEC = 55

export function createOrderPool(): ShopOrderBlueprint[] {
  return [
    { neighborId: 'boy', needs: ['corn', 'maltsugar'] },
    { neighborId: 'girl', needs: ['corn', 'sausage'] },
    { neighborId: 'grandpa', needs: ['rice'] },
    { neighborId: 'student', needs: ['sausage', 'rice'] },
    { neighborId: 'auntie', needs: ['ricecake', 'maltsugar'] },
    { neighborId: 'boy', needs: ['sausage', 'maltsugar'] },
    { neighborId: 'girl', needs: ['ricecake'] },
    { neighborId: 'student', needs: ['corn', 'sausage'] },
    { neighborId: 'grandpa', needs: ['ricecake', 'maltsugar'] },
    { neighborId: 'auntie', needs: ['rice', 'sausage'] },
  ]
}
