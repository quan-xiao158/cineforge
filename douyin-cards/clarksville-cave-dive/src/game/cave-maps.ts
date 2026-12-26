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
  /** World-space ceiling height Y at this node (always > y). */
  ceilY: number
  /** World-space floor height Y at this node (always < y). */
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

export type CaveMapId = 'dos_ojos' | 'clarksville' | 'peacock_springs' | 'jiudun_tiankeng'

export interface CaveTheme {
  fogHex: string
  ambientIntensity: number
  rockRgb: [number, number, number]
  siltHex: string
  sunShaftHex: string
}

export interface CaveSkylight {
  x: number
  y: number
  z: number
  radius: number
  colorHex: string
  depthM: number
  isBlocked?: boolean
}

export interface CaveCurrentZone {
  center: Vec3
  radius: number
  force: Vec3
}

export interface CaveMapDef {
  id: CaveMapId
  name: string
  regionLabel: string
  difficulty: 1 | 2 | 3 | 4 | 5
  depthRangeLabel: string
  waterTempLabel: string
  tempC: number
  tags: string[]
  summary: string
  hazardTip: string
  ambientLogs: string[]
  theme: CaveTheme
  tunnels: CaveTunnel[]
  junctions: CaveJunction[]
  guidelinePaths: Vec3[][]
  startPos: Vec3
  exitPortalPos: Vec3
  falseExitPos: Vec3 | null
  ghostLinePos: Vec3 | null
  deadEndRockPos: Vec3 | null
  sideCachePos: Vec3 | null
  currentZones: CaveCurrentZone[]
  haloclineY: number | null
  sulfideY: number | null
  skylights: CaveSkylight[]
  coldRateMult: number
  blackoutRisk: number
  mapBounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}

function buildLineFromNodes(nodes: TunnelNode[], xOffset: number): Vec3[] {
  return nodes.map((n) => ({
    x: n.x + xOffset,
    y: Math.max(n.floorY + 0.28, Math.min(n.y - 0.34, n.y + (n.floorY - n.y) * 0.42)),
    z: n.z,
  }))
}

function computeMapBounds(tunnels: CaveTunnel[]): {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
} {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const tunnel of tunnels) {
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
}

