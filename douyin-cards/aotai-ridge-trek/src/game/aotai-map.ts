export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface AotaiZoneDef {
  id:
    | 'tangkou_forest'
    | 'bonsai_garden'
    | 'nav_tower'
    | 'yaowang_ridge'
    | 'maijie_ridge'
    | 'shuowozi_camp'
    | 'stone_sea'
    | 'wanxian_array'
    | 'baxian_summit'
  index: number
  chapterIndex: 1 | 2 | 3 | 4 | 5 | 6
  name: string
  shortName: string
  zStart: number
  zEnd: number
  minElevationM: number
  maxElevationM: number
  crosswindFactor: number
  shelterFactor: number
  screeFactor: number
  treeFactor: number
  snowBase: number
  ambientLogs: string[]
}

export interface AotaiCampDef {
  id:
    | 'camp_2900'
    | 'bonsai_camp'
    | 'yaowang_camp'
    | 'shuowozi_camp'
    | 'stone_sea_camp'
    | 'dayehai_camp'
  name: string
  shortName: string
  pos: Vec3
  radiusM: number
  shelterFactor: number
  hasWater: boolean
  elevationM: number
  desc: string
}

export interface AotaiLandmarkDef {
  id:
    | 'tangkou_gate'
    | 'swollen_stream'
    | 'ban_sign_2560'
    | 'huoshaopo'
    | 'camp_2900'
    | 'timberline_overlook'
    | 'bonsai_camp'
    | 'nav_tower'
    | 'yaowang_ruins'
    | 'maijie_ridge'
    | 'shuowozi'
    | 'baiyun_exit'
    | 'feijiliang'
    | 'mist_deadend'
    | 'stone_sea_camp'
    | 'baxian_temple'
    | 'dayehai_lake'
  name: string
  shortName: string
  pos: Vec3
  elevationM: number
  kind: 'start' | 'landmark' | 'camp' | 'exit' | 'danger' | 'summit' | 'lake'
}

export interface AotaiCairn {
  id: string
  x: number
  y: number
  z: number
  side: -1 | 1
  isWarning?: boolean
}

export interface TrekCollisionResult {
  pos: Vec3
  groundY: number
  normal: Vec3
  elevationM: number
  zone: AotaiZoneDef
  progressPct: number
  collidedBoundary: boolean
  nearCliffEdge: boolean
  inDeadEnd: boolean
  inStreamZone: boolean
  nearbyInteractableId: string | null
  nearBaiyunExit: boolean
  nearCampId: AotaiCampDef['id'] | null
  nearSummit: boolean
  slopeDeg: number
  pathDist: number
  crosswindFactor: number
}

/** Unified elevation formula across all 6 chapters: elevationM = ELEVATION_BASE_M + heightY * ELEVATION_SCALE */
export const ELEVATION_BASE_M = 2800
export const ELEVATION_SCALE = 38
/** All post-盆景园 geometry shifts north by -150m to make room for Chapter 1 (塘口 1800m -> 盆景园 3250m). */
export const CH1_OFFSET_Z = -150
export const CORRIDOR_START_Z = 0
export const CORRIDOR_END_Z = -570
export const CORRIDOR_RENDER_HALF_W = 85

export const AOTAI_MAP_BOUNDS = {
  minX: -115,
  maxX: 115,
  minZ: -594,
  maxZ: 24,
}

export const STREAM_Z = -26
export const STREAM_HALF_LEN_Z = 2.6
export const STREAM_HALF_WIDTH_X = 8.5
export const SHUOWOZI_SPRING_Z = -400

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Smooth deterministic trigonometric micro-relief (C-infinity continuous, zero NaN). */
function fbmTrig(x: number, z: number): number {
  const n1 = Math.sin(x * 0.057 + z * 0.031) * Math.cos(z * 0.043 - x * 0.029)
  const n2 = Math.sin(x * 0.131 - z * 0.097 + 1.4) * Math.cos(z * 0.119 + x * 0.071 + 0.7) * 0.5
  const n3 = Math.sin(x * 0.289 + z * 0.241 + 2.6) * 0.22
  return (n1 + n2 + n3) / 1.72
}

function ridgeNoise(x: number, z: number): number {
  const a = Math.sin(x * 0.041 + Math.cos(z * 0.037) * 1.1)
  const b = Math.cos(z * 0.053 - Math.sin(x * 0.029) * 0.9)
  return 1 - Math.abs(a * b)
}

/** Convert Qinling altitude in meters to local world Y height. */
export function elevationToHeightY(elevationM: number): number {
  return (elevationM - ELEVATION_BASE_M) / ELEVATION_SCALE
}

/** Convert local world Y height back to real Qinling elevation in meters. */
export function heightYToElevationM(heightY: number): number {
  return ELEVATION_BASE_M + heightY * ELEVATION_SCALE
}

/** Winding main ridge centerline X for any longitudinal coordinate z. */
export function sampleRidgeCenterX(z: number): number {
  const cz = clamp(z, AOTAI_MAP_BOUNDS.minZ, AOTAI_MAP_BOUNDS.maxZ)
  return (
    Math.sin(cz * 0.017) * 16.5 +
    Math.sin(cz * 0.041) * 6.5 +
    Math.sin(cz * 0.0082) * 8.5
  )
}

interface SpineKeyframe {
  z: number
  elevM: number
  halfWidth: number
}

