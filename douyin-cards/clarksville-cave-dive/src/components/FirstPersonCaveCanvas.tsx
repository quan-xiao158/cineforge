import { Canvas, Image, View } from '@tarojs/components'
import Taro, { useDidHide, useDidShow, useUnload } from '@tarojs/taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CAVE_ASSETS } from '@/assets/manifest'
import { getSegmentByProgress } from '@/game/cave-data'
import type { DiveState } from '@/game/dive-engine'

interface CaveCanvasProps {
  simRef: React.MutableRefObject<DiveState>
  active: boolean
  sceneKey: keyof typeof CAVE_ASSETS
  progressPct: number
  visibility: number
  warmth: number
  airPct: number
  lightSource: 'main' | 'backup' | 'glowstick' | 'none'
  direction: 'outbound' | 'return'
  hovering: boolean
  speedMode: 'slow' | 'normal' | 'fast'
}

type Bubble = {
  x: number
  y: number
  r: number
  vy: number
  wobble: number
  phase: number
  alpha: number
}

type SiltPuff = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  alpha: number
  life: number
  maxLife: number
}

type DustMote = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  r: number
}

type CancelFn = () => void

type CanvasNodeLike = {
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D | null
  requestAnimationFrame?: (cb: (time: number) => void) => number
  cancelAnimationFrame?: (id: number) => void
}

const LOGICAL_W = 390
const LOGICAL_H = 844

const SCENE_ORDER: Array<keyof typeof CAVE_ASSETS> = [
  'sceneLakeSump',
  'sceneSqueeze',
  'scenePauleySilt',
  'sceneCathedral',
]

