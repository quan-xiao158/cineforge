import {
  createScopedThreejs,
  type MiniappCanvas,
  type MiniappRuntimeApi,
} from '@open-dy/threejs'
import {
  getCaveMap,
  type CaveCurrentZone,
  type CaveMapDef,
  type CaveTunnel,
  type Vec3,
} from '@/game/cave-maps'
import type { DiveState, PlacedArrow } from '@/game/dive-engine'

export interface CanvasInfo {
  height: number
  left?: number
  node: MiniappCanvas
  top?: number
  width: number
}

export interface CaveThreeOptions {
  getState: () => DiveState
  getPhase: () => 'prep' | 'diving' | 'summary'
  getPaused: () => boolean
  onTick: (dtSec: number, nowMs: number) => void
  initialMap?: CaveMapDef
}

export interface CaveThreeHandle {
  THREE: ReturnType<typeof createScopedThreejs>
  setSize: (info: CanvasInfo) => void
  setMap: (map: CaveMapDef) => void
  dispose: () => void
}

type ThreeNS = ReturnType<typeof createScopedThreejs>

interface ParticleSpec {
  ox: number
  oy: number
  oz: number
  speed: number
  phase: number
  scale: number
  isBubble: boolean
}

interface CurrentStreamState {
  inst: InstanceType<ThreeNS['InstancedMesh']>
  zone: CaveCurrentZone
  dirX: number
  dirY: number
  dirZ: number
  speed: number
  seeds: Array<{ u: number; v: number; w: number; rate: number; lenScale: number }>
  quat: InstanceType<ThreeNS['Quaternion']>
}

interface ExitBubbleSeed {
  angle: number
  radius: number
  offset: number
  speed: number
  scale: number
  phase: number
}

interface MapSceneBundle {
  mapId: string
  group: InstanceType<ThreeNS['Group']>
  geometries: Array<{ dispose: () => void }>
  materials: Array<{ dispose: () => void }>
  instancedMeshes: Array<{ dispose: () => void }>
  ghostLineGroup: InstanceType<ThreeNS['Group']> | null
  cacheGroup: InstanceType<ThreeNS['Group']> | null
  cacheLight: InstanceType<ThreeNS['PointLight']> | null
  exitArchInner: InstanceType<ThreeNS['Mesh']>
  exitArchOuter: InstanceType<ThreeNS['Mesh']>
  skylightRim: InstanceType<ThreeNS['Mesh']>
  exitOuterBeamMat: InstanceType<ThreeNS['MeshBasicMaterial']>
  exitPortalLight: InstanceType<ThreeNS['PointLight']>
  exitBubbleInst: InstanceType<ThreeNS['InstancedMesh']>
  exitBubbleSeeds: ExitBubbleSeed[]
  exitFloorLocalY: number
  exitSpanY: number
  skylightLights: Array<{ light: InstanceType<ThreeNS['PointLight']>; base: number; phase: number }>
  sulfideMesh: InstanceType<ThreeNS['Mesh']> | null
  sulfideMat: InstanceType<ThreeNS['MeshBasicMaterial']> | null
  sulfideBaseY: number
  currentStreams: CurrentStreamState[]
  clearFogHex: number
  siltFogHex: number
  clearBgHex: number
  siltBgHex: number
  prepStart: Vec3
  prepLookAt: Vec3
}

const TUNNEL_SUBDIVS = 3
const TUNNEL_RADIAL_SEGS = 22
const PARTICLE_COUNT = 240
const BURST_BUBBLE_COUNT = 32
const EXIT_BUBBLE_COUNT = 36
const CURRENT_STREAKS_PER_ZONE = 24

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function hexToInt(hex: string): number {
  const clean = hex.replace('#', '')
  const parsed = parseInt(clean, 16)
  return Number.isFinite(parsed) ? parsed : 0x020608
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

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period
  const y = ((iy % period) + period) % period
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function periodicNoise2D(u: number, v: number, period: number, seed: number): number {
  const x = u * period
  const y = v * period
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)

  const n00 = hash2D(x0, y0, period, seed)
  const n10 = hash2D(x0 + 1, y0, period, seed)
  const n01 = hash2D(x0, y0 + 1, period, seed)
  const n11 = hash2D(x0 + 1, y0 + 1, period, seed)

  const nx0 = n00 + (n10 - n00) * sx
  const nx1 = n01 + (n11 - n01) * sx
  return nx0 + (nx1 - nx0) * sy
}

function createLimestoneTextures(THREE: ThreeNS) {
  const size = 128
  const diffData = new Uint8Array(size * size * 4)
  const bumpData = new Uint8Array(size * size * 4)

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const strata =
        0.5 +
        0.5 *
          Math.sin(
            v * Math.PI * 10 +
              periodicNoise2D(u, v, 4, 17) * 2.8 +
              periodicNoise2D(u, v, 8, 29) * 1.1,
          )
      const n1 = periodicNoise2D(u, v, 6, 41)
      const n2 = periodicNoise2D(u, v, 14, 73)
      const n3 = periodicNoise2D(u, v, 28, 109)
      const fbm = n1 * 0.52 + n2 * 0.31 + n3 * 0.17

      const crackWave = Math.abs(Math.sin((u * 3 + n1 * 0.75) * Math.PI * 2))
      const crack = crackWave < 0.08 ? 0.52 : 1.0
      const pitting = n3 < 0.24 ? 0.72 : 1.0

      const base = (0.4 + fbm * 0.38 + strata * 0.16) * crack * pitting
      const wetTint = 0.9 + n2 * 0.2
      const ochreMix = Math.max(0, n1 - 0.55) * 0.38

      const r = clampNum(Math.round((base * 130 + ochreMix * 32) * wetTint), 24, 224)
      const g = clampNum(Math.round((base * 134 + ochreMix * 20) * wetTint), 26, 226)
      const b = clampNum(Math.round((base * 132 - ochreMix * 6) * wetTint), 26, 222)

      const idx = (y * size + x) * 4
      diffData[idx] = r
      diffData[idx + 1] = g
      diffData[idx + 2] = b
      diffData[idx + 3] = 255

      const bump = clampNum(
        Math.round((0.18 + fbm * 0.58 + strata * 0.24) * crack * pitting * 255),
        0,
        255,
      )
      bumpData[idx] = bump
      bumpData[idx + 1] = bump
      bumpData[idx + 2] = bump
      bumpData[idx + 3] = 255
    }
  }

  const diffuse = new THREE.DataTexture(diffData, size, size, THREE.RGBAFormat)
  diffuse.wrapS = THREE.RepeatWrapping
  diffuse.wrapT = THREE.RepeatWrapping
  diffuse.magFilter = THREE.LinearFilter
  diffuse.minFilter = THREE.LinearMipmapLinearFilter
  diffuse.generateMipmaps = true
  diffuse.colorSpace = THREE.SRGBColorSpace
  diffuse.needsUpdate = true

  const bump = new THREE.DataTexture(bumpData, size, size, THREE.RGBAFormat)
  bump.wrapS = THREE.RepeatWrapping
  bump.wrapT = THREE.RepeatWrapping
  bump.magFilter = THREE.LinearFilter
  bump.minFilter = THREE.LinearMipmapLinearFilter
  bump.generateMipmaps = true
  bump.colorSpace = THREE.NoColorSpace
  bump.needsUpdate = true

  return { diffuse, bump }
}

function createBeamGradientTexture(THREE: ThreeNS) {
  const w = 8
  const h = 64
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1)
    // Three.js alphaMap reads RGB (green); DataTexture has flipY=false so v=0 is bottom.
    const alpha = Math.round(Math.pow(1 - v, 1.65) * 255)
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4
      data[idx] = alpha
      data[idx + 1] = alpha
      data[idx + 2] = alpha
      data[idx + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

function getNormalizedRockTint(themeRgb: [number, number, number]): [number, number, number] {
  const peak = Math.max(themeRgb[0], themeRgb[1], themeRgb[2], 0.4)
  const scale = 0.88 / peak
  return [
    clampNum(themeRgb[0] * scale, 0.35, 1.0),
    clampNum(themeRgb[1] * scale, 0.35, 1.0),
    clampNum(themeRgb[2] * scale, 0.35, 1.0),
  ]
}

function getZoneTint(zoneId: string, base: [number, number, number]): [number, number, number] {
  let mod: [number, number, number] = [1.0, 1.0, 1.0]
  if (zoneId === 'squeeze' || zoneId === 'dead_end' || zoneId === 'blind_siphon') {
    mod = [0.95, 0.84, 0.74]
  } else if (zoneId === 'pauley_silt') {
    mod = [1.04, 0.9, 0.68]
  } else if (zoneId === 'cathedral' || zoneId === 'second_eye' || zoneId === 'south_tiankeng') {
    mod = [0.92, 1.08, 1.15]
  } else if (zoneId === 'el_pit' || zoneId === 'el_pit_alcove') {
    mod = [0.85, 1.02, 0.96]
  } else if (zoneId === 'north_shaft_down' || zoneId === 'south_shaft_up') {
    mod = [0.88, 0.96, 1.06]
  }
  return [base[0] * mod[0], base[1] * mod[1], base[2] * mod[2]]
}

function isInsideOtherTunnel(
  x: number,
  y: number,
  z: number,
  ownTunnelId: string,
  tunnels: CaveTunnel[],
): boolean {
  for (let ti = 0; ti < tunnels.length; ti++) {
    const t = tunnels[ti]
    if (t.id === ownTunnelId) continue
    for (let si = 0; si < t.nodes.length - 1; si++) {
      const a = t.nodes[si]
      const b = t.nodes[si + 1]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dz = b.z - a.z
      const lenSq = dx * dx + dy * dy + dz * dz
      if (lenSq < 1e-6) continue
      const u = ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / lenSq
      if (u < 0 || u > 1) continue
      const ax = a.x + dx * u
      const az = a.z + dz * u
      const rx = a.rx + (b.rx - a.rx) * u
      const ceilY = a.ceilY + (b.ceilY - a.ceilY) * u
      const floorY = a.floorY + (b.floorY - a.floorY) * u
      const dist = Math.hypot(x - ax, z - az)
      if (dist < rx * 0.97 && y > floorY + 0.04 && y < ceilY - 0.04) {
        return true
      }
    }
  }
  return false
}

function findFloorCeilAt(pos: Vec3, map: CaveMapDef): { floorY: number; ceilY: number } {
  let bestDist = Infinity
  let bestFloor = pos.y - 2.6
  let bestCeil = pos.y + 3.4
  for (const tunnel of map.tunnels) {
    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const a = tunnel.nodes[i]
      const b = tunnel.nodes[i + 1]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dz = b.z - a.z
      const lenSq = dx * dx + dy * dy + dz * dz
      const u =
        lenSq > 1e-6
          ? clampNum(((pos.x - a.x) * dx + (pos.y - a.y) * dy + (pos.z - a.z) * dz) / lenSq, 0, 1)
          : 0
      const d = Math.hypot(pos.x - (a.x + dx * u), pos.y - (a.y + dy * u), pos.z - (a.z + dz * u))
      if (d < bestDist) {
        bestDist = d
        bestFloor = a.floorY + (b.floorY - a.floorY) * u
        bestCeil = a.ceilY + (b.ceilY - a.ceilY) * u
      }
    }
  }
  return { floorY: bestFloor, ceilY: bestCeil }
}

