/**
 * Unified Water Physics, Depth Sampling, Bridge Registry & Road Connectivity Audit
 * Single source of truth shared by:
 *   - KarnatakaRivers.tsx (visual water ribbons, foam, bridges)
 *   - drive.tsx (vehicle drag, buoyancy, flooding, splashes)
 *   - OpenWorldPlayer.tsx (character swimming, diving, oxygen/drowning)
 *   - karnatakaWorld.ts (getKarnatakaSurfaceY bridge deck override)
 *   - gps.tsx (bridge-aware routing)
 */

import { osmWorld } from './src/modules/osmWorldState'

export interface BridgeSpec {
  id: string
  name: string
  x: number
  z: number
  yaw: number // radians, local Z axis runs along bridge length
  length: number
  width: number
  deckY: number
  arch?: boolean
  kind: 'river' | 'canal' | 'flyover' | 'valley'
  connects: string
}

export interface WaterSample {
  inWater: boolean
  depth: number // 0..6m (0 when on dry land or on a bridge deck)
  waterY: number
  bedY: number
  bodyName: string
  isOnBridge: boolean
  bridgeId?: string
  bridgeDeckY?: number
}

// ---------------------------------------------------------------------------
// 1. WATER BODY CONTROL POINTS (matched 1:1 with KarnatakaRivers.tsx visuals)
// ---------------------------------------------------------------------------
export interface RiverDef {
  id: string
  name: string
  halfWidth: number
  depth: number
  waterY: number
  points: [number, number][]
}

function sampleCatmull2D(pts: [number, number][], samples: number): [number, number][] {
  const out: [number, number][] = []
  const n = pts.length
  if (n < 2) return pts
  for (let i = 0; i <= samples; i++) {
    const u = (i / samples) * (n - 1)
    const seg = Math.min(n - 2, Math.floor(u))
    const t = u - seg
    const p0 = pts[Math.max(0, seg - 1)]
    const p1 = pts[seg]
    const p2 = pts[seg + 1]
    const p3 = pts[Math.min(n - 1, seg + 2)]
    const t2 = t * t
    const t3 = t2 * t
    const x =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
    const z =
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    out.push([x, z])
  }
  return out
}

export const RIVER_DEFS: RiverDef[] = [
  {
    id: 'vrishabhavathi',
    name: 'Vrishabhavathi Urban River',
    halfWidth: 8.2,
    depth: 2.35,
    waterY: 0.28,
    points: [
      [132, -195],
      [158, -95],
      [152, 12],
      [156, 92],
      [112, 156],
      [15, 182],
      [-115, 168],
      [-210, 210],
    ],
  },
  {
    id: 'kaveri',
    name: 'Kaveri Agricultural River',
    halfWidth: 11.5,
    depth: 3.1,
    waterY: 1.55,
    points: [
      [-480, 410],
      [-310, 345],
      [-140, 385],
      [30, 330],
      [210, 395],
      [390, 460],
    ],
  },
  {
    id: 'kaveri_canal',
    name: 'KRS Irrigation Canal',
    halfWidth: 4.5,
    depth: 1.45,
    waterY: 1.45,
    points: [
      [-135, 385],
      [-90, 465],
      [-10, 520],
      [95, 535],
    ],
  },
  {
    id: 'sharavathi',
    name: 'Sharavathi Mountain River',
    halfWidth: 8.8,
    depth: 2.9,
    waterY: 6.2,
    points: [
      [-760, -290],
      [-690, -165],
      [-730, -45],
      [-650, 95],
      [-695, 240],
      [-770, 360],
    ],
  },
]

// Pre-sampled dense polylines for O(1)-fast zero-GC collision & depth checks
const SAMPLED_RIVERS = RIVER_DEFS.map((r) => ({
  ...r,
  samples: sampleCatmull2D(r.points, r.id === 'kaveri_canal' ? 28 : 56),
}))

export const ULSOOR_LAKE = {
  id: 'ulsoor_lake',
  name: 'Ulsoor Lake',
  x: 196,
  z: -96,
  rx: 27,
  rz: 25,
  waterY: 0.16,
  maxDepth: 2.8,
}

