import Taro from '@tarojs/taro'
import { AOTAI_ASSETS } from '@/assets/manifest'

export type SfxKey =
  | 'stepMud'
  | 'stepSnow'
  | 'zipper'
  | 'thermos'
  | 'stove'
  | 'tent'
  | 'foilRadio'

export interface SfxPlayOptions {
  volumeScale?: number
}

interface SfxConfig {
  url: string
  volume: number
  cooldownMs: number
}

const STORAGE_KEY = 'aotai_sfx_muted_v1'

const SFX_CONFIG: Record<SfxKey, SfxConfig> = {
  stepMud: { url: AOTAI_ASSETS.sfxStepMud, volume: 0.30, cooldownMs: 320 },
  stepSnow: { url: AOTAI_ASSETS.sfxStepSnow, volume: 0.32, cooldownMs: 320 },
  zipper: { url: AOTAI_ASSETS.sfxZipper, volume: 0.45, cooldownMs: 250 },
  thermos: { url: AOTAI_ASSETS.sfxThermos, volume: 0.52, cooldownMs: 250 },
  stove: { url: AOTAI_ASSETS.sfxStove, volume: 0.56, cooldownMs: 250 },
  tent: { url: AOTAI_ASSETS.sfxTent, volume: 0.60, cooldownMs: 250 },
  foilRadio: { url: AOTAI_ASSETS.sfxFoilRadio, volume: 0.44, cooldownMs: 250 },
}

type AudioContextLike = {
  src: string
  volume: number
  loop?: boolean
  autoplay?: boolean
  obeyMuteSwitch?: boolean
  play: () => unknown
  stop: () => void
  seek?: (pos: number) => void
  destroy: () => void
  onError?: (cb: () => void) => void
}

const pool: Partial<Record<SfxKey, AudioContextLike>> = {}
const lastPlayedAt: Partial<Record<SfxKey, number>> = {}
let mutedCache: boolean | null = null

function readMutedFlag(): boolean {
  if (mutedCache !== null) return mutedCache
  try {
    const raw = Taro.getStorageSync(STORAGE_KEY)
    mutedCache = raw === true || raw === '1' || raw === 'true'
  } catch {
    mutedCache = false
  }
  return mutedCache
}

function getOrCreateContext(key: SfxKey): AudioContextLike | null {
  const existing = pool[key]
  if (existing) return existing
  const cfg = SFX_CONFIG[key]
  if (!cfg.url) return null
  try {
    const createFn = (Taro as { createInnerAudioContext?: () => AudioContextLike })
      .createInnerAudioContext
    if (typeof createFn !== 'function') return null
    const ctx = createFn()
    if (!ctx) return null
    try {
      ctx.obeyMuteSwitch = false
    } catch {
      // ignore unsupported platform property
    }
    ctx.autoplay = false
    ctx.loop = false
    ctx.volume = cfg.volume
    ctx.src = cfg.url
    ctx.onError?.(() => {})
    pool[key] = ctx
    return ctx
  } catch {
    return null
  }
}

export function isSfxMuted(): boolean {
  return readMutedFlag()
}

export function setSfxMuted(muted: boolean): void {
  mutedCache = Boolean(muted)
  try {
    Taro.setStorageSync(STORAGE_KEY, mutedCache)
  } catch {
    // ignore storage quota/privacy errors
  }
  if (mutedCache) {
    for (const key of Object.keys(pool) as SfxKey[]) {
      try {
        pool[key]?.stop()
      } catch {
        // ignore stop errors on uninitialized contexts
      }
    }
  }
}

export function playTrekSfx(key: SfxKey, opts?: SfxPlayOptions): void {
  if (readMutedFlag()) return
  const cfg = SFX_CONFIG[key]
  if (!cfg) return
  const now = Date.now()
  const prev = lastPlayedAt[key] ?? 0
  if (prev > 0 && now - prev < cfg.cooldownMs) return

  const ctx = getOrCreateContext(key)
  if (!ctx) return
  lastPlayedAt[key] = now

  const scale = typeof opts?.volumeScale === 'number' && Number.isFinite(opts.volumeScale)
    ? opts.volumeScale
    : 1
  const vol = Math.max(0, Math.min(1, cfg.volume * scale))
  try {
    ctx.volume = vol
  } catch {
    // ignore readonly volume on unsupported runtimes
  }
  try {
    ctx.stop()
    ctx.seek?.(0)
  } catch {
    // ignore seek/stop errors before first playback
  }
  try {
    const res = ctx.play() as { catch?: (fn: () => void) => void } | undefined
    res?.catch?.(() => {})
  } catch {
    // ignore autoplay blocks or unsupported runtimes
  }
}

export function disposeSfx(): void {
  for (const key of Object.keys(pool) as SfxKey[]) {
    try {
      pool[key]?.stop()
    } catch {
      // ignore
    }
    try {
      pool[key]?.destroy()
    } catch {
      // ignore
    }
    delete pool[key]
    delete lastPlayedAt[key]
  }
}
