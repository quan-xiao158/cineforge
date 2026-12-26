import {
  GRINDER_FIRE_INTERVAL,
  HERO_CARRY_CAP_PER_KIND,
  Z1_BELT_INTERVAL,
  Z1_OUTPUT_CAPACITY,
  Z1_OUTPUT_PAD_POS,
} from '@/game/constants'
import type {
  CookingStationState,
  CustomerEntity,
  DeskState,
  FoodKind,
  GameWorld,
} from '@/game/types'

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx
  const dy = ay - by
  return Math.sqrt(dx * dx + dy * dy)
}

export function addFlyingItem(
  world: GameWorld,
  kind: FoodKind | 'cash' | 'fish',
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  nowMs: number,
  durationMs = 340,
  arcHeight = 46,
  amount = 1,
): void {
  if (world.flyingItems.length > 48) {
    world.flyingItems.shift()
  }
  world.flyingItems.push({
    id: world.nextEntityId++,
    kind,
    startX,
    startY,
    endX,
    endY,
    arcHeight,
    startAt: nowMs,
    durationMs,
    amount,
  })
}

export function addFloatingText(
  world: GameWorld,
  x: number,
  y: number,
  text: string,
  color: string,
  nowMs: number,
  durationMs = 1050,
): void {
  if (world.floatingTexts.length > 18) {
    world.floatingTexts.shift()
  }
  world.floatingTexts.push({
    id: world.nextEntityId++,
    x,
    y,
    text,
    color,
    startAt: nowMs,
    durationMs,
  })
}

export function spawnParticles(
  world: GameWorld,
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 70,
  life = 0.55,
): void {
  for (let i = 0; i < count; i++) {
    if (world.particles.length > 90) break
    const ang = Math.random() * Math.PI * 2
    const spd = speed * (0.35 + Math.random() * 0.85)
    world.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 22,
      size: 2.5 + Math.random() * 3.5,
      color,
      alpha: 1,
      life,
      maxLife: life,
    })
  }
}

export function stepGrinder(world: GameWorld, dt: number, nowMs: number): void {
  const g = world.grinder
  const isFull = g.outputSteaks >= Z1_OUTPUT_CAPACITY
  if (isFull) {
    g.overflowPulse += dt * 6.5
  } else {
    g.overflowPulse = 0
  }

  if (g.queuedFish > 0 && !isFull) {
    g.spinAngle += dt * 11
    g.fireCooldown -= dt
    if (g.fireCooldown <= 0) {
      g.fireCooldown = GRINDER_FIRE_INTERVAL
      g.queuedFish -= 1
      g.outputSteaks += 1
      const stackIdx = g.outputSteaks <= 12 ? 0 : 1
      const targetX = Z1_OUTPUT_PAD_POS.x + (stackIdx === 0 ? -16 : 16)
      const targetY = Z1_OUTPUT_PAD_POS.y - ((g.outputSteaks - 1) % 12) * 3.2
      addFlyingItem(world, 'steak', g.x + 12, g.y - 12, targetX, targetY, nowMs, 280, 56)
      spawnParticles(world, g.x + 6, g.y - 8, '#D8F3FF', 3, 55, 0.35)
    }
  } else if (g.queuedFish > 0) {
    g.spinAngle += dt * 1.4
  }
}

export function stepCookingStation(
  world: GameWorld,
  station: CookingStationState,
  unlocked: boolean,
  dt: number,
  nowMs: number,
): void {
  if (!unlocked) return

  if (!station.cooking && station.inputSteaks > 0 && station.outputItems < station.maxOutput) {
    station.inputSteaks -= 1
    station.cooking = true
    station.cookProgress = 0
    addFlyingItem(
      world,
      'steak',
      station.inputPos.x,
      station.inputPos.y - 8,
      station.x,
      station.y - 12,
      nowMs,
      240,
      36,
    )
  }

  if (station.cooking) {
    station.cookProgress += dt / station.cookDuration
    if (Math.random() < dt * 7) {
      const color = station.zone === 2 ? '#FFE38A' : '#FF7B29'
      spawnParticles(world, station.x + (Math.random() - 0.5) * 26, station.y - 16, color, 1, 30, 0.5)
    }
    if (station.cookProgress >= 1) {
      station.cooking = false
      station.cookProgress = 0
      station.outputItems = Math.min(station.maxOutput, station.outputItems + 1)
      addFlyingItem(
        world,
        station.foodOut,
        station.x,
        station.y - 14,
        station.outputPos.x,
        station.outputPos.y - station.outputItems * 3,
        nowMs,
        280,
        44,
      )
    }
  }
}

