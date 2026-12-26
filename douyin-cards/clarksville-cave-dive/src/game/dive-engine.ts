import {
  resolveCaveCollision,
  sampleExploredKeys,
  type Vec3,
} from './cave-map'
import {
  DEFAULT_CAVE_MAP_ID,
  getCaveMap,
  type CaveMapId,
} from './cave-maps'
import {
  DIVE_EVENTS,
  GEAR_ITEMS,
  GEAR_MAP,
  RECOMMENDED_MAX_WEIGHT_KG,
  REQUIRED_GEAR_IDS,
  getDepthByProgress,
  getSegmentByProgress,
  type DiveEvent,
  type DiveEventChoice,
  type DiveOutcomeId,
  type GearId,
} from './cave-data'

export type SpeedMode = 'slow' | 'normal' | 'fast'
export type DiveDirection = 'outbound' | 'return'
export type LightSource = 'main' | 'backup' | 'glowstick' | 'none'

export type GearLoadout = Record<GearId, number>

/** Analog 360° joystick input in [-1, 1]; moveY > 0 forward, moveY < 0 reverse (0.75x). */
export interface DiveMoveInput {
  moveX: number
  moveY: number
}

export interface PlacedArrow {
  id: string
  x: number
  y: number
  z: number
  yaw: number
}

export interface EquipAnimState {
  kind: GearId
  startedAtMs: number
  durationMs: number
}

export interface ActiveCrisisState {
  siltIntensity: number
  lightFault: 'ok' | 'flickering' | 'blackout'
  lightFaultTimerSec: number
  manualTapFlashSec: number
  tangled: boolean
  tangleEscapeProgress: number
  tangleAnchorPos: Vec3 | null
  valveFreeflow: boolean
  valveFreeflowTimerSec: number
  cameraShake: number
  frostLevel: number
  squeezePressure: number
  haloclineLevel: number
  sulfideLevel: number
  currentVec: Vec3
  panicLevel: number
  crisisHint: string
}

export type DiveQuickAction =
  | 'switch_backup_light'
  | 'snap_glowstick'
  | 'tap_main_light'
  | 'cut_tangle'
  | 'use_backup_reg'
  | 'sip_valve'
  | 'use_pony_tank'
  | 'use_gel'
  | 'place_arrow'

export interface DiveState {
  phase: 'diving' | 'summary'
  paused: boolean
  direction: DiveDirection
  progressPct: number // 0 = lake entrance surface, 100 = deep cathedral hall
  maxProgressPct: number
  maxDepthM: number
  reachedCathedral: boolean
  speedMode: SpeedMode
  hovering: boolean
  totalWeightKg: number
  maxAirBar: number
  airBar: number
  warmth: number // 0..100
  visibility: number // 0..100
  stamina: number // 0..100
  lightSource: LightSource
  glowstickTimerSec: number
  markerBonus: boolean
  thirdsAlerted: boolean
  elapsedSec: number
  totalDistanceM: number
  loadout: GearLoadout
  inventory: GearLoadout
  log: string
  logHistory: string[]
  activeEvent: DiveEvent | null
  triggeredEventIds: string[]
  eventCooldownSec: number
  lastLogTickSec: number
  lastResultMsg: string
  outcome: DiveOutcomeId | null
  // Renderer FX hints
  siltKickIntensity: number // 0..1 smooth
  lastBubbleTick: number
  // 3D world pose & exploration state
  pos: Vec3
  /** Right-handed Y-up yaw in radians: 0 faces -Z, positive turns left. */
  yaw: number
  /** Clamped to [-0.95, 0.95] radians: positive tilts upward. */
  pitch: number
  vel: Vec3
  isMoving: boolean
  zoneId: string
  zoneName: string
  depthM: number
  exploredKeys: string[]
  placedArrows: PlacedArrow[]
  cutGhostLine: boolean
  collectedSideCache: boolean
  activeEquipAnim: EquipAnimState | null
  wallScrapeCooldownSec: number
  inDeadEnd: boolean
  nearJunctionId: string | null
  mapId: CaveMapId
  crisis: ActiveCrisisState
  nearFalseExit: boolean
  lastTangleSign: number
  lightFaultTriggered: boolean
  valveFaultTriggered: boolean
}

export function createEmptyLoadout(): GearLoadout {
  return GEAR_ITEMS.reduce((acc, item) => {
    acc[item.id] = 0
    return acc
  }, {} as GearLoadout)
}

export function createDefaultLoadout(preselect?: string): GearLoadout {
  const loadout = createEmptyLoadout()
  if (preselect && preselect in GEAR_MAP) {
    loadout[preselect as GearId] = 1
  }
  return loadout
}

export function calcLoadoutMetrics(loadout: GearLoadout) {
  let weightKg = 0
  let totalAirBar = 0
  let totalCount = 0
  for (const item of GEAR_ITEMS) {
    const qty = loadout[item.id] || 0
    if (qty <= 0) continue
    totalCount += qty
    weightKg += qty * item.weightKg
    if (item.airBar) {
      totalAirBar += qty * item.airBar
    }
  }
  const missingRequired = REQUIRED_GEAR_IDS.filter((id) => (loadout[id] || 0) <= 0)
  return {
    weightKg: Number(weightKg.toFixed(2)),
    totalAirBar,
    totalCount,
    missingRequired,
    canStart: missingRequired.length === 0,
  }
}

const PITCH_LIMIT_RAD = 0.95
const EXPLORE_RADIUS_M = 5.5
const EXIT_PORTAL_TRIGGER_RADIUS_M = 4.6
const EXIT_PORTAL_Z_THRESHOLD = -71.5
const START_RETURN_RADIUS_M = 4.5
const REVERSE_SPEED_FACTOR = 0.75
const SIDE_CACHE_RADIUS_M = 3.2
const GHOST_LINE_TANGLE_RADIUS_M = 3.2
const WALL_SCRAPE_HAPTIC_COOLDOWN_SEC = 0.65
const FLOOR_SILT_CLEARANCE_M = 0.65
const LIGHT_FLICKER_DURATION_SEC = 2.5

