import {
  AOTAI_CAMPS,
  BAIYUN_EXIT_POS,
  BAXIAN_TEMPLE_POS,
  START_POS,
  resolveTrekCollision,
  sampleExploredKeys,
  sampleTerrainHeight,
  sampleZoneAt,
  type AotaiCampDef,
  type AotaiZoneDef,
  type Vec3,
} from './aotai-map'
import {
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
  TREK_EVENTS,
  getDaylightPeriod,
  type DaylightPeriod,
  type GearId,
  type TrekEvent,
  type TrekEventChoice,
  type TrekOutcomeId,
  type WeatherKind,
} from './aotai-data'

export type { WeatherKind, DaylightPeriod, TrekEvent, TrekEventChoice, TrekOutcomeId, GearId }

export type CampActionKind = 'pitch_tent' | 'boil_snow' | 'sleep_night' | 'pack_up'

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
  /** Spatial telemetry */
  elevationM: number
  maxElevationM: number
  progressPct: number
  maxProgressPct: number
  totalDistanceM: number
  zoneId: AotaiZoneDef['id']
  zoneName: string
  slopeDeg: number
  nearCliffEdge: boolean
  inDeadEnd: boolean
  nearBaiyunExit: boolean
  nearCampId: AotaiCampDef['id'] | null
  nearSummit: boolean
  collidedBoundary: boolean
  /** Four core vital signs */
  coreTempC: number
  minCoreTempC: number
  stamina: number
  hydration: number
  visibility: number
  /** Multi-day alpine clock & microclimate */
  day: number
  hourOfDay: number
  daylightPeriod: DaylightPeriod
  weather: WeatherKind
  weatherTimerSec: number
  ambientTempC: number
  windSpeedMs: number
  windChillTempC: number
  snowCover: number
  fogDensity: number
  windBoostSec: number
  cameraShake: number
  frostOverlay: number
  /** Headlamp & gear state */
  headlampOn: boolean
  headlampAutoTriggered: boolean
  headlampBattery: number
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
  eventCooldownSec: number
  elapsedSec: number
  lastLogTickSec: number
  log: string
  logHistory: string[]
  activeEquipAnim: EquipAnimState | null
  cliffHapticCooldownSec: number
  outcome: TrekOutcomeId | null
  retreatReason: string
}