function findFrontNeedyCustomer(world: GameWorld, zone: 1 | 2 | 3): CustomerEntity | null {
  let best: CustomerEntity | null = null
  for (const c of world.customers) {
    if (c.zone === zone && !c.leaving && c.respawnTimer <= 0 && c.received < c.wanted) {
      if (!best || c.slotIndex < best.slotIndex) {
        best = c
      }
    }
  }
  return best
}

function deliverOneToDesk(
  world: GameWorld,
  desk: DeskState,
  fromX: number,
  fromY: number,
  nowMs: number,
): boolean {
  const customer = findFrontNeedyCustomer(world, desk.zone)
  if (!customer) return false

  customer.received += 1
  desk.cashOnTable += desk.pricePerItem
  addFlyingItem(world, desk.foodKind, fromX, fromY, customer.x, customer.y - 16, nowMs, 260, 42)

  if (desk.zone === 1) {
    world.stats.steaksServed += 1
    world.sessionSteaksServed += 1
  } else if (desk.zone === 2) {
    world.stats.soupsServed += 1
    world.sessionSoupsServed += 1
  } else {
    world.stats.skewersServed += 1
    world.sessionSkewersServed += 1
  }
  world.dirtySave = true

  if (customer.received >= customer.wanted) {
    customer.leaving = true
    customer.happyTimer = 0.75
    spawnParticles(world, customer.x, customer.y - 26, '#2EE58B', 6, 55, 0.5)
  }
  return true
}

export function stepConveyorBelts(world: GameWorld, dt: number, nowMs: number): void {
  const u = world.unlocks
  const z1Desk = world.desks[0]
  const z2Desk = world.desks[1]
  const z3Desk = world.desks[2]

  for (const belt of world.belts) {
    const active =
      (belt.id === 'z1_belt' && u.z1Belt) ||
      (belt.id === 'z2_feed_belt' && u.z2FeedBelt) ||
      (belt.id === 'z2_serve_belt' && u.z2ServeBelt) ||
      (belt.id === 'z3_feed_belt' && u.z3FeedBelt) ||
      (belt.id === 'z3_serve_belt' && u.z3ServeBelt)

    if (!active) continue
    belt.scrollOffset = (belt.scrollOffset + dt * 68) % 24
    belt.transferTimer += dt

    if (belt.id === 'z1_belt' && belt.transferTimer >= Z1_BELT_INTERVAL) {
      belt.transferTimer = 0
      const z2Needs = u.z2FeedBelt && world.cauldron.inputSteaks < world.cauldron.maxInput
      const z3Needs = u.z3FeedBelt && world.bbqGrill.inputSteaks < world.bbqGrill.maxInput
      const skipForSplit = (z2Needs || z3Needs) && world.grinder.outputSteaks <= 2 && world.beltSplitToggle % 2 === 1
      if (!skipForSplit && world.grinder.outputSteaks > 0) {
        if (deliverOneToDesk(world, z1Desk, Z1_OUTPUT_PAD_POS.x, Z1_OUTPUT_PAD_POS.y, nowMs)) {
          world.grinder.outputSteaks -= 1
          world.beltSplitToggle += 1
        }
      }
    } else if (belt.id === 'z2_feed_belt' && belt.transferTimer >= 1.1) {
      belt.transferTimer = 0
      if (world.grinder.outputSteaks > 0 && world.cauldron.inputSteaks < world.cauldron.maxInput) {
        world.grinder.outputSteaks -= 1
        world.cauldron.inputSteaks += 1
        addFlyingItem(
          world,
          'steak',
          Z1_OUTPUT_PAD_POS.x,
          Z1_OUTPUT_PAD_POS.y,
          world.cauldron.inputPos.x,
          world.cauldron.inputPos.y,
          nowMs,
          440,
          30,
        )
        world.beltSplitToggle += 1
      }
    } else if (belt.id === 'z2_serve_belt' && belt.transferTimer >= 1.0) {
      belt.transferTimer = 0
      if (world.cauldron.outputItems > 0) {
        if (deliverOneToDesk(world, z2Desk, world.cauldron.outputPos.x, world.cauldron.outputPos.y, nowMs)) {
          world.cauldron.outputItems -= 1
        }
      }
    } else if (belt.id === 'z3_feed_belt' && belt.transferTimer >= 1.15) {
      belt.transferTimer = 0
      if (world.grinder.outputSteaks > 0 && world.bbqGrill.inputSteaks < world.bbqGrill.maxInput) {
        world.grinder.outputSteaks -= 1
        world.bbqGrill.inputSteaks += 1
        addFlyingItem(
          world,
          'steak',
          Z1_OUTPUT_PAD_POS.x,
          Z1_OUTPUT_PAD_POS.y,
          world.bbqGrill.inputPos.x,
          world.bbqGrill.inputPos.y,
          nowMs,
          520,
          36,
        )
        world.beltSplitToggle += 1
      }
    } else if (belt.id === 'z3_serve_belt' && belt.transferTimer >= 1.0) {
      belt.transferTimer = 0
      if (world.bbqGrill.outputItems > 0) {
        if (deliverOneToDesk(world, z3Desk, world.bbqGrill.outputPos.x, world.bbqGrill.outputPos.y, nowMs)) {
          world.bbqGrill.outputItems -= 1
        }
      }
    }
  }
}

