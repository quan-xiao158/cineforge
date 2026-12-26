import {
  LEFT_STAKE_POS,
  NET_WARN_RATIO,
  RIGHT_STAKE_POS,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  WATERFALL_POS,
  Z1_DESK_POS,
  Z1_OUTPUT_PAD_POS,
  Z2_DESK_POS,
  Z2_INPUT_PAD_POS,
  Z2_OUTPUT_PAD_POS,
  Z3_DESK_POS,
  Z3_INPUT_PAD_POS,
  Z3_OUTPUT_PAD_POS,
  ZONE2_FENCE_Y,
  ZONE2_GATE_X,
  ZONE3_FENCE_Y,
  ZONE3_GATE_X,
  getRiverCenterX,
  getRiverLeftBankX,
  getRiverRightBankX,
} from '@/game/constants'
import {
  drawPlankDeckFallback,
  drawRoundedRect,
  drawWarmHalo,
  drawWorldBackdropAndSky,
} from '@/game/renderer-decor'
import type { SpriteCache } from '@/game/sprite-cache'
import type { GameWorld, NetLineState, UpgradePadState } from '@/game/types'

function drawRiverWaterFx(ctx: CanvasRenderingContext2D, world: GameWorld, hasMap: boolean): void {
  ctx.save()
  if (!hasMap) {
    // 仅在 world-map-base 尚未加载完成时绘制底色河道回退
    ctx.beginPath()
    ctx.moveTo(getRiverLeftBankX(RIVER_Y_MIN - 140), RIVER_Y_MIN - 140)
    ctx.lineTo(getRiverRightBankX(RIVER_Y_MIN - 140), RIVER_Y_MIN - 140)
    ctx.lineTo(getRiverRightBankX(RIVER_Y_MAX + 16), RIVER_Y_MAX + 16)
    ctx.lineTo(getRiverLeftBankX(RIVER_Y_MAX + 16), RIVER_Y_MAX + 16)
    ctx.closePath()
    const riverGrad = ctx.createLinearGradient(540, 0, 120, 620)
    riverGrad.addColorStop(0, '#5AD4F5')
    riverGrad.addColorStop(0.5, '#259DD9')
    riverGrad.addColorStop(1, '#12649E')
    ctx.fillStyle = riverGrad
    ctx.fill()
  }

  // 动态半透明水波焦散高光（与手绘冰河自然融合）
  ctx.strokeStyle = 'rgba(232, 252, 255, 0.36)'
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  for (let i = 0; i < 8; i++) {
    const t = ((i / 8) + world.waterfallPhase * 0.05) % 1
    const y = RIVER_Y_MIN + t * (RIVER_Y_MAX - RIVER_Y_MIN - 20)
    const cx = getRiverCenterX(y) - (hasMap ? 32 : 0)
    const off = ((i % 3) - 1) * 34
    ctx.beginPath()
    ctx.moveTo(cx + off + 16, y - 14)
    ctx.quadraticCurveTo(cx + off, y + 2, cx + off - 16, y + 14)
    ctx.stroke()
  }

  // 瀑布动态柔雾高光粒子（不画生硬矩形边）
  const wfX = WATERFALL_POS.x - (hasMap ? 26 : 0)
  const wfY = WATERFALL_POS.y - (hasMap ? 120 : 0)
  for (let m = 0; m < 5; m++) {
    const pulse = Math.sin(world.waterfallPhase + m * 1.25)
    ctx.fillStyle = `rgba(244, 252, 255, ${0.24 + pulse * 0.12})`
    ctx.beginPath()
    ctx.arc(wfX - 42 + m * 24, wfY + 18 + pulse * 6, 18 + (m % 2) * 7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawCurvedBelt(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  scrollOffset: number,
): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#2B3E52'
  ctx.lineWidth = 28
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.quadraticCurveTo(cx, cy, ex, ey)
  ctx.stroke()

  ctx.strokeStyle = '#4E6982'
  ctx.lineWidth = 20
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.quadraticCurveTo(cx, cy, ex, ey)
  ctx.stroke()

  ctx.strokeStyle = '#FFE074'
  ctx.lineWidth = 4
  ctx.setLineDash([8, 16])
  ctx.lineDashOffset = -scrollOffset
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.quadraticCurveTo(cx, cy, ex, ey)
  ctx.stroke()
  ctx.restore()
}

function drawDoubleGate(
  ctx: CanvasRenderingContext2D,
  fenceY: number,
  gateX: number,
  openRatio: number,
): void {
  ctx.save()
  const leftPostX = gateX - 84
  const rightPostX = gateX + 84

  // 桥头左右雪帽木桩（贴合手绘木桥宽度，不再横跨整屏拉长条）
  const drawBridgePost = (px: number) => {
    ctx.fillStyle = 'rgba(10, 26, 44, 0.28)'
    ctx.beginPath()
    ctx.ellipse(px, fenceY + 12, 14, 6, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#6B3E1C'
    ctx.strokeStyle = '#3E220D'
    ctx.lineWidth = 2
    drawRoundedRect(ctx, px - 8, fenceY - 22, 16, 34, 4)
    ctx.fill()
    ctx.stroke()

    // 木桩顶蓬松积雪帽
    ctx.fillStyle = '#F2FAFF'
    ctx.beginPath()
    ctx.ellipse(px, fenceY - 22, 10, 5, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  drawBridgePost(leftPostX)
  drawBridgePost(rightPostX)

  // 未开启时绘制自然垂坠的暖棕麻绳 + 金色锁扣；开启后双木门平滑向内敞开
  if (openRatio < 0.05) {
    ctx.strokeStyle = '#D9A76A'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(leftPostX + 6, fenceY - 6)
    ctx.quadraticCurveTo(gateX, fenceY + 10, rightPostX - 6, fenceY - 6)
    ctx.stroke()

    ctx.strokeStyle = '#8C5A2B'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 5])
    ctx.stroke()
    ctx.setLineDash([])

    // 中央金色小挂锁徽章
    ctx.fillStyle = '#FFD15C'
    ctx.strokeStyle = '#6B3E16'
    ctx.lineWidth = 2
    drawRoundedRect(ctx, gateX - 10, fenceY - 4, 20, 17, 5)
    ctx.fill()
    ctx.stroke()
  } else {
    const angle = openRatio * 1.28
    const drawLeaf = (pivotX: number, dir: 1 | -1) => {
      ctx.save()
      ctx.translate(pivotX, fenceY)
      ctx.rotate(dir * angle)
      ctx.fillStyle = '#B5733A'
      ctx.strokeStyle = '#5B3516'
      ctx.lineWidth = 2
      drawRoundedRect(ctx, dir > 0 ? 4 : -72, -7, 68, 14, 4)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    drawLeaf(leftPostX, 1)
    drawLeaf(rightPostX, -1)
  }
  ctx.restore()
}

function drawUpgradePad(ctx: CanvasRenderingContext2D, pad: UpgradePadState, nowMs: number): void {
  if (pad.unlocked) return
  const halfW = 54
  const halfH = 40
  ctx.save()
  ctx.translate(pad.x, pad.y)

  drawRoundedRect(ctx, -halfW, -halfH, halfW * 2, halfH * 2, 13)
  ctx.fillStyle = pad.steppedOn ? 'rgba(18, 66, 38, 0.94)' : 'rgba(10, 32, 54, 0.88)'
  ctx.fill()
  ctx.lineWidth = pad.steppedOn ? 4.5 : 2.5
  ctx.strokeStyle = pad.steppedOn ? '#39FF14' : '#EBF7FF'
  ctx.stroke()

  if (pad.steppedOn) {
    ctx.shadowColor = '#39FF14'
    ctx.shadowBlur = 16
    ctx.stroke()
    ctx.shadowBlur = 0
  }

  // 顶部居中翠绿灯条（与文字彻底分离）
  ctx.fillStyle = pad.steppedOn ? '#39FF14' : '#2EE58B'
  drawRoundedRect(ctx, -30, -halfH + 6, 60, 5, 2.5)
  ctx.fill()

  ctx.textAlign = 'center'
  ctx.fillStyle = '#F4FAFF'
  ctx.font = 'bold 15px sans-serif'
  ctx.fillText(pad.label, 0, -2)

  const pulse = pad.steppedOn ? 1 + Math.sin(nowMs * 0.025) * 0.08 : 1
  ctx.save()
  ctx.scale(pulse, pulse)
  ctx.fillStyle = '#2EE58B'
  ctx.font = 'bold 22px sans-serif'
  ctx.fillText(String(pad.remainingCost), 0, 26)
  ctx.restore()
  ctx.restore()
}

function drawNetLine(ctx: CanvasRenderingContext2D, net: NetLineState, nowMs: number): void {
  if ((!net.active && !net.reeling && !net.recoiling) || net.points.length < 2) return
  const warn = net.tensionRatio >= NET_WARN_RATIO || net.recoiling
  const flash = warn && Math.sin(nowMs * 0.026) > 0

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.beginPath()
  ctx.moveTo(net.points[0].x, net.points[0].y)
  for (let i = 1; i < net.points.length; i++) {
    ctx.lineTo(net.points[i].x, net.points[i].y)
  }
  ctx.strokeStyle = flash
    ? 'rgba(255, 59, 48, 0.88)'
    : warn
      ? 'rgba(255, 107, 53, 0.88)'
      : net.upgradedVisual
        ? 'rgba(255, 243, 161, 0.9)'
        : 'rgba(205, 244, 255, 0.88)'
  ctx.lineWidth = net.upgradedVisual ? 16 : 12
  ctx.stroke()

  ctx.setLineDash([7, 6])
  ctx.strokeStyle = flash ? '#FFF2B2' : net.upgradedVisual ? '#FFA726' : '#52BAE6'
  ctx.lineWidth = 3.5
  ctx.stroke()
  ctx.setLineDash([])

  for (let i = 1; i < net.points.length; i += 2) {
    const pt = net.points[i]
    ctx.fillStyle = warn ? '#FF5252' : net.upgradedVisual ? '#FFD15C' : '#FFFFFF'
    ctx.strokeStyle = '#0B2239'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

function drawWoodenTrayBase(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  accent: string,
  label: string,
): void {
  ctx.save()
  ctx.fillStyle = 'rgba(10, 26, 44, 0.28)'
  ctx.beginPath()
  ctx.ellipse(x, y + 8, r + 3, r * 0.66 + 3, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#6E421E'
  ctx.beginPath()
  ctx.ellipse(x, y + 4, r, r * 0.64, 0, 0, Math.PI * 2)
  ctx.fill()

  const rimGrad = ctx.createLinearGradient(x - r, y - r * 0.6, x + r, y + r * 0.6)
  rimGrad.addColorStop(0, '#DFAF7C')
  rimGrad.addColorStop(1, '#AC733E')
  ctx.fillStyle = rimGrad
  ctx.beginPath()
  ctx.ellipse(x, y, r, r * 0.62, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = accent
  ctx.stroke()

  ctx.fillStyle = 'rgba(247, 251, 255, 0.78)'
  ctx.beginPath()
  ctx.ellipse(x, y, r * 0.68, r * 0.42, 0, 0, Math.PI * 2)
  ctx.fill()

  drawRoundedRect(ctx, x - 28, y + r * 0.6 + 4, 56, 19, 8)
  ctx.fillStyle = 'rgba(11, 34, 57, 0.84)'
  ctx.fill()
  ctx.fillStyle = '#F4FAFF'
  ctx.font = 'bold 12px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(label, x, y + r * 0.6 + 17)
  ctx.restore()
}

function drawLockedFrostVeil(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save()
  const cx = x + w * 0.5
  const cy = y + h * 0.5
  const mist = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(w, h) * 0.58)
  mist.addColorStop(0, 'rgba(218, 240, 255, 0.22)')
  mist.addColorStop(0.75, 'rgba(205, 232, 248, 0.1)')
  mist.addColorStop(1, 'rgba(205, 232, 248, 0)')
  ctx.fillStyle = mist
  drawRoundedRect(ctx, x, y, w, h, 36)
  ctx.fill()
  ctx.restore()
}

export function renderWorldGroundLayer(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  sprites: SpriteCache,
  nowMs: number,
): void {
  const hasMap = drawWorldBackdropAndSky(ctx, sprites, nowMs)

  // world-map-base 未就绪时才画矢量底板；就绪后直接透出手绘木栈道，未解锁区仅叠柔霜轮廓
  if (!hasMap) {
    drawPlankDeckFallback(ctx, 370, 215, 520, 412, false)
    drawPlankDeckFallback(ctx, 360, 740, 565, 430, !world.unlocks.zone2Gate)
    drawPlankDeckFallback(ctx, 360, 1295, 565, 455, !world.unlocks.zone3Gate)
  } else {
    if (!world.unlocks.zone2Gate) drawLockedFrostVeil(ctx, 385, 760, 520, 390)
    if (!world.unlocks.zone3Gate) drawLockedFrostVeil(ctx, 385, 1315, 520, 410)
  }

  drawRiverWaterFx(ctx, world, hasMap)

  // 游泳冰川银鱼
  const fishImg = sprites.get('fish-silver')
  for (const f of world.fishes) {
    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.rotate(2.35 + Math.sin(f.phase) * 0.12)
    ctx.scale(f.size, f.size)
    if (fishImg) {
      ctx.drawImage(fishImg, -18, -18, 36, 36)
    } else {
      ctx.fillStyle = '#B8E8FF'
      ctx.beginPath()
      ctx.ellipse(0, 0, 14, 6.5, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // 立体木质料理台托盘（二/三区解锁后显示，避免未解锁区出现空白圆盘）
  drawWoodenTrayBase(ctx, Z1_OUTPUT_PAD_POS.x, Z1_OUTPUT_PAD_POS.y, 38, '#6EC2E8', '鱼排台')
  if (world.unlocks.zone2Gate) {
    drawWoodenTrayBase(ctx, Z2_INPUT_PAD_POS.x, Z2_INPUT_PAD_POS.y, 34, '#FF9636', '投鱼排')
    drawWoodenTrayBase(ctx, Z2_OUTPUT_PAD_POS.x, Z2_OUTPUT_PAD_POS.y, 34, '#FFD15C', '金鱼汤')
  }
  if (world.unlocks.zone3Gate) {
    drawWoodenTrayBase(ctx, Z3_INPUT_PAD_POS.x, Z3_INPUT_PAD_POS.y, 34, '#FF7B29', '烤料台')
    drawWoodenTrayBase(ctx, Z3_OUTPUT_PAD_POS.x, Z3_OUTPUT_PAD_POS.y, 34, '#FFB84D', '烤鱼串')
  }

  // 传送带
  const beltMap = new Map(world.belts.map((b) => [b.id, b.scrollOffset]))
  if (world.unlocks.z1Belt) {
    drawCurvedBelt(ctx, Z1_OUTPUT_PAD_POS.x + 28, Z1_OUTPUT_PAD_POS.y + 18, 760, 390, Z1_DESK_POS.x - 42, Z1_DESK_POS.y, beltMap.get('z1_belt') ?? 0)
  }
  if (world.unlocks.z2FeedBelt) {
    drawCurvedBelt(ctx, Z1_OUTPUT_PAD_POS.x - 10, Z1_OUTPUT_PAD_POS.y + 34, 520, 620, Z2_INPUT_PAD_POS.x, Z2_INPUT_PAD_POS.y - 26, beltMap.get('z2_feed_belt') ?? 0)
  }
  if (world.unlocks.z2ServeBelt) {
    drawCurvedBelt(ctx, Z2_OUTPUT_PAD_POS.x + 28, Z2_OUTPUT_PAD_POS.y + 6, 780, 995, Z2_DESK_POS.x - 42, Z2_DESK_POS.y, beltMap.get('z2_serve_belt') ?? 0)
  }
  if (world.unlocks.z3FeedBelt) {
    drawCurvedBelt(ctx, Z1_OUTPUT_PAD_POS.x - 24, Z1_OUTPUT_PAD_POS.y + 34, 395, 960, Z3_INPUT_PAD_POS.x, Z3_INPUT_PAD_POS.y - 26, beltMap.get('z3_feed_belt') ?? 0)
  }
  if (world.unlocks.z3ServeBelt) {
    drawCurvedBelt(ctx, Z3_OUTPUT_PAD_POS.x + 28, Z3_OUTPUT_PAD_POS.y + 6, 780, 1560, Z3_DESK_POS.x - 42, Z3_DESK_POS.y, beltMap.get('z3_serve_belt') ?? 0)
  }

  // 暖金灯笼柔和光晕（贴合手绘栈道灯柱位置，不叠生硬矢量灯杆）
  drawWarmHalo(ctx, 648, 222, 72, nowMs)
  drawWarmHalo(ctx, 968, 352, 70, nowMs)
  drawWarmHalo(ctx, 585, 925, 86, nowMs)
  drawWarmHalo(ctx, 585, 1490, 86, nowMs)

  // 双开木门与木栅栏
  drawDoubleGate(ctx, ZONE2_FENCE_Y, ZONE2_GATE_X, world.zone2GateOpen)
  drawDoubleGate(ctx, ZONE3_FENCE_Y, ZONE3_GATE_X, world.zone3GateOpen)

  // 地面交互解锁踩垫
  for (const pad of world.pads) {
    if (pad.requires) {
      const req = world.pads.find((p) => p.id === pad.requires)
      if (!req || !req.unlocked) continue
    }
    drawUpgradePad(ctx, pad, nowMs)
  }

  // 左右木桩发光入水提示环
  ctx.fillStyle = 'rgba(123, 231, 255, 0.34)'
  ctx.beginPath()
  ctx.arc(LEFT_STAKE_POS.x, LEFT_STAKE_POS.y, 24, 0, Math.PI * 2)
  ctx.arc(RIGHT_STAKE_POS.x, RIGHT_STAKE_POS.y, 24, 0, Math.PI * 2)
  ctx.fill()

  drawNetLine(ctx, world.hero.net, nowMs)
  for (const w of world.workers) {
    if (w.active) drawNetLine(ctx, w.net, nowMs)
  }
}
