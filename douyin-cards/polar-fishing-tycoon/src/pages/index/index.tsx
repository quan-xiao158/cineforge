import { View } from '@tarojs/components'
import { useLoad } from '@tarojs/taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { HomeHeroBackdrop, HomeView } from '@/components/home-view'
import { HubView } from '@/components/hub-view'
import { PlayStage } from '@/components/play-stage'
import { SettlementView, type ShiftSummary } from '@/components/settlement-view'
import { useActualTti } from '@/hooks/use-actual-tti'
import {
  GAME_ONE_SCREEN_CLASS,
  GAME_OVERLAY_PASSTHROUGH_CLASS,
  useGameVisibility,
} from '@/lib/canvas-game'
import {
  type CardCarryoverBanner,
  type TycoonSave,
  loadTycoonSave,
  mergeCardEntryIntoSave,
  parseEntryParams,
  persistTycoonSave,
} from '@/lib/storage'

type ScreenMode = 'home' | 'play' | 'hub' | 'settlement'

export default function Index() {
  // 页面顶层必须在任何条件 gate 前注册可见性生命周期，避免延迟子组件错过首轮 show/hide
  const { visible } = useGameVisibility(true)

  const [screen, setScreen] = useState<ScreenMode>('home')
  const screenRef = useRef<ScreenMode>('home')
  const [save, setSave] = useState<TycoonSave>(() => loadTycoonSave())
  const [banner, setBanner] = useState<CardCarryoverBanner | null>(null)
  const [summary, setSummary] = useState<ShiftSummary | null>(null)
  const [ttiReady, setTtiReady] = useState(false)

  useEffect(() => {
    screenRef.current = screen
  }, [screen])

  useLoad((options) => {
    const entry = parseEntryParams(options)
    if (entry.from === 'card') {
      setSave((prev) => {
        const { nextSave, banner: nextBanner } = mergeCardEntryIntoSave(prev, entry)
        persistTycoonSave(nextSave)
        if (nextBanner) setBanner(nextBanner)
        return nextSave
      })
    }
  })

  // 兜底：若门面图加载极快或超时，确保首屏可交互后及时上报 Actual TTI
  useEffect(() => {
    const timer = setTimeout(() => setTtiReady(true), 450)
    return () => clearTimeout(timer)
  }, [])

  useActualTti(ttiReady, 'game_ready')

  const handleHeroReady = useCallback(() => {
    setTtiReady(true)
  }, [])

  const handlePersistSave = useCallback((next: TycoonSave) => {
    persistTycoonSave(next)
    setSave(next)
  }, [])

  const handleFinishShift = useCallback((nextSummary: ShiftSummary, nextSave: TycoonSave) => {
    persistTycoonSave(nextSave)
    setSave(nextSave)
    setSummary(nextSummary)
    setScreen('settlement')
  }, [])

  const handleExitHome = useCallback((nextSave: TycoonSave) => {
    persistTycoonSave(nextSave)
    setSave(nextSave)
    setScreen('home')
  }, [])

  const rootClass =
    screen === 'play'
      ? `${GAME_ONE_SCREEN_CLASS} polar-font-brand bg-[#0B2239]`
      : screen === 'hub'
        ? 'polar-surface polar-font-brand relative flex h-screen w-full flex-col overflow-hidden'
        : 'polar-surface polar-font-brand relative flex min-h-screen w-full flex-col overflow-x-hidden'

  return (
    <View className={rootClass}>
      {screen === 'home' ? <HomeHeroBackdrop onHeroReady={handleHeroReady} /> : null}

      <View className={`${GAME_OVERLAY_PASSTHROUGH_CLASS} relative z-20 w-full shrink-0`}>
        <CustomNavSpace />
      </View>

      {screen === 'play' ? (
        <PlayStage
          visible={visible}
          save={save}
          onPersistSave={handlePersistSave}
          onFinishShift={handleFinishShift}
          onExitHome={handleExitHome}
          onFirstFrameReady={handleHeroReady}
        />
      ) : screen === 'hub' ? (
        <HubView save={save} onBack={() => setScreen('home')} />
      ) : screen === 'settlement' && summary ? (
        <SettlementView
          summary={summary}
          onContinuePlay={() => setScreen('play')}
          onBackHome={() => setScreen('home')}
        />
      ) : (
        <HomeView
          save={save}
          banner={banner}
          onStartPlay={() => setScreen('play')}
          onOpenHub={() => setScreen('hub')}
        />
      )}
    </View>
  )
}
