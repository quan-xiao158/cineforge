import {
  CAMERA_PRESETS,
  FISH_POOL_SIZE,
  FISH_RESPAWN_SEC,
  GRINDER_POS,
  HERO_LAND_SPEED,
  HERO_WATER_SPEED,
  LEFT_STAKE_POS,
  NET_WARN_RATIO,
  PAD_DRAIN_INTERVAL_SEC,
  PAD_RADIUS,
  RIGHT_STAKE_POS,
  RIVER_HALF_WIDTH,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  UPGRADED_NET_MAX_LEN,
  WORKER_CYCLE_SEC,
  WORKER_FISH_PER_NET,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE2_FENCE_Y,
  ZONE3_FENCE_Y,
  getRiverCenterX,
  getRiverLeftBankX,
  getRiverRightBankX,
} from '@/game/constants'
import {
  addFloatingText,
  addFlyingItem,
  dist,
  spawnParticles,
  stepConveyorBelts,
  stepCookingStation,
  stepCustomers,
  stepEffects,
  stepGrinder,
  stepHeroInteractions,
} from '@/game/sim-production'
import type { AIWorkerState, GameWorld, UpgradePadState } from '@/game/types'
import { setPadUnlockedOnUnlocks, spawnFish } from '@/game/world-init'
import { isFullAutomationReached } from '@/lib/storage'

function clampHeroPosition(world: GameWorld, nextX: number, nextY: number): { x: number; y: number } {
  let x = Math.max(85, Math.min(WORLD_WIDTH - 75, nextX))
  let y = Math.max(135, Math.min(WORLD_HEIGHT - 85, nextY))

  if (!world.unlocks.zone2Gate && y > ZONE2_FENCE_Y - 24) {
    y = ZONE2_FENCE_Y - 24
  } else if (world.unlocks.zone2Gate && !world.unlocks.zone3Gate && y > ZONE3_FENCE_Y - 24) {
    y = ZONE3_FENCE_Y - 24
  }

  const hero = world.hero
  const nearLeftStake = dist(x, y, LEFT_STAKE_POS.x, LEFT_STAKE_POS.y) < 68
  const nearRightStake = dist(x, y, RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y) < 48

  if (hero.inWater) {
    // 涉水拉网状态：严守河岸碰撞墙，仅允许在左/右木桩入口上下岸！
    const clampedY = Math.max(RIVER_Y_MIN + 22, Math.min(RIVER_Y_MAX - 24, y))
    const leftWall = getRiverLeftBankX(clampedY) + 18
    const rightWall = getRiverRightBankX(clampedY) - 10
    y = clampedY
    if (x < leftWall) x = leftWall
    if (x > rightWall && !nearLeftStake && !nearRightStake) {
      x = rightWall
    }
  } else {
    // 陆地行走状态：未在左桩下水口时不误踩进深水河道
    if (y >= RIVER_Y_MIN && y <= RIVER_Y_MAX) {
      const rightBank = getRiverRightBankX(y) + 8
      if (x < rightBank && !nearLeftStake) {
        x = rightBank
      }
    }
  }

  return { x, y }
}

function stepFishes(world: GameWorld, dt: number): void {
  let freeCount = 0
  for (const fish of world.fishes) {
    if (fish.caughtBy !== 'none') continue
    freeCount += 1
    fish.riverT += fish.speed * dt
    if (fish.riverT > 1) {
      fish.riverT = 0
      fish.laneOffset = (Math.random() - 0.5) * (RIVER_HALF_WIDTH * 1.25)
    }
    fish.phase += dt * 5.2
    const y = RIVER_Y_MIN + 20 + fish.riverT * (RIVER_Y_MAX - RIVER_Y_MIN - 55)
    fish.y = y
    fish.x = getRiverCenterX(y) + fish.laneOffset + Math.sin(fish.phase) * 14
  }

  world.fishRespawnTimer += dt
  if (world.fishRespawnTimer >= FISH_RESPAWN_SEC) {
    world.fishRespawnTimer = 0
    if (freeCount < FISH_POOL_SIZE) {
      world.fishes.push(spawnFish(world.nextEntityId++, 0.02 + Math.random() * 0.1))
    }
  }
}

