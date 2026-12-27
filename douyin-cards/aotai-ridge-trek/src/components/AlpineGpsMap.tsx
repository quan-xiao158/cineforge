import { Text, View } from '@tarojs/components'
import { useMemo, useState } from 'react'
import {
  AOTAI_CAMPS,
  AOTAI_MAP_BOUNDS,
  BAIYUN_EXIT_POS,
  BAIYUN_START_Z,
  BAN_SIGN_POS,
  BAXIAN_TEMPLE_POS,
  DAYEHAI_FORK_POS,
  DAYEHAI_OVERLOOK_POS,
  DAYEHAI_SPEC,
  DEAD_END_MIST_POS,
  FOG_CELL_SIZE_M,
  MIST_START_Z,
  START_POS,
  buildElevationProfileSamples,
  sampleRidgeCenterX,
} from '@/game/aotai-map'
import type { TrekTrailPoint } from '@/game/trek-engine'

export interface AlpineGpsMapProps {
  exploredKeys: string[]
  trailPoints: TrekTrailPoint[]
  pos: { x: number; z: number }
  /** Radians: 0 faces -Z (north / up on map), positive turns left (CCW). */
  yaw: number
  elevationM: number
  progressPct: number
  zoneName: string
  ambientTempC: number
  windSpeedMs: number
  windChillTempC: number
  totalDistanceM: number
  hasGps: boolean
  onToggleExpand?: (expanded: boolean) => void
}

const MINI_W = 90
const MINI_H = 114
const FULL_W = 248
const FULL_H = 264
const PROFILE_W = 258
const PROFILE_H = 74
const MAP_PAD = 8

// Crop horizontal map bounds tightly around the winding ridge + side branches for better readability.
const VIEW_BOUNDS = {
  minX: -48,
  maxX: 54,
  minZ: AOTAI_MAP_BOUNDS.minZ + 12, // -428
  maxZ: AOTAI_MAP_BOUNDS.maxZ - 2, // 18
}

function createProjector(boxW: number, boxH: number) {
  const spanX = Math.max(1, VIEW_BOUNDS.maxX - VIEW_BOUNDS.minX)
  const spanZ = Math.max(1, VIEW_BOUNDS.maxZ - VIEW_BOUNDS.minZ)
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
        x: offsetX + (x - VIEW_BOUNDS.minX) * scale,
        y: offsetY + (z - VIEW_BOUNDS.minZ) * scale,
      }
    },
  }
}

function stopTouch(e: { stopPropagation?: () => void }) {
  e.stopPropagation?.()
}

interface SpineSeg {
  key: string
  mx: number
  my: number
  len: number
  angleDeg: number
}

function buildSpineSegments(
  project: (x: number, z: number) => { x: number; y: number },
  steps = 36,
): SpineSeg[] {
  const out: SpineSeg[] = []
  let prev = project(sampleRidgeCenterX(0), 0)
  for (let i = 1; i <= steps; i++) {
    const z = (BAXIAN_TEMPLE_POS.z * i) / steps
    const cur = project(sampleRidgeCenterX(z), z)
    const dx = cur.x - prev.x
    const dy = cur.y - prev.y
    const len = Math.max(1.5, Math.hypot(dx, dy) + 0.8)
    out.push({
      key: `sp_${i}`,
      mx: (prev.x + cur.x) / 2,
      my: (prev.y + cur.y) / 2,
      len,
      angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    })
    prev = cur
  }
  return out
}

const ELEV_PROFILE_SAMPLES = buildElevationProfileSamples(48)
const ELEV_MIN = 1750
const ELEV_MAX = 3820

