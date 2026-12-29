import type { Time } from './world'
import type { RoadGraph } from './src/modules/worldManager'

export const clock = { t: 0 }

export type SignalPhase = 'green' | 'yellow' | 'red'

export interface TrafficClockProfile {
  time: Time
  label: string
  /** Relative AI traffic density multiplier (0.35 = quiet night, 1.0 = peak rush). */
  densityMultiplier: number
  /** Relative AI cruise speed multiplier. */
  speedMultiplier: number
  /** Base arterial green duration in seconds before adaptive queue adjustment. */
  baseGreenEw: number
  baseGreenNs: number
  /** Yellow clearance duration in seconds. */
  yellowSec: number
  /** All-red clearance buffer in seconds to keep junctions clear. */
  allRedSec: number
}

/** Synchronized day-cycle traffic demand profiles matching Bengaluru's real rush hours. */
export const TRAFFIC_DAY_PROFILES: Record<Time, TrafficClockProfile> = {
  Morning: {
    time: 'Morning',
    label: 'Morning Rush (Office · School · College)',
    densityMultiplier: 1.0,
    speedMultiplier: 0.92,
    baseGreenEw: 12,
    baseGreenNs: 10,
    yellowSec: 2.2,
    allRedSec: 1.0,
  },
  Day: {
    time: 'Day',
    label: 'Midday Steady Traffic',
    densityMultiplier: 0.72,
    speedMultiplier: 1.02,
    baseGreenEw: 8.5,
    baseGreenNs: 8.5,
    yellowSec: 2.0,
    allRedSec: 0.8,
  },
  Evening: {
    time: 'Evening',
    label: 'Evening Peak Rush',
    densityMultiplier: 1.0,
    speedMultiplier: 0.88,
    baseGreenEw: 13,
    baseGreenNs: 11,
    yellowSec: 2.4,
    allRedSec: 1.0,
  },
  Night: {
    time: 'Night',
    label: 'Low Night Traffic',
    densityMultiplier: 0.38,
    speedMultiplier: 1.12,
    baseGreenEw: 6,
    baseGreenNs: 6,
    yellowSec: 1.8,
    allRedSec: 0.7,
  },
}

/**
 * Road Hierarchy for Bengaluru Urban grid (ROADS = -100..100 step 20):
 * - arterial: Main divided dual carriageways with raised medians, service shoulders & coordinated signals
 * - connector: Normal two-way cross-district roads
 * - residential: Quieter narrower edge/neighborhood streets
 */
export type UrbanRoadTier = 'arterial' | 'connector' | 'residential'

export const MAIN_ARTERIALS = new Set([-60, 0, 60])
export const RESIDENTIAL_ROADS = new Set([-100, -80, 80, 100])

export function getUrbanRoadTier(coord: number): UrbanRoadTier {
  const snapped = Math.round(coord / 20) * 20
  if (MAIN_ARTERIALS.has(snapped)) return 'arterial'
  if (RESIDENTIAL_ROADS.has(snapped)) return 'residential'
  return 'connector'
}

export interface SignalizedJunction {
  id: string
  x: number
  z: number
  label: string
  /** Green-wave coordination offset in seconds so platoons hit consecutive greens smoothly. */
  phaseOffset: number
  priority: 'major' | 'secondary'
}

/**
 * Streamlined major signalized junctions (13 strategic hubs instead of 81 unnecessary lights!).
 * All 9 main arterial crossings (-60, 0, 60) × (-60, 0, 60) plus 4 outer connector gateways.
 */
