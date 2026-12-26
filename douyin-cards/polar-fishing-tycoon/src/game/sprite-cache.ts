import { LANDING_ASSETS } from '@/assets/manifest'

export type DynamicSpriteKey = keyof typeof LANDING_ASSETS | 'world-map-base'

export interface SpriteCache {
  epoch: number
  images: Record<string, any>
  loaded: Record<string, boolean>
  dispose: () => void
  get: (key: DynamicSpriteKey) => any | null
}

/**
 * 绑定到当前 Canvas 实例的精灵纹理缓存（含可选的 world-map-base 手绘地形底图）。
 * 任意图片加载完成时回调 onAnyLoaded 触发重绘，加载前无缝显示高精 2.5D 矢量回退。
 */
export function createCanvasSpriteCache(
  canvas: any,
  epoch: number,
  onAnyLoaded?: () => void,
): SpriteCache {
  let disposed = false
  const images: Record<string, any> = {}
  const loaded: Record<string, boolean> = {}

  const manifestMap = LANDING_ASSETS as Record<string, string>
  const keys = Object.keys(manifestMap)
  for (const key of keys) {
    const url = manifestMap[key]
    if (!url || typeof url !== 'string' || !canvas || typeof canvas.createImage !== 'function') {
      continue
    }
    try {
      const img = canvas.createImage()
      img.onload = () => {
        if (disposed) return
        images[key] = img
        loaded[key] = true
        if (onAnyLoaded) onAnyLoaded()
      }
      img.onerror = () => {
        if (disposed) return
        loaded[key] = false
      }
      img.src = url
    } catch {
      // 忽略单张图片初始化异常，渲染层自动走矢量回退
    }
  }

  return {
    epoch,
    images,
    loaded,
    dispose() {
      disposed = true
      for (const key of Object.keys(images)) {
        delete images[key]
        delete loaded[key]
      }
    },
    get(key: DynamicSpriteKey) {
      if (disposed || !loaded[key]) return null
      return images[key] ?? null
    },
  }
}