function MapSurface({
  width,
  height,
  expanded,
  exploredKeys,
  trailPoints,
  pos,
  yaw,
  hasGps,
}: {
  width: number
  height: number
  expanded: boolean
  exploredKeys: string[]
  trailPoints: TrekTrailPoint[]
  pos: { x: number; z: number }
  yaw: number
  hasGps: boolean
}) {
  const projector = useMemo(() => createProjector(width, height), [width, height])

  const spineSegs = useMemo(
    () => buildSpineSegments(projector.project, expanded ? 40 : 28),
    [projector, expanded],
  )

  const cellSizePx = Math.max(4, FOG_CELL_SIZE_M * projector.scale + 1.2)
  const fogCells = useMemo(() => {
    const out: { key: string; left: number; top: number }[] = []
    for (let i = 0; i < exploredKeys.length; i++) {
      const k = exploredKeys[i]
      const parts = k.split(',')
      if (parts.length !== 2) continue
      const ix = Number(parts[0])
      const iz = Number(parts[1])
      if (!Number.isFinite(ix) || !Number.isFinite(iz)) continue
      const wx = (ix + 0.5) * FOG_CELL_SIZE_M
      const wz = (iz + 0.5) * FOG_CELL_SIZE_M
      const pt = projector.project(wx, wz)
      out.push({
        key: k,
        left: pt.x - cellSizePx / 2,
        top: pt.y - cellSizePx / 2,
      })
    }
    return out
  }, [exploredKeys, projector, cellSizePx])

  // Downsample dense breadcrumb trail on compact map to keep node count low
  const visibleTrail = useMemo(() => {
    const step = expanded ? 1 : Math.max(1, Math.ceil(trailPoints.length / 46))
    const list: { key: string; x: number; y: number }[] = []
    for (let i = 0; i < trailPoints.length; i += step) {
      const tp = trailPoints[i]
      const p = projector.project(tp.x, tp.z)
      list.push({ key: `tr_${i}`, x: p.x, y: p.y })
    }
    return list
  }, [trailPoints, projector, expanded])

  // Side branches projected lines
  const exitStart = projector.project(sampleRidgeCenterX(BAIYUN_START_Z), BAIYUN_START_Z)
  const rawExitEnd = projector.project(BAIYUN_EXIT_POS.x, BAIYUN_EXIT_POS.z)
  // Separate Baiyun exit badge slightly east so it stays crisp next to Shuowozi camp badge.
  const exitEnd = {
    x: Math.min(width - (expanded ? 14 : 7), rawExitEnd.x + (expanded ? 12 : 4)),
    y: rawExitEnd.y,
  }
  const exitDx = exitEnd.x - exitStart.x
  const exitDy = exitEnd.y - exitStart.y
  const exitLen = Math.max(2, Math.hypot(exitDx, exitDy))
  const exitDeg = (Math.atan2(exitDy, exitDx) * 180) / Math.PI

  const dayehaiStart = projector.project(DAYEHAI_FORK_POS.x, DAYEHAI_FORK_POS.z)
  const rawDayehaiEnd = projector.project(DAYEHAI_OVERLOOK_POS.x, DAYEHAI_OVERLOOK_POS.z)
  // Separate stone-hut overlook slightly SE so it stays crisp next to Baxian summit & Dayehai lake.
  const dayehaiEnd = {
    x: Math.min(width - (expanded ? 18 : 8), rawDayehaiEnd.x + (expanded ? 11 : 4)),
    y: Math.min(height - (expanded ? 12 : 6), rawDayehaiEnd.y + (expanded ? 11 : 4)),
  }
  const dayehaiDx = dayehaiEnd.x - dayehaiStart.x
  const dayehaiDy = dayehaiEnd.y - dayehaiStart.y
  const dayehaiLen = Math.max(2, Math.hypot(dayehaiDx, dayehaiDy))
  const dayehaiDeg = (Math.atan2(dayehaiDy, dayehaiDx) * 180) / Math.PI

  const mistStart = projector.project(sampleRidgeCenterX(MIST_START_Z), MIST_START_Z)
  const mistEnd = projector.project(DEAD_END_MIST_POS.x, DEAD_END_MIST_POS.z)
  const mistDx = mistEnd.x - mistStart.x
  const mistDy = mistEnd.y - mistStart.y
  const mistLen = Math.max(2, Math.hypot(mistDx, mistDy))
  const mistDeg = (Math.atan2(mistDy, mistDx) * 180) / Math.PI
  const mistExplored = useMemo(() => {
    for (let i = 0; i < exploredKeys.length; i++) {
      const parts = exploredKeys[i].split(',')
      if (parts.length !== 2) continue
      const ix = Number(parts[0])
      const iz = Number(parts[1])
      if (!Number.isFinite(ix) || !Number.isFinite(iz)) continue
      const wx = (ix + 0.5) * FOG_CELL_SIZE_M
      const wz = (iz + 0.5) * FOG_CELL_SIZE_M
      if (Math.hypot(wx - DEAD_END_MIST_POS.x, wz - DEAD_END_MIST_POS.z) <= FOG_CELL_SIZE_M * 1.45) {
        return true
      }
    }
    return false
  }, [exploredKeys])
  const showMistDeadEnd = hasGps || mistExplored

  const startPt = projector.project(START_POS.x, START_POS.z)
  const banSignPt = projector.project(BAN_SIGN_POS.x, BAN_SIGN_POS.z)
  const summitPt = projector.project(BAXIAN_TEMPLE_POS.x, BAXIAN_TEMPLE_POS.z)
  const lakePt = projector.project(DAYEHAI_SPEC.center.x, DAYEHAI_SPEC.center.z)
  const lakeSize = Math.max(expanded ? 14 : 6, DAYEHAI_SPEC.radius * 1.45 * projector.scale)
  const playerPt = projector.project(pos.x, pos.z)
  const playerCssDeg = -(yaw * 180) / Math.PI

  const coneWrap = expanded ? 50 : 32
  const coneHalfW = expanded ? 11 : 7
  const coneLen = expanded ? 22 : 14
  const playerDot = expanded ? 8 : 5
  const trailDot = expanded ? 3.5 : 2.5
  const badgeSize = expanded ? 15 : 9

  return (
    <View
      className="relative overflow-hidden rounded-md border border-slate-300/20 bg-[#0B1014]"
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      {/* Subtle topographic contour grid lines */}
      <View
        className="absolute left-0 right-0 bg-slate-300/10"
        style={{ top: `${Math.round(height * 0.25)}px`, height: '1px' }}
      />
      <View
        className="absolute left-0 right-0 bg-slate-300/10"
        style={{ top: `${Math.round(height * 0.5)}px`, height: '1px' }}
      />
      <View
        className="absolute left-0 right-0 bg-slate-300/10"
        style={{ top: `${Math.round(height * 0.75)}px`, height: '1px' }}
      />
      <View
        className="absolute bottom-0 top-0 bg-slate-300/10"
        style={{ left: `${Math.round(width * 0.5)}px`, width: '1px' }}
      />

      {/* Explored fog-of-war cells */}
      {fogCells.map((cell) => (
        <View
          key={cell.key}
          className="absolute rounded-sm"
          style={{
            left: `${cell.left}px`,
            top: `${cell.top}px`,
            width: `${cellSizePx}px`,
            height: `${cellSizePx}px`,
            backgroundColor: 'rgba(100, 128, 148, 0.26)',
          }}
        />
      ))}

      {/* Main ridge contour track spine (visible with offline GPS) */}
      {hasGps
        ? spineSegs.map((seg) => (
            <View
              key={seg.key}
              className="absolute"
              style={{
                left: `${seg.mx - seg.len / 2}px`,
                top: `${seg.my - (expanded ? 1 : 0.75)}px`,
                width: `${seg.len}px`,
                height: expanded ? '2px' : '1.5px',
                backgroundColor: 'rgba(245, 185, 66, 0.48)',
                transform: `rotate(${seg.angleDeg}deg)`,
              }}
            />
          ))
        : null}

      {/* Baiyun safe retreat side branch */}
      <View
        className="absolute"
        style={{
          left: `${(exitStart.x + exitEnd.x) / 2 - exitLen / 2}px`,
          top: `${(exitStart.y + exitEnd.y) / 2 - 1}px`,
          width: `${exitLen}px`,
          height: '0px',
          borderTop: `${expanded ? '2px' : '1.5px'} dashed rgba(52, 211, 153, 0.85)`,
          transform: `rotate(${exitDeg}deg)`,
        }}
      />

      {/* Dayehai overlook eastern side branch */}
      <View
        className="absolute"
        style={{
          left: `${(dayehaiStart.x + dayehaiEnd.x) / 2 - dayehaiLen / 2}px`,
          top: `${(dayehaiStart.y + dayehaiEnd.y) / 2 - 1}px`,
          width: `${dayehaiLen}px`,
          height: '0px',
          borderTop: `${expanded ? '2px' : '1.5px'} dashed rgba(56, 189, 248, 0.9)`,
          transform: `rotate(${dayehaiDeg}deg)`,
        }}
      />

      {/* Mist dead-end warning branch (visible when hasGps or explored) */}
      {showMistDeadEnd ? (
        <View
          className="absolute"
          style={{
            left: `${(mistStart.x + mistEnd.x) / 2 - mistLen / 2}px`,
            top: `${(mistStart.y + mistEnd.y) / 2 - 0.75}px`,
            width: `${mistLen}px`,
            height: '0px',
            borderTop: `${expanded ? '1.5px' : '1px'} dashed rgba(248, 113, 113, 0.7)`,
            transform: `rotate(${mistDeg}deg)`,
          }}
        />
      ) : null}

      {/* Glacial cirque lake 大爷海 */}
      <View
        className="absolute rounded-full border border-[#38BDF8]/70 bg-[#0284C7]/45"
        style={{
          left: `${lakePt.x - lakeSize / 2}px`,
          top: `${lakePt.y - lakeSize / 2}px`,
          width: `${lakeSize}px`,
          height: `${lakeSize}px`,
        }}
      />
      {expanded ? (
        <Text
          className="block absolute whitespace-nowrap text-[#7DD3FC]"
          style={{
            left: `${Math.min(width - 54, lakePt.x + lakeSize / 2 + 2)}px`,
            top: `${Math.max(2, lakePt.y - 6)}px`,
            fontSize: '8px',
            lineHeight: 1.1,
          }}
        >
          大爷海 3590m
        </Text>
      ) : null}

      {/* Red walked GPS breadcrumb trail */}
      {visibleTrail.map((pt) => (
        <View
          key={pt.key}
          className="absolute rounded-full bg-[#EF4444]"
          style={{
            left: `${pt.x - trailDot / 2}px`,
            top: `${pt.y - trailDot / 2}px`,
            width: `${trailDot}px`,
            height: `${trailDot}px`,
          }}
        />
      ))}

      {/* Camp markers (dayehai_camp rendered below in ice-blue) */}
      {AOTAI_CAMPS.filter((camp) => camp.id !== 'dayehai_camp').map((camp) => {
        const pt = projector.project(camp.pos.x, camp.pos.z)
        return (
          <View
            key={camp.id}
            className="absolute flex items-center justify-center rounded-sm border border-[#F5B942] bg-[#451A03]/90"
            style={{
              left: `${pt.x - badgeSize / 2}px`,
              top: `${pt.y - badgeSize / 2}px`,
              width: `${badgeSize}px`,
              height: `${badgeSize}px`,
            }}
          >
            {expanded ? (
              <Text
                className="block font-bold text-[#FDE68A]"
                style={{ fontSize: '8px', lineHeight: 1 }}
              >
                营
              </Text>
            ) : null}
          </View>
        )
      })}

      {/* Dayehai stone-hut overlook camp marker */}
      <View
        className="absolute flex items-center justify-center rounded-sm border border-[#38BDF8] bg-[#0C4A6E]/95"
        style={{
          left: `${dayehaiEnd.x - (expanded ? 6.5 : 4)}px`,
          top: `${dayehaiEnd.y - (expanded ? 6.5 : 4)}px`,
          width: `${expanded ? 13 : 8}px`,
          height: `${expanded ? 13 : 8}px`,
          boxShadow: '0 0 5px rgba(56, 189, 248, 0.55)',
        }}
      >
        {expanded ? (
          <Text
            className="block font-bold text-[#BAE6FD]"
            style={{ fontSize: '8px', lineHeight: 1 }}
          >
            屋
          </Text>
        ) : null}
      </View>

      {/* Safe exit marker (Baiyun) */}
      <View
        className="absolute flex items-center justify-center rounded-full border border-[#34D399] bg-[#064E3B]/95"
        style={{
          left: `${exitEnd.x - badgeSize / 2}px`,
          top: `${exitEnd.y - badgeSize / 2}px`,
          width: `${badgeSize}px`,
          height: `${badgeSize}px`,
          boxShadow: '0 0 6px rgba(52, 211, 153, 0.58)',
        }}
      >
        {expanded ? (
          <Text
            className="block font-bold text-[#A7F3D0]"
            style={{ fontSize: '8px', lineHeight: 1 }}
          >
            撤
          </Text>
        ) : null}
      </View>

      {/* Mist dead-end red X marker + label (when hasGps or explored) */}
      {showMistDeadEnd ? (
        <>
          <View
            className="absolute flex items-center justify-center rounded-full border border-[#F87171] bg-[#450A0A]/90"
            style={{
              left: `${mistEnd.x - (expanded ? 7 : 4.5)}px`,
              top: `${mistEnd.y - (expanded ? 7 : 4.5)}px`,
              width: `${expanded ? 14 : 9}px`,
              height: `${expanded ? 14 : 9}px`,
            }}
          >
            <Text
              className="block font-extrabold text-[#FCA5A5]"
              style={{ fontSize: expanded ? '10px' : '7px', lineHeight: 1 }}
            >
              ×
            </Text>
          </View>
          {expanded ? (
            <Text
              className="block absolute whitespace-nowrap font-semibold text-[#FCA5A5]"
              style={{
                left: `${Math.max(2, Math.min(width - 34, mistEnd.x - 14))}px`,
                top: `${Math.min(height - 12, mistEnd.y + 8)}px`,
                fontSize: '8px',
                lineHeight: 1.1,
              }}
            >
              死胡同
            </Text>
          ) : null}
        </>
      ) : null}

      {/* 2560m ban sign warning pin */}
      {expanded ? (
        <View
          className="absolute flex items-center justify-center rounded-sm border border-[#EF4444] bg-[#450A0A]/90"
          style={{
            left: `${banSignPt.x - 5}px`,
            top: `${banSignPt.y - 5}px`,
            width: '10px',
            height: '10px',
          }}
        >
          <Text
            className="block font-bold text-[#FCA5A5]"
            style={{ fontSize: '7px', lineHeight: 1 }}
          >
            禁
          </Text>
        </View>
      ) : null}

      {/* Start marker */}
      <View
        className="absolute rounded-full border border-[#F4F7FA]/80 bg-[#334155]"
        style={{
          left: `${startPt.x - (expanded ? 4.5 : 3)}px`,
          top: `${startPt.y - (expanded ? 4.5 : 3)}px`,
          width: `${expanded ? 9 : 6}px`,
          height: `${expanded ? 9 : 6}px`,
        }}
      />

      {/* Summit endpoint marker */}
      <View
        className="absolute flex items-center justify-center rounded-full border border-[#FEF3C7] bg-[#F97316]"
        style={{
          left: `${summitPt.x - (expanded ? 9 : 5.5)}px`,
          top: `${summitPt.y - (expanded ? 9 : 5.5)}px`,
          width: `${expanded ? 18 : 11}px`,
          height: `${expanded ? 18 : 11}px`,
          boxShadow: '0 0 8px rgba(249,115,22,0.85)',
        }}
      >
        {expanded ? (
          <Text
            className="block font-bold text-[#0B1014]"
            style={{ fontSize: '9px', lineHeight: 1 }}
          >
            顶
          </Text>
        ) : null}
      </View>

      {/* Player facing directional cone */}
      <View
        className="absolute"
        style={{
          left: `${playerPt.x - coneWrap / 2}px`,
          top: `${playerPt.y - coneWrap / 2}px`,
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
            borderTop: `${coneLen}px solid rgba(249, 115, 22, 0.36)`,
          }}
        />
      </View>

      {/* Player current location dot */}
      <View
        className="absolute rounded-full border border-[#F4F7FA] bg-[#F97316]"
        style={{
          left: `${playerPt.x - playerDot / 2}px`,
          top: `${playerPt.y - playerDot / 2}px`,
          width: `${playerDot}px`,
          height: `${playerDot}px`,
          boxShadow: '0 0 6px rgba(249,115,22,0.92)',
        }}
      />

      {/* North compass indicator */}
      <View className="absolute left-1 top-1 flex flex-col items-center">
        <View
          style={{
            width: '0px',
            height: '0px',
            borderLeft: '3px solid transparent',
            borderRight: '3px solid transparent',
            borderBottom: '5px solid #F97316',
          }}
        />
        <Text
          className="block font-bold text-[#F4F7FA]/85"
          style={{ fontSize: expanded ? '9px' : '7px', lineHeight: 1.05 }}
        >
          N
        </Text>
      </View>
    </View>
  )
}

