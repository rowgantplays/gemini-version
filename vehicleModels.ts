import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Material,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface WheelSpec {
  geo: BufferGeometry
  mat: Material
  offset: [number, number, number]
  radius: number
  isFront: boolean
}

export interface VehiclePart {
  geo: BufferGeometry
  mat: Material
}

export interface VehicleRig {
  name: string
  bodyParts: VehiclePart[]
  wheels: WheelSpec[]
  length: number
  width: number
  height: number
  headlights?: [number, number, number][]
  taillights?: [number, number, number][]
}

/** Shared night intensity factor updated by Atmosphere in world.tsx */
export const vehicleNight = { value: 0 }

/** Ensure geometry is non-indexed with position, normal, and vertex color (no uv) for safe merging. */
function normalizeForMerge(raw: BufferGeometry, hex: string): BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  if (g.getAttribute('uv')) g.deleteAttribute('uv')
  if (g.getAttribute('tangent')) g.deleteAttribute('tangent')
  // Keep only position + normal so mergeGeometries never fails
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
  }
  const count = g.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  const col = new Color(hex)
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return g
}

function paint(raw: BufferGeometry, hex: string): BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  if (g.getAttribute('uv')) g.deleteAttribute('uv')
  if (g.getAttribute('tangent')) g.deleteAttribute('tangent')
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
  }
  const count = g.getAttribute('position').count
  const arr = new Float32Array(count * 3)
  const c = new Color(hex)
  for (let i = 0; i < arr.length; i += 3) {
    arr[i] = c.r
    arr[i + 1] = c.g
    arr[i + 2] = c.b
  }
  g.setAttribute('color', new Float32BufferAttribute(arr, 3))
  return g
}

function safeMerge(parts: BufferGeometry[]): BufferGeometry {
  if (parts.length === 1) return parts[0]
  const merged = mergeGeometries(parts, false)
  if (!merged) {
    throw new Error('Failed to merge vehicle geometries')
  }
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

/** Shared PBR materials — pooled across all procedural vehicles for minimal draw calls. */
const _mats = new Map<string, Material>()

function getPaintMat(): MeshPhysicalMaterial {
  if (!_mats.has('paint')) {
    _mats.set(
      'paint',
      new MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.3,
        metalness: 0.4,
        clearcoat: 0.65,
        clearcoatRoughness: 0.16,
      }),
    )
  }
  return _mats.get('paint') as MeshPhysicalMaterial
}

function getTrimMat(): MeshStandardMaterial {
  if (!_mats.has('trim')) {
    _mats.set(
      'trim',
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.62,
        metalness: 0.25,
      }),
    )
  }
  return _mats.get('trim') as MeshStandardMaterial
}

function getChromeMat(): MeshStandardMaterial {
  if (!_mats.has('chrome')) {
    _mats.set(
      'chrome',
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.18,
        metalness: 0.9,
      }),
    )
  }
  return _mats.get('chrome') as MeshStandardMaterial
}

function getGlassMat(): MeshPhysicalMaterial {
  if (!_mats.has('glass')) {
    _mats.set(
      'glass',
      new MeshPhysicalMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        roughness: 0.08,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.2,
      }),
    )
  }
  return _mats.get('glass') as MeshPhysicalMaterial
}

function getRubberMat(): MeshStandardMaterial {
  if (!_mats.has('rubber')) {
    _mats.set(
      'rubber',
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.04,
      }),
    )
  }
  return _mats.get('rubber') as MeshStandardMaterial
}

function getLightMat(): MeshStandardMaterial {
  if (!_mats.has('lights')) {
    const m = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.15,
      metalness: 0.05,
      emissive: new Color('#ffffff'),
      emissiveIntensity: 0.55,
    })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = vehicleNight
      shader.fragmentShader =
        'uniform float uNight;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance = vColor.rgb * (0.45 + uNight * 2.2);',
        )
    }
    m.customProgramCacheKey = () => 'vehicle-emissive-lights'
    _mats.set('lights', m)
  }
  return _mats.get('lights') as MeshStandardMaterial
}

function getWheelMergedMat(): MeshStandardMaterial {
  if (!_mats.has('wheel')) {
    _mats.set(
      'wheel',
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.35,
      }),
    )
  }
  return _mats.get('wheel') as MeshStandardMaterial
}

/** Soft procedural radial contact shadow texture (zero external files). */
let _shadowTex: CanvasTexture | null = null
export function getContactShadowTexture(): CanvasTexture {
  if (_shadowTex) return _shadowTex
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62)
  grad.addColorStop(0, 'rgba(10, 12, 16, 0.52)')
  grad.addColorStop(0.55, 'rgba(10, 12, 16, 0.28)')
  grad.addColorStop(1, 'rgba(10, 12, 16, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  _shadowTex = tex
  return tex
}

let _shadowGeo: PlaneGeometry | null = null
export function getContactShadowGeo(): PlaneGeometry {
  if (!_shadowGeo) {
    _shadowGeo = new PlaneGeometry(1, 1)
    _shadowGeo.rotateX(-Math.PI / 2)
  }
  return _shadowGeo
}

let _shadowMat: MeshBasicMaterial | null = null
export function getContactShadowMat(): MeshBasicMaterial {
  if (!_shadowMat) {
    _shadowMat = new MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  }
  return _shadowMat
}

/** Helper to extrude a 2D side-profile shape (x=z forward, y=y up) along X axis centered at X=0. */
function extrudeSideProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.04,
  bevelThickness = 0.04,
  bevelSegments = 2,
): BufferGeometry {
  const shape = new Shape()
  pts.forEach(([z, y], i) => {
    if (i === 0) shape.moveTo(z, y)
    else shape.lineTo(z, y)
  })
  shape.closePath()
  const depth = Math.max(0.02, width - bevelThickness * 2)
  const geo = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments: 6,
  })
  // Extrude builds in XY with extrusion along +Z; rotate so shape X -> +Z, shape Y -> +Y, depth -> X centered
  geo.translate(0, 0, -depth / 2)
  geo.rotateY(-Math.PI / 2)
  return geo
}

