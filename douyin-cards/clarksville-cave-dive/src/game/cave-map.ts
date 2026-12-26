export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface TunnelNode {
  x: number
  y: number
  z: number
  rx: number
  ceilY: number
  floorY: number
}

export interface CaveTunnel {
  id: string
  zoneId: string
  zoneName: string
  depthStartM: number
  depthEndM: number
  squeezeFactor: number
  siltVolatility: number
  isDeadEnd?: boolean
  isMainGuideline?: boolean
  nodes: TunnelNode[]
}

export interface CaveJunction {
  id: string
  label: string
  x: number
  y: number
  z: number
}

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
}

const PLAYER_WALL_MARGIN = 0.3
const PLAYER_FLOOR_MARGIN = 0.3
const PLAYER_CEIL_MARGIN = 0.28
const JUNCTION_TRIGGER_RADIUS_M = 3.5
const DEAD_END_ROCK_COLLISION_RADIUS_M = 1.15
const TARGET_PROGRESS_Z_M = 73

export const CATHEDRAL_BEACON_POS: Vec3 = { x: 0, y: 0.2, z: -73 }
export const EXIT_PORTAL_POS: Vec3 = { x: 0, y: 0.35, z: -74.5 }
export const DEAD_END_ROCK_POS: Vec3 = { x: 18.5, y: 0, z: -30.8 }
export const GHOST_LINE_POS: Vec3 = { x: 8.5, y: 0.1, z: -61.5 }

export const CAVE_JUNCTIONS: CaveJunction[] = [
  { id: 'A', label: '狭缝/暗河分岔', x: 0, y: 0, z: -16 },
  { id: 'B', label: '塌方盲洞岔口', x: 9, y: 0, z: -26 },
  { id: 'C', label: '旧绳沉井岔口', x: 0, y: 0, z: -56 },
]

/**
 * Branching 3D cave tunnel network in metric coordinates.
 * Entrance is at (0, 0, 0), initial forward heading is -Z.
 * Overlapping junction nodes ensure smooth wall & ceiling transitions with no seams.
 */
