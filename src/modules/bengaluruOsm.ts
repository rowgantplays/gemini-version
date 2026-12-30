// ─── Real-Scale Bengaluru OpenStreetMap World Core ───
// Projection, center, bounding box, and pickup coordinates match
// `namma_traffic_open_bengaluru(1).html` EXACTLY (1 Three.js unit = 1 real meter).
//
// Coordinate Convention (right-handed ENU):
//   Origin [0, 0, 0] = [77.605, 12.975] (MG Road / central Bengaluru)
//   +X = East   |  -Z = North  |  +Z = South  |  +Y = Up

export const BENGALURU_CENTER: readonly [number, number] = [77.605, 12.975] // [lng, lat]

export const BENGALURU_BBOX = {
  minLat: 12.958,
  minLng: 77.584,
  maxLat: 12.992,
  maxLng: 77.626,
} as const

/** Exact 5 pickup coordinates from `namma_traffic_open_bengaluru(1).html` ([lng, lat]). */
export const HTML_PICKUP_COORDS: ReadonlyArray<{ name: string; lngLat: readonly [number, number] }> = [
  { name: 'MG Road / St. Marks Circle', lngLat: [77.598, 12.979] },
  { name: 'Brigade / Residency Junction', lngLat: [77.612, 12.97] },
  { name: 'Richmond / Cubbon Park South', lngLat: [77.59, 12.969] },
  { name: 'Ulsoor / Trinity Circle', lngLat: [77.617, 12.982] },
  { name: 'Shanthinagar / Koramangala Link', lngLat: [77.602, 12.961] },
]

export const METERS_PER_DEG = 111320
export const COS_CENTER_LAT = Math.cos((BENGALURU_CENTER[1] * Math.PI) / 180)
export const WORLD_HALF_W = ((BENGALURU_BBOX.maxLng - BENGALURU_BBOX.minLng) * 0.5) * METERS_PER_DEG * COS_CENTER_LAT
export const WORLD_HALF_D = ((BENGALURU_BBOX.maxLat - BENGALURU_BBOX.minLat) * 0.5) * METERS_PER_DEG
export const CHUNK_SIZE = 450 // meters — ~11 x 9 chunks over 4.56 km x 3.78 km
export const BRIDGE_DECK_Y = 5.2
export const ROAD_SURFACE_Y = 0.06
export const SIDEWALK_TOP_Y = 0.22

export function lngLatToWorld(lng: number, lat: number): [number, number] {
  const x = (lng - BENGALURU_CENTER[0]) * METERS_PER_DEG * COS_CENTER_LAT
  const z = -(lat - BENGALURU_CENTER[1]) * METERS_PER_DEG
  return [x, z]
}

export function worldToLngLat(x: number, z: number): [number, number] {
  const lng = x / (METERS_PER_DEG * COS_CENTER_LAT) + BENGALURU_CENTER[0]
  const lat = -z / METERS_PER_DEG + BENGALURU_CENTER[1]
  return [lng, lat]
}

/** Matches `distanceMeters()` from `namma_traffic_open_bengaluru(1).html`. */
export function geoDistanceMeters(a: readonly [number, number], b: readonly [number, number]): number {
  const toRad = (v: number) => (v * Math.PI) / 180
  const dx = (b[0] - a[0]) * METERS_PER_DEG * Math.cos(toRad((a[1] + b[1]) * 0.5))
  const dy = (b[1] - a[1]) * METERS_PER_DEG
  return Math.hypot(dx, dy)
}

export type OsmRoadClass = 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'minor' | 'service'

export interface OsmRoad {
  c: OsmRoadClass
  w: number // width in meters
  s: number // speed limit km/h
  o: number // 1 = forward oneway, -1 = reverse oneway, 0 = two-way
  b: number // 1 = bridge / flyover
  l: number // OSM layer
  pts: Array<[number, number]>
  n?: string // real Bengaluru street name
}

/** Compact real building footprint tuple: [cx, cz, width, depth, angleRad, height, minHeight, colour] */
export type OsmBuildingTuple = [number, number, number, number, number, number, number, string]

export interface OsmPoly {
  cls: string
  name?: string
  pts: Array<[number, number]>
}

export interface OsmPoi {
  x: number
  z: number
  name: string
  cls: string
  sub: string
}

export interface OsmWorldStats {
  roads: number
  totalRoadKm: number
  bridges: number
  onewayRoads: number
  intersections: number
  connectedPct: number
  buildings: number
  parks: number
  waterBodies: number
  pois: number
  sampleMajorRoads: string[]
}

export interface OsmWorldData {
  source: string
  tileVersion: string
  extractedAt: string
  center: [number, number]
  bbox: { minLat: number; minLng: number; maxLat: number; maxLng: number }
  worldWidthM: number
  worldDepthM: number
  stats: OsmWorldStats
  roads: OsmRoad[]
  buildings: OsmBuildingTuple[]
  parks: OsmPoly[]
  water: OsmPoly[]
  pois: OsmPoi[]
}

export interface OsmPoiSets {
  restaurants: OsmPoi[]
  hospitals: OsmPoi[]
  colleges: OsmPoi[]
  fuelStations: OsmPoi[]
  shops: OsmPoi[]
  transitStops: OsmPoi[]
  pickupPoints: Array<{ name: string; x: number; z: number; lngLat: readonly [number, number] }>
}

export interface OsmRoadSegRef {
  ax: number
  az: number
  bx: number
  bz: number
  road: OsmRoad
  len: number
  t0: number // normalized start along road polyline (0..1)
  t1: number // normalized end along road polyline (0..1)
  elev0: number
  elev1: number
}

export interface OsmPolyBounds {
  poly: OsmPoly
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  cx: number
  cz: number
  area: number
}