// 1. Dos Ojos & El Pit (Mexico)
const DOS_OJOS_TUNNELS: CaveTunnel[] = [
  {
    id: 'first_eye',
    zoneId: 'first_eye',
    zoneName: '第一目天然井',
    depthStartM: 6.0,
    depthEndM: 10.5,
    squeezeFactor: 0.08,
    siltVolatility: 0.28,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: 0, rx: 4.2, ceilY: 3.6, floorY: -2.6 },
      { x: -0.6, y: 0, z: -5.5, rx: 3.8, ceilY: 3.3, floorY: -2.4 },
      { x: 0.4, y: 0, z: -10.5, rx: 3.5, ceilY: 3.1, floorY: -2.3 },
      { x: 0, y: 0, z: -14.0, rx: 3.6, ceilY: 3.0, floorY: -2.2 },
    ],
  },
  {
    id: 'barbie_line',
    zoneId: 'barbie_line',
    zoneName: '芭比线天窗廊',
    depthStartM: 10.5,
    depthEndM: 16.0,
    squeezeFactor: 0.12,
    siltVolatility: 0.35,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -14.0, rx: 3.2, ceilY: 2.9, floorY: -2.1 },
      { x: -5.0, y: 0, z: -17.5, rx: 3.1, ceilY: 2.9, floorY: -2.0 },
      { x: -9.0, y: 0, z: -23.0, rx: 3.15, ceilY: 2.95, floorY: -2.0 },
      { x: -8.5, y: 0, z: -29.5, rx: 3.0, ceilY: 2.9, floorY: -2.0 },
      { x: -4.6, y: 0, z: -34.5, rx: 3.05, ceilY: 2.85, floorY: -2.05 },
      { x: 0, y: 0, z: -38.0, rx: 3.2, ceilY: 2.9, floorY: -2.2 },
    ],
  },
  {
    id: 'bat_cave_line',
    zoneId: 'bat_cave_line',
    zoneName: '蝙蝠洞钟乳道',
    depthStartM: 10.5,
    depthEndM: 18.0,
    squeezeFactor: 0.22,
    siltVolatility: 0.55,
    nodes: [
      { x: 0, y: 0, z: -14.0, rx: 3.0, ceilY: 3.0, floorY: -2.1 },
      { x: 4.8, y: 0, z: -17.8, rx: 2.55, ceilY: 3.6, floorY: -1.9 },
      { x: 8.6, y: 0, z: -23.5, rx: 2.5, ceilY: 3.9, floorY: -1.9 },
      { x: 8.2, y: 0, z: -30.2, rx: 2.55, ceilY: 3.8, floorY: -1.9 },
      { x: 4.5, y: 0, z: -34.8, rx: 2.6, ceilY: 3.3, floorY: -2.0 },
      { x: 0, y: 0, z: -38.0, rx: 3.05, ceilY: 2.9, floorY: -2.2 },
    ],
  },
  {
    id: 'el_pit',
    zoneId: 'el_pit',
    zoneName: '深坑盐跃层',
    depthStartM: 16.0,
    depthEndM: 30.0,
    squeezeFactor: 0.1,
    siltVolatility: 0.65,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -38.0, rx: 3.3, ceilY: 2.9, floorY: -2.2 },
      { x: 0.5, y: -1.6, z: -42.5, rx: 4.0, ceilY: 1.9, floorY: -4.0 },
      { x: -0.4, y: -3.5, z: -47.5, rx: 4.6, ceilY: 0.9, floorY: -5.8 },
      { x: 0, y: -4.5, z: -52.5, rx: 4.8, ceilY: 0.5, floorY: -6.5 },
      { x: 0.4, y: -2.5, z: -58.5, rx: 4.2, ceilY: 1.6, floorY: -5.0 },
      { x: 0, y: -0.3, z: -64.0, rx: 3.7, ceilY: 2.9, floorY: -2.6 },
    ],
  },
  {
    id: 'el_pit_alcove',
    zoneId: 'el_pit_alcove',
    zoneName: '深坑雾带暗龛',
    depthStartM: 28.0,
    depthEndM: 29.5,
    squeezeFactor: 0.25,
    siltVolatility: 0.85,
    nodes: [
      { x: 0, y: -4.5, z: -52.5, rx: 3.1, ceilY: -1.8, floorY: -6.4 },
      { x: 4.6, y: -4.2, z: -53.0, rx: 2.4, ceilY: -1.9, floorY: -6.0 },
      { x: 8.2, y: -4.0, z: -53.5, rx: 2.2, ceilY: -1.8, floorY: -5.7 },
    ],
  },
  {
    id: 'second_eye',
    zoneId: 'second_eye',
    zoneName: '第二目天窗出口',
    depthStartM: 12.0,
    depthEndM: 6.0,
    squeezeFactor: 0.06,
    siltVolatility: 0.22,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: -0.3, z: -64.0, rx: 3.8, ceilY: 3.0, floorY: -2.6 },
      { x: 0, y: 0.0, z: -69.0, rx: 4.5, ceilY: 3.9, floorY: -2.9 },
      { x: 0, y: 0.2, z: -74.0, rx: 4.7, ceilY: 4.3, floorY: -3.0 },
    ],
  },
]

const DOS_FIRST_LINE = buildLineFromNodes(DOS_OJOS_TUNNELS[0].nodes, 0.2)
const DOS_BARBIE_LINE = buildLineFromNodes(DOS_OJOS_TUNNELS[1].nodes.slice(1, -1), 0.2)
const DOS_BAT_LINE = buildLineFromNodes(DOS_OJOS_TUNNELS[2].nodes.slice(1, -1), -0.15)
const DOS_PIT_LINE = buildLineFromNodes(DOS_OJOS_TUNNELS[3].nodes, 0.25)
const DOS_SECOND_LINE = buildLineFromNodes(DOS_OJOS_TUNNELS[5].nodes.slice(1, 2), 0.2)

