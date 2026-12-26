import { Image, Text, View } from '@tarojs/components'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Bell, Sparkles } from '@open-dy/lucide-taro'
import { ASSETS } from '@/assets/manifest'
import { SafeImage } from '@/components/safe-image'
import {
  NEIGHBORS,
  SNACKS,
  TITLE_MAP,
  UPGRADES,
  getNextUpgradePrice,
  getOwnerRank,
} from '@/data/game-config'
import type { EntryParams, ShopSave } from '@/lib/storage'

export type HubTab = 'upgrades' | 'snacks' | 'neighbors' | 'titles'

interface HomeHeroBackdropProps {
  save: ShopSave
  onHeroReady: () => void
}

export function HomeHeroBackdrop({ save, onHeroReady }: HomeHeroBackdropProps) {
  const rankInfo = getOwnerRank(save.totalRevenue)

  return (
    <View className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <SafeImage
        assetId="shop-front"
        mode="aspectFill"
        className="absolute left-0 top-0 h-[31rem] w-full"
        fallbackLabel="红星放学小卖部"
        onLoad={onHeroReady}
      />

      <View className="pop-hero-top-vignette absolute inset-x-0 top-0 h-24" />
      <View className="pop-hero-bottom-fade absolute inset-x-0 bottom-0 h-24" />

      {/* 空白木匾代码叠字：红星放学小卖部 */}
      <View className="pop-signboard-anchor absolute z-10 flex flex-col items-center">
        <Text className="pop-font-brand pop-signboard-text block whitespace-nowrap text-xl font-bold leading-7">
          红星放学小卖部
        </Text>
      </View>

      {/* 主图底部贴边：老板段位印章 + 金币 */}
      <View className="absolute inset-x-0 bottom-2 z-10 flex items-end justify-between px-4">
        <View className="flex items-center gap-2">
          <View className="bg-[#D93022] px-2 py-0.5">
            <Text className="pop-font-brand block text-xs font-bold leading-4 text-[#FFF4E0]">
              {rankInfo.current.name}
            </Text>
          </View>
          <Text className="block text-xs leading-4 text-[#FFEED2]/90">
            {rankInfo.current.tagline}
          </Text>
        </View>

        <View className="flex items-center gap-1">
          <View className="h-4 w-4 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="pop-font-num pop-brass-num block text-base font-bold leading-5">
            {save.coins}
          </Text>
          <Text className="block text-xs leading-4 text-[#FFE8C6]/75">币</Text>
        </View>
      </View>
    </View>
  )
}

interface HomeViewProps {
  save: ShopSave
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
  const rankInfo = getOwnerRank(save.totalRevenue)
  const totalUpgradeLevel =
    save.upgrades.megaphone + save.upgrades.steel_popper + save.upgrades.candy_tin
  const canAffordUpgrade = UPGRADES.some((u) => {
    const p = getNextUpgradePrice(u, save.upgrades[u.id])
    return p !== null && save.coins >= p
  })

  const showCardBanner = entry.from === 'card' || save.cardUnlocked
  const carryTitleDef = entry.title ? TITLE_MAP[entry.title] : null

