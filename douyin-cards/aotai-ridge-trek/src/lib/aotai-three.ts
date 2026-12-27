import {
  createScopedThreejs,
  type MiniappCanvas,
  type MiniappRuntimeApi,
} from '@open-dy/threejs'
import { AOTAI_ASSETS } from '@/assets/manifest'
import { sampleRidgeCenterX } from '@/game/aotai-map'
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
type MeshGeo = InstanceType<ThreeNS['Mesh']>['geometry']
type GroupLike = InstanceType<ThreeNS['Group']>
type InstancedLike = InstanceType<ThreeNS['InstancedMesh']>
type MaterialLike = { dispose: () => void }
type GeometryLike = { dispose: () => void }
type TextureLike = { dispose: () => void }

interface RouteNode {
  id: string
  z: number
  url: string
}

interface SnowSeed {
  ox: number
  oy: number
  oz: number
  speed: number
  phase: number
  len: number
}

/**
 * Route A ordered photographic corridor nodes (16:9 razor-sharp non-fisheye documentary plates).
 * Segment zoom-push + dual-texture crossfade maps seamlessly from 塘口村 1800m -> 拔仙台 3771.2m.
 */
const ROUTE_A_NODES: RouteNode[] = [
  { id: 'ch1_tangkou', z: 0, url: AOTAI_ASSETS.panoCh1Tangkou },
  { id: 'ch1_stream', z: -26, url: AOTAI_ASSETS.panoCh1Stream },
  { id: 'ch1_bansign', z: -56, url: AOTAI_ASSETS.panoCh1BanSign },
  { id: 'ch1_huoshaopo', z: -86, url: AOTAI_ASSETS.panoCh1Huoshaopo },
  { id: 'ch1_camp2900', z: -108, url: AOTAI_ASSETS.panoCh1Camp2900 },
  { id: 'ch1_bonsai', z: -150, url: AOTAI_ASSETS.panoCh1Bonsai },
  { id: 'ch2_nav_maijie', z: -238, url: AOTAI_ASSETS.panoCh2Nav },
  { id: 'ch3_2800camp', z: -310, url: AOTAI_ASSETS.panoCh3Camp2800 },
  { id: 'ch4_stone_sea', z: -420, url: AOTAI_ASSETS.panoCh4StoneSea },
  { id: 'ch5_dayehai', z: -492, url: AOTAI_ASSETS.panoCh5Dayehai },
  { id: 'ch6_baxian', z: -546, url: AOTAI_ASSETS.panoCh6Baxian },
]

// Exact 16:9 spherical arc dimensions: ±86° horizontal × ±48.375° vertical (zero stretch, zero visible borders!)
const ARC_RADIUS = 18.0
const ARC_H_RAD = (Math.PI * 172) / 180
const ARC_V_RAD = (Math.PI * 96.75) / 180
const ARC_SEG_X = 48
const ARC_SEG_Y = 24

const SNOW_PARTICLE_COUNT = 720
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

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