export interface OsmChunkData {
  key: string
  cx: number
  cz: number
  worldX: number
  worldZ: number
  roads: OsmRoadSegRef[]
  buildings: number[] // indices into data.buildings
  parks: number[] // indices into index.parks
  water: number[] // indices into index.water
  pois: OsmPoi[]
}

export interface OsmBuildingSanitizeStats {
  original: number
  finalCount: number
  keptIntact: number
  trimmed: number
  removedForRoads: number
  removedForRoundabouts: number
  removedForWater: number
  removedForDuplicates: number
  junctionsChecked: number
  roundaboutsChecked: number
}

export interface OsmSpatialIndex {
  data: OsmWorldData
  chunkSize: number
  chunks: Map<string, OsmChunkData>
  parks: OsmPolyBounds[]
  water: OsmPolyBounds[]
  poiSets: OsmPoiSets
  /** Fast 64m hash grid for O(1) building OBB collisions. */
  bldgGrid: Map<string, number[]>
  /** Fast 64m hash grid for O(1) road surface elevation & street-name lookup. */
  roadGrid: Map<string, OsmRoadSegRef[]>
  /** Fast 96m hash grid for O(1) water polygon tests. */
  waterGrid: Map<string, number[]>
  allSegs: OsmRoadSegRef[]
  sanitizedStats: OsmBuildingSanitizeStats
}

const BLDG_CELL = 64
const ROAD_CELL = 64
const WATER_CELL = 96

function cellKey(ix: number, iz: number): string {
  return `${ix},${iz}`
}

export function chunkCoord(v: number, chunkSize = CHUNK_SIZE): number {
  return Math.floor(v / chunkSize)
}

export function computePolyBounds(poly: OsmPoly): OsmPolyBounds {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let area = 0
  let cx = 0
  let cz = 0
  const pts = poly.pts
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i]
    const [nx, nz] = pts[(i + 1) % pts.length]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
    area += x * nz - nx * z
    cx += x
    cz += z
  }
  const n = Math.max(1, pts.length)
  return {
    poly,
    minX,
    maxX,
    minZ,
    maxZ,
    cx: cx / n,
    cz: cz / n,
    area: Math.abs(area) * 0.5,
  }
}

export function pointInPoly(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0]
    const zi = pts[i][1]
    const xj = pts[j][0]
    const zj = pts[j][1]
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Smoothly elevates bridge decks while keeping approach ramps drivable. */
function bridgeHeightAtDist(distFromEdge: number, totalLen: number): number {
  if (totalLen <= 8) return BRIDGE_DECK_Y * 0.4
  const rampLen = Math.min(28, totalLen * 0.28)
  if (distFromEdge >= rampLen) return BRIDGE_DECK_Y
  const t = Math.max(0, Math.min(1, distFromEdge / Math.max(1, rampLen)))
  // Smoothstep ramp curve so vehicles transition without jarring vertical steps
  return ROAD_SURFACE_Y + (BRIDGE_DECK_Y - ROAD_SURFACE_Y) * (t * t * (3 - 2 * t))
}

export function categorizeOsmPois(pois: OsmPoi[]): OsmPoiSets {
  const restaurants: OsmPoi[] = []
  const hospitals: OsmPoi[] = []
  const colleges: OsmPoi[] = []
  const fuelStations: OsmPoi[] = []
  const shops: OsmPoi[] = []
  const transitStops: OsmPoi[] = []

  for (const p of pois) {
    const tag = `${p.cls} ${p.sub}`.toLowerCase()
    if (/restaurant|cafe|fast_food|bakery|ice_cream|food/.test(tag)) restaurants.push(p)
    else if (/hospital|clinic|pharmacy|doctors/.test(tag)) hospitals.push(p)
    else if (/college|university|school/.test(tag)) colleges.push(p)
    else if (/fuel|petrol|gas_station/.test(tag)) fuelStations.push(p)
    else if (/bus|rail|metro|station|stop/.test(tag)) transitStops.push(p)
    else if (/shop|grocery|mall|supermarket|market|department/.test(tag)) shops.push(p)
  }

  const pickupPoints = HTML_PICKUP_COORDS.map((pt) => {
    const [x, z] = lngLatToWorld(pt.lngLat[0], pt.lngLat[1])
    return { name: pt.name, x, z, lngLat: pt.lngLat }
  })

  return { restaurants, hospitals, colleges, fuelStations, shops, transitStops, pickupPoints }
}

// ─── Exact Road-Corridor, Junction, Roundabout, Bridge & Tunnel Clearance Sanitizer ───

function pointToSegDist2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const len2 = vx * vx + vz * vz
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len2))
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t))
}

function orient2D(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
}

function segIntersectsSeg2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  return (
    orient2D(ax, az, bx, bz, cx, cz) * orient2D(ax, az, bx, bz, dx, dz) < 0 &&
    orient2D(cx, cz, dx, dz, ax, az) * orient2D(cx, cz, dx, dz, bx, bz) < 0
  )
}

