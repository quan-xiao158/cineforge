import Taro from '@tarojs/taro'

export const TYCOON_STORAGE_KEY = 'fishing_tycoon_v1'
export const CARD_CASH_BONUS_CAP = 40

export interface TycoonUnlocks {
  netUpgraded: boolean
  worker1: boolean
  worker2: boolean
  z1Belt: boolean
  zone2Gate: boolean
  z2FeedBelt: boolean
  z2ServeBelt: boolean
  zone3Gate: boolean
  z3FeedBelt: boolean
  z3ServeBelt: boolean
}

export interface TycoonStats {
  totalCashEarned: number
  fishCaught: number
  steaksServed: number
  soupsServed: number
  skewersServed: number
  recoilCount: number
}

export interface TycoonSave {
  cash: number
  unlocks: TycoonUnlocks
  stats: TycoonStats
  honors: string[]
  processedCardRoundIds: string[]
  cardBestCash: number
  automationCompleted: boolean
}

export interface EntryParams {
  from: 'feed' | 'card'
  cash: number
  steaks: number
  netUp: boolean
  recoil: boolean
  roundId: string | null
}

export interface CardCarryoverBanner {
  bonusCash: number
  steaks: number
  honors: string[]
  alreadyClaimed: boolean
}

export function createDefaultUnlocks(): TycoonUnlocks {
  return {
    netUpgraded: false,
    worker1: false,
    worker2: false,
    z1Belt: false,
    zone2Gate: false,
    z2FeedBelt: false,
    z2ServeBelt: false,
    zone3Gate: false,
    z3FeedBelt: false,
    z3ServeBelt: false,
  }
}

export function createDefaultSave(): TycoonSave {
  return {
    cash: 0,
    unlocks: createDefaultUnlocks(),
    stats: {
      totalCashEarned: 0,
      fishCaught: 0,
      steaksServed: 0,
      soupsServed: 0,
      skewersServed: 0,
      recoilCount: 0,
    },
    honors: [],
    processedCardRoundIds: [],
    cardBestCash: 0,
    automationCompleted: false,
  }
}

function toInt(val: unknown, min = 0, max = 9999999): number {
  const n = Math.floor(Number(val) || 0)
  return Math.max(min, Math.min(max, n))
}

function toStringList(val: unknown, limit = 64): string[] {
  if (!Array.isArray(val)) return []
  return Array.from(new Set(val.filter((item): item is string => typeof item === 'string' && item.length > 0))).slice(-limit)
}

export function loadTycoonSave(): TycoonSave {
  try {
    const raw = Taro.getStorageSync(TYCOON_STORAGE_KEY)
    if (!raw || typeof raw !== 'object') return createDefaultSave()
    const obj = raw as Record<string, unknown>
    const u = (obj.unlocks && typeof obj.unlocks === 'object' ? obj.unlocks : {}) as Record<string, unknown>
    const s = (obj.stats && typeof obj.stats === 'object' ? obj.stats : {}) as Record<string, unknown>

    return {
      cash: toInt(obj.cash),
      unlocks: {
        netUpgraded: Boolean(u.netUpgraded),
        worker1: Boolean(u.worker1),
        worker2: Boolean(u.worker2),
        z1Belt: Boolean(u.z1Belt),
        zone2Gate: Boolean(u.zone2Gate),
        z2FeedBelt: Boolean(u.z2FeedBelt),
        z2ServeBelt: Boolean(u.z2ServeBelt),
        zone3Gate: Boolean(u.zone3Gate),
        z3FeedBelt: Boolean(u.z3FeedBelt),
        z3ServeBelt: Boolean(u.z3ServeBelt),
      },
      stats: {
        totalCashEarned: toInt(s.totalCashEarned),
        fishCaught: toInt(s.fishCaught),
        steaksServed: toInt(s.steaksServed),
        soupsServed: toInt(s.soupsServed),
        skewersServed: toInt(s.skewersServed),
        recoilCount: toInt(s.recoilCount),
      },
      honors: toStringList(obj.honors, 32),
      processedCardRoundIds: toStringList(obj.processedCardRoundIds, 40),
      cardBestCash: toInt(obj.cardBestCash, 0, 200),
      automationCompleted: Boolean(obj.automationCompleted),
    }
  } catch (err) {
    console.warn('[fishing_tycoon_v1] loadTycoonSave failed:', err)
    return createDefaultSave()
  }
}