interface ResampledRing {
  x: number
  y: number
  z: number
  rx: number
  ceilY: number
  floorY: number
  arc: number
}

function resampleTunnelNodes(tunnel: CaveTunnel): ResampledRing[] {
  const rings: ResampledRing[] = []
  let arc = 0
  for (let i = 0; i < tunnel.nodes.length - 1; i++) {
    const a = tunnel.nodes[i]
    const b = tunnel.nodes[i + 1]
    const segLen = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    const steps = i === tunnel.nodes.length - 2 ? TUNNEL_SUBDIVS + 1 : TUNNEL_SUBDIVS
    for (let s = 0; s < steps; s++) {
      const f = s / TUNNEL_SUBDIVS
      rings.push({
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        z: a.z + (b.z - a.z) * f,
        rx: a.rx + (b.rx - a.rx) * f,
        ceilY: a.ceilY + (b.ceilY - a.ceilY) * f,
        floorY: a.floorY + (b.floorY - a.floorY) * f,
        arc: arc + segLen * f,
      })
    }
    arc += segLen
  }
  return rings
}

function rockNoise3D(x: number, y: number, z: number): number {
  const w1 = Math.sin(x * 0.72 + z * 0.58 + y * 1.15)
  const w2 = Math.cos(z * 1.24 - x * 0.91 + y * 0.85)
  const w3 = Math.sin(x * 1.95 - z * 1.62 + Math.cos(y * 1.4))
  return w1 * 0.5 + w2 * 0.34 + w3 * 0.16
}

function isEndpointNearOtherTunnel(
  node: { x: number; y: number; z: number },
  ownTunnelId: string,
  tunnels: CaveTunnel[],
): boolean {
  for (const t of tunnels) {
    if (t.id === ownTunnelId) continue
    for (const other of t.nodes) {
      if (Math.hypot(node.x - other.x, node.y - other.y, node.z - other.z) < 1.25) {
        return true
      }
    }
  }
  return false
}

function buildCaveShellGeometry(THREE: ThreeNS, map: CaveMapDef) {
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []

  const ringVerts = TUNNEL_RADIAL_SEGS + 1
  const baseRockTint = getNormalizedRockTint(map.theme.rockRgb)

  const addCapFan = (
    ringStartOffset: number,
    centerX: number,
    centerY: number,
    centerZ: number,
    uCenter: number,
    vCenter: number,
    tint: [number, number, number],
    reverseWinding: boolean,
  ) => {
    const centerIdx = positions.length / 3
    positions.push(centerX, centerY, centerZ)
    uvs.push(uCenter, vCenter)
    colors.push(tint[0] * 0.56, tint[1] * 0.56, tint[2] * 0.56)

    for (let j = 0; j < TUNNEL_RADIAL_SEGS; j++) {
      const i0 = ringStartOffset + j
      const i1 = ringStartOffset + j + 1
      if (reverseWinding) {
        indices.push(centerIdx, i1, i0)
      } else {
        indices.push(centerIdx, i0, i1)
      }
    }
  }

  for (let ti = 0; ti < map.tunnels.length; ti++) {
    const tunnel = map.tunnels[ti]
    const rings = resampleTunnelNodes(tunnel)
    const tint = getZoneTint(tunnel.zoneId, baseRockTint)
    const baseVertex = positions.length / 3
    const ringWorldX: number[] = []
    const ringWorldY: number[] = []
    const ringWorldZ: number[] = []
    const ringFrames: Array<{
      tx: number
      ty: number
      tz: number
      rx: number
      ry: number
      rz: number
      ux: number
      uy: number
      uz: number
    }> = []

    for (let i = 0; i < rings.length; i++) {
      const prev = rings[Math.max(0, i - 1)]
      const next = rings[Math.min(rings.length - 1, i + 1)]
      const dx = next.x - prev.x
      const dy = next.y - prev.y
      const dz = next.z - prev.z
      const len = Math.max(Math.hypot(dx, dy, dz), 1e-5)
      const tx = dx / len
      const ty = dy / len
      const tz = dz / len

      // Stable 3D frame: handles horizontal caves, 45-52° shafts, and near-vertical chutes with zero NaN.
      const refX = 0
      const refY = Math.abs(ty) > 0.92 ? 0 : 1
      const refZ = Math.abs(ty) > 0.92 ? -1 : 0
      let rix = ty * refZ - tz * refY
      let riy = tz * refX - tx * refZ
      let riz = tx * refY - ty * refX
      const rLen = Math.max(Math.hypot(rix, riy, riz), 1e-5)
      rix /= rLen
      riy /= rLen
      riz /= rLen

      let ux = riy * tz - riz * ty
      let uy = riz * tx - rix * tz
      let uz = rix * ty - riy * tx
      const uLen = Math.max(Math.hypot(ux, uy, uz), 1e-5)
      ux /= uLen
      uy /= uLen
      uz /= uLen

      ringFrames.push({ tx, ty, tz, rx: rix, ry: riy, rz: riz, ux, uy, uz })
    }

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i]
      const f = ringFrames[i]
      const midY = (r.ceilY + r.floorY) * 0.5
      const halfH = (r.ceilY - r.floorY) * 0.5
      const uScale = Math.max(2, Math.round(r.rx * 1.45))
      const maxInR = Math.min(0.14, r.rx * 0.1)
      const maxInY = Math.min(0.09, halfH * 0.13)

      for (let j = 0; j <= TUNNEL_RADIAL_SEGS; j++) {
        const u = j / TUNNEL_RADIAL_SEGS
        const theta = u * Math.PI * 2
        const cosT = Math.cos(theta)
        const sinT = Math.sin(theta)

        const rawX = r.x + f.rx * r.rx * cosT + f.ux * halfH * sinT
        const rawY = midY + f.ry * r.rx * cosT + f.uy * halfH * sinT
        const rawZ = r.z + f.rz * r.rx * cosT + f.uz * halfH * sinT

        const n = rockNoise3D(rawX, rawY, rawZ)
        const ridge = Math.sin(theta * 5 + r.arc * 0.65) * 0.35 + n * 0.65
        const dScale = ridge >= 0 ? Math.min(0.32, r.rx * 0.16) : Math.min(maxInR, maxInY)
        const disp = ridge * dScale

        const outX = f.rx * cosT + f.ux * sinT
        const outY = f.ry * cosT + f.uy * sinT
        const outZ = f.rz * cosT + f.uz * sinT

        const vx = rawX + outX * disp
        const vy = rawY + outY * disp
        const vz = rawZ + outZ * disp

        positions.push(vx, vy, vz)
        uvs.push(u * uScale, r.arc * 0.42)

        ringWorldX.push(vx)
        ringWorldY.push(vy)
        ringWorldZ.push(vz)

        const floorAO = sinT < -0.5 ? 0.58 + (sinT + 1) * 0.5 : 1.0
        const ceilAO = sinT > 0.62 ? 0.72 + (1 - sinT) * 0.4 : 1.0
        const creviceAO = ridge < 0 ? 0.74 + (ridge + 1) * 0.24 : 0.94 + ridge * 0.08
        const entranceDist = Math.hypot(
          r.x - map.startPos.x,
          r.y - map.startPos.y,
          r.z - map.startPos.z,
        )
        const entranceBoost = entranceDist < 7 ? 1.0 + (7 - entranceDist) * 0.07 : 1.0
        const ao = clampNum(floorAO * ceilAO * creviceAO * entranceBoost, 0.36, 1.38)
        colors.push(
          clampNum(tint[0] * ao, 0, 1.15),
          clampNum(tint[1] * ao, 0, 1.15),
          clampNum(tint[2] * ao, 0, 1.15),
        )
      }
    }

    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < TUNNEL_RADIAL_SEGS; j++) {
        const localA = i * ringVerts + j
        const localB = localA + 1
        const localC = (i + 1) * ringVerts + j
        const localD = localC + 1

        const cx =
          (ringWorldX[localA] + ringWorldX[localB] + ringWorldX[localC] + ringWorldX[localD]) * 0.25
        const cy =
          (ringWorldY[localA] + ringWorldY[localB] + ringWorldY[localC] + ringWorldY[localD]) * 0.25
        const cz =
          (ringWorldZ[localA] + ringWorldZ[localB] + ringWorldZ[localC] + ringWorldZ[localD]) * 0.25

        if (isInsideOtherTunnel(cx, cy, cz, tunnel.id, map.tunnels)) {
          continue
        }

        const a = baseVertex + localA
        const b = baseVertex + localB
        const c = baseVertex + localC
        const d = baseVertex + localD

        // Inward-facing winding: dTheta x dS = up x T points inward for any 3D tangent.
        indices.push(a, b, d)
        indices.push(a, d, c)
      }
    }

    const startNode = tunnel.nodes[0]
    if (!isEndpointNearOtherTunnel(startNode, tunnel.id, map.tunnels)) {
      const r0 = rings[0]
      const f0 = ringFrames[0]
      addCapFan(
        baseVertex,
        r0.x - f0.tx * 2.1,
        (r0.ceilY + r0.floorY) * 0.5 - f0.ty * 2.1,
        r0.z - f0.tz * 2.1,
        1.0,
        -0.4,
        tint,
        true,
      )
    }

    const endNode = tunnel.nodes[tunnel.nodes.length - 1]
    if (!isEndpointNearOtherTunnel(endNode, tunnel.id, map.tunnels)) {
      const lastIdx = rings.length - 1
      const rl = rings[lastIdx]
      const fl = ringFrames[lastIdx]
      const push = rl.rx >= 4.2 ? 3.2 : 1.4
      addCapFan(
        baseVertex + lastIdx * ringVerts,
        rl.x + fl.tx * push,
        (rl.ceilY + rl.floorY) * 0.5 + fl.ty * push,
        rl.z + fl.tz * push,
        1.0,
        rl.arc * 0.42 + 0.6,
        tint,
        false,
      )
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(new THREE.Uint16BufferAttribute(indices, 1))
  geo.computeVertexNormals()
  return geo
}

