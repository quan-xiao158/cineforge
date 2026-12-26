import { Canvas } from '@tarojs/components'
import Taro, { useReady, useUnload } from '@tarojs/taro'
import type { MiniappRuntimeApi } from '@open-dy/threejs'
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { getCaveMap, type CaveMapId } from '@/game/cave-maps'
import { stepDive3D, type DiveMoveInput, type DiveState } from '@/game/dive-engine'
import { createCaveThree, type CanvasInfo, type CaveThreeHandle } from '@/lib/cave-three'

export interface Cave3DViewportProps {
  simRef: MutableRefObject<DiveState>
  inputRef: MutableRefObject<DiveMoveInput>
  mapId: CaveMapId
  phase: 'prep' | 'diving' | 'summary'
  paused: boolean
  onHudSync: () => void
  onDiveFinished: () => void
  onHaptic?: (kind: 'light' | 'medium') => void
}

const CANVAS_ID = 'cave-webgl-canvas'
const CANVAS_SELECTOR = `#${CANVAS_ID}`
const HUD_SYNC_INTERVAL_MS = 180
const MAX_QUERY_RETRIES = 8
const QUERY_RETRY_DELAY_MS = 150
const LAYOUT_SETTLE_DELAY_MS = 120

export function Cave3DViewport({
  simRef,
  inputRef,
  mapId,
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

  const mapIdRef = useRef(mapId)
  const phaseRef = useRef(phase)
  const pausedRef = useRef(paused)
  const onHudSyncRef = useRef(onHudSync)
  const onDiveFinishedRef = useRef(onDiveFinished)
  const onHapticRef = useRef(onHaptic)
  const lastHudSyncMsRef = useRef(0)

  useEffect(() => {
    mapIdRef.current = mapId
    handleRef.current?.setMap(getCaveMap(mapId))
  }, [mapId])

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
            console.warn('[cave-three] #cave-webgl-canvas missing or zero-sized after retries')
          }
          return
        }

        handleRef.current = createCaveThree(Taro as unknown as MiniappRuntimeApi, canvasInfo, {
          initialMap: getCaveMap(mapIdRef.current),
          getState: () => simRef.current,
          getPhase: () => phaseRef.current,
          getPaused: () => pausedRef.current,
          onTick: (dtSec, nowMs) => {
            const state = simRef.current
            if (phaseRef.current !== 'diving' || pausedRef.current) {
              return
            }
            const majorChange = stepDive3D(state, inputRef.current, dtSec, onHapticRef.current)
            if (majorChange && state.phase === 'summary') {
              lastHudSyncMsRef.current = nowMs
              onDiveFinishedRef.current()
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
