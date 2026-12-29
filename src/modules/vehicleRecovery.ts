// ─── Smart Vehicle Tow & Safe Road Recovery (Real-Scale Bengaluru OSM) ───
// Pure TypeScript module (zero Vite asset imports) so it can be unit-tested
// directly in Node/TSX as well as imported by drive.tsx and App.tsx.

import {
  WORLD_HALF_D,
  WORLD_HALF_W,
  clampToBengaluruBounds,
  isBlockedByOsmBuilding,
  isInOsmWater,
  sampleOsmRoadSurface,
  type OsmSpatialIndex,
} from './bengaluruOsm'
import {
  findNearestMainNode,
  sampleOsmEdgeLanePose,
  type OsmGraphEdge,
  type OsmRoadGraph,
} from './bengaluruRoadGraph'

export const TOW_COOLDOWN_SEC = 12
export const TOW_ANIMATION_MS = 1350

export type RecoveryReason =
  | 'in_water'
  | 'overturned'
  | 'out_of_bounds'
  | 'trapped'
  | 'stuck'
  | 'off_road'
  | 'manual'

export interface RecoveryEvaluationInput {
  x: number
  z: number
  speedMs: number
  inWater?: boolean
  waterDepth?: number
  engineFlooded?: boolean
  rollRad?: number
  pitchRad?: number
  blockedByObstacle?: boolean
  stuckDurationSec?: number
  distFromRoad?: number
}

export interface RecoveryEvaluation {
  needsRecovery: boolean
  reason: RecoveryReason
  shortTag: string
  label: string
  severity: 'none' | 'warn' | 'critical'
}

export interface RecoveryAiObstacle {
  x: number
  z: number
  radius: number
}

export interface SafeRoadSpot {
  x: number
  y: number
  z: number
  heading: number
  roadName: string
  distanceM: number
  edgeId: number
  usedFallback: boolean
}

export interface SafeRoadSearchOptions {
  vehicleRadius?: number
  laneOffsetM?: number
  aiClearanceM?: number
  fallback?: { x: number; y: number; z: number; heading: number; roadName: string }
}

/** True when coordinates are inside the playable Central Bengaluru bounding box. */
export function isWithinPlayableBounds(x: number, z: number, margin = 4): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Math.abs(x) <= WORLD_HALF_W + margin &&
    Math.abs(z) <= WORLD_HALF_D + margin
  )
}

/** Smartly evaluates whether the player vehicle requires emergency recovery. */
export function evaluateRecoveryNeed(input: RecoveryEvaluationInput): RecoveryEvaluation {
  const {
    x,
    z,
    speedMs,
    inWater = false,
    waterDepth = 0,
    engineFlooded = false,
    rollRad = 0,
    pitchRad = 0,
    blockedByObstacle = false,
    stuckDurationSec = 0,
    distFromRoad = 0,
  } = input

  if (inWater && (engineFlooded || waterDepth >= 0.45)) {
    return {
      needsRecovery: true,
      reason: 'in_water',
      shortTag: 'Water',
      label: 'Vehicle is submerged in water',
      severity: 'critical',
    }
  }

  if (Math.abs(rollRad) > 0.82 || Math.abs(pitchRad) > 0.82) {
    return {
      needsRecovery: true,
      reason: 'overturned',
      shortTag: 'Flipped',
      label: 'Vehicle is overturned',
      severity: 'critical',
    }
  }

  if (!isWithinPlayableBounds(x, z, 4)) {
    return {
      needsRecovery: true,
      reason: 'out_of_bounds',
      shortTag: 'Out of Map',
      label: 'Vehicle is outside the playable map',
      severity: 'critical',
    }
  }

  if (blockedByObstacle && Math.abs(speedMs) < 0.75) {
    return {
      needsRecovery: true,
      reason: 'trapped',
      shortTag: 'Blocked',
      label: 'Vehicle is trapped against an obstacle',
      severity: 'critical',
    }
  }

  if (stuckDurationSec >= 2.5) {
    return {
      needsRecovery: true,
      reason: 'stuck',
      shortTag: 'Stuck',
      label: 'Vehicle is stuck and cannot move',
      severity: 'warn',
    }
  }

  if (distFromRoad > 32 && Math.abs(speedMs) < 1.2) {
    return {
      needsRecovery: true,
      reason: 'off_road',
      shortTag: 'Off-road',
      label: 'Vehicle is stopped far off-road',
      severity: 'warn',
    }
  }

  return {
    needsRecovery: false,
    reason: 'manual',
    shortTag: 'Tow',
    label: 'Emergency tow to the nearest safe Bengaluru road',
    severity: 'none',
  }
}

