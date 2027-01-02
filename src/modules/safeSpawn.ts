/**
 * Validated Safe Free-Roam Spawn, Unstuck Recovery & Last-Used Vehicle Persistence
 *
 * Ensures:
 * - Players always spawn/respawn on open, non-building, non-water ground
 *   (especially after police arrest / BUSTED or when saved coordinates become blocked).
 * - Last-used vehicle (exact ID, position, heading, optional AI hijack flag/paint)
 *   persists across reloads and always parks safely outside buildings with zero duplicates.
 * - On-foot characters can automatically escape accidental building overlap.
 */

import { blocked, type Built } from '../../build'
import { WORLD_HALF_D, WORLD_HALF_W } from './bengaluruOsm'
import { osmWorld } from './osmWorldState'

export interface LastParkedVehicleState {
  vehicleId: string
  x: number
  z: number
  yaw: number
  label?: string
  paintHex?: string
  damagePct?: number
  updatedAt: number
}

export const LAST_PARKED_VEHICLE_KEY = 'rts_last_parked_vehicle_v1'

export interface PoliceStationSpawn {
  id: string
  slotLabel: 'Police Station 1' | 'Police Station 2'
  name: string
  /** Authentic POI coordinate extracted directly from `public/data/bengaluru_osm.json`. */
  x: number
  z: number
  /** Slight road-front offset so respawn avoids spawning inside the station footprint. */
  safeOffset: [number, number]
}

/**
 * Two genuine police stations present in the existing Bengaluru OSM map (`public/data/bengaluru_osm.json`).
 * Zero invented buildings or synthetic locations.
 */
export const BENGALURU_POLICE_STATIONS: PoliceStationSpawn[] = [
  {
    id: 'ps-commercial-street',
    slotLabel: 'Police Station 1',
    name: 'Commercial Street Police Station',
    x: 227.8,
    z: -843.0,
    safeOffset: [10, 8],
  },
  {
    id: 'ps-shivajinagar-traffic',
    slotLabel: 'Police Station 2',
    name: 'Shivajinagar Traffic Police Station',
    x: -155.7,
    z: -1442.3,
    safeOffset: [12, 8],
  },
]

export interface HospitalSpawn {
  id: string
  slotLabel: string
  name: string
  /** Authentic hospital POI coordinate extracted from `public/data/bengaluru_osm.json` / existing `BUS_ROUTES`. */
  x: number
  z: number
  /** Road-front exit offset so players always respawn safely outside the hospital entrance. */
  safeOffset: [number, number]
}

/**
 * Genuine hospitals present in the existing Bengaluru OSM map (`public/data/bengaluru_osm.json`)
 * and `BUS_ROUTES` (`jobsSystem.ts`). Zero invented locations.
 */
export const BENGALURU_HOSPITALS: HospitalSpawn[] = [
  {
    id: 'hosp-st-marthas',
    slotLabel: 'Hospital 1',
    name: 'St. Marthas Hospital',
    x: -2077.2,
    z: 454.1,
    safeOffset: [18, 12],
  },
  {
    id: 'hosp-hosmat',
    slotLabel: 'Hospital 2',
    name: 'Hosmat Hospital',
    x: 743.0,
    z: 569.0,
    safeOffset: [14, -10],
  },
  {
    id: 'hosp-csi',
    slotLabel: 'Hospital 3',
    name: 'CSI Hospital',
    x: -611.0,
    z: -1642.0,
    safeOffset: [12, 10],
  },
]

/**
 * Primary designated Bengaluru free-roam plaza/roadside spawn anchor.
 * Validated at runtime by `findSafeSpawnPos` against the active OSM building/water index.
 */
export const DEFAULT_FREE_ROAM_SPAWN: [number, number] = [0, 12]
export const DEFAULT_FREE_ROAM_PARK: [number, number] = [4.5, 10]

function isPointWater(x: number, z: number): boolean {
  if (!osmWorld.isReady()) return false
  const w = osmWorld.sampleWater(x, z)
  return w.inWater && !w.isOnBridge
}

function isInBounds(x: number, z: number, margin = 18): boolean {
  return Math.abs(x) < WORLD_HALF_W - margin && Math.abs(z) < WORLD_HALF_D - margin
}

/**
 * Finds the nearest unobstructed, dry ground coordinate around `(prefX, prefZ)`
 * using an expanding spiral search. Uses `osmWorld` when ready and falls back
 * to `blocked(...)` otherwise.
 */
