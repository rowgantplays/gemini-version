// ─── Live Turn-by-Turn GPS Navigation Engine (Real Bengaluru OSM Road Graph) ───
// Pure TypeScript so both React/Three.js UI and CLI unit tests can import it.

import { findOsmRouteDetailed, type OsmRoadGraph } from './bengaluruRoadGraph'

export type NavManeuver =
  | 'straight'
  | 'slight-left'
  | 'left'
  | 'slight-right'
  | 'right'
  | 'u-turn'
  | 'arrive'

export interface NavStep {
  id: number
  maneuver: NavManeuver
  instruction: string
  roadName: string
  /** Distance from the previous maneuver to this maneuver (meters). */
  distanceM: number
  /** Cumulative distance along route from route start to this maneuver point (meters). */
  atDistM: number
  pointIndex: number
  point: [number, number]
  elev: number
}

export interface NavRoute {
  destinationName: string
  destinationPos: [number, number]
  points: Array<[number, number]>
  elevs: number[]
  /** Cumulative distance along `points` starting at 0. */
  cumDistM: number[]
  steps: NavStep[]
  totalDistanceM: number
  found: boolean
  error?: string
  createdAt: number
}

export interface NavProgress {
  active: boolean
  destinationName: string
  currentStep: NavStep
  nextSteps: NavStep[]
  distToNextTurnM: number
  remainingDistanceM: number
  etaSeconds: number
  progressDistM: number
  closestSegIdx: number
  closestPoint: [number, number]
  headingOnRoute: number
  offRouteDistM: number
  isOffRoute: boolean
  arrived: boolean
}

export interface LiveNavSnapshot {
  active: boolean
  destinationName: string
  destinationPos: [number, number]
  maneuver: NavManeuver
  instruction: string
  roadName: string
  distToNextTurnM: number
  remainingDistanceM: number
  etaSeconds: number
  upcomingSteps: NavStep[]
  recalculating: boolean
  isManual: boolean
  error?: string
  arrived: boolean
}