function captureFishesAlongNet(world: GameWorld): void {
  const net = world.hero.net
  if (net.points.length < 2) return
  for (const fish of world.fishes) {
    if (fish.caughtBy !== 'none') continue
    for (let i = 0; i < net.points.length; i += 2) {
      const pt = net.points[i]
      if (dist(fish.x, fish.y, pt.x, pt.y) < 42) {
        fish.caughtBy = 'hero'
        net.caughtFishIds.push(fish.id)
        break
      }
    }
  }
}

function stepHeroAndNet(world: GameWorld, dt: number, nowMs: number): void {
  const hero = world.hero
  const net = hero.net

  // 自动脱手卷网（升级大网后主角触碰右桩即可立刻跑开！）
  if (net.reeling) {
    net.autoReelTargetProgress += dt * 2.1
    world.rightCrankAngle += dt * 13
    for (const fishId of net.caughtFishIds) {
      const fish = world.fishes.find((f) => f.id === fishId)
      if (fish) {
        fish.x += (GRINDER_POS.x - fish.x) * Math.min(1, dt * 8)
        fish.y += (GRINDER_POS.y - fish.y) * Math.min(1, dt * 8)
      }
    }
    if (net.autoReelTargetProgress >= 1) {
      const caughtCount = Math.max(2, net.caughtFishIds.length)
      world.grinder.queuedFish += caughtCount
      world.stats.fishCaught += caughtCount
      world.sessionFishCaught += caughtCount
      world.dirtySave = true
      world.fishes = world.fishes.filter((f) => f.caughtBy !== 'hero')
      net.reeling = false
      net.active = false
      net.points = []
      net.caughtFishIds = []
      net.length = 0
      net.tensionRatio = 0
      addFloatingText(world, RIGHT_STAKE_POS.x + 12, RIGHT_STAKE_POS.y - 26, `收网 +${caughtCount} 鲜鱼`, '#7BE7FF', nowMs, 900)
    }
  }

  // 超限弹性倒拖回左桩（绝不断裂！）
  if (net.recoiling) {
    net.recoilProgress += dt * 2.6
    world.leftCrankAngle -= dt * 18
    hero.x += (LEFT_STAKE_POS.x + 16 - hero.x) * Math.min(1, dt * 9.5)
    hero.y += (LEFT_STAKE_POS.y + 8 - hero.y) * Math.min(1, dt * 9.5)
    if (net.points.length > 2) {
      net.points.pop()
    }
    if (net.recoilProgress >= 1 || dist(hero.x, hero.y, LEFT_STAKE_POS.x + 16, LEFT_STAKE_POS.y + 8) < 16) {
      for (const f of world.fishes) {
        if (f.caughtBy === 'hero') f.caughtBy = 'none'
      }
      net.recoiling = false
      net.active = false
      net.points = []
      net.caughtFishIds = []
      net.length = 0
      net.tensionRatio = 0
      hero.inWater = false
      hero.x = getRiverRightBankX(LEFT_STAKE_POS.y) + 24
      hero.y = LEFT_STAKE_POS.y + 12
    }
    return
  }

  // 摇杆移动
  const joy = world.joystick
  const speed = hero.inWater ? HERO_WATER_SPEED : HERO_LAND_SPEED
  if (joy.active && joy.magnitude > 0.06) {
    hero.vx = joy.dx * speed * joy.magnitude
    hero.vy = joy.dy * speed * joy.magnitude
    if (Math.abs(hero.vx) > 8) hero.facing = hero.vx > 0 ? 1 : -1
  } else {
    hero.vx *= Math.max(0, 1 - dt * 14)
    hero.vy *= Math.max(0, 1 - dt * 14)
  }

  const clamped = clampHeroPosition(world, hero.x + hero.vx * dt, hero.y + hero.vy * dt)
  hero.x = clamped.x
  hero.y = clamped.y

  // 背负高塔阻尼弹簧摇摆物理
  const targetSway = -hero.vx * 0.055
  hero.swayVel += (targetSway - hero.swayOffset) * 32 * dt
  hero.swayVel *= Math.max(0, 1 - dt * 6.5)
  hero.swayOffset += hero.swayVel * dt

  // 左桩自动下水起网
  if (!hero.inWater && !net.active && !net.reeling && dist(hero.x, hero.y, LEFT_STAKE_POS.x, LEFT_STAKE_POS.y) < 48) {
    hero.inWater = true
    net.active = true
    net.upgradedVisual = world.unlocks.netUpgraded
    net.maxLength = world.unlocks.netUpgraded ? UPGRADED_NET_MAX_LEN : 240
    net.points = [{ x: LEFT_STAKE_POS.x, y: LEFT_STAKE_POS.y }]
    net.length = 0
    net.tensionRatio = 0
    net.caughtFishIds = []
    hero.x = LEFT_STAKE_POS.x - 28
    hero.y = LEFT_STAKE_POS.y - 12
    spawnParticles(world, hero.x, hero.y, '#BCEEFF', 6, 65, 0.4)
  }

  // 拉网路径记录与张力判定
  if (hero.inWater && net.active) {
    world.leftCrankAngle += dt * 4.5
    const last = net.points[net.points.length - 1]
    const segLen = dist(last.x, last.y, hero.x, hero.y)
    if (segLen >= 10) {
      net.points.push({ x: hero.x, y: hero.y })
      net.length += segLen
    }
    net.tensionRatio = net.length / net.maxLength
    captureFishesAlongNet(world)

    // 随网拖行捕获的鱼群
    for (const fishId of net.caughtFishIds) {
      const fish = world.fishes.find((f) => f.id === fishId)
      if (fish && net.points.length > 0) {
        const anchor = net.points[Math.max(0, net.points.length - 2)]
        fish.x += (anchor.x - fish.x) * Math.min(1, dt * 6)
        fish.y += (anchor.y - fish.y) * Math.min(1, dt * 6)
      }
    }

    // 超限触发左桩弹性倒拖回卷（永不断裂）
    if (net.length > net.maxLength) {
      net.recoiling = true
      net.recoilProgress = 0
      hero.hitFlashUntil = nowMs + 420
      world.stats.recoilCount += 1
      world.dirtySave = true
      addFloatingText(world, hero.x, hero.y - 44, '网长超限! 被绞盘拉回', '#FF5A45', nowMs, 1150)
      spawnParticles(world, LEFT_STAKE_POS.x, LEFT_STAKE_POS.y, '#FF6B35', 8, 80, 0.45)
      return
    }

    // 触碰右桩自动挂桩收网
    if (dist(hero.x, hero.y, RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y) < 42 && net.length >= 45) {
      hero.inWater = false
      hero.x = RIGHT_STAKE_POS.x + 26
      hero.y = RIGHT_STAKE_POS.y + 8
      net.active = false
      net.reeling = true
      net.autoReelTargetProgress = 0
      spawnParticles(world, RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y, '#FFE38A', 8, 70, 0.45)
    }

    if (net.tensionRatio >= NET_WARN_RATIO && Math.random() < dt * 8) {
      spawnParticles(world, hero.x, hero.y, '#FF6B35', 1, 45, 0.25)
    }
  }
}

