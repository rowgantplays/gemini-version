import type { Time, Weather } from '../../world'

export type AiVehicleKind = 'bike' | 'auto' | 'car' | 'van' | 'bus' | 'truck'

export interface AiVehicleDynamics {
  kind: AiVehicleKind
  accelMps2: number
  brakeMps2: number
  turnSpeedMps: number
  /** Single center headlight (motorcycles, scooters, auto rickshaws) vs twin headlights. */
  singleHeadlight: boolean
  /** Can gently weave around stopped vehicles on narrower roads (>= 5.2m). */
  nimblePass: boolean
  baseLength: number
  baseWidth: number
  lightHeightY: number
}

export function getVehicleDynamics(name: string): AiVehicleDynamics {
  const n = name.toLowerCase()
  if (n.includes('moto') || n.includes('scooter') || n.includes('bike')) {
    return {
      kind: 'bike',
      accelMps2: 4.3,
      brakeMps2: 6.8,
      turnSpeedMps: 6.2,
      singleHeadlight: true,
      nimblePass: true,
      baseLength: 2.0,
      baseWidth: 0.72,
      lightHeightY: 0.88,
    }
  }
  if (n.includes('auto')) {
    return {
      kind: 'auto',
      accelMps2: 2.9,
      brakeMps2: 5.6,
      turnSpeedMps: 5.4,
      singleHeadlight: true,
      nimblePass: true,
      baseLength: 2.75,
      baseWidth: 1.32,
      lightHeightY: 0.72,
    }
  }
  if (n.includes('truck')) {
    return {
      kind: 'truck',
      accelMps2: 1.65,
      brakeMps2: 4.1,
      turnSpeedMps: 4.4,
      singleHeadlight: false,
      nimblePass: false,
      baseLength: 7.4,
      baseWidth: 2.35,
      lightHeightY: 0.92,
    }
  }
  if (n.includes('bus') || n.includes('coach') || n.includes('sleeper') || n.includes('shuttle')) {
    return {
      kind: 'bus',
      accelMps2: 1.8,
      brakeMps2: 4.3,
      turnSpeedMps: 4.5,
      singleHeadlight: false,
      nimblePass: false,
      baseLength: n.includes('mini') ? 7.8 : 10.6,
      baseWidth: 2.45,
      lightHeightY: 0.88,
    }
  }
  if (n.includes('van')) {
    return {
      kind: 'van',
      accelMps2: 2.6,
      brakeMps2: 5.4,
      turnSpeedMps: 5.2,
      singleHeadlight: false,
      nimblePass: false,
      baseLength: 4.8,
      baseWidth: 1.92,
      lightHeightY: 0.72,
    }
  }
  return {
    kind: 'car',
    accelMps2: 3.25,
    brakeMps2: 6.4,
    turnSpeedMps: 5.9,
    singleHeadlight: false,
    nimblePass: false,
    baseLength: 4.45,
    baseWidth: 1.82,
    lightHeightY: 0.56,
  }
}

/**
 * Maximum lateral lane shift from the vehicle's home lane centre so wheels always stay
 * strictly inside the asphalt carriageway and never drift onto footpaths or grass.
 */
export function computeMaxLateralOffset(edgeWidth: number, vehicleWidth: number, lanes: 1 | 2): number {
  const usableHalf = Math.max(0.25, edgeWidth * 0.5 - vehicleWidth * 0.55 - 0.18)
  if (lanes === 2) {
    return Math.min(usableHalf, Math.max(0.85, edgeWidth * 0.24))
  }
  // Single lane per direction: allow modest offset for overtaking stationary obstacles on wide roads
  return Math.min(usableHalf, edgeWidth >= 6.4 ? 1.55 : edgeWidth >= 5.0 ? 0.95 : 0.35)
}

/** Clamp lateral lane offset safely inside road bounds. */
export function clampLaneOffset(offset: number, edgeWidth: number, vehicleWidth: number, lanes: 1 | 2): number {
  const maxLat = computeMaxLateralOffset(edgeWidth, vehicleWidth, lanes)
  return Math.max(-maxLat, Math.min(maxLat, offset))
}

