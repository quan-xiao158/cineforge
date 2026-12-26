import { Image, ScrollView, Text, View } from '@tarojs/components'
import { useState } from 'react'
import { LANDING_ASSETS, type LandingAssetKey } from '@/assets/manifest'
import { HUB_CATALOG, HUB_FACILITIES } from '@/game/constants'
import type { TycoonSave } from '@/lib/storage'

interface HubViewProps {
  save: TycoonSave
  onBack: () => void
}

type HubTab = 'facilities' | 'catalog' | 'achievements'

const CATALOG_SPRITE: Record<string, LandingAssetKey> = {
  fish: 'fish-silver',
  steak: 'prop-food-steak',
  soup: 'prop-food-soup',
  skewer: 'prop-food-skewer',
}

const FACILITY_SPRITE: Record<string, LandingAssetKey> = {
  net_upgrade: 'prop-net-stake',
  hire_worker_1: 'worker-ai',
  hire_worker_2: 'worker-ai',
  z1_belt: 'prop-grinder',
  zone2_gate: 'prop-cauldron',
  z2_feed_belt: 'prop-food-steak',
  z2_serve_belt: 'prop-food-soup',
  zone3_gate: 'prop-bbq-grill',
  z3_feed_belt: 'prop-food-steak',
  z3_serve_belt: 'prop-food-skewer',
}

function isFacilityUnlocked(id: string, save: TycoonSave): boolean {
  const u = save.unlocks
  switch (id) {
    case 'net_upgrade': return u.netUpgraded
    case 'hire_worker_1': return u.worker1
    case 'hire_worker_2': return u.worker2
    case 'z1_belt': return u.z1Belt
    case 'zone2_gate': return u.zone2Gate
    case 'z2_feed_belt': return u.z2FeedBelt
    case 'z2_serve_belt': return u.z2ServeBelt
    case 'zone3_gate': return u.zone3Gate
    case 'z3_feed_belt': return u.z3FeedBelt
    case 'z3_serve_belt': return u.z3ServeBelt
    default: return false
  }
}