function createInitialCrisis(): ActiveCrisisState {
  return {
    siltIntensity: 0.06,
    lightFault: 'ok',
    lightFaultTimerSec: 0,
    manualTapFlashSec: 0,
    tangled: false,
    tangleEscapeProgress: 0,
    tangleAnchorPos: null,
    valveFreeflow: false,
    valveFreeflowTimerSec: 0,
    cameraShake: 0,
    frostLevel: 0,
    squeezePressure: 0,
    haloclineLevel: 0,
    sulfideLevel: 0,
    currentVec: { x: 0, y: 0, z: 0 },
    panicLevel: 0,
    crisisHint: '',
  }
}

const EQUIP_ANIM_DEFAULTS_MS: Partial<Record<GearId, number>> = {
  light_backup: 1350,
  knife: 950,
  arrows: 1150,
  glowstick: 1200,
}

export function triggerEquipAnim(state: DiveState, kind: GearId, durationMs?: number): void {
  state.activeEquipAnim = {
    kind,
    startedAtMs: Date.now(),
    durationMs: durationMs ?? EQUIP_ANIM_DEFAULTS_MS[kind] ?? 1100,
  }
}

export function createDiveSession(
  loadout: GearLoadout,
  mapId: CaveMapId = DEFAULT_CAVE_MAP_ID,
): DiveState {
  const map = getCaveMap(mapId)
  const metrics = calcLoadoutMetrics(loadout)
  const initialAir = Math.max(200, metrics.totalAirBar)
  const startLog = `已进入${map.name}，沿主引导绳向深处推进。`
  const startPos: Vec3 = { ...map.startPos }
  const firstTunnel = map.tunnels[0]
  const startDepth = firstTunnel ? firstTunnel.depthStartM : getDepthByProgress(0)
  return {
    phase: 'diving',
    paused: false,
    direction: 'outbound',
    progressPct: 0,
    maxProgressPct: 0,
    maxDepthM: startDepth,
    reachedCathedral: false,
    speedMode: 'normal',
    hovering: false,
    totalWeightKg: metrics.weightKg,
    maxAirBar: initialAir,
    airBar: initialAir,
    warmth: 96,
    visibility: 94,
    stamina: 100,
    lightSource: loadout.light_main > 0 ? 'main' : loadout.light_backup > 0 ? 'backup' : 'none',
    glowstickTimerSec: 0,
    markerBonus: false,
    thirdsAlerted: false,
    elapsedSec: 0,
    totalDistanceM: 0,
    loadout: { ...loadout },
    inventory: { ...loadout },
    log: startLog,
    logHistory: [startLog],
    activeEvent: null,
    triggeredEventIds: [],
    eventCooldownSec: 5.5,
    lastLogTickSec: 0,
    lastResultMsg: '',
    outcome: null,
    siltKickIntensity: 0.15,
    lastBubbleTick: 0,
    pos: startPos,
    yaw: 0,
    pitch: 0,
    vel: { x: 0, y: 0, z: 0 },
    isMoving: false,
    zoneId: firstTunnel ? firstTunnel.zoneId : 'lake_sump',
    zoneName: firstTunnel ? firstTunnel.zoneName : '入口湖厅',
    depthM: startDepth,
    exploredKeys: sampleExploredKeys(startPos, EXPLORE_RADIUS_M, map),
    placedArrows: [],
    cutGhostLine: false,
    collectedSideCache: false,
    activeEquipAnim: null,
    wallScrapeCooldownSec: 0,
    inDeadEnd: false,
    nearJunctionId: null,
    mapId: map.id,
    crisis: createInitialCrisis(),
    nearFalseExit: false,
    lastTangleSign: 0,
    lightFaultTriggered: false,
    valveFaultTriggered: false,
  }
}

function appendLog(state: DiveState, msg: string) {
  if (state.log === msg) return
  state.log = msg
  state.logHistory.push(msg)
  if (state.logHistory.length > 24) {
    state.logHistory.shift()
  }
}

function updateGlowstick(state: DiveState, dt: number) {
  if (state.glowstickTimerSec > 0) {
    state.glowstickTimerSec = Math.max(0, state.glowstickTimerSec - dt)
    if (state.glowstickTimerSec === 0 && state.lightSource === 'glowstick') {
      const nextLight: LightSource = state.inventory.light_backup > 0 ? 'backup' : 'none'
      state.lightSource = nextLight
      if (nextLight === 'none') {
        state.crisis.lightFault = 'blackout'
        state.crisis.lightFaultTimerSec = 0
      }
      appendLog(state, '水下荧光棒逐渐暗淡，注意依靠黄绳保持方向。')
    }
  }
}

function placeArrowAtCurrentPos(state: DiveState) {
  const map = getCaveMap(state.mapId)
  const cosP = Math.cos(state.pitch)
  const forwardX = -Math.sin(state.yaw) * cosP
  const forwardZ = -Math.cos(state.yaw) * cosP
  const forwardY = Math.sin(state.pitch)
  const candidate: Vec3 = {
    x: state.pos.x + forwardX * 0.85,
    y: state.pos.y + forwardY * 0.45 - 0.12,
    z: state.pos.z + forwardZ * 0.85,
  }
  const safe = resolveCaveCollision(state.pos, candidate, map).pos
  // Forward vector in XZ is (-sin(yaw), -cos(yaw)); pointing back to map.startPos gives -(start - pos).
  const yawToEntrance = Math.atan2(state.pos.x - map.startPos.x, state.pos.z - map.startPos.z)
  state.placedArrows.push({
    id: `arrow_${Date.now()}_${state.placedArrows.length}`,
    x: safe.x,
    y: safe.y,
    z: safe.z,
    yaw: yawToEntrance,
  })
}

function computeSafeReturnOutcome(state: DiveState): DiveOutcomeId {
  return state.reachedCathedral
    ? 'master'
    : state.maxProgressPct >= 50
      ? 'thirds_safe'
      : 'scout_safe'
}