/** Build a realistic sculpted wheel (tire + sidewall + alloy rim + spokes + center hub) centered at origin, axis along X. */
function createDetailedWheelGeo(
  radius: number,
  width: number,
  rimColor = '#c8ced6',
  tireColor = '#1c1e22',
  spokes = 5,
): BufferGeometry {
  const parts: BufferGeometry[] = []
  const innerR = radius * 0.62
  const tubeR = (radius - innerR) * 0.56
  const torusR = radius - tubeR * 0.88

  // Main rounded rubber tire torus (rotated so hole faces X)
  const tire = new TorusGeometry(torusR, tubeR, 10, 18)
  tire.scale(1, 1, Math.max(0.5, width / (tubeR * 2.1)))
  tire.rotateY(Math.PI / 2)
  parts.push(paint(tire, tireColor))

  // Inner tire carcass cylinder (fills slight gap between torus inner edge & rim)
  const carcass = new CylinderGeometry(innerR * 1.06, innerR * 1.06, width * 0.88, 16)
  carcass.rotateZ(Math.PI / 2)
  parts.push(paint(carcass, '#24272c'))

  // Rim outer barrel
  const rimOuter = new CylinderGeometry(innerR, innerR, width * 0.94, 14)
  rimOuter.rotateZ(Math.PI / 2)
  parts.push(paint(rimOuter, rimColor))

  // Dark inner brake cavity on both sides for depth
  for (const side of [-1, 1]) {
    const cavity = new CylinderGeometry(innerR * 0.82, innerR * 0.82, width * 0.08, 12)
    cavity.rotateZ(Math.PI / 2)
    cavity.translate(side * width * 0.44, 0, 0)
    parts.push(paint(cavity, '#2d323a'))

    // Brake disc visible inside
    const disc = new CylinderGeometry(innerR * 0.6, innerR * 0.6, width * 0.04, 10)
    disc.rotateZ(Math.PI / 2)
    disc.translate(side * width * 0.46, 0, 0)
    parts.push(paint(disc, '#8a929e'))

    // Spokes
    for (let i = 0; i < spokes; i++) {
      const ang = (i / spokes) * Math.PI * 2
      const spoke = new CylinderGeometry(radius * 0.055, radius * 0.068, innerR * 0.9, 6)
      spoke.translate(0, innerR * 0.44, 0)
      spoke.rotateX(ang)
      spoke.translate(side * width * 0.47, 0, 0)
      parts.push(paint(spoke, rimColor))
    }

    // Center hub cap
    const hub = new CylinderGeometry(innerR * 0.24, innerR * 0.26, width * 0.12, 10)
    hub.rotateZ(Math.PI / 2)
    hub.translate(side * width * 0.48, 0, 0)
    parts.push(paint(hub, '#e0e5ec'))
  }

  return safeMerge(parts)
}

/** Build a slim motorcycle/scooter tire with brake rotor & alloy spokes. */
function createMotoWheelGeo(radius: number, width: number, rimColor = '#9aa3ad', spokes = 6): BufferGeometry {
  const parts: BufferGeometry[] = []
  const innerR = radius * 0.68
  const tubeR = (radius - innerR) * 0.56
  const torusR = radius - tubeR * 0.86

  const tire = new TorusGeometry(torusR, tubeR, 10, 20)
  tire.scale(1, 1, Math.max(0.6, width / (tubeR * 2)))
  tire.rotateY(Math.PI / 2)
  parts.push(paint(tire, '#191b1f'))

  // Rim ring
  const rim = new TorusGeometry(innerR, radius * 0.045, 8, 18)
  rim.rotateY(Math.PI / 2)
  parts.push(paint(rim, rimColor))

  // Center axle hub
  const hub = new CylinderGeometry(radius * 0.16, radius * 0.16, width * 1.1, 10)
  hub.rotateZ(Math.PI / 2)
  parts.push(paint(hub, '#cfd5dd'))

  // Brake disc on left side
  const disc = new CylinderGeometry(innerR * 0.62, innerR * 0.62, 0.018, 14)
  disc.rotateZ(Math.PI / 2)
  disc.translate(width * 0.45, 0, 0)
  parts.push(paint(disc, '#a8b0ba'))

  // Radial spokes
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2
    const spoke = new CylinderGeometry(0.012, 0.014, innerR * 1.9, 5)
    spoke.rotateX(a)
    parts.push(paint(spoke, rimColor))
  }

  return safeMerge(parts)
}

/**
 * Heavy Indian Highway Cargo Truck (inspired by Bengaluru logistics trucks).
 * Faces +Z, sits flush at y = 0.
 */
