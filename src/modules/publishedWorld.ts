// ─── Separate City Builder Draft & Completed Live Open World Store ───────────
// Maintains TWO independent city environments connected ONLY via explicit
// Publish / Sync and Reset-to-Completed actions:
//   1. City Builder Draft       → freely edited, saved separately, never disturbs Play Mode
//   2. Completed Live Open World → curated finished city + player-published snapshots + backups
//
// Player profile, vehicles, wallet, achievements, and statistics are NEVER stored here
// and are NEVER deleted when publishing or resetting the Open World.

import { TYPES } from '../../build'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import {
  ALL_BUILDER_TILES,
  CITY_BUILDER_STORAGE_KEY,
  computeBuilderFinance,
  getTileNaturalConstraint,
  loadCityBuilderState,
  sanitizeCityBuilderState,
  tileCenter,
  tileId,
  type CityBuilderSnapshot,
  type TileBuilding,
} from './cityBuilder'
import type { CustomRoadSegment } from './roadBuilder'
import { buildSharedRoadGraph, type RoadGraph } from './worldManager'

export const BUILDER_DRAFT_STORAGE_KEY = 'blr-city-builder-draft-v1'
export const PUBLISHED_CITY_STORAGE_KEY = 'blr-published-city-v1'
export const PUBLISHED_BACKUPS_STORAGE_KEY = 'blr-published-city-backups-v1'
export const LIVE_SAFETY_BACKUP_STORAGE_KEY = 'blr-live-reset-safety-backup-v1'
export const MAX_PUBLISHED_BACKUPS = 8

export interface CompletedCitySnapshot {
  id: string
  version: number
  publishedAt: number
  label: string
  /** True only when publishing a legacy Full Bengaluru Grid city. False for curated/custom tile cities. */
  useFullCityGrid: boolean
  cityState: CityBuilderSnapshot
  buildingCount: number
  roadCount: number
  population: number
  jobs: number
  signalCount: number
  bridgeCount: number
}

export interface PublishDiffSummary {
  addedBuildings: number
  removedBuildings: number
  modifiedBuildings: number
  addedRoads: number
  removedRoads: number
  modifiedRoads: number
  populationDelta: number
  jobsDelta: number
  draftBuildings: number
  publishedBuildings: number
  draftRoads: number
  publishedRoads: number
  draftSignals: number
  draftBridges: number
  disconnectedBridges: number
  hasChanges: boolean
}

function typeIdx(name: string): number {
  const idx = TYPES.findIndex((t) => t.name === name)
  return idx >= 0 ? idx : 0
}

function roadSignature(r: CustomRoadSegment): string {
  return [
    r.ax.toFixed(1),
    r.az.toFixed(1),
    r.bx.toFixed(1),
    r.bz.toFixed(1),
    r.kind,
    r.laneType,
    r.direction ?? 'two-way',
    r.width.toFixed(1),
  ].join(':')
}

function bldgSignature(b: TileBuilding): string {
  return `${b.typeIdx}:${b.level}:${b.rotDeg}`
}

/**
 * Count necessary traffic signals from a RoadGraph (matches signals.ts spacing/priority rules).
 * Kept pure here so publish diffs and backups work identically in Node tests and browser.
 */
export function countGraphSignalJunctions(graph: RoadGraph): number {
  const chosen: Array<{ x: number; z: number }> = []
  const candidates: Array<{ x: number; z: number; degree: number; hasArterial: boolean }> = []
  for (const n of graph.nodes) {
    const nbrs = new Set<number>()
    let hasArterial = false
    for (const ei of n.outgoing) {
      const e = graph.edges[ei]
      if (!e.traversable) continue
      nbrs.add(e.toNode)
      if (e.width >= 9.0 || e.laneType === 'multi') hasArterial = true
    }
    for (const ei of n.incoming) {
      const e = graph.edges[ei]
      if (!e.traversable) continue
      nbrs.add(e.fromNode)
      if (e.width >= 9.0 || e.laneType === 'multi') hasArterial = true
    }
    const degree = nbrs.size
    // Only signalize genuine 4-way crossings or arterial 3-way junctions — never minor dead-ends!
    if (degree >= 4 || (degree === 3 && hasArterial)) {
      candidates.push({ x: n.x, z: n.z, degree, hasArterial })
    }
  }
  candidates.sort((a, b) => {
    if (b.hasArterial !== a.hasArterial) return b.hasArterial ? 1 : -1
    if (b.degree !== a.degree) return b.degree - a.degree
    return Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)
  })
  for (const c of candidates) {
    const tooClose = chosen.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 36)
    if (!tooClose) chosen.push({ x: c.x, z: c.z })
  }
  return chosen.length
}