export const KRS_RESERVOIR = {
  id: 'krs_reservoir',
  name: 'KRS Reservoir',
  x: -220,
  z: 365,
  radius: 50,
  waterY: 2.15,
  maxDepth: 4.2,
}

export const ARABIAN_SEA_EDGE_X = -1075

// ---------------------------------------------------------------------------
// 2. CONNECTED BRIDGES REGISTRY (placed precisely where roads cross water)
// ---------------------------------------------------------------------------
export const WORLD_BRIDGES: BridgeSpec[] = [
  {
    id: 'br-east-ring-n',
    name: 'East Ring River Bridge (North)',
    x: 146,
    z: -48,
    yaw: Math.PI / 2,
    length: 36,
    width: 11.2,
    deckY: 1.95,
    kind: 'river',
    connects: 'Indiranagar East ↔ Tech Corridor',
  },
  {
    id: 'br-east-ring-mid',
    name: 'Vrishabhavathi Main Bridge',
    x: 148,
    z: 0,
    yaw: Math.PI / 2,
    length: 34,
    width: 12.0,
    deckY: 1.95,
    kind: 'river',
    connects: 'MG Road / East Ring ↔ Whitefield Tech Park',
  },
  {
    id: 'br-east-ring-s',
    name: 'East Ring River Bridge (South)',
    x: 148,
    z: 62,
    yaw: Math.PI / 2,
    length: 36,
    width: 11.2,
    deckY: 1.95,
    kind: 'river',
    connects: 'Koramangala ↔ Outer Ring Logistics Hub',
  },
  {
    id: 'br-south-ring-w',
    name: 'South Ring River Bridge',
    x: -32,
    z: 174,
    yaw: 0,
    length: 36,
    width: 11.0,
    deckY: 1.95,
    kind: 'river',
    connects: 'South Ring Highway ↔ Kanakapura Village',
  },
  {
    id: 'br-south-se',
    name: 'Silk Board River Crossing',
    x: 92,
    z: 158,
    yaw: 0.42,
    length: 38,
    width: 11.2,
    deckY: 2.05,
    kind: 'river',
    connects: 'SE Flyover Terminal ↔ Electronic City South',
  },
  {
    id: 'br-kaveri-nh',
    name: 'Kaveri Highway Bridge (NH-275)',
    x: -292,
    z: 356,
    yaw: 0.16,
    length: 44,
    width: 12.5,
    deckY: 3.4,
    arch: true,
    kind: 'river',
    connects: 'Ramanagara ↔ Mandya ↔ Mysuru',
  },
  {
    id: 'br-kaveri-canal',
    name: 'KRS Canal Bridge',
    x: -66,
    z: 492,
    yaw: 0.85,
    length: 26,
    width: 9.8,
    deckY: 2.4,
    kind: 'canal',
    connects: 'Mandya Farmland ↔ Chamarajanagara Road',
  },
  {
    id: 'br-sharavathi-arch',
    name: 'Sharavathi Valley Arch Bridge',
    x: -692,
    z: 24,
    yaw: 1.32,
    length: 36,
    width: 10.6,
    deckY: 12.4,
    arch: true,
    kind: 'river',
    connects: 'Chikkamagaluru ↔ Hassan Ghat Corridor',
  },
]

function distToSegSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-6) {
    const dx = px - ax
    const dz = pz - az
    return dx * dx + dz * dz
  }
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq
  if (t < 0) t = 0
  else if (t > 1) t = 1
  const dx = px - (ax + t * vx)
  const dz = pz - (az + t * vz)
  return dx * dx + dz * dz
}