export function stepHeroInteractions(world: GameWorld, dt: number, nowMs: number): void {
  const hero = world.hero
  if (hero.inWater || hero.net.active) return

  // 1. 一区出料台装取鱼排
  if (
    dist(hero.x, hero.y, Z1_OUTPUT_PAD_POS.x, Z1_OUTPUT_PAD_POS.y) < 58 &&
    world.grinder.outputSteaks > 0 &&
    hero.carry.steaks < HERO_CARRY_CAP_PER_KIND &&
    nowMs - hero.lastActionTime >= 95
  ) {
    world.grinder.outputSteaks -= 1
    hero.carry.steaks += 1
    hero.lastActionTime = nowMs
    addFlyingItem(world, 'steak', Z1_OUTPUT_PAD_POS.x, Z1_OUTPUT_PAD_POS.y, hero.x, hero.y - 34, nowMs, 170, 26)
  }

  // 2. 二区大锅投料 / 取鱼汤（三品类独立不卡死）
  if (world.unlocks.zone2Gate) {
    const c = world.cauldron
    if (
      dist(hero.x, hero.y, c.inputPos.x, c.inputPos.y) < 54 &&
      hero.carry.steaks > 0 &&
      c.inputSteaks < c.maxInput &&
      nowMs - hero.lastActionTime >= 110
    ) {
      hero.carry.steaks -= 1
      c.inputSteaks += 1
      hero.lastActionTime = nowMs
      addFlyingItem(world, 'steak', hero.x, hero.y - 34, c.inputPos.x, c.inputPos.y, nowMs, 180, 24)
    }
    if (
      dist(hero.x, hero.y, c.outputPos.x, c.outputPos.y) < 54 &&
      c.outputItems > 0 &&
      hero.carry.soups < HERO_CARRY_CAP_PER_KIND &&
      nowMs - hero.lastActionTime >= 110
    ) {
      c.outputItems -= 1
      hero.carry.soups += 1
      hero.lastActionTime = nowMs
      addFlyingItem(world, 'soup', c.outputPos.x, c.outputPos.y, hero.x, hero.y - 36, nowMs, 180, 26)
    }
  }

  // 3. 三区石板烧烤投料 / 取烤鱼串
  if (world.unlocks.zone3Gate) {
    const b = world.bbqGrill
    if (
      dist(hero.x, hero.y, b.inputPos.x, b.inputPos.y) < 54 &&
      hero.carry.steaks > 0 &&
      b.inputSteaks < b.maxInput &&
      nowMs - hero.lastActionTime >= 110
    ) {
      hero.carry.steaks -= 1
      b.inputSteaks += 1
      hero.lastActionTime = nowMs
      addFlyingItem(world, 'steak', hero.x, hero.y - 34, b.inputPos.x, b.inputPos.y, nowMs, 180, 24)
    }
    if (
      dist(hero.x, hero.y, b.outputPos.x, b.outputPos.y) < 54 &&
      b.outputItems > 0 &&
      hero.carry.skewers < HERO_CARRY_CAP_PER_KIND &&
      nowMs - hero.lastActionTime >= 110
    ) {
      b.outputItems -= 1
      hero.carry.skewers += 1
      hero.lastActionTime = nowMs
      addFlyingItem(world, 'skewer', b.outputPos.x, b.outputPos.y, hero.x, hero.y - 36, nowMs, 180, 26)
    }
  }

  // 4. 三区交付桌投喂 + 绿钞堆磁吸收集
  for (const desk of world.desks) {
    const zoneOpen =
      desk.zone === 1 ||
      (desk.zone === 2 && world.unlocks.zone2Gate) ||
      (desk.zone === 3 && world.unlocks.zone3Gate)
    if (!zoneOpen) continue

    desk.serveCooldown = Math.max(0, desk.serveCooldown - dt)
    const carryCount =
      desk.foodKind === 'steak'
        ? hero.carry.steaks
        : desk.foodKind === 'soup'
          ? hero.carry.soups
          : hero.carry.skewers

    if (
      carryCount > 0 &&
      desk.serveCooldown <= 0 &&
      dist(hero.x, hero.y, desk.serveZonePos.x, desk.serveZonePos.y) < 74
    ) {
      if (deliverOneToDesk(world, desk, hero.x, hero.y - 34, nowMs)) {
        if (desk.foodKind === 'steak') hero.carry.steaks -= 1
        else if (desk.foodKind === 'soup') hero.carry.soups -= 1
        else hero.carry.skewers -= 1
        desk.serveCooldown = 0.14
      }
    }

    if (desk.cashOnTable > 0 && dist(hero.x, hero.y, desk.cashPos.x, desk.cashPos.y) < 88) {
      const gained = desk.cashOnTable
      desk.cashOnTable = 0
      world.cash += gained
      world.stats.totalCashEarned += gained
      world.sessionEarnedCash += gained
      world.dirtySave = true
      addFlyingItem(world, 'cash', desk.cashPos.x, desk.cashPos.y, hero.x, hero.y - 26, nowMs, 260, 38, gained)
      addFloatingText(world, desk.cashPos.x, desk.cashPos.y - 24, `+${gained}`, '#2EE58B', nowMs, 850)
      spawnParticles(world, desk.cashPos.x, desk.cashPos.y - 6, '#2EE58B', 6, 65, 0.45)
    }
  }
}

