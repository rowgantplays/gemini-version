// ─── Authoritative Shared World Manager & Road Graph Engine ─────────────────
// Single source of truth connecting City Builder mode, Open World driving/walking,
// GPS navigation, bridges, terrain elevations, and intelligent AI traffic.
// Event-driven updates rebuild affected navigation data immediately whenever roads,
// bridges, buildings, terrain offsets, or traffic toggles change.

import { ROADS } from '../../city'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import { sampleWater } from '../../waterPhysics'
import type { TileBuilding } from './cityBuilder'
import { colliderRegistry } from './worldColliders'
import {
  getDefaultSpeedLimitKmh,
  sampleCustomRoad,
  type CustomRoadSegment,
  type RoadDirection,
  type RoadLaneType,
} from './roadBuilder'

export const WORLD_MANAGER_STORAGE_KEY = 'blr-world-manager-v1'
export const AI_TRAFFIC_STORAGE_KEY = 'blr-ai-traffic-enabled-v1'

export type WorldEventType =
  | 'road_added'
  | 'road_removed'
  | 'road_updated'
  | 'building_changed'
  | 'terrain_changed'
  | 'traffic_toggled'
  | 'mode_changed'
  | 'world_reset'

export interface WorldEvent {
  type: WorldEventType
  version: number
  timestamp: number
  affectedBounds?: [number, number, number, number] // [minX, minZ, maxX, maxZ]
  payload?: Record<string, unknown>
}

export type WorldListener = (ev: WorldEvent) => void

export interface WorldTerrainState {
  /** Elevation delta in metres keyed by "tx,tz" tile ID */
  offsets: Record<string, number>
}

export interface GraphPoint {
  x: number
  y: number
  z: number
  tx: number
  tz: number
  dist: number // cumulative arc length from edge start
  isBridge: boolean
}

export interface GraphNode {
  id: number
  x: number
  z: number
  y: number
  onWater: boolean
  outgoing: number[] // edge indices
  incoming: number[] // edge indices
  isIntersection: boolean
  source: 'grid' | 'custom' | 'roundabout' | 'junction'
}

export interface GraphEdge {
  index: number
  id: string
  roadId: string
  fromNode: number
  toNode: number
  points: GraphPoint[]
  length: number
  width: number
  lanes: 1 | 2
  laneType: RoadLaneType
  direction: RoadDirection
  /** Lateral offset toward the left-hand side of travel (India LHT). */
  laneOffset: number
  speedLimitMps: number
  isBridge: boolean
  isRoundabout: boolean
  isBaseGrid: boolean
  damaged: boolean
  /** False for floating bridges over water not connected to land or another connected road. */
  traversable: boolean
  reverseEdgeIndex: number
}

export interface RoadGraph {
  version: number
  includeBaseGrid: boolean
  nodes: GraphNode[]
  edges: GraphEdge[]
  edgeById: Map<string, GraphEdge>
  traversableEdgeIndices: number[]
  totalLengthM: number
  bridgeEdgeCount: number
  intersectionCount: number
  disconnectedBridgeCount: number
  customRoadIds: Set<string>
}

// ── Shared Authoritative World State & Event Bus ────────────────────────────

function readBoolStorage(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return JSON.parse(raw) === true
  } catch {
    return fallback
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore quota errors */
  }
}

