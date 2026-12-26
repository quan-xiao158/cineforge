import { Image, ScrollView, Text, View } from '@tarojs/components'
import Taro, { useDidHide, useLoad, useShareAppMessage, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { Cave3DViewport } from '@/components/Cave3DViewport'
import { WristMinimap } from '@/components/WristMinimap'
import {
  ALL_ENDING_IDS,
  DIVE_ENDINGS,
  GEAR_CATEGORIES,
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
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
  clamp,
  createDefaultLoadout,
  createDiveSession,
  createEmptyLoadout,
  type DiveDirection,
  type DiveMoveInput,
  type DiveState,
  type GearLoadout,
  type LightSource,
  type PlacedArrow,
} from '@/game/dive-engine'

type PagePhase = 'prep' | 'diving' | 'summary'

type TouchLike = {
  identifier?: number
  x?: number
  y?: number
  clientX?: number
  clientY?: number
  pageX?: number
  pageY?: number
}
type TouchEventLike = {
  changedTouches?: TouchLike[]
  touches?: TouchLike[]
  stopPropagation?: () => void
}

type WindowDims = { w: number; h: number }
type JoystickUi = { active: boolean; cx: number; cy: number; kx: number; ky: number }

const JOY_RING_SIZE = 112
const JOY_KNOB_SIZE = 46
const JOY_RADIUS = 38
const JOY_DEADZONE = 5
const LOOK_SENSITIVITY = 0.0052
const PITCH_LIMIT_RAD = 0.95

function readWindowDims(): WindowDims {
  try {
    const info = Taro.getSystemInfoSync()
    const w = typeof info?.windowWidth === 'number' && info.windowWidth > 0 ? info.windowWidth : 375
    const h = typeof info?.windowHeight === 'number' && info.windowHeight > 0 ? info.windowHeight : 812
    return { w, h }
  } catch {
    return { w: 375, h: 812 }
  }
}

function getJoyRestCenter(dims: WindowDims): { x: number; y: number } {
  return {
    x: 84,
    y: Math.max(dims.h * 0.62, dims.h - 102),
  }
}

function clampJoyCenter(x: number, y: number, dims: WindowDims): { x: number; y: number } {
  const minCx = 68
  const maxCx = Math.max(minCx, Math.min(dims.w * 0.46 - 16, dims.w - 140))
  const minCy = Math.max(dims.h * 0.54, 180)
  const maxCy = Math.max(minCy, dims.h - 76)
  return {
    x: clamp(x, minCx, maxCx),
    y: clamp(y, minCy, maxCy),
  }
}

function getTouchCoords(touch: TouchLike): { x: number; y: number } | null {
  const x =
    typeof touch.clientX === 'number'
      ? touch.clientX
      : typeof touch.x === 'number'
        ? touch.x
        : typeof touch.pageX === 'number'
          ? touch.pageX
          : null
  const y =
    typeof touch.clientY === 'number'
      ? touch.clientY
      : typeof touch.y === 'number'
        ? touch.y
        : typeof touch.pageY === 'number'
          ? touch.pageY
          : null
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null
  }
  return { x, y }
}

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

function stopTouch(e: TouchEventLike) {
  e.stopPropagation?.()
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
  distanceM: number
  depthM: number
  zoneName: string
  direction: DiveDirection
  paused: boolean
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
  pos: { x: number; z: number }
  yaw: number
  exploredKeys: string[]
  placedArrows: PlacedArrow[]
  inDeadEnd: boolean
  hasComputer: boolean
}