function stepAIWorker(world: GameWorld, worker: AIWorkerState, dt: number, nowMs: number): void {
  if (!worker.active) return
  worker.net.upgradedVisual = world.unlocks.netUpgraded
  const speed = 155

  if (worker.phase === 'to_left') {
    const tx = LEFT_STAKE_POS.x + 12
    const ty = LEFT_STAKE_POS.y + 18
    const d = dist(worker.x, worker.y, tx, ty)
    if (d < 14) {
      worker.phase = 'sweeping'
      worker.sweepProgress = 0
      worker.net.active = true
      worker.net.points = [{ x: LEFT_STAKE_POS.x, y: LEFT_STAKE_POS.y }]
    } else {
      worker.x += ((tx - worker.x) / d) * speed * dt
      worker.y += ((ty - worker.y) / d) * speed * dt
      worker.facing = tx >= worker.x ? 1 : -1
    }
  } else if (worker.phase === 'sweeping') {
    // 6.0s 完整循环：~3.4s 河道 U 形绕网（与玩家双网并发互不阻塞）
    worker.sweepProgress += dt / 3.4
    const t = Math.min(1, worker.sweepProgress)
    const cx = (LEFT_STAKE_POS.x + RIGHT_STAKE_POS.x) * 0.5 - 78
    const cy = (LEFT_STAKE_POS.y + RIGHT_STAKE_POS.y) * 0.5 - 52
    const inv = 1 - t
    worker.x = inv * inv * LEFT_STAKE_POS.x + 2 * inv * t * cx + t * t * RIGHT_STAKE_POS.x
    worker.y = inv * inv * LEFT_STAKE_POS.y + 2 * inv * t * cy + t * t * RIGHT_STAKE_POS.y
    worker.facing = 1
    const last = worker.net.points[worker.net.points.length - 1]
    if (!last || dist(last.x, last.y, worker.x, worker.y) >= 12) {
      worker.net.points.push({ x: worker.x, y: worker.y })
    }
    if (t >= 1) {
      worker.phase = 'cooldown'
      worker.phaseTimer = WORKER_CYCLE_SEC - 3.4
      worker.net.active = false
      worker.net.points = []
      world.grinder.queuedFish += WORKER_FISH_PER_NET
      world.stats.fishCaught += WORKER_FISH_PER_NET
      world.sessionFishCaught += WORKER_FISH_PER_NET
      world.dirtySave = true
      addFlyingItem(world, 'fish', RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y, GRINDER_POS.x, GRINDER_POS.y, nowMs, 300, 42)
      spawnParticles(world, RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y, '#7BE7FF', 5, 55, 0.35)
    }
  } else {
    worker.phaseTimer -= dt
    const restX = RIGHT_STAKE_POS.x + (worker.id === 'worker1' ? 28 : 54)
    const restY = RIGHT_STAKE_POS.y + 42
    worker.x += (restX - worker.x) * Math.min(1, dt * 4)
    worker.y += (restY - worker.y) * Math.min(1, dt * 4)
    if (worker.phaseTimer <= 0) {
      worker.phase = 'to_left'
    }
  }
}

