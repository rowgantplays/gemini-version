import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import type { VehicleCategory, VehicleDef } from './catalog'

export interface BakedWheelMount {
  ox: number
  oy: number
  oz: number
  radius: number
  width: number
  isFront: boolean
  side: -1 | 0 | 1 // +1 left (+X), -1 right (-X), 0 center double-sided (auto front)
  flushCap: boolean // true = thin outer rim+tread disc flush on baked wheel face
}

/** Measured wheel-well coordinates for GLB vehicles that ship as a single baked mesh (no separate wheel nodes). */
const BAKED_WHEEL_MOUNTS: Partial<Record<NonNullable<VehicleDef['glbKey']>, BakedWheelMount[]>> = {
  auto: [
    // Single front fork wheel (measured from auto.glb: scaled oz=1.105 -> /1.25 = 0.884)
    { ox: 0.0, oy: 0.176, oz: 0.884, radius: 0.176, width: 0.10, isFront: true, side: 0, flushCap: true },
    // Rear twin wheels (measured from auto.glb: scaled oz=-0.851, ox=±0.556 -> /1.25 = -0.681, ±0.445)
    { ox: 0.445, oy: 0.192, oz: -0.681, radius: 0.192, width: 0.11, isFront: false, side: 1, flushCap: true },
    { ox: -0.445, oy: 0.192, oz: -0.681, radius: 0.192, width: 0.11, isFront: false, side: -1, flushCap: true },
  ],
  modern: [
    { ox: 0.546, oy: 0.235, oz: 0.878, radius: 0.235, width: 0.13, isFront: true, side: 1, flushCap: true },
    { ox: -0.546, oy: 0.235, oz: 0.878, radius: 0.235, width: 0.13, isFront: true, side: -1, flushCap: true },
    { ox: 0.546, oy: 0.235, oz: -0.782, radius: 0.235, width: 0.13, isFront: false, side: 1, flushCap: true },
    { ox: -0.546, oy: 0.235, oz: -0.782, radius: 0.235, width: 0.13, isFront: false, side: -1, flushCap: true },
  ],
  city: [
    { ox: 0.648, oy: 0.295, oz: 1.19, radius: 0.295, width: 0.16, isFront: true, side: 1, flushCap: true },
    { ox: -0.648, oy: 0.295, oz: 1.19, radius: 0.295, width: 0.16, isFront: true, side: -1, flushCap: true },
    { ox: 0.642, oy: 0.295, oz: -1.08, radius: 0.295, width: 0.16, isFront: false, side: 1, flushCap: true },
    { ox: -0.642, oy: 0.295, oz: -1.08, radius: 0.295, width: 0.16, isFront: false, side: -1, flushCap: true },
  ],
  sleeper: [
    { ox: 0.576, oy: 0.305, oz: 1.245, radius: 0.305, width: 0.16, isFront: true, side: 1, flushCap: true },
    { ox: -0.576, oy: 0.305, oz: 1.245, radius: 0.305, width: 0.16, isFront: true, side: -1, flushCap: true },
    { ox: 0.578, oy: 0.305, oz: -1.01, radius: 0.305, width: 0.16, isFront: false, side: 1, flushCap: true },
    { ox: -0.578, oy: 0.305, oz: -1.01, radius: 0.305, width: 0.16, isFront: false, side: -1, flushCap: true },
  ],
}

const BAKED_SCALE_FACTORS: Partial<Record<NonNullable<VehicleDef['glbKey']>, number>> = {
  auto: 2.75 / 2.2,
  modern: 4.7 / 2.75,
  city: 10.2 / 4.4,
  sleeper: 11.2 / 4.6,
}

export function getBakedWheelMounts(glbKey?: VehicleDef['glbKey']): BakedWheelMount[] | null {
  if (!glbKey) return null
  const base = BAKED_WHEEL_MOUNTS[glbKey]
  if (!base) return null
  const s = BAKED_SCALE_FACTORS[glbKey] ?? 1
  if (s === 1) return base
  return base.map((bm) => ({
    ...bm,
    ox: bm.ox * s,
    oy: bm.oy * s,
    oz: bm.oz * s,
    radius: bm.radius * s,
    width: bm.width * s,
  }))
}

