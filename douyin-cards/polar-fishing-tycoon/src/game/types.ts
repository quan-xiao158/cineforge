import type { TycoonSave, TycoonStats, TycoonUnlocks } from '@/lib/storage'

export interface Vec2 {
  x: number
  y: number
}

export type FoodKind = 'steak' | 'soup' | 'skewer'

export type CameraFocusMode = 'follow' | 'z1' | 'z2' | 'z3' | 'all'

export type PadId =
  | 'net_upgrade'
  | 'hire_worker_1'
  | 'hire_worker_2'
  | 'z1_belt'
  | 'zone2_gate'
  | 'z2_feed_belt'
  | 'z2_serve_belt'
  | 'zone3_gate'
  | 'z3_feed_belt'
  | 'z3_serve_belt'

export interface CarryStack {
  steaks: number
  soups: number
  skewers: number
}

export interface NetLineState {
  active: boolean
  reeling: boolean
  recoiling: boolean
  recoilProgress: number
  points: Vec2[]
  length: number
  maxLength: number
  tensionRatio: number
  caughtFishIds: number[]
  autoReelTargetProgress: number
  upgradedVisual: boolean
}

export interface HeroState {
  x: number
  y: number
  vx: number
  vy: number
  facing: number
  inWater: boolean
  hitFlashUntil: number
  carry: CarryStack
  swayOffset: number
  swayVel: number
  net: NetLineState
  lastActionTime: number
}

export interface FishEntity {
  id: number
  x: number
  y: number
  riverT: number
  laneOffset: number
  speed: number
  phase: number
  size: number
  caughtBy: 'none' | 'hero' | 'worker1' | 'worker2'
}

export interface AIWorkerState {
  id: 'worker1' | 'worker2'
  active: boolean
  x: number
  y: number
  facing: number
  phase: 'to_left' | 'sweeping' | 'to_right' | 'cooldown'
  phaseTimer: number
  sweepProgress: number
  net: NetLineState
}

export interface GrinderState {
  x: number
  y: number
  queuedFish: number
  spinAngle: number
  fireCooldown: number
  outputSteaks: number
  overflowPulse: number
}

export interface CookingStationState {
  zone: 2 | 3
  foodOut: 'soup' | 'skewer'
  x: number
  y: number
  inputPos: Vec2
  outputPos: Vec2
  inputSteaks: number
  outputItems: number
  maxInput: number
  maxOutput: number
  cookDuration: number
  cookProgress: number
  cooking: boolean
}

export interface CustomerEntity {
  id: number
  zone: 1 | 2 | 3
  slotIndex: number
  x: number
  y: number
  targetX: number
  targetY: number
  foodKind: FoodKind
  wanted: number
  received: number
  waitStartAt: number
  angryAfterMs: number
  leaving: boolean
  happyTimer: number
  respawnTimer: number
}

export interface DeskState {
  zone: 1 | 2 | 3
  foodKind: FoodKind
  pricePerItem: number
  x: number
  y: number
  cashPos: Vec2
  serveZonePos: Vec2
  cashOnTable: number
  serveCooldown: number
}

export interface UpgradePadState {
  id: PadId
  label: string
  zone: 1 | 2 | 3
  x: number
  y: number
  totalCost: number
  remainingCost: number
  unlocked: boolean
  requires?: PadId
  steppedOn: boolean
  drainTimer: number
  popInStartAt: number
}

export interface BeltRuntimeState {
  id: 'z1_belt' | 'z2_feed_belt' | 'z2_serve_belt' | 'z3_feed_belt' | 'z3_serve_belt'
  scrollOffset: number
  transferTimer: number
}

export interface FlyingItem {
  id: number
  kind: FoodKind | 'cash' | 'fish'
  startX: number
  startY: number
  endX: number
  endY: number
  arcHeight: number
  startAt: number
  durationMs: number
  amount: number
}

export interface PillarEffect {
  id: number
  x: number
  y: number
  startAt: number
  durationMs: number
  label: string
}

export interface FloatingText {
  id: number
  x: number
  y: number
  text: string
  color: string
  startAt: number
  durationMs: number
}

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  alpha: number
  life: number
  maxLife: number
}

export interface JoystickState {
  active: boolean
  originX: number
  originY: number
  currX: number
  currY: number
  dx: number
  dy: number
  magnitude: number
}

export interface CameraState {
  x: number
  y: number
  zoom: number
  focusMode: CameraFocusMode
}

export interface GameHudSnapshot {
  cash: number
  steaks: number
  soups: number
  skewers: number
  zone2Unlocked: boolean
  zone3Unlocked: boolean
  automationCompleted: boolean
  focusMode: CameraFocusMode
  unlockedCount: number
  totalPadCount: number
}

export interface GameWorld {
  cash: number
  unlocks: TycoonUnlocks
  stats: TycoonStats
  sessionEarnedCash: number
  sessionFishCaught: number
  sessionSteaksServed: number
  sessionSoupsServed: number
  sessionSkewersServed: number
  automationCompleted: boolean
  celebrationBannerUntil: number
  hero: HeroState
  workers: AIWorkerState[]
  fishes: FishEntity[]
  fishRespawnTimer: number
  grinder: GrinderState
  cauldron: CookingStationState
  bbqGrill: CookingStationState
  desks: [DeskState, DeskState, DeskState]
  customers: CustomerEntity[]
  pads: UpgradePadState[]
  belts: BeltRuntimeState[]
  beltSplitToggle: number
  zone2GateOpen: number
  zone3GateOpen: number
  leftCrankAngle: number
  rightCrankAngle: number
  waterfallPhase: number
  flyingItems: FlyingItem[]
  pillars: PillarEffect[]
  floatingTexts: FloatingText[]
  particles: Particle[]
  camera: CameraState
  joystick: JoystickState
  nextEntityId: number
  dirtySave: boolean
  baseSave: TycoonSave
}