export function stepCustomers(world: GameWorld, dt: number, nowMs: number): void {
  for (const c of world.customers) {
    const zoneOpen =
      c.zone === 1 ||
      (c.zone === 2 && world.unlocks.zone2Gate) ||
      (c.zone === 3 && world.unlocks.zone3Gate)
    if (!zoneOpen) {
      c.waitStartAt = nowMs
      continue
    }

    if (c.leaving) {
      c.happyTimer -= dt
      c.x += dt * 78
      if (c.happyTimer <= 0) {
        c.leaving = false
        c.respawnTimer = 1.2
      }
      continue
    }

    if (c.respawnTimer > 0) {
      c.respawnTimer -= dt
      if (c.respawnTimer <= 0) {
        c.received = 0
        c.wanted = c.zone === 1 ? 2 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2)
        c.x = c.targetX + 55
        c.y = c.targetY
        c.waitStartAt = nowMs
      }
      continue
    }

    c.x += (c.targetX - c.x) * Math.min(1, dt * 6)
    c.y += (c.targetY - c.y) * Math.min(1, dt * 6)
  }
}

export function stepEffects(world: GameWorld, dt: number, nowMs: number): void {
  world.flyingItems = world.flyingItems.filter((item) => nowMs - item.startAt < item.durationMs)
  world.pillars = world.pillars.filter((p) => nowMs - p.startAt < p.durationMs)
  world.floatingTexts = world.floatingTexts.filter((t) => nowMs - t.startAt < t.durationMs)

  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i]
    pt.life -= dt
    if (pt.life <= 0) {
      world.particles.splice(i, 1)
      continue
    }
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
    pt.alpha = Math.max(0, pt.life / pt.maxLife)
  }
}