const DOS_OJOS_MAP: CaveMapDef = {
  id: 'dos_ojos',
  name: '双目天然井与深坑',
  regionLabel: '墨西哥 · 尤卡坦',
  difficulty: 2,
  depthRangeLabel: '6–30m',
  waterTempLabel: '25℃',
  tempC: 25,
  tags: ['天窗光幕', '双线并行', '盐跃层', '硫化氢雾'],
  summary: '自第一目天然井入水，双线贯穿芭比厅与蝙蝠洞，下潜穿过盐跃层与硫化氢雾带后经第二目天窗升水。',
  hazardTip: '下潜段 El Pit 经过盐跃层视线重影模糊，底层硫化氢雾带能见度骤降，控稳中性浮力。',
  ambientLogs: [
    '25℃ 翡翠泉水清澈见底，第一目天窗光幕如瀑布倾泻而下。',
    '沿芭比线或蝙蝠洞主绳滑行，头顶钟乳石柱群在蓝光里泛着微影。',
    '下潜靠近 El Pit 盐跃层时淡咸水折射交融，眼前泛起水波重影。',
    '深坑底层乳白硫化氢雾带如云海静躺，控好中性浮力勿搅起雾墙。',
  ],
  theme: {
    fogHex: '#042228',
    ambientIntensity: 0.16,
    rockRgb: [0.58, 0.56, 0.46],
    siltHex: '#2f453b',
    sunShaftHex: '#5ef2ff',
  },
  tunnels: DOS_OJOS_TUNNELS,
  junctions: [
    { id: 'A', label: '芭比/蝙蝠分岔', x: 0, y: 0, z: -14 },
    { id: 'B', label: 'El Pit 深坑口', x: 0, y: 0, z: -38 },
    { id: 'C', label: '雾带暗龛岔口', x: 0, y: -4.5, z: -52.5 },
  ],
  guidelinePaths: [
    [
      ...DOS_FIRST_LINE,
      ...DOS_BARBIE_LINE,
      ...DOS_PIT_LINE,
      ...DOS_SECOND_LINE,
      { x: 0, y: -0.45, z: -72.5 },
    ],
    [
      DOS_FIRST_LINE[DOS_FIRST_LINE.length - 1],
      ...DOS_BAT_LINE,
      DOS_PIT_LINE[0],
    ],
  ],
  startPos: { x: 0, y: 0, z: 0 },
  exitPortalPos: { x: 0, y: 0.35, z: -72.5 },
  falseExitPos: null,
  ghostLinePos: null,
  deadEndRockPos: null,
  sideCachePos: { x: 7.4, y: -4.0, z: -53.3 },
  currentZones: [],
  haloclineY: -1.4,
  sulfideY: -3.4,
  skylights: [
    { x: 0, y: 3.4, z: -2.0, radius: 2.2, colorHex: '#63f6ff', depthM: 6 },
    { x: -8.6, y: 2.8, z: -23.0, radius: 1.6, colorHex: '#4fe8e0', depthM: 12 },
    { x: -8.0, y: 2.8, z: -29.8, radius: 1.4, colorHex: '#5eeeff', depthM: 14 },
    { x: 0, y: 4.1, z: -72.5, radius: 2.6, colorHex: '#7efcff', depthM: 6 },
  ],
  coldRateMult: 0.25,
  blackoutRisk: 0.35,
  mapBounds: computeMapBounds(DOS_OJOS_TUNNELS),
}

