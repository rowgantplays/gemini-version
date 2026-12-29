// ─── Tile-Based City Builder Core Module ────────────────────────────────────
// Manages buildable tile grid, Starter Town layout (small, clean, spacious!),
// gradual land expansion via tax revenue, building categories, validation
// against water/hills/roads/buildings, Undo/Redo history, and persistence.

import { TYPES, type Built } from '../../build'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import { sampleWater } from '../../waterPhysics'
import { distanceToCustomRoad, type CustomRoadSegment } from './roadBuilder'
import { colliderRegistry } from './worldColliders'

export const TILE_SIZE = 16
export const GRID_HALF_TILES = 9 // 18×18 = 324 buildable tiles covering [-144..+144]m
export const WORLD_BUILD_LIMIT = GRID_HALF_TILES * TILE_SIZE // 144m
export const TILE_UNLOCK_COST = 18 // ₹18L per tile
export const STARTER_BUDGET_LAKHS = 350 // Modest starter budget (no free infinite building!)
export const CITY_BUILDER_STORAGE_KEY = 'blr-city-builder-v2'

export type BuildingCategory = 'Residential' | 'Commercial' | 'Industrial' | 'Services'
export type TileStatus = 'owned' | 'occupied' | 'locked' | 'water' | 'hill'

export const BUILDING_CATEGORIES: Record<BuildingCategory, string[]> = {
  Residential: ['House', 'Apartment'],
  Commercial: ['Shop', 'Office', 'Mall'],
  Industrial: ['Factory', 'IT park'],
  Services: [
    'School',
    'Hospital',
    'Police station',
    'Park',
    'Bus stop',
    'Metro station',
    'Power station',
    'Solar plant',
    'Wind farm',
    'Water works',
    'Water treatment',
    'Sewage plant',
    'Garbage station',
    'Recycling centre',
  ],
}

export interface TileCoord {
  tx: number // integer -9..8
  tz: number // integer -9..8
  id: string // "tx,tz"
  x: number // center world X
  z: number // center world Z
}

export interface TileBuilding {
  id: string
  tileId: string
  x: number
  z: number
  y: number
  typeIdx: number
  level: number
  rotDeg: number // 0 | 90 | 180 | 270
}

export interface CityBuilderSnapshot {
  starterTownMode: boolean
  fundsLakhs: number
  ownedTileIds: string[]
  buildings: Record<string, TileBuilding>
  customRoads: CustomRoadSegment[]
}

export interface CityBuilderFinance {
  balance: number
  taxIncome: number
  residentialTax: number
  commercialTax: number
  industrialTax: number
  expenses: number
  netIncome: number
  ownedCount: number
  occupiedCount: number
  availableCount: number
  totalBuildable: number
  population: number
  jobs: number
}

export function tileId(tx: number, tz: number): string {
  return `${tx},${tz}`
}

export function parseTileId(id: string): [number, number] {
  const [a, b] = id.split(',').map(Number)
  return [a, b]
}

export function tileCenter(tx: number, tz: number): [number, number] {
  return [(tx + 0.5) * TILE_SIZE, (tz + 0.5) * TILE_SIZE]
}

export function worldToTile(x: number, z: number): TileCoord {
  const tx = Math.max(-GRID_HALF_TILES, Math.min(GRID_HALF_TILES - 1, Math.floor(x / TILE_SIZE)))
  const tz = Math.max(-GRID_HALF_TILES, Math.min(GRID_HALF_TILES - 1, Math.floor(z / TILE_SIZE)))
  const [cx, cz] = tileCenter(tx, tz)
  return { tx, tz, id: tileId(tx, tz), x: cx, z: cz }
}

export function generateAllTiles(): TileCoord[] {
  const out: TileCoord[] = []
  for (let tx = -GRID_HALF_TILES; tx < GRID_HALF_TILES; tx++) {
    for (let tz = -GRID_HALF_TILES; tz < GRID_HALF_TILES; tz++) {
      const [x, z] = tileCenter(tx, tz)
      out.push({ tx, tz, id: tileId(tx, tz), x, z })
    }
  }
  return out
}

export const ALL_BUILDER_TILES: TileCoord[] = generateAllTiles()

