import Taro from '@tarojs/taro'
import { TITLE_MAP, type TitleId } from '@/data/game-config'

export const STALL_STORAGE_KEY = 'bbq_stall_v1'

export type UpgradeLevel = 0 | 1 | 2 | 3

export interface StallSave {
  coins: number
  totalRevenue: number
  bestRevenue: number
  upgrades: {
    lantern: UpgradeLevel
    stove: UpgradeLevel
    sauce: UpgradeLevel
  }
  codex: {
    ingredients: string[]
    customers: string[]
  }
  titles: string[]
  cardBest: number
}

export interface EntryParams {
  from: 'feed' | 'card'
  score: number | null
  title: TitleId | null
  burnt: number | null
}

const VALID_TITLES = new Set<string>(Object.keys(TITLE_MAP))

export function createDefaultSave(): StallSave {
  return {
    coins: 0,
    totalRevenue: 0,
    bestRevenue: 0,
    upgrades: { lantern: 0, stove: 0, sauce: 0 },
    codex: { ingredients: [], customers: [] },
    titles: [],
    cardBest: 0,
  }
}

function clampUpgradeLevel(val: unknown): UpgradeLevel {
  const num = Number(val)
  if (num === 1 || num === 2 || num === 3) return num
  return 0
}

function normalizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return []
  return Array.from(new Set(val.filter((item): item is string => typeof item === 'string')))
}

export function loadStallSave(): StallSave {
  try {
    const raw = Taro.getStorageSync(STALL_STORAGE_KEY)
    if (!raw || typeof raw !== 'object') return createDefaultSave()
    const obj = raw as Record<string, unknown>
    const upgrades = (obj.upgrades && typeof obj.upgrades === 'object'
      ? obj.upgrades
      : {}) as Record<string, unknown>
    const codex = (obj.codex && typeof obj.codex === 'object'
      ? obj.codex
      : {}) as Record<string, unknown>

    return {
      coins: Math.max(0, Math.floor(Number(obj.coins) || 0)),
      totalRevenue: Math.max(0, Math.floor(Number(obj.totalRevenue) || 0)),
      bestRevenue: Math.max(0, Math.floor(Number(obj.bestRevenue) || 0)),
      upgrades: {
        lantern: clampUpgradeLevel(upgrades.lantern),
        stove: clampUpgradeLevel(upgrades.stove),
        sauce: clampUpgradeLevel(upgrades.sauce),
      },
      codex: {
        ingredients: normalizeStringArray(codex.ingredients),
        customers: normalizeStringArray(codex.customers),
      },
      titles: normalizeStringArray(obj.titles).filter((t) => VALID_TITLES.has(t)),
      cardBest: Math.max(0, Math.min(100, Math.floor(Number(obj.cardBest) || 0))),
    }
  } catch (err) {
    console.warn('[bbq_stall_v1] loadStallSave failed:', err)
    return createDefaultSave()
  }
}

export function persistStallSave(save: StallSave): void {
  try {
    Taro.setStorageSync(STALL_STORAGE_KEY, save)
  } catch (err) {
    console.warn('[bbq_stall_v1] persistStallSave failed:', err)
  }
}

export function parseEntryParams(
  rawParams?: Record<string, string | undefined> | null,
): EntryParams {
  if (!rawParams) {
    return { from: 'feed', score: null, title: null, burnt: null }
  }

  const from = rawParams.from === 'card' ? 'card' : 'feed'

  let score: number | null = null
  if (rawParams.score !== undefined && rawParams.score !== '') {
    const parsed = Number(rawParams.score)
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 100) {
      score = parsed
    }
  }

  let title: TitleId | null = null
  if (rawParams.title && VALID_TITLES.has(rawParams.title)) {
    title = rawParams.title as TitleId
  }

  let burnt: number | null = null
  if (rawParams.burnt !== undefined && rawParams.burnt !== '') {
    const parsed = Number(rawParams.burnt)
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 3) {
      burnt = parsed
    }
  }

  return { from, score, title, burnt }
}

export function mergeCardEntryIntoSave(save: StallSave, entry: EntryParams): StallSave {
  if (entry.from !== 'card') return save

  let changed = false
  const nextIngredients = [...save.codex.ingredients]
  if (!nextIngredients.includes('gizzard')) {
    nextIngredients.push('gizzard')
    changed = true
  }

  const nextTitles = [...save.titles]
  if (entry.title && !nextTitles.includes(entry.title)) {
    nextTitles.push(entry.title)
    changed = true
  }

  let nextCardBest = save.cardBest
  if (entry.score !== null && entry.score > nextCardBest) {
    nextCardBest = entry.score
    changed = true
  }

  if (!changed) return save

  const updated: StallSave = {
    ...save,
    codex: { ...save.codex, ingredients: nextIngredients },
    titles: nextTitles,
    cardBest: nextCardBest,
  }
  persistStallSave(updated)
  return updated
}