// Smooth elevation & corridor width spine along real Aotai geography.
// z runs from +24 (south approach) through 0 (塘口村 1800m), -150 (盆景园 3250m) to -594 (north past 拔仙台).
const SPINE_KEYS: SpineKeyframe[] = [
  // Chapter 1: 塘口村 1800m -> 盆景园营地 3250m
  { z: 24, elevM: 1730, halfWidth: 11.5 },
  { z: 0, elevM: 1800, halfWidth: 10.5 }, // 塘口村登山口
  { z: -26, elevM: 2120, halfWidth: 8.5 }, // 暴涨山涧涉水浅滩
  { z: -56, elevM: 2560, halfWidth: 7.8 }, // 2560m 禁穿警示牌垭口
  { z: -86, elevM: 2790, halfWidth: 6.2 }, // 火烧坡核心陡坡
  { z: -108, elevM: 2900, halfWidth: 9.5 }, // 2900 林线营地
  { z: -132, elevM: 3120, halfWidth: 9.8 }, // 林线垭口豁然开朗观景点
  { z: -150, elevM: 3250, halfWidth: 12.2 }, // 盆景园营地 (衔接 D2)
  // Chapters 2–6 shifted by CH1_OFFSET_Z (-150)
  { z: -28 + CH1_OFFSET_Z, elevM: 3315, halfWidth: 11.4 },
  { z: -55 + CH1_OFFSET_Z, elevM: 3380, halfWidth: 10.2 }, // 林线出口
  { z: -88 + CH1_OFFSET_Z, elevM: 3476, halfWidth: 7.4 }, // 鳌山导航架
  { z: -110 + CH1_OFFSET_Z, elevM: 3422, halfWidth: 8.6 }, // 西跑马梁垭口
  { z: -144 + CH1_OFFSET_Z, elevM: 3361, halfWidth: 9.8 }, // 药王庙营地
  { z: -170 + CH1_OFFSET_Z, elevM: 3465, halfWidth: 5.6 }, // 麦秸岭南端收窄
  { z: -186 + CH1_OFFSET_Z, elevM: 3492, halfWidth: 2.35 }, // 麦秸岭“刀劈梁”刃脊
  { z: -202 + CH1_OFFSET_Z, elevM: 3500, halfWidth: 2.25 }, // 刀劈梁极窄段
  { z: -218 + CH1_OFFSET_Z, elevM: 3452, halfWidth: 2.75 }, // 刀劈梁北端
  { z: -232 + CH1_OFFSET_Z, elevM: 3318, halfWidth: 6.4 },
  { z: -252 + CH1_OFFSET_Z, elevM: 3100, halfWidth: 11.8 }, // 水窝子避风营地
  { z: -275 + CH1_OFFSET_Z, elevM: 3255, halfWidth: 8.8 },
  { z: -305 + CH1_OFFSET_Z, elevM: 3481, halfWidth: 7.2 }, // 飞机梁
  { z: -326 + CH1_OFFSET_Z, elevM: 3508, halfWidth: 10.5 }, // 九重石海前缘
  { z: -338 + CH1_OFFSET_Z, elevM: 3518, halfWidth: 11.0 }, // 石海避风营地
  { z: -355 + CH1_OFFSET_Z, elevM: 3540, halfWidth: 8.6 }, // 万仙阵入口
  { z: -376 + CH1_OFFSET_Z, elevM: 3655, halfWidth: 6.8 },
  { z: -396 + CH1_OFFSET_Z, elevM: 3771.2, halfWidth: 8.4 }, // 拔仙台顶峰平顶台地
  { z: -420 + CH1_OFFSET_Z, elevM: 3685, halfWidth: 7.5 },
  { z: -444 + CH1_OFFSET_Z, elevM: 3605, halfWidth: 8.0 },
]

function sampleSpine(z: number): { elevM: number; halfWidth: number } {
  const cz = clamp(z, AOTAI_MAP_BOUNDS.minZ, AOTAI_MAP_BOUNDS.maxZ)
  for (let i = 0; i < SPINE_KEYS.length - 1; i++) {
    const a = SPINE_KEYS[i]
    const b = SPINE_KEYS[i + 1]
    if (cz <= a.z && cz >= b.z) {
      const u = clamp((a.z - cz) / Math.max(1e-6, a.z - b.z), 0, 1)
      const t = u * u * (3 - 2 * u)
      return {
        elevM: lerp(a.elevM, b.elevM, t),
        halfWidth: lerp(a.halfWidth, b.halfWidth, t),
      }
    }
  }
  const last = SPINE_KEYS[SPINE_KEYS.length - 1]
  return { elevM: last.elevM, halfWidth: last.halfWidth }
}

/** Main ridge walkable half-width in meters at coordinate z. */
export function sampleWalkableHalfWidth(z: number): number {
  return sampleSpine(z).halfWidth
}

interface BranchSeg {
  ax: number
  az: number
  bx: number
  bz: number
  halfWidth: number
  elevA: number
  elevB: number
}

export const BAIYUN_START_Z = -254 + CH1_OFFSET_Z // -404
const BAIYUN_START_X = sampleRidgeCenterX(BAIYUN_START_Z)
const BAIYUN_END_X = BAIYUN_START_X + 23
const BAIYUN_END_Z = BAIYUN_START_Z

export const MIST_START_Z = -324 + CH1_OFFSET_Z // -474
const MIST_START_X = sampleRidgeCenterX(MIST_START_Z)
const MIST_END_X = MIST_START_X - 24
const MIST_END_Z = -334 + CH1_OFFSET_Z // -484

export const WANXIAN_PASS_Z = -376 + CH1_OFFSET_Z // -526
export const DAYEHAI_FORK_Z = -380 + CH1_OFFSET_Z // -530
export const DAYEHAI_FORK_X = sampleRidgeCenterX(DAYEHAI_FORK_Z)
export const DAYEHAI_OVERLOOK_X = 21.11
export const DAYEHAI_OVERLOOK_Z = -538

const SIDE_BRANCHES: {
  id: 'baiyun_exit' | 'mist_deadend' | 'dayehai_overlook'
  seg: BranchSeg
}[] = [
  {
    id: 'baiyun_exit',
    seg: {
      ax: BAIYUN_START_X,
      az: BAIYUN_START_Z,
      bx: BAIYUN_END_X,
      bz: BAIYUN_END_Z,
      halfWidth: 4.0,
      elevA: 3102,
      elevB: 3042,
    },
  },
  {
    id: 'mist_deadend',
    seg: {
      ax: MIST_START_X,
      az: MIST_START_Z,
      bx: MIST_END_X,
      bz: MIST_END_Z,
      halfWidth: 3.1,
      elevA: 3507,
      elevB: 3542,
    },
  },
  {
    id: 'dayehai_overlook',
    seg: {
      ax: DAYEHAI_FORK_X,
      az: DAYEHAI_FORK_Z,
      bx: DAYEHAI_OVERLOOK_X,
      bz: DAYEHAI_OVERLOOK_Z,
      halfWidth: 3.8,
      elevA: 3678,
      elevB: 3625,
    },
  },
]

function projectToSeg2D(x: number, z: number, seg: BranchSeg) {
  const dx = seg.bx - seg.ax
  const dz = seg.bz - seg.az
  const lenSq = Math.max(1e-6, dx * dx + dz * dz)
  const t = clamp(((x - seg.ax) * dx + (z - seg.az) * dz) / lenSq, 0, 1)
  const px = seg.ax + dx * t
  const pz = seg.az + dz * t
  const dist = Math.hypot(x - px, z - pz)
  return { t, px, pz, dist }
}

/** Glacial cirque lake 大爷海 (3590m) specification positioned below 拔仙台 summit. */
const DAYEHAI_CENTER_Z = -400 + CH1_OFFSET_Z // -550
const DAYEHAI_CENTER_X = sampleRidgeCenterX(-398 + CH1_OFFSET_Z) + 30
const DAYEHAI_WATER_Y = elevationToHeightY(3590)