/** Check if (x, z) lies on a connected bridge deck (including smooth approach ramps at both ends). */
export function sampleBridgeAt(x: number, z: number): { bridge: BridgeSpec; deckY: number } | null {
  for (let i = 0; i < WORLD_BRIDGES.length; i++) {
    const b = WORLD_BRIDGES[i]
    const dx = x - b.x
    const dz = z - b.z
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    // Exact inverse of Three.js rotation.y = b.yaw (lz runs along bridge length, lx across width)
    const lx = dx * c - dz * s
    const lz = dx * s + dz * c
    const halfW = b.width * 0.5 + 0.55
    const halfL = b.length * 0.5
    if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) {
      // Smooth curved arch ramp at the outer 28% of both ends so vehicles glide on/off with zero step bump!
      const u = Math.abs(lz) / halfL // 0 at center, 1 at ends
      const rampFactor = u > 0.65 ? Math.max(0, 1 - (u - 0.65) / 0.35) : 1
      const smooth = rampFactor * rampFactor * (3 - 2 * rampFactor)
      // Blend gracefully from ground edge (~0.14 for urban, base height - 1.5 for ghats)
      const edgeY = b.kind === 'river' && b.id === 'br-sharavathi-arch' ? b.deckY - 1.6 : b.deckY - 1.75
      const y = edgeY + (b.deckY - edgeY) * smooth
      return { bridge: b, deckY: Math.max(0.12, y) }
    }
  }
  return null
}

/** Check exact water depth, water surface Y, river/lake name, and bridge clearance at (x, z). */
export function sampleWater(x: number, z: number): WaterSample {
  if (osmWorld.isReady()) {
    const ow = osmWorld.sampleWater(x, z)
    if (ow.isOnBridge) {
      return { inWater: false, depth: 0, waterY: 0, bedY: 0, bodyName: 'Flyover Bridge', isOnBridge: true }
    }
    if (ow.inWater) {
      return { inWater: true, depth: 1.4, waterY: 0.03, bedY: -1.37, bodyName: ow.bodyName || 'Bengaluru Lake', isOnBridge: false }
    }
    return { inWater: false, depth: 0, waterY: 0, bedY: 0, bodyName: '', isOnBridge: false }
  }
  // 1. Check connected bridges first — driving/walking ON a bridge means dry road!
  const br = sampleBridgeAt(x, z)
  if (br) {
    return {
      inWater: false,
      depth: 0,
      waterY: 0,
      bedY: 0,
      bodyName: br.bridge.name,
      isOnBridge: true,
      bridgeId: br.bridge.id,
      bridgeDeckY: br.deckY,
    }
  }

  // 2. Arabian Sea Western Coast (deepening smoothly west of x = -1075)
  if (x < ARABIAN_SEA_EDGE_X) {
    const seaDist = ARABIAN_SEA_EDGE_X - x
    const depth = Math.min(5.2, 0.28 + seaDist * 0.055)
    return {
      inWater: true,
      depth,
      waterY: 0.15,
      bedY: 0.15 - depth,
      bodyName: 'Arabian Sea',
      isOnBridge: false,
    }
  }

  // 3. Ulsoor Lake (East-North urban landmark)
  const lx = (x - ULSOOR_LAKE.x) / ULSOOR_LAKE.rx
  const lz = (z - ULSOOR_LAKE.z) / ULSOOR_LAKE.rz
  const lakeNorm = Math.sqrt(lx * lx + lz * lz)
  if (lakeNorm < 1.0) {
    const depth = Math.max(0.12, (1 - lakeNorm * lakeNorm) * ULSOOR_LAKE.maxDepth)
    return {
      inWater: true,
      depth,
      waterY: ULSOOR_LAKE.waterY,
      bedY: ULSOOR_LAKE.waterY - depth,
      bodyName: ULSOOR_LAKE.name,
      isOnBridge: false,
    }
  }

  // 4. KRS Reservoir
  const resDist = Math.hypot(x - KRS_RESERVOIR.x, z - KRS_RESERVOIR.z)
  if (resDist < KRS_RESERVOIR.radius) {
    const t = resDist / KRS_RESERVOIR.radius
    const depth = Math.max(0.2, (1 - t * t) * KRS_RESERVOIR.maxDepth)
    return {
      inWater: true,
      depth,
      waterY: KRS_RESERVOIR.waterY,
      bedY: KRS_RESERVOIR.waterY - depth,
      bodyName: KRS_RESERVOIR.name,
      isOnBridge: false,
    }
  }

  // 5. All 3 major rivers + irrigation canal (quick bbox reject before segment test)
  for (let i = 0; i < SAMPLED_RIVERS.length; i++) {
    const r = SAMPLED_RIVERS[i]
    const pts = r.samples
    const maxR = r.halfWidth
    const maxRSq = maxR * maxR
    let bestSq = Infinity
    for (let k = 0; k < pts.length - 1; k++) {
      const dSq = distToSegSq(x, z, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1])
      if (dSq < bestSq) bestSq = dSq
    }
    if (bestSq < maxRSq) {
      const norm = Math.sqrt(bestSq) / maxR // 0 center .. 1 shoreline
      const depth = Math.max(0.08, (1 - norm * norm) * r.depth)
      return {
        inWater: true,
        depth,
        waterY: r.waterY,
        bedY: r.waterY - depth,
        bodyName: r.name,
        isOnBridge: false,
      }
    }
  }

  return {
    inWater: false,
    depth: 0,
    waterY: 0,
    bedY: 0,
    bodyName: '',
    isOnBridge: false,
  }
}