const PITCH_LIMIT_RAD = 0.85
const EXPLORE_RADIUS_M = 16
const TRAIL_SAMPLE_DIST_M = 3.0
const MAX_TRAIL_POINTS = 260
/** ~150 real seconds = 11.5 game hours (08:30 -> 20:00 dusk/night), 2–3 days ≈ 6–10 minutes full trek. */
const GAME_HOURS_PER_REAL_SEC = 11.5 / 150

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
  // Always pre-tick the 4 mandatory survival items for frictionless first play
  for (const id of REQUIRED_GEAR_IDS) {
    loadout[id] = 1
  }
  if (preselect && preselect in GEAR_MAP) {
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
  // Cold protection rating label for prep board
  const ratingLabel =
    coldRatingC >= 20 ? '极寒 S' : coldRatingC >= 15 ? '高寒 A' : coldRatingC >= 9 ? '基础 B' : '不足 C'
  // Estimated endurance in days based on rations/thermos/stove/sleepbag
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
  foil: 1650,
  stove: 1950,
  tent: 2100,
  thermos: 1450,
  headlamp: 700,
  ration: 1200,
  filter: 1300,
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

/** Simplified alpine wind-chill calculation (℃). */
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

function computeAmbientTempC(
  elevationM: number,
  hourOfDay: number,
  weather: WeatherKind,
): number {
  // Base lapse rate relative to 3100m Shuiwozi valley floor (approx -0.8℃ per 100m in late autumn)
  const elevOffset = -((elevationM - 3100) / 100) * 0.85
  // Diurnal curve peaks around 14:00 (+3℃), bottoms around 04:00 (-9℃)
  const diurnal = Math.sin(((hourOfDay - 8) / 24) * Math.PI * 2) * 5.8 - 3.6
  const weatherMod =
    weather === 'blizzard'
      ? -6.5
      : weather === 'fog'
        ? -2.8
        : weather === 'night'
          ? -3.4
          : 1.6
  return Number((elevOffset + diurnal + weatherMod).toFixed(1))
}

function computeWindSpeedMs(
  zone: AotaiZoneDef,
  weather: WeatherKind,
  windBoostSec: number,
): number {
  const base = 3.2 + zone.crosswindFactor * 10.5
  const weatherMult =
    weather === 'blizzard'
      ? 1.78
      : weather === 'fog'
        ? 1.32
        : weather === 'night'
          ? 0.92
          : 0.78
  const boost = windBoostSec > 0 ? 1.35 : 1.0
  return Number(clamp(base * weatherMult * boost, 1.5, 24.5).toFixed(1))
}

function computePredictedNightLowC(elevationM: number, weather: WeatherKind): number {
  const elevDrop = ((elevationM - 3100) / 100) * 0.65
  const stormDrop = weather === 'blizzard' ? 2.4 : 0
  return Number(clamp(-15.5 - elevDrop - stormDrop, -22, -13).toFixed(1))
}

export function createTrekSession(loadout: GearLoadout): TrekState {
  const metrics = calcLoadoutMetrics(loadout)
  const startZone = sampleZoneAt(START_POS.x, START_POS.z)
  const startElev = 3250
  const startWeather: WeatherKind = 'clear'
  const startTemp = computeAmbientTempC(startElev, 8.5, startWeather)
  const startWind = computeWindSpeedMs(startZone, startWeather, 0)
  const startLog = '盆景园落叶松金黄如火，整理行装沿玛尼堆踏上主脊。'

  return {
    phase: 'trekking',
    paused: false,
    pos: { ...START_POS },
    yaw: 0,
    pitch: 0,
    vel: { x: 0, y: 0, z: 0 },
    isMoving: false,
    elevationM: startElev,
    maxElevationM: startElev,
    progressPct: 0,
    maxProgressPct: 0,
    totalDistanceM: 0,
    zoneId: startZone.id,
    zoneName: startZone.name,
    slopeDeg: 11,
    nearCliffEdge: false,
    inDeadEnd: false,
    nearBaiyunExit: false,
    nearCampId: null,
    nearSummit: false,
    collidedBoundary: false,
    coreTempC: 37.0,
    minCoreTempC: 37.0,
    stamina: 100,
    hydration: 96,
    visibility: 95,
    day: 1,
    hourOfDay: 8.5,
    daylightPeriod: getDaylightPeriod(8.5),
    weather: startWeather,
    weatherTimerSec: 46,
    ambientTempC: startTemp,
    windSpeedMs: startWind,
    windChillTempC: calcWindChill(startTemp, startWind),
    snowCover: startZone.snowBase,
    fogDensity: 0.14,
    windBoostSec: 0,
    cameraShake: 0,
    frostOverlay: 0,
    headlampOn: false,
    headlampAutoTriggered: false,
    headlampBattery: 100,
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
    exploredKeys: sampleExploredKeys(START_POS, EXPLORE_RADIUS_M),
    trailPoints: [{ x: START_POS.x, z: START_POS.z, elevationM: startElev, day: 1 }],
    activeEvent: null,
    triggeredEventIds: [],
    eventCooldownSec: 18,
    elapsedSec: 0,
    lastLogTickSec: 0,
    log: startLog,
    logHistory: [startLog],
    activeEquipAnim: null,
    cliffHapticCooldownSec: 0,
    outcome: null,
    retreatReason: '',
  }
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
      return { ok: true, action, message: '四季帐已稳固扎设在身前，隔绝 85% 寒风。' }
    }
    // Anchor tent ~3.2m directly ahead along facing yaw (-sin(yaw), -cos(yaw)), safely clamped on ridge
    const rawTx = state.pos.x - Math.sin(state.yaw) * 3.2
    const rawTz = state.pos.z - Math.cos(state.yaw) * 3.2
    const resolved = resolveTrekCollision(state.pos, {
      x: rawTx,
      y: state.pos.y,
      z: rawTz,
    })
    state.tentPitched = true
    state.tentPos = {
      x: Number(resolved.pos.x.toFixed(2)),
      y: Number(sampleTerrainHeight(resolved.pos.x, resolved.pos.z).toFixed(3)),
      z: Number(resolved.pos.z.toFixed(2)),
    }
    state.tentYaw = state.yaw + Math.PI
    state.boiledAtCamp = false
    state.isCamping = true
    triggerEquipAnim(state, 'tent')
    if (status.camp && !state.campsUsed.includes(status.camp.name)) {
      state.campsUsed.push(status.camp.name)
    }
    const msg = status.inOfficialCamp
      ? `已在${status.camp?.shortName}扎起抗风四季帐，风寒隔绝 85%！`
      : status.onKnifeEdge
        ? '已于刃脊紧急压石扎帐！风力仍强，请尽快生火化水或过夜后撤离。'
        : '抗风四季帐搭建完成，风声被牢牢挡在外帐之外。'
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
    if (hasPot) {
      state.hydration = clamp(state.hydration + 48, 0, 100)
      state.coreTempC = Number(clamp(state.coreTempC + 1.2, 34.0, 37.0).toFixed(2))
      state.stamina = clamp(state.stamina + 22, 0, 100)
      const msg = '气罐炉 + 钛锅沸雪完成：水分 +48%、体温 +1.2℃、体力 +22%！'
      state.lastCampMsg = msg
      appendLog(state, msg)
      return { ok: true, action, message: msg }
    }
    state.hydration = clamp(state.hydration + 24, 0, 100)
    state.coreTempC = Number(clamp(state.coreTempC + 0.6, 34.0, 37.0).toFixed(2))
    state.stamina = clamp(state.stamina + 10, 0, 100)
    const msg = '缺少钛合金雪水锅，勉强融化少量雪水：水分 +24%、体温 +0.6℃。'
    state.lastCampMsg = msg
    appendLog(state, msg)
    return { ok: true, action, message: msg }
  }

  if (action === 'sleep_night') {
    const hasSleepbag = (state.inventory.sleepbag || 0) > 0
    const hasDown = (state.inventory.down || 0) > 0
    const hasTent = state.tentPitched
    const nightLow = status.predictedNightLowC

    // Evaluate warmth protection against -16℃ ~ -20℃ alpine overnight cold
    const warmthScore =
      (hasTent ? 10 : 0) +
      (hasSleepbag ? 11 : 0) +
      (hasDown ? 5 : 0) +
      (state.inventory.hardshell > 0 ? 2 : 0) +
      status.shelterFactor * 4
    const survivedWell = hasTent && hasSleepbag && warmthScore >= 21

    state.day += 1
    state.hourOfDay = 6.75 // 06:45 golden sunrise!
    state.daylightPeriod = getDaylightPeriod(state.hourOfDay)
    state.weather = 'clear'
    state.weatherTimerSec = 52
    state.snowCover = Number(clamp(state.snowCover + 0.14, 0, 1).toFixed(2))
    state.fogDensity = 0.12
    state.nightsCamped += 1
    state.boiledAtCamp = false
    state.headlampOn = false
    const zone = sampleZoneAt(state.pos.x, state.pos.z)
    state.ambientTempC = computeAmbientTempC(state.elevationM, state.hourOfDay, 'clear')
    state.windSpeedMs = computeWindSpeedMs(zone, 'clear', 0)
    state.windChillTempC = calcWindChill(state.ambientTempC, state.windSpeedMs)
    state.visibility = clamp(state.visibility + 28, 70, 100)

    if (survivedWell) {
      state.stamina = 92
      state.coreTempC = Number(Math.min(37.0, Math.max(state.coreTempC, 36.8)).toFixed(2))
      state.hydration = clamp(state.hydration - 8, 25, 100)
      const msg = `顶过夜间 ${nightLow}℃ 严寒！D${state.day} 06:45 日照金山放晴，体力恢复至 92%。`
      state.lastCampMsg = msg
      appendLog(state, msg)
      return { ok: true, action, message: msg, sleptNight: true, survivedWell: true }
    }

    // Poor warmth protection causes harsh night shiver or hypothermia abort
    state.stamina = hasTent || hasSleepbag ? 60 : 42
    state.coreTempC = Number(
      clamp(state.coreTempC - (hasSleepbag ? 0.6 : 1.55) - (hasTent ? 0 : 0.7), 34.4, 36.4).toFixed(2),
    )
    state.minCoreTempC = Math.min(state.minCoreTempC, state.coreTempC)
    state.hydration = clamp(state.hydration - 14, 10, 100)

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

  // pack_up
  state.tentPitched = false
  state.tentPos = null
  state.boiledAtCamp = false
  state.isCamping = false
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
  appendLog(state, state.headlampOn ? '已开启强光头灯，冷白光束划开暮色。' : '已关闭头灯节省电量。')
  return state.headlampOn
}