// ---------------------------------------------------------------------------
// Cached procedural PBR textures & materials (created once, zero HTTP loads)
// ---------------------------------------------------------------------------
interface WheelMaterials {
  tread: MeshStandardMaterial
  sidewall: MeshStandardMaterial
  alloy: MeshPhysicalMaterial
  darkAlloy: MeshStandardMaterial
  hubCap: MeshStandardMaterial
  lug: MeshStandardMaterial
  rotor: MeshStandardMaterial
  caliperRed: MeshStandardMaterial
  caliperDark: MeshStandardMaterial
  valve: MeshStandardMaterial
}

let _cachedMats: WheelMaterials | null = null

function makeTreadTextures(): { map: CanvasTexture; bumpMap: CanvasTexture } {
  const w = 256
  const h = 512

  const albedoCanvas = document.createElement('canvas')
  albedoCanvas.width = w
  albedoCanvas.height = h
  const actx = albedoCanvas.getContext('2d')!

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = w
  bumpCanvas.height = h
  const bctx = bumpCanvas.getContext('2d')!

  // Base dark vulcanized rubber
  actx.fillStyle = '#191c20'
  actx.fillRect(0, 0, w, h)
  bctx.fillStyle = '#c8c8c8'
  bctx.fillRect(0, 0, w, h)

  // Deep circumferential water channels
  const grooves = [56, 108, 148, 200]
  for (const gx of grooves) {
    actx.fillStyle = '#07080a'
    actx.fillRect(gx - 6, 0, 12, h)
    bctx.fillStyle = '#141414'
    bctx.fillRect(gx - 7, 0, 14, h)
  }

  // Diagonal directional chevron tread blocks & shoulder sipes (clearly readable rolling!)
  const rows = 16
  const stepY = h / rows
  for (let i = 0; i < rows; i++) {
    const y = i * stepY
    // Left shoulder lug
    actx.fillStyle = i % 2 === 0 ? '#23272d' : '#1d2025'
    actx.fillRect(0, y + 3, 46, stepY - 8)
    actx.fillStyle = '#08090b'
    actx.beginPath()
    actx.moveTo(0, y)
    actx.lineTo(50, y + 10)
    actx.lineTo(50, y + 15)
    actx.lineTo(0, y + 5)
    actx.closePath()
    actx.fill()

    bctx.fillStyle = '#0e0e0e'
    bctx.beginPath()
    bctx.moveTo(0, y)
    bctx.lineTo(52, y + 10)
    bctx.lineTo(52, y + 16)
    bctx.lineTo(0, y + 6)
    bctx.closePath()
    bctx.fill()

    // Right shoulder lug (mirrored chevron)
    actx.fillStyle = i % 2 === 0 ? '#23272d' : '#1d2025'
    actx.fillRect(210, y + 3, 46, stepY - 8)
    actx.fillStyle = '#08090b'
    actx.beginPath()
    actx.moveTo(w, y)
    actx.lineTo(206, y + 10)
    actx.lineTo(206, y + 15)
    actx.lineTo(w, y + 5)
    actx.closePath()
    actx.fill()

    bctx.fillStyle = '#0e0e0e'
    bctx.beginPath()
    bctx.moveTo(w, y)
    bctx.lineTo(204, y + 10)
    bctx.lineTo(204, y + 16)
    bctx.lineTo(w, y + 6)
    bctx.closePath()
    bctx.fill()

    // Center angled sipes
    actx.fillStyle = '#090b0d'
    actx.beginPath()
    actx.moveTo(64, y + 4)
    actx.lineTo(122, y + 16)
    actx.lineTo(122, y + 20)
    actx.lineTo(64, y + 8)
    actx.closePath()
    actx.fill()
    actx.beginPath()
    actx.moveTo(192, y + 4)
    actx.lineTo(134, y + 16)
    actx.lineTo(134, y + 20)
    actx.lineTo(192, y + 8)
    actx.closePath()
    actx.fill()

    bctx.fillStyle = '#181818'
    bctx.beginPath()
    bctx.moveTo(64, y + 4)
    bctx.lineTo(122, y + 16)
    bctx.lineTo(122, y + 21)
    bctx.lineTo(64, y + 9)
    bctx.closePath()
    bctx.fill()
    bctx.beginPath()
    bctx.moveTo(192, y + 4)
    bctx.lineTo(134, y + 16)
    bctx.lineTo(134, y + 21)
    bctx.lineTo(192, y + 9)
    bctx.closePath()
    bctx.fill()
  }

  // Subtle dusty road wear highlights across outer crowns so tread pops in sunlight
  actx.fillStyle = 'rgba(130, 126, 118, 0.14)'
  actx.fillRect(62, 0, 38, h)
  actx.fillRect(156, 0, 38, h)

  const map = new CanvasTexture(albedoCanvas)
  map.wrapS = RepeatWrapping
  map.wrapT = RepeatWrapping
  map.repeat.set(1, 2)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 8
  map.needsUpdate = true

  const bumpMap = new CanvasTexture(bumpCanvas)
  bumpMap.wrapS = RepeatWrapping
  bumpMap.wrapT = RepeatWrapping
  bumpMap.repeat.set(1, 2)
  bumpMap.anisotropy = 4
  bumpMap.needsUpdate = true

  return { map, bumpMap }
}

function makeRotorTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const cy = size / 2

  ctx.fillStyle = '#9aa1aa'
  ctx.fillRect(0, 0, size, size)

  // Concentric brushed steel lathe grooves
  for (let r = 34; r < 124; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(25,30,36,0.25)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Cross-drilled ventilation holes (8 angled triplets)
  ctx.fillStyle = '#1f2328'
  for (let i = 0; i < 8; i++) {
    const base = (i / 8) * Math.PI * 2
    for (let k = 0; k < 3; k++) {
      const a = base + k * 0.095
      const r = 68 + k * 18
      ctx.beginPath()
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3.6, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Center bell
  ctx.fillStyle = '#333840'
  ctx.beginPath()
  ctx.arc(cx, cy, 42, 0, Math.PI * 2)
  ctx.fill()

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function getWheelMaterials(): WheelMaterials {
  if (_cachedMats) return _cachedMats
  const { map: treadMap, bumpMap: treadBump } = makeTreadTextures()
  const rotorMap = makeRotorTexture()

  _cachedMats = {
    tread: new MeshStandardMaterial({
      map: treadMap,
      bumpMap: treadBump,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.45,
    }),
    sidewall: new MeshStandardMaterial({
      color: '#1b1f24',
      roughness: 0.84,
      metalness: 0.05,
      envMapIntensity: 0.5,
    }),
    alloy: new MeshPhysicalMaterial({
      color: '#dde2e8',
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.35,
    }),
    darkAlloy: new MeshStandardMaterial({
      color: '#2d333b',
      roughness: 0.38,
      metalness: 0.72,
      envMapIntensity: 0.9,
    }),
    hubCap: new MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.32,
      metalness: 0.78,
    }),
    lug: new MeshStandardMaterial({
      color: '#b9c1ca',
      roughness: 0.26,
      metalness: 0.92,
    }),
    rotor: new MeshStandardMaterial({
      map: rotorMap,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.1,
    }),
    caliperRed: new MeshPhysicalMaterial({
      color: '#c81e1e',
      roughness: 0.28,
      metalness: 0.35,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
    }),
    caliperDark: new MeshStandardMaterial({
      color: '#3f4752',
      roughness: 0.45,
      metalness: 0.6,
    }),
    valve: new MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.3,
      metalness: 0.7,
    }),
  }
  return _cachedMats
}

/**
 * Populate one outer rim face (spokes, lip, hub cap, 5 lug bolts, valve stem marker)
 * facing strictly outward along `+X` (dir = +1) or `-X` (dir = -1).
 */