export function normalizeAngle(rad: number): number {
  let a = rad
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Classifies turn direction from signed heading delta (radians).
 * In Three.js Y-up (`heading = atan2(dx, dz)`):
 *   delta > 0 => LEFT turn
 *   delta < 0 => RIGHT turn
 */
export function classifyTurn(deltaRad: number): NavManeuver {
  const deg = (normalizeAngle(deltaRad) * 180) / Math.PI
  const absDeg = Math.abs(deg)
  if (absDeg >= 145) return 'u-turn'
  if (absDeg >= 48) return deg > 0 ? 'left' : 'right'
  if (absDeg >= 20) return deg > 0 ? 'slight-left' : 'slight-right'
  return 'straight'
}

export function maneuverLabel(maneuver: NavManeuver): string {
  switch (maneuver) {
    case 'left':
      return 'Turn Left'
    case 'right':
      return 'Turn Right'
    case 'slight-left':
      return 'Slight Left'
    case 'slight-right':
      return 'Slight Right'
    case 'u-turn':
      return 'Make a U-Turn'
    case 'arrive':
      return 'Arrive at Destination'
    default:
      return 'Continue Straight'
  }
}

export function formatDistance(meters: number): string {
  const m = Math.max(0, Math.round(meters))
  if (m >= 1000) {
    return `${(m / 1000).toFixed(1)} km`
  }
  if (m >= 100) {
    return `${Math.round(m / 10) * 10} m`
  }
  return `${Math.max(0, Math.round(m / 5) * 5)} m`
}

export function formatEta(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 45) return '< 1 min'
  const mins = Math.round(s / 60)
  if (mins < 60) return `${mins} min`
  const hrs = Math.floor(mins / 60)
  const rem = mins % 60
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`
}

function segmentHeading(a: [number, number], b: [number, number]): number {
  return Math.atan2(b[0] - a[0], b[1] - a[1])
}

/**
 * Generates a real connected Bengaluru road route and crisp turn-by-turn steps.
 * Returns `found: false` with an error message when disconnected (never draws fake
 * straight-line routes through buildings or sidewalks).
 */
export function buildNavRoute(
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  destinationName: string,
  graph: OsmRoadGraph,
  now = Date.now(),
): NavRoute {
  const cleanDest = destinationName.trim() || 'Destination'
  const detailed = findOsmRouteDetailed(sx, sz, gx, gz, graph)
  if (!detailed.found || detailed.points.length < 2) {
    return {
      destinationName: cleanDest,
      destinationPos: [gx, gz],
      points: [],
      elevs: [],
      cumDistM: [],
      steps: [],
      totalDistanceM: 0,
      found: false,
      error: detailed.error ?? 'No connected road route found.',
      createdAt: now,
    }
  }

  const points = detailed.points
  const elevs = detailed.elevs
  const cumDistM: number[] = [0]
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    cumDistM.push(total)
  }

  // Build clean turn-by-turn steps by scanning vertex bearing changes along connected edges.
  // Use a short look-ahead window (~14m) to filter micro-kinks from OSM curve discretization.
  const steps: NavStep[] = []
  let lastStepDist = 0

  const startRoad = detailed.edges[0]?.roadName || 'Current Road'
  if (total > 35) {
    steps.push({
      id: 0,
      maneuver: 'straight',
      instruction: `Continue on ${startRoad}`,
      roadName: startRoad,
      distanceM: 0,
      atDistM: 0,
      pointIndex: 0,
      point: points[0],
      elev: elevs[0] ?? 0.06,
    })
  }

  for (let i = 1; i < points.length - 1; i++) {
    const hereDist = cumDistM[i]
    // Find vertex >= 12m back and >= 12m ahead so curved segments don't create spammy turns
    let bIdx = i - 1
    while (bIdx > 0 && hereDist - cumDistM[bIdx] < 12) bIdx--
    let fIdx = i + 1
    while (fIdx < points.length - 1 && cumDistM[fIdx] - hereDist < 12) fIdx++

    const hIn = segmentHeading(points[bIdx], points[i])
    const hOut = segmentHeading(points[i], points[fIdx])
    const delta = normalizeAngle(hOut - hIn)
    const maneuver = classifyTurn(delta)

    const prevEdgeName = detailed.edges[i - 1]?.roadName || ''
    const nextEdgeName = detailed.edges[i]?.roadName || prevEdgeName || 'Bengaluru Road'
    const roadChanged =
      prevEdgeName &&
      nextEdgeName &&
      prevEdgeName !== nextEdgeName &&
      prevEdgeName !== 'Bengaluru Road' &&
      nextEdgeName !== 'Bengaluru Road'

    // Emit maneuver if genuine turn or meaningful road name transition after >= 28m
    if (maneuver !== 'straight' && hereDist - lastStepDist >= 26) {
      steps.push({
        id: steps.length,
        maneuver,
        instruction: maneuverLabel(maneuver),
        roadName: nextEdgeName,
        distanceM: Math.round(hereDist - lastStepDist),
        atDistM: hereDist,
        pointIndex: i,
        point: points[i],
        elev: elevs[i] ?? 0.06,
      })
      lastStepDist = hereDist
    } else if (roadChanged && hereDist - lastStepDist >= 85) {
      steps.push({
        id: steps.length,
        maneuver: 'straight',
        instruction: 'Continue Straight',
        roadName: nextEdgeName,
        distanceM: Math.round(hereDist - lastStepDist),
        atDistM: hereDist,
        pointIndex: i,
        point: points[i],
        elev: elevs[i] ?? 0.06,
      })
      lastStepDist = hereDist
    }
  }

  // Final arrival step
  steps.push({
    id: steps.length,
    maneuver: 'arrive',
    instruction: 'Arrive at Destination',
    roadName: cleanDest,
    distanceM: Math.max(0, Math.round(total - lastStepDist)),
    atDistM: total,
    pointIndex: points.length - 1,
    point: points[points.length - 1],
    elev: elevs[elevs.length - 1] ?? 0.06,
  })

  // If the first step is the initial "Continue" and the very first turn is < 45m away, keep both clean.
  return {
    destinationName: cleanDest,
    destinationPos: [gx, gz],
    points,
    elevs,
    cumDistM,
    steps,
    totalDistanceM: total,
    found: true,
    createdAt: now,
  }
}

/**
 * Projects player's live world position onto the active OSM route and returns
 * active turn instruction, upcoming steps, remaining distance, ETA, and off-route status.
 */
export function trackNavProgress(
  route: NavRoute,
  px: number,
  pz: number,
  speedMs: number,
  options?: {
    offRouteThresholdM?: number
    arriveThresholdM?: number
  },
): NavProgress {
  const offThresh = options?.offRouteThresholdM ?? 32
  const arriveThresh = options?.arriveThresholdM ?? 18

  if (!route.found || route.points.length < 2 || route.steps.length === 0) {
    const emptyStep: NavStep = {
      id: 0,
      maneuver: 'arrive',
      instruction: route.error || 'No Route',
      roadName: route.destinationName,
      distanceM: 0,
      atDistM: 0,
      pointIndex: 0,
      point: [px, pz],
      elev: 0.06,
    }
    return {
      active: false,
      destinationName: route.destinationName,
      currentStep: emptyStep,
      nextSteps: [],
      distToNextTurnM: 0,
      remainingDistanceM: 0,
      etaSeconds: 0,
      progressDistM: 0,
      closestSegIdx: 0,
      closestPoint: [px, pz],
      headingOnRoute: 0,
      offRouteDistM: 0,
      isOffRoute: false,
      arrived: false,
    }
  }

  let bestSeg = 0
  let bestD2 = Infinity
  let bestT = 0
  let bestCx = route.points[0][0]
  let bestCz = route.points[0][1]

  for (let i = 0; i < route.points.length - 1; i++) {
    const a = route.points[i]
    const b = route.points[i + 1]
    const vx = b[0] - a[0]
    const vz = b[1] - a[1]
    const len2 = vx * vx + vz * vz
    const t = len2 > 0.01 ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (pz - a[1]) * vz) / len2)) : 0
    const cx = a[0] + vx * t
    const cz = a[1] + vz * t
    const d2 = (px - cx) ** 2 + (pz - cz) ** 2
    if (d2 < bestD2) {
      bestD2 = d2
      bestSeg = i
      bestT = t
      bestCx = cx
      bestCz = cz
    }
  }

  const segLen = Math.hypot(
    route.points[bestSeg + 1][0] - route.points[bestSeg][0],
    route.points[bestSeg + 1][1] - route.points[bestSeg][1],
  )
  const progressDistM = route.cumDistM[bestSeg] + segLen * bestT
  const remainingDistanceM = Math.max(0, route.totalDistanceM - progressDistM)
  const offRouteDistM = Math.sqrt(bestD2)
  const goalPt = route.points[route.points.length - 1]
  const directGoalDist = Math.hypot(goalPt[0] - px, goalPt[1] - pz)
  const arrived = directGoalDist <= arriveThresh || remainingDistanceM <= arriveThresh

  // Find the first upcoming maneuver strictly ahead of player (within 8m hysteresis)
  let stepIdx = route.steps.findIndex((s) => s.atDistM >= progressDistM + 6 && s.maneuver !== 'straight')
  if (stepIdx < 0) {
    stepIdx = route.steps.findIndex((s) => s.atDistM >= progressDistM + 6)
  }
  if (stepIdx < 0 || arrived) {
    stepIdx = route.steps.length - 1
  }
  // If we're very close to start and step 0 is "Continue Straight", check if a real turn is right after
  if (stepIdx === 0 && route.steps.length > 1 && route.steps[0].atDistM <= 1) {
    stepIdx = 1
  }

  const currentStep = route.steps[stepIdx]
  const nextSteps = route.steps.slice(stepIdx + 1, stepIdx + 5)
  const distToNextTurnM = arrived ? 0 : Math.max(0, currentStep.atDistM - progressDistM)
  const headingOnRoute = segmentHeading(route.points[bestSeg], route.points[bestSeg + 1])

  // Blend realistic Bengaluru city average speed (9.5 m/s ≈ 34 km/h) with live speed
  const clampedLive = Math.min(28, Math.max(0, Math.abs(speedMs)))
  const estSpeedMs = clampedLive > 3.5 ? clampedLive * 0.45 + 9.5 * 0.55 : 9.5
  const etaSeconds = arrived ? 0 : remainingDistanceM / estSpeedMs

  return {
    active: true,
    destinationName: route.destinationName,
    currentStep,
    nextSteps,
    distToNextTurnM,
    remainingDistanceM,
    etaSeconds,
    progressDistM,
    closestSegIdx: bestSeg,
    closestPoint: [bestCx, bestCz],
    headingOnRoute,
    offRouteDistM,
    isOffRoute: !arrived && offRouteDistM > offThresh,
    arrived,
  }
}
