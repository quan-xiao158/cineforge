export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface AotaiZoneDef {
  id:
    | 'bonsai_forest'
    | 'nav_tower'
    | 'yaowang_ridge'
    | 'maijie_ridge'
    | 'shuowozi_camp'
    | 'stone_sea'
    | 'baxian_summit'
  index: number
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
  id: 'yaowang_camp' | 'shuowozi_camp' | 'stone_sea_camp'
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
    | 'start_bonsai'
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
  nearBaiyunExit: boolean
  nearCampId: AotaiCampDef['id'] | null
  nearSummit: boolean
  slopeDeg: number
  pathDist: number
  crosswindFactor: number
}

/** Elevation formula: elevationM = ELEVATION_BASE_M + heightY * ELEVATION_SCALE */
export const ELEVATION_BASE_M = 3100
export const ELEVATION_SCALE = 12
export const CORRIDOR_START_Z = 0
export const CORRIDOR_END_Z = -420
export const CORRIDOR_RENDER_HALF_W = 85

export const AOTAI_MAP_BOUNDS = {
  minX: -115,
  maxX: 115,
  minZ: -440,
  maxZ: 20,
}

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
  const cz = clamp(z, -440, 20)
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

// Smooth monotonic-segment elevation & corridor width spine along real Aotai geography.
// Note: z runs from +20 (south approach) through 0 (盆景园) to -420 (north rim past 拔仙台).
const SPINE_KEYS: SpineKeyframe[] = [
  { z: 20, elevM: 3222, halfWidth: 13.0 },
  { z: 0, elevM: 3250, halfWidth: 12.2 }, // 盆景园起点 (24.4m wide)
  { z: -28, elevM: 3315, halfWidth: 11.4 },
  { z: -55, elevM: 3380, halfWidth: 10.2 }, // 林线出口
  { z: -88, elevM: 3476, halfWidth: 7.4 }, // 鳌山导航架
  { z: -110, elevM: 3422, halfWidth: 8.6 }, // 西跑马梁垭口
  { z: -144, elevM: 3361, halfWidth: 9.8 }, // 药王庙营地 1
  { z: -170, elevM: 3465, halfWidth: 5.6 }, // 麦秸岭南端收窄
  { z: -186, elevM: 3492, halfWidth: 2.35 }, // 麦秸岭“刀劈梁”刃脊 (4.7m!)
  { z: -202, elevM: 3500, halfWidth: 2.25 }, // 刀劈梁极窄段 (4.5m!)
  { z: -218, elevM: 3452, halfWidth: 2.75 }, // 刀劈梁北端 (5.5m)
  { z: -232, elevM: 3318, halfWidth: 6.4 },
  { z: -252, elevM: 3100, halfWidth: 11.8 }, // 水窝子避风营地 2 (盆地最低点)
  { z: -275, elevM: 3255, halfWidth: 8.8 },
  { z: -305, elevM: 3481, halfWidth: 7.2 }, // 飞机梁
  { z: -326, elevM: 3508, halfWidth: 10.5 }, // 九重石海前缘（宽石阵）
  { z: -338, elevM: 3518, halfWidth: 11.0 }, // 石海避风营地 3
  { z: -355, elevM: 3540, halfWidth: 8.6 }, // 万仙阵入口
  { z: -376, elevM: 3655, halfWidth: 6.8 },
  { z: -396, elevM: 3771.2, halfWidth: 8.4 }, // 拔仙台顶峰平顶台地
  { z: -420, elevM: 3685, halfWidth: 7.5 }, // 顶峰北侧落坡
  { z: -440, elevM: 3605, halfWidth: 8.0 },
]

