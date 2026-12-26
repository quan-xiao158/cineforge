import {
  HERO_VISUAL_STACK_CAP,
  LEFT_STAKE_POS,
  RIGHT_STAKE_POS,
  Z1_OUTPUT_PAD_POS,
} from '@/game/constants'
import type { SpriteCache } from '@/game/sprite-cache'
import type {
  AIWorkerState,
  CookingStationState,
  CustomerEntity,
  DeskState,
  FoodKind,
  GameWorld,
  HeroState,
} from '@/game/types'

function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(10, 26, 44, 0.24)'
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}

export function drawFoodToken(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteCache,
  kind: FoodKind,
  x: number,
  y: number,
  size = 24,
): void {
  const key = kind === 'steak' ? 'prop-food-steak' : kind === 'soup' ? 'prop-food-soup' : 'prop-food-skewer'
  const img = sprites.get(key)
  if (img) {
    ctx.drawImage(img, x - size * 0.5, y - size * 0.5, size, size)
    return
  }
  if (kind === 'steak') {
    ctx.fillStyle = '#FF7B29'
    ctx.beginPath()
    ctx.ellipse(x, y, size * 0.44, size * 0.28, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#FFF5E8'
    ctx.lineWidth = 2
    ctx.stroke()
  } else if (kind === 'soup') {
    ctx.fillStyle = '#7A4824'
    ctx.beginPath()
    ctx.arc(x, y, size * 0.36, 0, Math.PI)
    ctx.fill()
    ctx.fillStyle = '#FFD15C'
    ctx.beginPath()
    ctx.ellipse(x, y, size * 0.36, size * 0.18, 0, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.strokeStyle = '#D6A15C'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(x - size * 0.4, y + size * 0.25)
    ctx.lineTo(x + size * 0.4, y - size * 0.25)
    ctx.stroke()
    ctx.fillStyle = '#F28E2B'
    ctx.beginPath()
    ctx.arc(x - 4, y + 2, 5, 0, Math.PI * 2)
    ctx.arc(x + 4, y - 2, 5, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawStake(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteCache,
  x: number,
  y: number,
  crankAngle: number,
  upgraded: boolean,
): void {
  drawShadow(ctx, x, y + 10, 26, 12)
  const img = sprites.get('prop-net-stake')
  if (img) {
    ctx.drawImage(img, x - 34, y - 48, 68, 68)
  } else {
    ctx.fillStyle = '#8B572A'
    ctx.fillRect(x - 10, y - 38, 20, 44)
    ctx.strokeStyle = '#4A2C12'
    ctx.lineWidth = 2
    ctx.strokeRect(x - 10, y - 38, 20, 44)
  }
  // 线圈（升级后变粗为亮黄白大网卷）
  ctx.fillStyle = upgraded ? '#FFF3A1' : '#BCEEFF'
  ctx.strokeStyle = upgraded ? '#F2A922' : '#4E9EC2'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(x, y - 14, upgraded ? 22 : 14, upgraded ? 11 : 7, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // 旋转 3D 十字木摇把
  ctx.save()
  ctx.translate(x, y - 38)
  ctx.rotate(crankAngle)
  ctx.strokeStyle = '#5C3414'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(-16, 0)
  ctx.lineTo(16, 0)
  ctx.moveTo(0, -16)
  ctx.lineTo(0, 16)
  ctx.stroke()
  ctx.fillStyle = '#FFD15C'
  ctx.beginPath()
  ctx.arc(0, 0, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawGrinder(ctx: CanvasRenderingContext2D, sprites: SpriteCache, world: GameWorld): void {
  const g = world.grinder
  drawShadow(ctx, g.x, g.y + 18, 42, 18)
  const img = sprites.get('prop-grinder')
  if (img) {
    ctx.drawImage(img, g.x - 46, g.y - 54, 92, 92)
  } else {
    ctx.fillStyle = '#A86A38'
    ctx.fillRect(g.x - 32, g.y - 34, 64, 48)
    ctx.strokeStyle = '#5B3416'
    ctx.lineWidth = 3
    ctx.strokeRect(g.x - 32, g.y - 34, 64, 48)
  }
  // 双相向旋转滚轮
  const drawRoller = (rx: number, dir: 1 | -1) => {
    ctx.save()
    ctx.translate(rx, g.y - 16)
    ctx.rotate(g.spinAngle * dir)
    ctx.fillStyle = '#D9E8F2'
    ctx.strokeStyle = '#4B677E'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, 11, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-9, 0)
    ctx.lineTo(9, 0)
    ctx.moveTo(0, -9)
    ctx.lineTo(0, 9)
    ctx.stroke()
    ctx.restore()
  }
  drawRoller(g.x - 13, 1)
  drawRoller(g.x + 13, -1)
}

function drawStation(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteCache,
  st: CookingStationState,
  unlocked: boolean,
  nowMs: number,
): void {
  ctx.save()
  if (!unlocked) ctx.globalAlpha = 0.78
  drawShadow(ctx, st.x, st.y + 18, 48, 20)

  // 篝火/炭火暖光晕
  if (unlocked) {
    const glow = ctx.createRadialGradient(st.x, st.y + 6, 6, st.x, st.y + 6, 76)
    glow.addColorStop(0, st.zone === 2 ? 'rgba(255, 204, 88, 0.45)' : 'rgba(255, 118, 48, 0.48)')
    glow.addColorStop(1, 'rgba(255, 150, 54, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(st.x, st.y + 6, 76, 0, Math.PI * 2)
    ctx.fill()
  }

  const img = sprites.get(st.zone === 2 ? 'prop-cauldron' : 'prop-bbq-grill')
  if (img) {
    ctx.drawImage(img, st.x - 56, st.y - 62, 112, 112)
  } else {
    // 精细石砌火坑 + 铁锅/烤架矢量备用
    ctx.fillStyle = '#536270'
    ctx.beginPath()
    ctx.ellipse(st.x, st.y + 8, 40, 22, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = st.zone === 2 ? '#FF9636' : '#FF5A26'
    ctx.beginPath()
    ctx.ellipse(st.x, st.y + 12, 22 + Math.sin(nowMs * 0.015) * 2, 10, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = st.zone === 2 ? '#2B3A48' : '#4E4642'
    ctx.beginPath()
    ctx.ellipse(st.x, st.y - 8, 34, 22, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = st.zone === 2 ? '#FFD15C' : '#F28E2B'
    ctx.beginPath()
    ctx.ellipse(st.x, st.y - 12, 26, 13, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  if (!unlocked) {
    ctx.fillStyle = 'rgba(11, 34, 57, 0.86)'
    ctx.fillRect(st.x - 56, st.y + 34, 112, 22)
    ctx.strokeStyle = '#FFD15C'
    ctx.lineWidth = 1.5
    ctx.strokeRect(st.x - 56, st.y + 34, 112, 22)
    ctx.fillStyle = '#FFD15C'
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(st.zone === 2 ? '篝火鱼汤大锅' : '极地石板烧烤', st.x, st.y + 49)
  }

  // 烹饪进度环
  if (unlocked && st.cooking) {
    ctx.strokeStyle = st.zone === 2 ? '#FFD15C' : '#FF7B29'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.arc(st.x, st.y - 46, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * st.cookProgress)
    ctx.stroke()
  }

  // 投料与成品堆叠
  for (let i = 0; i < Math.min(8, st.inputSteaks); i++) {
    drawFoodToken(ctx, sprites, 'steak', st.inputPos.x, st.inputPos.y - i * 5, 22)
  }
  for (let i = 0; i < Math.min(8, st.outputItems); i++) {
    drawFoodToken(ctx, sprites, st.foodOut, st.outputPos.x, st.outputPos.y - i * 5.5, 24)
  }
  ctx.restore()
}

function drawDeskAndCash(ctx: CanvasRenderingContext2D, sprites: SpriteCache, desk: DeskState, unlocked: boolean): void {
  if (!unlocked) return
  ctx.save()
  drawShadow(ctx, desk.x, desk.y + 18, 50, 24)

  // 2.5D 立体木质长柜台（带前沿立面、木板接缝与雪檐装饰，非扁平棕框）
  ctx.fillStyle = '#6B3E1C'
  ctx.fillRect(desk.x - 42, desk.y + 4, 84, 24)
  ctx.strokeStyle = '#42240E'
  ctx.lineWidth = 2.5
  ctx.strokeRect(desk.x - 42, desk.y + 4, 84, 24)

  const topGrad = ctx.createLinearGradient(desk.x - 44, desk.y - 26, desk.x + 44, desk.y + 8)
  topGrad.addColorStop(0, '#D49A62')
  topGrad.addColorStop(1, '#A76D3B')
  ctx.fillStyle = topGrad
  ctx.fillRect(desk.x - 44, desk.y - 26, 88, 32)
  ctx.strokeStyle = '#563417'
  ctx.strokeRect(desk.x - 44, desk.y - 26, 88, 32)

  // 台面木纹与前端积雪高光
  ctx.strokeStyle = 'rgba(84, 46, 18, 0.28)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(desk.x - 42, desk.y - 10)
  ctx.lineTo(desk.x + 42, desk.y - 10)
  ctx.stroke()
  ctx.fillStyle = 'rgba(244, 251, 255, 0.72)'
  ctx.fillRect(desk.x - 40, desk.y - 24, 22, 5)
  ctx.fillRect(desk.x + 14, desk.y - 24, 24, 5)

  // 柜台标志物（空桌也展示精致点餐盘）
  drawFoodToken(ctx, sprites, desk.foodKind, desk.x + 18, desk.y - 10, 22)

  // 桌面积叠翠绿钞票堆
  if (desk.cashOnTable > 0) {
    const layers = Math.min(10, Math.max(1, Math.ceil(desk.cashOnTable / 15)))
    const cashImg = sprites.get('prop-cash-stack')
    for (let i = 0; i < layers; i++) {
      const cy = desk.cashPos.y + 4 - i * 4.5
      if (cashImg) {
        ctx.drawImage(cashImg, desk.cashPos.x - 16, cy - 16, 32, 32)
      } else {
        ctx.fillStyle = '#2EE58B'
        ctx.strokeStyle = '#0D6B3C'
        ctx.lineWidth = 1.5
        ctx.fillRect(desk.cashPos.x - 13, cy - 6, 26, 12)
        ctx.strokeRect(desk.cashPos.x - 13, cy - 6, 26, 12)
      }
    }
    ctx.fillStyle = '#2EE58B'
    ctx.font = 'bold 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`+${desk.cashOnTable}`, desk.cashPos.x, desk.cashPos.y - layers * 4.5 - 12)
  }
  ctx.restore()
}

function drawHero(ctx: CanvasRenderingContext2D, sprites: SpriteCache, hero: HeroState, nowMs: number): void {
  drawShadow(ctx, hero.x, hero.y + 14, 24, 10)

  if (hero.inWater) {
    ctx.strokeStyle = 'rgba(228, 249, 255, 0.72)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.ellipse(hero.x, hero.y + 10, 26 + Math.sin(nowMs * 0.01) * 4, 11, 0, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 三品类独立弹性摇摆背负高塔
  const drawColumn = (kind: FoodKind, count: number, offsetX: number) => {
    const shown = Math.min(HERO_VISUAL_STACK_CAP, count)
    for (let i = 0; i < shown; i++) {
      const bend = hero.swayOffset * Math.pow(i + 1, 1.2) * 0.32
      drawFoodToken(ctx, sprites, kind, hero.x + offsetX + bend, hero.y - 26 - i * 6.5, 22)
    }
    if (count > HERO_VISUAL_STACK_CAP) {
      ctx.fillStyle = '#FFD15C'
      ctx.font = 'bold 12px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(`+${count - HERO_VISUAL_STACK_CAP}`, hero.x + offsetX, hero.y - 34 - shown * 6.5)
    }
  }
  const backSide = -hero.facing * 18
  drawColumn('steak', hero.carry.steaks, backSide)
  drawColumn('soup', hero.carry.soups, backSide - hero.facing * 14)
  drawColumn('skewer', hero.carry.skewers, backSide + hero.facing * 14)

  const img = sprites.get('fisherman-hero')
  ctx.save()
  ctx.translate(hero.x, hero.y)
  if (nowMs < hero.hitFlashUntil && Math.floor(nowMs / 60) % 2 === 0) {
    ctx.globalAlpha = 0.55
  }
  ctx.scale(hero.facing, 1)
  if (img) {
    ctx.drawImage(img, -36, -54, 72, 72)
  } else {
    ctx.fillStyle = '#1E70B8'
    ctx.beginPath()
    ctx.arc(0, -14, 18, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FFE2C6'
    ctx.beginPath()
    ctx.arc(0, -34, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FF9636'
    ctx.beginPath()
    ctx.arc(0, -40, 12, Math.PI, 0)
    ctx.fill()
  }
  ctx.restore()
}

function drawWorker(ctx: CanvasRenderingContext2D, sprites: SpriteCache, w: AIWorkerState): void {
  drawShadow(ctx, w.x, w.y + 12, 20, 9)
  const img = sprites.get('worker-ai')
  ctx.save()
  ctx.translate(w.x, w.y)
  ctx.scale(w.facing, 1)
  if (img) {
    ctx.drawImage(img, -32, -48, 64, 64)
  } else {
    ctx.fillStyle = '#8B5A2B'
    ctx.beginPath()
    ctx.arc(0, -12, 16, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FFE0C2'
    ctx.beginPath()
    ctx.arc(0, -30, 10, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawCustomer(ctx: CanvasRenderingContext2D, sprites: SpriteCache, c: CustomerEntity): void {
  if (c.respawnTimer > 0) return
  drawShadow(ctx, c.x, c.y + 12, 18, 8)
  const key = c.zone === 1 ? 'citizen-yellow' : c.zone === 2 ? 'citizen-blue' : 'citizen-orange'
  const img = sprites.get(key)
  if (img) {
    ctx.drawImage(img, c.x - 30, c.y - 46, 60, 60)
  } else {
    ctx.fillStyle = c.zone === 1 ? '#F7C948' : c.zone === 2 ? '#42A5F5' : '#FF7043'
    ctx.beginPath()
    ctx.arc(c.x, c.y - 12, 15, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FFE4C8'
    ctx.beginPath()
    ctx.arc(c.x, c.y - 28, 10, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function renderEntitiesYSorted(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  sprites: SpriteCache,
  nowMs: number,
): void {
  const drawables: Array<{ y: number; draw: () => void }> = []

  drawables.push({
    y: LEFT_STAKE_POS.y,
    draw: () => drawStake(ctx, sprites, LEFT_STAKE_POS.x, LEFT_STAKE_POS.y, world.leftCrankAngle, world.unlocks.netUpgraded),
  })
  drawables.push({
    y: RIGHT_STAKE_POS.y,
    draw: () => drawStake(ctx, sprites, RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y, world.rightCrankAngle, world.unlocks.netUpgraded),
  })
  drawables.push({ y: world.grinder.y, draw: () => drawGrinder(ctx, sprites, world) })

  // 一区出料台双堆叠（每堆 12，上限 24）
  drawables.push({
    y: Z1_OUTPUT_PAD_POS.y + 4,
    draw: () => {
      for (let i = 0; i < world.grinder.outputSteaks; i++) {
        const col = i < 12 ? -16 : 16
        const row = i % 12
        drawFoodToken(ctx, sprites, 'steak', Z1_OUTPUT_PAD_POS.x + col, Z1_OUTPUT_PAD_POS.y - row * 4.2, 23)
      }
    },
  })

  drawables.push({
    y: world.cauldron.y,
    draw: () => drawStation(ctx, sprites, world.cauldron, world.unlocks.zone2Gate, nowMs),
  })
  drawables.push({
    y: world.bbqGrill.y,
    draw: () => drawStation(ctx, sprites, world.bbqGrill, world.unlocks.zone3Gate, nowMs),
  })

  for (const desk of world.desks) {
    const open = desk.zone === 1 || (desk.zone === 2 && world.unlocks.zone2Gate) || (desk.zone === 3 && world.unlocks.zone3Gate)
    drawables.push({ y: desk.y, draw: () => drawDeskAndCash(ctx, sprites, desk, open) })
  }

  drawables.push({ y: world.hero.y, draw: () => drawHero(ctx, sprites, world.hero, nowMs) })
  for (const w of world.workers) {
    if (w.active) drawables.push({ y: w.y, draw: () => drawWorker(ctx, sprites, w) })
  }
  for (const c of world.customers) {
    const open = c.zone === 1 || (c.zone === 2 && world.unlocks.zone2Gate) || (c.zone === 3 && world.unlocks.zone3Gate)
    if (open) drawables.push({ y: c.y, draw: () => drawCustomer(ctx, sprites, c) })
  }

  drawables.sort((a, b) => a.y - b.y)
  for (const item of drawables) {
    item.draw()
  }
}