export const CAVE_TUNNELS: CaveTunnel[] = [
  {
    id: 'lake_sump',
    zoneId: 'lake_sump',
    zoneName: '入口湖厅',
    depthStartM: 1.8,
    depthEndM: 9.4,
    squeezeFactor: 0.15,
    siltVolatility: 0.35,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: 0, rx: 3.4, ceilY: 2.9, floorY: -2.5 },
      { x: -0.4, y: 0, z: -5.5, rx: 3.2, ceilY: 2.8, floorY: -2.4 },
      { x: 0.3, y: 0, z: -11, rx: 3.05, ceilY: 2.7, floorY: -2.3 },
      { x: 0, y: 0, z: -16, rx: 3.1, ceilY: 2.6, floorY: -2.2 },
    ],
  },
  {
    id: 'squeeze_1a',
    zoneId: 'squeeze',
    zoneName: '胸部压缩机狭缝',
    depthStartM: 9.4,
    depthEndM: 17.8,
    squeezeFactor: 0.92,
    siltVolatility: 0.55,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -16, rx: 2.1, ceilY: 1.45, floorY: -1.25 },
      { x: -4.2, y: -0.04, z: -18.5, rx: 1.55, ceilY: 0.78, floorY: -0.72 },
      { x: -8.2, y: -0.04, z: -22.5, rx: 1.45, ceilY: 0.68, floorY: -0.62 },
      { x: -9, y: 0, z: -26.5, rx: 1.42, ceilY: 0.66, floorY: -0.6 },
      { x: -7.6, y: 0, z: -31.5, rx: 1.45, ceilY: 0.68, floorY: -0.62 },
      { x: -3.8, y: 0, z: -35.2, rx: 1.65, ceilY: 0.92, floorY: -0.82 },
      { x: 0, y: 0, z: -38, rx: 2.25, ceilY: 1.8, floorY: -1.45 },
    ],
  },
  {
    id: 'river_1b',
    zoneId: 'river_bypass',
    zoneName: '绕行暗河',
    depthStartM: 9.4,
    depthEndM: 17.8,
    squeezeFactor: 0.32,
    siltVolatility: 0.6,
    nodes: [
      { x: 0, y: 0, z: -16, rx: 2.45, ceilY: 2.15, floorY: -1.8 },
      { x: 4.5, y: 0, z: -19, rx: 2.15, ceilY: 1.95, floorY: -1.65 },
      { x: 8.2, y: 0, z: -22.8, rx: 2.1, ceilY: 1.9, floorY: -1.6 },
      { x: 9, y: 0, z: -26, rx: 2.25, ceilY: 1.95, floorY: -1.65 },
      { x: 8, y: 0, z: -30.5, rx: 2.1, ceilY: 1.9, floorY: -1.6 },
      { x: 4.4, y: 0, z: -34.8, rx: 2.15, ceilY: 1.85, floorY: -1.55 },
      { x: 0, y: 0, z: -38, rx: 2.35, ceilY: 1.85, floorY: -1.5 },
    ],
  },
  {
    id: 'dead_end_collapse',
    zoneId: 'dead_end',
    zoneName: '塌方淤泥盲洞',
    depthStartM: 14,
    depthEndM: 16.5,
    squeezeFactor: 0.52,
    siltVolatility: 0.95,
    isDeadEnd: true,
    nodes: [
      { x: 9, y: 0, z: -26, rx: 2.0, ceilY: 1.75, floorY: -1.45 },
      { x: 12.6, y: 0, z: -27.4, rx: 1.75, ceilY: 1.48, floorY: -1.25 },
      { x: 16, y: 0, z: -29.2, rx: 1.68, ceilY: 1.38, floorY: -1.18 },
      { x: 19, y: 0, z: -31, rx: 1.6, ceilY: 1.3, floorY: -1.12 },
    ],
  },
  {
    id: 'pauley_silt',
    zoneId: 'pauley_silt',
    zoneName: '保利淤泥暗道',
    depthStartM: 17.8,
    depthEndM: 24.6,
    squeezeFactor: 0.45,
    siltVolatility: 1.0,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -38, rx: 2.35, ceilY: 1.85, floorY: -1.5 },
      { x: -0.9, y: 0, z: -43.5, rx: 2.3, ceilY: 1.8, floorY: -1.45 },
      { x: 0.8, y: 0, z: -49.5, rx: 2.3, ceilY: 1.8, floorY: -1.45 },
      { x: 0, y: 0, z: -56, rx: 2.5, ceilY: 2.0, floorY: -1.65 },
      { x: 0, y: 0, z: -60, rx: 3.1, ceilY: 2.5, floorY: -2.0 },
    ],
  },
  {
    id: 'old_line_shaft',
    zoneId: 'old_line_shaft',
    zoneName: '旧绳沉井支洞',
    depthStartM: 23.8,
    depthEndM: 26.2,
    squeezeFactor: 0.25,
    siltVolatility: 0.65,
    nodes: [
      { x: 0, y: 0, z: -56, rx: 2.15, ceilY: 2.1, floorY: -1.75 },
      { x: 4, y: 0, z: -58.4, rx: 1.9, ceilY: 2.2, floorY: -1.8 },
      { x: 8, y: 0.05, z: -61.2, rx: 1.85, ceilY: 2.25, floorY: -1.85 },
      { x: 11, y: 0.1, z: -64, rx: 1.95, ceilY: 2.35, floorY: -1.9 },
    ],
  },
  {
    id: 'cathedral',
    zoneId: 'cathedral',
    zoneName: '深水钟乳秘境',
    depthStartM: 24.6,
    depthEndM: 28.5,
    squeezeFactor: 0.08,
    siltVolatility: 0.25,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -60, rx: 3.35, ceilY: 2.75, floorY: -2.2 },
      { x: -0.3, y: 0.1, z: -65, rx: 4.8, ceilY: 4.2, floorY: -2.9 },
      { x: 0.2, y: 0.2, z: -70.5, rx: 5.4, ceilY: 4.9, floorY: -3.3 },
      { x: 0, y: 0.2, z: -76, rx: 4.9, ceilY: 4.5, floorY: -3.0 },
    ],
  },
]

