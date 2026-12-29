// ─── Centralized Vehicle Fuel Efficiency System (5× Multiplier) ───
// Pure TypeScript module (unit-testable via `npx tsx`).
// Applies a consistent 5× fuel-efficiency multiplier across all cars, taxis,
// bikes, scooters, auto-rickshaws, buses, and trucks while keeping the exact
// 0–100% fuel tank capacity, fuel gauge, consumption formula, and refuelling cost.

import type { VehicleCategory } from '../../catalog'

export type FuelVehicleCategory = VehicleCategory | 'truck'

export const FUEL_TANK_CAPACITY = 100 // preserved 0..100% tank capacity
export const FUEL_EFFICIENCY_MULTIPLIER = 5 // 5× farther per unit of fuel
export const FUEL_EFFICIENCY_STORAGE_KEY = 'blr-fuel-efficiency-v1'

export interface FuelEfficiencySave {
  version: number
  multiplier: number
  updatedAt: number
}

/** Original base fuel consumption (% of tank per meter travelled) before 5× upgrade. */
export function getBaseFuelBurnPerMeter(category: FuelVehicleCategory): number {
  if (category === 'bus' || category === 'truck') return 0.1
  return 0.07
}

/**
 * Active fuel consumption (% of tank per meter travelled).
 * With the default 5× multiplier:
 *  - Auto, Bike, Scooter, Car, Taxi: 0.07 / 5 = 0.014 %/m (7.14 km full tank)
 *  - Bus, Truck:                     0.10 / 5 = 0.020 %/m (5.00 km full tank)
 */
export function getEffectiveFuelBurnPerMeter(
  category: FuelVehicleCategory,
  multiplier = FUEL_EFFICIENCY_MULTIPLIER,
): number {
  const safeMult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : FUEL_EFFICIENCY_MULTIPLIER
  return getBaseFuelBurnPerMeter(category) / safeMult
}

/** Exact meters travelled per 1% of fuel tank consumed. */
export function getMetersPerFuelPct(
  category: FuelVehicleCategory,
  multiplier = FUEL_EFFICIENCY_MULTIPLIER,
): number {
  return 1 / getEffectiveFuelBurnPerMeter(category, multiplier)
}

/** Exact full-tank driving range in kilometres for a vehicle category. */
export function getFullTankRangeKm(
  category: FuelVehicleCategory,
  multiplier = FUEL_EFFICIENCY_MULTIPLIER,
): number {
  return (FUEL_TANK_CAPACITY * getMetersPerFuelPct(category, multiplier)) / 1000
}

/** Exact remaining driving range in kilometres from current fuel level (0..100%). */
export function getRemainingFuelRangeKm(
  fuelPct: number,
  category: FuelVehicleCategory,
  multiplier = FUEL_EFFICIENCY_MULTIPLIER,
): number {
  const clamped = Math.max(0, Math.min(FUEL_TANK_CAPACITY, Number.isFinite(fuelPct) ? fuelPct : 0))
  return (clamped * getMetersPerFuelPct(category, multiplier)) / 1000
}

export function formatRangeKm(km: number): string {
  const safe = Math.max(0, Number.isFinite(km) ? km : 0)
  return safe >= 10 ? `${safe.toFixed(1)} km` : `${safe.toFixed(1)} km`
}

export function loadFuelEfficiencyConfig(): FuelEfficiencySave {
  const defaults: FuelEfficiencySave = {
    version: 2,
    multiplier: FUEL_EFFICIENCY_MULTIPLIER,
    updatedAt: Date.now(),
  }
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaults
    const raw = window.localStorage.getItem(FUEL_EFFICIENCY_STORAGE_KEY)
    if (!raw) {
      window.localStorage.setItem(FUEL_EFFICIENCY_STORAGE_KEY, JSON.stringify(defaults))
      return defaults
    }
    const parsed = JSON.parse(raw) as Partial<FuelEfficiencySave>
    // Upgrade any pre-5× saved config automatically to version 2 (5× efficiency)
    if (parsed.version !== 2 || typeof parsed.multiplier !== 'number' || parsed.multiplier < FUEL_EFFICIENCY_MULTIPLIER) {
      window.localStorage.setItem(FUEL_EFFICIENCY_STORAGE_KEY, JSON.stringify(defaults))
      return defaults
    }
    return {
      version: 2,
      multiplier: parsed.multiplier,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    }
  } catch {
    return defaults
  }
}

export function saveFuelEfficiencyConfig(multiplier = FUEL_EFFICIENCY_MULTIPLIER): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    const payload: FuelEfficiencySave = {
      version: 2,
      multiplier: Number.isFinite(multiplier) && multiplier > 0 ? multiplier : FUEL_EFFICIENCY_MULTIPLIER,
      updatedAt: Date.now(),
    }
    window.localStorage.setItem(FUEL_EFFICIENCY_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore storage errors
  }
}