function segToLocalBoxDist(
  au: number,
  av: number,
  bu: number,
  bv: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): number {
  if (au >= u0 && au <= u1 && av >= v0 && av <= v1) return 0
  if (bu >= u0 && bu <= u1 && bv >= v0 && bv <= v1) return 0
  if (
    segIntersectsSeg2D(au, av, bu, bv, u0, v0, u1, v0) ||
    segIntersectsSeg2D(au, av, bu, bv, u1, v0, u1, v1) ||
    segIntersectsSeg2D(au, av, bu, bv, u1, v1, u0, v1) ||
    segIntersectsSeg2D(au, av, bu, bv, u0, v1, u0, v0)
  ) {
    return 0
  }
  let minD = pointToSegDist2D(u0, v0, au, av, bu, bv)
  const d1 = pointToSegDist2D(u1, v0, au, av, bu, bv)
  if (d1 < minD) minD = d1
  const d2 = pointToSegDist2D(u1, v1, au, av, bu, bv)
  if (d2 < minD) minD = d2
  const d3 = pointToSegDist2D(u0, v1, au, av, bu, bv)
  if (d3 < minD) minD = d3
  const cuA = Math.max(u0, Math.min(u1, au))
  const cvA = Math.max(v0, Math.min(v1, av))
  const dA = Math.hypot(au - cuA, av - cvA)
  if (dA < minD) minD = dA
  const cuB = Math.max(u0, Math.min(u1, bu))
  const cvB = Math.max(v0, Math.min(v1, bv))
  const dB = Math.hypot(bu - cuB, bv - cvB)
  if (dB < minD) minD = dB
  return minD
}

/** Exact half-width buffer matching asphalt width + curb/sidewalk + flyover/tunnel safety margins. */
export function getRoadClearanceHalfWidth(road: OsmRoad): number {
  const hw = road.w * 0.5
  let margin = 0.65
  if (road.c === 'motorway' || road.c === 'trunk') margin = 2.8
  else if (road.c === 'primary') margin = 2.4
  else if (road.c === 'secondary') margin = 2.0
  else if (road.c === 'tertiary') margin = 1.6
  else if (road.c === 'minor') margin = 0.95
  if (road.b === 1) margin = Math.max(margin, 2.5) // bridges & flyovers
  if (road.l < 0) margin = Math.max(margin, 2.8) // tunnels & underpasses
  return hw + margin
}

interface ClearJunction {
  x: number
  z: number
  r: number
}

