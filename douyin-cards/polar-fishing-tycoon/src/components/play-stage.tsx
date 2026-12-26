import { Canvas, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ShiftSummary } from '@/components/settlement-view'
import { JOYSTICK_MAX_RADIUS, LOGICAL_WIDTH } from '@/game/constants'
import { renderGameWorld } from '@/game/renderer-fx'
import { stepWorld } from '@/game/simulation'
import { createCanvasSpriteCache, type SpriteCache } from '@/game/sprite-cache'
import type { CameraFocusMode, GameHudSnapshot, GameWorld } from '@/game/types'
import {
  createGameWorld,
  extractSaveFromWorld,
  getHudSnapshot,
  shiftWorldTimestamps,
} from '@/game/world-init'
import {
  GAME_CANVAS_FILL_CLASS,
  GAME_OVERLAY_INTERACTIVE_CLASS,
  GAME_OVERLAY_PASSTHROUGH_CLASS,
  toCanvasPoint,
  useCanvas2D,
  useFrameScheduler,
} from '@/lib/canvas-game'
import { getPointerPoint } from '@/lib/pointer'
import type { TycoonSave } from '@/lib/storage'

interface PlayStageProps {
  visible: boolean
  save: TycoonSave
  onPersistSave: (next: TycoonSave) => void
  onFinishShift: (summary: ShiftSummary, nextSave: TycoonSave) => void
  onExitHome: (nextSave: TycoonSave) => void
  onFirstFrameReady: () => void
}

const CANVAS_ID = 'polar-fishing-canvas'