function onPadUnlocked(world: GameWorld, pad: UpgradePadState, nowMs: number): void {
  pad.unlocked = true
  pad.remainingCost = 0
  pad.popInStartAt = nowMs
  setPadUnlockedOnUnlocks(pad.id, world.unlocks)
  world.dirtySave = true

  // 700ms 金色垂直光柱 + 放射粒子
  world.pillars.push({
    id: world.nextEntityId++,
    x: pad.x,
    y: pad.y,
    startAt: nowMs,
    durationMs: 700,
    label: pad.label,
  })
  spawnParticles(world, pad.x, pad.y - 12, '#FFD15C', 14, 110, 0.65)
  addFloatingText(world, pad.x, pad.y - 52, `${pad.label} 已解锁!`, '#FFD15C', nowMs, 1300)

  if (pad.id === 'net_upgrade') {
    world.hero.net.upgradedVisual = true
    world.hero.net.maxLength = UPGRADED_NET_MAX_LEN
  } else if (pad.id === 'hire_worker_1') {
    world.workers[0].active = true
  } else if (pad.id === 'hire_worker_2') {
    world.workers[1].active = true
  }

  if (!world.automationCompleted && isFullAutomationReached(world.unlocks)) {
    world.automationCompleted = true
    world.celebrationBannerUntil = nowMs + 5000
    addFloatingText(world, world.hero.x, world.hero.y - 76, '极地渔场大亨全自动化达成!', '#FFD15C', nowMs, 2600)
  }
}

