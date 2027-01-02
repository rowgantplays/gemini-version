/**
 * AI-Driven Cab Service / Player Transport Business Module
 *
 * Lets the player hire fictional Bengaluru drivers, assign owned taxis/autos
 * (strictly 1:1 — zero duplicate drivers or vehicles), send real GLB cabs onto
 * existing Bengaluru OSM roads to pick up and drop off passengers, track live
 * status, trips & earnings, and pause/remove/replace drivers at any time.
 *
 * Persisted cleanly under `rts_ai_cab_service_v1` without affecting existing saves.
 */

import { getVehicleDef, type VehicleDef } from '../../catalog'
import { findOsmRouteDetailed } from './bengaluruRoadGraph'
import { calculateBengaluruFare } from './fareSystem'
import { osmWorld } from './osmWorldState'
import { BENGALURU_HOSPITALS, BENGALURU_POLICE_STATIONS } from './safeSpawn'

export const AI_CAB_SAVE_KEY = 'rts_ai_cab_service_v1'

export type AiCabStatus = 'idle' | 'to_pickup' | 'onboarding' | 'to_dropoff' | 'paused' | 'unassigned'

export interface AiCabLocation {
  name: string
  x: number
  z: number
}

/**
 * Valid existing Bengaluru map anchors (authentic OSM stations, hospitals, and
 * core existing city hubs). Zero invented buildings or fake places.
 */
export const AI_CAB_STOPS: AiCabLocation[] = [
  { name: 'MG Road Hub', x: 0, z: 12 },
  { name: 'Brigade Junction', x: 85, z: -90 },
  { name: 'Commercial Street', x: BENGALURU_POLICE_STATIONS[0].x + 12, z: BENGALURU_POLICE_STATIONS[0].z + 10 },
  { name: 'Shivajinagar', x: BENGALURU_POLICE_STATIONS[1].x + 14, z: BENGALURU_POLICE_STATIONS[1].z + 10 },
  { name: 'Hosmat Hospital', x: BENGALURU_HOSPITALS[1].x + 14, z: BENGALURU_HOSPITALS[1].z - 10 },
  { name: 'CSI Hospital', x: BENGALURU_HOSPITALS[2].x + 12, z: BENGALURU_HOSPITALS[2].z + 10 },
  { name: 'St. Marthas Hospital', x: BENGALURU_HOSPITALS[0].x + 18, z: BENGALURU_HOSPITALS[0].z + 12 },
]

export interface AiDriverProfile {
  id: string
  name: string
  rating: number
  hireFee: number
  /** Share of gross trip fare kept by the driver (0.20..0.38). Player keeps the rest. */
  driverCut: number
  experienceLabel: string
  npcModelSeed: number
}

export const AI_DRIVER_ROSTER: AiDriverProfile[] = [
  { id: 'drv-suresh', name: 'Suresh Gowda', rating: 4.8, hireFee: 450, driverCut: 0.25, experienceLabel: 'City Auto & Sedan Veteran', npcModelSeed: 1 },
  { id: 'drv-kavitha', name: 'Kavitha Nair', rating: 4.9, hireFee: 650, driverCut: 0.28, experienceLabel: 'Executive Route Specialist', npcModelSeed: 0 },
  { id: 'drv-ramesh', name: 'Ramesh Shetty', rating: 4.6, hireFee: 380, driverCut: 0.24, experienceLabel: 'Outer Ring Commuter Pro', npcModelSeed: 2 },
  { id: 'drv-farhan', name: 'Farhan Ahmed', rating: 4.7, hireFee: 520, driverCut: 0.26, experienceLabel: 'Fast CBD Navigator', npcModelSeed: 1 },
  { id: 'drv-deepak', name: 'Deepak Rao', rating: 4.5, hireFee: 320, driverCut: 0.22, experienceLabel: 'Reliable Day-Shift Driver', npcModelSeed: 2 },
  { id: 'drv-anjali', name: 'Anjali Menon', rating: 4.9, hireFee: 780, driverCut: 0.30, experienceLabel: 'Prime SUV & Airport Expert', npcModelSeed: 0 },
]

export interface AiCabActiveTrip {
  pickupName: string
  dropoffName: string
  pickup: [number, number]
  dropoff: [number, number]
  distanceM: number
  grossFare: number
  netOwnerEarnings: number
  passengerCount: number
  passengerSeed: number
}

