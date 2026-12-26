import { Image, ScrollView, Text, View } from '@tarojs/components'
import Taro, { useDidHide, useDidShow, useLoad, useShareAppMessage, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { FirstPersonCaveCanvas } from '@/components/FirstPersonCaveCanvas'
import { CAVE_ASSETS } from '@/assets/manifest'
import {
  ALL_ENDING_IDS,
  DIVE_ENDINGS,
  GEAR_CATEGORIES,
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
  getDepthByProgress,
  getSegmentByProgress,
  type DiveEvent,
  type DiveEventChoice,
  type DiveOutcomeId,
  type GearCategory,
  type GearId,
} from '@/game/cave-data'
import {
  applyConsumableItem,
  applyEventChoice,
  calcLoadoutMetrics,
  createDefaultLoadout,
  createDiveSession,
  createEmptyLoadout,
  stepDiveState,
  type DiveDirection,
  type DiveState,
  type GearLoadout,
  type LightSource,
  type SpeedMode,
} from '@/game/dive-engine'

type PagePhase = 'prep' | 'diving' | 'summary'

type SavedRecord = {
  bestDepthM: number
  bestAirLeftBar: number
  unlockedTitles: DiveOutcomeId[]
  completedTrips: number
}

const STORAGE_KEY = 'clarksville_cave_dive_v1'

function loadRecord(): SavedRecord {
  try {
    const raw = Taro.getStorageSync(STORAGE_KEY) as Partial<SavedRecord> | string | undefined
    if (raw && typeof raw === 'object') {
      return {
        bestDepthM: Number(raw.bestDepthM || 0),
        bestAirLeftBar: Number(raw.bestAirLeftBar || 0),
        unlockedTitles: Array.isArray(raw.unlockedTitles) ? raw.unlockedTitles : [],
        completedTrips: Number(raw.completedTrips || 0),
      }
    }
  } catch {
    // ignore storage errors
  }
  return { bestDepthM: 0, bestAirLeftBar: 0, unlockedTitles: [], completedTrips: 0 }
}

function saveRecord(rec: SavedRecord) {
  try {
    Taro.setStorageSync(STORAGE_KEY, rec)
  } catch {
    // ignore storage errors
  }
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function SegmentedBar({
  pct,
  activeColorClass,
  tickAtPct,
}: {
  pct: number
  activeColorClass: string
  tickAtPct?: number
}) {
  const total = 10
  const filled = Math.max(0, Math.min(total, Math.round((pct / 100) * total)))
  return (
    <View className="relative flex h-1.5 w-full flex-row items-center gap-0.5">
      {Array.from({ length: total }).map((_, idx) => {
        const active = idx < filled
        return (
          <View
            key={idx}
            className={
              active
                ? `h-full flex-1 rounded-xs ${activeColorClass}`
                : 'h-full flex-1 rounded-xs bg-white/15'
            }
          />
        )
      })}
      {tickAtPct !== undefined ? (
        <View
          className="absolute -top-0.5 h-2.5 w-0.5 bg-amber-300"
          style={{ left: `${tickAtPct}%` }}
        />
      ) : null}
    </View>
  )
}

interface HudSnapshot {
  progressPct: number
  depthM: number
  segmentIndex: number
  segmentName: string
  sceneKey: keyof typeof CAVE_ASSETS
  direction: DiveDirection
  paused: boolean
  speedMode: SpeedMode
  hovering: boolean
  airBar: number
  maxAirBar: number
  airPct: number
  warmth: number
  visibility: number
  stamina: number
  totalWeightKg: number
  elapsedSec: number
  log: string
  lightSource: LightSource
  thirdsAlerted: boolean
  activeEvent: DiveEvent | null
  inventory: GearLoadout
  reachedCathedral: boolean
}

function snapshotFromState(s: DiveState): HudSnapshot {
  const seg = getSegmentByProgress(s.progressPct)
  return {
    progressPct: s.progressPct,
    depthM: getDepthByProgress(s.progressPct),
    segmentIndex: seg.index,
    segmentName: seg.name,
    sceneKey: seg.sceneKey,
    direction: s.direction,
    paused: s.paused,
    speedMode: s.speedMode,
    hovering: s.hovering,
    airBar: Math.round(s.airBar),
    maxAirBar: Math.round(s.maxAirBar),
    airPct: Math.round((s.airBar / Math.max(1, s.maxAirBar)) * 100),
    warmth: Math.round(s.warmth),
    visibility: Math.round(s.visibility),
    stamina: Math.round(s.stamina),
    totalWeightKg: s.totalWeightKg,
    elapsedSec: s.elapsedSec,
    log: s.log,
    lightSource: s.lightSource,
    thirdsAlerted: s.thirdsAlerted,
    activeEvent: s.activeEvent,
    inventory: { ...s.inventory },
    reachedCathedral: s.reachedCathedral,
  }
}

const DEFAULT_FALLBACK_SESSION = createDiveSession(createDefaultLoadout('reel'))
const BAG_CONSUMABLES: GearId[] = ['tank_pony', 'gel', 'glowstick', 'arrows', 'light_backup']

export default function Index() {
  const [phase, setPhase] = useState<PagePhase>('prep')
  const [activeCat, setActiveCat] = useState<GearCategory>('supply')
  const [showHydro, setShowHydro] = useState(false)
  const [preselectId, setPreselectId] = useState<GearId | null>(null)
  const [loadout, setLoadout] = useState<GearLoadout>(() => createDefaultLoadout('reel'))
  const [showBag, setShowBag] = useState(false)
  const [record, setRecord] = useState<SavedRecord>(() => loadRecord())

  const simRef = useRef<DiveState>(DEFAULT_FALLBACK_SESSION)
  const [hud, setHud] = useState<HudSnapshot>(() => snapshotFromState(DEFAULT_FALLBACK_SESSION))
  const [summaryData, setSummaryData] = useState<{
    outcome: DiveOutcomeId
    maxDepthM: number
    distanceM: number
    airLeftBar: number
    elapsedSec: number
    reachedCathedral: boolean
    logs: string[]
  } | null>(null)

  const hiddenRef = useRef(false)
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastTickTsRef = useRef<number>(Date.now())

  useShareAppMessage(({ from }) =>
    from === 'button'
      ? {
          targetType: 2,
          path: '/pages/index/index',
        }
      : {},
  )

  useLoad((options) => {
    const raw = options?.preselect ? decodeURIComponent(String(options.preselect)) : ''
    if (raw && raw in GEAR_MAP) {
      const id = raw as GearId
      setPreselectId(id)
      setLoadout(createDefaultLoadout(id))
    }
  })

  const stopSimTimer = useCallback(() => {
    if (tickTimerRef.current !== null) {
      clearInterval(tickTimerRef.current)
      tickTimerRef.current = null
    }
  }, [])

  const finishDiveIfNeeded = useCallback(() => {
    const s = simRef.current
    if (s.phase !== 'summary' || !s.outcome) return false
    stopSimTimer()
    const ending = DIVE_ENDINGS[s.outcome]
    setSummaryData({
      outcome: s.outcome,
      maxDepthM: Number(s.maxDepthM.toFixed(1)),
      distanceM: Math.round(s.totalDistanceM),
      airLeftBar: Math.round(s.airBar),
      elapsedSec: s.elapsedSec,
      reachedCathedral: s.reachedCathedral,
      logs: s.logHistory.slice(-4),
    })
    setRecord((prev) => {
      const nextTitles = prev.unlockedTitles.includes(s.outcome!)
        ? prev.unlockedTitles
        : [...prev.unlockedTitles, s.outcome!]
      const next: SavedRecord = {
        bestDepthM: Math.max(prev.bestDepthM, Number(s.maxDepthM.toFixed(1))),
        bestAirLeftBar: ending.success
          ? Math.max(prev.bestAirLeftBar, Math.round(s.airBar))
          : prev.bestAirLeftBar,
        unlockedTitles: nextTitles,
        completedTrips: ending.success ? prev.completedTrips + 1 : prev.completedTrips,
      }
      saveRecord(next)
      return next
    })
    setPhase('summary')
    return true
  }, [stopSimTimer])

  const startSimTimer = useCallback(() => {
    stopSimTimer()
    lastTickTsRef.current = Date.now()
    tickTimerRef.current = setInterval(() => {
      if (hiddenRef.current) return
      const now = Date.now()
      const dt = Math.min(0.25, Math.max(0.05, (now - lastTickTsRef.current) / 1000))
      lastTickTsRef.current = now
      const s = simRef.current
      if (s.phase !== 'diving' || s.paused || s.activeEvent) return
      stepDiveState(s, dt)
      if (!finishDiveIfNeeded()) {
        setHud(snapshotFromState(s))
      }
    }, 180)
  }, [finishDiveIfNeeded, stopSimTimer])

  useEffect(() => {
    if (phase === 'diving' && !hiddenRef.current) {
      startSimTimer()
    } else {
      stopSimTimer()
    }
    return stopSimTimer
  }, [phase, startSimTimer, stopSimTimer])

  useDidHide(() => {
    hiddenRef.current = true
    stopSimTimer()
  })

  useDidShow(() => {
    hiddenRef.current = false
    if (phase === 'diving') {
      lastTickTsRef.current = Date.now()
      startSimTimer()
    }
  })

  useUnload(() => {
    stopSimTimer()
  })

  const metrics = useMemo(() => calcLoadoutMetrics(loadout), [loadout])
  const categoryItems = useMemo(
    () => GEAR_ITEMS.filter((item) => item.category === activeCat),
    [activeCat],
  )

  const handleAdjustQty = useCallback((id: GearId, delta: number) => {
    const def = GEAR_MAP[id]
    setLoadout((prev) => {
      const nextVal = Math.max(0, Math.min(def.maxQty, (prev[id] || 0) + delta))
      return { ...prev, [id]: nextVal }
    })
  }, [])

  const handleResetLoadout = useCallback(() => {
    setLoadout(createEmptyLoadout())
  }, [])

  const handleQuickFill = useCallback((id: GearId) => {
    setLoadout((prev) => ({ ...prev, [id]: Math.max(1, prev[id] || 0) }))
    setActiveCat(GEAR_MAP[id].category)
  }, [])

  const handleStartDive = useCallback(() => {
    if (!metrics.canStart) {
      const names = metrics.missingRequired.map((id) => GEAR_MAP[id].name).join('、')
      Taro.showToast({
        title: `请先配备：${names}`,
        icon: 'none',
        duration: 1600,
      })
      return
    }
    const session = createDiveSession(loadout)
    simRef.current = session
    setHud(snapshotFromState(session))
    setShowBag(false)
    setPhase('diving')
  }, [loadout, metrics])

  const handleSetSpeed = useCallback((mode: SpeedMode) => {
    const s = simRef.current
    s.hovering = false
    s.speedMode = mode
    setHud(snapshotFromState(s))
  }, [])

  const handleToggleHover = useCallback(() => {
    const s = simRef.current
    s.hovering = !s.hovering
    if (s.hovering) {
      s.log = '已切入悬停稳流：控呼吸降低耗气，等待淤泥沉降。'
    }
    setHud(snapshotFromState(s))
  }, [])

  const handleTurnBack = useCallback(() => {
    const s = simRef.current
    if (s.direction !== 'outbound') return
    s.direction = 'return'
    s.hovering = false
    s.log = '你已主动确认折返，沿着黄色引导绳向入口湖厅撤离！'
    setHud(snapshotFromState(s))
  }, [])

  const handleTogglePause = useCallback(() => {
    const s = simRef.current
    s.paused = !s.paused
    lastTickTsRef.current = Date.now()
    setHud(snapshotFromState(s))
  }, [])

  const handleEventChoice = useCallback(
    (choice: DiveEventChoice) => {
      const s = simRef.current
      if (choice.requiresGear && (s.inventory[choice.requiresGear] || 0) <= 0) return
      applyEventChoice(s, choice)
      lastTickTsRef.current = Date.now()
      if (!finishDiveIfNeeded()) {
        setHud(snapshotFromState(s))
      }
    },
    [finishDiveIfNeeded],
  )

  const handleUseBagItem = useCallback((id: GearId) => {
    const s = simRef.current
    if (applyConsumableItem(s, id)) {
      setHud(snapshotFromState(s))
    }
  }, [])

  const handleBackToPrep = useCallback(() => {
    stopSimTimer()
    setShowBag(false)
    setPhase('prep')
  }, [stopSimTimer])

  const endingInfo = summaryData ? DIVE_ENDINGS[summaryData.outcome] : null
  const isOverweight = metrics.weightKg > RECOMMENDED_MAX_WEIGHT_KG

  return (
    <View className="relative flex h-screen w-full flex-col overflow-hidden bg-[#071317] text-[#f2fbfc]">
      {/* ========== FULL-BLEED BACKGROUND / 1ST-PERSON CANVAS ========== */}
      {phase === 'diving' ? (
        <FirstPersonCaveCanvas
          simRef={simRef}
          active
          sceneKey={hud.sceneKey}
          progressPct={hud.progressPct}
          visibility={hud.visibility}
          warmth={hud.warmth}
          airPct={hud.airPct}
          lightSource={hud.lightSource}
          direction={hud.direction}
          hovering={hud.hovering}
          speedMode={hud.speedMode}
        />
      ) : (
        <View className="absolute inset-0 z-0 overflow-hidden bg-[#061116]">
          <Image
            src={
              phase === 'summary' && summaryData?.reachedCathedral
                ? CAVE_ASSETS.sceneCathedral
                : phase === 'summary'
                  ? CAVE_ASSETS.sceneLakeSump
                  : CAVE_ASSETS.cardHero
            }
            mode="aspectFill"
            className="h-full w-full opacity-45"
          />
          <View
            className="absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(180deg, rgba(6,17,22,0.58) 0%, rgba(6,17,22,0.78) 42%, rgba(5,14,18,0.95) 100%)',
            }}
          />
        </View>
      )}

      {/* ========== FOREGROUND CONTENT LAYER (UNCONDITIONAL CustomNavSpace) ========== */}
      <View className="relative z-10 flex min-h-0 flex-1 flex-col">
        <CustomNavSpace />

        {/* ----- PHASE 1: DIVE PREP ----- */}
        {phase === 'prep' ? (
          <View className="flex min-h-0 flex-1 flex-col px-3.5">
            <View className="flex flex-row items-end justify-between pb-2.5 pt-1">
              <View className="flex flex-col gap-0.5">
                <View className="flex flex-row items-center gap-1.5">
                  <View className="h-1.5 w-1.5 rounded-xs bg-[#2ee6d6]" />
                  <Text className="block text-xs text-cyan-100/80">入口湖厅 · 下潜前</Text>
                </View>
                <Text className="block text-2xl font-bold leading-8 text-[#f2fbfc]">下潜整备</Text>
              </View>
              <View
                className="rounded-md border border-[#2ee6d6]/50 bg-[#102c34]/80 px-2.5 py-1.5"
                onClick={() => setShowHydro((prev) => !prev)}
              >
                <Text className="block text-xs font-semibold text-[#2ee6d6]">
                  {showHydro ? '收起洞况 ▲' : '水文洞况 ▼'}
                </Text>
              </View>
            </View>

            {showHydro ? (
              <View className="cave-fade-up mb-2.5 rounded-xl border border-[#2ee6d6]/30 bg-[#09181e]/90 px-3 py-2.5">
                <View className="mb-1.5 flex flex-row justify-between">
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-cyan-100/65">水温</Text>
                    <Text className="block text-sm font-bold text-[#f2fbfc]">7.2℃</Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-cyan-100/65">最深潜点</Text>
                    <Text className="block text-sm font-bold text-[#f2fbfc]">28.5m</Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-cyan-100/65">淤泥风险</Text>
                    <Text className="block text-sm font-bold text-[#f5c451]">极高</Text>
                  </View>
                </View>
                <Text className="block text-xs leading-4 text-cyan-100/80">
                  往返铁律「三分法则」：去程消耗不超过总气量 1/3，留足 1/3 返程与 1/3 应急余气，安全游回湖厅才算通关。
                </Text>
              </View>
            ) : null}

            {preselectId ? (
              <View className="mb-2 rounded-md border border-[#2ee6d6]/35 bg-[#2ee6d6]/15 px-2.5 py-1">
                <Text className="block text-xs font-medium text-cyan-100">
                  {`已自动携带卡面所选装备：${GEAR_MAP[preselectId].name}`}
                </Text>
              </View>
            ) : null}

            {/* 3-Column Metrics */}
            <View className="mb-2 flex flex-row items-center rounded-xl border border-cyan-100/20 bg-[#08161c]/90 px-3 py-2.5">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block text-xs text-cyan-100/70">当前负重</Text>
                <View className="flex flex-row items-baseline gap-1">
                  <Text
                    className={
                      isOverweight
                        ? 'cave-tabular block text-xl font-bold text-[#f5c451]'
                        : 'cave-tabular block text-xl font-bold text-[#f2fbfc]'
                    }
                  >
                    {metrics.weightKg.toFixed(1)}
                  </Text>
                  <Text className="block text-xs text-cyan-100/70">kg</Text>
                </View>
              </View>
              <View className="mx-2.5 h-8 w-px bg-cyan-100/15" />
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block text-xs text-cyan-100/70">总供气量</Text>
                <View className="flex flex-row items-baseline gap-1">
                  <Text className="cave-tabular block text-xl font-bold text-[#2ee6d6]">
                    {String(metrics.totalAirBar)}
                  </Text>
                  <Text className="block text-xs text-cyan-100/70">bar</Text>
                </View>
              </View>
              <View className="mx-2.5 h-8 w-px bg-cyan-100/15" />
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block text-xs text-cyan-100/70">已选装备</Text>
                <View className="flex flex-row items-baseline gap-1">
                  <Text className="cave-tabular block text-xl font-bold text-[#f2fbfc]">
                    {String(metrics.totalCount)}
                  </Text>
                  <Text className="block text-xs text-cyan-100/70">件</Text>
                </View>
              </View>
            </View>

            {/* Required Gear Quick Add Bar */}
            <View className="mb-2.5 flex flex-row items-center justify-between gap-1.5 rounded-lg border border-cyan-100/15 bg-[#08161c]/80 px-2.5 py-1.5">
              <Text className="block whitespace-nowrap text-xs text-cyan-100/75">最低条件</Text>
              <View className="flex flex-row flex-wrap justify-end gap-1.5">
                {REQUIRED_GEAR_IDS.map((id) => {
                  const ok = (loadout[id] || 0) > 0
                  const shortName =
                    id === 'tank_main' ? '主气瓶' : id === 'reel' ? '引导绳' : '主探灯'
                  return (
                    <View
                      key={id}
                      className={
                        ok
                          ? 'rounded border border-[#2ee6d6]/50 bg-[#2ee6d6]/15 px-2 py-0.5'
                          : 'rounded border border-[#f5c451]/50 bg-[#f5c451]/15 px-2 py-0.5'
                      }
                      onClick={() => handleQuickFill(id)}
                    >
                      <Text
                        className={
                          ok
                            ? 'block whitespace-nowrap text-xs font-medium text-[#2ee6d6]'
                            : 'block whitespace-nowrap text-xs font-medium text-[#f5c451]'
                        }
                      >
                        {ok ? `✓ ${shortName}` : `+ ${shortName}`}
                      </Text>
                    </View>
                  )
                })}
              </View>
            </View>

            {/* 4-Category Tabs */}
            <View className="mb-2.5 flex flex-row gap-1.5">
              {GEAR_CATEGORIES.map((cat) => {
                const isActive = cat.id === activeCat
                return (
                  <View
                    key={cat.id}
                    className={
                      isActive
                        ? 'flex flex-1 items-center justify-center rounded-md border border-[#2ee6d6] bg-[#12383e]/95 px-1 py-2'
                        : 'flex flex-1 items-center justify-center rounded-md border border-cyan-100/15 bg-[#09171d]/85 px-1 py-2'
                    }
                    onClick={() => setActiveCat(cat.id)}
                  >
                    <Text
                      className={
                        isActive
                          ? 'block whitespace-nowrap text-xs font-bold text-[#f2fbfc]'
                          : 'block whitespace-nowrap text-xs text-cyan-100/80'
                      }
                    >
                      {cat.label}
                    </Text>
                  </View>
                )
              })}
            </View>

            <View className="mb-1.5 flex flex-row items-center justify-between">
              <View className="flex flex-row items-center gap-1.5">
                <View className="h-3.5 w-0.5 rounded bg-[#2ee6d6]" />
                <Text className="block text-sm font-bold text-[#f2fbfc]">
                  {GEAR_CATEGORIES.find((c) => c.id === activeCat)?.label ?? '装备'}
                </Text>
              </View>
              <Text className="block text-xs text-cyan-100/65">携带数量</Text>
            </View>

            <View className="relative min-h-0 flex-1">
              <ScrollView scrollY className="h-full w-full">
                <View className="flex flex-col gap-2 pb-5">
                  {categoryItems.map((item) => {
                    const qty = loadout[item.id] || 0
                    return (
                      <View
                        key={item.id}
                        className={
                          qty > 0
                            ? 'flex flex-row items-center gap-2.5 rounded-xl border border-[#2ee6d6]/50 bg-[#0d1b21]/95 p-2.5'
                            : 'flex flex-row items-center gap-2.5 rounded-xl border border-cyan-100/15 bg-[#0d1b21]/90 p-2.5'
                        }
                      >
                        <View className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#0d1b21]">
                          <Image src={item.icon} mode="aspectFill" className="h-12 w-12" />
                        </View>
                        <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <View className="flex flex-row items-center gap-1.5">
                            <Text className="block text-sm font-bold text-[#f2fbfc]">{item.name}</Text>
                            {item.required ? (
                              <Text className="block rounded bg-[#f5c451]/15 px-1.5 py-0.5 text-xs font-medium text-[#f5c451]">
                                必备
                              </Text>
                            ) : null}
                            {item.effectTag && !item.required ? (
                              <Text className="block rounded bg-[#2ee6d6]/15 px-1.5 py-0.5 text-xs font-medium text-[#2ee6d6]">
                                {item.effectTag}
                              </Text>
                            ) : null}
                          </View>
                          <Text className="block text-xs leading-4 text-cyan-100/75">{item.desc}</Text>
                          <Text className="cave-tabular block text-xs text-cyan-50/85">
                            {`${item.weightKg.toFixed(2)} kg`}
                          </Text>
                        </View>
                        <View className="flex shrink-0 flex-row items-center gap-1.5">
                          <View
                            className={
                              qty <= 0
                                ? 'flex h-7 w-7 items-center justify-center rounded-md border border-cyan-100/20 bg-[#142830]/90 opacity-35'
                                : 'flex h-7 w-7 items-center justify-center rounded-md border border-cyan-100/25 bg-[#142830]/90'
                            }
                            onClick={() => handleAdjustQty(item.id, -1)}
                          >
                            <Text className="block text-base font-bold text-[#f2fbfc]">-</Text>
                          </View>
                          <Text className="cave-tabular block w-4 text-center text-sm font-bold text-[#f2fbfc]">
                            {String(qty)}
                          </Text>
                          <View
                            className={
                              qty >= item.maxQty
                                ? 'flex h-7 w-7 items-center justify-center rounded-md border border-[#2ee6d6] bg-[#164448]/95 opacity-35'
                                : 'flex h-7 w-7 items-center justify-center rounded-md border border-[#2ee6d6] bg-[#164448]/95'
                            }
                            onClick={() => handleAdjustQty(item.id, 1)}
                          >
                            <Text className="block text-base font-bold text-[#2ee6d6]">+</Text>
                          </View>
                        </View>
                      </View>
                    )
                  })}
                </View>
              </ScrollView>
              <View
                className="absolute bottom-0 left-0 right-0 h-6"
                style={{
                  backgroundImage:
                    'linear-gradient(180deg, rgba(5,14,18,0) 0%, rgba(5,14,18,0.94) 100%)',
                  pointerEvents: 'none',
                }}
              />
            </View>

            {/* Fixed Bottom Action Bar */}
            <View className="flex flex-col gap-2 border-t border-cyan-100/15 bg-[#050e12]/95 pb-5 pt-2">
              {!metrics.canStart ? (
                <View className="rounded-md border border-[#f5c451]/35 bg-[#f5c451]/10 px-2.5 py-1.5">
                  <Text className="block text-xs text-[#f5c451]">
                    {`还需配备：${metrics.missingRequired.map((id) => GEAR_MAP[id].name).join('、')}`}
                  </Text>
                </View>
              ) : isOverweight ? (
                <View className="rounded-md border border-[#f5c451]/35 bg-[#f5c451]/10 px-2.5 py-1.5">
                  <Text className="block text-xs text-[#f5c451]">
                    {`负重超过建议值 ${RECOMMENDED_MAX_WEIGHT_KG}kg，狭缝耗气与体力消耗将上升`}
                  </Text>
                </View>
              ) : (
                <View className="rounded-md border border-[#2ee6d6]/35 bg-[#2ee6d6]/10 px-2.5 py-1.5">
                  <Text className="block text-xs text-[#2ee6d6]">
                    必备安全装备齐全 · 点击确认下潜进入第一人称溶洞
                  </Text>
                </View>
              )}

              <View className="flex flex-row gap-2.5">
                <Button
                  className="h-11 flex-1 rounded-lg border border-cyan-100/25 bg-[#0e1e24]/95 text-sm font-semibold text-cyan-50"
                  onClick={handleResetLoadout}
                >
                  重置配装
                </Button>
                <Button
                  className={
                    metrics.canStart
                      ? 'h-11 flex-1 rounded-lg border border-[#2ee6d6] bg-[#2ee6d6] text-base font-bold text-[#041316]'
                      : 'h-11 flex-1 rounded-lg border border-cyan-100/15 bg-slate-800/80 text-sm font-semibold text-cyan-100/45'
                  }
                  onClick={handleStartDive}
                >
                  {metrics.canStart ? '确认并下潜 ›' : '待配齐必备装备'}
                </Button>
              </View>
            </View>
          </View>
        ) : null}

        {/* ----- PHASE 2: FIRST-PERSON DIVE HUD ----- */}
        {phase === 'diving' ? (
          <View className="flex min-h-0 flex-1 flex-col px-2.5 pb-4">
            {/* Compact Frosted Top HUD */}
            <View className="mt-1 flex flex-col gap-1.5 rounded-xl border border-cyan-100/20 bg-[#061218]/85 p-2.5">
              <View className="flex flex-row items-center justify-between">
                <View className="flex flex-row items-center gap-1.5">
                  <Text
                    className={
                      hud.direction === 'return'
                        ? 'block rounded border border-[#f5c451] bg-[#f5c451] px-1.5 py-0.5 text-xs font-bold text-[#041316]'
                        : 'block rounded border border-[#2ee6d6]/50 bg-[#2ee6d6]/20 px-1.5 py-0.5 text-xs font-bold text-[#f2fbfc]'
                    }
                  >
                    {hud.direction === 'return' ? '返程' : `第0${hud.segmentIndex}段`}
                  </Text>
                  <Text className="block text-sm font-bold text-[#f2fbfc]">{hud.segmentName}</Text>
                </View>
                <View className="flex flex-row items-center gap-2">
                  <Text className="cave-tabular block text-xs font-semibold text-cyan-200">
                    {`水深 ${hud.depthM.toFixed(1)}m`}
                  </Text>
                  <View
                    className="rounded border border-cyan-100/30 bg-[#102830]/90 px-2 py-0.5"
                    onClick={handleTogglePause}
                  >
                    <Text className="block text-xs font-semibold text-[#f2fbfc]">
                      {hud.paused ? '▶ 继续' : '|| 暂停'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 4 Segmented Vitals (cold abyssal tactical palette) */}
              <View className="flex flex-row gap-1.5">
                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-cyan-100/75">氧气·⅔</Text>
                    <Text
                      className={
                        hud.airPct <= 30
                          ? 'cave-tabular block text-xs font-bold text-red-400'
                          : hud.airPct <= 67
                            ? 'cave-tabular block text-xs font-bold text-amber-300'
                            : 'cave-tabular block text-xs font-bold text-[#2ee6d6]'
                      }
                    >
                      {`${hud.airPct}%`}
                    </Text>
                  </View>
                  <SegmentedBar
                    pct={hud.airPct}
                    activeColorClass={
                      hud.airPct <= 30
                        ? 'bg-red-400'
                        : hud.airPct <= 67
                          ? 'bg-amber-300'
                          : 'bg-[#2ee6d6]'
                    }
                    tickAtPct={67}
                  />
                </View>

                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-cyan-100/75">体温</Text>
                    <Text className="cave-tabular block text-xs font-bold text-sky-300">
                      {`${hud.warmth}%`}
                    </Text>
                  </View>
                  <SegmentedBar pct={hud.warmth} activeColorClass="bg-sky-400" />
                </View>

                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-cyan-100/75">视野</Text>
                    <Text className="cave-tabular block text-xs font-bold text-amber-300">
                      {`${hud.visibility}%`}
                    </Text>
                  </View>
                  <SegmentedBar pct={hud.visibility} activeColorClass="bg-amber-400" />
                </View>

                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-cyan-100/75">体力</Text>
                    <Text className="cave-tabular block text-xs font-bold text-teal-300">
                      {`${hud.stamina}%`}
                    </Text>
                  </View>
                  <SegmentedBar pct={hud.stamina} activeColorClass="bg-teal-400" />
                </View>
              </View>

              {/* Bidirectional Track */}
              <View className="flex flex-row items-center justify-between">
                <Text className="cave-tabular block text-xs font-medium text-cyan-50/90">
                  {hud.direction === 'outbound'
                    ? `深入进度 ${Math.round(hud.progressPct)}% · 目标秘境`
                    : `撤离进度 ${Math.round(100 - hud.progressPct)}% · 返回湖厅水面`}
                </Text>
                <Text className="cave-tabular block text-xs text-cyan-100/80">
                  {`余气 ${hud.airBar}/${hud.maxAirBar} bar`}
                </Text>
              </View>
              <View className="relative h-1.5 w-full rounded-full bg-cyan-100/20">
                <View
                  className={
                    hud.direction === 'return'
                      ? 'h-full rounded-full bg-[#f5c451]'
                      : 'h-full rounded-full bg-[#2ee6d6]'
                  }
                  style={{ width: `${Math.max(3, Math.round(hud.progressPct))}%` }}
                />
                <View
                  className="absolute -top-0.5 h-2.5 w-2.5 rounded-full bg-white"
                  style={{
                    left: `${Math.max(2, Math.min(98, hud.progressPct))}%`,
                    transform: 'translateX(-50%)',
                  }}
                />
              </View>
            </View>

            {/* Single-line Narrative Ticker */}
            <View className="mt-1.5 flex flex-row items-center gap-1.5 rounded-md border border-cyan-100/15 bg-[#061218]/80 px-2.5 py-1.5">
              <View className="h-3.5 w-0.5 shrink-0 rounded bg-[#2ee6d6]" />
              <Text className="block whitespace-nowrap text-xs font-bold text-[#2ee6d6]">潜行记录</Text>
              <Text className="block min-w-0 flex-1 truncate text-xs text-cyan-50">{hud.log}</Text>
            </View>

            {hud.direction === 'outbound' && hud.airPct <= 68 && !hud.activeEvent ? (
              <View
                className="cave-pulse mt-1.5 flex justify-center rounded-md border border-[#f5c451]/65 bg-[#f5c451]/20 px-2.5 py-1.5"
                onClick={handleTurnBack}
              >
                <Text className="block text-center text-xs font-bold text-[#f5c451]">
                  已触三分法则 2/3 气量线 · 点击立即折返撤离 ›
                </Text>
              </View>
            ) : null}

            {/* Open 1st-Person Viewport */}
            <View className="min-h-0 flex-1" />

            {/* Bottom Control Bar */}
            <View className="flex flex-col gap-2 rounded-xl border border-cyan-100/20 bg-[#061218]/85 p-2.5">
              <View className="flex flex-row items-center justify-between">
                <Text className="block text-xs text-cyan-100/80">
                  {hud.hovering
                    ? '当前状态：悬停稳流（淤泥沉降中）'
                    : hud.direction === 'return'
                      ? '撤离速度（沿黄绳返回水面）'
                      : '潜行速度'}
                </Text>
                {hud.direction === 'outbound' ? (
                  <View
                    className="rounded border border-[#f5c451]/60 bg-[#f5c451]/20 px-2 py-0.5"
                    onClick={handleTurnBack}
                  >
                    <Text className="block text-xs font-bold text-[#f5c451]">↩ 立即折返</Text>
                  </View>
                ) : (
                  <Text className="block text-xs font-bold text-[#f5c451]">返程撤离中</Text>
                )}
              </View>

              <View className="flex flex-row items-center gap-1.5">
                <View
                  className={
                    !hud.hovering && hud.speedMode === 'slow'
                      ? 'flex h-11 flex-1 items-center justify-center rounded-lg border border-[#2ee6d6] bg-[#123c40]/95'
                      : 'flex h-11 flex-1 items-center justify-center rounded-lg border border-cyan-100/20 bg-[#0c1c22]/90'
                  }
                  onClick={() => handleSetSpeed('slow')}
                >
                  <Text className="block whitespace-nowrap text-xs font-semibold text-[#f2fbfc]">
                    慢游 1x
                  </Text>
                </View>
                <View
                  className={
                    !hud.hovering && hud.speedMode === 'normal'
                      ? 'flex h-11 flex-1 items-center justify-center rounded-lg border border-[#2ee6d6] bg-[#123c40]/95'
                      : 'flex h-11 flex-1 items-center justify-center rounded-lg border border-cyan-100/20 bg-[#0c1c22]/90'
                  }
                  onClick={() => handleSetSpeed('normal')}
                >
                  <Text className="block whitespace-nowrap text-xs font-semibold text-[#f2fbfc]">
                    巡航 2x
                  </Text>
                </View>
                <View
                  className={
                    !hud.hovering && hud.speedMode === 'fast'
                      ? 'flex h-11 flex-1 items-center justify-center rounded-lg border border-[#f5c451] bg-[#4a2c10]/95'
                      : 'flex h-11 flex-1 items-center justify-center rounded-lg border border-cyan-100/20 bg-[#0c1c22]/90'
                  }
                  onClick={() => handleSetSpeed('fast')}
                >
                  <Text className="block whitespace-nowrap text-xs font-semibold text-[#f2fbfc]">
                    加速 3x
                  </Text>
                </View>
                <View className="mx-0.5 h-6 w-px shrink-0 bg-cyan-100/20" />
                <View
                  className={
                    hud.hovering
                      ? 'flex h-11 w-12 shrink-0 items-center justify-center rounded-lg border border-[#2ee6d6] bg-[#2ee6d6]/25'
                      : 'flex h-11 w-12 shrink-0 items-center justify-center rounded-lg border border-cyan-100/25 bg-[#0c1c22]/90'
                  }
                  onClick={handleToggleHover}
                >
                  <Text className="block whitespace-nowrap text-xs font-bold text-[#f2fbfc]">悬停</Text>
                </View>
                <View
                  className={
                    showBag
                      ? 'flex h-11 w-12 shrink-0 items-center justify-center rounded-lg border border-[#2ee6d6] bg-[#2ee6d6]/25'
                      : 'flex h-11 w-12 shrink-0 items-center justify-center rounded-lg border border-cyan-100/25 bg-[#0c1c22]/90'
                  }
                  onClick={() => setShowBag((prev) => !prev)}
                >
                  <Text className="block whitespace-nowrap text-xs font-bold text-[#f2fbfc]">装备</Text>
                </View>
              </View>
            </View>
          </View>
        ) : null}

        {/* ----- PHASE 3: ROUND-TRIP SUMMARY ----- */}
        {phase === 'summary' && summaryData && endingInfo ? (
          <View className="flex min-h-0 flex-1 flex-col px-3.5 pb-5">
            <ScrollView scrollY className="min-h-0 w-full flex-1">
              <View className="cave-fade-up mt-2 flex flex-col gap-3 rounded-2xl border border-[#2ee6d6]/35 bg-[#08161c]/95 p-4">
                <View className="flex flex-row items-center gap-3">
                  <View
                    className={
                      endingInfo.success
                        ? 'flex h-13 w-13 shrink-0 items-center justify-center rounded-xl bg-[#2ee6d6]'
                        : 'flex h-13 w-13 shrink-0 items-center justify-center rounded-xl bg-[#f5c451]'
                    }
                  >
                    <Text className="block text-3xl font-extrabold text-[#041316]">
                      {endingInfo.rating}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs font-semibold text-[#2ee6d6]">
                      {endingInfo.success ? '安全返回湖厅水面' : '安全演练中止复盘'}
                    </Text>
                    <Text className="block text-xl font-bold text-[#f2fbfc]">{endingInfo.title}</Text>
                  </View>
                </View>

                <Text className="block text-sm font-semibold text-[#f5c451]">
                  {endingInfo.subtitle}
                </Text>
                <Text className="block text-sm leading-5 text-cyan-50/90">{endingInfo.summary}</Text>

                <View className="grid grid-cols-2 gap-2">
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/90 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">最远潜深</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#f2fbfc]">
                      {`${summaryData.maxDepthM}m`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/90 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">往返总程</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#f2fbfc]">
                      {`${summaryData.distanceM}m`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/90 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">出水余气</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#2ee6d6]">
                      {`${summaryData.airLeftBar} bar`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/90 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">总耗时</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#f2fbfc]">
                      {formatDuration(summaryData.elapsedSec)}
                    </Text>
                  </View>
                </View>

                <View className="flex flex-col gap-1 rounded-lg border border-[#f5c451]/35 bg-[#f5c451]/10 px-3 py-2.5">
                  <Text className="block text-xs font-bold text-[#f5c451]">真实洞潜安全科普</Text>
                  <Text className="block text-xs leading-5 text-amber-100/90">
                    {endingInfo.safetyTip}
                  </Text>
                </View>

                <View className="flex flex-col gap-1.5">
                  <Text className="block text-xs font-bold text-cyan-100">
                    {`已解锁称号（${record.unlockedTitles.length}/${ALL_ENDING_IDS.length}）`}
                  </Text>
                  <View className="grid grid-cols-3 gap-1.5">
                    {ALL_ENDING_IDS.map((id) => {
                      const info = DIVE_ENDINGS[id]
                      const unlocked = record.unlockedTitles.includes(id)
                      return (
                        <View
                          key={id}
                          className={
                            unlocked
                              ? 'flex items-center justify-center rounded-md border border-[#2ee6d6]/45 bg-[#2ee6d6]/15 px-1 py-1.5'
                              : 'flex items-center justify-center rounded-md border border-cyan-100/10 bg-white/5 px-1 py-1.5'
                          }
                        >
                          <Text
                            className={
                              unlocked
                                ? 'block text-center text-xs font-semibold text-[#f2fbfc]'
                                : 'block text-center text-xs text-cyan-100/45'
                            }
                          >
                            {unlocked ? info.title : '未解锁'}
                          </Text>
                        </View>
                      )
                    })}
                  </View>
                </View>

                <Button
                  className="mt-1 h-11 w-full rounded-lg border border-[#2ee6d6] bg-[#2ee6d6] text-base font-bold text-[#041316]"
                  onClick={handleBackToPrep}
                >
                  重新配装下潜
                </Button>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </View>

      {/* ========== MODALS OVER DIVE VIEW ========== */}
      {phase === 'diving' && hud.activeEvent ? (
        <View className="absolute inset-0 z-30 flex items-center justify-center bg-[#02080c]/70 p-5">
          <View className="cave-fade-up flex w-full flex-col gap-2.5 rounded-xl border border-[#2ee6d6]/45 bg-[#08161c]/95 p-4">
            <Text className="block text-xs font-bold text-[#f5c451]">水下突发情况</Text>
            <Text className="block text-lg font-bold text-[#f2fbfc]">{hud.activeEvent.title}</Text>
            <Text className="block text-sm leading-5 text-cyan-50/85">
              {hud.activeEvent.description}
            </Text>
            <View className="flex flex-col gap-2">
              {hud.activeEvent.choices.map((ch) => {
                const locked =
                  Boolean(ch.requiresGear) && (hud.inventory[ch.requiresGear!] || 0) <= 0
                return (
                  <View
                    key={ch.id}
                    className={
                      locked
                        ? 'flex flex-col gap-1 rounded-lg border border-cyan-100/15 bg-[#0c222a]/70 p-2.5 opacity-45'
                        : 'flex flex-col gap-1 rounded-lg border border-[#2ee6d6]/35 bg-[#0c222a]/90 p-2.5'
                    }
                    onClick={() => {
                      if (!locked) handleEventChoice(ch)
                    }}
                  >
                    <View className="flex flex-row items-center justify-between gap-2">
                      <Text className="block text-sm font-bold text-[#f2fbfc]">{ch.label}</Text>
                      {ch.badge ? (
                        <Text
                          className={
                            locked
                              ? 'block rounded bg-white/10 px-1.5 py-0.5 text-xs font-semibold text-cyan-100/70'
                              : ch.badge === '装备破局' || ch.badge === '推荐'
                                ? 'block rounded bg-[#2ee6d6] px-1.5 py-0.5 text-xs font-bold text-[#041316]'
                                : 'block rounded bg-[#f5c451]/20 px-1.5 py-0.5 text-xs font-bold text-[#f5c451]'
                          }
                        >
                          {locked ? `需${GEAR_MAP[ch.requiresGear!].name}` : ch.badge}
                        </Text>
                      ) : null}
                    </View>
                    <Text className="block text-xs text-cyan-100/75">{ch.detail}</Text>
                  </View>
                )
              })}
            </View>
          </View>
        </View>
      ) : null}

      {phase === 'diving' && showBag && !hud.activeEvent ? (
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#02080c]/70 p-5"
          onClick={() => setShowBag(false)}
        >
          <View
            className="cave-fade-up flex w-full flex-col gap-2.5 rounded-xl border border-[#2ee6d6]/45 bg-[#08161c]/95 p-4"
            onClick={(e) => {
              e.stopPropagation()
            }}
          >
            <View className="flex flex-row items-center justify-between">
              <Text className="block text-lg font-bold text-[#f2fbfc]">应急装备包</Text>
              <View
                className="rounded-md bg-cyan-100/15 px-2.5 py-1"
                onClick={() => setShowBag(false)}
              >
                <Text className="block text-xs text-[#f2fbfc]">收起</Text>
              </View>
            </View>
            <View className="flex flex-col gap-2">
              {BAG_CONSUMABLES.map((id) => {
                const def = GEAR_MAP[id]
                const qty = hud.inventory[id] || 0
                return (
                  <View
                    key={id}
                    className={
                      qty > 0
                        ? 'flex flex-row items-center gap-2.5 rounded-lg border border-[#2ee6d6]/30 bg-[#0c1e26]/90 p-2'
                        : 'flex flex-row items-center gap-2.5 rounded-lg border border-cyan-100/10 bg-[#0c1e26]/70 p-2 opacity-45'
                    }
                    onClick={() => {
                      if (qty > 0) handleUseBagItem(id)
                    }}
                  >
                    <Image src={def.icon} mode="aspectFit" className="h-10 w-10 shrink-0 rounded-md bg-[#0b1519]" />
                    <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <Text className="block text-sm font-bold text-[#f2fbfc]">{def.name}</Text>
                      <Text className="block text-xs text-cyan-100/75">{def.desc}</Text>
                    </View>
                    <Text
                      className={
                        qty > 0
                          ? 'block whitespace-nowrap text-xs font-bold text-[#2ee6d6]'
                          : 'block whitespace-nowrap text-xs text-cyan-100/60'
                      }
                    >
                      {qty > 0 ? `使用 (${qty})` : '未携带'}
                    </Text>
                  </View>
                )
              })}
            </View>
          </View>
        </View>
      ) : null}

      {phase === 'diving' && hud.paused && !hud.activeEvent && !showBag ? (
        <View className="absolute inset-0 z-30 flex items-center justify-center bg-[#02080c]/70 p-5">
          <View className="cave-fade-up flex w-full flex-col gap-3 rounded-xl border border-[#2ee6d6]/45 bg-[#08161c]/95 p-4">
            <Text className="block text-lg font-bold text-[#f2fbfc]">已暂停潜行</Text>
            <Text className="block text-sm text-cyan-50/85">
              {`当前水深 ${hud.depthM.toFixed(1)}m，剩余氧气 ${hud.airPct}%。`}
            </Text>
            <View className="flex flex-row gap-2.5">
              <Button
                className="h-11 flex-1 rounded-lg border border-cyan-100/25 bg-[#0e1e24]/95 text-sm font-semibold text-cyan-50"
                onClick={handleBackToPrep}
              >
                放弃返整备
              </Button>
              <Button
                className="h-11 flex-1 rounded-lg border border-[#2ee6d6] bg-[#2ee6d6] text-sm font-bold text-[#041316]"
                onClick={handleTogglePause}
              >
                继续潜行
              </Button>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  )
}
