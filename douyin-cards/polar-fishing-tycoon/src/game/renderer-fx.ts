import {
  JOYSTICK_MAX_RADIUS,
  NET_WARN_RATIO,
  Z1_OUTPUT_CAPACITY,
  Z1_OUTPUT_PAD_POS,
} from '@/game/constants'
import { drawFoodToken, renderEntitiesYSorted } from '@/game/renderer-entities'
import { renderWorldGroundLayer } from '@/game/renderer-world'
import type { SpriteCache } from '@/game/sprite-cache'
import type { GameWorld } from '@/game/types'

function drawFlyingItems(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  sprites: SpriteCache,
  nowMs: number,
): void {
  const cashImg = sprites.get('prop-cash-stack')
  const fishImg = sprites.get('fish-silver')

  for (const item of world.flyingItems) {
    const t = Math.max(0, Math.min(1, (nowMs - item.startAt) / item.durationMs))
    const x = item.startX + (item.endX - item.startX) * t
    const y = item.startY + (item.endY - item.startY) * t - Math.sin(t * Math.PI) * item.arcHeight

    if (item.kind === 'cash') {
      if (cashImg) {
        ctx.drawImage(cashImg, x - 14, y - 14, 28, 28)
      } else {
        ctx.fillStyle = '#2EE58B'
        ctx.fillRect(x - 10, y - 5, 20, 10)
      }
    } else if (item.kind === 'fish') {
      if (fishImg) {
        ctx.drawImage(fishImg, x - 14, y - 14, 28, 28)
      } else {
        ctx.fillStyle = '#9CE0FF'
        ctx.beginPath()
        ctx.ellipse(x, y, 10, 5, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      drawFoodToken(ctx, sprites, item.kind, x, y, 24)
    }
  }
}

function drawCustomerBubbles(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  sprites: SpriteCache,
  nowMs: number,
): void {
  for (const c of world.customers) {
    if (c.leaving || c.respawnTimer > 0) continue
    const open =
      c.zone === 1 ||
      (c.zone === 2 && world.unlocks.zone2Gate) ||
      (c.zone === 3 && world.unlocks.zone3Gate)
    if (!open) continue

    const leftNeed = Math.max(0, c.wanted - c.received)
    if (leftNeed <= 0) continue

    const angry = nowMs - c.waitStartAt >= c.angryAfterMs
    const shake = angry ? Math.sin(nowMs * 0.03) * 3 : 0
    const bx = c.x + shake
    const by = c.y - 62

    ctx.save()
    ctx.fillStyle = angry ? '#FFF0EE' : 'rgba(255, 255, 255, 0.94)'
    ctx.strokeStyle = angry ? '#FF3B30' : '#4E8FB5'
    ctx.lineWidth = angry ? 2.5 : 2
    ctx.beginPath()
    ctx.arc(bx, by, 17, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    drawFoodToken(ctx, sprites, c.foodKind, bx - 4, by, 18)

    ctx.fillStyle = angry ? '#D92D20' : '#10304C'
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`x${leftNeed}`, bx + 8, by + 4)

    if (angry) {
      ctx.fillStyle = '#FF3B30'
      ctx.beginPath()
      ctx.arc(bx + 15, by - 13, 7, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#FFFFFF'
      ctx.font = 'bold 11px sans-serif'
      ctx.fillText('!', bx + 15, by - 9)
    }
    ctx.restore()
  }
}

function drawOverflowAndPillars(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  nowMs: number,
): void {
  // 出料台爆仓红三角 ! 告警
  if (world.grinder.outputSteaks >= Z1_OUTPUT_CAPACITY) {
    const scale = 1 + Math.sin(world.grinder.overflowPulse) * 0.14
    const ax = Z1_OUTPUT_PAD_POS.x
    const ay = Z1_OUTPUT_PAD_POS.y - 78
    ctx.save()
    ctx.translate(ax, ay)
    ctx.scale(scale, scale)
    ctx.fillStyle = '#FF3B30'
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, -18)
    ctx.lineTo(18, 14)
    ctx.lineTo(-18, 14)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#FFFFFF'
    ctx.font = 'bold 18px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('!', 0, 10)
    ctx.restore()
  }

  // 700ms 垂直金色光柱
  for (const pil of world.pillars) {
    const t = Math.max(0, Math.min(1, (nowMs - pil.startAt) / pil.durationMs))
    const alpha = 1 - t
    const width = 34 + (1 - t) * 46
    ctx.save()
    const grad = ctx.createLinearGradient(pil.x, pil.y, pil.x, pil.y - 260)
    grad.addColorStop(0, `rgba(255, 215, 92, ${alpha * 0.9})`)
    grad.addColorStop(0.6, `rgba(255, 240, 160, ${alpha * 0.55})`)
    grad.addColorStop(1, 'rgba(255, 240, 160, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(pil.x - width * 0.5, pil.y - 260, width, 260)
    ctx.restore()
  }

  // 粒子与浮字
  for (const pt of world.particles) {
    ctx.save()
    ctx.globalAlpha = pt.alpha
    ctx.fillStyle = pt.color
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  for (const ft of world.floatingTexts) {
    const t = Math.max(0, Math.min(1, (nowMs - ft.startAt) / ft.durationMs))
    ctx.save()
    ctx.globalAlpha = 1 - t
    ctx.font = 'bold 18px sans-serif'
    ctx.textAlign = 'center'
    ctx.strokeStyle = 'rgba(8, 24, 41, 0.85)'
    ctx.lineWidth = 4
    ctx.strokeText(ft.text, ft.x, ft.y - t * 38)
    ctx.fillStyle = ft.color
    ctx.fillText(ft.text, ft.x, ft.y - t * 38)
    ctx.restore()
  }
}

function drawScreenOverlays(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  viewW: number,
  viewH: number,
  nowMs: number,
): void {
  // 轻柔极地飘雪粒子（增强画面灵动氛围）
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)'
  for (let i = 0; i < 16; i++) {
    const sx = ((i * 97 + nowMs * (0.018 + (i % 3) * 0.006)) % (viewW + 40)) - 20
    const sy = ((i * 131 + nowMs * (0.032 + (i % 4) * 0.008)) % (viewH + 40)) - 20
    ctx.beginPath()
    ctx.arc(sx, sy, 1.8 + (i % 3) * 1.0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // 拉网张力提示条（仅涉水拉网时出现）
  if (world.hero.net.active || world.hero.net.recoiling) {
    const ratio = Math.min(1, world.hero.net.tensionRatio)
    const warn = ratio >= NET_WARN_RATIO || world.hero.net.recoiling
    const barW = 240
    const bx = (viewW - barW) * 0.5
    const by = viewH - 138
    ctx.save()
    ctx.fillStyle = 'rgba(11, 34, 57, 0.82)'
    ctx.fillRect(bx - 6, by - 22, barW + 12, 36)
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.fillRect(bx, by, barW, 8)
    ctx.fillStyle = warn ? '#FF453A' : world.unlocks.netUpgraded ? '#FFF3A1' : '#53D4FF'
    ctx.fillRect(bx, by, barW * ratio, 8)
    ctx.fillStyle = warn ? '#FF8A80' : '#EBF7FF'
    ctx.font = 'bold 15px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(
      warn ? '张力警戒! 速触右桩收网' : `渔网长度 ${Math.round(world.hero.net.length)} / ${world.hero.net.maxLength}`,
      viewW * 0.5,
      by - 6,
    )
    ctx.restore()
  }

  // 全自动化达成庆贺横幅
  if (world.celebrationBannerUntil > nowMs) {
    ctx.save()
    const bw = viewW - 72
    const bx = 36
    const by = 176
    ctx.fillStyle = 'rgba(11, 34, 57, 0.92)'
    ctx.strokeStyle = '#FFD15C'
    ctx.lineWidth = 3
    ctx.fillRect(bx, by, bw, 62)
    ctx.strokeRect(bx, by, bw, 62)
    ctx.fillStyle = '#FFD15C'
    ctx.font = 'bold 22px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('极地渔场大亨全自动化达成!', viewW * 0.5, by + 30)
    ctx.fillStyle = '#A9D2EA'
    ctx.font = '14px sans-serif'
    ctx.fillText('三区产线全速运转 · 已解锁无尽大亨收益', viewW * 0.5, by + 51)
    ctx.restore()
  }

  // 浮动半透明虚拟摇杆
  const joy = world.joystick
  if (joy.active) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(joy.originX, joy.originY, JOYSTICK_MAX_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(11, 34, 57, 0.34)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(244, 250, 255, 0.68)'
    ctx.lineWidth = 3
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(joy.currX, joy.currY, 28, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)'
    ctx.fill()
    ctx.restore()
  }
}

export function renderGameWorld(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  sprites: SpriteCache,
  viewW: number,
  viewH: number,
  nowMs: number,
): void {
  ctx.clearRect(0, 0, viewW, viewH)
  ctx.fillStyle = '#0B2239'
  ctx.fillRect(0, 0, viewW, viewH)

  ctx.save()
  ctx.translate(viewW * 0.5, viewH * 0.5)
  ctx.scale(world.camera.zoom, world.camera.zoom)
  ctx.translate(-world.camera.x, -world.camera.y)

  renderWorldGroundLayer(ctx, world, sprites, nowMs)
  renderEntitiesYSorted(ctx, world, sprites, nowMs)
  drawFlyingItems(ctx, world, sprites, nowMs)
  drawCustomerBubbles(ctx, world, sprites, nowMs)
  drawOverflowAndPillars(ctx, world, nowMs)

  ctx.restore()
  drawScreenOverlays(ctx, world, viewW, viewH, nowMs)
}