function readTerrainOffsets(): Record<string, number> {
  try {
    const raw = localStorage.getItem(WORLD_MANAGER_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as { terrainOffsets?: Record<string, number> }
    return parsed?.terrainOffsets && typeof parsed.terrainOffsets === 'object' ? parsed.terrainOffsets : {}
  } catch {
    return {}
  }
}

class WorldManager {
  private listeners = new Set<WorldListener>()
  private version = 1
  private aiTrafficEnabled: boolean
  private terrainOffsets: Record<string, number>
  private activeGraph: RoadGraph | null = null
  private lastParamsKey = ''

  constructor() {
    this.aiTrafficEnabled = readBoolStorage(AI_TRAFFIC_STORAGE_KEY, true)
    this.terrainOffsets = readTerrainOffsets()
  }

  getVersion(): number {
    return this.version
  }

  isAiTrafficEnabled(): boolean {
    return this.aiTrafficEnabled
  }

  setAiTrafficEnabled(enabled: boolean): void {
    if (this.aiTrafficEnabled === enabled) return
    this.aiTrafficEnabled = enabled
    writeJsonStorage(AI_TRAFFIC_STORAGE_KEY, enabled)
    this.emit('traffic_toggled', undefined, { enabled })
  }

  getTerrainOffsets(): Record<string, number> {
    return this.terrainOffsets
  }

  getTerrainDeltaAt(x: number, z: number, tileSize = 16): number {
    const tx = Math.floor(x / tileSize)
    const tz = Math.floor(z / tileSize)
    return this.terrainOffsets[`${tx},${tz}`] ?? 0
  }

  setTerrainOffset(tileId: string, deltaY: number, bounds?: [number, number, number, number]): void {
    const next = { ...this.terrainOffsets }
    if (Math.abs(deltaY) < 0.01) delete next[tileId]
    else next[tileId] = Math.max(-4, Math.min(10, deltaY))
    this.terrainOffsets = next
    writeJsonStorage(WORLD_MANAGER_STORAGE_KEY, { terrainOffsets: this.terrainOffsets, updatedAt: Date.now() })
    this.emit('terrain_changed', bounds, { tileId, deltaY })
  }

  sampleWorldGroundY(x: number, z: number): number {
    return Math.max(0.05, getKarnatakaSurfaceY(x, z) + this.getTerrainDeltaAt(x, z))
  }

  subscribe(listener: WorldListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(
    type: WorldEventType,
    affectedBounds?: [number, number, number, number],
    payload?: Record<string, unknown>,
  ): WorldEvent {
    this.version++
    const ev: WorldEvent = {
      type,
      version: this.version,
      timestamp: Date.now(),
      affectedBounds,
      payload,
    }
    this.listeners.forEach((fn) => fn(ev))
    return ev
  }

  getOrBuildGraph(params: BuildRoadGraphParams): RoadGraph {
    const sig = [
      params.includeBaseGrid ? 'G' : 'S',
      params.closedSegments.join(','),
      params.customRoads
        .map(
          (r) =>
            `${r.id}:${r.ax.toFixed(1)},${r.az.toFixed(1)},${r.bx.toFixed(1)},${r.bz.toFixed(1)},${r.kind},${r.laneType},${r.direction ?? 'two-way'},${r.damaged ? 1 : 0}`,
        )
        .join('|'),
      Object.keys(params.terrainOffsets ?? {}).join(','),
    ].join('#')
    if (this.activeGraph && this.lastParamsKey === sig) {
      return this.activeGraph
    }
    this.lastParamsKey = sig
    this.activeGraph = buildSharedRoadGraph({
      ...params,
      version: this.version,
      terrainOffsets: params.terrainOffsets ?? this.terrainOffsets,
    })
    return this.activeGraph
  }

  getActiveGraph(): RoadGraph | null {
    return this.activeGraph
  }
}

export const worldManager = new WorldManager()

// ── Geometric Intersection & Road Graph Construction ────────────────────────

export interface BuildRoadGraphParams {
  includeBaseGrid: boolean
  customRoads: CustomRoadSegment[]
  closedSegments: string[]
  buildings?: Record<string, TileBuilding>
  terrainOffsets?: Record<string, number>
  version?: number
}

interface Pt2 {
  x: number
  z: number
}

interface SegHit {
  tA: number
  tB: number
  x: number
  z: number
}

function segmentIntersect2D(a1: Pt2, a2: Pt2, b1: Pt2, b2: Pt2): SegHit | null {
  const dxA = a2.x - a1.x
  const dzA = a2.z - a1.z
  const dxB = b2.x - b1.x
  const dzB = b2.z - b1.z
  const denom = dxA * dzB - dzA * dxB
  if (Math.abs(denom) < 1e-6) return null
  const tA = ((b1.x - a1.x) * dzB - (b1.z - a1.z) * dxB) / denom
  const tB = ((b1.x - a1.x) * dzA - (b1.z - a1.z) * dxA) / denom
  if (tA >= -0.001 && tA <= 1.001 && tB >= -0.001 && tB <= 1.001) {
    const cA = Math.max(0, Math.min(1, tA))
    const cB = Math.max(0, Math.min(1, tB))
    return { tA: cA, tB: cB, x: a1.x + dxA * cA, z: a1.z + dzA * cA }
  }
  return null
}

function projectPointOnSeg(px: number, pz: number, a: Pt2, b: Pt2): { t: number; dist: number; x: number; z: number } {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lenSq = dx * dx + dz * dz
  if (lenSq < 1e-6) return { t: 0, dist: Math.hypot(px - a.x, pz - a.z), x: a.x, z: a.z }
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq))
  const x = a.x + dx * t
  const z = a.z + dz * t
  return { t, dist: Math.hypot(px - x, pz - z), x, z }
}

