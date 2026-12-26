import { Text, View } from '@tarojs/components'

interface TitleBannerProps {
  title: string
  subtitle?: string
  size?: 'md' | 'lg'
}

/**
 * 招牌横幅称号组件：DouYin Sans 暖金字 + 深棕硬投影 + 两侧渐隐金线。
 */
export function TitleBanner({ title, subtitle, size = 'lg' }: TitleBannerProps) {
  const titleSizeClass = size === 'lg' ? 'text-2xl leading-8' : 'text-lg leading-6'

  return (
    <View className="flex flex-col items-center">
      <View className="flex items-center justify-center gap-3">
        <View className="bbq-title-line-l h-0.5 w-6 shrink-0" />
        <Text
          className={`bbq-font-brand bbq-title-glow block font-bold tracking-wider ${titleSizeClass}`}
        >
          {title}
        </Text>
        <View className="bbq-title-line-r h-0.5 w-6 shrink-0" />
      </View>
      {subtitle ? (
        <Text className="mt-1 block text-center text-xs leading-4 text-[#FFE2C4]/75">
          {subtitle}
        </Text>
      ) : null}
    </View>
  )
}
