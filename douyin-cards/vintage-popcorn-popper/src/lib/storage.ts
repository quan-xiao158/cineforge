import Taro from '@tarojs/taro'
import { POPCORN_MAP, SNACK_MAP, TITLE_MAP, type IngredientId, type TitleId } from '@/data/game-config'

export const SHOP_STORAGE_KEY = 'popcorn_shop_v1'

export type UpgradeLevel = 0 | 1 | 2 | 3

export interface ShopSave {
  schemaVersion: 1
  coins: number
  totalRevenue: number
  bestRevenue: number
  upgrades: {
    megaphone: UpgradeLevel
    steel_popper: UpgradeLevel
    candy_tin: UpgradeLevel
  }
  codex: {
    snacks: string[]
    neighbors: string[]
  }
  titles: string[]
  cardUnlocked: boolean
  cardBestScore: number
  cardBestPressure: number
}

export interface EntryParams {
  from: 'feed' | 'card'
  score: number | null
  title: TitleId | null
  pressure: number | null
  ingredient: IngredientId | null
}

const VALID_TITLES = new Set<string>(Object.keys(TITLE_MAP))
const VALID_INGREDIENTS = new Set<string>(Object.keys(POPCORN_MAP))
const VALID_SNACKS = new Set<string>(Object.keys(SNACK_MAP))

export function createDefaultSave(): ShopSave {
  return {
    schemaVersion: 1,
    coins: 0,
    totalRevenue: 0,
    bestRevenue: 0,
    upgrades: { megaphone: 0, steel_popper: 0, candy_tin: 0 },
    codex: { snacks: ['corn'], neighbors: [] },
    titles: [],
    cardUnlocked: false,
    cardBestScore: 0,
    cardBestPressure: 0,
  }
}

function clampUpgrade(val: unknown): UpgradeLevel {
  const n = Number(val)
  if (n === 1 || n === 2 || n === 3) return n
  return 0
}

function normStrList(val: unknown): string[] {
  if (!Array.isArray(val)) return []
  return Array.from(new Set(val.filter((item): item is string => typeof item === 'string')))
}

export function loadShopSave(): ShopSave {
  try {
    const raw = Taro.getStorageSync(SHOP_STORAGE_KEY)
    if (!raw || typeof raw !== 'object') return createDefaultSave()
    const obj = raw as Record<string, unknown>
    if (obj.schemaVersion !== 1) return createDefaultSave()

    const up = (obj.upgrades && typeof obj.upgrades === 'object'
      ? obj.upgrades
      : {}) as Record<string, unknown>
    const codex = (obj.codex && typeof obj.codex === 'object'
      ? obj.codex
      : {}) as Record<string, unknown>

    const filteredSnacks = normStrList(codex.snacks).filter((id) => VALID_SNACKS.has(id))

    return {
      schemaVersion: 1,
      coins: Math.max(0, Math.floor(Number(obj.coins) || 0)),
      totalRevenue: Math.max(0, Math.floor(Number(obj.totalRevenue) || 0)),
      bestRevenue: Math.max(0, Math.floor(Number(obj.bestRevenue) || 0)),
      upgrades: {
        megaphone: clampUpgrade(up.megaphone),
        steel_popper: clampUpgrade(up.steel_popper),
        candy_tin: clampUpgrade(up.candy_tin),
      },
      codex: {
        snacks: Array.from(new Set(['corn', ...filteredSnacks])),
        neighbors: normStrList(codex.neighbors),
      },
      titles: normStrList(obj.titles).filter((t) => VALID_TITLES.has(t)),
      cardUnlocked: Boolean(obj.cardUnlocked),
      cardBestScore: Math.max(0, Math.min(100, Math.floor(Number(obj.cardBestScore) || 0))),
      cardBestPressure: Math.max(0, Math.min(110, Math.round((Number(obj.cardBestPressure) || 0) * 10) / 10)),
    }
  } catch (err) {
    console.warn('[popcorn_shop_v1] loadShopSave failed:', err)
    return createDefaultSave()
  }
}

export function persistShopSave(save: ShopSave): void {
  try {
    Taro.setStorageSync(SHOP_STORAGE_KEY, save)
  } catch (err) {
    console.warn('[popcorn_shop_v1] persistShopSave failed:', err)
  }
}

export function parseEntryParams(
  rawParams?: Record<string, string | undefined> | null,
): EntryParams {
  if (!rawParams) {
    return { from: 'feed', score: null, title: null, pressure: null, ingredient: null }
  }

  const from = rawParams.from === 'card' ? 'card' : 'feed'

  let score: number | null = null
  if (rawParams.score !== undefined && rawParams.score !== '') {
    const num = Number(rawParams.score)
    if (Number.isInteger(num) && num >= 0 && num <= 100) {
      score = num
    }
  }

  let title: TitleId | null = null
  if (rawParams.title && VALID_TITLES.has(rawParams.title)) {
    title = rawParams.title as TitleId
  }

  let pressure: number | null = null
  if (rawParams.pressure !== undefined && rawParams.pressure !== '') {
    const num = Number(rawParams.pressure)
    if (Number.isFinite(num) && num >= 0 && num <= 115) {
      pressure = Math.round(num * 10) / 10
    }
  }

  let ingredient: IngredientId | null = null
  if (rawParams.ingredient && VALID_INGREDIENTS.has(rawParams.ingredient)) {
    ingredient = rawParams.ingredient as IngredientId
  }

  return { from, score, title, pressure, ingredient }
}

export function mergeCardEntryIntoSave(save: ShopSave, entry: EntryParams): ShopSave {
  if (entry.from !== 'card') return save

  let changed = false
  const nextSnacks = [...save.codex.snacks]
  for (const bonusId of ['cream_honey_corn', 'caramel_ricecake']) {
    if (!nextSnacks.includes(bonusId)) {
      nextSnacks.push(bonusId)
      changed = true
    }
  }

  let nextUnlocked = save.cardUnlocked
  if (!nextUnlocked) {
    nextUnlocked = true
    changed = true
  }

  const nextTitles = [...save.titles]
  if (entry.title && !nextTitles.includes(entry.title)) {
    nextTitles.push(entry.title)
    changed = true
  }

  let nextBestScore = save.cardBestScore
  if (entry.score !== null && entry.score > nextBestScore) {
    nextBestScore = entry.score
    changed = true
  }

  let nextBestPressure = save.cardBestPressure
  if (entry.pressure !== null && entry.pressure < 100 && entry.pressure > nextBestPressure) {
    nextBestPressure = entry.pressure
    changed = true
  }

  if (!changed) return save

  const updated: ShopSave = {
    ...save,
    codex: { ...save.codex, snacks: nextSnacks },
    titles: nextTitles,
    cardUnlocked: nextUnlocked,
    cardBestScore: nextBestScore,
    cardBestPressure: nextBestPressure,
  }
  persistShopSave(updated)
  return updated
}