/** Sample terrain slope at a point to detect steep hills / cliffs unavailable for building. */
export function sampleTerrainSlope(x: number, z: number): number {
  const d = 3.5
  const hC = getKarnatakaSurfaceY(x, z)
  const hX = getKarnatakaSurfaceY(x + d, z)
  const hZ = getKarnatakaSurfaceY(x, z + d)
  return Math.max(Math.abs(hX - hC), Math.abs(hZ - hC)) / d
}

/** Check if a tile overlaps rivers, lakes, or steep hills. */
export function getTileNaturalConstraint(x: number, z: number): 'water' | 'hill' | null {
  const water = sampleWater(x, z)
  if (water.inWater && water.depth > 0.12) return 'water'
  const elev = getKarnatakaSurfaceY(x, z)
  const slope = sampleTerrainSlope(x, z)
  if (elev > 7.5 || slope > 0.34) return 'hill'
  return null
}

export function getTileStatus(
  tile: TileCoord,
  ownedSet: Set<string>,
  buildings: Record<string, TileBuilding>,
): TileStatus {
  const nat = getTileNaturalConstraint(tile.x, tile.z)
  if (nat) return nat
  if (buildings[tile.id]) return 'occupied'
  if (ownedSet.has(tile.id)) return 'owned'
  return 'locked'
}

export function isAdjacentToOwned(tx: number, tz: number, ownedSet: Set<string>): boolean {
  return (
    ownedSet.has(tileId(tx + 1, tz)) ||
    ownedSet.has(tileId(tx - 1, tz)) ||
    ownedSet.has(tileId(tx, tz + 1)) ||
    ownedSet.has(tileId(tx, tz - 1))
  )
}

function typeIndexByName(name: string): number {
  const idx = TYPES.findIndex((t) => t.name === name)
  return idx >= 0 ? idx : 0
}

/**
 * Create the small, clean, uncrowded Starter Town:
 * - Only 4×4 = 16 owned tiles in the center ([-32..+32]m)
 * - 6 essential starter buildings (2 houses, 1 shop, 1 school, 1 solar/power, 1 park)
 * - 2 simple connecting two-way roads forming a clean cross junction
 * - Vast open buildable land, farms, rivers, lakes, and hills surrounding the town!
 */
export function createStarterTownState(): CityBuilderSnapshot {
  const ownedTileIds: string[] = []
  for (let tx = -2; tx <= 1; tx++) {
    for (let tz = -2; tz <= 1; tz++) {
      ownedTileIds.push(tileId(tx, tz))
    }
  }

  const starterDefs: Array<[number, number, string, number]> = [
    [-2, -2, 'House', 0],
    [-1, -2, 'House', 0],
    [1, -2, 'Shop', 180],
    [-2, 1, 'Park', 0],
    [0, 1, 'School', 90],
    [1, 1, 'Solar plant', 0],
  ]

  const buildings: Record<string, TileBuilding> = {}
  for (const [tx, tz, name, rotDeg] of starterDefs) {
    const id = tileId(tx, tz)
    const [x, z] = tileCenter(tx, tz)
    buildings[id] = {
      id: `tb_${id}`,
      tileId: id,
      x,
      z,
      y: getKarnatakaSurfaceY(x, z),
      typeIdx: typeIndexByName(name),
      level: 1,
      rotDeg,
    }
  }

  const customRoads: CustomRoadSegment[] = [
    {
      id: 'starter_ew',
      ax: -32,
      az: 0,
      bx: 32,
      bz: 0,
      lanes: 2,
      laneType: 'two-way',
      kind: 'straight',
      width: 7.6,
      hasDivider: false,
      hasSidewalk: true,
      surface: 'asphalt',
      createdAt: 1,
    },
    {
      id: 'starter_ns',
      ax: 0,
      az: -32,
      bx: 0,
      bz: 32,
      lanes: 2,
      laneType: 'two-way',
      kind: 'straight',
      width: 7.6,
      hasDivider: false,
      hasSidewalk: true,
      surface: 'asphalt',
      createdAt: 2,
    },
  ]

  return {
    starterTownMode: true,
    fundsLakhs: STARTER_BUDGET_LAKHS,
    ownedTileIds,
    buildings,
    customRoads,
  }
}

/**
 * Create a completely empty buildable land snapshot (used by Full City Reset).
 * Zero buildings, zero custom roads, preserving only terrain/map boundaries and owned central lot.
 */