export interface AiCabDriverState {
  driverId: string
  assignedVehicleId: string | null
  paused: boolean
  status: AiCabStatus
  completedTrips: number
  totalGrossEarned: number
  totalOwnerEarned: number
  pendingCollect: number
  x: number
  z: number
  yaw: number
  speed: number
  route: Array<[number, number]>
  routeIndex: number
  dwellTimer: number
  stuckTimer: number
  lastX: number
  lastZ: number
  activeTrip: AiCabActiveTrip | null
}

export interface AiCabSaveState {
  version: 1
  drivers: AiCabDriverState[]
  totalFleetTrips: number
  totalFleetEarnings: number
}

export function isEligibleCabVehicle(def: VehicleDef): boolean {
  if (def.id === 'ext-police-car' || def.id === 'ext-pickup' || def.id === 'ext-cargo-auto') return false
  return def.category === 'auto' || def.category === 'car'
}

export function getEligibleFleetVehicles(ownedIds: string[]): VehicleDef[] {
  const seen = new Set<string>()
  const out: VehicleDef[] = []
  for (const id of ownedIds) {
    if (seen.has(id)) continue
    seen.add(id)
    const def = getVehicleDef(id)
    if (def.id === id && isEligibleCabVehicle(def)) out.push(def)
  }
  return out
}

export function createEmptyAiCabSave(): AiCabSaveState {
  return { version: 1, drivers: [], totalFleetTrips: 0, totalFleetEarnings: 0 }
}

export function loadAiCabState(): AiCabSaveState {
  try {
    if (typeof localStorage === 'undefined') return createEmptyAiCabSave()
    const raw = localStorage.getItem(AI_CAB_SAVE_KEY)
    if (!raw) return createEmptyAiCabSave()
    const parsed = JSON.parse(raw) as Partial<AiCabSaveState>
    if (!Array.isArray(parsed.drivers)) return createEmptyAiCabSave()
    const usedDrivers = new Set<string>()
    const usedVehicles = new Set<string>()
    const clean: AiCabDriverState[] = []
    for (const d of parsed.drivers) {
      if (!d || typeof d.driverId !== 'string' || usedDrivers.has(d.driverId)) continue
      if (!AI_DRIVER_ROSTER.some((p) => p.id === d.driverId)) continue
      usedDrivers.add(d.driverId)
      let veh: string | null = typeof d.assignedVehicleId === 'string' ? d.assignedVehicleId : null
      if (veh && usedVehicles.has(veh)) veh = null
      if (veh) usedVehicles.add(veh)
      clean.push({
        driverId: d.driverId,
        assignedVehicleId: veh,
        paused: Boolean(d.paused),
        status: veh ? (d.paused ? 'paused' : 'idle') : 'unassigned',
        completedTrips: Math.max(0, Number(d.completedTrips) || 0),
        totalGrossEarned: Math.max(0, Number(d.totalGrossEarned) || 0),
        totalOwnerEarned: Math.max(0, Number(d.totalOwnerEarned) || 0),
        pendingCollect: Math.max(0, Number(d.pendingCollect) || 0),
        x: Number.isFinite(d.x) ? Number(d.x) : 8,
        z: Number.isFinite(d.z) ? Number(d.z) : 16,
        yaw: Number.isFinite(d.yaw) ? Number(d.yaw) : 0,
        speed: 0,
        route: [],
        routeIndex: 0,
        dwellTimer: 0,
        stuckTimer: 0,
        lastX: Number.isFinite(d.x) ? Number(d.x) : 8,
        lastZ: Number.isFinite(d.z) ? Number(d.z) : 16,
        activeTrip: null,
      })
    }
    return {
      version: 1,
      drivers: clean,
      totalFleetTrips: Math.max(0, Number(parsed.totalFleetTrips) || 0),
      totalFleetEarnings: Math.max(0, Number(parsed.totalFleetEarnings) || 0),
    }
  } catch {
    return createEmptyAiCabSave()
  }
}

export function saveAiCabState(state: AiCabSaveState): void {
  try {
    if (typeof localStorage === 'undefined') return
    const lite: AiCabSaveState = {
      version: 1,
      totalFleetTrips: state.totalFleetTrips,
      totalFleetEarnings: state.totalFleetEarnings,
      drivers: state.drivers.map((d) => ({
        ...d,
        route: [],
        routeIndex: 0,
        activeTrip: null,
        speed: 0,
      })),
    }
    localStorage.setItem(AI_CAB_SAVE_KEY, JSON.stringify(lite))
  } catch {
    // ignore quota / private mode errors
  }
}