export function HubView({ save, onBack }: HubViewProps) {
  const [tab, setTab] = useState<HubTab>('facilities')

  const achievements = [
    { id: 'first_fish', title: '极地首网', desc: '累计捕获 10 条冰川银鱼', done: save.stats.fishCaught >= 10 },
    { id: 'recoil_hero', title: '张力试炼者', desc: '触发过渔网超限弹性回卷', done: save.stats.recoilCount >= 1 || save.honors.includes('初识张力的渔夫') },
    { id: 'net_master', title: '亮黄白长网手', desc: '解锁一区加长渔网升级', done: save.unlocks.netUpgraded },
    { id: 'z2_owner', title: '篝火鱼汤掌柜', desc: '打开双开木门解锁二区鱼汤大锅', done: save.unlocks.zone2Gate },
    { id: 'z3_owner', title: '石板烧烤大亨', desc: '解锁三区极地石板烧烤营', done: save.unlocks.zone3Gate },
    { id: 'full_auto', title: '三区全自动化大亨', desc: '解锁全部三区设施与自动传送带', done: save.automationCompleted },
  ]

  return (
    <View className="flex flex-1 min-h-0 w-full flex-col overflow-hidden">
      {/* 顶部返回 + 标题 */}
      <View className="flex shrink-0 items-center justify-between px-4 pb-2 pt-2">
        <View
          className="polar-card-glass flex items-center justify-center rounded-full px-4"
          style={{ minWidth: '64px', minHeight: '44px' }}
          onClick={onBack}
        >
          <Text className="text-sm font-semibold text-[#F4FAFF]">返回</Text>
        </View>
        <Text className="text-base font-extrabold text-[#F4FAFF]">极地基地档案</Text>
        <View className="polar-card-glass rounded-full px-3 py-1.5">
          <Text className="polar-font-num text-xs font-bold text-[#2EE58B]">{save.cash} 钞</Text>
        </View>
      </View>

      {/* 顶部标签导航（Top Tabs，非底部导航） */}
      <View className="flex shrink-0 flex-row gap-2 px-4 py-2">
        {(
          [
            { key: 'facilities', label: '基地设施' },
            { key: 'catalog', label: '极地渔获图鉴' },
            { key: 'achievements', label: '大亨成就' },
          ] as const
        ).map((item) => {
          const active = tab === item.key
          return (
            <View
              key={item.key}
              className={`flex flex-1 items-center justify-center rounded-xl py-2.5 ${
                active ? 'bg-[#FF9636]' : 'polar-card-glass'
              }`}
              style={{ minHeight: '44px' }}
              onClick={() => setTab(item.key)}
            >
              <Text
                className={`text-xs font-bold ${
                  active ? 'text-[#1D1206]' : 'text-[#A9D2EA]'
                }`}
              >
                {item.label}
              </Text>
            </View>
          )
        })}
      </View>

      {/* 内容滚动区 */}
      <ScrollView scrollY className="flex-1 px-4 pb-6">
        {tab === 'facilities' ? (
          <View className="flex flex-col gap-2.5 pb-6 pt-1">
            {HUB_FACILITIES.map((fac) => {
              const unlocked = isFacilityUnlocked(fac.id, save)
              const iconUrl = LANDING_ASSETS[FACILITY_SPRITE[fac.id]]
              return (
                <View key={fac.id} className="polar-card-glass flex flex-row items-center gap-3 rounded-2xl p-3">
                  <View className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0B2239]/90 p-1">
                    {iconUrl ? (
                      <Image src={iconUrl} mode="aspectFit" className="h-full w-full" />
                    ) : (
                      <View className="h-8 w-8 rounded-lg bg-[#1C507A]" />
                    )}
                  </View>
                  <View className="flex-1">
                    <View className="flex items-center justify-between">
                      <View className="flex items-center gap-1.5">
                        <Text className="rounded-md bg-[#0B2239] px-1.5 py-0.5 text-xs font-bold text-[#7BE7FF]">
                          {fac.zone}
                        </Text>
                        <Text className="text-sm font-bold text-[#F4FAFF]">{fac.name}</Text>
                      </View>
                      <Text
                        className={`polar-font-num text-xs font-bold ${
                          unlocked ? 'text-[#2EE58B]' : 'text-[#FFD15C]'
                        }`}
                      >
                        {unlocked ? '已建成' : `${fac.cost} 绿钞`}
                      </Text>
                    </View>
                    <Text className="mt-1 block text-xs text-[#A9D2EA]">{fac.desc}</Text>
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}

        {tab === 'catalog' ? (
          <View className="flex flex-col gap-3 pb-6 pt-1">
            {HUB_CATALOG.map((item) => {
              const imgUrl = LANDING_ASSETS[CATALOG_SPRITE[item.id]]
              return (
                <View key={item.id} className="polar-card-glass flex flex-row items-center gap-3 rounded-2xl p-3.5">
                  <View className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[#0B2239]/90 p-1.5">
                    {imgUrl ? (
                      <Image src={imgUrl} mode="aspectFit" className="h-full w-full" />
                    ) : (
                      <View className="h-10 w-10 rounded-full bg-[#1C507A]" />
                    )}
                  </View>
                  <View className="flex-1">
                    <View className="flex items-center justify-between">
                      <Text className="text-sm font-bold text-[#F4FAFF]">{item.name}</Text>
                      <Text className="polar-font-num text-xs font-bold text-[#2EE58B]">{item.price}</Text>
                    </View>
                    <Text className="mt-0.5 block text-xs text-[#FFD15C]">{item.zone}</Text>
                    <Text className="mt-1 block text-xs text-[#A9D2EA]">{item.desc}</Text>
                  </View>
                </View>
              )
            })}
          </View>
        ) : null}

        {tab === 'achievements' ? (
          <View className="flex flex-col gap-2.5 pb-6 pt-1">
            {achievements.map((ach) => (
              <View key={ach.id} className="polar-card-glass flex items-center justify-between rounded-2xl p-3.5">
                <View className="flex-1 pr-3">
                  <Text className="block text-sm font-bold text-[#F4FAFF]">{ach.title}</Text>
                  <Text className="mt-0.5 block text-xs text-[#A9D2EA]">{ach.desc}</Text>
                </View>
                <View
                  className={`rounded-full px-3 py-1 ${
                    ach.done ? 'bg-[#2EE58B]/20 border border-[#2EE58B]' : 'bg-[#0B2239]'
                  }`}
                >
                  <Text className={`text-xs font-bold ${ach.done ? 'text-[#2EE58B]' : 'text-[#89AFC7]'}`}>
                    {ach.done ? '已达成' : '进行中'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  )
}
