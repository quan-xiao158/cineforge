import { Canvas } from '@tarojs/components'
import Taro, { useReady, useUnload } from '@tarojs/taro'
import type { MiniappRuntimeApi } from '@open-dy/threejs'
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { stepTrek3D, type TrekMoveInput, type TrekState } from '@/game/trek-engine'
import { createAotaiThree, type AotaiThreeHandle, type CanvasInfo } from '@/lib/aotai-three'

export interface Aotai3DViewportProps {
  simRef: MutableRefObject<TrekState>
  inputRef: MutableRefObject<TrekMoveInput>
  phase: 'prep' | 'trekking' | 'summary'
  paused: boolean
  onHudSync: () => void
  onTrekFinished: () => void
  onHaptic?: (kind: 'light' | 'medium') => void
}

const CANVAS_ID = 'aotai-webgl-canvas'
const CANVAS_SELECTOR = `#${CANVAS_ID}`
const HUD_SYNC_INTERVAL_MS = 180
const MAX_QUERY_RETRIES = 8
const QUERY_RETRY_DELAY_MS = 150
const LAYOUT_SETTLE_DELAY_MS = 120

export function Aotai3DViewport({
  simRef,
  inputRef,
  phase,
  paused,
  onHudSync,
  onTrekFinished,
  onHaptic,
}: Aotai3DViewportProps) {
  const activeRef = useRef(true)
  const handleRef = useRef<AotaiThreeHandle | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const phaseRef = useRef(phase)
  const pausedRef = useRef(paused)
  const onHudSyncRef = useRef(onHudSync)
  const onTrekFinishedRef = useRef(onTrekFinished)
  const onHapticRef = useRef(onHaptic)
  const lastHudSyncMsRef = useRef(0)

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    onHudSyncRef.current = onHudSync
  }, [onHudSync])

  useEffect(() => {
    onTrekFinishedRef.current = onTrekFinished
  }, [onTrekFinished])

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

  const initScene = useCallback(
    (attempt: number) => {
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
            console.warn('[aotai-three] #aotai-webgl-canvas missing or zero-sized after retries')
          }
          return
        }

        handleRef.current = createAotaiThree(Taro as unknown as MiniappRuntimeApi, canvasInfo, {
          getState: () => simRef.current,
          getPhase: () => phaseRef.current,
          getPaused: () => pausedRef.current,
          onTick: (dtSec, nowMs) => {
            const state = simRef.current
            if (phaseRef.current !== 'trekking' || pausedRef.current) {
              return
            }
            const majorChange = stepTrek3D(state, inputRef.current, dtSec, onHapticRef.current)
            if (majorChange && state.phase === 'summary') {
              lastHudSyncMsRef.current = nowMs
              onTrekFinishedRef.current()
              return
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
    },
    [inputRef, simRef, syncCanvasSize],
  )

  useReady(() => {
    activeRef.current = true
    initScene(0)
  })

  useUnload(() => {
    activeRef.current = false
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

  return <Canvas id={CANVAS_ID} type="webgl" disableScroll className="h-full w-full" />
}
