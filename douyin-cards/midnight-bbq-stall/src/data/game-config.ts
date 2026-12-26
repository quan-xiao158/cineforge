import type { AssetId } from '@/assets/manifest'

export type IngredientId =
  | 'pork'
  | 'wing'
  | 'ricecake'
  | 'shrimp'
  | 'eggplant'
  | 'mantou'
  | 'gizzard'

export type CustomerId = 'driver' | 'coder' | 'blogger' | 'runner' | 'auntie'

export type TitleId = 'charcoal' | 'god' | 'master' | 'juicy' | 'apprentice' | 'raw'

export type UpgradeId = 'lantern' | 'stove' | 'sauce'

export type HeatStage = 'raw' | 'tender' | 'golden' | 'burnt'

export interface IngredientDef {
  id: IngredientId
  name: string
  shortName: string
  speed: number // 火候/秒（基础火力）
  price: number
  preferLabel: string
  trait: string
  lore: string
  singleSide?: boolean // 烤茄子仅算单面
  goldenTipMultiplier?: number // 蒜蓉大虾黄金区小费加成
  cardExclusive?: boolean // 掌中宝：卡面招牌，from=card 解锁上架
  rawAsset: AssetId
  goldenAsset: AssetId
}

export interface CustomerDef {
  id: CustomerId
  name: string
  role: string
  preferTitle: string
  preferRule: string
  patience: number
  minSkewers: number
  maxSkewers: number
  tipBonus: number // 0.2 = +20%
  speedBonus?: boolean
  praiseQuotes: string[]
  normalQuotes: string[]
  angryQuotes: string[]
  bio: string
  happyAsset: AssetId
  angryAsset: AssetId
}

export interface TitleDef {
  id: TitleId
  name: string
  subtitle: string
  condition: string
  mood: 'happy' | 'angry'
}

export interface UpgradeDef {
  id: UpgradeId
  name: string
  iconAsset: AssetId
  prices: [number, number, number]
  effectSummary: string
  levelDetails: [string, string, string, string]
}

export interface StallRankDef {
  name: string
  minRevenue: number
  tagline: string
}

export interface SkewerState {
  uid: number
  ingredientId: IngredientId
  sideA: number // 0-100
  sideB: number // 0-100
  activeSide: 'A' | 'B'
  cuminCount: number
  chiliCount: number
  sauceCount: number
  placeToken: number
  flipToken: number
  burnShakeToken: number
  goldenRingToken: number
  fxType: 'none' | 'place' | 'flip' | 'cumin' | 'chili' | 'sauce'
  fxToken: number
}

