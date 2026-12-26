import {
  CLARKSVILLE_MAP,
  type CaveJunction,
  type CaveMapDef,
  type CaveTunnel,
  type TunnelNode,
  type Vec3,
} from './cave-maps'

export type { Vec3, TunnelNode, CaveTunnel, CaveJunction }

export interface CollisionResult {
  pos: Vec3
  collidedWall: boolean
  collidedCeiling: boolean
  floorClearance: number
  zoneId: string
  zoneName: string
  depthM: number
  progressPct: number
  squeezeFactor: number
  siltVolatility: number
  inDeadEnd: boolean
  nearJunctionId: string | null
  currentVec: Vec3
  nearFalseExit: boolean
}

const PLAYER_WALL_MARGIN = 0.3
const PLAYER_FLOOR_MARGIN = 0.3
const PLAYER_CEIL_MARGIN = 0.28
const JUNCTION_TRIGGER_RADIUS_M = 3.5
const DEAD_END_ROCK_COLLISION_RADIUS_M = 1.15
const FALSE_EXIT_TRIGGER_RADIUS_M = 5.5

// Re-export default Clarksville constants for legacy compatibility.
export const CATHEDRAL_BEACON_POS: Vec3 = { x: 0, y: 0.2, z: -73 }
export const EXIT_PORTAL_POS: Vec3 = CLARKSVILLE_MAP.exitPortalPos
export const DEAD_END_ROCK_POS: Vec3 = CLARKSVILLE_MAP.deadEndRockPos ?? { x: 18.5, y: 0, z: -30.8 }
export const GHOST_LINE_POS: Vec3 = CLARKSVILLE_MAP.ghostLinePos ?? { x: 8.5, y: 0.1, z: -61.5 }
export const CAVE_JUNCTIONS: CaveJunction[] = CLARKSVILLE_MAP.junctions
export const CAVE_TUNNELS: CaveTunnel[] = CLARKSVILLE_MAP.tunnels
export const GUIDELINE_PATHS: Vec3[][] = CLARKSVILLE_MAP.guidelinePaths
export const MAP_BOUNDS = CLARKSVILLE_MAP.mapBounds

interface TunnelArcInfo {
  cumLen: number[]
  totalLen: number
}

const TUNNEL_ARC_CACHE = new WeakMap<CaveTunnel, TunnelArcInfo>()

function getTunnelArcInfo(tunnel: CaveTunnel): TunnelArcInfo {
  const cached = TUNNEL_ARC_CACHE.get(tunnel)
  if (cached) return cached
  const cumLen: number[] = [0]
  let acc = 0
  for (let i = 1; i < tunnel.nodes.length; i++) {
    const a = tunnel.nodes[i - 1]
    const b = tunnel.nodes[i]
    acc += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    cumLen.push(acc)
  }
  const info: TunnelArcInfo = { cumLen, totalLen: Math.max(acc, 1e-6) }
  TUNNEL_ARC_CACHE.set(tunnel, info)
  return info
}

interface SegmentCandidate {
  tunnel: CaveTunnel
  segIdx: number
  t: number
  ax: number
  ay: number
  az: number
  ox: number
  oz: number
  radialDist: number
  dist3D: number
  effectiveRx: number
  overflow: number
  ratio: number
  ceilY: number
  floorY: number
}

function clampLocal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * XZ-projected capsule segment query with world-Y ceil/floor interpolation so
 * swimming straight into steep diagonal shafts (e.g. Jiudun 49° shaft) never hits
 * an invisible wall. `dist3D` is kept for stratum-accurate exploration fog.
 * node.ceilY and node.floorY are world-space Y values.
 */