export function createTruckRig(cabColor = '#d96b1f', cargoColor = '#e2e6ea', name = 'Truck'): VehicleRig {
  const paintParts: BufferGeometry[] = []
  const trimParts: BufferGeometry[] = []
  const chromeParts: BufferGeometry[] = []
  const glassParts: BufferGeometry[] = []
  const lightParts: BufferGeometry[] = []
  const rubberParts: BufferGeometry[] = []

  const wCab = 1.44
  const wCargo = 1.54
  const wheelR = 0.36
  const wheelW = 0.24

  // Chassis frame rails (twin tubular I-beams + crossmembers)
  for (const x of [-0.42, 0.42]) {
    const rail = new CylinderGeometry(0.065, 0.065, 4.35, 8)
    rail.rotateX(Math.PI / 2)
    rail.translate(x, 0.44, -0.08)
    trimParts.push(paint(rail, '#22262c'))
  }
  for (const z of [-2.0, -1.0, 0.0, 1.0, 1.9]) {
    const cross = new CylinderGeometry(0.045, 0.045, 0.88, 6)
    cross.rotateZ(Math.PI / 2)
    cross.translate(0, 0.44, z)
    trimParts.push(paint(cross, '#2c3138'))
  }

  // Sculpted cab side profile (aerodynamic sloped front + roof crown)
  const cabGeo = extrudeSideProfile(
    [
      [0.65, 0.48],
      [1.82, 0.48],
      [1.96, 0.62],
      [2.02, 1.02],
      [1.9, 1.45],
      [1.62, 1.92],
      [1.42, 2.02],
      [0.68, 2.02],
      [0.62, 1.88],
    ],
    wCab,
    0.06,
    0.06,
    2,
  )
  paintParts.push(paint(cabGeo, cabColor))

  // Roof aerodynamic wind deflector fairing
  const fairing = extrudeSideProfile(
    [
      [0.65, 2.0],
      [1.36, 2.0],
      [1.06, 2.34],
      [0.62, 2.48],
    ],
    wCab * 0.92,
    0.035,
    0.04,
    2,
  )
  paintParts.push(paint(fairing, cabColor))

  // Flared cab front wheel arches
  for (const side of [-1, 1]) {
    const arch = new TorusGeometry(wheelR + 0.06, 0.055, 8, 14, Math.PI)
    arch.rotateY(Math.PI / 2)
    arch.translate(side * (wCab / 2 - 0.02), wheelR + 0.02, 1.24)
    trimParts.push(paint(arch, '#1f2329'))
  }

  // Sculpted front bumper
  const bumper = extrudeSideProfile(
    [
      [1.8, 0.3],
      [2.08, 0.3],
      [2.12, 0.42],
      [2.06, 0.58],
      [1.8, 0.58],
    ],
    wCab + 0.08,
    0.04,
    0.04,
    2,
  )
  trimParts.push(paint(bumper, '#2a2f36'))

  // Front radiator grille chrome slats
  for (let i = 0; i < 4; i++) {
    const slat = new CylinderGeometry(0.022, 0.022, 0.88, 6)
    slat.rotateZ(Math.PI / 2)
    slat.translate(0, 0.72 + i * 0.1, 2.02)
    chromeParts.push(paint(slat, '#cfd6df'))
  }
  const grilleRecess = extrudeSideProfile(
    [
      [1.92, 0.65],
      [2.01, 0.65],
      [2.01, 1.1],
      [1.92, 1.1],
    ],
    0.94,
    0.015,
    0.015,
    1,
  )
  trimParts.push(paint(grilleRecess, '#15181d'))

  // Curved recessed windshield
  const windshield = extrudeSideProfile(
    [
      [1.86, 1.24],
      [1.95, 1.24],
      [1.7, 1.84],
      [1.61, 1.84],
    ],
    wCab - 0.14,
    0.02,
    0.02,
    1,
  )
  glassParts.push(paint(windshield, '#1c3348'))

  // Side cab windows
  for (const side of [-1, 1]) {
    const win = extrudeSideProfile(
      [
        [0.86, 1.28],
        [1.56, 1.28],
        [1.46, 1.78],
        [0.86, 1.78],
      ],
      0.06,
      0.01,
      0.01,
      1,
    )
    win.translate(side * (wCab / 2 - 0.01), 0, 0)
    glassParts.push(paint(win, '#1c3348'))

    // Side mirror stalk (curved tube) + rounded mirror housing
    const stalkCurve = new CatmullRomCurve3([
      new Vector3(side * (wCab / 2 - 0.02), 1.56, 1.62),
      new Vector3(side * (wCab / 2 + 0.15), 1.54, 1.68),
      new Vector3(side * (wCab / 2 + 0.15), 1.38, 1.68),
    ])
    chromeParts.push(paint(new TubeGeometry(stalkCurve, 6, 0.016, 6, false), '#9ca5b0'))
    const mirror = new SphereGeometry(0.08, 8, 6)
    mirror.scale(0.45, 1.35, 0.65)
    mirror.translate(side * (wCab / 2 + 0.15), 1.46, 1.68)
    trimParts.push(paint(mirror, '#1c2026'))

    // Side cylindrical fuel tank
    const tank = new CylinderGeometry(0.18, 0.18, 0.9, 12)
    tank.rotateX(Math.PI / 2)
    tank.translate(side * 0.56, 0.42, 0.15)
    chromeParts.push(paint(tank, '#7c8591'))

    // Door handle chrome detail
    const handle = new CylinderGeometry(0.015, 0.015, 0.14, 6)
    handle.rotateX(Math.PI / 2)
    handle.translate(side * (wCab / 2 + 0.01), 1.05, 1.05)
    chromeParts.push(paint(handle, '#dde3eb'))
  }

  // Vertical chrome exhaust stack behind cab
  const exhaustCurve = new CatmullRomCurve3([
    new Vector3(-0.62, 0.5, 0.55),
    new Vector3(-0.76, 0.72, 0.55),
    new Vector3(-0.76, 2.38, 0.55),
    new Vector3(-0.76, 2.52, 0.45),
  ])
  chromeParts.push(paint(new TubeGeometry(exhaustCurve, 10, 0.045, 8, false), '#d4dae2'))

  // Sculpted beveled cargo container (with curved top corners + vertical stiffening ribs)
  const cargoGeo = extrudeSideProfile(
    [
      [-2.28, 0.58],
      [0.48, 0.58],
      [0.48, 2.52],
      [0.42, 2.62],
      [-2.22, 2.62],
      [-2.28, 2.52],
    ],
    wCargo,
    0.045,
    0.045,
    2,
  )
  paintParts.push(paint(cargoGeo, cargoColor))

  // Side accent stripe band + cargo ribs along both sides
  const stripe = extrudeSideProfile(
    [
      [-2.24, 1.06],
      [0.44, 1.06],
      [0.44, 1.24],
      [-2.24, 1.24],
    ],
    wCargo + 0.02,
    0.01,
    0.01,
    1,
  )
  paintParts.push(paint(stripe, cabColor))

  for (let i = 0; i < 6; i++) {
    const zRib = -1.96 + i * 0.44
    for (const side of [-1, 1]) {
      const rib = new CylinderGeometry(0.028, 0.028, 1.88, 6)
      rib.translate(side * (wCargo / 2 + 0.005), 1.58, zRib)
      trimParts.push(paint(rib, '#c2c8d0'))
    }
  }

  // Rear doors seam + chrome locking bars
  for (const x of [-0.22, 0.22]) {
    const bar = new CylinderGeometry(0.018, 0.018, 1.75, 6)
    bar.translate(x, 1.56, -2.31)
    chromeParts.push(paint(bar, '#cfd6de'))
  }

  // Rear rubber mudflaps & underride guard
  for (const side of [-1, 1]) {
    const flap = new CylinderGeometry(0.18, 0.18, 0.03, 8)
    flap.rotateX(Math.PI / 2)
    flap.scale(0.8, 0.9, 1)
    flap.translate(side * 0.56, 0.28, -2.1)
    rubberParts.push(paint(flap, '#17191c'))
  }

  // Rounded glowing headlights & fog lights
  const headlights: [number, number, number][] = []
  for (const side of [-1, 1]) {
    const hlPos: [number, number, number] = [side * 0.52, 0.72, 2.04]
    headlights.push(hlPos)
    const hl = new SphereGeometry(0.095, 10, 8)
    hl.scale(1.15, 0.85, 0.45)
    hl.translate(...hlPos)
    lightParts.push(paint(hl, '#fff5cc'))

    const fog = new SphereGeometry(0.055, 8, 6)
    fog.scale(1, 0.8, 0.4)
    fog.translate(side * 0.56, 0.45, 2.11)
    lightParts.push(paint(fog, '#ffdf99'))

    // Amber roof marker lights
    const mark = new SphereGeometry(0.04, 6, 6)
    mark.translate(side * 0.45, 2.05, 1.58)
    lightParts.push(paint(mark, '#ff9d2e'))
  }

  // Rounded LED taillight bars
  const taillights: [number, number, number][] = []
  for (const side of [-1, 1]) {
    const tlPos: [number, number, number] = [side * 0.54, 0.52, -2.31]
    taillights.push(tlPos)
    const tl = new SphereGeometry(0.085, 8, 6)
    tl.scale(1.8, 0.55, 0.35)
    tl.translate(...tlPos)
    lightParts.push(paint(tl, '#ff2020'))
  }

  // Rear axle wheel arches
  for (const side of [-1, 1]) {
    const fenderCurve = new CatmullRomCurve3([
      new Vector3(side * 0.62, 0.38, -1.96),
      new Vector3(side * 0.62, 0.74, -1.68),
      new Vector3(side * 0.62, 0.74, -0.78),
      new Vector3(side * 0.62, 0.38, -0.5),
    ])
    trimParts.push(paint(new TubeGeometry(fenderCurve, 14, 0.055, 6, false), '#1f2329'))
  }

  const frontWheelGeo = createDetailedWheelGeo(wheelR, wheelW, '#b8c0c8', '#1a1c20', 6)
  const rearWheelGeo = createDetailedWheelGeo(wheelR, wheelW * 1.45, '#b8c0c8', '#1a1c20', 6)

  return scaleVehicleRig({
    name,
    bodyParts: [
      { geo: safeMerge(paintParts), mat: getPaintMat() },
      { geo: safeMerge(trimParts), mat: getTrimMat() },
      { geo: safeMerge(chromeParts), mat: getChromeMat() },
      { geo: safeMerge(glassParts), mat: getGlassMat() },
      { geo: safeMerge(rubberParts), mat: getRubberMat() },
      { geo: safeMerge(lightParts), mat: getLightMat() },
    ],
    wheels: [
      { geo: frontWheelGeo, mat: getWheelMergedMat(), offset: [0.64, wheelR, 1.24], radius: wheelR, isFront: true },
      { geo: frontWheelGeo, mat: getWheelMergedMat(), offset: [-0.64, wheelR, 1.24], radius: wheelR, isFront: true },
      { geo: rearWheelGeo, mat: getWheelMergedMat(), offset: [0.58, wheelR, -0.82], radius: wheelR, isFront: false },
      { geo: rearWheelGeo, mat: getWheelMergedMat(), offset: [-0.58, wheelR, -0.82], radius: wheelR, isFront: false },
      { geo: rearWheelGeo, mat: getWheelMergedMat(), offset: [0.58, wheelR, -1.62], radius: wheelR, isFront: false },
      { geo: rearWheelGeo, mat: getWheelMergedMat(), offset: [-0.58, wheelR, -1.62], radius: wheelR, isFront: false },
    ],
    length: 4.5,
    width: wCargo,
    height: 2.65,
    headlights,
    taillights,
  }, 8.8)
}

