import {
  EXIT_PORTAL_POS,
  GHOST_LINE_POS,
  resolveCaveCollision,
  sampleExploredKeys,
  type Vec3,
} from './cave-map'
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
const REVERSE_SPEED_FACTOR = 0.75
const SIDE_CACHE_POS: Vec3 = { x: 10.4, y: 0.1, z: -63.4 }
const SIDE_CACHE_RADIUS_M = 3.2
const GHOST_LINE_TRIGGER_RADIUS_M = 4.2
const WALL_SCRAPE_HAPTIC_COOLDOWN_SEC = 0.65
const FLOOR_SILT_CLEARANCE_M = 0.65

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

export function createDiveSession(loadout: GearLoadout): DiveState {
  const metrics = calcLoadoutMetrics(loadout)
  const initialAir = Math.max(200, metrics.totalAirBar)
  const startLog = '已固定主引导绳，背对湖厅微弱天光缓缓下潜。'
  const startPos: Vec3 = { x: 0, y: 0, z: 0 }
  return {
    phase: 'diving',
    paused: false,
    direction: 'outbound',
    progressPct: 0,
    maxProgressPct: 0,
    maxDepthM: getDepthByProgress(0),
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
    zoneId: 'lake_sump',
    zoneName: '入口湖厅',
    depthM: 1.8,
    exploredKeys: sampleExploredKeys(startPos, EXPLORE_RADIUS_M),
    placedArrows: [],
    cutGhostLine: false,
    collectedSideCache: false,
    activeEquipAnim: null,
    wallScrapeCooldownSec: 0,
    inDeadEnd: false,
    nearJunctionId: null,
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
      state.lightSource = state.inventory.light_backup > 0 ? 'backup' : 'none'
      appendLog(state, '水下荧光棒逐渐暗淡，注意依靠黄绳保持方向。')
    }
  }
}