function projectToSegment(
  pos: Vec3,
  tunnel: CaveTunnel,
  segIdx: number,
): SegmentCandidate {
  const a = tunnel.nodes[segIdx]
  const b = tunnel.nodes[segIdx + 1]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const lenSqXZ = dx * dx + dz * dz
  const t =
    lenSqXZ > 1e-6
      ? clampLocal(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / lenSqXZ, 0, 1)
      : 0
  const ax = a.x + dx * t
  const ay = a.y + dy * t
  const az = a.z + dz * t
  const ox = pos.x - ax
  const oy = pos.y - ay
  const oz = pos.z - az
  const radialDist = Math.hypot(ox, oz)
  const dist3D = Math.hypot(ox, oy, oz)
  const rx = a.rx + (b.rx - a.rx) * t
  const effectiveRx = Math.max(0.55, rx - PLAYER_WALL_MARGIN)
  const overflow = radialDist - effectiveRx
  const ceilY = a.ceilY + (b.ceilY - a.ceilY) * t
  const floorY = a.floorY + (b.floorY - a.floorY) * t
  return {
    tunnel,
    segIdx,
    t,
    ax,
    ay,
    az,
    ox,
    oz,
    radialDist,
    dist3D,
    effectiveRx,
    overflow,
    ratio: radialDist / effectiveRx,
    ceilY,
    floorY,
  }
}

function findNearestJunctionId(pos: Vec3, map: CaveMapDef): string | null {
  let bestId: string | null = null
  let bestDist = JUNCTION_TRIGGER_RADIUS_M
  for (const j of map.junctions) {
    const d = Math.hypot(pos.x - j.x, pos.y - j.y, pos.z - j.z)
    if (d <= bestDist) {
      bestDist = d
      bestId = j.id
    }
  }
  return bestId
}

function computeDepthM(cand: SegmentCandidate): number {
  const arc = getTunnelArcInfo(cand.tunnel)
  const segStart = arc.cumLen[cand.segIdx]
  const segEnd = arc.cumLen[cand.segIdx + 1]
  const frac = clampLocal((segStart + (segEnd - segStart) * cand.t) / arc.totalLen, 0, 1)
  const depth =
    cand.tunnel.depthStartM + (cand.tunnel.depthEndM - cand.tunnel.depthStartM) * frac
  return Number(depth.toFixed(1))
}

function computeCurrentVec(pos: Vec3, map: CaveMapDef): Vec3 {
  let fx = 0
  let fy = 0
  let fz = 0
  for (const zone of map.currentZones) {
    const d = Math.hypot(pos.x - zone.center.x, pos.y - zone.center.y, pos.z - zone.center.z)
    if (d <= zone.radius) {
      const falloff = 1 - 0.35 * (d / Math.max(zone.radius, 1e-4))
      fx += zone.force.x * falloff
      fy += zone.force.y * falloff
      fz += zone.force.z * falloff
    }
  }
  return { x: fx, y: fy, z: fz }
}