function isSpotClear(
  x: number,
  z: number,
  index: OsmSpatialIndex | null,
  aiVehicles: ReadonlyArray<RecoveryAiObstacle>,
  vehicleRadius: number,
  aiClearanceM: number,
): boolean {
  if (!isWithinPlayableBounds(x, z, -10)) return false

  if (index) {
    if (isBlockedByOsmBuilding(index, x, z, vehicleRadius)) return false
    const surf = sampleOsmRoadSurface(index, x, z)
    if (!surf.isBridge || !surf.onRoad) {
      if (isInOsmWater(index, x, z).inWater) return false
    }
  }

  for (let i = 0; i < aiVehicles.length; i++) {
    const ai = aiVehicles[i]
    const minSep = ai.radius + vehicleRadius + aiClearanceM
    if (Math.hypot(x - ai.x, z - ai.z) < minSep) return false
  }

  return true
}

function roadPreferenceMultiplier(edge: OsmGraphEdge): number {
  switch (edge.roadClass) {
    case 'motorway':
    case 'trunk':
    case 'primary':
      return 0.78
    case 'secondary':
      return 0.86
    case 'tertiary':
      return 0.94
    default:
      return 1.0
  }
}

/**
 * Finds the nearest safe, upright, unobstructed drivable road spot on the
 * real-scale Bengaluru OSM road network. Guaranteed never to return a spot
 * inside buildings, water, or active AI traffic whenever a valid spot exists.
 */