export function FirstPersonCaveCanvas({
  simRef,
  active,
  sceneKey,
  visibility,
  warmth,
  airPct,
  lightSource,
  direction,
  hovering,
  speedMode,
}: CaveCanvasProps) {
  const [canvasReady, setCanvasReady] = useState(false)
  const canvasRef = useRef<CanvasNodeLike | null>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const hiddenRef = useRef(false)
  const disposedRef = useRef(false)
  const activeRef = useRef(active)
  activeRef.current = active

  const initEpochRef = useRef(0)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loopTicketRef = useRef(0)
  const cancelFrameRef = useRef<CancelFn | null>(null)
  const prevTimeRef = useRef<number | null>(null)
  const swimTimeRef = useRef(0)
  const tunnelOffsetRef = useRef(0)
  const bubbleTimerRef = useRef(0)

  const bubblesRef = useRef<Bubble[]>([])
  const siltRef = useRef<SiltPuff[]>([])
  const motesRef = useRef<DustMote[]>([])

  // Seed initial floating cave motes once
  if (motesRef.current.length === 0) {
    for (let i = 0; i < 42; i++) {
      motesRef.current.push({
        x: Math.random() * LOGICAL_W,
        y: Math.random() * LOGICAL_H,
        z: 0.25 + Math.random() * 0.9,
        vx: (Math.random() - 0.5) * 6,
        vy: (Math.random() - 0.5) * 4,
        r: 0.8 + Math.random() * 2.1,
      })
    }
  }

  const stopLoop = useCallback(() => {
    loopTicketRef.current += 1
    if (cancelFrameRef.current) {
      const fn = cancelFrameRef.current
      cancelFrameRef.current = null
      fn()
    }
    prevTimeRef.current = null
  }, [])

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  const scheduleNext = useCallback(
    (ticket: number, callback: (now: number) => void) => {
      if (hiddenRef.current || disposedRef.current || loopTicketRef.current !== ticket) {
        return
      }
      const node = canvasRef.current
      if (
        node &&
        typeof node.requestAnimationFrame === 'function' &&
        typeof node.cancelAnimationFrame === 'function'
      ) {
        const id = node.requestAnimationFrame((t: number) => {
          if (loopTicketRef.current !== ticket) return
          cancelFrameRef.current = null
          callback(typeof t === 'number' && Number.isFinite(t) ? t : Date.now())
        })
        cancelFrameRef.current = () => {
          try {
            node.cancelAnimationFrame?.(id)
          } catch {
            // ignore stale node cancel
          }
        }
        return
      }
      if (
        typeof requestAnimationFrame === 'function' &&
        typeof cancelAnimationFrame === 'function'
      ) {
        const id = requestAnimationFrame((t: number) => {
          if (loopTicketRef.current !== ticket) return
          cancelFrameRef.current = null
          callback(typeof t === 'number' && Number.isFinite(t) ? t : Date.now())
        })
        cancelFrameRef.current = () => {
          try {
            cancelAnimationFrame(id)
          } catch {
            // ignore stale cancel
          }
        }
        return
      }
      const tid = setTimeout(() => {
        if (loopTicketRef.current !== ticket) return
        cancelFrameRef.current = null
        callback(Date.now())
      }, 33)
      cancelFrameRef.current = () => {
        clearTimeout(tid)
      }
    },
    [],
  )

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, dt: number) => {
      const state = simRef.current
      const w = LOGICAL_W
      const h = LOGICAL_H
      ctx.clearRect(0, 0, w, h)

      const isMoving =
        state.phase === 'diving' &&
        !state.paused &&
        !state.activeEvent &&
        !state.hovering
      const speedMult = !isMoving
        ? 0.08
        : state.speedMode === 'slow'
          ? 0.55
          : state.speedMode === 'normal'
            ? 1.0
            : 1.85
      const dirSign = state.direction === 'outbound' ? 1 : -1

      swimTimeRef.current += dt * (isMoving ? speedMult : 0.45)
      tunnelOffsetRef.current =
        (tunnelOffsetRef.current + dt * speedMult * 0.42 * dirSign + 100) % 1

      const t = swimTimeRef.current
      const seg = getSegmentByProgress(state.progressPct)
      const squeeze = seg.squeezeFactor
      const visRatio = Math.max(0, Math.min(1, state.visibility / 100))
      const airRatio = Math.max(0, Math.min(1, state.airBar / Math.max(1, state.maxAirBar)))
      const warmthRatio = Math.max(0, Math.min(1, state.warmth / 100))

      // Subtle headlamp sway mimicking real head-mounted/hand-held cave diving light
      const beamCx = w * 0.5 + Math.sin(t * 1.15) * (isMoving ? 22 : 9)
      const beamCy = h * 0.47 + Math.cos(t * 1.8) * (isMoving ? 14 : 6)

      // 1. Dynamic rock-arch depth rings rushing past edges (reinforces 1st-person speed & squeeze)
      const ringCount = 5
      for (let i = 0; i < ringCount; i++) {
        const zRaw = (i / ringCount + (dirSign > 0 ? tunnelOffsetRef.current : 1 - tunnelOffsetRef.current)) % 1
        // 0 = deep vanish center, 1 = close foreground passing diver
        const z = zRaw * zRaw
        const rx = w * (0.14 + z * 0.62) * (1 - squeeze * 0.14)
        const ry = h * (0.1 + z * 0.54) * (1 - squeeze * 0.34)
        const ringAlpha = z * (1 - z) * (0.48 + squeeze * 0.25)
        if (ringAlpha <= 0.02) continue

        ctx.save()
        ctx.strokeStyle = `rgba(4, 12, 16, ${ringAlpha.toFixed(3)})`
        ctx.lineWidth = 10 + z * (26 + squeeze * 18)
        ctx.beginPath()
        // Slightly jagged limestone ellipse using simple vertex loop
        const segs = 16
        for (let k = 0; k <= segs; k++) {
          const ang = (k / segs) * Math.PI * 2
          const jag = 1 + 0.08 * Math.sin(ang * 3 + i * 2.1) + 0.05 * Math.cos(ang * 5 - i)
          const px = w * 0.5 + Math.cos(ang) * rx * jag
          const py = h * 0.47 + Math.sin(ang) * ry * jag
          if (k === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.closePath()
        ctx.stroke()
        ctx.restore()
      }

      // 2. 3D-perspective industrial yellow guideline rope fading naturally into deep tunnel mist
      const ropeStartX = w * 0.5 + Math.sin(t * 0.9) * 14
      const ropeStartY = h * 0.95
      const ropeCtrlX = w * 0.455 + Math.sin(t * 0.7) * 7
      const ropeCtrlY = h * 0.73
      const ropeEndX = beamCx * 0.58 + w * 0.5 * 0.42
      const ropeEndY = h * 0.5
      const ropeAlpha = Math.max(0.28, visRatio * 0.95)
      if (state.inventory.reel > 0) {
        ctx.save()
        const glowGrad = ctx.createLinearGradient(ropeStartX, ropeStartY, ropeEndX, ropeEndY)
        glowGrad.addColorStop(0, `rgba(245, 196, 81, ${(ropeAlpha * 0.3).toFixed(3)})`)
        glowGrad.addColorStop(0.55, `rgba(245, 196, 81, ${(ropeAlpha * 0.16).toFixed(3)})`)
        glowGrad.addColorStop(1, 'rgba(245, 196, 81, 0)')
        ctx.strokeStyle = glowGrad
        ctx.lineWidth = 10
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(ropeStartX, ropeStartY)
        ctx.quadraticCurveTo(ropeCtrlX, ropeCtrlY, ropeEndX, ropeEndY)
        ctx.stroke()

        const lineGrad = ctx.createLinearGradient(ropeStartX, ropeStartY, ropeEndX, ropeEndY)
        lineGrad.addColorStop(0, `rgba(255, 214, 78, ${ropeAlpha.toFixed(3)})`)
        lineGrad.addColorStop(0.62, `rgba(245, 196, 81, ${(ropeAlpha * 0.72).toFixed(3)})`)
        lineGrad.addColorStop(1, 'rgba(200, 178, 92, 0)')
        ctx.strokeStyle = lineGrad
        ctx.lineWidth = 3.0
        ctx.beginPath()
        ctx.moveTo(ropeStartX, ropeStartY)
        ctx.quadraticCurveTo(ropeCtrlX, ropeCtrlY, ropeEndX, ropeEndY)
        ctx.stroke()

        // Braided nylon cord texture dashes moving along the guideline
        ctx.setLineDash([7, 9])
        ctx.lineDashOffset = (dirSign > 0 ? -tunnelOffsetRef.current : tunnelOffsetRef.current) * 80
        ctx.strokeStyle = `rgba(255, 244, 184, ${(ropeAlpha * 0.55).toFixed(3)})`
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.moveTo(ropeStartX, ropeStartY)
        ctx.quadraticCurveTo(ropeCtrlX, ropeCtrlY, ropeEndX, ropeEndY)
        ctx.stroke()
        ctx.setLineDash([])

        // Glowing directional arrow markers moving along the guideline
        const arrowCount = 2
        for (let a = 0; a < arrowCount; a++) {
          const prog = (a / arrowCount + tunnelOffsetRef.current) % 1
          const s = 1 - prog
          const u = prog
          const inv = 1 - u
          const qx = inv * inv * ropeStartX + 2 * inv * u * ropeCtrlX + u * u * ropeEndX
          const qy = inv * inv * ropeStartY + 2 * inv * u * ropeCtrlY + u * u * ropeEndY
          const sz = 4 + s * 9
          if (qy < h * 0.57 || qy > h * 0.89) continue
          ctx.fillStyle =
            state.direction === 'return'
              ? `rgba(46, 230, 214, ${(ropeAlpha * s * 0.92).toFixed(3)})`
              : `rgba(232, 248, 250, ${(ropeAlpha * s * 0.78).toFixed(3)})`
          ctx.beginPath()
          if (state.direction === 'return') {
            ctx.moveTo(qx, qy - sz)
            ctx.lineTo(qx - sz * 0.68, qy + sz * 0.6)
            ctx.lineTo(qx + sz * 0.68, qy + sz * 0.6)
          } else {
            ctx.moveTo(qx, qy + sz)
            ctx.lineTo(qx - sz * 0.68, qy - sz * 0.6)
            ctx.lineTo(qx + sz * 0.68, qy - sz * 0.6)
          }
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }

      // 3. Swirling tan-brown calcium Silt-out clouds (escalates dramatically as visibility drops)
      const siltIntensity = Math.max(0, 1 - visRatio)
      if (state.siltKickIntensity > 0.22 || siltIntensity > 0.12) {
        const spawnRate = (state.siltKickIntensity * 1.4 + siltIntensity * 1.1) * seg.siltVolatility
        if (Math.random() < spawnRate * dt * 8 && siltRef.current.length < 28) {
          siltRef.current.push({
            x: w * (0.1 + Math.random() * 0.8),
            y: h * (0.72 + Math.random() * 0.26),
            vx: (Math.random() - 0.5) * 34,
            vy: -(16 + Math.random() * 34),
            r: 42 + Math.random() * 76,
            alpha: 0.14 + siltIntensity * 0.24,
            life: 0,
            maxLife: 2.2 + Math.random() * 2.2,
          })
        }
      }
      for (let i = siltRef.current.length - 1; i >= 0; i--) {
        const p = siltRef.current[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          siltRef.current.splice(i, 1)
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.r += dt * 14
        const lifeT = p.life / p.maxLife
        const a = p.alpha * Math.sin(lifeT * Math.PI)
        const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r)
        grad.addColorStop(0, `rgba(138, 121, 90, ${a.toFixed(3)})`)
        grad.addColorStop(0.55, `rgba(92, 82, 62, ${(a * 0.55).toFixed(3)})`)
        grad.addColorStop(1, 'rgba(54, 48, 38, 0)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
      if (siltIntensity > 0.2) {
        ctx.fillStyle = `rgba(104, 92, 68, ${((siltIntensity - 0.2) * 0.58).toFixed(3)})`
        ctx.fillRect(0, 0, w, h)
      }

      // 4. Floating cave water particulates catching headlamp beam
      ctx.save()
      for (const m of motesRef.current) {
        m.x += (m.vx + Math.sin(t + m.z * 5) * 4) * dt
        m.y += (m.vy - (isMoving ? speedMult * 12 * m.z : 2) * dirSign) * dt
        if (m.y < 0) m.y += h
        if (m.y > h) m.y -= h
        if (m.x < 0) m.x += w
        if (m.x > w) m.x -= w
        const dx = m.x - beamCx
        const dy = m.y - beamCy
        const dist = Math.sqrt(dx * dx + dy * dy)
        const lightBoost = Math.max(0, 1 - dist / 200)
        const baseA = 0.05 + lightBoost * 0.42
        ctx.fillStyle =
          state.lightSource === 'glowstick'
            ? `rgba(116, 255, 174, ${baseA.toFixed(3)})`
            : `rgba(218, 246, 250, ${baseA.toFixed(3)})`
        ctx.beginPath()
        ctx.arc(m.x, m.y, m.r * (0.7 + lightBoost * 0.35), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()

      // 5. Feathered Volumetric Headlamp Cone + Deep Cave Darkness Vignette (zero hard polygon edges!)
      const beamRadius =
        state.lightSource === 'main'
          ? 265 * (0.55 + visRatio * 0.45)
          : state.lightSource === 'backup'
            ? 185 * (0.55 + visRatio * 0.45)
            : state.lightSource === 'glowstick'
              ? 155
              : 70
      const outerDarkness =
        state.lightSource === 'main'
          ? 0.66
          : state.lightSource === 'backup'
            ? 0.8
            : state.lightSource === 'glowstick'
              ? 0.84
              : 0.94

      const vig = ctx.createRadialGradient(
        beamCx,
        beamCy,
        beamRadius * 0.14,
        beamCx,
        beamCy,
        beamRadius * 1.5,
      )
      if (state.lightSource === 'glowstick') {
        vig.addColorStop(0, 'rgba(64, 240, 150, 0.20)')
        vig.addColorStop(0.45, 'rgba(14, 58, 44, 0.28)')
        vig.addColorStop(1, `rgba(2, 8, 10, ${outerDarkness})`)
      } else {
        vig.addColorStop(0, 'rgba(206, 248, 255, 0.18)')
        vig.addColorStop(0.32, 'rgba(18, 52, 62, 0.08)')
        vig.addColorStop(0.7, `rgba(4, 14, 18, ${(outerDarkness * 0.65).toFixed(3)})`)
        vig.addColorStop(1, `rgba(2, 8, 12, ${outerDarkness})`)
      }
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, w, h)

      // Soft ambient light hotspot blooming deep into the cave archway (feather-soft radial falloff)
      if (state.lightSource === 'main' || state.lightSource === 'backup') {
        const hot = ctx.createRadialGradient(
          beamCx + 8,
          beamCy - 6,
          6,
          beamCx + 18,
          beamCy + 32,
          beamRadius * 0.82,
        )
        hot.addColorStop(0, 'rgba(218, 250, 255, 0.16)')
        hot.addColorStop(0.42, 'rgba(116, 212, 228, 0.07)')
        hot.addColorStop(1, 'rgba(12, 42, 52, 0)')
        ctx.fillStyle = hot
        ctx.fillRect(0, 0, w, h)
      }

      // 6. Subtle organic exhaled exhaust bubbles along left/right periphery (never blocking center tunnel!)
      const breathInterval = state.hovering
        ? 1.9
        : state.speedMode === 'fast'
          ? 0.55
          : state.speedMode === 'normal'
            ? 1.15
            : 1.45
      bubbleTimerRef.current += dt
      if (bubbleTimerRef.current >= breathInterval && bubblesRef.current.length < 18) {
        bubbleTimerRef.current = 0
        const burst = state.speedMode === 'fast' ? 3 : 2
        const side = Math.random() < 0.5 ? -1 : 1
        for (let b = 0; b < burst; b++) {
          const baseX = side < 0 ? w * (0.1 + Math.random() * 0.2) : w * (0.7 + Math.random() * 0.2)
          bubblesRef.current.push({
            x: baseX,
            y: h * (0.78 + Math.random() * 0.14),
            r: 2.2 + Math.random() * 4.5,
            vy: 56 + Math.random() * 48,
            wobble: 8 + Math.random() * 12,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.22 + Math.random() * 0.24,
          })
        }
      }
      ctx.save()
      for (let i = bubblesRef.current.length - 1; i >= 0; i--) {
        const b = bubblesRef.current[i]
        b.y -= b.vy * dt
        b.phase += dt * 4.2
        b.x += Math.sin(b.phase) * b.wobble * dt
        b.r += dt * 0.7
        if (b.y < 80) {
          bubblesRef.current.splice(i, 1)
          continue
        }
        const bg = ctx.createRadialGradient(
          b.x - b.r * 0.3,
          b.y - b.r * 0.3,
          b.r * 0.1,
          b.x,
          b.y,
          b.r,
        )
        bg.addColorStop(0, `rgba(240, 252, 255, ${(b.alpha * 0.85).toFixed(3)})`)
        bg.addColorStop(0.55, `rgba(170, 232, 244, ${(b.alpha * 0.18).toFixed(3)})`)
        bg.addColorStop(1, `rgba(210, 246, 252, ${(b.alpha * 0.55).toFixed(3)})`)
        ctx.fillStyle = bg
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()

      // 7. Hypothermia icy cyan edge haze when warmth < 50%
      if (warmthRatio < 0.5) {
        const frostA = ((0.5 - warmthRatio) / 0.5) * 0.34
        const fg = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.24, w * 0.5, h * 0.5, h * 0.64)
        fg.addColorStop(0, 'rgba(90, 210, 255, 0)')
        fg.addColorStop(1, `rgba(96, 200, 255, ${frostA.toFixed(3)})`)
        ctx.fillStyle = fg
        ctx.fillRect(0, 0, w, h)
      }

      // 8. Low-oxygen pulsing warning vignette when air < 30%
      if (airRatio < 0.3) {
        const pulse = 0.55 + 0.45 * Math.sin(t * 6.5)
        const redA = ((0.3 - airRatio) / 0.3) * 0.34 * pulse
        const rg = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.26, w * 0.5, h * 0.5, h * 0.62)
        rg.addColorStop(0, 'rgba(248, 113, 113, 0)')
        rg.addColorStop(1, `rgba(239, 68, 68, ${redA.toFixed(3)})`)
        ctx.fillStyle = rg
        ctx.fillRect(0, 0, w, h)
      }

      // 9. Ultra-soft diving mask peripheral falloff (replaces thick uniform stroke)
      const maskRim = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.34, w * 0.5, h * 0.48, h * 0.58)
      maskRim.addColorStop(0, 'rgba(0, 0, 0, 0)')
      maskRim.addColorStop(0.75, 'rgba(2, 8, 11, 0.24)')
      maskRim.addColorStop(1, 'rgba(2, 7, 10, 0.72)')
      ctx.fillStyle = maskRim
      ctx.fillRect(0, 0, w, h)
    },
    [simRef],
  )

  const startLoop = useCallback(() => {
    if (hiddenRef.current || disposedRef.current || !ctxRef.current) return
    stopLoop()
    const ticket = loopTicketRef.current
    prevTimeRef.current = null
    // Render one immediate frame right away so screen is never empty
    drawFrame(ctxRef.current, 0.016)
    const tick = (now: number) => {
      if (hiddenRef.current || disposedRef.current || loopTicketRef.current !== ticket) {
        return
      }
      const ctx = ctxRef.current
      if (!ctx) return
      const prev = prevTimeRef.current
      const dt = prev === null ? 0.016 : Math.min(0.06, Math.max(0.008, (now - prev) / 1000))
      prevTimeRef.current = now
      drawFrame(ctx, dt)
      scheduleNext(ticket, tick)
    }
    scheduleNext(ticket, tick)
  }, [drawFrame, scheduleNext, stopLoop])

  const initCanvas = useCallback(
    (attempt = 0) => {
      if (hiddenRef.current || disposedRef.current || !activeRef.current) return
      clearRetry()
      const epoch = initEpochRef.current
      try {
        const query = Taro.createSelectorQuery()
        query.select('#cave-pov-canvas').fields({ node: true, size: true })
        query.exec((results: unknown[]) => {
          if (hiddenRef.current || disposedRef.current || initEpochRef.current !== epoch) {
            return
          }
          const info = results?.[0] as { node?: CanvasNodeLike; width?: number; height?: number } | undefined
          const node = info?.node
          if (!node) {
            if (attempt < 10) {
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null
                initCanvas(attempt + 1)
              }, 160)
            }
            return
          }
          const ctx = node.getContext('2d')
          if (!ctx) {
            if (attempt < 10) {
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null
                initCanvas(attempt + 1)
              }, 160)
            }
            return
          }
          node.width = LOGICAL_W
          node.height = LOGICAL_H
          canvasRef.current = node
          ctxRef.current = ctx
          setCanvasReady(true)
          startLoop()
        })
      } catch {
        if (attempt < 10) {
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null
            initCanvas(attempt + 1)
          }, 200)
        }
      }
    },
    [clearRetry, startLoop],
  )

  useEffect(() => {
    disposedRef.current = false
    if (active) {
      initEpochRef.current += 1
      initCanvas(0)
    }
    return () => {
      stopLoop()
      clearRetry()
    }
  }, [active, clearRetry, initCanvas, stopLoop])

  useDidHide(() => {
    if (hiddenRef.current) return
    hiddenRef.current = true
    initEpochRef.current += 1
    clearRetry()
    stopLoop()
    canvasRef.current = null
    ctxRef.current = null
    setCanvasReady(false)
    console.info('[cave-canvas] paused on hide')
  })

  useDidShow(() => {
    if (!hiddenRef.current && ctxRef.current) return
    hiddenRef.current = false
    if (activeRef.current && !disposedRef.current) {
      initEpochRef.current += 1
      initCanvas(0)
      console.info('[cave-canvas] resumed on show')
    }
  })

  useUnload(() => {
    disposedRef.current = true
    initEpochRef.current += 1
    clearRetry()
    stopLoop()
    canvasRef.current = null
    ctxRef.current = null
  })

  // CSS swim motion class gives native GPU smoothness even alongside Canvas 2D FX
  const motionClass = hovering
    ? 'cave-scene-img is-hover'
    : direction === 'return'
      ? speedMode === 'fast'
        ? 'cave-scene-img is-return-fast'
        : 'cave-scene-img is-return'
      : speedMode === 'fast'
        ? 'cave-scene-img is-swim-fast'
        : speedMode === 'slow'
          ? 'cave-scene-img is-swim-slow'
          : 'cave-scene-img is-swim'

  const darknessFallbackOpacity =
    lightSource === 'main' ? 0.34 : lightSource === 'backup' ? 0.5 : lightSource === 'glowstick' ? 0.6 : 0.84
  const siltFallbackOpacity = Math.max(0, (100 - visibility) / 100) * 0.52
  const frostFallbackOpacity = warmth < 45 ? ((45 - warmth) / 45) * 0.4 : 0
  const airAlertOpacity = airPct < 30 ? ((30 - airPct) / 30) * 0.38 : 0

  return (
    <View className="absolute inset-0 z-0 overflow-hidden bg-[#030a0d]">
      {SCENE_ORDER.map((key) => (
        <Image
          key={key}
          src={CAVE_ASSETS[key]}
          mode="aspectFill"
          className={`cave-scene-img ${motionClass} ${sceneKey === key ? 'is-visible' : 'is-hidden'}`}
        />
      ))}

      <View
        className="absolute inset-0 z-10 transition-opacity duration-300"
        style={{
          opacity: canvasReady ? 0.16 : 1,
          backgroundImage: `radial-gradient(circle at 50% 47%, rgba(186,242,250,0.08) 0%, rgba(7,22,28,${darknessFallbackOpacity}) 62%, rgba(2,8,12,0.92) 100%)`,
          pointerEvents: 'none',
        }}
      />

      {!canvasReady ? (
        <View
          className="absolute inset-0 z-10 bg-[#6b5d44]"
          style={{ opacity: siltFallbackOpacity, pointerEvents: 'none' }}
        />
      ) : null}
      {frostFallbackOpacity > 0 ? (
        <View
          className="absolute inset-0 z-10"
          style={{
            opacity: frostFallbackOpacity,
            backgroundImage:
              'radial-gradient(circle at 50% 50%, rgba(90,210,255,0) 48%, rgba(80,196,255,0.8) 100%)',
            pointerEvents: 'none',
          }}
        />
      ) : null}
      {airAlertOpacity > 0 ? (
        <View
          className="cave-pulse absolute inset-0 z-10"
          style={{
            opacity: airAlertOpacity,
            backgroundImage:
              'radial-gradient(circle at 50% 50%, rgba(248,113,113,0) 52%, rgba(239,68,68,0.8) 100%)',
            pointerEvents: 'none',
          }}
        />
      ) : null}

      <Canvas
        id="cave-pov-canvas"
        type="2d"
        className="absolute inset-0 z-20 h-full w-full"
        style={{ pointerEvents: 'none' }}
      />
    </View>
  )
}