export function resolveCaveCollision(
  _prevPos: Vec3,
  nextPos: Vec3,
  map: CaveMapDef = CLARKSVILLE_MAP,
): CollisionResult {
  const inside: SegmentCandidate[] = []
  let closestOutside: SegmentCandidate | null = null

  for (const tunnel of map.tunnels) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const cand = projectToSegment(nextPos, tunnel, i)
      const verticalOk = nextPos.y >= cand.floorY - 0.45 && nextPos.y <= cand.ceilY + 0.45
      if (cand.overflow <= 0 && verticalOk) {
        inside.push(cand)
      } else {
        const yExcess = Math.max(0, nextPos.y - cand.ceilY, cand.floorY - nextPos.y)
        const outsideMetric = Math.max(0, cand.overflow) + yExcess * 1.15
        const bestMetric = closestOutside
          ? Math.max(0, closestOutside.overflow) +
            Math.max(0, nextPos.y - closestOutside.ceilY, closestOutside.floorY - nextPos.y) * 1.15
          : Infinity
        if (!closestOutside || outsideMetric < bestMetric) {
          closestOutside = cand
        }
      }
    }
  }

  let collidedWall = false
  let clampedX = nextPos.x
  let clampedZ = nextPos.z
  let chosen: SegmentCandidate
  let unionCeilY: number
  let unionFloorY: number

  if (inside.length > 0) {
    chosen = inside[0]
    unionCeilY = inside[0].ceilY
    unionFloorY = inside[0].floorY
    for (let i = 1; i < inside.length; i++) {
      const cand = inside[i]
      if (cand.ceilY > unionCeilY) unionCeilY = cand.ceilY
      if (cand.floorY < unionFloorY) unionFloorY = cand.floorY
      const ratioDiff = cand.ratio - chosen.ratio
      if (
        ratioDiff < -0.12 ||
        (Math.abs(ratioDiff) <= 0.12 &&
          ((Boolean(chosen.tunnel.isDeadEnd) && !cand.tunnel.isDeadEnd) ||
            (Boolean(chosen.tunnel.isDeadEnd) === Boolean(cand.tunnel.isDeadEnd) &&
              cand.ceilY > chosen.ceilY)))
      ) {
        chosen = cand
      }
    }
  } else {
    chosen = closestOutside ?? projectToSegment(nextPos, map.tunnels[0], 0)
    if (chosen.overflow > 0) {
      const inv = 1 / Math.max(chosen.radialDist, 1e-6)
      clampedX = chosen.ax + chosen.ox * inv * chosen.effectiveRx
      clampedZ = chosen.az + chosen.oz * inv * chosen.effectiveRx
      collidedWall = chosen.overflow > 0.005
    }
    unionCeilY = chosen.ceilY
    unionFloorY = chosen.floorY
  }

  // Keep player outside collapsed boulder pile at end of dead-end branch
  if (chosen.tunnel.isDeadEnd && map.deadEndRockPos) {
    const rock = map.deadEndRockPos
    const rx = clampedX - rock.x
    const rz = clampedZ - rock.z
    const rDist = Math.hypot(rx, rz)
    if (rDist < DEAD_END_ROCK_COLLISION_RADIUS_M) {
      const pushX = rDist > 1e-4 ? rx / rDist : -1
      const pushZ = rDist > 1e-4 ? rz / rDist : 0.4
      clampedX = rock.x + pushX * DEAD_END_ROCK_COLLISION_RADIUS_M
      clampedZ = rock.z + pushZ * DEAD_END_ROCK_COLLISION_RADIUS_M
      collidedWall = true
    }
  }

  const minY = unionFloorY + PLAYER_FLOOR_MARGIN
  const maxY = Math.max(minY, unionCeilY - PLAYER_CEIL_MARGIN)
  const clampedY = clampLocal(nextPos.y, minY, maxY)
  const collidedCeiling = nextPos.y > maxY + 0.001
  const floorClearance = Math.max(0, clampedY - unionFloorY)

  const pos: Vec3 = { x: clampedX, y: clampedY, z: clampedZ }
  const targetSpan = Math.max(1, Math.abs(map.exitPortalPos.z - map.startPos.z))
  const progressPct = clampLocal((-(clampedZ - map.startPos.z) / targetSpan) * 100, 0, 100)
  const nearFalseExit =
    map.falseExitPos !== null &&
    Math.hypot(pos.x - map.falseExitPos.x, pos.z - map.falseExitPos.z) < FALSE_EXIT_TRIGGER_RADIUS_M

  return {
    pos,
    collidedWall,
    collidedCeiling,
    floorClearance,
    zoneId: chosen.tunnel.zoneId,
    zoneName: chosen.tunnel.zoneName,
    depthM: computeDepthM(chosen),
    progressPct,
    squeezeFactor: chosen.tunnel.squeezeFactor,
    siltVolatility: chosen.tunnel.siltVolatility,
    inDeadEnd: Boolean(chosen.tunnel.isDeadEnd),
    nearJunctionId: findNearestJunctionId(pos, map),
    currentVec: computeCurrentVec(pos, map),
    nearFalseExit,
  }
}

export function sampleExploredKeys(
  pos: Vec3,
  radiusM: number,
  map: CaveMapDef = CLARKSVILLE_MAP,
): string[] {
  const keys: string[] = []
  for (const tunnel of map.tunnels) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const cand = projectToSegment(pos, tunnel, i)
      if (cand.dist3D <= radiusM) {
        keys.push(`${tunnel.id}:${i}`)
      }
    }
  }
  return keys
}