function checkSafetyAborts(state: DiveState, hasReel: boolean): boolean {
  if (state.airBar <= 0) {
    state.phase = 'summary'
    state.outcome = 'abort_air'
    appendLog(state, '气量触及安全底线，系统已触发演练中止与复盘。')
    return true
  }
  if (state.warmth <= 0) {
    const map = getCaveMap(state.mapId)
    state.phase = 'summary'
    state.outcome = 'abort_cold'
    appendLog(state, `体温跌破 ${map.waterTempLabel} 警戒阈值，系统已触发演练中止。`)
    return true
  }
  if (state.visibility <= 4 && !hasReel) {
    state.phase = 'summary'
    state.outcome = 'abort_silt'
    appendLog(state, '淤泥彻底遮蔽视野且缺少引导绳，触发迷途警报中止。')
    return true
  }
  return false
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

/**
 * Pure-mutation step on mutable ref state for 60fps Canvas loop efficiency.
 * Returns true if any discrete HUD-worthy change happened (event triggered, phase changed, alert, etc.).
 */
export function stepDiveState(state: DiveState, dtSec: number): boolean {
  if (state.phase !== 'diving' || state.paused || state.activeEvent) {
    return false
  }
  const dt = Math.min(dtSec, 0.2)
  state.elapsedSec += dt
  state.eventCooldownSec = Math.max(0, state.eventCooldownSec - dt)
  updateGlowstick(state, dt)

  const seg = getSegmentByProgress(state.progressPct)
  const overweightRatio = Math.max(0, state.totalWeightKg - RECOMMENDED_MAX_WEIGHT_KG) / 10
  const hasDrysuit = state.inventory.drysuit > 0
  const hasFins = state.inventory.fins > 0
  const hasComputer = state.inventory.computer > 0
  const hasWeight = state.inventory.weight > 0
  const hasNitrox = state.inventory.tank_nitrox > 0
  const hasReel = state.inventory.reel > 0

  let moveSpeedPctPerSec = 0
  let airBurnPerSec = 0
  let staminaDrainPerSec = 0
  let siltDeltaPerSec = 0

  if (state.hovering) {
    moveSpeedPctPerSec = 0
    airBurnPerSec = 2.0 * (hasComputer ? 0.88 : 1)
    staminaDrainPerSec = -2.8 // gentle recovery
    siltDeltaPerSec = 5.5 + (hasWeight ? 1.8 : 0) // sediment settles
    state.siltKickIntensity = Math.max(0.02, state.siltKickIntensity - dt * 0.45)
  } else {
    const speedFactor =
      state.speedMode === 'slow' ? 1.0 : state.speedMode === 'normal' ? 1.85 : 2.95
    moveSpeedPctPerSec = speedFactor * 1.15 // full one-way trip takes ~29–87s depending on pace
    const burnMult =
      state.speedMode === 'slow' ? 0.85 : state.speedMode === 'normal' ? 1.32 : 2.25
    const squeezeDrag = 1 + seg.squeezeFactor * 0.25
    const returnBonus = state.direction === 'return' && state.markerBonus ? 0.86 : 1
    airBurnPerSec =
      2.65 *
      burnMult *
      squeezeDrag *
      (1 + overweightRatio * 0.45) *
      (hasComputer ? 0.88 : 1) *
      returnBonus
    staminaDrainPerSec =
      (state.speedMode === 'slow' ? 0.55 : state.speedMode === 'normal' ? 1.15 : 2.75) *
      (1 + overweightRatio * 0.3) *
      (hasNitrox ? 0.78 : 1)

    const kickSilt =
      state.speedMode === 'slow' ? -0.45 : state.speedMode === 'normal' ? 2.15 : 7.8
    const siltResist = (hasFins ? 0.55 : 1) * (hasWeight ? 0.82 : 1)
    if (kickSilt > 0) {
      siltDeltaPerSec = -kickSilt * seg.siltVolatility * siltResist
      state.siltKickIntensity = Math.min(
        1,
        state.siltKickIntensity + dt * (state.speedMode === 'fast' ? 0.9 : 0.35),
      )
    } else {
      siltDeltaPerSec = 2.4 * (hasFins ? 1.25 : 1)
      state.siltKickIntensity = Math.max(0.08, state.siltKickIntensity - dt * 0.35)
    }
  }

  // Light source visibility cap
  if (state.lightSource === 'none') {
    siltDeltaPerSec -= 5.0
  } else if (state.lightSource === 'glowstick') {
    siltDeltaPerSec -= 1.2
  }

  // Update depth / progress
  const distDeltaPct = moveSpeedPctPerSec * dt
  if (state.direction === 'outbound') {
    state.progressPct = Math.min(100, state.progressPct + distDeltaPct)
  } else {
    state.progressPct = Math.max(0, state.progressPct - distDeltaPct)
  }
  state.totalDistanceM += distDeltaPct * 4.2 // ~420m one-way cave corridor scale
  state.maxProgressPct = Math.max(state.maxProgressPct, state.progressPct)
  const depth = getDepthByProgress(state.progressPct)
  state.maxDepthM = Math.max(state.maxDepthM, depth)

  // Cold water temperature drain (slightly faster deeper)
  const coldDrainPerSec =
    (0.75 + (depth / 28.5) * 0.65) * (hasDrysuit ? 0.42 : 1) * (state.hovering ? 1.08 : 1)

  state.airBar = Math.max(0, state.airBar - airBurnPerSec * dt)
  state.warmth = clamp(state.warmth - coldDrainPerSec * dt, 0, 100)
  state.stamina = clamp(state.stamina - staminaDrainPerSec * dt, 0, 100)
  state.visibility = clamp(state.visibility + siltDeltaPerSec * dt, 0, 100)

  let majorChange = false

  // Reached Cathedral Vault -> auto turn around for return journey!
  if (state.direction === 'outbound' && state.progressPct >= 100) {
    state.reachedCathedral = true
    state.direction = 'return'
    state.hovering = false
    appendLog(state, '抵达深水钟乳秘境！立即沿黄色引导绳撤回入口湖厅。')
    majorChange = true
  }

  // Safely exited back to surface!
  if (state.direction === 'return' && state.progressPct <= 0) {
    state.phase = 'summary'
    state.outcome = computeSafeReturnOutcome(state)
    appendLog(state, '冲出湖厅水面！你已完成克拉克斯洞安全往返潜探。')
    return true
  }

  // Safety abort conditions (educational, non-graphic)
  if (checkSafetyAborts(state, hasReel)) {
    return true
  }
  if (state.stamina <= 0 && !state.hovering) {
    state.hovering = true
    state.stamina = 12
    appendLog(state, '体力告急！系统已自动切入悬停稳流喘息。')
    majorChange = true
  }

  // Periodic ambient narrative logs
  if (state.elapsedSec - state.lastLogTickSec >= 6.5) {
    state.lastLogTickSec = state.elapsedSec
    const pool = state.direction === 'outbound' ? seg.outboundLogs : seg.returnLogs
    const pick = pool[Math.floor(state.elapsedSec / 6.5) % pool.length]
    appendLog(state, pick)
    majorChange = true
  }

  // Rule of Thirds alert check
  const airPct = state.airBar / state.maxAirBar
  if (
    !state.thirdsAlerted &&
    state.direction === 'outbound' &&
    airPct <= 0.667 &&
    state.progressPct >= 14
  ) {
    state.thirdsAlerted = true
    const alarmEvt = DIVE_EVENTS.find((e) => e.id === 'thirds_alarm')
    if (alarmEvt) {
      state.activeEvent = alarmEvt
      state.triggeredEventIds.push(alarmEvt.id)
      appendLog(state, '【三分法则】氧气已达 2/3 红线，建议立即折返！')
      return true
    }
  }

  // Trigger segment random events
  if (state.eventCooldownSec <= 0 && !state.hovering) {
    const candidates = DIVE_EVENTS.filter((e) => {
      if (e.id === 'thirds_alarm') return false
      if (state.triggeredEventIds.includes(e.id)) return false
      if (state.progressPct < e.minPct || state.progressPct > e.maxPct) return false
      if (e.direction && e.direction !== state.direction) return false
      return true
    })
    if (candidates.length > 0) {
      const picked = candidates[Math.floor(Math.random() * candidates.length)]
      state.activeEvent = picked
      state.triggeredEventIds.push(picked.id)
      state.eventCooldownSec = 10.5
      return true
    }
  }

  return majorChange
}

/**
 * 60fps 3D free-swim simulation step with zero blocking popups.
 * All crises play out in real time via sensory/physical cues in `state.crisis`.
 * Movement convention: yaw=0 faces -Z; positive yaw turns left; pitch clamped to [-0.95, 0.95].
 * forward = (-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch))
 * right   = (cos(yaw), 0, -sin(yaw))
 */
export function stepDive3D(
  state: DiveState,
  input: DiveMoveInput,
  dtSec: number,
  onHaptic?: (kind: 'light' | 'medium') => void,
): boolean {
  if (state.phase !== 'diving' || state.paused || dtSec <= 0) {
    return false
  }
  // Ensure blocking event popups never lock the 3D free-swim loop.
  state.activeEvent = null

  const map = getCaveMap(state.mapId)
  const crisis = state.crisis
  const dt = Math.min(dtSec, 0.2)
  state.elapsedSec += dt
  state.eventCooldownSec = Math.max(0, state.eventCooldownSec - dt)
  state.wallScrapeCooldownSec = Math.max(0, state.wallScrapeCooldownSec - dt)
  crisis.manualTapFlashSec = Math.max(0, crisis.manualTapFlashSec - dt)
  crisis.cameraShake = Math.max(0, crisis.cameraShake - dt * 1.4)
  updateGlowstick(state, dt)

  if (
    state.activeEquipAnim &&
    Date.now() - state.activeEquipAnim.startedAtMs >= state.activeEquipAnim.durationMs
  ) {
    state.activeEquipAnim = null
  }

  state.pitch = clamp(state.pitch, -PITCH_LIMIT_RAD, PITCH_LIMIT_RAD)

  const cosP = Math.cos(state.pitch)
  const sinP = Math.sin(state.pitch)
  const sinY = Math.sin(state.yaw)
  const cosY = Math.cos(state.yaw)
  const fwdX = -sinY * cosP
  const fwdY = sinP
  const fwdZ = -cosY * cosP
  const rightX = cosY
  const rightZ = -sinY

  const rawX = clamp(input.moveX, -1, 1)
  const rawY = clamp(input.moveY, -1, 1)
  const rawMag = Math.hypot(rawX, rawY)
  const clampedMag = clamp(rawMag, 0, 1)
  const hasInput = clampedMag > 1e-4

  const overweightRatio = Math.max(0, state.totalWeightKg - RECOMMENDED_MAX_WEIGHT_KG) / 10
  const hasDrysuit = state.inventory.drysuit > 0
  const hasFins = state.inventory.fins > 0
  const hasComputer = state.inventory.computer > 0
  const hasWeight = state.inventory.weight > 0
  const hasNitrox = state.inventory.tank_nitrox > 0
  const hasReel = state.inventory.reel > 0
  const hasHelmet = state.inventory.helmet > 0

  const frostSpeedMult = 1 - crisis.frostLevel * 0.45
  const maxSpeed =
    2.85 *
    (1 - Math.min(0.22, overweightRatio * 0.16)) *
    (state.zoneId === 'squeeze' ? 0.78 : 1.0) *
    frostSpeedMult
  let targetVx = 0
  let targetVy = 0
  let targetVz = 0
  if (hasInput) {
    const normX = rawX / rawMag
    const normY = rawY / rawMag
    const fwdWeight = normY >= 0 ? normY : normY * REVERSE_SPEED_FACTOR
    const moveX = rightX * normX + fwdX * fwdWeight
    const moveY = fwdY * 0.85 * fwdWeight
    const moveZ = rightZ * normX + fwdZ * fwdWeight
    const dirLen = Math.hypot(moveX, moveY, moveZ)
    const speedScale =
      dirLen > 1e-4
        ? (maxSpeed * clampedMag * Math.min(1, Math.hypot(normX, fwdWeight))) / dirLen
        : 0
    targetVx = moveX * speedScale
    targetVy = moveY * speedScale
    targetVz = moveZ * speedScale
  }
  const blend = 1 - Math.exp(-(hasInput ? 6.5 : 4.8) * dt)

  state.vel.x += (targetVx - state.vel.x) * blend
  state.vel.y += (targetVy - state.vel.y) * blend
  state.vel.z += (targetVz - state.vel.z) * blend

  // Apply oncoming spring current from previous frame's zone readout
  state.vel.x += crisis.currentVec.x * dt
  state.vel.y += crisis.currentVec.y * dt
  state.vel.z += crisis.currentVec.z * dt

  let majorChange = false

  // Ghost line entanglement spring pull & rapid left-right shake escape
  if (crisis.tangled && crisis.tangleAnchorPos) {
    const anchor = crisis.tangleAnchorPos
    const dx = anchor.x - state.pos.x
    const dy = anchor.y - state.pos.y
    const dz = anchor.z - state.pos.z
    const dist = Math.hypot(dx, dy, dz)
    if (dist > 0.45) {
      const pull = Math.min(3.2, (dist - 0.4) * 2.2)
      state.vel.x += (dx / dist) * pull * dt
      state.vel.y += (dy / dist) * pull * dt
      state.vel.z += (dz / dist) * pull * dt
    }
    const tangleDamp = Math.exp(-5.0 * dt)
    state.vel.x *= tangleDamp
    state.vel.y *= tangleDamp
    state.vel.z *= tangleDamp
    crisis.cameraShake = Math.max(crisis.cameraShake, 0.55)

    if (Math.abs(rawX) > 0.45) {
      const sign = rawX > 0 ? 1 : -1
      if (state.lastTangleSign !== 0 && sign !== state.lastTangleSign) {
        crisis.tangleEscapeProgress = Math.min(1, crisis.tangleEscapeProgress + 0.24)
        onHaptic?.('light')
        majorChange = true
      }
      state.lastTangleSign = sign
    }
    if (crisis.tangleEscapeProgress >= 1) {
      crisis.tangled = false
      crisis.tangleAnchorPos = null
      crisis.tangleEscapeProgress = 0
      state.lastTangleSign = 0
      state.cutGhostLine = true
      appendLog(state, '成功挣脱废弃旧绳！继续沿主道前行。')
      onHaptic?.('medium')
      majorChange = true
    }
  }

  const hasCurrent =
    Math.hypot(crisis.currentVec.x, crisis.currentVec.y, crisis.currentVec.z) > 0.05
  if (!hasInput && !hasCurrent && Math.hypot(state.vel.x, state.vel.y, state.vel.z) < 0.025) {
    state.vel.x = 0
    state.vel.y = 0
    state.vel.z = 0
  }

  const prevInDeadEnd = state.inDeadEnd
  const prevNearFalseExit = state.nearFalseExit
  const prevHint = crisis.crisisHint
  const prevPos = state.pos
  const nextPos: Vec3 = {
    x: prevPos.x + state.vel.x * dt,
    y: prevPos.y + state.vel.y * dt,
    z: prevPos.z + state.vel.z * dt,
  }
  const col = resolveCaveCollision(prevPos, nextPos, map)
  const stepDist = Math.hypot(
    col.pos.x - prevPos.x,
    col.pos.y - prevPos.y,
    col.pos.z - prevPos.z,
  )

  state.pos = col.pos
  state.zoneId = col.zoneId
  state.zoneName = col.zoneName
  state.depthM = col.depthM
  state.progressPct = col.progressPct
  state.inDeadEnd = col.inDeadEnd
  state.nearJunctionId = col.nearJunctionId
  state.nearFalseExit = col.nearFalseExit
  crisis.currentVec = col.currentVec
  state.totalDistanceM += stepDist
  state.maxProgressPct = Math.max(state.maxProgressPct, col.progressPct)
  state.maxDepthM = Math.max(state.maxDepthM, col.depthM)

  if (col.collidedWall || col.collidedCeiling) {
    state.vel.x *= 0.72
    state.vel.y *= 0.72
    state.vel.z *= 0.72
  }

  const speedMag = Math.hypot(state.vel.x, state.vel.y, state.vel.z)
  state.isMoving = hasInput || speedMag > 0.12
  state.hovering = !state.isMoving

  if (col.inDeadEnd && !prevInDeadEnd) {
    appendLog(state, '前方岩层塌方堵死，这是死胡同盲洞！请沿来路撤回岔口。')
    majorChange = true
  }
  if (col.nearFalseExit && !prevNearFalseExit) {
    appendLog(state, '头顶光斑是封闭假出口（Pothole），不可上浮！继续沿主道前进。')
    onHaptic?.('light')
    majorChange = true
  }

  const newlyExplored = sampleExploredKeys(state.pos, EXPLORE_RADIUS_M, map)
  for (const key of newlyExplored) {
    if (!state.exploredKeys.includes(key)) {
      state.exploredKeys.push(key)
      majorChange = true
    }
  }

  // Trigger ghost line entanglement on proximity
  if (
    map.ghostLinePos &&
    !state.cutGhostLine &&
    !crisis.tangled &&
    Math.hypot(
      state.pos.x - map.ghostLinePos.x,
      state.pos.y - map.ghostLinePos.y,
      state.pos.z - map.ghostLinePos.z,
    ) < GHOST_LINE_TANGLE_RADIUS_M
  ) {
    crisis.tangled = true
    crisis.tangleAnchorPos = { ...map.ghostLinePos }
    crisis.tangleEscapeProgress = 0
    state.lastTangleSign = 0
    appendLog(state, '脚踝缠住废弃旧绳！快挥刀割绳或左右快摆挣脱！')
    onHaptic?.('medium')
    majorChange = true
  }

  // Light fault progression: ok -> flickering (2.5s) -> blackout (skip forced blackout on low-risk warm caves)
  const blackoutTriggerPct = 62 - map.blackoutRisk * 36
  if (
    map.blackoutRisk >= 0.5 &&
    !state.lightFaultTriggered &&
    state.lightSource === 'main' &&
    state.elapsedSec >= 12 &&
    state.progressPct >= blackoutTriggerPct
  ) {
    state.lightFaultTriggered = true
    crisis.lightFault = 'flickering'
    crisis.lightFaultTimerSec = LIGHT_FLICKER_DURATION_SEC
    appendLog(state, '主探照灯接头渗水剧烈闪烁，准备切换备用照明！')
    onHaptic?.('light')
    majorChange = true
  } else if (crisis.lightFault === 'flickering') {
    crisis.lightFaultTimerSec = Math.max(0, crisis.lightFaultTimerSec - dt)
    if (crisis.lightFaultTimerSec === 0) {
      crisis.lightFault = 'blackout'
      if (state.lightSource === 'main') {
        state.lightSource = 'none'
      }
      appendLog(state, '主灯彻底熄灭！立即切副灯、掰荧光棒或轻拍灯头。')
      onHaptic?.('medium')
      majorChange = true
    }
  }

  // Deep cold valve freeflow crisis (once per dive, only in cold water <= 19℃)
  if (
    map.tempC <= 19 &&
    !state.valveFaultTriggered &&
    col.depthM > 14 &&
    state.elapsedSec > 18
  ) {
    state.valveFaultTriggered = true
    crisis.valveFreeflow = true
    crisis.valveFreeflowTimerSec = 12
    appendLog(state, '主呼吸阀低温结冰自由出气！立即切换备用二级头或控气缓阀。')
    onHaptic?.('medium')
    majorChange = true
  } else if (crisis.valveFreeflow) {
    crisis.valveFreeflowTimerSec = Math.max(0, crisis.valveFreeflowTimerSec - dt)
    if (crisis.valveFreeflowTimerSec === 0) {
      crisis.valveFreeflow = false
      appendLog(state, '二级头冻霜逐渐融化，自由出气势头缓解。')
      majorChange = true
    }
  }

  // Vitals update
  const siltResist = (hasFins ? 0.55 : 1) * (hasWeight ? 0.82 : 1)
  let airBurnPerSec = 0
  let staminaDrainPerSec = 0
  let siltDeltaPerSec = 0

  if (!state.isMoving) {
    airBurnPerSec = 2.0 * (hasComputer ? 0.88 : 1)
    staminaDrainPerSec = -2.8
    siltDeltaPerSec = 6.2 + (hasWeight ? 1.8 : 0)
    state.siltKickIntensity = Math.max(0.02, state.siltKickIntensity - dt * 0.45)
  } else {
    const speedRatio = clamp(speedMag / 2.85, 0.35, 1.3)
    const squeezeDrag = 1 + col.squeezeFactor * 0.25
    const returnBonus = state.direction === 'return' && state.markerBonus ? 0.86 : 1
    airBurnPerSec =
      2.65 *
      (0.85 + speedRatio * 0.65) *
      squeezeDrag *
      (1 + overweightRatio * 0.45) *
      (hasComputer ? 0.88 : 1) *
      returnBonus
    staminaDrainPerSec =
      (0.75 + speedRatio * 1.1) *
      (1 + overweightRatio * 0.3) *
      (hasNitrox ? 0.78 : 1)
    siltDeltaPerSec = -1.65 * speedRatio * col.siltVolatility * siltResist
    state.siltKickIntensity = Math.min(1, state.siltKickIntensity + dt * 0.32 * speedRatio)

    if (col.collidedWall || col.collidedCeiling) {
      const helmetDiscount = col.collidedCeiling && hasHelmet ? 0.45 : 1.0
      airBurnPerSec += 2.2 * helmetDiscount
      siltDeltaPerSec -= 3.2 * col.siltVolatility * siltResist
      if (col.collidedCeiling) {
        crisis.cameraShake = Math.max(crisis.cameraShake, hasHelmet ? 0.22 : 0.38)
      }
      if (state.wallScrapeCooldownSec <= 0) {
        state.wallScrapeCooldownSec = WALL_SCRAPE_HAPTIC_COOLDOWN_SEC
        onHaptic?.('light')
      }
    }

    if (col.floorClearance < FLOOR_SILT_CLEARANCE_M) {
      const closeness = clamp(
        (FLOOR_SILT_CLEARANCE_M - col.floorClearance) / FLOOR_SILT_CLEARANCE_M,
        0.2,
        1,
      )
      siltDeltaPerSec -= 9.5 * closeness * col.siltVolatility * siltResist
      state.siltKickIntensity = Math.min(1, state.siltKickIntensity + dt * 0.85)
    }
  }

  if (crisis.tangled) {
    airBurnPerSec += 4.2
  }
  if (crisis.valveFreeflow) {
    airBurnPerSec += 6.5
    crisis.cameraShake = Math.max(crisis.cameraShake, 0.22)
  }

  // Halocline & sulfide density layers
  const haloclineTarget =
    map.haloclineY !== null
      ? clamp(1 - Math.abs(state.pos.y - map.haloclineY) / 0.9, 0, 1)
      : 0
  const sulfideTarget =
    map.sulfideY !== null && state.pos.y <= map.sulfideY + 0.7
      ? clamp((map.sulfideY + 0.7 - state.pos.y) / 1.4, 0, 1)
      : 0
  const layerBlend = 1 - Math.exp(-3.5 * dt)
  crisis.haloclineLevel += (haloclineTarget - crisis.haloclineLevel) * layerBlend
  crisis.sulfideLevel += (sulfideTarget - crisis.sulfideLevel) * layerBlend

  if (crisis.sulfideLevel > 0.1) {
    siltDeltaPerSec -= 2.5 * crisis.sulfideLevel
  }
  if (state.lightSource === 'none') {
    siltDeltaPerSec -= 5.0
  } else if (state.lightSource === 'glowstick') {
    siltDeltaPerSec -= 1.2
  }

  const depthFactor = Math.min(1.6, col.depthM / 30)
  const coldDrainPerSec =
    (0.75 + depthFactor * 0.55) *
    map.coldRateMult *
    (hasDrysuit ? 0.42 : 1) *
    (state.isMoving ? 1 : 1.08)

  state.airBar = Math.max(0, state.airBar - airBurnPerSec * dt)
  state.warmth = clamp(state.warmth - coldDrainPerSec * dt, 0, 100)
  state.stamina = clamp(state.stamina - staminaDrainPerSec * dt, 0, 100)
  state.visibility = clamp(state.visibility + siltDeltaPerSec * dt, 0, 100)

  // Smooth sensory indicators
  const siltTarget = 1 - state.visibility / 100
  crisis.siltIntensity += (siltTarget - crisis.siltIntensity) * (1 - Math.exp(-2.8 * dt))
  const frostTarget = state.warmth < 68 ? clamp((68 - state.warmth) / 68, 0, 1) : 0
  crisis.frostLevel += (frostTarget - crisis.frostLevel) * (1 - Math.exp(-2.4 * dt))
  crisis.squeezePressure += (col.squeezeFactor - crisis.squeezePressure) * (1 - Math.exp(-3.2 * dt))
  if (crisis.frostLevel > 0.25) {
    crisis.cameraShake = Math.max(crisis.cameraShake, crisis.frostLevel * 0.18)
  }

  const airPct = state.airBar / state.maxAirBar
  const panicTarget = clamp(
    (airPct < 0.35 ? (0.35 - airPct) / 0.35 : 0) * 0.65 +
      (crisis.lightFault === 'blackout' ? 0.35 : 0) +
      (crisis.tangled ? 0.4 : 0) +
      (crisis.valveFreeflow ? 0.35 : 0) +
      (state.visibility < 28 ? 0.25 : 0),
    0,
    1,
  )
  crisis.panicLevel += (panicTarget - crisis.panicLevel) * (1 - Math.exp(-3.0 * dt))

  // Side supply cache pickup
  if (
    map.sideCachePos &&
    !state.collectedSideCache &&
    Math.hypot(
      state.pos.x - map.sideCachePos.x,
      state.pos.y - map.sideCachePos.y,
      state.pos.z - map.sideCachePos.z,
    ) < SIDE_CACHE_RADIUS_M
  ) {
    state.collectedSideCache = true
    state.stamina = Math.min(100, state.stamina + 25)
    state.inventory.gel += 1
    appendLog(state, '在支洞尽头找到密封补给箱：体力 +25%，能量胶 +1！')
    onHaptic?.('medium')
    majorChange = true
  }

  // Far exit skylight portal -> immediate victory
  const distToExit = Math.hypot(
    state.pos.x - map.exitPortalPos.x,
    state.pos.y - map.exitPortalPos.y,
    state.pos.z - map.exitPortalPos.z,
  )
  if (
    distToExit < EXIT_PORTAL_TRIGGER_RADIUS_M ||
    (map.id === 'clarksville' &&
      state.zoneId === 'cathedral' &&
      state.pos.z <= EXIT_PORTAL_Z_THRESHOLD)
  ) {
    state.reachedCathedral = true
    state.phase = 'summary'
    state.outcome = 'master'
    appendLog(state, '穿过终点天窗出口，成功冲出另一端水面通关！')
    onHaptic?.('medium')
    return true
  }

  // Safe return to cave entrance
  const distToStart = Math.hypot(
    state.pos.x - map.startPos.x,
    state.pos.y - map.startPos.y,
    state.pos.z - map.startPos.z,
  )
  if (state.maxProgressPct >= 16 && distToStart < START_RETURN_RADIUS_M) {
    state.phase = 'summary'
    state.direction = 'return'
    state.outcome = computeSafeReturnOutcome(state)
    appendLog(state, `安全返回${map.name}入口水面！完成稳健撤离。`)
    onHaptic?.('medium')
    return true
  }

  if (checkSafetyAborts(state, hasReel)) {
    return true
  }
  if (state.stamina <= 0 && state.isMoving) {
    state.vel.x = 0
    state.vel.y = 0
    state.vel.z = 0
    state.isMoving = false
    state.hovering = true
    state.stamina = 12
    appendLog(state, '体力告急！松开摇杆悬停稳流喘息。')
    majorChange = true
  }

  // Non-blocking Rule of Thirds warning (no popup!)
  if (!state.thirdsAlerted && state.direction === 'outbound' && airPct <= 0.667 && state.progressPct > 12) {
    state.thirdsAlerted = true
    appendLog(state, '【三分法则】氧气低于 2/3 红线，请评估余气与出口距离！')
    onHaptic?.('light')
    majorChange = true
  }

  // Map-specific periodic ambient narrative logs
  if (state.elapsedSec - state.lastLogTickSec >= 7.0 && map.ambientLogs.length > 0) {
    state.lastLogTickSec = state.elapsedSec
    const pick = map.ambientLogs[Math.floor(state.elapsedSec / 7.0) % map.ambientLogs.length]
    appendLog(state, pick)
    majorChange = true
  }

  // Compute live non-blocking crisisHint
  const currentMag = Math.hypot(col.currentVec.x, col.currentVec.z)
  if (crisis.tangled) {
    crisis.crisisHint = '被旧绳缠住 · 挥刀割断或左右快摆挣脱'
  } else if (crisis.valveFreeflow) {
    crisis.crisisHint = '主阀自由出气 · 立即切换备用二级头'
  } else if (crisis.lightFault === 'blackout') {
    crisis.crisisHint = '主灯熄灭 · 切副灯 / 荧光棒 / 拍灯头'
  } else if (crisis.lightFault === 'flickering') {
    crisis.crisisHint = '主灯闪烁告警 · 做好备用照明准备'
  } else if (state.nearFalseExit) {
    crisis.crisisHint = '头顶光斑是封闭假出口（Pothole）· 不可上浮，继续沿主道前行'
  } else if (col.inDeadEnd) {
    crisis.crisisHint = '前方塌方死胡同 · 请沿原路退回岔口'
  } else if (currentMag > 0.35) {
    crisis.crisisHint = '迎面涌泉顶流 · 贴壁控气或绕行支道'
  } else if (airPct <= 0.667 && state.direction === 'outbound' && state.progressPct > 12) {
    crisis.crisisHint = '三分法则告警 · 余气低于 2/3，注意预留撤离余量'
  } else if (crisis.sulfideLevel > 0.35) {
    crisis.crisisHint = '穿越硫化氢雾带 · 控速贴绳防迷向'
  } else if (crisis.haloclineLevel > 0.35) {
    crisis.crisisHint = '穿越盐跃层 · 视线重影折射中'
  } else if (crisis.siltIntensity > 0.58) {
    crisis.crisisHint = '重度扬泥盲区 · 松开摇杆悬停等淤泥沉降'
  } else if (crisis.frostLevel > 0.45) {
    crisis.crisisHint = '失温发抖 · 速度下降，速吸能量胶回温'
  } else {
    crisis.crisisHint = ''
  }

  if (crisis.crisisHint !== prevHint) {
    majorChange = true
  }

  return majorChange
}

export function performDiveAction(
  state: DiveState,
  action: DiveQuickAction,
  onHaptic?: (kind: 'light' | 'medium') => void,
): boolean {
  if (state.phase !== 'diving') return false
  const crisis = state.crisis
  if (action === 'switch_backup_light') {
    if ((state.inventory.light_backup || 0) <= 0) return false
    state.lightSource = 'backup'
    crisis.lightFault = 'ok'
    crisis.lightFaultTimerSec = 0
    state.visibility = Math.min(100, state.visibility + 18)
    triggerEquipAnim(state, 'light_backup')
    appendLog(state, '已切换强光备用副灯，冷白光柱重新锁死前路。')
    onHaptic?.('medium')
    return true
  }
  if (action === 'snap_glowstick') {
    const ok = applyConsumableItem(state, 'glowstick')
    if (ok) {
      crisis.lightFault = 'ok'
      crisis.lightFaultTimerSec = 0
      onHaptic?.('medium')
    }
    return ok
  }
  if (action === 'tap_main_light') {
    if (crisis.lightFault === 'ok') return false
    crisis.manualTapFlashSec = 1.6
    crisis.cameraShake = Math.max(crisis.cameraShake, 0.25)
    triggerEquipAnim(state, 'light_main', 750)
    appendLog(state, '轻拍灯头触发短暂微光闪烁！抓紧确认引导绳方向。')
    onHaptic?.('light')
    return true
  }
  if (action === 'cut_tangle') {
    if ((state.inventory.knife || 0) <= 0) return false
    state.cutGhostLine = true
    crisis.tangled = false
    crisis.tangleAnchorPos = null
    crisis.tangleEscapeProgress = 0
    state.lastTangleSign = 0
    triggerEquipAnim(state, 'knife')
    appendLog(state, '钛合金割线刀寒光一闪，废弃旧绳齐断！')
    onHaptic?.('medium')
    return true
  }
  if (action === 'use_backup_reg') {
    if ((state.inventory.reg_backup || 0) <= 0) return false
    crisis.valveFreeflow = false
    crisis.valveFreeflowTimerSec = 0
    triggerEquipAnim(state, 'reg_backup')
    appendLog(state, '切换备用二级头成功，漏气声戛然而止！')
    onHaptic?.('medium')
    return true
  }
  if (action === 'sip_valve') {
    if (!crisis.valveFreeflow) return false
    crisis.valveFreeflow = false
    crisis.valveFreeflowTimerSec = 0
    state.airBar = Math.max(0, state.airBar - 10)
    state.stamina = Math.max(0, state.stamina - 8)
    triggerEquipAnim(state, 'reg_backup', 850)
    appendLog(state, '咬稳二级头缓气控阀，漏气势头终于压住。')
    onHaptic?.('medium')
    return true
  }
  if (action === 'use_pony_tank') {
    const ok = applyConsumableItem(state, 'tank_pony')
    if (ok) onHaptic?.('medium')
    return ok
  }
  if (action === 'use_gel') {
    const ok = applyConsumableItem(state, 'gel')
    if (ok) onHaptic?.('medium')
    return ok
  }
  if (action === 'place_arrow') {
    const ok = applyConsumableItem(state, 'arrows')
    if (ok) onHaptic?.('light')
    return ok
  }
  return false
}

export function applyEventChoice(state: DiveState, choice: DiveEventChoice) {
  if (choice.consumeGear && (state.inventory[choice.consumeGear] || 0) > 0) {
    state.inventory[choice.consumeGear] -= 1
  }
  if (choice.airDelta) {
    state.airBar = clamp(state.airBar + choice.airDelta, 0, state.maxAirBar)
  }
  if (choice.warmthDelta) {
    state.warmth = clamp(state.warmth + choice.warmthDelta, 0, 100)
  }
  if (choice.visibilityDelta) {
    state.visibility = clamp(state.visibility + choice.visibilityDelta, 0, 100)
  }
  if (choice.staminaDelta) {
    state.stamina = clamp(state.stamina + choice.staminaDelta, 0, 100)
  }
  if (choice.progressDelta) {
    state.progressPct = clamp(state.progressPct + choice.progressDelta, 0, 100)
  }
  if (choice.forceReturn && state.direction === 'outbound') {
    state.direction = 'return'
  }
  if (choice.switchLight) {
    state.lightSource = choice.switchLight
    if (choice.switchLight === 'glowstick') {
      state.glowstickTimerSec = 26
    }
  }
  if (choice.setMarkerBonus) {
    state.markerBonus = true
    placeArrowAtCurrentPos(state)
  }
  if (choice.id === 'cut_line' || choice.requiresGear === 'knife') {
    state.cutGhostLine = true
    triggerEquipAnim(state, 'knife')
  } else if (choice.consumeGear === 'arrows' || choice.setMarkerBonus) {
    triggerEquipAnim(state, 'arrows')
  } else if (choice.switchLight === 'backup') {
    triggerEquipAnim(state, 'light_backup')
  } else if (choice.switchLight === 'glowstick') {
    triggerEquipAnim(state, 'glowstick')
  } else if (choice.requiresGear) {
    triggerEquipAnim(state, choice.requiresGear)
  } else if (choice.consumeGear) {
    triggerEquipAnim(state, choice.consumeGear)
  }
  state.lastResultMsg = choice.outcomeLog
  appendLog(state, choice.outcomeLog)
  state.activeEvent = null
  state.eventCooldownSec = 9.5
}

export function applyConsumableItem(state: DiveState, id: GearId): boolean {
  if ((state.inventory[id] || 0) <= 0) return false
  if (id === 'tank_pony') {
    state.inventory.tank_pony -= 1
    state.airBar = Math.min(state.maxAirBar, state.airBar + 110)
    triggerEquipAnim(state, 'tank_pony')
    appendLog(state, '切换侧挂备用瓶，已成功补入 +110 bar 呼吸气量！')
    return true
  }
  if (id === 'gel') {
    state.inventory.gel -= 1
    state.stamina = Math.min(100, state.stamina + 28)
    state.warmth = Math.min(100, state.warmth + 26)
    triggerEquipAnim(state, 'gel')
    appendLog(state, '补充高能能量胶，体力与体温稳步回升。')
    return true
  }
  if (id === 'glowstick') {
    state.inventory.glowstick -= 1
    state.lightSource = 'glowstick'
    state.glowstickTimerSec = 30
    state.crisis.lightFault = 'ok'
    state.crisis.lightFaultTimerSec = 0
    state.visibility = Math.min(100, state.visibility + 14)
    triggerEquipAnim(state, 'glowstick')
    appendLog(state, '掰亮水下荧光棒，翠绿微光稳住周围视野。')
    return true
  }
  if (id === 'arrows') {
    state.inventory.arrows -= 1
    state.markerBonus = true
    state.visibility = Math.min(100, state.visibility + 8)
    placeArrowAtCurrentPos(state)
    triggerEquipAnim(state, 'arrows')
    appendLog(state, '已在岩绳扣上夜光出口箭标，回程航向更清晰。')
    return true
  }
  if (id === 'light_backup') {
    state.lightSource = 'backup'
    state.crisis.lightFault = 'ok'
    state.crisis.lightFaultTimerSec = 0
    state.visibility = Math.min(100, state.visibility + 16)
    triggerEquipAnim(state, 'light_backup')
    appendLog(state, '已启用强光备用副灯，冷白光柱重新锁死前路。')
    return true
  }
  return false
}
