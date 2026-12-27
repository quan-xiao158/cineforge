import {
  AOTAI_CAMPS,
  AOTAI_LANDMARKS,
  BAIYUN_EXIT_POS,
  BAXIAN_TEMPLE_POS,
  CH1_OFFSET_Z,
  DAYEHAI_LAKE_CENTER,
  DAYEHAI_OVERLOOK_POS,
  DAYEHAI_RADIUS,
  MIST_FORK_POS,
  START_POS,
  resolveTrekCollision,
  sampleExploredKeys,
  sampleRidgeCenterX,
  sampleTerrainHeight,
  sampleZoneAt,
  type AotaiCampDef,
  type AotaiZoneDef,
  type Vec3,
} from './aotai-map'
import {
  createVoiceTracker,
  emitCampVoice,
  emitColdVoice,
  emitFatigueVoice,
  emitItemVoice,
  emitLandmarkVoice,
  emitMoistureVoice,
  emitSlipVoice,
  emitThirstVoice,
  emitWeatherVoice,
  emitWindVoice,
  expireVoiceLine,
  type ActiveVoiceLine,
  type VoiceCategory,
  type VoiceLine,
  type VoiceTracker,
} from './trek-voice'
import {
  AOTAI_ALBUM_CARDS,
  INTERACTABLE_EVENTS,
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
  STARTER_BONUSES,
  SUMMIT_CEREMONY_EVENT,
  TREK_EVENTS,
  evaluateExpeditionBadge,
  getDaylightPeriod,
  type AlbumCardDef,
  type DaylightPeriod,
  type ExpeditionBadge,
  type GearId,
  type PersistedAlbumStore,
  type TrekEvent,
  type TrekEventChoice,
  type TrekOutcomeId,
  type WeatherKind,
} from './aotai-data'

export { AOTAI_ALBUM_CARDS, evaluateExpeditionBadge }
export type {
  WeatherKind,
  DaylightPeriod,
  TrekEvent,
  TrekEventChoice,
  TrekOutcomeId,
  GearId,
  ActiveVoiceLine,
  VoiceCategory,
  VoiceLine,
  VoiceTracker,
  ExpeditionBadge,
  AlbumCardDef,
  PersistedAlbumStore,
}

export type CampActionKind = 'pitch_tent' | 'boil_snow' | 'sleep_night' | 'pack_up'
export type PaceMode = 1 | 2 | 3

export type EquipAnimKind =
  | 'poles'
  | 'gps'
  | 'foil'
  | 'stove'
  | 'tent'
  | 'thermos'
  | 'headlamp'
  | 'ration'
  | 'filter'
  | 'down_on'
  | 'down_off'
  | 'crampons'

export type GearLoadout = Record<GearId, number>

/** Analog 360° joystick input in [-1, 1]; moveY > 0 forward, moveY < 0 reverse. */
export interface TrekMoveInput {
  moveX: number
  moveY: number
}

export interface TrekTrailPoint {
  x: number
  z: number
  elevationM: number
  day: number
}

export interface EquipAnimState {
  kind: EquipAnimKind
  startedAtMs: number
  durationMs: number
}

export interface UpcomingWeatherAlert {
  kind: WeatherKind
  etaSec: number
  announced: boolean
}

export interface CanCampStatus {
  canPitch: boolean
  hasTent: boolean
  inOfficialCamp: boolean
  camp: AotaiCampDef | null
  shelterFactor: number
  hasWater: boolean
  onKnifeEdge: boolean
  predictedNightLowC: number
  reason: string
}

export interface CampActionResult {
  ok: boolean
  action: CampActionKind
  message: string
  sleptNight?: boolean
  survivedWell?: boolean
}

export interface TrekState {
  phase: 'trekking' | 'summary'
  paused: boolean
  /** World pose: yaw=0 faces -Z, positive yaw turns left (CCW). */
  pos: Vec3
  yaw: number
  pitch: number
  vel: Vec3
  isMoving: boolean
  paceMode: PaceMode
  /** Spatial telemetry */
  elevationM: number
  maxElevationM: number
  progressPct: number
  maxProgressPct: number
  totalDistanceM: number
  zoneId: AotaiZoneDef['id']
  zoneName: string
  chapterIndex: 1 | 2 | 3 | 4 | 5 | 6
  slopeDeg: number
  nearCliffEdge: boolean
  inDeadEnd: boolean
  inStreamZone: boolean
  inColdPool: boolean
  nearMistForkWarn: boolean
  iceHazardActive: boolean
  highAltitudeStrain: boolean
  summitReached: boolean
  nearbyInteractableId: string | null
  nearBaiyunExit: boolean
  nearCampId: AotaiCampDef['id'] | null
  nearSummit: boolean
  collidedBoundary: boolean
  /** Four core vital signs + inner moisture hypothermia dimension */
  coreTempC: number
  minCoreTempC: number
  tempRatePerSec: number
  innerMoisturePct: number
  maxInnerMoisturePct: number
  moistureRatePerSec: number
  stamina: number
  hydration: number
  visibility: number
  /** Multi-day alpine clock & microclimate */
  day: number
  hourOfDay: number
  daylightPeriod: DaylightPeriod
  weather: WeatherKind
  weatherTimerSec: number
  upcomingWeather: UpcomingWeatherAlert | null
  blizzardExposeSec: number
  weatherThreatMsg: string
  ambientTempC: number
  windSpeedMs: number
  windChillTempC: number
  snowCover: number
  fogDensity: number
  windBoostSec: number
  gustPhase: 'calm' | 'windup' | 'gust'
  gustDir: -1 | 1
  gustCycleSec: number
  slipCooldownSec: number
  cameraShake: number
  frostOverlay: number
  /** Headlamp, active down jacket & gear state */
  headlampOn: boolean
  headlampAutoTriggered: boolean
  headlampBattery: number
  wearingDown: boolean
  starterBonusId: 'gps' | 'foil' | 'stove' | null
  loadout: GearLoadout
  inventory: GearLoadout
  totalWeightKg: number
  coldProtectionC: number
  /** Camp state */
  isCamping: boolean
  tentPitched: boolean
  tentPos: Vec3 | null
  tentYaw: number
  boiledAtCamp: boolean
  nightsCamped: number
  campsUsed: string[]
  lastCampMsg: string
  /** Map exploration & trail */
  exploredKeys: string[]
  trailPoints: TrekTrailPoint[]
  /** Events, animations & logs */
  activeEvent: TrekEvent | null
  triggeredEventIds: string[]
  inspectedInteractables: string[]
  unlockedAlbumIds: string[]
  completedChapters: number[]
  eventCooldownSec: number
  elapsedSec: number
  lastLogTickSec: number
  log: string
  logHistory: string[]
  activeEquipAnim: EquipAnimState | null
  activeVoiceLine: ActiveVoiceLine | null
  voiceLastAt: VoiceTracker
  cramponsAnimShown?: boolean
  cliffHapticCooldownSec: number
  outcome: TrekOutcomeId | null
  retreatReason: string
}

const PITCH_LIMIT_RAD = 0.85
const EXPLORE_RADIUS_M = 16
const TRAIL_SAMPLE_DIST_M = 3.0
const MAX_TRAIL_POINTS = 260
/** ~150 real seconds = 11.5 game hours (08:30 -> 20:00 dusk/night). */
const GAME_HOURS_PER_REAL_SEC = 11.5 / 150
const BASE_WALK_SPEED_MPS = 2.45
const PACE_SPEED_MULT: Record<PaceMode, number> = { 1: 1.0, 2: 1.95, 3: 2.95 }
const PACE_STAMINA_MULT: Record<PaceMode, number> = { 1: 1.0, 2: 1.22, 3: 1.50 }
const PACE_WATER_MULT: Record<PaceMode, number> = { 1: 1.0, 2: 1.15, 3: 1.35 }
const PACE_HEAT_MULT: Record<PaceMode, number> = { 1: 1.0, 2: 1.28, 3: 1.52 }

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function createEmptyLoadout(): GearLoadout {
  return GEAR_ITEMS.reduce((acc, item) => {
    acc[item.id] = 0
    return acc
  }, {} as GearLoadout)
}

export function createDefaultLoadout(preselect?: string): GearLoadout {
  const loadout = createEmptyLoadout()
  for (const id of REQUIRED_GEAR_IDS) {
    loadout[id] = 1
  }
  // OpenCard preselect grants tangible starting synergy kit!
  if (preselect === 'gps') {
    loadout.gps = 1
    loadout.poles = Math.max(1, loadout.poles || 0)
  } else if (preselect === 'foil') {
    loadout.foil = Math.max(2, loadout.foil || 0)
  } else if (preselect === 'stove') {
    loadout.stove = 1
    loadout.pot = Math.max(1, loadout.pot || 0)
  } else if (preselect && preselect in GEAR_MAP) {
    loadout[preselect as GearId] = Math.max(1, loadout[preselect as GearId] || 0)
  }
  return loadout
}

export function calcLoadoutMetrics(loadout: GearLoadout) {
  let weightKg = 0
  let coldRatingC = 0
  let totalCount = 0
  for (const item of GEAR_ITEMS) {
    const qty = Math.max(0, Math.min(item.maxQty, loadout[item.id] || 0))
    if (qty <= 0) continue
    totalCount += qty
    weightKg += qty * item.weightKg
    if (item.coldRatingC) {
      coldRatingC += item.coldRatingC
    }
  }
  const missingRequired = REQUIRED_GEAR_IDS.filter((id) => (loadout[id] || 0) <= 0)
  const ratingLabel =
    coldRatingC >= 20 ? '极寒 S' : coldRatingC >= 15 ? '高寒 A' : coldRatingC >= 9 ? '基础 B' : '不足 C'
  const hasStove = (loadout.stove || 0) > 0
  const hasSleepbag = (loadout.sleepbag || 0) > 0
  const rationCount = loadout.ration || 0
  const thermosCount = loadout.thermos || 0
  const estDays = Number(
    clamp(
      1.2 +
        (hasSleepbag ? 0.9 : 0) +
        (hasStove ? 0.7 : 0) +
        rationCount * 0.35 +
        thermosCount * 0.25,
      1.0,
      4.5,
    ).toFixed(1),
  )

  return {
    weightKg: Number(weightKg.toFixed(2)),
    coldRatingC,
    coldRatingLabel: ratingLabel,
    estDays,
    totalCount,
    missingRequired,
    isOverweight: weightKg > RECOMMENDED_MAX_WEIGHT_KG,
    canStart: missingRequired.length === 0,
  }
}