/**
 * Curated, fully planned Completed Live Open World:
 * - Clean road hierarchy aligned strictly on tile boundaries (-96, -48, 0, 48, 96) so
 *   every building sits squarely inside its block with footpath access & zero road overlaps.
 * - Distinct zones: Residential (NW/SW), Commercial Core (Central/East),
 *   Tech & Industrial Park (SE/East), Public Services (Hospital, Police, School, Metro, Bus),
 *   Utilities (Solar, Power, Water, Recycling), and connected green Parks.
 * - Zero random buildings, zero disconnected roads, zero unnecessary signals.
 * - Automatically validates every building against river/lake/hill constraints.
 */
export function createCompletedOpenWorldSnapshot(): CompletedCitySnapshot {
  const customRoads: CustomRoadSegment[] = [
    // Central Divided East–West Boulevard (arterial, 11.2m multi-lane)
    {
      id: 'pub_art_ew_0',
      ax: -96, az: 0, bx: 96, bz: 0,
      lanes: 2, laneType: 'multi', kind: 'straight', width: 11.2,
      hasDivider: true, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 50, createdAt: 1,
    },
    // Central Divided North–South Boulevard (arterial, 11.2m multi-lane)
    {
      id: 'pub_art_ns_0',
      ax: 0, az: -96, bx: 0, bz: 96,
      lanes: 2, laneType: 'multi', kind: 'straight', width: 11.2,
      hasDivider: true, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 50, createdAt: 2,
    },
    // Inner Secondary Connectors (±48m, two-way with footpaths)
    {
      id: 'pub_sec_ew_n',
      ax: -96, az: -48, bx: 96, bz: -48,
      lanes: 2, laneType: 'two-way', kind: 'straight', width: 7.6,
      hasDivider: false, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 40, createdAt: 3,
    },
    {
      id: 'pub_sec_ew_s',
      ax: -96, az: 48, bx: 96, bz: 48,
      lanes: 2, laneType: 'two-way', kind: 'straight', width: 7.6,
      hasDivider: false, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 40, createdAt: 4,
    },
    {
      id: 'pub_sec_ns_w',
      ax: -48, az: -96, bx: -48, bz: 96,
      lanes: 2, laneType: 'two-way', kind: 'straight', width: 7.6,
      hasDivider: false, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 40, createdAt: 5,
    },
    {
      id: 'pub_sec_ns_e',
      ax: 48, az: -96, bx: 48, bz: 96,
      lanes: 2, laneType: 'two-way', kind: 'straight', width: 7.6,
      hasDivider: false, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 40, createdAt: 6,
    },
    // Outer Ring Road / Highway Perimeter (±96m, wide 9.6m two-way loop with sidewalks)
    {
      id: 'pub_ring_n',
      ax: -96, az: -96, bx: 96, bz: -96,
      lanes: 2, laneType: 'multi', kind: 'straight', width: 9.8,
      hasDivider: true, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 60, createdAt: 7,
    },
    {
      id: 'pub_ring_s',
      ax: -96, az: 96, bx: 96, bz: 96,
      lanes: 2, laneType: 'multi', kind: 'straight', width: 9.8,
      hasDivider: true, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 60, createdAt: 8,
    },
    {
      id: 'pub_ring_w',
      ax: -96, az: -96, bx: -96, bz: 96,
      lanes: 2, laneType: 'multi', kind: 'straight', width: 9.8,
      hasDivider: true, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 60, createdAt: 9,
    },
    {
      id: 'pub_ring_e',
      ax: 96, az: -96, bx: 96, bz: 96,
      lanes: 2, laneType: 'multi', kind: 'straight', width: 9.8,
      hasDivider: true, hasSidewalk: true, surface: 'asphalt', speedLimitKmh: 60, createdAt: 10,
    },
  ]

  // Curated zoned blocks: [tx, tz, buildingName, level, rotDeg]
  // Tile centers are (tx+0.5)*16, strictly inside blocks between road lines (-96, -48, 0, 48, 96).
  // Road-adjacent tiles keep clear frontage facing the nearest road!
  const plan: Array<[number, number, string, number, number]> = [
    // ── Central Core: Civic, Transit & Commercial Heart (-3..2, -3..2) ──
    [-2, -2, 'Mall', 2, 180],
    [-1, -2, 'Office', 2, 180],
    [-2, -1, 'Park', 1, 0],
    [-1, -1, 'Bus stop', 1, 90],

    [0, -2, 'Office', 3, 180],
    [1, -2, 'Shop', 2, 180],
    [2, -2, 'Metro station', 1, 270],
    [1, -1, 'Shop', 2, 0],
    [2, -1, 'Office', 2, 270],

    [-2, 0, 'Police station', 1, 0],
    [-1, 0, 'Hospital', 2, 0],
    [-2, 1, 'Park', 1, 0],
    [-1, 1, 'School', 2, 90],

    [0, 0, 'Shop', 2, 0],
    [1, 0, 'Office', 2, 0],
    [2, 0, 'Bus stop', 1, 270],
    [0, 1, 'Mall', 2, 180],
    [1, 1, 'Shop', 1, 180],
    [2, 1, 'Park', 1, 0],

    // ── NW Residential District (-6..-4, -5..-1) ──
    [-5, -5, 'House', 2, 0],
    [-4, -5, 'House', 1, 0],
    [-5, -4, 'Park', 1, 0],
    [-4, -4, 'Apartment', 2, 90],
    [-5, -2, 'House', 2, 180],
    [-4, -2, 'Apartment', 2, 90],
    [-5, -1, 'House', 1, 0],
    [-4, -1, 'Shop', 1, 90],

    // ── North Residential & School Belt (-3..2, -5..-4) ──
    [-2, -5, 'Apartment', 2, 0],
    [-1, -5, 'House', 2, 0],
    [-2, -4, 'School', 1, 180],
    [-1, -4, 'Park', 1, 0],
    [0, -5, 'Apartment', 3, 0],
    [1, -5, 'Apartment', 2, 0],
    [0, -4, 'Shop', 1, 180],
    [1, -4, 'House', 2, 180],

    // ── NE Commercial & Tech Corridor (3..5, -5..-1) ──
    [3, -5, 'Office', 2, 0],
    [4, -5, 'IT park', 2, 0],
    [5, -5, 'Park', 1, 0],
    [3, -4, 'Shop', 2, 180],
    [4, -4, 'IT park', 2, 270],
    [3, -2, 'Office', 2, 90],
    [4, -2, 'IT park', 3, 270],
    [3, -1, 'Bus stop', 1, 90],
    [4, -1, 'Shop', 2, 270],

    // ── SW Residential & Parkland (-5..-4, 1..5) ──
    [-5, 1, 'Apartment', 2, 0],
    [-4, 1, 'House', 2, 90],
    [-5, 2, 'House', 1, 180],
    [-4, 2, 'Park', 1, 0],
    [-5, 4, 'House', 2, 0],
    [-4, 4, 'Apartment', 2, 90],
    [-5, 5, 'House', 1, 180],
    [-4, 5, 'House', 2, 180],

    // ── South Civic & Neighbourhood Market (-2..2, 3..5) ──
    [-2, 3, 'Apartment', 2, 0],
    [-1, 3, 'Park', 1, 0],
    [-2, 4, 'House', 2, 180],
    [-1, 4, 'Shop', 2, 180],
    [0, 3, 'Apartment', 2, 0],
    [1, 3, 'House', 2, 0],
    [0, 4, 'Bus stop', 1, 180],
    [1, 4, 'Park', 1, 0],

    // ── SE Industrial & Clean Energy Zone (3..5, 1..5) ──
    [3, 1, 'IT park', 2, 90],
    [4, 1, 'Factory', 2, 270],
    [3, 2, 'Office', 1, 90],
    [4, 2, 'Recycling centre', 1, 270],
    [3, 4, 'Solar plant', 1, 0],
    [4, 4, 'Power station', 1, 270],
    [5, 4, 'Water works', 1, 270],
    [3, 5, 'Water treatment', 1, 180],
    [4, 5, 'Garbage station', 1, 180],
  ]

  const ownedTileIds: string[] = []
  for (let tx = -6; tx <= 5; tx++) {
    for (let tz = -6; tz <= 5; tz++) {
      ownedTileIds.push(tileId(tx, tz))
    }
  }

  const buildings: Record<string, TileBuilding> = {}
  for (const [tx, tz, name, level, rotDeg] of plan) {
    const [x, z] = tileCenter(tx, tz)
    // Skip any coordinate that overlaps natural water or steep cliffs
    if (getTileNaturalConstraint(x, z)) continue
    const tid = tileId(tx, tz)
    buildings[tid] = {
      id: `tb_${tid}`,
      tileId: tid,
      x,
      z,
      y: Math.max(0.05, getKarnatakaSurfaceY(x, z)),
      typeIdx: typeIdx(name),
      level,
      rotDeg,
    }
  }

  const cityState = sanitizeCityBuilderState({
    starterTownMode: true, // Uses its own clean road hierarchy instead of legacy 20m grid
    fundsLakhs: 950,
    ownedTileIds,
    buildings,
    customRoads,
  })

  const finance = computeBuilderFinance(cityState)
  const graph = buildSharedRoadGraph({
    includeBaseGrid: false,
    customRoads: cityState.customRoads,
    closedSegments: [],
    buildings: cityState.buildings,
  })

  return {
    id: 'pub_v1_default',
    version: 1,
    publishedAt: Date.now(),
    label: 'Planned Bengaluru Township (v1)',
    useFullCityGrid: false,
    cityState,
    buildingCount: Object.keys(cityState.buildings).length,
    roadCount: cityState.customRoads.length,
    population: finance.population,
    jobs: finance.jobs,
    signalCount: countGraphSignalJunctions(graph),
    bridgeCount: graph.bridgeEdgeCount,
  }
}