interface ClearRoundabout {
  pts: Array<[number, number]>
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

interface ClearSegEntry {
  id: number
  ax: number
  az: number
  bx: number
  bz: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  cw: number
}

/**
 * Validates and cleans all building footprints against the real Bengaluru OSM road geometry:
 *  - Detects highways, primary/secondary/tertiary/minor/service roads using exact width + sidewalk buffers
 *  - Detects ALL junctions/intersections (interior & endpoint degree >= 3) with turning & crossing clearance
 *  - Detects compact roundabout loops so islands and aprons remain clear
 *  - Protects bridges, flyovers, tunnels, and water polygons
 *  - Cleanly recesses roadside buildings that only clip an edge (preserving legitimate city blocks!)
 *  - Completely removes buildings sitting on roads/junctions/bridges/tunnels or nested inside duplicates
 *  - Guarantees visual meshes and physics collision boxes stay 100% synchronized
 */
function sanitizeOsmBuildings(
  rawBuildings: OsmBuildingTuple[],
  roads: OsmRoad[],
  allSegs: OsmRoadSegRef[],
  water: OsmPolyBounds[],
  waterGrid: Map<string, number[]>,
): { buildings: OsmBuildingTuple[]; stats: OsmBuildingSanitizeStats } {
  const pushGrid = <T,>(grid: Map<string, T[]>, ix: number, iz: number, val: T) => {
    const k = cellKey(ix, iz)
    let list = grid.get(k)
    if (!list) {
      list = []
      grid.set(k, list)
    }
    list.push(val)
  }

  // 1. Detect compact roundabout loops directly from original road polylines
  const roundabouts: ClearRoundabout[] = []
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i]
    const pts = r.pts
    if (pts.length < 4) continue
    const first = pts[0]
    const last = pts[pts.length - 1]
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) >= 4.0) continue
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (let k = 0; k < pts.length; k++) {
      const px = pts[k][0]
      const pz = pts[k][1]
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
    }
    const diam = Math.max(maxX - minX, maxZ - minZ)
    if ((r.c !== 'service' && diam <= 65) || diam <= 40) {
      roundabouts.push({ pts, minX, maxX, minZ, maxZ })
    }
  }

  // 2. Build clearance segment grid + detect EVERY junction (interior & endpoint vertices, degree >= 3)
  const segEntries: ClearSegEntry[] = new Array(allSegs.length)
  const clearRoadGrid = new Map<string, ClearSegEntry[]>()
  const nodeMap = new Map<string, { x: number; z: number; segDeg: number; maxHalfW: number; isMajor: boolean }>()

  const touchVertex = (x: number, z: number, r: OsmRoad) => {
    const nk = `${Math.round(x * 2)},${Math.round(z * 2)}`
    let n = nodeMap.get(nk)
    if (!n) {
      n = { x, z, segDeg: 0, maxHalfW: 0, isMajor: false }
      nodeMap.set(nk, n)
    }
    n.segDeg++
    const hw = r.w * 0.5
    if (hw > n.maxHalfW) n.maxHalfW = hw
    if (r.c === 'motorway' || r.c === 'trunk' || r.c === 'primary' || r.c === 'secondary') {
      n.isMajor = true
    }
  }

  for (let i = 0; i < allSegs.length; i++) {
    const seg = allSegs[i]
    const cw = getRoadClearanceHalfWidth(seg.road)
    const entry: ClearSegEntry = {
      id: i,
      ax: seg.ax,
      az: seg.az,
      bx: seg.bx,
      bz: seg.bz,
      minX: Math.min(seg.ax, seg.bx) - cw,
      maxX: Math.max(seg.ax, seg.bx) + cw,
      minZ: Math.min(seg.az, seg.bz) - cw,
      maxZ: Math.max(seg.az, seg.bz) + cw,
      cw,
    }
    segEntries[i] = entry
    touchVertex(seg.ax, seg.az, seg.road)
    touchVertex(seg.bx, seg.bz, seg.road)

    const pad = cw + 1
    const ix0 = Math.floor((Math.min(seg.ax, seg.bx) - pad) / ROAD_CELL)
    const ix1 = Math.floor((Math.max(seg.ax, seg.bx) + pad) / ROAD_CELL)
    const iz0 = Math.floor((Math.min(seg.az, seg.bz) - pad) / ROAD_CELL)
    const iz1 = Math.floor((Math.max(seg.az, seg.bz) + pad) / ROAD_CELL)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        pushGrid(clearRoadGrid, ix, iz, entry)
      }
    }
  }

  const juncGrid = new Map<string, ClearJunction[]>()
  let junctionsChecked = 0
  for (const n of nodeMap.values()) {
    // Straight polyline continuation has deg == 2; >= 3 is a true junction / T-intersection / crossing
    if (n.segDeg < 3) continue
    const r = n.maxHalfW + (n.isMajor ? 5.2 : 2.1)
    junctionsChecked++
    const junc: ClearJunction = { x: n.x, z: n.z, r }
    const ix0 = Math.floor((n.x - r) / ROAD_CELL)
    const ix1 = Math.floor((n.x + r) / ROAD_CELL)
    const iz0 = Math.floor((n.z - r) / ROAD_CELL)
    const iz1 = Math.floor((n.z + r) / ROAD_CELL)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        pushGrid(juncGrid, ix, iz, junc)
      }
    }
  }

  const segStamp = new Int32Array(allSegs.length)
  let stamp = 0
  const nearSegs: ClearSegEntry[] = []
  const nearJuncs: ClearJunction[] = []
  const localSegs: Array<{ au: number; av: number; bu: number; bv: number; cw: number }> = []
  const localJuncs: Array<{ u: number; v: number; r: number }> = []

  const clean: OsmBuildingTuple[] = []
  let keptIntact = 0
  let trimmed = 0
  let removedForRoads = 0
  let removedForRoundabouts = 0
  let removedForWater = 0
  let removedForDuplicates = 0

  for (let i = 0; i < rawBuildings.length; i++) {
    const b = rawBuildings[i]
    const [bx, bz, bw, bd, ang, h, minH, col] = b
    if (!Number.isFinite(bx) || !Number.isFinite(bz) || bw < 2.0 || bd < 2.0) {
      removedForRoads++
      continue
    }

    const hw = bw * 0.5
    const hd = bd * 0.5
    const cosF = Math.cos(ang)
    const sinF = Math.sin(ang)
    const maxR = Math.hypot(hw, hd)

    // 3a. Roundabout island check (center or any corner inside roundabout polygon)
    let inRoundabout = false
    for (let ri = 0; ri < roundabouts.length; ri++) {
      const rb = roundabouts[ri]
      if (bx + maxR < rb.minX || bx - maxR > rb.maxX || bz + maxR < rb.minZ || bz - maxR > rb.maxZ) continue
      if (pointInPoly(bx, bz, rb.pts)) {
        inRoundabout = true
        break
      }
      const c1x = bx + (-hw * cosF + hd * sinF)
      const c1z = bz + (-hw * sinF - hd * cosF)
      const c2x = bx + (hw * cosF + hd * sinF)
      const c2z = bz + (hw * sinF - hd * cosF)
      const c3x = bx + (hw * cosF - hd * sinF)
      const c3z = bz + (hw * sinF + hd * cosF)
      const c4x = bx + (-hw * cosF - hd * sinF)
      const c4z = bz + (-hw * sinF + hd * cosF)
      if (
        pointInPoly(c1x, c1z, rb.pts) ||
        pointInPoly(c2x, c2z, rb.pts) ||
        pointInPoly(c3x, c3z, rb.pts) ||
        pointInPoly(c4x, c4z, rb.pts)
      ) {
        inRoundabout = true
        break
      }
    }
    if (inRoundabout) {
      removedForRoundabouts++
      continue
    }

    // 3b. Water body polygon check (center inside water)
    const wList = waterGrid.get(cellKey(Math.floor(bx / WATER_CELL), Math.floor(bz / WATER_CELL)))
    if (wList) {
      let inWater = false
      for (let wi = 0; wi < wList.length; wi++) {
        const wb = water[wList[wi]]
        if (bx < wb.minX || bx > wb.maxX || bz < wb.minZ || bz > wb.maxZ) continue
        if (pointInPoly(bx, bz, wb.poly.pts)) {
          inWater = true
          break
        }
      }
      if (inWater) {
        removedForWater++
        continue
      }
    }

    // 3c. Collect candidate road segments & junctions overlapped by this building's bounding box
    const bMinX = bx - maxR
    const bMaxX = bx + maxR
    const bMinZ = bz - maxR
    const bMaxZ = bz + maxR
    const ix0 = Math.floor((bMinX - 16) / ROAD_CELL)
    const ix1 = Math.floor((bMaxX + 16) / ROAD_CELL)
    const iz0 = Math.floor((bMinZ - 16) / ROAD_CELL)
    const iz1 = Math.floor((bMaxZ + 16) / ROAD_CELL)

    stamp++
    nearSegs.length = 0
    nearJuncs.length = 0

    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const ck = cellKey(ix, iz)
        const sl = clearRoadGrid.get(ck)
        if (sl) {
          for (let k = 0; k < sl.length; k++) {
            const s = sl[k]
            if (segStamp[s.id] === stamp) continue
            segStamp[s.id] = stamp
            if (s.maxX < bMinX || s.minX > bMaxX || s.maxZ < bMinZ || s.minZ > bMaxZ) continue
            nearSegs.push(s)
          }
        }
        const jl = juncGrid.get(ck)
        if (jl) {
          for (let k = 0; k < jl.length; k++) {
            const j = jl[k]
            const dx = j.x - bx
            const dz = j.z - bz
            const lim = maxR + j.r
            if (dx * dx + dz * dz <= lim * lim) {
              nearJuncs.push(j)
            }
          }
        }
      }
    }

    if (nearSegs.length === 0 && nearJuncs.length === 0) {
      clean.push(b)
      keptIntact++
      continue
    }

    // 3d. Immediate reject if building center lies directly inside ANY road/bridge/tunnel/junction zone
    let centerBlocked = false
    for (let k = 0; k < nearSegs.length; k++) {
      const s = nearSegs[k]
      if (pointToSegDist2D(bx, bz, s.ax, s.az, s.bx, s.bz) < s.cw) {
        centerBlocked = true
        break
      }
    }
    if (!centerBlocked) {
      for (let k = 0; k < nearJuncs.length; k++) {
        const j = nearJuncs[k]
        if (Math.hypot(bx - j.x, bz - j.z) < j.r) {
          centerBlocked = true
          break
        }
      }
    }
    if (centerBlocked) {
      removedForRoads++
      continue
    }

    // 3e. Transform nearby segments & junctions into building local (u, v) frame (matching Three.js -ang & isBlockedByOsmBuilding)
    const cosA = Math.cos(-ang)
    const sinA = Math.sin(-ang)
    localSegs.length = 0
    for (let k = 0; k < nearSegs.length; k++) {
      const s = nearSegs[k]
      const dax = s.ax - bx
      const daz = s.az - bz
      const dbx = s.bx - bx
      const dbz = s.bz - bz
      localSegs.push({
        au: dax * cosA - daz * sinA,
        av: dax * sinA + daz * cosA,
        bu: dbx * cosA - dbz * sinA,
        bv: dbx * sinA + dbz * cosA,
        cw: s.cw,
      })
    }
    localJuncs.length = 0
    for (let k = 0; k < nearJuncs.length; k++) {
      const j = nearJuncs[k]
      const dx = j.x - bx
      const dz = j.z - bz
      localJuncs.push({
        u: dx * cosA - dz * sinA,
        v: dx * sinA + dz * cosA,
        r: j.r,
      })
    }

    // 3f. Iterative face-recess clipping: pull only encroaching walls behind road/junction clearance lines
    let u0 = -hw
    let u1 = hw
    let v0 = -hd
    let v1 = hd
    let wasTrimmed = false
    let failed = false

    for (let iter = 0; iter < 5; iter++) {
      let anyHit = false
      for (let k = 0; k < localSegs.length; k++) {
        const s = localSegs[k]
        const d = segToLocalBoxDist(s.au, s.av, s.bu, s.bv, u0, u1, v0, v1)
        if (d >= s.cw) continue
        anyHit = true
        wasTrimmed = true
        const cu = (u0 + u1) * 0.5
        const cv = (v0 + v1) * 0.5
        const vx = s.bu - s.au
        const vz = s.bv - s.av
        const l2 = vx * vx + vz * vz
        const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((cu - s.au) * vx + (cv - s.av) * vz) / l2))
        const du = s.au + vx * t - cu
        const dv = s.av + vz * t - cv
        const pull = s.cw - d + 0.16
        const halfU = Math.max(0.1, (u1 - u0) * 0.5)
        const halfV = Math.max(0.1, (v1 - v0) * 0.5)
        if (Math.abs(du) / halfU >= Math.abs(dv) / halfV) {
          if (du > 0) u1 -= pull
          else u0 += pull
        } else {
          if (dv > 0) v1 -= pull
          else v0 += pull
        }
        if (u1 - u0 < 4.0 || v1 - v0 < 4.0) {
          failed = true
          break
        }
      }
      if (failed) break

      for (let k = 0; k < localJuncs.length; k++) {
        const j = localJuncs[k]
        const cuClamp = Math.max(u0, Math.min(u1, j.u))
        const cvClamp = Math.max(v0, Math.min(v1, j.v))
        const d = Math.hypot(j.u - cuClamp, j.v - cvClamp)
        if (d >= j.r) continue
        anyHit = true
        wasTrimmed = true
        const cu = (u0 + u1) * 0.5
        const cv = (v0 + v1) * 0.5
        const du = j.u - cu
        const dv = j.v - cv
        const pull = j.r - d + 0.16
        const halfU = Math.max(0.1, (u1 - u0) * 0.5)
        const halfV = Math.max(0.1, (v1 - v0) * 0.5)
        if (Math.abs(du) / halfU >= Math.abs(dv) / halfV) {
          if (du > 0) u1 -= pull
          else u0 += pull
        } else {
          if (dv > 0) v1 -= pull
          else v0 += pull
        }
        if (u1 - u0 < 4.0 || v1 - v0 < 4.0) {
          failed = true
          break
        }
      }
      if (failed || !anyHit) break
    }

    // Strict post-trim verification: reject sliver buildings or any residual overlap
    if (!failed && wasTrimmed) {
      const newArea = (u1 - u0) * (v1 - v0)
      if (newArea < bw * bd * 0.36) failed = true
      if (!failed) {
        for (let k = 0; k < localSegs.length; k++) {
          const s = localSegs[k]
          if (segToLocalBoxDist(s.au, s.av, s.bu, s.bv, u0, u1, v0, v1) < s.cw) {
            failed = true
            break
          }
        }
      }
      if (!failed) {
        for (let k = 0; k < localJuncs.length; k++) {
          const j = localJuncs[k]
          const cuClamp = Math.max(u0, Math.min(u1, j.u))
          const cvClamp = Math.max(v0, Math.min(v1, j.v))
          if (Math.hypot(j.u - cuClamp, j.v - cvClamp) < j.r) {
            failed = true
            break
          }
        }
      }
    }

    if (failed) {
      removedForRoads++
      continue
    }

    if (wasTrimmed) {
      const duC = (u0 + u1) * 0.5
      const dvC = (v0 + v1) * 0.5
      // Forward rotate local offset back to world XZ (inverse of cosA/sinA)
      const ncx = bx + (duC * cosF - dvC * sinF)
      const ncz = bz + (duC * sinF + dvC * cosF)
      clean.push([ncx, ncz, u1 - u0, v1 - v0, ang, h, minH, col])
      trimmed++
    } else {
      clean.push(b)
      keptIntact++
    }
  }

  // 4. Deduplicate nested/overlapping buildings (larger anchor footprints win)
  clean.sort((a, b) => b[2] * b[3] - a[2] * a[3])
  const keptGrid = new Map<string, number[]>()
  const finalBuildings: OsmBuildingTuple[] = []
  for (let i = 0; i < clean.length; i++) {
    const b = clean[i]
    const [bx, bz, bw, bd] = b
    const cell = keptGrid.get(cellKey(Math.floor(bx / BLDG_CELL), Math.floor(bz / BLDG_CELL)))
    let nested = false
    if (cell) {
      for (let k = 0; k < cell.length; k++) {
        const o = finalBuildings[cell[k]]
        const cosA = Math.cos(-o[4])
        const sinA = Math.sin(-o[4])
        const dx = bx - o[0]
        const dz = bz - o[1]
        const u = dx * cosA - dz * sinA
        const v = dx * sinA + dz * cosA
        if (Math.abs(u) < o[2] * 0.45 && Math.abs(v) < o[3] * 0.45) {
          nested = true
          break
        }
      }
    }
    if (nested) {
      removedForDuplicates++
      continue
    }
    const idx = finalBuildings.length
    finalBuildings.push(b)
    const r = Math.hypot(bw, bd) * 0.5 + 1
    const ix0 = Math.floor((bx - r) / BLDG_CELL)
    const ix1 = Math.floor((bx + r) / BLDG_CELL)
    const iz0 = Math.floor((bz - r) / BLDG_CELL)
    const iz1 = Math.floor((bz + r) / BLDG_CELL)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        pushGrid(keptGrid, ix, iz, idx)
      }
    }
  }

  return {
    buildings: finalBuildings,
    stats: {
      original: rawBuildings.length,
      finalCount: finalBuildings.length,
      keptIntact,
      trimmed,
      removedForRoads,
      removedForRoundabouts,
      removedForWater,
      removedForDuplicates,
      junctionsChecked,
      roundaboutsChecked: roundabouts.length,
    },
  }
}

