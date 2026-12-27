import { Image, ScrollView, Text, View } from '@tarojs/components'
import Taro, { useDidHide, useLoad, useShareAppMessage, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AOTAI_ASSETS } from '@/assets/manifest'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { Aotai3DViewport } from '@/components/Aotai3DViewport'
import { AlpineGpsMap } from '@/components/AlpineGpsMap'
import { disposeSfx, isSfxMuted, playTrekSfx, setSfxMuted, type SfxKey } from '@/lib/aotai-sfx'
import {
  ALL_ENDING_IDS,
  AOTAI_ALBUM_CARDS,
  DAYLIGHT_LABELS,
  GEAR_CATEGORIES,
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
  RESERVE_COMPLIANCE_NOTICE,
  STARTER_BONUSES,
  TREK_ENDINGS,
  WEATHER_LABELS,
  evaluateExpeditionBadge,
  type DaylightPeriod,
  type ExpeditionBadge,
  type GearCategory,
  type GearId,
  type PersistedAlbumStore,
  type TrekEvent,
  type TrekEventChoice,
  type TrekOutcomeId,
  type WeatherKind,
} from '@/game/aotai-data'
import { AOTAI_CAMPS } from '@/game/aotai-map'
import {
  applyCampAction,
  applyConsumableItem,
  applyEventChoice,
  calcLoadoutMetrics,
  canCampHere,
  completeSummitSummary,
  createDefaultLoadout,
  createEmptyLoadout,
  createTrekSession,
  cyclePaceMode,
  formatClock,
  getActiveGearSynergies,
  getGpsGuidance,
  getMoistureHeatMultiplier,
  openInteractableEvent,
  toggleDownJacket,
  toggleHeadlamp,
  triggerRetreat,
  type ActiveVoiceLine,
  type CampActionKind,
  type EquipAnimState,
  type GearLoadout,
  type PaceMode,
  type TrekMoveInput,
  type TrekState,
  type TrekTrailPoint,
  type UpcomingWeatherAlert,
} from '@/game/trek-engine'

type PagePhase = 'prep' | 'trekking' | 'summary'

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
const PITCH_LIMIT_RAD = 0.85

const CORE_TEMP_MIN = 34.4
const CORE_TEMP_MAX = 37.2
const CORE_TEMP_REDLINE_PCT = Math.round(((35.0 - CORE_TEMP_MIN) / (CORE_TEMP_MAX - CORE_TEMP_MIN)) * 100)

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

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
    y: Math.max(dims.h * 0.62, dims.h - 104),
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
  bestElevationM: number
  bestDistanceM: number
  unlockedTitles: TrekOutcomeId[]
  completedTrips: number
}

const STORAGE_KEY = 'aotai_ridge_trek_v1'
const ALBUM_STORAGE_KEY = 'aotai_album_v1'

function createEmptyAlbumStore(): PersistedAlbumStore {
  return {
    version: 1,
    unlockedIds: [],
    bestElevationM: 0,
    lowestSafeTempC: 37.0,
    summitCount: 0,
    retreatCount: 0,
    lastUpdatedAt: '',
  }
}

function loadAlbumStore(): PersistedAlbumStore {
  try {
    const raw = Taro.getStorageSync(ALBUM_STORAGE_KEY) as Partial<PersistedAlbumStore> | string | undefined
    if (raw && typeof raw === 'object' && raw.version === 1) {
      return {
        version: 1,
        unlockedIds: Array.isArray(raw.unlockedIds) ? raw.unlockedIds : [],
        bestElevationM: Number(raw.bestElevationM || 0),
        lowestSafeTempC:
          typeof raw.lowestSafeTempC === 'number' && Number.isFinite(raw.lowestSafeTempC)
            ? raw.lowestSafeTempC
            : 37.0,
        summitCount: Number(raw.summitCount || 0),
        retreatCount: Number(raw.retreatCount || 0),
        lastUpdatedAt: typeof raw.lastUpdatedAt === 'string' ? raw.lastUpdatedAt : '',
      }
    }
  } catch {
    // ignore storage errors
  }
  return createEmptyAlbumStore()
}

function saveAlbumStore(store: PersistedAlbumStore) {
  try {
    Taro.setStorageSync(ALBUM_STORAGE_KEY, store)
  } catch {
    // ignore storage errors
  }
}

function loadRecord(): SavedRecord {
  try {
    const raw = Taro.getStorageSync(STORAGE_KEY) as Partial<SavedRecord> | string | undefined
    if (raw && typeof raw === 'object') {
      return {
        bestElevationM: Number(raw.bestElevationM || 0),
        bestDistanceM: Number(raw.bestDistanceM || 0),
        unlockedTitles: Array.isArray(raw.unlockedTitles) ? raw.unlockedTitles : [],
        completedTrips: Number(raw.completedTrips || 0),
      }
    }
  } catch {
    // ignore storage errors
  }
  return { bestElevationM: 0, bestDistanceM: 0, unlockedTitles: [], completedTrips: 0 }
}

function saveRecord(rec: SavedRecord) {
  try {
    Taro.setStorageSync(STORAGE_KEY, rec)
  } catch {
    // ignore storage errors
  }
}

function stopTouch(e: TouchEventLike) {
  e.stopPropagation?.()
}

function playEquipAnimSfx(kind: EquipAnimState['kind']) {
  const map: Partial<Record<EquipAnimState['kind'], SfxKey>> = {
    thermos: 'thermos',
    stove: 'stove',
    tent: 'tent',
    foil: 'foilRadio',
    down_on: 'zipper',
    down_off: 'zipper',
  }
  const sfx = map[kind]
  if (sfx) playTrekSfx(sfx)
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
          className="absolute -top-0.5 h-2.5 w-0.5 bg-[#ef4444]"
          style={{ left: `${tickAtPct}%` }}
        />
      ) : null}
    </View>
  )
}

interface HudSnapshot {
  day: number
  hourOfDay: number
  daylightPeriod: DaylightPeriod
  weather: WeatherKind
  ambientTempC: number
  windSpeedMs: number
  windChillTempC: number
  elevationM: number
  progressPct: number
  distanceM: number
  zoneId: TrekState['zoneId']
  zoneName: string
  chapterIndex: 1 | 2 | 3 | 4 | 5 | 6
  paused: boolean
  coreTempC: number
  coreTempPct: number
  tempRatePerSec: number
  innerMoisturePct: number
  moistureRatePerSec: number
  nearbyInteractableId: string | null
  unlockedAlbumIds: string[]
  stamina: number
  hydration: number
  visibility: number
  frostOverlay: number
  paceMode: PaceMode
  wearingDown: boolean
  hasDown: boolean
  weatherThreatMsg: string
  upcomingWeather: UpcomingWeatherAlert | null
  snowCover: number
  gpsGuide: string
  synergies: { id: string; label: string; active: boolean }[]
  starterBonusId: 'gps' | 'foil' | 'stove' | null
  headlampOn: boolean
  headlampBattery: number
  tentPitched: boolean
  boiledAtCamp: boolean
  isCamping: boolean
  lastCampMsg: string
  nearCliffEdge: boolean
  gustPhase: 'calm' | 'windup' | 'gust'
  gustDir: -1 | 1
  inDeadEnd: boolean
  inColdPool: boolean
  nearMistForkWarn: boolean
  iceHazardActive: boolean
  highAltitudeStrain: boolean
  summitReached: boolean
  nearBaiyunExit: boolean
  nearCampId: string | null
  nearSummit: boolean
  pos: { x: number; z: number }
  yaw: number
  exploredKeys: string[]
  trailPoints: TrekTrailPoint[]
  inventory: GearLoadout
  hasGps: boolean
  activeEvent: TrekEvent | null
  activeVoiceLine: ActiveVoiceLine | null
  activeEquipAnim: EquipAnimState | null
  log: string
}

function snapshotFromState(s: TrekState): HudSnapshot {
  const coreTempPct = clamp(
    ((s.coreTempC - CORE_TEMP_MIN) / (CORE_TEMP_MAX - CORE_TEMP_MIN)) * 100,
    0,
    100,
  )
  return {
    day: s.day,
    hourOfDay: s.hourOfDay,
    daylightPeriod: s.daylightPeriod,
    weather: s.weather,
    ambientTempC: s.ambientTempC,
    windSpeedMs: s.windSpeedMs,
    windChillTempC: s.windChillTempC,
    elevationM: Math.round(s.elevationM),
    progressPct: s.progressPct,
    distanceM: Math.round(s.totalDistanceM),
    zoneId: s.zoneId,
    zoneName: s.zoneName,
    chapterIndex: s.chapterIndex,
    paused: s.paused,
    coreTempC: Number(s.coreTempC.toFixed(1)),
    coreTempPct,
    tempRatePerSec: s.tempRatePerSec,
    innerMoisturePct: Math.round(s.innerMoisturePct),
    moistureRatePerSec: s.moistureRatePerSec,
    nearbyInteractableId: s.nearbyInteractableId,
    unlockedAlbumIds: [...s.unlockedAlbumIds],
    stamina: Math.round(s.stamina),
    hydration: Math.round(s.hydration),
    visibility: Math.round(s.visibility),
    frostOverlay: s.frostOverlay,
    paceMode: s.paceMode,
    wearingDown: s.wearingDown,
    hasDown: (s.inventory.down || 0) > 0,
    weatherThreatMsg: s.weatherThreatMsg,
    upcomingWeather: s.upcomingWeather ? { ...s.upcomingWeather } : null,
    snowCover: s.snowCover,
    gpsGuide: getGpsGuidance(s),
    synergies: getActiveGearSynergies(s),
    starterBonusId: s.starterBonusId,
    headlampOn: s.headlampOn,
    headlampBattery: Math.round(s.headlampBattery),
    tentPitched: s.tentPitched,
    boiledAtCamp: s.boiledAtCamp,
    isCamping: s.isCamping,
    lastCampMsg: s.lastCampMsg,
    nearCliffEdge: s.nearCliffEdge,
    gustPhase: s.gustPhase,
    gustDir: s.gustDir,
    inDeadEnd: s.inDeadEnd,
    inColdPool: s.inColdPool,
    nearMistForkWarn: s.nearMistForkWarn,
    iceHazardActive: s.iceHazardActive,
    highAltitudeStrain: s.highAltitudeStrain,
    summitReached: s.summitReached,
    nearBaiyunExit: s.nearBaiyunExit,
    nearCampId: s.nearCampId,
    nearSummit: s.nearSummit,
    pos: { x: s.pos.x, z: s.pos.z },
    yaw: s.yaw,
    exploredKeys: [...s.exploredKeys],
    trailPoints: s.trailPoints.slice(),
    inventory: { ...s.inventory },
    hasGps: (s.inventory.gps || 0) > 0,
    activeEvent: s.activeEvent,
    activeVoiceLine: s.activeVoiceLine ? { ...s.activeVoiceLine } : null,
    activeEquipAnim: s.activeEquipAnim ? { ...s.activeEquipAnim } : null,
    log: s.log,
  }
}

const DEFAULT_FALLBACK_SESSION = createTrekSession(createDefaultLoadout('gps'), 'gps')
const BAG_CONSUMABLES: GearId[] = ['foil', 'ration', 'thermos', 'stove', 'filter']
const REQUIRED_SHORT_NAMES: Record<GearId, string> = {
  hardshell: '硬壳',
  tent: '四季帐',
  gps: '轨迹仪',
  headlamp: '头灯',
  down: '羽绒',
  gloves: '手套',
  crampons: '冰爪',
  sleepbag: '睡袋',
  stove: '炉头',
  pot: '雪锅',
  poles: '登山杖',
  radio: '对讲机',
  foil: '急救毯',
  ration: '路餐',
  thermos: '保温壶',
  filter: '滤芯',
}

const CHAPTER_OPTIONS: {
  id: 1 | 2 | 3 | 4 | 5 | 6
  chipLabel: string
  headerSub: string
  readySpot: string
}[] = [
  { id: 1, chipLabel: '1·塘口 1800m', headerSub: '塘口村 1800m · 入山前', readySpot: '塘口村' },
  { id: 2, chipLabel: '2·麦秸岭 3250m', headerSub: '盆景园 3250m · 导航架与麦秸岭', readySpot: '盆景园' },
  { id: 3, chipLabel: '3·水窝子 3100m', headerSub: '水窝子 3100m · 营地与白云峡下撤口', readySpot: '水窝子' },
  { id: 4, chipLabel: '4·石海 3260m', headerSub: '九重石海 · 3262m 起攀', readySpot: '九重石海前缘' },
  { id: 5, chipLabel: '5·万仙阵 3545m', headerSub: '万仙阵与大爷海 · 3545m 起攀', readySpot: '万仙阵前缘' },
  { id: 6, chipLabel: '6·拔仙台 3695m', headerSub: '拔仙台终章 · 3695m 破晓冲顶', readySpot: '拔仙台雪脊' },
]

