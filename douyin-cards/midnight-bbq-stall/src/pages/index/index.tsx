import { View } from '@tarojs/components'
import Taro, { useDidShow, useLoad, useShareAppMessage } from '@tarojs/taro'
import { useCallback, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { HomeHeroBackdrop, HomeView, type HubTab } from '@/components/home-view'
import { HubViews } from '@/components/hub-views'
import { PlayStage } from '@/components/play-stage'
import { SettlementView, type ShiftSummary } from '@/components/settlement-view'
import {
  UPGRADES,
  getNextUpgradePrice,
  type CustomerId,
  type IngredientId,
  type UpgradeId,
} from '@/data/game-config'
import { useActualTti } from '@/hooks/use-actual-tti'
import {
  loadStallSave,
  mergeCardEntryIntoSave,
  parseEntryParams,
  persistStallSave,
  type EntryParams,
  type StallSave,
  type UpgradeLevel,
} from '@/lib/storage'

type ScreenMode = 'home' | 'play' | 'settlement' | 'hub'

function showToastSafe(title: string, icon: 'none' | 'success' = 'none', duration = 1300) {
  Taro.showToast({
    title,
    icon,
    duration,
    fail: (err) => console.warn('[Index] showToast failed:', err),
  })
}

export default function Index() {
  const [screen, setScreen] = useState<ScreenMode>('home')
  const [hubTab, setHubTab] = useState<HubTab>('upgrades')
  const [save, setSave] = useState<StallSave>(() => loadStallSave())
  const [entry, setEntry] = useState<EntryParams>(() =>
    parseEntryParams(Taro.getCurrentInstance().router?.params),
  )
  const [lastSummary, setLastSummary] = useState<ShiftSummary | null>(null)
  const [shiftSeed, setShiftSeed] = useState(1)
  const [heroLoaded, setHeroLoaded] = useState(false)

  const saveRef = useRef(save)
  saveRef.current = save

  // 首屏主图加载完成或已进入交互态时上报 Actual TTI
  useActualTti(heroLoaded || screen !== 'home', 'game_ready')

  useLoad((options) => {
    const parsed = parseEntryParams(options)
    setEntry(parsed)
    const fresh = loadStallSave()
    const merged = mergeCardEntryIntoSave(fresh, parsed)
    saveRef.current = merged
    setSave(merged)
  })

  useDidShow(() => {
    const routerParams = Taro.getCurrentInstance().router?.params
    const parsed = parseEntryParams(routerParams)
    const fresh = loadStallSave()
    const merged = mergeCardEntryIntoSave(fresh, parsed)
    if (parsed.from === 'card') {
      setEntry(parsed)
    }
    saveRef.current = merged
    setSave(merged)
  })

  useShareAppMessage(() => ({
    title: '深夜滋滋烤串摊 · 来看看你能烤出什么称号',
    path: '/pages/index/index?from=feed',
  }))

  const handleStartShift = useCallback(() => {
    setShiftSeed((n) => n + 1)
    setScreen('play')
  }, [])

  const handleOpenHub = useCallback((tab: HubTab) => {
    setHubTab(tab)
    setScreen('hub')
  }, [])

  const handleFinishShift = useCallback(
    (
      summary: ShiftSummary,
      cookedIngredients: IngredientId[],
      metCustomers: CustomerId[],
    ) => {
      const prev = saveRef.current
      const nextIngredients = Array.from(
        new Set([...prev.codex.ingredients, ...cookedIngredients]),
      )
      const nextCustomers = Array.from(
        new Set([...prev.codex.customers, ...metCustomers]),
      )
      const nextTitles = Array.from(new Set([...prev.titles, summary.titleId]))
      const nextSave: StallSave = {
        ...prev,
        coins: prev.coins + summary.revenue,
        totalRevenue: prev.totalRevenue + summary.revenue,
        bestRevenue: Math.max(prev.bestRevenue, summary.revenue),
        codex: {
          ingredients: nextIngredients,
          customers: nextCustomers,
        },
        titles: nextTitles,
      }
      persistStallSave(nextSave)
      saveRef.current = nextSave
      setSave(nextSave)
      setLastSummary(summary)
      setScreen('settlement')
    },
    [],
  )

  const handleUpgrade = useCallback((id: UpgradeId) => {
    const def = UPGRADES.find((u) => u.id === id)
    if (!def) return

    const prev = saveRef.current
    const level = prev.upgrades[id]
    const price = getNextUpgradePrice(def, level)
    if (price === null) {
      showToastSafe('该装备已升至满级', 'none', 1200)
      return
    }
    if (prev.coins < price) {
      showToastSafe(`金币不足，还差 ${price - prev.coins} 金`, 'none', 1400)
      return
    }

    const nextLevel = (level + 1) as UpgradeLevel
    const nextSave: StallSave = {
      ...prev,
      coins: prev.coins - price,
      upgrades: {
        ...prev.upgrades,
        [id]: nextLevel,
      },
    }
    persistStallSave(nextSave)
    saveRef.current = nextSave
    setSave(nextSave)
    showToastSafe(`${def.name}升至 Lv.${nextLevel}`, 'success', 1300)
  }, [])

  return (
    <View className="bbq-surface relative flex min-h-screen w-full flex-col overflow-x-hidden">
      {screen === 'home' ? (
        <View className="relative h-[22.5rem] w-full shrink-0 overflow-hidden">
          <HomeHeroBackdrop save={save} onHeroReady={() => setHeroLoaded(true)} />
          <View className="relative z-10 w-full">
            <CustomNavSpace />
          </View>
        </View>
      ) : (
        <View className="relative z-10 w-full shrink-0">
          <CustomNavSpace />
        </View>
      )}

      {screen === 'play' ? (
        <PlayStage
          key={shiftSeed}
          save={save}
          onFinishShift={handleFinishShift}
          onExitEarly={() => setScreen('home')}
        />
      ) : screen === 'settlement' && lastSummary ? (
        <SettlementView
          summary={lastSummary}
          totalCoins={save.coins}
          onReplay={handleStartShift}
          onBackHome={() => setScreen('home')}
        />
      ) : screen === 'hub' ? (
        <HubViews
          activeTab={hubTab}
          save={save}
          onSelectTab={setHubTab}
          onUpgrade={handleUpgrade}
          onBack={() => setScreen('home')}
        />
      ) : (
        <HomeView
          save={save}
          entry={entry}
          onStartShift={handleStartShift}
          onOpenHub={handleOpenHub}
        />
      )}
    </View>
  )
}
