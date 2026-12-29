import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, PlaneGeometry, Vector3 } from 'three'

export const WORLD_LIMIT = 235
export const RING_RADIUS = 136
export const RING_WIDTH = 9.2

// Winding hill road climbing gracefully from North Ring Highway up into Nandi Hills
const HILL_CONTROL_POINTS = [
  new Vector3(0, 0.12, -136),
  new Vector3(12, 1.0, -152),
  new Vector3(36, 3.6, -166),
  new Vector3(74, 8.2, -184),
  new Vector3(112, 12.8, -172),
  new Vector3(144, 17.5, -196),
  new Vector3(116, 21.8, -222),
  new Vector3(72, 23.2, -222),
]

export const HILL_CURVE = new CatmullRomCurve3(HILL_CONTROL_POINTS)
export const HILL_SAMPLES: Vector3[] = HILL_CURVE.getSpacedPoints(120)

/** Flyover bridge on South Ring Highway (x from 14 to 86 along z = +136). */
export function getFlyoverHeight(x: number, z: number): number {
  if (Math.abs(z - RING_RADIUS) > 4.6) return 0
  if (x < 14 || x > 86) return 0
  const t = (x - 14) / 72
  return Math.sin(t * Math.PI) * 5.6
}

/** Smooth continuous natural height of the expanded open world terrain. */
export function getNaturalTerrainHeight(x: number, z: number): number {
  // Keep inner Bengaluru grid (-106..106) and Ring Highway corridor flat
  const maxAbs = Math.max(Math.abs(x), Math.abs(z))
  if (maxAbs <= 106) return 0

  let h = 0

  // Nandi Hills massif in the North / North-East (z < -144)
  if (z < -140) {
    const northFactor = Math.min(1, (-140 - z) / 85)
    const eastRidge = Math.exp(-Math.pow((x - 88) / 82, 2) - Math.pow((z + 215) / 68, 2)) * 23.5
    const westHill = Math.exp(-Math.pow((x + 95) / 75, 2) - Math.pow((z + 205) / 58, 2)) * 16.5
    const midRoll = Math.sin(x * 0.032) * Math.cos(z * 0.035) * 4.2 * northFactor
    h = Math.max(h, eastRidge + westHill + midRoll * northFactor)
  }

  // Rolling Western Outskirts & Kanakapura South Hills
  if (x < -146) {
    const wf = Math.min(1, (-146 - x) / 65)
    h = Math.max(h, (Math.sin(z * 0.028) * 3.8 + 4.5) * wf)
  }
  if (x > 148) {
    const ef = Math.min(1, (x - 148) / 65)
    h = Math.max(h, (Math.cos(z * 0.025) * 4.5 + 5.2) * ef)
  }
  if (z > 152) {
    const sf = Math.min(1, (z - 152) / 65)
    h = Math.max(h, (Math.sin(x * 0.03) * 3.2 + 3.8) * sf)
  }

  // Flatten smoothly under Ring Highway corridor
  const distToRing = Math.min(
    Math.abs(Math.abs(x) - RING_RADIUS) <= 9 && Math.abs(z) <= RING_RADIUS + 9
      ? Math.abs(Math.abs(x) - RING_RADIUS)
      : 999,
    Math.abs(Math.abs(z) - RING_RADIUS) <= 9 && Math.abs(x) <= RING_RADIUS + 9
      ? Math.abs(Math.abs(z) - RING_RADIUS)
      : 999,
  )
  if (distToRing < 9) {
    const blend = Math.max(0, (distToRing - 5) / 4)
    h *= blend * blend
  }

  // Flatten gracefully under South Village center (x in [-45, -15], z in [165, 198])
  const dVillage = Math.hypot(x + 32, z - 178)
  if (dVillage < 28) {
    const vb = Math.max(0, (dVillage - 16) / 12)
    h *= vb * vb
  }

  // Flatten gently along Winding Hill Road so road cuts cleanly into the slope
  let minHillDist = 999
  let hillY = 0
  for (let i = 0; i < HILL_SAMPLES.length; i += 2) {
    const p = HILL_SAMPLES[i]
    const d = Math.hypot(x - p.x, z - p.z)
    if (d < minHillDist) {
      minHillDist = d
      hillY = p.y - 0.12
    }
  }
  if (minHillDist < 14) {
    const t = Math.max(0, Math.min(1, (minHillDist - 5) / 9))
    const smooth = t * t * (3 - 2 * t)
    h = hillY * (1 - smooth) + h * smooth
  }

  return Math.max(0, h)
}

/**
 * Exact drivable surface Y elevation at any world (x, z), seamlessly supporting:
 * - Core city grid (0.055)
 * - Ring Highway & connectors (0.12)
 * - Elevated South-East Flyover Bridge (up to 5.6m!)
 * - Winding Nandi Hills Road (up to 23.2m!)
 * - Natural rolling hills & outskirts terrain
 */
export function getRoadElevation(x: number, z: number): number {
  const maxAbs = Math.max(Math.abs(x), Math.abs(z))
  if (maxAbs <= 102) return 0.055

  // Check Flyover Bridge on South Ring Highway first
  const flyY = getFlyoverHeight(x, z)
  if (flyY > 0.02) return 0.12 + flyY

  // Check Winding Hill Road
  let bestDist = 999
  let bestY = 0
  for (let i = 0; i < HILL_SAMPLES.length; i++) {
    const p = HILL_SAMPLES[i]
    const d = Math.hypot(x - p.x, z - p.z)
    if (d < bestDist) {
      bestDist = d
      bestY = p.y
    }
  }
  if (bestDist < 4.6) return bestY + 0.06

  // Check Ring Highway flat loop & connectors (wider 9.2m multi-lane highway)
  const onRingX = Math.abs(Math.abs(x) - RING_RADIUS) <= 5.2 && Math.abs(z) <= RING_RADIUS + 5.2
  const onRingZ = Math.abs(Math.abs(z) - RING_RADIUS) <= 5.2 && Math.abs(x) <= RING_RADIUS + 5.2
  const onConnector =
    (Math.abs(x) <= 5.2 && Math.abs(z) <= RING_RADIUS) ||
    (Math.abs(z) <= 5.2 && Math.abs(x) <= RING_RADIUS)
  if (onRingX || onRingZ || onConnector) return 0.12

  return Math.max(0.055, getNaturalTerrainHeight(x, z) + 0.06)
}