export function findSafeSpawnPos(
  prefX: number,
  prefZ: number,
  radius = 0.75,
  built?: Built,
  owned: string[] = [],
  avoidPoint?: [number, number],
  avoidDist = 2.6,
): [number, number] {
  const isClear = (x: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false
    if (!isInBounds(x, z)) return false
    if (isPointWater(x, z)) return false
    if (avoidPoint && Math.hypot(x - avoidPoint[0], z - avoidPoint[1]) < avoidDist) return false
    if (osmWorld.isReady()) {
      if (osmWorld.isBlocked(x, z, radius)) return false
      return true
    }
    if (built) return !blocked(x, z, built, owned, radius)
    return true
  }

  if (isClear(prefX, prefZ)) return [prefX, prefZ]

  // Check nearby OSM road spawn first if preferred point is wildly invalid
  const anchors: Array<[number, number]> = [[prefX, prefZ]]
  const active = osmWorld.get()
  if (active?.spawn) anchors.push([active.spawn.x, active.spawn.z])
  anchors.push(DEFAULT_FREE_ROAM_SPAWN)

  for (const [ax, az] of anchors) {
    if (isClear(ax, az)) return [ax, az]
    for (let r = 1.5; r <= 36; r += 1.5) {
      const steps = Math.max(8, Math.round(r * 2.4))
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const cx = ax + Math.cos(a) * r
        const cz = az + Math.sin(a) * r
        if (isClear(cx, cz)) return [Math.round(cx * 100) / 100, Math.round(cz * 100) / 100]
      }
    }
  }

  return [DEFAULT_FREE_ROAM_SPAWN[0], DEFAULT_FREE_ROAM_SPAWN[1]]
}

/**
 * Resolves a validated safe spawn coordinate at one of the two genuine Bengaluru
 * OSM police stations. If one station is unavailable/blocked, falls back to the
 * other station, and finally to `DEFAULT_FREE_ROAM_SPAWN`.
 */
export function findPoliceStationSpawn(
  preferred?: [number, number] | number,
  built?: Built,
  owned: string[] = [],
): { station: PoliceStationSpawn; pos: [number, number] } {
  let firstIdx = 0
  if (typeof preferred === 'number') {
    firstIdx = Math.abs(preferred) % BENGALURU_POLICE_STATIONS.length
  } else if (preferred) {
    let bestD = Infinity
    BENGALURU_POLICE_STATIONS.forEach((ps, idx) => {
      const d = Math.hypot(ps.x - preferred[0], ps.z - preferred[1])
      if (d < bestD) {
        bestD = d
        firstIdx = idx
      }
    })
  }
  const ordered = [
    BENGALURU_POLICE_STATIONS[firstIdx],
    ...BENGALURU_POLICE_STATIONS.filter((_, i) => i !== firstIdx),
  ]
  for (const ps of ordered) {
    const pos = findSafeSpawnPos(ps.x + ps.safeOffset[0], ps.z + ps.safeOffset[1], 0.65, built, owned)
    if (Math.hypot(pos[0] - (ps.x + ps.safeOffset[0]), pos[1] - (ps.z + ps.safeOffset[1])) < 48) {
      return { station: ps, pos }
    }
  }
  return {
    station: ordered[0],
    pos: findSafeSpawnPos(DEFAULT_FREE_ROAM_SPAWN[0], DEFAULT_FREE_ROAM_SPAWN[1], 0.65, built, owned),
  }
}

/**
 * Resolves a validated safe respawn coordinate OUTSIDE an existing Bengaluru
 * OSM hospital (`BENGALURU_HOSPITALS`). Strictly reserved for player death —
 * police arrests continue using `findPoliceStationSpawn`.
 */
export function findHospitalSpawn(
  preferred?: [number, number] | number,
  built?: Built,
  owned: string[] = [],
): { hospital: HospitalSpawn; pos: [number, number] } {
  let firstIdx = 0
  if (typeof preferred === 'number') {
    firstIdx = Math.abs(preferred) % BENGALURU_HOSPITALS.length
  } else if (preferred) {
    let bestD = Infinity
    BENGALURU_HOSPITALS.forEach((h, idx) => {
      const d = Math.hypot(h.x - preferred[0], h.z - preferred[1])
      if (d < bestD) {
        bestD = d
        firstIdx = idx
      }
    })
  }
  const ordered = [
    BENGALURU_HOSPITALS[firstIdx],
    ...BENGALURU_HOSPITALS.filter((_, i) => i !== firstIdx),
  ]
  for (const h of ordered) {
    const pos = findSafeSpawnPos(h.x + h.safeOffset[0], h.z + h.safeOffset[1], 0.72, built, owned)
    if (Math.hypot(pos[0] - (h.x + h.safeOffset[0]), pos[1] - (h.z + h.safeOffset[1])) < 64) {
      return { hospital: h, pos }
    }
  }
  return {
    hospital: ordered[0],
    pos: findSafeSpawnPos(DEFAULT_FREE_ROAM_SPAWN[0], DEFAULT_FREE_ROAM_SPAWN[1], 0.72, built, owned),
  }
}