function appendAlloyFace(
  group: Group,
  rimRadius: number,
  faceX: number,
  dir: 1 | -1,
  spokeCount: number,
  mats: WheelMaterials,
): void {
  const lipGeo = new TorusGeometry(rimRadius * 0.96, rimRadius * 0.085, 10, 28)
  lipGeo.rotateY(Math.PI / 2)
  const lip = new Mesh(lipGeo, mats.alloy)
  lip.position.x = faceX - dir * 0.008
  lip.castShadow = true
  group.add(lip)

  // Center raised hub cap
  const hubGeo = new CylinderGeometry(rimRadius * 0.24, rimRadius * 0.27, rimRadius * 0.14, 16)
  hubGeo.rotateZ(Math.PI / 2)
  const hub = new Mesh(hubGeo, mats.hubCap)
  hub.position.x = faceX
  group.add(hub)

  // Metallic center emblem ring (clear focal point at hub)
  const capRingGeo = new TorusGeometry(rimRadius * 0.13, rimRadius * 0.025, 6, 16)
  capRingGeo.rotateY(Math.PI / 2)
  const capRing = new Mesh(capRingGeo, mats.alloy)
  capRing.position.x = faceX + dir * (rimRadius * 0.068)
  group.add(capRing)

  // Directional machined spokes (5 spokes for cars, 6 heavy spokes for buses)
  const spokeLen = rimRadius * 0.78
  const spokeGeo = new BoxGeometry(rimRadius * 0.09, spokeLen, rimRadius * 0.16)
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2
    const spoke = new Mesh(spokeGeo, mats.alloy)
    const midR = rimRadius * 0.56
    spoke.position.set(faceX - dir * rimRadius * 0.02, Math.cos(angle) * midR, Math.sin(angle) * midR)
    // Slight directional twist so spin orientation reads unmistakably even at a glance
    spoke.rotation.x = angle + 0.14 * dir
    spoke.castShadow = true
    group.add(spoke)
  }

  // 5 dark-contrast lug bolts spaced evenly around the hub
  const lugGeo = new CylinderGeometry(rimRadius * 0.045, rimRadius * 0.045, rimRadius * 0.11, 6)
  lugGeo.rotateZ(Math.PI / 2)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.25
    const r = rimRadius * 0.34
    const lug = new Mesh(lugGeo, mats.lug)
    lug.position.set(faceX + dir * (rimRadius * 0.035), Math.cos(a) * r, Math.sin(a) * r)
    group.add(lug)
  }

  // Single bright amber/gold valve stem + balancing tab marker (makes rotation unmistakably clear without blur!)
  const valveGeo = new BoxGeometry(rimRadius * 0.08, rimRadius * 0.12, rimRadius * 0.075)
  const valve = new Mesh(valveGeo, mats.valve)
  valve.position.set(faceX + dir * 0.004, rimRadius * 0.84, 0)
  group.add(valve)
}

/**
 * Create a high-detail spinning wheel group centered on (0, 0, 0) with axle along local X.
 * - Full mode (`flushCap = false`): full treaded tyre + sidewalls + recessed rim barrel + spokes + hub + lugs.
 * - Flush cap mode (`flushCap = true`): thin outer treaded ring + spokes + hub + lugs for baked-wheel GLBs.
 */