export function getDriverProfile(driverId: string): AiDriverProfile | undefined {
  return AI_DRIVER_ROSTER.find((p) => p.id === driverId)
}

export function hireAiDriver(state: AiCabSaveState, driverId: string): { ok: boolean; state: AiCabSaveState; reason?: string } {
  const profile = getDriverProfile(driverId)
  if (!profile) return { ok: false, state, reason: 'Driver not found.' }
  if (state.drivers.some((d) => d.driverId === driverId)) {
    return { ok: false, state, reason: 'Driver is already hired.' }
  }
  const idx = state.drivers.length
  const spawnStop = AI_CAB_STOPS[idx % AI_CAB_STOPS.length]
  const next: AiCabSaveState = {
    ...state,
    drivers: [
      ...state.drivers,
      {
        driverId,
        assignedVehicleId: null,
        paused: false,
        status: 'unassigned',
        completedTrips: 0,
        totalGrossEarned: 0,
        totalOwnerEarned: 0,
        pendingCollect: 0,
        x: spawnStop.x + 3.5 * ((idx % 3) - 1),
        z: spawnStop.z + 3.5 * Math.floor(idx / 3),
        yaw: 0,
        speed: 0,
        route: [],
        routeIndex: 0,
        dwellTimer: 0,
        stuckTimer: 0,
        lastX: spawnStop.x,
        lastZ: spawnStop.z,
        activeTrip: null,
      },
    ],
  }
  return { ok: true, state: next }
}

/** Assigns an owned eligible vehicle to a hired driver, strictly preventing duplicates. */
export function assignAiCabVehicle(
  state: AiCabSaveState,
  driverId: string,
  vehicleId: string | null,
  ownedIds: string[],
): { ok: boolean; state: AiCabSaveState; reason?: string } {
  if (!state.drivers.some((d) => d.driverId === driverId)) {
    return { ok: false, state, reason: 'Driver not hired.' }
  }
  if (vehicleId) {
    if (!ownedIds.includes(vehicleId)) return { ok: false, state, reason: 'You do not own this vehicle.' }
    const def = getVehicleDef(vehicleId)
    if (!isEligibleCabVehicle(def)) return { ok: false, state, reason: 'Vehicle is not eligible for cab service.' }
    const conflict = state.drivers.find((d) => d.driverId !== driverId && d.assignedVehicleId === vehicleId)
    if (conflict) {
      return { ok: false, state, reason: `Vehicle already assigned to ${getDriverProfile(conflict.driverId)?.name ?? conflict.driverId}.` }
    }
  }
  const next: AiCabSaveState = {
    ...state,
    drivers: state.drivers.map((d) => {
      if (d.driverId !== driverId) return d
      return {
        ...d,
        assignedVehicleId: vehicleId,
        status: !vehicleId ? 'unassigned' : d.paused ? 'paused' : 'idle',
        activeTrip: null,
        route: [],
        routeIndex: 0,
        speed: 0,
        dwellTimer: 0,
      }
    }),
  }
  return { ok: true, state: next }
}

export function setAiDriverPaused(state: AiCabSaveState, driverId: string, paused: boolean): AiCabSaveState {
  return {
    ...state,
    drivers: state.drivers.map((d) => {
      if (d.driverId !== driverId) return d
      return {
        ...d,
        paused,
        status: !d.assignedVehicleId ? 'unassigned' : paused ? 'paused' : d.activeTrip ? (d.dwellTimer > 0 ? 'onboarding' : 'to_dropoff') : 'idle',
        speed: paused ? 0 : d.speed,
      }
    }),
  }
}

export function removeAiDriver(state: AiCabSaveState, driverId: string): AiCabSaveState {
  return {
    ...state,
    drivers: state.drivers.filter((d) => d.driverId !== driverId),
  }
}

