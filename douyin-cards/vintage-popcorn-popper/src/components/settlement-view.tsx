import { Text, View } from '@tarojs/components'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Flame, RotateCcw } from '@open-dy/lucide-taro'
import { SafeImage } from '@/components/safe-image'
import { TitleBanner } from '@/components/title-banner'
import type { AssetId } from '@/assets/manifest'
import {
  NEIGHBOR_MAP,
  POTS_PER_SHIFT,
  SNACK_MAP,
  TITLE_MAP,
  type NeighborId,
  type SnackId,
  type TitleId,
} from '@/data/game-config'

export interface ShiftSummary {
  revenue: number
  completedPots: number
  goodPots: number
  maxGoodStreak: number
  peakPressure: number
  bestTitleId: TitleId
  highlightNeighborId: NeighborId
  highlightQuote: string
  newSnacks: SnackId[]
  newNeighbors: NeighborId[]
  isNewTitle: boolean
  isNewBest: boolean
}

interface SettlementViewProps {
  summary: ShiftSummary
  totalCoins: number
  onReplay: () => void
  onBackHome: () => void
}

export function SettlementView({
  summary,
  totalCoins,
  onReplay,
  onBackHome,
}: SettlementViewProps) {
  const titleDef = TITLE_MAP[summary.bestTitleId]
  const neighborDef = NEIGHBOR_MAP[summary.highlightNeighborId]
  const isHappy = titleDef.mood === 'happy'
  const resultBasketAsset: AssetId =
    summary.bestTitleId === 'explode'
      ? 'basket-burnt'
      : summary.bestTitleId === 'uneven'
        ? 'basket-halfburnt'
        : summary.bestTitleId === 'early'
          ? 'basket-raw'
          : 'basket-corn'

  const validNewSnacks = summary.newSnacks.filter((id) => Boolean(SNACK_MAP[id]))

  return (
    <View className="flex w-full flex-1 flex-col px-4 pb-6">
      <View className="pop-anim-reveal mt-3 flex flex-col items-center">
        <Text className="block text-xs leading-4 tracking-widest text-[#FFE8C6]/65">
          五炉收摊结算
        </Text>

        <View className="mt-3 flex items-center justify-center gap-3">
          <View className="h-24 w-24 shrink-0">
            <SafeImage
              assetId={resultBasketAsset}
              mode="aspectFit"
              className="h-full w-full"
              fallbackLabel="竹匾"
            />
          </View>
          <View
            className={`relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 bg-[#261810] ${
              isHappy ? 'border-[#FFC65C]/60' : 'border-[#FF6B5B]/65'
            }`}
          >
            <View className="pop-coal-radial pointer-events-none absolute -inset-3 rounded-full opacity-75" />
            <SafeImage
              assetId={isHappy ? neighborDef.happyAsset : neighborDef.shockedAsset}
              mode="aspectFit"
              className="relative z-10 h-full w-full"
              fallbackLabel={neighborDef.name}
            />
            <View
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-6"
              style={{ background: 'linear-gradient(180deg, rgba(24,16,12,0) 0%, rgba(24,16,12,0.86) 100%)' }}
            />
          </View>
        </View>

        <View className="mt-2">
          <TitleBanner title={titleDef.name} subtitle={titleDef.subtitle} size="lg" />
        </View>

        {summary.isNewTitle ? (
          <View className="mt-1.5 bg-[#D93022] px-2 py-0.5">
            <Text className="block text-xs font-semibold leading-4 text-[#FFF4E0]">
              新称号收入称号墙
            </Text>
          </View>
        ) : null}

        <View className="mt-3 w-full border-y border-[#FFC65C]/20 py-2.5 text-center">
          <Text className="block text-xs leading-4 text-[#FFC65C]">
            {neighborDef.role} · {neighborDef.name} 点评
          </Text>
          <Text className="mt-1 block text-sm leading-5 text-[#FFF4E0]">
            「{summary.highlightQuote}」
          </Text>
        </View>
      </View>

      {/* 本局营收 */}
      <View className="mt-4 flex flex-col items-center">
        <View className="flex items-center gap-1.5">
          <View className="h-6 w-6 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="pop-font-num pop-brass-num block text-4xl font-bold leading-10">
            +{summary.revenue}
          </Text>
          {summary.isNewBest ? (
            <View className="ml-1 bg-[#FFC65C] px-1.5 py-0.5">
              <Text className="block text-xs font-bold leading-4 text-[#241208]">新纪录</Text>
            </View>
          ) : null}
        </View>
        <Text className="mt-1 block text-xs leading-4 text-[#FFE8C6]/65">
          本场营收铝币 · 当前总铝币 {totalCoins}
        </Text>

        <View className="mt-4 grid w-full grid-cols-4 border-y border-[#FFC65C]/15 py-3">
          <View className="flex flex-col items-center">
            <Text className="pop-font-num block text-lg font-bold leading-6 text-[#FFE08E]">
              {summary.peakPressure.toFixed(1)}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/60">最高气压</Text>
          </View>
          <View className="flex flex-col items-center border-l border-[#FFC65C]/15">
            <Text className="pop-font-num block text-lg font-bold leading-6 text-[#79D482]">
              {summary.goodPots}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/60">好炉数</Text>
          </View>
          <View className="flex flex-col items-center border-l border-[#FFC65C]/15">
            <Text className="pop-font-num block text-lg font-bold leading-6 text-[#FFF4E0]">
              ×{summary.maxGoodStreak}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/60">最高连香</Text>
          </View>
          <View className="flex flex-col items-center border-l border-[#FFC65C]/15">
            <Text className="pop-font-num block text-lg font-bold leading-6 text-[#FFF4E0]">
              {summary.completedPots}/{POTS_PER_SHIFT}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/60">完成炉数</Text>
          </View>
        </View>
      </View>

      {validNewSnacks.length > 0 || summary.newNeighbors.length > 0 ? (
        <View className="mt-4 border-b border-[#FFC65C]/15 pb-3">
          <Text className="block text-xs font-medium leading-4 text-[#FFC65C]">
            图鉴新收录
          </Text>
          <View className="mt-2 flex flex-wrap gap-2">
            {validNewSnacks.map((id) => (
              <View
                key={`sn-${id}`}
                className="border border-[#FFC65C]/30 bg-[#3A281C]/75 px-2 py-1"
              >
                <Text className="block text-xs leading-4 text-[#FFF4E0]">
                  口味 · {SNACK_MAP[id].shortName}
                </Text>
              </View>
            ))}
            {summary.newNeighbors.map((id) => (
              <View
                key={`nb-${id}`}
                className="border border-[#FFC65C]/30 bg-[#3A281C]/75 px-2 py-1"
              >
                <Text className="block text-xs leading-4 text-[#FFF4E0]">
                  街坊 · {NEIGHBOR_MAP[id].name}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View className="mt-auto flex gap-3 pt-6">
        <Button
          className="pop-iron-btn pop-font-brand flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl py-0 text-base font-semibold"
          onClick={onBackHome}
        >
          <RotateCcw size={16} color="#FFF4E0" strokeWidth={2.2} />
          <Text className="pop-font-brand block text-base font-semibold leading-5 text-[#FFF4E0]">
            回小卖部
          </Text>
        </Button>

        <Button
          className="pop-cta-red pop-font-brand flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border-0 py-0 text-base font-bold"
          onClick={onReplay}
        >
          <Flame size={18} color="#FFF7E8" strokeWidth={2.4} />
          <Text className="pop-font-brand block text-base font-bold leading-5 text-[#FFF7E8]">
            再摇五炉
          </Text>
        </Button>
      </View>
    </View>
  )
}