export const DAYEHAI_SPEC = {
  name: '大爷海冰斗湖',
  center: {
    x: Number(DAYEHAI_CENTER_X.toFixed(2)),
    y: Number(DAYEHAI_WATER_Y.toFixed(3)),
    z: DAYEHAI_CENTER_Z,
  } as Vec3,
  radius: 17.0,
  waterLevelY: Number(DAYEHAI_WATER_Y.toFixed(3)),
  elevationM: 3590,
}

export const DAYEHAI_LAKE_CENTER: Vec3 = DAYEHAI_SPEC.center
export const DAYEHAI_RADIUS = DAYEHAI_SPEC.radius

// Flattened landmark/camp pads so 3D buildings, signs, and tents sit flush with terrain.
const FLAT_PADS: { x: number; z: number; innerR: number; outerR: number }[] = [
  // Chapter 1 pads
  { x: sampleRidgeCenterX(0), z: 0, innerR: 4.5, outerR: 11 },
  { x: sampleRidgeCenterX(-56), z: -56, innerR: 3.2, outerR: 7.5 },
  { x: sampleRidgeCenterX(-108), z: -108, innerR: 5.0, outerR: 10.5 },
  { x: sampleRidgeCenterX(-150), z: -150, innerR: 5.5, outerR: 12 },
  // Chapters 2–6 pads shifted by CH1_OFFSET_Z
  { x: sampleRidgeCenterX(-88 + CH1_OFFSET_Z), z: -88 + CH1_OFFSET_Z, innerR: 3.4, outerR: 8.5 },
  { x: sampleRidgeCenterX(-144 + CH1_OFFSET_Z), z: -144 + CH1_OFFSET_Z, innerR: 5.5, outerR: 12 },
  { x: sampleRidgeCenterX(-252 + CH1_OFFSET_Z), z: -252 + CH1_OFFSET_Z, innerR: 6.5, outerR: 13.5 },
  { x: BAIYUN_END_X, z: BAIYUN_END_Z, innerR: 3.5, outerR: 8 },
  { x: sampleRidgeCenterX(-338 + CH1_OFFSET_Z) + 4.5, z: -338 + CH1_OFFSET_Z, innerR: 4.8, outerR: 10 },
  { x: DAYEHAI_OVERLOOK_X, z: DAYEHAI_OVERLOOK_Z, innerR: 4.0, outerR: 7.5 },
  { x: sampleRidgeCenterX(-396 + CH1_OFFSET_Z), z: -396 + CH1_OFFSET_Z, innerR: 4.8, outerR: 11 },
]

function samplePadFlattenFactor(x: number, z: number): number {
  let flatten = 0
  for (const pad of FLAT_PADS) {
    const d = Math.hypot(x - pad.x, z - pad.z)
    if (d < pad.outerR) {
      flatten = Math.max(flatten, 1 - smoothstep(pad.innerR, pad.outerR, d))
    }
  }
  return flatten
}

/**
 * Deterministic, smooth continuous terrain height in local world meters.
 * Single source of truth shared between physics/collision and Three.js terrain chunks/shadowmap.
 */
export function sampleTerrainHeight(x: number, z: number): number {
  const cz = clamp(z, AOTAI_MAP_BOUNDS.minZ - 5, AOTAI_MAP_BOUNDS.maxZ + 5)
  const cx = sampleRidgeCenterX(cz)
  const spine = sampleSpine(cz)
  const spineY = elevationToHeightY(spine.elevM)
  const dx = x - cx
  const absDx = Math.abs(dx)
  const hw = spine.halfWidth

  // Cliff steepness: dramatically sharper across 麦秸岭 (shifted by CH1_OFFSET_Z)
  const ridgeNegZ = -(cz - CH1_OFFSET_Z)
  const maijieMask =
    smoothstep(160, 182, ridgeNegZ) * (1 - smoothstep(218, 238, ridgeNegZ))
  // Forest valley walls rise gently beside 塘口村 & 火烧坡, open wide past 盆景园
  const forestMask = 1 - smoothstep(-132, -96, cz)
  const valleyBaseY = lerp(lerp(-36, -50, maijieMask), spineY - 12, forestMask * 0.45)

  const shoulderOut = Math.max(0, absDx - hw)
  const dropScale = lerp(34, 15.5, maijieMask)
  const rawDrop = 1 - Math.exp(-Math.pow(shoulderOut / dropScale, 1.48))
  const flankDropY = rawDrop * (spineY - valleyBaseY + 12) * lerp(1.0, 0.55, forestMask)

  const crownRatio = clamp(absDx / Math.max(1.5, hw), 0, 1)
  const crownDrop = crownRatio * crownRatio * lerp(0.55, 0.25, maijieMask)

  // Secondary flanking peaks in the far distance (x > ±38m) for dramatic Qinling skyline
  const flankPeakMask = smoothstep(32, 68, absDx) * (1 - maijieMask * 0.55)
  const flankRidges =
    flankPeakMask *
    (ridgeNoise(x * 0.72, cz * 0.58) * 14.5 +
      Math.max(0, Math.sin(cz * 0.029 + (dx > 0 ? 0.6 : 2.1))) * 6.5 -
      6.0)

  // Forest canyon flanking walls rise softly for deep shaded valley atmosphere in Chapter 1
  const canyonWall = forestMask * smoothstep(hw + 2, hw + 28, absDx) * 11.5

  const padFlat = samplePadFlattenFactor(x, cz)
  const pathCenterMask = smoothstep(0.8, 3.8, absDx)
  const stoneMask = smoothstep(275, 310, ridgeNegZ)
  const microAmp =
    lerp(0.38, 1.15, stoneMask) *
    (1 - padFlat * 0.92) *
    lerp(0.28, 1.0, pathCenterMask)
  const outerAmp = smoothstep(hw, hw + 22, absDx) * 5.2
  const detail = fbmTrig(x, cz) * (microAmp + outerAmp)

  let h = spineY - crownDrop - flankDropY + flankRidges + canyonWall + detail

  // Shallow carved gully across 暴涨山涧 (z = -26) so the Fresnel stream sits naturally inside terrain
  const streamDZ = Math.abs(cz - STREAM_Z)
  if (streamDZ < 5.5) {
    const gully = 1 - smoothstep(1.2, 5.5, streamDZ)
    h -= gully * 0.42
  }

  // Blend in the two real side-branches (白云峡 safe exit right, 迷途石海 dead-end left)
  for (const br of SIDE_BRANCHES) {
    const proj = projectToSeg2D(x, cz, br.seg)
    const blendW = 1 - smoothstep(br.seg.halfWidth, br.seg.halfWidth + 14, proj.dist)
    if (blendW > 0.001) {
      const targetY =
        elevationToHeightY(lerp(br.seg.elevA, br.seg.elevB, proj.t)) +
        fbmTrig(x * 1.1, cz * 1.1) * 0.25 * (1 - padFlat)
      h = lerp(h, targetY, blendW)
    }
  }

  // Carve glacial cirque bowl for 大爷海 (3590m)
  const dLake = Math.hypot(x - DAYEHAI_CENTER_X, cz - DAYEHAI_CENTER_Z)
  if (dLake < 29.0) {
    const basinFloor = DAYEHAI_WATER_Y - 3.2
    const rimOuterY = DAYEHAI_WATER_Y + 4.8 + Math.max(0, Math.sin(x * 0.21 + cz * 0.17)) * 2.2
    if (dLake <= 15.8) {
      const bowlT = smoothstep(0, 15.8, dLake)
      h = lerp(basinFloor, DAYEHAI_WATER_Y - 0.15, bowlT * bowlT)
    } else if (dLake <= 20.5) {
      const collarT = smoothstep(15.8, 20.5, dLake)
      const collarH = Math.max(h, lerp(DAYEHAI_WATER_Y + 0.1, rimOuterY, collarT))
      h = lerp(DAYEHAI_WATER_Y - 0.15, collarH, collarT)
    } else {
      const outerT = smoothstep(20.5, 29.0, dLake)
      const wallH = Math.max(h, rimOuterY)
      h = lerp(wallH, h, outerT)
    }
  }

  // Keep flat pad centers silky-level at exact spine altitude (overlook pad beats lake rim wall)
  if (padFlat > 0.001) {
    const nearestPadSpineY = elevationToHeightY(sampleSpine(cz).elevM)
    const dBaiyun = Math.hypot(x - BAIYUN_END_X, cz - BAIYUN_END_Z)
    const dDayehaiOverlook = Math.hypot(x - DAYEHAI_OVERLOOK_X, cz - DAYEHAI_OVERLOOK_Z)
    const targetPadY =
      dDayehaiOverlook < 7.5
        ? elevationToHeightY(3625)
        : dBaiyun < 10
          ? elevationToHeightY(3042)
          : nearestPadSpineY
    const weight = dDayehaiOverlook < 7.5 ? padFlat : padFlat * 0.85
    h = lerp(h, targetPadY, weight)
  }

  return Number.isFinite(h) ? h : spineY
}

