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

  // 1. Buildings -> chunks + collision hash grid
  const bldgGrid = new Map<string, number[]>()
  for (let i = 0; i < data.buildings.length; i++) {
    const [bx, bz, bw, bd] = data.buildings[i]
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

  // 2. Parks -> chunks
  const parks: OsmPolyBounds[] = []
  for (let i = 0; i < data.parks.length; i++) {
    const pb = computePolyBounds(data.parks[i])
    parks.push(pb)
    ensureChunk(chunkCoord(pb.cx), chunkCoord(pb.cz)).parks.push(i)
  }

  // 3. Water bodies -> chunks + water hash grid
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

  // 4. Roads -> segments with smooth bridge elevation + chunks + surface hash grid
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

  // 5. POIs -> chunks
  for (const poi of data.pois) {
    ensureChunk(chunkCoord(poi.x), chunkCoord(poi.z)).pois.push(poi)
  }

  return {
    data,
    chunkSize: CHUNK_SIZE,
    chunks,
    parks,
    water,
    poiSets: categorizeOsmPois(data.pois),
    bldgGrid,
    roadGrid,
    waterGrid,
    allSegs,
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