export const INGREDIENTS: IngredientDef[] = [
  {
    id: 'pork',
    name: '五花肉',
    shortName: '五花肉',
    speed: 14,
    price: 8,
    preferLabel: '偏爱孜然',
    trait: '中速熟 · 油脂迸香',
    lore: '三肥两瘦带皮切片，炭火逼出琥珀油花，撒一把现磨孜然最勾魂。',
    rawAsset: 'skewer-pork-raw',
    goldenAsset: 'skewer-pork-golden',
  },
  {
    id: 'wing',
    name: '鸡中翅',
    shortName: '鸡中翅',
    speed: 9,
    price: 10,
    preferLabel: '偏爱秘制酱',
    trait: '慢熟 · 皮脆多汁',
    lore: '双签定型划两刀，慢火烤透骨香，刷一层琥珀老酱皮焦肉嫩。',
    rawAsset: 'skewer-wing-raw',
    goldenAsset: 'skewer-wing-golden',
  },
  {
    id: 'ricecake',
    name: '爆浆年糕',
    shortName: '年糕',
    speed: 18,
    price: 6,
    preferLabel: '偏爱秘制酱',
    trait: '快熟易焦 · 外脆内糯',
    lore: '炭火一烘立刻鼓起金黄小泡，手慢两秒就会发黑，翻面要果断。',
    rawAsset: 'skewer-ricecake-raw',
    goldenAsset: 'skewer-ricecake-golden',
  },
  {
    id: 'shrimp',
    name: '蒜蓉大虾',
    shortName: '大虾',
    speed: 12,
    price: 15,
    preferLabel: '偏爱秘制酱',
    trait: '高价 · 黄金区小费×1.5',
    lore: '开背大虾裹金蒜上炉，烤到橘红弯身、黄金火候出盘小费翻倍。',
    goldenTipMultiplier: 1.5,
    rawAsset: 'skewer-shrimp-raw',
    goldenAsset: 'skewer-shrimp-golden',
  },
  {
    id: 'eggplant',
    name: '烤茄子',
    shortName: '烤茄子',
    speed: 10,
    price: 9,
    preferLabel: '秘制酱 + 辣椒',
    trait: '慢熟 · 单面烤透即可',
    lore: '紫皮破肚平摊受热，只需烤好朝下这一面，刷酱撒辣软糯入味。',
    singleSide: true,
    rawAsset: 'skewer-eggplant-raw',
    goldenAsset: 'skewer-eggplant-golden',
  },
  {
    id: 'mantou',
    name: '焦香馒头片',
    shortName: '馒头片',
    speed: 20,
    price: 4,
    preferLabel: '偏爱辣椒',
    trait: '极速熟 · Fever 连击神器',
    lore: '刷薄油快速烤到两面金酥，是续连击冲 Fever 爆燃的秘密武器。',
    rawAsset: 'skewer-mantou-raw',
    goldenAsset: 'skewer-mantou-golden',
  },
  {
    id: 'gizzard',
    name: '焦香掌中宝',
    shortName: '掌中宝',
    speed: 13,
    price: 9,
    preferLabel: '孜然 + 辣椒',
    trait: '卡面招牌 · 脆骨弹牙',
    lore: '从兴趣卡炭炉带进大排档的镇摊招牌，咯吱脆骨配重孜然一绝。',
    cardExclusive: true,
    rawAsset: 'skewer-gizzard-raw',
    goldenAsset: 'skewer-gizzard-golden',
  },
]

export const INGREDIENT_MAP: Record<IngredientId, IngredientDef> = INGREDIENTS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<IngredientId, IngredientDef>,
)