/** Unit surface normal via central finite differences of `sampleTerrainHeight`. */
export function sampleTerrainNormal(x: number, z: number): Vec3 {
  const eps = 0.45
  const hL = sampleTerrainHeight(x - eps, z)
  const hR = sampleTerrainHeight(x + eps, z)
  const hD = sampleTerrainHeight(x, z - eps)
  const hU = sampleTerrainHeight(x, z + eps)
  const nx = hL - hR
  const ny = 2 * eps
  const nz = hD - hU
  const len = Math.max(1e-6, Math.hypot(nx, ny, nz))
  return { x: nx / len, y: ny / len, z: nz / len }
}

/** Real Qinling altitude in meters (1800m – 3771.2m range on main ridge). */
export function sampleElevationM(x: number, z: number): number {
  return Number(heightYToElevationM(sampleTerrainHeight(x, z)).toFixed(1))
}

/** Distance in meters to the nearest trail centerline (main ridge or active side branch). */
export function samplePathDist(x: number, z: number): number {
  let d = Math.abs(x - sampleRidgeCenterX(z))
  for (const br of SIDE_BRANCHES) {
    const proj = projectToSeg2D(x, z, br.seg)
    if (proj.dist < d) d = proj.dist
  }
  return d
}

/** Unsigned lateral distance to main ridge centerline only. */
export function sampleMainRidgeDist(x: number, z: number): number {
  return Math.abs(x - sampleRidgeCenterX(z))
}