/**
 * Detailed Street Motorcycle with sculpted tank, fairing, exhaust, fork, handlebars, and helmeted rider.
 * Faces +Z, sits flush at y = 0.
 */
export function createMotorcycleRig(bodyColor = '#b91c1c', jacketColor = '#1f2937', name = 'Motorcycle', includeBakedRider = false): VehicleRig {
  const paintParts: BufferGeometry[] = []
  const trimParts: BufferGeometry[] = []
  const chromeParts: BufferGeometry[] = []
  const glassParts: BufferGeometry[] = []
  const lightParts: BufferGeometry[] = []

  const wheelR = 0.31
  const wheelW = 0.11

  // Tubular cradle frame & swingarm
  for (const side of [-1, 1]) {
    const swing = new CatmullRomCurve3([
      new Vector3(side * 0.08, 0.32, -0.66),
      new Vector3(side * 0.1, 0.42, -0.18),
    ])
    trimParts.push(paint(new TubeGeometry(swing, 6, 0.025, 6, false), '#2b3038'))

    // Front telescopic chrome fork tubes
    const fork = new CatmullRomCurve3([
      new Vector3(side * 0.085, 0.31, 0.68),
      new Vector3(side * 0.085, 0.96, 0.42),
    ])
    chromeParts.push(paint(new TubeGeometry(fork, 6, 0.022, 7, false), '#cfd6df'))
  }

  // Sculpted teardrop fuel tank & front fairing profile
  const tank = new SphereGeometry(0.18, 12, 10)
  tank.scale(0.95, 0.72, 1.85)
  tank.translate(0, 0.84, 0.16)
  paintParts.push(paint(tank, bodyColor))

  // Front sport headlight cowl / fairing
  const cowl = extrudeSideProfile(
    [
      [0.36, 0.78],
      [0.64, 0.8],
      [0.66, 0.98],
      [0.44, 1.08],
      [0.32, 0.96],
    ],
    0.34,
    0.04,
    0.04,
    2,
  )
  paintParts.push(paint(cowl, bodyColor))

  // Curved tinted windscreen
  const screen = extrudeSideProfile(
    [
      [0.46, 1.02],
      [0.54, 1.02],
      [0.4, 1.2],
      [0.34, 1.18],
    ],
    0.26,
    0.015,
    0.015,
    1,
  )
  glassParts.push(paint(screen, '#1d364d'))

  // Sculpted engine block (rounded cylinder crankcase + cooling fins)
  const engine = new CylinderGeometry(0.16, 0.16, 0.24, 10)
  engine.rotateZ(Math.PI / 2)
  engine.translate(0, 0.5, 0.06)
  chromeParts.push(paint(engine, '#4b5563'))
  const cyl = new CylinderGeometry(0.1, 0.12, 0.26, 8)
  cyl.rotateX(0.25)
  cyl.translate(0, 0.66, 0.12)
  chromeParts.push(paint(cyl, '#647080'))

  // Swept chrome exhaust pipe + muffler
  const exh = new CatmullRomCurve3([
    new Vector3(0.1, 0.58, 0.22),
    new Vector3(0.18, 0.34, 0.05),
    new Vector3(0.19, 0.34, -0.35),
    new Vector3(0.19, 0.44, -0.78),
  ])
  chromeParts.push(paint(new TubeGeometry(exh, 12, 0.036, 8, false), '#c8d0da'))

  // Stepped contoured saddle seat
  const seat = extrudeSideProfile(
    [
      [-0.58, 0.72],
      [-0.08, 0.72],
      [0.02, 0.78],
      [-0.22, 0.82],
      [-0.64, 0.88],
      [-0.72, 0.82],
    ],
    0.24,
    0.035,
    0.035,
    2,
  )
  trimParts.push(paint(seat, '#181a1f'))

  // Sleek tail section
  const tail = extrudeSideProfile(
    [
      [-0.86, 0.82],
      [-0.48, 0.7],
      [-0.24, 0.74],
      [-0.62, 0.9],
    ],
    0.22,
    0.025,
    0.025,
    2,
  )
  paintParts.push(paint(tail, bodyColor))

  // Curved front & rear fenders
  const fFender = new TorusGeometry(wheelR + 0.045, 0.04, 6, 12, Math.PI * 0.75)
  fFender.rotateY(Math.PI / 2)
  fFender.rotateX(-0.9)
  fFender.translate(0, wheelR, 0.68)
  paintParts.push(paint(fFender, bodyColor))

  const rFender = new TorusGeometry(wheelR + 0.05, 0.04, 6, 12, Math.PI * 0.55)
  rFender.rotateY(Math.PI / 2)
  rFender.rotateX(-0.35)
  rFender.translate(0, wheelR, -0.66)
  trimParts.push(paint(rFender, '#1c2026'))

  // Curved handlebars + grips + mirrors
  const barCurve = new CatmullRomCurve3([
    new Vector3(-0.34, 1.0, 0.34),
    new Vector3(-0.18, 1.04, 0.4),
    new Vector3(0.0, 1.02, 0.42),
    new Vector3(0.18, 1.04, 0.4),
    new Vector3(0.34, 1.0, 0.34),
  ])
  chromeParts.push(paint(new TubeGeometry(barCurve, 10, 0.018, 6, false), '#22262c'))
  for (const side of [-1, 1]) {
    const mStalk = new CatmullRomCurve3([
      new Vector3(side * 0.24, 1.03, 0.39),
      new Vector3(side * 0.32, 1.2, 0.41),
    ])
    chromeParts.push(paint(new TubeGeometry(mStalk, 4, 0.008, 5, false), '#a0a8b4'))
    const mirror = new SphereGeometry(0.04, 6, 6)
    mirror.scale(1.3, 0.7, 0.35)
    mirror.translate(side * 0.33, 1.22, 0.41)
    trimParts.push(paint(mirror, '#1a1d22'))
  }

  // Headlight & taillight
  const hl = new SphereGeometry(0.085, 10, 8)
  hl.scale(1.0, 0.9, 0.55)
  hl.translate(0, 0.9, 0.65)
  lightParts.push(paint(hl, '#fff5cc'))

  const tl = new SphereGeometry(0.055, 8, 6)
  tl.scale(1.5, 0.6, 0.4)
  tl.translate(0, 0.85, -0.86)
  lightParts.push(paint(tl, '#ff2020'))

  // Optional baked rider (OFF by default — live articulated rider is attached separately to prevent duplicate riders!)
  if (includeBakedRider) {
    const torsoCurve = new CatmullRomCurve3([
      new Vector3(0, 0.82, -0.22),
      new Vector3(0, 1.18, -0.08),
      new Vector3(0, 1.38, 0.02),
    ])
    trimParts.push(paint(new TubeGeometry(torsoCurve, 6, 0.145, 10, false), jacketColor))
    const shoulders = new SphereGeometry(0.16, 10, 8)
    shoulders.scale(1.35, 0.72, 0.8)
    shoulders.translate(0, 1.32, 0.0)
    trimParts.push(paint(shoulders, jacketColor))

    for (const side of [-1, 1]) {
      const arm = new CatmullRomCurve3([
        new Vector3(side * 0.18, 1.28, 0.02),
        new Vector3(side * 0.25, 1.12, 0.2),
        new Vector3(side * 0.3, 1.0, 0.35),
      ])
      trimParts.push(paint(new TubeGeometry(arm, 6, 0.048, 7, false), jacketColor))

      const leg = new CatmullRomCurve3([
        new Vector3(side * 0.13, 0.82, -0.2),
        new Vector3(side * 0.2, 0.66, 0.06),
        new Vector3(side * 0.18, 0.4, -0.04),
      ])
      trimParts.push(paint(new TubeGeometry(leg, 6, 0.062, 7, false), '#223142'))
    }

    const helmet = new SphereGeometry(0.145, 12, 10)
    helmet.scale(0.95, 1.02, 1.12)
    helmet.translate(0, 1.56, 0.06)
    paintParts.push(paint(helmet, '#e8ecf0'))
    const visor = new SphereGeometry(0.132, 10, 8, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.3, Math.PI * 0.28)
    visor.rotateY(Math.PI / 2)
    visor.translate(0, 1.55, 0.09)
    glassParts.push(paint(visor, '#141c24'))
  }

  const wheelGeo = createMotoWheelGeo(wheelR, wheelW, '#b0b8c2', 6)

  return scaleVehicleRig({
    name,
    bodyParts: ([
      [paintParts, getPaintMat()],
      [trimParts, getTrimMat()],
      [chromeParts, getChromeMat()],
      [glassParts, getGlassMat()],
      [lightParts, getLightMat()],
    ] as const)
      .filter(([parts]) => parts.length > 0)
      .map(([parts, mat]) => ({ geo: safeMerge(parts), mat })),
    wheels: [
      { geo: wheelGeo, mat: getWheelMergedMat(), offset: [0, wheelR, 0.68], radius: wheelR, isFront: true },
      { geo: wheelGeo, mat: getWheelMergedMat(), offset: [0, wheelR, -0.66], radius: wheelR, isFront: false },
    ],
    length: 1.95,
    width: 0.72,
    height: 1.72,
    headlights: [[0, 0.9, 0.65]],
    taillights: [[0, 0.85, -0.86]],
  }, 2.18)
}

