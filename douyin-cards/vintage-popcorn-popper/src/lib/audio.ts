import Taro from '@tarojs/taro'
import { AUDIO_ASSETS, type AudioAssetKey } from '@/assets/manifest'

type AudioCtxLike = {
  src?: string
  obeyMuteSwitch?: boolean
  loop?: boolean
  play?: () => void
  stop?: () => void
  destroy?: () => void
  onError?: (cb: (err: unknown) => void) => void
}

export class ShopAudioManager {
  private muted = false
  private destroyed = false
  private crankCtx: AudioCtxLike | null = null
  private coalCtx: AudioCtxLike | null = null
  private voiceCtx: AudioCtxLike | null = null
  private voiceKey: AudioAssetKey | null = null

  public setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.stopAll()
    }
  }

  public stopAll(): void {
    try {
      this.crankCtx?.stop?.()
    } catch {
      // ignore unstarted stop
    }
    try {
      this.coalCtx?.stop?.()
    } catch {
      // ignore unstarted stop
    }
    try {
      this.voiceCtx?.stop?.()
    } catch {
      // ignore unstarted stop
    }
  }

  private createCtx(key: AudioAssetKey): AudioCtxLike | null {
    const src = AUDIO_ASSETS[key]
    if (this.destroyed || !src || typeof Taro.createInnerAudioContext !== 'function') {
      return null
    }
    try {
      const ctx = Taro.createInnerAudioContext() as unknown as AudioCtxLike
      if (!ctx) return null
      ctx.obeyMuteSwitch = false
      ctx.loop = false
      ctx.src = src
      ctx.onError?.((err) => {
        if (this.destroyed) return
        console.warn(`[ShopAudio] ${key} playback failed`, err)
      })
      return ctx
    } catch (err) {
      console.warn(`[ShopAudio] createInnerAudioContext failed for ${key}`, err)
      return null
    }
  }

  public playCrank(): void {
    if (this.muted || this.destroyed || !AUDIO_ASSETS.sfx_crank) return
    if (!this.crankCtx) {
      this.crankCtx = this.createCtx('sfx_crank')
    }
    try {
      if (this.crankCtx) {
        this.crankCtx.obeyMuteSwitch = false
        this.crankCtx.stop?.()
        this.crankCtx.play?.()
      }
    } catch {
      // ignore race
    }
  }

  public playCoal(): void {
    if (this.muted || this.destroyed || !AUDIO_ASSETS.sfx_coal) return
    if (!this.coalCtx) {
      this.coalCtx = this.createCtx('sfx_coal')
    }
    try {
      if (this.coalCtx) {
        this.coalCtx.obeyMuteSwitch = false
        this.coalCtx.stop?.()
        this.coalCtx.play?.()
      }
    } catch {
      // ignore race
    }
  }

  public playClip(key: AudioAssetKey): void {
    if (key === 'sfx_crank') {
      this.playCrank()
      return
    }
    if (key === 'sfx_coal') {
      this.playCoal()
      return
    }
    if (this.muted || this.destroyed || !AUDIO_ASSETS[key]) return
    if (this.voiceCtx && this.voiceKey !== key) {
      try {
        this.voiceCtx.stop?.()
        this.voiceCtx.destroy?.()
      } catch {
        // ignore cleanup error
      }
      this.voiceCtx = null
      this.voiceKey = null
    }
    if (!this.voiceCtx) {
      this.voiceCtx = this.createCtx(key)
      this.voiceKey = key
    }
    try {
      if (this.voiceCtx) {
        this.voiceCtx.obeyMuteSwitch = false
        this.voiceCtx.stop?.()
        this.voiceCtx.play?.()
      }
    } catch {
      // ignore race
    }
  }

  public vibrateShort(): void {
    if (this.destroyed || typeof Taro.vibrateShort !== 'function') return
    try {
      void Promise.resolve(Taro.vibrateShort({ type: 'light' })).catch(() => undefined)
    } catch {
      // ignore unsupported platform
    }
  }

  public vibrateLong(): void {
    if (this.destroyed || typeof Taro.vibrateLong !== 'function') return
    try {
      void Promise.resolve(Taro.vibrateLong({})).catch(() => undefined)
    } catch {
      // ignore unsupported platform
    }
  }

  public destroy(): void {
    this.destroyed = true
    for (const ctx of [this.crankCtx, this.coalCtx, this.voiceCtx]) {
      try {
        ctx?.stop?.()
        ctx?.destroy?.()
      } catch {
        // ignore
      }
    }
    this.crankCtx = null
    this.coalCtx = null
    this.voiceCtx = null
    this.voiceKey = null
  }
}