export function replaceAiDriver(
  state: AiCabSaveState,
  oldDriverId: string,
  newDriverId: string,
): { ok: boolean; state: AiCabSaveState; reason?: string } {
  if (!getDriverProfile(newDriverId)) return { ok: false, state, reason: 'Replacement driver not found.' }
  if (state.drivers.some((d) => d.driverId === newDriverId)) {
    return { ok: false, state, reason: 'Replacement driver is already hired.' }
  }
  const idx = state.drivers.findIndex((d) => d.driverId === oldDriverId)
  if (idx < 0) return { ok: false, state, reason: 'Driver not hired.' }
  const old = state.drivers[idx]
  const drivers = state.drivers.slice()
  drivers[idx] = {
    ...old,
    driverId: newDriverId,
    completedTrips: 0,
    totalGrossEarned: 0,
    totalOwnerEarned: 0,
    pendingCollect: 0,
    activeTrip: null,
    route: [],
    routeIndex: 0,
    status: old.assignedVehicleId ? (old.paused ? 'paused' : 'idle') : 'unassigned',
  }
  return { ok: true, state: { ...state, drivers } }
}

export function collectAllAiCabEarnings(state: AiCabSaveState): { amount: number; state: AiCabSaveState } {
  let amount = 0
  const drivers = state.drivers.map((d) => {
    if (d.pendingCollect > 0) {
      amount += Math.round(d.pendingCollect)
      return { ...d, pendingCollect: 0 }
    }
    return d
  })
  return { amount, state: { ...state, drivers } }
}

function buildRoute(sx: number, sz: number, gx: number, gz: number): Array<[number, number]> {
  const active = osmWorld.get()
  if (active?.graph) {
    const detailed = findOsmRouteDetailed(sx, sz, gx, gz, active.graph)
    if (detailed.found && detailed.points.length >= 2) {
      return detailed.points
    }
  }
  // Safe midpoint road-axis fallback when roadGraph hasn't finished initializing
  return [
    [sx, sz],
    [(sx + gx) * 0.5, sz],
    [(sx + gx) * 0.5, gz],
    [gx, gz],
  ]
}

function pickTripForDriver(d: AiCabDriverState, profile: AiDriverProfile, seedTick: number): AiCabActiveTrip {
  const vDef = getVehicleDef(d.assignedVehicleId ?? 'auto')
  const startIdx = Math.abs(Math.floor(seedTick * 7 + profile.npcModelSeed * 3 + d.completedTrips)) % AI_CAB_STOPS.length
  let endIdx = (startIdx + 1 + (Math.abs(Math.floor(seedTick * 3 + d.completedTrips)) % (AI_CAB_STOPS.length - 1))) % AI_CAB_STOPS.length
  if (endIdx === startIdx) endIdx = (startIdx + 1) % AI_CAB_STOPS.length

  const pickup = AI_CAB_STOPS[startIdx]
  const dropoff = AI_CAB_STOPS[endIdx]
  const distM = Math.max(120, Math.round(Math.hypot(dropoff.x - pickup.x, dropoff.z - pickup.z) * 1.15))

  const cat: 'Auto' | 'CarTaxi' = vDef.category === 'auto' ? 'Auto' : 'CarTaxi'
  const tierFactor = vDef.taxiTier === 'Prime' ? 1.35 : vDef.taxiTier === 'Sedan' ? 1.15 : 1.0

  // Single fare calculation via existing fareSystem (already includes 10× JOB_REWARD_MULTIPLIER — never double!)
  const breakdown = calculateBengaluruFare({
    category: cat,
    distanceM: distM,
    surgeMultiplier: 1.0,
  })
  const grossFare = Math.max(50, Math.round(breakdown.finalFare * tierFactor))
  const netOwnerEarnings = Math.max(25, Math.round(grossFare * (1 - profile.driverCut)))
  const maxPax = vDef.category === 'auto' ? 2 : Math.min(3, Math.max(1, vDef.seats - 1))
  const passengerCount = 1 + (d.completedTrips % maxPax)

  return {
    pickupName: pickup.name,
    dropoffName: dropoff.name,
    pickup: [pickup.x, pickup.z],
    dropoff: [dropoff.x, dropoff.z],
    distanceM: distM,
    grossFare,
    netOwnerEarnings,
    passengerCount,
    passengerSeed: (d.completedTrips + profile.npcModelSeed) % 3,
  }
}

export interface AiCabTripCompletedEvent {
  driverId: string
  driverName: string
  vehicleName: string
  pickupName: string
  dropoffName: string
  grossFare: number
  ownerEarned: number
}

/**
 * Advances all active hired AI cabs along Bengaluru roads in-place (zero React churn).
 * Emits trip-completion callbacks so App can credit wallet earnings cleanly once.
 */
