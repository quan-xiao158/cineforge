import { Image, ScrollView, Text, View } from '@tarojs/components'
import Taro, { useDidHide, useLoad, useShareAppMessage, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { Cave3DViewport } from '@/components/Cave3DViewport'
import { WristMinimap } from '@/components/WristMinimap'
import {
  CAVE_MAPS,
  DEFAULT_CAVE_MAP_ID,
  getCaveMap,
  type CaveMapId,
} from '@/game/cave-maps'
import {
  ALL_ENDING_IDS,
  DIVE_ENDINGS,
  GEAR_CATEGORIES,
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
  type DiveOutcomeId,
  type GearCategory,
  type GearId,
} from '@/game/cave-data'
import {
  applyConsumableItem,
  calcLoadoutMetrics,
  clamp,
  createDefaultLoadout,
  createDiveSession,
  createEmptyLoadout,
  performDiveAction,
  type ActiveCrisisState,
  type DiveDirection,
  type DiveMoveInput,
  type DiveQuickAction,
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

type QuickActionItem = {
  action: DiveQuickAction
  label: string
  urgent: boolean
  tone: 'cyan' | 'amber' | 'emerald' | 'red'
}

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
  const minCx = 56
  const maxCx = Math.max(minCx, Math.min(dims.w * 0.46 - 16, dims.w - 140))
  const minCy = Math.max(dims.h * 0.54, 180)
  const maxCy = Math.max(minCy, dims.h - 56)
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

function renderStars(difficulty: number): string {
  return '★'.repeat(Math.max(1, Math.min(5, difficulty)))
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
  mapId: CaveMapId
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
  inventory: GearLoadout
  reachedCathedral: boolean
  pos: { x: number; z: number }
  yaw: number
  exploredKeys: string[]
  placedArrows: PlacedArrow[]
  inDeadEnd: boolean
  nearFalseExit: boolean
  hasComputer: boolean
  crisis: ActiveCrisisState
}

function snapshotFromState(s: DiveState): HudSnapshot {
  return {
    mapId: s.mapId,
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
    inventory: { ...s.inventory },
    reachedCathedral: s.reachedCathedral,
    pos: { x: s.pos.x, z: s.pos.z },
    yaw: s.yaw,
    exploredKeys: [...s.exploredKeys],
    placedArrows: [...s.placedArrows],
    inDeadEnd: s.inDeadEnd,
    nearFalseExit: s.nearFalseExit,
    hasComputer: (s.inventory.computer || 0) > 0,
    crisis: {
      ...s.crisis,
      currentVec: { ...s.crisis.currentVec },
      tangleAnchorPos: s.crisis.tangleAnchorPos ? { ...s.crisis.tangleAnchorPos } : null,
    },
  }
}

const DEFAULT_FALLBACK_SESSION = createDiveSession(
  createDefaultLoadout('reel'),
  DEFAULT_CAVE_MAP_ID,
)
const BAG_CONSUMABLES: GearId[] = ['tank_pony', 'gel', 'glowstick', 'arrows', 'light_backup']

export default function Index() {
  const [phase, setPhase] = useState<PagePhase>('prep')
  const [selectedMapId, setSelectedMapId] = useState<CaveMapId>(DEFAULT_CAVE_MAP_ID)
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
    mapId: CaveMapId
    outcome: DiveOutcomeId
    maxDepthM: number
    distanceM: number
    airLeftBar: number
    elapsedSec: number
    reachedCathedral: boolean
    logs: string[]
  } | null>(null)

  const selectedMap = useMemo(() => getCaveMap(selectedMapId), [selectedMapId])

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
      const nextLoadout = createDefaultLoadout(id)
      setLoadout(nextLoadout)
      const preview = createDiveSession(nextLoadout, selectedMapId)
      simRef.current = preview
      setHud(snapshotFromState(preview))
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
      mapId: s.mapId,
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

  useEffect(() => {
    clearInputs()
  }, [phase, clearInputs])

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

  const quickActions = useMemo<QuickActionItem[]>(() => {
    const items: QuickActionItem[] = []
    if (hud.crisis.tangled && (hud.inventory.knife || 0) > 0) {
      items.push({ action: 'cut_tangle', label: '挥刀割绳', urgent: true, tone: 'red' })
    }
    if (hud.crisis.valveFreeflow) {
      if ((hud.inventory.reg_backup || 0) > 0) {
        items.push({ action: 'use_backup_reg', label: '切备用阀', urgent: true, tone: 'red' })
      } else {
        items.push({ action: 'sip_valve', label: '控气缓阀', urgent: true, tone: 'amber' })
      }
    }
    if (hud.crisis.lightFault !== 'ok') {
      if ((hud.inventory.light_backup || 0) > 0) {
        items.push({
          action: 'switch_backup_light',
          label: '切副灯',
          urgent: true,
          tone: 'cyan',
        })
      }
      if ((hud.inventory.glowstick || 0) > 0) {
        items.push({
          action: 'snap_glowstick',
          label: '掰荧光棒',
          urgent: hud.crisis.lightFault === 'blackout',
          tone: 'emerald',
        })
      }
      if (hud.crisis.lightFault === 'blackout') {
        items.push({
          action: 'tap_main_light',
          label: '拍灯头',
          urgent: false,
          tone: 'amber',
        })
      }
    }
    if (hud.airPct <= 48 && (hud.inventory.tank_pony || 0) > 0) {
      items.push({ action: 'use_pony_tank', label: '切备用瓶', urgent: hud.airPct <= 30, tone: 'cyan' })
    }
    if ((hud.stamina <= 42 || hud.warmth <= 55) && (hud.inventory.gel || 0) > 0) {
      items.push({ action: 'use_gel', label: '吸能量胶', urgent: hud.warmth <= 38, tone: 'emerald' })
    }
    if ((hud.inventory.arrows || 0) > 0) {
      items.push({ action: 'place_arrow', label: '扣箭标', urgent: false, tone: 'cyan' })
    }
    return items
  }, [hud.airPct, hud.crisis.lightFault, hud.crisis.tangled, hud.crisis.valveFreeflow, hud.inventory, hud.stamina, hud.warmth])

  const handleSelectMap = useCallback(
    (mapId: CaveMapId) => {
      if (mapId === selectedMapId) return
      setSelectedMapId(mapId)
      const preview = createDiveSession(loadout, mapId)
      simRef.current = preview
      setHud(snapshotFromState(preview))
      handleHaptic('light')
    },
    [handleHaptic, loadout, selectedMapId],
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
    const session = createDiveSession(loadout, selectedMapId)
    simRef.current = session
    setHud(snapshotFromState(session))
    setShowBag(false)
    setMapExpanded(false)
    setPhase('diving')
  }, [clearInputs, loadout, metrics, selectedMapId])

  const handleTurnBack = useCallback(() => {
    const s = simRef.current
    s.direction = 'return'
    const dx = s.pos.x - selectedMap.startPos.x
    const dz = s.pos.z - selectedMap.startPos.z
    s.yaw = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : Math.PI
    s.log = `已标记返程并朝向${selectedMap.name}入口，推摇杆撤离。`
    handleHaptic('light')
    setHud(snapshotFromState(s))
  }, [handleHaptic, selectedMap.name, selectedMap.startPos.x, selectedMap.startPos.z])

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

  const handleQuickAction = useCallback(
    (action: DiveQuickAction) => {
      if (performDiveAction(simRef.current, action, handleHaptic)) {
        setHud(snapshotFromState(simRef.current))
      }
    },
    [handleHaptic],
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
    const preview = createDiveSession(loadout, selectedMapId)
    simRef.current = preview
    setHud(snapshotFromState(preview))
    setPhase('prep')
  }, [clearInputs, loadout, selectedMapId])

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

  const handleUnifiedTouchEndOrCancel = useCallback(
    (e: TouchEventLike) => {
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
    },
    [clearInputs],
  )

  const summaryMap = summaryData ? getCaveMap(summaryData.mapId) : selectedMap
  const endingInfo = summaryData ? DIVE_ENDINGS[summaryData.outcome] : null
  const isOverweight = metrics.weightKg > RECOMMENDED_MAX_WEIGHT_KG
  const viewportPaused = hud.paused || showBag || mapExpanded
  const gestureActive = phase === 'diving' && !viewportPaused
  const isUrgentHint =
    hud.crisis.tangled || hud.crisis.valveFreeflow || hud.crisis.lightFault === 'blackout'
  const isThirdsHint = hud.crisis.crisisHint.includes('三分') && hud.direction === 'outbound'

  return (
    <View className="relative flex h-screen w-full flex-col overflow-hidden bg-[#071317] text-[#f2fbfc]">
      {/* ========== UNCONDITIONAL FULL-BLEED 3D VIEWPORT (FRAME 1) ========== */}
      <View className="absolute inset-0 z-0">
        <Cave3DViewport
          simRef={simRef}
          inputRef={inputRef}
          mapId={selectedMapId}
          phase={phase}
          paused={viewportPaused}
          onHudSync={handleHudSync}
          onDiveFinished={handleDiveFinished}
          onHaptic={handleHaptic}
        />
      </View>

      {/* Light translucent scrim over live 3D entrance in prep/summary for crisp text */}
      {phase !== 'diving' ? (
        <View
          className="absolute inset-0 z-[1]"
          style={{
            pointerEvents: 'none',
            backgroundImage:
              'linear-gradient(180deg, rgba(4,12,16,0.34) 0%, rgba(5,14,18,0.62) 46%, rgba(4,11,15,0.88) 100%)',
          }}
        />
      ) : null}

      {/* Non-blocking CSS sensory layer driven directly by live DiveState.crisis */}
      {phase === 'diving' ? (
        <View className="absolute inset-0 z-[4] overflow-hidden" style={{ pointerEvents: 'none' }}>
          {hud.crisis.siltIntensity > 0.08 ? (
            <View
              className="absolute inset-0"
              style={{
                opacity: Math.min(0.68, hud.crisis.siltIntensity * 0.72),
                backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 28%, ${selectedMap.theme.siltHex} 100%)`,
              }}
            />
          ) : null}

          {hud.crisis.sulfideLevel > 0.08 ? (
            <View
              className="absolute inset-0"
              style={{
                opacity: Math.min(0.42, hud.crisis.sulfideLevel * 0.45),
                backgroundImage:
                  'linear-gradient(180deg, rgba(226,240,235,0) 20%, rgba(210,232,226,0.72) 60%, rgba(196,220,214,0.88) 100%)',
              }}
            />
          ) : null}

          {hud.crisis.haloclineLevel > 0.05 ? (
            <View
              className="cave-halocline-band absolute left-0 right-0"
              style={{
                top: '30%',
                height: '24%',
                opacity: Math.min(0.75, hud.crisis.haloclineLevel * 0.8),
              }}
            />
          ) : null}

          {hud.crisis.squeezePressure > 0.25 ? (
            <View
              className="absolute inset-0"
              style={{
                opacity: Math.min(0.7, (hud.crisis.squeezePressure - 0.25) * 0.9),
                backgroundImage:
                  'linear-gradient(180deg, rgba(2,6,8,0.82) 0%, rgba(2,6,8,0) 24%, rgba(2,6,8,0) 76%, rgba(2,6,8,0.82) 100%)',
              }}
            />
          ) : null}

          {hud.crisis.frostLevel > 0.04 ? (
            <View
              className="absolute inset-0"
              style={{
                opacity: Math.min(0.8, hud.crisis.frostLevel * 0.85),
                backgroundImage:
                  'radial-gradient(circle at 50% 50%, rgba(125,211,252,0) 42%, rgba(56,189,248,0.68) 100%)',
              }}
            />
          ) : null}

          {hud.crisis.panicLevel > 0.18 ? (
            <View
              className="cave-pulse absolute inset-0"
              style={{
                opacity: Math.min(0.75, hud.crisis.panicLevel * 0.82),
                backgroundImage:
                  'radial-gradient(circle at 50% 50%, rgba(239,68,68,0) 46%, rgba(220,38,38,0.72) 100%)',
              }}
            />
          ) : null}
        </View>
      ) : null}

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

      {/* ========== FOREGROUND CONTENT LAYER (UNCONDITIONAL CustomNavSpace) ========== */}
      <View
        className="relative z-10 flex min-h-0 flex-1 flex-col"
        style={{ pointerEvents: phase === 'diving' ? 'none' : 'auto' }}
      >
        <CustomNavSpace />

        {/* ----- PHASE 1: DIVE PREP + 4-CAVE SELECTOR ----- */}
        {phase === 'prep' ? (
          <View className="flex min-h-0 flex-1 flex-col px-3.5">
            <View className="flex flex-row items-end justify-between pb-2 pt-1">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5 pr-2">
                <View className="flex flex-row items-center gap-1.5">
                  <View className="h-1.5 w-1.5 shrink-0 rounded-xs bg-[#2ee6d6]" />
                  <Text className="block truncate text-xs text-cyan-100/85">
                    {`${selectedMap.regionLabel} · ${selectedMap.waterTempLabel}`}
                  </Text>
                </View>
                <Text className="block truncate text-2xl font-bold leading-8 text-[#f2fbfc]">
                  下潜整备
                </Text>
              </View>
              <View
                className="shrink-0 rounded-md border border-[#2ee6d6]/50 bg-[#102c34]/78 px-2.5 py-1.5"
                onClick={() => setShowHydro((prev) => !prev)}
              >
                <Text className="block whitespace-nowrap text-xs font-semibold text-[#2ee6d6]">
                  {showHydro ? '收起洞况 ▲' : '水文洞况 ▼'}
                </Text>
              </View>
            </View>

            {/* Horizontal 4-Cave Real-World Map Selector */}
            <ScrollView scrollX enableFlex className="mb-2 w-full whitespace-nowrap">
              <View className="flex flex-row gap-2 pb-1">
                {CAVE_MAPS.map((cave) => {
                  const active = cave.id === selectedMapId
                  return (
                    <View
                      key={cave.id}
                      className={
                        active
                          ? 'flex w-[156px] shrink-0 flex-col gap-1 rounded-xl border border-[#2ee6d6] bg-[#0f343b]/86 px-2.5 py-2'
                          : 'flex w-[156px] shrink-0 flex-col gap-1 rounded-xl border border-cyan-100/18 bg-[#08161c]/74 px-2.5 py-2'
                      }
                      onClick={() => handleSelectMap(cave.id)}
                    >
                      <View className="flex flex-row items-center justify-between gap-1">
                        <Text className="block truncate text-xs text-cyan-100/75">
                          {cave.regionLabel}
                        </Text>
                        <Text className="block shrink-0 text-xs font-bold text-[#f5c451]">
                          {renderStars(cave.difficulty)}
                        </Text>
                      </View>
                      <Text className="block truncate text-sm font-bold text-[#f2fbfc]">
                        {cave.name}
                      </Text>
                      <View className="flex flex-row items-center justify-between gap-1">
                        <Text className="cave-tabular block whitespace-nowrap text-xs text-cyan-100/80">
                          {`${cave.depthRangeLabel} · ${cave.waterTempLabel}`}
                        </Text>
                      </View>
                      <View className="flex flex-row items-center gap-1">
                        <Text
                          className={
                            active
                              ? 'block truncate rounded bg-[#2ee6d6]/20 px-1.5 py-0.5 text-xs font-medium text-[#2ee6d6]'
                              : 'block truncate rounded bg-white/8 px-1.5 py-0.5 text-xs text-cyan-100/75'
                          }
                        >
                          {cave.tags[0] ?? '实景穿梭'}
                        </Text>
                      </View>
                    </View>
                  )
                })}
              </View>
            </ScrollView>

            {showHydro ? (
              <View className="cave-fade-up mb-2 rounded-xl border border-[#2ee6d6]/30 bg-[#09181e]/86 px-3 py-2">
                <View className="mb-1 flex flex-row justify-between">
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-cyan-100/65">水温</Text>
                    <Text className="block text-sm font-bold text-[#f2fbfc]">
                      {selectedMap.waterTempLabel}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-cyan-100/65">潜深范围</Text>
                    <Text className="block text-sm font-bold text-[#f2fbfc]">
                      {selectedMap.depthRangeLabel}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-cyan-100/65">危险等级</Text>
                    <Text className="block text-sm font-bold text-[#f5c451]">
                      {renderStars(selectedMap.difficulty)}
                    </Text>
                  </View>
                </View>
                <Text className="block text-xs leading-4 text-cyan-100/85">
                  {selectedMap.summary}
                </Text>
                <Text className="mt-1 block text-xs leading-4 text-[#f5c451]">
                  {`提示：${selectedMap.hazardTip}`}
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
            <View className="mb-2 flex flex-row items-center rounded-xl border border-cyan-100/20 bg-[#08161c]/78 px-3 py-2">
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
            <View className="mb-2 flex flex-row items-center justify-between gap-1.5 rounded-lg border border-cyan-100/15 bg-[#08161c]/72 px-2.5 py-1.5">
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
            <View className="mb-2 flex flex-row gap-1.5">
              {GEAR_CATEGORIES.map((cat) => {
                const isActive = cat.id === activeCat
                return (
                  <View
                    key={cat.id}
                    className={
                      isActive
                        ? 'flex flex-1 items-center justify-center rounded-md border border-[#2ee6d6] bg-[#12383e]/90 px-1 py-1.5'
                        : 'flex flex-1 items-center justify-center rounded-md border border-cyan-100/15 bg-[#09171d]/76 px-1 py-1.5'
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
                    {`就绪 · ${selectedMap.name} · 左下摇杆移 / 右划屏看`}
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

        {/* ----- PHASE 2: REAL-TIME 3D FIRST-PERSON DIVE HUD (ZERO BLOCKING POPUPS) ----- */}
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

            {/* Non-blocking live crisis hint pill (left) + Fog-of-war WristMinimap (top-right) */}
            <View className="mt-1.5 flex flex-row items-start justify-between gap-2">
              <View className="flex min-w-0 flex-1 flex-col gap-1.5">
                {hud.crisis.crisisHint ? (
                  <View
                    className={
                      isUrgentHint
                        ? 'cave-quick-urgent rounded-md border border-red-400/75 bg-[#3c1216]/85 px-2.5 py-1.5'
                        : hud.nearFalseExit
                          ? 'rounded-md border border-amber-300/75 bg-[#3a240c]/85 px-2.5 py-1.5'
                          : 'rounded-md border border-[#f5c451]/65 bg-[#35200c]/78 px-2.5 py-1.5'
                    }
                    style={{ pointerEvents: isThirdsHint ? 'auto' : 'none' }}
                    onTouchStart={isThirdsHint ? stopTouch : undefined}
                    onTouchMove={isThirdsHint ? stopTouch : undefined}
                    onTouchEnd={isThirdsHint ? stopTouch : undefined}
                    onClick={isThirdsHint ? handleTurnBack : undefined}
                  >
                    <Text
                      className={
                        isUrgentHint
                          ? 'block text-xs font-bold leading-4 text-red-100'
                          : 'block text-xs font-bold leading-4 text-amber-200'
                      }
                    >
                      {hud.crisis.crisisHint}
                    </Text>
                  </View>
                ) : null}

                {hud.crisis.tangled && (hud.inventory.knife || 0) <= 0 ? (
                  <View className="rounded-md border border-amber-300/55 bg-[#0a1d24]/82 px-2.5 py-1">
                    <Text className="cave-tabular block text-xs font-bold text-amber-200">
                      {`左右摆杆挣脱 ${Math.round(hud.crisis.tangleEscapeProgress * 100)}%`}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="shrink-0">
                <WristMinimap
                  map={selectedMap}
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

            {/* Bottom Right Quick Actions + Return Cue + Gear Bag */}
            <View className="flex flex-row items-end justify-end pb-1">
              <View
                className="flex max-w-[204px] flex-col items-end gap-2"
                style={{ pointerEvents: 'auto' }}
                onTouchStart={stopTouch}
                onTouchMove={stopTouch}
                onTouchEnd={stopTouch}
                onTouchCancel={stopTouch}
              >
                {quickActions.length > 0 ? (
                  <View className="flex flex-row flex-wrap justify-end gap-1.5">
                    {quickActions.map((qa) => {
                      const boxCls =
                        qa.tone === 'red'
                          ? 'border-red-400/80 bg-[#421317]/90'
                          : qa.tone === 'amber'
                            ? 'border-[#f5c451]/75 bg-[#3e260c]/88'
                            : qa.tone === 'emerald'
                              ? 'border-[#34d399]/75 bg-[#0a3629]/88'
                              : 'border-[#2ee6d6]/75 bg-[#0c3138]/88'
                      const txtCls =
                        qa.tone === 'red'
                          ? 'text-red-100'
                          : qa.tone === 'amber'
                            ? 'text-[#f5c451]'
                            : qa.tone === 'emerald'
                              ? 'text-[#6ee7b7]'
                              : 'text-[#bff8ff]'
                      return (
                        <View
                          key={qa.action}
                          className={
                            qa.urgent
                              ? `cave-quick-urgent rounded-lg border px-2.5 py-1.5 ${boxCls}`
                              : `cave-quick-action rounded-lg border px-2.5 py-1.5 ${boxCls}`
                          }
                          onClick={() => handleQuickAction(qa.action)}
                        >
                          <Text className={`block whitespace-nowrap text-xs font-bold ${txtCls}`}>
                            {qa.label}
                          </Text>
                        </View>
                      )
                    })}
                  </View>
                ) : null}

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

        {/* ----- PHASE 3: SUMMARY ----- */}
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
                  <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Text className="block truncate text-xs font-semibold text-[#2ee6d6]">
                      {`${summaryMap.regionLabel} · ${summaryMap.name}`}
                    </Text>
                    <Text className="block text-xl font-bold text-[#f2fbfc]">
                      {endingInfo.title}
                    </Text>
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

                <View className="mt-1 flex flex-row gap-2.5">
                  <Button
                    className="h-11 flex-1 rounded-lg border border-cyan-100/25 bg-[#0e1e24]/95 text-sm font-semibold text-cyan-50"
                    onClick={handleBackToPrep}
                  >
                    切换溶洞/整备
                  </Button>
                  <Button
                    className="h-11 flex-1 rounded-lg border border-[#2ee6d6] bg-[#2ee6d6] text-base font-bold text-[#041316]"
                    onClick={handleStartDive}
                  >
                    再潜此洞
                  </Button>
                </View>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </View>

      {/* ========== NON-EVENT MODALS (BAG / PAUSE) ========== */}
      {phase === 'diving' && showBag ? (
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

      {phase === 'diving' && hud.paused && !showBag ? (
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#02080c]/70 p-5"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
        >
          <View className="cave-fade-up flex w-full flex-col gap-3 rounded-xl border border-[#2ee6d6]/45 bg-[#08161c]/95 p-4">
            <Text className="block text-lg font-bold text-[#f2fbfc]">已暂停潜行</Text>
            <Text className="block text-sm text-cyan-50/85">
              {`${selectedMap.name} · 水深 ${hud.depthM.toFixed(1)}m · 余气 ${hud.airPct}%`}
            </Text>
            <View className="flex flex-row gap-2.5">
              <Button
                className="h-11 flex-1 rounded-lg border border-cyan-100/25 bg-[#0e1e24]/95 text-sm font-semibold text-cyan-50"
                onClick={handleBackToPrep}
              >
                切换/返整备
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
