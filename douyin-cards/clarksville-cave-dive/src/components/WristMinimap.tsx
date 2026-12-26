import { Text, View } from '@tarojs/components'
import { useMemo, useState } from 'react'
import type { CaveMapDef } from '@/game/cave-maps'

export interface WristMinimapProps {
  map: CaveMapDef
  exploredKeys: string[]
  pos: { x: number; z: number }
  /** Radians: 0 faces -Z (up on map), positive turns left (counter-clockwise). */
  yaw: number
  placedArrows: Array<{ id: string; x: number; z: number; yaw: number }>
  hasComputer: boolean
  airPct: number
  direction: 'outbound' | 'return'
  depthM: number
  zoneName: string
  onToggleExpand?: (expanded: boolean) => void
}

interface ProjectedSegment {
  key: string
  mx: number
  my: number
  len: number
  thick: number
  angleDeg: number
  isMain: boolean
  isDeadEnd: boolean
}

const MINI_W = 88
const MINI_H = 112
const FULL_W = 224
const FULL_H = 312
const MAP_PAD = 6

function createProjector(map: CaveMapDef, boxW: number, boxH: number) {
  const { minX, maxX, minZ, maxZ } = map.mapBounds
  const spanX = Math.max(1, maxX - minX)
  const spanZ = Math.max(1, maxZ - minZ)
  const innerW = Math.max(1, boxW - MAP_PAD * 2)
  const innerH = Math.max(1, boxH - MAP_PAD * 2)
  const scale = Math.min(innerW / spanX, innerH / spanZ)
  const drawW = spanX * scale
  const drawH = spanZ * scale
  const offsetX = (boxW - drawW) / 2
  const offsetY = (boxH - drawH) / 2

  return {
    scale,
    project(x: number, z: number) {
      return {
        x: offsetX + (x - minX) * scale,
        y: offsetY + (z - minZ) * scale,
      }
    },
  }
}

function buildExploredSegments(
  map: CaveMapDef,
  exploredSet: Set<string>,
  boxW: number,
  boxH: number,
  minThick: number,
): ProjectedSegment[] {
  const { scale, project } = createProjector(map, boxW, boxH)
  const list: ProjectedSegment[] = []
  for (const tunnel of map.tunnels) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const key = `${tunnel.id}:${i}`
      if (!exploredSet.has(key)) continue
      const a = tunnel.nodes[i]
      const b = tunnel.nodes[i + 1]
      const pa = project(a.x, a.z)
      const pb = project(b.x, b.z)
      const dx = pb.x - pa.x
      const dy = pb.y - pa.y
      const len = Math.max(2, Math.hypot(dx, dy) + 1.5)
      const thick = Math.max(minThick, (a.rx + b.rx) * 0.95 * scale)
      list.push({
        key,
        mx: (pa.x + pb.x) / 2,
        my: (pa.y + pb.y) / 2,
        len,
        thick,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
        isMain: Boolean(tunnel.isMainGuideline),
        isDeadEnd: Boolean(tunnel.isDeadEnd),
      })
    }
  }
  return list
}

function isTargetExplored(
  map: CaveMapDef,
  exploredSet: Set<string>,
  target: { x: number; z: number },
  radiusM: number,
): boolean {
  for (const tunnel of map.tunnels) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      if (!exploredSet.has(`${tunnel.id}:${i}`)) continue
      const a = tunnel.nodes[i]
      const b = tunnel.nodes[i + 1]
      if (
        Math.hypot(a.x - target.x, a.z - target.z) <= radiusM ||
        Math.hypot(b.x - target.x, b.z - target.z) <= radiusM
      ) {
        return true
      }
    }
  }
  return false
}

function stopTouch(e: { stopPropagation?: () => void }) {
  e.stopPropagation?.()
}