function stepUpgradePads(world: GameWorld, dt: number, nowMs: number): void {
  const hero = world.hero
  for (const pad of world.pads) {
    if (pad.unlocked) {
      pad.steppedOn = false
      continue
    }
    if (pad.requires) {
      const reqPad = world.pads.find((p) => p.id === pad.requires)
      if (!reqPad || !reqPad.unlocked) {
        pad.steppedOn = false
        continue
      }
    }

    const inside = !hero.inWater && dist(hero.x, hero.y, pad.x, pad.y) <= PAD_RADIUS
    pad.steppedOn = inside
    if (!inside || world.cash <= 0) {
      pad.drainTimer = 0
      continue
    }

    pad.drainTimer += dt
    if (pad.drainTimer >= PAD_DRAIN_INTERVAL_SEC) {
      pad.drainTimer = 0
      const stepAmt = Math.max(1, Math.ceil(pad.totalCost / 24))
      const pay = Math.min(stepAmt, pad.remainingCost, world.cash)
      if (pay > 0) {
        world.cash -= pay
        pad.remainingCost -= pay
        world.dirtySave = true
        addFlyingItem(world, 'cash', hero.x, hero.y - 26, pad.x, pad.y, nowMs, 190, 32, pay)
        if (pad.remainingCost <= 0) {
          onPadUnlocked(world, pad, nowMs)
        }
      }
    }
  }
}

function stepCamera(world: GameWorld, dt: number): void {
  const cam = world.camera
  let tx = world.hero.x
  let ty = world.hero.y + 45
  let tz = 1.0

  if (cam.focusMode === 'z1') {
    tx = CAMERA_PRESETS.z1.x
    ty = CAMERA_PRESETS.z1.y
    tz = CAMERA_PRESETS.z1.zoom
  } else if (cam.focusMode === 'z2') {
    tx = CAMERA_PRESETS.z2.x
    ty = CAMERA_PRESETS.z2.y
    tz = CAMERA_PRESETS.z2.zoom
  } else if (cam.focusMode === 'z3') {
    tx = CAMERA_PRESETS.z3.x
    ty = CAMERA_PRESETS.z3.y
    tz = CAMERA_PRESETS.z3.zoom
  } else if (cam.focusMode === 'all') {
    tx = CAMERA_PRESETS.all.x
    ty = CAMERA_PRESETS.all.y
    tz = CAMERA_PRESETS.all.zoom
  } else {
    tx = Math.max(545, Math.min(WORLD_WIDTH - 495, world.hero.x + 65))
    const maxY = world.unlocks.zone3Gate ? 1520 : world.unlocks.zone2Gate ? 1020 : 535
    ty = Math.max(515, Math.min(maxY, world.hero.y + 125))
    tz = 0.74
  }

  const lerp = Math.min(1, dt * 5.2)
  cam.x += (tx - cam.x) * lerp
  cam.y += (ty - cam.y) * lerp
  cam.zoom += (tz - cam.zoom) * lerp
}

export function stepWorld(world: GameWorld, dt: number, nowMs: number): void {
  world.waterfallPhase += dt * 4.2
  if (world.unlocks.zone2Gate && world.zone2GateOpen < 1) {
    world.zone2GateOpen = Math.min(1, world.zone2GateOpen + dt * 2.2)
  }
  if (world.unlocks.zone3Gate && world.zone3GateOpen < 1) {
    world.zone3GateOpen = Math.min(1, world.zone3GateOpen + dt * 2.2)
  }

  stepFishes(world, dt)
  stepHeroAndNet(world, dt, nowMs)
  for (const w of world.workers) {
    stepAIWorker(world, w, dt, nowMs)
  }
  stepGrinder(world, dt, nowMs)
  stepCookingStation(world, world.cauldron, world.unlocks.zone2Gate, dt, nowMs)
  stepCookingStation(world, world.bbqGrill, world.unlocks.zone3Gate, dt, nowMs)
  stepConveyorBelts(world, dt, nowMs)
  stepHeroInteractions(world, dt, nowMs)
  stepUpgradePads(world, dt, nowMs)
  stepCustomers(world, dt, nowMs)
  stepEffects(world, dt, nowMs)
  stepCamera(world, dt)
}