export const AOTAI_ZONES: AotaiZoneDef[] = [
  {
    id: 'tangkou_forest',
    index: 1,
    chapterIndex: 1,
    name: '塘口密林与火烧坡',
    shortName: '塘口林道',
    zStart: 24,
    zEnd: -108,
    minElevationM: 1800,
    maxElevationM: 2900,
    crosswindFactor: 0.18,
    shelterFactor: 0.82,
    screeFactor: 0.18,
    treeFactor: 1.0,
    snowBase: 0.02,
    ambientLogs: [
      '湿泥松针散发着深秋腐殖土气息，林冠尚能替你挡住高空横风。',
      '连续拔升极易在硬壳与羽绒内闷汗，留意「内层湿度」指标及时控速。',
      '前方山口出现红白警示牌，现实中保护区核心区严禁非法穿越。',
    ],
  },
  {
    id: 'bonsai_garden',
    index: 2,
    chapterIndex: 1,
    name: '林线垭口·盆景园营地',
    shortName: '盆景园',
    zStart: -108,
    zEnd: -158,
    minElevationM: 2900,
    maxElevationM: 3280,
    crosswindFactor: 0.30,
    shelterFactor: 0.66,
    screeFactor: 0.16,
    treeFactor: 0.82,
    snowBase: 0.10,
    ambientLogs: [
      '翻过林线垭口视野骤然炸开，秦岭云海与鳌山大梁首次完整显现！',
      '苍劲扭曲的太白红杉染透琥珀金黄，2900 至 3250 米是宝贵缓冲带。',
      '前方即是盆景园营地，建议核查内层湿度与保暖层再踏入无遮蔽主脊。',
    ],
  },
  {
    id: 'nav_tower',
    index: 3,
    chapterIndex: 2,
    name: '鳌山导航架',
    shortName: '导航架',
    zStart: -158,
    zEnd: -110 + CH1_OFFSET_Z,
    minElevationM: 3280,
    maxElevationM: 3476,
    crosswindFactor: 0.58,
    shelterFactor: 0.28,
    screeFactor: 0.42,
    treeFactor: 0.22,
    snowBase: 0.22,
    ambientLogs: [
      '锈蚀钢桁架测绘塔立在风口，视线陡然开阔至秦岭云海。',
      '导航架一带无树木遮挡，阵风明显增强。',
      '云海在脚下两侧翻涌，记得盯紧玛尼堆与离线轨迹。',
    ],
  },
  {
    id: 'yaowang_ridge',
    index: 4,
    chapterIndex: 2,
    name: '西跑马梁与药王庙',
    shortName: '药王庙',
    zStart: -110 + CH1_OFFSET_Z,
    zEnd: -170 + CH1_OFFSET_Z,
    minElevationM: 3361,
    maxElevationM: 3465,
    crosswindFactor: 0.46,
    shelterFactor: 0.52,
    screeFactor: 0.35,
    treeFactor: 0.1,
    snowBase: 0.26,
    ambientLogs: [
      '西跑马梁草甸起伏开阔，是少见的平缓梁顶路段。',
      '青灰石砌药王庙残墙可借风避寒，也是重要休整营地。',
      '向北望去，麦秸岭陡峭如刃的剪影渐渐逼近。',
    ],
  },
  {
    id: 'maijie_ridge',
    index: 5,
    chapterIndex: 2,
    name: '麦秸岭“刀劈梁”',
    shortName: '麦秸岭',
    zStart: -170 + CH1_OFFSET_Z,
    zEnd: -230 + CH1_OFFSET_Z,
    minElevationM: 3452,
    maxElevationM: 3500,
    crosswindFactor: 0.96,
    shelterFactor: 0.08,
    screeFactor: 0.72,
    treeFactor: 0.0,
    snowBase: 0.32,
    ambientLogs: [
      '脚下刃脊不足五米宽，两侧深壑云海直坠千米！',
      '横切侧风呼啸撕扯外帐与冲锋衣，务必贴近中轴慢行。',
      '不要在刃脊边缘久留拍照，稳住重心与登山杖支点。',
    ],
  },
  {
    id: 'shuowozi_camp',
    index: 6,
    chapterIndex: 3,
    name: '水窝子避风营地',
    shortName: '水窝子',
    zStart: -230 + CH1_OFFSET_Z,
    zEnd: -275 + CH1_OFFSET_Z,
    minElevationM: 3100,
    maxElevationM: 3320,
    crosswindFactor: 0.22,
    shelterFactor: 0.86,
    screeFactor: 0.22,
    treeFactor: 0.85,
    snowBase: 0.18,
    ambientLogs: [
      '海拔骤降进落叶松避风谷底，耳畔风声顿时沉寂许多。',
      '水窝子拥有宝贵水源，右侧支岔通往「白云峡安全下撤口」。',
      '如遇暴雪预警或失温苗头，在此果断下撤是最明智的选择。',
    ],
  },
  {
    id: 'stone_sea',
    index: 7,
    chapterIndex: 4,
    name: '飞机梁与九重石海',
    shortName: '九重石海',
    zStart: -275 + CH1_OFFSET_Z,
    zEnd: -355 + CH1_OFFSET_Z,
    minElevationM: 3320,
    maxElevationM: 3540,
    crosswindFactor: 0.74,
    shelterFactor: 0.24,
    screeFactor: 0.98,
    treeFactor: 0.0,
    snowBase: 0.4,
    ambientLogs: [
      '第四纪冰川搬运的花岗岩巨石层层叠叠，落脚须先试稳再承重。',
      '大雾起时石海极易辨向混淆，左侧有迷途死胡同支岔。',
      '避风石阵环可作为冲顶前的最后一处应急扎营点。',
    ],
  },
  {
    id: 'wanxian_array',
    index: 8,
    chapterIndex: 5,
    name: '万仙阵与大爷海',
    shortName: '万仙阵',
    zStart: -355 + CH1_OFFSET_Z,
    zEnd: -382 + CH1_OFFSET_Z,
    minElevationM: 3540,
    maxElevationM: 3689,
    crosswindFactor: 0.84,
    shelterFactor: 0.20,
    screeFactor: 0.85,
    treeFactor: 0.0,
    snowBase: 0.52,
    ambientLogs: [
      '踏入 3540m–3689m 万仙阵冰川石塔风口，植被彻底归零，呼吸开始加深。',
      '海拔逼近 3600m 稀薄空气层，切回 1x 匀步是最聪明的体能分配。',
      '右侧支岔通往大爷海观景石屋，可近距离俯瞰 3590m 蓝宝石冰斗湖。',
    ],
  },
  {
    id: 'baxian_summit',
    index: 9,
    chapterIndex: 6,
    name: '拔仙台顶峰',
    shortName: '拔仙台',
    zStart: -382 + CH1_OFFSET_Z,
    zEnd: AOTAI_MAP_BOUNDS.minZ,
    minElevationM: 3689,
    maxElevationM: 3771.2,
    crosswindFactor: 0.90,
    shelterFactor: 0.16,
    screeFactor: 0.90,
    treeFactor: 0.0,
    snowBase: 0.62,
    ambientLogs: [
      '终章陡雪脊就在脚下，古庙残垣在破晓金光中巍然矗立！',
      '稳住最后几步顶峰横风，即将站上秦岭最高点 3771.2m。',
      '登顶后可自由环视 360° 云海雪峰，俯瞰东侧冰斗湖大爷海。',
    ],
  },
]

export function sampleZoneAt(_x: number, z: number): AotaiZoneDef {
  for (const zone of AOTAI_ZONES) {
    if (z <= zone.zStart && z > zone.zEnd) {
      return zone
    }
  }
  return z > AOTAI_ZONES[0].zStart
    ? AOTAI_ZONES[0]
    : AOTAI_ZONES[AOTAI_ZONES.length - 1]
}

function makePos(x: number, z: number): Vec3 {
  return {
    x: Number(x.toFixed(2)),
    y: Number(sampleTerrainHeight(x, z).toFixed(3)),
    z: Number(z.toFixed(2)),
  }
}

// Chapter 1 positions
export const START_POS: Vec3 = makePos(sampleRidgeCenterX(0), 0)
export const STREAM_POS: Vec3 = makePos(sampleRidgeCenterX(STREAM_Z), STREAM_Z)
export const BAN_SIGN_POS: Vec3 = makePos(sampleRidgeCenterX(-56) + 2.4, -56)
export const HUOSHAOPO_POS: Vec3 = makePos(sampleRidgeCenterX(-86), -86)
export const CAMP_2900_POS: Vec3 = makePos(sampleRidgeCenterX(-108), -108)
export const TIMBERLINE_OVERLOOK_POS: Vec3 = makePos(sampleRidgeCenterX(-132), -132)
export const BONSAI_CAMP_POS: Vec3 = makePos(sampleRidgeCenterX(-150), -150)