/** Builds O(1) spatial hash grids + 450m chunk buckets for rendering and physics. */
export function buildOsmSpatialIndex(data: OsmWorldData): OsmSpatialIndex {
  const chunks = new Map<string, OsmChunkData>()
  const ensureChunk = (cx: number, cz: number): OsmChunkData => {
    const key = cellKey(cx, cz)
    let c = chunks.get(key)
    if (!c) {
      c = {
        key,
        cx,
        cz,
        worldX: (cx + 0.5) * CHUNK_SIZE,
        worldZ: (cz + 0.5) * CHUNK_SIZE,
        roads: [],
        buildings: [],
        parks: [],
        water: [],
        pois: [],
      }
      chunks.set(key, c)
    }
    return c
  }

  const pushToGrid = <T,>(grid: Map<string, T[]>, ix: number, iz: number, val: T) => {
    const k = cellKey(ix, iz)
    let list = grid.get(k)
    if (!list) {
      list = []
      grid.set(k, list)
    }
    list.push(val)
  }

  // 1. Parks -> chunks
  const parks: OsmPolyBounds[] = []
  for (let i = 0; i < data.parks.length; i++) {
    const pb = computePolyBounds(data.parks[i])
    parks.push(pb)
    ensureChunk(chunkCoord(pb.cx), chunkCoord(pb.cz)).parks.push(i)
  }

  // 2. Water bodies -> chunks + water hash grid
  const water: OsmPolyBounds[] = []
  const waterGrid = new Map<string, number[]>()
  for (let i = 0; i < data.water.length; i++) {
    const wb = computePolyBounds(data.water[i])
    water.push(wb)
    ensureChunk(chunkCoord(wb.cx), chunkCoord(wb.cz)).water.push(i)
    const ix0 = Math.floor(wb.minX / WATER_CELL)
    const ix1 = Math.floor(wb.maxX / WATER_CELL)
    const iz0 = Math.floor(wb.minZ / WATER_CELL)
    const iz1 = Math.floor(wb.maxZ / WATER_CELL)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        pushToGrid(waterGrid, ix, iz, i)
      }
    }
  }

  // 3. Roads -> segments with smooth bridge elevation + chunks + surface hash grid
  //    (Original road geometry, widths, and navigation data remain 100% untouched!)
  const roadGrid = new Map<string, OsmRoadSegRef[]>()
  const allSegs: OsmRoadSegRef[] = []
  for (const road of data.roads) {
    const pts = road.pts
    if (pts.length < 2) continue
    let totalLen = 0
    const segLens: number[] = []
    for (let k = 0; k < pts.length - 1; k++) {
      const len = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])
      segLens.push(len)
      totalLen += len
    }
    if (totalLen < 0.5) continue
    let acc = 0
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k]
      const b = pts[k + 1]
      const len = segLens[k]
      if (len < 0.5) {
        acc += len
        continue
      }
      const d0 = Math.min(acc, totalLen - acc)
      const accEnd = acc + len
      const d1 = Math.min(accEnd, totalLen - accEnd)
      const isBridge = road.b === 1
      const elev0 = isBridge ? bridgeHeightAtDist(d0, totalLen) : ROAD_SURFACE_Y
      const elev1 = isBridge ? bridgeHeightAtDist(d1, totalLen) : ROAD_SURFACE_Y
      const ref: OsmRoadSegRef = {
        ax: a[0],
        az: a[1],
        bx: b[0],
        bz: b[1],
        road,
        len,
        t0: acc / totalLen,
        t1: accEnd / totalLen,
        elev0,
        elev1,
      }
      allSegs.push(ref)
      const mx = (a[0] + b[0]) * 0.5
      const mz = (a[1] + b[1]) * 0.5
      ensureChunk(chunkCoord(mx), chunkCoord(mz)).roads.push(ref)
      const pad = road.w * 0.5 + 8
      const ix0 = Math.floor((Math.min(a[0], b[0]) - pad) / ROAD_CELL)
      const ix1 = Math.floor((Math.max(a[0], b[0]) + pad) / ROAD_CELL)
      const iz0 = Math.floor((Math.min(a[1], b[1]) - pad) / ROAD_CELL)
      const iz1 = Math.floor((Math.max(a[1], b[1]) + pad) / ROAD_CELL)
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          pushToGrid(roadGrid, ix, iz, ref)
        }
      }
      acc = accEnd
    }
  }

  // 4. Sanitize ALL buildings against roads, highways, junctions, roundabouts, bridges, tunnels, water & duplicates
  //    BEFORE populating chunks and bldgGrid so ZERO obstructed visuals or invisible colliders remain!
  const { buildings: cleanBuildings, stats: sanitizedStats } = sanitizeOsmBuildings(
    data.buildings,
    data.roads,
    allSegs,
    water,
    waterGrid,
  )
  const sanitizedData: OsmWorldData = {
    ...data,
    buildings: cleanBuildings,
    stats: {
      ...data.stats,
      buildings: cleanBuildings.length,
    },
  }

  const bldgGrid = new Map<string, number[]>()
  for (let i = 0; i < cleanBuildings.length; i++) {
    const [bx, bz, bw, bd] = cleanBuildings[i]
    ensureChunk(chunkCoord(bx), chunkCoord(bz)).buildings.push(i)
    const r = Math.hypot(bw, bd) * 0.5 + 2
    const ix0 = Math.floor((bx - r) / BLDG_CELL)
    const ix1 = Math.floor((bx + r) / BLDG_CELL)
    const iz0 = Math.floor((bz - r) / BLDG_CELL)
    const iz1 = Math.floor((bz + r) / BLDG_CELL)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        pushToGrid(bldgGrid, ix, iz, i)
      }
    }
  }

  // 5. POIs -> chunks
  for (const poi of data.pois) {
    ensureChunk(chunkCoord(poi.x), chunkCoord(poi.z)).pois.push(poi)
  }

  return {
    data: sanitizedData,
    chunkSize: CHUNK_SIZE,
    chunks,
    parks,
    water,
    poiSets: categorizeOsmPois(data.pois),
    bldgGrid,
    roadGrid,
    waterGrid,
    allSegs,
    sanitizedStats,
  }
}

