import { Text, View } from '@tarojs/components'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Flame, Sparkles } from '@open-dy/lucide-taro'
import { SafeImage } from '@/components/safe-image'
import {
  INGREDIENTS,
  TITLE_MAP,
  UPGRADES,
  getNextUpgradePrice,
  getSlotCount,
  getStallRank,
} from '@/data/game-config'
import type { EntryParams, StallSave } from '@/lib/storage'

export type HubTab = 'upgrades' | 'ingredients' | 'customers' | 'titles'

interface HomeHeroBackdropProps {
  save: StallSave
  onHeroReady: () => void
}

/**
 * 首页顶部贯通门面主图（与父容器内 CustomNavSpace 融为连续深夜视觉面）
 */
export function HomeHeroBackdrop({ save, onHeroReady }: HomeHeroBackdropProps) {
  const rankInfo = getStallRank(save.totalRevenue)

  return (
    <View className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <SafeImage
        assetId="stall-front"
        mode="aspectFill"
        className="absolute left-0 top-0 h-[33.33rem] w-full"
        fallbackLabel="深夜滋滋烤串摊"
        onLoad={onHeroReady}
      />

      {/* 顶部深靛渐变：保证白色导航栏与胶囊在夜空屋檐上高对比可读 */}
      <View className="bbq-hero-top-vignette absolute inset-x-0 top-0 h-24" />

      {/* 底部渐隐：摊面下方自然融入深夜靛蓝底色 */}
      <View className="bbq-hero-bottom-fade absolute inset-x-0 bottom-0 h-24" />

      {/* 精准叠加在空白旧木招牌上的店名（对应 3:4 主图 y=20%~32% 木匾区域） */}
      <View className="bbq-signboard-anchor absolute z-10 flex flex-col items-center">
        <Text className="bbq-font-brand bbq-signboard-text block whitespace-nowrap text-xl font-bold leading-7 tracking-widest">
          深夜滋滋烤串摊
        </Text>
      </View>

      {/* 炭炉上升微烟氛围 */}
      <View className="absolute bottom-9 left-1/2 z-10 flex -translate-x-1/2 gap-5">
        <View className="bbq-anim-smoke-1 h-5 w-5 rounded-full bg-[#FFEAD2]/24 blur-sm" />
        <View className="bbq-anim-smoke-2 h-7 w-7 rounded-full bg-[#FFEAD2]/18 blur-sm" />
        <View className="bbq-anim-smoke-3 h-4 w-4 rounded-full bg-[#FFEAD2]/24 blur-sm" />
      </View>

      {/* 主图底部贴边：段位印章 + 金币余额 */}
      <View className="absolute inset-x-0 bottom-2 z-10 flex items-end justify-between px-4">
        <View className="flex items-center gap-2">
          <View className="bg-[#D7262E] px-2 py-0.5">
            <Text className="bbq-font-brand block text-xs font-semibold leading-4 text-[#FFF4E2]">
              {rankInfo.current.name}
            </Text>
          </View>
          <Text className="block text-xs leading-4 text-[#FFEAD2]/90">
            {rankInfo.current.tagline}
          </Text>
        </View>

        <View className="flex items-center gap-1">
          <View className="h-4 w-4 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="bbq-font-num bbq-ember-num block text-base font-bold leading-5">
            {save.coins}
          </Text>
          <Text className="block text-xs leading-4 text-[#FFE2C4]/70">金</Text>
        </View>
      </View>
    </View>
  )
}

interface HomeViewProps {
  save: StallSave
  entry: EntryParams
  onStartShift: () => void
  onOpenHub: (tab: HubTab) => void
}