// 2. Clarksville Cave (New York, USA) — existing 7-tunnel surveyed layout
const CLARKSVILLE_TUNNELS: CaveTunnel[] = [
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

const CLK_LAKE_LINE = buildLineFromNodes(CLARKSVILLE_TUNNELS[0].nodes, 0.2)
const CLK_PAULEY_LINE = buildLineFromNodes(CLARKSVILLE_TUNNELS[4].nodes, 0.35)

export const CLARKSVILLE_MAP: CaveMapDef = {
  id: 'clarksville',
  name: '克拉克斯维尔洞',
  regionLabel: '美国 · 纽约州',
  difficulty: 3,
  depthRangeLabel: '2–28.5m',
  waterTempLabel: '7.2℃',
  tempC: 7.2,
  tags: ['低温寒水', '胸部狭缝', '保利扬泥', '废弃旧绳'],
  summary: '极暗冰冷石灰岩洞潜经典：穿越胸部压缩机狭缝与易爆泥保利暗道，警惕沉井旧绳缠绕，直抵钟乳天窗出口。',
  hazardTip: '7.2℃ 低温加速失温与阀口结冰，保利暗道触底猛游瞬间零能见度。',
  ambientLogs: [
    '7.2℃ 冰冷石灰岩暗河裹住面镜，呼吸声在岩穹下被放大得极清晰。',
    '胸部压缩机狭缝顶部擦着气瓶滑过，慢呼气缩小胸廓才能稳步推进。',
    '脚下钙华淤泥极为松软，改用轻柔蛙踢避免瞬间陷入保利暗道零能见度。',
    '注意沉井岔口遗留的废弃旧绳，一旦缠绕立即挥刀割断或左右快摆。',
  ],
  theme: {
    fogHex: '#020608',
    ambientIntensity: 0.04,
    rockRgb: [0.46, 0.44, 0.4],
    siltHex: '#3b2d17',
    sunShaftHex: '#5ad8ff',
  },
  tunnels: CLARKSVILLE_TUNNELS,
  junctions: [
    { id: 'A', label: '狭缝/暗河分岔', x: 0, y: 0, z: -16 },
    { id: 'B', label: '塌方盲洞岔口', x: 9, y: 0, z: -26 },
    { id: 'C', label: '旧绳沉井岔口', x: 0, y: 0, z: -56 },
  ],
  guidelinePaths: [
    [
      ...CLK_LAKE_LINE,
      ...buildLineFromNodes(CLARKSVILLE_TUNNELS[1].nodes.slice(1, -1), 0.15),
      ...CLK_PAULEY_LINE,
      ...buildLineFromNodes(CLARKSVILLE_TUNNELS[6].nodes.slice(1, 3), 0.25),
      { x: 0, y: -0.45, z: -73 },
    ],
    [
      CLK_LAKE_LINE[CLK_LAKE_LINE.length - 1],
      ...buildLineFromNodes(CLARKSVILLE_TUNNELS[2].nodes.slice(1, -1), 0.2),
      CLK_PAULEY_LINE[0],
    ],
  ],
  startPos: { x: 0, y: 0, z: 0 },
  exitPortalPos: { x: 0, y: 0.35, z: -74.5 },
  falseExitPos: null,
  ghostLinePos: { x: 8.5, y: 0.1, z: -61.5 },
  deadEndRockPos: { x: 18.5, y: 0, z: -30.8 },
  sideCachePos: { x: 10.4, y: 0.1, z: -63.4 },
  currentZones: [],
  haloclineY: null,
  sulfideY: null,
  skylights: [
    { x: 0, y: 2.7, z: -2.0, radius: 1.5, colorHex: '#4cb8d8', depthM: 2 },
    { x: 0, y: 4.3, z: -74.5, radius: 2.1, colorHex: '#7beeff', depthM: 28 },
  ],
  coldRateMult: 1.0,
  blackoutRisk: 0.85,
  mapBounds: computeMapBounds(CLARKSVILLE_TUNNELS),
}

// 3. Peacock Springs (Florida, USA)
const PEACOCK_TUNNELS: CaveTunnel[] = [
  {
    id: 'orange_grove',
    zoneId: 'orange_grove',
    zoneName: '橘林天坑入口',
    depthStartM: 9.0,
    depthEndM: 14.0,
    squeezeFactor: 0.14,
    siltVolatility: 0.35,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: 0, rx: 3.3, ceilY: 2.9, floorY: -2.2 },
      { x: 0.5, y: 0, z: -7.5, rx: 3.1, ceilY: 2.8, floorY: -2.1 },
      { x: 0, y: 0, z: -15.0, rx: 3.2, ceilY: 2.8, floorY: -2.1 },
    ],
  },
  {
    id: 'olsen_mainline',
    zoneId: 'olsen_mainline',
    zoneName: '奥尔森涌泉主道',
    depthStartM: 14.0,
    depthEndM: 20.0,
    squeezeFactor: 0.35,
    siltVolatility: 0.45,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -15.0, rx: 2.8, ceilY: 2.7, floorY: -2.0 },
      { x: -4.8, y: 0, z: -21.0, rx: 2.35, ceilY: 2.15, floorY: -1.7 },
      { x: -5.6, y: 0, z: -30.0, rx: 2.3, ceilY: 2.1, floorY: -1.7 },
      { x: -4.2, y: 0, z: -39.0, rx: 2.35, ceilY: 2.15, floorY: -1.75 },
      { x: 0, y: 0, z: -46.0, rx: 2.8, ceilY: 2.4, floorY: -2.0 },
    ],
  },
  {
    id: 'peanut_tunnel',
    zoneId: 'peanut_tunnel',
    zoneName: '花生迷宫支道',
    depthStartM: 14.0,
    depthEndM: 22.0,
    squeezeFactor: 0.58,
    siltVolatility: 0.8,
    nodes: [
      { x: 0, y: 0, z: -15.0, rx: 2.5, ceilY: 2.3, floorY: -1.9 },
      { x: 5.2, y: 0, z: -19.0, rx: 1.95, ceilY: 1.75, floorY: -1.45 },
      { x: 8.6, y: 0, z: -26.0, rx: 1.9, ceilY: 1.7, floorY: -1.4 },
      { x: 9.2, y: 0, z: -33.0, rx: 2.05, ceilY: 1.75, floorY: -1.45 },
      { x: 6.5, y: 0, z: -40.0, rx: 1.95, ceilY: 1.7, floorY: -1.45 },
      { x: 0, y: 0, z: -46.0, rx: 2.5, ceilY: 2.1, floorY: -1.8 },
    ],
  },
  {
    id: 'blind_siphon',
    zoneId: 'blind_siphon',
    zoneName: '盲端虹吸洞',
    depthStartM: 20.0,
    depthEndM: 22.0,
    squeezeFactor: 0.72,
    siltVolatility: 0.95,
    isDeadEnd: true,
    nodes: [
      { x: 9.2, y: 0, z: -33.0, rx: 1.9, ceilY: 1.65, floorY: -1.35 },
      { x: 14.2, y: -0.15, z: -34.8, rx: 1.6, ceilY: 1.35, floorY: -1.2 },
      { x: 18.5, y: -0.3, z: -36.5, rx: 1.5, ceilY: 1.2, floorY: -1.1 },
    ],
  },
  {
    id: 'pothole_corridor',
    zoneId: 'pothole_corridor',
    zoneName: '壶洞假出口暗廊',
    depthStartM: 19.0,
    depthEndM: 15.0,
    squeezeFactor: 0.16,
    siltVolatility: 0.52,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -46.0, rx: 2.8, ceilY: 2.4, floorY: -2.0 },
      { x: 0.4, y: 0, z: -54.5, rx: 3.5, ceilY: 3.1, floorY: -2.1 },
      { x: 0, y: 0, z: -63.0, rx: 3.0, ceilY: 2.5, floorY: -2.0 },
    ],
  },
  {
    id: 'peacock_exit',
    zoneId: 'peacock_exit',
    zoneName: '孔雀一号泉口',
    depthStartM: 15.0,
    depthEndM: 9.0,
    squeezeFactor: 0.08,
    siltVolatility: 0.25,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -63.0, rx: 3.2, ceilY: 2.7, floorY: -2.1 },
      { x: -0.3, y: 0.1, z: -69.0, rx: 4.2, ceilY: 3.6, floorY: -2.5 },
      { x: 0, y: 0.2, z: -75.0, rx: 4.6, ceilY: 4.1, floorY: -2.7 },
    ],
  },
]