const ELEV_SPAN = ELEV_MAX - ELEV_MIN

function toProfileX(pct: number): number {
  return 4 + (Math.max(0, Math.min(100, pct)) / 100) * (PROFILE_W - 8)
}

function toProfileY(elev: number): number {
  return PROFILE_H - 6 - Math.max(0, Math.min(1, (elev - ELEV_MIN) / ELEV_SPAN)) * (PROFILE_H - 14)
}

function ElevationProfileChart({
  progressPct,
  elevationM,
}: {
  progressPct: number
  elevationM: number
}) {
  const segments = useMemo(() => {
    const out: SpineSeg[] = []
    for (let i = 1; i < ELEV_PROFILE_SAMPLES.length; i++) {
      const a = ELEV_PROFILE_SAMPLES[i - 1]
      const b = ELEV_PROFILE_SAMPLES[i]
      const ax = toProfileX(a.progressPct)
      const ay = toProfileY(a.elevationM)
      const bx = toProfileX(b.progressPct)
      const by = toProfileY(b.elevationM)
      const dx = bx - ax
      const dy = by - ay
      out.push({
        key: `ep_${i}`,
        mx: (ax + bx) / 2,
        my: (ay + by) / 2,
        len: Math.max(2, Math.hypot(dx, dy) + 0.8),
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
      })
    }
    return out
  }, [])

  const campTicks = useMemo(
    () =>
      AOTAI_CAMPS.map((c) => {
        const pct = ((-c.pos.z) / Math.abs(BAXIAN_TEMPLE_POS.z)) * 100
        return {
          id: c.id,
          label: c.shortName.slice(0, 1),
          x: toProfileX(pct),
          y: toProfileY(c.elevationM),
        }
      }),
    [],
  )

  const curX = toProfileX(progressPct)
  const curY = toProfileY(elevationM)
  const barW = Math.max(2, (PROFILE_W - 8) / ELEV_PROFILE_SAMPLES.length)

  return (
    <View className="flex flex-col gap-1 rounded-lg border border-slate-300/18 bg-[#0E151B] px-2 py-2">
      <View className="flex flex-row items-center justify-between">
        <Text className="block text-xs font-semibold text-[#F4F7FA]">主脊海拔剖面</Text>
        <Text className="block text-xs font-bold text-[#F5B942]">
          {`${Math.round(elevationM)}m`}
        </Text>
      </View>

      <View
        className="relative overflow-hidden rounded border border-slate-300/10 bg-[#0B1014]"
        style={{ width: `${PROFILE_W}px`, height: `${PROFILE_H}px` }}
      >
        {/* Reference elevation grid */}
        <View
          className="absolute left-0 right-0 bg-slate-300/12"
          style={{ top: `${Math.round(toProfileY(3500))}px`, height: '1px' }}
        />
        <Text
          className="block absolute left-1 text-slate-400/75"
          style={{ top: '2px', fontSize: '8px', lineHeight: 1 }}
        >
          3820m
        </Text>
        <Text
          className="block absolute left-1 text-slate-400/75"
          style={{ bottom: '2px', fontSize: '8px', lineHeight: 1 }}
        >
          1750m
        </Text>

        {/* Subtle filled ridge silhouette bars */}
        {ELEV_PROFILE_SAMPLES.map((s, idx) => {
          const x = toProfileX(s.progressPct)
          const y = toProfileY(s.elevationM)
          const h = Math.max(2, PROFILE_H - y)
          return (
            <View
              key={`bar_${idx}`}
              className="absolute bottom-0"
              style={{
                left: `${x - barW / 2}px`,
                width: `${barW + 0.6}px`,
                height: `${h}px`,
                backgroundColor:
                  s.progressPct <= progressPct
                    ? 'rgba(249, 115, 22, 0.24)'
                    : 'rgba(100, 128, 148, 0.18)',
              }}
            />
          )
        })}

        {/* Ridge profile line segments */}
        {segments.map((seg) => (
          <View
            key={seg.key}
            className="absolute bg-[#F5B942]"
            style={{
              left: `${seg.mx - seg.len / 2}px`,
              top: `${seg.my - 0.85}px`,
              width: `${seg.len}px`,
              height: '1.7px',
              transform: `rotate(${seg.angleDeg}deg)`,
            }}
          />
        ))}

        {/* Camp ticks */}
        {campTicks.map((t) => (
          <View
            key={t.id}
            className="absolute flex items-center justify-center rounded-sm bg-[#451A03] border border-[#F5B942]/80"
            style={{
              left: `${t.x - 5.5}px`,
              top: `${Math.max(2, t.y - 11)}px`,
              width: '11px',
              height: '11px',
            }}
          >
            <Text
              className="block font-bold text-[#FDE68A]"
              style={{ fontSize: '7px', lineHeight: 1 }}
            >
              {t.label}
            </Text>
          </View>
        ))}

        {/* Current player red dot */}
        <View
          className="absolute rounded-full border border-[#F4F7FA] bg-[#EF4444]"
          style={{
            left: `${curX - 4}px`,
            top: `${curY - 4}px`,
            width: '8px',
            height: '8px',
            boxShadow: '0 0 6px rgba(239,68,68,0.9)',
          }}
        />
      </View>

      <View className="flex flex-row items-center justify-between px-0.5">
        <Text className="block text-xs text-slate-300/75">塘口</Text>
        <Text className="block text-xs text-[#FCA5A5]">2560牌</Text>
        <Text className="block text-xs text-[#FDE68A]">2900</Text>
        <Text className="block text-xs text-[#F5B942]">盆景园</Text>
        <Text className="block text-xs text-[#F97316]">拔仙台</Text>
      </View>
    </View>
  )
}