function makeSolidTexture(THREE: ThreeNS, r: number, g: number, b: number) {
  const data = new Uint8Array([r, g, b, 255])
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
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

function sniffImageMime(buf: ArrayBuffer): string {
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

/** Build an exact 16:9 curved spherical arc centered at origin facing -Z. */
function buildCurvedArcGeometry(THREE: ThreeNS): MeshGeo {
  const cols = ARC_SEG_X + 1
  const rows = ARC_SEG_Y + 1
  const count = cols * rows
  const positions = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)

  let vi = 0
  for (let iy = 0; iy <= ARC_SEG_Y; iy++) {
    const v = iy / ARC_SEG_Y // 0 bottom .. 1 top
    const phi = (v - 0.5) * ARC_V_RAD
    const cPhi = Math.cos(phi)
    const sPhi = Math.sin(phi)
    for (let ix = 0; ix <= ARC_SEG_X; ix++) {
      const u = ix / ARC_SEG_X // 0 left .. 1 right
      const theta = (u - 0.5) * ARC_H_RAD
      const x = ARC_RADIUS * cPhi * Math.sin(theta)
      const y = ARC_RADIUS * sPhi
      const z = -ARC_RADIUS * cPhi * Math.cos(theta)
      positions[vi * 3] = x
      positions[vi * 3 + 1] = y
      positions[vi * 3 + 2] = z
      uvs[vi * 2] = u
      uvs[vi * 2 + 1] = v
      vi += 1
    }
  }

  const indices = new Uint16Array(ARC_SEG_X * ARC_SEG_Y * 6)
  let ii = 0
  for (let iy = 0; iy < ARC_SEG_Y; iy++) {
    for (let ix = 0; ix < ARC_SEG_X; ix++) {
      const a = iy * cols + ix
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
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.computeBoundingSphere()
  return geom
}

function findNodePair(z: number): { idxA: number; idxB: number; segT: number } {
  const n = ROUTE_A_NODES.length
  if (z >= ROUTE_A_NODES[0].z) return { idxA: 0, idxB: Math.min(1, n - 1), segT: 0 }
  if (z <= ROUTE_A_NODES[n - 1].z) return { idxA: n - 1, idxB: n - 1, segT: 0 }
  for (let i = 0; i < n - 1; i++) {
    const a = ROUTE_A_NODES[i]
    const b = ROUTE_A_NODES[i + 1]
    if (z <= a.z && z >= b.z) {
      const segT = clampNum((a.z - z) / Math.max(1e-4, a.z - b.z), 0, 1)
      return { idxA: i, idxB: i + 1, segT }
    }
  }
  return { idxA: n - 1, idxB: n - 1, segT: 0 }
}

/** Atmospheric color & light tint curve driving live weather grading on real photographs. */
function evaluateAtmosphere(
  hourOfDay: number,
  weather: TrekState['weather'],
  fogDensity: number,
) {
  const h = ((hourOfDay % 24) + 24) % 24
  const sunArc = Math.sin(((h - 6) / 12) * Math.PI)
  const golden = clampNum(
    Math.exp(-Math.pow((h - 6.6) / 1.15, 2)) +
      Math.exp(-Math.pow((h - 17.8) / 1.15, 2)),
    0,
    1,
  )
  const dayFactor = smoothstep(-0.18, 0.28, sunArc)
  const nightFactor = 1 - dayFactor
  const stormAmt =
    weather === 'blizzard'
      ? clampNum(0.86 + fogDensity * 0.14, 0, 1)
      : weather === 'fog'
        ? clampNum(0.45 + fogDensity * 0.30, 0, 1)
        : clampNum(fogDensity * 0.22, 0, 1)

  const fogR = lerpNum(lerpNum(0.08, 0.64, dayFactor), 0.72, stormAmt * 0.75)
  const fogG = lerpNum(lerpNum(0.11, 0.70, dayFactor), 0.76, stormAmt * 0.75)
  const fogB = lerpNum(lerpNum(0.18, 0.78, dayFactor), 0.82, stormAmt * 0.75)

  return {
    golden,
    dayFactor,
    nightFactor,
    stormAmt,
    fogAmt: weather === 'blizzard' ? 0.56 : weather === 'fog' ? 0.44 : 0.0,
    fogColor: [fogR, fogG, fogB] as [number, number, number],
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
    renderer.toneMapping = THREE.NoToneMapping

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0b1014)

    const camera = new THREE.PerspectiveCamera(62, Math.max(1, width) / Math.max(1, height), 0.1, 120)
    scene.add(camera)

    // Lighting for foreground 3D equipment rig
    const hemiLight = new THREE.HemisphereLight(0xd8e8fa, 0x7c6a56, 1.15)
    scene.add(hemiLight)
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.35)
    keyLight.position.set(-6, 10, 6)
    scene.add(keyLight)

    // ---------------------------------------------------------------------
    // 1. Route A Razor-Sharp 16:9 Curved Photographic Arc (2 samplers max!)
    // ---------------------------------------------------------------------
    const fallbackTex = makeSolidTexture(THREE, 20, 26, 32)
    texs.push(fallbackTex)

    const arcUniforms = {
      uTexA: { value: fallbackTex as unknown },
      uTexB: { value: fallbackTex as unknown },
      uMix: { value: 0.0 },
      uZoom: { value: 1.04 },
      uZoomB: { value: 1.04 },
      uParallax: { value: new THREE.Vector2(0, 0) },
      uGolden: { value: 0.0 },
      uFogAmt: { value: 0.0 },
      uFogColor: { value: new THREE.Color(0xbac8d6) },
      uStormAmt: { value: 0.0 },
      uNightFactor: { value: 0.0 },
      uHeadlampPower: { value: 0.0 },
      uHeadlampDir: { value: new THREE.Vector3(0, 0, -1) },
      uSnowCover: { value: 0.05 },
    }
    const arcGeo = buildCurvedArcGeometry(THREE)
    const arcMat = new THREE.ShaderMaterial({
      uniforms: arcUniforms,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vRayDir;
        void main() {
          vUv = uv;
          vRayDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTexA;
        uniform sampler2D uTexB;
        uniform float uMix;
        uniform float uZoom;
        uniform float uZoomB;
        uniform vec2 uParallax;
        uniform float uGolden;
        uniform float uFogAmt;
        uniform vec3 uFogColor;
        uniform float uStormAmt;
        uniform float uNightFactor;
        uniform float uHeadlampPower;
        uniform vec3 uHeadlampDir;
        uniform float uSnowCover;

        varying vec2 vUv;
        varying vec3 vRayDir;

        void main() {
          vec2 uvA = clamp((vUv - 0.5) / max(uZoom, 1.0) + 0.5 + uParallax, 0.002, 0.998);
          vec2 uvB = clamp((vUv - 0.5) / max(uZoomB, 1.0) + 0.5 + uParallax * 0.5, 0.002, 0.998);
          vec3 colA = texture2D(uTexA, uvA).rgb;
          vec3 colB = texture2D(uTexB, uvB).rgb;
          vec3 col = mix(colA, colB, clamp(uMix, 0.0, 1.0));

          // Golden-hour sunrise/sunset warmth ("日照金山")
          vec3 goldenTint = vec3(1.16, 0.94, 0.72);
          col = mix(col, col * goldenTint, uGolden * 0.42);

          // Subtle storm desaturation & alpine cold shift
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 coldCol = mix(vec3(luma), col, 0.45) * vec3(0.84, 0.92, 1.04);
          col = mix(col, coldCol, uStormAmt * 0.62);

          // Subtle frost veil as snowCover climbs
          col = mix(col, vec3(luma * 1.12 + 0.08) * vec3(0.92, 0.97, 1.04), clamp((uSnowCover - 0.35) * 0.40, 0.0, 0.24));

          // Whiteout fog wash (stronger at distance/top horizon)
          float horizonBand = smoothstep(0.05, 0.65, vUv.y);
          col = mix(col, uFogColor, clamp(uFogAmt * (0.58 + 0.42 * horizonBand), 0.0, 0.88));

          // Deep blue alpine night darkening + real directional headlamp cone
          float darkMult = mix(1.0, 0.20, uNightFactor);
          vec3 nightTint = mix(vec3(1.0), vec3(0.56, 0.68, 0.94), uNightFactor * 0.72);
          vec3 litCol = col * darkMult * nightTint;
          if (uHeadlampPower > 0.01) {
            float cone = smoothstep(0.76, 0.96, dot(normalize(vRayDir), normalize(uHeadlampDir)));
            litCol += col * vec3(1.15, 1.02, 0.82) * cone * uHeadlampPower * 1.15;
          }

          gl_FragColor = vec4(clamp(litCol, 0.0, 1.0), 1.0);
        }
      `,
    })
    const arcMesh = new THREE.Mesh(arcGeo, arcMat)
    arcMesh.renderOrder = -10
    arcMesh.frustumCulled = false
    scene.add(arcMesh)
    geos.push(arcGeo)
    mats.push(arcMat)

    // ---------------------------------------------------------------------
    // 2. Drifting Foreground Fog / Mist Veil (visible in fog & blizzard)
    // ---------------------------------------------------------------------
    const mistGeo = new THREE.PlaneGeometry(16, 12, 1, 1)
    const mistUniforms = {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0xcad6e2) },
    }
    const mistMat = new THREE.ShaderMaterial({
      uniforms: mistUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * vec2(3.2, 2.2) + vec2(uTime * 0.22, -uTime * 0.04);
          float w = sin(p.x * 2.1 + sin(p.y * 1.7)) * 0.5 + cos(p.y * 2.9 - p.x * 1.3) * 0.5;
          float n = smoothstep(-0.35, 0.72, w);
          float a = n * uOpacity * smoothstep(0.0, 0.35, vUv.y);
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    })
    const mistPlane = new THREE.Mesh(mistGeo, mistMat)
    mistPlane.position.set(0, 0, -4.5)
    mistPlane.renderOrder = 2
    camera.add(mistPlane)
    geos.push(mistGeo)
    mats.push(mistMat)

    // ---------------------------------------------------------------------
    // 3. Wind-driven slanted snow / sleet particles (1 Draw Call)
    // ---------------------------------------------------------------------
    const snowGeo = new THREE.PlaneGeometry(0.055, 0.42)
    const snowMat = new THREE.MeshBasicMaterial({
      color: 0xeef5fc,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    })
    const snowInst = new THREE.InstancedMesh(snowGeo, snowMat, SNOW_PARTICLE_COUNT)
    snowInst.frustumCulled = false
    snowInst.renderOrder = 3
    scene.add(snowInst)
    geos.push(snowGeo)
    mats.push(snowMat)
    insts.push(snowInst)

    const snowRng = makeRng(202612)
    const snowSeeds: SnowSeed[] = []
    for (let i = 0; i < SNOW_PARTICLE_COUNT; i++) {
      snowSeeds.push({
        ox: (snowRng() - 0.5) * 24,
        oy: (snowRng() - 0.5) * 14,
        oz: -2.0 - snowRng() * 14,
        speed: 4.5 + snowRng() * 5.2,
        phase: snowRng() * Math.PI * 2,
        len: 0.55 + snowRng() * 1.15,
      })
    }

    // ---------------------------------------------------------------------
    // 4. First-person 3D equipment rig attached to camera (equipRig)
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
      mesh.renderOrder = 5
      parent.add(mesh)
      geos.push(g)
      mats.push(m)
      return mesh
    }

    // Carbon-fiber trekking poles with cork grips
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
    const pMeshSL = new THREE.Mesh(poleShaftL, poleMat); pMeshSL.position.set(0, -0.22, -0.09); pMeshSL.rotation.x = 0.22; pMeshSL.renderOrder = 5
    const pMeshGL = new THREE.Mesh(poleGripL, gripMat); pMeshGL.position.set(0, 0.04, 0.01); pMeshGL.renderOrder = 5
    poleLeft.add(pMeshSL, pMeshGL)
    const poleRight = new THREE.Group()
    poleRight.position.set(0.155, -0.375, -0.62)
    poleRight.rotation.set(0.36, -0.24, 0.18)
    const pMeshSR = new THREE.Mesh(poleShaftR, poleMat); pMeshSR.position.set(0, -0.22, -0.09); pMeshSR.rotation.x = 0.22; pMeshSR.renderOrder = 5
    const pMeshGR = new THREE.Mesh(poleGripR, gripMat); pMeshGR.position.set(0, 0.04, 0.01); pMeshGR.renderOrder = 5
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

    // Silver emergency thermal foil blanket
    const foilGroup = new THREE.Group()
    const foilMat = new THREE.MeshStandardMaterial({
      color: 0xdce6f0,
      metalness: 0.95,
      roughness: 0.18,
      emissive: 0x3a4858,
      emissiveIntensity: 0.2,
      side: THREE.DoubleSide,
    })
    addPart(foilGroup, new THREE.PlaneGeometry(0.95, 0.55, 6, 3), foilMat, 0, -0.24, -0.45, -0.35, 0, 0)
    equipRig.add(foilGroup)

    // Alpine titanium canister stove + pulsing blue flame
    const stoveGroup = new THREE.Group()
    addPart(stoveGroup, new THREE.CylinderGeometry(0.068, 0.068, 0.095, 10), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.4 }), 0, -0.11, 0)
    addPart(stoveGroup, new THREE.CylinderGeometry(0.045, 0.025, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0xb2bcc6, metalness: 0.85, roughness: 0.3 }), 0, -0.04, 0)
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 })
    const flameMesh = addPart(stoveGroup, new THREE.ConeGeometry(0.038, 0.09, 8), flameMat, 0, 0.025, 0)
    addPart(stoveGroup, new THREE.CylinderGeometry(0.072, 0.066, 0.075, 10), new THREE.MeshStandardMaterial({ color: 0x5c646d, metalness: 0.78, roughness: 0.35 }), 0, 0.085, 0)
    equipRig.add(stoveGroup)

    // Tent pitch flash rig
    const tentRigGroup = new THREE.Group()
    addPart(tentRigGroup, new THREE.PlaneGeometry(0.92, 0.44), new THREE.MeshStandardMaterial({ color: 0xf06e14, roughness: 0.48, side: THREE.DoubleSide }), 0, -0.18, -0.52, -0.4, 0, 0)
    addPart(tentRigGroup, new THREE.CylinderGeometry(0.012, 0.012, 0.96, 6), new THREE.MeshStandardMaterial({ color: 0x1b2026, metalness: 0.85, roughness: 0.32 }), 0, -0.12, -0.49, 0, 0, 1.32)
    equipRig.add(tentRigGroup)

    // Stainless thermos flask
    const thermosGroup = new THREE.Group()
    addPart(thermosGroup, new THREE.CylinderGeometry(0.048, 0.046, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0xbcc5cf, metalness: 0.86, roughness: 0.26 }))
    addPart(thermosGroup, new THREE.CylinderGeometry(0.050, 0.050, 0.055, 10), new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.65 }), 0, 0.135, 0)
    equipRig.add(thermosGroup)

    // High-energy freeze-dried ration pack
    const rationGroup = new THREE.Group()
    addPart(rationGroup, new THREE.BoxGeometry(0.14, 0.19, 0.04), new THREE.MeshStandardMaterial({ color: 0x927c44, roughness: 0.62 }))
    addPart(rationGroup, new THREE.BoxGeometry(0.142, 0.055, 0.042), new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.52 }), 0, 0.05, 0)
    equipRig.add(rationGroup)

    // Portable water filter cylinder
    const filterGroup = new THREE.Group()
    addPart(filterGroup, new THREE.CylinderGeometry(0.026, 0.026, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }))
    addPart(filterGroup, new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5 }), 0, 0.12, 0)
    equipRig.add(filterGroup)

    const hideTempProps = () => {
      gpsGroup.visible = false
      foilGroup.visible = false
      stoveGroup.visible = false
      tentRigGroup.visible = false
      thermosGroup.visible = false
      rationGroup.visible = false
      filterGroup.visible = false
    }
    hideTempProps()

    // ---------------------------------------------------------------------
    // 5. CORS-safe Lazy Node Texture Cache (preloads active + next 2 nodes!)
    // ---------------------------------------------------------------------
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

    const nodeTexCache = new Map<string, InstanceType<ThreeNS['Texture']>>()
    const loadingUrls = new Set<string>()

    const ensureNodeLoaded = (idx: number) => {
      if (idx < 0 || idx >= ROUTE_A_NODES.length) return
      const url = ROUTE_A_NODES[idx].url
      if (!url || nodeTexCache.has(url) || loadingUrls.has(url)) return
      loadingUrls.add(url)

      const commitTex = (t: InstanceType<ThreeNS['Texture']>) => {
        if (disposed) {
          t.dispose()
          return
        }
        t.wrapS = THREE.ClampToEdgeWrapping
        t.wrapT = THREE.ClampToEdgeWrapping
        t.generateMipmaps = false
        t.minFilter = THREE.LinearFilter
        t.magFilter = THREE.LinearFilter
        t.colorSpace = THREE.SRGBColorSpace
        t.needsUpdate = true
        nodeTexCache.set(url, t)
        texs.push(t)
        loadingUrls.delete(url)
      }

      if (typeof runtimeReq === 'function' && typeof createCanvasImg === 'function') {
        runtimeReq.call(api, {
          url,
          responseType: 'arraybuffer',
          success: (res) => {
            if (disposed) return
            if ((res.statusCode && res.statusCode >= 400) || !(res.data instanceof ArrayBuffer) || res.data.byteLength < 16) {
              loadingUrls.delete(url)
              console.warn('[aotai-route-a] node HTTP error:', res.statusCode, url)
              return
            }
            const img = createCanvasImg.call(canvas)
            img.onload = () => {
              if (disposed || !(img.width > 0 && img.height > 0)) {
                loadingUrls.delete(url)
                return
              }
              const t = new THREE.Texture(img as unknown as HTMLImageElement)
              commitTex(t)
            }
            img.onerror = (err) => {
              loadingUrls.delete(url)
              console.warn('[aotai-route-a] node decode failed:', url, err)
            }
            img.src = `data:${sniffImageMime(res.data)};base64,${arrayBufferToBase64(res.data)}`
          },
          fail: (err) => {
            loadingUrls.delete(url)
            console.warn('[aotai-route-a] node request failed:', url, err)
          },
        })
        return
      }

      texLoader.load(
        url,
        (t) => commitTex(t),
        undefined,
        (err) => {
          loadingUrls.delete(url)
          console.warn('[aotai-route-a] node load failed:', url, err)
        },
      )
    }

    // Eagerly warm first 3 Chapter 1 photographic nodes on boot
    ensureNodeLoaded(0)
    ensureNodeLoaded(1)
    ensureNodeLoaded(2)

    const getTexOrFallback = (url: string, altUrl?: string): unknown => {
      return nodeTexCache.get(url) ?? (altUrl ? nodeTexCache.get(altUrl) : undefined) ?? fallbackTex
    }

    // ---------------------------------------------------------------------
    // 6. Main Animation Loop
    // ---------------------------------------------------------------------
    let lastMs = 0
    let elapsedSec = 0
    const dummy = new THREE.Object3D()
    const headDir = new THREE.Vector3(0, 0, -1)

    renderer.setAnimationLoop((nowMs) => {
      if (disposed) return
      const dtSec = lastMs > 0 ? clampNum((nowMs - lastMs) / 1000, 0.001, 0.05) : 0.016
      lastMs = nowMs

      const phase = options.getPhase()
      const paused = options.getPaused()
      if (!paused) elapsedSec += dtSec
      if (phase === 'trekking' && !paused) options.onTick(dtSec, nowMs)

      const state = options.getState()
      const atm = evaluateAtmosphere(state.hourOfDay, state.weather, state.fogDensity)

      // Active photographic node pair + lazy prefetch (current, prev, next 2)
      let idxA = 0
      let idxB = 1
      let segT = 0
      if (phase === 'prep') {
        idxA = 0
        idxB = 0
        segT = 0
      } else if (phase === 'summary') {
        const pair = findNodePair(state.pos.z)
        idxA = state.outcome === 'summit_master' ? ROUTE_A_NODES.length - 1 : pair.idxA
        idxB = idxA
        segT = 0
      } else {
        const pair = findNodePair(state.pos.z)
        idxA = pair.idxA
        idxB = pair.idxB
        segT = pair.segT
      }
      ensureNodeLoaded(idxA - 1)
      ensureNodeLoaded(idxA)
      ensureNodeLoaded(idxB)
      ensureNodeLoaded(idxB + 1)

      const nodeA = ROUTE_A_NODES[idxA]
      const nodeB = ROUTE_A_NODES[idxB]
      const hasB = nodeTexCache.has(nodeB.url)
      const texA = getTexOrFallback(nodeA.url, nodeB.url)
      const texB = hasB ? nodeTexCache.get(nodeB.url)! : texA

      // Optical dolly forward zoom-push & seamless dual-node crossfade
      arcUniforms.uTexA.value = texA
      arcUniforms.uTexB.value = texB
      arcUniforms.uMix.value = idxA === idxB || !hasB ? 0.0 : smoothstep(0.58, 0.98, segT)
      arcUniforms.uGolden.value = atm.golden
      arcUniforms.uFogAmt.value = atm.fogAmt
      arcUniforms.uFogColor.value.setRGB(atm.fogColor[0], atm.fogColor[1], atm.fogColor[2])
      arcUniforms.uStormAmt.value = atm.stormAmt
      arcUniforms.uNightFactor.value = atm.nightFactor
      arcUniforms.uSnowCover.value = clampNum(state.snowCover, 0, 1)

      if (phase === 'prep' || phase === 'summary') {
        // Gentle cinematic slow breathing pan across the real photograph
        const yawPan = Math.sin(elapsedSec * 0.16) * 0.18
        const pitchPan = Math.sin(elapsedSec * 0.11) * 0.03 + 0.01
        camera.rotation.order = 'YXZ'
        camera.rotation.set(pitchPan, yawPan, 0)
        camera.position.set(0, 0, 0)
        arcUniforms.uZoom.value = 1.08 + Math.sin(elapsedSec * 0.22) * 0.03
        arcUniforms.uZoomB.value = 1.04
        arcUniforms.uParallax.value.set(0, 0)
        arcUniforms.uHeadlampPower.value = 0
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

        // Walking head-bob + shiver + gale shake
        const paceBob = state.paceMode === 3 ? 1.48 : state.paceMode === 2 ? 1.24 : 1.0
        const bobAmp = state.isMoving ? 0.022 * (state.paceMode === 3 ? 1.28 : 1.0) : 0.004
        const bobFreq = state.isMoving ? 7.8 * paceBob : 1.7
        const bobX = Math.cos(elapsedSec * bobFreq * 0.5) * bobAmp * 0.55
        const bobY = Math.sin(elapsedSec * bobFreq) * bobAmp

        let shakeX = 0
        let shakeY = 0
        const trauma = clampNum(state.cameraShake * 0.65 + (state.nearCliffEdge ? 0.08 : 0), 0, 1)
        if (trauma > 0.02) {
          shakeX += Math.sin(elapsedSec * 37.3) * trauma * 0.022
          shakeY += Math.cos(elapsedSec * 43.1) * trauma * 0.018
        }
        if (state.frostOverlay > 0.15) {
          const shiv = state.frostOverlay * 0.007
          shakeX += Math.sin(elapsedSec * 59.0) * shiv
          shakeY += Math.cos(elapsedSec * 71.0) * shiv
        }

        camera.position.set(0, 0, 0)
        camera.rotation.order = 'YXZ'
        camera.rotation.set(
          clampNum(state.pitch + bobY + shakeY, -0.25, 0.25),
          clampNum(state.yaw + bobX + shakeX, -0.92, 0.92),
          state.isMoving ? Math.sin(elapsedSec * 3.9) * 0.009 : 0,
        )

        // Subtle zoom-push inside each node segment + subtle lateral parallax from trail offset
        const walkZoom = 1.06 + segT * 0.14 + (state.isMoving ? Math.sin(elapsedSec * bobFreq) * 0.004 : 0)
        arcUniforms.uZoom.value = walkZoom
        arcUniforms.uZoomB.value = 1.06 + Math.max(0, segT - 0.58) * 0.08
        const latOffset = clampNum((state.pos.x - sampleRidgeCenterX(state.pos.z)) * 0.004, -0.025, 0.025)
        arcUniforms.uParallax.value.set(latOffset, 0)

        // Sweeping circular headlamp cone on night photography
        const hlPower =
          state.headlampOn && state.headlampBattery > 0
            ? clampNum(0.35 + atm.nightFactor * 0.95 + atm.stormAmt * 0.35, 0.3, 1.25)
            : 0
        arcUniforms.uHeadlampPower.value = hlPower
        headDir.set(
          -Math.sin(camera.rotation.y) * Math.cos(camera.rotation.x),
          Math.sin(camera.rotation.x),
          -Math.cos(camera.rotation.y) * Math.cos(camera.rotation.x),
        ).normalize()
        arcUniforms.uHeadlampDir.value.copy(headDir)

        // Animate first-person handheld equipRig
        equipRig.visible = true
        hideTempProps()
        const hasPolesCarried = (state.inventory.poles || 0) > 0
        const eq = state.activeEquipAnim
        let showPoles = hasPolesCarried
        if (eq && eq.kind !== 'poles') {
          const eMs = Date.now() - eq.startedAtMs
          const p = clampNum(eMs / Math.max(1, eq.durationMs), 0, 1)
          if (eMs >= 0 && eMs <= eq.durationMs) {
            showPoles = false
            const swing = Math.sin(p * Math.PI)
            if (eq.kind === 'gps') {
              gpsGroup.visible = true
              gpsGroup.position.set(0.08, -0.26 + swing * 0.14, -0.34)
              gpsGroup.rotation.set(-0.35 + swing * 0.12, -0.18, 0.08)
            } else if (eq.kind === 'foil') {
              foilGroup.visible = true
              foilGroup.position.set(0, -0.05 + swing * 0.12, 0.04)
              foilGroup.rotation.set(0, 0, Math.sin(p * Math.PI * 3) * 0.04)
            } else if (eq.kind === 'stove') {
              stoveGroup.visible = true
              stoveGroup.position.set(0, -0.29 + swing * 0.10, -0.44)
              flameMesh.scale.set(1, 0.8 + Math.sin(elapsedSec * 28.0) * 0.25, 1)
            } else if (eq.kind === 'tent') {
              tentRigGroup.visible = true
              tentRigGroup.position.set(0, -0.10 + swing * 0.18, -0.05)
              tentRigGroup.rotation.z = Math.sin(p * Math.PI * 2) * 0.08
            } else if (eq.kind === 'thermos') {
              thermosGroup.visible = true
              thermosGroup.position.set(0.14, -0.28 + swing * 0.18, -0.32)
              thermosGroup.rotation.set(0.45 * swing, -0.15, 0.28 * swing)
            } else if (eq.kind === 'ration') {
              rationGroup.visible = true
              rationGroup.position.set(0.06, -0.24 + swing * 0.12, -0.32)
              rationGroup.rotation.set(-0.2, 0.15, Math.sin(p * Math.PI * 2) * 0.06)
            } else if (eq.kind === 'filter') {
              filterGroup.visible = true
              filterGroup.position.set(0.10, -0.25 + swing * 0.13, -0.32)
              filterGroup.rotation.set(-0.18, 0, 0.2)
            } else if (eq.kind === 'headlamp') {
              showPoles = true
            }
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

      // Update foreground drifting mist veil
      mistUniforms.uTime.value = elapsedSec
      mistUniforms.uColor.value.setRGB(atm.fogColor[0], atm.fogColor[1], atm.fogColor[2])
      mistUniforms.uOpacity.value =
        state.weather === 'blizzard' ? 0.34 : state.weather === 'fog' ? 0.28 : 0.0
      mistPlane.visible = mistUniforms.uOpacity.value > 0.01

      // Update wind-driven slanted snow / sleet particle system
      const snowVis =
        state.weather === 'blizzard'
          ? 0.86
          : state.weather === 'fog'
            ? 0.26
            : state.snowCover > 0.62
              ? clampNum((state.snowCover - 0.62) * 0.42, 0, 0.20)
              : 0.0
      snowInst.visible = snowVis > 0.01
      snowMat.opacity = phase === 'prep' ? snowVis * 0.5 : snowVis
      if (snowInst.visible) {
        const windX = lerpNum(1.2, 10.5, clampNum(state.windSpeedMs / 24, 0, 1))
        for (let i = 0; i < SNOW_PARTICLE_COUNT; i++) {
          const sp = snowSeeds[i]
          const px = ((sp.ox + elapsedSec * windX * 0.6 + 12) % 24) - 12
          const py = 7 - (((elapsedSec * sp.speed + sp.phase * 4) % 14 + 14) % 14)
          dummy.position.set(px, py, sp.oz)
          dummy.rotation.set(0.18, state.yaw * 0.5, -0.58 * clampNum(state.windSpeedMs / 18, 0.15, 1.0))
          dummy.scale.set(
            state.weather === 'blizzard' ? 1.3 : 0.85,
            sp.len * (state.weather === 'blizzard' ? 1.4 : 0.72),
            1,
          )
          dummy.updateMatrix()
          snowInst.setMatrixAt(i, dummy.matrix)
        }
        snowInst.instanceMatrix.needsUpdate = true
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
        nodeTexCache.clear()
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
