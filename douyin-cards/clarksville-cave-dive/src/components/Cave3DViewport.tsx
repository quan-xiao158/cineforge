import { Canvas } from '@tarojs/components'
import Taro, { useDidHide, useReady, useUnload } from '@tarojs/taro'
import type { MiniappRuntimeApi } from '@open-dy/threejs'
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { clamp, stepDive3D, type DiveMoveInput, type DiveState } from '@/game/dive-engine'
import { createCaveThree, type CanvasInfo, type CaveThreeHandle } from '@/lib/cave-three'

export interface Cave3DViewportProps {
  simRef: MutableRefObject<DiveState>
  inputRef: MutableRefObject<DiveMoveInput>
  phase: 'prep' | 'diving' | 'summary'
  paused: boolean
  onHudSync: () => void
  onDiveFinished: () => void
  onHaptic?: (kind: 'light' | 'medium') => void
}

const CANVAS_ID = 'cave-webgl-canvas'
const CANVAS_SELECTOR = `#${CANVAS_ID}`
const LOOK_SENSITIVITY = 0.0052
const PITCH_LIMIT_RAD = 0.95
const HUD_SYNC_INTERVAL_MS = 180
const MAX_QUERY_RETRIES = 8
const QUERY_RETRY_DELAY_MS = 150
const LAYOUT_SETTLE_DELAY_MS = 120

type RawTouch = {
  identifier?: number
  x?: number
  y?: number
  clientX?: number
  clientY?: number
  pageX?: number
  pageY?: number
}

type RawTouchEvent = {
  touches?: RawTouch[]
  changedTouches?: RawTouch[]
}

function getTouchCoords(touch: RawTouch): { x: number; y: number } | null {
  const x =
    typeof touch.clientX === 'number'
      ? touch.clientX
      : typeof touch.x === 'number'
        ? touch.x
        : typeof touch.pageX === 'number'
          ? touch.pageX
          : null
  const y =
    typeof touch.clientY === 'number'
      ? touch.clientY
      : typeof touch.y === 'number'
        ? touch.y
        : typeof touch.pageY === 'number'
          ? touch.pageY
          : null
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null
  }
  return { x, y }
}

function findTouchById(list: RawTouch[] | undefined, targetId: number): RawTouch | null {
  if (!Array.isArray(list)) return null
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (typeof item?.identifier === 'number' && item.identifier === targetId) {
      return item
    }
  }
  return null
}