function buildDeformedRockGeo(
  THREE: ThreeNS,
  radius: number,
  detail: number,
  seed: number,
  squashY: number,
) {
  const geo = new THREE.IcosahedronGeometry(radius, detail)
  const pos = geo.attributes.position as {
    count: number
    getX: (i: number) => number
    getY: (i: number) => number
    getZ: (i: number) => number
    setXYZ: (i: number, x: number, y: number, z: number) => void
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const n =
      0.84 +
      0.16 * Math.sin(x * 3.1 + seed) +
      0.14 * Math.cos(z * 2.7 - y * 2.4 + seed * 1.7)
    pos.setXYZ(i, x * n, y * n * squashY, z * n)
  }
  geo.computeVertexNormals()
  return geo
}

function buildSpeleothemGeo(THREE: ThreeNS, topR: number, bottomR: number, height: number, seed: number) {
  const geo = new THREE.CylinderGeometry(topR, bottomR, height, 7, 3)
  const pos = geo.attributes.position as {
    count: number
    getX: (i: number) => number
    getY: (i: number) => number
    getZ: (i: number) => number
    setXYZ: (i: number, x: number, y: number, z: number) => void
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const wobble = 0.85 + 0.2 * Math.sin(y * 3.8 + x * 4.2 + seed)
    pos.setXYZ(i, x * wobble, y, z * wobble)
  }
  geo.computeVertexNormals()
  return geo
}

function buildArrowGeometry(THREE: ThreeNS) {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0.14)
  shape.lineTo(-0.085, -0.08)
  shape.lineTo(0, -0.035)
  shape.lineTo(0.085, -0.08)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: false,
  })
  geo.center()
  // Lay flat in XZ with tip pointing toward -Z to match dive-engine yaw convention.
  geo.rotateX(-Math.PI / 2)
  return geo
}

