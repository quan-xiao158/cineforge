import {
  BASE_NET_MAX_LEN,
  FISH_POOL_SIZE,
  GRINDER_POS,
  LEFT_STAKE_POS,
  PAD_BLUEPRINTS,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  SKEWER_PRICE,
  SOUP_PRICE,
  STEAK_PRICE,
  UPGRADED_NET_MAX_LEN,
  Z1_DESK_POS,
  Z2_CAULDRON_POS,
  Z2_DESK_POS,
  Z2_INPUT_PAD_POS,
  Z2_OUTPUT_PAD_POS,
  Z3_BBQ_POS,
  Z3_DESK_POS,
  Z3_INPUT_PAD_POS,
  Z3_OUTPUT_PAD_POS,
  Z2_COOK_SEC,
  Z3_COOK_SEC,
  getRiverCenterX,
} from '@/game/constants'
import type {
  AIWorkerState,
  CustomerEntity,
  FishEntity,
  GameHudSnapshot,
  GameWorld,
  NetLineState,
  PadId,
  UpgradePadState,
} from '@/game/types'
import { isFullAutomationReached, type TycoonSave, type TycoonUnlocks } from '@/lib/storage'

export function createEmptyNet(upgraded: boolean): NetLineState {
  return {
    active: false,
    reeling: false,
    recoiling: false,
    recoilProgress: 0,
    points: [],
    length: 0,
    maxLength: upgraded ? UPGRADED_NET_MAX_LEN : BASE_NET_MAX_LEN,
    tensionRatio: 0,
    caughtFishIds: [],
    autoReelTargetProgress: 0,
    upgradedVisual: upgraded,
  }
}

export function spawnFish(id: number, riverT?: number): FishEntity {
  const t = riverT ?? Math.random() * 0.85
  const y = RIVER_Y_MIN + 20 + t * (RIVER_Y_MAX - RIVER_Y_MIN - 55)
  const laneOffset = (Math.random() - 0.5) * 145
  const x = getRiverCenterX(y) + laneOffset
  return {
    id,
    x,
    y,
    riverT: t,
    laneOffset,
    speed: 0.08 + Math.random() * 0.055,
    phase: Math.random() * Math.PI * 2,
    size: 0.88 + Math.random() * 0.28,
    caughtBy: 'none',
  }
}

function getPadUnlockedFromSave(id: PadId, u: TycoonUnlocks): boolean {
  switch (id) {
    case 'net_upgrade': return u.netUpgraded
    case 'hire_worker_1': return u.worker1
    case 'hire_worker_2': return u.worker2
    case 'z1_belt': return u.z1Belt
    case 'zone2_gate': return u.zone2Gate
    case 'z2_feed_belt': return u.z2FeedBelt
    case 'z2_serve_belt': return u.z2ServeBelt
    case 'zone3_gate': return u.zone3Gate
    case 'z3_feed_belt': return u.z3FeedBelt
    case 'z3_serve_belt': return u.z3ServeBelt
  }
}

export function setPadUnlockedOnUnlocks(id: PadId, u: TycoonUnlocks): void {
  switch (id) {
    case 'net_upgrade': u.netUpgraded = true; break
    case 'hire_worker_1': u.worker1 = true; break
    case 'hire_worker_2': u.worker2 = true; break
    case 'z1_belt': u.z1Belt = true; break
    case 'zone2_gate': u.zone2Gate = true; break
    case 'z2_feed_belt': u.z2FeedBelt = true; break
    case 'z2_serve_belt': u.z2ServeBelt = true; break
    case 'zone3_gate': u.zone3Gate = true; break
    case 'z3_feed_belt': u.z3FeedBelt = true; break
    case 'z3_serve_belt': u.z3ServeBelt = true; break
  }
}

function createCustomerQueue(
  zone: 1 | 2 | 3,
  deskX: number,
  deskY: number,
  nowMs: number,
  startId: number,
): CustomerEntity[] {
  const foodKind = zone === 1 ? 'steak' : zone === 2 ? 'soup' : 'skewer'
  const angryAfterMs = zone === 1 ? 12000 : zone === 2 ? 14000 : 15000
  const list: CustomerEntity[] = []
  for (let i = 0; i < 4; i++) {
    const tx = deskX + 52 + i * 44
    const ty = deskY + (i % 2 === 0 ? -4 : 8)
    const wanted = zone === 1 ? 2 + (i % 3) : 1 + (i % 2)
    list.push({
      id: startId + i,
      zone,
      slotIndex: i,
      x: tx,
      y: ty,
      targetX: tx,
      targetY: ty,
      foodKind,
      wanted,
      received: 0,
      waitStartAt: nowMs - i * 1800,
      angryAfterMs,
      leaving: false,
      happyTimer: 0,
      respawnTimer: 0,
    })
  }
  return list
}

