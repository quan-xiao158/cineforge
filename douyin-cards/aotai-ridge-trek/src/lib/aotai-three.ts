import {
  createScopedThreejs,
  type MiniappCanvas,
  type MiniappRuntimeApi,
} from '@open-dy/threejs'
import { AOTAI_ASSETS } from '@/assets/manifest'
import {
  AOTAI_CAIRNS,
  AOTAI_CAMPS,
  AOTAI_MAP_BOUNDS,
  BAIYUN_EXIT_POS,
  BAIYUN_SIGN_POS,
  BAN_SIGN_POS,
  BAXIAN_STELE_POS,
  BAXIAN_TEMPLE_POS,
  CAMP_2900_POS,
  CH1_OFFSET_Z,
  CORRIDOR_RENDER_HALF_W,
  DAYEHAI_FORK_POS,
  DAYEHAI_OVERLOOK_POS,
  DAYEHAI_SPEC,
  DEAD_END_MIST_POS,
  ELEVATION_BASE_M,
  ELEVATION_SCALE,
  FEIJILIANG_POS,
  MAIJIE_GATE_POS,
  MIST_FORK_POS,
  NAV_TOWER_POS,
  SHUOWOZI_CAMP_POS,
  SHUOWOZI_SPRING_POS,
  START_POS,
  STONE_SEA_CAMP_POS,
  STREAM_POS,
  STREAM_Z,
  WANXIAN_PASS_POS,
  YAOWANG_POS,
  samplePathDist,
  sampleRidgeCenterX,
  sampleTerrainHeight,
  sampleTerrainNormal,
  sampleWalkableHalfWidth,
  sampleZoneAt,
  type Vec3,
} from '@/game/aotai-map'
import type { TrekState } from '@/game/trek-engine'

export interface CanvasInfo {
  height: number
  left?: number
  node: MiniappCanvas
  top?: number
  width: number
}

export interface AotaiThreeOptions {
  getState: () => TrekState
  getPhase: () => 'prep' | 'trekking' | 'summary'
  getPaused: () => boolean
  onTick: (dtSec: number, nowMs: number) => void
}

export interface AotaiThreeHandle {
  THREE: ReturnType<typeof createScopedThreejs>
  setSize: (info: CanvasInfo) => void
  dispose: () => void
}

type ThreeNS = ReturnType<typeof createScopedThreejs>
type MeshLike = InstanceType<ThreeNS['Mesh']>
type MeshGeo = MeshLike['geometry']
type GroupLike = InstanceType<ThreeNS['Group']>
type InstancedLike = InstanceType<ThreeNS['InstancedMesh']>
type MaterialLike = { dispose: () => void }
type GeometryLike = { dispose: () => void }
type TextureLike = { dispose: () => void }

interface PrimitiveProto {
  geometry: MeshGeo
  material: InstanceType<ThreeNS['Material']>
}

interface FlakeSeed {
  ox: number
  oy: number
  oz: number
  speed: number
  swirlFreq: number
  swirlAmp: number
  phase: number
  size: number
  baseAlpha: number
  spin: number
}

interface StreakSeed {
  ox: number
  oy: number
  oz: number
  speed: number
  phase: number
  len: number
  driftBaseY: number
}

interface SteamPuff {
  active: boolean
  age: number
  life: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  s0: number
  s1: number
  alpha: number
  r: number
  g: number
  b: number
  rot: number
  vrot: number
}

const TERRAIN_SEG_X = 112
const TERRAIN_SEG_Z_CHUNK = 210
const TERRAIN_Z_MIN = AOTAI_MAP_BOUNDS.minZ // -594
const TERRAIN_Z_MAX = AOTAI_MAP_BOUNDS.maxZ // 24
const TERRAIN_Z_SPAN = TERRAIN_Z_MAX - TERRAIN_Z_MIN // 618
const TERRAIN_CHUNK_RANGES: Array<[number, number]> = [
  [TERRAIN_Z_MAX, -182],
  [-182, -388],
  [-388, TERRAIN_Z_MIN],
]
const TERRAIN_X_SPAN = CORRIDOR_RENDER_HALF_W * 2 // 170

const SHADOW_W = 192
const SHADOW_H = 512

const NEAR_FLAKE_COUNT = 90
const MID_FLAKE_COUNT = 480
const MAX_FLAKE_INSTANCES = NEAR_FLAKE_COUNT + MID_FLAKE_COUNT // 570
const SLEET_FLAKE_COUNT = 230
const MAX_STREAK_INSTANCES = 230 // 570 + 230 = 800 strict ceiling across 2 Draw Calls
const BLIZZARD_DRIFT_COUNT = 120
const STEAM_POOL_SIZE = 24
const MAX_CONTACT_SHADOWS = 1152
const EYE_HEIGHT_M = 1.65

function signedPow(x: number, p: number): number {
  return (x < 0 ? -1 : 1) * Math.pow(Math.abs(x), p)
}