const PK_ORANGE_LINE = buildLineFromNodes(PEACOCK_TUNNELS[0].nodes, 0.2)
const PK_OLSEN_LINE = buildLineFromNodes(PEACOCK_TUNNELS[1].nodes.slice(1, -1), 0.2)
const PK_PEANUT_LINE = buildLineFromNodes(PEACOCK_TUNNELS[2].nodes.slice(1, -1), -0.15)
const PK_POTHOLE_LINE = buildLineFromNodes(PEACOCK_TUNNELS[4].nodes, 0.2)
const PK_EXIT_LINE = buildLineFromNodes(PEACOCK_TUNNELS[5].nodes.slice(1, 2), 0.2)

const PEACOCK_SPRINGS_MAP: CaveMapDef = {
  id: 'peacock_springs',
  name: '孔雀泉大穿越',
  regionLabel: '美国 · 佛罗里达',
  difficulty: 4,
  depthRangeLabel: '9–22m',
  waterTempLabel: '21℃',
  tempC: 21,
  tags: ['迎面暗流', '迷宫支道', '假天窗陷阱', '长距穿越'],
  summary: '从橘林天坑入洞经挑战天坑，顶着奥尔森主道强涌泉推进，警惕封闭的壶洞假出口，直达孔雀一号泉。',
  hazardTip: '奥尔森主道强顶流持续后推消耗气量；壶洞光斑上方岩层封死，不可强行上浮！',
  ambientLogs: [
    '21℃ 涌泉水色湛蓝，橘林天坑与挑战天坑透下清亮光柱。',
    '奥尔森主道迎面泉流持续施压，贴近侧壁滑行能省下体力与气量。',
    '花生迷宫支道转折急促且藏有盲端虹吸洞，留意绳标别误闯死角。',
    '壶洞（Pothole）上方虽有天光却已被岩层封死，不可强行上浮！',
  ],
  theme: {
    fogHex: '#041b1e',
    ambientIntensity: 0.1,
    rockRgb: [0.55, 0.5, 0.39],
    siltHex: '#423920',
    sunShaftHex: '#5be7ff',
  },
  tunnels: PEACOCK_TUNNELS,
  junctions: [
    { id: 'A', label: '挑战天坑分岔', x: 0, y: 0, z: -15 },
    { id: 'B', label: '盲端虹吸岔口', x: 9.2, y: 0, z: -33 },
    { id: 'C', label: '壶洞汇合口', x: 0, y: 0, z: -46 },
  ],
  guidelinePaths: [
    [
      ...PK_ORANGE_LINE,
      ...PK_OLSEN_LINE,
      ...PK_POTHOLE_LINE,
      ...PK_EXIT_LINE,
      { x: 0, y: -0.45, z: -73.5 },
    ],
    [
      PK_ORANGE_LINE[PK_ORANGE_LINE.length - 1],
      ...PK_PEANUT_LINE,
      PK_POTHOLE_LINE[0],
    ],
  ],
  startPos: { x: 0, y: 0, z: 0 },
  exitPortalPos: { x: 0, y: 0.35, z: -73.5 },
  falseExitPos: { x: 0.4, y: 1.6, z: -54.5 },
  ghostLinePos: null,
  deadEndRockPos: { x: 18.0, y: -0.3, z: -36.3 },
  sideCachePos: { x: 8.6, y: 0, z: -26.5 },
  currentZones: [
    { center: { x: -5.2, y: 0, z: -25 }, radius: 5.5, force: { x: 0, y: 0, z: 1.35 } },
    { center: { x: -4.8, y: 0, z: -34 }, radius: 5.5, force: { x: 0, y: 0, z: 1.35 } },
    { center: { x: 0, y: 0, z: -50 }, radius: 4.0, force: { x: 0, y: 0, z: 0.65 } },
  ],
  haloclineY: null,
  sulfideY: null,
  skylights: [
    { x: 0, y: 2.8, z: -2.0, radius: 2.0, colorHex: '#63efff', depthM: 9 },
    { x: 0, y: 2.6, z: -15.0, radius: 1.8, colorHex: '#6ef2d6', depthM: 12 },
    { x: 0.4, y: 3.0, z: -54.5, radius: 1.7, colorHex: '#ffd17a', depthM: 15, isBlocked: true },
    { x: 0, y: 4.0, z: -73.5, radius: 2.4, colorHex: '#7efcff', depthM: 9 },
  ],
  coldRateMult: 0.48,
  blackoutRisk: 0.6,
  mapBounds: computeMapBounds(PEACOCK_TUNNELS),
}