function createWorker(id: 'worker1' | 'worker2', active: boolean, upgraded: boolean): AIWorkerState {
  return {
    id,
    active,
    x: LEFT_STAKE_POS.x + (id === 'worker1' ? 54 : 18),
    y: LEFT_STAKE_POS.y + (id === 'worker1' ? 115 : 152),
    facing: -1,
    phase: 'to_left',
    phaseTimer: id === 'worker1' ? 0 : 2.8,
    sweepProgress: 0,
    net: createEmptyNet(upgraded),
  }
}

export function createGameWorld(save: TycoonSave, nowMs: number): GameWorld {
  const u: TycoonUnlocks = { ...save.unlocks }
  let nextId = 1

  const fishes: FishEntity[] = []
  for (let i = 0; i < FISH_POOL_SIZE; i++) {
    fishes.push(spawnFish(nextId++, (i + 0.3) / FISH_POOL_SIZE))
  }

  const pads: UpgradePadState[] = PAD_BLUEPRINTS.map((bp) => {
    const unlocked = getPadUnlockedFromSave(bp.id, u)
    return {
      id: bp.id,
      label: bp.label,
      zone: bp.zone,
      x: bp.x,
      y: bp.y,
      totalCost: bp.cost,
      remainingCost: unlocked ? 0 : bp.cost,
      unlocked,
      requires: bp.requires,
      steppedOn: false,
      drainTimer: 0,
      popInStartAt: 0,
    }
  })

  const customers: CustomerEntity[] = [
    ...createCustomerQueue(1, Z1_DESK_POS.x, Z1_DESK_POS.y, nowMs, nextId),
    ...createCustomerQueue(2, Z2_DESK_POS.x, Z2_DESK_POS.y, nowMs, nextId + 10),
    ...createCustomerQueue(3, Z3_DESK_POS.x, Z3_DESK_POS.y, nowMs, nextId + 20),
  ]
  nextId += 40

  return {
    cash: save.cash,
    unlocks: u,
    stats: { ...save.stats },
    sessionEarnedCash: 0,
    sessionFishCaught: 0,
    sessionSteaksServed: 0,
    sessionSoupsServed: 0,
    sessionSkewersServed: 0,
    automationCompleted: save.automationCompleted || isFullAutomationReached(u),
    celebrationBannerUntil: 0,
    hero: {
      x: 520,
      y: 385,
      vx: 0,
      vy: 0,
      facing: -1,
      inWater: false,
      hitFlashUntil: 0,
      carry: { steaks: 0, soups: 0, skewers: 0 },
      swayOffset: 0,
      swayVel: 0,
      net: createEmptyNet(u.netUpgraded),
      lastActionTime: nowMs,
    },
    workers: [
      createWorker('worker1', u.worker1, u.netUpgraded),
      createWorker('worker2', u.worker2, u.netUpgraded),
    ],
    fishes,
    fishRespawnTimer: 0,
    grinder: {
      x: GRINDER_POS.x,
      y: GRINDER_POS.y,
      queuedFish: 0,
      spinAngle: 0,
      fireCooldown: 0,
      outputSteaks: 0,
      overflowPulse: 0,
    },
    cauldron: {
      zone: 2,
      foodOut: 'soup',
      x: Z2_CAULDRON_POS.x,
      y: Z2_CAULDRON_POS.y,
      inputPos: Z2_INPUT_PAD_POS,
      outputPos: Z2_OUTPUT_PAD_POS,
      inputSteaks: 0,
      outputItems: 0,
      maxInput: 8,
      maxOutput: 8,
      cookDuration: Z2_COOK_SEC,
      cookProgress: 0,
      cooking: false,
    },
    bbqGrill: {
      zone: 3,
      foodOut: 'skewer',
      x: Z3_BBQ_POS.x,
      y: Z3_BBQ_POS.y,
      inputPos: Z3_INPUT_PAD_POS,
      outputPos: Z3_OUTPUT_PAD_POS,
      inputSteaks: 0,
      outputItems: 0,
      maxInput: 8,
      maxOutput: 8,
      cookDuration: Z3_COOK_SEC,
      cookProgress: 0,
      cooking: false,
    },
    desks: [
      {
        zone: 1,
        foodKind: 'steak',
        pricePerItem: STEAK_PRICE,
        x: Z1_DESK_POS.x,
        y: Z1_DESK_POS.y,
        cashPos: { x: Z1_DESK_POS.x - 36, y: Z1_DESK_POS.y },
        serveZonePos: { x: Z1_DESK_POS.x - 68, y: Z1_DESK_POS.y + 4 },
        cashOnTable: 0,
        serveCooldown: 0,
      },
      {
        zone: 2,
        foodKind: 'soup',
        pricePerItem: SOUP_PRICE,
        x: Z2_DESK_POS.x,
        y: Z2_DESK_POS.y,
        cashPos: { x: Z2_DESK_POS.x - 36, y: Z2_DESK_POS.y },
        serveZonePos: { x: Z2_DESK_POS.x - 68, y: Z2_DESK_POS.y + 4 },
        cashOnTable: 0,
        serveCooldown: 0,
      },
      {
        zone: 3,
        foodKind: 'skewer',
        pricePerItem: SKEWER_PRICE,
        x: Z3_DESK_POS.x,
        y: Z3_DESK_POS.y,
        cashPos: { x: Z3_DESK_POS.x - 36, y: Z3_DESK_POS.y },
        serveZonePos: { x: Z3_DESK_POS.x - 68, y: Z3_DESK_POS.y + 4 },
        cashOnTable: 0,
        serveCooldown: 0,
      },
    ],
    customers,
    pads,
    belts: [
      { id: 'z1_belt', scrollOffset: 0, transferTimer: 0 },
      { id: 'z2_feed_belt', scrollOffset: 0, transferTimer: 0 },
      { id: 'z2_serve_belt', scrollOffset: 0, transferTimer: 0 },
      { id: 'z3_feed_belt', scrollOffset: 0, transferTimer: 0 },
      { id: 'z3_serve_belt', scrollOffset: 0, transferTimer: 0 },
    ],
    beltSplitToggle: 0,
    zone2GateOpen: u.zone2Gate ? 1 : 0,
    zone3GateOpen: u.zone3Gate ? 1 : 0,
    leftCrankAngle: 0,
    rightCrankAngle: 0,
    waterfallPhase: 0,
    flyingItems: [],
    pillars: [],
    floatingTexts: [],
    particles: [],
    camera: {
      x: 585,
      y: 515,
      zoom: 0.74,
      focusMode: 'follow',
    },
    joystick: {
      active: false,
      originX: 0,
      originY: 0,
      currX: 0,
      currY: 0,
      dx: 0,
      dy: 0,
      magnitude: 0,
    },
    nextEntityId: nextId,
    dirtySave: false,
    baseSave: save,
  }
}