export function buildSpinningWheelGroup(
  radius: number,
  width: number,
  side: -1 | 0 | 1,
  category: VehicleCategory,
  flushCap = false,
): Group {
  const mats = getWheelMaterials()
  const grp = new Group()
  const spokeCount = category === 'bus' ? 6 : category === 'auto' ? 4 : 5
  const rimRatio = category === 'bus' ? 0.58 : category === 'auto' ? 0.58 : 0.64
  const rimRadius = radius * rimRatio

  if (flushCap) {
    // Sleek rotating wheel assembly mounted flush on outer baked wheel face (no z-fighting, no double tyre blob)
    const dir: 1 | -1 = side === -1 ? -1 : 1
    const capThickness = Math.max(0.022, width * 0.26)
    const treadBandGeo = new CylinderGeometry(radius * 0.985, radius * 0.985, capThickness, 28, 1, true)
    treadBandGeo.rotateZ(Math.PI / 2)
    const treadBand = new Mesh(treadBandGeo, mats.tread)
    treadBand.position.x = side === 0 ? 0 : -dir * (capThickness * 0.3)
    treadBand.castShadow = true
    grp.add(treadBand)

    const backDiscGeo = new CylinderGeometry(rimRadius * 1.02, rimRadius * 1.02, 0.012, 24)
    backDiscGeo.rotateZ(Math.PI / 2)
    const backDisc = new Mesh(backDiscGeo, mats.darkAlloy)
    backDisc.position.x = side === 0 ? 0 : -dir * 0.004
    grp.add(backDisc)

    if (side === 0) {
      // Single centered front wheel (auto rickshaw) — render alloy face on BOTH sides
      appendAlloyFace(grp, rimRadius, width * 0.44, 1, spokeCount, mats)
      appendAlloyFace(grp, rimRadius, -width * 0.44, -1, spokeCount, mats)
    } else {
      // Sidewall ring between tyre tread and rim lip
      const swGeo = new TorusGeometry(radius * 0.80, radius * 0.16, 8, 28)
      swGeo.rotateY(Math.PI / 2)
      const sw = new Mesh(swGeo, mats.sidewall)
      sw.scale.set(0.18, 1, 1)
      sw.position.x = dir * 0.002
      grp.add(sw)
      appendAlloyFace(grp, rimRadius, dir * 0.014, dir, spokeCount, mats)
    }
    return grp
  }

  // Full 3D treaded tyre with open cylindrical tread + sculpted chamfered rubber sidewalls
  const treadGeo = new CylinderGeometry(radius, radius, width * 0.88, 32, 1, true)
  treadGeo.rotateZ(Math.PI / 2)
  const tread = new Mesh(treadGeo, mats.tread)
  tread.castShadow = true
  tread.receiveShadow = true
  grp.add(tread)

  // Raised rubber sidewall shoulders on both sides (natural rounded profile)
  const shoulderGeo = new TorusGeometry(radius * 0.895, radius * 0.105, 10, 32)
  shoulderGeo.rotateY(Math.PI / 2)
  for (const s of [-1, 1] as const) {
    const sh = new Mesh(shoulderGeo, mats.sidewall)
    sh.position.x = s * (width * 0.41)
    sh.scale.set(0.55, 1, 1)
    grp.add(sh)
  }

  // Closed dark rubber sidewall backing discs inside the tyre cavity
  const swBackingGeo = new CylinderGeometry(radius * 0.92, radius * 0.92, width * 0.72, 28)
  swBackingGeo.rotateZ(Math.PI / 2)
  const swBacking = new Mesh(swBackingGeo, mats.sidewall)
  grp.add(swBacking)

  // Recessed inner alloy rim barrel (visible behind spokes)
  const barrelGeo = new CylinderGeometry(rimRadius * 0.97, rimRadius * 0.97, width * 0.78, 24, 1, true)
  barrelGeo.rotateZ(Math.PI / 2)
  const barrel = new Mesh(barrelGeo, mats.darkAlloy)
  grp.add(barrel)

  // Outward machined 5-spoke alloy face (plus inner face on bikes/centered wheels)
  if (side === 0) {
    appendAlloyFace(grp, rimRadius, width * 0.44, 1, spokeCount, mats)
    appendAlloyFace(grp, rimRadius, -width * 0.44, -1, spokeCount, mats)
  } else {
    appendAlloyFace(grp, rimRadius, side * (width * 0.44), side, spokeCount, mats)
    // Subtle dark rear wheel backing hub on the inside face so wheel never looks hollow from underneath
    const innerHubGeo = new CylinderGeometry(rimRadius * 0.65, rimRadius * 0.65, 0.03, 16)
    innerHubGeo.rotateZ(Math.PI / 2)
    const innerHub = new Mesh(innerHubGeo, mats.darkAlloy)
    innerHub.position.x = -side * (width * 0.36)
    grp.add(innerHub)
  }

  return grp
}

/**
 * Create a NON-spinning brake rotor + caliper assembly mounted directly on the steering knuckle
 * (`wheelSteerRefs[i]`), so the brake caliper stays stationary while the alloy spokes spin past it!
 */
export function buildStaticBrakeAssembly(
  radius: number,
  width: number,
  side: -1 | 0 | 1,
  category: VehicleCategory,
): Group {
  const mats = getWheelMaterials()
  const grp = new Group()
  const dir: 1 | -1 = side === -1 ? -1 : 1
  const rotorRadius = radius * (category === 'bus' ? 0.42 : 0.48)
  const rotorX = side === 0 ? 0 : dir * (width * 0.24)

  // Brushed steel ventilated brake rotor disc (stationary inside hub)
  const rotorGeo = new CylinderGeometry(rotorRadius, rotorRadius, 0.026, 24)
  rotorGeo.rotateZ(Math.PI / 2)
  const rotor = new Mesh(rotorGeo, mats.rotor)
  rotor.position.x = rotorX
  grp.add(rotor)

  // Painted brake caliper clamping the upper-rear arc of the rotor
  const caliperMat = category === 'car' ? mats.caliperRed : mats.caliperDark
  const calGeo = new BoxGeometry(0.055, rotorRadius * 0.72, rotorRadius * 0.48)
  const caliper = new Mesh(calGeo, caliperMat)
  caliper.position.set(rotorX + dir * 0.02, rotorRadius * 0.28, -rotorRadius * 0.72)
  caliper.rotation.x = 0.35
  grp.add(caliper)

  return grp
}

/** Dispose geometries inside a wheel/brake group without disposing shared PBR materials. */
export function disposeWheelGroupGeometries(grp: Group): void {
  grp.traverse((obj) => {
    if (obj instanceof Mesh && obj.geometry) {
      obj.geometry.dispose()
    }
  })
}
