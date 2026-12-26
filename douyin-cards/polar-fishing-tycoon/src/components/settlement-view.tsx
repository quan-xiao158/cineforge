import { Text, View } from '@tarojs/components'

export interface ShiftSummary {
  earnedCash: number
  currentCash: number
  fishCaught: number
  steaksServed: number
  soupsServed: number
  skewersServed: number
  zone2Unlocked: boolean
  zone3Unlocked: boolean
  automationCompleted: boolean
}

interface SettlementViewProps {
  summary: ShiftSummary
  onContinuePlay: () => void
  onBackHome: () => void
}

export function SettlementView({
  summary,
  onContinuePlay,
  onBackHome,
}: SettlementViewProps) {
  const rankTitle = summary.automationCompleted
    ? '极地渔场全自动大亨'
    : summary.zone3Unlocked
      ? '三区烧烤营大掌柜'
      : summary.zone2Unlocked
        ? '篝火鱼汤资深场主'
        : '冰河拉网新锐渔夫'

  return (
    <View className="flex flex-1 w-full flex-col px-5 pb-8">
      <View className="mt-6 flex flex-1 flex-col justify-between">
        <View>
          <Text className="block text-center text-xs font-semibold tracking-widest text-[#A9D2EA]">
            本轮经营战报
          </Text>
          <Text className="polar-title-shadow mt-2 block text-center text-2xl font-extrabold text-[#FFD15C]">
            {rankTitle}
          </Text>

          <View className="polar-card-glass mt-5 rounded-2xl p-5">
            <Text className="block text-center text-xs text-[#A9D2EA]">本轮净赚绿钞</Text>
            <Text className="polar-font-num polar-cash-shadow mt-1 block text-center text-4xl font-extrabold text-[#2EE58B]">
              +{summary.earnedCash}
            </Text>
            <Text className="polar-font-num mt-1 block text-center text-xs text-[#A9D2EA]">
              当前结余 {summary.currentCash} 绿钞
            </Text>

            <View className="mt-5 grid grid-cols-2 gap-3">
              <View className="rounded-xl bg-[#0B2239]/80 p-3">
                <Text className="block text-xs text-[#A9D2EA]">本轮捕获银鱼</Text>
                <Text className="polar-font-num mt-1 block text-xl font-bold text-[#7BE7FF]">
                  {summary.fishCaught}
                </Text>
              </View>
              <View className="rounded-xl bg-[#0B2239]/80 p-3">
                <Text className="block text-xs text-[#A9D2EA]">交付橙白鱼排</Text>
                <Text className="polar-font-num mt-1 block text-xl font-bold text-[#FF9636]">
                  {summary.steaksServed}
                </Text>
              </View>
              <View className="rounded-xl bg-[#0B2239]/80 p-3">
                <Text className="block text-xs text-[#A9D2EA]">交付金色鱼汤</Text>
                <Text className="polar-font-num mt-1 block text-xl font-bold text-[#FFD15C]">
                  {summary.soupsServed}
                </Text>
              </View>
              <View className="rounded-xl bg-[#0B2239]/80 p-3">
                <Text className="block text-xs text-[#A9D2EA]">交付石板烤鱼串</Text>
                <Text className="polar-font-num mt-1 block text-xl font-bold text-[#FF7B54]">
                  {summary.skewersServed}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View className="mt-6 flex flex-col gap-3">
          <View
            className="polar-cta-warm flex w-full items-center justify-center rounded-2xl py-4"
            style={{ minHeight: '52px' }}
            onClick={onContinuePlay}
          >
            <Text className="text-base font-extrabold text-[#1D1206]">继续经营渔场</Text>
          </View>
          <View
            className="polar-card-glass flex w-full items-center justify-center rounded-2xl py-3.5"
            style={{ minHeight: '48px' }}
            onClick={onBackHome}
          >
            <Text className="text-sm font-semibold text-[#F4FAFF]">返回渔场大厅</Text>
          </View>
        </View>
      </View>
    </View>
  )
}