export const SIGNALIZED_JUNCTIONS: SignalizedJunction[] = [
  // 9 Major Arterial Intersections (coordinated green-wave offsets)
  { id: 'j_-60_-60', x: -60, z: -60, label: 'Malleshwaram Circle', phaseOffset: 0.0, priority: 'major' },
  { id: 'j_0_-60', x: 0, z: -60, label: 'Hebbal Link Jn', phaseOffset: 3.5, priority: 'major' },
  { id: 'j_60_-60', x: 60, z: -60, label: 'Indiranagar North', phaseOffset: 7.0, priority: 'major' },
  { id: 'j_-60_0', x: -60, z: 0, label: 'Rajajinagar Signal', phaseOffset: 2.5, priority: 'major' },
  { id: 'j_0_0', x: 0, z: 0, label: 'Vidhana Central Jn', phaseOffset: 6.0, priority: 'major' },
  { id: 'j_60_0', x: 60, z: 0, label: 'MG Road – Whitefield', phaseOffset: 9.5, priority: 'major' },
  { id: 'j_-60_60', x: -60, z: 60, label: 'Jayanagar 4th Block', phaseOffset: 5.0, priority: 'major' },
  { id: 'j_0_60', x: 0, z: 60, label: 'South Central Ring', phaseOffset: 8.5, priority: 'major' },
  { id: 'j_60_60', x: 60, z: 60, label: 'Koramangala – HSR Jn', phaseOffset: 12.0, priority: 'major' },
  // 4 Secondary Gateway Junctions linking outer zones
  { id: 'j_-20_-20', x: -20, z: -20, label: 'Majestic East Gate', phaseOffset: 1.5, priority: 'secondary' },
  { id: 'j_20_-20', x: 20, z: -20, label: 'Church Street Cross', phaseOffset: 4.5, priority: 'secondary' },
  { id: 'j_-20_20', x: -20, z: 20, label: 'Lalbagh West Cross', phaseOffset: 4.0, priority: 'secondary' },
  { id: 'j_20_20', x: 20, z: 20, label: 'Domlur Cross', phaseOffset: 7.5, priority: 'secondary' },
]

const STATIC_JUNCTION_BY_KEY = new Map<string, SignalizedJunction>()
for (const j of SIGNALIZED_JUNCTIONS) {
  STATIC_JUNCTION_BY_KEY.set(`${j.x},${j.z}`, j)
}

/** Active signalized junctions synchronized to whichever city world is currently loaded. */
let activeSignalJunctions: SignalizedJunction[] = SIGNALIZED_JUNCTIONS
const JUNCTION_BY_KEY = new Map<string, SignalizedJunction>(STATIC_JUNCTION_BY_KEY)
let usingDynamicJunctions = false

/**
 * Compute streamlined, realistic traffic signal locations from a shared RoadGraph:
 * - Only signalizes genuine 4-way crossings or arterial 3-way junctions (never dead-ends or minor alleys).
 * - Enforces >= 36m spacing between signals to avoid cluttered signal spam.
 * - Assigns coordinated green-wave phase offsets along corridors.
 */
export function computeDynamicSignalizedJunctions(
  graph: RoadGraph,
  includeBaseGrid: boolean,
): SignalizedJunction[] {
  if (includeBaseGrid) return SIGNALIZED_JUNCTIONS

  const candidates: Array<{ x: number; z: number; degree: number; hasArterial: boolean }> = []
  for (const n of graph.nodes) {
    const nbrs = new Set<number>()
    let hasArterial = false
    for (const ei of n.outgoing) {
      const e = graph.edges[ei]
      if (!e.traversable) continue
      nbrs.add(e.toNode)
      if (e.width >= 9.0 || e.laneType === 'multi') hasArterial = true
    }
    for (const ei of n.incoming) {
      const e = graph.edges[ei]
      if (!e.traversable) continue
      nbrs.add(e.fromNode)
      if (e.width >= 9.0 || e.laneType === 'multi') hasArterial = true
    }
    const degree = nbrs.size
    if (degree >= 4 || (degree === 3 && hasArterial)) {
      candidates.push({ x: n.x, z: n.z, degree, hasArterial })
    }
  }

  candidates.sort((a, b) => {
    if (b.hasArterial !== a.hasArterial) return b.hasArterial ? 1 : -1
    if (b.degree !== a.degree) return b.degree - a.degree
    return Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)
  })

  const chosen: SignalizedJunction[] = []
  for (const c of candidates) {
    if (chosen.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 36)) continue
    const rx = Math.round(c.x)
    const rz = Math.round(c.z)
    const offset = Math.round((((Math.abs(rx) + Math.abs(rz)) * 0.065) % 12) * 10) / 10
    chosen.push({
      id: `dyn_j_${rx}_${rz}`,
      x: c.x,
      z: c.z,
      label: `Junction (${rx}, ${rz})`,
      phaseOffset: offset,
      priority: c.hasArterial && c.degree >= 4 ? 'major' : 'secondary',
    })
  }
  return chosen
}