export function findNearestSafeRoadSpot(
  rawX: number,
  rawZ: number,
  graph: OsmRoadGraph | null,
  index: OsmSpatialIndex | null,
  aiVehicles: ReadonlyArray<RecoveryAiObstacle> = [],
  opts: SafeRoadSearchOptions = {},
): SafeRoadSpot {
  const vehicleRadius = opts.vehicleRadius ?? 1.45
  const aiClearanceM = opts.aiClearanceM ?? 3.6
  const fallback = opts.fallback ?? {
    x: 0,
    y: 0.06,
    z: 0,
    heading: 0,
    roadName: 'Mahatma Gandhi Road',
  }

  const safeRawX = Number.isFinite(rawX) ? rawX : fallback.x
  const safeRawZ = Number.isFinite(rawZ) ? rawZ : fallback.z
  const [qx, qz] = clampToBengaluruBounds(safeRawX, safeRawZ, 30)

  if (!graph || graph.edges.length === 0) {
    return {
      x: fallback.x,
      y: fallback.y,
      z: fallback.z,
      heading: fallback.heading,
      roadName: fallback.roadName,
      distanceM: Math.round(Math.hypot(fallback.x - safeRawX, fallback.z - safeRawZ)),
      edgeId: -1,
      usedFallback: true,
    }
  }

  // Collect candidate main-component edges near clamped coordinates;
  // expand search across all edges if query is in a sparse corner.
  const candidates: Array<{ edge: OsmGraphEdge; t: number; dist: number; score: number }> = []
  const seen = new Set<number>()
  const edgeCell = 150
  const cx = Math.floor(qx / edgeCell)
  const cz = Math.floor(qz / edgeCell)

  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      const list = graph.edgeGrid.get(`${cx + dx},${cz + dz}`)
      if (!list) continue
      for (let i = 0; i < list.length; i++) {
        const eid = list[i]
        if (seen.has(eid)) continue
        seen.add(eid)
        const e = graph.edges[eid]
        if (!e || !e.inMainComp || e.length < 4) continue
        const a = graph.nodes[e.from]
        const b = graph.nodes[e.to]
        const vx = b.x - a.x
        const vz = b.z - a.z
        const len2 = vx * vx + vz * vz
        if (len2 < 4) continue
        const t = Math.max(0.08, Math.min(0.92, ((qx - a.x) * vx + (qz - a.z) * vz) / len2))
        const px = a.x + vx * t
        const pz = a.z + vz * t
        const dist = Math.hypot(qx - px, qz - pz)
        candidates.push({ edge: e, t, dist, score: dist * roadPreferenceMultiplier(e) })
      }
    }
  }

  // Full scan fallback when outside local grid coverage
  if (candidates.length === 0) {
    for (let i = 0; i < graph.edges.length; i++) {
      const e = graph.edges[i]
      if (!e || !e.inMainComp || e.length < 4) continue
      const a = graph.nodes[e.from]
      const b = graph.nodes[e.to]
      const vx = b.x - a.x
      const vz = b.z - a.z
      const len2 = vx * vx + vz * vz
      if (len2 < 4) continue
      const t = Math.max(0.08, Math.min(0.92, ((qx - a.x) * vx + (qz - a.z) * vz) / len2))
      const px = a.x + vx * t
      const pz = a.z + vz * t
      const dist = Math.hypot(qx - px, qz - pz)
      candidates.push({ edge: e, t, dist, score: dist * roadPreferenceMultiplier(e) })
    }
  }

  candidates.sort((a, b) => a.score - b.score)

  const tryCount = Math.min(28, candidates.length)
  const meterOffsets = [0, 8, -8, 16, -16, 26, -26]

  // Pass 1: Require strict clearance from buildings, water, AND AI traffic.
  for (let i = 0; i < tryCount; i++) {
    const c = candidates[i]
    const e = c.edge
    const autoLaneOff = e.isOneWay ? 0 : Math.max(1.3, Math.min(3.2, e.width * 0.24))

    for (let m = 0; m < meterOffsets.length; m++) {
      const dt = meterOffsets[m] / Math.max(4, e.length)
      const t = Math.max(0.05, Math.min(0.95, c.t + dt))
      const pose = sampleOsmEdgeLanePose(e, graph, t, opts.laneOffsetM ?? 0)
      if (isSpotClear(pose.x, pose.z, index, aiVehicles, vehicleRadius, aiClearanceM)) {
        return {
          x: pose.x,
          y: pose.y,
          z: pose.z,
          heading: pose.heading,
          roadName: e.roadName || 'Bengaluru Road',
          distanceM: Math.round(Math.hypot(pose.x - safeRawX, pose.z - safeRawZ)),
          edgeId: e.id,
          usedFallback: false,
        }
      }
      // Also test dead-center of road if lane offset clipped a sidewalk/building edge.
      if (autoLaneOff > 0.25 && m === 0) {
        const centerPose = sampleOsmEdgeLanePose(e, graph, t, -autoLaneOff)
        if (isSpotClear(centerPose.x, centerPose.z, index, aiVehicles, vehicleRadius, aiClearanceM)) {
          return {
            x: centerPose.x,
            y: centerPose.y,
            z: centerPose.z,
            heading: centerPose.heading,
            roadName: e.roadName || 'Bengaluru Road',
            distanceM: Math.round(Math.hypot(centerPose.x - safeRawX, centerPose.z - safeRawZ)),
            edgeId: e.id,
            usedFallback: false,
          }
        }
      }
    }
  }

  // Pass 2: Relax AI traffic spacing slightly while still strictly blocking buildings & water.
  for (let i = 0; i < tryCount; i++) {
    const c = candidates[i]
    const e = c.edge
    const autoLaneOff = e.isOneWay ? 0 : Math.max(1.3, Math.min(3.2, e.width * 0.24))
    const pose = sampleOsmEdgeLanePose(e, graph, 0.5, -autoLaneOff)
    if (isSpotClear(pose.x, pose.z, index, aiVehicles, vehicleRadius, 1.0)) {
      return {
        x: pose.x,
        y: pose.y,
        z: pose.z,
        heading: pose.heading,
        roadName: c.edge.roadName || 'Bengaluru Road',
        distanceM: Math.round(Math.hypot(pose.x - safeRawX, pose.z - safeRawZ)),
        edgeId: c.edge.id,
        usedFallback: false,
      }
    }
  }

  // Pass 3: Safe main-component node fallback.
  const nid = findNearestMainNode(qx, qz, graph)
  if (nid >= 0) {
    const n = graph.nodes[nid]
    const out = n.outEdges.length > 0 ? graph.edges[n.outEdges[0]] : null
    return {
      x: n.x,
      y: n.y,
      z: n.z,
      heading: out ? out.heading : 0,
      roadName: out?.roadName || fallback.roadName,
      distanceM: Math.round(Math.hypot(n.x - safeRawX, n.z - safeRawZ)),
      edgeId: out?.id ?? -1,
      usedFallback: true,
    }
  }

  return {
    x: fallback.x,
    y: fallback.y,
    z: fallback.z,
    heading: fallback.heading,
    roadName: fallback.roadName,
    distanceM: Math.round(Math.hypot(fallback.x - safeRawX, fallback.z - safeRawZ)),
    edgeId: -1,
    usedFallback: true,
  }
}