// ─── O(1) Real-World Collision & Surface Queries ───

/** Returns true if circle (x, z, radius) penetrates any real Bengaluru building OBB. */
export function isBlockedByOsmBuilding(index: OsmSpatialIndex, x: number, z: number, radius = 1.0): boolean {
  const ix = Math.floor(x / BLDG_CELL)
  const iz = Math.floor(z / BLDG_CELL)
  const list = index.bldgGrid.get(cellKey(ix, iz))
  if (!list) return false
  const buildings = index.data.buildings
  for (let i = 0; i < list.length; i++) {
    const b = buildings[list[i]]
    const dx = x - b[0]
    const dz = z - b[1]
    const hw = b[2] * 0.5
    const hd = b[3] * 0.5
    // Fast bounding circle reject before trig
    const maxR = Math.hypot(hw, hd) + radius
    if (dx * dx + dz * dz > maxR * maxR) continue
    // Transform into building local OBB space
    const ang = b[4]
    const cosA = Math.cos(-ang)
    const sinA = Math.sin(-ang)
    const u = dx * cosA - dz * sinA
    const v = dx * sinA + dz * cosA
    // Closest point on OBB to circle center
    const cu = Math.max(-hw, Math.min(hw, u))
    const cv = Math.max(-hd, Math.min(hd, v))
    const du = u - cu
    const dv = v - cv
    if (du * du + dv * dv < radius * radius) return true
  }
  return false
}