// 4. Jiudun Tiankeng (Du'an, Guangxi, China)
const JIUDUN_TUNNELS: CaveTunnel[] = [
  {
    id: 'north_mouth',
    zoneId: 'north_mouth',
    zoneName: '北天窗入口横道',
    depthStartM: 0,
    depthEndM: 22.0,
    squeezeFactor: 0.14,
    siltVolatility: 0.25,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: 0, rx: 3.5, ceilY: 3.2, floorY: -2.4 },
      { x: 0.4, y: 0, z: -7.0, rx: 3.1, ceilY: 2.8, floorY: -2.2 },
      { x: 0, y: 0, z: -14.0, rx: 2.9, ceilY: 2.7, floorY: -2.2 },
    ],
  },
  {
    id: 'north_shaft_down',
    zoneId: 'north_shaft_down',
    zoneName: '北井 49° 陡坠竖井',
    depthStartM: 22.0,
    depthEndM: 105.0,
    squeezeFactor: 0.42,
    siltVolatility: 0.4,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0, z: -14.0, rx: 2.85, ceilY: 2.6, floorY: -2.3 },
      { x: -0.3, y: -5.2, z: -18.6, rx: 2.55, ceilY: -2.8, floorY: -7.5 },
      { x: 0.3, y: -10.6, z: -23.3, rx: 2.55, ceilY: -8.2, floorY: -12.9 },
      { x: 0, y: -16.0, z: -28.0, rx: 2.95, ceilY: -13.4, floorY: -18.4 },
    ],
  },
  {
    id: 'underground_river',
    zoneId: 'underground_river',
    zoneName: '120m 地下暗河横道',
    depthStartM: 105.0,
    depthEndM: 120.0,
    squeezeFactor: 0.2,
    siltVolatility: 0.72,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: -16.0, z: -28.0, rx: 3.0, ceilY: -13.2, floorY: -18.5 },
      { x: -1.2, y: -16.4, z: -35.0, rx: 3.1, ceilY: -13.5, floorY: -19.0 },
      { x: 0.9, y: -16.6, z: -42.5, rx: 3.2, ceilY: -13.6, floorY: -19.2 },
      { x: 0, y: -16.0, z: -54.0, rx: 3.0, ceilY: -13.2, floorY: -18.6 },
    ],
  },
  {
    id: 'river_blind_crack',
    zoneId: 'river_blind_crack',
    zoneName: '暗河侧盲缝',
    depthStartM: 112.0,
    depthEndM: 118.0,
    squeezeFactor: 0.68,
    siltVolatility: 0.9,
    isDeadEnd: true,
    nodes: [
      { x: 0.9, y: -16.6, z: -42.5, rx: 2.3, ceilY: -14.3, floorY: -18.6 },
      { x: 6.0, y: -16.4, z: -44.5, rx: 1.75, ceilY: -14.8, floorY: -18.0 },
      { x: 11.0, y: -16.2, z: -46.5, rx: 1.65, ceilY: -14.8, floorY: -17.8 },
    ],
  },
  {
    id: 'south_shaft_up',
    zoneId: 'south_shaft_up',
    zoneName: '南井 48° 仰攀竖井',
    depthStartM: 102.0,
    depthEndM: 18.0,
    squeezeFactor: 0.38,
    siltVolatility: 0.38,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: -16.0, z: -54.0, rx: 2.95, ceilY: -13.2, floorY: -18.6 },
      { x: 0.3, y: -10.7, z: -59.0, rx: 2.6, ceilY: -8.2, floorY: -13.0 },
      { x: -0.2, y: -5.3, z: -64.0, rx: 2.6, ceilY: -2.8, floorY: -7.6 },
      { x: 0, y: 0.0, z: -69.0, rx: 3.2, ceilY: 2.8, floorY: -2.4 },
    ],
  },
  {
    id: 'south_tiankeng',
    zoneId: 'south_tiankeng',
    zoneName: '南天窗蒂芙尼蓝出口',
    depthStartM: 18.0,
    depthEndM: 0,
    squeezeFactor: 0.08,
    siltVolatility: 0.22,
    isMainGuideline: true,
    nodes: [
      { x: 0, y: 0.0, z: -69.0, rx: 3.4, ceilY: 3.0, floorY: -2.5 },
      { x: 0, y: 0.25, z: -73.5, rx: 4.4, ceilY: 3.9, floorY: -2.8 },
      { x: 0, y: 0.4, z: -78.0, rx: 4.7, ceilY: 4.3, floorY: -2.9 },
    ],
  },
]

