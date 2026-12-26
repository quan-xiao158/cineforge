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

export function createDiveSession(loadout: GearLoadout): DiveState {
  const metrics = calcLoadoutMetrics(loadout)
  const initialAir = Math.max(200, metrics.totalAirBar)
  const startLog = '已固定主引导绳，背对湖厅微弱天光缓缓下潜。'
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

  if (state.glowstickTimerSec > 0) {
    state.glowstickTimerSec = Math.max(0, state.glowstickTimerSec - dt)
    if (state.glowstickTimerSec === 0 && state.lightSource === 'glowstick') {
      state.lightSource = state.inventory.light_backup > 0 ? 'backup' : 'none'
      appendLog(state, '水下荧光棒逐渐暗淡，注意依靠黄绳保持方向。')
    }
  }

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
    state.outcome = state.reachedCathedral
      ? 'master'
      : state.maxProgressPct >= 50
        ? 'thirds_safe'
        : 'scout_safe'
    appendLog(state, '冲出湖厅水面！你已完成克拉克斯洞安全往返潜探。')
    return true
  }

  // Safety abort conditions (educational, non-graphic)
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
    appendLog(state, '切换侧挂备用瓶，已成功补入 +110 bar 呼吸气量！')
    return true
  }
  if (id === 'gel') {
    state.inventory.gel -= 1
    state.stamina = Math.min(100, state.stamina + 28)
    state.warmth = Math.min(100, state.warmth + 10)
    appendLog(state, '补充高能能量胶，体力与体温稳步回升。')
    return true
  }
  if (id === 'glowstick') {
    state.inventory.glowstick -= 1
    state.lightSource = 'glowstick'
    state.glowstickTimerSec = 30
    state.visibility = Math.min(100, state.visibility + 14)
    appendLog(state, '掰亮水下荧光棒，翠绿微光稳住周围视野。')
    return true
  }
  if (id === 'arrows') {
    state.inventory.arrows -= 1
    state.markerBonus = true
    state.visibility = Math.min(100, state.visibility + 8)
    appendLog(state, '已在岩绳扣上夜光出口箭标，回程航向更清晰。')
    return true
  }
  if (id === 'light_backup') {
    state.lightSource = 'backup'
    state.visibility = Math.min(100, state.visibility + 16)
    appendLog(state, '已启用强光备用副灯，冷白光柱重新锁死前路。')
    return true
  }
  return false
}