/** Returns true if point (x, z) is inside any real OSM water body polygon. */
export function isInOsmWater(index: OsmSpatialIndex, x: number, z: number): { inWater: boolean; bodyName: string } {
  const ix = Math.floor(x / WATER_CELL)
  const iz = Math.floor(z / WATER_CELL)
  const list = index.waterGrid.get(cellKey(ix, iz))
  if (!list) return { inWater: false, bodyName: '' }
  for (let i = 0; i < list.length; i++) {
    const wb = index.water[list[i]]
    if (x < wb.minX || x > wb.maxX || z < wb.minZ || z > wb.maxZ) continue
    if (pointInPoly(x, z, wb.poly.pts)) {
      return {
        inWater: true,
        bodyName: wb.poly.cls === 'swimming_pool' ? 'Bengaluru Pool' : 'Bengaluru Lake',
      }
    }
  }
  return { inWater: false, bodyName: '' }
}

export interface OsmRoadSurfaceSample {
  onRoad: boolean
  elevationY: number
  isBridge: boolean
  roadClass: OsmRoadClass | ''
  roadName: string
  speedLimitKmh: number
  roadWidth: number
  distFromCenter: number
}

/** O(1) query for nearest real road elevation (supports elevated flyovers/bridges) & street name. */
export function sampleOsmRoadSurface(index: OsmSpatialIndex, x: number, z: number): OsmRoadSurfaceSample {
  const ix = Math.floor(x / ROAD_CELL)
  const iz = Math.floor(z / ROAD_CELL)
  const list = index.roadGrid.get(cellKey(ix, iz))
  if (!list) {
    return {
      onRoad: false,
      elevationY: ROAD_SURFACE_Y,
      isBridge: false,
      roadClass: '',
      roadName: 'Bengaluru',
      speedLimitKmh: 35,
      roadWidth: 0,
      distFromCenter: Infinity,
    }
  }

  let bestOnRoad: OsmRoadSegRef | null = null
  let bestOnDist = Infinity
  let bestOnElev = ROAD_SURFACE_Y
  let bestNear: OsmRoadSegRef | null = null
  let bestNearDist = Infinity

  for (let i = 0; i < list.length; i++) {
    const seg = list[i]
    const vx = seg.bx - seg.ax
    const vz = seg.bz - seg.az
    const len2 = vx * vx + vz * vz
    if (len2 < 0.01) continue
    const t = Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / len2))
    const px = seg.ax + vx * t
    const pz = seg.az + vz * t
    const d = Math.hypot(x - px, z - pz)
    const halfW = seg.road.w * 0.5 + 1.4
    if (d <= halfW) {
      const elev = seg.elev0 + (seg.elev1 - seg.elev0) * t
      // Prefer highest drivable deck (bridge) only if player is already close or clearly on bridge ramp
      if (d < bestOnDist || (seg.road.b === 1 && elev > bestOnElev && d <= seg.road.w * 0.5)) {
        bestOnRoad = seg
        bestOnDist = d
        bestOnElev = elev
      }
    }
    if (d < bestNearDist) {
      bestNearDist = d
      bestNear = seg
    }
  }

  const pick = bestOnRoad ?? bestNear
  return {
    onRoad: bestOnRoad !== null,
    elevationY: bestOnRoad ? bestOnElev : ROAD_SURFACE_Y,
    isBridge: bestOnRoad?.road.b === 1,
    roadClass: pick?.road.c ?? '',
    roadName: pick?.road.n || bestNear?.road.n || 'Central Bengaluru',
    speedLimitKmh: pick?.road.s ?? 35,
    roadWidth: pick?.road.w ?? 0,
    distFromCenter: bestOnRoad ? bestOnDist : bestNearDist,
  }
}