function buildLineFromNodes(nodes: TunnelNode[], xOffset: number): Vec3[] {
  return nodes.map((n) => ({
    x: n.x + xOffset,
    y: Math.max(n.floorY + 0.26, Math.min(-0.34, n.floorY * 0.42)),
    z: n.z,
  }))
}

const MAIN_LAKE = CAVE_TUNNELS[0].nodes
const MAIN_SQUEEZE = CAVE_TUNNELS[1].nodes
const BYPASS_RIVER = CAVE_TUNNELS[2].nodes
const MAIN_PAULEY = CAVE_TUNNELS[4].nodes
const MAIN_CATHEDRAL = CAVE_TUNNELS[6].nodes

const LAKE_LINE = buildLineFromNodes(MAIN_LAKE, 0.2)
const PAULEY_LINE = buildLineFromNodes(MAIN_PAULEY, 0.35)

/** Yellow main guideline polylines (shortcut + river bypass; side branches have no main line). */
export const GUIDELINE_PATHS: Vec3[][] = [
  [
    ...LAKE_LINE,
    ...buildLineFromNodes(MAIN_SQUEEZE.slice(1, -1), 0.15),
    ...PAULEY_LINE,
    ...buildLineFromNodes(MAIN_CATHEDRAL.slice(1, 3), 0.25),
    { x: CATHEDRAL_BEACON_POS.x, y: -0.45, z: CATHEDRAL_BEACON_POS.z },
  ],
  [
    LAKE_LINE[LAKE_LINE.length - 1],
    ...buildLineFromNodes(BYPASS_RIVER.slice(1, -1), 0.2),
    PAULEY_LINE[0],
  ],
]

export const MAP_BOUNDS: { minX: number; maxX: number; minZ: number; maxZ: number } = (() => {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const tunnel of CAVE_TUNNELS) {
    for (const node of tunnel.nodes) {
      minX = Math.min(minX, node.x - node.rx)
      maxX = Math.max(maxX, node.x + node.rx)
      minZ = Math.min(minZ, node.z - node.rx)
      maxZ = Math.max(maxZ, node.z + node.rx)
    }
  }
  const pad = 1.5
  return {
    minX: Math.floor(minX - pad),
    maxX: Math.ceil(maxX + pad),
    minZ: Math.floor(minZ - pad),
    maxZ: Math.ceil(maxZ + pad),
  }
})()

interface TunnelArcInfo {
  cumLen: number[]
  totalLen: number
}

const TUNNEL_ARC_INFO = new Map<string, TunnelArcInfo>()
for (const tunnel of CAVE_TUNNELS) {
  const cumLen: number[] = [0]
  let acc = 0
  for (let i = 1; i < tunnel.nodes.length; i++) {
    const a = tunnel.nodes[i - 1]
    const b = tunnel.nodes[i]
    acc += Math.hypot(b.x - a.x, b.z - a.z)
    cumLen.push(acc)
  }
  TUNNEL_ARC_INFO.set(tunnel.id, { cumLen, totalLen: Math.max(acc, 1e-6) })
}

interface SegmentCandidate {
  tunnel: CaveTunnel
  segIdx: number
  t: number
  ax: number
  az: number
  ox: number
  oz: number
  radialDist: number
  effectiveRx: number
  overflow: number
  ratio: number
  ceilY: number
  floorY: number
}

function clampLocal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function projectToSegment(
  pos: Vec3,
  tunnel: CaveTunnel,
  segIdx: number,
): SegmentCandidate {
  const a = tunnel.nodes[segIdx]
  const b = tunnel.nodes[segIdx + 1]
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lenSq = dx * dx + dz * dz
  const t =
    lenSq > 1e-6
      ? clampLocal(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / lenSq, 0, 1)
      : 0
  const ax = a.x + dx * t
  const az = a.z + dz * t
  const ox = pos.x - ax
  const oz = pos.z - az
  const radialDist = Math.hypot(ox, oz)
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
    az,
    ox,
    oz,
    radialDist,
    effectiveRx,
    overflow,
    ratio: radialDist / effectiveRx,
    ceilY,
    floorY,
  }
}