function sampleElevation(
  x: number,
  z: number,
  terrainOffsets: Record<string, number>,
): { y: number; isBridge: boolean } {
  const tx = Math.floor(x / 16)
  const tz = Math.floor(z / 16)
  const groundY = Math.max(0.05, getKarnatakaSurfaceY(x, z) + (terrainOffsets[`${tx},${tz}`] ?? 0))
  const w = sampleWater(x, z)
  if (w.inWater && w.depth > 0.08) {
    return { y: Math.max(groundY, w.waterY + 1.15), isBridge: true }
  }
  return { y: groundY + 0.045, isBridge: false }
}

function buildGraphPoints(rawPts: Pt2[], terrainOffsets: Record<string, number>): {
  points: GraphPoint[]
  length: number
  isBridge: boolean
} {
  const points: GraphPoint[] = []
  let cum = 0
  let anyBridge = false
  for (let i = 0; i < rawPts.length; i++) {
    const cur = rawPts[i]
    const prev = rawPts[Math.max(0, i - 1)]
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)]
    let tx = next.x - prev.x
    let tz = next.z - prev.z
    const tLen = Math.hypot(tx, tz)
    if (tLen > 1e-5) {
      tx /= tLen
      tz /= tLen
    } else {
      tx = 1
      tz = 0
    }
    if (i > 0) {
      cum += Math.hypot(cur.x - rawPts[i - 1].x, cur.z - rawPts[i - 1].z)
    }
    const elev = sampleElevation(cur.x, cur.z, terrainOffsets)
    if (elev.isBridge) anyBridge = true
    points.push({ x: cur.x, y: elev.y, z: cur.z, tx, tz, dist: cum, isBridge: elev.isBridge })
  }
  return { points, length: cum, isBridge: anyBridge }
}

function legacyGridSegId(ew: boolean, x: number, z: number): string {
  const snap = (v: number) => Math.max(-100, Math.min(100, Math.round(v / 20) * 20))
  const mid = (v: number) => Math.max(-90, Math.min(90, Math.floor(v / 20) * 20 + 10))
  return ew ? `r-e-${mid(x)}-${snap(z)}` : `r-n-${snap(x)}-${mid(z)}`
}

function laneOffsetForRoad(laneType: RoadLaneType, width: number, direction: RoadDirection): number {
  if (direction !== 'two-way') return 0
  if (laneType === 'multi') return Math.min(2.6, width * 0.24)
  if (laneType === 'two-way') return Math.min(1.85, width * 0.24)
  return Math.min(0.95, width * 0.2)
}

/**
 * Build ONE connected, terrain-aware, directed RoadGraph shared by AI traffic and GPS.
 * Automatically splits intersecting custom roads into real junction nodes and validates
 * bridge connectivity over rivers/lakes.
 */
