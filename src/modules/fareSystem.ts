// ─── Realistic Bengaluru INR Fare Calculator & Distance-Based Vehicle Recommender ───
// Pure TypeScript module used by Booking offers, Smartphone Dispatch, Payment Modal & tests.

export type RideCategory = 'BikeTaxi' | 'Auto' | 'CarTaxi' | 'Bus' | 'Delivery'

export interface FareRateCard {
  label: string
  baseFare: number
  baseIncludedKm: number
  perKmRate: number
  minimumFare: number
  waitingPerMin: number
  longTripThresholdKm: number
  longTripSurchargePerKm: number
  recommendedMaxKm: number
  recommendedLabel: string
}

export const BENGALURU_FARE_CARDS: Record<RideCategory, FareRateCard> = {
  BikeTaxi: {
    label: 'Bike Taxi',
    baseFare: 25,
    baseIncludedKm: 1.5,
    perKmRate: 9,
    minimumFare: 25,
    waitingPerMin: 1.5,
    longTripThresholdKm: 4.0,
    longTripSurchargePerKm: 3,
    recommendedMaxKm: 2.2,
    recommendedLabel: 'Best for short rides (≤ 2 km)',
  },
  Auto: {
    label: 'Auto Rickshaw',
    baseFare: 30,
    baseIncludedKm: 2.0,
    perKmRate: 15,
    minimumFare: 30,
    waitingPerMin: 2.0,
    longTripThresholdKm: 5.0,
    longTripSurchargePerKm: 4,
    recommendedMaxKm: 2.2,
    recommendedLabel: 'Best for local rides (≤ 2 km)',
  },
  CarTaxi: {
    label: 'City Taxi',
    baseFare: 65,
    baseIncludedKm: 3.0,
    perKmRate: 22,
    minimumFare: 75,
    waitingPerMin: 3.0,
    longTripThresholdKm: 6.0,
    longTripSurchargePerKm: 6,
    recommendedMaxKm: 99,
    recommendedLabel: 'Best for 3–5+ km city rides',
  },
  Delivery: {
    label: 'QuickBite Delivery',
    baseFare: 35,
    baseIncludedKm: 1.5,
    perKmRate: 12,
    minimumFare: 35,
    waitingPerMin: 1.0,
    longTripThresholdKm: 4.0,
    longTripSurchargePerKm: 4,
    recommendedMaxKm: 4.0,
    recommendedLabel: 'Food & grocery delivery',
  },
  Bus: {
    label: 'BMTC City Bus',
    baseFare: 180,
    baseIncludedKm: 2.0,
    perKmRate: 28,
    minimumFare: 180,
    waitingPerMin: 0,
    longTripThresholdKm: 10.0,
    longTripSurchargePerKm: 0,
    recommendedMaxKm: 99,
    recommendedLabel: 'Fixed city bus route',
  },
}

export const JOB_REWARD_MULTIPLIER = 10

export interface FareBreakdown {
  category: RideCategory
  distanceKm: number
  baseFare: number
  distanceCharge: number
  waitingCharge: number
  longTripCharge: number
  surgeCharge: number
  tip: number
  damagePenalty: number
  subtotal: number
  finalFare: number
}

/**
 * Calculate an authentic Bengaluru INR fare breakdown scaled by `JOB_REWARD_MULTIPLIER` (10×).
 * - Base fare, distance, waiting, long-trip, surge & minimum fare are multiplied ONCE here.
 * - `params.tip` and `params.damagePenalty` are taken as final INR (callers pass `potentialTip`
 *   already scaled by `JOB_REWARD_MULTIPLIER`, preventing double multiplication).
 */
export function calculateBengaluruFare(params: {
  category: RideCategory
  distanceM: number
  waitingSec?: number
  surgeMultiplier?: number
  tip?: number
  damagePenalty?: number
}): FareBreakdown {
  const card = BENGALURU_FARE_CARDS[params.category]
  const M = JOB_REWARD_MULTIPLIER
  const distanceKm = Math.max(0.1, Math.round((params.distanceM / 1000) * 100) / 100)
  const extraKm = Math.max(0, distanceKm - card.baseIncludedKm)
  const baseFare = Math.round(card.baseFare * M)
  const distanceCharge = Math.round(extraKm * card.perKmRate * M)
  const waitingMin = Math.max(0, (params.waitingSec ?? 0) / 60)
  const waitingCharge = Math.round(waitingMin * card.waitingPerMin * M)
  const longTripKm = Math.max(0, distanceKm - card.longTripThresholdKm)
  const longTripCharge = Math.round(longTripKm * card.longTripSurchargePerKm * M)
  const minimumFare = Math.round(card.minimumFare * M)

  const preSurge = Math.max(minimumFare, baseFare + distanceCharge + waitingCharge + longTripCharge)
  const surgeMult = Math.max(1, params.surgeMultiplier ?? 1)
  const surgeCharge = Math.round(preSurge * (surgeMult - 1))
  const subtotal = preSurge + surgeCharge
  const tip = Math.max(0, Math.round(params.tip ?? 0))
  const damagePenalty = Math.max(0, Math.round(params.damagePenalty ?? 0))
  const finalFare = Math.max(minimumFare, subtotal + tip - damagePenalty)

  return {
    category: params.category,
    distanceKm,
    baseFare,
    distanceCharge,
    waitingCharge,
    longTripCharge,
    surgeCharge,
    tip,
    damagePenalty,
    subtotal,
    finalFare,
  }
}

/**
 * Recommend the most practical Bengaluru vehicle type for a trip distance.
 * - Short trips (≤ 2.2 km): Bike Taxi / Auto Rickshaw
 * - Medium & long trips (> 2.2 km): City Taxi
 */
export function recommendVehicleForDistance(distanceM: number): {
  primary: 'BikeTaxi' | 'Auto' | 'CarTaxi'
  reason: string
  options: Array<'BikeTaxi' | 'Auto' | 'CarTaxi'>
} {
  const km = distanceM / 1000
  if (km <= 1.2) {
    return {
      primary: 'BikeTaxi',
      reason: `Quick ${km.toFixed(1)} km hop — Bike Taxi or Auto recommended`,
      options: ['BikeTaxi', 'Auto'],
    }
  }
  if (km <= 2.2) {
    return {
      primary: 'Auto',
      reason: `Short ${km.toFixed(1)} km trip — Auto or Bike Taxi recommended`,
      options: ['Auto', 'BikeTaxi'],
    }
  }
  return {
    primary: 'CarTaxi',
    reason: `Longer ${km.toFixed(1)} km city ride — Taxi recommended`,
    options: ['CarTaxi', 'Auto'],
  }
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}
