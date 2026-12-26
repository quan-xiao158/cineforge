import { WORLD_HEIGHT, WORLD_WIDTH } from '@/game/constants'
import type { SpriteCache } from '@/game/sprite-cache'

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

export function drawWarmHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  nowMs: number,
): void {
  const pulse = 0.88 + Math.sin(nowMs * 0.005 + x * 0.02) * 0.12
  const r = radius * pulse
  const halo = ctx.createRadialGradient(x, y, 4, x, y, r)
  halo.addColorStop(0, 'rgba(255, 208, 102, 0.36)')
  halo.addColorStop(0.5, 'rgba(255, 152, 56, 0.14)')
  halo.addColorStop(1, 'rgba(255, 152, 56, 0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

export function drawWorldBackdropAndSky(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteCache,
  nowMs: number,
): boolean {
  const mapImg = sprites.get('world-map-base')

  // 底色铺满全视野，防止缩放/边界露底
  const baseGrad = ctx.createLinearGradient(0, -680, 0, WORLD_HEIGHT + 360)
  baseGrad.addColorStop(0, '#0B2239')
  baseGrad.addColorStop(0.2, '#1C4E78')
  baseGrad.addColorStop(0.35, '#CEE8FA')
  baseGrad.addColorStop(1, '#A6CCE6')
  ctx.fillStyle = baseGrad
  ctx.fillRect(-360, -680, WORLD_WIDTH + 720, WORLD_HEIGHT + 1040)

  if (mapImg) {
    const mapX = -40
    const mapY = -180
    const mapW = WORLD_WIDTH + 80
    const mapH = WORLD_HEIGHT + 240

    // 主体 2.5D 手绘三区极地地形底图（100% 透出，无色块遮挡）
    ctx.drawImage(mapImg, mapX, mapY, mapW, mapH)

    // 顶部无缝倒影延展 + 极光夜空柔羽化遮罩（彻底消除胶囊栏下方水平接缝，托住顶栏 HUD）
    ctx.save()
    ctx.translate(0, mapY * 2)
    ctx.scale(1, -1)
    ctx.drawImage(mapImg, mapX, mapY, mapW, mapH)
    ctx.restore()

    // 顶部极光夜空柔羽化遮罩（实色 #071628 彻底覆盖顶部状态栏与接缝区，平滑渐隐至手绘冰原）
    const topScrim = ctx.createLinearGradient(0, -680, 0, 80)
    topScrim.addColorStop(0, '#071628')
    topScrim.addColorStop(0.42, '#091C32')
    topScrim.addColorStop(0.64, 'rgba(11, 34, 57, 0.86)')
    topScrim.addColorStop(0.84, 'rgba(15, 48, 82, 0.32)')
    topScrim.addColorStop(1, 'rgba(15, 48, 82, 0)')
    ctx.fillStyle = topScrim
    ctx.fillRect(-360, -680, WORLD_WIDTH + 720, 760)

    // 顶部轻柔极光微光带
    const aurora = ctx.createLinearGradient(0, -520, WORLD_WIDTH, -220)
    aurora.addColorStop(0, 'rgba(46, 229, 139, 0.14)')
    aurora.addColorStop(0.5, 'rgba(116, 232, 255, 0.22)')
    aurora.addColorStop(1, 'rgba(46, 229, 139, 0.08)')
    ctx.fillStyle = aurora
    ctx.beginPath()
    ctx.moveTo(-260, -450)
    ctx.quadraticCurveTo(360, -540 + Math.sin(nowMs * 0.0012) * 16, 880, -390)
    ctx.lineTo(WORLD_WIDTH + 300, -310)
    ctx.lineTo(WORLD_WIDTH + 300, -170)
    ctx.lineTo(-260, -170)
    ctx.closePath()
    ctx.fill()

    return true
  }

  return false
}

export function drawPlankDeckFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  locked: boolean,
): void {
  ctx.save()
  drawRoundedRect(ctx, x, y + 10, w, h, 24)
  ctx.fillStyle = locked ? 'rgba(42, 66, 90, 0.38)' : '#6B4223'
  ctx.fill()

  drawRoundedRect(ctx, x, y, w, h, 24)
  ctx.fillStyle = locked ? '#AEC8DC' : '#C9935D'
  ctx.fill()
  ctx.strokeStyle = locked ? '#6F92AE' : '#7B4E29'
  ctx.lineWidth = 3.5
  ctx.stroke()
  ctx.restore()
}