// Chapters 2–6 positions shifted by CH1_OFFSET_Z
export const NAV_TOWER_POS: Vec3 = makePos(sampleRidgeCenterX(-88 + CH1_OFFSET_Z), -88 + CH1_OFFSET_Z)
export const YAOWANG_POS: Vec3 = makePos(sampleRidgeCenterX(-144 + CH1_OFFSET_Z), -144 + CH1_OFFSET_Z)
export const MAIJIE_GATE_POS: Vec3 = makePos(sampleRidgeCenterX(-170 + CH1_OFFSET_Z), -170 + CH1_OFFSET_Z)
export const MAIJIE_PEAK_POS: Vec3 = makePos(sampleRidgeCenterX(-200 + CH1_OFFSET_Z), -200 + CH1_OFFSET_Z)
export const SHUOWOZI_CAMP_POS: Vec3 = makePos(sampleRidgeCenterX(-252 + CH1_OFFSET_Z), -252 + CH1_OFFSET_Z)
export const SHUOWOZI_SPRING_POS: Vec3 = makePos(sampleRidgeCenterX(SHUOWOZI_SPRING_Z) - 4.2, SHUOWOZI_SPRING_Z)
export const BAIYUN_SIGN_POS: Vec3 = makePos(BAIYUN_START_X + 4.2, BAIYUN_START_Z)
export const BAIYUN_EXIT_POS: Vec3 = makePos(BAIYUN_END_X, BAIYUN_END_Z)
export const FEIJILIANG_POS: Vec3 = makePos(sampleRidgeCenterX(-305 + CH1_OFFSET_Z), -305 + CH1_OFFSET_Z)
export const MIST_FORK_POS: Vec3 = makePos(MIST_START_X, MIST_START_Z)
export const DEAD_END_MIST_POS: Vec3 = makePos(MIST_END_X, MIST_END_Z)
export const STONE_SEA_CAMP_POS: Vec3 = makePos(sampleRidgeCenterX(-338 + CH1_OFFSET_Z) + 4.5, -338 + CH1_OFFSET_Z)
export const WANXIAN_PASS_POS: Vec3 = makePos(sampleRidgeCenterX(WANXIAN_PASS_Z), WANXIAN_PASS_Z)
export const DAYEHAI_FORK_POS: Vec3 = makePos(DAYEHAI_FORK_X, DAYEHAI_FORK_Z)
export const DAYEHAI_OVERLOOK_POS: Vec3 = makePos(DAYEHAI_OVERLOOK_X, DAYEHAI_OVERLOOK_Z)
export const BAXIAN_STELE_POS: Vec3 = makePos(5.82, -544.5)
export const BAXIAN_TEMPLE_POS: Vec3 = makePos(sampleRidgeCenterX(-396 + CH1_OFFSET_Z), -396 + CH1_OFFSET_Z)

export const AOTAI_CAMPS: AotaiCampDef[] = [
  {
    id: 'camp_2900',
    name: '2900 林线营地',
    shortName: '2900营地',
    pos: CAMP_2900_POS,
    radiusM: 9.0,
    shelterFactor: 0.80,
    hasWater: true,
    elevationM: 2900,
    desc: '林线内高遮蔽度避风林间营地，紧邻山涧水源，适合烘烤排湿与初段休整。',
  },
  {
    id: 'bonsai_camp',
    name: '盆景园营地',
    shortName: '盆景园',
    pos: BONSAI_CAMP_POS,
    radiusM: 11.0,
    shelterFactor: 0.72,
    hasWater: false,
    elevationM: 3250,
    desc: '太白红杉盆景林环绕的高山草甸营地，第一章终点，建议整备后再上主脊。',
  },
  {
    id: 'yaowang_camp',
    name: '药王庙石墙营地',
    shortName: '药王庙营地',
    pos: YAOWANG_POS,
    radiusM: 9.5,
    shelterFactor: 0.68,
    hasWater: false,
    elevationM: 3361,
    desc: '青灰石砌残墙半围挡风，适合初夜休整，需炉头融雪取水。',
  },
  {
    id: 'shuowozi_camp',
    name: '水窝子避风营地',
    shortName: '水窝子营地',
    pos: SHUOWOZI_CAMP_POS,
    radiusM: 12.0,
    shelterFactor: 0.88,
    hasWater: true,
    elevationM: 3100,
    desc: '落叶松环抱的低洼避风营地，带山涧活水且右侧直通白云峡下撤口。',
  },
  {
    id: 'stone_sea_camp',
    name: '石海避风石阵营地',
    shortName: '石海营地',
    pos: STONE_SEA_CAMP_POS,
    radiusM: 8.8,
    shelterFactor: 0.56,
    hasWater: false,
    elevationM: sampleElevationM(STONE_SEA_CAMP_POS.x, STONE_SEA_CAMP_POS.z),
    desc: '花岗岩巨石垒成的半避风石圈，冲顶拔仙台前最后补能宿营点。',
  },
  {
    id: 'dayehai_camp',
    name: '大爷海观景石屋营地',
    shortName: '大爷海营地',
    pos: DAYEHAI_OVERLOOK_POS,
    radiusM: 7.5,
    shelterFactor: 0.78,
    hasWater: true,
    elevationM: 3625,
    desc: '干砌花岗岩避风石屋旁的冰斗湖观景平台，可便携滤水直饮并备战拔仙台冲顶。',
  },
]