export function Cave3DViewport({
  simRef,
  inputRef,
  phase,
  paused,
  onHudSync,
  onDiveFinished,
  onHaptic,
}: Cave3DViewportProps) {
  const activeRef = useRef(true)
  const handleRef = useRef<CaveThreeHandle | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const phaseRef = useRef(phase)
  const pausedRef = useRef(paused)
  const onHudSyncRef = useRef(onHudSync)
  const onDiveFinishedRef = useRef(onDiveFinished)
  const onHapticRef = useRef(onHaptic)
  const lastHudSyncMsRef = useRef(0)

  // Explicit null check everywhere because touch identifier 0 is valid on mobile!
  const activeTouchIdRef = useRef<number | null>(null)
  const lastTouchPosRef = useRef<{ x: number; y: number } | null>(null)

  const clearLookTouch = useCallback(() => {
    activeTouchIdRef.current = null
    lastTouchPosRef.current = null
  }, [])

  useEffect(() => {
    phaseRef.current = phase
    clearLookTouch()
  }, [phase, clearLookTouch])

  useEffect(() => {
    pausedRef.current = paused
    if (paused) {
      clearLookTouch()
    }
  }, [paused, clearLookTouch])

  useEffect(() => {
    onHudSyncRef.current = onHudSync
  }, [onHudSync])

  useEffect(() => {
    onDiveFinishedRef.current = onDiveFinished
  }, [onDiveFinished])

  useEffect(() => {
    onHapticRef.current = onHaptic
  }, [onHaptic])

  const syncCanvasSize = useCallback(() => {
    if (!activeRef.current || !handleRef.current) return
    const query = Taro.createSelectorQuery()
    query.select(CANVAS_SELECTOR).fields({ node: true, rect: true, size: true })
    query.exec((results) => {
      if (!activeRef.current || !handleRef.current) return
      const info = results?.[0] as CanvasInfo | undefined
      if (info && info.width > 0 && info.height > 0) {
        handleRef.current.setSize(info)
      }
    })
  }, [])

  const initScene = useCallback((attempt: number) => {
    if (!activeRef.current || handleRef.current) return
    const query = Taro.createSelectorQuery()
    query.select(CANVAS_SELECTOR).fields({ node: true, rect: true, size: true })
    query.exec((results) => {
      if (!activeRef.current || handleRef.current) return
      const canvasInfo = results?.[0] as CanvasInfo | undefined
      if (!canvasInfo?.node || !(canvasInfo.width > 0 && canvasInfo.height > 0)) {
        if (attempt < MAX_QUERY_RETRIES) {
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null
            initScene(attempt + 1)
          }, QUERY_RETRY_DELAY_MS)
        } else {
          console.warn('[cave-three] #cave-webgl-canvas missing or zero-sized after retries')
        }
        return
      }

      handleRef.current = createCaveThree(Taro as unknown as MiniappRuntimeApi, canvasInfo, {
        getState: () => simRef.current,
        getPhase: () => phaseRef.current,
        getPaused: () => pausedRef.current,
        onTick: (dtSec, nowMs) => {
          const state = simRef.current
          if (phaseRef.current !== 'diving' || pausedRef.current || state.activeEvent) {
            return
          }
          const majorChange = stepDive3D(state, inputRef.current, dtSec, onHapticRef.current)
          if (majorChange && state.phase === 'summary') {
            lastHudSyncMsRef.current = nowMs
            clearLookTouch()
            onDiveFinishedRef.current()
            return
          }
          if (state.activeEvent) {
            clearLookTouch()
          }
          if (majorChange || nowMs - lastHudSyncMsRef.current >= HUD_SYNC_INTERVAL_MS) {
            lastHudSyncMsRef.current = nowMs
            onHudSyncRef.current()
          }
        },
      })

      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null
        syncCanvasSize()
      }, LAYOUT_SETTLE_DELAY_MS)
    })
  }, [clearLookTouch, inputRef, simRef, syncCanvasSize])

  useReady(() => {
    activeRef.current = true
    initScene(0)
  })

  useDidHide(() => {
    clearLookTouch()
  })

  useUnload(() => {
    activeRef.current = false
    clearLookTouch()
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
    if (settleTimerRef.current !== null) {
      clearTimeout(settleTimerRef.current)
      settleTimerRef.current = null
    }
    handleRef.current?.dispose()
    handleRef.current = null
  })

  const canLook = useCallback(() => {
    return (
      phaseRef.current === 'diving' &&
      !pausedRef.current &&
      simRef.current.activeEvent === null
    )
  }, [simRef])

  const handleTouchStart = useCallback(
    (e: unknown) => {
      if (!canLook()) {
        clearLookTouch()
        return
      }
      if (activeTouchIdRef.current !== null) return
      const ev = e as RawTouchEvent
      const first = ev?.changedTouches?.[0] ?? ev?.touches?.[0]
      if (!first || typeof first.identifier !== 'number') return
      const coords = getTouchCoords(first)
      if (!coords) return
      activeTouchIdRef.current = first.identifier
      lastTouchPosRef.current = coords
    },
    [canLook, clearLookTouch],
  )

  const handleTouchMove = useCallback(
    (e: unknown) => {
      if (!canLook()) {
        clearLookTouch()
        return
      }
      const activeId = activeTouchIdRef.current
      const prev = lastTouchPosRef.current
      if (activeId === null || prev === null) return
      const ev = e as RawTouchEvent
      const matched = findTouchById(ev?.touches, activeId) ?? findTouchById(ev?.changedTouches, activeId)
      if (!matched) return
      const coords = getTouchCoords(matched)
      if (!coords) return

      const dx = coords.x - prev.x
      const dy = coords.y - prev.y
      lastTouchPosRef.current = coords

      // dive-engine convention: yaw=0 faces -Z, +yaw turns LEFT; +pitch tilts UP.
      // Drag right (dx > 0) turns right -> yaw decreases.
      // Drag up (dy < 0) looks up -> pitch increases.
      simRef.current.yaw -= dx * LOOK_SENSITIVITY
      simRef.current.pitch = clamp(
        simRef.current.pitch - dy * LOOK_SENSITIVITY,
        -PITCH_LIMIT_RAD,
        PITCH_LIMIT_RAD,
      )
    },
    [canLook, clearLookTouch, simRef],
  )

  const handleTouchEndOrCancel = useCallback(
    (e: unknown) => {
      const activeId = activeTouchIdRef.current
      if (activeId === null) return
      const ev = e as RawTouchEvent
      const ended = findTouchById(ev?.changedTouches, activeId)
      if (ended !== null || !findTouchById(ev?.touches, activeId)) {
        clearLookTouch()
      }
    },
    [clearLookTouch],
  )

  return (
    <Canvas
      id={CANVAS_ID}
      type="webgl"
      disableScroll
      className="h-full w-full"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEndOrCancel}
      onTouchCancel={handleTouchEndOrCancel}
    />
  )
}
