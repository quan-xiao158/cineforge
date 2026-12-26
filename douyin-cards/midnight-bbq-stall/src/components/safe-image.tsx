import { Image, Text, View } from '@tarojs/components'
import type { ImageProps } from '@tarojs/components'
import { useEffect, useState } from 'react'
import { ASSETS, type AssetId } from '@/assets/manifest'

interface SafeImageProps {
  assetId: AssetId
  mode?: ImageProps['mode']
  className?: string
  fallbackLabel?: string
  fallbackClassName?: string
  onLoad?: () => void
}

/**
 * 统一受控图片组件：带 onError 兜底占位 UI，杜绝破图。
 */
export function SafeImage({
  assetId,
  mode = 'aspectFit',
  className = 'w-full h-full',
  fallbackLabel,
  fallbackClassName = '',
  onLoad,
}: SafeImageProps) {
  const src = ASSETS[assetId]
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <View
        className={`flex items-center justify-center bg-[#231926]/80 ${className} ${fallbackClassName}`}
      >
        {fallbackLabel ? (
          <Text className="block px-1 text-center text-xs text-[#FFC46B]/80">
            {fallbackLabel}
          </Text>
        ) : null}
      </View>
    )
  }

  return (
    <Image
      src={src}
      mode={mode}
      className={className}
      onLoad={() => onLoad?.()}
      onError={(err) => {
        console.warn(`[SafeImage] failed to load ${assetId}:`, src, err)
        setFailed(true)
        onLoad?.()
      }}
    />
  )
}