function sampleSpine(z: number): { elevM: number; halfWidth: number } {
  const cz = clamp(z, -440, 20)
  for (let i = 0; i < SPINE_KEYS.length - 1; i++) {
    const a = SPINE_KEYS[i]
    const b = SPINE_KEYS[i + 1]
    // Keys descend in z from +20 to -440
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

const BAIYUN_START_Z = -254
const BAIYUN_START_X = sampleRidgeCenterX(BAIYUN_START_Z)
const BAIYUN_END_X = BAIYUN_START_X + 23
const BAIYUN_END_Z = -254

const MIST_START_Z = -324
const MIST_START_X = sampleRidgeCenterX(MIST_START_Z)
const MIST_END_X = MIST_START_X - 24
const MIST_END_Z = -334

const SIDE_BRANCHES: {
  id: 'baiyun_exit' | 'mist_deadend'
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
const DAYEHAI_CENTER_X = sampleRidgeCenterX(-398) + 30
const DAYEHAI_CENTER_Z = -400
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

// Flattened landmark/camp pads so 3D buildings and tents sit flush with terrain.
const FLAT_PADS: { x: number; z: number; innerR: number; outerR: number }[] = [
  { x: sampleRidgeCenterX(0), z: 0, innerR: 4.5, outerR: 11 },
  { x: sampleRidgeCenterX(-88), z: -88, innerR: 3.4, outerR: 8.5 },
  { x: sampleRidgeCenterX(-144), z: -144, innerR: 5.5, outerR: 12 },
  { x: sampleRidgeCenterX(-252), z: -252, innerR: 6.5, outerR: 13.5 },
  { x: BAIYUN_END_X, z: BAIYUN_END_Z, innerR: 3.5, outerR: 8 },
  { x: sampleRidgeCenterX(-338) + 4.5, z: -338, innerR: 4.8, outerR: 10 },
  { x: sampleRidgeCenterX(-396), z: -396, innerR: 4.8, outerR: 11 },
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
 * Single source of truth shared between physics/collision and Three.js terrain mesh/shadowmap.
 */
export function sampleTerrainHeight(x: number, z: number): number {
  const cz = clamp(z, -445, 25)
  const cx = sampleRidgeCenterX(cz)
  const spine = sampleSpine(cz)
  const spineY = elevationToHeightY(spine.elevM)
  const dx = x - cx
  const absDx = Math.abs(dx)
  const hw = spine.halfWidth

  // Cliff steepness: dramatically sharper across 麦秸岭 (z: -170..-230)
  const negZ = -cz
  const maijieMask =
    smoothstep(160, 182, negZ) * (1 - smoothstep(218, 238, negZ))
  const valleyBaseY = lerp(-24, -44, maijieMask)

  // Normalized lateral position beyond corridor shoulder
  const shoulderOut = Math.max(0, absDx - hw)
  const dropScale = lerp(34, 15.5, maijieMask)
  const rawDrop = 1 - Math.exp(-Math.pow(shoulderOut / dropScale, 1.48))
  const flankDropY = rawDrop * (spineY - valleyBaseY + 12)

  // Subtle rounded crown on top of walkable ridge
  const crownRatio = clamp(absDx / Math.max(1.5, hw), 0, 1)
  const crownDrop = crownRatio * crownRatio * lerp(0.55, 0.25, maijieMask)

  // Secondary flanking peaks in the far distance (x > ±38m) for dramatic Qinling skyline
  const flankPeakMask = smoothstep(32, 68, absDx) * (1 - maijieMask * 0.55)
  const flankRidges =
    flankPeakMask *
    (ridgeNoise(x * 0.72, cz * 0.58) * 14.5 +
      Math.max(0, Math.sin(cz * 0.029 + (dx > 0 ? 0.6 : 2.1))) * 6.5 -
      6.0)

  // Surface micro-relief (suppressed on flat camp/landmark pads and along center trail)
  const padFlat = samplePadFlattenFactor(x, cz)
  const pathCenterMask = smoothstep(0.8, 3.8, absDx)
  const stoneMask = smoothstep(275, 310, negZ)
  const microAmp =
    lerp(0.38, 1.15, stoneMask) *
    (1 - padFlat * 0.92) *
    lerp(0.28, 1.0, pathCenterMask)
  const outerAmp = smoothstep(hw, hw + 22, absDx) * 5.2
  const detail = fbmTrig(x, cz) * (microAmp + outerAmp)

  let h = spineY - crownDrop - flankDropY + flankRidges + detail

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

  // Carve glacial cirque bowl for 大爷海 (3590m, water surface = 40.833m, bottom = 37.8m)
  // Raises a rocky rim collar above water level around the full circle while leaving 拔仙台 summit untouched.
  const dLake = Math.hypot(x - DAYEHAI_CENTER_X, cz - DAYEHAI_CENTER_Z)
  if (dLake < 29.0) {
    const basinFloor = DAYEHAI_WATER_Y - 3.2
    const rimOuterY = DAYEHAI_WATER_Y + 4.8 + Math.max(0, Math.sin(x * 0.21 + cz * 0.17)) * 2.2
    if (dLake <= 15.8) {
      const bowlT = smoothstep(0, 15.8, dLake)
      h = lerp(basinFloor, DAYEHAI_WATER_Y - 0.15, bowlT * bowlT)
    } else if (dLake <= 20.5) {
      // Inner rocky shore collar strictly above waterLevelY so water never spills over a cliff edge
      const collarT = smoothstep(15.8, 20.5, dLake)
      const collarH = Math.max(h, lerp(DAYEHAI_WATER_Y + 0.1, rimOuterY, collarT))
      h = lerp(DAYEHAI_WATER_Y - 0.15, collarH, collarT)
    } else {
      // Blend smoothly from cirque rim wall back into surrounding mountain slopes
      const outerT = smoothstep(20.5, 29.0, dLake)
      const wallH = Math.max(h, rimOuterY)
      h = lerp(wallH, h, outerT)
    }
  }

  // Keep flat pad centers silky-level at exact spine altitude
  if (padFlat > 0.001) {
    const nearestPadSpineY = elevationToHeightY(sampleSpine(cz).elevM)
    // Only pull to spine elevation when near main ridge (not the Baiyun branch end pad)
    const dBaiyun = Math.hypot(x - BAIYUN_END_X, cz - BAIYUN_END_Z)
    const targetPadY =
      dBaiyun < 10 ? elevationToHeightY(3042) : nearestPadSpineY
    h = lerp(h, targetPadY, padFlat * 0.85)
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

/** Real Qinling altitude in meters (3100m – 3771.2m range on main ridge). */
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
    id: 'bonsai_forest',
    index: 1,
    name: '盆景园落叶松林线',
    shortName: '盆景园',
    zStart: 20,
    zEnd: -55,
    minElevationM: 3250,
    maxElevationM: 3380,
    crosswindFactor: 0.24,
    shelterFactor: 0.72,
    screeFactor: 0.14,
    treeFactor: 1.0,
    snowBase: 0.12,
    ambientLogs: [
      '太白红杉染透金黄，林间尚能挡住高空强风。',
      '离开林线前务必核对保温层与头灯电量。',
      '脚下松针与花岗岩碎石交替，海拔稳步抬升。',
    ],
  },
  {
    id: 'nav_tower',
    index: 2,
    name: '鳌山导航架',
    shortName: '导航架',
    zStart: -55,
    zEnd: -110,
    minElevationM: 3380,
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
    index: 3,
    name: '西跑马梁与药王庙',
    shortName: '药王庙',
    zStart: -110,
    zEnd: -170,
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
    index: 4,
    name: '麦秸岭“刀劈梁”',
    shortName: '麦秸岭',
    zStart: -170,
    zEnd: -230,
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
    index: 5,
    name: '水窝子避风营地',
    shortName: '水窝子',
    zStart: -230,
    zEnd: -275,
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
    index: 6,
    name: '飞机梁与九重石海',
    shortName: '九重石海',
    zStart: -275,
    zEnd: -355,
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
    id: 'baxian_summit',
    index: 7,
    name: '万仙阵·拔仙台',
    shortName: '拔仙台',
    zStart: -355,
    zEnd: -440,
    minElevationM: 3540,
    maxElevationM: 3771.2,
    crosswindFactor: 0.88,
    shelterFactor: 0.18,
    screeFactor: 0.9,
    treeFactor: 0.0,
    snowBase: 0.58,
    ambientLogs: [
      '穿过高耸的万仙阵风口，海拔已站上 3600m 以上稀薄空气层。',
      '古庙残垣在寒风中巍然矗立，距秦岭主峰拔仙台仅一步之遥！',
      '俯瞰东侧冰斗洼地，深蓝色的大爷海静卧雪岩环抱之中。',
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

export const START_POS: Vec3 = makePos(sampleRidgeCenterX(0), 0)
export const NAV_TOWER_POS: Vec3 = makePos(sampleRidgeCenterX(-88), -88)
export const YAOWANG_POS: Vec3 = makePos(sampleRidgeCenterX(-144), -144)
export const MAIJIE_PEAK_POS: Vec3 = makePos(sampleRidgeCenterX(-200), -200)
export const SHUOWOZI_CAMP_POS: Vec3 = makePos(sampleRidgeCenterX(-252), -252)
export const BAIYUN_EXIT_POS: Vec3 = makePos(BAIYUN_END_X, BAIYUN_END_Z)
export const FEIJILIANG_POS: Vec3 = makePos(sampleRidgeCenterX(-305), -305)
export const DEAD_END_MIST_POS: Vec3 = makePos(MIST_END_X, MIST_END_Z)
export const STONE_SEA_CAMP_POS: Vec3 = makePos(sampleRidgeCenterX(-338) + 4.5, -338)
export const BAXIAN_TEMPLE_POS: Vec3 = makePos(sampleRidgeCenterX(-396), -396)

export const AOTAI_CAMPS: AotaiCampDef[] = [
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
]

export const AOTAI_LANDMARKS: AotaiLandmarkDef[] = [
  {
    id: 'start_bonsai',
    name: '盆景园起点',
    shortName: '盆景园',
    pos: START_POS,
    elevationM: 3250,
    kind: 'start',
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
  for (let z = -10; z >= -392; z -= 11.5) {
    const hw = sampleWalkableHalfWidth(z)
    const side: -1 | 1 = idx % 2 === 0 ? 1 : -1
    const offset = Math.min(hw - 0.65, lerp(2.2, 1.35, hw < 4 ? 1 : 0))
    const x = sampleRidgeCenterX(z) + side * offset
    const isWarning = (z <= -172 && z >= -224) || (z <= -316 && z >= -332)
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
  // Extra guidance cairns along Baiyun exit branch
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
  // Single misleading warning cairn near mist dead-end mouth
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
  const clampedZ = clamp(next.z, -408, 4)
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

  // Keep player outside collapsed boulder rim at end of the misty dead-end branch
  const dDeadEnd = Math.hypot(bestX - DEAD_END_MIST_POS.x, bestZ - DEAD_END_MIST_POS.z)
  if (dDeadEnd < 1.9) {
    const inv = 1 / Math.max(dDeadEnd, 1e-4)
    bestX = DEAD_END_MIST_POS.x + (bestX - DEAD_END_MIST_POS.x) * inv * 1.9
    bestZ = DEAD_END_MIST_POS.z + (bestZ - DEAD_END_MIST_POS.z) * inv * 1.9
    collidedBoundary = true
    inDeadEnd = true
  }

  // Keep player out of 大爷海 deep water rim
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
    bestZ <= -399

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

export function buildElevationProfileSamples(count = 44): {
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