function isPow2(v: number): boolean {
  return v > 0 && (v & (v - 1)) === 0
}

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clampNum((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 1x1 fallback DataTexture so shaders render rich natural tones before HTTP textures arrive. */
function makeSolidTexture(
  THREE: ThreeNS,
  r: number,
  g: number,
  b: number,
) {
  const data = new Uint8Array([r, g, b, 255])
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** Pure-memory 64x64 RGBA radial Gaussian soft core + subtle 3-lobe fluffy snowflake (fades cleanly to alpha 0). */
function makeSnowflakeTexture(THREE: ThreeNS) {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let iy = 0; iy < size; iy++) {
    const v = ((iy + 0.5) / size) * 2 - 1
    for (let ix = 0; ix < size; ix++) {
      const u = ((ix + 0.5) / size) * 2 - 1
      const r = Math.hypot(u, v)
      const edgeFade = 1 - smoothstep(0.58, 0.96, r)
      let alpha = 0
      let coreBoost = 0
      if (edgeFade > 0) {
        const gaussCore = Math.exp(-r * r * 5.2)
        const l0 = Math.exp(-(Math.pow(u - 0.24, 2) + v * v) * 9.8)
        const l1 = Math.exp(-(Math.pow(u + 0.12, 2) + Math.pow(v - 0.2078, 2)) * 9.8)
        const l2 = Math.exp(-(Math.pow(u + 0.12, 2) + Math.pow(v + 0.2078, 2)) * 9.8)
        const lobes = (l0 + l1 + l2) * 0.17
        const shape = clampNum(gaussCore * 0.86 + lobes, 0, 1) * edgeFade
        alpha = Math.round(shape * 235)
        coreBoost = gaussCore
      }
      const idx = (iy * size + ix) * 4
      data[idx] = Math.round(lerpNum(236, 250, coreBoost))
      data[idx + 1] = Math.round(lerpNum(244, 252, coreBoost))
      data[idx + 2] = 255
      data[idx + 3] = alpha
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** Pure-memory 16x64 RGBA tapered bright-center rain streak fading cleanly to alpha 0 at all edges. */
function makeRainStreakTexture(THREE: ThreeNS) {
  const w = 16
  const h = 64
  const data = new Uint8Array(w * h * 4)
  for (let iy = 0; iy < h; iy++) {
    const v = (iy + 0.5) / h // 0=bottom falling head, 1=top trailing tail
    const headIn = smoothstep(0.02, 0.15, v)
    const tailOut = Math.pow(1 - smoothstep(0.18, 0.96, v), 1.45)
    const vEnv = headIn * tailOut
    const sigma = lerpNum(0.24, 0.10, smoothstep(0.12, 0.92, v))
    for (let ix = 0; ix < w; ix++) {
      const u = ((ix + 0.5) / w) * 2 - 1
      const absU = Math.abs(u)
      const hEdge = 1 - smoothstep(0.56, 0.94, absU)
      const hCore = Math.exp(-(u * u) / (2 * sigma * sigma))
      const a = iy === 0 || iy === h - 1 ? 0 : Math.round(clampNum(hCore * hEdge * vEnv, 0, 1) * 238)
      const bright = hCore * (1 - v * 0.35)
      const idx = (iy * w + ix) * 4
      data[idx] = Math.round(lerpNum(208, 240, bright))
      data[idx + 1] = Math.round(lerpNum(226, 247, bright))
      data[idx + 2] = 255
      data[idx + 3] = a
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function posMod(v: number, span: number): number {
  return ((v % span) + span) % span
}

function backOutEase(t: number): number {
  const s = 1.70158
  const u = t - 1
  return 1 + u * u * ((s + 1) * u + s)
}

function disposeObjectTree(root: { traverse: (cb: (obj: unknown) => void) => void }) {
  root.traverse((obj) => {
    const m = obj as {
      isMesh?: boolean
      geometry?: GeometryLike
      material?: MaterialLike | MaterialLike[]
    }
    if (m.isMesh) {
      m.geometry?.dispose()
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose())
      else m.material?.dispose()
    }
  })
}

/**
 * Offline raymarched ridge self-shadow + valley AO map baked once at startup.
 * Stored in corridor-relative coordinates matching terrain UV (u=across ridge, v=along Z).
 */
function bakeRidgeShadowMap(THREE: ThreeNS, sunDir: Vec3) {
  const data = new Uint8Array(SHADOW_W * SHADOW_H * 4)
  const sx = sunDir.x
  const sy = sunDir.y
  const sz = sunDir.z
  const sLen = Math.max(1e-4, Math.hypot(sx, sy, sz))
  const dx = sx / sLen
  const dy = sy / sLen
  const dz = sz / sLen

  for (let iy = 0; iy < SHADOW_H; iy++) {
    const v = iy / (SHADOW_H - 1)
    const z = lerpNum(TERRAIN_Z_MAX, TERRAIN_Z_MIN, v)
    const cx = sampleRidgeCenterX(z)
    for (let ix = 0; ix < SHADOW_W; ix++) {
      const u = ix / (SHADOW_W - 1)
      const x = cx + (u - 0.5) * TERRAIN_X_SPAN
      const h0 = sampleTerrainHeight(x, z)

      // Soft raymarched directional ridge shadow (14 steps spanning ~120m toward sun)
      let occ = 0
      let stepDist = 2.8
      for (let s = 0; s < 14; s++) {
        const px = x + dx * stepDist
        const py = h0 + 0.35 + dy * stepDist
        const pz = z + dz * stepDist
        const th = sampleTerrainHeight(px, pz)
        const diff = th - py
        if (diff > 0) {
          occ = Math.max(occ, clampNum(diff / (1.8 + stepDist * 0.08), 0, 1))
        }
        stepDist *= 1.24
      }
      const shadow = clampNum(1 - occ * 0.58, 0.42, 1)

      // Multi-azimuth valley / gully Ambient Occlusion
      let aoSum = 0
      const rad1 = 4.5
      const rad2 = 12.0
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 + 0.4
        const ax = Math.cos(ang)
        const az = Math.sin(ang)
        const h1 = sampleTerrainHeight(x + ax * rad1, z + az * rad1)
        const h2 = sampleTerrainHeight(x + ax * rad2, z + az * rad2)
        aoSum += clampNum((h1 - h0) / rad1, 0, 1.2) * 0.6 + clampNum((h2 - h0) / rad2, 0, 1.2) * 0.4
      }
      const ao = clampNum(1 - (aoSum / 4) * 0.42, 0.60, 1)

      const idx = (iy * SHADOW_W + ix) * 4
      data[idx] = Math.round(shadow * 255)
      data[idx + 1] = Math.round(ao * 255)
      data[idx + 2] = 255
      data[idx + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(data, SHADOW_W, SHADOW_H, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** Build one seamless Z-axis terrain chunk locked to sampleTerrainHeight(x, z) and global shadow UVs. */
function buildTerrainChunkGeometry(THREE: ThreeNS, zMax: number, zMin: number) {
  const cols = TERRAIN_SEG_X + 1
  const rows = TERRAIN_SEG_Z_CHUNK + 1
  const count = cols * rows
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  // x: pathDist, y: screeFactor, z: snowBase, w: elevationM
  const terrainData = new Float32Array(count * 4)

  let vi = 0
  for (let iz = 0; iz <= TERRAIN_SEG_Z_CHUNK; iz++) {
    const localV = iz / TERRAIN_SEG_Z_CHUNK
    const z = lerpNum(zMax, zMin, localV)
    const globalV = clampNum((TERRAIN_Z_MAX - z) / TERRAIN_Z_SPAN, 0, 1)
    const cx = sampleRidgeCenterX(z)
    for (let ix = 0; ix <= TERRAIN_SEG_X; ix++) {
      const u = ix / TERRAIN_SEG_X
      const centered = signedPow(u * 2 - 1, 1.38)
      const x = cx + centered * (TERRAIN_X_SPAN * 0.5)
      const y = sampleTerrainHeight(x, z)
      const n = sampleTerrainNormal(x, z)
      const pathDist = samplePathDist(x, z)
      const zone = sampleZoneAt(x, z)
      const elevM = ELEVATION_BASE_M + y * ELEVATION_SCALE

      positions[vi * 3] = x
      positions[vi * 3 + 1] = y
      positions[vi * 3 + 2] = z

      normals[vi * 3] = n.x
      normals[vi * 3 + 1] = n.y
      normals[vi * 3 + 2] = n.z

      uvs[vi * 2] = u
      uvs[vi * 2 + 1] = globalV

      terrainData[vi * 4] = pathDist
      terrainData[vi * 4 + 1] = zone.screeFactor
      terrainData[vi * 4 + 2] = zone.snowBase
      terrainData[vi * 4 + 3] = elevM
      vi++
    }
  }

  const indices = new Uint16Array(TERRAIN_SEG_X * TERRAIN_SEG_Z_CHUNK * 6)
  let ii = 0
  for (let iz = 0; iz < TERRAIN_SEG_Z_CHUNK; iz++) {
    for (let ix = 0; ix < TERRAIN_SEG_X; ix++) {
      const a = iz * cols + ix
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices[ii++] = a
      indices[ii++] = b
      indices[ii++] = c
      indices[ii++] = b
      indices[ii++] = d
      indices[ii++] = c
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('aTerrainData', new THREE.BufferAttribute(terrainData, 4))
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.computeBoundingSphere()
  return geom
}

/** Build a pure-memory 64x64 RGBA radial Gaussian contact-shadow DataTexture (zero DOM canvas needed). */
function makeContactShadowTexture(THREE: ThreeNS) {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let iy = 0; iy < size; iy++) {
    const v = ((iy + 0.5) / size) * 2 - 1
    for (let ix = 0; ix < size; ix++) {
      const u = ((ix + 0.5) / size) * 2 - 1
      const r2 = u * u + v * v
      const falloff = r2 >= 0.96 ? 0 : Math.exp(-r2 * 3.1) * (1 - smoothstep(0.58, 0.96, Math.sqrt(r2)))
      const idx = (iy * size + ix) * 4
      data[idx] = 12
      data[idx + 1] = 20
      data[idx + 2] = 32
      data[idx + 3] = Math.round(falloff * 155)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** Build one inward-facing curved cylinder arc for a 360° transparent distant snow-peak ring. */
function buildPeakArcGeometry(
  THREE: ThreeNS,
  radius: number,
  yBottom: number,
  yTop: number,
  angStart: number,
  angEnd: number,
  segs = 32,
): MeshGeo {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    const u = i / segs
    const ang = lerpNum(angStart, angEnd, u)
    const x = Math.cos(ang) * radius
    const z = Math.sin(ang) * radius
    pos.push(x, yBottom, z)
    uv.push(u, 0)
    pos.push(x, yTop, z)
    uv.push(u, 1)
  }
  // Winding (a, c, b), (b, c, d) faces inward toward the origin (viewer)
  for (let i = 0; i < segs; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

/** 1x1 fully transparent fallback DataTexture so peak arcs stay invisible until PNG slices arrive. */
function makeTransparentTexture(THREE: ThreeNS) {
  const data = new Uint8Array([0, 0, 0, 0])
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/** Build a dramatic 360-degree jagged distant Qinling mountain skyline ring (1 Draw Call, zero extra textures). */
function buildDistantRangeGeometry(THREE: ThreeNS, radius: number, baseY: number, amp: number, seed: number): MeshGeo {
  const segs = 128
  const pos: number[] = []
  const extra: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const ang = t * Math.PI * 2
    const x = Math.cos(ang) * radius
    const z = Math.sin(ang) * radius
    const p1 = Math.pow(Math.abs(Math.sin(ang * 5.0 + seed)), 0.75) * 0.55
    const p2 = Math.pow(Math.abs(Math.cos(ang * 11.0 - seed * 1.4)), 1.2) * 0.32
    const p3 = Math.abs(Math.sin(ang * 23.0 + seed * 2.1)) * 0.16
    const h = amp * (0.28 + p1 + p2 + p3)
    const ridgeSlope = Math.cos(ang * 5.0 + seed) * 0.5 + 0.5
    pos.push(x, baseY, z)
    extra.push(0.0, ridgeSlope)
    pos.push(x, baseY + h, z)
    extra.push(clampNum(h / (amp * 1.15), 0, 1), ridgeSlope)
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aPeak', new THREE.Float32BufferAttribute(extra, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

function collectNamedPrimitives(
  root: InstanceType<ThreeNS['Object3D']>,
  name: string,
): PrimitiveProto[] {
  const node = root.getObjectByName(name)
  if (!node) return []
  const list: PrimitiveProto[] = []
  node.updateWorldMatrix(true, true)
  const rootInv = node.matrixWorld.clone().invert()
  node.traverse((child) => {
    const asMesh = child as unknown as {
      isMesh?: boolean
      geometry?: MeshGeo
      material?: InstanceType<ThreeNS['Material']>
      matrixWorld?: InstanceType<ThreeNS['Matrix4']>
    }
    if (asMesh.isMesh && asMesh.geometry && asMesh.material) {
      const g = asMesh.geometry.clone()
      if (asMesh.matrixWorld && child !== node) {
        const localMat = rootInv.clone().multiply(asMesh.matrixWorld)
        g.applyMatrix4(localMat)
      }
      const m = asMesh.material.clone()
      const stdMat = m as unknown as {
        name?: string
        vertexColors?: boolean
        fog?: boolean
        needsUpdate?: boolean
      }
      // Smooth upward normals on botanical alpha-cutout cards so no card blows out white or shows black seams
      const mname = stdMat.name ?? ''
      if (mname.includes('Foliage') && g.attributes.normal) {
        const na = g.attributes.normal.array as Float32Array
        for (let ni = 0; ni < na.length; ni += 3) {
          na[ni] = 0
          na[ni + 1] = 1
          na[ni + 2] = 0
        }
        g.attributes.normal.needsUpdate = true
      }
      if (g.attributes.color) {
        stdMat.vertexColors = true
      }
      stdMat.fog = true
      stdMat.needsUpdate = true
      list.push({ geometry: g, material: m })
    }
  })
  return list
}

function cloneLandmarkGroup(
  THREE: ThreeNS,
  prims: PrimitiveProto[],
): GroupLike {
  const g = new THREE.Group()
  for (const p of prims) {
    const m = new THREE.Mesh(p.geometry, p.material)
    g.add(m)
  }
  return g
}

function isNearExcludedArea(x: number, z: number, minPad = 0): boolean {
  if (Math.hypot(x - START_POS.x, z - START_POS.z) < 4.8 + minPad) return true
  if (Math.hypot(x - BAN_SIGN_POS.x, z - BAN_SIGN_POS.z) < 4.2 + minPad) return true
  if (Math.hypot(x - CAMP_2900_POS.x, z - CAMP_2900_POS.z) < 5.4 + minPad) return true
  if (Math.abs(z - STREAM_Z) < 2.8 + minPad && Math.abs(x - sampleRidgeCenterX(STREAM_Z)) < 10.5) return true
  if (Math.hypot(x - NAV_TOWER_POS.x, z - NAV_TOWER_POS.z) < 5.2 + minPad) return true
  if (Math.hypot(x - YAOWANG_POS.x, z - YAOWANG_POS.z) < 6.4 + minPad) return true
  if (Math.hypot(x - BAXIAN_TEMPLE_POS.x, z - BAXIAN_TEMPLE_POS.z) < 7.2 + minPad) return true
  if (Math.hypot(x - DAYEHAI_SPEC.center.x, z - DAYEHAI_SPEC.center.z) < DAYEHAI_SPEC.radius + 2.2 + minPad) return true
  if (Math.hypot(x - BAIYUN_EXIT_POS.x, z - BAIYUN_EXIT_POS.z) < 4.5 + minPad) return true
  if (Math.hypot(x - SHUOWOZI_SPRING_POS.x, z - SHUOWOZI_SPRING_POS.z) < 4.2 + minPad) return true
  if (Math.hypot(x - BAIYUN_SIGN_POS.x, z - BAIYUN_SIGN_POS.z) < 3.2 + minPad) return true
  if (Math.hypot(x - STONE_SEA_CAMP_POS.x, z - STONE_SEA_CAMP_POS.z) < 3.8 + minPad) return true
  if (Math.hypot(x - DAYEHAI_OVERLOOK_POS.x, z - DAYEHAI_OVERLOOK_POS.z) < 6.2 + minPad) return true
  if (Math.hypot(x - WANXIAN_PASS_POS.x, z - WANXIAN_PASS_POS.z) < 4.5 + minPad) return true
  if (Math.hypot(x - BAXIAN_STELE_POS.x, z - BAXIAN_STELE_POS.z) < 2.6 + minPad) return true
  for (const camp of AOTAI_CAMPS) {
    if (Math.hypot(x - camp.pos.x, z - camp.pos.z) < 5.0 + minPad) return true
  }
  return false
}

/** Sun elevation/azimuth curve and atmospheric colors across a 24h Qinling alpine cycle. */
function evaluateSkyPalette(
  hourOfDay: number,
  weather: TrekState['weather'],
  fogDensity: number,
) {
  const h = ((hourOfDay % 24) + 24) % 24
  // Sun height (-1 midnight .. +1 noon)
  const sunArc = Math.sin(((h - 6) / 12) * Math.PI)
  const isDay = sunArc > -0.18
  const golden =
    Math.exp(-Math.pow((h - 6.6) / 1.15, 2)) +
    Math.exp(-Math.pow((h - 17.8) / 1.15, 2))
  const goldenAmt = clampNum(golden, 0, 1)
  const dayFactor = smoothstep(-0.18, 0.28, sunArc)
  const nightFactor = 1 - dayFactor

  // Side-backlit solar arc (~35-45 deg upper-left in morning matching snow-peak shading, zero forward glare)
  const sunAzimuth = lerpNum(-1.05, 0.95, clampNum((h - 5.5) / 13.5, 0, 1))
  const sunElev = Math.max(0.18, sunArc * 0.80 + 0.18)
  const sunDir: Vec3 = {
    x: Math.cos(sunElev) * (Math.sin(sunAzimuth) - 0.36),
    y: Math.sin(sunElev),
    z: Math.cos(sunElev) * Math.cos(sunAzimuth) * -0.42 - 0.15,
  }
  const sdLen = Math.hypot(sunDir.x, sunDir.y, sunDir.z)
  sunDir.x /= sdLen
  sunDir.y /= sdLen
  sunDir.z /= sdLen

  const stormAmt =
    weather === 'blizzard'
      ? clampNum(0.86 + fogDensity * 0.14, 0, 1)
      : weather === 'fog'
        ? clampNum(0.54 + fogDensity * 0.32, 0, 1)
        : clampNum(fogDensity * 0.35, 0, 1)

  // Base sky / fog tints (stylized cold Qinling alpine blue-slate, The Long Dark inspired)
  let fogR = lerpNum(0.05, 0.46, dayFactor)
  let fogG = lerpNum(0.09, 0.59, dayFactor)
  let fogB = lerpNum(0.16, 0.74, dayFactor)
  // Golden hour amber-rose glow ("日照金山")
  fogR = lerpNum(fogR, 0.88, goldenAmt * 0.54)
  fogG = lerpNum(fogG, 0.56, goldenAmt * 0.40)
  fogB = lerpNum(fogB, 0.35, goldenAmt * 0.28)
  // Storm / whiteout cool slate blue-gray
  const stormR = lerpNum(0.13, 0.52, dayFactor)
  const stormG = lerpNum(0.18, 0.60, dayFactor)
  const stormB = lerpNum(0.25, 0.69, dayFactor)
  fogR = lerpNum(fogR, stormR, stormAmt * 0.88)
  fogG = lerpNum(fogG, stormG, stormAmt * 0.88)
  fogB = lerpNum(fogB, stormB, stormAmt * 0.88)

  // Direct sunlight color
  let sunR = lerpNum(0.32, 1.0, dayFactor)
  let sunG = lerpNum(0.42, 0.96, dayFactor)
  let sunB = lerpNum(0.68, 0.89, dayFactor)
  sunR = lerpNum(sunR, 1.0, goldenAmt * 0.70)
  sunG = lerpNum(sunG, 0.62, goldenAmt * 0.60)
  sunB = lerpNum(sunB, 0.32, goldenAmt * 0.50)
  const sunPower = lerpNum(0.28, 1.48, dayFactor) * lerpNum(1.0, 0.34, stormAmt)

  const ambPower = lerpNum(0.26, 0.82, dayFactor) * lerpNum(1.0, 0.80, stormAmt)

  return {
    sunDir,
    isDay,
    goldenAmt,
    dayFactor,
    nightFactor,
    stormAmt,
    fogColor: [fogR, fogG, fogB] as [number, number, number],
    sunColor: [sunR, sunG, sunB] as [number, number, number],
    sunPower,
    ambPower,
  }
}

export function createAotaiThree(
  api: MiniappRuntimeApi,
  canvasInfo: CanvasInfo,
  options: AotaiThreeOptions,
): AotaiThreeHandle {
  const { height, left = 0, node: canvas, top = 0, width } = canvasInfo
  const THREE = createScopedThreejs(canvas, {
    api,
    displaySize: { height, left, top, width },
  })

  const geos: GeometryLike[] = []
  const mats: MaterialLike[] = []
  const texs: TextureLike[] = []
  const insts: InstancedLike[] = []
  let disposed = false

  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(THREE.pixelRatio, 2))
    renderer.setSize(Math.max(1, width), Math.max(1, height), false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.00

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0b1014)
    const fog = new THREE.FogExp2(0x8faec9, 0.0046)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(62, Math.max(1, width) / Math.max(1, height), 0.15, 980)
    scene.add(camera)

    // Lighting tuned for crisp cool-shadow / warm-sun separation (The Long Dark aesthetic)
    const hemiLight = new THREE.HemisphereLight(0xc7dff7, 0x576170, 0.98)
    scene.add(hemiLight)
    const sunLight = new THREE.DirectionalLight(0xfff0d4, 1.48)
    sunLight.position.set(-40, 80, -35)
    scene.add(sunLight)
    const rimLight = new THREE.DirectionalLight(0xb5cde8, 0.56)
    rimLight.position.set(45, 55, 85)
    scene.add(rimLight)

    // First-person headlamp SpotLight attached to camera
    const headlamp = new THREE.SpotLight(0xfff6e0, 0, 56, Math.PI * 0.24, 0.58, 1.25)
    headlamp.position.set(0, 0.12, 0)
    const headlampTarget = new THREE.Object3D()
    headlampTarget.position.set(0, -0.3, -14)
    camera.add(headlamp)
    camera.add(headlampTarget)
    headlamp.target = headlampTarget

    // ---------------------------------------------------------------------
    // Fallback textures (immediate frame-1 rendering, zero black screen!)
    // ---------------------------------------------------------------------
    const fallbackMud = makeSolidTexture(THREE, 86, 68, 48)
    const fallbackMeadow = makeSolidTexture(THREE, 126, 104, 62)
    const fallbackGranite = makeSolidTexture(THREE, 168, 164, 158)
    const fallbackCliff = makeSolidTexture(THREE, 98, 92, 86)
    const fallbackSnow = makeSolidTexture(THREE, 228, 236, 244)
    const fallbackNorm = makeSolidTexture(THREE, 128, 128, 255)
    texs.push(
      fallbackMud,
      fallbackMeadow,
      fallbackGranite,
      fallbackCliff,
      fallbackSnow,
      fallbackNorm,
    )

    // Bake offline ridge self-shadow + valley AO once at startup
    const bakedSunDir: Vec3 = { x: -0.62, y: 0.62, z: -0.48 }
    const shadowTex = bakeRidgeShadowMap(THREE, bakedSunDir)
    texs.push(shadowTex)

    // ---------------------------------------------------------------------
    // 1. Physical high-altitude cobalt sky gradient + crisp sun disc + night starfield
    // ---------------------------------------------------------------------
    const skyGeo = new THREE.SphereGeometry(620, 32, 18)
    const skyUniforms = {
      uStormMix: { value: 0.0 },
      uGolden: { value: 0.0 },
      uDayFactor: { value: 1.0 },
      uNightFactor: { value: 0.0 },
      uTime: { value: 0.0 },
      uFogColor: { value: new THREE.Color(0x9cb4c8) },
      uSunDir: { value: new THREE.Vector3(-0.75, 0.48, -0.35) },
    }
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uStormMix;
        uniform float uGolden;
        uniform float uDayFactor;
        uniform float uNightFactor;
        uniform float uTime;
        uniform vec3 uFogColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        float hashStar(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float elev = clamp(d.y, 0.0, 1.0);
          vec3 zenithClear = vec3(0.055, 0.19, 0.48);
          vec3 midClear = vec3(0.22, 0.44, 0.74);
          vec3 horizClear = mix(uFogColor, vec3(0.56, 0.72, 0.88), 0.35);
          vec3 col = mix(horizClear, midClear, smoothstep(0.0, 0.32, elev));
          col = mix(col, zenithClear, smoothstep(0.20, 0.85, elev));

          // Storm overcast cold slate-blue sky
          vec3 stormSky = mix(uFogColor * 0.92, vec3(0.18, 0.24, 0.32), smoothstep(0.05, 0.75, elev));
          col = mix(col, stormSky, uStormMix * 0.92);

          // Night deep alpine indigo
          vec3 nightSky = mix(vec3(0.020, 0.036, 0.072), vec3(0.008, 0.016, 0.044), smoothstep(0.0, 0.75, elev));
          col = mix(nightSky, col, uDayFactor);

          // Compact crisp side-backlit sun disc & subtle golden-hour glow (zero giant white washout!)
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(dot(d, sDir), 0.0001);
          float horizonBand = exp(-abs(d.y) * 6.5);
          col += vec3(1.0, 0.44, 0.16) * pow(sunDot, 12.0) * uGolden * (1.0 - uStormMix * 0.80) * 0.52;
          col += vec3(0.95, 0.34, 0.12) * horizonBand * uGolden * (1.0 - uStormMix * 0.75) * (0.20 + 0.35 * max(dot(d.xz, sDir.xz), 0.0));
          col += vec3(1.0, 0.92, 0.76) * pow(sunDot, 28.0) * uDayFactor * (1.0 - uStormMix * 0.85) * 0.42;
          col += vec3(1.0, 0.96, 0.88) * smoothstep(0.9985, 0.9997, sunDot) * uDayFactor * (1.0 - uStormMix * 0.90) * 2.2;

          // Subtle twinkling alpine stars when night & clear sky
          if (uNightFactor > 0.12 && uStormMix < 0.75 && d.y > 0.04) {
            vec2 sg = floor(d.xz / (d.y + 0.18) * 140.0);
            float h = hashStar(sg);
            if (h > 0.986) {
              float tw = 0.65 + 0.35 * sin(uTime * (2.0 + h * 4.0) + h * 90.0);
              float sVis = smoothstep(0.04, 0.25, d.y) * uNightFactor * (1.0 - uStormMix);
              col += vec3(0.80, 0.88, 1.0) * tw * sVis * 1.15;
            }
          }

          // Smooth horizon melt only near 0 deg and in storm/whiteout
          float clearTop = mix(0.045, 0.34, uStormMix);
          float hFog = smoothstep(clearTop, -0.06, d.y);
          col = mix(col, uFogColor, hFog * mix(0.42, 0.94, uStormMix));
          vec3 x = max(col * 1.04, vec3(0.0001));
          vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0001, 1.0);
          gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
        }
      `,
    })
    const skyDome = new THREE.Mesh(skyGeo, skyMat)
    skyDome.frustumCulled = false
    skyDome.renderOrder = -3
    scene.add(skyDome)
    geos.push(skyGeo)
    mats.push(skyMat)

    // ---------------------------------------------------------------------
    // 1b. Midground hazy ridge ring + 4-slice 4K-class 360° transparent Qinling snow peaks
    // ---------------------------------------------------------------------
    const makeRangeLayer = (radius: number, baseY: number, amp: number, seed: number, distFade: number) => {
      const geo = buildDistantRangeGeometry(THREE, radius, baseY, amp, seed)
      const uniforms = {
        uSunColor: { value: new THREE.Color(0xfff0d6) },
        uFogColor: { value: new THREE.Color(0x9cb4c8) },
        uGolden: { value: 0.0 },
        uDayFactor: { value: 1.0 },
        uStormMix: { value: 0.0 },
        uDistFade: { value: distFade },
      }
      const mat = new THREE.ShaderMaterial({
        uniforms,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: `
          attribute vec2 aPeak;
          varying vec2 vPeak;
          void main() {
            vPeak = aPeak;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uSunColor;
          uniform vec3 uFogColor;
          uniform float uGolden;
          uniform float uDayFactor;
          uniform float uStormMix;
          uniform float uDistFade;
          varying vec2 vPeak;
          void main() {
            float h = vPeak.x;
            float slopeLit = vPeak.y;
            vec3 rockShade = vec3(0.14, 0.19, 0.27);
            vec3 rockLit = mix(vec3(0.32, 0.36, 0.42), uSunColor * 0.52, uGolden * 0.65);
            vec3 snowCap = mix(vec3(0.76, 0.84, 0.94), uSunColor * 1.12, uGolden * 0.72);
            vec3 baseCol = mix(rockShade, rockLit, smoothstep(0.25, 0.85, slopeLit));
            baseCol = mix(baseCol, snowCap, smoothstep(0.50, 0.84, h) * mix(0.45, 0.92, slopeLit));
            baseCol *= mix(0.22, 1.0, uDayFactor);
            float valleyHaze = smoothstep(0.46, 0.0, h) * 0.82;
            vec3 col = mix(baseCol, uFogColor, clamp(uDistFade + valleyHaze + uStormMix * 0.58, 0.0, 0.96));
            vec3 x = max(col * 1.08, vec3(0.0001));
            vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0001, 1.0);
            gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
          }
        `,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.frustumCulled = false
      scene.add(mesh)
      geos.push(geo)
      mats.push(mat)
      return { mesh, uniforms }
    }
    const rangeNear = makeRangeLayer(330, -34, 52, 0.7, 0.42)

    const fallbackPeakTex = makeTransparentTexture(THREE)
    texs.push(fallbackPeakTex)

    // 4-slice 360° high-altitude real photographic cloud ring (drifts slowly behind snow peaks)
    const cloudRingGroup = new THREE.Group()
    scene.add(cloudRingGroup)
    const cloudUniformsList: Array<{
      uCloudMap: { value: unknown }
      uFogColor: { value: InstanceType<ThreeNS['Color']> }
      uGolden: { value: number }
      uDayFactor: { value: number }
      uStormMix: { value: number }
    }> = []
    for (let i = 0; i < 4; i++) {
      const angStart = (i * Math.PI) / 2
      const angEnd = ((i + 1) * Math.PI) / 2
      const cArcGeo = buildPeakArcGeometry(THREE, 520, 48, 340, angStart, angEnd, 32)
      const cUniforms = {
        uCloudMap: { value: fallbackPeakTex as unknown },
        uFogColor: { value: new THREE.Color(0x9cb4c8) },
        uGolden: { value: 0.0 },
        uDayFactor: { value: 1.0 },
        uStormMix: { value: 0.0 },
      }
      const cArcMat = new THREE.ShaderMaterial({
        uniforms: cUniforms,
        side: THREE.FrontSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        fog: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uCloudMap;
          uniform vec3 uFogColor;
          uniform float uGolden;
          uniform float uDayFactor;
          uniform float uStormMix;
          varying vec2 vUv;
          void main() {
            vec4 tex = texture2D(uCloudMap, vUv);
            if (tex.a < 0.02) discard;
            vec3 col = tex.rgb;
            // Golden hour sunlit fiery-amber undersides ("火烧云")
            float underSide = 1.0 - smoothstep(0.18, 0.72, vUv.y);
            vec3 goldenCloud = col * vec3(1.18, 0.64, 0.34) + vec3(0.24, 0.08, 0.02) * underSide;
            col = mix(col, goldenCloud, uGolden * (0.45 + 0.45 * underSide));
            // Storm dark slate thickening
            vec3 stormCloud = mix(vec3(0.22, 0.28, 0.36), uFogColor * 0.85, 0.45);
            col = mix(col, stormCloud, uStormMix * 0.82);
            // Night moonlight silhouette
            col *= mix(vec3(0.10, 0.14, 0.24), vec3(1.0), uDayFactor);
            float alpha = tex.a * mix(0.92, 0.98, uStormMix) * mix(0.45, 1.0, uDayFactor);
            vec3 x = max(col * 1.02, vec3(0.0001));
            vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0001, 1.0);
            gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), clamp(alpha, 0.0, 1.0));
          }
        `,
      })
      const cArcMesh = new THREE.Mesh(cArcGeo, cArcMat)
      cArcMesh.frustumCulled = false
      cArcMesh.renderOrder = -2
      cloudRingGroup.add(cArcMesh)
      geos.push(cArcGeo)
      mats.push(cArcMat)
      cloudUniformsList.push(cUniforms)
    }

    const peakRingGroup = new THREE.Group()
    scene.add(peakRingGroup)
    const peakUniformsList: Array<{
      uPeakMap: { value: unknown }
      uSunColor: { value: InstanceType<ThreeNS['Color']> }
      uFogColor: { value: InstanceType<ThreeNS['Color']> }
      uGolden: { value: number }
      uDayFactor: { value: number }
      uStormMix: { value: number }
    }> = []
    for (let i = 0; i < 4; i++) {
      const angStart = (i * Math.PI) / 2
      const angEnd = ((i + 1) * Math.PI) / 2
      const arcGeo = buildPeakArcGeometry(THREE, 450, -72, 195, angStart, angEnd, 32)
      const uniforms = {
        uPeakMap: { value: fallbackPeakTex as unknown },
        uSunColor: { value: new THREE.Color(0xfff0d6) },
        uFogColor: { value: new THREE.Color(0x9cb4c8) },
        uGolden: { value: 0.0 },
        uDayFactor: { value: 1.0 },
        uStormMix: { value: 0.0 },
      }
      const arcMat = new THREE.ShaderMaterial({
        uniforms,
        side: THREE.FrontSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        fog: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uPeakMap;
          uniform vec3 uSunColor;
          uniform vec3 uFogColor;
          uniform float uGolden;
          uniform float uDayFactor;
          uniform float uStormMix;
          varying vec2 vUv;
          void main() {
            vec4 tex = texture2D(uPeakMap, vUv);
            if (tex.a < 0.04) discard;
            float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
            float snowMask = smoothstep(0.42, 0.80, luma);
            vec3 col = tex.rgb * mix(vec3(0.08, 0.12, 0.22), vec3(1.0), uDayFactor);
            vec3 goldenTint = col * vec3(1.22, 0.78, 0.48) + vec3(0.22, 0.09, 0.02);
            col = mix(col, goldenTint, uGolden * (0.35 + 0.65 * snowMask));
            float valleyHaze = smoothstep(0.36, 0.02, vUv.y) * 0.88;
            float haze = clamp(0.16 + valleyHaze + uStormMix * 0.74, 0.0, 0.96);
            col = mix(col, uFogColor, haze);
            vec3 x = max(col * 1.02, vec3(0.0001));
            vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0001, 1.0);
            gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), tex.a);
          }
        `,
      })
      const arcMesh = new THREE.Mesh(arcGeo, arcMat)
      arcMesh.frustumCulled = false
      arcMesh.renderOrder = -1
      peakRingGroup.add(arcMesh)
      geos.push(arcGeo)
      mats.push(arcMat)
      peakUniformsList.push(uniforms)
    }

    // ---------------------------------------------------------------------
    // 2. 3-Chunk Seamless Corridor Terrain + 5-Layer PBR Splatting + Shadow/AO
    // Strictly 7 sampler2D uniforms so WebGL1 MAX_TEXTURE_IMAGE_UNITS=8 never overflows!
    // ---------------------------------------------------------------------
    const terrainUniforms = {
      uShadowMap: { value: shadowTex },
      uMudDiff: { value: fallbackMud as unknown },
      uMeadowDiff: { value: fallbackMeadow as unknown },
      uGraniteDiff: { value: fallbackGranite as unknown },
      uCliffDiff: { value: fallbackCliff as unknown },
      uSnowDiff: { value: fallbackSnow as unknown },
      uDetailNorm: { value: fallbackNorm as unknown },
      uSunDir: { value: new THREE.Vector3(-0.6, 0.55, -0.58) },
      uSunColor: { value: new THREE.Color(0xfff1dc) },
      uSunPower: { value: 1.48 },
      uAmbPower: { value: 0.82 },
      uFogColor: { value: new THREE.Color(0x9ec2e6) },
      uFogDensity: { value: 0.0038 },
      uSnowCover: { value: 0.18 },
      uGolden: { value: 0.0 },
      uCamPos: { value: new THREE.Vector3(0, 14, 0) },
      uHeadlampPos: { value: new THREE.Vector3(0, 14, 0) },
      uHeadlampDir: { value: new THREE.Vector3(0, 0, -1) },
      uHeadlampPower: { value: 0.0 },
    }
    const terrainMat = new THREE.ShaderMaterial({
      uniforms: terrainUniforms,
      vertexShader: `
        attribute vec4 aTerrainData;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying vec2 vShadowUv;
        varying vec4 vData;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(normal);
          vShadowUv = uv;
          vData = aTerrainData;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uShadowMap;
        uniform sampler2D uMudDiff;
        uniform sampler2D uMeadowDiff;
        uniform sampler2D uGraniteDiff;
        uniform sampler2D uCliffDiff;
        uniform sampler2D uSnowDiff;
        uniform sampler2D uDetailNorm;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunPower;
        uniform float uAmbPower;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uSnowCover;
        uniform float uGolden;
        uniform vec3 uCamPos;
        uniform vec3 uHeadlampPos;
        uniform vec3 uHeadlampDir;
        uniform float uHeadlampPower;

        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying vec2 vShadowUv;
        varying vec4 vData;

        vec3 blendDual(sampler2D tex, vec2 worldXZ, float f1, float f2, float m) {
          return mix(texture2D(tex, worldXZ * f1).rgb, texture2D(tex, worldXZ * f2 + vec2(0.37, 0.71)).rgb, m);
        }

        void main() {
          vec3 N = normalize(vNormalW);
          vec2 wxz = vWorldPos.xz;
          float pathDist = vData.x;
          float screeF = vData.y;
          float snowBase = vData.z;
          float elevM = vData.w;

          // Anti-tiling macro wave + distance-aware crisp physical micro-tile scale
          float camDist = max(length(uCamPos - vWorldPos), 0.001);
          float distMix = smoothstep(10.0, 58.0, camDist);
          float macroM = 0.5 + 0.5 * sin(wxz.x * 0.043 + cos(wxz.y * 0.039) * 1.9);
          macroM = smoothstep(0.2, 0.8, macroM);
          float tileMix = mix(macroM * 0.35, 0.45 + macroM * 0.40, distMix);

          // Sample 5 PBR diffuse layers + 1 shared detail normal (7 samplers total <= WebGL1 limit 8!)
          vec3 dMud = blendDual(uMudDiff, wxz, 0.42, 0.13, tileMix);
          vec3 dMeadow = blendDual(uMeadowDiff, wxz, 0.46, 0.14, tileMix);
          vec3 dGranite = blendDual(uGraniteDiff, wxz, 0.44, 0.14, tileMix);
          vec3 dCliff = blendDual(uCliffDiff, wxz, 0.28, 0.095, tileMix);
          vec3 dSnow = blendDual(uSnowDiff, wxz, 0.30, 0.09, tileMix);
          vec3 nDetail = blendDual(uDetailNorm, wxz, 0.42, 0.13, tileMix) * 2.0 - 1.0;

          // Blend weights by slope, elevation, forest mud zone, scree & worn trail centerline
          float slopeW = smoothstep(0.84, 0.58, N.y);
          float mudElevW = (1.0 - smoothstep(2860.0, 2990.0, elevM)) * (1.0 - slopeW * 0.85);
          float meadowElev = 1.0 - smoothstep(3340.0, 3495.0, elevM);
          float meadowW = clamp(meadowElev * (1.0 - slopeW * 0.9) * (1.0 - screeF * 0.72), 0.0, 1.0);
          float pathMask = 1.0 - smoothstep(0.7, 2.8, pathDist);

          vec3 albedo = mix(dGranite, dMeadow, meadowW);
          albedo = mix(albedo, dMud, mudElevW);
          vec3 nBlend = mix(nDetail, nDetail * 0.75, meadowW);

          float patchA = sin(wxz.x * 0.085 + wxz.y * 0.062) * cos(wxz.y * 0.077 - wxz.x * 0.051);
          float patchB = sin(wxz.x * 0.21 - wxz.y * 0.19);
          albedo *= 0.94 + patchA * 0.10 + patchB * 0.05;

          // Wet dark earth along forest trail; dry worn gravel along high alpine spine
          vec3 trailTint = mix(dGranite * vec3(1.04, 0.94, 0.80), dMud * vec3(0.78, 0.68, 0.56), mudElevW);
          albedo = mix(albedo, trailTint, pathMask * 0.54);

          albedo = mix(albedo, dCliff, slopeW);
          nBlend = mix(nBlend, nDetail * 1.15, slopeW);

          float snowHold = smoothstep(0.58, 0.88, N.y);
          float snowLine = smoothstep(3380.0, 3690.0, elevM) * 0.64 + snowBase * 0.58;
          float snowNoise = 0.5 + 0.5 * sin(wxz.x * 0.23 + wxz.y * 0.19 + macroM * 3.1);
          float snowAmt = clamp((snowLine * 0.52 + uSnowCover * 0.90 + snowNoise * 0.16 - 0.44) * 1.65, 0.0, 1.0);
          snowAmt *= mix(snowHold, 1.0, uSnowCover * 0.30);
          snowAmt *= mix(1.0, 0.28, pathMask * (1.0 - uSnowCover * 0.65));
          snowAmt *= smoothstep(2720.0, 3040.0, elevM);

          albedo = pow(max(albedo, vec3(0.002)), vec3(1.16)) * 1.02;
          albedo = mix(albedo, dSnow, snowAmt);
          nBlend = mix(nBlend, nDetail * 0.34, snowAmt * 0.70);

          float lumA = dot(albedo, vec3(0.299, 0.587, 0.114));
          float microAo = mix(0.76, 1.06, smoothstep(0.08, 0.68, lumA));

          vec3 upRef = abs(N.z) < 0.92 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
          vec3 T = normalize(cross(upRef, N));
          vec3 B = normalize(cross(N, T));
          vec3 pN = normalize(N + (T * nBlend.x + B * nBlend.y) * 0.65);

          vec2 shadowAo = texture2D(uShadowMap, vShadowUv).rg;
          float bakedShadow = max(shadowAo.r, 0.44);
          float bakedAo = max(shadowAo.g, 0.62);

          vec3 L = normalize(uSunDir);
          float ndl = max(dot(pN, L), 0.0);
          vec3 skyAmb = mix(vec3(0.24, 0.40, 0.68), vec3(0.76, 0.40, 0.18), uGolden * 0.55);
          vec3 gndAmb = vec3(0.10, 0.13, 0.18);
          vec3 amb = mix(gndAmb, skyAmb, N.y * 0.5 + 0.5) * uAmbPower * bakedAo * microAo * 1.24;
          vec3 direct = uSunColor * ndl * uSunPower * mix(0.40, 1.0, bakedShadow) * 1.28;

          vec3 V = normalize(uCamPos - vWorldPos);
          vec3 H = normalize(L + V);
          float specPow = mix(20.0, 48.0, snowAmt);
          float spec = pow(max(dot(pN, H), 0.0001), specPow) * mix(0.05, 0.24, snowAmt) * bakedShadow;

          vec3 col = albedo * (amb + direct) + uSunColor * spec * uSunPower;

          if (uHeadlampPower > 0.01) {
            vec3 toFrag = vWorldPos - uHeadlampPos;
            float hDist = length(toFrag);
            if (hDist < 54.0) {
              vec3 hDir = toFrag / max(hDist, 0.001);
              float cone = smoothstep(0.68, 0.94, dot(hDir, normalize(uHeadlampDir)));
              float atten = 1.0 / (1.0 + hDist * hDist * 0.018);
              float hndl = max(dot(pN, -hDir), 0.0);
              col += albedo * vec3(1.0, 0.90, 0.70) * cone * atten * (0.45 + 0.55 * hndl) * uHeadlampPower * 2.4;
            }
          }

          float distFog = 1.0 - exp(-pow(camDist * uFogDensity, 1.18));
          float valleyFog = smoothstep(8.0, -26.0, vWorldPos.y) * smoothstep(26.0, 120.0, camDist) * 0.68;
          float totalFog = clamp(max(distFog, valleyFog), 0.0, 1.0);
          col = mix(col, uFogColor, totalFog);

          vec3 x = max(col * 1.00, vec3(0.0001));
          vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0001, 1.0);
          gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
        }
      `,
    })
    mats.push(terrainMat)
    for (const [zMax, zMin] of TERRAIN_CHUNK_RANGES) {
      const chunkGeo = buildTerrainChunkGeometry(THREE, zMax, zMin)
      const chunkMesh = new THREE.Mesh(chunkGeo, terrainMat)
      scene.add(chunkMesh)
      geos.push(chunkGeo)
    }

    // ---------------------------------------------------------------------
    // 3. Flowing Qinling Valley Cloud Sea (masked softly north of forest)
    // ---------------------------------------------------------------------
    const cloudGeo = new THREE.PlaneGeometry(1040, 1040, 1, 1)
    cloudGeo.rotateX(-Math.PI / 2)
    geos.push(cloudGeo)

    const makeCloudLayer = (yLevel: number, speed: number, opacity: number, scale: number) => {
      const uniforms = {
        uTime: { value: 0.0 },
        uSpeed: { value: speed },
        uOpacity: { value: opacity },
        uScale: { value: scale },
        uColorLit: { value: new THREE.Color(0xeef3f8) },
        uColorShade: { value: new THREE.Color(0x6d7d92) },
      }
      const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uSpeed;
          uniform float uOpacity;
          uniform float uScale;
          uniform vec3 uColorLit;
          uniform vec3 uColorShade;
          varying vec3 vWorldPos;

          float wave(vec2 p) {
            return sin(p.x * 1.3 + sin(p.y * 0.9)) * 0.5 +
                   cos(p.y * 1.7 - sin(p.x * 1.1)) * 0.32 +
                   sin((p.x + p.y) * 2.4) * 0.18;
          }

          void main() {
            vec2 p = vWorldPos.xz * uScale + vec2(uTime * uSpeed, uTime * uSpeed * 0.42);
            float n = wave(p) * 0.55 + wave(p * 2.1 + vec2(3.1, -1.7)) * 0.32 + wave(p * 4.3) * 0.13;
            float density = smoothstep(-0.35, 0.55, n);
            float distEdge = smoothstep(490.0, 140.0, length(vWorldPos.xz - vec2(0.0, -320.0)));
            float northReveal = smoothstep(-92.0, -142.0, vWorldPos.z);
            vec3 col = mix(uColorShade, uColorLit, smoothstep(-0.2, 0.65, n));
            float a = density * distEdge * northReveal * uOpacity;
            if (a < 0.01) discard;
            gl_FragColor = vec4(col, a);
          }
        `,
      })
      const mesh = new THREE.Mesh(cloudGeo, mat)
      mesh.position.set(0, yLevel, -320)
      scene.add(mesh)
      mats.push(mat)
      return uniforms
    }
    const cloudLow = makeCloudLayer(2.2, 0.045, 0.72, 0.018)
    const cloudHigh = makeCloudLayer(5.6, 0.072, 0.36, 0.025)

    // ---------------------------------------------------------------------
    // 4. Dayehai Deep-Blue Alpine Cirque Lake (大爷海冰斗湖)
    // ---------------------------------------------------------------------
    const lakeGeo = new THREE.CircleGeometry(DAYEHAI_SPEC.radius + 2.2, 36)
    lakeGeo.rotateX(-Math.PI / 2)
    const lakeUniforms = {
      uTime: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(-0.6, 0.55, -0.58) },
      uSunColor: { value: new THREE.Color(0xfff1dc) },
      uSkyColor: { value: new THREE.Color(0x6b95c4) },
      uSnowCover: { value: 0.2 },
      uDayFactor: { value: 1.0 },
    }
    const lakeMat = new THREE.ShaderMaterial({
      uniforms: lakeUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vLocal;
        void main() {
          vLocal = position.xz;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform float uSnowCover;
        uniform float uDayFactor;
        varying vec3 vWorldPos;
        varying vec2 vLocal;

        void main() {
          vec2 p = vLocal;
          float rNorm = length(p) / ${(DAYEHAI_SPEC.radius + 2.2).toFixed(2)};
          float w1 = sin(p.x * 1.4 + uTime * 1.8) * cos(p.y * 1.1 - uTime * 1.3);
          float w2 = cos(p.x * 2.6 - p.y * 2.1 + uTime * 2.4);
          vec3 N = normalize(vec3((w1 + w2 * 0.5) * 0.06, 1.0, (w2 - w1 * 0.4) * 0.06));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 3.0);

          vec3 deepCol = mix(vec3(0.02, 0.08, 0.16), vec3(0.04, 0.20, 0.36), uDayFactor);
          vec3 col = mix(deepCol, uSkyColor * 0.85, clamp(fresnel * 0.85 + 0.12, 0.0, 0.92));

          vec3 H = normalize(normalize(uSunDir) + V);
          float glint = pow(max(dot(N, H), 0.0001), 72.0) * uDayFactor * 1.8;
          col += uSunColor * glint;

          // Thin icy frost collar around cirque shoreline
          float shoreIce = smoothstep(0.76, 0.96, rNorm) * clamp(0.45 + uSnowCover * 0.75, 0.0, 1.0);
          col = mix(col, vec3(0.68, 0.80, 0.90), shoreIce * 0.72);
          vec3 x = max(col * 1.08, vec3(0.0001));
          vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0001, 1.0);
          gl_FragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
        }
      `,
    })
    const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat)
    lakeMesh.position.set(DAYEHAI_SPEC.center.x, DAYEHAI_SPEC.waterLevelY, DAYEHAI_SPEC.center.z)
    scene.add(lakeMesh)
    geos.push(lakeGeo)
    mats.push(lakeMat)

    // Shallow flowing mountain stream across z = STREAM_Z (-26m, 1 Draw Call, zero extra texture)
    const streamGeo = new THREE.PlaneGeometry(26, 5.2, 1, 1)
    streamGeo.rotateX(-Math.PI / 2)
    const streamMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: lakeUniforms.uTime,
        uSunDir: lakeUniforms.uSunDir,
        uSunColor: lakeUniforms.uSunColor,
        uSkyColor: lakeUniforms.uSkyColor,
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          float flow = vUv.x * 26.0 - uTime * 2.4;
          float ripple = sin(flow * 1.9 + vUv.y * 8.0) * 0.5 + cos(flow * 3.1 - vUv.y * 5.2) * 0.5;
          vec3 N = normalize(vec3(ripple * 0.09, 1.0, cos(flow * 2.3) * 0.06));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 2.5);
          vec3 H = normalize(normalize(uSunDir) + V);
          float glint = pow(max(dot(N, H), 0.0001), 42.0) * 0.85;
          float foam = smoothstep(0.55, 0.92, ripple) * 0.35;
          float edgeFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y)
            * smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          vec3 col = mix(vec3(0.08, 0.24, 0.32), uSkyColor * 0.92, fresnel * 0.65) + vec3(0.75, 0.86, 0.94) * foam + uSunColor * glint;
          gl_FragColor = vec4(col, clamp(0.72 * edgeFade, 0.0, 0.85));
        }
      `,
    })
    const streamMesh = new THREE.Mesh(streamGeo, streamMat)
    streamMesh.position.set(STREAM_POS.x, STREAM_POS.y + 0.18, STREAM_Z)
    scene.add(streamMesh)
    geos.push(streamGeo)
    mats.push(streamMat)

    // Reuse streamMat for Shuowozi flowing mountain spring (west bank clear of tent & fire ring)
    const shuowoziStreamGeo = new THREE.PlaneGeometry(5.8, 2.3, 1, 1)
    shuowoziStreamGeo.rotateX(-Math.PI / 2)
    const shuowoziStreamMesh = new THREE.Mesh(shuowoziStreamGeo, streamMat)
    const swzStreamX = SHUOWOZI_SPRING_POS.x - 3.5
    const swzStreamZ = -401.8
    shuowoziStreamMesh.position.set(
      swzStreamX,
      sampleTerrainHeight(swzStreamX, swzStreamZ) + 0.07,
      swzStreamZ,
    )
    shuowoziStreamMesh.rotation.y = 0.14
    shuowoziStreamMesh.rotation.z = 0.022
    scene.add(shuowoziStreamMesh)
    geos.push(shuowoziStreamGeo)

    // ---------------------------------------------------------------------
    // 5. Feathered 4-state altitude/temperature precipitation (2 Draw Calls, <= 800 instances)
    //    Reuses pure-memory DataTextures (zero DOM canvas, zero network fetches).
    // ---------------------------------------------------------------------
    const snowTex = makeSnowflakeTexture(THREE)
    const rainTex = makeRainStreakTexture(THREE)
    texs.push(snowTex, rainTex)

    const flakeGeo = new THREE.PlaneGeometry(1, 1)
    const flakeAlphas = new Float32Array(MAX_FLAKE_INSTANCES)
    const flakeAlphaAttr = new THREE.InstancedBufferAttribute(flakeAlphas, 1)
    flakeGeo.setAttribute('aAlpha', flakeAlphaAttr)
    const flakeUniforms = {
      uMap: { value: snowTex },
      uColor: { value: new THREE.Color(0xf0f6fc) },
      uOpacity: { value: 1.0 },
    }
    const flakeMat = new THREE.ShaderMaterial({
      uniforms: flakeUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vAlpha * uOpacity;
          if (a < 0.008) discard;
          gl_FragColor = vec4(tex.rgb * uColor, a);
        }
      `,
    })
    const flakeInst = new THREE.InstancedMesh(flakeGeo, flakeMat, MAX_FLAKE_INSTANCES)
    flakeInst.frustumCulled = false
    flakeInst.visible = false
    flakeInst.count = 0
    scene.add(flakeInst)
    geos.push(flakeGeo)
    mats.push(flakeMat)
    insts.push(flakeInst)

    const streakGeo = new THREE.PlaneGeometry(0.018, 0.55)
    const streakAlphas = new Float32Array(MAX_STREAK_INSTANCES)
    const streakAlphaAttr = new THREE.InstancedBufferAttribute(streakAlphas, 1)
    streakGeo.setAttribute('aAlpha', streakAlphaAttr)
    const streakUniforms = {
      uMap: { value: rainTex },
      uColor: { value: new THREE.Color(0xe6f1fb) },
      uOpacity: { value: 1.0 },
    }
    const streakMat = new THREE.ShaderMaterial({
      uniforms: streakUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vAlpha * uOpacity;
          if (a < 0.008) discard;
          gl_FragColor = vec4(tex.rgb * uColor, a);
        }
      `,
    })
    const streakInst = new THREE.InstancedMesh(streakGeo, streakMat, MAX_STREAK_INSTANCES)
    streakInst.frustumCulled = false
    streakInst.visible = false
    streakInst.count = 0
    scene.add(streakInst)
    geos.push(streakGeo)
    mats.push(streakMat)
    insts.push(streakInst)

    const snowRng = makeRng(202612)
    const flakeSeeds: FlakeSeed[] = []
    for (let i = 0; i < MAX_FLAKE_INSTANCES; i++) {
      const isNear = i < NEAR_FLAKE_COUNT
      const spreadXZ = isNear ? 10.5 : 28.0
      const spreadY = isNear ? 7.5 : 15.0
      flakeSeeds.push({
        ox: (snowRng() - 0.5) * spreadXZ,
        oy: (snowRng() - 0.5) * spreadY,
        oz: (snowRng() - 0.5) * spreadXZ,
        speed: isNear ? 0.95 + snowRng() * 0.85 : 0.72 + snowRng() * 1.15,
        swirlFreq: isNear ? 0.55 + snowRng() * 0.65 : 0.75 + snowRng() * 1.15,
        swirlAmp: isNear ? 0.45 + snowRng() * 0.55 : 0.65 + snowRng() * 1.25,
        phase: snowRng() * Math.PI * 2,
        size: isNear ? 0.12 + snowRng() * 0.07 : 0.045 + snowRng() * 0.035,
        baseAlpha: isNear ? 0.38 : 0.66 + snowRng() * 0.22,
        spin: (snowRng() - 0.5) * 1.6,
      })
    }
    const streakSeeds: StreakSeed[] = []
    for (let i = 0; i < MAX_STREAK_INSTANCES; i++) {
      streakSeeds.push({
        ox: (snowRng() - 0.5) * 24,
        oy: (snowRng() - 0.5) * 15,
        oz: (snowRng() - 0.5) * 24,
        speed: 8.5 + snowRng() * 5.2,
        phase: snowRng() * Math.PI * 2,
        len: 0.82 + snowRng() * 0.55,
        driftBaseY: 0.12 + snowRng() * 1.24,
      })
    }

    // 5b. Shared-texture 24-instance steam/spark/dust/droplet pool (0 extra texture slots!)
    const steamGeo = new THREE.PlaneGeometry(1, 1)
    const steamAlphas = new Float32Array(STEAM_POOL_SIZE)
    const steamColors = new Float32Array(STEAM_POOL_SIZE * 3)
    const steamAlphaAttr = new THREE.InstancedBufferAttribute(steamAlphas, 1)
    const steamColorAttr = new THREE.InstancedBufferAttribute(steamColors, 3)
    steamGeo.setAttribute('aAlpha', steamAlphaAttr)
    steamGeo.setAttribute('aColor', steamColorAttr)
    const steamMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: snowTex } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: `
        attribute float aAlpha;
        attribute vec3 aColor;
        varying vec2 vUv;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vAlpha;
          if (a < 0.006) discard;
          gl_FragColor = vec4(tex.rgb * vColor, a);
        }
      `,
    })
    const steamInst = new THREE.InstancedMesh(steamGeo, steamMat, STEAM_POOL_SIZE)
    steamInst.frustumCulled = false
    steamInst.visible = false
    steamInst.count = 0
    scene.add(steamInst)
    geos.push(steamGeo)
    mats.push(steamMat)
    insts.push(steamInst)

    const steamPool: SteamPuff[] = Array.from({ length: STEAM_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      life: 1,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      s0: 0.04,
      s1: 0.22,
      alpha: 0.4,
      r: 0.96,
      g: 0.98,
      b: 1,
      rot: 0,
      vrot: 0,
    }))
    let steamCursor = 0
    const spawnSteamPuff = (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      life: number,
      s0: number,
      s1: number,
      alpha: number,
      r = 0.96,
      g = 0.98,
      b = 1.0,
    ) => {
      const p = steamPool[steamCursor]
      steamCursor = (steamCursor + 1) % STEAM_POOL_SIZE
      p.active = true
      p.age = 0
      p.life = Math.max(0.15, life)
      p.x = x
      p.y = y
      p.z = z
      p.vx = vx
      p.vy = vy
      p.vz = vz
      p.s0 = s0
      p.s1 = s1
      p.alpha = alpha
      p.r = r
      p.g = g
      p.b = b
      p.rot = snowRng() * Math.PI * 2
      p.vrot = (snowRng() - 0.5) * 1.4
    }

    // ---------------------------------------------------------------------
    // 6. First-person 3D equipment rig attached to camera (equipRig)
    // ---------------------------------------------------------------------
    const equipRig = new THREE.Group()
    camera.add(equipRig)

    const addPart = (
      parent: GroupLike,
      g: MeshGeo,
      m: InstanceType<ThreeNS['Material']>,
      px = 0,
      py = 0,
      pz = 0,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const mesh = new THREE.Mesh(g, m)
      mesh.position.set(px, py, pz)
      mesh.rotation.set(rx, ry, rz)
      parent.add(mesh)
      geos.push(g)
      mats.push(m)
      return mesh
    }

    // Sleek 12-seg ultralight carbon-fiber trekking poles with cork grips (clean corner framing)
    const polesGroup = new THREE.Group()
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f363f, roughness: 0.34, metalness: 0.80 })
    const gripMat = new THREE.MeshStandardMaterial({ color: 0xa87442, roughness: 0.82, metalness: 0.02 })
    const poleShaftL = new THREE.CylinderGeometry(0.0042, 0.0030, 0.58, 12)
    const poleShaftR = new THREE.CylinderGeometry(0.0042, 0.0030, 0.58, 12)
    const poleGripL = new THREE.CylinderGeometry(0.0076, 0.0068, 0.09, 12)
    const poleGripR = new THREE.CylinderGeometry(0.0076, 0.0068, 0.09, 12)
    const poleLeft = new THREE.Group()
    poleLeft.position.set(-0.155, -0.375, -0.62)
    poleLeft.rotation.set(0.36, 0.24, -0.18)
    const pMeshSL = new THREE.Mesh(poleShaftL, poleMat); pMeshSL.position.set(0, -0.22, -0.09); pMeshSL.rotation.x = 0.22
    const pMeshGL = new THREE.Mesh(poleGripL, gripMat); pMeshGL.position.set(0, 0.04, 0.01)
    poleLeft.add(pMeshSL, pMeshGL)
    const poleRight = new THREE.Group()
    poleRight.position.set(0.155, -0.375, -0.62)
    poleRight.rotation.set(0.36, -0.24, 0.18)
    const pMeshSR = new THREE.Mesh(poleShaftR, poleMat); pMeshSR.position.set(0, -0.22, -0.09); pMeshSR.rotation.x = 0.22
    const pMeshGR = new THREE.Mesh(poleGripR, gripMat); pMeshGR.position.set(0, 0.04, 0.01)
    poleRight.add(pMeshSR, pMeshGR)
    polesGroup.add(poleLeft, poleRight)
    equipRig.add(polesGroup)
    geos.push(poleShaftL, poleShaftR, poleGripL, poleGripR)
    mats.push(poleMat, gripMat)

    // GPS handheld tracker
    const gpsGroup = new THREE.Group()
    addPart(gpsGroup, new THREE.BoxGeometry(0.11, 0.19, 0.036), new THREE.MeshStandardMaterial({ color: 0xec5b16, roughness: 0.55 }))
    addPart(gpsGroup, new THREE.BoxGeometry(0.088, 0.10, 0.008), new THREE.MeshStandardMaterial({ color: 0x102833, emissive: 0x22d3ee, emissiveIntensity: 0.9, roughness: 0.2 }), 0, 0.02, 0.019)
    addPart(gpsGroup, new THREE.CylinderGeometry(0.01, 0.012, 0.08, 6), new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.6 }), -0.03, 0.13, 0)
    equipRig.add(gpsGroup)

    // Dual-wing crinkled reflective emergency thermal foil blanket
    const foilGroup = new THREE.Group()
    const foilMat = new THREE.MeshStandardMaterial({
      color: 0xe2eaf2,
      metalness: 0.94,
      roughness: 0.16,
      emissive: 0x526478,
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    })
    const makeCrinkledWing = (seed: number, pivotSign: -1 | 1) => {
      const g = new THREE.PlaneGeometry(0.56, 0.60, 5, 4)
      const posAttr = g.attributes.position as { array: Float32Array; count: number; needsUpdate: boolean }
      const rng = makeRng(seed)
      for (let i = 0; i < posAttr.count; i++) {
        posAttr.array[i * 3 + 2] = (rng() - 0.5) * 0.042
      }
      posAttr.needsUpdate = true
      g.translate(pivotSign * 0.28, 0, 0)
      g.computeVertexNormals()
      return g
    }
    const foilLeftWing = addPart(foilGroup, makeCrinkledWing(901, 1), foilMat, -0.58, -0.22, -0.44, -0.24, 0.72, 0)
    const foilRightWing = addPart(foilGroup, makeCrinkledWing(902, -1), foilMat, 0.58, -0.22, -0.44, -0.24, -0.72, 0)
    equipRig.add(foilGroup)

    // Twin dark-grey curved down jacket sleeve sweeps (down_on / down_off)
    const downSleevesGroup = new THREE.Group()
    const downOuterMat = new THREE.MeshStandardMaterial({ color: 0x313944, roughness: 0.76, metalness: 0.06 })
    const downSeamMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.85, metalness: 0.04 })
    const buildDownSleeve = (side: -1 | 1) => {
      const sg = new THREE.Group()
      addPart(sg, new THREE.CylinderGeometry(0.082, 0.112, 0.42, 10), downOuterMat, 0, 0, 0, 0.26, 0, side * 0.42)
      addPart(sg, new THREE.CylinderGeometry(0.085, 0.088, 0.022, 10), downSeamMat, -side * 0.032, 0.075, 0.02, 0.26, 0, side * 0.42)
      addPart(sg, new THREE.CylinderGeometry(0.097, 0.100, 0.022, 10), downSeamMat, side * 0.015, -0.045, -0.01, 0.26, 0, side * 0.42)
      addPart(sg, new THREE.CylinderGeometry(0.070, 0.076, 0.055, 10), downSeamMat, -side * 0.078, 0.185, 0.048, 0.26, 0, side * 0.42)
      return sg
    }
    const downSleeveL = buildDownSleeve(-1)
    const downSleeveR = buildDownSleeve(1)
    downSleevesGroup.add(downSleeveL, downSleeveR)
    equipRig.add(downSleevesGroup)

    // Alpine titanium canister stove + ignition spark flash + pulsing blue flame + steam anchor
    const stoveGroup = new THREE.Group()
    addPart(stoveGroup, new THREE.CylinderGeometry(0.068, 0.068, 0.095, 10), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.4 }), 0, -0.11, 0)
    addPart(stoveGroup, new THREE.CylinderGeometry(0.045, 0.025, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0xb2bcc6, metalness: 0.85, roughness: 0.3 }), 0, -0.04, 0)
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95 })
    const sparkMesh = addPart(stoveGroup, new THREE.OctahedronGeometry(0.034, 0), sparkMat, 0.015, 0.015, 0.02)
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.90 })
    const flameMesh = addPart(stoveGroup, new THREE.ConeGeometry(0.040, 0.095, 8), flameMat, 0, 0.028, 0)
    addPart(stoveGroup, new THREE.CylinderGeometry(0.072, 0.066, 0.075, 10), new THREE.MeshStandardMaterial({ color: 0x5c646d, metalness: 0.78, roughness: 0.35 }), 0, 0.085, 0)
    const stovePotTopAnchor = new THREE.Object3D()
    stovePotTopAnchor.position.set(0, 0.132, 0)
    stoveGroup.add(stovePotTopAnchor)
    equipRig.add(stoveGroup)

    // Tent pitch unfurl rig (curved orange fly + twin crossed black poles)
    const tentRigGroup = new THREE.Group()
    const flyGeo = new THREE.PlaneGeometry(0.96, 0.48, 6, 2)
    const flyPos = flyGeo.attributes.position as { array: Float32Array; count: number; needsUpdate: boolean }
    for (let i = 0; i < flyPos.count; i++) {
      const fx = flyPos.array[i * 3]
      flyPos.array[i * 3 + 2] -= fx * fx * 0.32
    }
    flyPos.needsUpdate = true
    flyGeo.computeVertexNormals()
    const tentFlyMesh = addPart(tentRigGroup, flyGeo, new THREE.MeshStandardMaterial({ color: 0xf06e14, roughness: 0.48, side: THREE.DoubleSide }), 0, -0.18, -0.52, -0.38, 0, 0)
    const poleBlackMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, metalness: 0.85, roughness: 0.32 })
    const tentPoleA = addPart(tentRigGroup, new THREE.CylinderGeometry(0.011, 0.011, 0.96, 6), poleBlackMat, 0, -0.12, -0.49, 0, 0, 1.25)
    const tentPoleB = addPart(tentRigGroup, new THREE.CylinderGeometry(0.011, 0.011, 0.96, 6), poleBlackMat, 0, -0.12, -0.49, 0, 0, -1.25)
    equipRig.add(tentRigGroup)

    // Stainless thermos flask with twistable cap & mouth steam anchor
    const thermosGroup = new THREE.Group()
    addPart(thermosGroup, new THREE.CylinderGeometry(0.048, 0.046, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0xbcc5cf, metalness: 0.86, roughness: 0.26 }))
    addPart(thermosGroup, new THREE.CylinderGeometry(0.036, 0.042, 0.034, 10), new THREE.MeshStandardMaterial({ color: 0x3f4750, metalness: 0.72, roughness: 0.34 }), 0, 0.132, 0)
    const thermosCapGroup = new THREE.Group()
    thermosCapGroup.position.set(0, 0.135, 0)
    addPart(thermosCapGroup, new THREE.CylinderGeometry(0.050, 0.050, 0.055, 10), new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.65 }))
    addPart(thermosCapGroup, new THREE.BoxGeometry(0.016, 0.058, 0.058), new THREE.MeshStandardMaterial({ color: 0x363e47, roughness: 0.58 }))
    thermosGroup.add(thermosCapGroup)
    const thermosMouthAnchor = new THREE.Object3D()
    thermosMouthAnchor.position.set(0, 0.155, 0)
    thermosGroup.add(thermosMouthAnchor)
    equipRig.add(thermosGroup)

    // High-energy freeze-dried ration pack with peelable top strip
    const rationGroup = new THREE.Group()
    addPart(rationGroup, new THREE.BoxGeometry(0.14, 0.19, 0.04), new THREE.MeshStandardMaterial({ color: 0x927c44, roughness: 0.62 }))
    const rationTopStrip = new THREE.Group()
    rationTopStrip.position.set(0, 0.068, -0.02)
    addPart(rationTopStrip, new THREE.BoxGeometry(0.144, 0.052, 0.044), new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.52 }), 0, 0.015, 0.02)
    rationGroup.add(rationTopStrip)
    equipRig.add(rationGroup)

    // Portable water filter cylinder with dip tube & droplet anchor
    const filterGroup = new THREE.Group()
    addPart(filterGroup, new THREE.CylinderGeometry(0.026, 0.026, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }))
    addPart(filterGroup, new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5 }), 0, 0.12, 0)
    addPart(filterGroup, new THREE.CylinderGeometry(0.006, 0.006, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35 }), 0, -0.14, 0)
    const filterTipAnchor = new THREE.Object3D()
    filterTipAnchor.position.set(0, -0.195, 0)
    filterGroup.add(filterTipAnchor)
    equipRig.add(filterGroup)

    // Ten-point crampon claw snap cue rig (shown low during deep look-down)
    const cramponsGroup = new THREE.Group()
    const crSteelMat = new THREE.MeshStandardMaterial({ color: 0x8a95a3, metalness: 0.88, roughness: 0.28 })
    const crStrapMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.65 })
    const buildCramponFoot = (side: -1 | 1) => {
      const fg = new THREE.Group()
      fg.position.set(side * 0.11, -0.34, -0.44)
      addPart(fg, new THREE.BoxGeometry(0.092, 0.018, 0.20), crSteelMat, 0, 0, 0)
      addPart(fg, new THREE.BoxGeometry(0.098, 0.014, 0.04), crStrapMat, 0, 0.014, 0.02)
      for (const tx of [-0.032, 0.032]) {
        addPart(fg, new THREE.ConeGeometry(0.012, 0.048, 4), crSteelMat, tx, -0.005, -0.115, -Math.PI * 0.45, 0, 0)
        addPart(fg, new THREE.ConeGeometry(0.011, 0.042, 4), crSteelMat, tx, -0.026, -0.045, Math.PI, 0, 0)
      }
      return fg
    }
    const cramponL = buildCramponFoot(-1)
    const cramponR = buildCramponFoot(1)
    const cramponSnapAnchor = new THREE.Object3D()
    cramponSnapAnchor.position.set(0, -0.28, -0.44)
    cramponsGroup.add(cramponL, cramponR, cramponSnapAnchor)
    equipRig.add(cramponsGroup)

    const hideTempProps = () => {
      gpsGroup.visible = false
      foilGroup.visible = false
      downSleevesGroup.visible = false
      stoveGroup.visible = false
      tentRigGroup.visible = false
      thermosGroup.visible = false
      rationGroup.visible = false
      filterGroup.visible = false
      cramponsGroup.visible = false
    }
    hideTempProps()

    // Dynamic player-pitched temporary storm tent slot (populated once GLB loads)
    let playerTentGroup: GroupLike | null = null
    let lastTentKey = ''
    let tentWasVisible = false
    let tentPopupStartMs = -1
    let lastTentAnimStartMs = -1
    let tentRingBurstDone = false
    let lastActiveAnimKey = ''
    let stoveSparkBurstDone = false
    let cramponSnapBurstDone = false
    let lastSteamSpawnSec = -10
    let lastDropSpawnSec = -10

    const tmpWorldPos = new THREE.Vector3()
    const tmpCamEuler = new THREE.Euler(0, 0, 0, 'YXZ')
    const tmpQBillboard = new THREE.Quaternion()
    const tmpQSpin = new THREE.Quaternion()
    const tmpQYaw = new THREE.Quaternion()
    const tmpQSlant = new THREE.Quaternion()
    const upAxis = new THREE.Vector3(0, 1, 0)
    const zAxis = new THREE.Vector3(0, 0, 1)

    // ---------------------------------------------------------------------
    // 7. Async CORS-safe asset loading (data: URI textures + Uncompressed GLBs)
    // Fetch raw image bytes via api.request -> base64 data: URI -> canvas.createImage().onload
    // so WebGL2 texSubImage2D never hits cross-origin SecurityError or premature TMA upload.
    // ---------------------------------------------------------------------
    const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const arrayBufferToBase64 = (buf: ArrayBuffer): string => {
      const bytes = new Uint8Array(buf)
      const len = bytes.length
      let out = ''
      for (let i = 0; i < len; i += 3) {
        const a = bytes[i]
        const b = i + 1 < len ? bytes[i + 1] : 0
        const c = i + 2 < len ? bytes[i + 2] : 0
        const trip = (a << 16) | (b << 8) | c
        out += B64_CHARS[(trip >> 18) & 63]
        out += B64_CHARS[(trip >> 12) & 63]
        out += i + 1 < len ? B64_CHARS[(trip >> 6) & 63] : '='
        out += i + 2 < len ? B64_CHARS[trip & 63] : '='
      }
      return out
    }
    const sniffImageMime = (buf: ArrayBuffer): string => {
      const bytes = new Uint8Array(buf)
      if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png'
      if (
        bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45
      ) {
        return 'image/webp'
      }
      return 'image/jpeg'
    }
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4)
    const applyTexConfig = (
      t: InstanceType<ThreeNS['Texture']>,
      isColor: boolean,
      repeatWrap: boolean,
      widthPx?: number,
      heightPx?: number,
    ) => {
      if (repeatWrap) {
        t.wrapS = THREE.RepeatWrapping
        t.wrapT = THREE.RepeatWrapping
      } else {
        t.wrapS = THREE.RepeatWrapping
        t.wrapT = THREE.ClampToEdgeWrapping
      }
      const pot = widthPx !== undefined && heightPx !== undefined && isPow2(widthPx) && isPow2(heightPx)
      if (pot) {
        t.generateMipmaps = true
        t.minFilter = THREE.LinearMipmapLinearFilter
        t.magFilter = THREE.LinearFilter
        t.anisotropy = maxAniso
      } else {
        t.generateMipmaps = false
        t.minFilter = THREE.LinearFilter
        t.magFilter = THREE.LinearFilter
      }
      t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.needsUpdate = true
    }

    // Bidirectional texture <-> GLB material binding pools (eliminates async load races!)
    type MatSlot = {
      name?: string
      color?: { setHex: (v: number) => void }
      emissive?: { setHex: (v: number) => void }
      emissiveIntensity?: number
      map?: unknown
      normalMap?: unknown
      normalScale?: { set: (x: number, y: number) => void }
      alphaTest?: number
      transparent?: boolean
      side?: number
      roughness?: number
      metalness?: number
      needsUpdate?: boolean
    }
    const loadedTex: Record<string, InstanceType<ThreeNS['Texture']> | undefined> = {}
    const matPools: Record<string, MatSlot[]> = {
      granite: [],
      gneiss: [],
      bark: [],
      weatheredWood: [],
      banSign: [],
      larchGold: [],
      larchFrost: [],
    }
    const applyTexturesToMaterial = (mat: MatSlot) => {
      const mname = mat.name ?? ''
      if (mname.includes('Granite') || mname.includes('CairnStone')) {
        matPools.granite.push(mat)
        if (loadedTex.graniteDiff) mat.map = loadedTex.graniteDiff
        if (loadedTex.graniteNorm) {
          mat.normalMap = loadedTex.graniteNorm
          mat.normalScale?.set(0.85, 0.85)
        }
        mat.color?.setHex(0xffffff)
        mat.needsUpdate = true
      } else if (mname.includes('Gneiss')) {
        matPools.gneiss.push(mat)
        if (loadedTex.cliffDiff) mat.map = loadedTex.cliffDiff
        if (loadedTex.cliffNorm) {
          mat.normalMap = loadedTex.cliffNorm
          mat.normalScale?.set(0.95, 0.95)
        }
        mat.color?.setHex(0xffffff)
        mat.needsUpdate = true
      } else if (mname.includes('WeatheredWood')) {
        matPools.weatheredWood.push(mat)
        if (loadedTex.weatheredWoodDiff) mat.map = loadedTex.weatheredWoodDiff
        if (loadedTex.weatheredWoodNorm) {
          mat.normalMap = loadedTex.weatheredWoodNorm
          mat.normalScale?.set(0.85, 0.85)
        }
        mat.roughness = 0.90
        mat.color?.setHex(0xffffff)
        mat.needsUpdate = true
      } else if (mname.includes('BanSignPlate')) {
        matPools.banSign.push(mat)
        if (loadedTex.signBan) mat.map = loadedTex.signBan
        mat.roughness = 0.52
        mat.metalness = 0.08
        mat.color?.setHex(0xffffff)
        mat.needsUpdate = true
      } else if (mname.includes('LarchBark')) {
        matPools.bark.push(mat)
        if (loadedTex.bark) mat.map = loadedTex.bark
        mat.roughness = 0.92
        mat.color?.setHex(0xffffff)
        mat.needsUpdate = true
      } else if (mname.includes('LarchGoldFoliage')) {
        matPools.larchGold.push(mat)
        if (loadedTex.larchBranch) mat.map = loadedTex.larchBranch
        mat.alphaTest = 0.45
        mat.transparent = false
        mat.side = THREE.DoubleSide
        mat.roughness = 0.90
        mat.metalness = 0.0
        mat.color?.setHex(0xf0e0be)
        mat.emissive?.setHex(0x5a3e16)
        mat.emissiveIntensity = 0.36
        mat.needsUpdate = true
      } else if (mname.includes('LarchFrostFoliage')) {
        matPools.larchFrost.push(mat)
        if (loadedTex.larchFrost) mat.map = loadedTex.larchFrost
        mat.alphaTest = 0.45
        mat.transparent = false
        mat.side = THREE.DoubleSide
        mat.roughness = 0.90
        mat.metalness = 0.0
        mat.color?.setHex(0xd2e0ec)
        mat.emissive?.setHex(0x2a3c4d)
        mat.emissiveIntensity = 0.30
        mat.needsUpdate = true
      }
    }
    const flushPool = (poolKey: keyof typeof matPools, fn: (m: MatSlot) => void) => {
      for (const m of matPools[poolKey]) {
        fn(m)
        m.needsUpdate = true
      }
    }

    type RequestLike = (opts: {
      url: string
      responseType: 'arraybuffer'
      success: (res: { statusCode?: number; data?: ArrayBuffer }) => void
      fail: (err: unknown) => void
    }) => void
    type ImageLike = {
      crossOrigin?: string
      width: number
      height: number
      onload: (() => void) | null
      onerror: ((err: unknown) => void) | null
      src: string
    }
    const runtimeReq = (api as unknown as { request?: RequestLike }).request
    const createCanvasImg = (canvas as unknown as { createImage?: () => ImageLike }).createImage
    const texLoader = new THREE.TextureLoader()
    texLoader.setCrossOrigin('anonymous')

    const loadTex = (
      url: string | undefined,
      isColor: boolean,
      repeatWrap: boolean,
      onReady: (t: InstanceType<ThreeNS['Texture']>) => void,
    ) => {
      if (!url) return
      const commitFromDataUri = (dataUri: string) => {
        if (disposed || typeof createCanvasImg !== 'function') return
        const img = createCanvasImg.call(canvas)
        img.onload = () => {
          if (disposed || !(img.width > 0 && img.height > 0)) return
          const t = new THREE.Texture(img as unknown as HTMLImageElement)
          applyTexConfig(t, isColor, repeatWrap, img.width, img.height)
          texs.push(t)
          onReady(t)
        }
        img.onerror = (err) => console.warn('[aotai-three] tex decode failed:', url, err)
        img.src = dataUri
      }

      if (typeof runtimeReq === 'function' && typeof createCanvasImg === 'function') {
        runtimeReq.call(api, {
          url,
          responseType: 'arraybuffer',
          success: (res) => {
            if (disposed) return
            if (res.statusCode && res.statusCode >= 400) {
              console.warn('[aotai-three] tex HTTP error:', res.statusCode, url)
              return
            }
            if (!(res.data instanceof ArrayBuffer) || res.data.byteLength < 16) {
              console.warn('[aotai-three] tex empty buffer:', url)
              return
            }
            const mime = sniffImageMime(res.data)
            const dataUri = `data:${mime};base64,${arrayBufferToBase64(res.data)}`
            commitFromDataUri(dataUri)
          },
          fail: (err) => console.warn('[aotai-three] tex request failed:', url, err),
        })
        return
      }

      texLoader.load(
        url,
        (t) => {
          if (disposed) {
            t.dispose()
            return
          }
          const im = t.image as { width?: number; height?: number } | undefined
          applyTexConfig(t, isColor, repeatWrap, im?.width, im?.height)
          texs.push(t)
          onReady(t)
        },
        undefined,
        (err) => console.warn('[aotai-three] tex load failed:', url, err),
      )
    }

    // 1 Draw Call grounded contact-shadow decals (pure-memory radial DataTexture)
    const contactShadowTex = makeContactShadowTexture(THREE)
    const contactShadowGeo = new THREE.PlaneGeometry(1, 1)
    contactShadowGeo.rotateX(-Math.PI / 2)
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
    })
    const contactShadowInst = new THREE.InstancedMesh(contactShadowGeo, contactShadowMat, MAX_CONTACT_SHADOWS)
    contactShadowInst.count = 0
    contactShadowInst.frustumCulled = false
    contactShadowInst.renderOrder = 1
    scene.add(contactShadowInst)
    texs.push(contactShadowTex)
    geos.push(contactShadowGeo)
    mats.push(contactShadowMat)
    insts.push(contactShadowInst)

    let contactShadowCount = 0
    const shadowDummy = new THREE.Object3D()
    const shadowUp = new THREE.Vector3(0, 1, 0)
    const shadowNorm = new THREE.Vector3()
    const shadowAlign = new THREE.Quaternion()
    const shadowYawQ = new THREE.Quaternion()
    const addContactShadow = (x: number, z: number, diamX: number, diamZ = diamX, yaw = 0) => {
      if (contactShadowCount >= MAX_CONTACT_SHADOWS) return
      const y = sampleTerrainHeight(x, z) + 0.045
      const n = sampleTerrainNormal(x, z)
      shadowNorm.set(n.x, n.y, n.z).normalize()
      shadowAlign.setFromUnitVectors(shadowUp, shadowNorm)
      shadowYawQ.setFromAxisAngle(shadowUp, yaw)
      shadowDummy.position.set(x, y, z)
      shadowDummy.quaternion.copy(shadowAlign).multiply(shadowYawQ)
      shadowDummy.scale.set(diamX, 1, diamZ)
      shadowDummy.updateMatrix()
      contactShadowInst.setMatrixAt(contactShadowCount++, shadowDummy.matrix)
    }
    const flushContactShadows = () => {
      contactShadowInst.count = contactShadowCount
      contactShadowInst.instanceMatrix.needsUpdate = true
    }

    const cloudRingUrls = [
      AOTAI_ASSETS.cloudRing0,
      AOTAI_ASSETS.cloudRing1,
      AOTAI_ASSETS.cloudRing2,
      AOTAI_ASSETS.cloudRing3,
    ]
    cloudRingUrls.forEach((url, idx) => {
      loadTex(url, true, false, (t) => {
        t.wrapS = THREE.ClampToEdgeWrapping
        t.wrapT = THREE.ClampToEdgeWrapping
        t.needsUpdate = true
        cloudUniformsList[idx].uCloudMap.value = t
      })
    })
    loadTex(AOTAI_ASSETS.texMudForestDiff, true, true, (t) => { terrainUniforms.uMudDiff.value = t })
    loadTex(AOTAI_ASSETS.texMudForestNorm, false, true, (t) => { terrainUniforms.uDetailNorm.value = t })
    loadTex(AOTAI_ASSETS.texMeadowDiff, true, true, (t) => { terrainUniforms.uMeadowDiff.value = t })
    loadTex(AOTAI_ASSETS.texGraniteDiff, true, true, (t) => {
      terrainUniforms.uGraniteDiff.value = t
      loadedTex.graniteDiff = t
      flushPool('granite', (m) => { m.map = t })
    })
    loadTex(AOTAI_ASSETS.texGraniteNorm, false, true, (t) => {
      loadedTex.graniteNorm = t
      flushPool('granite', (m) => { m.normalMap = t; m.normalScale?.set(0.85, 0.85) })
    })
    loadTex(AOTAI_ASSETS.texCliffDiff, true, true, (t) => {
      terrainUniforms.uCliffDiff.value = t
      loadedTex.cliffDiff = t
      flushPool('gneiss', (m) => { m.map = t })
    })
    loadTex(AOTAI_ASSETS.texCliffNorm, false, true, (t) => {
      loadedTex.cliffNorm = t
      flushPool('gneiss', (m) => { m.normalMap = t; m.normalScale?.set(0.95, 0.95) })
    })
    loadTex(AOTAI_ASSETS.texWeatheredWoodDiff, true, true, (t) => {
      loadedTex.weatheredWoodDiff = t
      flushPool('weatheredWood', (m) => { m.map = t })
    })
    loadTex(AOTAI_ASSETS.texWeatheredWoodNorm, false, true, (t) => {
      loadedTex.weatheredWoodNorm = t
      flushPool('weatheredWood', (m) => { m.normalMap = t; m.normalScale?.set(0.85, 0.85) })
    })
    loadTex(AOTAI_ASSETS.texSignBan, true, false, (t) => {
      t.wrapS = THREE.ClampToEdgeWrapping
      t.wrapT = THREE.ClampToEdgeWrapping
      t.flipY = false
      t.needsUpdate = true
      loadedTex.signBan = t
      flushPool('banSign', (m) => { m.map = t })
    })
    loadTex(AOTAI_ASSETS.texSnowDiff, true, true, (t) => { terrainUniforms.uSnowDiff.value = t })
    loadTex(AOTAI_ASSETS.texBark, true, true, (t) => {
      loadedTex.bark = t
      flushPool('bark', (m) => { m.map = t })
    })
    loadTex(AOTAI_ASSETS.texLarchBranch, true, false, (t) => {
      t.wrapS = THREE.ClampToEdgeWrapping
      t.wrapT = THREE.ClampToEdgeWrapping
      loadedTex.larchBranch = t
      flushPool('larchGold', (m) => { m.map = t; m.alphaTest = 0.45 })
    })
    loadTex(AOTAI_ASSETS.texLarchFrost, true, false, (t) => {
      t.wrapS = THREE.ClampToEdgeWrapping
      t.wrapT = THREE.ClampToEdgeWrapping
      loadedTex.larchFrost = t
      flushPool('larchFrost', (m) => { m.map = t; m.alphaTest = 0.45 })
    })
    const peakUrls = [
      AOTAI_ASSETS.peakRing0,
      AOTAI_ASSETS.peakRing1,
      AOTAI_ASSETS.peakRing2,
      AOTAI_ASSETS.peakRing3,
    ]
    peakUrls.forEach((url, idx) => {
      loadTex(url, true, false, (t) => {
        t.wrapS = THREE.ClampToEdgeWrapping
        t.wrapT = THREE.ClampToEdgeWrapping
        t.needsUpdate = true
        peakUniformsList[idx].uPeakMap.value = t
      })
    })

    const gltfLoader = new THREE.GLTFLoader()
    const dummy = new THREE.Object3D()

    const scatterInstanced = (
      prims: PrimitiveProto[],
      placements: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; rx?: number; rz?: number }>,
    ) => {
      if (placements.length === 0 || prims.length === 0) return
      for (const p of prims) {
        applyTexturesToMaterial(p.material as unknown as MatSlot)
        const inst = new THREE.InstancedMesh(p.geometry, p.material, placements.length)
        for (let i = 0; i < placements.length; i++) {
          const pl = placements[i]
          dummy.position.set(pl.x, pl.y, pl.z)
          dummy.rotation.set(pl.rx ?? 0, pl.ry, pl.rz ?? 0)
          dummy.scale.set(pl.sx, pl.sy, pl.sz)
          dummy.updateMatrix()
          inst.setMatrixAt(i, dummy.matrix)
        }
        inst.instanceMatrix.needsUpdate = true
        inst.frustumCulled = false
        scene.add(inst)
        insts.push(inst)
        geos.push(p.geometry)
        mats.push(p.material)
      }
    }

    const loadGlbPack = async (url: string | undefined, onLoaded: (sceneRoot: InstanceType<ThreeNS['Group']>) => void) => {
      if (!url) return
      try {
        const gltf = await gltfLoader.loadAsync(url)
        if (!disposed) {
          onLoaded(gltf.scene)
        }
        // Always release uncloned source GLTF buffers (cloned prototypes remain tracked in geos/mats)
        disposeObjectTree(gltf.scene)
      } catch (err) {
        console.warn('[aotai-three] GLB load failed:', url, err)
      }
    }

    // 7a. Rocks (~660 instanced boulders & scree across 九重石海 / 万仙阵 / ridge flanks)
    void loadGlbPack(AOTAI_ASSETS.glbRocks, (root) => {
      const rockA = collectNamedPrimitives(root, 'Rock_Granite_A')
      const rockB = collectNamedPrimitives(root, 'Rock_Granite_B')
      const gneiss = collectNamedPrimitives(root, 'Rock_Gneiss_Slab')
      const scree = collectNamedPrimitives(root, 'Rock_Scree_Cluster')

      const rng = makeRng(4411)
      const listA: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; rx?: number; rz?: number }> = []
      const listB: typeof listA = []
      const listG: typeof listA = []
      const listS: typeof listA = []

      const tryRock = (target: typeof listA, zMin: number, zMax: number, xSpreadMin: number, xSpreadMax: number, scaleMin: number, scaleMax: number, sink: number) => {
        for (let tries = 0; tries < 5; tries++) {
          const z = lerpNum(zMin, zMax, rng())
          const cx = sampleRidgeCenterX(z)
          const side = rng() < 0.5 ? -1 : 1
          const x = cx + side * lerpNum(xSpreadMin, xSpreadMax, rng())
          const pd = samplePathDist(x, z)
          if (pd < 2.2 || isNearExcludedArea(x, z)) continue
          const y = sampleTerrainHeight(x, z)
          const s = lerpNum(scaleMin, scaleMax, rng())
          const footR = s * 0.85
          const minFootY = Math.min(
            y,
            sampleTerrainHeight(x - footR, z),
            sampleTerrainHeight(x + footR, z),
            sampleTerrainHeight(x, z - footR),
            sampleTerrainHeight(x, z + footR),
          )
          target.push({
            x,
            y: Math.min(y - s * sink, minFootY - s * 0.14),
            z,
            sx: s * lerpNum(0.85, 1.25, rng()),
            sy: s * lerpNum(0.75, 1.2, rng()),
            sz: s * lerpNum(0.85, 1.25, rng()),
            ry: rng() * Math.PI * 2,
            rx: (rng() - 0.5) * 0.22,
            rz: (rng() - 0.5) * 0.22,
          })
          return
        }
      }

      // General corridor flanks & cliffs across full 1800m..3771.2m range
      for (let i = 0; i < 110; i++) tryRock(listA, -565, 16, 3.2, 52, 0.7, 2.1, 0.28)
      for (let i = 0; i < 105; i++) tryRock(listB, -565, 16, 3.0, 48, 0.65, 1.9, 0.22)
      for (let i = 0; i < 115; i++) tryRock(listG, -565, -45 + CH1_OFFSET_Z, 3.8, 56, 0.8, 2.5, 0.34)
      for (let i = 0; i < 105; i++) tryRock(listS, -565, 14, 2.4, 38, 0.65, 1.5, 0.16)

      // Dense iconic Nine-Tier Stone Sea (九重石海) & 万仙阵 boulders!
      for (let i = 0; i < 75; i++) tryRock(listA, -398 + CH1_OFFSET_Z, -276 + CH1_OFFSET_Z, 2.4, 42, 0.75, 2.35, 0.26)
      for (let i = 0; i < 75; i++) tryRock(listB, -398 + CH1_OFFSET_Z, -276 + CH1_OFFSET_Z, 2.4, 38, 0.75, 2.1, 0.22)
      for (let i = 0; i < 45; i++) tryRock(listG, -398 + CH1_OFFSET_Z, -276 + CH1_OFFSET_Z, 4.0, 44, 0.9, 2.6, 0.32)
      for (let i = 0; i < 85; i++) tryRock(listS, -398 + CH1_OFFSET_Z, -276 + CH1_OFFSET_Z, 2.2, 34, 0.7, 1.65, 0.14)

      // Hero foreground rocks & scree right beside Bonsai Garden overlook (shifted by CH1_OFFSET_Z)
      const z0 = -7 + CH1_OFFSET_Z
      const sx0 = sampleRidgeCenterX(z0)
      listA.push({ x: sx0 - 3.6, y: sampleTerrainHeight(sx0 - 3.6, z0) - 0.28, z: z0, sx: 1.05, sy: 0.92, sz: 1.0, ry: 0.9 })
      const z1 = -13 + CH1_OFFSET_Z
      const sx1 = sampleRidgeCenterX(z1)
      listB.push({ x: sx1 + 3.8, y: sampleTerrainHeight(sx1 + 3.8, z1) - 0.20, z: z1, sx: 1.18, sy: 1.0, sz: 1.08, ry: 2.1 })
      const z2 = -10 + CH1_OFFSET_Z
      const sx2 = sampleRidgeCenterX(z2)
      listS.push({ x: sx2 + 2.5, y: sampleTerrainHeight(sx2 + 2.5, z2) - 0.14, z: z2, sx: 1.1, sy: 1.0, sz: 1.1, ry: 0.4 })

      // Block marker boulder pile at the misty dead-end branch
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.3
        const bx = DEAD_END_MIST_POS.x + Math.cos(ang) * 2.1
        const bz = DEAD_END_MIST_POS.z + Math.sin(ang) * 2.1
        listA.push({ x: bx, y: sampleTerrainHeight(bx, bz) - 0.35, z: bz, sx: 1.4, sy: 1.35, sz: 1.3, ry: ang })
      }

      scatterInstanced(rockA, listA)
      scatterInstanced(rockB, listB)
      scatterInstanced(gneiss, listG)
      scatterInstanced(scree, listS)
      for (const list of [listA, listB, listG]) {
        for (const pl of list) {
          if (pl.sx > 0.9 || pl.sz > 0.9) {
            addContactShadow(pl.x, pl.z, pl.sx * 2.2, pl.sz * 2.2, pl.ry)
          }
        }
      }
      flushContactShadows()
    })

    // 7b. Foliage & Cairns (stylized Taibai larches & trail cairns, alpha-cutout shrubs omitted)
    void loadGlbPack(AOTAI_ASSETS.glbFoliage, (root) => {
      const larchGold = collectNamedPrimitives(root, 'Larch_Golden_A')
      const larchFrost = collectNamedPrimitives(root, 'Larch_Frost_B')
      const cairn = collectNamedPrimitives(root, 'Cairn_Marker')

      const rng = makeRng(7731)
      const goldList: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }> = []
      const frostList: typeof goldList = []

      const tryTree = (target: typeof goldList, zMin: number, zMax: number, minX: number, maxX: number, sMin: number, sMax: number) => {
        for (let tries = 0; tries < 6; tries++) {
          const z = lerpNum(zMin, zMax, rng())
          const cx = sampleRidgeCenterX(z)
          const side = rng() < 0.5 ? -1 : 1
          const x = cx + side * lerpNum(minX, maxX, rng())
          // Keep starting Bonsai Garden overlook open with golden framing larches left & right
          if (z > -15 && Math.hypot(x, z) < 10.5) continue
          if (samplePathDist(x, z) < (z > -22 ? 6.2 : 4.2) || isNearExcludedArea(x, z, 1.5)) continue
          const n = sampleTerrainNormal(x, z)
          if (n.y < 0.70) continue
          const s = lerpNum(sMin, sMax, rng())
          target.push({ x, y: sampleTerrainHeight(x, z) - 0.18, z, sx: s, sy: s * lerpNum(0.88, 1.18, rng()), sz: s, ry: rng() * Math.PI * 2 })
          return
        }
      }

      // Chapter 1 dense forest trail (塘口 -> 火烧坡 -> 2900营地, clear >=3.4m walkway)
      for (let i = 0; i < 90; i++) {
        const z = lerpNum(-126, 16, rng())
        const cx = sampleRidgeCenterX(z)
        const side = rng() < 0.5 ? -1 : 1
        const x = cx + side * lerpNum(3.6, 36, rng())
        if (z > -8 && Math.hypot(x - cx, z) < 5.5) continue
        if (samplePathDist(x, z) < 3.4 || isNearExcludedArea(x, z, 0.6)) continue
        const n = sampleTerrainNormal(x, z)
        if (n.y < 0.68) continue
        const s = lerpNum(0.88, 1.48, rng())
        goldList.push({ x, y: sampleTerrainHeight(x, z) - 0.18, z, sx: s, sy: s * lerpNum(0.95, 1.24, rng()), sz: s, ry: rng() * Math.PI * 2 })
      }
      // Dramatic timberline overlook opening past z = -128 -> Bonsai Garden golden Taibai larches
      for (let i = 0; i < 66; i++) tryTree(goldList, -62 + CH1_OFFSET_Z, -128, 7.5, 46, 0.85, 1.38)
      // Shuowozi sheltered forest basin
      for (let i = 0; i < 28; i++) tryTree(goldList, -272 + CH1_OFFSET_Z, -228 + CH1_OFFSET_Z, 4.8, 38, 0.82, 1.28)
      // Timberline transition frosted krummholz larches
      for (let i = 0; i < 32; i++) tryTree(frostList, -80 + CH1_OFFSET_Z, -44 + CH1_OFFSET_Z, 4.8, 42, 0.72, 1.14)
      for (let i = 0; i < 22; i++) tryTree(frostList, -278 + CH1_OFFSET_Z, -224 + CH1_OFFSET_Z, 6.0, 44, 0.70, 1.08)

      // Exact trail cairn markers along Ao-Tai spine & Baiyun exit
      const cairnList = AOTAI_CAIRNS.map((c, idx) => ({
        x: c.x,
        y: c.y - 0.05,
        z: c.z,
        sx: c.isWarning ? 1.18 : 1.0,
        sy: c.isWarning ? 1.24 : 1.0,
        sz: c.isWarning ? 1.18 : 1.0,
        ry: idx * 1.7 + (c.side > 0 ? 0.3 : 2.6),
      }))

      scatterInstanced(larchGold, goldList)
      scatterInstanced(larchFrost, frostList)
      scatterInstanced(cairn, cairnList)
      for (const pl of goldList) addContactShadow(pl.x, pl.z, pl.sx * 3.4, pl.sz * 3.4, pl.ry)
      for (const pl of frostList) addContactShadow(pl.x, pl.z, pl.sx * 3.4, pl.sz * 3.4, pl.ry)
      for (const pl of cairnList) addContactShadow(pl.x, pl.z, pl.sx * 1.25, pl.sz * 1.25, pl.ry)
      flushContactShadows()
    })

    // 7c. Hero Landmarks (Chapters 1–6) & Permanent/Dynamic Expedition Storm Tents
    void loadGlbPack(AOTAI_ASSETS.glbLandmarks, (root) => {
      const navPrims = collectNamedPrimitives(root, 'Landmark_NavTower')
      const yaowangPrims = collectNamedPrimitives(root, 'Landmark_YaowangRuins')
      const baxianPrims = collectNamedPrimitives(root, 'Landmark_BaxianTemple')
      const tentPrims = collectNamedPrimitives(root, 'Prop_StormTent')
      const banSignPrims = collectNamedPrimitives(root, 'Landmark_BanSign_2560')
      const tangkouGatePrims = collectNamedPrimitives(root, 'Landmark_TangkouGate')
      const streamBridgePrims = collectNamedPrimitives(root, 'Prop_StreamBridge_Log')
      const camp2900Prims = collectNamedPrimitives(root, 'Landmark_Camp2900_Sign')
      const windFlagPrims = collectNamedPrimitives(root, 'Prop_WindFlag_Post')
      const maijieGatePrims = collectNamedPrimitives(root, 'Landmark_Maijie_CairnGate')
      const baiyunSignPrims = collectNamedPrimitives(root, 'Landmark_Baiyun_Signpost')
      const fireRingPrims = collectNamedPrimitives(root, 'Prop_Camp_FireRing')
      const baiyunStationPrims = collectNamedPrimitives(root, 'Landmark_Baiyun_StationMark')
      const feijiliangPrims = collectNamedPrimitives(root, 'Landmark_Feijiliang_Cairn')
      const shelterRingPrims = collectNamedPrimitives(root, 'Landmark_StoneSea_ShelterRing')
      const iceSlabPrims = collectNamedPrimitives(root, 'Prop_IceSlab_Hazard')
      const wanxianMonolithPrims = collectNamedPrimitives(root, 'Landmark_Wanxian_Monolith')
      const dayehaiHutPrims = collectNamedPrimitives(root, 'Landmark_Dayehai_StoneHut')
      const dayehaiBoardPrims = collectNamedPrimitives(root, 'Prop_Dayehai_SurveyBoard')
      const baxianStelePrims = collectNamedPrimitives(root, 'Landmark_Baxian_TrigStele')
      const prayerCairnPrims = collectNamedPrimitives(root, 'Prop_Summit_PrayerCairn')

      for (const list of [navPrims, yaowangPrims, baxianPrims, tentPrims, banSignPrims, tangkouGatePrims, streamBridgePrims, camp2900Prims, windFlagPrims, maijieGatePrims, baiyunSignPrims, fireRingPrims, baiyunStationPrims, feijiliangPrims, shelterRingPrims, wanxianMonolithPrims, dayehaiHutPrims, dayehaiBoardPrims, baxianStelePrims, prayerCairnPrims]) {
        for (const p of list) {
          applyTexturesToMaterial(p.material as unknown as MatSlot)
        }
      }
      if (tangkouGatePrims.length) {
        const g = cloneLandmarkGroup(THREE, tangkouGatePrims)
        const gz = -6.5
        const gx = sampleRidgeCenterX(gz)
        const gyaw = Math.atan2(-(sampleRidgeCenterX(gz - 4) - sampleRidgeCenterX(gz + 4)), 8)
        g.position.set(gx, sampleTerrainHeight(gx, gz) - 0.14, gz)
        g.rotation.y = gyaw
        scene.add(g)
        const cosG = Math.cos(gyaw)
        const sinG = Math.sin(gyaw)
        addContactShadow(gx - cosG * 2.4, gz + sinG * 2.4, 1.9, 1.9, gyaw)
        addContactShadow(gx + cosG * 2.4, gz - sinG * 2.4, 1.9, 1.9, gyaw)
      }
      if (streamBridgePrims.length) {
        const g = cloneLandmarkGroup(THREE, streamBridgePrims)
        g.position.set(STREAM_POS.x, STREAM_POS.y - 0.06, STREAM_Z)
        scene.add(g)
        addContactShadow(STREAM_POS.x, STREAM_Z + 1.8, 2.2, 1.5)
        addContactShadow(STREAM_POS.x, STREAM_Z - 1.8, 2.2, 1.5)
      }
      if (banSignPrims.length) {
        const g = cloneLandmarkGroup(THREE, banSignPrims)
        g.position.set(BAN_SIGN_POS.x, sampleTerrainHeight(BAN_SIGN_POS.x, BAN_SIGN_POS.z) - 0.08, BAN_SIGN_POS.z)
        g.rotation.y = -0.22 // angled slightly toward oncoming hikers walking from +Z toward -Z
        scene.add(g)
        addContactShadow(BAN_SIGN_POS.x, BAN_SIGN_POS.z, 2.4, 1.6, -0.22)
      }
      if (camp2900Prims.length) {
        const g = cloneLandmarkGroup(THREE, camp2900Prims)
        const cx29 = CAMP_2900_POS.x + 3.2
        const cz29 = CAMP_2900_POS.z - 1.2
        g.position.set(cx29, sampleTerrainHeight(cx29, cz29) - 0.08, cz29)
        g.rotation.y = -0.35
        scene.add(g)
        addContactShadow(cx29, cz29, 1.9, 1.4, -0.35)
      }
      if (navPrims.length) {
        const g = cloneLandmarkGroup(THREE, navPrims)
        g.position.set(NAV_TOWER_POS.x, sampleTerrainHeight(NAV_TOWER_POS.x, NAV_TOWER_POS.z) - 0.25, NAV_TOWER_POS.z)
        g.rotation.y = 0.22
        scene.add(g)
        addContactShadow(NAV_TOWER_POS.x, NAV_TOWER_POS.z, 6.2, 6.2, 0.22)
      }
      if (yaowangPrims.length) {
        const g = cloneLandmarkGroup(THREE, yaowangPrims)
        g.position.set(YAOWANG_POS.x, sampleTerrainHeight(YAOWANG_POS.x, YAOWANG_POS.z) - 0.22, YAOWANG_POS.z)
        g.rotation.y = Math.PI + 0.15
        scene.add(g)
        addContactShadow(YAOWANG_POS.x, YAOWANG_POS.z, 7.6, 5.8, Math.PI + 0.15)
      }
      if (baxianPrims.length) {
        const g = cloneLandmarkGroup(THREE, baxianPrims)
        g.position.set(BAXIAN_TEMPLE_POS.x, sampleTerrainHeight(BAXIAN_TEMPLE_POS.x, BAXIAN_TEMPLE_POS.z) - 0.24, BAXIAN_TEMPLE_POS.z)
        g.rotation.y = -0.28 // Blender -Y front steps export to glTF +Z; face arriving hikers from south (-Z)
        scene.add(g)
        addContactShadow(BAXIAN_TEMPLE_POS.x, BAXIAN_TEMPLE_POS.z, 8.6, 6.8, -0.28)
      }
      if (tentPrims.length) {
        // Permanent basecamp expedition tent nestled at Shuowozi windbreak basin
        const baseTent = cloneLandmarkGroup(THREE, tentPrims)
        const tx = SHUOWOZI_CAMP_POS.x - 2.6
        const tz = SHUOWOZI_CAMP_POS.z + 2.2
        baseTent.position.set(tx, sampleTerrainHeight(tx, tz) - 0.04, tz)
        baseTent.rotation.y = 0.55
        scene.add(baseTent)
        addContactShadow(tx, tz, 4.4, 3.6, 0.55)

        // Player-pitched temporary camp tent driven live by TrekState.tentPitched & tentPos
        playerTentGroup = cloneLandmarkGroup(THREE, tentPrims)
        playerTentGroup.visible = false
        scene.add(playerTentGroup)
        for (const p of tentPrims) {
          geos.push(p.geometry)
          mats.push(p.material)
        }
      }
      if (maijieGatePrims.length) {
        const g = cloneLandmarkGroup(THREE, maijieGatePrims)
        const gz = MAIJIE_GATE_POS.z
        const gx = MAIJIE_GATE_POS.x
        const gyaw = Math.atan2(-(sampleRidgeCenterX(gz - 4) - sampleRidgeCenterX(gz + 4)), 8)
        g.position.set(gx, sampleTerrainHeight(gx, gz) - 0.12, gz)
        g.rotation.y = gyaw
        scene.add(g)
        const cosG = Math.cos(gyaw)
        const sinG = Math.sin(gyaw)
        addContactShadow(gx - cosG * 3.2, gz + sinG * 3.2, 2.2, 2.2, gyaw)
        addContactShadow(gx + cosG * 3.2, gz - sinG * 3.2, 2.2, 2.2, gyaw)
      }
      if (baiyunSignPrims.length) {
        const g = cloneLandmarkGroup(THREE, baiyunSignPrims)
        g.position.set(BAIYUN_SIGN_POS.x, sampleTerrainHeight(BAIYUN_SIGN_POS.x, BAIYUN_SIGN_POS.z) - 0.08, BAIYUN_SIGN_POS.z)
        g.rotation.y = -Math.PI / 2
        scene.add(g)
        addContactShadow(BAIYUN_SIGN_POS.x, BAIYUN_SIGN_POS.z, 2.0, 1.3, -Math.PI / 2)
      }
      if (fireRingPrims.length) {
        const g = cloneLandmarkGroup(THREE, fireRingPrims)
        const fx = SHUOWOZI_CAMP_POS.x - 1.0
        const fz = SHUOWOZI_CAMP_POS.z + 0.9
        g.position.set(fx, sampleTerrainHeight(fx, fz) - 0.05, fz)
        g.rotation.y = 0.4
        scene.add(g)
        addContactShadow(fx, fz, 2.1, 2.1, 0.4)
      }
      if (baiyunStationPrims.length) {
        const g = cloneLandmarkGroup(THREE, baiyunStationPrims)
        g.position.set(BAIYUN_EXIT_POS.x, sampleTerrainHeight(BAIYUN_EXIT_POS.x, BAIYUN_EXIT_POS.z) - 0.08, BAIYUN_EXIT_POS.z)
        g.rotation.y = -Math.PI / 2
        scene.add(g)
        addContactShadow(BAIYUN_EXIT_POS.x, BAIYUN_EXIT_POS.z, 2.4, 1.6, -Math.PI / 2)
      }
      if (feijiliangPrims.length) {
        const g = cloneLandmarkGroup(THREE, feijiliangPrims)
        const fx = FEIJILIANG_POS.x + 2.8
        const fz = FEIJILIANG_POS.z
        g.position.set(fx, sampleTerrainHeight(fx, fz) - 0.14, fz)
        g.rotation.y = 0.35
        scene.add(g)
        addContactShadow(fx, fz, 3.2, 3.2, 0.35)
      }
      if (shelterRingPrims.length) {
        const g = cloneLandmarkGroup(THREE, shelterRingPrims)
        const sx = STONE_SEA_CAMP_POS.x
        const sz = STONE_SEA_CAMP_POS.z
        g.position.set(sx, sampleTerrainHeight(sx, sz) - 0.12, sz)
        g.rotation.y = -0.7
        scene.add(g)
        // 4 ring-distributed contact shadows so the C-ring interior stays bright for the player tent
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + 0.35
          addContactShadow(sx + Math.cos(ang) * 2.55, sz + Math.sin(ang) * 2.55, 2.8, 2.8, ang)
        }
      }
      if (iceSlabPrims.length) {
        const iceCoords: Array<{ x: number; z: number; ry: number }> = [
          { x: sampleRidgeCenterX(-442) + 1.2, z: -442, ry: 0.45 },
          { x: sampleRidgeCenterX(-460) - 1.4, z: -460, ry: -0.62 },
          { x: sampleRidgeCenterX(-468) + 1.6, z: -468, ry: 1.15 },
          { x: sampleRidgeCenterX(-474) - 3.6, z: -474, ry: 2.35 },
          { x: sampleRidgeCenterX(-479) + 1.1, z: -479, ry: -1.05 },
          { x: sampleRidgeCenterX(-492) - 1.5, z: -492, ry: 0.82 },
          { x: sampleRidgeCenterX(-498) + 0.9, z: -498, ry: -0.28 },
          {
            x: lerpNum(MIST_FORK_POS.x, DEAD_END_MIST_POS.x, 0.38),
            z: lerpNum(MIST_FORK_POS.z, DEAD_END_MIST_POS.z, 0.38),
            ry: 1.92,
          },
        ]
        const icePlacements = iceCoords.map((ic) => {
          const n = sampleTerrainNormal(ic.x, ic.z)
          return {
            x: ic.x,
            y: sampleTerrainHeight(ic.x, ic.z) - 0.08,
            z: ic.z,
            sx: 1.0,
            sy: 1.0,
            sz: 1.0,
            ry: ic.ry,
            rx: Math.atan2(n.z, n.y) * 0.65,
            rz: -Math.atan2(n.x, n.y) * 0.65,
          }
        })
        scatterInstanced(iceSlabPrims, icePlacements)
        for (const ic of iceCoords) {
          addContactShadow(ic.x, ic.z, 2.3, 1.9, ic.ry)
        }
      }
      if (wanxianMonolithPrims.length) {
        const g = cloneLandmarkGroup(THREE, wanxianMonolithPrims)
        const wx = WANXIAN_PASS_POS.x + 2.4
        const wz = WANXIAN_PASS_POS.z
        g.position.set(wx, sampleTerrainHeight(wx, wz) - 0.14, wz)
        g.rotation.y = -0.25
        scene.add(g)
        addContactShadow(wx, wz, 2.8, 2.4, -0.25)
      }
      if (dayehaiHutPrims.length) {
        const g = cloneLandmarkGroup(THREE, dayehaiHutPrims)
        const hx = DAYEHAI_OVERLOOK_POS.x - 1.8
        const hz = DAYEHAI_OVERLOOK_POS.z - 1.6
        g.position.set(hx, sampleTerrainHeight(hx, hz) - 0.10, hz)
        g.rotation.y = 0.65
        scene.add(g)
        addContactShadow(hx, hz, 4.2, 3.6, 0.65)
      }
      if (dayehaiBoardPrims.length) {
        const g = cloneLandmarkGroup(THREE, dayehaiBoardPrims)
        const bx = DAYEHAI_OVERLOOK_POS.x + 2.1
        const bz = DAYEHAI_OVERLOOK_POS.z - 1.5
        g.position.set(bx, sampleTerrainHeight(bx, bz) - 0.08, bz)
        g.rotation.y = -0.95
        scene.add(g)
        addContactShadow(bx, bz, 1.8, 1.1, -0.95)
      }
      if (baxianStelePrims.length) {
        const g = cloneLandmarkGroup(THREE, baxianStelePrims)
        g.position.set(BAXIAN_STELE_POS.x, sampleTerrainHeight(BAXIAN_STELE_POS.x, BAXIAN_STELE_POS.z) - 0.08, BAXIAN_STELE_POS.z)
        g.rotation.y = 0.25
        scene.add(g)
        addContactShadow(BAXIAN_STELE_POS.x, BAXIAN_STELE_POS.z, 1.6, 1.6, 0.25)
      }
      if (prayerCairnPrims.length) {
        const g = cloneLandmarkGroup(THREE, prayerCairnPrims)
        const px = BAXIAN_TEMPLE_POS.x + 3.6
        const pz = BAXIAN_TEMPLE_POS.z + 0.5
        g.position.set(px, sampleTerrainHeight(px, pz) - 0.08, pz)
        g.rotation.y = -0.8
        scene.add(g)
        addContactShadow(px, pz, 2.0, 2.0, -0.8)
      }
      if (windFlagPrims.length) {
        const flagZs = [-180, -204, -226, -252, -274, -304, -326, -346, -366, -384]
        const flagPlacements: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }> = []
        flagZs.forEach((fz, idx) => {
          const cx = sampleRidgeCenterX(fz)
          const side = idx % 2 === 0 ? -1 : 1
          const hw = sampleWalkableHalfWidth(fz)
          const fx = cx + side * Math.max(1.5, hw * 0.65)
          if (isNearExcludedArea(fx, fz)) return
          flagPlacements.push({
            x: fx,
            y: sampleTerrainHeight(fx, fz) - 0.08,
            z: fz,
            sx: 1.0,
            sy: 1.0,
            sz: 1.0,
            ry: side > 0 ? -0.4 : 0.4,
          })
          addContactShadow(fx, fz, 1.05, 1.05)
        })
        // 4 guide flags along dayehai_overlook branch
        const branchYaw = Math.atan2(
          -(DAYEHAI_OVERLOOK_POS.x - DAYEHAI_FORK_POS.x),
          -(DAYEHAI_OVERLOOK_POS.z - DAYEHAI_FORK_POS.z),
        )
        for (const t of [0.2, 0.45, 0.7, 0.9]) {
          const fx = lerpNum(DAYEHAI_FORK_POS.x, DAYEHAI_OVERLOOK_POS.x, t)
          const fz = lerpNum(DAYEHAI_FORK_POS.z, DAYEHAI_OVERLOOK_POS.z, t)
          flagPlacements.push({
            x: fx,
            y: sampleTerrainHeight(fx, fz) - 0.08,
            z: fz,
            sx: 1.0,
            sy: 1.0,
            sz: 1.0,
            ry: branchYaw,
          })
          addContactShadow(fx, fz, 0.9, 0.9, branchYaw)
        }
        scatterInstanced(windFlagPrims, flagPlacements)
      }
      flushContactShadows()
      for (const list of [navPrims, yaowangPrims, baxianPrims, banSignPrims, tangkouGatePrims, streamBridgePrims, camp2900Prims, maijieGatePrims, baiyunSignPrims, fireRingPrims, baiyunStationPrims, feijiliangPrims, shelterRingPrims, wanxianMonolithPrims, dayehaiHutPrims, dayehaiBoardPrims, baxianStelePrims, prayerCairnPrims]) {
        for (const p of list) {
          geos.push(p.geometry)
          mats.push(p.material)
        }
      }
    })

    // ---------------------------------------------------------------------
    // 8. Main Animation Loop
    // ---------------------------------------------------------------------
    let lastMs = 0
    let elapsedSec = 0
    let summitClearBlend = 0

    renderer.setAnimationLoop((nowMs) => {
      if (disposed) return
      const dtSec = lastMs > 0 ? clampNum((nowMs - lastMs) / 1000, 0.001, 0.05) : 0.016
      lastMs = nowMs

      const phase = options.getPhase()
      const paused = options.getPaused()
      if (!paused) {
        elapsedSec += dtSec
      }
      if (phase === 'trekking' && !paused) {
        options.onTick(dtSec, nowMs)
      }

      const state = options.getState()
      const pal = evaluateSkyPalette(state.hourOfDay, state.weather, state.fogDensity)

      // Smooth summit golden clarity when lingering at 3771.2m peak in clear skies
      const summitTarget = state.summitReached && state.weather === 'clear' ? 1 : 0
      summitClearBlend += (summitTarget - summitClearBlend) * (1 - Math.exp(-1.8 * dtSec))
      const warmTint = summitClearBlend * 0.04
      const goldenBoost = clampNum(pal.goldenAmt + warmTint, 0, 1)

      // Update atmosphere & layered alpine fog (The Long Dark crisp silhouette separation)
      const fogDensityWorld =
        (lerpNum(0.0046, 0.025, clampNum(pal.stormAmt * 0.86 + state.fogDensity * 0.34, 0, 1)) +
          (state.zoneId === 'stone_sea' ? 0.0014 : 0)) *
        lerpNum(1.0, 0.72, summitClearBlend)
      fog.color.setRGB(
        lerpNum(pal.fogColor[0], 0.96, warmTint),
        lerpNum(pal.fogColor[1], 0.74, warmTint),
        lerpNum(pal.fogColor[2], 0.50, warmTint),
        THREE.SRGBColorSpace,
      )
      fog.density = fogDensityWorld
      if (scene.background && 'copy' in scene.background) {
        (scene.background as InstanceType<ThreeNS['Color']>).copy(fog.color)
      }

      skyUniforms.uStormMix.value = pal.stormAmt
      skyUniforms.uGolden.value = goldenBoost
      skyUniforms.uDayFactor.value = pal.dayFactor
      skyUniforms.uNightFactor.value = pal.nightFactor
      skyUniforms.uTime.value = elapsedSec
      skyUniforms.uFogColor.value.copy(fog.color)
      skyUniforms.uSunDir.value.set(pal.sunDir.x, pal.sunDir.y, pal.sunDir.z)

      for (const cu of cloudUniformsList) {
        cu.uFogColor.value.copy(fog.color)
        cu.uGolden.value = goldenBoost
        cu.uDayFactor.value = pal.dayFactor
        cu.uStormMix.value = pal.stormAmt
      }
      if (!paused) {
        cloudRingGroup.rotation.y += dtSec * lerpNum(0.0025, 0.014, pal.stormAmt)
      }

      sunLight.color.setRGB(
        lerpNum(pal.sunColor[0], 1.0, warmTint),
        lerpNum(pal.sunColor[1], 0.82, warmTint),
        lerpNum(pal.sunColor[2], 0.56, warmTint),
        THREE.SRGBColorSpace,
      )
      sunLight.intensity = pal.sunPower * 1.22
      sunLight.position.set(pal.sunDir.x * 160, pal.sunDir.y * 160, pal.sunDir.z * 160 - 200)
      hemiLight.intensity = pal.ambPower * 1.18

      // Sync midground ridge ring & 4-slice 360° snow-peak horizon ring
      rangeNear.uniforms.uSunColor.value.copy(sunLight.color)
      rangeNear.uniforms.uFogColor.value.copy(fog.color)
      rangeNear.uniforms.uGolden.value = goldenBoost
      rangeNear.uniforms.uDayFactor.value = pal.dayFactor
      rangeNear.uniforms.uStormMix.value = pal.stormAmt
      for (const pu of peakUniformsList) {
        pu.uSunColor.value.copy(sunLight.color)
        pu.uFogColor.value.copy(fog.color)
        pu.uGolden.value = goldenBoost
        pu.uDayFactor.value = pal.dayFactor
        pu.uStormMix.value = pal.stormAmt
      }
      hemiLight.color.setRGB(
        lerpNum(0.28, 0.78, pal.dayFactor),
        lerpNum(0.38, 0.87, pal.dayFactor),
        lerpNum(0.56, 0.98, pal.dayFactor),
        THREE.SRGBColorSpace,
      )
      hemiLight.groundColor.setRGB(
        lerpNum(0.16, 0.40, pal.dayFactor),
        lerpNum(0.18, 0.46, pal.dayFactor),
        lerpNum(0.24, 0.54, pal.dayFactor),
        THREE.SRGBColorSpace,
      )
      rimLight.intensity = lerpNum(0.18, 0.56, pal.dayFactor)

      // Terrain shader sync
      terrainUniforms.uSunDir.value.set(pal.sunDir.x, pal.sunDir.y, pal.sunDir.z)
      terrainUniforms.uSunColor.value.copy(sunLight.color)
      terrainUniforms.uSunPower.value = pal.sunPower
      terrainUniforms.uAmbPower.value = pal.ambPower
      terrainUniforms.uFogColor.value.copy(fog.color)
      terrainUniforms.uFogDensity.value = fogDensityWorld
      terrainUniforms.uSnowCover.value = clampNum(state.snowCover, 0, 1)
      terrainUniforms.uGolden.value = goldenBoost

      // Cloud sea sunlit rim tinting
      const cLitR = lerpNum(0.28, 0.94, pal.dayFactor)
      const cLitG = lerpNum(0.34, 0.95, pal.dayFactor)
      const cLitB = lerpNum(0.46, 0.98, pal.dayFactor)
      const cShR = lerpNum(0.10, 0.48, pal.dayFactor)
      const cShG = lerpNum(0.13, 0.55, pal.dayFactor)
      const cShB = lerpNum(0.22, 0.66, pal.dayFactor)
      for (const cu of [cloudLow, cloudHigh]) {
        cu.uTime.value = elapsedSec
        cu.uColorLit.value.setRGB(
          lerpNum(cLitR, 1.0, pal.goldenAmt * 0.65),
          lerpNum(cLitG, 0.72, pal.goldenAmt * 0.50),
          lerpNum(cLitB, 0.48, pal.goldenAmt * 0.45),
        )
        cu.uColorShade.value.setRGB(cShR, cShG, cShB)
      }

      // Lake shader sync
      lakeUniforms.uTime.value = elapsedSec
      lakeUniforms.uSunDir.value.set(pal.sunDir.x, pal.sunDir.y, pal.sunDir.z)
      lakeUniforms.uSunColor.value.copy(sunLight.color)
      lakeUniforms.uSkyColor.value.copy(fog.color)
      lakeUniforms.uSnowCover.value = clampNum(state.snowCover, 0, 1)
      lakeUniforms.uDayFactor.value = pal.dayFactor

      // Sync player temporary camp tent with spring backOut pop-up & ground dust/snow puff ring
      const nowWallMs = Date.now()
      const eq = state.activeEquipAnim
      if (playerTentGroup) {
        if (state.tentPitched && state.tentPos) {
          const k = `${state.tentPos.x.toFixed(2)},${state.tentPos.z.toFixed(2)},${state.tentYaw.toFixed(2)}`
          if (k !== lastTentKey) {
            lastTentKey = k
            playerTentGroup.position.set(
              state.tentPos.x,
              sampleTerrainHeight(state.tentPos.x, state.tentPos.z) - 0.05,
              state.tentPos.z,
            )
            playerTentGroup.rotation.y = state.tentYaw
          }
          const freshTentAnim = Boolean(eq && eq.kind === 'tent' && eq.startedAtMs !== lastTentAnimStartMs)
          if (!tentWasVisible || freshTentAnim) {
            tentPopupStartMs = eq && eq.kind === 'tent' ? eq.startedAtMs : nowWallMs
            if (eq && eq.kind === 'tent') lastTentAnimStartMs = eq.startedAtMs
            tentRingBurstDone = false
          }
          tentWasVisible = true
          playerTentGroup.visible = true
          const popT = tentPopupStartMs >= 0 ? clampNum((nowWallMs - tentPopupStartMs) / 1000, 0, 1) : 1
          if (popT < 1) {
            const ease = backOutEase(popT)
            playerTentGroup.scale.set(
              Math.max(0.05, lerpNum(0.15, 1.0, ease)),
              Math.max(0.05, lerpNum(0.08, 1.0, ease)),
              Math.max(0.05, lerpNum(0.15, 1.0, ease)),
            )
            if (phase === 'trekking' && popT >= 0.08 && !tentRingBurstDone) {
              tentRingBurstDone = true
              const ringCount = 12
              for (let r = 0; r < ringCount; r++) {
                const ang = (r / ringCount) * Math.PI * 2 + snowRng() * 0.28
                const rad = 1.25 + snowRng() * 0.35
                const rx = playerTentGroup.position.x + Math.cos(ang) * rad
                const rz = playerTentGroup.position.z + Math.sin(ang) * rad
                const ry = sampleTerrainHeight(rx, rz) + 0.14
                spawnSteamPuff(
                  rx,
                  ry,
                  rz,
                  Math.cos(ang) * (0.95 + snowRng() * 0.45),
                  0.38 + snowRng() * 0.42,
                  Math.sin(ang) * (0.95 + snowRng() * 0.45),
                  0.85 + snowRng() * 0.35,
                  0.22,
                  0.78,
                  state.snowCover > 0.35 ? 0.56 : 0.44,
                  state.snowCover > 0.35 ? 0.94 : 0.80,
                  state.snowCover > 0.35 ? 0.97 : 0.78,
                  state.snowCover > 0.35 ? 1.0 : 0.72,
                )
              }
            }
          } else {
            playerTentGroup.scale.set(1, 1, 1)
          }
        } else {
          playerTentGroup.visible = false
          playerTentGroup.scale.set(1, 1, 1)
          tentWasVisible = false
          tentPopupStartMs = -1
          tentRingBurstDone = false
          lastTentKey = ''
        }
      }

      // Camera placement (prep/summary cinematic cruise vs first-person trekking)
      if (phase === 'prep' || phase === 'summary') {
        const orbit = elapsedSec * 0.14
        const cx = NAV_TOWER_POS.x + Math.sin(orbit) * 26.0 + 10.0
        const cz = NAV_TOWER_POS.z + 30.0 + Math.cos(orbit * 0.72) * 38.0
        const groundY = sampleTerrainHeight(cx, cz)
        camera.position.set(cx, Math.max(groundY + 12.0, NAV_TOWER_POS.y + 18.0 + Math.sin(elapsedSec * 0.22) * 3.8), cz)
        camera.lookAt(
          NAV_TOWER_POS.x + Math.sin(elapsedSec * 0.18) * 3.5,
          NAV_TOWER_POS.y + 4.2,
          NAV_TOWER_POS.z,
        )
        headlamp.intensity = 0
        terrainUniforms.uHeadlampPower.value = 0
        equipRig.visible = false
      } else {
        // Dynamic FOV sprint feel for 1x / 2x / 3x pace switching
        const targetFov = state.isMoving
          ? state.paceMode === 3
            ? 67.5
            : state.paceMode === 2
              ? 64.5
              : 62.0
          : 62.0
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6.0 * dtSec))
          camera.updateProjectionMatrix()
        }

        // Pre-compute active equip animation phase for coupled camera pitch/roll/bob
        const eqMs = eq && eq.kind !== 'poles' ? nowWallMs - eq.startedAtMs : -1
        const eqActive = Boolean(eq && eq.kind !== 'poles' && eqMs >= 0 && eqMs <= eq.durationMs)
        const eqP = eqActive && eq ? clampNum(eqMs / Math.max(1, eq.durationMs), 0, 1) : 0
        const eqKey = eqActive && eq ? `${eq.kind}:${eq.startedAtMs}` : ''
        if (eqKey && eqKey !== lastActiveAnimKey) {
          lastActiveAnimKey = eqKey
          stoveSparkBurstDone = false
          cramponSnapBurstDone = false
        } else if (!eqKey) {
          lastActiveAnimKey = ''
        }

        let camPitchOffset = 0
        let camRollOffset = 0
        let camBobYOffset = 0
        if (eqActive && eq) {
          const swing = Math.sin(eqP * Math.PI)
          if (eq.kind === 'thermos') {
            camPitchOffset = swing * 0.22 + (eqP > 0.28 && eqP < 0.74 ? Math.sin(eqP * Math.PI * 4) * 0.014 : 0)
            camRollOffset = swing * 0.028
          } else if (eq.kind === 'tent') {
            const crouch = Math.sin(Math.min(1, eqP * 1.28) * Math.PI)
            const admire = eqP > 0.72 ? smoothstep(0.72, 0.90, eqP) * (1 - smoothstep(0.90, 1.0, eqP)) : 0
            camPitchOffset = -0.16 * crouch + 0.045 * admire
            camBobYOffset = -0.14 * crouch
          } else if (eq.kind === 'stove') {
            const env = smoothstep(0.0, 0.16, eqP) * (1 - smoothstep(0.84, 1.0, eqP))
            camPitchOffset = -0.18 * env
            camBobYOffset = -0.14 * env
          } else if (eq.kind === 'down_on') {
            camBobYOffset = 0.032 * swing
            camRollOffset = Math.sin(eqP * Math.PI * 2) * 0.032
            camPitchOffset = 0.03 * swing
          } else if (eq.kind === 'down_off') {
            camBobYOffset = -0.024 * swing
            camRollOffset = -Math.sin(eqP * Math.PI * 2) * 0.028
            camPitchOffset = -0.02 * swing
          } else if (eq.kind === 'foil') {
            camBobYOffset = Math.sin(eqP * Math.PI * 2) * 0.015
            camPitchOffset = -0.04 * swing
          } else if (eq.kind === 'ration') {
            const chewEnv = smoothstep(0.28, 0.42, eqP) * (1 - smoothstep(0.82, 0.96, eqP))
            camPitchOffset = -0.045 * Math.sin(clampNum((eqP - 0.30) / 0.56, 0, 1) * Math.PI * 2) * chewEnv
          } else if (eq.kind === 'filter') {
            const dip = eqP < 0.48 ? Math.sin((eqP / 0.48) * Math.PI) : 0
            const sip = eqP >= 0.46 ? Math.sin(((eqP - 0.46) / 0.54) * Math.PI) : 0
            camPitchOffset = -0.15 * dip + 0.14 * sip
            camBobYOffset = -0.08 * dip
          } else if (eq.kind === 'crampons') {
            const hold = smoothstep(0.0, 0.22, eqP) * (1 - smoothstep(0.70, 1.0, eqP))
            camPitchOffset = -0.35 * hold
            camRollOffset = Math.abs(eqP - 0.48) < 0.14 ? Math.sin(eqP * Math.PI * 10) * 0.022 : 0
          }
        }

        // Walking head bob scaled by pace mode + cold shiver + gale shake
        const paceBob = state.paceMode === 3 ? 1.48 : state.paceMode === 2 ? 1.24 : 1.0
        const bobAmp = state.isMoving ? 0.052 * (state.paceMode === 3 ? 1.22 : 1.0) : 0.011
        const bobFreq = state.isMoving ? 7.8 * paceBob : 1.7
        const bobY = Math.sin(elapsedSec * bobFreq) * bobAmp
        const bobX = Math.cos(elapsedSec * bobFreq * 0.5) * bobAmp * 0.45

        let shakeX = 0
        let shakeY = 0
        const trauma = clampNum(state.cameraShake * 0.65 + (state.nearCliffEdge ? 0.08 : 0), 0, 1)
        if (trauma > 0.02) {
          shakeX += Math.sin(elapsedSec * 37.3) * trauma * 0.042
          shakeY += Math.cos(elapsedSec * 43.1) * trauma * 0.036
        }
        if (state.frostOverlay > 0.15) {
          const shiv = state.frostOverlay * 0.012
          shakeX += Math.sin(elapsedSec * 59.0) * shiv
          shakeY += Math.cos(elapsedSec * 71.0) * shiv
        }

        const viewPitch = clampNum(state.pitch + camPitchOffset, -1.25, 1.25)
        const baseRoll = state.isMoving ? Math.sin(elapsedSec * 3.9) * 0.011 : 0
        const eyeY = state.pos.y + EYE_HEIGHT_M + bobY + shakeY + camBobYOffset
        camera.position.set(state.pos.x + bobX + shakeX, eyeY, state.pos.z)
        camera.rotation.order = 'YXZ'
        camera.rotation.set(viewPitch, state.yaw, baseRoll + camRollOffset)

        // First-person headlamp (tracks coupled gaze pitch!)
        const hlPower = state.headlampOn && state.headlampBattery > 0 ? clampNum(0.4 + pal.nightFactor * 0.95 + pal.stormAmt * 0.45, 0.35, 1.35) : 0
        headlamp.intensity = hlPower * 18.0
        const fwdX = -Math.sin(state.yaw) * Math.cos(viewPitch)
        const fwdY = Math.sin(viewPitch)
        const fwdZ = -Math.cos(state.yaw) * Math.cos(viewPitch)
        terrainUniforms.uHeadlampPos.value.copy(camera.position)
        terrainUniforms.uHeadlampDir.value.set(fwdX, fwdY, fwdZ)
        terrainUniforms.uHeadlampPower.value = hlPower

        // Animate first-person handheld equipRig (strictly show trekking poles only when carried!)
        equipRig.visible = true
        hideTempProps()
        const hasPolesCarried = (state.inventory.poles || 0) > 0
        let showPoles = hasPolesCarried
        if (eqActive && eq) {
          showPoles = false
          const swing = Math.sin(eqP * Math.PI)
          if (eq.kind === 'gps') {
            gpsGroup.visible = true
            gpsGroup.position.set(0.08, -0.26 + swing * 0.14, -0.34)
            gpsGroup.rotation.set(-0.35 + swing * 0.12, -0.18, 0.08)
          } else if (eq.kind === 'foil') {
            foilGroup.visible = true
            const wrap = smoothstep(0.0, 0.28, eqP) * (1 - smoothstep(0.76, 1.0, eqP))
            const flutter = Math.sin(eqP * Math.PI * 3) * 0.032
            foilLeftWing.position.set(lerpNum(-0.58, -0.28, wrap), -0.22 + wrap * 0.08, -0.44)
            foilLeftWing.rotation.set(-0.22 + flutter, lerpNum(0.75, 0.18, wrap), flutter * 0.6)
            foilRightWing.position.set(lerpNum(0.58, 0.28, wrap), -0.22 + wrap * 0.08, -0.44)
            foilRightWing.rotation.set(-0.22 - flutter, lerpNum(-0.75, -0.18, wrap), -flutter * 0.6)
            foilMat.emissiveIntensity = 0.22 + 0.18 * (0.5 + 0.5 * Math.sin(elapsedSec * 9.5))
          } else if (eq.kind === 'down_on' || eq.kind === 'down_off') {
            downSleevesGroup.visible = true
            const closeT =
              eq.kind === 'down_on'
                ? smoothstep(0.0, 0.55, eqP) * (1 - smoothstep(0.76, 1.0, eqP))
                : (1 - smoothstep(0.0, 0.72, eqP)) * smoothstep(0.0, 0.12, eqP)
            const sx = lerpNum(0.54, 0.15, closeT)
            const sy = lerpNum(-0.46, -0.16, closeT)
            downSleeveL.position.set(-sx, sy, -0.40)
            downSleeveL.rotation.set(0.18, 0.24 * closeT, -0.35 + closeT * 0.42)
            downSleeveR.position.set(sx, sy, -0.40)
            downSleeveR.rotation.set(0.18, -0.24 * closeT, 0.35 - closeT * 0.42)
          } else if (eq.kind === 'stove') {
            stoveGroup.visible = true
            const env = smoothstep(0.0, 0.16, eqP) * (1 - smoothstep(0.84, 1.0, eqP))
            stoveGroup.position.set(0, -0.34 + env * 0.11, -0.44)
            const isSpark = eqMs < 200
            sparkMesh.visible = isSpark
            if (isSpark) {
              const sT = eqMs / 200
              sparkMesh.scale.setScalar(1.0 + Math.sin(sT * Math.PI) * 1.4)
              sparkMesh.rotation.set(elapsedSec * 22, elapsedSec * 17, 0)
            }
            const fPulse = eqMs < 75 ? 0.22 : 0.85 + Math.sin(elapsedSec * 34.0) * 0.26 + Math.sin(elapsedSec * 57.0) * 0.10
            flameMesh.scale.set(0.95 + Math.sin(elapsedSec * 29.0) * 0.10, fPulse, 0.95)
            flameMat.color.setHex(Math.sin(elapsedSec * 40.0) > 0 ? 0x38bdf8 : 0x7dd3fc)
            camera.updateMatrixWorld()
            equipRig.updateMatrixWorld(true)
            stovePotTopAnchor.getWorldPosition(tmpWorldPos)
            if (!stoveSparkBurstDone) {
              stoveSparkBurstDone = true
              for (let s = 0; s < 4; s++) {
                spawnSteamPuff(
                  tmpWorldPos.x + (snowRng() - 0.5) * 0.06,
                  tmpWorldPos.y - 0.08,
                  tmpWorldPos.z + (snowRng() - 0.5) * 0.06,
                  (snowRng() - 0.5) * 0.65,
                  0.45 + snowRng() * 0.45,
                  (snowRng() - 0.5) * 0.65,
                  0.24 + snowRng() * 0.12,
                  0.04,
                  0.10,
                  0.92,
                  1.0,
                  0.76,
                  0.28,
                )
              }
            }
            if (!paused && eqP > 0.18 && eqP < 0.96 && elapsedSec - lastSteamSpawnSec >= 0.14) {
              lastSteamSpawnSec = elapsedSec
              spawnSteamPuff(
                tmpWorldPos.x + (snowRng() - 0.5) * 0.05,
                tmpWorldPos.y,
                tmpWorldPos.z + (snowRng() - 0.5) * 0.05,
                lerpNum(0.06, 0.45, clampNum(state.windSpeedMs / 24, 0, 1)) + (snowRng() - 0.5) * 0.08,
                0.36 + snowRng() * 0.18,
                (snowRng() - 0.5) * 0.08,
                1.05 + snowRng() * 0.35,
                0.08,
                0.34,
                0.42,
              )
            }
          } else if (eq.kind === 'tent') {
            tentRigGroup.visible = true
            const unfurl = smoothstep(0.0, 0.48, eqP)
            const tuck = eqP > 0.52 ? smoothstep(0.52, 0.96, eqP) : 0
            tentRigGroup.position.set(0, -0.14 + unfurl * 0.14 - tuck * 0.32, -0.05 - unfurl * 0.08)
            tentRigGroup.rotation.z = Math.sin(eqP * Math.PI * 2) * 0.06
            const flutter = Math.sin(elapsedSec * 16.0) * 0.045 * (1 - tuck)
            tentFlyMesh.scale.set(lerpNum(0.28, 1.04, unfurl), lerpNum(0.20, 1.0, unfurl), 1)
            tentFlyMesh.rotation.x = -0.38 + flutter
            tentPoleA.rotation.z = lerpNum(0.16, 1.24, unfurl)
            tentPoleB.rotation.z = lerpNum(-0.16, -1.24, unfurl)
          } else if (eq.kind === 'thermos') {
            thermosGroup.visible = true
            const openT = eqP < 0.25 ? eqP / 0.25 : eqP > 0.78 ? (1 - eqP) / 0.22 : 1
            const drinkT = eqP >= 0.22 && eqP <= 0.80 ? Math.sin(((eqP - 0.22) / 0.58) * Math.PI) : 0
            thermosCapGroup.position.set(-0.07 * openT, 0.135 + 0.055 * openT, -0.02 * openT)
            thermosCapGroup.rotation.set(0.25 * openT, openT * Math.PI * 3.0, 0.42 * openT)
            thermosGroup.position.set(
              lerpNum(0.15, 0.055, drinkT),
              -0.29 + smoothstep(0.0, 0.22, eqP) * 0.09 + drinkT * 0.14,
              -0.33 + drinkT * 0.04,
            )
            thermosGroup.rotation.set(0.58 * drinkT, -0.18, 0.34 * drinkT)
            if (!paused && eqP > 0.20 && eqP < 0.82 && elapsedSec - lastSteamSpawnSec >= 0.16) {
              lastSteamSpawnSec = elapsedSec
              camera.updateMatrixWorld()
              equipRig.updateMatrixWorld(true)
              thermosMouthAnchor.getWorldPosition(tmpWorldPos)
              spawnSteamPuff(
                tmpWorldPos.x + (snowRng() - 0.5) * 0.025,
                tmpWorldPos.y,
                tmpWorldPos.z + (snowRng() - 0.5) * 0.025,
                lerpNum(0.04, 0.35, clampNum(state.windSpeedMs / 24, 0, 1)) + (snowRng() - 0.5) * 0.06,
                0.28 + snowRng() * 0.14,
                (snowRng() - 0.5) * 0.06,
                0.95 + snowRng() * 0.30,
                0.055,
                0.24,
                0.38,
              )
            }
          } else if (eq.kind === 'ration') {
            rationGroup.visible = true
            const peelT = eqP < 0.32 ? smoothstep(0.0, 0.32, eqP) : 1
            const biteWave = eqP > 0.32 && eqP < 0.82 ? Math.abs(Math.sin(((eqP - 0.32) / 0.50) * Math.PI * 2)) : 0
            rationTopStrip.rotation.set(-0.98 * peelT, 0, 0.30 * peelT)
            rationTopStrip.position.set(0.02 * peelT, 0.068 + 0.012 * peelT, -0.02)
            rationGroup.position.set(0.06, -0.25 + swing * 0.11 + biteWave * 0.032, -0.32)
            rationGroup.rotation.set(-0.22 - biteWave * 0.12, 0.15, Math.sin(eqP * Math.PI * 2) * 0.05)
          } else if (eq.kind === 'filter') {
            filterGroup.visible = true
            const dipT = eqP < 0.48 ? Math.sin((eqP / 0.48) * Math.PI) : 0
            const sipT = eqP >= 0.46 ? Math.sin(((eqP - 0.46) / 0.54) * Math.PI) : 0
            filterGroup.position.set(0.09, -0.24 - dipT * 0.15 + sipT * 0.14, -0.32)
            filterGroup.rotation.set(-0.48 * dipT + 0.36 * sipT, 0, 0.16)
            if (!paused && eqP > 0.32 && eqP < 0.72 && elapsedSec - lastDropSpawnSec >= 0.15) {
              lastDropSpawnSec = elapsedSec
              camera.updateMatrixWorld()
              equipRig.updateMatrixWorld(true)
              filterTipAnchor.getWorldPosition(tmpWorldPos)
              spawnSteamPuff(
                tmpWorldPos.x + (snowRng() - 0.5) * 0.02,
                tmpWorldPos.y,
                tmpWorldPos.z + (snowRng() - 0.5) * 0.02,
                (snowRng() - 0.5) * 0.10,
                -0.45 - snowRng() * 0.25,
                (snowRng() - 0.5) * 0.10,
                0.45 + snowRng() * 0.18,
                0.028,
                0.052,
                0.55,
                0.62,
                0.86,
                1.0,
              )
            }
          } else if (eq.kind === 'crampons') {
            cramponsGroup.visible = true
            const snapT = eqP < 0.5 ? smoothstep(0.0, 0.5, eqP) : 1 - smoothstep(0.55, 1.0, eqP)
            const pinch = eqP > 0.42 && eqP < 0.56 ? Math.sin(((eqP - 0.42) / 0.14) * Math.PI) : 0
            cramponL.position.set(-0.11 + pinch * 0.018, -0.34 + snapT * 0.08, -0.44)
            cramponR.position.set(0.11 - pinch * 0.018, -0.34 + snapT * 0.08, -0.44)
            cramponL.rotation.set(0.32 * snapT, 0.08, 0)
            cramponR.rotation.set(0.32 * snapT, -0.08, 0)
            if (!cramponSnapBurstDone && eqP >= 0.46) {
              cramponSnapBurstDone = true
              camera.updateMatrixWorld()
              equipRig.updateMatrixWorld(true)
              cramponSnapAnchor.getWorldPosition(tmpWorldPos)
              for (let k = 0; k < 3; k++) {
                spawnSteamPuff(
                  tmpWorldPos.x + (k - 1) * 0.08,
                  tmpWorldPos.y,
                  tmpWorldPos.z,
                  (k - 1) * 0.26,
                  0.16 + snowRng() * 0.15,
                  (snowRng() - 0.5) * 0.14,
                  0.36 + snowRng() * 0.12,
                  0.04,
                  0.14,
                  0.62,
                  0.86,
                  0.94,
                  1.0,
                )
              }
            }
          } else if (eq.kind === 'headlamp') {
            showPoles = true
          }
        }
        polesGroup.visible = showPoles && hasPolesCarried
        if (showPoles && hasPolesCarried) {
          const swingSpeed = state.isMoving ? (state.paceMode === 3 ? 6.2 : state.paceMode === 2 ? 5.0 : 3.9) : 1.4
          const swingP = state.isMoving ? Math.sin(elapsedSec * swingSpeed) : Math.sin(elapsedSec * 1.4) * 0.06
          poleLeft.rotation.x = 0.36 + swingP * 0.16
          poleRight.rotation.x = 0.36 - swingP * 0.16
          poleLeft.position.y = -0.37 + Math.abs(swingP) * 0.014
          poleRight.position.y = -0.37 + Math.abs(swingP) * 0.014
        }
      }

      // Keep sky dome, clouds & distant Qinling mountain skyline locked horizontally to viewer
      skyDome.position.set(camera.position.x, camera.position.y - 4.5, camera.position.z)
      cloudRingGroup.position.set(camera.position.x, camera.position.y * 0.20, camera.position.z)
      rangeNear.mesh.position.set(camera.position.x, camera.position.y - 8, camera.position.z)
      peakRingGroup.position.set(camera.position.x, camera.position.y * 0.25 - 12, camera.position.z)
      terrainUniforms.uCamPos.value.copy(camera.position)

      // Update 4-state feathered precipitation (2 Draw Calls, <= 800 instances total)
      const hidePrecip = state.weather === 'clear' && state.snowCover < 0.62
      const isBlizzard = !hidePrecip && state.weather === 'blizzard'
      const isRain = !hidePrecip && !isBlizzard && state.ambientTempC > 2 && (state.elevationM < 2600 || state.weather !== 'clear')
      const isSleet = !hidePrecip && !isBlizzard && !isRain && state.ambientTempC >= 0 && state.ambientTempC <= 2
      const isHighSnow = !hidePrecip && !isBlizzard && !isRain && !isSleet

      const windNorm = clampNum(state.windSpeedMs / 22, 0.08, 1.0)
      const windSlantRad = lerpNum(0.21, 0.49, windNorm) // 12-28 deg slant by wind
      const windDriftX = lerpNum(0.9, 10.5, windNorm)
      const prepDim = phase === 'prep' ? 0.62 : 1.0
      const dayTint = lerpNum(0.32, 1.0, pal.dayFactor)

      tmpCamEuler.setFromQuaternion(camera.quaternion, 'YXZ')
      tmpQYaw.setFromAxisAngle(upAxis, tmpCamEuler.y)

      // Flake layer (snow: 90 near + 480 mid/far; sleet: 230 wet flakes; rain: 0)
      let activeFlakes = 0
      if (isBlizzard || isHighSnow) activeFlakes = MAX_FLAKE_INSTANCES
      else if (isSleet) activeFlakes = SLEET_FLAKE_COUNT

      flakeInst.visible = activeFlakes > 0
      flakeInst.count = activeFlakes
      if (activeFlakes > 0) {
        flakeUniforms.uColor.value.setRGB(0.93 * dayTint, 0.96 * dayTint, 1.0 * dayTint)
        const snowDensityFade =
          state.weather === 'clear'
            ? clampNum((state.snowCover - 0.62) * 1.4, 0.16, 0.48)
            : isBlizzard
              ? 1.0
              : isSleet
                ? 0.85
                : state.weather === 'fog'
                  ? 0.72
                  : 0.90
        flakeUniforms.uOpacity.value = snowDensityFade * prepDim
        for (let i = 0; i < activeFlakes; i++) {
          const sp = flakeSeeds[i]
          const isNear = !isSleet && i < NEAR_FLAKE_COUNT
          const spanXZ = isNear ? 10.5 : 28.0
          const halfXZ = spanXZ * 0.5
          const spanY = isNear ? 7.5 : 15.0
          const halfY = spanY * 0.5

          const fallMult = isBlizzard ? 2.45 : isSleet ? 1.55 : isNear ? 1.15 : 1.0
          const swirlX = Math.sin(elapsedSec * sp.swirlFreq + sp.phase) * sp.swirlAmp * (isBlizzard ? 1.3 : 1.0)
          const swirlZ = Math.cos(elapsedSec * sp.swirlFreq * 0.83 + sp.phase * 1.3) * sp.swirlAmp * 0.72
          const px = posMod(sp.ox + elapsedSec * windDriftX * (isBlizzard ? 0.88 : 0.34) + swirlX + halfXZ, spanXZ) - halfXZ
          const py = halfY - posMod(elapsedSec * sp.speed * fallMult + sp.phase * 2.5, spanY)
          const pz = posMod(sp.oz + elapsedSec * windDriftX * (isBlizzard ? 0.24 : 0.11) + swirlZ + halfXZ, spanXZ) - halfXZ

          const hFrac = (py + halfY) / spanY
          const hFade = smoothstep(0.0, 0.14, hFrac) * smoothstep(1.0, 0.86, hFrac)
          const camDist = Math.hypot(px, py, pz)
          const nearClipFade = smoothstep(0.55, 1.35, camDist)
          const sizeScale = isSleet
            ? lerpNum(0.075, 0.135, (i % 10) / 9)
            : isBlizzard && isNear
              ? sp.size * 1.12
              : sp.size

          dummy.position.set(camera.position.x + px, camera.position.y + py, camera.position.z + pz)
          tmpQSpin.setFromAxisAngle(zAxis, sp.phase + elapsedSec * sp.spin)
          tmpQBillboard.copy(camera.quaternion).multiply(tmpQSpin)
          dummy.quaternion.copy(tmpQBillboard)
          dummy.scale.set(sizeScale, sizeScale, 1)
          dummy.updateMatrix()
          flakeInst.setMatrixAt(i, dummy.matrix)
          flakeAlphas[i] = (isSleet ? 0.54 : sp.baseAlpha) * hFade * nearClipFade
        }
        flakeInst.instanceMatrix.needsUpdate = true
        flakeAlphaAttr.needsUpdate = true
      }

      // Streak layer (rain: 230 fine slanted; sleet: 230 rain streaks; blizzard: 120 low ground-drift)
      let activeStreaks = 0
      if (isRain || isSleet) activeStreaks = MAX_STREAK_INSTANCES
      else if (isBlizzard) activeStreaks = BLIZZARD_DRIFT_COUNT

      streakInst.visible = activeStreaks > 0
      streakInst.count = activeStreaks
      if (activeStreaks > 0) {
        if (isBlizzard) {
          streakUniforms.uColor.value.setRGB(0.95 * dayTint, 0.97 * dayTint, 1.0 * dayTint)
          streakUniforms.uOpacity.value = 0.58 * prepDim
          const driftSpan = 22.0
          const halfDrift = driftSpan * 0.5
          tmpQSlant.setFromAxisAngle(zAxis, -1.42) // ~81 deg horizontal ridge-skimming drift
          for (let i = 0; i < activeStreaks; i++) {
            const sp = streakSeeds[i]
            const px = posMod(sp.ox + elapsedSec * windDriftX * 1.42 + halfDrift, driftSpan) - halfDrift
            const pz = posMod(sp.oz + elapsedSec * windDriftX * 0.28 + halfDrift, driftSpan) - halfDrift
            const wx = camera.position.x + px
            const wz = camera.position.z + pz
            const groundY = sampleTerrainHeight(wx, wz)
            const py = groundY + sp.driftBaseY + Math.sin(elapsedSec * 2.4 + sp.phase) * 0.08
            const camDist = Math.hypot(px, py - camera.position.y, pz)
            const edgeFade = smoothstep(0.6, 1.8, camDist) * (1 - smoothstep(8.0, 12.0, Math.abs(px)))
            dummy.position.set(wx, py, wz)
            dummy.quaternion.copy(tmpQYaw).multiply(tmpQSlant)
            dummy.scale.set(5.2 + (i % 4) * 0.85, 3.1 * sp.len, 1)
            dummy.updateMatrix()
            streakInst.setMatrixAt(i, dummy.matrix)
            streakAlphas[i] = lerpNum(0.32, 0.56, (i % 5) / 4) * edgeFade
          }
        } else {
          const rainOp = lerpNum(0.35, 0.50, windNorm)
          streakUniforms.uColor.value.setRGB(0.88 * dayTint, 0.93 * dayTint, 0.99 * dayTint)
          streakUniforms.uOpacity.value = (isSleet ? rainOp * 0.88 : rainOp) * prepDim
          const spanXZ = 22.0
          const halfXZ = spanXZ * 0.5
          const spanY = 14.0
          const halfY = spanY * 0.5
          tmpQSlant.setFromAxisAngle(zAxis, -windSlantRad)
          const fallSpeedMult = isSleet ? 0.72 : 1.0
          for (let i = 0; i < activeStreaks; i++) {
            const sp = streakSeeds[i]
            const px = posMod(sp.ox + elapsedSec * windDriftX * 0.55 + halfXZ, spanXZ) - halfXZ
            const py = halfY - posMod(elapsedSec * sp.speed * fallSpeedMult + sp.phase * 3.0, spanY)
            const pz = posMod(sp.oz + elapsedSec * windDriftX * 0.16 + halfXZ, spanXZ) - halfXZ
            const hFrac = (py + halfY) / spanY
            const hFade = smoothstep(0.0, 0.10, hFrac) * smoothstep(1.0, 0.90, hFrac)
            const camDist = Math.hypot(px, py, pz)
            dummy.position.set(camera.position.x + px, camera.position.y + py, camera.position.z + pz)
            dummy.quaternion.copy(tmpQYaw).multiply(tmpQSlant)
            dummy.scale.set(1.0, sp.len, 1)
            dummy.updateMatrix()
            streakInst.setMatrixAt(i, dummy.matrix)
            streakAlphas[i] = hFade * smoothstep(0.55, 1.35, camDist)
          }
        }
        streakInst.instanceMatrix.needsUpdate = true
        streakAlphaAttr.needsUpdate = true
      }

      // Update shared-texture 24-instance steam/spark/dust/droplet pool
      let activeSteam = 0
      for (let i = 0; i < STEAM_POOL_SIZE; i++) {
        const p = steamPool[i]
        if (!p.active) continue
        if (!paused) {
          p.age += dtSec
          if (p.age >= p.life) {
            p.active = false
            continue
          }
          p.x += p.vx * dtSec
          p.y += p.vy * dtSec
          p.z += p.vz * dtSec
          p.rot += p.vrot * dtSec
        }
        const t = clampNum(p.age / p.life, 0, 1)
        const scale = lerpNum(p.s0, p.s1, smoothstep(0, 1, t))
        const alpha = p.alpha * smoothstep(0.0, 0.18, t) * (1 - smoothstep(0.32, 1.0, t))
        dummy.position.set(p.x, p.y, p.z)
        tmpQSpin.setFromAxisAngle(zAxis, p.rot)
        tmpQBillboard.copy(camera.quaternion).multiply(tmpQSpin)
        dummy.quaternion.copy(tmpQBillboard)
        dummy.scale.set(scale, scale, 1)
        dummy.updateMatrix()
        steamInst.setMatrixAt(activeSteam, dummy.matrix)
        steamAlphas[activeSteam] = alpha
        steamColors[activeSteam * 3] = p.r
        steamColors[activeSteam * 3 + 1] = p.g
        steamColors[activeSteam * 3 + 2] = p.b
        activeSteam++
      }
      steamInst.visible = activeSteam > 0
      steamInst.count = activeSteam
      if (activeSteam > 0) {
        steamInst.instanceMatrix.needsUpdate = true
        steamAlphaAttr.needsUpdate = true
        steamColorAttr.needsUpdate = true
      }

      renderer.render(scene, camera)
    })

    return {
      THREE,
      setSize(info: CanvasInfo) {
        if (disposed) return
        const nextW = Math.max(1, info.width)
        const nextH = Math.max(1, info.height)
        THREE.setDisplaySize({
          width: nextW,
          height: nextH,
          left: info.left ?? 0,
          top: info.top ?? 0,
        })
        camera.aspect = nextW / nextH
        camera.updateProjectionMatrix()
        renderer.setSize(nextW, nextH, false)
      },
      dispose() {
        if (disposed) return
        disposed = true
        renderer.setAnimationLoop(null)
        for (const inst of insts) inst.dispose()
        for (const g of geos) g.dispose()
        for (const m of mats) m.dispose()
        for (const t of texs) t.dispose()
        renderer.dispose()
        THREE.dispose()
      },
    }
  } catch (error) {
    for (const inst of insts) inst.dispose()
    for (const g of geos) g.dispose()
    for (const m of mats) m.dispose()
    for (const t of texs) t.dispose()
    THREE.dispose()
    throw error
  }
}