export function applyConsumableItem(state: TrekState, id: GearId): boolean {
  if (state.phase !== 'trekking') return false
  if ((state.inventory[id] || 0) <= 0) return false

  if (id === 'foil') {
    state.inventory.foil -= 1
    state.coreTempC = Number(clamp(state.coreTempC + 2.0, 34.0, 37.0).toFixed(2))
    state.stamina = clamp(state.stamina + 8, 0, 100)
    triggerEquipAnim(state, 'foil')
    appendLog(state, '展开银色铝箔急救毯锁温！核心体温 +2.0℃。')
    return true
  }
  if (id === 'ration') {
    state.inventory.ration -= 1
    state.stamina = clamp(state.stamina + 40, 0, 100)
    state.coreTempC = Number(clamp(state.coreTempC + 0.4, 34.0, 37.0).toFixed(2))
    triggerEquipAnim(state, 'ration')
    appendLog(state, '补充高能冻干路餐：体力 +40%、体温微回升。')
    return true
  }
  if (id === 'thermos') {
    state.inventory.thermos -= 1
    state.hydration = clamp(state.hydration + 34, 0, 100)
    state.coreTempC = Number(clamp(state.coreTempC + 0.9, 34.0, 37.0).toFixed(2))
    state.stamina = clamp(state.stamina + 16, 0, 100)
    triggerEquipAnim(state, 'thermos')
    appendLog(state, '畅饮热姜水：水分 +34%、核心体温 +0.9℃、体力 +16%。')
    return true
  }
  if (id === 'filter') {
    if (state.nearCampId === 'shuowozi_camp') {
      state.hydration = clamp(state.hydration + 52, 0, 100)
      state.stamina = clamp(state.stamina + 10, 0, 100)
      triggerEquipAnim(state, 'filter')
      appendLog(state, '在水窝子用滤芯直滤山涧活水，水分补充 +52%！')
      return true
    }
    appendLog(state, '当前路段无活水水源，请至水窝子营地使用滤芯或用炉头融雪。')
    return false
  }
  if (id === 'gps') {
    state.visibility = clamp(state.visibility + 12, 0, 100)
    triggerEquipAnim(state, 'gps')
    appendLog(state, '核对离线等高线轨迹仪，确认主脊红线方位。')
    return true
  }
  if (id === 'headlamp') {
    toggleHeadlamp(state)
    return true
  }
  return false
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

export function applyEventChoice(state: TrekState, choice: TrekEventChoice): void {
  if (choice.consumeGear && (state.inventory[choice.consumeGear] || 0) > 0) {
    state.inventory[choice.consumeGear] -= 1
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
    state.weatherTimerSec = 38
  }
  if (choice.windBoostSec) {
    state.windBoostSec = Math.max(state.windBoostSec, choice.windBoostSec)
  }
  if (choice.animKind) {
    triggerEquipAnim(state, choice.animKind)
  }

  state.activeEvent = null
  state.eventCooldownSec = 24
  appendLog(state, choice.outcomeLog)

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
    if (r < 0.34) return 'blizzard'
    if (r < 0.66) return 'fog'
    return 'clear'
  }
  if (zone.id === 'stone_sea') {
    if (r < 0.28) return 'blizzard'
    if (r < 0.68) return 'fog'
    return 'clear'
  }
  if (zone.id === 'bonsai_forest' || zone.id === 'shuowozi_camp') {
    if (r < 0.14) return 'blizzard'
    if (r < 0.36) return 'fog'
    return 'clear'
  }
  if (r < 0.22) return 'blizzard'
  if (r < 0.54) return 'fog'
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
  state.cameraShake = Math.max(0, state.cameraShake - dt * 1.4)

  if (
    state.activeEquipAnim &&
    Date.now() - state.activeEquipAnim.startedAtMs >= state.activeEquipAnim.durationMs
  ) {
    state.activeEquipAnim = null
  }

  // Advance alpine day-night clock
  const prevPeriod = state.daylightPeriod
  advanceClock(state, dt * GAME_HOURS_PER_REAL_SEC)
  let majorChange = prevPeriod !== state.daylightPeriod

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
    appendLog(state, '天色入夜！头灯已自动开启，气温快速下探请注意找营地。')
    majorChange = true
  }

  // Weather transitions ("一日历四季")
  state.weatherTimerSec -= dt
  const currentZone = sampleZoneAt(state.pos.x, state.pos.z)
  if (state.daylightPeriod === 'night' && state.weather !== 'night' && state.weather !== 'blizzard') {
    state.weather = 'night'
    state.weatherTimerSec = 28
    majorChange = true
  } else if (state.weatherTimerSec <= 0) {
    const nextW = pickNextWeather(state, currentZone)
    if (nextW !== state.weather) {
      state.weather = nextW
      majorChange = true
      if (nextW === 'blizzard') {
        appendLog(state, '铅灰云压低，初冬暴雪突袭主脊！风寒骤升请尽快避风。')
        onHaptic?.('medium')
      } else if (nextW === 'fog') {
        appendLog(state, '白毛风浓雾涌上梁顶，请盯紧 GPS 红线与玛尼堆。')
      } else if (nextW === 'clear') {
        appendLog(state, '风势渐歇云海撕开缺口，秦岭壮阔脊线重新显现！')
      }
    }
    state.weatherTimerSec = 34 + Math.random() * 24
  }

  // Smooth kinematics with slope/weight/crampon/weather modifiers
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

  const hasCrampons = (state.inventory.crampons || 0) > 0
  const hasPoles = (state.inventory.poles || 0) > 0
  const hasHardshell = (state.inventory.hardshell || 0) > 0
  const hasDown = (state.inventory.down || 0) > 0
  const hasGloves = (state.inventory.gloves || 0) > 0
  const hasGps = (state.inventory.gps || 0) > 0

  const overweightRatio = Math.max(0, state.totalWeightKg - RECOMMENDED_MAX_WEIGHT_KG) / 10
  const frostSlow = state.coreTempC < 35.8 ? lerp(1.0, 0.68, (35.8 - state.coreTempC) / 0.8) : 1.0
  const snowSlow = state.snowCover > 0.55 && !hasCrampons ? 0.84 : 1.0
  const slopePenalty =
    state.slopeDeg > 18 && !hasCrampons
      ? lerp(1.0, 0.72, clamp((state.slopeDeg - 18) / 28, 0, 1))
      : 1.0
  const maxSpeed =
    1.85 *
    (1 - Math.min(0.24, overweightRatio * 0.25)) *
    frostSlow *
    snowSlow *
    slopePenalty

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

  // Gentle crosswind lateral push on knife-edge ridges
  const shelteredByTent =
    state.tentPitched &&
    state.tentPos !== null &&
    Math.hypot(state.pos.x - state.tentPos.x, state.pos.z - state.tentPos.z) <= 5.5
  const windPushScale =
    shelteredByTent
      ? 0
      : currentZone.crosswindFactor *
        (state.weather === 'blizzard' ? 0.68 : state.weather === 'fog' ? 0.34 : 0.14) *
        (state.windBoostSec > 0 ? 1.5 : 1.0)
  targetVx += windPushScale * (Math.sin(state.elapsedSec * 0.9) * 0.35 + 0.65) * 0.62

  const blend = 1 - Math.exp(-(hasInput ? 7.2 : 5.6) * dt)
  state.vel.x += (targetVx - state.vel.x) * blend
  state.vel.z += (targetVz - state.vel.z) * blend

  const prevInDeadEnd = state.inDeadEnd
  const prevNearExit = state.nearBaiyunExit
  const prevNearCamp = state.nearCampId
  const prevPos = state.pos
  const col = resolveTrekCollision(prevPos, {
    x: prevPos.x + state.vel.x * dt,
    y: prevPos.y,
    z: prevPos.z + state.vel.z * dt,
  })
  const stepDist = Math.hypot(col.pos.x - prevPos.x, col.pos.z - prevPos.z)

  state.pos = col.pos
  state.vel.y = 0
  state.elevationM = col.elevationM
  state.maxElevationM = Math.max(state.maxElevationM, col.elevationM)
  state.progressPct = col.progressPct
  state.maxProgressPct = Math.max(state.maxProgressPct, col.progressPct)
  state.totalDistanceM += stepDist
  state.zoneId = col.zone.id
  state.zoneName = col.zone.name
  state.slopeDeg = col.slopeDeg
  state.collidedBoundary = col.collidedBoundary
  state.nearCliffEdge = col.nearCliffEdge
  state.inDeadEnd = col.inDeadEnd
  state.nearBaiyunExit = col.nearBaiyunExit
  state.nearCampId = col.nearCampId
  state.nearSummit = col.nearSummit
  state.isMoving = hasInput || Math.hypot(state.vel.x, state.vel.z) > 0.25

  if (col.nearCliffEdge) {
    state.cameraShake = Math.max(state.cameraShake, 0.28)
    if (state.cliffHapticCooldownSec <= 0) {
      state.cliffHapticCooldownSec = 1.15
      onHaptic?.('light')
    }
  }
  if (state.weather === 'blizzard' && !shelteredByTent) {
    state.cameraShake = Math.max(state.cameraShake, 0.14 * col.crosswindFactor)
  }

  // Discrete exploration & breadcrumb log updates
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
    appendLog(state, '乱石封堵！这里是石海迷途支岔，请立即退回右侧主脊玛尼堆。')
    onHaptic?.('medium')
    majorChange = true
  }
  if (col.nearBaiyunExit && !prevNearExit) {
    appendLog(state, '已抵达「白云峡安全下撤口」，点击右下安全下撤可平安收官。')
    onHaptic?.('light')
    majorChange = true
  }
  if (col.nearCampId && col.nearCampId !== prevNearCamp) {
    const camp = AOTAI_CAMPS.find((c) => c.id === col.nearCampId)
    if (camp) {
      appendLog(state, `进入「${camp.name}」范围，点击右下扎营按钮可避风休整。`)
      majorChange = true
    }
  }

  // Microclimate & terrain snow cover smoothing
  const targetTemp = computeAmbientTempC(state.elevationM, state.hourOfDay, state.weather)
  const targetWind = computeWindSpeedMs(col.zone, state.weather, state.windBoostSec)
  const climateBlend = 1 - Math.exp(-0.9 * dt)
  state.ambientTempC = Number(lerp(state.ambientTempC, targetTemp, climateBlend).toFixed(1))
  state.windSpeedMs = Number(lerp(state.windSpeedMs, targetWind, climateBlend).toFixed(1))
  state.windChillTempC = calcWindChill(state.ambientTempC, state.windSpeedMs)

  const snowTarget = clamp(
    col.zone.snowBase + (state.weather === 'blizzard' ? 0.42 : state.weather === 'fog' ? 0.1 : -0.04) + (state.day - 1) * 0.12,
    0.05,
    1,
  )
  state.snowCover = Number(
    lerp(state.snowCover, snowTarget, 1 - Math.exp(-0.08 * dt)).toFixed(3),
  )
  const fogTarget =
    state.weather === 'blizzard'
      ? 0.88
      : state.weather === 'fog'
        ? 0.72
        : state.weather === 'night'
          ? 0.46
          : 0.15
  state.fogDensity = Number(
    lerp(state.fogDensity, fogTarget, 1 - Math.exp(-0.65 * dt)).toFixed(3),
  )

  // Headlamp battery drain
  if (state.headlampOn) {
    state.headlampBattery = Math.max(0, state.headlampBattery - dt * 0.45)
    if (state.headlampBattery === 0) {
      state.headlampOn = false
      appendLog(state, '头灯电池耗尽熄灭，请谨慎行进或立即搭帐过夜！')
      majorChange = true
    }
  }

  // Core vitals simulation
  const windChillSeverity = clamp((-state.windChillTempC - 2) / 26, 0, 1.35)
  const shelterFactor = shelteredByTent ? 0.85 : col.zone.shelterFactor * 0.35
  const gearWarmth =
    (hasHardshell ? 0.34 : 0) + (hasDown ? 0.32 : 0) + (hasGloves ? 0.14 : 0)
  const effectiveExposure = Math.max(0.06, 1 - shelterFactor) * Math.max(0.18, 1 - gearWarmth)

  // Moving generates slight metabolic warmth; night/blizzard windchill steadily erodes core temp
  const metabolicWarmth = state.isMoving ? 0.014 : 0.001
  const coolRate = 0.009 + windChillSeverity * 0.056 * effectiveExposure
  const netTempRate = metabolicWarmth - coolRate + (shelteredByTent ? 0.032 : 0)
  state.coreTempC = Number(clamp(state.coreTempC + netTempRate * dt, 34.4, 37.0).toFixed(3))
  state.minCoreTempC = Math.min(state.minCoreTempC, state.coreTempC)

  // Stamina drain/recovery calibrated for ~6–10 min multi-day crossing
  const polesSave = hasPoles ? 0.82 : 1.0
  const slopeCost = 1 + clamp(state.slopeDeg / 38, 0, 0.9)
  if (state.isMoving) {
    const drain = (0.28 + 0.16 * overweightRatio) * slopeCost * polesSave
    state.stamina = clamp(state.stamina - drain * dt, 0, 100)
    state.hydration = clamp(state.hydration - (0.22 + 0.06 * slopeCost) * dt, 0, 100)
  } else {
    state.stamina = clamp(state.stamina + (shelteredByTent ? 1.8 : 0.65) * dt, 0, 100)
    state.hydration = clamp(state.hydration - 0.06 * dt, 0, 100)
  }

  // Visibility
  const baseVisTarget =
    state.weather === 'blizzard'
      ? hasGps
        ? 44
        : 22
      : state.weather === 'fog'
        ? hasGps
          ? 56
          : 30
        : state.weather === 'night'
          ? state.headlampOn
            ? 74
            : 28
          : 96
  state.visibility = clamp(
    lerp(state.visibility, baseVisTarget, 1 - Math.exp(-0.55 * dt)),
    0,
    100,
  )

  // Screen-edge frost/hypothermia overlay factor (0..1)
  const frostTarget = clamp(
    (state.ambientTempC < 0 ? clamp(-state.ambientTempC / 18, 0, 0.45) : 0) +
      (state.coreTempC < 35.8 ? clamp((35.8 - state.coreTempC) / 0.8, 0, 0.65) : 0) +
      (state.weather === 'blizzard' ? 0.25 : 0),
    0,
    1,
  )
  state.frostOverlay = Number(
    lerp(state.frostOverlay, frostTarget, 1 - Math.exp(-1.8 * dt)).toFixed(3),
  )

  // Summit victory check!
  if (
    Math.hypot(state.pos.x - BAXIAN_TEMPLE_POS.x, state.pos.z - BAXIAN_TEMPLE_POS.z) <= 5.2 ||
    state.pos.z <= -399.5
  ) {
    state.phase = 'summary'
    state.outcome = 'summit_master'
    state.maxElevationM = Math.max(state.maxElevationM, 3771.2)
    appendLog(state, '登顶秦岭最高峰拔仙台 3771.2m！俯瞰大爷海冰斗湖碧波如镜。')
    onHaptic?.('medium')
    return true
  }

  // Safety abort rules (educational, non-graphic)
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

  // Trigger context-appropriate authentic Aotai decision events
  if (state.eventCooldownSec <= 0 && !shelteredByTent) {
    const candidates = TREK_EVENTS.filter((evt) => {
      if (state.triggeredEventIds.includes(evt.id)) return false
      if (evt.zoneIds && !evt.zoneIds.includes(col.zone.id)) return false
      if (evt.requireNight && state.daylightPeriod !== 'night') return false
      if (evt.minProgressPct !== undefined && state.progressPct < evt.minProgressPct) return false
      if (evt.maxProgressPct !== undefined && state.progressPct > evt.maxProgressPct) return false
      return true
    })
    if (candidates.length > 0) {
      const picked = candidates[Math.floor(Math.random() * candidates.length)]
      state.activeEvent = picked
      state.triggeredEventIds.push(picked.id)
      state.eventCooldownSec = 26
      onHaptic?.('light')
      return true
    }
  }

  return majorChange
}

export { BAXIAN_TEMPLE_POS, BAIYUN_EXIT_POS, START_POS }
