import { View } from '@tarojs/components'
import Taro, { useDidShow, useLoad, useShareAppMessage, useUnload } from '@tarojs/taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { HomeHeroBackdrop, HomeView, type HubTab } from '@/components/home-view'
import { HubViews } from '@/components/hub-views'
import { PlayStage } from '@/components/play-stage'
import { SettlementView, type ShiftSummary } from '@/components/settlement-view'
import {
  UPGRADES,
  getNextUpgradePrice,
  type NeighborId,
  type SnackId,
  type TitleId,
  type UpgradeId,
} from '@/data/game-config'
import { useActualTti } from '@/hooks/use-actual-tti'
import { ShopAudioManager } from '@/lib/audio'
import {
  loadShopSave,
  mergeCardEntryIntoSave,
  parseEntryParams,
  persistShopSave,
  type EntryParams,
  type ShopSave,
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
  const [save, setSave] = useState<ShopSave>(() => loadShopSave())
  const [entry, setEntry] = useState<EntryParams>(() =>
    parseEntryParams(Taro.getCurrentInstance().router?.params),
  )
  const [lastSummary, setLastSummary] = useState<ShiftSummary | null>(null)
  const [shiftSeed, setShiftSeed] = useState(1)
  const [heroLoaded, setHeroLoaded] = useState(false)
  const [muted, setMuted] = useState(false)

  const saveRef = useRef(save)
  saveRef.current = save
  const audioRef = useRef<ShopAudioManager>(new ShopAudioManager())

  useActualTti(heroLoaded || screen !== 'home', 'game_ready')

  useLoad((options) => {
    const parsed = parseEntryParams(options)
    setEntry(parsed)
    const fresh = loadShopSave()
    const merged = mergeCardEntryIntoSave(fresh, parsed)
    saveRef.current = merged
    setSave(merged)
  })

  useDidShow(() => {
    const routerParams = Taro.getCurrentInstance().router?.params
    const parsed = parseEntryParams(routerParams)
    const fresh = loadShopSave()
    const merged = mergeCardEntryIntoSave(fresh, parsed)
    if (parsed.from === 'card') {
      setEntry(parsed)
    }
    saveRef.current = merged
    setSave(merged)
  })

  useUnload(() => {
    audioRef.current.destroy()
  })

  useEffect(() => {
    const audio = audioRef.current
    return () => {
      audio.destroy()
    }
  }, [])

  useShareAppMessage(() => ({
    title: '村口老式爆米花 · 红星放学小卖部等你来摇炉',
    path: '/pages/index/index?from=feed',
  }))

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev
      audioRef.current.setMuted(next)
      return next
    })
  }, [])

  const handleStartShift = useCallback(() => {
    audioRef.current.playCrank()
    audioRef.current.vibrateShort()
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
      newSnacks: SnackId[],
      newNeighbors: NeighborId[],
      earnedTitles: TitleId[],
    ) => {
      const prev = saveRef.current
      const nextSave: ShopSave = {
        ...prev,
        coins: prev.coins + summary.revenue,
        totalRevenue: prev.totalRevenue + summary.revenue,
        bestRevenue: Math.max(prev.bestRevenue, summary.revenue),
        codex: {
          snacks: Array.from(new Set([...prev.codex.snacks, ...newSnacks])),
          neighbors: Array.from(new Set([...prev.codex.neighbors, ...newNeighbors])),
        },
        titles: Array.from(new Set([...prev.titles, ...earnedTitles])),
      }
      persistShopSave(nextSave)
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
      showToastSafe('已升至满级', 'none', 1200)
      return
    }
    if (prev.coins < price) {
      showToastSafe(`铝币不足，还差 ${price - prev.coins} 币`, 'none', 1400)
      return
    }
    const nextLevel = (level + 1) as UpgradeLevel
    const nextSave: ShopSave = {
      ...prev,
      coins: prev.coins - price,
      upgrades: {
        ...prev.upgrades,
        [id]: nextLevel,
      },
    }
    persistShopSave(nextSave)
    saveRef.current = nextSave
    setSave(nextSave)
    audioRef.current.playCrank()
    audioRef.current.vibrateShort()
    showToastSafe(`${def.name}升至 Lv.${nextLevel}`, 'success', 1300)
  }, [])

  return (
    <View
      className={`pop-surface relative flex w-full flex-col overflow-x-hidden ${
        screen === 'play' ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {screen === 'home' ? (
        <View className="relative h-[22rem] w-full shrink-0 overflow-hidden">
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
          audio={audioRef.current}
          muted={muted}
          onToggleMute={handleToggleMute}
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