/** Clamps a world coordinate cleanly inside the real Bengaluru bounding box with a soft margin. */
export function clampToBengaluruBounds(x: number, z: number, margin = 20): [number, number] {
  const maxX = Math.max(100, WORLD_HALF_W - margin)
  const maxZ = Math.max(100, WORLD_HALF_D - margin)
  return [Math.max(-maxX, Math.min(maxX, x)), Math.max(-maxZ, Math.min(maxZ, z))]
}

// ─── IndexedDB + Memory Cached Real OSM Data Loader (Zero Silent Fictional Fallback) ───

const IDB_NAME = 'bengaluru-osm-cache-v1'
const IDB_STORE = 'datasets'
const IDB_KEY = 'central-bengaluru-z14'
const DATA_URL = '/data/bengaluru_osm.json'

let _memCache: { data: OsmWorldData; index: OsmSpatialIndex } | null = null

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function readIdbCache(): Promise<OsmWorldData | null> {
  const db = await openCacheDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY)
      req.onsuccess = () => {
        const v = req.result as OsmWorldData | undefined
        resolve(v && Array.isArray(v.roads) && v.roads.length > 500 ? v : null)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function writeIdbCache(data: OsmWorldData): Promise<void> {
  const db = await openCacheDb()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(data, IDB_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export function getLoadedBengaluruOsm(): { data: OsmWorldData; index: OsmSpatialIndex } | null {
  return _memCache
}

export async function loadBengaluruOsmData(
  onProgress?: (pct: number, stage: string) => void,
  forceRefresh = false,
): Promise<{ data: OsmWorldData; index: OsmSpatialIndex }> {
  if (_memCache && !forceRefresh) {
    onProgress?.(100, 'Real Bengaluru map ready')
    return _memCache
  }

  onProgress?.(8, 'Checking local OpenStreetMap cache…')
  if (!forceRefresh) {
    const cached = await readIdbCache()
    if (cached && cached.stats && cached.stats.buildings > 5000) {
      onProgress?.(78, `Indexing ${cached.stats.roads.toLocaleString()} real roads & ${cached.stats.buildings.toLocaleString()} buildings…`)
      const index = buildOsmSpatialIndex(cached)
      _memCache = { data: cached, index }
      onProgress?.(100, 'Real Bengaluru map ready')
      return _memCache
    }
  }

  onProgress?.(22, 'Loading real OpenStreetMap Bengaluru geometry…')
  let res: Response
  try {
    res = await fetch(DATA_URL, { cache: forceRefresh ? 'reload' : 'default' })
  } catch (err) {
    throw new Error(`Could not fetch real Bengaluru OpenStreetMap dataset (${DATA_URL}). Check connection and retry. ${String(err)}`)
  }
  if (!res.ok) {
    throw new Error(`OpenStreetMap dataset request failed with HTTP ${res.status} (${DATA_URL}).`)
  }

  onProgress?.(55, 'Parsing roads, flyovers, parks & buildings…')
  const raw = (await res.json()) as OsmWorldData
  if (!raw || !Array.isArray(raw.roads) || raw.roads.length < 100 || !Array.isArray(raw.buildings)) {
    throw new Error('Loaded OpenStreetMap dataset is incomplete or corrupted.')
  }

  onProgress?.(80, `Indexing ${raw.roads.length.toLocaleString()} roads & ${raw.buildings.length.toLocaleString()} buildings…`)
  const index = buildOsmSpatialIndex(raw)
  _memCache = { data: raw, index }
  void writeIdbCache(raw)
  onProgress?.(100, 'Real Bengaluru map ready')
  return _memCache
}