/**
 * Modern Bengaluru Step-Through Scooter (Honda Activa / Ather style) with rider.
 * Faces +Z, sits flush at y = 0.
 */
export function createScooterRig(bodyColor = '#0d9488', jacketColor = '#334155', name = 'Scooter', includeBakedRider = false): VehicleRig {
  const paintParts: BufferGeometry[] = []
  const trimParts: BufferGeometry[] = []
  const chromeParts: BufferGeometry[] = []
  const glassParts: BufferGeometry[] = []
  const lightParts: BufferGeometry[] = []

  const wheelR = 0.23
  const wheelW = 0.1

  // Sculpted front apron / leg shield
  const apron = extrudeSideProfile(
    [
      [0.34, 0.26],
      [0.54, 0.3],
      [0.64, 0.62],
      [0.52, 0.94],
      [0.34, 0.92],
      [0.26, 0.42],
    ],
    0.42,
    0.05,
    0.05,
    2,
  )
  paintParts.push(paint(apron, bodyColor))

  // Smooth step-through floorboard
  const board = extrudeSideProfile(
    [
      [-0.18, 0.24],
      [0.36, 0.24],
      [0.36, 0.34],
      [-0.18, 0.34],
    ],
    0.4,
    0.03,
    0.03,
    2,
  )
  trimParts.push(paint(board, '#1e2228'))

  // Curved rear body shell / side panels
  const rearShell = extrudeSideProfile(
    [
      [-0.78, 0.34],
      [-0.1, 0.28],
      [-0.08, 0.72],
      [-0.64, 0.76],
      [-0.84, 0.56],
    ],
    0.46,
    0.06,
    0.06,
    2,
  )
  paintParts.push(paint(rearShell, bodyColor))

  // Rounded front fender
  const fFender = new SphereGeometry(wheelR + 0.045, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)
  fFender.scale(0.55, 1.0, 1.15)
  fFender.translate(0, wheelR + 0.04, 0.58)
  paintParts.push(paint(fFender, bodyColor))

  // Plush contoured saddle seat
  const seat = extrudeSideProfile(
    [
      [-0.68, 0.7],
      [-0.08, 0.7],
      [-0.04, 0.8],
      [-0.36, 0.83],
      [-0.72, 0.82],
    ],
    0.34,
    0.045,
    0.045,
    2,
  )
  trimParts.push(paint(seat, '#261e1b'))

  // Chrome rear grab rail
  const railCurve = new CatmullRomCurve3([
    new Vector3(-0.16, 0.79, -0.58),
    new Vector3(-0.16, 0.84, -0.82),
    new Vector3(0.0, 0.86, -0.88),
    new Vector3(0.16, 0.84, -0.82),
    new Vector3(0.16, 0.79, -0.58),
  ])
  chromeParts.push(paint(new TubeGeometry(railCurve, 10, 0.018, 6, false), '#cfd6df'))

  // Steering column + sculpted handlebar shroud + mirrors
  const stem = new CylinderGeometry(0.045, 0.055, 0.55, 8)
  stem.rotateX(0.22)
  stem.translate(0, 0.72, 0.48)
  trimParts.push(paint(stem, '#252930'))

  const shroud = new SphereGeometry(0.14, 10, 8)
  shroud.scale(1.65, 0.65, 0.72)
  shroud.translate(0, 1.04, 0.42)
  paintParts.push(paint(shroud, bodyColor))

  for (const side of [-1, 1]) {
    const grip = new CylinderGeometry(0.02, 0.02, 0.14, 6)
    grip.rotateZ(Math.PI / 2)
    grip.translate(side * 0.28, 1.04, 0.4)
    trimParts.push(paint(grip, '#181a1f'))

    const mStalk = new CatmullRomCurve3([
      new Vector3(side * 0.2, 1.08, 0.42),
      new Vector3(side * 0.28, 1.24, 0.42),
    ])
    chromeParts.push(paint(new TubeGeometry(mStalk, 4, 0.008, 5, false), '#a6aeb8'))
    const mirror = new SphereGeometry(0.042, 6, 6)
    mirror.scale(1.15, 0.85, 0.35)
    mirror.translate(side * 0.29, 1.26, 0.42)
    trimParts.push(paint(mirror, '#1a1d22'))
  }

  // Headlight (apron + shroud LED strip) & taillight
  const hl = new SphereGeometry(0.085, 10, 8)
  hl.scale(1.2, 0.72, 0.45)
  hl.translate(0, 1.04, 0.52)
  lightParts.push(paint(hl, '#fff5cc'))
  const drl = new SphereGeometry(0.06, 8, 6)
  drl.scale(2.2, 0.35, 0.4)
  drl.translate(0, 0.8, 0.61)
  lightParts.push(paint(drl, '#fffbe0'))

  const tl = new SphereGeometry(0.06, 8, 6)
  tl.scale(1.9, 0.55, 0.35)
  tl.translate(0, 0.64, -0.84)
  lightParts.push(paint(tl, '#ff2020'))

  // Exhaust muffler
  const muff = new CylinderGeometry(0.042, 0.052, 0.42, 8)
  muff.rotateX(Math.PI / 2 - 0.14)
  muff.translate(0.18, 0.32, -0.58)
  chromeParts.push(paint(muff, '#8c96a2'))

  // Optional baked rider (OFF by default — live articulated rider is attached separately to prevent duplicate riders!)
  if (includeBakedRider) {
    const torso = new CatmullRomCurve3([
      new Vector3(0, 0.82, -0.22),
      new Vector3(0, 1.18, -0.18),
      new Vector3(0, 1.4, -0.14),
    ])
    trimParts.push(paint(new TubeGeometry(torso, 6, 0.14, 10, false), jacketColor))
    const shoulders = new SphereGeometry(0.155, 10, 8)
    shoulders.scale(1.3, 0.72, 0.8)
    shoulders.translate(0, 1.35, -0.14)
    trimParts.push(paint(shoulders, jacketColor))

    for (const side of [-1, 1]) {
      const arm = new CatmullRomCurve3([
        new Vector3(side * 0.18, 1.3, -0.12),
        new Vector3(side * 0.24, 1.12, 0.14),
        new Vector3(side * 0.28, 1.04, 0.38),
      ])
      trimParts.push(paint(new TubeGeometry(arm, 6, 0.045, 7, false), jacketColor))

      const leg = new CatmullRomCurve3([
        new Vector3(side * 0.12, 0.8, -0.16),
        new Vector3(side * 0.13, 0.72, 0.18),
        new Vector3(side * 0.12, 0.34, 0.18),
      ])
      trimParts.push(paint(new TubeGeometry(leg, 6, 0.06, 7, false), '#223142'))
    }

    const helmet = new SphereGeometry(0.142, 12, 10)
    helmet.scale(0.95, 1.02, 1.06)
    helmet.translate(0, 1.59, -0.12)
    paintParts.push(paint(helmet, '#d97706'))
    const visor = new SphereGeometry(0.13, 10, 8, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.32, Math.PI * 0.26)
    visor.rotateY(Math.PI / 2)
    visor.translate(0, 1.58, -0.09)
    glassParts.push(paint(visor, '#141c24'))
  }

  const wheelGeo = createMotoWheelGeo(wheelR, wheelW, '#c2c8d0', 5)

  return scaleVehicleRig({
    name,
    bodyParts: ([
      [paintParts, getPaintMat()],
      [trimParts, getTrimMat()],
      [chromeParts, getChromeMat()],
      [glassParts, getGlassMat()],
      [lightParts, getLightMat()],
    ] as const)
      .filter(([parts]) => parts.length > 0)
      .map(([parts, mat]) => ({ geo: safeMerge(parts), mat })),
    wheels: [
      { geo: wheelGeo, mat: getWheelMergedMat(), offset: [0, wheelR, 0.58], radius: wheelR, isFront: true },
      { geo: wheelGeo, mat: getWheelMergedMat(), offset: [0, wheelR, -0.56], radius: wheelR, isFront: false },
    ],
    length: 1.72,
    width: 0.64,
    height: 1.74,
    headlights: [[0, 1.04, 0.52]],
    taillights: [[0, 0.64, -0.84]],
  }, 2.02)
}