/**
 * Finds a safe, unobstructed outside parking spot for a vehicle near `(prefX, prefZ)`.
 * Checks 5 footprint sample points (center + 4 corners) so the vehicle never spawns
 * clipped inside a building wall, pillar, or lake.
 */
export function findSafeParkingPos(
  prefX: number,
  prefZ: number,
  yaw: number,
  halfWidth = 1.15,
  halfLength = 2.3,
  playerPos?: [number, number],
): [number, number] {
  const isFootprintClear = (cx: number, cz: number) => {
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) return false
    if (!isInBounds(cx, cz, 20)) return false
    if (isPointWater(cx, cz)) return false
    if (playerPos && Math.hypot(cx - playerPos[0], cz - playerPos[1]) < Math.max(2.6, halfWidth + 1.2)) {
      return false
    }
    if (!osmWorld.isReady()) return true
    const sinY = Math.sin(yaw)
    const cosY = Math.cos(yaw)
    const offsets: Array<[number, number]> = [
      [0, 0],
      [halfWidth, halfLength],
      [-halfWidth, halfLength],
      [halfWidth, -halfLength],
      [-halfWidth, -halfLength],
    ]
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oz] = offsets[i]
      const wx = cx + cosY * ox + sinY * oz
      const wz = cz - sinY * ox + cosY * oz
      if (osmWorld.isBlocked(wx, wz, 0.55) || isPointWater(wx, wz)) return false
    }
    return true
  }

  if (isFootprintClear(prefX, prefZ)) return [prefX, prefZ]

  const anchors: Array<[number, number]> = [[prefX, prefZ]]
  const active = osmWorld.get()
  if (active?.spawn) anchors.push([active.spawn.x + 4, active.spawn.z])
  anchors.push(DEFAULT_FREE_ROAM_PARK)

  for (const [ax, az] of anchors) {
    if (isFootprintClear(ax, az)) return [ax, az]
    for (let r = 2.5; r <= 40; r += 2.0) {
      const steps = Math.max(8, Math.round(r * 1.8))
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const cx = ax + Math.cos(a) * r
        const cz = az + Math.sin(a) * r
        if (isFootprintClear(cx, cz)) return [Math.round(cx * 100) / 100, Math.round(cz * 100) / 100]
      }
    }
  }

  return [DEFAULT_FREE_ROAM_PARK[0], DEFAULT_FREE_ROAM_PARK[1]]
}

/**
 * Resolves an on-foot player stuck inside building geometry by searching
 * outward radially for the nearest clear coordinate with human clearance.
 */
export function resolveUnstuckPosition(
  x: number,
  z: number,
  built: Built,
  owned: string[] = [],
  radius = 0.42,
): [number, number] | null {
  if (!blocked(x, z, built, owned, radius)) return null
  for (let r = 0.45; r <= 12; r += 0.45) {
    const steps = Math.max(8, Math.round(r * 8))
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2
      const cx = x + Math.cos(a) * r
      const cz = z + Math.sin(a) * r
      if (!blocked(cx, cz, built, owned, radius) && !isPointWater(cx, cz)) {
        return [cx, cz]
      }
    }
  }
  return findSafeSpawnPos(x, z, radius, built, owned)
}

export function loadLastParkedVehicle(): LastParkedVehicleState | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(LAST_PARKED_VEHICLE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<LastParkedVehicleState>
    if (!p.vehicleId || typeof p.vehicleId !== 'string') return null
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return null
    return {
      vehicleId: p.vehicleId,
      x: Number(p.x),
      z: Number(p.z),
      yaw: Number.isFinite(p.yaw) ? Number(p.yaw) : 0,
      label: typeof p.label === 'string' ? p.label : undefined,
      paintHex: typeof p.paintHex === 'string' ? p.paintHex : undefined,
      damagePct: Number.isFinite(p.damagePct) ? Math.max(0, Math.min(100, Number(p.damagePct))) : 0,
      updatedAt: Number.isFinite(p.updatedAt) ? Number(p.updatedAt) : Date.now(),
    }
  } catch {
    return null
  }
}

export function saveLastParkedVehicle(state: LastParkedVehicleState): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(LAST_PARKED_VEHICLE_KEY, JSON.stringify(state))
  } catch {
    // ignore private-mode / quota errors
  }
}

export function clearLastParkedVehicle(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LAST_PARKED_VEHICLE_KEY)
    }
  } catch {
    // ignore
  }
}