function placeArrowAtCurrentPos(state: DiveState) {
  const cosP = Math.cos(state.pitch)
  const forwardX = -Math.sin(state.yaw) * cosP
  const forwardZ = -Math.cos(state.yaw) * cosP
  const forwardY = Math.sin(state.pitch)
  const candidate: Vec3 = {
    x: state.pos.x + forwardX * 0.85,
    y: state.pos.y + forwardY * 0.45 - 0.12,
    z: state.pos.z + forwardZ * 0.85,
  }
  const safe = resolveCaveCollision(state.pos, candidate).pos
  // Forward vector in XZ is (-sin(yaw), -cos(yaw)); pointing back to (0,0) gives (-pos.x, -pos.z).
  const yawToEntrance = Math.atan2(state.pos.x, state.pos.z)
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
    state.phase = 'summary'
    state.outcome = 'abort_cold'
    appendLog(state, '体温跌破 7.2℃ 警戒阈值，系统已触发演练中止。')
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

function triggerEventById(
  state: DiveState,
  eventId: string,
  onHaptic?: (kind: 'light' | 'medium') => void,
): boolean {
  const evt = DIVE_EVENTS.find((e) => e.id === eventId)
  if (!evt) return false
  state.activeEvent = evt
  state.triggeredEventIds.push(evt.id)
  state.eventCooldownSec = 10.5
  state.vel.x = 0
  state.vel.y = 0
  state.vel.z = 0
  state.isMoving = false
  state.hovering = true
  onHaptic?.('medium')
  return true
}

/**
 * 60fps 3D free-swim simulation step.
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
  if (state.phase !== 'diving' || state.paused || state.activeEvent || dtSec <= 0) {
    return false
  }
  const dt = Math.min(dtSec, 0.2)
  state.elapsedSec += dt
  state.eventCooldownSec = Math.max(0, state.eventCooldownSec - dt)
  state.wallScrapeCooldownSec = Math.max(0, state.wallScrapeCooldownSec - dt)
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

  const maxSpeed =
    2.85 *
    (1 - Math.min(0.22, overweightRatio * 0.16)) *
    (state.zoneId === 'squeeze' ? 0.78 : 1.0)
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

  if (!hasInput && Math.hypot(state.vel.x, state.vel.y, state.vel.z) < 0.025) {
    state.vel.x = 0
    state.vel.y = 0
    state.vel.z = 0
  }

  const prevInDeadEnd = state.inDeadEnd
  const prevPos = state.pos
  const nextPos: Vec3 = {
    x: prevPos.x + state.vel.x * dt,
    y: prevPos.y + state.vel.y * dt,
    z: prevPos.z + state.vel.z * dt,
  }
  const col = resolveCaveCollision(prevPos, nextPos)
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
  state.totalDistanceM += stepDist
  state.maxProgressPct = Math.max(state.maxProgressPct, col.progressPct)
  state.maxDepthM = Math.max(state.maxDepthM, col.depthM)

  if (col.collidedWall || col.collidedCeiling) {
    state.vel.x *= 0.72
    state.vel.y *= 0.72
    state.vel.z *= 0.72
  }

  const speedMag = Math.hypot(state.vel.x, state.vel.y, state.vel.z)
  state.isMoving = speedMag > 0.12
  state.hovering = !state.isMoving

  let majorChange = false
  if (col.inDeadEnd && !prevInDeadEnd) {
    appendLog(state, '前方岩层塌方堵死，这是死胡同盲洞！请沿来路撤回岔口。')
    majorChange = true
  }

  const newlyExplored = sampleExploredKeys(state.pos, EXPLORE_RADIUS_M)
  for (const key of newlyExplored) {
    if (!state.exploredKeys.includes(key)) {
      state.exploredKeys.push(key)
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
    siltDeltaPerSec = 5.8 + (hasWeight ? 1.8 : 0)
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
      if (state.wallScrapeCooldownSec <= 0) {
        state.wallScrapeCooldownSec = WALL_SCRAPE_HAPTIC_COOLDOWN_SEC
        onHaptic?.('light')
      }
    }

    if (col.floorClearance < FLOOR_SILT_CLEARANCE_M) {
      const closeness = clamp((FLOOR_SILT_CLEARANCE_M - col.floorClearance) / FLOOR_SILT_CLEARANCE_M, 0.2, 1)
      siltDeltaPerSec -= 9.5 * closeness * col.siltVolatility * siltResist
      state.siltKickIntensity = Math.min(1, state.siltKickIntensity + dt * 0.85)
    }
  }

  if (state.lightSource === 'none') {
    siltDeltaPerSec -= 5.0
  } else if (state.lightSource === 'glowstick') {
    siltDeltaPerSec -= 1.2
  }

  const coldDrainPerSec =
    (0.75 + (col.depthM / 28.5) * 0.65) * (hasDrysuit ? 0.42 : 1) * (state.isMoving ? 1 : 1.08)

  state.airBar = Math.max(0, state.airBar - airBurnPerSec * dt)
  state.warmth = clamp(state.warmth - coldDrainPerSec * dt, 0, 100)
  state.stamina = clamp(state.stamina - staminaDrainPerSec * dt, 0, 100)
  state.visibility = clamp(state.visibility + siltDeltaPerSec * dt, 0, 100)

  // Side supply cache at end of old_line_shaft
  if (
    !state.collectedSideCache &&
    Math.hypot(state.pos.x - SIDE_CACHE_POS.x, state.pos.z - SIDE_CACHE_POS.z) < SIDE_CACHE_RADIUS_M
  ) {
    state.collectedSideCache = true
    state.stamina = Math.min(100, state.stamina + 25)
    state.inventory.gel += 1
    appendLog(state, '在沉井支洞尽头找到密封补给箱：体力 +25%，能量胶 +1！')
    onHaptic?.('medium')
    majorChange = true
  }

  // Far cathedral skylight exit portal -> immediate victory
  const distToExit = Math.hypot(
    state.pos.x - EXIT_PORTAL_POS.x,
    state.pos.y - EXIT_PORTAL_POS.y,
    state.pos.z - EXIT_PORTAL_POS.z,
  )
  if (
    distToExit < EXIT_PORTAL_TRIGGER_RADIUS_M ||
    (state.zoneId === 'cathedral' && state.pos.z <= EXIT_PORTAL_Z_THRESHOLD)
  ) {
    state.reachedCathedral = true
    state.phase = 'summary'
    state.outcome = 'master'
    appendLog(state, '穿过深水钟乳天窗出口，成功冲出另一端水面通关！')
    onHaptic?.('medium')
    return true
  }

  // Safe return to lake_sump entrance
  if (state.maxProgressPct >= 16 && state.pos.z > -3.5) {
    state.phase = 'summary'
    state.direction = 'return'
    state.outcome = computeSafeReturnOutcome(state)
    appendLog(state, '冲出湖厅水面！你已完成克拉克斯洞安全往返潜探。')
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
    appendLog(state, '体力告急！请松开前进键悬停稳流喘息。')
    majorChange = true
  }

  // Periodic ambient narrative logs
  if (state.elapsedSec - state.lastLogTickSec >= 6.5) {
    state.lastLogTickSec = state.elapsedSec
    const seg = getSegmentByProgress(state.progressPct)
    const pool = state.direction === 'outbound' ? seg.outboundLogs : seg.returnLogs
    const pick = pool[Math.floor(state.elapsedSec / 6.5) % pool.length]
    appendLog(state, pick)
    majorChange = true
  }

  // Rule of Thirds alert (outbound, past lake entrance)
  const airPct = state.airBar / state.maxAirBar
  if (
    !state.thirdsAlerted &&
    state.direction === 'outbound' &&
    airPct <= 0.667 &&
    state.pos.z < -8
  ) {
    state.thirdsAlerted = true
    appendLog(state, '【三分法则】氧气已达 2/3 红线，建议立即折返！')
    if (triggerEventById(state, 'thirds_alarm', onHaptic)) {
      return true
    }
  }

  // Zone & proximity triggered cave events
  if (state.eventCooldownSec <= 0 && state.isMoving) {
    const triggered = state.triggeredEventIds
    const nearGhostLine =
      !state.cutGhostLine &&
      (state.zoneId === 'old_line_shaft' ||
        Math.hypot(state.pos.x - GHOST_LINE_POS.x, state.pos.z - GHOST_LINE_POS.z) <
          GHOST_LINE_TRIGGER_RADIUS_M)

    let targetEventId: string | null = null
    if (nearGhostLine && !triggered.includes('ghost_line_tangle')) {
      targetEventId = 'ghost_line_tangle'
    } else if (state.zoneId === 'squeeze' && !triggered.includes('squeeze_snag')) {
      targetEventId = 'squeeze_snag'
    } else if (
      state.zoneId === 'pauley_silt' &&
      (state.visibility < 72 || state.elapsedSec > 20) &&
      !triggered.includes('silt_out')
    ) {
      targetEventId = 'silt_out'
    } else if (state.nearJunctionId !== null && !triggered.includes('line_junction')) {
      targetEventId = 'line_junction'
    } else if (
      state.lightSource === 'main' &&
      state.progressPct >= 20 &&
      state.progressPct <= 92 &&
      state.elapsedSec > 16 &&
      !triggered.includes('main_light_flicker')
    ) {
      targetEventId = 'main_light_flicker'
    } else if (
      state.warmth < 72 &&
      state.progressPct >= 30 &&
      state.progressPct <= 96 &&
      !triggered.includes('cold_cramp')
    ) {
      targetEventId = 'cold_cramp'
    } else if (
      state.progressPct >= 40 &&
      state.progressPct <= 95 &&
      state.elapsedSec > 24 &&
      !triggered.includes('freeflow_valve')
    ) {
      targetEventId = 'freeflow_valve'
    }

    if (targetEventId && triggerEventById(state, targetEventId, onHaptic)) {
      return true
    }
  }

  return majorChange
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
    state.warmth = Math.min(100, state.warmth + 10)
    triggerEquipAnim(state, 'gel')
    appendLog(state, '补充高能能量胶，体力与体温稳步回升。')
    return true
  }
  if (id === 'glowstick') {
    state.inventory.glowstick -= 1
    state.lightSource = 'glowstick'
    state.glowstickTimerSec = 30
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
    state.visibility = Math.min(100, state.visibility + 16)
    triggerEquipAnim(state, 'light_backup')
    appendLog(state, '已启用强光备用副灯，冷白光柱重新锁死前路。')
    return true
  }
  return false
}