/**
 * Helper: Sculpted car rig (sedan/hatchback/SUV/taxi/van/bus/auto) for models.ts & legacy exports
 * so ZERO box-shaped placeholder vehicles remain anywhere in the repository.
 */
export function createSculptedCarGeometry(
  color: string,
  len = 2.6,
  heightAdd = 0,
  isTaxi = false,
  width = 1.24,
): BufferGeometry {
  const parts: BufferGeometry[] = []
  const hl = len / 2
  const body = extrudeSideProfile(
    [
      [-hl, 0.24],
      [hl, 0.24],
      [hl + 0.04, 0.48],
      [hl - 0.14, 0.72],
      [hl * 0.45, 0.78],
      [hl * 0.15, 1.18 + heightAdd],
      [-hl * 0.48, 1.18 + heightAdd],
      [-hl * 0.78, 0.78],
      [-hl + 0.06, 0.72],
      [-hl - 0.02, 0.48],
    ],
    width,
    0.07,
    0.07,
    2,
  )
  parts.push(normalizeForMerge(body, color))

  // Windshield & rear glass
  const glass = extrudeSideProfile(
    [
      [hl * 0.4, 0.8],
      [hl * 0.14, 1.14 + heightAdd],
      [-hl * 0.46, 1.14 + heightAdd],
      [-hl * 0.74, 0.8],
    ],
    width - 0.12,
    0.02,
    0.02,
    1,
  )
  parts.push(normalizeForMerge(glass, '#1e3a52'))

  // Headlights & taillights
  for (const s of [-1, 1]) {
    const f = new SphereGeometry(0.08, 8, 6)
    f.scale(1.2, 0.65, 0.4)
    f.translate(s * (width * 0.36), 0.56, hl + 0.03)
    parts.push(normalizeForMerge(f, '#fff4b8'))

    const r = new SphereGeometry(0.075, 8, 6)
    r.scale(1.3, 0.55, 0.4)
    r.translate(s * (width * 0.36), 0.58, -hl - 0.02)
    parts.push(normalizeForMerge(r, '#ff1f1f'))
  }

  if (isTaxi) {
    const sign = new SphereGeometry(0.11, 8, 6)
    sign.scale(1.8, 0.65, 0.9)
    sign.translate(0, 1.24 + heightAdd, -hl * 0.12)
    parts.push(normalizeForMerge(sign, '#f8fafc'))
  }

  // Wheels
  const wR = 0.26
  const wheel = createDetailedWheelGeo(wR, 0.18, '#c8ced6', '#1c1e22', 5)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wg = wheel.clone()
      wg.translate(sx * (width * 0.48), wR, sz * (len * 0.32))
      parts.push(normalizeForMerge(wg, '#2c3038'))
    }
  }
  return safeMerge(parts)
}