export const CUSTOMERS: CustomerDef[] = [
  {
    id: 'driver',
    name: '老周',
    role: '夜班出租车师傅',
    preferTitle: '重孜然',
    preferRule: '每串孜然≥1，且至少1串孜然≥2',
    patience: 30,
    minSkewers: 3,
    maxSkewers: 4,
    tipBonus: 0.2,
    praiseQuotes: ['够味儿！跑完这趟夜班就靠它了', '这孜然撒得敞亮，地道！'],
    normalQuotes: ['火候还行，下次孜然再多来一勺'],
    angryQuotes: ['孜然呢？淡得没味儿啊', '师傅，这是煤还是串？'],
    bio: '凌晨两点准时停在街口打双闪，车窗一摇下来就要大把孜然提神。',
    happyAsset: 'customer-driver-happy',
    angryAsset: 'customer-driver-angry',
  },
  {
    id: 'coder',
    name: '小林',
    role: '加班程序员',
    preferTitle: '双面焦香',
    preferRule: '每串受热面火候都在 80–89',
    patience: 22,
    minSkewers: 2,
    maxSkewers: 3,
    tipBonus: 0.3,
    praiseQuotes: ['两面金黄，比我的代码还完美', '上线完吃这一口，电量瞬间满格'],
    normalQuotes: ['能吃，但离焦香还差两个像素'],
    angryQuotes: ['一面生一面熟，像我的需求', '这糊得跟线上事故一样'],
    bio: '刚发完版本下楼觅食，对两面火候的对称度有近乎偏执的追求。',
    happyAsset: 'customer-coder-happy',
    angryAsset: 'customer-coder-angry',
  },
  {
    id: 'blogger',
    name: '阿糖',
    role: '美食博主',
    preferTitle: '微辣爆汁',
    preferRule: '每串辣椒恰好 1 次 + 刷酱≥1',
    patience: 18,
    minSkewers: 2,
    maxSkewers: 2,
    tipBonus: 0.4,
    praiseQuotes: ['这油光，镜头都在发亮', '外焦爆汁微辣刚刚好，今晚爆款预定'],
    normalQuotes: ['味道还行，但油光不够出片呀'],
    angryQuotes: ['太辣或没刷酱，没法出片啦', '等太久相机都没电了'],
    bio: '举着补光灯寻觅深夜烟火气，最看重秘制酱的琥珀油光与微辣层次。',
    happyAsset: 'customer-blogger-happy',
    angryAsset: 'customer-blogger-angry',
  },
  {
    id: 'runner',
    name: '阿杰',
    role: '夜跑大学生',
    preferTitle: '鲜嫩多汁',
    preferRule: '受热面都在 55–79，绝不能焦',
    patience: 15,
    minSkewers: 2,
    maxSkewers: 3,
    tipBonus: 0.25,
    speedBonus: true,
    praiseQuotes: ['嫩！跑十公里都值了', '出炉快还不柴，明晚带室友来'],
    normalQuotes: ['还行，稍微有点烤过头了'],
    angryQuotes: ['烤太老啦，咬不动', '等得汗都凉透了'],
    bio: '刚刷完十公里配速，饿得最快、耐心最短，专挑鲜嫩多汁那一口。',
    happyAsset: 'customer-runner-happy',
    angryAsset: 'customer-runner-angry',
  },
  {
    id: 'auntie',
    name: '王阿姨',
    role: '隔壁摊主',
    preferTitle: '无辣黄金',
    preferRule: '受热面 70–89 黄金区且 0 辣椒',
    patience: 25,
    minSkewers: 3,
    maxSkewers: 5,
    tipBonus: 0.5,
    praiseQuotes: ['小伙子手艺不赖，炭火拿捏得死死的', '这火候比老街头干十年的都稳'],
    normalQuotes: ['不糊是及格了，火候还得再练练'],
    angryQuotes: ['放辣椒了？阿姨不吃辣的呀', '这焦糊味飘我摊上了'],
    bio: '在巷口卖糖水二十年，嘴最挑但给赏最爽快，最见不得糊串和乱放辣。',
    happyAsset: 'customer-auntie-happy',
    angryAsset: 'customer-auntie-angry',
  },
]

export const CUSTOMER_MAP: Record<CustomerId, CustomerDef> = CUSTOMERS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<CustomerId, CustomerDef>,
)