function snapshotFromState(s: DiveState): HudSnapshot {
  return {
    progressPct: s.progressPct,
    distanceM: Math.round(s.totalDistanceM),
    depthM: s.depthM,
    zoneName: s.zoneName,
    direction: s.direction,
    paused: s.paused,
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
    pos: { x: s.pos.x, z: s.pos.z },
    yaw: s.yaw,
    exploredKeys: [...s.exploredKeys],
    placedArrows: [...s.placedArrows],
    inDeadEnd: s.inDeadEnd,
    hasComputer: (s.inventory.computer || 0) > 0,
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
  const [mapExpanded, setMapExpanded] = useState(false)
  const [record, setRecord] = useState<SavedRecord>(() => loadRecord())
  const windowDimsRef = useRef<WindowDims>(readWindowDims())
  const [joyUi, setJoyUi] = useState<JoystickUi>(() => {
    const rest = getJoyRestCenter(windowDimsRef.current)
    return { active: false, cx: rest.x, cy: rest.y, kx: 0, ky: 0 }
  })

  const simRef = useRef<DiveState>(DEFAULT_FALLBACK_SESSION)
  const inputRef = useRef<DiveMoveInput>({ moveX: 0, moveY: 0 })
  const joyTouchIdRef = useRef<number | null>(null)
  const joyCenterRef = useRef<{ x: number; y: number }>(getJoyRestCenter(windowDimsRef.current))
  const lookTouchIdRef = useRef<number | null>(null)
  const lookLastPosRef = useRef<{ x: number; y: number } | null>(null)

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

  const clearInputs = useCallback(() => {
    inputRef.current.moveX = 0
    inputRef.current.moveY = 0
    joyTouchIdRef.current = null
    lookTouchIdRef.current = null
    lookLastPosRef.current = null
    const rest = getJoyRestCenter(windowDimsRef.current)
    joyCenterRef.current = rest
    setJoyUi((prev) =>
      !prev.active && prev.kx === 0 && prev.ky === 0 && prev.cx === rest.x && prev.cy === rest.y
        ? prev
        : { active: false, cx: rest.x, cy: rest.y, kx: 0, ky: 0 },
    )
  }, [])

  const handleHaptic = useCallback((kind: 'light' | 'medium') => {
    try {
      Taro.vibrateShort({ type: kind })
    } catch {
      // ignore unsupported haptic errors
    }
  }, [])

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

  const finishDiveIfNeeded = useCallback(() => {
    const s = simRef.current
    if (s.phase !== 'summary' || !s.outcome) return false
    clearInputs()
    setShowBag(false)
    setMapExpanded(false)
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
  }, [clearInputs])

  const handleHudSync = useCallback(() => {
    setHud(snapshotFromState(simRef.current))
  }, [])

  const handleDiveFinished = useCallback(() => {
    finishDiveIfNeeded()
  }, [finishDiveIfNeeded])

  // Clear held movement whenever phase switches or an event modal interrupts
  useEffect(() => {
    clearInputs()
  }, [phase, clearInputs])

  useEffect(() => {
    if (hud.activeEvent) {
      clearInputs()
    }
  }, [hud.activeEvent, clearInputs])

  useDidHide(() => {
    clearInputs()
  })

  useUnload(() => {
    clearInputs()
  })

  const metrics = useMemo(() => calcLoadoutMetrics(loadout), [loadout])
  const categoryItems = useMemo(
    () => GEAR_ITEMS.filter((item) => item.category === activeCat),
    [activeCat],
  )
  const bagCount = useMemo(
    () => BAG_CONSUMABLES.reduce((sum, id) => sum + (hud.inventory[id] || 0), 0),
    [hud.inventory],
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
    windowDimsRef.current = readWindowDims()
    clearInputs()
    const session = createDiveSession(loadout)
    simRef.current = session
    setHud(snapshotFromState(session))
    setShowBag(false)
    setMapExpanded(false)
    setPhase('diving')
  }, [clearInputs, loadout, metrics])

  const handleTurnBack = useCallback(() => {
    const s = simRef.current
    s.direction = 'return'
    const distXZ = Math.hypot(s.pos.x, s.pos.z)
    s.yaw = distXZ > 0.2 ? Math.atan2(s.pos.x, s.pos.z) : Math.PI
    s.log = '已标记返程并朝向入口湖厅，按住「前进」沿引导绳撤离。'
    handleHaptic('light')
    setHud(snapshotFromState(s))
  }, [handleHaptic])

  const handleTogglePause = useCallback(() => {
    clearInputs()
    const s = simRef.current
    s.paused = !s.paused
    setHud(snapshotFromState(s))
  }, [clearInputs])

  const handleToggleBag = useCallback(() => {
    clearInputs()
    setShowBag((prev) => !prev)
  }, [clearInputs])

  const handleMapExpandChange = useCallback(
    (expanded: boolean) => {
      if (expanded) clearInputs()
      setMapExpanded(expanded)
    },
    [clearInputs],
  )

  const handleEventChoice = useCallback(
    (choice: DiveEventChoice) => {
      const s = simRef.current
      if (choice.requiresGear && (s.inventory[choice.requiresGear] || 0) <= 0) return
      applyEventChoice(s, choice)
      handleHaptic('medium')
      if (!finishDiveIfNeeded()) {
        setHud(snapshotFromState(s))
      }
    },
    [finishDiveIfNeeded, handleHaptic],
  )

  const handleUseBagItem = useCallback(
    (id: GearId) => {
      const s = simRef.current
      if (applyConsumableItem(s, id)) {
        handleHaptic('medium')
        setShowBag(false)
        setHud(snapshotFromState(s))
      }
    },
    [handleHaptic],
  )

  const handleBackToPrep = useCallback(() => {
    clearInputs()
    setShowBag(false)
    setMapExpanded(false)
    setPhase('prep')
  }, [clearInputs])

  const handleUnifiedTouchStart = useCallback((e: TouchEventLike) => {
    const list = e.changedTouches ?? e.touches
    if (!Array.isArray(list) || list.length === 0) return
    const dims = windowDimsRef.current
    for (let i = 0; i < list.length; i++) {
      const touch = list[i]
      if (!touch || typeof touch.identifier !== 'number') continue
      const coords = getTouchCoords(touch)
      if (!coords) continue
      const inJoyZone = coords.x < dims.w * 0.46 && coords.y > dims.h * 0.52
      if (inJoyZone && joyTouchIdRef.current === null) {
        const center = clampJoyCenter(coords.x, coords.y, dims)
        joyTouchIdRef.current = touch.identifier
        joyCenterRef.current = center
        inputRef.current.moveX = 0
        inputRef.current.moveY = 0
        setJoyUi({ active: true, cx: center.x, cy: center.y, kx: 0, ky: 0 })
      } else if (lookTouchIdRef.current === null) {
        lookTouchIdRef.current = touch.identifier
        lookLastPosRef.current = coords
      }
    }
  }, [])

  const handleUnifiedTouchMove = useCallback((e: TouchEventLike) => {
    const list = Array.isArray(e.touches) && e.touches.length > 0 ? e.touches : e.changedTouches
    if (!Array.isArray(list) || list.length === 0) return
    const joyId = joyTouchIdRef.current
    const lookId = lookTouchIdRef.current

    for (let i = 0; i < list.length; i++) {
      const touch = list[i]
      if (!touch || typeof touch.identifier !== 'number') continue
      const id = touch.identifier

      if (joyId !== null && id === joyId) {
        const coords = getTouchCoords(touch)
        if (!coords) continue
        const center = joyCenterRef.current
        const rawDx = coords.x - center.x
        const rawDy = coords.y - center.y
        const dist = Math.hypot(rawDx, rawDy)
        let kx = rawDx
        let ky = rawDy
        if (dist <= JOY_DEADZONE) {
          inputRef.current.moveX = 0
          inputRef.current.moveY = 0
        } else {
          const scale = Math.min(JOY_RADIUS, dist) / dist
          kx = rawDx * scale
          ky = rawDy * scale
          inputRef.current.moveX = kx / JOY_RADIUS
          inputRef.current.moveY = -ky / JOY_RADIUS
        }
        setJoyUi((prev) =>
          prev.active &&
          prev.cx === center.x &&
          prev.cy === center.y &&
          Math.abs(prev.kx - kx) < 0.8 &&
          Math.abs(prev.ky - ky) < 0.8
            ? prev
            : { active: true, cx: center.x, cy: center.y, kx, ky },
        )
      } else if (lookId !== null && id === lookId) {
        const coords = getTouchCoords(touch)
        const prev = lookLastPosRef.current
        if (!coords || !prev) continue
        const dx = coords.x - prev.x
        const dy = coords.y - prev.y
        lookLastPosRef.current = coords
        simRef.current.yaw -= dx * LOOK_SENSITIVITY
        simRef.current.pitch = clamp(
          simRef.current.pitch - dy * LOOK_SENSITIVITY,
          -PITCH_LIMIT_RAD,
          PITCH_LIMIT_RAD,
        )
      }
    }
  }, [])

  const handleUnifiedTouchEndOrCancel = useCallback((e: TouchEventLike) => {
    const changed = Array.isArray(e.changedTouches) ? e.changedTouches : null
    const alive = Array.isArray(e.touches) ? e.touches : null
    if (!changed && !alive) {
      clearInputs()
      return
    }

    const endedIds = new Set<number>()
    if (changed) {
      for (let i = 0; i < changed.length; i++) {
        const id = changed[i]?.identifier
        if (typeof id === 'number') endedIds.add(id)
      }
    }
    const aliveIds = new Set<number>()
    if (alive) {
      for (let i = 0; i < alive.length; i++) {
        const id = alive[i]?.identifier
        if (typeof id === 'number') aliveIds.add(id)
      }
    }

    const joyId = joyTouchIdRef.current
    if (joyId !== null && (endedIds.has(joyId) || (alive !== null && !aliveIds.has(joyId)))) {
      joyTouchIdRef.current = null
      inputRef.current.moveX = 0
      inputRef.current.moveY = 0
      const rest = getJoyRestCenter(windowDimsRef.current)
      joyCenterRef.current = rest
      setJoyUi({ active: false, cx: rest.x, cy: rest.y, kx: 0, ky: 0 })
    }

    const lookId = lookTouchIdRef.current
    if (lookId !== null && (endedIds.has(lookId) || (alive !== null && !aliveIds.has(lookId)))) {
      lookTouchIdRef.current = null
      lookLastPosRef.current = null
    }
  }, [clearInputs])

  const endingInfo = summaryData ? DIVE_ENDINGS[summaryData.outcome] : null
  const isOverweight = metrics.weightKg > RECOMMENDED_MAX_WEIGHT_KG
  const viewportPaused = hud.paused || showBag || mapExpanded
  const gestureActive = phase === 'diving' && !viewportPaused && !hud.activeEvent

  return (
    <View className="relative flex h-screen w-full flex-col overflow-hidden bg-[#071317] text-[#f2fbfc]">
      {/* ========== UNCONDITIONAL FULL-BLEED 3D VIEWPORT (FRAME 1) ========== */}
      <View className="absolute inset-0 z-0">
        <Cave3DViewport
          simRef={simRef}
          inputRef={inputRef}
          phase={phase}
          paused={viewportPaused}
          onHudSync={handleHudSync}
          onDiveFinished={handleDiveFinished}
          onHaptic={handleHaptic}
        />
      </View>

      {/* Unified dual-touch gesture layer (left joystick + right camera look concurrently) */}
      {gestureActive ? (
        <View
          className="cave-gesture-layer absolute inset-0 z-[5]"
          catchMove
          onTouchStart={handleUnifiedTouchStart}
          onTouchMove={handleUnifiedTouchMove}
          onTouchEnd={handleUnifiedTouchEndOrCancel}
          onTouchCancel={handleUnifiedTouchEndOrCancel}
        />
      ) : null}

      {/* Floating translucent 360° virtual joystick visual */}
      {gestureActive ? (
        <View
          className={joyUi.active ? 'cave-joy-ring is-active absolute z-[6]' : 'cave-joy-ring absolute z-[6]'}
          style={{
            left: `${joyUi.cx - JOY_RING_SIZE / 2}px`,
            top: `${joyUi.cy - JOY_RING_SIZE / 2}px`,
            width: `${JOY_RING_SIZE}px`,
            height: `${JOY_RING_SIZE}px`,
            pointerEvents: 'none',
          }}
        >
          <View className="cave-joy-tick cave-joy-tick-up" />
          <View className="cave-joy-tick cave-joy-tick-down" />
          <View className="cave-joy-tick cave-joy-tick-left" />
          <View className="cave-joy-tick cave-joy-tick-right" />
          <View
            className={joyUi.active ? 'cave-joy-knob is-active absolute' : 'cave-joy-knob absolute'}
            style={{
              left: `${JOY_RING_SIZE / 2 - JOY_KNOB_SIZE / 2 + joyUi.kx}px`,
              top: `${JOY_RING_SIZE / 2 - JOY_KNOB_SIZE / 2 + joyUi.ky}px`,
              width: `${JOY_KNOB_SIZE}px`,
              height: `${JOY_KNOB_SIZE}px`,
            }}
          />
        </View>
      ) : null}

      {/* Light translucent scrim over live 3D lake entrance in prep/summary for crisp text */}
      {phase !== 'diving' ? (
        <View
          className="absolute inset-0 z-[1]"
          style={{
            pointerEvents: 'none',
            backgroundImage:
              'linear-gradient(180deg, rgba(4,12,16,0.40) 0%, rgba(5,14,18,0.66) 44%, rgba(4,11,15,0.88) 100%)',
          }}
        />
      ) : null}

      {/* ========== FOREGROUND CONTENT LAYER (UNCONDITIONAL CustomNavSpace) ========== */}
      <View
        className="relative z-10 flex min-h-0 flex-1 flex-col"
        style={{ pointerEvents: phase === 'diving' ? 'none' : 'auto' }}
      >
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
                className="rounded-md border border-[#2ee6d6]/50 bg-[#102c34]/75 px-2.5 py-1.5"
                onClick={() => setShowHydro((prev) => !prev)}
              >
                <Text className="block text-xs font-semibold text-[#2ee6d6]">
                  {showHydro ? '收起洞况 ▲' : '水文洞况 ▼'}
                </Text>
              </View>
            </View>

            {showHydro ? (
              <View className="cave-fade-up mb-2.5 rounded-xl border border-[#2ee6d6]/30 bg-[#09181e]/82 px-3 py-2.5">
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
                  游抵尽头「钟乳天窗出口」冲出水面直接通关；若余气触及三分法则红线，也可随时折返入口湖厅安全撤离。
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
            <View className="mb-2 flex flex-row items-center rounded-xl border border-cyan-100/20 bg-[#08161c]/78 px-3 py-2.5">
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
            <View className="mb-2.5 flex flex-row items-center justify-between gap-1.5 rounded-lg border border-cyan-100/15 bg-[#08161c]/72 px-2.5 py-1.5">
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
                        ? 'flex flex-1 items-center justify-center rounded-md border border-[#2ee6d6] bg-[#12383e]/90 px-1 py-2'
                        : 'flex flex-1 items-center justify-center rounded-md border border-cyan-100/15 bg-[#09171d]/76 px-1 py-2'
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
                            ? 'flex flex-row items-center gap-2.5 rounded-xl border border-[#2ee6d6]/50 bg-[#0d1b21]/84 p-2.5'
                            : 'flex flex-row items-center gap-2.5 rounded-xl border border-cyan-100/15 bg-[#0d1b21]/78 p-2.5'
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
                    'linear-gradient(180deg, rgba(5,14,18,0) 0%, rgba(5,14,18,0.88) 100%)',
                  pointerEvents: 'none',
                }}
              />
            </View>

            {/* Fixed Bottom Action Bar */}
            <View className="flex flex-col gap-2 border-t border-cyan-100/15 bg-[#050e12]/84 pb-5 pt-2">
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
                    必备安全装备齐全 · 左下摇杆移动，右侧划屏环顾
                  </Text>
                </View>
              )}

              <View className="flex flex-row gap-2.5">
                <Button
                  className="h-11 flex-1 rounded-lg border border-cyan-100/25 bg-[#0e1e24]/90 text-sm font-semibold text-cyan-50"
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

        {/* ----- PHASE 2: REAL-TIME 3D FIRST-PERSON DIVE HUD ----- */}
        {phase === 'diving' ? (
          <View className="flex min-h-0 flex-1 flex-col px-2.5 pb-4">
            {/* Compact Frosted Top HUD */}
            <View
              className="mt-1 flex flex-col gap-1.5 rounded-xl border border-cyan-100/20 bg-[#061218]/80 p-2"
              style={{ pointerEvents: 'auto' }}
              onTouchStart={stopTouch}
              onTouchMove={stopTouch}
              onTouchEnd={stopTouch}
            >
              <View className="flex flex-row items-center justify-between gap-2">
                <View className="flex min-w-0 flex-1 flex-row items-center gap-1.5">
                  <Text
                    className={
                      hud.direction === 'return'
                        ? 'block shrink-0 rounded border border-[#f5c451] bg-[#f5c451] px-1.5 py-0.5 text-xs font-bold text-[#041316]'
                        : 'block shrink-0 rounded border border-[#2ee6d6]/50 bg-[#2ee6d6]/20 px-1.5 py-0.5 text-xs font-bold text-[#f2fbfc]'
                    }
                  >
                    {hud.direction === 'return' ? '返程' : '深入'}
                  </Text>
                  <Text className="block min-w-0 flex-1 truncate text-sm font-bold text-[#f2fbfc]">
                    {hud.zoneName}
                  </Text>
                </View>
                <View className="flex shrink-0 flex-row items-center gap-2">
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

              {/* 4 Segmented Vitals */}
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

              {/* Progress / Distance Readout */}
              <View className="flex flex-row items-center justify-between gap-2">
                <Text className="cave-tabular block text-xs font-medium text-cyan-50/90">
                  {hud.direction === 'outbound'
                    ? `纵深 ${Math.round(hud.progressPct)}% · 目标天窗出口`
                    : `撤离返程 ${Math.round(100 - hud.progressPct)}% · 累计 ${hud.distanceM}m`}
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
            <View
              className="mt-1.5 flex flex-row items-center gap-1.5 rounded-md border border-cyan-100/15 bg-[#061218]/78 px-2.5 py-1"
              style={{ pointerEvents: 'auto' }}
              onTouchStart={stopTouch}
              onTouchMove={stopTouch}
              onTouchEnd={stopTouch}
            >
              <View className="h-3 w-0.5 shrink-0 rounded bg-[#2ee6d6]" />
              <Text className="block whitespace-nowrap text-xs font-bold text-[#2ee6d6]">记录</Text>
              <Text className="block min-w-0 flex-1 truncate text-xs text-cyan-50">{hud.log}</Text>
            </View>

            {/* Banners (left) + Fog-of-war WristMinimap (top-right, non-overlapping) */}
            <View className="mt-1.5 flex flex-row items-start justify-between gap-2">
              <View className="flex min-w-0 flex-1 flex-col gap-1.5">
                {hud.direction === 'outbound' && hud.airPct <= 68 && !hud.activeEvent ? (
                  <View
                    className="cave-pulse rounded-md border border-[#f5c451]/65 bg-[#f5c451]/20 px-2.5 py-1.5"
                    style={{ pointerEvents: 'auto' }}
                    onTouchStart={stopTouch}
                    onTouchMove={stopTouch}
                    onTouchEnd={stopTouch}
                    onClick={handleTurnBack}
                  >
                    <Text className="block text-xs font-bold leading-4 text-[#f5c451]">
                      余气触及 2/3 折返线 · 点击转向返回湖厅 ›
                    </Text>
                  </View>
                ) : null}

                {hud.inDeadEnd && !hud.activeEvent ? (
                  <View
                    className="rounded-md border border-red-400/55 bg-red-950/65 px-2.5 py-1.5"
                    style={{ pointerEvents: 'auto' }}
                  >
                    <Text className="block text-xs font-bold leading-4 text-red-200">
                      塌方死胡同 · 请转身沿来路退回岔口
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="shrink-0">
                <WristMinimap
                  exploredKeys={hud.exploredKeys}
                  pos={hud.pos}
                  yaw={hud.yaw}
                  placedArrows={hud.placedArrows}
                  hasComputer={hud.hasComputer}
                  airPct={hud.airPct}
                  direction={hud.direction}
                  depthM={hud.depthM}
                  zoneName={hud.zoneName}
                  onToggleExpand={handleMapExpandChange}
                />
              </View>
            </View>

            {/* Open Touch-Look 3D Viewport */}
            <View className="min-h-0 flex-1" />

            {/* Bottom Right Actions (left bottom reserved for floating translucent joystick) */}
            <View className="flex flex-row items-end justify-end pb-1">
              <View
                className="flex flex-col items-end gap-2"
                style={{ pointerEvents: 'auto' }}
                onTouchStart={stopTouch}
                onTouchMove={stopTouch}
                onTouchEnd={stopTouch}
                onTouchCancel={stopTouch}
              >
                {hud.direction === 'outbound' ? (
                  <View
                    className="rounded-lg border border-[#f5c451]/60 bg-[#3a240c]/82 px-3 py-2"
                    onClick={handleTurnBack}
                  >
                    <Text className="block whitespace-nowrap text-xs font-bold text-[#f5c451]">
                      ↩ 标记返程
                    </Text>
                  </View>
                ) : (
                  <View className="rounded-lg border border-[#f5c451]/45 bg-[#3a240c]/65 px-3 py-2">
                    <Text className="block whitespace-nowrap text-xs font-bold text-[#f5c451]">
                      返程撤离中
                    </Text>
                  </View>
                )}

                <View
                  className={
                    showBag
                      ? 'relative flex h-12 min-w-[78px] items-center justify-center rounded-xl border border-[#2ee6d6] bg-[#164448]/95 px-3'
                      : 'relative flex h-12 min-w-[78px] items-center justify-center rounded-xl border border-[#2ee6d6]/50 bg-[#0a2229]/88 px-3'
                  }
                  onClick={handleToggleBag}
                >
                  <Text className="block whitespace-nowrap text-xs font-bold text-[#f2fbfc]">
                    装备
                  </Text>
                  {bagCount > 0 ? (
                    <View className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border border-[#041316] bg-[#2ee6d6] px-1">
                      <Text className="cave-tabular block text-xs font-extrabold leading-none text-[#041316]">
                        {String(bagCount)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text className="block whitespace-nowrap text-right text-xs text-cyan-100/70">
                  左摇杆移 / 右划屏看
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* ----- PHASE 3: ROUND-TRIP SUMMARY ----- */}
        {phase === 'summary' && summaryData && endingInfo ? (
          <View className="flex min-h-0 flex-1 flex-col px-3.5 pb-5">
            <ScrollView scrollY className="min-h-0 w-full flex-1">
              <View className="cave-fade-up mt-2 flex flex-col gap-3 rounded-2xl border border-[#2ee6d6]/35 bg-[#08161c]/86 p-4">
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
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/86 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">最远潜深</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#f2fbfc]">
                      {`${summaryData.maxDepthM}m`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/86 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">往返总程</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#f2fbfc]">
                      {`${summaryData.distanceM}m`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/86 px-3 py-2.5">
                    <Text className="block text-xs text-cyan-100/70">出水余气</Text>
                    <Text className="cave-tabular block text-lg font-bold text-[#2ee6d6]">
                      {`${summaryData.airLeftBar} bar`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-cyan-100/15 bg-[#0c1e26]/86 px-3 py-2.5">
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
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#02080c]/70 p-5"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
        >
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
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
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
                    <Image
                      src={def.icon}
                      mode="aspectFit"
                      className="h-10 w-10 shrink-0 rounded-md bg-[#0b1519]"
                    />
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
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#02080c]/70 p-5"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
        >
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