function buildMapScene(
  THREE: ThreeNS,
  map: CaveMapDef,
  rockDiffuse: InstanceType<ThreeNS['DataTexture']>,
  rockBump: InstanceType<ThreeNS['DataTexture']>,
  beamTex: InstanceType<ThreeNS['DataTexture']>,
): MapSceneBundle {
  const group = new THREE.Group()
  const geometries: Array<{ dispose: () => void }> = []
  const materials: Array<{ dispose: () => void }> = []
  const instancedMeshes: Array<{ dispose: () => void }> = []

  const trackGeo = <T extends { dispose: () => void }>(g: T): T => {
    geometries.push(g)
    return g
  }
  const trackMat = <T extends { dispose: () => void }>(m: T): T => {
    materials.push(m)
    return m
  }
  const trackInst = <T extends { dispose: () => void }>(inst: T): T => {
    instancedMeshes.push(inst)
    return inst
  }

  const rng = makeRng(
    20261226 + map.id.charCodeAt(0) * 131 + map.id.charCodeAt(map.id.length - 1) * 977,
  )
  const dummy = new THREE.Object3D()
  const baseRockTint = getNormalizedRockTint(map.theme.rockRgb)

  // Organic limestone tunnel shell (1 draw call)
  const caveShellGeo = trackGeo(buildCaveShellGeometry(THREE, map))
  const caveShellMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rockDiffuse,
      bumpMap: rockBump,
      bumpScale: 0.14,
      roughness: 0.68,
      metalness: 0.08,
      vertexColors: true,
      side: THREE.FrontSide,
    }),
  )
  group.add(new THREE.Mesh(caveShellGeo, caveShellMat))

  // Shared rock feature material tinted to cave theme
  const rockColor = new THREE.Color(baseRockTint[0], baseRockTint[1], baseRockTint[2])
  const rockFeatureMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rockDiffuse,
      bumpMap: rockBump,
      bumpScale: 0.12,
      color: rockColor,
      roughness: 0.72,
      metalness: 0.06,
    }),
  )

  // Validated bifurcation divider pillars for Clarksville layout
  if (map.id === 'clarksville') {
    const pillarGeo = trackGeo(buildDeformedRockGeo(THREE, 1.0, 2, 11.3, 1.7))
    const pillarSpecs = [
      { x: 0.0, y: 0.0, z: -19.6, sx: 0.85, sy: 1.55, sz: 0.95 },
      { x: 11.8, y: 0.0, z: -29.8, sx: 0.72, sy: 1.25, sz: 0.72 },
      { x: 4.6, y: 0.1, z: -61.0, sx: 0.75, sy: 1.4, sz: 0.75 },
    ]
    for (const ps of pillarSpecs) {
      const m = new THREE.Mesh(pillarGeo, rockFeatureMat)
      m.position.set(ps.x, ps.y, ps.z)
      m.scale.set(ps.sx, ps.sy, ps.sz)
      group.add(m)
    }
  }

  // InstancedMesh speleothems & boulders (stalactites strictly vertical along -Y)
  const stalactiteTransforms: Array<{
    x: number
    y: number
    z: number
    sx: number
    sy: number
    sz: number
    ry: number
  }> = []
  const stalagmiteTransforms: Array<{
    x: number
    y: number
    z: number
    sx: number
    sy: number
    sz: number
    ry: number
  }> = []
  const boulderTransforms: Array<{
    x: number
    y: number
    z: number
    sx: number
    sy: number
    sz: number
    ry: number
    rx: number
  }> = []

  for (const tunnel of map.tunnels) {
    const isHall = tunnel.nodes.some((n) => n.rx >= 4.2)
    const isTight = tunnel.squeezeFactor >= 0.65
    const isDeadEnd = Boolean(tunnel.isDeadEnd)
    const perSegStalactites = isHall ? 12 : isTight ? 3 : 6
    const perSegStalagmites = isHall ? 9 : isTight ? 1 : 3
    const perSegBoulders = isDeadEnd ? 8 : isHall ? 9 : 4

    for (let i = 0; i < tunnel.nodes.length - 1; i++) {
      const a = tunnel.nodes[i]
      const b = tunnel.nodes[i + 1]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dz = b.z - a.z
      const horizLen = Math.hypot(dx, dz)
      const isSteep = Math.abs(dy) > horizLen * 0.55
      const len = Math.max(horizLen, 1e-5)
      const rightX = horizLen > 1e-3 ? -dz / len : 1
      const rightZ = horizLen > 1e-3 ? dx / len : 0

      for (let k = 0; k < perSegStalactites; k++) {
        const t = 0.08 + rng() * 0.84
        const rx = a.rx + (b.rx - a.rx) * t
        const ceilY = a.ceilY + (b.ceilY - a.ceilY) * t
        const side = (rng() * 2 - 1) * rx * (isSteep ? 0.82 : isHall ? 0.78 : 0.68)
        const h = isHall
          ? 0.85 + rng() * 1.45
          : isTight
            ? 0.14 + rng() * 0.14
            : 0.32 + rng() * 0.58
        const rad = isHall ? 0.13 + rng() * 0.18 : 0.06 + rng() * 0.08
        stalactiteTransforms.push({
          x: a.x + dx * t + rightX * side,
          y: ceilY - h * 0.42,
          z: a.z + dz * t + rightZ * side,
          sx: rad,
          sy: h,
          sz: rad,
          ry: rng() * Math.PI * 2,
        })
      }

      if (!isSteep) {
        for (let k = 0; k < perSegStalagmites; k++) {
          const t = 0.1 + rng() * 0.8
          const rx = a.rx + (b.rx - a.rx) * t
          const floorY = a.floorY + (b.floorY - a.floorY) * t
          const sideSign = rng() < 0.5 ? -1 : 1
          const side = sideSign * rx * (0.58 + rng() * 0.26)
          const h = isHall ? 0.65 + rng() * 1.25 : 0.26 + rng() * 0.44
          const rad = isHall ? 0.17 + rng() * 0.2 : 0.09 + rng() * 0.1
          stalagmiteTransforms.push({
            x: a.x + dx * t + rightX * side,
            y: floorY + h * 0.42,
            z: a.z + dz * t + rightZ * side,
            sx: rad,
            sy: h,
            sz: rad,
            ry: rng() * Math.PI * 2,
          })
        }
      }

      for (let k = 0; k < perSegBoulders; k++) {
        const t = rng()
        const rx = a.rx + (b.rx - a.rx) * t
        const floorY = a.floorY + (b.floorY - a.floorY) * t
        const sideSign = rng() < 0.5 ? -1 : 1
        const side = sideSign * rx * (isSteep ? 0.62 + rng() * 0.22 : 0.3 + rng() * 0.5)
        const s = isDeadEnd ? 0.25 + rng() * 0.32 : 0.18 + rng() * 0.28
        boulderTransforms.push({
          x: a.x + dx * t + rightX * side,
          y: floorY + s * 0.16,
          z: a.z + dz * t + rightZ * side,
          sx: s * (1.0 + rng() * 0.55),
          sy: s * (0.45 + rng() * 0.42),
          sz: s * (1.0 + rng() * 0.55),
          ry: rng() * Math.PI * 2,
          rx: (rng() - 0.5) * 0.35,
        })
      }
    }
  }

  if (stalactiteTransforms.length > 0) {
    const stalactiteGeo = trackGeo(buildSpeleothemGeo(THREE, 1.0, 0.12, 1.0, 3.1))
    const stalactiteInst = trackInst(
      new THREE.InstancedMesh(stalactiteGeo, rockFeatureMat, stalactiteTransforms.length),
    )
    stalactiteTransforms.forEach((tr, idx) => {
      dummy.position.set(tr.x, tr.y, tr.z)
      dummy.rotation.set(0, tr.ry, 0)
      dummy.scale.set(tr.sx, tr.sy, tr.sz)
      dummy.updateMatrix()
      stalactiteInst.setMatrixAt(idx, dummy.matrix)
    })
    stalactiteInst.instanceMatrix.needsUpdate = true
    group.add(stalactiteInst)
  }

  if (stalagmiteTransforms.length > 0) {
    const stalagmiteGeo = trackGeo(buildSpeleothemGeo(THREE, 0.18, 1.0, 1.0, 8.7))
    const stalagmiteInst = trackInst(
      new THREE.InstancedMesh(stalagmiteGeo, rockFeatureMat, stalagmiteTransforms.length),
    )
    stalagmiteTransforms.forEach((tr, idx) => {
      dummy.position.set(tr.x, tr.y, tr.z)
      dummy.rotation.set(0, tr.ry, 0)
      dummy.scale.set(tr.sx, tr.sy, tr.sz)
      dummy.updateMatrix()
      stalagmiteInst.setMatrixAt(idx, dummy.matrix)
    })
    stalagmiteInst.instanceMatrix.needsUpdate = true
    group.add(stalagmiteInst)
  }

  if (boulderTransforms.length > 0) {
    const boulderGeo = trackGeo(buildDeformedRockGeo(THREE, 1.0, 1, 21.4, 0.72))
    const boulderInst = trackInst(
      new THREE.InstancedMesh(boulderGeo, rockFeatureMat, boulderTransforms.length),
    )
    boulderTransforms.forEach((tr, idx) => {
      dummy.position.set(tr.x, tr.y, tr.z)
      dummy.rotation.set(tr.rx, tr.ry, 0)
      dummy.scale.set(tr.sx, tr.sy, tr.sz)
      dummy.updateMatrix()
      boulderInst.setMatrixAt(idx, dummy.matrix)
    })
    boulderInst.instanceMatrix.needsUpdate = true
    group.add(boulderInst)
  }

  // Yellow cave guideline ropes
  const ropeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd530,
      emissive: 0x614a00,
      emissiveIntensity: 0.75,
      roughness: 0.55,
      metalness: 0.02,
    }),
  )
  for (const path of map.guidelinePaths) {
    if (path.length < 2) continue
    const pts = path.map((p) => new THREE.Vector3(p.x, p.y, p.z))
    const curve = new THREE.CatmullRomCurve3(pts)
    const ropeGeo = trackGeo(
      new THREE.TubeGeometry(curve, Math.max(18, path.length * 6), 0.024, 6, false),
    )
    group.add(new THREE.Mesh(ropeGeo, ropeMat))
  }

  // Junction tie-off rings
  const knotGeo = trackGeo(new THREE.TorusGeometry(0.085, 0.018, 6, 12))
  const knotMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb830,
      emissive: 0x704800,
      emissiveIntensity: 0.65,
      roughness: 0.5,
    }),
  )
  for (const j of map.junctions) {
    const knot = new THREE.Mesh(knotGeo, knotMat)
    knot.position.set(j.x + 0.15, j.y - 0.35, j.z)
    knot.rotation.set(Math.PI * 0.5, 0, 0)
    group.add(knot)
  }

  // Optional dead-end collapse rockpile
  if (map.deadEndRockPos) {
    const collapseGroup = new THREE.Group()
    collapseGroup.position.set(map.deadEndRockPos.x, map.deadEndRockPos.y, map.deadEndRockPos.z)
    const collapseRockGeo = trackGeo(buildDeformedRockGeo(THREE, 0.68, 1, 51.2, 0.85))
    const collapseMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: rockDiffuse,
        bumpMap: rockBump,
        bumpScale: 0.16,
        color: 0x5c4a39,
        roughness: 0.82,
      }),
    )
    for (let i = 0; i < 10; i++) {
      const rock = new THREE.Mesh(collapseRockGeo, collapseMat)
      const angle = (i / 10) * Math.PI * 2 + rng() * 0.4
      const dist = i < 4 ? rng() * 0.35 : 0.45 + rng() * 0.45
      rock.position.set(
        Math.cos(angle) * dist,
        -0.75 + (i % 4) * 0.48 + rng() * 0.14,
        Math.sin(angle) * dist * 0.8,
      )
      const s = 0.72 + rng() * 0.56
      rock.scale.set(s, s * (0.78 + rng() * 0.35), s)
      rock.rotation.set(rng() * 1.4, rng() * Math.PI * 2, rng() * 0.8)
      collapseGroup.add(rock)
    }
    group.add(collapseGroup)
  }

  // Optional tangled old nylon ghost line
  let ghostLineGroup: InstanceType<ThreeNS['Group']> | null = null
  if (map.ghostLinePos) {
    ghostLineGroup = new THREE.Group()
    ghostLineGroup.position.set(map.ghostLinePos.x, map.ghostLinePos.y, map.ghostLinePos.z)
    const ghostMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc9d0cb,
        emissive: 0x202a26,
        roughness: 0.65,
      }),
    )
    for (let k = 0; k < 4; k++) {
      const loopPts: InstanceType<ThreeNS['Vector3']>[] = []
      const count = 9
      for (let m = 0; m < count; m++) {
        const a = (m / count) * Math.PI * 2 + k * 0.9
        const r = 0.24 + 0.16 * Math.sin(a * 2 + k * 1.7)
        loopPts.push(
          new THREE.Vector3(
            Math.cos(a) * r + (k - 1.5) * 0.18,
            Math.sin(a * 1.5 + k) * 0.32 - 0.1,
            Math.sin(a) * r * 0.85,
          ),
        )
      }
      const loopCurve = new THREE.CatmullRomCurve3(loopPts, true)
      const loopGeo = trackGeo(new THREE.TubeGeometry(loopCurve, 22, 0.011, 5, true))
      ghostLineGroup.add(new THREE.Mesh(loopGeo, ghostMat))
    }
    group.add(ghostLineGroup)
  }

  // Optional side supply cache box
  let cacheGroup: InstanceType<ThreeNS['Group']> | null = null
  let cacheLight: InstanceType<ThreeNS['PointLight']> | null = null
  if (map.sideCachePos) {
    const cacheBounds = findFloorCeilAt(map.sideCachePos, map)
    cacheGroup = new THREE.Group()
    cacheGroup.position.set(
      map.sideCachePos.x,
      Math.max(cacheBounds.floorY + 0.45, map.sideCachePos.y - 1.0),
      map.sideCachePos.z,
    )
    const cacheBoxGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.34, 0.38))
    const cacheBoxMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6841c,
        emissive: 0x3b1f00,
        roughness: 0.42,
        metalness: 0.18,
      }),
    )
    cacheGroup.add(new THREE.Mesh(cacheBoxGeo, cacheBoxMat))
    const cacheLedGeo = trackGeo(new THREE.SphereGeometry(0.055, 8, 8))
    const cacheLedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffc852 }))
    const cacheLed = new THREE.Mesh(cacheLedGeo, cacheLedMat)
    cacheLed.position.set(0, 0.23, 0)
    cacheGroup.add(cacheLed)
    cacheLight = new THREE.PointLight(0xffaa38, 3.8, 5.5, 1.4)
    cacheLight.position.set(0, 0.35, 0)
    cacheGroup.add(cacheLight)
    group.add(cacheGroup)
  }

  // Skylight water shafts from ceiling (skip exit skylight which gets dedicated portal below)
  const skylightLights: Array<{
    light: InstanceType<ThreeNS['PointLight']>
    base: number
    phase: number
  }> = []
  for (let si = 0; si < map.skylights.length; si++) {
    const sk = map.skylights[si]
    if (Math.hypot(sk.x - map.exitPortalPos.x, sk.z - map.exitPortalPos.z) < 1.8) {
      continue
    }
    const skColor = hexToInt(sk.colorHex)
    const skBounds = findFloorCeilAt({ x: sk.x, y: sk.y - 1.5, z: sk.z }, map)
    const beamH = clampNum(sk.y - skBounds.floorY, 3.4, 7.0)
    const sg = new THREE.Group()
    sg.position.set(sk.x, sk.y, sk.z)

    const diskGeo = trackGeo(new THREE.CircleGeometry(sk.radius, 22))
    const diskMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: skColor,
        transparent: true,
        opacity: sk.isBlocked ? 0.38 : 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    const disk = new THREE.Mesh(diskGeo, diskMat)
    disk.rotation.x = Math.PI * 0.5
    sg.add(disk)

    const coneGeo = trackGeo(
      new THREE.CylinderGeometry(sk.radius * 1.55, sk.radius * 0.85, beamH, 16, 1, true),
    )
    const coneMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: skColor,
        alphaMap: beamTex,
        transparent: true,
        opacity: sk.isBlocked ? 0.14 : 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    const cone = new THREE.Mesh(coneGeo, coneMat)
    cone.position.set(0, -beamH * 0.5, 0)
    cone.rotation.x = Math.PI
    sg.add(cone)

    const skLight = new THREE.PointLight(skColor, sk.isBlocked ? 5.5 : 10.5, 14, 1.25)
    skLight.position.set(0, -1.0, 0)
    sg.add(skLight)
    skylightLights.push({ light: skLight, base: sk.isBlocked ? 5.5 : 10.5, phase: si * 1.3 })

    group.add(sg)
  }

  // Optional blocked false-exit rock plug (Peacock Springs Pothole Sink)
  if (map.falseExitPos) {
    const fg = new THREE.Group()
    fg.position.set(map.falseExitPos.x, map.falseExitPos.y, map.falseExitPos.z)
    const plugGeo = trackGeo(buildDeformedRockGeo(THREE, 0.85, 1, 77.1, 0.6))
    const plugMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: rockDiffuse,
        bumpMap: rockBump,
        color: 0x6b5b43,
        roughness: 0.85,
      }),
    )
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const b = new THREE.Mesh(plugGeo, plugMat)
      b.position.set(Math.cos(a) * 0.68, 0.6 + (i % 2) * 0.22, Math.sin(a) * 0.68)
      b.scale.set(0.95, 0.65, 0.95)
      fg.add(b)
    }
    const warnRingGeo = trackGeo(new THREE.TorusGeometry(1.45, 0.075, 8, 28))
    const warnRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.68,
      }),
    )
    const warnRing = new THREE.Mesh(warnRingGeo, warnRingMat)
    warnRing.position.set(0, 0.2, 0)
    warnRing.rotation.x = Math.PI * 0.5
    fg.add(warnRing)
    group.add(fg)
  }

  // Optional translucent milky sulfide cloud layer (Dos Ojos El Pit)
  let sulfideMesh: InstanceType<ThreeNS['Mesh']> | null = null
  let sulfideMat: InstanceType<ThreeNS['MeshBasicMaterial']> | null = null
  let sulfideBaseY = 0
  if (map.sulfideY !== null) {
    sulfideBaseY = map.sulfideY
    let sumX = 0
    let sumZ = 0
    let hits = 0
    for (const tunnel of map.tunnels) {
      for (const n of tunnel.nodes) {
        if (n.floorY < map.sulfideY && n.ceilY > map.sulfideY) {
          sumX += n.x
          sumZ += n.z
          hits++
        }
      }
    }
    const cx = hits > 0 ? sumX / hits : 0
    const cz = hits > 0 ? sumZ / hits : -50
    const sulfideGeo = trackGeo(new THREE.PlaneGeometry(18, 24, 1, 1))
    sulfideMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd4ebe4,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    sulfideMesh = new THREE.Mesh(sulfideGeo, sulfideMat)
    sulfideMesh.rotation.x = Math.PI * 0.5
    sulfideMesh.position.set(cx, sulfideBaseY, cz)
    group.add(sulfideMesh)
  }

  // High-speed streaking current zone particles
  const currentStreams: CurrentStreamState[] = []
  if (map.currentZones.length > 0) {
    const streakGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.02, 0.62))
    const streakMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x9cf0ff,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    )
    const forwardAxis = new THREE.Vector3(0, 0, 1)
    for (const zone of map.currentZones) {
      const speed = Math.max(0.4, Math.hypot(zone.force.x, zone.force.y, zone.force.z))
      const dirX = zone.force.x / speed
      const dirY = zone.force.y / speed
      const dirZ = zone.force.z / speed
      const quat = new THREE.Quaternion().setFromUnitVectors(
        forwardAxis,
        new THREE.Vector3(dirX, dirY, dirZ),
      )
      const inst = trackInst(
        new THREE.InstancedMesh(streakGeo, streakMat, CURRENT_STREAKS_PER_ZONE),
      )
      inst.frustumCulled = false
      const seeds = Array.from({ length: CURRENT_STREAKS_PER_ZONE }, () => ({
        u: (rng() - 0.5) * zone.radius * 1.15,
        v: (rng() - 0.5) * 2.2,
        w: rng(),
        rate: 0.45 + rng() * 0.55,
        lenScale: 0.75 + rng() * 1.0,
      }))
      group.add(inst)
      currentStreams.push({ inst, zone, dirX, dirY, dirZ, speed, seeds, quat })
    }
  }

  // Unmistakable sunlit water skylight exit portal at map.exitPortalPos
  const exitBounds = findFloorCeilAt(map.exitPortalPos, map)
  const exitTopLocalY = clampNum(exitBounds.ceilY - map.exitPortalPos.y - 0.45, 2.5, 3.8)
  const exitFloorLocalY = clampNum(exitBounds.floorY - map.exitPortalPos.y + 0.15, -3.5, -1.8)
  const exitSpanY = Math.max(4.0, exitTopLocalY - exitFloorLocalY)
  const shaftHex = hexToInt(map.theme.sunShaftHex)

  const exitPortalGroup = new THREE.Group()
  exitPortalGroup.position.set(map.exitPortalPos.x, map.exitPortalPos.y, map.exitPortalPos.z)

  const skylightSurfaceGeo = trackGeo(new THREE.CircleGeometry(2.6, 26))
  const skylightSurfaceMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc2fbff,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const skylightSurface = new THREE.Mesh(skylightSurfaceGeo, skylightSurfaceMat)
  skylightSurface.position.set(0, exitTopLocalY, 0)
  skylightSurface.rotation.x = Math.PI * 0.5
  exitPortalGroup.add(skylightSurface)

  const skylightRimGeo = trackGeo(new THREE.TorusGeometry(2.65, 0.11, 8, 32))
  const skylightRimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe8ffff,
      transparent: true,
      opacity: 0.92,
    }),
  )
  const skylightRim = new THREE.Mesh(skylightRimGeo, skylightRimMat)
  skylightRim.position.set(0, exitTopLocalY - 0.04, 0)
  skylightRim.rotation.x = Math.PI * 0.5
  exitPortalGroup.add(skylightRim)

  const exitOuterBeamGeo = trackGeo(new THREE.CylinderGeometry(4.0, 2.2, exitSpanY, 20, 1, true))
  const exitOuterBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: shaftHex,
      alphaMap: beamTex,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  const exitOuterBeam = new THREE.Mesh(exitOuterBeamGeo, exitOuterBeamMat)
  exitOuterBeam.position.set(0, (exitTopLocalY + exitFloorLocalY) * 0.5, 0)
  exitOuterBeam.rotation.x = Math.PI
  exitPortalGroup.add(exitOuterBeam)

  const exitInnerBeamGeo = trackGeo(
    new THREE.CylinderGeometry(2.15, 1.05, Math.max(3.6, exitSpanY - 0.35), 16, 1, true),
  )
  const exitInnerBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc8fcff,
      alphaMap: beamTex,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  const exitInnerBeam = new THREE.Mesh(exitInnerBeamGeo, exitInnerBeamMat)
  exitInnerBeam.position.set(0, (exitTopLocalY + exitFloorLocalY) * 0.5 + 0.15, 0)
  exitInnerBeam.rotation.x = Math.PI
  exitPortalGroup.add(exitInnerBeam)

  const exitArchOuterGeo = trackGeo(new THREE.TorusGeometry(2.35, 0.12, 8, 32))
  const exitArchOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: shaftHex,
      transparent: true,
      opacity: 0.72,
    }),
  )
  const exitArchOuter = new THREE.Mesh(exitArchOuterGeo, exitArchOuterMat)
  exitArchOuter.position.set(0, 0.25, 0.35)
  exitPortalGroup.add(exitArchOuter)

  const exitArchInnerGeo = trackGeo(new THREE.TorusGeometry(1.75, 0.055, 6, 28))
  const exitArchInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd6fcff,
      transparent: true,
      opacity: 0.85,
    }),
  )
  const exitArchInner = new THREE.Mesh(exitArchInnerGeo, exitArchInnerMat)
  exitArchInner.position.set(0, 0.25, 0.38)
  exitPortalGroup.add(exitArchInner)

  const exitBubbleGeo = trackGeo(new THREE.SphereGeometry(0.045, 5, 4))
  const exitBubbleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd9fbff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  )
  const exitBubbleInst = trackInst(
    new THREE.InstancedMesh(exitBubbleGeo, exitBubbleMat, EXIT_BUBBLE_COUNT),
  )
  exitBubbleInst.frustumCulled = false
  const exitBubbleSeeds: ExitBubbleSeed[] = Array.from({ length: EXIT_BUBBLE_COUNT }, () => ({
    angle: rng() * Math.PI * 2,
    radius: 0.25 + rng() * 1.95,
    offset: rng(),
    speed: 0.14 + rng() * 0.18,
    scale: 0.55 + rng() * 1.15,
    phase: rng() * Math.PI * 2,
  }))
  exitPortalGroup.add(exitBubbleInst)

  const exitPortalLight = new THREE.PointLight(shaftHex, 30.0, 28, 1.15)
  exitPortalLight.position.set(0, 1.2, 0.6)
  exitPortalGroup.add(exitPortalLight)
  group.add(exitPortalGroup)

  // Prep camera anchor overlooking tunnel 0
  const firstTunnel = map.tunnels[0]
  const n0 = firstTunnel?.nodes[0] ?? map.startPos
  const nLast = firstTunnel?.nodes[firstTunnel.nodes.length - 1] ?? { x: 0, y: 0, z: -14 }
  const lookDx = nLast.x - n0.x
  const lookDy = nLast.y - n0.y
  const lookDz = nLast.z - n0.z
  const clearFogHex = hexToInt(map.theme.fogHex)
  const siltFogHex = hexToInt(map.theme.siltHex)

  return {
    mapId: map.id,
    group,
    geometries,
    materials,
    instancedMeshes,
    ghostLineGroup,
    cacheGroup,
    cacheLight,
    exitArchInner,
    exitArchOuter,
    skylightRim,
    exitOuterBeamMat,
    exitPortalLight,
    exitBubbleInst,
    exitBubbleSeeds,
    exitFloorLocalY,
    exitSpanY,
    skylightLights,
    sulfideMesh,
    sulfideMat,
    sulfideBaseY,
    currentStreams,
    clearFogHex,
    siltFogHex,
    clearBgHex: clearFogHex,
    siltBgHex: siltFogHex,
    prepStart: { x: map.startPos.x, y: map.startPos.y + 0.08, z: map.startPos.z - 0.8 },
    prepLookAt: { x: n0.x + lookDx * 0.9, y: n0.y + lookDy * 0.9 + 0.16, z: n0.z + lookDz * 0.9 },
  }
}

