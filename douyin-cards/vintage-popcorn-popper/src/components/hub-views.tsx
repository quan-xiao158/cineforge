import { ScrollView, Text, View } from '@tarojs/components'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Check, ChevronLeft, Lock } from '@open-dy/lucide-taro'
import { SafeImage } from '@/components/safe-image'
import type { HubTab } from '@/components/home-view'
import {
  NEIGHBORS,
  SNACKS,
  TITLES,
  UPGRADES,
  getNextUpgradePrice,
  type UpgradeId,
} from '@/data/game-config'
import type { ShopSave } from '@/lib/storage'

interface HubViewsProps {
  activeTab: HubTab
  save: ShopSave
  onSelectTab: (tab: HubTab) => void
  onUpgrade: (id: UpgradeId) => void
  onBack: () => void
}

const HUB_TABS: Array<{ id: HubTab; label: string }> = [
  { id: 'upgrades', label: '装备升级' },
  { id: 'snacks', label: '口味图鉴' },
  { id: 'neighbors', label: '街坊图鉴' },
  { id: 'titles', label: '称号墙' },
]

export function HubViews({
  activeTab,
  save,
  onSelectTab,
  onUpgrade,
  onBack,
}: HubViewsProps) {
  return (
    <View className="flex w-full flex-1 flex-col">
      {/* 顶部返回与铝币余额 */}
      <View className="flex items-center justify-between px-4 py-2.5">
        <View
          className="flex items-center gap-1 py-1 pr-3 active:opacity-75"
          onClick={onBack}
        >
          <ChevronLeft size={18} color="#FFE08E" strokeWidth={2.4} />
          <Text className="pop-font-brand block text-sm font-medium leading-5 text-[#FFE08E]">
            回小卖部
          </Text>
        </View>

        <View className="flex items-center gap-1.5">
          <View className="h-4 w-4 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="pop-font-num pop-brass-num block text-base font-bold leading-5">
            {save.coins}
          </Text>
          <Text className="block text-xs leading-4 text-[#FFE8C6]/65">铝币</Text>
        </View>
      </View>

      {/* 顶部标签导航（Top Tabs，严禁底部导航） */}
      <View className="grid grid-cols-4 border-y border-[#FFC65C]/20 px-4">
        {HUB_TABS.map((tab) => {
          const isActive = tab.id === activeTab
          return (
            <View
              key={tab.id}
              className={`relative flex items-center justify-center py-2.5 ${
                isActive ? 'border-b-2 border-[#FFC65C]' : ''
              }`}
              onClick={() => onSelectTab(tab.id)}
            >
              <Text
                className={`pop-font-brand block text-sm leading-5 ${
                  isActive ? 'font-bold text-[#FFE08E]' : 'font-normal text-[#FFE8C6]/65'
                }`}
              >
                {tab.label}
              </Text>
            </View>
          )
        })}
      </View>

      <ScrollView scrollY className="flex-1 px-4 pb-8 pt-2">
        {activeTab === 'upgrades' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE8C6]/70">
              用放学营收的铝币升级三件童年神器：大喇叭减衰减加赏、精钢炉防爆稳均匀、百宝罐黄金加赏。
            </Text>

            {UPGRADES.map((u) => {
              const level = save.upgrades[u.id]
              const nextPrice = getNextUpgradePrice(u, level)
              const isMax = nextPrice === null
              const canAfford = nextPrice !== null && save.coins >= nextPrice

              return (
                <View
                  key={u.id}
                  className="flex items-center gap-3 border-b border-[#FFC65C]/15 py-4"
                >
                  <View className="h-14 w-14 shrink-0">
                    <SafeImage
                      assetId={u.iconAsset}
                      mode="aspectFit"
                      className="h-full w-full"
                      fallbackLabel={u.name.slice(0, 2)}
                    />
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex items-center gap-2">
                      <Text className="pop-font-brand block text-base font-bold leading-5 text-[#FFF4E0]">
                        {u.name}
                      </Text>
                      <Text className="pop-font-num block text-xs font-bold leading-4 text-[#FFC65C]">
                        Lv.{level}/3
                      </Text>
                    </View>
                    <Text className="mt-1 block text-xs leading-4 text-[#FFE8C6]/82">
                      {u.levelDetails[level]}
                    </Text>
                    <View className="mt-2 flex items-center gap-1.5">
                      {[1, 2, 3].map((step) => (
                        <View
                          key={step}
                          className={`h-1.5 w-7 rounded-full ${
                            level >= step ? 'bg-[#FFC65C]' : 'bg-[#FFF4E0]/15'
                          }`}
                        />
                      ))}
                      <Text className="ml-1 block text-xs leading-4 text-[#FFE8C6]/50">
                        {u.effectSummary}
                      </Text>
                    </View>
                  </View>

                  <View className="shrink-0">
                    {isMax ? (
                      <View className="flex h-9 items-center justify-center gap-1 rounded-lg border border-[#79D482]/40 bg-[#79D482]/15 px-3">
                        <Check size={14} color="#79D482" strokeWidth={2.5} />
                        <Text className="block text-xs font-semibold leading-4 text-[#79D482]">
                          已满级
                        </Text>
                      </View>
                    ) : (
                      <Button
                        className={`flex h-9 items-center justify-center rounded-lg px-3 py-0 text-xs font-bold ${
                          canAfford
                            ? 'pop-cta-brass border-0 text-[#241208]'
                            : 'pop-iron-btn opacity-55 text-[#FFE8C6]/75'
                        }`}
                        onClick={() => onUpgrade(u.id)}
                      >
                        <Text
                          className={`pop-font-num block text-xs font-bold leading-4 ${
                            canAfford ? 'text-[#241208]' : 'text-[#FFE8C6]/75'
                          }`}
                        >
                          升级 · {nextPrice}
                        </Text>
                      </Button>
                    )}
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}

        {activeTab === 'snacks' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE8C6]/70">
              共 {SNACKS.length} 款老式爆米花风味，其中两款联动限定需从兴趣卡挑战进入解锁。
            </Text>

            {SNACKS.map((sn) => {
              const unlocked = save.codex.snacks.includes(sn.id)
              return (
                <View
                  key={sn.id}
                  className="flex items-center gap-3 border-b border-[#FFC65C]/15 py-3.5"
                >
                  <View className="h-14 w-14 shrink-0">
                    <SafeImage
                      assetId={sn.asset}
                      mode="aspectFit"
                      className={`h-full w-full ${unlocked ? '' : 'opacity-35'}`}
                      fallbackLabel={sn.shortName}
                    />
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex items-center justify-between gap-2">
                      <View className="flex items-center gap-1.5">
                        <Text className="pop-font-brand block text-base font-bold leading-5 text-[#FFF4E0]">
                          {sn.name}
                        </Text>
                        {sn.cardUnlock ? (
                          <View className="bg-[#D93022] px-1.5 py-0.5">
                            <Text className="block text-xs leading-3 text-[#FFF4E0]">
                              卡面限定
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text className="pop-font-num shrink-0 block text-sm font-bold leading-5 text-[#FFC65C]">
                        {sn.price} 币
                      </Text>
                    </View>
                    <Text className="mt-0.5 block text-xs leading-4 text-[#FF9F5A]">
                      {sn.station}
                    </Text>
                    <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/70">
                      {unlocked
                        ? sn.lore
                        : sn.cardUnlock
                          ? '从兴趣卡挑战跳转进入小卖部即可解锁上架'
                          : '放学开张制作一次即可收录'}
                    </Text>
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}

        {activeTab === 'neighbors' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE8C6]/70">
              红砖巷子里的 5 位老熟人，开张招待后收录他们的放学故事。
            </Text>

            {NEIGHBORS.map((nb) => {
              const met = save.codex.neighbors.includes(nb.id)
              return (
                <View
                  key={nb.id}
                  className="flex items-start gap-3 border-b border-[#FFC65C]/15 py-4"
                >
                  <View className="h-16 w-16 shrink-0">
                    <SafeImage
                      assetId={nb.happyAsset}
                      mode="aspectFit"
                      className={`h-full w-full ${met ? '' : 'opacity-40'}`}
                      fallbackLabel={nb.name}
                    />
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex items-center justify-between">
                      <View className="flex items-center gap-2">
                        <Text className="pop-font-brand block text-base font-bold leading-5 text-[#FFF4E0]">
                          {nb.name}
                        </Text>
                        <Text className="block text-xs leading-4 text-[#FFE8C6]/65">
                          {nb.role}
                        </Text>
                      </View>
                      <Text className="pop-font-num block text-xs font-semibold leading-4 text-[#FFC65C]">
                        小费 +{Math.round(nb.tipBonus * 100)}%
                      </Text>
                    </View>
                    <Text className="mt-1 block text-xs leading-4 text-[#FFE8C6]/75">
                      {met ? nb.bio : '拉铃开张接待过这位街坊后解锁'}
                    </Text>
                    {met ? (
                      <Text className="mt-1 block text-xs leading-4 text-[#79D482]">
                        夸赞：「{nb.praiseQuotes[0]}」
                      </Text>
                    ) : null}
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}

        {activeTab === 'titles' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE8C6]/70">
              兴趣卡与小卖部爆米花转炉所获 6 大称号都会铭刻在此（已点亮 {save.titles.length}/6）。
            </Text>

            {TITLES.map((t) => {
              const earned = save.titles.includes(t.id)
              const titleBasket =
                t.id === 'explode'
                  ? 'basket-burnt'
                  : t.id === 'uneven'
                    ? 'basket-halfburnt'
                    : t.id === 'early'
                      ? 'basket-raw'
                      : t.id === 'god'
                        ? 'basket-corn'
                        : t.id === 'master'
                          ? 'basket-rice'
                          : 'basket-ricecake'
              return (
                <View
                  key={t.id}
                  className="flex items-center justify-between gap-3 border-b border-[#FFC65C]/15 py-4"
                >
                  <View className="h-11 w-11 shrink-0">
                    <SafeImage
                      assetId={titleBasket}
                      mode="aspectFit"
                      className={`h-full w-full ${earned ? '' : 'opacity-30'}`}
                      fallbackLabel={t.name.slice(0, 2)}
                    />
                  </View>

                  <View className="min-w-0 flex-1 pr-2">
                    <View className="flex items-center gap-2">
                      <Text
                        className={`pop-font-brand block text-lg font-bold leading-6 ${
                          earned ? 'pop-title-glow' : 'text-[#FFE8C6]/38'
                        }`}
                      >
                        {t.name}
                      </Text>
                      {earned ? (
                        <View className="bg-[#FFC65C]/25 px-1.5 py-0.5">
                          <Text className="block text-xs font-medium leading-3 text-[#FFE08E]">
                            已点亮
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/75">
                      {t.subtitle}
                    </Text>
                    <Text className="mt-0.5 block text-xs leading-4 text-[#FFE8C6]/45">
                      解锁条件：{t.condition}
                    </Text>
                  </View>

                  <View className="flex h-8 w-8 shrink-0 items-center justify-center">
                    {earned ? (
                      <Check size={18} color="#FFE08E" strokeWidth={2.6} />
                    ) : (
                      <Lock size={16} color="rgba(255,232,198,0.35)" strokeWidth={2} />
                    )}
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  )
}
