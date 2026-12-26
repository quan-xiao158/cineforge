import Taro, { useDidHide, useDidShow, useReady } from '@tarojs/taro'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { PointerPoint } from '@/lib/pointer'

export const GAME_ONE_SCREEN_CLASS = 'game-one-screen'
export const GAME_STAGE_CLASS = 'game-stage'
export const GAME_CANVAS_FILL_CLASS = 'game-canvas-fill'
export const GAME_OVERLAY_PASSTHROUGH_CLASS = 'game-overlay-pass-through'
export const GAME_OVERLAY_INTERACTIVE_CLASS = 'game-overlay-interactive'

export type CanvasRect = {
  left: number
  top: number
  width: number
  height: number
}

export type Canvas2DOptions = {
  canvasId: string
  logicalWidth: number
  fallbackLogicalHeight?: number
  visible?: boolean
  ready?: boolean
  retryLimit?: number
  retryDelayMs?: number
}

export function toCanvasPoint(
  point: PointerPoint,
  rect: CanvasRect,
  logicalWidth: number,
  logicalHeight: number,
) {
  const safeW = rect.width > 0 ? rect.width : logicalWidth
  const safeH = rect.height > 0 ? rect.height : logicalHeight
  return {
    x: ((point.clientX - rect.left) / safeW) * logicalWidth,
    y: ((point.clientY - rect.top) / safeH) * logicalHeight,
  }
}

/**
 * 页面顶层可见性追踪 Hook（必须在所有条件渲染 gate 之前调用）。
 */
export function useGameVisibility(initialVisible = true) {
  const [visible, setVisible] = useState<boolean>(initialVisible)
  const visibleRef = useRef<boolean>(initialVisible)

  useDidShow(() => {
    if (!visibleRef.current) {
      console.log('[CanvasLifecycle] page didShow -> visible=true')
    }
    visibleRef.current = true
    setVisible(true)
  })

  useDidHide(() => {
    if (visibleRef.current) {
      console.log('[CanvasLifecycle] page didHide -> visible=false')
    }
    visibleRef.current = false
    setVisible(false)
  })

  return { visible, visibleRef }
}

/**
 * 完整生命周期 Canvas 2D Hook：
 * - 动态等比 logicalHeight = Math.round(logicalWidth * (rect.height / rect.width))
 * - hide 时立即失效旧 query/retry、清空旧 canvas/ctx、置 canvasReady=false
 * - show 时幂等重查 node/ctx/rect 并递增 canvasVersion，通知业务层重建纹理与首帧
 * - initEpochRef + disposedRef 防异步回写
 */
export function useCanvas2D(options: Canvas2DOptions) {
  const {
    canvasId,
    logicalWidth,
    fallbackLogicalHeight = 1334,
    visible = true,
    ready = true,
    retryLimit = 10,
    retryDelayMs = 140,
  } = options

  const canvasRef = useRef<any>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const canvasRectRef = useRef<CanvasRect>({
    left: 0,
    top: 0,
    width: logicalWidth,
    height: fallbackLogicalHeight,
  })
  const logicalHeightRef = useRef<number>(fallbackLogicalHeight)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const initEpochRef = useRef<number>(0)
  const disposedRef = useRef<boolean>(false)
  const visibleRef = useRef<boolean>(visible)
  const readyRef = useRef<boolean>(ready)
  const pageReadyRef = useRef<boolean>(false)
  const inFlightRef = useRef<boolean>(false)

  const [canvasReady, setCanvasReady] = useState(false)
  const [canvasInitFailed, setCanvasInitFailed] = useState(false)
  const [canvasVersion, setCanvasVersion] = useState(0)
  const [logicalHeight, setLogicalHeight] = useState(fallbackLogicalHeight)

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  const invalidateCanvas = useCallback((reason: string) => {
    clearRetryTimer()
    initEpochRef.current += 1
    inFlightRef.current = false
    canvasRef.current = null
    ctxRef.current = null
    setCanvasReady(false)
    console.log(`[CanvasLifecycle] invalidateCanvas (${reason}) epoch=${initEpochRef.current}`)
  }, [clearRetryTimer])

  const initCanvas = useCallback(
    (force = false) => {
      if (disposedRef.current || !visibleRef.current || !readyRef.current) return
      if (!force && (ctxRef.current || inFlightRef.current)) return

      clearRetryTimer()
      initEpochRef.current += 1
      const epoch = initEpochRef.current
      inFlightRef.current = true

      const attemptQuery = (attempt: number) => {
        if (disposedRef.current || !visibleRef.current || !readyRef.current || epoch !== initEpochRef.current) {
          inFlightRef.current = false
          return
        }

        const query = Taro.createSelectorQuery()
        query.select(`#${canvasId}`).fields({ node: true, size: true })
        query.select(`#${canvasId}`).boundingClientRect()
        query.exec((res: any[]) => {
          if (disposedRef.current || !visibleRef.current || !readyRef.current || epoch !== initEpochRef.current) {
            return
          }

          const canvasInfo = res?.[0]
          const rect = res?.[1]
          const canvas = canvasInfo?.node
          const rectW = Number(rect?.width || canvasInfo?.width || 0)
          const rectH = Number(rect?.height || canvasInfo?.height || 0)

          const scheduleRetry = () => {
            if (attempt >= retryLimit) {
              inFlightRef.current = false
              setCanvasInitFailed(true)
              return
            }
            retryTimerRef.current = setTimeout(() => {
              retryTimerRef.current = null
              attemptQuery(attempt + 1)
            }, retryDelayMs)
          }

          if (!canvas || rectW <= 0 || rectH <= 0) {
            scheduleRetry()
            return
          }

          const ctx = canvas.getContext('2d')
          if (!ctx) {
            scheduleRetry()
            return
          }

          const nextLogicalH = Math.max(900, Math.round(logicalWidth * (rectH / rectW)))
          canvas.width = logicalWidth
          canvas.height = nextLogicalH

          canvasRef.current = canvas
          ctxRef.current = ctx
          logicalHeightRef.current = nextLogicalH
          canvasRectRef.current = {
            left: Number(rect?.left || 0),
            top: Number(rect?.top || 0),
            width: rectW,
            height: rectH,
          }
          inFlightRef.current = false
          setLogicalHeight(nextLogicalH)
          setCanvasInitFailed(false)
          setCanvasReady(true)
          setCanvasVersion((v) => v + 1)
          console.log(`[CanvasLifecycle] canvas ready ${logicalWidth}x${nextLogicalH} (rect ${Math.round(rectW)}x${Math.round(rectH)})`)
        })
      }

      attemptQuery(0)
    },
    [canvasId, clearRetryTimer, logicalWidth, retryDelayMs, retryLimit],
  )

  useReady(() => {
    pageReadyRef.current = true
    if (visibleRef.current && readyRef.current) {
      initCanvas(false)
    }
  })

  useEffect(() => {
    const prevVisible = visibleRef.current
    const prevReady = readyRef.current
    visibleRef.current = visible
    readyRef.current = ready

    if (!visible || !ready) {
      if (prevVisible && prevReady) {
        invalidateCanvas(!visible ? 'hide' : 'unmounted-stage')
      } else {
        clearRetryTimer()
        initEpochRef.current += 1
        inFlightRef.current = false
      }
      return
    }

    if (!ctxRef.current) {
      initCanvas(false)
    }
  }, [visible, ready, initCanvas, invalidateCanvas, clearRetryTimer])

  useEffect(() => {
    disposedRef.current = false
    return () => {
      disposedRef.current = true
      clearRetryTimer()
      initEpochRef.current += 1
      inFlightRef.current = false
      canvasRef.current = null
      ctxRef.current = null
    }
  }, [clearRetryTimer])

  return {
    canvasRef,
    ctxRef,
    canvasRectRef,
    logicalHeightRef,
    logicalHeight,
    canvasReady,
    canvasInitFailed,
    canvasVersion,
    initCanvas,
    invalidateCanvas,
  }
}

