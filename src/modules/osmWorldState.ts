// ─── Single Authoritative Live State for Real-Scale Bengaluru OSM World ───
// Shared by gps.tsx, drive.tsx, OpenWorldPlayer.tsx, BengaluruOsmWorld.tsx,
// OsmTrafficLayer.tsx, and App.tsx with zero circular dependencies.

import {
  isBlockedByOsmBuilding,
  isInOsmWater,
  sampleOsmRoadSurface,
  type OsmRoadSurfaceSample,
  type OsmSpatialIndex,
  type OsmWorldData,
} from './bengaluruOsm'
import { buildOsmRoadGraph, snapToOsmRoad, type OsmRoadGraph, type OsmSnapResult } from './bengaluruRoadGraph'

export interface ActiveOsmWorld {
  data: OsmWorldData
  index: OsmSpatialIndex
  graph: OsmRoadGraph
  spawn: OsmSnapResult
}

let _active: ActiveOsmWorld | null = null
const _listeners = new Set<(w: ActiveOsmWorld | null) => void>()

export interface OsmTrafficStats {
  status: 'Initializing' | 'Active' | 'Disabled' | 'Error'
  enabled: boolean
  activeCount: number
  visibleCount: number
  corridorCount: number
  movingCount: number
  targetCount: number
  spawnedTotal: number
  failedSpawns: number
  loadedGlbModels: number
  fallbackModels: number
  failedGlbModels: number
  pedCount: number
  pedNearCount: number
  busStopWaiters: number
  parkedCount: number
  frameTicks: number
  playerX: number
  playerZ: number
  lastError: string
  pedError: string
  parkedError: string
}

export const osmWorld = {
  /** Shared live simulation clock for synchronized R/Y/G Bengaluru signals & AI traffic. */
  elapsedSec: 0,
  /** Live player XZ coordinates (1 unit = 1 real meter). */
  playerX: 0,
  playerZ: 0,
  /** Live player Y elevation (surface or bridge deck). */
  playerY: 0.06,
  /** Live traffic AI toggle (desktop/mobile settings). */
  aiTrafficEnabled: true,
  /** Live traffic density multiplier (0.3..1.5). */
  trafficDensity: 1.0,
  /** Live pedestrian density multiplier (0.3..1.5). */
  npcDensity: 1.0,
  /** Latest street name under player for HUD display. */
  currentRoadName: 'Mahatma Gandhi Road',
  /** Live AI vehicle positions for player-vs-AI soft separation & horn reactions. */
  aiVehicles: [] as Array<{ x: number; y: number; z: number; h: number; radius: number; speed: number }>,
  /** Live AI traffic diagnostics (updated cleanly without React re-renders). */
  trafficStats: {
    status: 'Initializing',
    enabled: true,
    activeCount: 0,
    visibleCount: 0,
    corridorCount: 0,
    movingCount: 0,
    targetCount: 0,
    spawnedTotal: 0,
    failedSpawns: 0,
    loadedGlbModels: 0,
    fallbackModels: 0,
    failedGlbModels: 0,
    pedCount: 0,
    pedNearCount: 0,
    busStopWaiters: 0,
    parkedCount: 0,
    frameTicks: 0,
    playerX: 0,
    playerZ: 0,
    lastError: '',
    pedError: '',
    parkedError: '',
  } as OsmTrafficStats,
  /** Live active pickup / dropoff beacons for rendering in-world markers. */
  activePickup: null as [number, number] | null,
  activeDropoff: null as [number, number] | null,

  setActive(data: OsmWorldData, index: OsmSpatialIndex): ActiveOsmWorld {
    const graph = buildOsmRoadGraph(data.roads)
    // Spawn player right on MG Road near [0, 0] ([77.605, 12.975])
    const spawn = snapToOsmRoad(0, 0, graph, true)
    _active = { data, index, graph, spawn }
    osmWorld.playerX = spawn.x
    osmWorld.playerZ = spawn.z
    osmWorld.playerY = spawn.y
    osmWorld.currentRoadName = spawn.roadName || 'Mahatma Gandhi Road'
    for (const cb of _listeners) cb(_active)
    return _active
  },

  clear() {
    _active = null
    osmWorld.aiVehicles.length = 0
    for (const cb of _listeners) cb(null)
  },

  get(): ActiveOsmWorld | null {
    return _active
  },

  isReady(): boolean {
    return _active !== null
  },

  subscribe(cb: (w: ActiveOsmWorld | null) => void): () => void {
    _listeners.add(cb)
    return () => {
      _listeners.delete(cb)
    }
  },

  isBlocked(x: number, z: number, radius = 1.15): boolean {
    if (!_active) return false
    return isBlockedByOsmBuilding(_active.index, x, z, radius)
  },

  sampleSurface(x: number, z: number): OsmRoadSurfaceSample {
    if (!_active) {
      return {
        onRoad: true,
        elevationY: 0.06,
        isBridge: false,
        roadClass: 'primary',
        roadName: 'Mahatma Gandhi Road',
        speedLimitKmh: 50,
        roadWidth: 11.5,
        distFromCenter: 0,
      }
    }
    return sampleOsmRoadSurface(_active.index, x, z)
  },

  sampleWater(x: number, z: number): { inWater: boolean; bodyName: string; isOnBridge: boolean } {
    if (!_active) return { inWater: false, bodyName: '', isOnBridge: false }
    const surf = sampleOsmRoadSurface(_active.index, x, z)
    if (surf.isBridge && surf.onRoad) {
      return { inWater: false, bodyName: '', isOnBridge: true }
    }
    const w = isInOsmWater(_active.index, x, z)
    return { inWater: w.inWater, bodyName: w.bodyName, isOnBridge: false }
  },
}