export function PlayStage({
  visible,
  save,
  onPersistSave,
  onFinishShift,
  onExitHome,
  onFirstFrameReady,
}: PlayStageProps) {
  const worldRef = useRef<GameWorld>(createGameWorld(save, Date.now()))
  const spriteCacheRef = useRef<SpriteCache | null>(null)
  const pausedAtMsRef = useRef<number | null>(null)
  const firstFrameReportedRef = useRef<boolean>(false)
  const isPausedRef = useRef<boolean>(false)

  const [isPaused, setIsPaused] = useState(false)
  const [hasTouched, setHasTouched] = useState(false)
  const [hud, setHud] = useState<GameHudSnapshot>(() => getHudSnapshot(worldRef.current))

  useEffect(() => {
    isPausedRef.current = isPaused
  }, [isPaused])

  const {
    canvasRef,
    ctxRef,
    canvasRectRef,
    logicalHeightRef,
    logicalHeight,
    canvasReady,
    canvasInitFailed,
    canvasVersion,
    initCanvas,
  } = useCanvas2D({
    canvasId: CANVAS_ID,
    logicalWidth: LOGICAL_WIDTH,
    fallbackLogicalHeight: 1334,
    visible,
    ready: true,
  })

  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler(visible && !isPaused, canvasRef)

  const flushSaveIfDirty = useCallback(() => {
    const world = worldRef.current
    if (!world.dirtySave) return
    world.dirtySave = false
    const next = extractSaveFromWorld(world)
    world.baseSave = next
    onPersistSave(next)
  }, [onPersistSave])

  // 记录隐藏/暂停起点，并在隐藏时立即释放旧纹理与归零摇杆
  useEffect(() => {
    const effectivelyPaused = !visible || isPaused
    if (effectivelyPaused) {
      if (pausedAtMsRef.current === null) {
        pausedAtMsRef.current = Date.now()
      }
      worldRef.current.joystick.active = false
      worldRef.current.joystick.magnitude = 0
      if (!visible && spriteCacheRef.current) {
        spriteCacheRef.current.dispose()
        spriteCacheRef.current = null
      }
      flushSaveIfDirty()
    }
  }, [visible, isPaused, flushSaveIfDirty])

  // 核心 Canvas 2D 恢复、纹理重建与唯一渲染循环
  useEffect(() => {
    if (!canvasReady || !ctxRef.current || !canvasRef.current) return

    // 按 canvasVersion 重建精灵纹理（旧 Canvas 被回收后旧图片不可复用）
    if (!spriteCacheRef.current || spriteCacheRef.current.epoch !== canvasVersion) {
      if (spriteCacheRef.current) {
        spriteCacheRef.current.dispose()
      }
      spriteCacheRef.current = createCanvasSpriteCache(canvasRef.current, canvasVersion, () => {
        const ctx = ctxRef.current
        const cache = spriteCacheRef.current
        if (ctx && cache && visible && isPausedRef.current) {
          renderGameWorld(ctx, worldRef.current, cache, LOGICAL_WIDTH, logicalHeightRef.current, Date.now())
        }
      })
    }

    // 墙钟时间补偿：仅在真正恢复运行时平移一次
    if (visible && !isPaused && pausedAtMsRef.current !== null) {
      const deltaPause = Date.now() - pausedAtMsRef.current
      pausedAtMsRef.current = null
      shiftWorldTimestamps(worldRef.current, deltaPause)
    }

    let active = true
    let previousFrameTime: number | null = null
    let hudTimer = 0
    let saveTimer = 0

    const render = (nowMs: number) => {
      const ctx = ctxRef.current
      const cache = spriteCacheRef.current
      if (!ctx || !cache) return
      renderGameWorld(ctx, worldRef.current, cache, LOGICAL_WIDTH, logicalHeightRef.current, nowMs)
      if (!firstFrameReportedRef.current) {
        firstFrameReportedRef.current = true
        onFirstFrameReady()
      }
    }

    const frame = (timeMs: number) => {
      if (!active || !ctxRef.current || !visible || isPausedRef.current) return
      const dt = previousFrameTime === null ? 0 : Math.min(Math.max(0, (timeMs - previousFrameTime) / 1000), 0.05)
      previousFrameTime = timeMs

      const wallNow = Date.now()
      stepWorld(worldRef.current, dt, wallNow)
      render(wallNow)

      hudTimer += dt
      if (hudTimer >= 0.14) {
        hudTimer = 0
        setHud(getHudSnapshot(worldRef.current))
      }

      saveTimer += dt
      if (saveTimer >= 1.8) {
        saveTimer = 0
        flushSaveIfDirty()
      }

      scheduleNextFrame(frame)
    }

    // 恢复首帧立即重绘（暂停态也清晰可见）
    render(Date.now())
    if (visible && !isPaused) {
      scheduleNextFrame(frame)
    }

    return () => {
      active = false
      cancelScheduledFrame()
    }
  }, [
    canvasReady,
    canvasVersion,
    visible,
    isPaused,
    canvasRef,
    ctxRef,
    logicalHeightRef,
    scheduleNextFrame,
    cancelScheduledFrame,
    flushSaveIfDirty,
    onFirstFrameReady,
  ])

  useEffect(() => {
    return () => {
      if (spriteCacheRef.current) {
        spriteCacheRef.current.dispose()
        spriteCacheRef.current = null
      }
      flushSaveIfDirty()
    }
  }, [flushSaveIfDirty])

  const handleTouchStart = useCallback((e: any) => {
    if (isPausedRef.current) return
    setHasTouched(true)
    const pt = getPointerPoint(e)
    if (!pt) return
    const c = toCanvasPoint(pt, canvasRectRef.current, LOGICAL_WIDTH, logicalHeightRef.current)
    const joy = worldRef.current.joystick
    joy.active = true
    joy.originX = c.x
    joy.originY = c.y
    joy.currX = c.x
    joy.currY = c.y
    joy.dx = 0
    joy.dy = 0
    joy.magnitude = 0
  }, [canvasRectRef, logicalHeightRef])

  const handleTouchMove = useCallback((e: any) => {
    if (isPausedRef.current) return
    const joy = worldRef.current.joystick
    if (!joy.active) return
    const pt = getPointerPoint(e)
    if (!pt) return
    const c = toCanvasPoint(pt, canvasRectRef.current, LOGICAL_WIDTH, logicalHeightRef.current)
    const rx = c.x - joy.originX
    const ry = c.y - joy.originY
    const d = Math.sqrt(rx * rx + ry * ry)
    const clamped = Math.min(JOYSTICK_MAX_RADIUS, d)
    const nx = d > 0.001 ? rx / d : 0
    const ny = d > 0.001 ? ry / d : 0
    joy.currX = joy.originX + nx * clamped
    joy.currY = joy.originY + ny * clamped
    joy.dx = nx
    joy.dy = ny
    joy.magnitude = clamped / JOYSTICK_MAX_RADIUS
  }, [canvasRectRef, logicalHeightRef])

  const handleTouchEnd = useCallback(() => {
    const joy = worldRef.current.joystick
    joy.active = false
    joy.dx = 0
    joy.dy = 0
    joy.magnitude = 0
  }, [])

  const setCameraFocus = (mode: CameraFocusMode) => {
    worldRef.current.camera.focusMode = mode
    setHud(getHudSnapshot(worldRef.current))
  }

  const handleTriggerSettlement = () => {
    const w = worldRef.current
    const nextSave = extractSaveFromWorld(w)
    w.baseSave = nextSave
    w.dirtySave = false
    onFinishShift(
      {
        earnedCash: w.sessionEarnedCash,
        currentCash: w.cash,
        fishCaught: w.sessionFishCaught,
        steaksServed: w.sessionSteaksServed,
        soupsServed: w.sessionSoupsServed,
        skewersServed: w.sessionSkewersServed,
        zone2Unlocked: w.unlocks.zone2Gate,
        zone3Unlocked: w.unlocks.zone3Gate,
        automationCompleted: w.automationCompleted,
      },
      nextSave,
    )
  }

  const handleReturnHome = () => {
    const w = worldRef.current
    const nextSave = extractSaveFromWorld(w)
    w.baseSave = nextSave
    w.dirtySave = false
    onExitHome(nextSave)
  }

  return (
    <>
      {/* 满屏 Canvas 2D 底层舞台（位于 CustomNavSpace 后方铺满 100vw x 100vh） */}
      <View className="absolute inset-0 z-0">
        <Canvas
          id={CANVAS_ID}
          type="2d"
          width={String(LOGICAL_WIDTH)}
          height={String(logicalHeight)}
          className={GAME_CANVAS_FILL_CLASS}
          style={{ pointerEvents: !isPaused ? 'auto' : 'none' }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        />
      </View>

      {/* 顶部轻量悬浮 HUD（全容器事件透传，仅按钮可点 >= 44x44px，紧贴 CustomNavSpace 下沿） */}
      <View className={`${GAME_OVERLAY_PASSTHROUGH_CLASS} relative z-20 flex flex-col px-3`}>
        <View className="mt-1 flex items-center justify-between gap-2">
            {/* 左上：绿钞 + 携带摘要 */}
            <View className="polar-hud-frost flex items-center gap-3 rounded-full px-3.5 py-2">
              <View className="flex items-baseline gap-1">
                <Text className="text-xs text-[#A9D2EA]">绿钞</Text>
                <Text className="polar-font-num text-base font-extrabold text-[#2EE58B]">{hud.cash}</Text>
              </View>
              <Text className="polar-font-num text-xs text-[#FF9636]">排 {hud.steaks}</Text>
              {hud.zone2Unlocked ? (
                <Text className="polar-font-num text-xs text-[#FFD15C]">汤 {hud.soups}</Text>
              ) : null}
              {hud.zone3Unlocked ? (
                <Text className="polar-font-num text-xs text-[#FF7B54]">串 {hud.skewers}</Text>
              ) : null}
            </View>

            {/* 右上：暂停控制 */}
            <View
              className={`${GAME_OVERLAY_INTERACTIVE_CLASS} polar-hud-frost flex items-center justify-center rounded-full px-3.5`}
              style={{ minWidth: '52px', minHeight: '44px' }}
              onClick={() => setIsPaused((p) => !p)}
            >
              <Text className="text-xs font-bold text-[#F4FAFF]">{isPaused ? '继续' : '菜单'}</Text>
            </View>
          </View>

          {/* 快捷视角切换胶囊（跟随 / Z1 / Z2 / Z3 / 全景） */}
          <View className="mt-2 flex flex-row items-center gap-1.5">
            {(
              [
                { key: 'follow', label: '跟随', locked: false },
                { key: 'z1', label: 'Z1 渔场', locked: false },
                { key: 'z2', label: 'Z2 鱼汤', locked: !hud.zone2Unlocked },
                { key: 'z3', label: 'Z3 烧烤', locked: !hud.zone3Unlocked },
                { key: 'all', label: '全景', locked: false },
              ] as const
            ).map((btn) => {
              const active = hud.focusMode === btn.key
              return (
                <View
                  key={btn.key}
                  className={`${GAME_OVERLAY_INTERACTIVE_CLASS} flex items-center justify-center rounded-full px-2.5 ${
                    active ? 'bg-[#FF9636]' : 'polar-hud-frost'
                  }`}
                  style={{ minWidth: '44px', minHeight: '44px', opacity: btn.locked && !active ? 0.72 : 1 }}
                  onClick={() => setCameraFocus(btn.key)}
                >
                  <Text className={`text-xs font-bold ${active ? 'text-[#1D1206]' : 'text-[#F4FAFF]'}`}>
                    {btn.label}
                  </Text>
                </View>
              )
            })}
          </View>
        </View>

        {/* 底部操作轻提示胶囊（首次滑动后淡出消失） */}
        {!hasTouched && !isPaused ? (
          <View className={`${GAME_OVERLAY_PASSTHROUGH_CLASS} absolute inset-x-0 bottom-7 z-20 flex items-center justify-center px-6`}>
            <View className="polar-hud-frost rounded-full px-4 py-2">
              <Text className="text-xs font-semibold text-[#F4FAFF]">
                按住屏幕任意位置滑动，控制渔夫下水拉网
              </Text>
            </View>
          </View>
        ) : null}

        {/* 画布初始化失败重试浮层 */}
        {canvasInitFailed ? (
          <View className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B2239]/90 px-6">
            <Text className="text-base font-bold text-[#F4FAFF]">极地冰河画布初始化超时</Text>
            <View
              className="polar-cta-warm mt-4 flex items-center justify-center rounded-xl px-6 py-3"
              style={{ minHeight: '44px' }}
              onClick={() => initCanvas(true)}
            >
              <Text className="text-sm font-bold text-[#1D1206]">重新加载画布</Text>
            </View>
          </View>
        ) : null}

        {/* 暂停/收工弹窗 */}
        {isPaused ? (
          <View className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#071829]/82 px-8">
            <View className="polar-card-glass w-full max-w-xs rounded-2xl p-5">
              <Text className="block text-center text-lg font-extrabold text-[#F4FAFF]">渔场经营暂停</Text>
              <Text className="mt-1 block text-center text-xs text-[#A9D2EA]">
                进度已自动存档 · 已建成设施 {hud.unlockedCount} / {hud.totalPadCount}
              </Text>
              <View className="mt-5 flex flex-col gap-3">
                <View
                  className="polar-cta-warm flex items-center justify-center rounded-xl py-3"
                  style={{ minHeight: '46px' }}
                  onClick={() => setIsPaused(false)}
                >
                  <Text className="text-sm font-extrabold text-[#1D1206]">继续经营</Text>
                </View>
                <View
                  className="polar-card-glass flex items-center justify-center rounded-xl py-3"
                  style={{ minHeight: '46px' }}
                  onClick={handleTriggerSettlement}
                >
                  <Text className="text-sm font-bold text-[#FFD15C]">结算本轮战报</Text>
                </View>
                <View
                  className="polar-card-glass flex items-center justify-center rounded-xl py-3"
                  style={{ minHeight: '46px' }}
                  onClick={handleReturnHome}
                >
                  <Text className="text-sm font-semibold text-[#A9D2EA]">返回渔场大厅</Text>
                </View>
              </View>
            </View>
          </View>
        ) : null}
    </>
  )
}