/**
 * 三级成对可取消帧调度器（支持 hide 停帧、frameTicket 先验归属校验、句柄 0 有效）。
 */
export function useFrameScheduler(visible: boolean, canvasRef: { current: any }) {
  const visibleRef = useRef<boolean>(visible)
  const disposedRef = useRef<boolean>(false)
  const frameTicketRef = useRef<number>(0)
  const cancelPendingRef = useRef<(() => void) | null>(null)

  const cancelScheduledFrame = useCallback(() => {
    frameTicketRef.current += 1
    const cancel = cancelPendingRef.current
    cancelPendingRef.current = null
    if (cancel) {
      try {
        cancel()
      } catch {
        // 忽略已销毁画布节点的取消异常
      }
    }
  }, [])

  const scheduleNextFrame = useCallback(
    (callback: (timeMs: number) => void) => {
      if (disposedRef.current || !visibleRef.current) return
      cancelScheduledFrame()
      const ticket = frameTicketRef.current

      const invoke = (timeMs: number) => {
        if (disposedRef.current || !visibleRef.current || ticket !== frameTicketRef.current) {
          return
        }
        cancelPendingRef.current = null
        callback(typeof timeMs === 'number' && Number.isFinite(timeMs) ? timeMs : Date.now())
      }

      const canvas = canvasRef.current
      if (
        canvas &&
        typeof canvas.requestAnimationFrame === 'function' &&
        typeof canvas.cancelAnimationFrame === 'function'
      ) {
        const handle = canvas.requestAnimationFrame(invoke)
        if (handle !== null && handle !== undefined) {
          cancelPendingRef.current = () => {
            canvas.cancelAnimationFrame(handle)
          }
          return
        }
      }

      if (
        typeof requestAnimationFrame === 'function' &&
        typeof cancelAnimationFrame === 'function'
      ) {
        const handle = requestAnimationFrame(invoke)
        if (handle !== null && handle !== undefined) {
          cancelPendingRef.current = () => {
            cancelAnimationFrame(handle)
          }
          return
        }
      }

      const timerId = setTimeout(() => invoke(Date.now()), 16)
      cancelPendingRef.current = () => {
        clearTimeout(timerId)
      }
    },
    [cancelScheduledFrame, canvasRef],
  )

  useEffect(() => {
    visibleRef.current = visible
    if (!visible) {
      cancelScheduledFrame()
    }
  }, [visible, cancelScheduledFrame])

  useEffect(() => {
    disposedRef.current = false
    return () => {
      disposedRef.current = true
      cancelScheduledFrame()
    }
  }, [cancelScheduledFrame])

  return {
    scheduleNextFrame,
    cancelScheduledFrame,
  }
}