export function computePublishDiff(
  draft: CityBuilderSnapshot,
  draftUseFullGrid: boolean,
  published: CompletedCitySnapshot,
): PublishDiffSummary {
  const pubB = published.cityState.buildings
  const drfB = draft.buildings

  let addedBuildings = 0
  let removedBuildings = 0
  let modifiedBuildings = 0

  for (const [id, b] of Object.entries(drfB)) {
    const p = pubB[id]
    if (!p) addedBuildings++
    else if (bldgSignature(b) !== bldgSignature(p)) modifiedBuildings++
  }
  for (const id of Object.keys(pubB)) {
    if (!drfB[id]) removedBuildings++
  }

  const pubRoadMap = new Map(published.cityState.customRoads.map((r) => [r.id, roadSignature(r)]))
  const drfRoadMap = new Map(draft.customRoads.map((r) => [r.id, roadSignature(r)]))

  let addedRoads = 0
  let removedRoads = 0
  let modifiedRoads = 0

  for (const [id, sig] of drfRoadMap.entries()) {
    const pSig = pubRoadMap.get(id)
    if (!pSig) addedRoads++
    else if (pSig !== sig) modifiedRoads++
  }
  for (const id of pubRoadMap.keys()) {
    if (!drfRoadMap.has(id)) removedRoads++
  }

  const drfFin = computeBuilderFinance(draft)
  const pubFin = computeBuilderFinance(published.cityState)

  const drfGraph = buildSharedRoadGraph({
    includeBaseGrid: draftUseFullGrid,
    customRoads: draft.customRoads,
    closedSegments: [],
    buildings: draft.buildings,
  })

  const gridModeChanged = draftUseFullGrid !== published.useFullCityGrid
  const hasChanges =
    gridModeChanged ||
    addedBuildings > 0 ||
    removedBuildings > 0 ||
    modifiedBuildings > 0 ||
    addedRoads > 0 ||
    removedRoads > 0 ||
    modifiedRoads > 0

  return {
    addedBuildings,
    removedBuildings,
    modifiedBuildings,
    addedRoads,
    removedRoads,
    modifiedRoads,
    populationDelta: drfFin.population - pubFin.population,
    jobsDelta: drfFin.jobs - pubFin.jobs,
    draftBuildings: Object.keys(drfB).length,
    publishedBuildings: Object.keys(pubB).length,
    draftRoads: draft.customRoads.length,
    publishedRoads: published.cityState.customRoads.length,
    draftSignals: draftUseFullGrid ? 13 : countGraphSignalJunctions(drfGraph),
    draftBridges: drfGraph.bridgeEdgeCount,
    disconnectedBridges: drfGraph.disconnectedBridgeCount,
    hasChanges,
  }
}

