import { Text, View } from '@tarojs/components'

interface TitleBannerProps {
  title: string
  subtitle?: string
  size?: 'md' | 'lg'
}

export function TitleBanner({ title, subtitle, size = 'lg' }: TitleBannerProps) {
  const titleSizeClass = size === 'lg' ? 'text-2xl leading-8' : 'text-lg leading-6'

  return (
    <View className="flex flex-col items-center">
      <View className="flex items-center justify-center gap-3">
        <View className="pop-title-line-l h-0.5 w-6 shrink-0" />
        <Text
          className={`pop-font-brand pop-title-glow block font-bold tracking-wider ${titleSizeClass}`}
        >
          {title}
        </Text>
        <View className="pop-title-line-r h-0.5 w-6 shrink-0" />
      </View>
      {subtitle ? (
        <Text className="mt-1 block text-center text-xs leading-4 text-[#FFE8C6]/75">
          {subtitle}
        </Text>
      ) : null}
    </View>
  )
}