function findNearestJunctionId(pos: Vec3): string | null {
  let bestId: string | null = null
  let bestDist = JUNCTION_TRIGGER_RADIUS_M
  for (const j of CAVE_JUNCTIONS) {
    const d = Math.hypot(pos.x - j.x, pos.z - j.z)
    if (d <= bestDist) {
      bestDist = d
      bestId = j.id
    }
  }
  return bestId
}

function computeDepthM(cand: SegmentCandidate): number {
  const arc = TUNNEL_ARC_INFO.get(cand.tunnel.id)
  if (!arc) return cand.tunnel.depthStartM
  const segStart = arc.cumLen[cand.segIdx]
  const segEnd = arc.cumLen[cand.segIdx + 1]
  const frac = clampLocal((segStart + (segEnd - segStart) * cand.t) / arc.totalLen, 0, 1)
  const depth =
    cand.tunnel.depthStartM + (cand.tunnel.depthEndM - cand.tunnel.depthStartM) * frac
  return Number(depth.toFixed(1))
}

export function resolveCaveCollision(_prevPos: Vec3, nextPos: Vec3): CollisionResult {
  const inside: SegmentCandidate[] = []
  let closestOutside: SegmentCandidate | null = null

  for (const tunnel of CAVE_TUNNELS) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const cand = projectToSegment(nextPos, tunnel, i)
      if (cand.overflow <= 0) {
        inside.push(cand)
      } else if (!closestOutside || cand.overflow < closestOutside.overflow) {
        closestOutside = cand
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
    // Prefer closest centerline axis; break near-ties toward non-dead-end and taller ceiling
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
    chosen = closestOutside ?? projectToSegment(nextPos, CAVE_TUNNELS[0], 0)
    const inv = 1 / Math.max(chosen.radialDist, 1e-6)
    clampedX = chosen.ax + chosen.ox * inv * chosen.effectiveRx
    clampedZ = chosen.az + chosen.oz * inv * chosen.effectiveRx
    collidedWall = chosen.overflow > 0.005
    unionCeilY = chosen.ceilY
    unionFloorY = chosen.floorY
  }

  // Keep player outside collapsed boulder pile at end of dead-end branch
  if (chosen.tunnel.isDeadEnd) {
    const rx = clampedX - DEAD_END_ROCK_POS.x
    const rz = clampedZ - DEAD_END_ROCK_POS.z
    const rDist = Math.hypot(rx, rz)
    if (rDist < DEAD_END_ROCK_COLLISION_RADIUS_M) {
      const pushX = rDist > 1e-4 ? rx / rDist : -1
      const pushZ = rDist > 1e-4 ? rz / rDist : 0.4
      clampedX = DEAD_END_ROCK_POS.x + pushX * DEAD_END_ROCK_COLLISION_RADIUS_M
      clampedZ = DEAD_END_ROCK_POS.z + pushZ * DEAD_END_ROCK_COLLISION_RADIUS_M
      collidedWall = true
    }
  }

  const minY = unionFloorY + PLAYER_FLOOR_MARGIN
  const maxY = Math.max(minY, unionCeilY - PLAYER_CEIL_MARGIN)
  const clampedY = clampLocal(nextPos.y, minY, maxY)
  const collidedCeiling = nextPos.y > maxY + 0.001
  const floorClearance = Math.max(0, clampedY - unionFloorY)

  const pos: Vec3 = { x: clampedX, y: clampedY, z: clampedZ }
  const progressPct = clampLocal((-clampedZ / TARGET_PROGRESS_Z_M) * 100, 0, 100)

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
    nearJunctionId: findNearestJunctionId(pos),
  }
}

export function sampleExploredKeys(pos: Vec3, radiusM: number): string[] {
  const keys: string[] = []
  for (const tunnel of CAVE_TUNNELS) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const cand = projectToSegment(pos, tunnel, i)
      if (cand.radialDist <= radiusM) {
        keys.push(`${tunnel.id}:${i}`)
      }
    }
  }
  return keys
}