export function createCaveThree(
  api: MiniappRuntimeApi,
  canvasInfo: CanvasInfo,
  options: CaveThreeOptions,
): CaveThreeHandle {
  const { height, left = 0, node: canvas, top = 0, width } = canvasInfo
  const safeW = Math.max(1, width)
  const safeH = Math.max(1, height)

  const THREE = createScopedThreejs(canvas, {
    api,
    displaySize: { height: safeH, left, top, width: safeW },
  })

  const persistentGeos: Array<{ dispose: () => void }> = []
  const persistentMats: Array<{ dispose: () => void }> = []
  const persistentTexs: Array<{ dispose: () => void }> = []
  const persistentInsts: Array<{ dispose: () => void }> = []

  const trackGeo = <T extends { dispose: () => void }>(g: T): T => {
    persistentGeos.push(g)
    return g
  }
  const trackMat = <T extends { dispose: () => void }>(m: T): T => {
    persistentMats.push(m)
    return m
  }
  const trackTex = <T extends { dispose: () => void }>(t: T): T => {
    persistentTexs.push(t)
    return t
  }
  const trackInst = <T extends { dispose: () => void }>(inst: T): T => {
    persistentInsts.push(inst)
    return inst
  }

  let disposed = false
  const mapHolder: { bundle: MapSceneBundle | null } = { bundle: null }

  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(THREE.pixelRatio || 1, 2))
    renderer.setSize(safeW, safeH, false)
    renderer.shadowMap.enabled = false
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08

    const scene = new THREE.Scene()
    const clearBgColor = new THREE.Color(0x020608)
    const siltBgColor = new THREE.Color(0x3b2d17)
    const activeBgColor = clearBgColor.clone()
    scene.background = activeBgColor

    const clearFogColor = new THREE.Color(0x020608)
    const siltFogColor = new THREE.Color(0x3b2d17)
    const sulfideFogColor = new THREE.Color(0xaec4be)
    const fog = new THREE.FogExp2(0x020608, 0.072)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(70, safeW / safeH, 0.08, 45)
    camera.rotation.order = 'YXZ'
    scene.add(camera)

    const ambientLight = new THREE.AmbientLight(0x3a6475, 0.045)
    scene.add(ambientLight)

    const mainSpot = new THREE.SpotLight(0xdff4ff, 14.5, 22, Math.PI * 0.24, 0.62, 1.15)
    mainSpot.position.set(0.11, -0.07, -0.04)
    const mainSpotTarget = new THREE.Object3D()
    mainSpotTarget.position.set(0, -0.04, -10)
    camera.add(mainSpotTarget)
    mainSpot.target = mainSpotTarget
    camera.add(mainSpot)

    const maskSpill = new THREE.PointLight(0x9fcce0, 1.35, 4.6, 1.45)
    maskSpill.position.set(0, -0.06, -0.18)
    camera.add(maskSpill)

    const glowstickLight = new THREE.PointLight(0x2bff9d, 0, 6.8, 1.3)
    glowstickLight.position.set(0.06, -0.12, -0.45)
    camera.add(glowstickLight)

    const { diffuse: rockDiffuse, bump: rockBump } = createLimestoneTextures(THREE)
    trackTex(rockDiffuse)
    trackTex(rockBump)
    const beamTex = trackTex(createBeamGradientTexture(THREE))

    // Persistent placed cyan arrows group
    const placedArrowsGroup = new THREE.Group()
    scene.add(placedArrowsGroup)
    const arrowGeo = trackGeo(buildArrowGeometry(THREE))
    const arrowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x56fff5,
        emissive: 0x0ea8a8,
        emissiveIntensity: 1.5,
        roughness: 0.25,
        metalness: 0.1,
      }),
    )
    const mountedArrows = new Map<string, InstanceType<ThreeNS['Mesh']>>()
    const clearPlacedArrows = () => {
      mountedArrows.forEach((mesh) => placedArrowsGroup.remove(mesh))
      mountedArrows.clear()
    }
    const syncPlacedArrows = (arrows: PlacedArrow[]) => {
      if (arrows.length === 0 && mountedArrows.size > 0) {
        clearPlacedArrows()
        return
      }
      const nextIds = new Set(arrows.map((a) => a.id))
      mountedArrows.forEach((mesh, id) => {
        if (!nextIds.has(id)) {
          placedArrowsGroup.remove(mesh)
          mountedArrows.delete(id)
        }
      })
      for (let i = 0; i < arrows.length; i++) {
        const a = arrows[i]
        if (mountedArrows.has(a.id)) continue
        const marker = new THREE.Mesh(arrowGeo, arrowMat)
        marker.position.set(a.x, a.y, a.z)
        marker.rotation.set(0, a.yaw, 0)
        placedArrowsGroup.add(marker)
        mountedArrows.set(a.id, marker)
      }
    }

    // Persistent soft spherical drifting underwater particles
    const rng = makeRng(99371)
    const particleGeo = trackGeo(new THREE.SphereGeometry(0.022, 5, 4))
    const particleMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd0e6ed,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    )
    const particleInst = trackInst(new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_COUNT))
    particleInst.frustumCulled = false
    const particleSpecs: ParticleSpec[] = []
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const isBubble = i < 40
      particleSpecs.push({
        ox: (rng() - 0.5) * 9.0,
        oy: (rng() - 0.5) * 4.8,
        oz: (rng() - 0.5) * 10.5,
        speed: isBubble ? 0.38 + rng() * 0.45 : 0.04 + rng() * 0.09,
        phase: rng() * Math.PI * 2,
        scale: isBubble ? 0.9 + rng() * 1.15 : 0.42 + rng() * 0.95,
        isBubble,
      })
    }
    scene.add(particleInst)

    // Persistent camera burst bubbles (valve animation & valveFreeflow crisis)
    const burstGeo = trackGeo(new THREE.SphereGeometry(0.028, 6, 5))
    const burstMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xdff8ff,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    )
    const burstInst = trackInst(new THREE.InstancedMesh(burstGeo, burstMat, BURST_BUBBLE_COUNT))
    burstInst.frustumCulled = false
    burstInst.visible = false
    const burstSeeds = Array.from({ length: BURST_BUBBLE_COUNT }, () => ({
      dx: (rng() - 0.5) * 0.28,
      dz: (rng() - 0.5) * 0.2,
      vy: 0.5 + rng() * 0.75,
      scale: 0.55 + rng() * 1.15,
      offset: rng(),
    }))
    camera.add(burstInst)

    // Foreground tangled nylon coils (visible only during state.crisis.tangled)
    const tangleOverlayGroup = new THREE.Group()
    tangleOverlayGroup.visible = false
    const tangleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbec8c3,
        emissive: 0x16221e,
        roughness: 0.65,
      }),
    )
    for (let k = 0; k < 4; k++) {
      const pts: InstanceType<ThreeNS['Vector3']>[] = []
      for (let m = 0; m < 10; m++) {
        const t = m / 9
        pts.push(
          new THREE.Vector3(
            (t - 0.5) * 0.58 + Math.sin(t * 9 + k * 1.7) * 0.04,
            Math.cos(t * 6 + k * 2.1) * 0.16 + (k - 1.5) * 0.055,
            -0.31 - (k % 2) * 0.06,
          ),
        )
      }
      const curve = new THREE.CatmullRomCurve3(pts)
      const geo = trackGeo(new THREE.TubeGeometry(curve, 18, 0.0085, 5, false))
      tangleOverlayGroup.add(new THREE.Mesh(geo, tangleMat))
    }
    camera.add(tangleOverlayGroup)

    // First-person handheld 3D equipment animation rig attached to camera
    const equipRig = new THREE.Group()
    equipRig.visible = false
    camera.add(equipRig)

    const knifeGroup = new THREE.Group()
    const knifeGripGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.14, 0.03))
    const knifeGripMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2529, roughness: 0.8 }))
    const knifeGrip = new THREE.Mesh(knifeGripGeo, knifeGripMat)
    knifeGrip.position.set(0, -0.09, 0)
    knifeGroup.add(knifeGrip)
    const knifeBladeGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.22, 0.008))
    const knifeBladeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbe6ef,
        emissive: 0x3b5866,
        emissiveIntensity: 0.4,
        metalness: 0.88,
        roughness: 0.22,
      }),
    )
    const knifeBlade = new THREE.Mesh(knifeBladeGeo, knifeBladeMat)
    knifeBlade.position.set(0, 0.09, 0)
    knifeGroup.add(knifeBlade)
    equipRig.add(knifeGroup)

    const handArrowGroup = new THREE.Group()
    const handArrowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x56fff5,
        emissive: 0x1be6dc,
        emissiveIntensity: 1.8,
        roughness: 0.25,
      }),
    )
    const handArrowMesh = new THREE.Mesh(arrowGeo, handArrowMat)
    handArrowMesh.scale.set(1.25, 1.25, 1.25)
    handArrowMesh.rotation.set(Math.PI * 0.2, 0, 0)
    handArrowGroup.add(handArrowMesh)
    equipRig.add(handArrowGroup)

    const glowstickGroup = new THREE.Group()
    const stickHalfGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 8))
    const stickMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4dffac,
        emissive: 0x18e082,
        emissiveIntensity: 0.6,
        roughness: 0.35,
      }),
    )
    const stickLeft = new THREE.Mesh(stickHalfGeo, stickMat)
    stickLeft.position.set(-0.068, 0, 0)
    stickLeft.rotation.z = Math.PI * 0.5
    const stickRight = new THREE.Mesh(stickHalfGeo, stickMat)
    stickRight.position.set(0.068, 0, 0)
    stickRight.rotation.z = Math.PI * 0.5
    glowstickGroup.add(stickLeft, stickRight)
    equipRig.add(glowstickGroup)

    const backupTorchGroup = new THREE.Group()
    const torchBodyGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.025, 0.2, 10))
    const torchBodyMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x222a30, metalness: 0.65, roughness: 0.38 }),
    )
    const torchBody = new THREE.Mesh(torchBodyGeo, torchBodyMat)
    torchBody.rotation.x = Math.PI * 0.5
    backupTorchGroup.add(torchBody)
    const torchLensGeo = trackGeo(new THREE.CircleGeometry(0.027, 12))
    const torchLensMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xdff6ff }))
    const torchLens = new THREE.Mesh(torchLensGeo, torchLensMat)
    torchLens.position.set(0, 0, -0.102)
    torchLens.rotation.y = Math.PI
    backupTorchGroup.add(torchLens)
    equipRig.add(backupTorchGroup)

    const valveGroup = new THREE.Group()
    const valveBodyGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.16, 10))
    const valveBodyMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xbfc7cd, metalness: 0.72, roughness: 0.32 }),
    )
    valveGroup.add(new THREE.Mesh(valveBodyGeo, valveBodyMat))
    const knobGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 8))
    const knobMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf2bf24, roughness: 0.45 }))
    const knobMesh = new THREE.Mesh(knobGeo, knobMat)
    knobMesh.position.set(0.06, 0.03, 0)
    knobMesh.rotation.z = Math.PI * 0.5
    valveGroup.add(knobMesh)
    equipRig.add(valveGroup)

    const gelGroup = new THREE.Group()
    const gelGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.15, 0.028))
    const gelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff8d24,
        emissive: 0x452000,
        roughness: 0.38,
        metalness: 0.12,
      }),
    )
    const gelMesh = new THREE.Mesh(gelGeo, gelMat)
    gelGroup.add(gelMesh)
    equipRig.add(gelGroup)

    const hideAllHandProps = () => {
      knifeGroup.visible = false
      handArrowGroup.visible = false
      glowstickGroup.visible = false
      backupTorchGroup.visible = false
      valveGroup.visible = false
      gelGroup.visible = false
    }
    hideAllHandProps()

    const disposeMapBundle = () => {
      const current = mapHolder.bundle
      if (!current) return
      scene.remove(current.group)
      for (const inst of current.instancedMeshes) inst.dispose()
      for (const g of current.geometries) g.dispose()
      for (const m of current.materials) m.dispose()
      mapHolder.bundle = null
      clearPlacedArrows()
    }

    const applyMap = (map: CaveMapDef) => {
      if (mapHolder.bundle && mapHolder.bundle.mapId === map.id) return
      disposeMapBundle()
      const bundle = buildMapScene(THREE, map, rockDiffuse, rockBump, beamTex)
      scene.add(bundle.group)
      mapHolder.bundle = bundle
      clearFogColor.setHex(bundle.clearFogHex)
      siltFogColor.setHex(bundle.siltFogHex)
      clearBgColor.setHex(bundle.clearBgHex)
      siltBgColor.setHex(bundle.siltBgHex)
      fog.color.copy(clearFogColor)
      activeBgColor.copy(clearBgColor)
      ambientLight.intensity = map.theme.ambientIntensity
    }

    const initialMap = options.initialMap ?? getCaveMap(options.getState().mapId)
    applyMap(initialMap)

    const dummy = new THREE.Object3D()
    const clearColorTemp = new THREE.Color()
    let prevAnimTimeMs: number | null = null
    let animElapsedSec = 0

    renderer.setAnimationLoop((time) => {
      if (disposed || !mapHolder.bundle) return

      const nowMs = Date.now()
      let dtSec = 0.016
      if (typeof time === 'number' && Number.isFinite(time)) {
        if (prevAnimTimeMs !== null) {
          dtSec = clampNum((time - prevAnimTimeMs) / 1000, 0.001, 0.08)
        }
        prevAnimTimeMs = time
      }
      animElapsedSec += dtSec

      const state = options.getState()
      const phase = options.getPhase()
      const paused = options.getPaused()
      const crisis = state.crisis

      if (state.mapId !== mapHolder.bundle.mapId) {
        applyMap(getCaveMap(state.mapId))
      }
      const bundle = mapHolder.bundle
      if (!bundle) return

      if (phase === 'diving' && !paused) {
        options.onTick(dtSec, nowMs)
      }

      // World state sync
      if (bundle.ghostLineGroup) {
        bundle.ghostLineGroup.visible = !state.cutGhostLine
      }
      if (bundle.cacheGroup && bundle.cacheLight) {
        bundle.cacheGroup.visible = !state.collectedSideCache
        if (bundle.cacheGroup.visible) {
          const ledPulse = 0.65 + 0.35 * Math.sin(animElapsedSec * 5.2)
          bundle.cacheLight.intensity = 2.6 + ledPulse * 1.8
        }
      }
      if (state.placedArrows.length !== mountedArrows.size) {
        syncPlacedArrows(state.placedArrows)
      }

      // Animate sunlit exit portal & rising bubbles
      const portalPulse = 0.5 + 0.5 * Math.sin(animElapsedSec * 2.1)
      bundle.exitArchInner.scale.setScalar(0.96 + portalPulse * 0.07)
      bundle.exitArchOuter.rotation.z = animElapsedSec * 0.14
      bundle.skylightRim.scale.setScalar(0.98 + portalPulse * 0.05)
      bundle.exitPortalLight.intensity = 27.0 + portalPulse * 6.0
      bundle.exitOuterBeamMat.opacity = 0.24 + portalPulse * 0.07
      for (let ei = 0; ei < EXIT_BUBBLE_COUNT; ei++) {
        const b = bundle.exitBubbleSeeds[ei]
        const life = (b.offset + animElapsedSec * b.speed) % 1
        const by = bundle.exitFloorLocalY + life * bundle.exitSpanY
        const sway = Math.sin(animElapsedSec * 1.9 + b.phase) * 0.16
        const rad = b.radius * (1 - life * 0.22)
        const s = b.scale * Math.sin(life * Math.PI)
        dummy.position.set(
          Math.cos(b.angle + animElapsedSec * 0.18) * rad + sway,
          by,
          Math.sin(b.angle + animElapsedSec * 0.18) * rad,
        )
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(s, s, s)
        dummy.updateMatrix()
        bundle.exitBubbleInst.setMatrixAt(ei, dummy.matrix)
      }
      bundle.exitBubbleInst.instanceMatrix.needsUpdate = true

      for (const sk of bundle.skylightLights) {
        sk.light.intensity = sk.base + Math.sin(animElapsedSec * 1.2 + sk.phase) * 0.9
      }

      if (bundle.sulfideMesh && bundle.sulfideMat) {
        bundle.sulfideMesh.position.y = bundle.sulfideBaseY + Math.sin(animElapsedSec * 0.85) * 0.08
        bundle.sulfideMat.opacity = 0.38 + Math.sin(animElapsedSec * 1.15) * 0.07
      }

      // Animate high-speed streaking current particles
      for (const st of bundle.currentStreams) {
        const { zone, dirX, dirY, dirZ, speed, seeds, quat, inst } = st
        for (let ci = 0; ci < CURRENT_STREAKS_PER_ZONE; ci++) {
          const sd = seeds[ci]
          const frac = (sd.w + animElapsedSec * sd.rate * (0.65 + speed * 0.45)) % 1
          const along = (frac - 0.5) * zone.radius * 1.9
          const px = zone.center.x + dirX * along + (dirZ * sd.u)
          const py = zone.center.y + dirY * along + sd.v
          const pz = zone.center.z + dirZ * along - (dirX * sd.u)
          dummy.position.set(px, py, pz)
          dummy.quaternion.copy(quat)
          dummy.scale.set(1, 1, sd.lenScale)
          dummy.updateMatrix()
          inst.setMatrixAt(ci, dummy.matrix)
        }
        dummy.quaternion.identity()
        inst.instanceMatrix.needsUpdate = true
      }

      // Fog & background: silt-out + sulfide milky cloud blending
      const siltRatio = clampNum(
        Math.max(1 - state.visibility / 100, crisis.siltIntensity),
        0,
        1,
      )
      const sulfide = clampNum(crisis.sulfideLevel, 0, 1)
      const siltCurve = Math.pow(siltRatio, 1.38)
      fog.density = 0.068 + siltCurve * 0.33 + sulfide * 0.14
      clearColorTemp.copy(clearFogColor).lerp(siltFogColor, siltCurve)
      if (sulfide > 0.01) {
        clearColorTemp.lerp(sulfideFogColor, sulfide * 0.72)
      }
      fog.color.copy(clearColorTemp)
      activeBgColor.copy(clearBgColor).lerp(siltBgColor, siltCurve * 0.85)
      if (sulfide > 0.01) {
        activeBgColor.lerp(sulfideFogColor, sulfide * 0.48)
      }

      // Breathing sway + frost tremor + trauma shake
      const breathFreq = state.stamina < 35 || crisis.panicLevel > 0.5 ? 2.6 : 1.7
      const breathY = Math.sin(animElapsedSec * breathFreq) * 0.018
      const breathX = Math.cos(animElapsedSec * breathFreq * 0.5) * 0.01
      const breathRoll = Math.sin(animElapsedSec * breathFreq * 0.5) * 0.008

      let shakeX = 0
      let shakeY = 0
      const activeTrauma = phase === 'diving' ? crisis.cameraShake + crisis.squeezePressure * 0.08 : 0
      if (activeTrauma > 0.02) {
        const amp = clampNum(activeTrauma * 0.042, 0, 0.065)
        shakeX += Math.sin(animElapsedSec * 37.3) * amp
        shakeY += Math.cos(animElapsedSec * 43.1) * amp
      }
      if (phase === 'diving' && crisis.frostLevel > 0.05) {
        const shiver = crisis.frostLevel * 0.013
        shakeX += Math.sin(animElapsedSec * 61.0) * shiver
        shakeY += Math.cos(animElapsedSec * 73.0) * shiver
      }

      // Tangle coils directly across mask foreground
      const isTangled = phase === 'diving' && crisis.tangled
      tangleOverlayGroup.visible = isTangled
      if (isTangled) {
        const pull = (1 - crisis.tangleEscapeProgress) * 0.03
        tangleOverlayGroup.position.set(
          Math.sin(animElapsedSec * 19.0) * 0.014,
          Math.cos(animElapsedSec * 15.0) * 0.012,
          pull,
        )
        tangleOverlayGroup.rotation.z = Math.sin(animElapsedSec * 7.5) * 0.08
      }

      // Handheld 3D equipment animation
      let lightOverrideBlackout = false
      let glowstickFlash = 0
      let valveBurstActive = phase === 'diving' && crisis.valveFreeflow
      let valveBurstPhase = (animElapsedSec * 1.65) % 1

      const eq = state.activeEquipAnim
      hideAllHandProps()
      if (eq && phase === 'diving') {
        const elapsedMs = nowMs - eq.startedAtMs
        const p = clampNum(elapsedMs / Math.max(1, eq.durationMs), 0, 1)
        const active = elapsedMs >= 0 && elapsedMs <= eq.durationMs
        equipRig.visible = active
        if (active) {
          const swing = Math.sin(p * Math.PI)
          if (eq.kind === 'knife') {
            knifeGroup.visible = true
            knifeGroup.position.set(0.24 - p * 0.42, -0.22 + swing * 0.14, -0.34)
            knifeGroup.rotation.set(-0.35, -0.2, 0.95 - p * 2.1)
            knifeBladeMat.emissiveIntensity = p > 0.3 && p < 0.65 ? 2.6 : 0.4
          } else if (eq.kind === 'arrows') {
            handArrowGroup.visible = true
            handArrowGroup.position.set(0.06 * (1 - swing), -0.18 + swing * 0.07, -0.32 - swing * 0.32)
            handArrowGroup.rotation.set(0.25 * (1 - swing), 0.1 * (1 - swing), 0)
          } else if (eq.kind === 'glowstick') {
            glowstickGroup.visible = true
            const bend = p < 0.45 ? Math.sin((p / 0.45) * Math.PI) : 0
            glowstickGroup.position.set(0, -0.16 + swing * 0.04, -0.35)
            stickLeft.rotation.z = Math.PI * 0.5 + bend * 0.45
            stickRight.rotation.z = Math.PI * 0.5 - bend * 0.45
            glowstickFlash = p > 0.3 ? Math.sin(Math.min(1, (p - 0.3) / 0.7) * Math.PI) : 0
            stickMat.emissiveIntensity = 0.6 + glowstickFlash * 3.4
          } else if (eq.kind === 'light_backup') {
            backupTorchGroup.visible = true
            if (elapsedMs < 350) {
              lightOverrideBlackout = Math.floor(elapsedMs / 55) % 2 === 0
              backupTorchGroup.position.set(-0.22, -0.38, -0.32)
            } else {
              const lift = clampNum((elapsedMs - 350) / 380, 0, 1)
              const ease = 1 - Math.pow(1 - lift, 3)
              const drop = p > 0.8 ? (p - 0.8) / 0.2 : 0
              backupTorchGroup.position.set(
                -0.18 + ease * 0.04,
                -0.36 + ease * 0.2 - drop * 0.18,
                -0.33,
              )
              backupTorchGroup.rotation.set(0.08 * (1 - ease), -0.14, 0)
            }
          } else if (eq.kind === 'tank_pony' || eq.kind === 'reg_backup') {
            valveGroup.visible = true
            valveGroup.position.set(-0.24, -0.18 + swing * 0.06, -0.34)
            valveGroup.rotation.set(0.2, 0.35, -0.18)
            knobMesh.rotation.x = p * Math.PI * 4.0
            valveBurstActive = true
            valveBurstPhase = p
          } else if (eq.kind === 'gel') {
            gelGroup.visible = true
            const squeeze = 1 - 0.34 * swing
            gelGroup.position.set(0.02, -0.26 + swing * 0.11, -0.3)
            gelGroup.rotation.set(-0.25, 0, Math.sin(p * Math.PI * 2) * 0.08)
            gelMesh.scale.set(1 + (1 - squeeze) * 0.2, squeeze, squeeze)
          } else if (eq.kind === 'helmet' || eq.kind === 'fins') {
            const damp = (1 - p) * 0.028
            shakeX += Math.sin(elapsedMs * 0.065) * damp
            shakeY += Math.cos(elapsedMs * 0.085) * damp
          }
        }
      } else {
        equipRig.visible = false
      }

      // Frantic bubble bursts for valveFreeflow or valve turn
      burstInst.visible = valveBurstActive
      if (valveBurstActive) {
        const originX = crisis.valveFreeflow ? 0.0 : -0.2
        const originY = crisis.valveFreeflow ? -0.24 : -0.12
        for (let bi = 0; bi < BURST_BUBBLE_COUNT; bi++) {
          const seed = burstSeeds[bi]
          const bt = crisis.valveFreeflow
            ? (seed.offset + animElapsedSec * (1.2 + seed.vy * 0.4)) % 1
            : clampNum(valveBurstPhase * 1.35 - (bi / BURST_BUBBLE_COUNT) * 0.35, 0, 1)
          const fadeScale = bt > 0 && bt < 1 ? seed.scale * Math.sin(bt * Math.PI) : 0.001
          dummy.position.set(
            originX + seed.dx + Math.sin(bt * 8 + bi) * 0.035,
            originY + bt * seed.vy * 0.78,
            -0.34 + seed.dz,
          )
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(fadeScale, fadeScale, fadeScale)
          dummy.updateMatrix()
          burstInst.setMatrixAt(bi, dummy.matrix)
        }
        burstInst.instanceMatrix.needsUpdate = true
      }

      // Camera pose (prep hovers at map entrance overlooking tunnel 0)
      if (phase === 'prep' || phase === 'summary') {
        const swayX = Math.sin(animElapsedSec * 0.22) * 0.68
        const swayY = Math.sin(animElapsedSec * 0.31) * 0.14
        const swayZ = Math.cos(animElapsedSec * 0.18) * 0.48
        camera.position.set(
          bundle.prepStart.x + swayX,
          bundle.prepStart.y + swayY,
          bundle.prepStart.z + swayZ,
        )
        camera.lookAt(
          bundle.prepLookAt.x + Math.sin(animElapsedSec * 0.15) * 0.45,
          bundle.prepLookAt.y + Math.cos(animElapsedSec * 0.21) * 0.16,
          bundle.prepLookAt.z,
        )
      } else {
        camera.position.set(
          state.pos.x + breathX + shakeX,
          state.pos.y + breathY + shakeY,
          state.pos.z,
        )
        const swimRoll = state.isMoving ? Math.sin(animElapsedSec * 3.1) * 0.016 : 0
        camera.rotation.set(state.pitch, state.yaw, breathRoll + swimRoll)
      }

      // Dynamic dive lighting rig driven by state.lightSource + state.crisis.lightFault
      mainSpotTarget.position.set(
        Math.sin(animElapsedSec * breathFreq * 0.5) * 0.28,
        -0.05 + Math.cos(animElapsedSec * breathFreq) * 0.18,
        -10,
      )
      if (phase !== 'diving') {
        mainSpot.color.setHex(0xd8f1ff)
        mainSpot.intensity = 12.0
        mainSpot.distance = 22
        mainSpot.angle = Math.PI * 0.25
        mainSpot.penumbra = 0.65
        glowstickLight.intensity = 0
        maskSpill.intensity = 1.4
      } else if (lightOverrideBlackout) {
        mainSpot.intensity = 0.15
        glowstickLight.intensity = 0
        maskSpill.intensity = 0.08
      } else if (state.lightSource === 'glowstick') {
        mainSpot.intensity = 0
        glowstickLight.intensity = 9.0 + Math.sin(animElapsedSec * 4.5) * 0.8 + glowstickFlash * 6.0
        maskSpill.intensity = 0.3
      } else if (state.lightSource === 'main' && crisis.lightFault === 'blackout') {
        const tapFlash =
          crisis.manualTapFlashSec > 0
            ? Math.sin(animElapsedSec * 45.0) > -0.2
              ? 12.0
              : 1.5
            : 0
        mainSpot.color.setHex(0xd6eef7)
        mainSpot.intensity = tapFlash
        mainSpot.distance = 18
        glowstickLight.intensity = glowstickFlash * 10.0
        maskSpill.intensity = tapFlash > 0 ? 1.0 : 0.12
      } else if (state.lightSource === 'main' && crisis.lightFault === 'flickering') {
        const strobe =
          Math.sin(animElapsedSec * 29.0) * Math.cos(animElapsedSec * 17.3) > -0.15 ? 14.2 : 0.45
        mainSpot.color.setHex(0xdcf3ff)
        mainSpot.intensity = strobe
        mainSpot.distance = 22
        mainSpot.angle = Math.PI * 0.24
        mainSpot.penumbra = 0.62
        glowstickLight.intensity = glowstickFlash * 10.0
        maskSpill.intensity = strobe > 2 ? 1.2 : 0.22
      } else if (state.lightSource === 'main') {
        mainSpot.color.setHex(0xdff4ff)
        mainSpot.intensity = 14.5 + Math.sin(animElapsedSec * 3.4) * 0.4
        mainSpot.distance = 22
        mainSpot.angle = Math.PI * 0.24
        mainSpot.penumbra = 0.62
        glowstickLight.intensity = glowstickFlash * 10.0
        maskSpill.intensity = 1.35
      } else if (state.lightSource === 'backup') {
        mainSpot.color.setHex(0xcbeeff)
        mainSpot.intensity = 10.5
        mainSpot.distance = 16
        mainSpot.angle = Math.PI * 0.165
        mainSpot.penumbra = 0.48
        glowstickLight.intensity = glowstickFlash * 10.0
        maskSpill.intensity = 0.9
      } else {
        const flicker =
          Math.sin(animElapsedSec * 13.7) * Math.sin(animElapsedSec * 5.3) > 0.72 ? 1.15 : 0.08
        mainSpot.color.setHex(0xa8c8d4)
        mainSpot.intensity = flicker
        mainSpot.distance = 9
        mainSpot.angle = Math.PI * 0.14
        glowstickLight.intensity = glowstickFlash * 10.0
        maskSpill.intensity = 0.22
      }

      // Update soft spherical underwater particles & bubbles around camera
      const cx = camera.position.x
      const cy = camera.position.y
      const cz = camera.position.z
      const siltLift = clampNum(state.siltKickIntensity + siltRatio * 0.7, 0.08, 1.4)
      particleMat.color.setHex(siltRatio > 0.4 ? bundle.siltFogHex : 0xd0e6ed)
      particleMat.opacity = clampNum(0.3 + siltRatio * 0.36 + sulfide * 0.2, 0.24, 0.72)

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const sp = particleSpecs[i]
        const driftY = sp.isBubble
          ? ((sp.oy + animElapsedSec * sp.speed + 2.4) % 4.8) - 2.4
          : sp.oy + Math.sin(animElapsedSec * 0.45 + sp.phase) * 0.28
        const wobbleX =
          sp.ox +
          Math.sin(animElapsedSec * (sp.isBubble ? 2.1 : 0.5) + sp.phase) *
            (sp.isBubble ? 0.1 : 0.18)
        const wobbleZ = sp.oz + Math.cos(animElapsedSec * 0.4 + sp.phase) * 0.16
        const sc = sp.isBubble ? sp.scale : sp.scale * (0.85 + siltLift * 0.75)

        dummy.position.set(cx + wobbleX, cy + driftY, cz + wobbleZ)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(sc, sc, sc)
        dummy.updateMatrix()
        particleInst.setMatrixAt(i, dummy.matrix)
      }
      particleInst.instanceMatrix.needsUpdate = true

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
      setMap(map: CaveMapDef) {
        if (disposed) return
        applyMap(map)
      },
      dispose() {
        if (disposed) return
        disposed = true
        renderer.setAnimationLoop(null)
        disposeMapBundle()
        for (const inst of persistentInsts) inst.dispose()
        for (const g of persistentGeos) g.dispose()
        for (const m of persistentMats) m.dispose()
        for (const t of persistentTexs) t.dispose()
        renderer.dispose()
        THREE.dispose()
      },
    }
  } catch (error) {
    const failedBundle = mapHolder.bundle
    if (failedBundle) {
      for (const inst of failedBundle.instancedMeshes) inst.dispose()
      for (const g of failedBundle.geometries) g.dispose()
      for (const m of failedBundle.materials) m.dispose()
    }
    for (const inst of persistentInsts) inst.dispose()
    for (const g of persistentGeos) g.dispose()
    for (const m of persistentMats) m.dispose()
    for (const t of persistentTexs) t.dispose()
    THREE.dispose()
    throw error
  }
}