export function AlpineGpsMap({
  exploredKeys,
  trailPoints,
  pos,
  yaw,
  elevationM,
  progressPct,
  zoneName,
  ambientTempC,
  windSpeedMs,
  windChillTempC,
  totalDistanceM,
  hasGps,
  onToggleExpand,
}: AlpineGpsMapProps) {
  const [expanded, setExpanded] = useState(false)

  const setOpen = (next: boolean) => {
    setExpanded(next)
    onToggleExpand?.(next)
  }

  return (
    <>
      {/* Compact top-right GPS wrist tracker */}
      <View
        className="flex flex-col gap-1 rounded-lg border border-slate-300/25 bg-[#0B1014]/86 p-1"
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
          <Text className="block whitespace-nowrap text-xs font-bold leading-4 text-[#F97316]">
            {`${Math.round(elevationM)}m`}
          </Text>
          <Text className="block whitespace-nowrap text-xs leading-4 text-slate-300/75">
            详图
          </Text>
        </View>

        <MapSurface
          width={MINI_W}
          height={MINI_H}
          expanded={false}
          exploredKeys={exploredKeys}
          trailPoints={trailPoints}
          pos={pos}
          yaw={yaw}
          hasGps={hasGps}
        />

        <View className="flex flex-row items-center justify-between px-0.5">
          <Text className="block whitespace-nowrap text-xs leading-4 text-slate-300/80">
            {`进度 ${Math.round(progressPct)}%`}
          </Text>
          <Text className="block whitespace-nowrap text-xs leading-4 text-[#F5B942]">
            {`${ambientTempC > 0 ? '+' : ''}${Math.round(ambientTempC)}°`}
          </Text>
        </View>
      </View>

      {/* Expanded tactical GPS & elevation profile modal */}
      {expanded ? (
        <View
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#06090C]/78 p-4"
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
            className="flex w-full max-w-[312px] flex-col gap-2.5 rounded-xl border border-[#F97316]/45 bg-[#10161B] p-3.5"
            onClick={stopTouch}
          >
            <View className="flex flex-row items-center justify-between gap-2">
              <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Text className="block truncate text-sm font-bold text-[#F4F7FA]">
                  鳌太离线等高线轨迹仪
                </Text>
                <Text className="block truncate text-xs text-slate-300/80">
                  {`${zoneName} · 已走 ${Math.round(totalDistanceM)}m`}
                </Text>
              </View>
              <View
                className="shrink-0 rounded-md border border-slate-300/20 bg-slate-700/40 px-2.5 py-1"
                onClick={(e) => {
                  stopTouch(e)
                  setOpen(false)
                }}
              >
                <Text className="block text-xs font-semibold text-[#F4F7FA]">收起</Text>
              </View>
            </View>

            <View className="flex items-center justify-center">
              <MapSurface
                width={FULL_W}
                height={FULL_H}
                expanded
                exploredKeys={exploredKeys}
                trailPoints={trailPoints}
                pos={pos}
                yaw={yaw}
                hasGps={hasGps}
              />
            </View>

            <ElevationProfileChart progressPct={progressPct} elevationM={elevationM} />

            {/* Live environmental readout */}
            <View className="flex flex-row items-center justify-between rounded-lg border border-slate-300/15 bg-[#0B1014] px-2.5 py-1.5">
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">气温</Text>
                <Text className="block text-xs font-bold text-[#F4F7FA]">
                  {`${ambientTempC.toFixed(1)}℃`}
                </Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">风速</Text>
                <Text className="block text-xs font-bold text-[#F5B942]">
                  {`${windSpeedMs.toFixed(1)}m/s`}
                </Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">体感</Text>
                <Text
                  className="block text-xs font-bold"
                  style={{ color: windChillTempC <= -14 ? '#38BDF8' : '#F4F7FA' }}
                >
                  {`${windChillTempC.toFixed(1)}℃`}
                </Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-xs text-slate-400">轨迹点</Text>
                <Text className="block text-xs font-bold text-[#EF4444]">
                  {`${trailPoints.length}`}
                </Text>
              </View>
            </View>

            {/* Compact legend */}
            <View className="flex flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 px-0.5">
              <View className="flex flex-row items-center gap-1">
                <View className="h-2 w-2 rounded-full bg-[#EF4444]" />
                <Text className="block text-xs text-slate-300/80">已走红线</Text>
              </View>
              <View className="flex flex-row items-center gap-1">
                <View className="h-2.5 w-2.5 rounded-sm border border-[#F5B942] bg-[#451A03]" />
                <Text className="block text-xs text-slate-300/80">营地</Text>
              </View>
              <View className="flex flex-row items-center gap-1">
                <View className="h-2.5 w-2.5 rounded-full border border-[#34D399] bg-[#064E3B]" />
                <Text className="block text-xs text-slate-300/80">下撤口</Text>
              </View>
              <View className="flex flex-row items-center gap-1">
                <View className="h-2.5 w-2.5 rounded-full bg-[#F97316]" />
                <Text className="block text-xs text-slate-300/80">拔仙台</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </>
  )
}