export function setActiveSignalJunctions(list: SignalizedJunction[], isDynamic: boolean) {
  activeSignalJunctions = list
  usingDynamicJunctions = isDynamic
  JUNCTION_BY_KEY.clear()
  for (const j of list) {
    const key = isDynamic ? j.id : `${j.x},${j.z}`
    JUNCTION_BY_KEY.set(key, j)
  }
}

export function getActiveSignalJunctions(): SignalizedJunction[] {
  return activeSignalJunctions
}

function findSignalEntry(x: number, z: number): SignalizedJunction | undefined {
  if (!usingDynamicJunctions) {
    return JUNCTION_BY_KEY.get(`${Math.round(x / 20) * 20},${Math.round(z / 20) * 20}`)
  }
  let best: SignalizedJunction | undefined
  let bestD = 12
  for (let i = 0; i < activeSignalJunctions.length; i++) {
    const j = activeSignalJunctions[i]
    const d = Math.hypot(j.x - x, j.z - z)
    if (d < bestD) {
      bestD = d
      best = j
    }
  }
  return best
}

function junctionQueueKey(x: number, z: number): string {
  const j = findSignalEntry(x, z)
  if (j) return j.id
  return `${Math.round(x / 20) * 20},${Math.round(z / 20) * 20}`
}

/** Live queue densities reported each frame by Scene.tsx for AI-adaptive green timing. */
const queueEw = new Map<string, number>()
const queueNs = new Map<string, number>()
let activeTimeOfDay: Time = 'Day'

export function setTrafficTimeOfDay(time: Time) {
  activeTimeOfDay = time
}

export function getTrafficDayProfile(time: Time = activeTimeOfDay): TrafficClockProfile {
  return TRAFFIC_DAY_PROFILES[time] ?? TRAFFIC_DAY_PROFILES.Day
}

export function resetJunctionDensities() {
  queueEw.clear()
  queueNs.clear()
}

export function addJunctionQueue(jx: number, jz: number, ew: boolean, weight = 1) {
  const j = findSignalEntry(jx, jz)
  if (!j) return
  if (ew) queueEw.set(j.id, (queueEw.get(j.id) ?? 0) + weight)
  else queueNs.set(j.id, (queueNs.get(j.id) ?? 0) + weight)
}

export function getJunctionAt(x: number, z: number): SignalizedJunction | undefined {
  return findSignalEntry(x, z)
}

export interface SignalState {
  phase: SignalPhase
  /** Countdown seconds remaining in the current phase. */
  remainingSec: number
  /** Total cycle length in seconds. */
  cycleSec: number
  /** True when pedestrians facing across this direction have WALK signal. */
  pedWalk: boolean
  ewQueue: number
  nsQueue: number
}

/**
 * Adaptive coordinated signal controller:
 * - Adjusts E-W / N-S green duration dynamically using real queued traffic density + day-cycle profile.
 * - Includes proper red -> green -> yellow -> all-red clearance states.
 * - Coordinated green-wave phase offsets minimize unnecessary stops across major corridors.
 */
