// ─── Individual Per-Vehicle Maximum Speed Settings (20–350 km/h) ───
// Pure TypeScript so both React UI and CLI tests can import it.

import type { VehicleDef, VehicleState } from '../../catalog'

export const MIN_VEHICLE_SPEED_KMH = 20
export const MAX_VEHICLE_SPEED_KMH = 350

/** Realistic factory default top speed in km/h for a given vehicle & engine level. */
export function getDefaultVehicleSpeedKmh(def: VehicleDef, engineLv = 1): number {
  const raw = (def.baseTop + Math.max(0, engineLv - 1) * 1.65) * 3.6
  return clampVehicleSpeedKmh(Math.round(raw))
}

/** Clamps any speed setting strictly into [20, 350] km/h. */
export function clampVehicleSpeedKmh(kmh: number): number {
  if (!Number.isFinite(kmh)) return 60
  return Math.max(MIN_VEHICLE_SPEED_KMH, Math.min(MAX_VEHICLE_SPEED_KMH, Math.round(kmh)))
}

/** Resolves the active maximum speed (km/h) for a vehicle, falling back to its realistic default. */
export function getEffectiveVehicleSpeedKmh(def: VehicleDef, state?: Partial<VehicleState>): number {
  if (state && typeof state.maxSpeedKmh === 'number' && Number.isFinite(state.maxSpeedKmh)) {
    return clampVehicleSpeedKmh(state.maxSpeedKmh)
  }
  return getDefaultVehicleSpeedKmh(def, state?.engineLv ?? 1)
}

/** Converts the vehicle's active max speed cap to meters/second for Three.js driving physics. */
export function getEffectiveVehicleSpeedMs(def: VehicleDef, state?: Partial<VehicleState>): number {
  return getEffectiveVehicleSpeedKmh(def, state) / 3.6
}

/** Steps a vehicle's max speed setting up or down cleanly (default ±5 km/h). */
export function stepVehicleSpeedKmh(currentKmh: number, deltaKmh: number): number {
  return clampVehicleSpeedKmh(currentKmh + deltaKmh)
}