export const AOTAI_LANDMARKS: AotaiLandmarkDef[] = [
  {
    id: 'tangkou_gate',
    name: '塘口村登山口',
    shortName: '塘口',
    pos: START_POS,
    elevationM: 1800,
    kind: 'start',
  },
  {
    id: 'swollen_stream',
    name: '暴涨山涧浅滩',
    shortName: '山涧',
    pos: STREAM_POS,
    elevationM: 2120,
    kind: 'landmark',
  },
  {
    id: 'ban_sign_2560',
    name: '2560m 禁穿警示牌',
    shortName: '2560牌',
    pos: BAN_SIGN_POS,
    elevationM: 2560,
    kind: 'danger',
  },
  {
    id: 'huoshaopo',
    name: '火烧坡陡坡',
    shortName: '火烧坡',
    pos: HUOSHAOPO_POS,
    elevationM: 2790,
    kind: 'landmark',
  },
  {
    id: 'camp_2900',
    name: '2900 林线营地',
    shortName: '2900',
    pos: CAMP_2900_POS,
    elevationM: 2900,
    kind: 'camp',
  },
  {
    id: 'timberline_overlook',
    name: '林线垭口观景点',
    shortName: '林线垭口',
    pos: TIMBERLINE_OVERLOOK_POS,
    elevationM: 3120,
    kind: 'landmark',
  },
  {
    id: 'bonsai_camp',
    name: '盆景园营地',
    shortName: '盆景园',
    pos: BONSAI_CAMP_POS,
    elevationM: 3250,
    kind: 'camp',
  },
  {
    id: 'nav_tower',
    name: '鳌山导航架',
    shortName: '导航架',
    pos: NAV_TOWER_POS,
    elevationM: 3476,
    kind: 'landmark',
  },
  {
    id: 'yaowang_ruins',
    name: '药王庙残墙',
    shortName: '药王庙',
    pos: YAOWANG_POS,
    elevationM: 3361,
    kind: 'camp',
  },
  {
    id: 'maijie_ridge',
    name: '麦秸岭刀劈梁',
    shortName: '麦秸岭',
    pos: MAIJIE_PEAK_POS,
    elevationM: 3500,
    kind: 'danger',
  },
  {
    id: 'shuowozi',
    name: '水窝子营地',
    shortName: '水窝子',
    pos: SHUOWOZI_CAMP_POS,
    elevationM: 3100,
    kind: 'camp',
  },
  {
    id: 'baiyun_exit',
    name: '白云峡安全下撤口',
    shortName: '白云峡下撤',
    pos: BAIYUN_EXIT_POS,
    elevationM: sampleElevationM(BAIYUN_EXIT_POS.x, BAIYUN_EXIT_POS.z),
    kind: 'exit',
  },
  {
    id: 'feijiliang',
    name: '飞机梁垭口',
    shortName: '飞机梁',
    pos: FEIJILIANG_POS,
    elevationM: 3481,
    kind: 'landmark',
  },
  {
    id: 'mist_deadend',
    name: '石海迷途支岔',
    shortName: '迷途支岔',
    pos: DEAD_END_MIST_POS,
    elevationM: sampleElevationM(DEAD_END_MIST_POS.x, DEAD_END_MIST_POS.z),
    kind: 'danger',
  },
  {
    id: 'stone_sea_camp',
    name: '石海避风营地',
    shortName: '石海营地',
    pos: STONE_SEA_CAMP_POS,
    elevationM: sampleElevationM(STONE_SEA_CAMP_POS.x, STONE_SEA_CAMP_POS.z),
    kind: 'camp',
  },
  {
    id: 'baxian_temple',
    name: '拔仙台顶峰',
    shortName: '拔仙台',
    pos: BAXIAN_TEMPLE_POS,
    elevationM: 3771.2,
    kind: 'summit',
  },
  {
    id: 'dayehai_lake',
    name: '大爷海冰斗湖',
    shortName: '大爷海',
    pos: DAYEHAI_LAKE_CENTER,
    elevationM: 3590,
    kind: 'lake',
  },
]

function buildCairns(): AotaiCairn[] {
  const cairns: AotaiCairn[] = []
  let idx = 0
  for (let z = -8; z >= -542; z -= 12.0) {
    const hw = sampleWalkableHalfWidth(z)
    const side: -1 | 1 = idx % 2 === 0 ? 1 : -1
    const offset = Math.min(hw - 0.65, lerp(2.2, 1.35, hw < 4 ? 1 : 0))
    const x = sampleRidgeCenterX(z) + side * offset
    const isWarning =
      (z <= -50 && z >= -92) ||
      (z <= -172 + CH1_OFFSET_Z && z >= -224 + CH1_OFFSET_Z) ||
      (z <= -316 + CH1_OFFSET_Z && z >= -332 + CH1_OFFSET_Z)
    cairns.push({
      id: `cairn_${idx}`,
      x: Number(x.toFixed(2)),
      y: Number(sampleTerrainHeight(x, z).toFixed(3)),
      z: Number(z.toFixed(2)),
      side,
      isWarning,
    })
    idx += 1
  }
  for (const t of [0.35, 0.72]) {
    const x = lerp(BAIYUN_START_X, BAIYUN_END_X, t)
    const z = lerp(BAIYUN_START_Z, BAIYUN_END_Z, t) + 1.8
    cairns.push({
      id: `cairn_exit_${t}`,
      x: Number(x.toFixed(2)),
      y: Number(sampleTerrainHeight(x, z).toFixed(3)),
      z: Number(z.toFixed(2)),
      side: 1,
    })
  }
  const mx = lerp(MIST_START_X, MIST_END_X, 0.4)
  const mz = lerp(MIST_START_Z, MIST_END_Z, 0.4) - 1.5
  cairns.push({
    id: 'cairn_mist_warn',
    x: Number(mx.toFixed(2)),
    y: Number(sampleTerrainHeight(mx, mz).toFixed(3)),
    z: Number(mz.toFixed(2)),
    side: -1,
    isWarning: true,
  })
  return cairns
}

export const AOTAI_CAIRNS: AotaiCairn[] = buildCairns()

