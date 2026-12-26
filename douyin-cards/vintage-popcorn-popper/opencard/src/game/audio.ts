import { AUDIO_ASSETS, type AudioAssetKey } from "@/assets/manifest";

type AudioInstanceLike = {
  src?: string;
  obeyMuteSwitch?: boolean;
  volume?: number;
  loop?: boolean;
  play?: () => void;
  stop?: () => void;
  destroy?: () => void;
  onError?: (cb: (err: unknown) => void) => void;
};

export class PopcornAudioManager {
  private taro: openCardTaro | undefined;
  private muted = false;
  private destroyed = false;
  private crankCtx: AudioInstanceLike | null = null;
  private voiceCtx: AudioInstanceLike | null = null;
  private voiceKey: AudioAssetKey | null = null;

  public bindTaro(taro: openCardTaro | undefined): void {
    this.taro = taro;
    this.destroyed = false;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopAll();
    }
  }

  public stopAll(): void {
    try {
      this.crankCtx?.stop?.();
    } catch {
      // ignore stop errors on unstarted instance
    }
    try {
      this.voiceCtx?.stop?.();
    } catch {
      // ignore stop errors on unstarted instance
    }
  }

  private createCtx(key: AudioAssetKey): AudioInstanceLike | null {
    const taro = this.taro;
    const src = AUDIO_ASSETS[key];
    if (
      this.destroyed ||
      !taro ||
      typeof taro.createInnerAudioContext !== "function" ||
      !src
    ) {
      return null;
    }
    try {
      const ctx = taro.createInnerAudioContext() as unknown as AudioInstanceLike;
      if (!ctx) return null;
      ctx.obeyMuteSwitch = false;
      ctx.loop = false;
      ctx.src = src;
      if (typeof ctx.onError === "function") {
        ctx.onError((err) => {
          if (this.destroyed) return;
          console.warn(`[PopcornAudio] ${key} playback failed`, err);
        });
      }
      return ctx;
    } catch (err) {
      console.warn(`[PopcornAudio] createInnerAudioContext failed for ${key}`, err);
      return null;
    }
  }

  public playCrank(): void {
    if (this.muted || this.destroyed) return;
    const src = AUDIO_ASSETS.sfx_crank;
    if (!src) return;
    if (!this.crankCtx) {
      this.crankCtx = this.createCtx("sfx_crank");
    }
    const ctx = this.crankCtx;
    if (!ctx) return;
    try {
      ctx.obeyMuteSwitch = false;
      ctx.stop?.();
      ctx.play?.();
    } catch {
      // ignore audio race errors
    }
  }

  public playClip(key: AudioAssetKey): void {
    if (key === "sfx_crank") {
      this.playCrank();
      return;
    }
    if (this.muted || this.destroyed) return;
    const src = AUDIO_ASSETS[key];
    if (!src) return;

    if (this.voiceCtx && this.voiceKey !== key) {
      try {
        this.voiceCtx.stop?.();
        this.voiceCtx.destroy?.();
      } catch {
        // ignore cleanup error
      }
      this.voiceCtx = null;
      this.voiceKey = null;
    }
    if (!this.voiceCtx) {
      this.voiceCtx = this.createCtx(key);
      this.voiceKey = key;
    }
    const ctx = this.voiceCtx;
    if (!ctx) return;
    try {
      ctx.obeyMuteSwitch = false;
      ctx.stop?.();
      ctx.play?.();
    } catch {
      // ignore playback race errors
    }
  }

  public vibrateShort(): void {
    const taro = this.taro;
    if (this.destroyed || !taro || typeof taro.vibrateShort !== "function") {
      return;
    }
    try {
      void Promise.resolve(taro.vibrateShort({})).catch(() => undefined);
    } catch {
      // unsupported on desktop simulator
    }
  }

  public vibrateLong(): void {
    const taro = this.taro;
    if (this.destroyed || !taro || typeof taro.vibrateLong !== "function") {
      return;
    }
    try {
      void Promise.resolve(taro.vibrateLong({})).catch(() => undefined);
    } catch {
      // unsupported on desktop simulator
    }
  }

  public destroy(): void {
    this.destroyed = true;
    try {
      this.crankCtx?.stop?.();
      this.crankCtx?.destroy?.();
    } catch {
      // ignore destroy errors
    }
    try {
      this.voiceCtx?.stop?.();
      this.voiceCtx?.destroy?.();
    } catch {
      // ignore destroy errors
    }
    this.crankCtx = null;
    this.voiceCtx = null;
    this.voiceKey = null;
  }
}