export function getSignalState(
  t: number,
  jx: number,
  jz: number,
  ew: boolean,
  time: Time = activeTimeOfDay,
): SignalState {
  const prof = getTrafficDayProfile(time)
  const j = findSignalEntry(jx, jz)
  const key = j ? j.id : junctionQueueKey(jx, jz)
  const offset = j ? j.phaseOffset : 0
  const ewQ = Math.min(8, queueEw.get(key) ?? 0)
  const nsQ = Math.min(8, queueNs.get(key) ?? 0)

  // Adaptive green extension bounded safely between -1.5s and +4.5s based on live queue differential
  const diff = Math.max(-1.5, Math.min(4.5, (ewQ - nsQ) * 0.7))
  const gEw = Math.max(4.5, Math.round((prof.baseGreenEw + diff) * 10) / 10)
  const gNs = Math.max(4.5, Math.round((prof.baseGreenNs - diff) * 10) / 10)
  const y = prof.yellowSec
  const ar = prof.allRedSec
  const cycle = gEw + y + ar + gNs + y + ar
  const phaseT = ((t + offset) % cycle + cycle) % cycle

  const ewEnd = gEw
  const ewYEnd = ewEnd + y
  const ewAllRedEnd = ewYEnd + ar
  const nsEnd = ewAllRedEnd + gNs
  const nsYEnd = nsEnd + y

  if (ew) {
    if (phaseT < ewEnd) {
      return { phase: 'green', remainingSec: Math.ceil(ewEnd - phaseT), cycleSec: cycle, pedWalk: false, ewQueue: ewQ, nsQueue: nsQ }
    }
    if (phaseT < ewYEnd) {
      return { phase: 'yellow', remainingSec: Math.ceil(ewYEnd - phaseT), cycleSec: cycle, pedWalk: false, ewQueue: ewQ, nsQueue: nsQ }
    }
    const rem = Math.ceil(cycle - phaseT)
    const pedWalk = phaseT >= ewAllRedEnd && phaseT < nsEnd - 1.2
    return { phase: 'red', remainingSec: Math.max(1, rem), cycleSec: cycle, pedWalk, ewQueue: ewQ, nsQueue: nsQ }
  } else {
    if (phaseT >= ewAllRedEnd && phaseT < nsEnd) {
      return { phase: 'green', remainingSec: Math.ceil(nsEnd - phaseT), cycleSec: cycle, pedWalk: false, ewQueue: ewQ, nsQueue: nsQ }
    }
    if (phaseT >= nsEnd && phaseT < nsYEnd) {
      return { phase: 'yellow', remainingSec: Math.ceil(nsYEnd - phaseT), cycleSec: cycle, pedWalk: false, ewQueue: ewQ, nsQueue: nsQ }
    }
    const rem = phaseT < ewAllRedEnd ? ewAllRedEnd - phaseT : cycle - phaseT + ewAllRedEnd
    const pedWalk = phaseT < ewEnd - 1.2
    return { phase: 'red', remainingSec: Math.max(1, Math.ceil(rem)), cycleSec: cycle, pedWalk, ewQueue: ewQ, nsQueue: nsQ }
  }
}

/** Back-compatible boolean helper used by existing callers (e.g. App violation check). */
export const green = (t: number, ew: boolean, jx = 0, jz = 0) =>
  getSignalState(t, jx, jz, ew).phase === 'green'

export const world = {
  cleared: new Set<string>(),
  closed: new Set<string>(),
  emptyCityMode: false,
  starterTownMode: false,
  resetDistricts: [] as string[],
  player: [999, 999] as [number, number],
  disturbance: { kind: '' as '' | 'horn' | 'fight' | 'dance' | 'talk', x: 999, z: 999, until: 0 },
}

// road segment between two junctions; junctions themselves are never removed
export function segment(ew: boolean, x: number, z: number) {
  const along = ew ? x : z
  const line = Math.round((ew ? z : x) / 20) * 20
  if (Math.abs(along) > 100 || Math.abs(along - Math.round(along / 20) * 20) < 2) return ''
  return `${ew ? 'h' : 'v'}:${line}:${Math.floor((along + 100) / 20)}`
}