/** Resolve player movement onto the continuous terrain corridor (main ridge + side branches). */
export function resolveTrekCollision(_prev: Vec3, next: Vec3): TrekCollisionResult {
  const clampedZ = clamp(next.z, -558, 4)
  const cx = sampleRidgeCenterX(clampedZ)
  const hw = sampleWalkableHalfWidth(clampedZ)
  const dxMain = next.x - cx
  const overMain = Math.max(0, Math.abs(dxMain) - hw)

  let bestX = clamp(next.x, cx - hw, cx + hw)
  let bestZ = clampedZ
  let bestOverflow = overMain
  let inDeadEnd = false
  let activeIsBranch = false

  for (const br of SIDE_BRANCHES) {
    const proj = projectToSeg2D(next.x, clampedZ, br.seg)
    const overflow = Math.max(0, proj.dist - br.seg.halfWidth)
    if (overflow < bestOverflow) {
      bestOverflow = overflow
      activeIsBranch = true
      inDeadEnd = br.id === 'mist_deadend' && proj.t > 0.35
      if (overflow > 0) {
        const vx = next.x - proj.px
        const vz = clampedZ - proj.pz
        const inv = 1 / Math.max(proj.dist, 1e-6)
        bestX = proj.px + vx * inv * br.seg.halfWidth
        bestZ = proj.pz + vz * inv * br.seg.halfWidth
      } else {
        bestX = next.x
        bestZ = clampedZ
      }
    }
  }

  let collidedBoundary = bestOverflow > 0.01

  const dDeadEnd = Math.hypot(bestX - DEAD_END_MIST_POS.x, bestZ - DEAD_END_MIST_POS.z)
  if (dDeadEnd < 1.9) {
    const inv = 1 / Math.max(dDeadEnd, 1e-4)
    bestX = DEAD_END_MIST_POS.x + (bestX - DEAD_END_MIST_POS.x) * inv * 1.9
    bestZ = DEAD_END_MIST_POS.z + (bestZ - DEAD_END_MIST_POS.z) * inv * 1.9
    collidedBoundary = true
    inDeadEnd = true
  }

  const dLake = Math.hypot(bestX - DAYEHAI_CENTER_X, bestZ - DAYEHAI_CENTER_Z)
  const lakeRimMin = DAYEHAI_RADIUS + 1.5
  if (dLake < lakeRimMin) {
    const inv = 1 / Math.max(dLake, 1e-4)
    bestX = DAYEHAI_CENTER_X + (bestX - DAYEHAI_CENTER_X) * inv * lakeRimMin
    bestZ = DAYEHAI_CENTER_Z + (bestZ - DAYEHAI_CENTER_Z) * inv * lakeRimMin
    collidedBoundary = true
  }

  const groundY = sampleTerrainHeight(bestX, bestZ)
  const normal = sampleTerrainNormal(bestX, bestZ)
  const slopeDeg = (Math.acos(clamp(normal.y, -1, 1)) * 180) / Math.PI
  const zone = sampleZoneAt(bestX, bestZ)
  const elevationM = heightYToElevationM(groundY)
  const pathDist = samplePathDist(bestX, bestZ)
  const distFromMainCenter = Math.abs(bestX - sampleRidgeCenterX(bestZ))
  const ridgeEdgeMargin = sampleWalkableHalfWidth(bestZ) - distFromMainCenter
  const nearCliffEdge =
    !activeIsBranch &&
    (zone.id === 'maijie_ridge'
      ? ridgeEdgeMargin <= 0.92
      : ridgeEdgeMargin <= 0.55 && zone.crosswindFactor >= 0.55)

  const inStreamZone =
    (Math.abs(bestZ - STREAM_Z) <= STREAM_HALF_LEN_Z &&
      Math.abs(bestX - sampleRidgeCenterX(STREAM_Z)) <= STREAM_HALF_WIDTH_X) ||
    Math.hypot(bestX - SHUOWOZI_SPRING_POS.x, bestZ - SHUOWOZI_SPRING_POS.z) <= 5.2
  const nearbyInteractableId =
    Math.hypot(bestX - BAN_SIGN_POS.x, bestZ - BAN_SIGN_POS.z) <= 5.8
      ? 'ban_sign_2560'
      : Math.hypot(bestX - NAV_TOWER_POS.x, bestZ - NAV_TOWER_POS.z) <= 7.8
        ? 'nav_tower_plaque'
        : Math.hypot(bestX - YAOWANG_POS.x, bestZ - YAOWANG_POS.z) <= 8.2
          ? 'yaowang_wall_shrine'
          : Math.hypot(bestX - MAIJIE_GATE_POS.x, bestZ - MAIJIE_GATE_POS.z) <= 7.0
            ? 'maijie_warning_post'
            : Math.hypot(bestX - SHUOWOZI_SPRING_POS.x, bestZ - SHUOWOZI_SPRING_POS.z) <= 6.5
              ? 'shuowozi_spring'
              : Math.hypot(bestX - BAIYUN_SIGN_POS.x, bestZ - BAIYUN_SIGN_POS.z) <= 5.8
                ? 'baiyun_exit_sign'
                : Math.hypot(bestX - FEIJILIANG_POS.x, bestZ - FEIJILIANG_POS.z) <= 6.5
                  ? 'feijiliang_memorial'
                  : Math.hypot(bestX - STONE_SEA_CAMP_POS.x, bestZ - STONE_SEA_CAMP_POS.z) <= 7.2
                    ? 'stone_sea_ring'
                    : Math.hypot(bestX - WANXIAN_PASS_POS.x, bestZ - WANXIAN_PASS_POS.z) <= 6.5
                      ? 'wanxian_monolith'
                      : Math.hypot(bestX - DAYEHAI_OVERLOOK_POS.x, bestZ - DAYEHAI_OVERLOOK_POS.z) <= 6.5
                        ? 'dayehai_overlook_board'
                        : Math.hypot(bestX - BAXIAN_STELE_POS.x, bestZ - BAXIAN_STELE_POS.z) <= 6.2
                          ? 'baxian_summit_stele'
                          : null

  const nearBaiyunExit =
    Math.hypot(bestX - BAIYUN_EXIT_POS.x, bestZ - BAIYUN_EXIT_POS.z) <= 6.2
  let nearCampId: AotaiCampDef['id'] | null = null
  for (const camp of AOTAI_CAMPS) {
    if (Math.hypot(bestX - camp.pos.x, bestZ - camp.pos.z) <= camp.radiusM) {
      nearCampId = camp.id
      break
    }
  }
  const nearSummit =
    Math.hypot(bestX - BAXIAN_TEMPLE_POS.x, bestZ - BAXIAN_TEMPLE_POS.z) <= 6.8 ||
    bestZ <= -399 + CH1_OFFSET_Z

  const progressPct = clamp(((-bestZ) / Math.abs(BAXIAN_TEMPLE_POS.z)) * 100, 0, 100)

  return {
    pos: { x: bestX, y: groundY, z: bestZ },
    groundY,
    normal,
    elevationM: Number(elevationM.toFixed(1)),
    zone,
    progressPct: Number(progressPct.toFixed(1)),
    collidedBoundary,
    nearCliffEdge,
    inDeadEnd,
    inStreamZone,
    nearbyInteractableId,
    nearBaiyunExit,
    nearCampId,
    nearSummit,
    slopeDeg: Number(slopeDeg.toFixed(1)),
    pathDist: Number(pathDist.toFixed(2)),
    crosswindFactor: activeIsBranch ? zone.crosswindFactor * 0.45 : zone.crosswindFactor,
  }
}

/** Generate grid fog-of-war explored cell keys around `pos` for AlpineGpsMap. */
export const FOG_CELL_SIZE_M = 8

export function sampleExploredKeys(pos: Vec3, radiusM: number): string[] {
  const keys: string[] = []
  const cx = Math.floor(pos.x / FOG_CELL_SIZE_M)
  const cz = Math.floor(pos.z / FOG_CELL_SIZE_M)
  const radCells = Math.ceil(radiusM / FOG_CELL_SIZE_M)
  for (let ix = cx - radCells; ix <= cx + radCells; ix++) {
    for (let iz = cz - radCells; iz <= cz + radCells; iz++) {
      const worldX = (ix + 0.5) * FOG_CELL_SIZE_M
      const worldZ = (iz + 0.5) * FOG_CELL_SIZE_M
      if (Math.hypot(worldX - pos.x, worldZ - pos.z) <= radiusM) {
        keys.push(`${ix},${iz}`)
      }
    }
  }
  return keys
}

export function buildElevationProfileSamples(count = 48): {
  z: number
  progressPct: number
  elevationM: number
}[] {
  const out: { z: number; progressPct: number; elevationM: number }[] = []
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1)
    const z = lerp(0, BAXIAN_TEMPLE_POS.z, t)
    const x = sampleRidgeCenterX(z)
    out.push({
      z: Number(z.toFixed(1)),
      progressPct: Number((t * 100).toFixed(1)),
      elevationM: sampleElevationM(x, z),
    })
  }
  return out
}
