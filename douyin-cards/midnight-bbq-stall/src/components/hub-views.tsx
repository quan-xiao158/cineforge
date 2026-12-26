import { ScrollView, Text, View } from '@tarojs/components'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Check, ChevronLeft, Lock } from '@open-dy/lucide-taro'
import { SafeImage } from '@/components/safe-image'
import type { HubTab } from '@/components/home-view'
import {
  CUSTOMERS,
  INGREDIENTS,
  TITLES,
  UPGRADES,
  getNextUpgradePrice,
  type UpgradeId,
} from '@/data/game-config'
import type { StallSave } from '@/lib/storage'

interface HubViewsProps {
  activeTab: HubTab
  save: StallSave
  onSelectTab: (tab: HubTab) => void
  onUpgrade: (id: UpgradeId) => void
  onBack: () => void
}

const HUB_TABS: Array<{ id: HubTab; label: string }> = [
  { id: 'upgrades', label: '摊位升级' },
  { id: 'ingredients', label: '食材图鉴' },
  { id: 'customers', label: '食客图鉴' },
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
    <View className="flex flex-1 w-full flex-col">

      {/* 顶部返回与金币栏 */}
      <View className="flex items-center justify-between px-4 py-2.5">
        <View
          className="flex items-center gap-1 py-1 pr-3 active:opacity-75"
          onClick={onBack}
        >
          <ChevronLeft size={18} color="#FFC46B" strokeWidth={2.4} />
          <Text className="bbq-font-brand block text-sm font-medium leading-5 text-[#FFC46B]">
            返回摊位
          </Text>
        </View>

        <View className="flex items-center gap-1.5">
          <View className="h-4 w-4 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="bbq-font-num bbq-ember-num block text-base font-bold leading-5">
            {save.coins}
          </Text>
          <Text className="block text-xs leading-4 text-[#FFE2C4]/65">金币</Text>
        </View>
      </View>

      {/* 顶部标签导航（Top Tabs，严禁底部导航） */}
      <View className="grid grid-cols-4 border-y border-[#FFAA5A]/20 px-4">
        {HUB_TABS.map((tab) => {
          const isActive = tab.id === activeTab
          return (
            <View
              key={tab.id}
              className={`relative flex items-center justify-center py-2.5 ${
                isActive ? 'border-b-2 border-[#FF8A2A]' : ''
              }`}
              onClick={() => onSelectTab(tab.id)}
            >
              <Text
                className={`bbq-font-brand block text-sm leading-5 ${
                  isActive ? 'font-bold text-[#FFC46B]' : 'font-normal text-[#FFE2C4]/65'
                }`}
              >
                {tab.label}
              </Text>
            </View>
          )
        })}
      </View>

      {/* 内容区：直接落在深靛夜色底板上，分隔线分层 */}
      <ScrollView scrollY className="flex-1 px-4 pb-8 pt-2">
        {activeTab === 'upgrades' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE2C4]/70">
              用营业额金币升级夜市装备，提升食客耐心、扩充炭炉烤位并翻倍完美出餐收益。
            </Text>

            {UPGRADES.map((u) => {
              const level = save.upgrades[u.id]
              const nextPrice = getNextUpgradePrice(u, level)
              const isMax = nextPrice === null
              const canAfford = nextPrice !== null && save.coins >= nextPrice

              return (
                <View
                  key={u.id}
                  className="flex items-center gap-3 border-b border-[#FFAA5A]/15 py-4"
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
                      <Text className="bbq-font-brand block text-base font-bold leading-5 text-[#FFF4E2]">
                        {u.name}
                      </Text>
                      <Text className="bbq-font-num block text-xs font-bold leading-4 text-[#FFC46B]">
                        Lv.{level}/3
                      </Text>
                    </View>

                    <Text className="mt-1 block text-xs leading-4 text-[#FFE2C4]/80">
                      {u.levelDetails[level]}
                    </Text>

                    {/* 等级进度格 */}
                    <View className="mt-2 flex items-center gap-1.5">
                      {[1, 2, 3].map((step) => (
                        <View
                          key={step}
                          className={`h-1.5 w-7 rounded-full ${
                            level >= step ? 'bg-[#FF8A2A]' : 'bg-[#FFF4E2]/15'
                          }`}
                        />
                      ))}
                      <Text className="ml-1 block text-xs leading-4 text-[#FFE2C4]/50">
                        {u.effectSummary}
                      </Text>
                    </View>
                  </View>

                  <View className="shrink-0">
                    {isMax ? (
                      <View className="flex h-9 items-center justify-center gap-1 border border-[#7BD88F]/40 bg-[#7BD88F]/15 px-3 rounded-lg">
                        <Check size={14} color="#7BD88F" strokeWidth={2.5} />
                        <Text className="block text-xs font-semibold leading-4 text-[#7BD88F]">
                          已满级
                        </Text>
                      </View>
                    ) : (
                      <Button
                        className={`flex h-9 items-center justify-center rounded-lg px-3 py-0 text-xs font-bold ${
                          canAfford
                            ? 'bbq-cta-primary border-0 text-[#2A1206]'
                            : 'bbq-wood-btn opacity-55 text-[#FFE2C4]/75'
                        }`}
                        onClick={() => onUpgrade(u.id)}
                      >
                        <Text
                          className={`bbq-font-num block text-xs font-bold leading-4 ${
                            canAfford ? 'text-[#2A1206]' : 'text-[#FFE2C4]/75'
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

        {activeTab === 'ingredients' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE2C4]/70">
              共 7 种深夜招牌串品，熟速与售价各异；营业中上炉烤制即可收录图鉴。
            </Text>

            {INGREDIENTS.map((ing) => {
              const unlocked = save.codex.ingredients.includes(ing.id)
              const speedTag =
                ing.speed >= 18 ? '极快熟' : ing.speed >= 13 ? '中速熟' : '慢火熟'

              return (
                <View
                  key={ing.id}
                  className="flex items-center gap-3 border-b border-[#FFAA5A]/15 py-3.5"
                >
                  <View className="relative h-16 w-12 shrink-0">
                    <SafeImage
                      assetId={ing.goldenAsset}
                      mode="aspectFit"
                      className={`h-full w-full ${unlocked ? '' : 'opacity-35'}`}
                      fallbackLabel={ing.shortName}
                    />
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex items-center justify-between">
                      <View className="flex items-center gap-2">
                        <Text className="bbq-font-brand block text-base font-bold leading-5 text-[#FFF4E2]">
                          {ing.name}
                        </Text>
                        {ing.cardExclusive ? (
                          <View className="bg-[#D7262E] px-1.5 py-0.5">
                            <Text className="block text-xs leading-3 text-[#FFF4E2]">
                              卡面招牌
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text className="bbq-font-num block text-sm font-bold leading-5 text-[#FFC46B]">
                        {ing.price} 金币/串
                      </Text>
                    </View>

                    <View className="mt-1 flex items-center gap-2">
                      <Text className="block text-xs leading-4 text-[#FF8A2A]">
                        {speedTag}（{ing.speed}/s）
                      </Text>
                      <Text className="block text-xs leading-4 text-[#FFE2C4]/65">
                        · {ing.preferLabel}
                      </Text>
                    </View>

                    <Text className="mt-1 block text-xs leading-4 text-[#FFE2C4]/70">
                      {unlocked
                        ? ing.lore
                        : ing.cardExclusive
                          ? '从兴趣卡挑战跳转进入落地页即可解锁上架'
                          : '开摊后将此食材放上炭炉即可点亮图鉴'}
                    </Text>
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}

        {activeTab === 'customers' ? (
          <View className="flex flex-col">
            <Text className="block py-2 text-xs leading-5 text-[#FFE2C4]/70">
              5 位深夜老熟客，掌握每人的独门火候与调料讲究，稳拿高额小费。
            </Text>

            {CUSTOMERS.map((c) => {
              const met = save.codex.customers.includes(c.id)
              return (
                <View
                  key={c.id}
                  className="flex items-start gap-3 border-b border-[#FFAA5A]/15 py-4"
                >
                  <View className="h-16 w-16 shrink-0">
                    <SafeImage
                      assetId={c.happyAsset}
                      mode="aspectFit"
                      className={`h-full w-full ${met ? '' : 'opacity-40'}`}
                      fallbackLabel={c.name}
                    />
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex items-center justify-between">
                      <View className="flex items-center gap-2">
                        <Text className="bbq-font-brand block text-base font-bold leading-5 text-[#FFF4E2]">
                          {c.name}
                        </Text>
                        <Text className="block text-xs leading-4 text-[#FFE2C4]/65">
                          {c.role}
                        </Text>
                      </View>
                      <Text className="bbq-font-num block text-xs font-semibold leading-4 text-[#FFC46B]">
                        耐心 {c.patience}s
                      </Text>
                    </View>

                    <View className="mt-1 flex items-center gap-2">
                      <Text className="block text-xs font-semibold leading-4 text-[#FF8A2A]">
                        偏好：{c.preferTitle}
                      </Text>
                      <Text className="block text-xs leading-4 text-[#FFE2C4]/75">
                        {c.preferRule}
                      </Text>
                    </View>

                    <Text className="mt-1 block text-xs leading-4 text-[#FFE2C4]/65">
                      {met ? c.bio : '开摊接待过这位食客后解锁他的深夜故事'}
                    </Text>

                    {met ? (
                      <Text className="mt-1 block text-xs leading-4 text-[#7BD88F]">
                        夸赞：「{c.praiseQuotes[0]}」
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
            <Text className="block py-2 text-xs leading-5 text-[#FFE2C4]/70">
              卡面挑战与大排档单局结算所获称号均会铭刻于此（已收集 {save.titles.length}/6）。
            </Text>

            {TITLES.map((t) => {
              const earned = save.titles.includes(t.id)
              return (
                <View
                  key={t.id}
                  className="flex items-center justify-between border-b border-[#FFAA5A]/15 py-4"
                >
                  <View className="min-w-0 flex-1 pr-3">
                    <View className="flex items-center gap-2">
                      <Text
                        className={`bbq-font-brand block text-lg font-bold leading-6 ${
                          earned ? 'bbq-title-glow' : 'text-[#FFE2C4]/40'
                        }`}
                      >
                        {t.name}
                      </Text>
                      {earned ? (
                        <View className="bg-[#FF8A2A]/25 px-1.5 py-0.5">
                          <Text className="block text-xs font-medium leading-3 text-[#FFC46B]">
                            已点亮
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/75">
                      {t.subtitle}
                    </Text>
                    <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/45">
                      解锁条件：{t.condition}
                    </Text>
                  </View>

                  <View className="flex h-8 w-8 shrink-0 items-center justify-center">
                    {earned ? (
                      <Check size={18} color="#FFC46B" strokeWidth={2.6} />
                    ) : (
                      <Lock size={16} color="rgba(255,226,196,0.35)" strokeWidth={2} />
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