export function createSculptedAutoGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = []
  const body = extrudeSideProfile(
    [
      [-0.92, 0.26],
      [0.82, 0.26],
      [0.98, 0.52],
      [0.82, 0.88],
      [0.54, 0.88],
      [0.44, 1.48],
      [-0.78, 1.48],
      [-0.96, 0.96],
    ],
    1.12,
    0.07,
    0.07,
    2,
  )
  parts.push(normalizeForMerge(body, '#1b7f3b'))
  const roof = extrudeSideProfile(
    [
      [-0.84, 1.32],
      [0.48, 1.32],
      [0.56, 1.56],
      [-0.72, 1.62],
      [-0.92, 1.42],
    ],
    1.14,
    0.06,
    0.06,
    2,
  )
  parts.push(normalizeForMerge(roof, '#f4c20d'))
  const ws = extrudeSideProfile(
    [
      [0.64, 0.9],
      [0.52, 1.38],
      [0.44, 1.38],
      [0.56, 0.9],
    ],
    0.96,
    0.02,
    0.02,
    1,
  )
  parts.push(normalizeForMerge(ws, '#223a4e'))
  const wR = 0.22
  const wheel = createDetailedWheelGeo(wR, 0.14, '#c0c6ce', '#1c1e22', 4)
  for (const [wx, wz] of [
    [0, 0.78],
    [0.54, -0.58],
    [-0.54, -0.58],
  ] as [number, number][]) {
    const wg = wheel.clone()
    wg.translate(wx, wR, wz)
    parts.push(normalizeForMerge(wg, '#2c3038'))
  }
  return safeMerge(parts)
}

