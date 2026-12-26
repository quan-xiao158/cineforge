import type { PadId, Vec2 } from '@/game/types'

export const LOGICAL_WIDTH = 750
export const WORLD_WIDTH = 1120
export const WORLD_HEIGHT = 1920

// 河道几何参数：右上 -> 左下斜向冰川河道 + 左下角瀑布
export const RIVER_Y_MIN = 110
export const RIVER_Y_MAX = 560
export const RIVER_HALF_WIDTH = 112

export function getRiverCenterX(y: number): number {
  return 535 - (y - 120) * 0.82
}

export function getRiverRightBankX(y: number): number {
  return getRiverCenterX(y) + RIVER_HALF_WIDTH
}

export function getRiverLeftBankX(y: number): number {
  return getRiverCenterX(y) - RIVER_HALF_WIDTH
}

export function isPointInRiver(x: number, y: number): boolean {
  if (y < RIVER_Y_MIN || y > RIVER_Y_MAX) return false
  const cx = getRiverCenterX(y)
  return x >= cx - RIVER_HALF_WIDTH + 10 && x <= cx + RIVER_HALF_WIDTH - 8
}

// 关键设施坐标（三区连通 2.5D 等距渔场）
export const LEFT_STAKE_POS: Vec2 = { x: 378, y: 405 }
export const RIGHT_STAKE_POS: Vec2 = { x: 472, y: 298 }
export const WATERFALL_POS: Vec2 = { x: 165, y: 585 }

export const GRINDER_POS: Vec2 = { x: 565, y: 278 }
export const Z1_OUTPUT_PAD_POS: Vec2 = { x: 678, y: 315 }
export const Z1_DESK_POS: Vec2 = { x: 830, y: 420 }

export const ZONE2_FENCE_Y = 695
export const ZONE2_GATE_X = 640
export const Z2_CAULDRON_POS: Vec2 = { x: 585, y: 925 }
export const Z2_INPUT_PAD_POS: Vec2 = { x: 465, y: 925 }
export const Z2_OUTPUT_PAD_POS: Vec2 = { x: 705, y: 925 }
export const Z2_DESK_POS: Vec2 = { x: 855, y: 940 }

export const ZONE3_FENCE_Y = 1235
export const ZONE3_GATE_X = 640
export const Z3_BBQ_POS: Vec2 = { x: 585, y: 1490 }
export const Z3_INPUT_PAD_POS: Vec2 = { x: 465, y: 1490 }
export const Z3_OUTPUT_PAD_POS: Vec2 = { x: 705, y: 1490 }
export const Z3_DESK_POS: Vec2 = { x: 855, y: 1505 }

// 核心玩法数值常量（严格对齐设计文档第 6 章）
export const HERO_LAND_SPEED = 225
export const HERO_WATER_SPEED = 170
export const BASE_NET_MAX_LEN = 240
export const UPGRADED_NET_MAX_LEN = 460
export const NET_WARN_RATIO = 0.8
export const FISH_POOL_SIZE = 14
export const FISH_RESPAWN_SEC = 1.2
export const GRINDER_FIRE_INTERVAL = 0.18
export const Z1_OUTPUT_CAPACITY = 24
export const HERO_CARRY_CAP_PER_KIND = 30
export const HERO_VISUAL_STACK_CAP = 16

export const STEAK_PRICE = 10
export const SOUP_PRICE = 25
export const SKEWER_PRICE = 45

export const WORKER_CYCLE_SEC = 6.0
export const WORKER_FISH_PER_NET = 8
export const Z1_BELT_INTERVAL = 1.0
export const Z2_COOK_SEC = 1.5
export const Z3_COOK_SEC = 2.0
export const PAD_DRAIN_INTERVAL_SEC = 0.045
export const PAD_RADIUS = 44
export const JOYSTICK_MAX_RADIUS = 72

export interface PadBlueprint {
  id: PadId
  label: string
  zone: 1 | 2 | 3
  x: number
  y: number
  cost: number
  requires?: PadId
}