const JD_LINE: Vec3[] = [
  ...buildLineFromNodes(JIUDUN_TUNNELS[0].nodes, 0.2),
  ...buildLineFromNodes(JIUDUN_TUNNELS[1].nodes.slice(1), 0.2),
  ...buildLineFromNodes(JIUDUN_TUNNELS[2].nodes.slice(1), 0.25),
  ...buildLineFromNodes(JIUDUN_TUNNELS[4].nodes.slice(1), 0.2),
  ...buildLineFromNodes(JIUDUN_TUNNELS[5].nodes.slice(1, 2), 0.2),
  { x: 0, y: -0.35, z: -76.5 },
]

const JIUDUN_TIANKENG_MAP: CaveMapDef = {
  id: 'jiudun_tiankeng',
  name: '都安九顿天窗',
  regionLabel: '中国 · 广西都安',
  difficulty: 5,
  depthRangeLabel: '0–120m',
  waterTempLabel: '18℃',
  tempC: 18,
  tags: ['45°垂直竖井', '极深暗河', '蒂芙尼蓝出口', '高难穿梭'],
  summary: '自北天窗俯冲 49° 陡峭竖井直坠深渊，横穿 120m 级地下暗河后沿南井爬升冲出蒂芙尼蓝天窗。',
  hazardTip: '俯视推杆下潜陡井、仰视攀升出井；极深暗河藏有旧绳缠绕且失温与主灯故障风险极高。',
  ambientLogs: [
    '18℃ 幽蓝潭水清冽沉静，北天窗日光很快被岩壁吞没在身后。',
    '俯视推动摇杆沿 49° 陡峭竖井稳步下潜，留意耳压与余气变化。',
    '120m 地下暗河静得窒息，留神暗流推力与岩壁间垂落的废弃旧绳。',
    '沿南井 48° 仰角稳速爬升，头顶蒂芙尼蓝天窗正愈发清晰明亮。',
  ],
  theme: {
    fogHex: '#031620',
    ambientIntensity: 0.08,
    rockRgb: [0.42, 0.47, 0.5],
    siltHex: '#253336',
    sunShaftHex: '#48e8ff',
  },
  tunnels: JIUDUN_TUNNELS,
  junctions: [
    { id: 'A', label: '北竖井下潜口', x: 0, y: 0, z: -14 },
    { id: 'B', label: '深河井底', x: 0, y: -16, z: -28 },
    { id: 'C', label: '暗河盲缝岔口', x: 0.9, y: -16.6, z: -42.5 },
  ],
  guidelinePaths: [JD_LINE],
  startPos: { x: 0, y: 0, z: 0 },
  exitPortalPos: { x: 0, y: 0.4, z: -76.5 },
  falseExitPos: null,
  ghostLinePos: { x: -0.6, y: -16.3, z: -38.5 },
  deadEndRockPos: { x: 10.6, y: -16.2, z: -46.3 },
  sideCachePos: { x: 7.4, y: -16.3, z: -45.0 },
  currentZones: [
    { center: { x: 0, y: -16.3, z: -46 }, radius: 5.5, force: { x: 0, y: 0, z: 0.55 } },
  ],
  haloclineY: null,
  sulfideY: null,
  skylights: [
    { x: 0, y: 3.1, z: -2.0, radius: 2.2, colorHex: '#48e8ff', depthM: 2 },
    { x: 0, y: 4.1, z: -76.5, radius: 2.6, colorHex: '#4df7ea', depthM: 0 },
  ],
  coldRateMult: 0.72,
  blackoutRisk: 0.75,
  mapBounds: computeMapBounds(JIUDUN_TUNNELS),
}

export const DEFAULT_CAVE_MAP_ID: CaveMapId = 'clarksville'

export const CAVE_MAPS: CaveMapDef[] = [
  DOS_OJOS_MAP,
  CLARKSVILLE_MAP,
  PEACOCK_SPRINGS_MAP,
  JIUDUN_TIANKENG_MAP,
]

export const CAVE_MAP_BY_ID: Record<CaveMapId, CaveMapDef> = {
  dos_ojos: DOS_OJOS_MAP,
  clarksville: CLARKSVILLE_MAP,
  peacock_springs: PEACOCK_SPRINGS_MAP,
  jiudun_tiankeng: JIUDUN_TIANKENG_MAP,
}

export function getCaveMap(id?: CaveMapId | string): CaveMapDef {
  if (id && id in CAVE_MAP_BY_ID) {
    return CAVE_MAP_BY_ID[id as CaveMapId]
  }
  return CAVE_MAP_BY_ID[DEFAULT_CAVE_MAP_ID]
}