/**
 * Turn indicator direction from current tangent `(fromTx, fromTz)` to outgoing tangent `(toTx, toTz)`.
 * Three.js right-handed Y-up facing +Z: +X is LEFT (+1), -X is RIGHT (-1), straight is 0.
 */
export function computeTurnSign(fromTx: number, fromTz: number, toTx: number, toTz: number): -1 | 0 | 1 {
  const dot = fromTx * toTx + fromTz * toTz
  if (dot > 0.88) return 0
  const crossY = fromTx * toTz - fromTz * toTx
  if (crossY < -0.24) return 1 // LEFT turn (+X side)
  if (crossY > 0.24) return -1 // RIGHT turn (-X side)
  return 0
}

/** Realistic Indian amber blinker pulse (~1.45 Hz square wave). */
export function isIndicatorBlinkOn(now: number, phaseOffset = 0): boolean {
  return (Math.floor((now + phaseOffset) * 2.9) & 1) === 0
}

/** Headlight intensity & beam visibility driven by time of day and weather. */
export function getHeadlightProfile(time: Time, weather?: Weather): {
  lensOn: boolean
  beamOn: boolean
  nightTailOn: boolean
} {
  const isNight = time === 'Night'
  const isTwilight = time === 'Evening'
  const isRain = weather === 'rain' || weather === 'storm'
  return {
    lensOn: isNight || isTwilight || isRain,
    beamOn: isNight || isTwilight,
    nightTailOn: isNight || isTwilight || isRain,
  }
}

/**
 * Compute smooth desired speed when approaching a red/yellow signal stop line.
 * Avoids harsh slam-stopping by ramping target speed down with distance.
 */
export function computeSignalApproachSpeed(
  distToEnd: number,
  stopAt: number,
  cruiseSpeed: number,
  brakeMps2: number,
): number {
  const remaining = distToEnd - stopAt
  if (remaining <= 0.15) return 0
  // v = sqrt(2 * a * d) scaled conservatively for smooth realistic stops
  const safeStopV = Math.sqrt(Math.max(0, 2 * brakeMps2 * 0.72 * remaining))
  return Math.min(cruiseSpeed, safeStopV)
}

/**
 * Distance-based LOD tier selector for AI traffic & NPC rendering:
 * - 0 (Near): full 60Hz kinematics, spinning/steering wheels, headlight cones, shadows, full limbs
 * - 1 (Mid): staggered 30Hz updates, no headlight cones or wheel sub-matrices
 * - 2 (Far): staggered 15Hz updates, hidden tiny NPC limbs/shadows & vehicle shadows
 */
export function computeLodTier(distSq: number, nearDist: number, midDist: number): 0 | 1 | 2 {
  if (distSq <= nearDist * nearDist) return 0
  if (distSq <= midDist * midDist) return 1
  return 2
}

/**
 * Kinematic walk/run phase increment proportional to actual ground speed & character scale
 * so foot swing matches ground travel distance and prevents foot sliding.
 */
export function computeStridePhaseDelta(
  speedMps: number,
  dt: number,
  charScale: number,
  running: boolean,
): number {
  if (speedMps <= 0.03 || dt <= 0) return 0
  const strideLengthM = Math.max(0.45, (running ? 1.05 : 0.74) * charScale)
  return (speedMps * dt * Math.PI) / strideLengthM
}

export type PedRoutineState =
  | 'walk'
  | 'wait_cross'
  | 'cross'
  | 'talk'
  | 'shop'
  | 'wait_bus'
  | 'board'
  | 'sit'

/** Compute safe sidewalk lateral distance from road centerline keeping NPCs clear of traffic. */
export function getSidewalkOffset(edgeWidth: number, sideSign: number, shopStep = 0): number {
  return sideSign * (edgeWidth * 0.5 + 0.62 + shopStep)
}

/**
 * Smoothly choose an NPC routine transition while avoiding abrupt pops.
 * Deterministic pseudo-random based on agent index and time bucket.
 */
export function pickRoutineSeed(agentIndex: number, salt: number): number {
  const h = ((agentIndex * 374761393 + salt * 668265263) ^ 0x5bd1e995) >>> 0
  return (h % 1000) / 1000
}