export function buildPublishedSnapshot(
  draft: CityBuilderSnapshot,
  useFullCityGrid: boolean,
  prevVersion: number,
  label: string,
): CompletedCitySnapshot {
  const cleanState = sanitizeCityBuilderState({
    ...draft,
    starterTownMode: !useFullCityGrid,
  })
  const fin = computeBuilderFinance(cleanState)
  const graph = buildSharedRoadGraph({
    includeBaseGrid: useFullCityGrid,
    customRoads: cleanState.customRoads,
    closedSegments: [],
    buildings: cleanState.buildings,
  })
  const version = prevVersion + 1
  return {
    id: `pub_v${version}_${Date.now()}`,
    version,
    publishedAt: Date.now(),
    label: label.trim() || `Published City v${version}`,
    useFullCityGrid,
    cityState: cleanState,
    buildingCount: Object.keys(cleanState.buildings).length,
    roadCount: cleanState.customRoads.length,
    population: fin.population,
    jobs: fin.jobs,
    signalCount: useFullCityGrid ? 13 : countGraphSignalJunctions(graph),
    bridgeCount: graph.bridgeEdgeCount,
  }
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore quota errors */
  }
}

/** Load independent City Builder Draft (migrates legacy blr-city-builder-v2 once if needed). */
export function loadBuilderDraftState(): CityBuilderSnapshot {
  const draft = readJson<CityBuilderSnapshot>(BUILDER_DRAFT_STORAGE_KEY)
  if (draft && Array.isArray(draft.ownedTileIds) && draft.buildings) {
    return sanitizeCityBuilderState(draft)
  }
  const legacy = loadCityBuilderState()
  writeJson(BUILDER_DRAFT_STORAGE_KEY, legacy)
  return legacy
}