function MapSurface({
  map,
  width,
  height,
  expanded,
  exploredSet,
  exitExplored,
  falseExitExplored,
  pos,
  yaw,
  placedArrows,
  hasComputer,
  showThirdsWarn,
}: {
  map: CaveMapDef
  width: number
  height: number
  expanded: boolean
  exploredSet: Set<string>
  exitExplored: boolean
  falseExitExplored: boolean
  pos: { x: number; z: number }
  yaw: number
  placedArrows: Array<{ id: string; x: number; z: number; yaw: number }>
  hasComputer: boolean
  showThirdsWarn: boolean
}) {
  const projector = useMemo(() => createProjector(map, width, height), [map, width, height])
  const segments = useMemo(
    () => buildExploredSegments(map, exploredSet, width, height, expanded ? 8 : 4),
    [map, exploredSet, width, height, expanded],
  )

  const entrance = projector.project(map.startPos.x, map.startPos.z)
  const exitPortal = projector.project(map.exitPortalPos.x, map.exitPortalPos.z)
  const falseExit = map.falseExitPos
    ? projector.project(map.falseExitPos.x, map.falseExitPos.z)
    : null
  const player = projector.project(pos.x, pos.z)
  // yaw = 0 faces -Z (UP); positive yaw turns left -> negative CSS clockwise rotation
  const playerCssDeg = -(yaw * 180) / Math.PI
  const showExitPortal = exitExplored || hasComputer
  const showFalseExit = falseExit !== null && (falseExitExplored || hasComputer)

  const coneWrap = expanded ? 56 : 36
  const coneHalfW = expanded ? 12 : 8
  const coneLen = expanded ? 26 : 16
  const dotSize = expanded ? 8 : 5
  const markerSize = expanded ? 16 : 11
  const exitSize = expanded ? 20 : 13
  const exitCoreSize = expanded ? 7 : 5
  const falseSize = expanded ? 16 : 11

  return (
    <View
      className="relative overflow-hidden rounded-md border border-cyan-200/20 bg-[#030a0e]/95"
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      {/* Subtle tactical fog-of-war sonar grid */}
      <View
        className="absolute left-0 right-0 bg-cyan-200/8"
        style={{ top: `${Math.round(height * 0.33)}px`, height: '1px' }}
      />
      <View
        className="absolute left-0 right-0 bg-cyan-200/8"
        style={{ top: `${Math.round(height * 0.66)}px`, height: '1px' }}
      />
      <View
        className="absolute bottom-0 top-0 bg-cyan-200/8"
        style={{ left: `${Math.round(width * 0.5)}px`, width: '1px' }}
      />

      {/* Explored tunnel segments only (unexplored branches remain dark fog) */}
      {segments.map((seg) => (
        <View
          key={seg.key}
          className="absolute"
          style={{
            left: `${seg.mx - seg.len / 2}px`,
            top: `${seg.my - seg.thick / 2}px`,
            width: `${seg.len}px`,
            height: `${seg.thick}px`,
            borderRadius: `${seg.thick / 2}px`,
            backgroundColor: seg.isDeadEnd
              ? 'rgba(186, 118, 52, 0.44)'
              : 'rgba(30, 108, 120, 0.56)',
            border: seg.isDeadEnd
              ? '1px solid rgba(245, 196, 81, 0.45)'
              : '1px solid rgba(46, 230, 214, 0.28)',
            transform: `rotate(${seg.angleDeg}deg)`,
          }}
        />
      ))}

      {/* Faint yellow main guideline hint inside explored main passages */}
      {segments
        .filter((seg) => seg.isMain)
        .map((seg) => (
          <View
            key={`${seg.key}-line`}
            className="absolute"
            style={{
              left: `${seg.mx - seg.len / 2}px`,
              top: `${seg.my - 0.5}px`,
              width: `${seg.len}px`,
              height: expanded ? '1.5px' : '1px',
              backgroundColor: 'rgba(245, 196, 81, 0.62)',
              transform: `rotate(${seg.angleDeg}deg)`,
            }}
          />
        ))}

      {/* Blocked false exit marker (amber dashed 封) */}
      {showFalseExit && falseExit ? (
        <>
          <View
            className="absolute flex items-center justify-center rounded-full border border-dashed border-[#f5c451] bg-[#3a240c]/85"
            style={{
              left: `${falseExit.x - falseSize / 2}px`,
              top: `${falseExit.y - falseSize / 2}px`,
              width: `${falseSize}px`,
              height: `${falseSize}px`,
            }}
          >
            <Text
              className="block font-bold text-[#f5c451]"
              style={{ fontSize: expanded ? '9px' : '7px', lineHeight: 1 }}
            >
              封
            </Text>
          </View>
          {expanded ? (
            <Text
              className="block absolute whitespace-nowrap font-semibold text-[#f5c451]"
              style={{
                left: `${Math.min(width - 42, Math.max(4, falseExit.x + 10))}px`,
                top: `${Math.max(2, falseExit.y - 7)}px`,
                fontSize: '10px',
                lineHeight: 1.1,
              }}
            >
              假口
            </Text>
          ) : null}
        </>
      ) : null}

      {/* Far skylight water exit portal marker */}
      {showExitPortal ? (
        <View
          className={`absolute flex items-center justify-center rounded-full ${
            exitExplored
              ? 'border border-[#e0fbff] bg-[#38bdf8]/45'
              : showThirdsWarn
                ? 'cave-pulse border border-[#f5c451] bg-[#f5c451]/20'
                : 'border border-[#2ee6d6]/85 bg-[#2ee6d6]/18'
          }`}
          style={{
            left: `${exitPortal.x - exitSize / 2}px`,
            top: `${exitPortal.y - exitSize / 2}px`,
            width: `${exitSize}px`,
            height: `${exitSize}px`,
            boxShadow: exitExplored
              ? '0 0 10px rgba(186,246,255,0.92)'
              : showThirdsWarn
                ? '0 0 8px rgba(245,196,81,0.65)'
                : '0 0 8px rgba(46,230,214,0.62)',
          }}
        >
          <View
            className="rounded-full"
            style={{
              width: `${exitCoreSize}px`,
              height: `${exitCoreSize}px`,
              backgroundColor: exitExplored
                ? '#f0fdff'
                : showThirdsWarn
                  ? '#f5c451'
                  : '#bff8ff',
            }}
          />
        </View>
      ) : null}

      {showExitPortal ? (
        <Text
          className="block absolute whitespace-nowrap font-bold"
          style={{
            left: expanded
              ? `${Math.min(width - 42, Math.max(4, exitPortal.x + 12))}px`
              : `${Math.min(width - 28, Math.max(2, exitPortal.x + 8))}px`,
            top: expanded
              ? `${Math.max(2, exitPortal.y - 8)}px`
              : `${Math.max(1, exitPortal.y - 6)}px`,
            fontSize: expanded ? '11px' : '8px',
            lineHeight: 1.1,
            color: showThirdsWarn && !exitExplored ? '#f5c451' : '#e0fbff',
          }}
        >
          出口
        </Text>
      ) : null}

      {/* Entrance marker (入) */}
      <View
        className="absolute flex items-center justify-center rounded-full border border-[#34d399] bg-[#064e3b]/90"
        style={{
          left: `${entrance.x - markerSize / 2}px`,
          top: `${entrance.y - markerSize / 2}px`,
          width: `${markerSize}px`,
          height: `${markerSize}px`,
        }}
      >
        <Text
          className="block font-bold text-[#6ee7b7]"
          style={{ fontSize: expanded ? '9px' : '7px', lineHeight: 1 }}
        >
          入
        </Text>
      </View>

      {/* Placed exit arrows (glowing cyan markers rotated toward entrance) */}
      {placedArrows.map((arrow) => {
        const pt = projector.project(arrow.x, arrow.z)
        const arrowDeg = -(arrow.yaw * 180) / Math.PI
        const wrap = expanded ? 14 : 10
        const triW = expanded ? 4 : 3
        const triH = expanded ? 7 : 5
        return (
          <View
            key={arrow.id}
            className="absolute flex items-center justify-center rounded-full"
            style={{
              left: `${pt.x - wrap / 2}px`,
              top: `${pt.y - wrap / 2}px`,
              width: `${wrap}px`,
              height: `${wrap}px`,
              backgroundColor: 'rgba(46, 230, 214, 0.22)',
              boxShadow: '0 0 6px rgba(46, 230, 214, 0.72)',
              transform: `rotate(${arrowDeg}deg)`,
            }}
          >
            <View
              style={{
                width: '0px',
                height: '0px',
                borderLeft: `${triW}px solid transparent`,
                borderRight: `${triW}px solid transparent`,
                borderBottom: `${triH}px solid #2ee6d6`,
              }}
            />
          </View>
        )
      })}

      {/* Player directional flashlight cone rotated around player dot */}
      <View
        className="absolute"
        style={{
          left: `${player.x - coneWrap / 2}px`,
          top: `${player.y - coneWrap / 2}px`,
          width: `${coneWrap}px`,
          height: `${coneWrap}px`,
          transform: `rotate(${playerCssDeg}deg)`,
        }}
      >
        <View
          className="absolute"
          style={{
            left: `${coneWrap / 2 - coneHalfW}px`,
            top: `${coneWrap / 2 - coneLen}px`,
            width: '0px',
            height: '0px',
            borderLeft: `${coneHalfW}px solid transparent`,
            borderRight: `${coneHalfW}px solid transparent`,
            borderTop: `${coneLen}px solid rgba(46, 230, 214, 0.34)`,
          }}
        />
      </View>

      {/* Player dot */}
      <View
        className="absolute rounded-full border border-white bg-[#2ee6d6]"
        style={{
          left: `${player.x - dotSize / 2}px`,
          top: `${player.y - dotSize / 2}px`,
          width: `${dotSize}px`,
          height: `${dotSize}px`,
          boxShadow: '0 0 6px rgba(46,230,214,0.9)',
        }}
      />

      {/* Orientation cue (-Z points up) */}
      <Text
        className="block absolute left-1 top-0.5 text-cyan-200/45"
        style={{ fontSize: expanded ? '10px' : '8px', lineHeight: 1.1 }}
      >
        深↑
      </Text>
    </View>
  )
}