export function formatClock(hourOfDay: number): string {
  const h = ((hourOfDay % 24) + 24) % 24
  const hh = Math.floor(h)
  const mm = Math.floor((h - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function appendLog(state: TrekState, msg: string) {
  if (state.log === msg) return
  state.log = msg
  state.logHistory.push(msg)
  if (state.logHistory.length > 28) {
    state.logHistory.shift()
  }
}

const EQUIP_ANIM_MS: Record<EquipAnimKind, number> = {
  poles: 900,
  gps: 1550,
  foil: 1900,
  stove: 2300,
  tent: 2400,
  thermos: 1800,
  headlamp: 700,
  ration: 1500,
  filter: 1600,
  down_on: 1200,
  down_off: 1200,
  crampons: 1400,
}

export function triggerEquipAnim(
  state: TrekState,
  kind: EquipAnimKind,
  durationMs?: number,
): void {
  state.activeEquipAnim = {
    kind,
    startedAtMs: Date.now(),
    durationMs: durationMs ?? EQUIP_ANIM_MS[kind] ?? 1100,
  }
}

function calcWindChill(tempC: number, windMs: number): number {
  const windKmh = Math.max(0, windMs * 3.6)
  if (windKmh < 4.8 || tempC > 10) return Number(tempC.toFixed(1))
  const wc =
    13.12 +
    0.6215 * tempC -
    11.37 * Math.pow(windKmh, 0.16) +
    0.3965 * tempC * Math.pow(windKmh, 0.16)
  return Number(Math.min(tempC, wc).toFixed(1))
}

function isInValleyColdPool(zoneId: AotaiZoneDef['id'], hourOfDay: number): boolean {
  return zoneId === 'shuowozi_camp' && (hourOfDay >= 17.5 || hourOfDay < 6.5)
}

function computeAmbientTempC(
  elevationM: number,
  hourOfDay: number,
  weather: WeatherKind,
  inColdPool = false,
): number {
  const elevOffset = -((elevationM - 3100) / 100) * 0.85
  const diurnal = Math.sin(((hourOfDay - 8) / 24) * Math.PI * 2) * 5.8 - 3.6
  const weatherMod =
    weather === 'blizzard'
      ? -7.6
      : weather === 'fog'
        ? -3.4
        : weather === 'night'
          ? -4.8
          : 2.2
  const coldPoolDrop = inColdPool ? (weather === 'blizzard' ? 1.6 : 3.4) : 0
  return Number((elevOffset + diurnal + weatherMod - coldPoolDrop).toFixed(1))
}

function computeWindSpeedMs(
  zone: AotaiZoneDef,
  weather: WeatherKind,
  windBoostSec: number,
): number {
  const base = 3.0 + zone.crosswindFactor * 10.5
  const weatherMult =
    weather === 'blizzard'
      ? 1.92
      : weather === 'fog'
        ? 1.38
        : weather === 'night'
          ? 0.96
          : 0.72
  const boost = windBoostSec > 0 ? 1.35 : 1.0
  return Number(clamp(base * weatherMult * boost, 1.5, 26.0).toFixed(1))
}

function computePredictedNightLowC(elevationM: number, weather: WeatherKind): number {
  const elevDrop = ((elevationM - 3100) / 100) * 0.65
  const stormDrop = weather === 'blizzard' ? 2.6 : 0
  return Number(clamp(-15.5 - elevDrop - stormDrop, -22, -13).toFixed(1))
}

export function createTrekSession(
  loadout: GearLoadout,
  starterBonus?: 'gps' | 'foil' | 'stove' | null,
  startChapter: 1 | 2 | 3 | 4 | 5 | 6 = 1,
): TrekState {
  const metrics = calcLoadoutMetrics(loadout)
  const spawnZ =
    startChapter === 6
      ? -533
      : startChapter === 5
        ? -506
        : startChapter === 4
          ? -426
          : startChapter === 3
            ? -384
            : startChapter === 2
              ? -152
              : START_POS.z
  const spawnX = startChapter === 1 ? START_POS.x : sampleRidgeCenterX(spawnZ)
  const spawnPos: Vec3 = {
    x: Number(spawnX.toFixed(2)),
    y: Number(sampleTerrainHeight(spawnX, spawnZ).toFixed(3)),
    z: spawnZ,
  }
  const startZone = sampleZoneAt(spawnPos.x, spawnPos.z)
  const startElev =
    startChapter === 6
      ? 3695
      : startChapter === 5
        ? 3545
        : startChapter === 4
          ? 3262
          : startChapter === 3
            ? 3288
            : startChapter === 2
              ? 3250
              : 1800
  const startDay = startChapter
  const startHour =
    startChapter === 6
      ? 6.75
      : startChapter === 5
        ? 6.35
        : startChapter === 4
          ? 8.25
          : startChapter === 3
            ? 15.6
            : startChapter === 2
              ? 7.5
              : 8.6
  const startWeather: WeatherKind = startChapter === 4 ? 'fog' : 'clear'
  const startInColdPool = isInValleyColdPool(startZone.id, startHour)
  const startTemp = computeAmbientTempC(startElev, startHour, startWeather, startInColdPool)
  const startWind = computeWindSpeedMs(startZone, startWeather, 0)
  const lookTargetZ =
    startChapter === 6
      ? -546
      : startChapter === 5
        ? -526
        : startChapter === 4
          ? -455
          : startChapter === 3
            ? -402
            : spawnZ - 12
  const startYaw = Number(
    Math.atan2(-(sampleRidgeCenterX(lookTargetZ) - spawnPos.x), Math.max(1, spawnZ - lookTargetZ)).toFixed(4),
  )
  const startPitch =
    startChapter === 6
      ? 0.16
      : startChapter === 5
        ? 0.12
        : startChapter === 4
          ? 0.12
          : startChapter === 3
            ? -0.06
            : startChapter === 2
              ? 0.08
              : 0.14
  const startProgress =
    startChapter === 1 ? 0 : Number(((-spawnZ) / Math.abs(BAXIAN_TEMPLE_POS.z) * 100).toFixed(1))
  const bonusDef = starterBonus ? STARTER_BONUSES[starterBonus] : null
  const startLog =
    startChapter === 6
      ? 'D6 06:45 晨光破晓！前方 14 米陡雪脊尽头即是秦岭主峰拔仙台 3771.2m，稳住最后一口气！'
      : startChapter === 5
        ? 'D5 06:21 踏入 3545m 万仙阵雪脊！海拔逼近 3600m 稀薄空气层，请切回 1x 匀步，右侧支岔可俯瞰大爷海冰斗湖。'
        : startChapter === 4
          ? 'D4 08:15 告别水窝子林线，踏入零植被的飞机梁与九重石海！白毛风薄雾已起，盯紧冰爪与离线轨迹。'
          : startChapter === 3
            ? 'D3 15:36 陡降进入水窝子落叶松谷底！西侧有活水山涧，右侧直通白云峡安全下撤口。'
            : startChapter === 2
              ? 'D2 07:30 离开盆景园林线！迎着清晨日照金山向 3476m 鳌山导航架进发。'
              : bonusDef
                ? `已激活「${bonusDef.name}」：自塘口村 1800m 入山，留意山涧涉水与火烧坡内层湿度。`
                : '塘口村 1800m 湿泥密林起攀！切记控速排汗，过 2560m 禁穿牌与火烧坡前往盆景园。'
  const ch1Ids = ['ch1_swollen_stream', 'ch1_huoshaopo_sweat', 'ch1_bonsai_overlook']
  const ch2Ids = ['ch2_timberline_wind', 'ch2_xipaoma_mist', 'ch2_maijie_complete']
  const ch3Ids = ['ch3_valley_cold_pool', 'ch3_baiyun_farewell', 'ch3_shuowozi_depart', 'shuowozi_retreat']
  const ch4Ids = ['ch4_feijiliang_ascent', 'ch4_deadend_trap', 'ch4_stone_sea_complete', 'stone_sea_rock']
  const ch5Ids = ['ch5_wanxian_altitude', 'ch5_dayehai_cirque_survey', 'ch5_wanxian_complete']
  const preTriggered =
    startChapter === 6
      ? [...ch1Ids, ...ch2Ids, ...ch3Ids, ...ch4Ids, ...ch5Ids]
      : startChapter === 5
        ? [...ch1Ids, ...ch2Ids, ...ch3Ids, ...ch4Ids]
        : startChapter === 4
          ? [...ch1Ids, ...ch2Ids, ...ch3Ids]
          : startChapter === 3
            ? [...ch1Ids, ...ch2Ids]
            : startChapter === 2
              ? [...ch1Ids]
              : []
  const preCompleted =
    startChapter === 6
      ? [1, 2, 3, 4, 5]
      : startChapter === 5
        ? [1, 2, 3, 4]
        : startChapter === 4
          ? [1, 2, 3]
          : startChapter === 3
            ? [1, 2]
            : startChapter === 2
              ? [1]
              : []

  return {
    phase: 'trekking',
    paused: false,
    pos: { ...spawnPos },
    yaw: startYaw,
    pitch: startPitch,
    vel: { x: 0, y: 0, z: 0 },
    isMoving: false,
    paceMode: 1,
    elevationM: startElev,
    maxElevationM: startElev,
    progressPct: startProgress,
    maxProgressPct: startProgress,
    totalDistanceM: 0,
    zoneId: startZone.id,
    zoneName: startZone.name,
    chapterIndex: startZone.chapterIndex,
    slopeDeg: startChapter === 6 ? 9 : startChapter === 5 ? 9 : startChapter === 4 ? 10 : startChapter === 3 ? 11 : startChapter === 2 ? 6 : 11,
    nearCliffEdge: false,
    inDeadEnd: false,
    inStreamZone: false,
    inColdPool: startInColdPool,
    nearMistForkWarn: false,
    iceHazardActive: startChapter === 4 && startZone.snowBase >= 0.3,
    highAltitudeStrain: startElev >= 3600,
    summitReached: false,
    nearbyInteractableId: null,
    nearBaiyunExit: false,
    nearCampId: null,
    nearSummit: false,
    collidedBoundary: false,
    coreTempC:
      startChapter === 6
        ? 36.3
        : startChapter === 5
          ? 36.4
          : startChapter === 4
            ? 36.5
            : startChapter === 3
              ? 36.4
              : startChapter === 2
                ? 36.8
                : 37.0,
    minCoreTempC:
      startChapter === 6
        ? 36.3
        : startChapter === 5
          ? 36.4
          : startChapter === 4
            ? 36.5
            : startChapter === 3
              ? 36.4
              : startChapter === 2
                ? 36.8
                : 37.0,
    tempRatePerSec: 0,
    innerMoisturePct:
      startChapter === 6
        ? 18
        : startChapter === 5
          ? 20
          : startChapter === 4
            ? 24
            : startChapter === 3
              ? 32
              : startChapter === 2
                ? 18
                : 10,
    maxInnerMoisturePct:
      startChapter === 6
        ? 18
        : startChapter === 5
          ? 20
          : startChapter === 4
            ? 24
            : startChapter === 3
              ? 32
              : startChapter === 2
                ? 18
                : 10,
    moistureRatePerSec: 0,
    stamina:
      startChapter === 6
        ? 76
        : startChapter === 5
          ? 80
          : startChapter === 4
            ? 84
            : startChapter === 3
              ? 78
              : startChapter === 2
                ? 92
                : 100,
    hydration:
      startChapter === 6
        ? 72
        : startChapter === 5
          ? 74
          : startChapter === 4
            ? 76
            : startChapter === 3
              ? 64
              : startChapter === 2
                ? 88
                : 96,
    visibility:
      startChapter === 6 ? 94 : startChapter === 5 ? 92 : startChapter === 4 ? 72 : startChapter === 3 ? 92 : 96,
    day: startDay,
    hourOfDay: startHour,
    daylightPeriod: getDaylightPeriod(startHour),
    weather: startWeather,
    weatherTimerSec: 26,
    upcomingWeather: null,
    blizzardExposeSec: 0,
    weatherThreatMsg: '',
    ambientTempC: startTemp,
    windSpeedMs: startWind,
    windChillTempC: calcWindChill(startTemp, startWind),
    snowCover: startZone.snowBase,
    fogDensity: startWeather === 'fog' ? 0.72 : 0.12,
    windBoostSec: 0,
    gustPhase: 'calm',
    gustDir: 1,
    gustCycleSec: 0,
    slipCooldownSec: 0,
    cameraShake: 0,
    frostOverlay: 0,
    headlampOn: false,
    headlampAutoTriggered: false,
    headlampBattery: 100,
    wearingDown: false,
    starterBonusId: starterBonus ?? null,
    loadout: { ...loadout },
    inventory: { ...loadout },
    totalWeightKg: metrics.weightKg,
    coldProtectionC: metrics.coldRatingC,
    isCamping: false,
    tentPitched: false,
    tentPos: null,
    tentYaw: 0,
    boiledAtCamp: false,
    nightsCamped: 0,
    campsUsed: [],
    lastCampMsg: '',
    exploredKeys: sampleExploredKeys(spawnPos, EXPLORE_RADIUS_M),
    trailPoints: [{ x: spawnPos.x, z: spawnPos.z, elevationM: startElev, day: startDay }],
    activeEvent: null,
    triggeredEventIds: preTriggered,
    inspectedInteractables: [],
    unlockedAlbumIds: [],
    completedChapters: preCompleted,
    eventCooldownSec: 12,
    elapsedSec: 0,
    lastLogTickSec: 0,
    log: startLog,
    logHistory: [startLog],
    activeEquipAnim: null,
    activeVoiceLine: null,
    voiceLastAt: createVoiceTracker(),
    cramponsAnimShown: false,
    cliffHapticCooldownSec: 0,
    outcome: null,
    retreatReason: '',
  }
}

export function cyclePaceMode(state: TrekState): PaceMode {
  if (state.paceMode === 1) {
    if (state.stamina < 15) {
      appendLog(state, '体力低于 15%，暂无法加速，请先补给或休息！')
      return 1
    }
    state.paceMode = 2
    appendLog(state, '已切至 2x 疾行模式：步速 ×1.95，体力耗损 +22%。')
  } else if (state.paceMode === 2) {
    if (state.stamina < 22) {
      state.paceMode = 1
      appendLog(state, '体力偏低自动切回 1x 稳步模式。')
    } else {
      state.paceMode = 3
      appendLog(state, '已切至 3x 强行军模式：步速 ×2.95，体力耗损 +50%、产热加快！')
    }
  } else {
    state.paceMode = 1
    appendLog(state, '已切回 1x 稳步模式：最省体力与水分。')
  }
  return state.paceMode
}

export function toggleDownJacket(state: TrekState): boolean {
  if ((state.inventory.down || 0) <= 0) {
    appendLog(state, '未携带 800蓬羽绒服，无法开启锁温层！')
    return false
  }
  state.wearingDown = !state.wearingDown
  triggerEquipAnim(state, state.wearingDown ? 'down_on' : 'down_off')
  emitItemVoice(state, state.wearingDown ? 'down_on' : 'down_off')
  appendLog(
    state,
    state.wearingDown
      ? '已穿上 800蓬羽绒服！户外散热速率骤降 -48%，晴天疾行请注意补水。'
      : '已脱下羽绒服收纳散热，减少出汗失水。',
  )
  return state.wearingDown
}

export function getActiveGearSynergies(state: TrekState): { id: string; label: string; active: boolean }[] {
  const out: { id: string; label: string; active: boolean }[] = []
  if ((state.inventory.hardshell || 0) > 0) out.push({ id: 'hardshell', label: '硬壳防风', active: true })
  if ((state.inventory.down || 0) > 0) out.push({ id: 'down', label: state.wearingDown ? '羽绒锁温中' : '羽绒待穿', active: state.wearingDown })
  if ((state.inventory.crampons || 0) > 0) out.push({ id: 'crampons', label: '冰爪防滑', active: state.snowCover > 0.35 || state.slopeDeg > 16 })
  if ((state.inventory.poles || 0) > 0) out.push({ id: 'poles', label: '双杖省力', active: true })
  if ((state.inventory.radio || 0) > 0) out.push({ id: 'radio', label: '对讲预警', active: Boolean(state.upcomingWeather) })
  if ((state.inventory.gloves || 0) > 0) out.push({ id: 'gloves', label: '手套防冻', active: state.ambientTempC < -4 })
  if ((state.inventory.stove || 0) > 0 && (state.inventory.pot || 0) > 0) out.push({ id: 'stove_pot', label: '炉锅协同×2', active: true })
  return out.slice(0, 5)
}

export function getGpsGuidance(state: TrekState): string {
  if ((state.inventory.gps || 0) <= 0) return ''
  if (state.nearMistForkWarn && !state.inDeadEnd) {
    return '前方左侧为闭塞支岔，主脊偏右沿玛尼堆直行'
  }
  const cx = sampleRidgeCenterX(state.pos.z)
  const dx = cx - state.pos.x
  if (Math.abs(dx) < 1.8) return '主脊正中'
  // Facing north (-Z): yaw=0 -> right is +X, left is -X
  const dirX = dx > 0 ? 1 : -1
  const rightDot = Math.cos(state.yaw) * dirX
  if (rightDot > 0.3) return '主脊偏右 →'
  if (rightDot < -0.3) return '← 主脊偏左'
  return dx > 0 ? '主脊在东侧' : '主脊在西侧'
}

export function canCampHere(state: TrekState): CanCampStatus {
  const hasTent = (state.inventory.tent || 0) > 0
  const camp = state.nearCampId
    ? AOTAI_CAMPS.find((c) => c.id === state.nearCampId) ?? null
    : null
  const onKnifeEdge = state.zoneId === 'maijie_ridge' && !camp
  const zone = sampleZoneAt(state.pos.x, state.pos.z)
  const shelterFactor = camp ? camp.shelterFactor : zone.shelterFactor
  const hasWater = Boolean(camp?.hasWater)
  const predictedNightLowC = computePredictedNightLowC(state.elevationM, state.weather)

  if (!hasTent) {
    return {
      canPitch: false,
      hasTent: false,
      inOfficialCamp: Boolean(camp),
      camp,
      shelterFactor,
      hasWater,
      onKnifeEdge,
      predictedNightLowC,
      reason: '未携带抗风四季帐，无法搭设庇护所。',
    }
  }
  if (onKnifeEdge) {
    return {
      canPitch: true,
      hasTent: true,
      inOfficialCamp: false,
      camp: null,
      shelterFactor: 0.14,
      hasWater: false,
      onKnifeEdge: true,
      predictedNightLowC,
      reason: '麦秸岭刃脊风力极强，仅建议应急迫降，尽快移步药王庙或水窝子。',
    }
  }
  if (camp) {
    return {
      canPitch: true,
      hasTent: true,
      inOfficialCamp: true,
      camp,
      shelterFactor,
      hasWater,
      onKnifeEdge: false,
      predictedNightLowC,
      reason: `处于「${camp.name}」：${camp.desc}`,
    }
  }
  return {
    canPitch: true,
    hasTent: true,
    inOfficialCamp: false,
    camp: null,
    shelterFactor,
    hasWater: false,
    onKnifeEdge: false,
    predictedNightLowC,
    reason: '可利用背风洼地应急扎营，建议优先靠拢三大指定营地。',
  }
}

export function applyCampAction(state: TrekState, action: CampActionKind): CampActionResult {
  if (state.phase !== 'trekking') {
    return { ok: false, action, message: '当前不在穿越流程中。' }
  }
  const status = canCampHere(state)

  if (action === 'pitch_tent') {
    if (!status.hasTent) {
      return { ok: false, action, message: '背包中缺少抗风四季帐！' }
    }
    if (state.tentPitched) {
      return { ok: true, action, message: '四季帐已稳固扎设在身前，隔绝 85% 寒风并持续回暖。' }
    }
    const rawTx = state.pos.x - Math.sin(state.yaw) * 3.2
    const rawTz = state.pos.z - Math.cos(state.yaw) * 3.2
    const resolved = resolveTrekCollision(state.pos, { x: rawTx, y: state.pos.y, z: rawTz })
    state.tentPitched = true
    state.tentPos = {
      x: Number(resolved.pos.x.toFixed(2)),
      y: Number(sampleTerrainHeight(resolved.pos.x, resolved.pos.z).toFixed(3)),
      z: Number(resolved.pos.z.toFixed(2)),
    }
    state.tentYaw = state.yaw + Math.PI
    state.boiledAtCamp = false
    state.isCamping = true
    state.blizzardExposeSec = 0
    triggerEquipAnim(state, 'tent')
    emitCampVoice(state, 'pitch_tent')
    if (status.camp && !state.campsUsed.includes(status.camp.name)) {
      state.campsUsed.push(status.camp.name)
    }
    const msg = status.inOfficialCamp
      ? `已在${status.camp?.shortName}扎起抗风四季帐，风寒隔绝 85%！`
      : status.onKnifeEdge
        ? '已于刃脊紧急压石扎帐！风力仍强，请尽快生火化水或过夜后撤离。'
        : '抗风四季帐搭建完成，暴雪寒风已被牢牢挡在外帐之外。'
    state.lastCampMsg = msg
    appendLog(state, msg)
    return { ok: true, action, message: msg }
  }

  if (action === 'boil_snow') {
    const hasStove = (state.inventory.stove || 0) > 0
    const hasPot = (state.inventory.pot || 0) > 0
    if (!hasStove) {
      const msg = status.hasWater
        ? '未携带高原气罐炉无法烧开热水；若带滤芯可在背包直接饮用山涧活水。'
        : '未携带高原气罐炉，无法在此融雪化水。'
      state.lastCampMsg = msg
      return { ok: false, action, message: msg }
    }
    if (state.boiledAtCamp) {
      const msg = '本营地已完成烧雪化水，热饮补给已充分蓄满。'
      state.lastCampMsg = msg
      return { ok: true, action, message: msg }
    }
    state.boiledAtCamp = true
    triggerEquipAnim(state, 'stove')
    emitCampVoice(state, 'boil_snow')
    if (hasPot) {
      state.hydration = clamp(state.hydration + 50, 0, 100)
      state.coreTempC = Number(clamp(state.coreTempC + 1.35, 34.0, 37.0).toFixed(2))
      state.stamina = clamp(state.stamina + 24, 0, 100)
      state.innerMoisturePct = Number(clamp(state.innerMoisturePct - 45, 0, 100).toFixed(1))
      const msg = '气罐炉 + 钛锅沸雪烘烤：水分 +50%、体温 +1.35℃、内层湿度 -45%！'
      state.lastCampMsg = msg
      appendLog(state, msg)
      return { ok: true, action, message: msg }
    }
    state.hydration = clamp(state.hydration + 25, 0, 100)
    state.coreTempC = Number(clamp(state.coreTempC + 0.65, 34.0, 37.0).toFixed(2))
    state.stamina = clamp(state.stamina + 10, 0, 100)
    state.innerMoisturePct = Number(clamp(state.innerMoisturePct - 30, 0, 100).toFixed(1))
    const msg = '炉头融雪并烘烤排湿：水分 +25%、体温 +0.65℃、内层已排湿 -30%。'
    state.lastCampMsg = msg
    appendLog(state, msg)
    return { ok: true, action, message: msg }
  }

  if (action === 'sleep_night') {
    const hasSleepbag = (state.inventory.sleepbag || 0) > 0
    const hasDown = (state.inventory.down || 0) > 0
    const hasTent = state.tentPitched
    const nightLow = status.predictedNightLowC

    const warmthScore =
      (hasTent ? 10 : 0) +
      (hasSleepbag ? 11 : 0) +
      (hasDown ? 5 : 0) +
      (state.inventory.hardshell > 0 ? 2 : 0) +
      status.shelterFactor * 4
    const survivedWell = hasTent && hasSleepbag && warmthScore >= 21

    state.day += 1
    state.hourOfDay = 6.75
    state.daylightPeriod = getDaylightPeriod(state.hourOfDay)
    state.weather = 'clear'
    state.weatherTimerSec = 42
    state.upcomingWeather = null
    state.blizzardExposeSec = 0
    state.snowCover = Number(clamp(state.snowCover + 0.14, 0, 1).toFixed(2))
    state.fogDensity = 0.12
    state.nightsCamped += 1
    state.boiledAtCamp = false
    state.headlampOn = false
    const zone = sampleZoneAt(state.pos.x, state.pos.z)
    state.inColdPool = isInValleyColdPool(zone.id, state.hourOfDay)
    state.ambientTempC = computeAmbientTempC(state.elevationM, state.hourOfDay, 'clear', state.inColdPool)
    state.windSpeedMs = computeWindSpeedMs(zone, 'clear', 0)
    state.windChillTempC = calcWindChill(state.ambientTempC, state.windSpeedMs)
    state.visibility = clamp(state.visibility + 28, 70, 100)

    if (survivedWell) {
      state.stamina = 94
      state.coreTempC = Number(Math.min(37.0, Math.max(state.coreTempC, 36.85)).toFixed(2))
      state.hydration = clamp(state.hydration - 8, 25, 100)
      emitCampVoice(state, 'sleep_night_good')
      const msg = `顶过夜间 ${nightLow}℃ 严寒！D${state.day} 06:45 日照金山放晴，体力恢复至 94%。`
      state.lastCampMsg = msg
      appendLog(state, msg)
      return { ok: true, action, message: msg, sleptNight: true, survivedWell: true }
    }

    state.stamina = hasTent || hasSleepbag ? 60 : 42
    state.coreTempC = Number(
      clamp(state.coreTempC - (hasSleepbag ? 0.6 : 1.55) - (hasTent ? 0 : 0.7), 34.4, 36.4).toFixed(2),
    )
    state.minCoreTempC = Math.min(state.minCoreTempC, state.coreTempC)
    state.hydration = clamp(state.hydration - 14, 10, 100)
    emitCampVoice(state, 'sleep_night_rough')

    if (state.coreTempC <= 35.0) {
      state.phase = 'summary'
      state.isCamping = false
      state.outcome = 'abort_hypothermia'
      const msg = `夜间 ${nightLow}℃ 保暖严重不足，核心体温跌破 35.0℃，触发失温演练中止！`
      state.lastCampMsg = msg
      appendLog(state, msg)
      return { ok: true, action, message: msg, sleptNight: true, survivedWell: false }
    }

    const msg = hasSleepbag
      ? `夜间严寒 ${nightLow}℃ 帐外呼啸，熬至 D${state.day} 日出，但体温略降请注意补热！`
      : `缺少 -15℃ 羽绒睡袋，整夜受冻发抖！核心体温降至 ${state.coreTempC.toFixed(1)}℃，务必立即回温！`
    state.lastCampMsg = msg
    appendLog(state, msg)
    return { ok: true, action, message: msg, sleptNight: true, survivedWell: false }
  }

  state.tentPitched = false
  state.tentPos = null
  state.boiledAtCamp = false
  state.isCamping = false
  emitCampVoice(state, 'pack_up')
  const msg = '已收拢四季帐拔营，继续沿主脊前行。'
  state.lastCampMsg = msg
  appendLog(state, msg)
  return { ok: true, action, message: msg }
}

export function toggleHeadlamp(state: TrekState): boolean {
  if ((state.inventory.headlamp || 0) <= 0) {
    appendLog(state, '未配备头灯，无法开启照明。')
    return false
  }
  if (!state.headlampOn && state.headlampBattery <= 0) {
    appendLog(state, '头灯电量已耗尽！请依赖月光或尽早扎营过夜。')
    return false
  }
  state.headlampOn = !state.headlampOn
  triggerEquipAnim(state, 'headlamp')
  if (state.headlampOn) {
    emitItemVoice(state, 'headlamp')
  }
  appendLog(state, state.headlampOn ? '已开启强光头灯，冷白光束划开暮色。' : '已关闭头灯节省电量。')
  return state.headlampOn
}

export function applyConsumableItem(state: TrekState, id: GearId): boolean {
  if (state.phase !== 'trekking') return false
  if ((state.inventory[id] || 0) <= 0) return false

  if (id === 'foil') {
    state.inventory.foil -= 1
    const gain = state.starterBonusId === 'foil' ? 2.4 : 2.0
    state.coreTempC = Number(clamp(state.coreTempC + gain, 34.0, 37.0).toFixed(2))
    state.stamina = clamp(state.stamina + 8, 0, 100)
    triggerEquipAnim(state, 'foil')
    emitItemVoice(state, 'foil')
    appendLog(
      state,
      state.starterBonusId === 'foil'
        ? '展开专精银色急救毯锁温！核心体温 +2.4℃！'
        : '展开银色铝箔急救毯锁温！核心体温 +2.0℃。',
    )
    return true
  }
  if (id === 'ration') {
    state.inventory.ration -= 1
    state.stamina = clamp(state.stamina + 40, 0, 100)
    state.coreTempC = Number(clamp(state.coreTempC + 0.5, 34.0, 37.0).toFixed(2))
    triggerEquipAnim(state, 'ration')
    emitItemVoice(state, 'ration')
    appendLog(state, '补充高能冻干路餐：体力 +40%、体温 +0.5℃。')
    return true
  }
  if (id === 'thermos') {
    state.inventory.thermos -= 1
    state.hydration = clamp(state.hydration + 34, 0, 100)
    state.coreTempC = Number(clamp(state.coreTempC + 1.0, 34.0, 37.0).toFixed(2))
    state.stamina = clamp(state.stamina + 16, 0, 100)
    triggerEquipAnim(state, 'thermos')
    emitItemVoice(state, 'thermos')
    appendLog(state, '畅饮热姜水：水分 +34%、核心体温 +1.0℃、体力 +16%。')
    return true
  }
  if (id === 'stove') {
    if (state.snowCover < 0.2) {
      appendLog(state, '当前地面无足够积雪融水，请行至雪线或营地使用炉头。')
      return false
    }
    const hasPot = (state.inventory.pot || 0) > 0
    triggerEquipAnim(state, 'stove')
    emitItemVoice(state, 'stove')
    if (hasPot) {
      state.hydration = clamp(state.hydration + 42, 0, 100)
      state.coreTempC = Number(clamp(state.coreTempC + 1.25, 34.0, 37.0).toFixed(2))
      state.stamina = clamp(state.stamina + 18, 0, 100)
      appendLog(state, '炉头+钛锅原地沸雪热饮！水分 +42%、体温 +1.25℃、体力 +18%！')
    } else {
      state.hydration = clamp(state.hydration + 22, 0, 100)
      state.coreTempC = Number(clamp(state.coreTempC + 0.6, 34.0, 37.0).toFixed(2))
      state.stamina = clamp(state.stamina + 8, 0, 100)
      appendLog(state, '雪面炉头勉强融雪：水分 +22%、体温 +0.6℃（配钛锅收益翻倍）。')
    }
    return true
  }
  if (id === 'filter') {
    const nearLake =
      Math.hypot(state.pos.x - DAYEHAI_LAKE_CENTER.x, state.pos.z - DAYEHAI_LAKE_CENTER.z) <=
      DAYEHAI_RADIUS + 12
    if (state.nearCampId === 'shuowozi_camp' || nearLake) {
      state.hydration = clamp(state.hydration + 52, 0, 100)
      state.stamina = clamp(state.stamina + 10, 0, 100)
      triggerEquipAnim(state, 'filter')
      emitItemVoice(state, 'filter')
      appendLog(
        state,
        nearLake ? '在大爷海冰斗湖边滤芯直饮冰雪融水 +52%！' : '在水窝子滤芯直滤山涧活水 +52%！',
      )
      return true
    }
    appendLog(state, '当前无活水水源，请至水窝子/大爷海使用滤芯，或用炉头融雪。')
    return false
  }
  if (id === 'gps') {
    state.visibility = clamp(state.visibility + 14, 0, 100)
    triggerEquipAnim(state, 'gps')
    emitItemVoice(state, 'gps')
    appendLog(state, `核对离线轨迹仪：当前${getGpsGuidance(state)}，主脊红线已刷新。`)
    return true
  }
  if (id === 'headlamp') {
    toggleHeadlamp(state)
    return true
  }
  return false
}

export function completeSummitSummary(state: TrekState): void {
  state.summitReached = true
  state.phase = 'summary'
  state.isCamping = false
  state.activeEvent = null
  state.outcome = 'summit_master'
  state.maxElevationM = Math.max(state.maxElevationM, 3771.2)
  if (!state.completedChapters.includes(6)) {
    state.completedChapters.push(6)
  }
  if (!state.unlockedAlbumIds.includes('album_ch6_baxian')) {
    state.unlockedAlbumIds.push('album_ch6_baxian')
  }
  appendLog(state, '登顶秦岭最高峰拔仙台 3771.2m！俯瞰大爷海冰斗湖碧波如镜。')
}

export function triggerRetreat(state: TrekState, reason?: string): void {
  if (state.phase === 'summary') return
  state.phase = 'summary'
  state.isCamping = false
  state.activeEvent = null
  const reachedSafeHub =
    state.nearBaiyunExit ||
    state.nearCampId === 'shuowozi_camp' ||
    state.nearCampId === 'yaowang_camp' ||
    state.maxProgressPct >= 38
  state.outcome = reachedSafeHub ? 'wise_retreat' : 'ridge_scout'
  state.retreatReason =
    reason ??
    (state.nearBaiyunExit
      ? '由水窝子白云峡保护站安全出口平安下撤。'
      : '主动评估气候与体能余量，启动安全有序撤离。')
  appendLog(state, state.retreatReason)
}

export function openInteractableEvent(state: TrekState, interactableId: string): boolean {
  if (state.phase !== 'trekking' || state.activeEvent) return false
  const evt = INTERACTABLE_EVENTS[interactableId]
  if (!evt) return false
  state.activeEvent = evt
  if (!state.inspectedInteractables.includes(interactableId)) {
    state.inspectedInteractables.push(interactableId)
  }
  if (evt.albumId && !state.unlockedAlbumIds.includes(evt.albumId)) {
    state.unlockedAlbumIds.push(evt.albumId)
  }
  return true
}

export function getMoistureHeatMultiplier(innerMoisturePct: number): number {
  if (innerMoisturePct <= 40) return 1.0
  return 1.0 + Math.pow((innerMoisturePct - 40) / 60, 1.65) * 1.45
}

export function applyEventChoice(state: TrekState, choice: TrekEventChoice): void {
  if (choice.consumeGear && (state.inventory[choice.consumeGear] || 0) > 0) {
    state.inventory[choice.consumeGear] -= 1
  }
  if (choice.wearDown && (state.inventory.down || 0) > 0) {
    state.wearingDown = true
  }
  if (choice.id === 'huoshaopo_vent') {
    state.wearingDown = false
    state.paceMode = 1
  }
  if (choice.id === 'huoshaopo_push') {
    state.paceMode = 3
  }
  if (choice.moistureDelta) {
    state.innerMoisturePct = Number(
      clamp(state.innerMoisturePct + choice.moistureDelta, 0, 100).toFixed(1),
    )
    state.maxInnerMoisturePct = Math.max(state.maxInnerMoisturePct, state.innerMoisturePct)
  }
  if (choice.unlockAlbumId && !state.unlockedAlbumIds.includes(choice.unlockAlbumId)) {
    state.unlockedAlbumIds.push(choice.unlockAlbumId)
  }
  if (choice.chapterMilestone && !state.completedChapters.includes(choice.chapterMilestone)) {
    state.completedChapters.push(choice.chapterMilestone)
  }
  if (choice.coreTempDelta) {
    state.coreTempC = Number(clamp(state.coreTempC + choice.coreTempDelta, 34.0, 37.0).toFixed(2))
    state.minCoreTempC = Math.min(state.minCoreTempC, state.coreTempC)
  }
  if (choice.staminaDelta) {
    state.stamina = clamp(state.stamina + choice.staminaDelta, 0, 100)
  }
  if (choice.hydrationDelta) {
    state.hydration = clamp(state.hydration + choice.hydrationDelta, 0, 100)
  }
  if (choice.visibilityDelta) {
    state.visibility = clamp(state.visibility + choice.visibilityDelta, 0, 100)
  }
  if (choice.advanceHours) {
    advanceClock(state, choice.advanceHours)
  }
  if (choice.weatherChange) {
    state.weather = choice.weatherChange
    state.weatherTimerSec = 36
    state.upcomingWeather = null
  }
  if (choice.windBoostSec) {
    state.windBoostSec = Math.max(state.windBoostSec, choice.windBoostSec)
  }
  if (choice.setPaceMode) {
    state.paceMode = choice.setPaceMode
  }
  if (choice.triggerWeatherForecast) {
    const nextW: WeatherKind = state.weather === 'clear' ? 'fog' : state.weather === 'fog' ? 'blizzard' : 'clear'
    state.upcomingWeather = { kind: nextW, etaSec: Math.max(8, Math.ceil(state.weatherTimerSec)), announced: true }
  }
  if (choice.animKind) {
    triggerEquipAnim(state, choice.animKind)
    emitItemVoice(state, choice.animKind)
  }

  state.activeEvent = null
  state.eventCooldownSec = 22
  appendLog(state, choice.outcomeLog)

  if (choice.completeSummit) {
    completeSummitSummary(state)
    return
  }
  if (choice.triggerRetreat) {
    triggerRetreat(state, choice.outcomeLog)
    return
  }
  if (choice.triggerCampModal) {
    state.isCamping = true
  }
}

function advanceClock(state: TrekState, deltaHours: number) {
  state.hourOfDay += deltaHours
  while (state.hourOfDay >= 24) {
    state.hourOfDay -= 24
    state.day += 1
  }
  state.daylightPeriod = getDaylightPeriod(state.hourOfDay)
}

function pickNextWeather(state: TrekState, zone: AotaiZoneDef): WeatherKind {
  if (state.daylightPeriod === 'night') return 'night'
  const r = Math.random()
  if (zone.id === 'maijie_ridge' || zone.id === 'baxian_summit') {
    if (r < 0.42) return 'blizzard'
    if (r < 0.76) return 'fog'
    return 'clear'
  }
  if (zone.id === 'wanxian_array') {
    if (r < 0.4) return 'blizzard'
    if (r < 0.75) return 'fog'
    return 'clear'
  }
  if (zone.id === 'stone_sea') {
    if (r < 0.36) return 'blizzard'
    if (r < 0.74) return 'fog'
    return 'clear'
  }
  if (zone.id === 'tangkou_forest' || zone.id === 'bonsai_garden' || zone.id === 'shuowozi_camp') {
    if (r < 0.16 && zone.id !== 'tangkou_forest') return 'blizzard'
    if (r < 0.46) return 'fog'
    return 'clear'
  }
  if (r < 0.34) return 'blizzard'
  if (r < 0.68) return 'fog'
  return 'clear'
}

/**
 * 60fps 3D walking simulation step for the Aotai ridge crossing.
 * Movement convention: yaw=0 faces -Z; positive yaw turns left (CCW).
 */
export function stepTrek3D(
  state: TrekState,
  input: TrekMoveInput,
  dtSec: number,
  onHaptic?: (kind: 'light' | 'medium') => void,
): boolean {
  if (
    state.phase !== 'trekking' ||
    state.paused ||
    state.activeEvent ||
    state.isCamping ||
    dtSec <= 0
  ) {
    return false
  }

  const dt = Math.min(dtSec, 0.2)
  state.elapsedSec += dt
  state.eventCooldownSec = Math.max(0, state.eventCooldownSec - dt)
  state.cliffHapticCooldownSec = Math.max(0, state.cliffHapticCooldownSec - dt)
  state.windBoostSec = Math.max(0, state.windBoostSec - dt)
  state.slipCooldownSec = Math.max(0, state.slipCooldownSec - dt)
  state.cameraShake = Math.max(0, state.cameraShake - dt * 1.4)

  const nowMs = Date.now()
  if (
    state.activeEquipAnim &&
    nowMs - state.activeEquipAnim.startedAtMs >= state.activeEquipAnim.durationMs
  ) {
    state.activeEquipAnim = null
  }

  // Advance alpine day-night clock (frozen during summit free-roam!)
  const prevPeriod = state.daylightPeriod
  if (!state.summitReached) {
    advanceClock(state, dt * GAME_HOURS_PER_REAL_SEC)
  }
  let majorChange = prevPeriod !== state.daylightPeriod
  if (expireVoiceLine(state, nowMs)) {
    majorChange = true
  }

  // Auto-engage headlamp at dusk if player carries one
  if (
    state.daylightPeriod === 'night' &&
    !state.headlampAutoTriggered &&
    !state.headlampOn &&
    (state.inventory.headlamp || 0) > 0 &&
    state.headlampBattery > 10
  ) {
    state.headlampAutoTriggered = true
    state.headlampOn = true
    appendLog(state, '天色入夜！头灯已自动开启，寒夜失温剧增请立刻扎营过夜。')
    majorChange = true
  }

  const hasCrampons = (state.inventory.crampons || 0) > 0
  const hasPoles = (state.inventory.poles || 0) > 0
  const hasHardshell = (state.inventory.hardshell || 0) > 0
  const hasDown = (state.inventory.down || 0) > 0
  const hasGloves = (state.inventory.gloves || 0) > 0
  const hasGps = (state.inventory.gps || 0) > 0
  const hasRadio = (state.inventory.radio || 0) > 0

  // Weather transitions with 18s cold-front pre-warning for radio carriers (paused on summit free-roam)!
  const currentZone = sampleZoneAt(state.pos.x, state.pos.z)
  if (!state.summitReached) {
    state.weatherTimerSec -= dt
    if (state.daylightPeriod === 'night' && state.weather !== 'night' && state.weather !== 'blizzard') {
      state.weather = 'night'
      state.weatherTimerSec = 28
      state.upcomingWeather = null
      majorChange = true
    } else if (state.weatherTimerSec <= 18 && state.weatherTimerSec > 0 && !state.upcomingWeather) {
      const nextW = pickNextWeather(state, currentZone)
      if (nextW !== state.weather && (nextW === 'blizzard' || nextW === 'fog')) {
        state.upcomingWeather = { kind: nextW, etaSec: Math.ceil(state.weatherTimerSec), announced: false }
        if (hasRadio) {
          state.upcomingWeather.announced = true
          const label = nextW === 'blizzard' ? '初冬暴雪' : '白毛风浓雾'
          appendLog(state, `对讲机预警：约 ${Math.ceil(state.weatherTimerSec)}s 后「${label}」过境，请提前穿羽绒/找营地！`)
          onHaptic?.('light')
          majorChange = true
        }
      }
    } else if (state.upcomingWeather) {
      state.upcomingWeather.etaSec = Math.max(0, Math.ceil(state.weatherTimerSec))
    }

    if (state.weatherTimerSec <= 0) {
      const nextW = state.upcomingWeather ? state.upcomingWeather.kind : pickNextWeather(state, currentZone)
      state.upcomingWeather = null
      if (nextW !== state.weather) {
        state.weather = nextW
        state.blizzardExposeSec = 0
        majorChange = true
        if (nextW === 'blizzard') {
          appendLog(state, '初冬暴雪突袭！核心体温开始迅速下降，立刻穿羽绒/扎帐避风或启用急救毯！')
          emitWeatherVoice(state, 'blizzard', nowMs)
          onHaptic?.('medium')
        } else if (nextW === 'fog') {
          appendLog(state, '白毛风浓雾漫过主脊，湿冷散热加剧，请紧盯轨迹仪红线！')
          emitWeatherVoice(state, 'fog', nowMs)
          onHaptic?.('light')
        } else if (nextW === 'clear') {
          appendLog(state, '风雪暂歇云海裂开，秦岭晴空重新显现！')
          emitWeatherVoice(state, 'clear', nowMs)
        }
      }
      state.weatherTimerSec = nextW === 'blizzard' ? 28 + Math.random() * 14 : 26 + Math.random() * 18
    }
  }

  // Pace auto-downshift if exhausted
  if (state.paceMode > 1 && state.stamina < 15) {
    state.paceMode = 1
    appendLog(state, '体力低于 15%，已自动降回 1x 稳步模式。')
    majorChange = true
  }

  // Smooth kinematics with pace multiplier, slope, weight, poles, crampons, frost & dark modifiers
  state.pitch = clamp(state.pitch, -PITCH_LIMIT_RAD, PITCH_LIMIT_RAD)
  const sinY = Math.sin(state.yaw)
  const cosY = Math.cos(state.yaw)
  const fwdX = -sinY
  const fwdZ = -cosY
  const rightX = cosY
  const rightZ = -sinY

  const rawX = clamp(input.moveX, -1, 1)
  const rawY = clamp(input.moveY, -1, 1)
  const rawMag = Math.hypot(rawX, rawY)
  const hasInput = rawMag > 1e-4

  const overweightRatio = Math.max(0, state.totalWeightKg - RECOMMENDED_MAX_WEIGHT_KG) / 10
  const frostSlow = state.coreTempC < 35.8 ? lerp(1.0, 0.65, (35.8 - state.coreTempC) / 0.8) : 1.0
  const slipperyTerrain = state.snowCover > 0.35 || state.slopeDeg > 16
  const snowSlow = slipperyTerrain && !hasCrampons ? 0.72 : 1.0
  const polesUphillBonus = hasPoles && state.slopeDeg > 10 ? 1.12 : 1.0
  const darkSlow = state.daylightPeriod === 'night' && !state.headlampOn ? 0.75 : 1.0
  const maxSpeed =
    BASE_WALK_SPEED_MPS *
    PACE_SPEED_MULT[state.paceMode] *
    (1 - Math.min(0.24, overweightRatio * 0.25)) *
    frostSlow *
    snowSlow *
    polesUphillBonus *
    darkSlow

  let targetVx = 0
  let targetVz = 0
  if (hasInput) {
    const normX = rawX / rawMag
    const normY = rawY / rawMag
    const fwdW = normY >= 0 ? normY : normY * 0.72
    const mx = rightX * normX + fwdX * fwdW
    const mz = rightZ * normX + fwdZ * fwdW
    const len = Math.hypot(mx, mz)
    if (len > 1e-4) {
      const magScale = Math.min(1, rawMag) * maxSpeed
      targetVx = (mx / len) * magScale
      targetVz = (mz / len) * magScale
    }
  }

  // Sheltered by pitched storm tent
  const shelteredByTent =
    state.tentPitched &&
    state.tentPos !== null &&
    Math.hypot(state.pos.x - state.tentPos.x, state.pos.z - state.tentPos.z) <= 5.5

  // Periodic 9-level crosswind gust cycle on Maijie knife-edge ridge (maijie_ridge)
  const prevGustPhase = state.gustPhase
  if (currentZone.id === 'maijie_ridge' && !shelteredByTent) {
    state.gustCycleSec += dt
    if (state.gustCycleSec >= 10.0) {
      state.gustCycleSec -= 10.0
      state.gustDir = state.gustDir === 1 ? -1 : 1
    }
    state.gustPhase =
      state.gustCycleSec < 4.0
        ? 'calm'
        : state.gustCycleSec < 6.5
          ? 'windup'
          : 'gust'
  } else {
    state.gustPhase = 'calm'
    state.gustCycleSec = 0
  }
  if (state.gustPhase !== prevGustPhase && (state.gustPhase === 'windup' || state.gustPhase === 'gust')) {
    if (emitWindVoice(state, state.gustPhase, nowMs)) {
      majorChange = true
    }
  }

  // Crosswind push reduced by trekking poles & steady 1x pace
  const windPushScale =
    shelteredByTent
      ? 0
      : currentZone.crosswindFactor *
        (state.weather === 'blizzard' ? 0.85 : state.weather === 'fog' ? 0.38 : 0.12) *
        (state.windBoostSec > 0 ? 1.5 : 1.0) *
        (hasPoles ? 0.58 : 1.0)
  targetVx += windPushScale * (Math.sin(state.elapsedSec * 0.9) * 0.35 + 0.65) * 0.62

  if (state.gustPhase === 'gust') {
    const gustMult =
      (hasPoles ? 0.45 : 1.0) *
      (state.paceMode === 1 ? 0.65 : state.paceMode === 3 && !hasPoles ? 1.28 : 1.0)
    targetVx += state.gustDir * 1.45 * gustMult
    state.cameraShake = Math.max(state.cameraShake, hasPoles ? 0.14 : state.paceMode === 3 ? 0.34 : 0.24)
  } else if (state.gustPhase === 'windup') {
    state.cameraShake = Math.max(state.cameraShake, 0.09)
  }

  const blend = 1 - Math.exp(-(hasInput ? 8.2 : 6.2) * dt)
  state.vel.x += (targetVx - state.vel.x) * blend
  state.vel.z += (targetVz - state.vel.z) * blend

  // Sub-stepped collision so 3x sprint never tunnels across narrow knife-edge or skips camps
  const prevInDeadEnd = state.inDeadEnd
  const prevInStreamZone = state.inStreamZone
  const prevInColdPool = state.inColdPool
  const prevInteractableId = state.nearbyInteractableId
  const prevNearExit = state.nearBaiyunExit
  const prevNearCamp = state.nearCampId
  const prevPos = state.pos
  const moveLen = Math.hypot(state.vel.x * dt, state.vel.z * dt)
  const subSteps = Math.max(1, Math.min(4, Math.ceil(moveLen / 0.85)))
  const subDt = dt / subSteps
  let curPos = prevPos
  let col = resolveTrekCollision(prevPos, prevPos)
  let stepDist = 0
  for (let i = 0; i < subSteps; i++) {
    const nextPos = {
      x: curPos.x + state.vel.x * subDt,
      y: curPos.y,
      z: curPos.z + state.vel.z * subDt,
    }
    col = resolveTrekCollision(curPos, nextPos)
    stepDist += Math.hypot(col.pos.x - curPos.x, col.pos.z - curPos.z)
    curPos = col.pos
  }

  state.pos = col.pos
  state.vel.y = 0
  state.elevationM = col.elevationM
  state.maxElevationM = Math.max(state.maxElevationM, col.elevationM)
  state.progressPct = col.progressPct
  state.maxProgressPct = Math.max(state.maxProgressPct, col.progressPct)
  state.totalDistanceM += stepDist
  state.zoneId = col.zone.id
  state.zoneName = col.zone.name
  state.chapterIndex = col.zone.chapterIndex
  state.slopeDeg = col.slopeDeg
  state.collidedBoundary = col.collidedBoundary
  state.nearCliffEdge = col.nearCliffEdge
  state.inDeadEnd = col.inDeadEnd
  state.inStreamZone = col.inStreamZone
  state.inColdPool = isInValleyColdPool(col.zone.id, state.hourOfDay)
  state.nearMistForkWarn =
    Math.hypot(col.pos.x - MIST_FORK_POS.x, col.pos.z - MIST_FORK_POS.z) <= 10 && !col.inDeadEnd
  state.iceHazardActive =
    col.zone.id === 'stone_sea' && (state.snowCover >= 0.3 || col.slopeDeg >= 10)
  state.highAltitudeStrain = col.elevationM >= 3600
  state.nearbyInteractableId = col.nearbyInteractableId
  state.nearBaiyunExit = col.nearBaiyunExit
  state.nearCampId = col.nearCampId
  state.nearSummit = col.nearSummit
  state.isMoving = hasInput || Math.hypot(state.vel.x, state.vel.z) > 0.25

  // Real crampon slip feedback on snowy / steep slopes & Ch4 ice-glazed stone sea
  if (
    hasCrampons &&
    slipperyTerrain &&
    !state.cramponsAnimShown &&
    !state.activeEquipAnim
  ) {
    state.cramponsAnimShown = true
    triggerEquipAnim(state, 'crampons')
    emitItemVoice(state, 'crampons', nowMs)
    majorChange = true
  }
  const activeSlipZone = slipperyTerrain || state.iceHazardActive
  if (state.isMoving && activeSlipZone && !hasCrampons && state.slipCooldownSec <= 0) {
    const baseSlipRate = state.weather === 'blizzard' ? 0.35 : 0.16
    const slipRate = state.iceHazardActive
      ? baseSlipRate * 1.6 * (hasPoles ? 0.5 : 1.0)
      : baseSlipRate
    if (Math.random() < dt * slipRate) {
      state.slipCooldownSec = 9
      state.stamina = clamp(state.stamina - (state.iceHazardActive ? 5 : 4), 0, 100)
      state.cameraShake = Math.max(state.cameraShake, state.iceHazardActive ? 0.42 : 0.36)
      appendLog(
        state,
        state.iceHazardActive
          ? '冰壳花岗岩打滑！携带十齿冰爪可彻底免疫。'
          : '脚下冰雪打滑！未穿十齿冰爪，移速 -28% 且损耗体力 4%。',
      )
      emitSlipVoice(state, nowMs)
      onHaptic?.('light')
      majorChange = true
    }
  }

  if (col.nearCliffEdge) {
    state.cameraShake = Math.max(state.cameraShake, 0.28)
    if (state.cliffHapticCooldownSec <= 0) {
      state.cliffHapticCooldownSec = 1.15
      onHaptic?.('light')
    }
  }
  if (state.weather === 'blizzard' && !shelteredByTent) {
    state.cameraShake = Math.max(state.cameraShake, 0.18 + 0.14 * col.crosswindFactor)
  }

  // Discrete exploration & breadcrumb updates
  const newlyExplored = sampleExploredKeys(state.pos, EXPLORE_RADIUS_M)
  for (const key of newlyExplored) {
    if (!state.exploredKeys.includes(key)) {
      state.exploredKeys.push(key)
    }
  }
  const lastPt = state.trailPoints[state.trailPoints.length - 1]
  if (
    !lastPt ||
    Math.hypot(state.pos.x - lastPt.x, state.pos.z - lastPt.z) >= TRAIL_SAMPLE_DIST_M
  ) {
    state.trailPoints.push({
      x: Number(state.pos.x.toFixed(1)),
      z: Number(state.pos.z.toFixed(1)),
      elevationM: col.elevationM,
      day: state.day,
    })
    if (state.trailPoints.length > MAX_TRAIL_POINTS) {
      state.trailPoints.shift()
    }
  }

  if (col.inDeadEnd && !prevInDeadEnd) {
    appendLog(state, '乱石封堵！这里是石海迷途支岔，请退回右侧主脊玛尼堆。')
    emitLandmarkVoice(state, 'mist_deadend', nowMs)
    onHaptic?.('medium')
    majorChange = true
  }
  if (col.inStreamZone && !prevInStreamZone) {
    if (emitMoistureVoice(state, 'stream', nowMs)) {
      majorChange = true
    }
  }
  if (state.inColdPool && !prevInColdPool && !shelteredByTent) {
    if (emitColdVoice(state, 'pool', nowMs)) {
      majorChange = true
    }
  }
  if (col.nearbyInteractableId && col.nearbyInteractableId !== prevInteractableId) {
    if (
      col.nearbyInteractableId === 'shuowozi_spring' ||
      col.nearbyInteractableId === 'baiyun_exit_sign' ||
      col.nearbyInteractableId === 'feijiliang_memorial' ||
      col.nearbyInteractableId === 'stone_sea_ring' ||
      col.nearbyInteractableId === 'wanxian_monolith' ||
      col.nearbyInteractableId === 'dayehai_overlook_board' ||
      col.nearbyInteractableId === 'baxian_summit_stele'
    ) {
      if (emitLandmarkVoice(state, col.nearbyInteractableId, nowMs)) {
        majorChange = true
      }
    }
  }
  if (col.nearBaiyunExit && !prevNearExit) {
    appendLog(state, '已抵达「白云峡安全下撤口」，点击右下安全下撤可平安收官。')
    onHaptic?.('light')
    majorChange = true
  }
  if (col.nearCampId && col.nearCampId !== prevNearCamp) {
    const camp = AOTAI_CAMPS.find((c) => c.id === col.nearCampId)
    if (camp) {
      appendLog(state, `进入「${camp.name}」范围，点击扎营休整可搭帐烧雪。`)
      majorChange = true
    }
  }
  for (const lm of AOTAI_LANDMARKS) {
    if (lm.id === 'tangkou_gate' || lm.id === 'swollen_stream' || lm.id === 'mist_deadend') {
      continue
    }
    if (state.voiceLastAt.spokenLandmarks.includes(lm.id)) continue
    const triggerDist = lm.kind === 'lake' ? DAYEHAI_RADIUS + 11 : lm.kind === 'camp' || lm.kind === 'exit' || lm.kind === 'summit' ? 12 : 10
    if (Math.hypot(state.pos.x - lm.pos.x, state.pos.z - lm.pos.z) <= triggerDist) {
      if (emitLandmarkVoice(state, lm.id, nowMs)) {
        majorChange = true
      }
      break
    }
  }

  // Microclimate & terrain snow cover smoothing
  const targetTemp = computeAmbientTempC(state.elevationM, state.hourOfDay, state.weather, state.inColdPool)
  const targetWind = computeWindSpeedMs(col.zone, state.weather, state.windBoostSec)
  const climateBlend = 1 - Math.exp(-1.1 * dt)
  state.ambientTempC = Number(lerp(state.ambientTempC, targetTemp, climateBlend).toFixed(1))
  state.windSpeedMs = Number(lerp(state.windSpeedMs, targetWind, climateBlend).toFixed(1))
  state.windChillTempC = calcWindChill(state.ambientTempC, state.windSpeedMs)

  const snowTarget = clamp(
    col.zone.snowBase + (state.weather === 'blizzard' ? 0.48 : state.weather === 'fog' ? 0.12 : -0.04) + (state.day - 1) * 0.12,
    0.05,
    1,
  )
  state.snowCover = Number(
    lerp(state.snowCover, snowTarget, 1 - Math.exp(-0.10 * dt)).toFixed(3),
  )
  const fogTarget =
    state.weather === 'blizzard'
      ? 0.88
      : state.weather === 'fog'
        ? 0.72
        : state.weather === 'night'
          ? 0.46
          : 0.12
  state.fogDensity = Number(
    lerp(state.fogDensity, fogTarget, 1 - Math.exp(-0.75 * dt)).toFixed(3),
  )

  // First arrival at 拔仙台 3771.2m triggers ceremony & 360° free-roam instead of instant summary cut
  const atSummitZone =
    Math.hypot(state.pos.x - BAXIAN_TEMPLE_POS.x, state.pos.z - BAXIAN_TEMPLE_POS.z) <= 6.2 ||
    state.pos.z <= -399.5 + CH1_OFFSET_Z
  if (atSummitZone && !state.summitReached) {
    state.summitReached = true
    state.maxElevationM = Math.max(state.maxElevationM, 3771.2)
    if (!state.completedChapters.includes(6)) {
      state.completedChapters.push(6)
    }
    if (!state.unlockedAlbumIds.includes('album_ch6_baxian')) {
      state.unlockedAlbumIds.push('album_ch6_baxian')
    }
    state.activeEvent = SUMMIT_CEREMONY_EVENT
    if (!state.triggeredEventIds.includes(SUMMIT_CEREMONY_EVENT.id)) {
      state.triggeredEventIds.push(SUMMIT_CEREMONY_EVENT.id)
    }
    emitLandmarkVoice(state, 'baxian_temple', nowMs)
    onHaptic?.('medium')
    return true
  }

  // Safe summit free-roam: keep player warm/rested with frozen clock & vitals
  if (state.summitReached) {
    state.tempRatePerSec = 0
    state.moistureRatePerSec = 0
    state.weatherThreatMsg = ''
    state.frostOverlay = Number(lerp(state.frostOverlay, 0, 1 - Math.exp(-3.0 * dt)).toFixed(3))
    return majorChange
  }

  // Headlamp battery drain
  if (state.headlampOn) {
    state.headlampBattery = Math.max(0, state.headlampBattery - dt * 0.45)
    if (state.headlampBattery === 0) {
      state.headlampOn = false
      appendLog(state, '头灯电池耗尽熄灭，请谨慎行进或立即搭帐过夜！')
      majorChange = true
    }
  }

  // -------------------------------------------------------------------
  // 3D Dynamic Hypothermia: Moisture × Wind × Temperature!
  // -------------------------------------------------------------------
  const isBlizzard = state.weather === 'blizzard'
  const isFog = state.weather === 'fog'
  const isNight = state.weather === 'night' || state.daylightPeriod === 'night'
  if (isBlizzard && !shelteredByTent) {
    state.blizzardExposeSec += dt
  } else {
    state.blizzardExposeSec = 0
  }

  let moistureRate = 0
  if (shelteredByTent) {
    moistureRate -= 1.4
  } else {
    if (col.inStreamZone) {
      moistureRate += 4.5
    }
    if (state.isMoving && state.slopeDeg > 14) {
      if (state.wearingDown) {
        moistureRate += 1.8 * PACE_HEAT_MULT[state.paceMode]
      } else if (state.paceMode === 2) {
        moistureRate += 0.9
      } else if (state.paceMode === 3) {
        moistureRate += 2.1
      }
    }
    if (isFog || isBlizzard) {
      moistureRate += hasHardshell ? 0.25 : 1.6
    } else if (!state.wearingDown && state.paceMode === 1 && !col.inStreamZone) {
      moistureRate -= 0.9
    }
  }
  const prevMoisture = state.innerMoisturePct
  state.moistureRatePerSec = Number(moistureRate.toFixed(2))
  state.innerMoisturePct = Number(
    clamp(state.innerMoisturePct + moistureRate * dt, 0, 100).toFixed(1),
  )
  state.maxInnerMoisturePct = Math.max(state.maxInnerMoisturePct, state.innerMoisturePct)
  const moistureHeatMult = getMoistureHeatMultiplier(state.innerMoisturePct)
  if (prevMoisture < 60 && state.innerMoisturePct >= 60) {
    appendLog(
      state,
      `内层衣物严重渗湿（失温速率 ${moistureHeatMult.toFixed(2)}×），请脱羽绒降速排湿或进营地烘烤！`,
    )
    onHaptic?.('light')
    majorChange = true
  }

  const shelterRed = shelteredByTent ? 0.88 : col.zone.shelterFactor * 0.28
  const shellRed = hasHardshell ? 0.38 : 0.0
  const downRed = hasDown && state.wearingDown ? 0.48 : 0.0
  const gloveRed = hasGloves && state.ambientTempC < -4 ? 0.16 : 0.0
  const exposure = Math.max(0.10, 1 - shelterRed) * Math.max(0.18, 1 - shellRed) * Math.max(0.28, 1 - downRed - gloveRed)

  const windChillSeverity = clamp((-state.windChillTempC - 2) / 22, 0, 1.45)
  const weatherCoolBase = shelteredByTent
    ? 0.0
    : isBlizzard
      ? 0.145
      : isNight
        ? 0.115
        : isFog
          ? 0.056
          : 0.008
  const coldPenaltyNoGloves = !shelteredByTent && !hasGloves && state.ambientTempC < -4 ? 0.024 : 0.0
  const coolRate =
    (weatherCoolBase * exposure * (0.72 + windChillSeverity * 0.55) + coldPenaltyNoGloves) *
    moistureHeatMult
  const metabolicWarmth = state.isMoving ? 0.019 * PACE_HEAT_MULT[state.paceMode] : 0.002
  const tentWarmth = shelteredByTent ? 0.055 : 0.0
  const clearMildRecovery =
    !shelteredByTent && state.weather === 'clear' && state.ambientTempC > -4 && state.coreTempC < 37.0
      ? 0.018
      : 0.0
  const netTempRate = metabolicWarmth + tentWarmth + clearMildRecovery - coolRate

  state.tempRatePerSec = Number(netTempRate.toFixed(3))
  state.coreTempC = Number(clamp(state.coreTempC + netTempRate * dt, 34.4, 37.0).toFixed(3))
  state.minCoreTempC = Math.min(state.minCoreTempC, state.coreTempC)

  // Live weather threat banner copy directly reflecting physiological impact
  if (shelteredByTent) {
    state.weatherThreatMsg = '四季帐庇护中 · 隔绝 85% 风寒，核心体温回升中'
  } else if (isBlizzard) {
    state.weatherThreatMsg = `初冬暴雪侵袭 · 体温快速下降 (${netTempRate.toFixed(2)}℃/s)！快穿羽绒/扎帐/用急救毯`
  } else if (isNight) {
    state.weatherThreatMsg = `极寒长夜暴露 · 体温持续流失 (${netTempRate.toFixed(2)}℃/s)！尽快搭帐过夜`
  } else if (isFog && netTempRate < -0.02) {
    state.weatherThreatMsg = `白毛风湿冷散热 · 体温下降 (${netTempRate.toFixed(2)}℃/s) · 盯紧轨迹仪`
  } else if (state.coreTempC < 35.8) {
    state.weatherThreatMsg = `低体温警示 (${state.coreTempC.toFixed(1)}℃) · 需立即补热复温`
  } else {
    state.weatherThreatMsg = ''
  }

  // Stamina & hydration drain strongly linked to weather, pace, down sweat, crampons & 3600m+ altitude
  const polesSave = hasPoles ? 0.80 : 1.0
  const cramponSave = hasCrampons && slipperyTerrain ? 0.75 : 1.0
  const weatherStaminaMult = isBlizzard ? 1.42 : isFog ? 1.18 : 1.0
  const downSweatMult = state.wearingDown && state.weather === 'clear' && state.ambientTempC > -2 ? 1.24 : 1.0
  const slopeCost = 1 + clamp(state.slopeDeg / 38, 0, 0.9)
  const highAltMask = clamp((state.elevationM - 3500) / 280, 0, 1)
  const altitudeFatigueMult =
    1 + highAltMask * (state.paceMode === 3 ? 0.55 : state.paceMode === 2 ? 0.28 : 0.1)
  const altitudeHydrationMult = 1 + highAltMask * 0.22
  if (state.isMoving) {
    const drain =
      (0.28 + 0.16 * overweightRatio) *
      slopeCost *
      polesSave *
      cramponSave *
      weatherStaminaMult *
      PACE_STAMINA_MULT[state.paceMode] *
      altitudeFatigueMult
    state.stamina = clamp(state.stamina - drain * dt, 0, 100)
    state.hydration = clamp(
      state.hydration -
        (0.20 + 0.06 * slopeCost) * PACE_WATER_MULT[state.paceMode] * downSweatMult * altitudeHydrationMult * dt,
      0,
      100,
    )
  } else {
    state.stamina = clamp(state.stamina + (shelteredByTent ? 2.2 : isBlizzard ? 0.25 : 0.72) * dt, 0, 100)
    state.hydration = clamp(state.hydration - 0.06 * dt, 0, 100)
  }

  // Visibility (with OpenCard GPS bonus!)
  const gpsBonus = state.starterBonusId === 'gps' ? 14 : 0
  const baseVisTarget =
    state.weather === 'blizzard'
      ? hasGps
        ? 44 + gpsBonus
        : 20
      : state.weather === 'fog'
        ? hasGps
          ? 56 + gpsBonus
          : 28
        : state.weather === 'night'
          ? state.headlampOn
            ? 74
            : 26
          : 96
  state.visibility = clamp(
    lerp(state.visibility, baseVisTarget, 1 - Math.exp(-0.65 * dt)),
    0,
    100,
  )

  // Screen-edge frost/hypothermia overlay factor (0..1)
  const frostTarget = clamp(
    (state.ambientTempC < 0 ? clamp(-state.ambientTempC / 16, 0, 0.45) : 0) +
      (state.coreTempC < 36.0 ? clamp((36.0 - state.coreTempC) / 1.0, 0, 0.72) : 0) +
      (isBlizzard ? 0.36 : isFog ? 0.14 : 0),
    0,
    1,
  )
  state.frostOverlay = Number(
    lerp(state.frostOverlay, frostTarget, 1 - Math.exp(-2.2 * dt)).toFixed(3),
  )

  // First-person physiological voice monologue triggers (cooldown/preemption enforced in trek-voice)
  if (!shelteredByTent) {
    if (state.coreTempC < 35.6) {
      if (emitColdVoice(state, 'critical', nowMs)) majorChange = true
    } else if (state.coreTempC < 36.3) {
      if (emitColdVoice(state, 'mild', nowMs)) majorChange = true
    } else if (state.windChillTempC <= -10) {
      if (emitColdVoice(state, 'windchill', nowMs)) majorChange = true
    }
    if (state.innerMoisturePct >= 50) {
      if (emitMoistureVoice(state, 'high', nowMs)) majorChange = true
    }
  }
  if (state.hydration <= 30) {
    if (emitThirstVoice(state, nowMs)) majorChange = true
  }
  if (state.stamina <= 25 || (state.highAltitudeStrain && state.isMoving && state.paceMode >= 2)) {
    if (emitFatigueVoice(state, nowMs, state.highAltitudeStrain)) majorChange = true
  }

  // Safety abort rules (summit victory handled above as free-roam ceremony!)
  if (state.coreTempC <= 35.0) {
    state.phase = 'summary'
    state.outcome = 'abort_hypothermia'
    appendLog(state, '核心体温跌破 35.0℃ 警戒线，触发防失温演练强制复盘。')
    onHaptic?.('medium')
    return true
  }
  if (state.visibility <= 12 && !hasGps) {
    state.phase = 'summary'
    state.outcome = 'abort_whiteout'
    appendLog(state, '白毛风能见度彻底归零且无轨迹仪，触发迷途预警复盘。')
    onHaptic?.('medium')
    return true
  }
  if (state.stamina <= 0 || state.hydration <= 0) {
    state.phase = 'summary'
    state.outcome = 'abort_exhaustion'
    appendLog(state, '体能与水分彻底枯竭，安全系统已启动撤离复盘。')
    onHaptic?.('medium')
    return true
  }

  // Periodic ambient narrative logs
  if (state.elapsedSec - state.lastLogTickSec >= 13) {
    state.lastLogTickSec = state.elapsedSec
    const pool = col.zone.ambientLogs
    appendLog(state, pool[Math.floor(state.elapsedSec / 13) % pool.length])
    majorChange = true
  }

  // Strictly context-bound decision event triggering (weather + temp + zone + gear!)
  const urgentBlizzardTrigger =
    isBlizzard &&
    !shelteredByTent &&
    state.blizzardExposeSec >= 5 &&
    !state.triggeredEventIds.includes('blizzard_hypothermia_strike')
  const urgentTempTrigger =
    state.coreTempC <= 35.9 &&
    !shelteredByTent &&
    !state.triggeredEventIds.includes('hypothermia_onset_crisis')

  const urgentMilestoneTrigger =
    col.zone.id === 'bonsai_garden' &&
    state.pos.z <= -144 &&
    !state.triggeredEventIds.includes('ch1_bonsai_overlook')
  const urgentBaiyunFarewell =
    col.nearBaiyunExit && !state.triggeredEventIds.includes('ch3_baiyun_farewell')
  const urgentDeadEndTrap =
    col.inDeadEnd && !state.triggeredEventIds.includes('ch4_deadend_trap')
  const urgentCh3Depart =
    state.pos.z <= -422 && !state.triggeredEventIds.includes('ch3_shuowozi_depart')
  const urgentCh4Complete =
    state.pos.z <= -502 && !state.triggeredEventIds.includes('ch4_stone_sea_complete')
  const urgentColdPool =
    state.inColdPool &&
    !shelteredByTent &&
    !state.triggeredEventIds.includes('ch3_valley_cold_pool')
  const urgentDayehaiSurvey =
    Math.hypot(state.pos.x - DAYEHAI_OVERLOOK_POS.x, state.pos.z - DAYEHAI_OVERLOOK_POS.z) <= 8.5 &&
    !state.triggeredEventIds.includes('ch5_dayehai_cirque_survey')
  const urgentCh5Complete =
    state.pos.z <= -530 && !state.triggeredEventIds.includes('ch5_wanxian_complete')

  if (
    !shelteredByTent &&
    (state.eventCooldownSec <= 0 ||
      urgentBlizzardTrigger ||
      urgentTempTrigger ||
      urgentMilestoneTrigger ||
      urgentBaiyunFarewell ||
      urgentDeadEndTrap ||
      urgentCh3Depart ||
      urgentCh4Complete ||
      urgentColdPool ||
      urgentDayehaiSurvey ||
      urgentCh5Complete)
  ) {
    const candidates = TREK_EVENTS.filter((evt) => {
      if (state.triggeredEventIds.includes(evt.id)) return false
      if (evt.zoneIds && !evt.zoneIds.includes(col.zone.id)) return false
      if (evt.weatherKinds && !evt.weatherKinds.includes(state.weather)) return false
      if (evt.requireNight && state.daylightPeriod !== 'night') return false
      if (evt.requireNearBaiyunExit && !col.nearBaiyunExit) return false
      if (evt.requireInDeadEnd && !col.inDeadEnd) return false
      if (
        evt.requireNearDayehaiOverlook &&
        Math.hypot(state.pos.x - DAYEHAI_OVERLOOK_POS.x, state.pos.z - DAYEHAI_OVERLOOK_POS.z) > 8.5
      ) {
        return false
      }
      if (evt.maxCoreTempC !== undefined && state.coreTempC > evt.maxCoreTempC) return false
      if (evt.minZ !== undefined && state.pos.z < evt.minZ) return false
      if (evt.maxZ !== undefined && state.pos.z > evt.maxZ) return false
      if (evt.minSlopeDeg !== undefined && state.slopeDeg < evt.minSlopeDeg) return false
      if (evt.minMoisturePct !== undefined && state.innerMoisturePct < evt.minMoisturePct) return false
      if (evt.minProgressPct !== undefined && state.progressPct < evt.minProgressPct) return false
      if (evt.maxProgressPct !== undefined && state.progressPct > evt.maxProgressPct) return false
      if (
        evt.minHourOfDay !== undefined &&
        evt.maxHourOfDay !== undefined &&
        evt.minHourOfDay > evt.maxHourOfDay
      ) {
        if (state.hourOfDay < evt.minHourOfDay && state.hourOfDay > evt.maxHourOfDay) return false
      } else {
        if (evt.minHourOfDay !== undefined && state.hourOfDay < evt.minHourOfDay) return false
        if (evt.maxHourOfDay !== undefined && state.hourOfDay > evt.maxHourOfDay) return false
      }
      if (evt.requiresAnyGear && !evt.requiresAnyGear.some((gid) => (state.inventory[gid] || 0) > 0)) {
        return false
      }
      return true
    }).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))

    if (candidates.length > 0) {
      const picked = candidates[0]
      state.activeEvent = picked
      state.triggeredEventIds.push(picked.id)
      state.eventCooldownSec = 24
      onHaptic?.('medium')
      return true
    }
  }

  return majorChange
}

export { BAXIAN_TEMPLE_POS, BAIYUN_EXIT_POS, START_POS }