export function createSculptedBusGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = []
  const body = extrudeSideProfile(
    [
      [-2.1, 0.3],
      [2.1, 0.3],
      [2.16, 0.9],
      [2.1, 2.02],
      [1.92, 2.18],
      [-2.02, 2.18],
      [-2.16, 2.0],
    ],
    1.46,
    0.08,
    0.08,
    2,
  )
  parts.push(normalizeForMerge(body, '#1565a8'))
  const glass = extrudeSideProfile(
    [
      [-1.92, 1.18],
      [2.04, 1.18],
      [2.04, 1.82],
      [-1.92, 1.82],
    ],
    1.5,
    0.02,
    0.02,
    1,
  )
  parts.push(normalizeForMerge(glass, '#1a2f42'))
  const wR = 0.36
  const wheel = createDetailedWheelGeo(wR, 0.24, '#c2c8d0', '#1b1d21', 6)
  for (const sx of [-1, 1]) {
    for (const sz of [-1.25, 1.25]) {
      const wg = wheel.clone()
      wg.translate(sx * 0.68, wR, sz)
      parts.push(normalizeForMerge(wg, '#2c3038'))
    }
  }
  return safeMerge(parts)
}

/** Convenience helper to flatten a VehicleRig into a single BufferGeometry (for legacy/preview exports). */
export function flattenRigGeometry(rig: VehicleRig): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (const p of rig.bodyParts) {
    parts.push(p.geo.clone())
  }
  for (const w of rig.wheels) {
    const wg = w.geo.clone()
    wg.translate(...w.offset)
    parts.push(wg)
  }
  return safeMerge(parts)
}

/**
 * Uniformly scale a procedural VehicleRig around its bottom-center pivot (0, 0, 0)
 * so tyres stay flush on y = 0 and lights/riders stay aligned with the body.
 */
export function scaleVehicleRig(rig: VehicleRig, targetLength: number): VehicleRig {
  const s = targetLength / (rig.length || 1)
  if (Math.abs(s - 1) < 1e-4) return rig
  const scaledBody = rig.bodyParts.map((p) => {
    const g = p.geo.clone()
    g.scale(s, s, s)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return { geo: g, mat: p.mat }
  })
  const scaledWheels = rig.wheels.map((w) => {
    const g = w.geo.clone()
    g.scale(s, s, s)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return {
      geo: g,
      mat: w.mat,
      offset: [w.offset[0] * s, w.offset[1] * s, w.offset[2] * s] as [number, number, number],
      radius: w.radius * s,
      isFront: w.isFront,
    }
  })
  return {
    name: rig.name,
    bodyParts: scaledBody,
    wheels: scaledWheels,
    length: rig.length * s,
    width: rig.width * s,
    height: rig.height * s,
    headlights: rig.headlights?.map(([x, y, z]) => [x * s, y * s, z * s]),
    taillights: rig.taillights?.map(([x, y, z]) => [x * s, y * s, z * s]),
  }
}