export default function Index() {
  const [phase, setPhase] = useState<PagePhase>('prep')
  const [chapterSelect, setChapterSelect] = useState<1 | 2 | 3 | 4 | 5 | 6>(1)
  const [activeCat, setActiveCat] = useState<GearCategory>('warmth')
  const [showNotice, setShowNotice] = useState(false)
  const [showMoistureTip, setShowMoistureTip] = useState(false)
  const [preselectId, setPreselectId] = useState<GearId | null>(null)
  const [loadout, setLoadout] = useState<GearLoadout>(() => createDefaultLoadout('gps'))
  const [showBag, setShowBag] = useState(false)
  const [showCamp, setShowCamp] = useState(false)
  const [campQuickPill, setCampQuickPill] = useState<string | null>(null)
  const [renderedVoice, setRenderedVoice] = useState<ActiveVoiceLine | null>(null)
  const [mapExpanded, setMapExpanded] = useState(false)
  const [showAlbum, setShowAlbum] = useState(false)
  const [zoomedAlbumId, setZoomedAlbumId] = useState<string | null>(null)
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => isSfxMuted())
  const [albumStore, setAlbumStore] = useState<PersistedAlbumStore>(() => loadAlbumStore())
  const [record, setRecord] = useState<SavedRecord>(() => loadRecord())
  const windowDimsRef = useRef<WindowDims>(readWindowDims())
  const [joyUi, setJoyUi] = useState<JoystickUi>(() => {
    const rest = getJoyRestCenter(windowDimsRef.current)
    return { active: false, cx: rest.x, cy: rest.y, kx: 0, ky: 0 }
  })

  const simRef = useRef<TrekState>(DEFAULT_FALLBACK_SESSION)
  const inputRef = useRef<TrekMoveInput>({ moveX: 0, moveY: 0 })
  const joyTouchIdRef = useRef<number | null>(null)
  const joyCenterRef = useRef<{ x: number; y: number }>(getJoyRestCenter(windowDimsRef.current))
  const lookTouchIdRef = useRef<number | null>(null)
  const lookLastPosRef = useRef<{ x: number; y: number } | null>(null)

  const [hud, setHud] = useState<HudSnapshot>(() => snapshotFromState(DEFAULT_FALLBACK_SESSION))
  const prevNearCampIdRef = useRef<string | null>(hud.nearCampId)
  const voiceClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastFootstepMsRef = useRef(0)
  const lastRadioAlertKeyRef = useRef('')
  const [summaryData, setSummaryData] = useState<{
    outcome: TrekOutcomeId
    badge: ExpeditionBadge
    maxElevationM: number
    distanceM: number
    days: number
    minCoreTempC: number
    maxInnerMoisturePct: number
    finalWeightKg: number
    nightsCamped: number
    unlockedAlbumIds: string[]
    retreatReason: string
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
      const bonus = id === 'gps' || id === 'foil' || id === 'stove' ? id : null
      const nextLoadout = createDefaultLoadout(id)
      setLoadout(nextLoadout)
      const preview = createTrekSession(nextLoadout, bonus)
      simRef.current = preview
      setHud(snapshotFromState(preview))
    }
  })

  const finishTrekIfNeeded = useCallback(() => {
    const s = simRef.current
    if (s.phase !== 'summary' || !s.outcome) return false
    clearInputs()
    setShowBag(false)
    setShowCamp(false)
    setCampQuickPill(null)
    setMapExpanded(false)
    const ending = TREK_ENDINGS[s.outcome]
    const maxElev = Number(s.maxElevationM.toFixed(1))
    const distM = Math.round(s.totalDistanceM)
    const minTemp = Number(s.minCoreTempC.toFixed(1))
    const badge = evaluateExpeditionBadge(s)
    const runAlbums = [...s.unlockedAlbumIds]
    setSummaryData({
      outcome: s.outcome,
      badge,
      maxElevationM: maxElev,
      distanceM: distM,
      days: s.day,
      minCoreTempC: minTemp,
      maxInnerMoisturePct: Math.round(s.maxInnerMoisturePct),
      finalWeightKg: Number(s.totalWeightKg.toFixed(1)),
      nightsCamped: s.nightsCamped,
      unlockedAlbumIds: runAlbums,
      retreatReason: s.retreatReason,
    })
    setAlbumStore((prev) => {
      const merged = new Set(prev.unlockedIds)
      for (const id of runAlbums) merged.add(id)
      const next: PersistedAlbumStore = {
        version: 1,
        unlockedIds: Array.from(merged),
        bestElevationM: Math.max(prev.bestElevationM, maxElev),
        lowestSafeTempC: ending.success ? Math.min(prev.lowestSafeTempC, minTemp) : prev.lowestSafeTempC,
        summitCount: prev.summitCount + (s.outcome === 'summit_master' ? 1 : 0),
        retreatCount: prev.retreatCount + (s.outcome === 'wise_retreat' ? 1 : 0),
        lastUpdatedAt: new Date().toISOString().slice(0, 10),
      }
      saveAlbumStore(next)
      return next
    })
    setRecord((prev) => {
      const nextTitles = prev.unlockedTitles.includes(s.outcome!)
        ? prev.unlockedTitles
        : [...prev.unlockedTitles, s.outcome!]
      const next: SavedRecord = {
        bestElevationM: Math.max(prev.bestElevationM, maxElev),
        bestDistanceM: Math.max(prev.bestDistanceM, distM),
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
    const s = simRef.current
    if (s.isCamping && !showCamp) {
      setShowCamp(true)
    }
    if (phase === 'trekking' && s.isMoving && !s.isCamping && !s.activeEvent && !s.paused) {
      const cadenceMs = s.paceMode === 3 ? 310 : s.paceMode === 2 ? 420 : 600
      const now = Date.now()
      if (now - lastFootstepMsRef.current >= cadenceMs) {
        lastFootstepMsRef.current = now
        playTrekSfx(s.snowCover >= 0.35 ? 'stepSnow' : 'stepMud')
      }
    }
    if (s.activeEvent?.id === 'radio_storm_warn') {
      const key = `evt_${s.day}_${s.activeEvent.id}`
      if (lastRadioAlertKeyRef.current !== key) {
        lastRadioAlertKeyRef.current = key
        playTrekSfx('foilRadio', { volumeScale: 0.7 })
      }
    } else if (s.upcomingWeather && (s.inventory.radio || 0) > 0) {
      const key = `fc_${s.day}_${s.upcomingWeather.kind}`
      if (lastRadioAlertKeyRef.current !== key) {
        lastRadioAlertKeyRef.current = key
        playTrekSfx('foilRadio', { volumeScale: 0.7 })
      }
    }
    setHud(snapshotFromState(s))
  }, [phase, showCamp])

  const handleTrekFinished = useCallback(() => {
    finishTrekIfNeeded()
  }, [finishTrekIfNeeded])

  useEffect(() => {
    clearInputs()
    if (phase !== 'trekking') {
      if (voiceClearTimerRef.current !== null) {
        clearTimeout(voiceClearTimerRef.current)
        voiceClearTimerRef.current = null
      }
      setRenderedVoice(null)
    }
  }, [phase, clearInputs])

  useEffect(() => {
    if (voiceClearTimerRef.current !== null) {
      clearTimeout(voiceClearTimerRef.current)
      voiceClearTimerRef.current = null
    }
    if (hud.activeVoiceLine) {
      setRenderedVoice((prev) =>
        prev?.id === hud.activeVoiceLine?.id &&
        prev?.startedAtMs === hud.activeVoiceLine?.startedAtMs
          ? prev
          : hud.activeVoiceLine,
      )
      return
    }
    voiceClearTimerRef.current = setTimeout(() => {
      voiceClearTimerRef.current = null
      setRenderedVoice(null)
    }, 450)
  }, [hud.activeVoiceLine])

  useEffect(() => () => {
    if (voiceClearTimerRef.current !== null) {
      clearTimeout(voiceClearTimerRef.current)
      voiceClearTimerRef.current = null
    }
    disposeSfx()
  }, [])

  useEffect(() => {
    if (prevNearCampIdRef.current !== hud.nearCampId) {
      prevNearCampIdRef.current = hud.nearCampId
      setCampQuickPill(null)
    }
  }, [hud.nearCampId])

  useEffect(() => {
    if (hud.unlockedAlbumIds.length === 0) return
    setAlbumStore((prev) => {
      let changed = false
      const nextIds = [...prev.unlockedIds]
      for (const id of hud.unlockedAlbumIds) {
        if (!nextIds.includes(id)) {
          nextIds.push(id)
          changed = true
        }
      }
      if (!changed) return prev
      const next: PersistedAlbumStore = {
        ...prev,
        unlockedIds: nextIds,
        bestElevationM: Math.max(prev.bestElevationM, hud.elevationM),
        lastUpdatedAt: new Date().toISOString().slice(0, 10),
      }
      saveAlbumStore(next)
      return next
    })
  }, [hud.unlockedAlbumIds, hud.elevationM])

  useDidHide(() => {
    clearInputs()
  })

  useUnload(() => {
    clearInputs()
    disposeSfx()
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
  const campStatus = useMemo(
    () => canCampHere(simRef.current),
    // Recompute whenever camp/pos/inventory/weather changes in HUD snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hud.nearCampId, hud.zoneName, hud.elevationM, hud.weather, hud.tentPitched, hud.boiledAtCamp, hud.inventory, showCamp],
  )
  const nearCampName = useMemo(
    () => (hud.nearCampId ? AOTAI_CAMPS.find((c) => c.id === hud.nearCampId)?.shortName ?? null : null),
    [hud.nearCampId],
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
    handleHaptic('light')
  }, [handleHaptic])

  const handleStartTrek = useCallback(() => {
    if (!metrics.canStart) {
      const names = metrics.missingRequired.map((id) => GEAR_MAP[id].name).join('、')
      Taro.showToast({
        title: `请先配备：${names}`,
        icon: 'none',
        duration: 1600,
      })
      return
    }
    const bonus =
      preselectId === 'gps' || preselectId === 'foil' || preselectId === 'stove' ? preselectId : null
    windowDimsRef.current = readWindowDims()
    clearInputs()
    const session = createTrekSession(loadout, bonus, chapterSelect)
    simRef.current = session
    setHud(snapshotFromState(session))
    setShowBag(false)
    setShowCamp(false)
    setCampQuickPill(null)
    setMapExpanded(false)
    setPhase('trekking')
  }, [chapterSelect, clearInputs, loadout, metrics, preselectId])

  const handleOpenCamp = useCallback(() => {
    clearInputs()
    setShowBag(false)
    setCampQuickPill(null)
    setMapExpanded(false)
    simRef.current.isCamping = true
    setShowCamp(true)
    setHud(snapshotFromState(simRef.current))
    handleHaptic('light')
  }, [clearInputs, handleHaptic])

  const handleCloseCamp = useCallback(() => {
    simRef.current.isCamping = false
    setShowCamp(false)
    setHud(snapshotFromState(simRef.current))
  }, [])

  const handleCampAction = useCallback(
    (action: CampActionKind) => {
      const s = simRef.current
      const res = applyCampAction(s, action)
      handleHaptic(res.ok ? 'medium' : 'light')
      if (!res.ok) {
        Taro.showToast({ title: res.message, icon: 'none', duration: 1800 })
      }
      if (s.phase === 'summary') {
        setCampQuickPill(null)
        finishTrekIfNeeded()
        return
      }
      if ((action === 'pitch_tent' || action === 'boil_snow') && res.ok) {
        playTrekSfx(action === 'pitch_tent' ? 'tent' : 'stove')
        // Clear camping modal lock so 3D tent pop-up / stove flame + steam play unobstructed.
        s.isCamping = false
        clearInputs()
        setShowCamp(false)
        setCampQuickPill(
          action === 'pitch_tent'
            ? '帐篷已扎稳 · 点此回营地面板'
            : '热饮就绪 · 点此回营地面板',
        )
        setHud(snapshotFromState(s))
        return
      }
      if (action === 'pack_up') {
        s.isCamping = false
        setCampQuickPill(null)
        setShowCamp(false)
      }
      setHud(snapshotFromState(s))
    },
    [clearInputs, finishTrekIfNeeded, handleHaptic],
  )

  const handleToggleHeadlamp = useCallback(() => {
    const s = simRef.current
    toggleHeadlamp(s)
    handleHaptic('light')
    setHud(snapshotFromState(s))
  }, [handleHaptic])

  const handleCyclePace = useCallback(() => {
    const s = simRef.current
    cyclePaceMode(s)
    handleHaptic('light')
    setHud(snapshotFromState(s))
  }, [handleHaptic])

  const handleToggleDown = useCallback(() => {
    const s = simRef.current
    const prevStarted = s.activeEquipAnim?.startedAtMs
    toggleDownJacket(s)
    if (s.activeEquipAnim && s.activeEquipAnim.startedAtMs !== prevStarted) {
      playTrekSfx('zipper')
    }
    handleHaptic('light')
    setHud(snapshotFromState(s))
  }, [handleHaptic])

  const handleToggleSfx = useCallback(() => {
    const next = !sfxMuted
    setSfxMuted(next)
    setSfxMutedState(next)
    handleHaptic('light')
  }, [handleHaptic, sfxMuted])

  const handleInspectInteractable = useCallback(() => {
    const s = simRef.current
    if (!s.nearbyInteractableId) return
    clearInputs()
    if (openInteractableEvent(s, s.nearbyInteractableId)) {
      handleHaptic('medium')
      setHud(snapshotFromState(s))
    }
  }, [clearInputs, handleHaptic])

  const handleQuickUseItem = useCallback((id: GearId) => {
    const s = simRef.current
    const ok = applyConsumableItem(s, id)
    if (ok && s.activeEquipAnim) playEquipAnimSfx(s.activeEquipAnim.kind)
    handleHaptic(ok ? 'medium' : 'light')
    if (!ok) {
      Taro.showToast({ title: s.log, icon: 'none', duration: 1500 })
    }
    setHud(snapshotFromState(s))
  }, [handleHaptic])

  const handleSafeRetreat = useCallback(() => {
    clearInputs()
    const s = simRef.current
    triggerRetreat(s)
    handleHaptic('medium')
    finishTrekIfNeeded()
  }, [clearInputs, finishTrekIfNeeded, handleHaptic])

  const handleCompleteSummit = useCallback(() => {
    clearInputs()
    completeSummitSummary(simRef.current)
    handleHaptic('medium')
    finishTrekIfNeeded()
  }, [clearInputs, finishTrekIfNeeded, handleHaptic])

  const handleTogglePause = useCallback(() => {
    clearInputs()
    const s = simRef.current
    s.paused = !s.paused
    setHud(snapshotFromState(s))
  }, [clearInputs])

  const handleToggleBag = useCallback(() => {
    clearInputs()
    setShowCamp(false)
    setCampQuickPill(null)
    simRef.current.isCamping = false
    setShowBag((prev) => !prev)
    setHud(snapshotFromState(simRef.current))
  }, [clearInputs])

  const handleMapExpandChange = useCallback(
    (expanded: boolean) => {
      if (expanded) clearInputs()
      setMapExpanded(expanded)
    },
    [clearInputs],
  )

  const handleUseBagItem = useCallback(
    (id: GearId) => {
      const s = simRef.current
      const ok = applyConsumableItem(s, id)
      if (ok && s.activeEquipAnim) playEquipAnimSfx(s.activeEquipAnim.kind)
      handleHaptic(ok ? 'medium' : 'light')
      if (ok) {
        setShowBag(false)
      } else {
        Taro.showToast({ title: s.log, icon: 'none', duration: 1700 })
      }
      setHud(snapshotFromState(s))
    },
    [handleHaptic],
  )

  const handleEventChoice = useCallback(
    (choice: TrekEventChoice) => {
      const s = simRef.current
      if (choice.requiresGear && (s.inventory[choice.requiresGear] || 0) <= 0) {
        Taro.showToast({
          title: `需要携带：${GEAR_MAP[choice.requiresGear].name}`,
          icon: 'none',
          duration: 1500,
        })
        return
      }
      clearInputs()
      const prevAnimStart = s.activeEquipAnim?.startedAtMs
      applyEventChoice(s, choice)
      if (s.activeEquipAnim && s.activeEquipAnim.startedAtMs !== prevAnimStart) {
        playEquipAnimSfx(s.activeEquipAnim.kind)
      }
      handleHaptic('medium')
      if (s.phase === 'summary') {
        finishTrekIfNeeded()
        return
      }
      if (s.isCamping) {
        setShowCamp(true)
      }
      setHud(snapshotFromState(s))
    },
    [clearInputs, finishTrekIfNeeded, handleHaptic],
  )

  const handleBackToPrep = useCallback(() => {
    clearInputs()
    setShowBag(false)
    setShowCamp(false)
    setCampQuickPill(null)
    setMapExpanded(false)
    const bonus =
      preselectId === 'gps' || preselectId === 'foil' || preselectId === 'stove' ? preselectId : null
    const preview = createTrekSession(loadout, bonus, chapterSelect)
    simRef.current = preview
    setHud(snapshotFromState(preview))
    setPhase('prep')
  }, [chapterSelect, clearInputs, loadout, preselectId])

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

  const endingInfo = summaryData ? TREK_ENDINGS[summaryData.outcome] : null
  const isOverweight = metrics.weightKg > RECOMMENDED_MAX_WEIGHT_KG
  const hasModalOpen = showBag || showCamp || showAlbum || mapExpanded || Boolean(hud.activeEvent)
  const viewportPaused = hud.paused || hasModalOpen
  const gestureActive = phase === 'trekking' && !viewportPaused
  const isTempAlert = hud.coreTempC < 35.6
  const isTempDanger = hud.coreTempC < 35.2
  const showFrostMask =
    phase === 'trekking' &&
    (hud.ambientTempC < 0 || hud.coreTempC < 35.8 || hud.weather === 'blizzard')
  const equipEdgeFx = (() => {
    if (phase !== 'trekking' || !hud.activeEquipAnim) return null
    const { kind, startedAtMs, durationMs } = hud.activeEquipAnim
    if (kind !== 'down_on' && kind !== 'down_off' && kind !== 'foil') return null
    const p = clamp((Date.now() - startedAtMs) / Math.max(1, durationMs), 0, 1)
    if (kind === 'foil') {
      const env = p < 0.2 ? 0.55 + 0.45 * (p / 0.2) : 1 - ((p - 0.2) / 0.8) * 0.67
      return {
        opacity: clamp(env, 0, 1),
        backgroundImage:
          'linear-gradient(90deg, rgba(251,218,140,0.45) 0%, rgba(226,232,240,0.22) 10%, rgba(226,232,240,0) 17.5%, rgba(226,232,240,0) 82.5%, rgba(226,232,240,0.22) 90%, rgba(251,218,140,0.45) 100%)',
      }
    }
    const env = p < 0.18 ? 0.55 + 0.45 * (p / 0.18) : Math.max(0, 1 - (p - 0.18) / 0.82)
    return {
      opacity: clamp(env, 0, 1),
      backgroundImage:
        kind === 'down_on'
          ? 'radial-gradient(ellipse at 50% 50%, rgba(245,158,11,0) 65%, rgba(245,158,11,0.24) 86%, rgba(249,115,22,0.42) 100%)'
          : 'radial-gradient(ellipse at 50% 50%, rgba(186,230,253,0) 65%, rgba(186,230,253,0.22) 86%, rgba(224,242,254,0.38) 100%)',
    }
  })()
  const showVoiceBar = phase === 'trekking' && !hasModalOpen && Boolean(hud.activeVoiceLine)
  const weatherLabel =
    hud.weather === 'clear' && (hud.daylightPeriod === 'dawn_golden' || hud.daylightPeriod === 'dusk_golden')
      ? DAYLIGHT_LABELS[hud.daylightPeriod]
      : WEATHER_LABELS[hud.weather]
  const canHighlightRetreat = hud.nearBaiyunExit || hud.nearCampId === 'shuowozi_camp'
  const activeChapterMeta = CHAPTER_OPTIONS.find((c) => c.id === chapterSelect) ?? CHAPTER_OPTIONS[0]

  return (
    <View className="relative flex h-screen w-full flex-col overflow-hidden bg-[#0b1014] text-[#f4f7fa]">
      {/* ========== UNCONDITIONAL FULL-BLEED 3D VIEWPORT (FRAME 1) ========== */}
      <View className="absolute inset-0 z-0">
        <Aotai3DViewport
          simRef={simRef}
          inputRef={inputRef}
          phase={phase}
          paused={viewportPaused}
          onHudSync={handleHudSync}
          onTrekFinished={handleTrekFinished}
          onHaptic={handleHaptic}
        />
      </View>

      {/* Translucent slate scrim over live 3D cruise in prep / summary for sharp legibility */}
      {phase !== 'trekking' ? (
        <View
          className="absolute inset-0 z-[1]"
          style={{
            pointerEvents: 'none',
            backgroundImage:
              'linear-gradient(180deg, rgba(11,16,20,0.42) 0%, rgba(11,16,20,0.70) 44%, rgba(11,16,20,0.92) 100%)',
          }}
        />
      ) : null}

      {/* Non-blocking edge frost / blizzard / hypothermia vignette (never blocks center view) */}
      {showFrostMask ? (
        <View className="absolute inset-0 z-[4] overflow-hidden" style={{ pointerEvents: 'none' }}>
          <View
            className="absolute inset-0"
            style={{
              opacity: Math.min(0.72, Math.max(0.2, hud.frostOverlay * 0.78)),
              backgroundImage:
                hud.weather === 'blizzard'
                  ? 'radial-gradient(circle at 50% 48%, rgba(226,242,255,0) 48%, rgba(186,228,255,0.52) 84%, rgba(56,189,248,0.68) 100%)'
                  : 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0) 50%, rgba(56,189,248,0.46) 86%, rgba(186,230,253,0.62) 100%)',
            }}
          />
          {isTempDanger ? (
            <View
              className="aotai-pulse-urgent absolute inset-0"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 50%, rgba(239,68,68,0) 50%, rgba(239,68,68,0.58) 100%)',
              }}
            />
          ) : isTempAlert ? (
            <View
              className="aotai-pulse absolute inset-0"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 50%, rgba(56,189,248,0) 52%, rgba(56,189,248,0.42) 100%)',
              }}
            />
          ) : null}
        </View>
      ) : null}

      {/* Brief screen-edge warmth/cool/foil flash vignette (central 65% unobstructed) */}
      {equipEdgeFx ? (
        <View
          className="absolute inset-0 z-[4]"
          style={{
            pointerEvents: 'none',
            opacity: equipEdgeFx.opacity,
            backgroundImage: equipEdgeFx.backgroundImage,
            transition: 'opacity 180ms linear',
          }}
        />
      ) : null}

      {/* Unified dual-touch gesture layer (left joystick + right free look concurrently) */}
      {gestureActive ? (
        <View
          className="aotai-gesture-layer absolute inset-0 z-[5]"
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
          className={joyUi.active ? 'aotai-joy-ring is-active absolute z-[6]' : 'aotai-joy-ring absolute z-[6]'}
          style={{
            left: `${joyUi.cx - JOY_RING_SIZE / 2}px`,
            top: `${joyUi.cy - JOY_RING_SIZE / 2}px`,
            width: `${JOY_RING_SIZE}px`,
            height: `${JOY_RING_SIZE}px`,
            pointerEvents: 'none',
          }}
        >
          <View className="aotai-joy-tick aotai-joy-tick-up" />
          <View className="aotai-joy-tick aotai-joy-tick-down" />
          <View className="aotai-joy-tick aotai-joy-tick-left" />
          <View className="aotai-joy-tick aotai-joy-tick-right" />
          <View
            className={joyUi.active ? 'aotai-joy-knob is-active absolute' : 'aotai-joy-knob absolute'}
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
        style={{ pointerEvents: phase === 'trekking' ? 'none' : 'auto' }}
      >
        <CustomNavSpace />

        {/* ----- PHASE 1: PREP LOADOUT ----- */}
        {phase === 'prep' ? (
          <View className="flex min-h-0 flex-1 flex-col px-3.5">
            <View className="flex flex-row items-end justify-between pb-1.5 pt-1">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5 pr-2">
                <View className="flex flex-row items-center gap-1.5">
                  <View className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f97316]" />
                  <Text className="block truncate text-xs text-slate-200/85">
                    {activeChapterMeta.headerSub}
                  </Text>
                </View>
                <Text className="block truncate text-2xl font-bold leading-8 text-[#f4f7fa]">
                  重装整备
                </Text>
              </View>
              <View className="flex shrink-0 flex-row items-center gap-1.5">
                <View
                  className="rounded-md border border-[#38bdf8]/45 bg-[#0c2332]/85 px-2 py-1.5"
                  onClick={() => {
                    setZoomedAlbumId(null)
                    setShowAlbum(true)
                  }}
                >
                  <Text className="aotai-tabular block whitespace-nowrap text-xs font-semibold text-[#bae6fd]">
                    {`科考相册 (${albumStore.unlockedIds.length}/${AOTAI_ALBUM_CARDS.length})`}
                  </Text>
                </View>
                <View
                  className="rounded-md border border-[#f5b942]/45 bg-[#20190f]/82 px-2 py-1.5"
                  onClick={() => setShowNotice((prev) => !prev)}
                >
                  <Text className="block whitespace-nowrap text-xs font-semibold text-[#f5b942]">
                    {showNotice ? '收起 ▲' : '声明 ▼'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Chapter quick-jump selector (3x2 symmetric grid: Chapters 1-6) */}
            <View className="mb-2 grid grid-cols-3 gap-1.5">
              {CHAPTER_OPTIONS.map((ch) => {
                const selected = chapterSelect === ch.id
                return (
                  <View
                    key={ch.id}
                    className={
                      selected
                        ? 'rounded-lg border border-[#f97316] bg-[#361d0c]/88 px-1 py-1.5'
                        : 'rounded-lg border border-slate-200/15 bg-[#0e151a]/78 px-1 py-1.5'
                    }
                    onClick={() => setChapterSelect(ch.id)}
                  >
                    <Text
                      className={
                        selected
                          ? 'block truncate whitespace-nowrap text-center text-xs font-bold text-[#fb923c]'
                          : 'block truncate whitespace-nowrap text-center text-xs text-slate-200/75'
                      }
                    >
                      {ch.chipLabel}
                    </Text>
                  </View>
                )
              })}
            </View>

            {/* Always-visible slim reserve compliance banner */}
            <View className="mb-2 rounded-lg border border-[#f5b942]/35 bg-[#1c160c]/82 px-2.5 py-1.5">
              <Text className="block text-xs leading-4 text-[#f5b942]">
                {RESERVE_COMPLIANCE_NOTICE}
              </Text>
            </View>

            {showNotice ? (
              <View className="aotai-fade-up mb-2 rounded-xl border border-[#f97316]/35 bg-[#10161b]/90 px-3 py-2">
                <View className="mb-1 flex flex-row justify-between">
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-slate-300/70">主脊海拔</Text>
                    <Text className="aotai-tabular block text-sm font-bold text-[#f4f7fa]">
                      1800–3771m
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-slate-300/70">夜间低温</Text>
                    <Text className="aotai-tabular block text-sm font-bold text-[#38bdf8]">
                      -16℃ ~ -20℃
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5">
                    <Text className="block text-xs text-slate-300/70">阵风上限</Text>
                    <Text className="aotai-tabular block text-sm font-bold text-[#f5b942]">
                      9–10 级
                    </Text>
                  </View>
                </View>
                <Text className="block text-xs leading-4 text-slate-200/85">
                  模拟一日历四季微气候：晴空云海、白毛风浓雾、初冬暴雪与极寒长夜交替。建议配齐睡袋、炉头与锅具，并在水窝子理性评估下撤。
                </Text>
              </View>
            ) : null}

            {preselectId ? (
              <View className="mb-2 flex flex-row items-center gap-1.5 rounded-md border border-[#f97316]/45 bg-[#f97316]/15 px-2.5 py-1.5">
                <View className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f97316]" />
                <Text className="block text-xs leading-4 font-medium text-orange-100">
                  {preselectId === 'gps' || preselectId === 'foil' || preselectId === 'stove'
                    ? `卡面专精生效 · ${STARTER_BONUSES[preselectId].name}：${STARTER_BONUSES[preselectId].desc}`
                    : `已携入卡面所选装备：${GEAR_MAP[preselectId].name}`}
                </Text>
              </View>
            ) : null}

            {/* 3-Column Loadout Metrics Board */}
            <View className="mb-2 flex flex-row items-center rounded-xl border border-slate-200/15 bg-[#0e151a]/84 px-3 py-2">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block text-xs text-slate-300/75">当前负重</Text>
                <View className="flex flex-row items-baseline gap-1">
                  <Text
                    className={
                      isOverweight
                        ? 'aotai-tabular block text-xl font-bold text-[#f5b942]'
                        : 'aotai-tabular block text-xl font-bold text-[#f4f7fa]'
                    }
                  >
                    {metrics.weightKg.toFixed(1)}
                  </Text>
                  <Text className="block text-xs text-slate-300/75">kg</Text>
                </View>
              </View>
              <View className="mx-2.5 h-8 w-px bg-slate-200/15" />
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block text-xs text-slate-300/75">抗寒评级</Text>
                <Text className="aotai-tabular block text-lg font-bold text-[#38bdf8]">
                  {metrics.coldRatingLabel}
                </Text>
              </View>
              <View className="mx-2.5 h-8 w-px bg-slate-200/15" />
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block text-xs text-slate-300/75">建议续航</Text>
                <View className="flex flex-row items-baseline gap-1">
                  <Text className="aotai-tabular block text-xl font-bold text-[#f97316]">
                    {metrics.estDays.toFixed(1)}
                  </Text>
                  <Text className="block text-xs text-slate-300/75">天</Text>
                </View>
              </View>
            </View>

            {/* 4 Required Gear Quick-Fill Pills */}
            <View className="mb-2 flex flex-row items-center justify-between gap-1.5 rounded-lg border border-slate-200/15 bg-[#0e151a]/78 px-2.5 py-1.5">
              <Text className="block shrink-0 whitespace-nowrap text-xs text-slate-300/80">
                必备条件
              </Text>
              <View className="flex flex-row flex-wrap justify-end gap-1.5">
                {REQUIRED_GEAR_IDS.map((id) => {
                  const ok = (loadout[id] || 0) > 0
                  const shortName = REQUIRED_SHORT_NAMES[id]
                  return (
                    <View
                      key={id}
                      className={
                        ok
                          ? 'rounded border border-[#f97316]/60 bg-[#f97316]/15 px-2 py-0.5'
                          : 'rounded border border-[#f5b942]/55 bg-[#f5b942]/15 px-2 py-0.5'
                      }
                      onClick={() => handleQuickFill(id)}
                    >
                      <Text
                        className={
                          ok
                            ? 'block whitespace-nowrap text-xs font-medium text-[#fb923c]'
                            : 'block whitespace-nowrap text-xs font-medium text-[#f5b942]'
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
                        ? 'flex flex-1 items-center justify-center rounded-md border border-[#f97316] bg-[#2a1a10]/92 px-1 py-1.5'
                        : 'flex flex-1 items-center justify-center rounded-md border border-slate-200/15 bg-[#10161b]/80 px-1 py-1.5'
                    }
                    onClick={() => setActiveCat(cat.id)}
                  >
                    <Text
                      className={
                        isActive
                          ? 'block whitespace-nowrap text-xs font-bold text-[#f4f7fa]'
                          : 'block whitespace-nowrap text-xs text-slate-200/80'
                      }
                    >
                      {cat.label}
                    </Text>
                  </View>
                )
              })}
            </View>

            {/* 16 Gear List */}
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
                            ? 'flex flex-row items-center gap-2.5 rounded-xl border border-[#f97316]/55 bg-[#10161b]/88 p-2.5'
                            : 'flex flex-row items-center gap-2.5 rounded-xl border border-slate-200/15 bg-[#10161b]/80 p-2.5'
                        }
                      >
                        <View className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#10161b]">
                          <Image src={item.icon} mode="aspectFit" className="h-12 w-12" />
                        </View>
                        <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <View className="flex flex-row flex-wrap items-center gap-1.5">
                            <Text className="block text-sm font-bold text-[#f4f7fa]">
                              {item.name}
                            </Text>
                            {item.required ? (
                              <Text className="block rounded bg-[#f5b942]/15 px-1.5 py-0.5 text-xs font-medium text-[#f5b942]">
                                必备
                              </Text>
                            ) : null}
                            {item.effectTag && !item.required ? (
                              <Text className="block rounded bg-[#f97316]/15 px-1.5 py-0.5 text-xs font-medium text-[#fb923c]">
                                {item.effectTag}
                              </Text>
                            ) : null}
                          </View>
                          <Text className="block text-xs leading-4 text-slate-200/75">
                            {item.desc}
                          </Text>
                          <Text className="aotai-tabular block text-xs text-slate-100/85">
                            {`${item.weightKg.toFixed(2)} kg`}
                          </Text>
                        </View>
                        <View className="flex shrink-0 flex-row items-center gap-1.5">
                          <View
                            className={
                              qty <= 0
                                ? 'flex h-7 w-7 items-center justify-center rounded-md border border-slate-200/20 bg-[#1a2229]/90 opacity-35'
                                : 'flex h-7 w-7 items-center justify-center rounded-md border border-slate-200/25 bg-[#1a2229]/90'
                            }
                            onClick={() => handleAdjustQty(item.id, -1)}
                          >
                            <Text className="block text-base font-bold text-[#f4f7fa]">-</Text>
                          </View>
                          <Text className="aotai-tabular block w-4 text-center text-sm font-bold text-[#f4f7fa]">
                            {String(qty)}
                          </Text>
                          <View
                            className={
                              qty >= item.maxQty
                                ? 'flex h-7 w-7 items-center justify-center rounded-md border border-[#f97316] bg-[#361e0e]/95 opacity-35'
                                : 'flex h-7 w-7 items-center justify-center rounded-md border border-[#f97316] bg-[#361e0e]/95'
                            }
                            onClick={() => handleAdjustQty(item.id, 1)}
                          >
                            <Text className="block text-base font-bold text-[#fb923c]">+</Text>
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
                    'linear-gradient(180deg, rgba(11,16,20,0) 0%, rgba(11,16,20,0.9) 100%)',
                  pointerEvents: 'none',
                }}
              />
            </View>

            {/* Fixed Bottom Warning & CTA Bar */}
            <View className="flex flex-col gap-2 border-t border-slate-200/15 bg-[#0b1014]/90 pb-5 pt-2">
              {!metrics.canStart ? (
                <View className="rounded-md border border-[#f5b942]/40 bg-[#f5b942]/12 px-2.5 py-1.5">
                  <Text className="block text-xs text-[#f5b942]">
                    {`还需配备：${metrics.missingRequired.map((id) => GEAR_MAP[id].name).join('、')}`}
                  </Text>
                </View>
              ) : isOverweight ? (
                <View className="rounded-md border border-[#f5b942]/40 bg-[#f5b942]/12 px-2.5 py-1.5">
                  <Text className="block text-xs text-[#f5b942]">
                    {`负重超过建议上限 ${RECOMMENDED_MAX_WEIGHT_KG}kg，陡坡体能与失温风险将显著上升`}
                  </Text>
                </View>
              ) : (
                <View className="rounded-md border border-[#f97316]/35 bg-[#f97316]/12 px-2.5 py-1.5">
                  <Text className="block text-xs text-[#fb923c]">
                    {`就绪 · ${activeChapterMeta.readySpot}出发 · 左摇杆移动 · 右划屏环顾`}
                  </Text>
                </View>
              )}

              <View className="flex flex-row gap-2.5">
                <Button
                  className="h-11 flex-1 rounded-lg border border-slate-200/25 bg-[#141b21]/95 text-sm font-semibold text-slate-100"
                  onClick={handleResetLoadout}
                >
                  重置配装
                </Button>
                <Button
                  className={
                    metrics.canStart
                      ? 'h-11 flex-1 rounded-lg border border-[#f97316] bg-[#f97316] text-base font-bold text-[#0b1014]'
                      : 'h-11 flex-1 rounded-lg border border-slate-200/15 bg-slate-800/80 text-sm font-semibold text-slate-300/45'
                  }
                  onClick={handleStartTrek}
                >
                  {metrics.canStart ? '确认并进山 ›' : '待配齐必备装备'}
                </Button>
              </View>
            </View>
          </View>
        ) : null}

        {/* ----- PHASE 2: REAL-TIME 3D TREK HUD (ZERO SCROLL) ----- */}
        {phase === 'trekking' ? (
          <View className="flex min-h-0 flex-1 flex-col px-2.5 pb-4">
            {/* Compact Frosted Top HUD */}
            <View
              className="mt-1 flex flex-col gap-1.5 rounded-xl border border-slate-200/20 bg-[#0b1014]/82 p-2"
              style={{ pointerEvents: 'auto' }}
              onTouchStart={stopTouch}
              onTouchMove={stopTouch}
              onTouchEnd={stopTouch}
            >
              <View className="flex flex-row items-center justify-between gap-1.5">
                <View className="flex min-w-0 flex-1 flex-row items-center gap-1.5">
                  <Text className="aotai-tabular block shrink-0 rounded border border-[#f97316]/50 bg-[#f97316]/20 px-1.5 py-0.5 text-xs font-bold text-[#fb923c]">
                    {`D${hud.day} ${formatClock(hud.hourOfDay)}`}
                  </Text>
                  <Text
                    className={
                      hud.weather === 'blizzard'
                        ? 'block shrink-0 rounded border border-[#38bdf8]/60 bg-[#38bdf8]/20 px-1.5 py-0.5 text-xs font-semibold text-[#bae6fd]'
                        : hud.weather === 'fog'
                          ? 'block shrink-0 rounded border border-[#f5b942]/50 bg-[#f5b942]/15 px-1.5 py-0.5 text-xs font-semibold text-[#f5b942]'
                          : 'block shrink-0 rounded border border-slate-200/25 bg-white/10 px-1.5 py-0.5 text-xs font-semibold text-[#f4f7fa]'
                    }
                  >
                    {weatherLabel}
                  </Text>
                  <Text className="block min-w-0 flex-1 truncate text-xs font-bold text-[#f4f7fa]">
                    {hud.zoneName}
                  </Text>
                </View>
                <View className="flex shrink-0 flex-row items-center gap-1.5">
                  <Text className="aotai-tabular block text-xs font-bold text-[#f5b942]">
                    {`${hud.elevationM}m`}
                  </Text>
                  <View
                    className={
                      sfxMuted
                        ? 'rounded border border-slate-200/25 bg-[#161e25]/92 px-1.5 py-0.5'
                        : 'rounded border border-[#38bdf8]/45 bg-[#0c2332]/90 px-1.5 py-0.5'
                    }
                    onClick={handleToggleSfx}
                  >
                    <Text
                      className={
                        sfxMuted
                          ? 'block whitespace-nowrap text-xs text-slate-300/75'
                          : 'block whitespace-nowrap text-xs font-semibold text-[#bae6fd]'
                      }
                    >
                      {sfxMuted ? '音效 关' : '音效 开'}
                    </Text>
                  </View>
                  <View
                    className="rounded border border-slate-200/30 bg-[#161e25]/92 px-2 py-0.5"
                    onClick={handleTogglePause}
                  >
                    <Text className="block text-xs font-semibold text-[#f4f7fa]">
                      {hud.paused ? '▶' : '||'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 4 Segmented Vitals */}
              <View className="flex flex-row gap-1.5">
                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-slate-300/75">体温</Text>
                    <Text
                      className={
                        isTempDanger
                          ? 'aotai-pulse-urgent aotai-tabular block text-xs font-bold text-[#ef4444]'
                          : isTempAlert || hud.tempRatePerSec <= -0.04
                            ? 'aotai-pulse aotai-tabular block text-xs font-bold text-[#38bdf8]'
                            : 'aotai-tabular block text-xs font-bold text-[#f4f7fa]'
                      }
                    >
                      {hud.tempRatePerSec <= -0.025
                        ? `${hud.coreTempC.toFixed(1)}↓`
                        : hud.tempRatePerSec >= 0.025
                          ? `${hud.coreTempC.toFixed(1)}↑`
                          : `${hud.coreTempC.toFixed(1)}℃`}
                    </Text>
                  </View>
                  <SegmentedBar
                    pct={hud.coreTempPct}
                    activeColorClass={
                      isTempDanger
                        ? 'bg-[#ef4444]'
                        : isTempAlert
                          ? 'bg-[#38bdf8]'
                          : 'bg-[#f97316]'
                    }
                    tickAtPct={CORE_TEMP_REDLINE_PCT}
                  />
                </View>

                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-slate-300/75">体力</Text>
                    <Text className="aotai-tabular block text-xs font-bold text-emerald-300">
                      {`${hud.stamina}%`}
                    </Text>
                  </View>
                  <SegmentedBar pct={hud.stamina} activeColorClass="bg-emerald-400" />
                </View>

                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-slate-300/75">水分</Text>
                    <Text className="aotai-tabular block text-xs font-bold text-[#38bdf8]">
                      {`${hud.hydration}%`}
                    </Text>
                  </View>
                  <SegmentedBar pct={hud.hydration} activeColorClass="bg-[#38bdf8]" />
                </View>

                <View className="flex min-w-0 flex-1 flex-col gap-1">
                  <View className="flex flex-row items-baseline justify-between">
                    <Text className="block text-xs text-slate-300/75">能见</Text>
                    <Text className="aotai-tabular block text-xs font-bold text-[#f5b942]">
                      {`${hud.visibility}%`}
                    </Text>
                  </View>
                  <SegmentedBar pct={hud.visibility} activeColorClass="bg-[#f5b942]" />
                </View>
              </View>

              {/* Progress Bar & Ambient Telemetry */}
              <View className="flex flex-row items-center justify-between gap-2">
                <Text className="aotai-tabular block text-xs font-medium text-slate-100/90">
                  {`主脊进度 ${Math.round(hud.progressPct)}% · 累计 ${hud.distanceM}m`}
                </Text>
                <Text className="aotai-tabular block text-xs text-slate-200/80">
                  {`${hud.ambientTempC}℃ · 体感 ${hud.windChillTempC}℃ · 风 ${hud.windSpeedMs}m/s`}
                </Text>
              </View>
              <View className="relative h-1.5 w-full rounded-full bg-slate-200/20">
                <View
                  className="h-full rounded-full bg-[#f97316]"
                  style={{ width: `${Math.max(3, Math.round(hud.progressPct))}%` }}
                />
                <View
                  className="absolute -top-0.5 h-2.5 w-2.5 rounded-full bg-[#f4f7fa]"
                  style={{
                    left: `${Math.max(2, Math.min(98, hud.progressPct))}%`,
                    transform: 'translateX(-50%)',
                  }}
                />
              </View>
              {/* Active Gear Synergy Pills, Inner Moisture Pill & GPS Ridge Direction */}
              <View className="flex flex-row flex-wrap items-center gap-1 pt-0.5">
                <View
                  className={
                    hud.innerMoisturePct > 65
                      ? 'aotai-pulse rounded border border-[#ef4444]/75 bg-[#3d1115]/90 px-1.5 py-0.5'
                      : hud.innerMoisturePct >= 40
                        ? 'rounded border border-[#f5b942]/65 bg-[#33240d]/85 px-1.5 py-0.5'
                        : 'rounded border border-[#38bdf8]/55 bg-[#0c2738]/80 px-1.5 py-0.5'
                  }
                  onClick={() => setShowMoistureTip((prev) => !prev)}
                >
                  <Text
                    className={
                      hud.innerMoisturePct > 65
                        ? 'aotai-tabular block whitespace-nowrap text-xs font-bold text-red-200'
                        : hud.innerMoisturePct >= 40
                          ? 'aotai-tabular block whitespace-nowrap text-xs font-bold text-[#f5b942]'
                          : 'aotai-tabular block whitespace-nowrap text-xs font-semibold text-[#bae6fd]'
                    }
                  >
                    {`内层湿度 ${hud.innerMoisturePct}%${hud.moistureRatePerSec > 0.4 ? ' ↑' : hud.moistureRatePerSec < -0.4 ? ' ↓' : ''}`}
                  </Text>
                </View>
                {hud.starterBonusId ? (
                  <Text className="block rounded border border-[#f5b942]/50 bg-[#f5b942]/18 px-1.5 py-0.5 text-xs font-bold text-[#f5b942]">
                    {STARTER_BONUSES[hud.starterBonusId].shortBadge}
                  </Text>
                ) : null}
                {hud.synergies.map((syn) => (
                  <Text
                    key={syn.id}
                    className={
                      syn.active
                        ? 'block rounded border border-[#f97316]/50 bg-[#f97316]/18 px-1.5 py-0.5 text-xs font-semibold text-orange-100'
                        : 'block rounded border border-slate-200/15 bg-white/8 px-1.5 py-0.5 text-xs text-slate-300/70'
                    }
                  >
                    {syn.label}
                  </Text>
                ))}
                {hud.zoneId === 'stone_sea' ? (
                  (hud.inventory.crampons || 0) > 0 ? (
                    <Text className="block rounded border border-emerald-400/65 bg-[#0a2b20]/88 px-1.5 py-0.5 text-xs font-bold text-emerald-200">
                      冰爪免疫
                    </Text>
                  ) : (
                    <Text
                      className={
                        hud.iceHazardActive
                          ? 'aotai-pulse block rounded border border-[#f5b942]/80 bg-[#33240d]/92 px-1.5 py-0.5 text-xs font-bold text-[#f5b942]'
                          : 'block rounded border border-[#f5b942]/65 bg-[#33240d]/85 px-1.5 py-0.5 text-xs font-bold text-[#f5b942]'
                      }
                    >
                      无冰爪·易滑
                    </Text>
                  )
                ) : null}
                {hud.gpsGuide && (hud.weather === 'fog' || hud.weather === 'blizzard' || hud.gpsGuide !== '主脊正中') ? (
                  <Text className="block rounded border border-emerald-400/50 bg-emerald-500/18 px-1.5 py-0.5 text-xs font-bold text-emerald-200">
                    {hud.gpsGuide}
                  </Text>
                ) : null}
              </View>
              {showMoistureTip ? (
                <View className="rounded-md border border-[#38bdf8]/40 bg-[#0b1822]/92 px-2 py-1">
                  <Text className="block text-xs leading-4 text-sky-100">
                    {`失温导热倍率 ${getMoistureHeatMultiplier(hud.innerMoisturePct).toFixed(2)}×｜脱羽绒切 1x 稳步散热，或在营地炉头烘烤快速排湿`}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Single-line Narrative Ticker */}
            <View
              className="mt-1.5 flex flex-row items-center gap-1.5 rounded-md border border-slate-200/15 bg-[#0b1014]/80 px-2.5 py-1"
              style={{ pointerEvents: 'auto' }}
              onTouchStart={stopTouch}
              onTouchMove={stopTouch}
              onTouchEnd={stopTouch}
            >
              <View className="h-3 w-0.5 shrink-0 rounded bg-[#f97316]" />
              <Text className="block whitespace-nowrap text-xs font-bold text-[#fb923c]">记录</Text>
              <Text className="block min-w-0 flex-1 truncate text-xs text-[#f4f7fa]">{hud.log}</Text>
            </View>

            {/* Left Contextual Warning Badges + Top-Right AlpineGpsMap */}
            <View className="mt-1.5 flex flex-row items-start justify-between gap-2">
              <View className="flex min-w-0 flex-1 flex-col gap-1.5">
                {hud.upcomingWeather && (hud.inventory.radio || 0) > 0 ? (
                  <View
                    className="rounded-md border border-[#f5b942]/80 bg-[#2d1f0a]/90 px-2.5 py-1.5"
                    style={{ pointerEvents: 'auto' }}
                    onTouchStart={stopTouch}
                    onTouchMove={stopTouch}
                    onTouchEnd={stopTouch}
                    onClick={hud.hasDown && !hud.wearingDown ? handleToggleDown : handleOpenCamp}
                  >
                    <Text className="block text-xs font-bold leading-4 text-[#f5b942]">
                      {`对讲机预警：${hud.upcomingWeather.etaSec}s 后${hud.upcomingWeather.kind === 'blizzard' ? '初冬暴雪' : '白毛风浓雾'}过境`}
                    </Text>
                  </View>
                ) : null}

                {isTempDanger ? (
                  <View className="aotai-quick-urgent rounded-md border border-[#ef4444]/85 bg-[#3d1115]/92 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-red-100">
                      {hud.weatherThreatMsg || '严重失温警戒 · 立即扎营或使用急救毯'}
                    </Text>
                  </View>
                ) : hud.weatherThreatMsg ? (
                  <View className="aotai-pulse rounded-md border border-[#38bdf8]/75 bg-[#0c2738]/90 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-sky-100">
                      {hud.weatherThreatMsg}
                    </Text>
                  </View>
                ) : null}

                {/* Contextual one-tap survival rescue chips when freezing or in blizzard */}
                {(hud.weather === 'blizzard' || isTempAlert || hud.tempRatePerSec <= -0.04) && !hud.tentPitched ? (
                  <View
                    className="flex flex-row flex-wrap gap-1.5"
                    style={{ pointerEvents: 'auto' }}
                    onTouchStart={stopTouch}
                    onTouchMove={stopTouch}
                    onTouchEnd={stopTouch}
                  >
                    {hud.hasDown && !hud.wearingDown ? (
                      <View
                        className="rounded border border-[#f97316] bg-[#361c0c]/95 px-2 py-1"
                        onClick={handleToggleDown}
                      >
                        <Text className="block whitespace-nowrap text-xs font-bold text-[#fb923c]">
                          一键穿羽绒
                        </Text>
                      </View>
                    ) : null}
                    {(hud.inventory.foil || 0) > 0 && isTempAlert ? (
                      <View
                        className="rounded border border-[#ef4444] bg-[#3d1418]/95 px-2 py-1"
                        onClick={() => handleQuickUseItem('foil')}
                      >
                        <Text className="block whitespace-nowrap text-xs font-bold text-red-100">
                          裹急救毯 +{hud.starterBonusId === 'foil' ? '2.4' : '2.0'}℃
                        </Text>
                      </View>
                    ) : null}
                    {(hud.inventory.thermos || 0) > 0 && isTempAlert ? (
                      <View
                        className="rounded border border-[#f5b942] bg-[#33240d]/95 px-2 py-1"
                        onClick={() => handleQuickUseItem('thermos')}
                      >
                        <Text className="block whitespace-nowrap text-xs font-bold text-[#f5b942]">
                          饮热姜水 +1℃
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {hud.gustPhase !== 'calm' ? (
                  <View
                    className={
                      hud.gustPhase === 'gust'
                        ? 'aotai-pulse rounded-md border border-[#ef4444]/85 bg-[#3d1113]/90 px-2.5 py-1.5'
                        : 'rounded-md border border-[#f5b942]/80 bg-[#3a250a]/88 px-2.5 py-1.5'
                    }
                  >
                    <Text
                      className={
                        hud.gustPhase === 'gust'
                          ? 'block text-xs font-bold leading-4 text-red-100'
                          : 'block text-xs font-bold leading-4 text-amber-100'
                      }
                    >
                      {hud.gustPhase === 'gust'
                        ? `${hud.gustDir > 0 ? '→' : '←'} 9级横切强阵风！切 1x 持双杖稳住中轴`
                        : `${hud.gustDir > 0 ? '→' : '←'} 阵风前摇呼啸来袭，注意压低重心`}
                    </Text>
                  </View>
                ) : null}

                {hud.nearCliffEdge ? (
                  <View className="aotai-pulse rounded-md border border-[#f5b942]/80 bg-[#3a250a]/88 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-amber-100">
                      麦秸岭悬崖边缘 · 强侧风警示
                    </Text>
                  </View>
                ) : null}

                {hud.summitReached ? (
                  <View className="rounded-md border border-[#f5b942]/90 bg-[#33240b]/92 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-[#fde68a]">
                      已登顶拔仙台 3771.2m · 自由环视模式
                    </Text>
                  </View>
                ) : hud.highAltitudeStrain ? (
                  <View
                    className={
                      hud.paceMode === 3
                        ? 'aotai-pulse rounded-md border border-[#f59e0b]/95 bg-[#382108]/92 px-2.5 py-1.5'
                        : 'rounded-md border border-[#f59e0b]/80 bg-[#2d1f0a]/90 px-2.5 py-1.5'
                    }
                  >
                    <Text className="block text-xs font-bold leading-4 text-amber-100">
                      {hud.paceMode === 3
                        ? '3600m+ 低氧区 · 体耗 +55% · 速切 1x 匀步'
                        : '3600m+ 低氧区 · 切 1x 匀步'}
                    </Text>
                  </View>
                ) : null}

                {hud.inColdPool && !hud.isCamping && !hud.tentPitched ? (
                  <View className="rounded-md border border-[#38bdf8]/80 bg-[#0b2536]/90 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-[#bae6fd]">
                      谷底冷湖降温 -3.4℃ · 速扎营排湿
                    </Text>
                  </View>
                ) : null}

                {hud.nearMistForkWarn && hud.hasGps ? (
                  <View className="rounded-md border border-[#f5b942]/85 bg-[#2e200a]/92 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-amber-100">
                      前方左岔为死胡同 · 右转沿主脊
                    </Text>
                  </View>
                ) : null}

                {hud.inDeadEnd ? (
                  <View className="rounded-md border border-[#f97316]/80 bg-[#361a0a]/88 px-2.5 py-1.5">
                    <Text className="block text-xs font-bold leading-4 text-orange-100">
                      迷途死胡同支岔 · 请退回主脊玛尼堆
                    </Text>
                  </View>
                ) : null}

                {nearCampName ? (
                  <View
                    className="rounded-md border border-[#f97316]/70 bg-[#25170e]/88 px-2.5 py-1.5"
                    style={{ pointerEvents: 'auto' }}
                    onTouchStart={stopTouch}
                    onTouchMove={stopTouch}
                    onTouchEnd={stopTouch}
                    onClick={handleOpenCamp}
                  >
                    <Text className="block text-xs font-bold leading-4 text-[#fb923c]">
                      {`接近营地：${nearCampName} · 可扎营休整`}
                    </Text>
                  </View>
                ) : null}

                {hud.nearBaiyunExit ? (
                  <View
                    className="rounded-md border border-emerald-400/75 bg-[#0a2b20]/88 px-2.5 py-1.5"
                    style={{ pointerEvents: 'auto' }}
                    onTouchStart={stopTouch}
                    onTouchMove={stopTouch}
                    onTouchEnd={stopTouch}
                    onClick={handleSafeRetreat}
                  >
                    <Text className="block text-xs font-bold leading-4 text-emerald-100">
                      白云峡下撤口 · 点此安全收官
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="shrink-0">
                <AlpineGpsMap
                  exploredKeys={hud.exploredKeys}
                  trailPoints={hud.trailPoints}
                  pos={hud.pos}
                  yaw={hud.yaw}
                  elevationM={hud.elevationM}
                  progressPct={hud.progressPct}
                  zoneName={hud.zoneName}
                  ambientTempC={hud.ambientTempC}
                  windSpeedMs={hud.windSpeedMs}
                  windChillTempC={hud.windChillTempC}
                  totalDistanceM={hud.distanceM}
                  hasGps={hud.hasGps}
                  onToggleExpand={handleMapExpandChange}
                />
              </View>
            </View>

            {/* Open Touch-Look 3D Viewport */}
            <View className="min-h-0 flex-1" />

            {/* Non-blocking cinema-style first-person monologue subtitle bar */}
            {renderedVoice ? (
              <View
                className="mb-2 flex flex-row justify-center px-3"
                style={{
                  pointerEvents: 'none',
                  opacity: showVoiceBar ? 1 : 0,
                  transform: showVoiceBar ? 'translateY(0)' : 'translateY(6px)',
                  transition: showVoiceBar
                    ? 'opacity 220ms ease-out, transform 220ms ease-out'
                    : 'opacity 400ms ease-out, transform 400ms ease-out',
                }}
              >
                <View
                  className="px-3 py-1.5"
                  style={{
                    maxWidth: '94%',
                    backgroundImage:
                      'linear-gradient(90deg, rgba(11,16,20,0.74) 0%, rgba(11,16,20,0.62) 72%, rgba(11,16,20,0.12) 100%)',
                    borderLeft: `2px solid ${renderedVoice.priority === 3 ? '#F87171' : '#38BDF8'}`,
                  }}
                >
                  <Text
                    className="block text-sm leading-5 text-[#f4f7fa]"
                    style={{ textShadow: '0 1px 4px rgba(0, 0, 0, 0.78)' }}
                  >
                    {renderedVoice.text}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Non-blocking floating camp reopen pill after modal-unmasked tent/stove animation */}
            {campQuickPill && !hasModalOpen ? (
              <View className="mb-2 flex flex-row justify-center">
                <View
                  className="flex flex-row items-center gap-2 rounded-full border border-[#f97316]/65 bg-[#121920]/90 py-1.5 pl-3 pr-2"
                  style={{ pointerEvents: 'auto' }}
                  onTouchStart={stopTouch}
                  onTouchMove={stopTouch}
                  onTouchEnd={stopTouch}
                  onClick={handleOpenCamp}
                >
                  <View className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f97316]" />
                  <Text className="block whitespace-nowrap text-xs font-semibold text-[#f4f7fa]">
                    {campQuickPill}
                  </Text>
                  <View
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10"
                    onClick={(e) => {
                      e.stopPropagation()
                      setCampQuickPill(null)
                    }}
                  >
                    <Text className="block text-xs leading-none text-slate-200">×</Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Non-blocking Landmark Interact Floating Button */}
            {(() => {
              const labelMap: Record<string, string> = {
                ban_sign_2560: '检视 · 2560m 禁穿牌',
                nav_tower_plaque: '检视 · 3476m 鳌山导航架',
                yaowang_wall_shrine: '检视 · 药王庙古石墙',
                maijie_warning_post: '检视 · 刀劈梁风口警示',
                shuowozi_spring: '检视 · 水窝子活水山涧',
                baiyun_exit_sign: '检视 · 白云峡下撤口路牌',
                feijiliang_memorial: '检视 · 3481m 飞机梁石台',
                stone_sea_ring: '检视 · 石海避风石阵环',
                wanxian_monolith: '检视 · 万仙阵风口石塔',
                dayehai_overlook_board: '检视 · 大爷海 3590m 观测牌',
                baxian_summit_stele: '检视 · 3771.2m 测绘顶标方碑',
              }
              const id = hud.nearbyInteractableId
              const btnLabel = id ? labelMap[id] : ''
              if (!btnLabel || hasModalOpen) return null
              const isDanger = id === 'ban_sign_2560' || id === 'maijie_warning_post'
              const isSpring = id === 'shuowozi_spring' || id === 'dayehai_overlook_board'
              const isExit = id === 'baiyun_exit_sign'
              const isSummit = id === 'baxian_summit_stele'
              const boxClass = isDanger
                ? 'rounded-lg border border-[#ef4444]/85 bg-[#2b1012]/92 px-3.5 py-2'
                : isSpring
                  ? 'rounded-lg border border-[#38bdf8]/85 bg-[#0b2636]/92 px-3.5 py-2'
                  : isExit
                    ? 'rounded-lg border border-[#34d399]/85 bg-[#0a2b20]/92 px-3.5 py-2'
                    : isSummit
                      ? 'rounded-lg border border-[#fde047]/90 bg-[#36270a]/94 px-3.5 py-2'
                      : 'rounded-lg border border-[#f5b942]/85 bg-[#281e0e]/92 px-3.5 py-2'
              const textClass = isDanger
                ? 'block whitespace-nowrap text-xs font-bold text-red-100'
                : isSpring
                  ? 'block whitespace-nowrap text-xs font-bold text-sky-100'
                  : isExit
                    ? 'block whitespace-nowrap text-xs font-bold text-emerald-100'
                    : isSummit
                      ? 'block whitespace-nowrap text-xs font-bold text-[#fef08a]'
                      : 'block whitespace-nowrap text-xs font-bold text-amber-100'
              return (
                <View className="mb-2 flex flex-row justify-center">
                  <View
                    className={boxClass}
                    style={{ pointerEvents: 'auto' }}
                    onTouchStart={stopTouch}
                    onTouchMove={stopTouch}
                    onTouchEnd={stopTouch}
                    onClick={handleInspectInteractable}
                  >
                    <Text className={textClass}>{btnLabel}</Text>
                  </View>
                </View>
              )
            })()}

            {/* Bottom-Right Survival Action Cluster (Zero Emojis) */}
            <View className="flex flex-row items-end justify-end pb-1">
              <View
                className="flex flex-col items-end gap-2"
                style={{ pointerEvents: 'auto' }}
                onTouchStart={stopTouch}
                onTouchMove={stopTouch}
                onTouchEnd={stopTouch}
                onTouchCancel={stopTouch}
              >
                {hud.summitReached ? (
                  <View
                    className="rounded-xl border border-[#fde047] bg-[#f5b942] px-3.5 py-2"
                    style={{ boxShadow: '0 0 14px rgba(245,185,66,0.45)' }}
                    onClick={handleCompleteSummit}
                  >
                    <Text className="block whitespace-nowrap text-xs font-extrabold text-[#0b1014]">
                      完成 3771.2m 封顶结算
                    </Text>
                  </View>
                ) : null}

                <View className="flex flex-row items-center gap-1.5">
                  <View
                    className={
                      hud.paceMode === 3
                        ? 'rounded-lg border border-[#ef4444] bg-[#3c1518]/92 px-2.5 py-2'
                        : hud.paceMode === 2
                          ? 'rounded-lg border border-[#f97316] bg-[#381d0e]/92 px-2.5 py-2'
                          : 'rounded-lg border border-slate-200/25 bg-[#10161b]/88 px-2.5 py-2'
                    }
                    onClick={handleCyclePace}
                  >
                    <Text
                      className={
                        hud.paceMode === 3
                          ? 'aotai-tabular block whitespace-nowrap text-xs font-bold text-red-100'
                          : hud.paceMode === 2
                            ? 'aotai-tabular block whitespace-nowrap text-xs font-bold text-[#fb923c]'
                            : 'aotai-tabular block whitespace-nowrap text-xs font-semibold text-slate-100'
                      }
                    >
                      {hud.paceMode === 3 ? '3x 强行军' : hud.paceMode === 2 ? '2x 疾行' : '1x 稳步'}
                    </Text>
                  </View>

                  {hud.hasDown ? (
                    <View
                      className={
                        hud.wearingDown
                          ? 'rounded-lg border border-[#38bdf8] bg-[#0e2d3f]/92 px-2.5 py-2'
                          : 'rounded-lg border border-slate-200/25 bg-[#10161b]/88 px-2.5 py-2'
                      }
                      onClick={handleToggleDown}
                    >
                      <Text
                        className={
                          hud.wearingDown
                            ? 'block whitespace-nowrap text-xs font-bold text-[#bae6fd]'
                            : 'block whitespace-nowrap text-xs font-semibold text-slate-100'
                        }
                      >
                        {hud.wearingDown ? '羽绒中' : '穿羽绒'}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View className="flex flex-row items-center gap-1.5">
                  <View
                    className={
                      hud.headlampOn
                        ? 'rounded-lg border border-[#f5b942] bg-[#3a2a0f]/92 px-2.5 py-2'
                        : 'rounded-lg border border-slate-200/25 bg-[#10161b]/88 px-2.5 py-2'
                    }
                    onClick={handleToggleHeadlamp}
                  >
                    <Text
                      className={
                        hud.headlampOn
                          ? 'aotai-tabular block whitespace-nowrap text-xs font-bold text-[#f5b942]'
                          : 'aotai-tabular block whitespace-nowrap text-xs font-semibold text-slate-100'
                      }
                    >
                      {hud.headlampOn
                        ? `头灯开 ${hud.headlampBattery}%`
                        : `头灯关 ${hud.headlampBattery}%`}
                    </Text>
                  </View>

                  <View
                    className={
                      canHighlightRetreat
                        ? 'rounded-lg border border-emerald-400/80 bg-[#0b2e22]/92 px-2.5 py-2'
                        : 'rounded-lg border border-slate-200/25 bg-[#10161b]/88 px-2.5 py-2'
                    }
                    onClick={handleSafeRetreat}
                  >
                    <Text
                      className={
                        canHighlightRetreat
                          ? 'block whitespace-nowrap text-xs font-bold text-emerald-200'
                          : 'block whitespace-nowrap text-xs font-semibold text-slate-100'
                      }
                    >
                      ↩ 安全下撤
                    </Text>
                  </View>
                </View>

                <View className="flex flex-row items-center gap-1.5">
                  <View
                    className={
                      nearCampName || hud.tentPitched
                        ? 'flex h-11 flex-row items-center gap-1.5 rounded-xl border border-[#f97316] bg-[#331c0d]/95 px-3'
                        : 'flex h-11 flex-row items-center gap-1.5 rounded-xl border border-[#f5b942]/50 bg-[#1a1814]/90 px-3'
                    }
                    onClick={handleOpenCamp}
                  >
                    <View
                      className={
                        nearCampName || hud.tentPitched
                          ? 'h-2 w-2 rounded-full bg-[#f97316]'
                          : 'h-2 w-2 rounded-full bg-[#f5b942]'
                      }
                    />
                    <Text
                      className={
                        nearCampName || hud.tentPitched
                          ? 'block whitespace-nowrap text-xs font-bold text-[#fb923c]'
                          : 'block whitespace-nowrap text-xs font-bold text-[#f5b942]'
                      }
                    >
                      {nearCampName ? '避风营地' : hud.tentPitched ? '帐内休整' : '扎营休整'}
                    </Text>
                  </View>

                  <View
                    className={
                      showBag
                        ? 'relative flex h-11 items-center justify-center rounded-xl border border-[#f97316] bg-[#331c0d]/95 px-3.5'
                        : 'relative flex h-11 items-center justify-center rounded-xl border border-slate-200/30 bg-[#10161b]/90 px-3.5'
                    }
                    onClick={handleToggleBag}
                  >
                    <Text className="block whitespace-nowrap text-xs font-bold text-[#f4f7fa]">
                      背包
                    </Text>
                    {bagCount > 0 ? (
                      <View className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border border-[#0b1014] bg-[#f97316] px-1">
                        <Text className="aotai-tabular block text-xs font-extrabold leading-none text-[#0b1014]">
                          {String(bagCount)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <Text
                  className="block whitespace-nowrap rounded bg-[#0b1014]/65 px-2 py-0.5 text-right text-xs text-slate-200/85"
                >
                  左摇杆移动 · 右划屏环顾
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* ----- PHASE 3: SUMMARY & SAFETY REVIEW ----- */}
        {phase === 'summary' && summaryData && endingInfo ? (
          <View className="flex min-h-0 flex-1 flex-col px-3.5 pb-5">
            <ScrollView scrollY className="min-h-0 w-full flex-1">
              <View className="aotai-fade-up mt-2 flex flex-col gap-3 rounded-2xl border border-[#f97316]/35 bg-[#0e151a]/90 p-4">
                <View className="flex flex-row items-center gap-3">
                  <View
                    className={
                      endingInfo.rating === 'S'
                        ? 'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#f97316]'
                        : endingInfo.rating === 'A'
                          ? 'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-emerald-400'
                          : endingInfo.rating === 'B'
                            ? 'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#f5b942]'
                            : 'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#38bdf8]'
                    }
                  >
                    <Text className="block text-3xl font-extrabold text-[#0b1014]">
                      {endingInfo.rating}
                    </Text>
                  </View>
                  <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Text className="block truncate text-xs font-semibold text-[#fb923c]">
                      {`穿越鳌太线 · 演练复盘 · ${endingInfo.rating} 级`}
                    </Text>
                    <Text className="block text-xl font-bold text-[#f4f7fa]">
                      {endingInfo.title}
                    </Text>
                  </View>
                </View>

                <Text className="block text-sm font-semibold text-[#f5b942]">
                  {endingInfo.subtitle}
                </Text>
                {/* Expedition Archetype Badge */}
                <View className="flex flex-col gap-0.5 rounded-xl border border-[#f5b942]/50 bg-[#231b0e]/90 px-3 py-2">
                  <Text className="block text-xs font-bold text-[#fde68a]">
                    {`配装流派徽章 · ${summaryData.badge.name}`}
                  </Text>
                  <Text className="block text-xs leading-4 text-amber-100/88">
                    {summaryData.badge.comment}
                  </Text>
                </View>
                <Text className="block text-sm leading-5 text-slate-100/90">
                  {summaryData.retreatReason || endingInfo.summary}
                </Text>

                {/* 6-Grid Core Metrics */}
                <View className="grid grid-cols-2 gap-2">
                  <View className="flex flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#121a21]/90 px-3 py-2">
                    <Text className="block text-xs text-slate-300/75">最高海拔</Text>
                    <Text className="aotai-tabular block text-lg font-bold text-[#f5b942]">
                      {`${summaryData.maxElevationM}m`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#121a21]/90 px-3 py-2">
                    <Text className="block text-xs text-slate-300/75">最低核心体温</Text>
                    <Text
                      className={
                        summaryData.minCoreTempC < 35.2
                          ? 'aotai-tabular block text-lg font-bold text-[#ef4444]'
                          : summaryData.minCoreTempC < 35.6
                            ? 'aotai-tabular block text-lg font-bold text-[#38bdf8]'
                            : 'aotai-tabular block text-lg font-bold text-[#f4f7fa]'
                      }
                    >
                      {`${summaryData.minCoreTempC.toFixed(1)}℃`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#121a21]/90 px-3 py-2">
                    <Text className="block text-xs text-slate-300/75">最高内层湿度</Text>
                    <Text className="aotai-tabular block text-lg font-bold text-[#38bdf8]">
                      {`${summaryData.maxInnerMoisturePct}%`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#121a21]/90 px-3 py-2">
                    <Text className="block text-xs text-slate-300/75">累计里程</Text>
                    <Text className="aotai-tabular block text-lg font-bold text-[#f4f7fa]">
                      {`${summaryData.distanceM}m`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#121a21]/90 px-3 py-2">
                    <Text className="block text-xs text-slate-300/75">宿营夜数</Text>
                    <Text className="aotai-tabular block text-lg font-bold text-[#fb923c]">
                      {`${summaryData.nightsCamped} 夜`}
                    </Text>
                  </View>
                  <View className="flex flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#121a21]/90 px-3 py-2">
                    <Text className="block text-xs text-slate-300/75">最终背负</Text>
                    <Text className="aotai-tabular block text-lg font-bold text-[#f4f7fa]">
                      {`${summaryData.finalWeightKg.toFixed(1)}kg`}
                    </Text>
                  </View>
                </View>

                {/* Unlocked Album Strip for this Run */}
                {summaryData.unlockedAlbumIds.length > 0 ? (
                  <View className="flex flex-col gap-1.5">
                    <Text className="block text-xs font-bold text-slate-200">
                      {`本次解锁科考剧照（${summaryData.unlockedAlbumIds.length}）`}
                    </Text>
                    <View className="grid grid-cols-3 gap-1.5">
                      {AOTAI_ALBUM_CARDS.filter((c) => summaryData.unlockedAlbumIds.includes(c.id)).map((card) => (
                        <View
                          key={card.id}
                          className="overflow-hidden rounded-lg border border-[#38bdf8]/40 bg-[#0b1014]"
                          onClick={() => {
                            setZoomedAlbumId(card.id)
                            setShowAlbum(true)
                          }}
                        >
                          <Image src={card.photo} mode="aspectFill" className="aspect-video w-full" />
                          <Text className="block truncate px-1 py-0.5 text-center text-xs text-slate-200/90">
                            {card.chapterLabel}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Safety & Legal Compliance Box */}
                <View className="flex flex-col gap-1 rounded-lg border border-[#f5b942]/45 bg-[#20180d]/90 px-3 py-2.5">
                  <Text className="block text-xs font-bold text-[#f5b942]">
                    防失温安全铁律与保护区法规提示
                  </Text>
                  <Text className="block text-xs leading-5 text-amber-100/92">
                    {endingInfo.safetyTip}
                  </Text>
                </View>

                {/* 6 Titles Collection */}
                <View className="flex flex-col gap-1.5">
                  <Text className="block text-xs font-bold text-slate-200">
                    {`称号图鉴（${record.unlockedTitles.length}/${ALL_ENDING_IDS.length}）`}
                  </Text>
                  <View className="grid grid-cols-3 gap-1.5">
                    {ALL_ENDING_IDS.map((id) => {
                      const info = TREK_ENDINGS[id]
                      const unlocked = record.unlockedTitles.includes(id)
                      return (
                        <View
                          key={id}
                          className={
                            unlocked
                              ? 'flex items-center justify-center rounded-md border border-[#f97316]/50 bg-[#f97316]/15 px-1 py-1.5'
                              : 'flex items-center justify-center rounded-md border border-slate-200/10 bg-white/5 px-1 py-1.5'
                          }
                        >
                          <Text
                            className={
                              unlocked
                                ? 'block text-center text-xs font-semibold text-[#f4f7fa]'
                                : 'block text-center text-xs text-slate-300/45'
                            }
                          >
                            {unlocked ? info.title : '未解锁'}
                          </Text>
                        </View>
                      )
                    })}
                  </View>
                </View>

                <View className="mt-1 flex flex-row gap-2">
                  <Button
                    className="h-11 flex-1 rounded-lg border border-[#38bdf8]/55 bg-[#0c2332]/92 text-xs font-bold text-[#bae6fd]"
                    onClick={() => {
                      setZoomedAlbumId(null)
                      setShowAlbum(true)
                    }}
                  >
                    {`查看全六章相册 (${albumStore.unlockedIds.length}/${AOTAI_ALBUM_CARDS.length})`}
                  </Button>
                  <Button
                    className="h-11 flex-1 rounded-lg border border-[#f97316] bg-[#f97316] text-sm font-bold text-[#0b1014]"
                    onClick={handleBackToPrep}
                  >
                    重新配装演练
                  </Button>
                </View>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </View>

      {/* ========== MODAL 1: HARDCORE CAMP INTERACTION ========== */}
      {phase === 'trekking' && showCamp && !hud.activeEvent ? (
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#06090d]/76 p-4"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
        >
          <View
            className="aotai-fade-up flex w-full flex-col gap-3 rounded-2xl border border-[#f97316]/45 bg-[#0e151a]/96 p-4"
            onClick={(e) => {
              e.stopPropagation()
            }}
          >
            <View className="flex flex-row items-center justify-between gap-2">
              <View className="flex flex-col gap-0.5">
                <Text className="block text-lg font-bold text-[#f4f7fa]">
                  {campStatus.camp ? campStatus.camp.name : '临时背风营地'}
                </Text>
                <Text className="block text-xs text-slate-200/80">{campStatus.reason}</Text>
              </View>
              <View
                className="shrink-0 rounded-md bg-slate-200/15 px-2.5 py-1"
                onClick={handleCloseCamp}
              >
                <Text className="block text-xs text-[#f4f7fa]">收起</Text>
              </View>
            </View>

            <View className="flex flex-row gap-2">
              <View className="flex flex-1 flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#151e26] px-2.5 py-2">
                <Text className="block text-xs text-slate-300/75">场地避风系数</Text>
                <Text className="aotai-tabular block text-base font-bold text-[#fb923c]">
                  {`${Math.round(campStatus.shelterFactor * 100)}%`}
                </Text>
              </View>
              <View className="flex flex-1 flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#151e26] px-2.5 py-2">
                <Text className="block text-xs text-slate-300/75">夜间预测低温</Text>
                <Text className="aotai-tabular block text-base font-bold text-[#38bdf8]">
                  {`${campStatus.predictedNightLowC}℃`}
                </Text>
              </View>
              <View className="flex flex-1 flex-col gap-0.5 rounded-lg border border-slate-200/15 bg-[#151e26] px-2.5 py-2">
                <Text className="block text-xs text-slate-300/75">水源</Text>
                <Text className="block text-base font-bold text-[#f4f7fa]">
                  {campStatus.hasWater ? '山涧活水' : '积雪待化'}
                </Text>
              </View>
            </View>

            {hud.lastCampMsg ? (
              <View className="rounded-lg border border-[#f5b942]/35 bg-[#20180d]/85 px-2.5 py-1.5">
                <Text className="block text-xs leading-4 text-amber-100">{hud.lastCampMsg}</Text>
              </View>
            ) : null}

            <View className="flex flex-col gap-2">
              <View
                className={
                  hud.tentPitched
                    ? 'flex flex-row items-center justify-between rounded-xl border border-emerald-400/50 bg-[#0d261e] px-3 py-2.5'
                    : 'flex flex-row items-center justify-between rounded-xl border border-[#f97316]/65 bg-[#2a190e] px-3 py-2.5'
                }
                onClick={() => handleCampAction('pitch_tent')}
              >
                <View className="flex flex-col gap-0.5">
                  <Text className="block text-sm font-bold text-[#f4f7fa]">搭抗风四季帐</Text>
                  <Text className="block text-xs text-slate-200/80">
                    {hud.tentPitched ? '已扎设在身前 · 隔绝 85% 风寒' : '需四季帐 · 隔绝 85% 风寒'}
                  </Text>
                </View>
                <Text className="block whitespace-nowrap text-xs font-bold text-[#fb923c]">
                  {hud.tentPitched ? '已搭好' : '执行 ›'}
                </Text>
              </View>

              <View
                className={
                  hud.boiledAtCamp
                    ? 'flex flex-row items-center justify-between rounded-xl border border-emerald-400/40 bg-[#0d261e]/80 px-3 py-2.5'
                    : 'flex flex-row items-center justify-between rounded-xl border border-[#38bdf8]/55 bg-[#0d2230] px-3 py-2.5'
                }
                onClick={() => handleCampAction('boil_snow')}
              >
                <View className="flex flex-col gap-0.5">
                  <Text className="block text-sm font-bold text-[#f4f7fa]">气罐炉烧雪化水</Text>
                  <Text className="block text-xs text-slate-200/80">
                    {(hud.inventory.stove || 0) > 0
                      ? (hud.inventory.pot || 0) > 0
                        ? '炉+钛锅：水分+48% · 体温+1.2℃ · 体力+22%'
                        : '缺钛锅：收益减半（水分+24% · 体温+0.6℃）'
                      : '未携带高原气罐炉，无法融雪化水'}
                  </Text>
                </View>
                <Text className="block whitespace-nowrap text-xs font-bold text-[#38bdf8]">
                  {hud.boiledAtCamp ? '已补水' : '煮水 ›'}
                </Text>
              </View>

              <View
                className="flex flex-row items-center justify-between rounded-xl border border-[#f5b942]/60 bg-[#261d0f] px-3 py-2.5"
                onClick={() => handleCampAction('sleep_night')}
              >
                <View className="flex flex-col gap-0.5">
                  <Text className="block text-sm font-bold text-[#f4f7fa]">睡袋过夜到日出</Text>
                  <Text className="block text-xs text-slate-200/80">
                    推进至次日 06:45 日照金山 · 校验帐篷与睡袋御寒
                  </Text>
                </View>
                <Text className="block whitespace-nowrap text-xs font-bold text-[#f5b942]">
                  过夜 ›
                </Text>
              </View>

              <View
                className="flex flex-row items-center justify-between rounded-xl border border-slate-200/20 bg-[#151c22] px-3 py-2.5"
                onClick={() => handleCampAction('pack_up')}
              >
                <View className="flex flex-col gap-0.5">
                  <Text className="block text-sm font-bold text-[#f4f7fa]">拔营继续穿越</Text>
                  <Text className="block text-xs text-slate-200/75">
                    收起临时帐篷，重返主脊继续推进
                  </Text>
                </View>
                <Text className="block whitespace-nowrap text-xs font-bold text-slate-200">
                  出发 ›
                </Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* ========== MODAL 2: ALPINE DECISION EVENT ========== */}
      {phase === 'trekking' && hud.activeEvent ? (
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#06090d]/78 p-4"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
        >
          <View className="aotai-fade-up flex w-full flex-col gap-3 rounded-2xl border border-[#f5b942]/50 bg-[#0e151a]/96 p-4">
            <View className="flex flex-row items-center justify-between gap-2">
              <View className="flex flex-row items-center gap-2">
                <View className="h-2 w-2 shrink-0 rounded-full bg-[#f5b942]" />
                <Text className="block text-xs font-bold text-[#f5b942]">主脊突发抉择</Text>
              </View>
              <Text className="block rounded border border-[#f5b942]/45 bg-[#f5b942]/14 px-2 py-0.5 text-xs font-semibold text-[#f5b942]">
                {hud.activeEvent.triggerTag}
              </Text>
            </View>
            <Text className="block text-lg font-bold text-[#f4f7fa]">{hud.activeEvent.title}</Text>
            {(() => {
              const eventPhoto =
                hud.activeEvent.scenePhoto ||
                (hud.activeEvent.albumId === 'album_ch1_tangkou'
                  ? AOTAI_ASSETS.panoCh1Tangkou
                  : '')
              if (!eventPhoto) return null
              return (
                <View className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200/20 bg-[#0b1014]">
                  <Image
                    src={eventPhoto}
                    mode="aspectFill"
                    className="h-full w-full"
                  />
                  <View className="absolute right-2 bottom-2 rounded bg-[#0b1014]/78 px-2 py-0.5">
                    <Text className="block text-xs font-medium text-[#f4f7fa]/92">
                      {hud.activeEvent.sceneCaption || '秦岭实景档案'}
                    </Text>
                  </View>
                </View>
              )
            })()}
            <Text className="block text-xs leading-5 text-slate-200/90">
              {hud.activeEvent.description}
            </Text>

            <View className="flex flex-col gap-2">
              {hud.activeEvent.choices.map((choice) => {
                const locked =
                  Boolean(choice.requiresGear) &&
                  (hud.inventory[choice.requiresGear!] || 0) <= 0
                return (
                  <View
                    key={choice.id}
                    className={
                      locked
                        ? 'flex flex-col gap-1 rounded-xl border border-slate-200/10 bg-[#141a20]/60 px-3 py-2.5 opacity-45'
                        : 'flex flex-col gap-1 rounded-xl border border-[#f97316]/45 bg-[#191614] px-3 py-2.5'
                    }
                    onClick={() => handleEventChoice(choice)}
                  >
                    <View className="flex flex-row items-center justify-between gap-2">
                      <Text className="block text-sm font-bold text-[#f4f7fa]">{choice.label}</Text>
                      {choice.badge ? (
                        <Text
                          className={
                            locked
                              ? 'block shrink-0 rounded bg-slate-600/40 px-1.5 py-0.5 text-xs text-slate-300'
                              : 'block shrink-0 rounded bg-[#f97316]/20 px-1.5 py-0.5 text-xs font-medium text-[#fb923c]'
                          }
                        >
                          {locked && choice.requiresGear
                            ? `缺${GEAR_MAP[choice.requiresGear].name}`
                            : choice.badge}
                        </Text>
                      ) : null}
                    </View>
                    <Text className="block text-xs leading-4 text-slate-200/75">
                      {choice.detail}
                    </Text>
                    {choice.effectChips && choice.effectChips.length > 0 ? (
                      <View className="flex flex-row flex-wrap gap-1 pt-0.5">
                        {choice.effectChips.map((chip) => (
                          <Text
                            key={chip}
                            className={
                              chip.includes('-') && (chip.includes('体温') || chip.includes('体力'))
                                ? 'block rounded bg-red-500/18 px-1.5 py-0.5 text-xs font-medium text-red-200'
                                : 'block rounded bg-emerald-500/16 px-1.5 py-0.5 text-xs font-medium text-emerald-200'
                            }
                          >
                            {chip}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                  </View>
                )
              })}
            </View>
          </View>
        </View>
      ) : null}

      {/* ========== MODAL 3: CONSUMABLES BAG ========== */}
      {phase === 'trekking' && showBag && !hud.activeEvent ? (
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#06090d]/74 p-5"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
          onClick={() => setShowBag(false)}
        >
          <View
            className="aotai-fade-up flex w-full flex-col gap-2.5 rounded-2xl border border-[#f97316]/45 bg-[#0e151a]/96 p-4"
            onClick={(e) => {
              e.stopPropagation()
            }}
          >
            <View className="flex flex-row items-center justify-between">
              <Text className="block text-lg font-bold text-[#f4f7fa]">随身补给包</Text>
              <View
                className="rounded-md bg-slate-200/15 px-2.5 py-1"
                onClick={() => setShowBag(false)}
              >
                <Text className="block text-xs text-[#f4f7fa]">收起</Text>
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
                        ? 'flex flex-row items-center gap-2.5 rounded-lg border border-[#f97316]/35 bg-[#141c23] p-2'
                        : 'flex flex-row items-center gap-2.5 rounded-lg border border-slate-200/10 bg-[#12181d] p-2 opacity-45'
                    }
                    onClick={() => {
                      if (qty > 0) handleUseBagItem(id)
                    }}
                  >
                    <Image
                      src={def.icon}
                      mode="aspectFit"
                      className="h-10 w-10 shrink-0 rounded-md bg-[#10161b]"
                    />
                    <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <Text className="block text-sm font-bold text-[#f4f7fa]">{def.name}</Text>
                      <Text className="block text-xs text-slate-200/75">{def.desc}</Text>
                    </View>
                    <Text
                      className={
                        qty > 0
                          ? 'block whitespace-nowrap text-xs font-bold text-[#fb923c]'
                          : 'block whitespace-nowrap text-xs text-slate-300/60'
                      }
                    >
                      {qty <= 0
                        ? '未携带'
                        : id === 'stove'
                          ? hud.snowCover >= 0.2
                            ? '雪面煮水'
                            : '需积雪'
                          : id === 'filter'
                            ? '水源直饮'
                            : `使用 (${qty})`}
                    </Text>
                  </View>
                )
              })}
            </View>
          </View>
        </View>
      ) : null}

      {/* ========== MODAL 4: PAUSE ========== */}
      {phase === 'trekking' && hud.paused && !showBag && !showCamp && !hud.activeEvent ? (
        <View
          className="absolute inset-0 z-30 flex items-center justify-center bg-[#06090d]/74 p-5"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
        >
          <View className="aotai-fade-up flex w-full flex-col gap-3 rounded-2xl border border-[#f97316]/45 bg-[#0e151a]/96 p-4">
            <Text className="block text-lg font-bold text-[#f4f7fa]">已暂停穿越</Text>
            <Text className="aotai-tabular block text-sm text-slate-200/85">
              {`D${hud.day} ${formatClock(hud.hourOfDay)} · ${hud.zoneName} · 海拔 ${hud.elevationM}m · 体温 ${hud.coreTempC.toFixed(1)}℃`}
            </Text>
            <View className="flex flex-row gap-2.5">
              <Button
                className="h-11 flex-1 rounded-lg border border-slate-200/25 bg-[#151d24] text-sm font-semibold text-slate-100"
                onClick={handleBackToPrep}
              >
                返回重装整备
              </Button>
              <Button
                className="h-11 flex-1 rounded-lg border border-[#f97316] bg-[#f97316] text-sm font-bold text-[#0b1014]"
                onClick={handleTogglePause}
              >
                继续穿越
              </Button>
            </View>
          </View>
        </View>
      ) : null}

      {/* ========== MODAL 5: FULL 6-CHAPTER SURVEY ALBUM (PERSISTED) ========== */}
      {showAlbum ? (
        <View
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#06090d]/84 p-3.5"
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
          onClick={() => {
            setZoomedAlbumId(null)
            setShowAlbum(false)
          }}
        >
          <View
            className="aotai-fade-up flex max-h-[84vh] w-full flex-col gap-2.5 rounded-2xl border border-[#38bdf8]/45 bg-[#0e151a]/96 p-3.5"
            onClick={(e) => {
              e.stopPropagation()
            }}
          >
            <View className="flex flex-row items-center justify-between gap-2">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block truncate text-base font-bold text-[#f4f7fa]">
                  {`秦岭科考影像相册 (${albumStore.unlockedIds.length}/${AOTAI_ALBUM_CARDS.length})`}
                </Text>
                <Text className="block text-xs text-slate-300/75">
                  全六章本地永久归档 · 仅作地貌科考留念
                </Text>
              </View>
              <View
                className="shrink-0 rounded-md bg-slate-200/15 px-2.5 py-1"
                onClick={() => {
                  setZoomedAlbumId(null)
                  setShowAlbum(false)
                }}
              >
                <Text className="block text-xs text-[#f4f7fa]">收起</Text>
              </View>
            </View>

            {/* Persisted historical records strip */}
            <View className="grid grid-cols-4 gap-1.5 rounded-lg border border-slate-200/12 bg-[#121a22] px-2 py-1.5">
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">最高海拔</Text>
                <Text className="aotai-tabular block text-xs font-bold text-[#f5b942]">
                  {`${Math.round(albumStore.bestElevationM)}m`}
                </Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">安全最低</Text>
                <Text className="aotai-tabular block text-xs font-bold text-[#38bdf8]">
                  {`${albumStore.lowestSafeTempC.toFixed(1)}℃`}
                </Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">登顶次数</Text>
                <Text className="aotai-tabular block text-xs font-bold text-[#fb923c]">
                  {String(albumStore.summitCount)}
                </Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">安全下撤</Text>
                <Text className="aotai-tabular block text-xs font-bold text-emerald-300">
                  {String(albumStore.retreatCount)}
                </Text>
              </View>
            </View>

            {(() => {
              const zoomed = zoomedAlbumId
                ? AOTAI_ALBUM_CARDS.find((c) => c.id === zoomedAlbumId && albumStore.unlockedIds.includes(c.id))
                : null
              if (zoomed) {
                return (
                  <View className="flex flex-col gap-2">
                    <View className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#38bdf8]/45 bg-[#0b1014]">
                      <Image src={zoomed.photo} mode="aspectFill" className="h-full w-full" />
                    </View>
                    <View className="flex flex-row items-center justify-between gap-2">
                      <Text className="block min-w-0 flex-1 truncate text-sm font-bold text-[#f4f7fa]">
                        {`${zoomed.chapterLabel} · ${zoomed.title}`}
                      </Text>
                      <View
                        className="shrink-0 rounded-md border border-slate-200/20 bg-[#18222c] px-2.5 py-1"
                        onClick={() => setZoomedAlbumId(null)}
                      >
                        <Text className="block text-xs text-slate-100">返回网格</Text>
                      </View>
                    </View>
                  </View>
                )
              }
              return (
                <ScrollView scrollY className="min-h-0 flex-1">
                  <View className="grid grid-cols-2 gap-2 pb-1">
                    {AOTAI_ALBUM_CARDS.map((card) => {
                      const unlocked = albumStore.unlockedIds.includes(card.id)
                      return (
                        <View
                          key={card.id}
                          className={
                            unlocked
                              ? 'flex flex-col overflow-hidden rounded-xl border border-[#38bdf8]/45 bg-[#121a22]'
                              : 'flex flex-col overflow-hidden rounded-xl border border-slate-200/10 bg-[#11171e]'
                          }
                          onClick={() => {
                            if (unlocked) setZoomedAlbumId(card.id)
                          }}
                        >
                          {unlocked ? (
                            <Image src={card.photo} mode="aspectFill" className="aspect-video w-full" />
                          ) : (
                            <View className="flex aspect-video w-full items-center justify-center bg-[#0a0f14] px-2">
                              <Text className="block text-center text-xs leading-4 text-slate-400/75">
                                {card.unlockHint}
                              </Text>
                            </View>
                          )}
                          <View className="flex flex-row items-center gap-1 px-2 py-1.5">
                            <Text
                              className={
                                unlocked
                                  ? 'block shrink-0 rounded bg-[#38bdf8]/20 px-1 py-0.5 text-xs font-bold text-[#7dd3fc]'
                                  : 'block shrink-0 rounded bg-slate-700/45 px-1 py-0.5 text-xs text-slate-400'
                              }
                            >
                              {card.chapterLabel}
                            </Text>
                            <Text
                              className={
                                unlocked
                                  ? 'block min-w-0 flex-1 truncate text-xs font-medium text-[#f4f7fa]'
                                  : 'block min-w-0 flex-1 truncate text-xs text-slate-400/70'
                              }
                            >
                              {unlocked ? card.title : '待解锁影像'}
                            </Text>
                          </View>
                        </View>
                      )
                    })}
                  </View>
                </ScrollView>
              )
            })()}
          </View>
        </View>
      ) : null}
    </View>
  )
}