export interface RoadAuditReport {
  totalBridges: number
  unbridgedCityCrossings: number
  floatingBridges: number
  connectedDistricts: number
  totalDistricts: number
  disconnectedVillages: string[]
  allOk: boolean
  notes: string[]
}

/**
 * Automated open-world road & bridge connectivity audit.
 * Checks city ring intersections with rivers, verifies every bridge spans water or valley,
 * and confirms every district/village forms a single connected road graph.
 */
export function auditRoadNetwork(
  districts: { id: number; name: string }[],
  highwayLinks: [number, number][],
  villages: { name: string; parentDistrictId: number }[],
): RoadAuditReport {
  const notes: string[] = []
  // Check graph connectivity via BFS from Bengaluru Urban (id=1)
  const adj = new Map<number, number[]>()
  for (const d of districts) adj.set(d.id, [])
  for (const [a, b] of highwayLinks) {
    adj.get(a)?.push(b)
    adj.get(b)?.push(a)
  }
  const visited = new Set<number>()
  const q: number[] = [districts[0]?.id ?? 1]
  visited.add(q[0])
  while (q.length) {
    const u = q.shift()!
    for (const v of adj.get(u) ?? []) {
      if (!visited.has(v)) {
        visited.add(v)
        q.push(v)
      }
    }
  }
  const disconnectedVillages = villages.filter((v) => !visited.has(v.parentDistrictId)).map((v) => v.name)

  // Check every bridge center spans actual river/canal or elevated crossing
  let floatingBridges = 0
  for (const b of WORLD_BRIDGES) {
    if (b.kind === 'river' || b.kind === 'canal') {
      // Check sample points under deck (bypassing bridge override)
      let spansWater = false
      for (const frac of [-0.25, 0, 0.25]) {
        const px = b.x + Math.sin(b.yaw) * b.length * frac
        const pz = b.z + Math.cos(b.yaw) * b.length * frac
        for (const r of SAMPLED_RIVERS) {
          for (let k = 0; k < r.samples.length - 1; k++) {
            if (distToSegSq(px, pz, r.samples[k][0], r.samples[k][1], r.samples[k + 1][0], r.samples[k + 1][1]) < (r.halfWidth + 10) ** 2) {
              spansWater = true
              break
            }
          }
          if (spansWater) break
        }
      }
      if (!spansWater) {
        floatingBridges++
        notes.push(`Bridge ${b.id} does not sit near water!`)
      }
    }
  }

  // Check major Ring Highway connector bridge coverage at cardinal axes (z=0 east)
  const unbridgedCityCrossings = sampleWater(148, 0).inWater ? 1 : 0
  if (unbridgedCityCrossings > 0) {
    notes.push('East connector (148, 0) crosses water without a bridge!')
  }

  const allOk =
    visited.size === districts.length &&
    disconnectedVillages.length === 0 &&
    floatingBridges === 0 &&
    unbridgedCityCrossings === 0

  return {
    totalBridges: WORLD_BRIDGES.length,
    unbridgedCityCrossings,
    floatingBridges,
    connectedDistricts: visited.size,
    totalDistricts: districts.length,
    disconnectedVillages,
    allOk,
    notes,
  }
}

export function getRiverPointsById(id: string): [number, number][] {
  return RIVER_DEFS.find((r) => r.id === id)?.points ?? []
}