export function WristMinimap({
  map,
  exploredKeys,
  pos,
  yaw,
  placedArrows,
  hasComputer,
  airPct,
  direction,
  depthM,
  zoneName,
  onToggleExpand,
}: WristMinimapProps) {
  const [expanded, setExpanded] = useState(false)

  const totalSegments = useMemo(
    () => map.tunnels.reduce((sum, tunnel) => sum + Math.max(0, tunnel.nodes.length - 1), 0),
    [map],
  )
  const exploredSet = useMemo(() => new Set(exploredKeys), [exploredKeys])
  const exitExplored = useMemo(
    () => isTargetExplored(map, exploredSet, map.exitPortalPos, 7.5),
    [map, exploredSet],
  )
  const falseExitExplored = useMemo(
    () =>
      map.falseExitPos ? isTargetExplored(map, exploredSet, map.falseExitPos, 8.0) : false,
    [map, exploredSet],
  )
  const exploredPct = Math.min(
    100,
    Math.round((exploredSet.size / Math.max(1, totalSegments)) * 100),
  )
  const distToEntranceM = Math.round(
    Math.hypot(pos.x - map.startPos.x, pos.z - map.startPos.z),
  )
  const showThirdsWarn = direction === 'outbound' && airPct <= 68

  const setOpen = (next: boolean) => {
    setExpanded(next)
    onToggleExpand?.(next)
  }

  return (
    <>
      {/* Compact wrist radar badge docked top-right below ticker */}
      <View
        className="flex flex-col gap-1 rounded-lg border border-cyan-200/25 bg-[#061218]/82 p-1"
        style={{ pointerEvents: 'auto' }}
        onTouchStart={stopTouch}
        onTouchMove={stopTouch}
        onTouchEnd={stopTouch}
        onClick={(e) => {
          stopTouch(e)
          setOpen(true)
        }}
      >
        <View className="flex flex-row items-center justify-between gap-1 px-0.5">
          <Text className="block whitespace-nowrap text-xs font-bold leading-4 text-[#2ee6d6]">
            {hasComputer ? '电脑表' : '腕图'}
          </Text>
          <Text className="block whitespace-nowrap text-xs leading-4 text-cyan-100/65">放大</Text>
        </View>

        <MapSurface
          map={map}
          width={MINI_W}
          height={MINI_H}
          expanded={false}
          exploredSet={exploredSet}
          exitExplored={exitExplored}
          falseExitExplored={falseExitExplored}
          pos={pos}
          yaw={yaw}
          placedArrows={placedArrows}
          hasComputer={hasComputer}
          showThirdsWarn={showThirdsWarn}
        />

        {hasComputer ? (
          <View className="flex flex-col gap-0.5 px-0.5">
            <View className="flex flex-row items-center justify-between gap-1">
              <Text className="block whitespace-nowrap text-xs leading-4 text-cyan-100/75">距口</Text>
              <Text className="cave-tabular block whitespace-nowrap text-xs font-bold leading-4 text-[#f2fbfc]">
                {`${distToEntranceM}m`}
              </Text>
            </View>
            <View className="relative h-1 w-full rounded-full bg-white/15">
              <View
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(0, Math.min(100, airPct))}%`,
                  backgroundColor:
                    airPct <= 30 ? '#f87171' : showThirdsWarn ? '#f5c451' : '#2ee6d6',
                }}
              />
              <View
                className="absolute -top-0.5 h-2 w-0.5 bg-amber-300"
                style={{ left: '67%' }}
              />
            </View>
          </View>
        ) : (
          <Text className="cave-tabular block whitespace-nowrap px-0.5 text-center text-xs leading-4 text-cyan-100/65">
            {`探索 ${exploredPct}%`}
          </Text>
        )}
      </View>

      {/* Expanded tactical fog-of-war map modal */}
      {expanded ? (
        <View
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#02080c]/75 p-5"
          style={{ pointerEvents: 'auto' }}
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          onTouchEnd={stopTouch}
          onClick={(e) => {
            stopTouch(e)
            setOpen(false)
          }}
        >
          <View
            className="cave-fade-up flex w-full max-w-[310px] flex-col gap-2.5 rounded-xl border border-[#2ee6d6]/45 bg-[#08161c]/95 p-3.5"
            onClick={stopTouch}
          >
            <View className="flex flex-row items-center justify-between gap-2">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block truncate text-sm font-bold text-[#f2fbfc]">
                  {map.name}
                </Text>
                <Text className="block truncate text-xs text-cyan-100/75">
                  {`${zoneName} · 水深 ${depthM.toFixed(1)}m`}
                </Text>
              </View>
              <View
                className="shrink-0 rounded-md border border-cyan-100/20 bg-cyan-100/10 px-2.5 py-1"
                onClick={(e) => {
                  stopTouch(e)
                  setOpen(false)
                }}
              >
                <Text className="block text-xs font-semibold text-[#f2fbfc]">收起</Text>
              </View>
            </View>

            <View className="flex items-center justify-center">
              <MapSurface
                map={map}
                width={FULL_W}
                height={FULL_H}
                expanded
                exploredSet={exploredSet}
                exitExplored={exitExplored}
                falseExitExplored={falseExitExplored}
                pos={pos}
                yaw={yaw}
                placedArrows={placedArrows}
                hasComputer={hasComputer}
                showThirdsWarn={showThirdsWarn}
              />
            </View>

            {hasComputer ? (
              <View className="flex flex-col gap-1 rounded-lg border border-cyan-200/20 bg-[#051015]/90 px-2.5 py-2">
                <View className="flex flex-row items-center justify-between">
                  <Text className="block text-xs text-cyan-100/80">余气折返线（三分法则）</Text>
                  <Text
                    className={
                      airPct <= 30
                        ? 'cave-tabular block text-xs font-bold text-red-400'
                        : showThirdsWarn
                          ? 'cave-tabular block text-xs font-bold text-amber-300'
                          : 'cave-tabular block text-xs font-bold text-[#2ee6d6]'
                    }
                  >
                    {`${airPct}%`}
                  </Text>
                </View>
                <View className="relative h-1.5 w-full rounded-full bg-white/15">
                  <View
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, airPct))}%`,
                      backgroundColor:
                        airPct <= 30 ? '#f87171' : showThirdsWarn ? '#f5c451' : '#2ee6d6',
                    }}
                  />
                  <View
                    className="absolute -top-0.5 h-2.5 w-0.5 bg-amber-300"
                    style={{ left: '67%' }}
                  />
                </View>
                <View className="flex flex-row items-center justify-between pt-0.5">
                  <Text className="block text-xs text-cyan-100/70">直线距入口</Text>
                  <Text className="cave-tabular block text-xs font-bold text-[#f2fbfc]">
                    {`约 ${distToEntranceM}m`}
                  </Text>
                </View>
              </View>
            ) : null}

            <View className="flex flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 px-0.5">
              <View className="flex flex-row items-center gap-1">
                <View className="h-2.5 w-2.5 rounded-full border border-[#34d399] bg-[#064e3b]" />
                <Text className="block text-xs text-cyan-100/75">入 入口</Text>
              </View>
              <View className="flex flex-row items-center gap-1">
                <View className="h-2.5 w-2.5 rounded-full border border-[#e0fbff] bg-[#38bdf8]/45" />
                <Text className="block text-xs text-cyan-100/75">出口</Text>
              </View>
              {map.falseExitPos ? (
                <View className="flex flex-row items-center gap-1">
                  <View className="h-2.5 w-2.5 rounded-full border border-dashed border-[#f5c451] bg-[#3a240c]" />
                  <Text className="block text-xs text-cyan-100/75">封 假口</Text>
                </View>
              ) : null}
              <View className="flex flex-row items-center gap-1">
                <View className="h-2 w-2 rounded-xs bg-[#2ee6d6]" />
                <Text className="block text-xs text-cyan-100/75">{`箭标 ${placedArrows.length}`}</Text>
              </View>
              <Text className="cave-tabular block text-xs text-cyan-100/75">
                {`已探 ${exploredPct}%`}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </>
  )
}