/**
 * 切后台/暂停恢复时平移所有基于墙钟的动画起点，保证暂停期间动画零跳变。
 */
export function shiftWorldTimestamps(world: GameWorld, deltaMs: number): void {
  if (deltaMs <= 0) return
  if (world.hero.hitFlashUntil > 0) world.hero.hitFlashUntil += deltaMs
  world.hero.lastActionTime += deltaMs
  if (world.celebrationBannerUntil > 0) world.celebrationBannerUntil += deltaMs
  for (const c of world.customers) {
    c.waitStartAt += deltaMs
  }
  for (const p of world.pads) {
    if (p.popInStartAt > 0) p.popInStartAt += deltaMs
  }
  for (const f of world.flyingItems) {
    f.startAt += deltaMs
  }
  for (const pil of world.pillars) {
    pil.startAt += deltaMs
  }
  for (const ft of world.floatingTexts) {
    ft.startAt += deltaMs
  }
}

export function extractSaveFromWorld(world: GameWorld): TycoonSave {
  return {
    ...world.baseSave,
    cash: world.cash,
    unlocks: { ...world.unlocks },
    stats: { ...world.stats },
    automationCompleted: world.automationCompleted,
  }
}

export function getHudSnapshot(world: GameWorld): GameHudSnapshot {
  let unlockedCount = 0
  for (const p of world.pads) {
    if (p.unlocked) unlockedCount += 1
  }
  return {
    cash: world.cash,
    steaks: world.hero.carry.steaks,
    soups: world.hero.carry.soups,
    skewers: world.hero.carry.skewers,
    zone2Unlocked: world.unlocks.zone2Gate,
    zone3Unlocked: world.unlocks.zone3Gate,
    automationCompleted: world.automationCompleted,
    focusMode: world.camera.focusMode,
    unlockedCount,
    totalPadCount: world.pads.length,
  }
}