export function buildSharedRoadGraph(params: BuildRoadGraphParams): RoadGraph {
  const { includeBaseGrid, customRoads, closedSegments, terrainOffsets = {}, version = 1 } = params
  const closedSet = new Set(closedSegments)

  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const edgeById = new Map<string, GraphEdge>()
  const customRoadIds = new Set<string>()

  const getOrCreateNode = (
    x: number,
    z: number,
    source: GraphNode['source'],
    mergeRadius = 3.2,
  ): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - x, nodes[i].z - z) <= mergeRadius) {
        if (source === 'junction') nodes[i].source = 'junction'
        return i
      }
    }
    const elev = sampleElevation(x, z, terrainOffsets)
    const id = nodes.length
    nodes.push({
      id,
      x,
      z,
      y: elev.y,
      onWater: elev.isBridge,
      outgoing: [],
      incoming: [],
      isIntersection: false,
      source,
    })
    return id
  }

  const addDirectedEdge = (opts: {
    id: string
    roadId: string
    fromNode: number
    toNode: number
    rawPts: Pt2[]
    width: number
    lanes: 1 | 2
    laneType: RoadLaneType
    direction: RoadDirection
    speedLimitKmh: number
    isRoundabout: boolean
    isBaseGrid: boolean
    damaged: boolean
    reverseEdgeIndex?: number
  }): number => {
    const { points, length, isBridge } = buildGraphPoints(opts.rawPts, terrainOffsets)
    if (length < 0.8) return -1
    const index = edges.length
    const edge: GraphEdge = {
      index,
      id: opts.id,
      roadId: opts.roadId,
      fromNode: opts.fromNode,
      toNode: opts.toNode,
      points,
      length,
      width: opts.width,
      lanes: opts.lanes,
      laneType: opts.laneType,
      direction: opts.direction,
      laneOffset: laneOffsetForRoad(opts.laneType, opts.width, opts.direction),
      speedLimitMps: Math.max(4, opts.speedLimitKmh / 3.6),
      isBridge,
      isRoundabout: opts.isRoundabout,
      isBaseGrid: opts.isBaseGrid,
      damaged: opts.damaged,
      traversable: !opts.damaged,
      reverseEdgeIndex: opts.reverseEdgeIndex ?? -1,
    }
    edges.push(edge)
    edgeById.set(edge.id, edge)
    nodes[opts.fromNode].outgoing.push(index)
    nodes[opts.toNode].incoming.push(index)
    return index
  }

  const addBidirectionalPair = (
    baseId: string,
    roadId: string,
    fromNode: number,
    toNode: number,
    rawPts: Pt2[],
    width: number,
    lanes: 1 | 2,
    laneType: RoadLaneType,
    direction: RoadDirection,
    speedLimitKmh: number,
    isRoundabout: boolean,
    isBaseGrid: boolean,
    damaged: boolean,
  ) => {
    if (direction === 'two-way') {
      const revPts = rawPts.slice().reverse()
      const fwdIdx = addDirectedEdge({
        id: `${baseId}_ab`,
        roadId,
        fromNode,
        toNode,
        rawPts,
        width,
        lanes,
        laneType,
        direction,
        speedLimitKmh,
        isRoundabout,
        isBaseGrid,
        damaged,
      })
      const revIdx = addDirectedEdge({
        id: `${baseId}_ba`,
        roadId,
        fromNode: toNode,
        toNode: fromNode,
        rawPts: revPts,
        width,
        lanes,
        laneType,
        direction,
        speedLimitKmh,
        isRoundabout,
        isBaseGrid,
        damaged,
        reverseEdgeIndex: fwdIdx,
      })
      if (fwdIdx >= 0 && revIdx >= 0) {
        edges[fwdIdx].reverseEdgeIndex = revIdx
      }
    } else if (direction === 'one-way-ab') {
      addDirectedEdge({
        id: `${baseId}_ab`,
        roadId,
        fromNode,
        toNode,
        rawPts,
        width,
        lanes,
        laneType,
        direction,
        speedLimitKmh,
        isRoundabout,
        isBaseGrid,
        damaged,
      })
    } else {
      addDirectedEdge({
        id: `${baseId}_ba`,
        roadId,
        fromNode: toNode,
        toNode: fromNode,
        rawPts: rawPts.slice().reverse(),
        width,
        lanes,
        laneType,
        direction,
        speedLimitKmh,
        isRoundabout,
        isBaseGrid,
        damaged,
      })
    }
  }

  // 1. Optional base Bengaluru grid (only in Full City mode — NEVER in Starter Town / empty land!)
  if (includeBaseGrid) {
    for (let xi = 0; xi < ROADS.length; xi++) {
      const z = ROADS[xi]
      for (let zi = 0; zi < ROADS.length - 1; zi++) {
        const ax = ROADS[zi]
        const bx = ROADS[zi + 1]
        const segId = legacyGridSegId(true, (ax + bx) * 0.5, z)
        if (closedSet.has(segId)) continue
        const nA = getOrCreateNode(ax, z, 'grid', 1.8)
        const nB = getOrCreateNode(bx, z, 'grid', 1.8)
        const arterial = z === -60 || z === 0 || z === 60
        addBidirectionalPair(
          `grid_ew_${ax}_${bx}_${z}`,
          segId,
          nA,
          nB,
          [{ x: ax, z }, { x: bx, z }],
          arterial ? 9.6 : 7.2,
          2,
          arterial ? 'multi' : 'two-way',
          'two-way',
          arterial ? 50 : 38,
          false,
          true,
          false,
        )
      }
    }
    for (let zi = 0; zi < ROADS.length; zi++) {
      const x = ROADS[zi]
      for (let xi = 0; xi < ROADS.length - 1; xi++) {
        const az = ROADS[xi]
        const bz = ROADS[xi + 1]
        const segId = legacyGridSegId(false, x, (az + bz) * 0.5)
        if (closedSet.has(segId)) continue
        const nA = getOrCreateNode(x, az, 'grid', 1.8)
        const nB = getOrCreateNode(x, bz, 'grid', 1.8)
        const arterial = x === -60 || x === 0 || x === 60
        addBidirectionalPair(
          `grid_ns_${x}_${az}_${bz}`,
          segId,
          nA,
          nB,
          [{ x, z: az }, { x, z: bz }],
          arterial ? 9.6 : 7.2,
          2,
          arterial ? 'multi' : 'two-way',
          'two-way',
          arterial ? 50 : 38,
          false,
          true,
          false,
        )
      }
    }
  }

  // 2. Sample custom roads & detect geometric crossings to split into real junctions
  interface PreparedLinearRoad {
    seg: CustomRoadSegment
    pts: Pt2[]
    cum: number[]
    splitDistances: number[]
  }
  const linearRoads: PreparedLinearRoad[] = []

  for (const seg of customRoads) {
    customRoadIds.add(seg.id)
    if (seg.kind === 'roundabout') {
      const rad = seg.radius ?? 9.5
      const ringSteps = 16
      const ringPts: Pt2[] = []
      for (let k = 0; k < ringSteps; k++) {
        const ang = (k / ringSteps) * Math.PI * 2
        ringPts.push({ x: seg.ax + Math.cos(ang) * rad, z: seg.az + Math.sin(ang) * rad })
      }
      // Four cardinal portal nodes on the roundabout connect smoothly to incoming roads
      const portalIndices = [0, 4, 8, 12]
      const portalNodes = portalIndices.map((idx) =>
        getOrCreateNode(ringPts[idx].x, ringPts[idx].z, 'roundabout', 3.4),
      )
      for (let q = 0; q < 4; q++) {
        const startIdx = portalIndices[q]
        const endIdx = portalIndices[(q + 1) % 4]
        const arcPts: Pt2[] = []
        for (let step = 0; step <= 4; step++) {
          arcPts.push(ringPts[(startIdx + step) % ringSteps])
        }
        addDirectedEdge({
          id: `${seg.id}_q${q}`,
          roadId: seg.id,
          fromNode: portalNodes[q],
          toNode: portalNodes[(q + 1) % 4],
          rawPts: arcPts,
          width: seg.width,
          lanes: seg.lanes,
          laneType: seg.laneType,
          direction: 'one-way-ab',
          speedLimitKmh: Math.min(seg.speedLimitKmh ?? 28, 28),
          isRoundabout: true,
          isBaseGrid: false,
          damaged: Boolean(seg.damaged),
        })
      }
      continue
    }

    const sampled = sampleCustomRoad(seg, seg.kind === 'curved' ? 14 : 6)
    const pts: Pt2[] = sampled.map((p) => ({ x: p.x, z: p.z }))
    const cum: number[] = [0]
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))
    }
    linearRoads.push({ seg, pts, cum, splitDistances: [0, cum[cum.length - 1]] })
  }

  // Split crossing custom roads against each other
  for (let i = 0; i < linearRoads.length; i++) {
    const a = linearRoads[i]
    for (let j = i + 1; j < linearRoads.length; j++) {
      const b = linearRoads[j]
      for (let sa = 0; sa < a.pts.length - 1; sa++) {
        for (let sb = 0; sb < b.pts.length - 1; sb++) {
          const hit = segmentIntersect2D(a.pts[sa], a.pts[sa + 1], b.pts[sb], b.pts[sb + 1])
          if (hit) {
            const lenA = a.cum[sa + 1] - a.cum[sa]
            const lenB = b.cum[sb + 1] - b.cum[sb]
            a.splitDistances.push(a.cum[sa] + hit.tA * lenA)
            b.splitDistances.push(b.cum[sb] + hit.tB * lenB)
          }
        }
      }
    }
  }

  // Also split interior of any linear road if another road endpoint (T-junction) touches it
  for (let i = 0; i < linearRoads.length; i++) {
    const target = linearRoads[i]
    for (let j = 0; j < linearRoads.length; j++) {
      if (i === j) continue
      const other = linearRoads[j]
      const endpoints = [other.pts[0], other.pts[other.pts.length - 1]]
      for (const ep of endpoints) {
        for (let s = 0; s < target.pts.length - 1; s++) {
          const proj = projectPointOnSeg(ep.x, ep.z, target.pts[s], target.pts[s + 1])
          if (proj.dist < 3.6) {
            const segLen = target.cum[s + 1] - target.cum[s]
            const d = target.cum[s] + proj.t * segLen
            if (d > 2.5 && d < target.cum[target.cum.length - 1] - 2.5) {
              target.splitDistances.push(d)
            }
          }
        }
      }
    }
  }

  // Also snap/split custom roads onto existing grid nodes when in Full City mode
  if (includeBaseGrid) {
    for (const lr of linearRoads) {
      for (let s = 0; s < lr.pts.length - 1; s++) {
        for (const n of nodes) {
          if (n.source !== 'grid') continue
          const proj = projectPointOnSeg(n.x, n.z, lr.pts[s], lr.pts[s + 1])
          if (proj.dist < 3.5) {
            const d = lr.cum[s] + proj.t * (lr.cum[s + 1] - lr.cum[s])
            if (d > 2.5 && d < lr.cum[lr.cum.length - 1] - 2.5) {
              lr.splitDistances.push(d)
            }
          }
        }
      }
    }
  }

  const sampleAtArc = (lr: PreparedLinearRoad, d: number): Pt2 => {
    const clamped = Math.max(0, Math.min(lr.cum[lr.cum.length - 1], d))
    for (let s = 0; s < lr.cum.length - 1; s++) {
      if (clamped >= lr.cum[s] && clamped <= lr.cum[s + 1]) {
        const span = Math.max(1e-5, lr.cum[s + 1] - lr.cum[s])
        const t = (clamped - lr.cum[s]) / span
        return {
          x: lr.pts[s].x + (lr.pts[s + 1].x - lr.pts[s].x) * t,
          z: lr.pts[s].z + (lr.pts[s + 1].z - lr.pts[s].z) * t,
        }
      }
    }
    return lr.pts[lr.pts.length - 1]
  }

  // Emit split sub-edges for every custom linear road
  for (const lr of linearRoads) {
    const sorted = Array.from(lr.splitDistances).sort((a, b) => a - b)
    const unique: number[] = [sorted[0]]
    for (let k = 1; k < sorted.length; k++) {
      if (sorted[k] - unique[unique.length - 1] > 1.8) unique.push(sorted[k])
    }
    const dir: RoadDirection = lr.seg.direction ?? 'two-way'
    const speedKmh = lr.seg.speedLimitKmh ?? getDefaultSpeedLimitKmh(lr.seg.laneType)

    for (let part = 0; part < unique.length - 1; part++) {
      const d0 = unique[part]
      const d1 = unique[part + 1]
      const subPts: Pt2[] = [sampleAtArc(lr, d0)]
      for (let m = 0; m < lr.pts.length; m++) {
        if (lr.cum[m] > d0 + 0.4 && lr.cum[m] < d1 - 0.4) {
          subPts.push(lr.pts[m])
        }
      }
      subPts.push(sampleAtArc(lr, d1))
      const nA = getOrCreateNode(subPts[0].x, subPts[0].z, part === 0 ? 'custom' : 'junction', 3.4)
      const nB = getOrCreateNode(
        subPts[subPts.length - 1].x,
        subPts[subPts.length - 1].z,
        part === unique.length - 2 ? 'custom' : 'junction',
        3.4,
      )
      if (nA === nB) continue
      addBidirectionalPair(
        `${lr.seg.id}_p${part}`,
        lr.seg.id,
        nA,
        nB,
        subPts,
        lr.seg.width,
        lr.seg.lanes,
        lr.seg.laneType,
        dir,
        speedKmh,
        false,
        false,
        Boolean(lr.seg.damaged),
      )
    }
  }

  // 3. Validate bridge connectivity (flood-fill from dry-land nodes)
  const dryLandReachable = new Set<number>()
  const queue: number[] = []
  for (const n of nodes) {
    if (!n.onWater && (n.outgoing.length > 0 || n.incoming.length > 0)) {
      dryLandReachable.add(n.id)
      queue.push(n.id)
    }
  }
  let head = 0
  while (head < queue.length) {
    const nid = queue[head++]
    const n = nodes[nid]
    for (const ei of n.outgoing) {
      const to = edges[ei].toNode
      if (!dryLandReachable.has(to)) {
        dryLandReachable.add(to)
        queue.push(to)
      }
    }
    for (const ei of n.incoming) {
      const from = edges[ei].fromNode
      if (!dryLandReachable.has(from)) {
        dryLandReachable.add(from)
        queue.push(from)
      }
    }
  }

  let bridgeEdgeCount = 0
  let disconnectedBridgeCount = 0
  const traversableEdgeIndices: number[] = []
  let totalLengthM = 0

  for (const e of edges) {
    if (e.isBridge) {
      bridgeEdgeCount++
      const bothLandConnected = dryLandReachable.has(e.fromNode) && dryLandReachable.has(e.toNode)
      if (!bothLandConnected) {
        e.traversable = false
        disconnectedBridgeCount++
      }
    }
    if (e.traversable) {
      traversableEdgeIndices.push(e.index)
      totalLengthM += e.length
    }
  }

  // 4. Mark true intersection nodes (>= 3 distinct connected road legs)
  let intersectionCount = 0
  for (const n of nodes) {
    const neighborNodes = new Set<number>()
    for (const ei of n.outgoing) neighborNodes.add(edges[ei].toNode)
    for (const ei of n.incoming) neighborNodes.add(edges[ei].fromNode)
    if (neighborNodes.size >= 3) {
      n.isIntersection = true
      intersectionCount++
    }
  }

  return {
    version,
    includeBaseGrid,
    nodes,
    edges,
    edgeById,
    traversableEdgeIndices,
    totalLengthM,
    bridgeEdgeCount,
    intersectionCount,
    disconnectedBridgeCount,
    customRoadIds,
  }
}