export function HomeView({
  save,
  entry,
  onStartShift,
  onOpenHub,
}: HomeViewProps) {
  const rankInfo = getStallRank(save.totalRevenue)
  const slotCount = getSlotCount(save.upgrades.stove)
  const totalUpgradeLevel =
    save.upgrades.lantern + save.upgrades.stove + save.upgrades.sauce

  const canAffordAnyUpgrade = UPGRADES.some((u) => {
    const nextPrice = getNextUpgradePrice(u, save.upgrades[u.id])
    return nextPrice !== null && save.coins >= nextPrice
  })

  const showCardCarry = entry.from === 'card' && entry.score !== null
  const carryTitleDef = entry.title ? TITLE_MAP[entry.title] : null
  const gizzardUnlocked = save.codex.ingredients.includes('gizzard')

  return (
    <View className="relative z-10 flex flex-1 flex-col px-4 pb-5 pt-2">
      {/* 卡面战绩承接横幅（仅 from=card 且带合法 score 时显示） */}
      {showCardCarry ? (
        <View className="mb-2.5 flex items-center justify-between border-l-2 border-[#FF8A2A] bg-[#241310]/85 px-3 py-2">
          <View className="min-w-0 flex-1 pr-2">
            <View className="flex items-center gap-1.5">
              <Sparkles size={13} color="#FFC46B" strokeWidth={2.2} />
              <Text className="bbq-font-brand block text-xs font-semibold leading-4 text-[#FFC46B]">
                卡面战绩承接 · {carryTitleDef ? carryTitleDef.name : '火候试炼'}
              </Text>
            </View>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFF4E2]/80">
              把这手艺带到摊上 · 招牌焦香掌中宝已解锁上架
            </Text>
          </View>
          <View className="shrink-0 text-right">
            <Text className="bbq-font-num bbq-ember-num block text-xl font-bold leading-6">
              {entry.score}
            </Text>
            <Text className="block text-xs leading-3 text-[#FFE2C4]/65">火候分</Text>
          </View>
        </View>
      ) : null}

      {/* 摊位核心战绩一行排开 */}
      <View className="grid grid-cols-3 border-y border-[#FFAA5A]/20 py-2.5">
        <View className="flex flex-col items-start pr-2">
          <Text className="block text-xs leading-4 text-[#FFE2C4]/65">累计营业额</Text>
          <Text className="bbq-font-num bbq-ember-num mt-0.5 block text-xl font-bold leading-6">
            {save.totalRevenue}
          </Text>
          <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/45">
            {rankInfo.next
              ? `距${rankInfo.next.name} ${rankInfo.next.minRevenue - save.totalRevenue}`
              : '已达最高段位'}
          </Text>
        </View>

        <View className="flex flex-col items-center border-x border-[#FFAA5A]/15 px-2">
          <Text className="block text-xs leading-4 text-[#FFE2C4]/65">历史最佳</Text>
          <Text className="bbq-font-num mt-0.5 block text-xl font-bold leading-6 text-[#FFF4E2]">
            {save.bestRevenue}
          </Text>
          <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/45">单局金币</Text>
        </View>

        <View className="flex flex-col items-end pl-2">
          <Text className="block text-xs leading-4 text-[#FFE2C4]/65">已获称号</Text>
          <Text className="bbq-font-num mt-0.5 block text-xl font-bold leading-6 text-[#FFF4E2]">
            {save.titles.length}/6
          </Text>
          <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/45">
            {save.cardBest > 0 ? `卡面最高 ${save.cardBest}` : '待解锁传说'}
          </Text>
        </View>
      </View>

      {/* 主操作：开摊营业 */}
      <View className="mt-3.5">
        <Button
          className="bbq-cta-primary bbq-font-brand flex h-12 w-full items-center justify-center gap-2 rounded-xl border-0 py-0 text-lg font-bold tracking-wider"
          onClick={onStartShift}
        >
          <Flame size={20} color="#2A1206" strokeWidth={2.4} />
          <Text className="bbq-font-brand block text-lg font-bold leading-6 text-[#2A1206]">
            开摊营业
          </Text>
        </Button>
        <View className="mt-1.5 flex items-center justify-between px-0.5">
          <Text className="block text-xs leading-4 text-[#FFE2C4]/70">
            {slotCount} 烤位炭炉 · 5 波深夜食客 · 连击爆燃翻倍
          </Text>
          {gizzardUnlocked ? (
            <Text className="block text-xs font-medium leading-4 text-[#FFC46B]">
              掌中宝已上架
            </Text>
          ) : null}
        </View>
      </View>

      {/* 四个成长 Hub 入口：横排，位图道具图标 + 文案 + 进度 */}
      <View className="mt-3.5 border-t border-[#FFAA5A]/15 pt-3">
        <View className="grid grid-cols-4 gap-2">
          <View
            className="relative flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('upgrades')}
          >
            {canAffordAnyUpgrade ? (
              <View className="absolute right-2 top-1 h-2 w-2 rounded-full bg-[#FF7A1A]" />
            ) : null}
            <View className="h-12 w-12 shrink-0">
              <SafeImage
                assetId="icon-stove"
                mode="aspectFit"
                className="h-full w-full"
                fallbackLabel="炉"
              />
            </View>
            <Text className="bbq-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E2]">
              摊位升级
            </Text>
            <Text className="bbq-font-num mt-0.5 block text-xs leading-4 text-[#FFC46B]/85">
              Lv.{totalUpgradeLevel}/9
            </Text>
          </View>

          <View
            className="flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('ingredients')}
          >
            <View className="h-12 w-12 shrink-0">
              <SafeImage
                assetId="icon-cumin"
                mode="aspectFit"
                className="h-full w-full"
                fallbackLabel="串"
              />
            </View>
            <Text className="bbq-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E2]">
              食材图鉴
            </Text>
            <Text className="bbq-font-num mt-0.5 block text-xs leading-4 text-[#FFE2C4]/70">
              {save.codex.ingredients.length}/{INGREDIENTS.length}
            </Text>
          </View>

          <View
            className="flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('customers')}
          >
            <View className="h-12 w-12 shrink-0">
              <SafeImage
                assetId="icon-lantern"
                mode="aspectFit"
                className="h-full w-full"
                fallbackLabel="客"
              />
            </View>
            <Text className="bbq-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E2]">
              食客图鉴
            </Text>
            <Text className="bbq-font-num mt-0.5 block text-xs leading-4 text-[#FFE2C4]/70">
              {save.codex.customers.length}/5
            </Text>
          </View>

          <View
            className="flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('titles')}
          >
            <View className="h-12 w-12 shrink-0">
              <SafeImage
                assetId="icon-plate"
                mode="aspectFit"
                className="h-full w-full"
                fallbackLabel="誉"
              />
            </View>
            <Text className="bbq-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E2]">
              称号墙
            </Text>
            <Text className="bbq-font-num mt-0.5 block text-xs leading-4 text-[#FFE2C4]/70">
              {save.titles.length}/6
            </Text>
          </View>
        </View>
      </View>

      {/* 今晚掌勺秘诀：自然承接首屏底部余高 */}
      <View className="mt-3.5 border-t border-[#FFAA5A]/15 pt-3">
        <View className="flex items-center justify-between">
          <Text className="block text-xs font-medium leading-4 text-[#FFC46B]">
            深夜掌勺秘诀
          </Text>
          <Text className="block text-xs leading-4 text-[#FFE2C4]/50">
            翻面控双面 · 黄金区 70–89
          </Text>
        </View>
        <Text className="mt-1 block text-xs leading-5 text-[#FFE2C4]/75">
          不同食客各有口味讲究——重孜然、双面焦香、微辣爆汁、鲜嫩多汁与无辣黄金。连续 5 次完美出餐即触发 Fever 爆燃时刻，全场金币翻倍。
        </Text>
      </View>
    </View>
  )
}
