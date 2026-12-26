import { Image, Text, View } from '@tarojs/components'
import { LANDING_ASSETS } from '@/assets/manifest'
import type { CardCarryoverBanner, TycoonSave } from '@/lib/storage'

interface HomeHeroBackdropProps {
  onHeroReady: () => void
}

export function HomeHeroBackdrop({ onHeroReady }: HomeHeroBackdropProps) {
  const heroUrl = LANDING_ASSETS['home-stall-front']
  return (
    <View
      className="pointer-events-none absolute inset-x-0 top-0 z-0 overflow-hidden"
      style={{ height: '62vh', minHeight: '420px' }}
    >
      {heroUrl ? (
        <Image
          src={heroUrl}
          mode="aspectFill"
          className="h-full w-full"
          onLoad={onHeroReady}
          onError={onHeroReady}
        />
      ) : (
        <View className="h-full w-full bg-[#13385A]" />
      )}
      <View className="polar-hero-top-vignette absolute inset-x-0 top-0 h-32" />
      <View className="polar-hero-bottom-fade absolute inset-x-0 bottom-0 h-44" />
    </View>
  )
}

interface HomeViewProps {
  save: TycoonSave
  banner: CardCarryoverBanner | null
  onStartPlay: () => void
  onOpenHub: () => void
}

export function HomeView({
  save,
  banner,
  onStartPlay,
  onOpenHub,
}: HomeViewProps) {
  const unlockedZones = 1 + (save.unlocks.zone2Gate ? 1 : 0) + (save.unlocks.zone3Gate ? 1 : 0)

  return (
    <View className="relative z-10 flex flex-1 flex-col justify-between px-5 pb-7">
      {/* 顶部现金与图鉴胶囊（位于 CustomNavSpace 正下方） */}
      <View className="mt-2 flex items-center justify-between">
        <View className="polar-card-glass flex items-center rounded-full px-3.5 py-1.5">
          <Text className="text-xs font-medium text-[#A9D2EA]">可用绿钞</Text>
          <Text className="polar-font-num polar-cash-shadow ml-2 text-base font-bold text-[#2EE58B]">
            {save.cash}
          </Text>
        </View>
        <View
          className="polar-card-glass flex items-center justify-center rounded-full px-3.5 py-2"
          style={{ minHeight: '44px' }}
          onClick={onOpenHub}
        >
          <Text className="text-xs font-semibold text-[#F4FAFF]">图鉴与成就</Text>
        </View>
      </View>

      {/* 下半屏主标题、三区进度与主行动按钮 */}
      <View className="mt-auto flex flex-col gap-3 pt-44">
        <View className="mb-1">
          <Text className="polar-title-gold block text-3xl font-extrabold tracking-wide">
            极地冰河渔场大亨
          </Text>
          <Text className="mt-1 block text-xs text-[#C5E4F7]">
            冰河拉网捕鱼 · 篝火鱼汤大锅 · 极地石板烧烤三区自动化经营
          </Text>
        </View>

        {banner && (banner.bonusCash > 0 || banner.honors.length > 0) ? (
          <View className="rounded-xl border border-[#2EE58B]/50 bg-[#0D3A2D]/85 px-4 py-2.5">
            <Text className="block text-xs font-bold text-[#2EE58B]">
              {banner.bonusCash > 0
                ? `试玩启动金已到账 +${banner.bonusCash} 绿钞`
                : '已承接试玩战绩'}
            </Text>
            {banner.honors.length > 0 ? (
              <Text className="mt-0.5 block text-xs text-[#D3F5E4]">
                荣誉称号：{banner.honors.join(' · ')}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* 三区解锁进度徽章（两行清晰排版，杜绝单字孤立换行） */}
        <View className="flex flex-row gap-2">
          <View className="polar-card-glass flex-1 rounded-xl px-2.5 py-2.5 text-center">
            <Text className="block text-xs text-[#89B8D6]">一区</Text>
            <Text className="mt-0.5 block whitespace-nowrap text-sm font-extrabold text-[#F4FAFF]">
              冰河渔场
            </Text>
            <Text className="mt-1 block whitespace-nowrap text-xs font-bold text-[#2EE58B]">
              营业中
            </Text>
          </View>
          <View className="polar-card-glass flex-1 rounded-xl px-2.5 py-2.5 text-center">
            <Text className="block text-xs text-[#89B8D6]">二区</Text>
            <Text className="mt-0.5 block whitespace-nowrap text-sm font-extrabold text-[#F4FAFF]">
              篝火鱼汤
            </Text>
            <Text
              className={`mt-1 block whitespace-nowrap text-xs font-bold ${
                save.unlocks.zone2Gate ? 'text-[#FFD15C]' : 'text-[#A9D2EA]'
              }`}
            >
              {save.unlocks.zone2Gate ? '已解锁' : '200 解锁'}
            </Text>
          </View>
          <View className="polar-card-glass flex-1 rounded-xl px-2.5 py-2.5 text-center">
            <Text className="block text-xs text-[#89B8D6]">三区</Text>
            <Text className="mt-0.5 block whitespace-nowrap text-sm font-extrabold text-[#F4FAFF]">
              石板烧烤
            </Text>
            <Text
              className={`mt-1 block whitespace-nowrap text-xs font-bold ${
                save.unlocks.zone3Gate ? 'text-[#FF9636]' : 'text-[#A9D2EA]'
              }`}
            >
              {save.unlocks.zone3Gate ? '已解锁' : '300 解锁'}
            </Text>
          </View>
        </View>

        <View className="flex items-center justify-between px-1">
          <Text className="text-xs text-[#A9D2EA]">
            当前开放营区：{unlockedZones} / 3
          </Text>
          <Text className="polar-font-num text-xs text-[#A9D2EA]">
            累计总营收 {save.stats.totalCashEarned} 绿钞
          </Text>
        </View>

        <View className="mt-2">
          <View
            className="polar-cta-warm flex w-full items-center justify-center rounded-2xl py-4"
            style={{ minHeight: '54px' }}
            onClick={onStartPlay}
          >
            <Text className="text-lg font-extrabold tracking-wider text-[#1D1206]">
              进入极地渔场
            </Text>
          </View>
        </View>
      </View>
    </View>
  )
}