// ── Exact Pose Sampling Along Curved / Straight / Bridge Edges ──────────────

export function sampleEdgePose(
  edge: GraphEdge,
  distAlong: number,
  extraLatOffset = 0,
): { x: number; y: number; z: number; tx: number; tz: number; yaw: number; isBridge: boolean } {
  const pts = edge.points
  const s = Math.max(0, Math.min(edge.length, distAlong))
  let lo = 0
  let hi = pts.length - 2
  if (hi < 0) {
    const p = pts[0]
    return { x: p.x, y: p.y, z: p.z, tx: p.tx, tz: p.tz, yaw: Math.atan2(p.tx, p.tz), isBridge: p.isBridge }
  }
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (pts[mid + 1].dist < s) lo = mid + 1
    else hi = mid
  }
  const p0 = pts[lo]
  const p1 = pts[lo + 1]
  const span = Math.max(1e-5, p1.dist - p0.dist)
  const f = Math.max(0, Math.min(1, (s - p0.dist) / span))
  const cx = p0.x + (p1.x - p0.x) * f
  const cy = p0.y + (p1.y - p0.y) * f
  const cz = p0.z + (p1.z - p0.z) * f
  let tx = p1.x - p0.x
  let tz = p1.z - p0.z
  const tl = Math.hypot(tx, tz)
  if (tl > 1e-5) {
    tx /= tl
    tz /= tl
  } else {
    tx = p0.tx
    tz = p0.tz
  }
  // Left-hand traffic (India): forward (tx, tz) => left normal is (tz, -tx)
  const lat = edge.laneOffset + extraLatOffset
  return {
    x: cx + tz * lat,
    y: cy,
    z: cz - tx * lat,
    tx,
    tz,
    yaw: Math.atan2(tx, tz),
    isBridge: p0.isBridge || p1.isBridge,
  }
}