export const PAD_BLUEPRINTS: PadBlueprint[] = [
  { id: 'net_upgrade', label: '加长渔网', zone: 1, x: 530, y: 455, cost: 100 },
  { id: 'hire_worker_1', label: '雇佣工人', zone: 1, x: 445, y: 545, cost: 100 },
  { id: 'hire_worker_2', label: '工人扩编', zone: 1, x: 345, y: 575, cost: 150, requires: 'hire_worker_1' },
  { id: 'z1_belt', label: '弧形传送带', zone: 1, x: 670, y: 465, cost: 100 },
  { id: 'zone2_gate', label: '解锁鱼汤区', zone: 1, x: 640, y: 638, cost: 200 },
  { id: 'z2_feed_belt', label: '输料传送带', zone: 2, x: 465, y: 815, cost: 100, requires: 'zone2_gate' },
  { id: 'z2_serve_belt', label: '端汤传送带', zone: 2, x: 765, y: 1040, cost: 100, requires: 'zone2_gate' },
  { id: 'zone3_gate', label: '解锁烧烤区', zone: 2, x: 640, y: 1178, cost: 300, requires: 'zone2_gate' },
  { id: 'z3_feed_belt', label: '烤区供料带', zone: 3, x: 465, y: 1380, cost: 150, requires: 'zone3_gate' },
  { id: 'z3_serve_belt', label: '自动送串带', zone: 3, x: 765, y: 1605, cost: 150, requires: 'zone3_gate' },
]

export const CAMERA_PRESETS = {
  z1: { x: 585, y: 515, zoom: 0.74 },
  z2: { x: 645, y: 970, zoom: 0.76 },
  z3: { x: 645, y: 1515, zoom: 0.76 },
  all: { x: 575, y: 960, zoom: 0.56 },
}

export const HUB_FACILITIES = [
  { id: 'net_upgrade', zone: '一区', name: '亮黄白长网绞盘', cost: 100, desc: '最大网长由 240 升至 460，触碰右桩自动脱手卷网' },
  { id: 'hire_worker_1', zone: '一区', name: '棕棉袄 AI 工人', cost: 100, desc: '双网并发自动拉网，每 6 秒稳定产出 8 块鱼排' },
  { id: 'hire_worker_2', zone: '一区', name: '工人扩编（2 号）', cost: 150, desc: '第二名极地帮手上岗，产能翻倍供养三区' },
  { id: 'z1_belt', zone: '一区', name: '一区弧形传送带', cost: 100, desc: '每秒自动送 1 块鱼排至交付台，净结余供二三区' },
  { id: 'zone2_gate', zone: '二区', name: '篝火鱼汤大锅区', cost: 200, desc: '双开木门解锁热气鱼汤铁锅，每碗 25 绿钞' },
  { id: 'z2_feed_belt', zone: '二区', name: '二区输料传送带', cost: 100, desc: '智能分流将一区鲜鱼排自动送入铁锅投料垫' },
  { id: 'z2_serve_belt', zone: '二区', name: '二区端汤传送带', cost: 100, desc: '自动端出金色鱼汤碗投喂蓝衣极地顾客' },
  { id: 'zone3_gate', zone: '三区', name: '极地石板烧烤区', cost: 300, desc: '解锁炭火石板烤鱼架，金黄烤鱼串每串 45 绿钞' },
  { id: 'z3_feed_belt', zone: '三区', name: '三区烤区供料带', cost: 150, desc: '跨区智能分流向石板烧烤投料垫稳定补料' },
  { id: 'z3_serve_belt', zone: '三区', name: '三区自动送串带', cost: 150, desc: '自动派送滋滋烤鱼串给极地探险客并堆叠绿钞' },
] as const

export const HUB_CATALOG = [
  { id: 'fish', name: '冰川银鱼', zone: '极地冰河', price: '1 鱼 = 1 鱼排', desc: '沿冰川瀑布自右上向左下成群游动的寒带鲜鱼' },
  { id: 'steak', name: '橙白鲜鱼排', zone: '一区粉碎机', price: '10 绿钞/块', desc: '双滚轮粉碎机现切厚实鱼排，黄衣极地居民最爱' },
  { id: 'soup', name: '篝火金鱼汤', zone: '二区大铁锅', price: '25 绿钞/碗', desc: '1.5 秒慢火沸腾熬制，暖胃治愈吸引蓝衣食客排队' },
  { id: 'skewer', name: '石板烤鱼串', zone: '三区石板灶', price: '45 绿钞/串', desc: '2.0 秒烈火炭烤外焦里嫩，极地探险家高价抢购' },
] as const