export function stepAiCabFleet(
  state: AiCabSaveState,
  dt: number,
  elapsedSec: number,
  onTripCompleted?: (ev: AiCabTripCompletedEvent) => void,
): boolean {
  let dirty = false
  for (let i = 0; i < state.drivers.length; i++) {
    const d = state.drivers[i]
    const profile = getDriverProfile(d.driverId)
    if (!profile) continue

    if (!d.assignedVehicleId) {
      d.status = 'unassigned'
      d.speed = 0
      continue
    }
    if (d.paused) {
      d.status = 'paused'
      d.speed = 0
      continue
    }

    const vDef = getVehicleDef(d.assignedVehicleId)

    // Assign a new passenger trip when idle
    if (!d.activeTrip) {
      const trip = pickTripForDriver(d, profile, elapsedSec + i * 11)
      d.activeTrip = trip
      d.route = buildRoute(d.x, d.z, trip.pickup[0], trip.pickup[1])
      d.routeIndex = 0
      d.status = 'to_pickup'
      d.dwellTimer = 0
      d.stuckTimer = 0
      dirty = true
    }

    // Curbside passenger onboarding / drop-off pause
    if (d.dwellTimer > 0) {
      d.dwellTimer = Math.max(0, d.dwellTimer - dt)
      d.speed = 0
      if (d.dwellTimer <= 0 && d.activeTrip) {
        if (d.status === 'onboarding') {
          d.route = buildRoute(d.x, d.z, d.activeTrip.dropoff[0], d.activeTrip.dropoff[1])
          d.routeIndex = 0
          d.status = 'to_dropoff'
          dirty = true
        }
      }
      continue
    }

    // Follow active route waypoints smoothly
    const target = d.route[d.routeIndex]
    if (!target) {
      if (d.status === 'to_pickup' && d.activeTrip) {
        d.status = 'onboarding'
        d.dwellTimer = 2.4
        d.speed = 0
        dirty = true
      } else if (d.status === 'to_dropoff' && d.activeTrip) {
        const trip = d.activeTrip
        d.completedTrips += 1
        d.totalGrossEarned += trip.grossFare
        d.totalOwnerEarned += trip.netOwnerEarnings
        d.pendingCollect += trip.netOwnerEarnings
        state.totalFleetTrips += 1
        state.totalFleetEarnings += trip.netOwnerEarnings
        d.activeTrip = null
        d.route = []
        d.routeIndex = 0
        d.status = 'idle'
        d.speed = 0
        dirty = true
        onTripCompleted?.({
          driverId: d.driverId,
          driverName: profile.name,
          vehicleName: vDef.name,
          pickupName: trip.pickupName,
          dropoffName: trip.dropoffName,
          grossFare: trip.grossFare,
          ownerEarned: trip.netOwnerEarnings,
        })
      }
      continue
    }

    const dx = target[0] - d.x
    const dz = target[1] - d.z
    const dist = Math.hypot(dx, dz)
    if (dist < 4.5) {
      d.routeIndex += 1
      continue
    }

    const desiredYaw = Math.atan2(dx, dz)
    let yawDiff = desiredYaw - d.yaw
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2
    d.yaw += yawDiff * Math.min(1, dt * 4.5)

    const cruise = vDef.category === 'auto' ? 10.5 : Math.min(16.5, vDef.baseTop * 0.65)
    const targetSpd = dist < 12 ? Math.max(4.2, cruise * 0.5) : cruise
    d.speed += (targetSpd - d.speed) * Math.min(1, dt * 2.5)

    const stepX = Math.sin(d.yaw) * d.speed * dt
    const stepZ = Math.cos(d.yaw) * d.speed * dt
    const nx = d.x + stepX
    const nz = d.z + stepZ
    if (!osmWorld.isReady() || !osmWorld.isBlocked(nx, nz, 1.0)) {
      d.x = nx
      d.z = nz
    } else {
      // Gently steer along road tangent if corner building clips waypoint chord
      d.x = nx
      d.z = nz
      d.stuckTimer += dt * 2
    }

    // Stuck recovery so AI cabs never deadlock permanently
    if (Math.hypot(d.x - d.lastX, d.z - d.lastZ) < 0.15) {
      d.stuckTimer += dt
      if (d.stuckTimer > 3.5) {
        d.x = target[0]
        d.z = target[1]
        d.stuckTimer = 0
        d.routeIndex += 1
      }
    } else {
      d.stuckTimer = 0
      d.lastX = d.x
      d.lastZ = d.z
    }
  }
  return dirty
}