export function createEmptyLandState(keepFunds = STARTER_BUDGET_LAKHS): CityBuilderSnapshot {
  const ownedTileIds: string[] = []
  for (let tx = -2; tx <= 1; tx++) {
    for (let tz = -2; tz <= 1; tz++) {
      ownedTileIds.push(tileId(tx, tz))
    }
  }
  return {
    starterTownMode: true,
    fundsLakhs: Math.max(STARTER_BUDGET_LAKHS, keepFunds),
    ownedTileIds,
    buildings: {},
    customRoads: [],
  }
}

/** Validate placing a building at a tile against ownership, water, hills, roads, colliders, overlap & budget. */
export function validateTilePlacement(
  tile: TileCoord,
  typeIdx: number,
  state: CityBuilderSnapshot,
  ignoreTileId?: string,
): string | null {
  const t = TYPES[typeIdx]
  if (!t) return 'Unknown building type.'
  if (state.buildings[tile.id] && tile.id !== ignoreTileId) return 'Tile is already occupied.'
  // Prevent duplicate buildings sharing the exact same world coordinates under another key
  for (const existing of Object.values(state.buildings)) {
    if (existing.tileId === ignoreTileId) continue
    if (Math.hypot(existing.x - tile.x, existing.z - tile.z) < 4.5) {
      return 'Another building already occupies this spot.'
    }
  }
  const nat = getTileNaturalConstraint(tile.x, tile.z)
  if (nat === 'water') return 'Cannot build on river or lake water.'
  if (nat === 'hill') return 'Terrain is too steep or rocky here.'
  const ownedSet = new Set(state.ownedTileIds)
  if (!ownedSet.has(tile.id)) return `Land not owned — buy tile for ₹${TILE_UNLOCK_COST}L.`
  // Prevent overlapping custom roads
  for (const r of state.customRoads) {
    if (distanceToCustomRoad(tile.x, tile.z, r) < r.width * 0.5 + 3.4) {
      return 'Overlaps a road — clear or pick an open tile.'
    }
  }
  // Verify the location is genuinely free of any registered collider (legacy plots, static city, etc.)
  if (colliderRegistry.isSynced()) {
    const overlap = colliderRegistry.findOverlappingCollider(
      tile.x,
      tile.z,
      3.8,
      3.8,
      ignoreTileId ? `tb_${ignoreTileId}` : undefined,
      ignoreTileId,
    )
    if (overlap) {
      return `Blocked by ${overlap.ownerLabel} — clear it first.`
    }
  }
  if (!ignoreTileId && state.fundsLakhs < t.cost) {
    return `Need ₹${t.cost}L (balance ₹${state.fundsLakhs}L).`
  }
  return null
}

/** Compute live taxes (residential + commercial + industrial), upkeep expenses, and land stats. */
export function computeBuilderFinance(state: CityBuilderSnapshot): CityBuilderFinance {
  let residentialTax = 0
  let commercialTax = 0
  let industrialTax = 0
  let expenses = 0
  let population = 0
  let jobs = 0

  for (const b of Object.values(state.buildings)) {
    const t = TYPES[b.typeIdx]
    if (!t) continue
    const cap = t.capacity * b.level
    expenses += t.upkeep * b.level * 0.45
    if (t.name === 'House' || t.name === 'Apartment') {
      population += cap
      residentialTax += cap * 0.25 + b.level * 4
    } else if (t.name === 'Shop' || t.name === 'Office' || t.name === 'Mall') {
      jobs += cap
      commercialTax += cap * 0.22 + b.level * 6
    } else if (t.name === 'Factory' || t.name === 'IT park') {
      jobs += cap
      industrialTax += cap * 0.2 + b.level * 8
    }
  }

  // Road maintenance
  expenses += state.customRoads.length * 0.8

  const rTax = Math.round(residentialTax)
  const cTax = Math.round(commercialTax)
  const iTax = Math.round(industrialTax)
  const taxIncome = rTax + cTax + iTax
  const totalExp = Math.round(expenses)

  const ownedSet = new Set(state.ownedTileIds)
  let totalBuildable = 0
  let availableCount = 0
  for (const tile of ALL_BUILDER_TILES) {
    if (!getTileNaturalConstraint(tile.x, tile.z)) {
      totalBuildable++
      if (!ownedSet.has(tile.id)) availableCount++
    }
  }

  return {
    balance: state.fundsLakhs,
    taxIncome,
    residentialTax: rTax,
    commercialTax: cTax,
    industrialTax: iTax,
    expenses: totalExp,
    netIncome: taxIncome - totalExp,
    ownedCount: state.ownedTileIds.length,
    occupiedCount: Object.keys(state.buildings).length,
    availableCount,
    totalBuildable,
    population,
    jobs,
  }
}