export function saveBuilderDraftState(state: CityBuilderSnapshot): void {
  const clean = sanitizeCityBuilderState(state)
  writeJson(BUILDER_DRAFT_STORAGE_KEY, clean)
  // Keep legacy mirror updated only for draft compatibility
  writeJson(CITY_BUILDER_STORAGE_KEY, clean)
}

/** Load Completed Live Open World (creates curated Planned Township on first run). */
export function loadPublishedWorld(): CompletedCitySnapshot {
  const saved = readJson<CompletedCitySnapshot>(PUBLISHED_CITY_STORAGE_KEY)
  if (saved && saved.cityState && Array.isArray(saved.cityState.ownedTileIds) && saved.cityState.buildings) {
    const cleanState = sanitizeCityBuilderState(saved.cityState)
    return {
      ...saved,
      cityState: cleanState,
      buildingCount: Object.keys(cleanState.buildings).length,
      roadCount: cleanState.customRoads.length,
    }
  }
  const initial = createCompletedOpenWorldSnapshot()
  writeJson(PUBLISHED_CITY_STORAGE_KEY, initial)
  return initial
}

export function savePublishedWorld(snapshot: CompletedCitySnapshot): void {
  writeJson(PUBLISHED_CITY_STORAGE_KEY, snapshot)
}

export function loadPublishedBackups(): CompletedCitySnapshot[] {
  const list = readJson<CompletedCitySnapshot[]>(PUBLISHED_BACKUPS_STORAGE_KEY)
  if (!Array.isArray(list)) return []
  return list
    .filter((item) => item && item.cityState && item.cityState.buildings)
    .map((item) => ({
      ...item,
      cityState: sanitizeCityBuilderState(item.cityState),
    }))
    .slice(0, MAX_PUBLISHED_BACKUPS)
}

export function pushPublishedBackup(
  existing: CompletedCitySnapshot[],
  snapshotToBackup: CompletedCitySnapshot,
): CompletedCitySnapshot[] {
  const clean: CompletedCitySnapshot = {
    ...snapshotToBackup,
    cityState: sanitizeCityBuilderState(snapshotToBackup.cityState),
  }
  const deduped = existing.filter((b) => b.id !== clean.id)
  const next = [clean, ...deduped].slice(0, MAX_PUBLISHED_BACKUPS)
  writeJson(PUBLISHED_BACKUPS_STORAGE_KEY, next)
  return next
}

export function saveLiveResetSafetyBackup(liveState: CityBuilderSnapshot, useFullCityGrid: boolean): void {
  writeJson(LIVE_SAFETY_BACKUP_STORAGE_KEY, {
    savedAt: Date.now(),
    useFullCityGrid,
    cityState: sanitizeCityBuilderState(liveState),
  })
}

export function getBuildableTileCount(): number {
  let count = 0
  for (const t of ALL_BUILDER_TILES) {
    if (!getTileNaturalConstraint(t.x, t.z)) count++
  }
  return count
}