// ── Unified GPS Route Solver Over Shared RoadGraph ──────────────────────────

export function findRoadGraphRoute(
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  graph: RoadGraph,
): Array<[number, number]> | null {
  if (graph.nodes.length === 0 || graph.traversableEdgeIndices.length === 0) return null

  const findNearestNode = (x: number, z: number): { id: number; dist: number } => {
    let bestId = -1
    let bestD = Infinity
    for (const n of graph.nodes) {
      if (n.outgoing.length === 0 && n.incoming.length === 0) continue
      const d = Math.hypot(n.x - x, n.z - z)
      if (d < bestD) {
        bestD = d
        bestId = n.id
      }
    }
    return { id: bestId, dist: bestD }
  }

  const start = findNearestNode(sx, sz)
  const goal = findNearestNode(gx, gz)
  if (start.id < 0 || goal.id < 0 || start.dist > 75 || goal.dist > 75) return null
  if (start.id === goal.id) return [[sx, sz], [graph.nodes[start.id].x, graph.nodes[start.id].z], [gx, gz]]

  const nCount = graph.nodes.length
  const dist = new Float64Array(nCount).fill(Infinity)
  const prevEdge = new Int32Array(nCount).fill(-1)
  const visited = new Uint8Array(nCount)
  dist[start.id] = 0

  for (let iter = 0; iter < nCount; iter++) {
    let u = -1
    let best = Infinity
    for (let i = 0; i < nCount; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i]
        u = i
      }
    }
    if (u < 0 || u === goal.id) break
    visited[u] = 1
    const node = graph.nodes[u]
    for (const ei of node.outgoing) {
      const e = graph.edges[ei]
      if (!e.traversable) continue
      const cost = e.length / Math.max(4, e.speedLimitMps)
      const nd = dist[u] + cost
      if (nd < dist[e.toNode]) {
        dist[e.toNode] = nd
        prevEdge[e.toNode] = ei
      }
    }
  }

  if (!isFinite(dist[goal.id])) return null

  const chainEdges: GraphEdge[] = []
  let cur = goal.id
  while (cur !== start.id) {
    const ei = prevEdge[cur]
    if (ei < 0) return null
    const e = graph.edges[ei]
    chainEdges.push(e)
    cur = e.fromNode
  }
  chainEdges.reverse()

  const out: Array<[number, number]> = [[sx, sz]]
  for (const e of chainEdges) {
    for (let k = 0; k < e.points.length; k++) {
      const pt = e.points[k]
      const prev = out[out.length - 1]
      if (Math.hypot(pt.x - prev[0], pt.z - prev[1]) > 0.6) {
        out.push([pt.x, pt.z])
      }
    }
  }
  out.push([gx, gz])
  return out
}

/** Check if a world coordinate intersects any SOLID placed building pad (keeps AI off buildings, allows Parks/cleared land). */
export function isPointBlockedByBuilding(
  x: number,
  z: number,
  buildings: Record<string, TileBuilding>,
  padHalf = 4.2,
): boolean {
  if (colliderRegistry.isSynced()) {
    return colliderRegistry.testPointBlocked(x, z, Math.max(0.2, padHalf - 3.9))
  }
  for (const b of Object.values(buildings)) {
    if (Math.abs(x - b.x) < padHalf && Math.abs(z - b.z) < padHalf) return true
  }
  return false
}