/** Convert tile buildings into legacy Built dictionary so player collision/walking stays 100% synced. */
export function tileBuildingsToLegacyBuilt(buildings: Record<string, TileBuilding>): Built {
  const out: Built = {}
  for (const b of Object.values(buildings)) {
    out[`${b.x},${b.z}`] = { type: b.typeIdx, level: b.level }
  }
  return out
}

/** Deduplicate buildings by tileId & world coordinates, strip malformed entries, and seat elevations cleanly. */
export function sanitizeCityBuilderState(raw: CityBuilderSnapshot): CityBuilderSnapshot {
  const cleanOwned: string[] = Array.from(new Set(Array.isArray(raw.ownedTileIds) ? raw.ownedTileIds : []))
  const cleanBuildings: Record<string, TileBuilding> = {}
  const seenCoords = new Set<string>()
  for (const [key, b] of Object.entries(raw.buildings ?? {})) {
    if (!b || typeof b !== 'object') continue
    if (!Number.isFinite(b.x) || !Number.isFinite(b.z)) continue
    if (!TYPES[b.typeIdx]) continue
    const tId = typeof b.tileId === 'string' && b.tileId ? b.tileId : key
    if (cleanBuildings[tId]) continue
    const coordSig = `${Math.round(b.x * 2)}:${Math.round(b.z * 2)}`
    if (seenCoords.has(coordSig)) continue
    seenCoords.add(coordSig)
    cleanBuildings[tId] = {
      id: `tb_${tId}`,
      tileId: tId,
      x: b.x,
      z: b.z,
      y: Math.max(0.05, getKarnatakaSurfaceY(b.x, b.z)),
      typeIdx: b.typeIdx,
      level: Math.max(1, Math.min(3, Math.round(b.level || 1))),
      rotDeg: ((Math.round((b.rotDeg || 0) / 90) * 90) % 360 + 360) % 360,
    }
  }
  const seenRoads = new Set<string>()
  const cleanRoads: CustomRoadSegment[] = []
  for (const r of Array.isArray(raw.customRoads) ? raw.customRoads : []) {
    if (!r || typeof r.id !== 'string' || seenRoads.has(r.id)) continue
    if (!Number.isFinite(r.ax) || !Number.isFinite(r.az) || !Number.isFinite(r.bx) || !Number.isFinite(r.bz)) continue
    seenRoads.add(r.id)
    cleanRoads.push(r)
  }
  return {
    starterTownMode: Boolean(raw.starterTownMode ?? true),
    fundsLakhs: Number.isFinite(raw.fundsLakhs) ? raw.fundsLakhs : STARTER_BUDGET_LAKHS,
    ownedTileIds: cleanOwned,
    buildings: cleanBuildings,
    customRoads: cleanRoads,
  }
}

export function loadCityBuilderState(): CityBuilderSnapshot {
  try {
    const raw = localStorage.getItem(CITY_BUILDER_STORAGE_KEY)
    if (!raw) return createStarterTownState()
    const p = JSON.parse(raw) as Partial<CityBuilderSnapshot>
    if (!Array.isArray(p.ownedTileIds) || !p.buildings) return createStarterTownState()
    return sanitizeCityBuilderState({
      starterTownMode: Boolean(p.starterTownMode ?? true),
      fundsLakhs: typeof p.fundsLakhs === 'number' ? p.fundsLakhs : STARTER_BUDGET_LAKHS,
      ownedTileIds: p.ownedTileIds,
      buildings: p.buildings,
      customRoads: Array.isArray(p.customRoads) ? p.customRoads : [],
    })
  } catch {
    return createStarterTownState()
  }
}

export function saveCityBuilderState(state: CityBuilderSnapshot): void {
  try {
    localStorage.setItem(CITY_BUILDER_STORAGE_KEY, JSON.stringify(sanitizeCityBuilderState(state)))
  } catch {
    /* ignore storage quota */
  }
}