export const TITLES: TitleDef[] = [
  {
    id: 'god',
    name: '炭火之神',
    subtitle: '神乎其技的黄金火候',
    condition: '综合分 ≥ 95',
    mood: 'happy',
  },
  {
    id: 'master',
    name: '金牌串神',
    subtitle: '夜宵江湖的招牌掌勺',
    condition: '综合分 85–94',
    mood: 'happy',
  },
  {
    id: 'juicy',
    name: '爆汁小能手',
    subtitle: '油花滋滋稳准出炉',
    condition: '综合分 70–84',
    mood: 'happy',
  },
  {
    id: 'apprentice',
    name: '烟火学徒',
    subtitle: '初入街口初具章法',
    condition: '综合分 50–69',
    mood: 'happy',
  },
  {
    id: 'raw',
    name: '夹生大侠',
    subtitle: '心急出炉火候未到',
    condition: '综合分 < 50',
    mood: 'angry',
  },
  {
    id: 'charcoal',
    name: '黑炭雕塑家',
    subtitle: '把夜宵烤成碳基艺术',
    condition: '焦糊率 ≥ 40%（或卡面焦糊≥2串）',
    mood: 'angry',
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
    id: 'lantern',
    name: '红灯笼霓虹招牌',
    iconAsset: 'icon-lantern',
    prices: [120, 300, 600],
    effectSummary: '食客耐心每级 +10%',
    levelDetails: [
      '基础纸灯笼 · 耐心 +0%',
      '双排暖红灯笼 · 耐心 +10%',
      '复古木匾亮灯 · 耐心 +20%',
      '街口霓虹灯阵 · 耐心 +30%',
    ],
  },
  {
    id: 'stove',
    name: '备长炭火力炉',
    iconAsset: 'icon-stove',
    prices: [150, 360, 720],
    effectSummary: '烤位 4→5→6，满级火力 ×1.1',
    levelDetails: [
      '标准铸铁炉 · 4 烤位',
      '加宽碳槽炉 · 5 烤位',
      '双排宽幅炉 · 6 烤位',
      '备长炭猛火炉 · 6 烤位 · 火力×1.1',
    ],
  },
  {
    id: 'sauce',
    name: '秘制蘸料台',
    iconAsset: 'icon-sauce',
    prices: [100, 260, 520],
    effectSummary: '完美出餐金币每级 +10%',
    levelDetails: [
      '基础三味罐 · 完美金币 +0%',
      '石臼现磨台 · 完美金币 +10%',
      '秘卤琥珀油缸 · 完美金币 +20%',
      '祖传大师料台 · 完美金币 +30%',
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

export const STALL_RANKS: StallRankDef[] = [
  { name: '路边小摊', minRevenue: 0, tagline: '支起炭炉，烟火初燃' },
  { name: '夜市红摊', minRevenue: 800, tagline: '十米飘香，回头客满座' },
  { name: '街口招牌', minRevenue: 3000, tagline: '凌晨两点的灯火地标' },
  { name: '深夜传说', minRevenue: 8000, tagline: '全城老饕认准这一炉炭' },
]

export function getStallRank(totalRevenue: number): {
  current: StallRankDef
  next: StallRankDef | null
} {
  let idx = 0
  for (let i = STALL_RANKS.length - 1; i >= 0; i--) {
    if (totalRevenue >= STALL_RANKS[i].minRevenue) {
      idx = i
      break
    }
  }
  return {
    current: STALL_RANKS[idx],
    next: idx < STALL_RANKS.length - 1 ? STALL_RANKS[idx + 1] : null,
  }
}

export function getHeatStage(value: number): HeatStage {
  if (value >= 90) return 'burnt'
  if (value >= 70) return 'golden'
  if (value >= 40) return 'tender'
  return 'raw'
}

export function getHeatStageLabel(stage: HeatStage): string {
  switch (stage) {
    case 'raw':
      return '生'
    case 'tender':
      return '鲜嫩'
    case 'golden':
      return '金黄'
    case 'burnt':
      return '焦糊'
  }
}

export function getHeatBarColor(stage: HeatStage): string {
  switch (stage) {
    case 'raw':
      return '#E9B7A6'
    case 'tender':
      return '#FFB25B'
    case 'golden':
      return '#FFC23D'
    case 'burnt':
      return '#3A2A24'
  }
}

export function getSlotCount(stoveLevel: number): number {
  if (stoveLevel >= 2) return 6
  if (stoveLevel === 1) return 5
  return 4
}

export function getHeatMultiplier(stoveLevel: number, isFever: boolean): number {
  const base = stoveLevel >= 3 ? 1.1 : 1
  return isFever ? base * 1.3 : base
}

export function isSkewerBurnt(skewer: SkewerState): boolean {
  const def = INGREDIENT_MAP[skewer.ingredientId]
  if (def.singleSide) return skewer.sideA >= 90
  return skewer.sideA >= 90 || skewer.sideB >= 90
}

export function isSkewerEdible(skewer: SkewerState): boolean {
  const def = INGREDIENT_MAP[skewer.ingredientId]
  if (isSkewerBurnt(skewer)) return false
  if (def.singleSide) return skewer.sideA >= 40
  return skewer.sideA >= 40 && skewer.sideB >= 40
}

export function getSkewerDisplayHeat(skewer: SkewerState): number {
  const def = INGREDIENT_MAP[skewer.ingredientId]
  if (def.singleSide) return skewer.sideA
  return skewer.activeSide === 'A' ? skewer.sideA : skewer.sideB
}

export function getSkewerBackHeat(skewer: SkewerState): number {
  const def = INGREDIENT_MAP[skewer.ingredientId]
  if (def.singleSide) return skewer.sideA
  return skewer.activeSide === 'A' ? skewer.sideB : skewer.sideA
}

export function checkCustomerPreference(
  customerId: CustomerId,
  skewers: SkewerState[],
): boolean {
  if (skewers.length === 0) return false
  if (skewers.some(isSkewerBurnt)) return false

  switch (customerId) {
    case 'driver': {
      // 重孜然：每串撒孜然 ≥ 1 且至少一串撒 2 次，且熟度达鲜嫩以上
      const allEdible = skewers.every(isSkewerEdible)
      const allCumin = skewers.every((s) => s.cuminCount >= 1)
      const hasDouble = skewers.some((s) => s.cuminCount >= 2)
      return allEdible && allCumin && hasDouble
    }
    case 'coder': {
      // 双面焦香：受热面火候都在 80–89
      return skewers.every((s) => {
        const def = INGREDIENT_MAP[s.ingredientId]
        if (def.singleSide) return s.sideA >= 80 && s.sideA < 90
        return s.sideA >= 80 && s.sideA < 90 && s.sideB >= 80 && s.sideB < 90
      })
    }
    case 'blogger': {
      // 微辣爆汁：辣椒恰好 1 次 + 刷酱 ≥ 1，且鲜嫩以上
      return skewers.every(
        (s) => isSkewerEdible(s) && s.chiliCount === 1 && s.sauceCount >= 1,
      )
    }
    case 'runner': {
      // 鲜嫩多汁：受热面都在 55–79，不能焦
      return skewers.every((s) => {
        const def = INGREDIENT_MAP[s.ingredientId]
        if (def.singleSide) return s.sideA >= 55 && s.sideA <= 79
        return s.sideA >= 55 && s.sideA <= 79 && s.sideB >= 55 && s.sideB <= 79
      })
    }
    case 'auntie': {
      // 不要辣 + 恰好黄金区：70–89 且无辣椒
      return skewers.every((s) => {
        const def = INGREDIENT_MAP[s.ingredientId]
        const noChili = s.chiliCount === 0
        if (def.singleSide) return noChili && s.sideA >= 70 && s.sideA < 90
        return noChili && s.sideA >= 70 && s.sideA < 90 && s.sideB >= 70 && s.sideB < 90
      })
    }
  }
}

export interface ServeEvaluation {
  grade: 'perfect' | 'normal' | 'bad'
  coins: number
  quote: string
  burntCount: number
}

export function evaluateOrder(
  customer: CustomerDef,
  skewers: SkewerState[],
  patienceRatio: number,
  sauceLevel: number,
  isFever: boolean,
): ServeEvaluation {
  const burntCount = skewers.filter(isSkewerBurnt).length
  const allEdible = skewers.length > 0 && skewers.every(isSkewerEdible)

  if (burntCount > 0 || !allEdible) {
    const quote =
      customer.angryQuotes[burntCount > 0 ? Math.min(1, customer.angryQuotes.length - 1) : 0]
    return { grade: 'bad', coins: 0, quote, burntCount }
  }

  let baseTotal = 0
  for (const s of skewers) {
    const def = INGREDIENT_MAP[s.ingredientId]
    let price = def.price
    if (
      def.goldenTipMultiplier &&
      s.sideA >= 70 &&
      s.sideA < 90 &&
      (def.singleSide || (s.sideB >= 70 && s.sideB < 90))
    ) {
      price = Math.round(price * def.goldenTipMultiplier)
    }
    baseTotal += price
  }

  const isPerfect = checkCustomerPreference(customer.id, skewers)
  if (isPerfect) {
    const sauceMult = 1 + sauceLevel * 0.1
    const speedBonusMult = customer.speedBonus && patienceRatio >= 0.45 ? 0.2 : 0
    const feverMult = isFever ? 2 : 1
    const coins = Math.round(
      baseTotal * (1 + customer.tipBonus + speedBonusMult) * sauceMult * feverMult,
    )
    const quote = customer.praiseQuotes[skewers.length % customer.praiseQuotes.length]
    return { grade: 'perfect', coins, quote, burntCount: 0 }
  }

  const feverMult = isFever ? 2 : 1
  return {
    grade: 'normal',
    coins: Math.round(baseTotal * feverMult),
    quote: customer.normalQuotes[0],
    burntCount: 0,
  }
}

export function resolveRoundTitle(
  perfectCount: number,
  normalCount: number,
  badCount: number,
  totalSkewersServed: number,
  totalBurntSkewers: number,
): { titleId: TitleId; score: number } {
  const totalOrders = Math.max(1, perfectCount + normalCount + badCount)
  const burntRate =
    totalSkewersServed > 0 ? totalBurntSkewers / totalSkewersServed : badCount / totalOrders
  const rawScore = Math.round(
    ((perfectCount * 100 + normalCount * 74 + badCount * 20) / totalOrders),
  )
  const score = Math.max(0, Math.min(100, rawScore))

  if (burntRate >= 0.4) return { titleId: 'charcoal', score }
  if (score >= 95) return { titleId: 'god', score }
  if (score >= 85) return { titleId: 'master', score }
  if (score >= 70) return { titleId: 'juicy', score }
  if (score >= 50) return { titleId: 'apprentice', score }
  return { titleId: 'raw', score }
}

export interface WaveCustomerBlueprint {
  customerId: CustomerId
  items: IngredientId[]
}

export function buildShiftWaves(unlockedGizzard: boolean, stoveSlots: number): WaveCustomerBlueprint[][] {
  const pick = (pool: IngredientId[], count: number, seed: number): IngredientId[] => {
    const result: IngredientId[] = []
    for (let i = 0; i < count; i++) {
      result.push(pool[(seed + i) % pool.length])
    }
    return result
  }

  const corePool: IngredientId[] = unlockedGizzard
    ? ['pork', 'ricecake', 'gizzard', 'mantou', 'wing', 'shrimp', 'eggplant']
    : ['pork', 'ricecake', 'mantou', 'wing', 'shrimp', 'eggplant']

  const maxOrderSize = Math.min(stoveSlots, 4)

  // 5 波结构：循序渐进，涵盖全部 5 类食客
  return [
    // Wave 1: 单客开场，老周要重孜然
    [
      {
        customerId: 'driver',
        items: pick(corePool, Math.min(3, maxOrderSize), 0),
      },
    ],
    // Wave 2: 程序员小林 + 夜跑阿杰
    [
      {
        customerId: 'coder',
        items: ['pork', 'mantou'],
      },
      {
        customerId: 'runner',
        items: ['ricecake', 'wing'],
      },
    ],
    // Wave 3: 美食博主阿糖 + 老周回头客
    [
      {
        customerId: 'blogger',
        items: ['shrimp', 'eggplant'],
      },
      {
        customerId: 'driver',
        items: pick(corePool, Math.min(3, maxOrderSize), 2),
      },
    ],
    // Wave 4: 隔壁摊主王阿姨 + 小林
    [
      {
        customerId: 'auntie',
        items: pick(corePool, Math.min(3, maxOrderSize), 1),
      },
      {
        customerId: 'coder',
        items: ['pork', 'shrimp'],
      },
    ],
    // Wave 5: 深夜高潮——王阿姨压轴 + 阿糖探店
    [
      {
        customerId: 'auntie',
        items: pick(corePool, Math.min(4, stoveSlots), 3),
      },
      {
        customerId: 'blogger',
        items: unlockedGizzard ? ['gizzard', 'shrimp'] : ['wing', 'shrimp'],
      },
    ],
  ]
}