export function persistTycoonSave(save: TycoonSave): void {
  try {
    Taro.setStorageSync(TYCOON_STORAGE_KEY, save)
  } catch (err) {
    console.warn('[fishing_tycoon_v1] persistTycoonSave failed:', err)
  }
}

const ROUND_ID_PATTERN = /^[A-Za-z0-9_-]{1,24}$/

export function parseEntryParams(
  rawParams?: Record<string, string | undefined> | null,
): EntryParams {
  if (!rawParams) {
    return { from: 'feed', cash: 0, steaks: 0, netUp: false, recoil: false, roundId: null }
  }

  const from = rawParams.from === 'card' ? 'card' : 'feed'

  let cash = 0
  if (rawParams.cash !== undefined && rawParams.cash !== '') {
    const parsed = Number(rawParams.cash)
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 200) {
      cash = parsed
    }
  }

  let steaks = 0
  if (rawParams.steaks !== undefined && rawParams.steaks !== '') {
    const parsed = Number(rawParams.steaks)
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 50) {
      steaks = parsed
    }
  }

  const netUp = rawParams.netUp === '1'
  const recoil = rawParams.recoil === '1'
  const roundId =
    typeof rawParams.roundId === 'string' && ROUND_ID_PATTERN.test(rawParams.roundId)
      ? rawParams.roundId
      : null

  return { from, cash, steaks, netUp, recoil, roundId }
}

export function mergeCardEntryIntoSave(
  save: TycoonSave,
  entry: EntryParams,
): { nextSave: TycoonSave; banner: CardCarryoverBanner | null } {
  if (entry.from !== 'card') {
    return { nextSave: save, banner: null }
  }

  const bonusCash = Math.min(CARD_CASH_BONUS_CAP, Math.max(0, entry.cash))
  const alreadyClaimed = Boolean(entry.roundId && save.processedCardRoundIds.includes(entry.roundId))
  const newHonors: string[] = []
  if (entry.recoil) newHonors.push('初识张力的渔夫')
  if (entry.netUp) newHonors.push('大网预备队长')

  const mergedHonors = Array.from(new Set([...save.honors, ...newHonors]))
  const nextCardBest = Math.max(save.cardBestCash, entry.cash)

  if (alreadyClaimed || (bonusCash === 0 && newHonors.length === 0)) {
    const nextSave: TycoonSave = {
      ...save,
      honors: mergedHonors,
      cardBestCash: nextCardBest,
    }
    return {
      nextSave,
      banner: bonusCash > 0 || newHonors.length > 0
        ? { bonusCash: 0, steaks: entry.steaks, honors: newHonors, alreadyClaimed }
        : null,
    }
  }

  const nextRoundIds = entry.roundId
    ? [...save.processedCardRoundIds, entry.roundId].slice(-40)
    : save.processedCardRoundIds

  const nextSave: TycoonSave = {
    ...save,
    cash: save.cash + bonusCash,
    stats: {
      ...save.stats,
      totalCashEarned: save.stats.totalCashEarned + bonusCash,
    },
    honors: mergedHonors,
    processedCardRoundIds: nextRoundIds,
    cardBestCash: nextCardBest,
  }

  return {
    nextSave,
    banner: {
      bonusCash,
      steaks: entry.steaks,
      honors: newHonors,
      alreadyClaimed: false,
    },
  }
}

export function isFullAutomationReached(u: TycoonUnlocks): boolean {
  return (
    u.netUpgraded &&
    u.worker1 &&
    u.worker2 &&
    u.z1Belt &&
    u.zone2Gate &&
    u.z2FeedBelt &&
    u.z2ServeBelt &&
    u.zone3Gate &&
    u.z3FeedBelt &&
    u.z3ServeBelt
  )
}