/** Build vertex-colored expanded terrain geometry surrounding the core city with lush Deccan hills. */
export function createExpandedTerrainGeo(): BufferGeometry {
  const geo = new PlaneGeometry(560, 560, 88, 88)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const y = getNaturalTerrainHeight(x, z)
    // Push center down slightly below flat city plane so zero Z-fighting ever happens
    const inCity = Math.abs(x) < 104 && Math.abs(z) < 104
    pos.setY(i, inCity ? -0.18 : y - 0.04)

    // Lush emerald valleys blending to golden-olive Deccan highlands
    let r = 0.36
    let g = 0.52
    let b = 0.27
    if (y > 2) {
      const t = Math.min(1, (y - 2) / 18)
      r = 0.36 * (1 - t) + 0.48 * t
      g = 0.52 * (1 - t) + 0.56 * t
      b = 0.27 * (1 - t) + 0.31 * t
    }
    if (y > 16) {
      const rt = Math.min(1, (y - 16) / 8)
      r = r * (1 - rt) + 0.56 * rt
      g = g * (1 - rt) + 0.52 * rt
      b = b * (1 - rt) + 0.44 * rt
    }
    colors[i * 3] = r
    colors[i * 3 + 1] = g
    colors[i * 3 + 2] = b
  }

  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

/** Build smooth banked curved road ribbon along the Winding Nandi Hills Road. */
export function createRibbonRoadGeo(points: Vector3[], width = 6.2): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const up = new Vector3(0, 1, 0)
  const dir = new Vector3()
  const right = new Vector3()
  let dist = 0

  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (i > 0) dist += p.distanceTo(points[i - 1])
    if (i < points.length - 1) dir.subVectors(points[i + 1], p)
    else dir.subVectors(p, points[i - 1])
    dir.y = 0
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1)
    dir.normalize()
    right.crossVectors(dir, up).normalize()

    const hw = width * 0.5
    positions.push(p.x - right.x * hw, p.y + 0.04, p.z - right.z * hw)
    positions.push(p.x + right.x * hw, p.y + 0.04, p.z + right.z * hw)
    const v = dist * 0.14
    uvs.push(0, v, 1, v)
  }

  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 2
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

/** Build elevated South-East Flyover Bridge deck curve points. */
export function getFlyoverDeckPoints(): Vector3[] {
  const pts: Vector3[] = []
  for (let i = 0; i <= 32; i++) {
    const x = 14 + (i / 32) * 72
    pts.push(new Vector3(x, 0.12 + getFlyoverHeight(x, RING_RADIUS), RING_RADIUS))
  }
  return pts
}

/** Key village / outskirts / landmark GLB building placements. */
export const OUTSKIRT_LANDMARKS: { x: number; z: number; modelIdx: number; scale: number; hScale: number; rot: number }[] = [
  // Kanakapura South Village cluster
  { x: -24, z: 172, modelIdx: 0, scale: 4.5, hScale: 3.4, rot: 0 },
  { x: -38, z: 170, modelIdx: 1, scale: 4.2, hScale: 3.1, rot: 1.57 },
  { x: -28, z: 185, modelIdx: 4, scale: 4.6, hScale: 3.8, rot: 3.14 },
  { x: -42, z: 186, modelIdx: 0, scale: 4.3, hScale: 3.3, rot: -1.57 },
  // East Highway Logistics & Tech Park
  { x: 162, z: -24, modelIdx: 7, scale: 6.2, hScale: 9.0, rot: 0 },
  { x: 162, z: 0, modelIdx: 6, scale: 6.0, hScale: 8.2, rot: 1.57 },
  { x: 162, z: 24, modelIdx: 5, scale: 5.8, hScale: 5.2, rot: 3.14 },
  { x: 162, z: 54, modelIdx: 3, scale: 5.6, hScale: 6.8, rot: 0 },
  // West Outskirts Commercial Belt
  { x: -162, z: -40, modelIdx: 2, scale: 5.2, hScale: 5.8, rot: 0 },
  { x: -162, z: -12, modelIdx: 4, scale: 5.4, hScale: 4.8, rot: 1.57 },
  { x: -162, z: 18, modelIdx: 6, scale: 5.6, hScale: 7.4, rot: -1.57 },
  { x: -162, z: 48, modelIdx: 1, scale: 5.0, hScale: 4.4, rot: 3.14 },
  // Nandi Hills Viewpoint Pavilion
  { x: 64, z: -222, modelIdx: 1, scale: 4.6, hScale: 3.8, rot: 0.4 },
]

export const BUS_ROUTE_STOPS: [number, number, string][] = [
  [0, -136, 'North Ring Hub'],
  [136, 0, 'East Highway Plaza'],
  [48, 136, 'SE Flyover Terminal'],
  [-136, 20, 'West Market Stop'],
  [-60, 0, 'Jayanagar Central'],
  [60, -20, 'Indiranagar Depot'],
]
