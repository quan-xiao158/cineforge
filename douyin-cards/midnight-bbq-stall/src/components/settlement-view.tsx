import { Text, View } from '@tarojs/components'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Flame, RotateCcw } from '@open-dy/lucide-taro'
import { SafeImage } from '@/components/safe-image'
import { TitleBanner } from '@/components/title-banner'
import {
  CUSTOMER_MAP,
  INGREDIENT_MAP,
  TITLE_MAP,
  type CustomerId,
  type IngredientId,
  type TitleId,
} from '@/data/game-config'

export interface ShiftSummary {
  revenue: number
  servedCount: number
  perfectCount: number
  normalCount: number
  badCount: number
  maxCombo: number
  score: number
  titleId: TitleId
  highlightCustomerId: CustomerId
  highlightQuote: string
  newIngredients: IngredientId[]
  newCustomers: CustomerId[]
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
  const titleDef = TITLE_MAP[summary.titleId]
  const customerDef = CUSTOMER_MAP[summary.highlightCustomerId]
  const isHappy = titleDef.mood === 'happy'
  const totalOrders = Math.max(1, summary.perfectCount + summary.normalCount + summary.badCount)
  const perfectRate = Math.round((summary.perfectCount / totalOrders) * 100)

  return (
    <View className="flex flex-1 w-full flex-col px-4 pb-6">

      {/* 结算头部揭晓 */}
      <View className="bbq-anim-reveal mt-3 flex flex-col items-center">
        <Text className="block text-xs leading-4 tracking-widest text-[#FFE2C4]/65">
          今晚收摊结算
        </Text>

        {/* 食客代表立绘 */}
        <View className="relative mt-3 h-28 w-28">
          <View className="bbq-ember-radial pointer-events-none absolute -inset-3 rounded-full opacity-75" />
          <SafeImage
            assetId={isHappy ? customerDef.happyAsset : customerDef.angryAsset}
            mode="aspectFit"
            className="relative z-10 h-full w-full"
            fallbackLabel={customerDef.name}
          />
        </View>

        <View className="mt-2">
          <TitleBanner title={titleDef.name} subtitle={titleDef.subtitle} size="lg" />
        </View>

        {summary.isNewTitle ? (
          <View className="mt-1.5 bg-[#D7262E] px-2 py-0.5">
            <Text className="block text-xs font-semibold leading-4 text-[#FFF4E2]">
              新称号收入称号墙
            </Text>
          </View>
        ) : null}

        {/* 食客点评金句 */}
        <View className="mt-3 w-full border-y border-[#FFAA5A]/20 py-2.5 text-center">
          <Text className="block text-xs leading-4 text-[#FFC46B]">
            {customerDef.role} · {customerDef.name} 点评
          </Text>
          <Text className="mt-1 block text-sm leading-5 text-[#FFF4E2]">
            「{summary.highlightQuote}」
          </Text>
        </View>
      </View>

      {/* 本局营业额与核心数据 */}
      <View className="mt-4 flex flex-col items-center">
        <View className="flex items-center gap-1.5">
          <View className="h-6 w-6 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="bbq-font-num bbq-ember-num block text-4xl font-bold leading-10">
            +{summary.revenue}
          </Text>
          {summary.isNewBest ? (
            <View className="ml-1 bg-[#FF7A1A] px-1.5 py-0.5">
              <Text className="block text-xs font-bold leading-4 text-[#2A1206]">新纪录</Text>
            </View>
          ) : null}
        </View>
        <Text className="mt-1 block text-xs leading-4 text-[#FFE2C4]/65">
          本局营业额 · 当前总金币 {totalCoins}
        </Text>

        <View className="mt-4 grid w-full grid-cols-4 border-y border-[#FFAA5A]/15 py-3">
          <View className="flex flex-col items-center">
            <Text className="bbq-font-num block text-lg font-bold leading-6 text-[#FFC46B]">
              {summary.score}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/60">综合分</Text>
          </View>
          <View className="flex flex-col items-center border-l border-[#FFAA5A]/15">
            <Text className="bbq-font-num block text-lg font-bold leading-6 text-[#7BD88F]">
              {perfectRate}%
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/60">完美率</Text>
          </View>
          <View className="flex flex-col items-center border-l border-[#FFAA5A]/15">
            <Text className="bbq-font-num block text-lg font-bold leading-6 text-[#FFF4E2]">
              ×{summary.maxCombo}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/60">最高连击</Text>
          </View>
          <View className="flex flex-col items-center border-l border-[#FFAA5A]/15">
            <Text className="bbq-font-num block text-lg font-bold leading-6 text-[#FFF4E2]">
              {summary.servedCount}
            </Text>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/60">出餐客数</Text>
          </View>
        </View>
      </View>

      {/* 新解锁图鉴提示 */}
      {summary.newIngredients.length > 0 || summary.newCustomers.length > 0 ? (
        <View className="mt-4 border-b border-[#FFAA5A]/15 pb-3">
          <Text className="block text-xs font-medium leading-4 text-[#FFC46B]">
            图鉴新收录
          </Text>
          <View className="mt-2 flex flex-wrap gap-2">
            {summary.newIngredients.map((id) => (
              <View
                key={`ing-${id}`}
                className="border border-[#FFAA5A]/30 bg-[#3A2014]/70 px-2 py-1"
              >
                <Text className="block text-xs leading-4 text-[#FFF4E2]">
                  食材 · {INGREDIENT_MAP[id].name}
                </Text>
              </View>
            ))}
            {summary.newCustomers.map((id) => (
              <View
                key={`cust-${id}`}
                className="border border-[#FFAA5A]/30 bg-[#3A2014]/70 px-2 py-1"
              >
                <Text className="block text-xs leading-4 text-[#FFF4E2]">
                  食客 · {CUSTOMER_MAP[id].name}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* 底部操作按钮 */}
      <View className="mt-auto pt-6 flex gap-3">
        <Button
          className="bbq-wood-btn bbq-font-brand flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl py-0 text-base font-semibold"
          onClick={onBackHome}
        >
          <RotateCcw size={16} color="#FFF4E2" strokeWidth={2.2} />
          <Text className="bbq-font-brand block text-base font-semibold leading-5 text-[#FFF4E2]">
            回到摊位
          </Text>
        </Button>

        <Button
          className="bbq-cta-primary bbq-font-brand flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border-0 py-0 text-base font-bold"
          onClick={onReplay}
        >
          <Flame size={18} color="#2A1206" strokeWidth={2.4} />
          <Text className="bbq-font-brand block text-base font-bold leading-5 text-[#2A1206]">
            再开一摊
          </Text>
        </Button>
      </View>
    </View>
  )
}