  return (
    <View className="relative z-10 flex flex-1 flex-col px-4 pb-5 pt-2">
      {/* 隐式预加载 16 帧 3D 转炉精灵表，确保点开即出首帧 */}
      {ASSETS['popper-spin-sheet'] ? (
        <Image
          src={ASSETS['popper-spin-sheet']}
          className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
        />
      ) : null}
      {/* from=card 成就承接横幅：解锁奶油蜂蜜黄金玉米花 & 焦糖膨化年糕片 */}
      {showCardBanner ? (
        <View className="mb-2.5 flex items-center justify-between border-l-2 border-[#FFC65C] bg-[#2D1D13]/90 px-3 py-2">
          <View className="min-w-0 flex-1 pr-2">
            <View className="flex items-center gap-1.5">
              <Sparkles size={13} color="#FFE08E" strokeWidth={2.2} />
              <Text className="pop-font-brand block text-xs font-bold leading-4 text-[#FFE08E]">
                {carryTitleDef
                  ? `卡面战绩 · ${carryTitleDef.name}`
                  : '卡面联动成就已解锁'}
              </Text>
            </View>
            <Text className="mt-0.5 block text-xs leading-4 text-[#FFF4E0]/85">
              已解锁「奶油蜂蜜黄金玉米花 & 焦糖膨化年糕片」
            </Text>
          </View>
          {entry.pressure !== null ? (
            <View className="shrink-0 text-right">
              <Text className="pop-font-num pop-brass-num block text-lg font-bold leading-5">
                {entry.pressure.toFixed(1)}
              </Text>
              <Text className="block text-xs leading-3 text-[#FFE8C6]/65">
                {entry.score !== null ? `${entry.score}分` : '气压值'}
              </Text>
            </View>
          ) : save.cardBestPressure > 0 ? (
            <View className="shrink-0 text-right">
              <Text className="pop-font-num pop-brass-num block text-lg font-bold leading-5">
                {save.cardBestPressure.toFixed(1)}
              </Text>
              <Text className="block text-xs leading-3 text-[#FFE8C6]/65">最佳气压</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 核心数据栏 */}
      <View className="grid grid-cols-3 border-y border-[#FFC65C]/22 py-2.5">
        <View className="flex flex-col items-start pr-2">
          <Text className="block text-xs leading-4 text-[#FFE8C6]/65">累计营收</Text>
          <Text className="pop-font-num pop-brass-num mt-0.5 block text-xl font-bold leading-6">
            {save.totalRevenue}
          </Text>
          <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/45">
            {rankInfo.next
              ? `距${rankInfo.next.name} ${rankInfo.next.minRevenue - save.totalRevenue}`
              : '已登顶童年传说'}
          </Text>
        </View>

        <View className="flex flex-col items-center border-x border-[#FFC65C]/15 px-2">
          <Text className="block text-xs leading-4 text-[#FFE8C6]/65">历史最佳</Text>
          <Text className="pop-font-num mt-0.5 block text-xl font-bold leading-6 text-[#FFF4E0]">
            {save.bestRevenue}
          </Text>
          <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/45">单场铝币</Text>
        </View>

        <View className="flex flex-col items-end pl-2">
          <Text className="block text-xs leading-4 text-[#FFE8C6]/65">称号墙</Text>
          <Text className="pop-font-num mt-0.5 block text-xl font-bold leading-6 text-[#FFF4E0]">
            {save.titles.length}/6
          </Text>
          <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/45">
            {save.cardBestScore > 0 ? `卡面 ${save.cardBestScore}分` : '待挑战神区'}
          </Text>
        </View>
      </View>

      {/* 主操作：拉铃开张 */}
      <View className="mt-3.5">
        <Button
          className="pop-cta-red pop-font-brand flex h-12 w-full items-center justify-center gap-2 rounded-xl border-0 py-0 text-lg font-bold tracking-wider"
          onClick={onStartShift}
        >
          <Bell size={20} color="#FFF7E8" strokeWidth={2.4} />
          <Text className="pop-font-brand block text-lg font-bold leading-6 text-[#FFF7E8]">
            拉铃开张
          </Text>
        </Button>
        <View className="mt-1.5 flex items-center justify-between px-0.5">
          <Text className="block text-xs leading-4 text-[#FFE8C6]/70">
            5炉连续开炮 · 添炭控火 + 猛摇防焦 + 10秒自动开盖
          </Text>
          <Text className="block shrink-0 text-xs font-medium leading-4 text-[#FFC65C]">
            连3炉翻倍
          </Text>
        </View>
      </View>

      {/* 四个 Hub 入口：升级 / 口味图鉴 / 街坊图鉴 / 称号墙 */}
      <View className="mt-3.5 border-t border-[#FFC65C]/15 pt-3">
        <View className="grid grid-cols-4 gap-2">
          <View
            className="relative flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('upgrades')}
          >
            {canAffordUpgrade ? (
              <View className="absolute right-2 top-1 h-2 w-2 rounded-full bg-[#F04B38]" />
            ) : null}
            <View className="h-12 w-12 shrink-0">
              <SafeImage assetId="icon-megaphone" mode="aspectFit" className="h-full w-full" fallbackLabel="升" />
            </View>
            <Text className="pop-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E0]">
              装备升级
            </Text>
            <Text className="pop-font-num mt-0.5 block text-xs leading-4 text-[#FFC65C]/85">
              Lv.{totalUpgradeLevel}/9
            </Text>
          </View>

          <View
            className="flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('snacks')}
          >
            <View className="h-12 w-12 shrink-0">
              <SafeImage assetId="basket-corn" mode="aspectFit" className="h-full w-full" fallbackLabel="味" />
            </View>
            <Text className="pop-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E0]">
              口味图鉴
            </Text>
            <Text className="pop-font-num mt-0.5 block text-xs leading-4 text-[#FFE8C6]/70">
              {save.codex.snacks.length}/{SNACKS.length}
            </Text>
          </View>

          <View
            className="flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('neighbors')}
          >
            <View className="h-12 w-12 shrink-0">
              <SafeImage assetId="char-grandpa-happy" mode="aspectFit" className="h-full w-full" fallbackLabel="邻" />
            </View>
            <Text className="pop-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E0]">
              街坊图鉴
            </Text>
            <Text className="pop-font-num mt-0.5 block text-xs leading-4 text-[#FFE8C6]/70">
              {save.codex.neighbors.length}/{NEIGHBORS.length}
            </Text>
          </View>

          <View
            className="flex flex-col items-center py-1 active:opacity-80"
            onClick={() => onOpenHub('titles')}
          >
            <View className="h-12 w-12 shrink-0">
              <SafeImage assetId="icon-mug" mode="aspectFit" className="h-full w-full" fallbackLabel="誉" />
            </View>
            <Text className="pop-font-brand mt-1 block text-sm font-medium leading-5 text-[#FFF4E0]">
              称号墙
            </Text>
            <Text className="pop-font-num mt-0.5 block text-xs leading-4 text-[#FFE8C6]/70">
              {save.titles.length}/6
            </Text>
          </View>
        </View>
      </View>

      {/* 小卖部放学小抄 */}
      <View className="mt-3.5 border-t border-[#FFC65C]/15 pt-3">
        <View className="flex items-center justify-between">
          <Text className="block text-xs font-medium leading-4 text-[#FFC65C]">
            红星小卖部放学攻略
          </Text>
          <Text className="block text-xs leading-4 text-[#FFE8C6]/50">
            三种原料 · 防背板挑战
          </Text>
        </View>
        <Text className="mt-1 block text-xs leading-5 text-[#FFE8C6]/75">
          每场 5 炉连续开炮，与外卡手感 100% 同步：盯紧黄铜气压表添炭控火、猛摇转炉防焦锅，10 秒到点自动开盖。连出 3 炉黄金或神级，下一炉激活「满巷飘香 Fever」赏钱翻倍！
        </Text>
      </View>
    </View>
  )
}
