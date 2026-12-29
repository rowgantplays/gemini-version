import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { getRoadElevation } from './worldTerrain'
import { sampleBridgeAt, sampleWater } from './waterPhysics'
import { osmWorld } from './src/modules/osmWorldState'

/** Half-size of the complete interconnected Karnataka open world (2800m × 2800m playable). */
export const KARNATAKA_LIMIT = 1360

export type KarnatakaDivision = 'Bengaluru' | 'Mysuru' | 'Belagavi' | 'Kalaburagi'
export type KarnatakaBiome = 'metro' | 'plateau' | 'malnad' | 'ghats' | 'coastal' | 'north_plains'

export interface KarnatakaDistrict {
  id: number
  code: string
  name: string
  hq: string
  division: KarnatakaDivision
  biome: KarnatakaBiome
  x: number
  z: number
  radius: number
  landmark: string
  color: string
  hasHeritage?: boolean
}

/**
 * Official, verified, duplicate-free list of ALL 31 Districts of Karnataka.
 * Note: Replaces duplicate "Bengaluru?" with the official 31st district: Chamarajanagara.
 * Layout follows real geographic compass orientation:
 *   West (-x) = Arabian Sea Coast & Western Ghats
 *   East (+x) = Andhra / Telangana border
 *   North (-z) = Bidar / Kalaburagi / Vijayapura
 *   South (+z) = Mysuru / Chamarajanagara / Kodagu
 */
export const KARNATAKA_DISTRICTS: KarnatakaDistrict[] = [
  // Bengaluru Division (9) — Major cities sized ~half of Bengaluru (radius 64-76 vs BLR 140)
  { id: 1, code: 'BLR', name: 'Bengaluru Urban', hq: 'Bengaluru', division: 'Bengaluru', biome: 'metro', x: 0, z: 0, radius: 140, landmark: 'Vidhana Soudha Hub', color: '#f59e0b' },
  { id: 2, code: 'BRU', name: 'Bengaluru Rural', hq: 'Devanahalli', division: 'Bengaluru', biome: 'plateau', x: 160, z: -265, radius: 66, landmark: 'KIA Airport Corridor', color: '#fbbf24' },
  { id: 3, code: 'RMN', name: 'Ramanagara', hq: 'Ramanagara', division: 'Bengaluru', biome: 'plateau', x: -165, z: 245, radius: 64, landmark: 'Silk & Granite Hills', color: '#eab308' },
  { id: 4, code: 'CBP', name: 'Chikkaballapura', hq: 'Chikkaballapura', division: 'Bengaluru', biome: 'plateau', x: 265, z: -435, radius: 64, landmark: 'Nandi Foothills', color: '#a3e635' },
  { id: 5, code: 'KLR', name: 'Kolar', hq: 'Kolar', division: 'Bengaluru', biome: 'plateau', x: 465, z: -155, radius: 66, landmark: 'KGF Gold Fields', color: '#facc15' },
  { id: 6, code: 'TMK', name: 'Tumakuru', hq: 'Tumakuru', division: 'Bengaluru', biome: 'plateau', x: -185, z: -285, radius: 72, landmark: 'Siddaganga Hills', color: '#84cc16' },
  { id: 7, code: 'CTA', name: 'Chitradurga', hq: 'Chitradurga', division: 'Bengaluru', biome: 'plateau', x: -245, z: -565, radius: 68, landmark: 'Seven-Wall Fort', color: '#ca8a04', hasHeritage: true },
  { id: 8, code: 'DVG', name: 'Davanagere', hq: 'Davanagere', division: 'Bengaluru', biome: 'plateau', x: -455, z: -525, radius: 70, landmark: 'Benne Dosa Town', color: '#d97706' },
  { id: 9, code: 'SMG', name: 'Shivamogga', hq: 'Shivamogga', division: 'Bengaluru', biome: 'malnad', x: -695, z: -325, radius: 72, landmark: 'Jog Falls Gateway', color: '#10b981' },

  // Mysuru Division (8)
  { id: 10, code: 'MYS', name: 'Mysuru', hq: 'Mysuru', division: 'Mysuru', biome: 'plateau', x: -335, z: 545, radius: 76, landmark: 'Royal Palace City', color: '#f97316', hasHeritage: true },
  { id: 11, code: 'MND', name: 'Mandya', hq: 'Mandya', division: 'Mysuru', biome: 'plateau', x: -285, z: 375, radius: 64, landmark: 'Sugar & KRS Dam', color: '#22c55e' },
  { id: 12, code: 'CMR', name: 'Chamarajanagara', hq: 'Chamarajanagara', division: 'Mysuru', biome: 'malnad', x: -135, z: 795, radius: 64, landmark: 'BR Hills Forest', color: '#15803d' },
  { id: 13, code: 'HSN', name: 'Hassan', hq: 'Hassan', division: 'Mysuru', biome: 'malnad', x: -535, z: 185, radius: 68, landmark: 'Belur Halebidu', color: '#34d399', hasHeritage: true },
  { id: 14, code: 'CKM', name: 'Chikkamagaluru', hq: 'Chikkamagaluru', division: 'Mysuru', biome: 'ghats', x: -725, z: -55, radius: 66, landmark: 'Coffee Highlands', color: '#059669' },
  { id: 15, code: 'KDG', name: 'Kodagu', hq: 'Madikeri', division: 'Mysuru', biome: 'ghats', x: -705, z: 485, radius: 64, landmark: 'Coorg Mist Peaks', color: '#047857' },
  { id: 16, code: 'DK', name: 'Dakshina Kannada', hq: 'Mangaluru', division: 'Mysuru', biome: 'coastal', x: -975, z: 265, radius: 74, landmark: 'Arabian Sea Port', color: '#0284c7' },
  { id: 17, code: 'UDP', name: 'Udupi', hq: 'Udupi', division: 'Mysuru', biome: 'coastal', x: -995, z: -35, radius: 68, landmark: 'Malpe Coastal Hub', color: '#0ea5e9' },

  // Belagavi Division (7)
  { id: 18, code: 'UK', name: 'Uttara Kannada', hq: 'Karwar', division: 'Belagavi', biome: 'coastal', x: -985, z: -425, radius: 70, landmark: 'Karwar Bay & Ghats', color: '#06b6d4' },
  { id: 19, code: 'DWD', name: 'Dharwad', hq: 'Hubballi-Dharwad', division: 'Belagavi', biome: 'plateau', x: -675, z: -765, radius: 74, landmark: 'Twin Commercial Hub', color: '#3b82f6' },
  { id: 20, code: 'GDG', name: 'Gadag', hq: 'Gadag', division: 'Belagavi', biome: 'north_plains', x: -425, z: -835, radius: 62, landmark: 'Trikuteshwara Town', color: '#60a5fa' },
  { id: 21, code: 'HVR', name: 'Haveri', hq: 'Haveri', division: 'Belagavi', biome: 'plateau', x: -625, z: -615, radius: 64, landmark: 'Cardamom & Byadgi', color: '#2563eb' },
  { id: 22, code: 'BGM', name: 'Belagavi', hq: 'Belagavi', division: 'Belagavi', biome: 'ghats', x: -825, z: -985, radius: 74, landmark: 'Suvarna Vidhana Soudha', color: '#1d4ed8', hasHeritage: true },
  { id: 23, code: 'BGK', name: 'Bagalkote', hq: 'Bagalkote', division: 'Belagavi', biome: 'north_plains', x: -395, z: -1025, radius: 64, landmark: 'Badami Cave Temples', color: '#6366f1', hasHeritage: true },
  { id: 24, code: 'VJP', name: 'Vijayapura', hq: 'Vijayapura', division: 'Belagavi', biome: 'north_plains', x: -165, z: -1165, radius: 72, landmark: 'Gol Gumbaz Dome', color: '#818cf8', hasHeritage: true },

  // Kalaburagi Division (7)
  { id: 25, code: 'BLY', name: 'Ballari', hq: 'Ballari', division: 'Kalaburagi', biome: 'north_plains', x: 185, z: -685, radius: 70, landmark: 'Steel & Fort City', color: '#f43f5e', hasHeritage: true },
  { id: 26, code: 'VJN', name: 'Vijayanagara', hq: 'Hosapete', division: 'Kalaburagi', biome: 'north_plains', x: -85, z: -765, radius: 68, landmark: 'Hampi Stone Ruins', color: '#e11d48', hasHeritage: true },
  { id: 27, code: 'KPL', name: 'Koppal', hq: 'Koppal', division: 'Kalaburagi', biome: 'north_plains', x: -165, z: -935, radius: 62, landmark: 'Tungabhadra Valley', color: '#fb7185' },
  { id: 28, code: 'RCR', name: 'Raichur', hq: 'Raichur', division: 'Kalaburagi', biome: 'north_plains', x: 255, z: -915, radius: 66, landmark: 'Doab Fort Town', color: '#ec4899', hasHeritage: true },
  { id: 29, code: 'YDG', name: 'Yadgir', hq: 'Yadgir', division: 'Kalaburagi', biome: 'north_plains', x: 465, z: -1025, radius: 62, landmark: 'Bhima River Plains', color: '#d946ef' },
  { id: 30, code: 'KLB', name: 'Kalaburagi', hq: 'Kalaburagi', division: 'Kalaburagi', biome: 'north_plains', x: 355, z: -1165, radius: 72, landmark: 'Kalyana Hub City', color: '#a855f7', hasHeritage: true },
  { id: 31, code: 'BDR', name: 'Bidar', hq: 'Bidar', division: 'Kalaburagi', biome: 'north_plains', x: 655, z: -1195, radius: 66, landmark: 'Bidar Fort Crown', color: '#9333ea', hasHeritage: true },
]

export interface RuralVillage {
  name: string
  x: number
  z: number
  parentDistrictId: number
}

/** 24 Small Rural Towns & Villages connected to district headquarters via village roads. */
export const KARNATAKA_VILLAGES: RuralVillage[] = [
  { name: 'Channapatna', x: -225, z: 315, parentDistrictId: 3 },
  { name: 'Nanjangud', x: -285, z: 665, parentDistrictId: 10 },
  { name: 'Srirangapatna', x: -305, z: 465, parentDistrictId: 11 },
  { name: 'Gundlupete', x: -215, z: 895, parentDistrictId: 12 },
  { name: 'Bangarapet', x: 545, z: -85, parentDistrictId: 5 },
  { name: 'Malur', x: 345, z: -85, parentDistrictId: 5 },
  { name: 'Doddaballapura', x: 35, z: -315, parentDistrictId: 2 },
  { name: 'Sira', x: -225, z: -425, parentDistrictId: 6 },
  { name: 'Belur', x: -615, z: 95, parentDistrictId: 13 },
  { name: 'Sakleshpur', x: -655, z: 225, parentDistrictId: 13 },
  { name: 'Sringeri', x: -825, z: -145, parentDistrictId: 14 },
  { name: 'Kushalnagar', x: -605, z: 435, parentDistrictId: 15 },
  { name: 'Puttur', x: -885, z: 375, parentDistrictId: 16 },
  { name: 'Kundapura', x: -1015, z: -195, parentDistrictId: 17 },
  { name: 'Gokarna', x: -1025, z: -335, parentDistrictId: 18 },
  { name: 'Sagara', x: -795, z: -425, parentDistrictId: 9 },
  { name: 'Harihara', x: -535, z: -575, parentDistrictId: 8 },
  { name: 'Gokak', x: -735, z: -1075, parentDistrictId: 22 },
  { name: 'Badami', x: -315, z: -1055, parentDistrictId: 23 },
  { name: 'Indi', x: -65, z: -1245, parentDistrictId: 24 },
  { name: 'Hampi', x: -25, z: -825, parentDistrictId: 26 },
  { name: 'Sindhanur', x: 95, z: -865, parentDistrictId: 28 },
  { name: 'Shorapur', x: 385, z: -1075, parentDistrictId: 29 },
  { name: 'Basavakalyan', x: 545, z: -1235, parentDistrictId: 31 },
]

/** Interconnected State & National Highway pairs linking all 31 districts cleanly. */
export const HIGHWAY_LINKS: [number, number][] = [
  // Central radial spokes from Bengaluru Urban (1)
  [1, 2], [1, 3], [1, 5], [1, 6], [1, 13],
  // East & North-East
  [2, 4], [4, 5], [4, 25],
  // Mysuru / South corridor (NH-275 & NH-766)
  [3, 11], [11, 10], [10, 12], [10, 15], [10, 13],
  // NH-48 Spine (Bengaluru -> Tumakuru -> Chitradurga -> Davanagere -> Haveri -> Dharwad -> Belagavi)
  [6, 7], [7, 8], [8, 21], [21, 19], [19, 22],
  // Malnad & Western Ghats
  [13, 14], [14, 9], [9, 8], [14, 15], [15, 16], [13, 16], [9, 18],
  // Coastal Arabian Sea Highway (NH-66)
  [16, 17], [17, 18], [18, 22], [18, 19],
  // North Karnataka & Kalyana Karnataka Network
  [7, 25], [25, 26], [26, 27], [27, 20], [20, 19],
  [20, 23], [22, 23], [23, 24], [27, 28], [25, 28],
  [28, 29], [29, 30], [24, 30], [30, 31],
]

export type RoadLaneTier = '6lane' | '4lane' | '2lane'

export interface RoadSegment2D {
  ax: number
  az: number
  bx: number
  bz: number
  isRural: boolean
  isGhat: boolean
  laneTier: RoadLaneTier
  halfWidth: number
  curveAmp: number
  curveFreq: number
  curvePhase: number
}

const byId = new Map(KARNATAKA_DISTRICTS.map((d) => [d.id, d]))
const GHAT_PAIRS = new Set(['13-16', '15-16', '14-15', '14-9', '9-18', '18-22', '18-19', '13-14'])
// National 6-Lane Expressways (22.4m wide, dual 3-lane carriageways + concrete median divider)
const SIX_LANE_PAIRS = new Set([
  '1-2', '1-3', '1-5', '1-6', '1-13',
  '2-4', '4-5',
  '3-11', '10-11', '10-12',
  '6-7', '7-8', '8-21', '19-21', '19-22',
  '16-17', '24-30', '30-31',
])

export const ALL_ROAD_SEGMENTS: RoadSegment2D[] = [
  ...HIGHWAY_LINKS.map(([aId, bId], idx): RoadSegment2D => {
    const a = byId.get(aId)!
    const b = byId.get(bId)!
    const key = aId < bId ? `${aId}-${bId}` : `${bId}-${aId}`
    const isGhat = GHAT_PAIRS.has(key)
    const isSixLane = !isGhat && SIX_LANE_PAIRS.has(key)
    const laneTier: RoadLaneTier = isSixLane ? '6lane' : '4lane'
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    return {
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      isRural: false,
      isGhat,
      laneTier,
      halfWidth: isSixLane ? 11.2 : 7.4,
      // Western Ghats get dramatic hairpin switchbacks; expressways get sweeping gentle curves
      curveAmp: isGhat ? Math.min(34, len * 0.14) : isSixLane ? Math.min(12, len * 0.035) : Math.min(18, len * 0.055),
      curveFreq: isGhat ? 3.0 : 1.0,
      curvePhase: (idx % 2 === 0 ? 1 : -1) * Math.PI * 0.0,
    }
  }),
  ...KARNATAKA_VILLAGES.map((v, idx): RoadSegment2D => {
    const parent = byId.get(v.parentDistrictId)!
    return {
      ax: v.x,
      az: v.z,
      bx: parent.x,
      bz: parent.z,
      isRural: true,
      isGhat: false,
      laneTier: '2lane',
      halfWidth: 3.8,
      curveAmp: 6 + (idx % 4) * 2.5,
      curveFreq: 1.5,
      curvePhase: idx * 0.7,
    }
  }),
]

/** Sample the true 2D curved centerline of any highway, ghat pass, or rural village road. */
export function sampleRoadCenter(s: RoadSegment2D, t: number): [number, number] {
  const dx = s.bx - s.ax
  const dz = s.bz - s.az
  const len = Math.hypot(dx, dz) || 1
  const nx = -dz / len
  const nz = dx / len
  // Fade curve cleanly to 0 at town junctions so roads connect seamlessly
  const envelope = Math.sin(t * Math.PI)
  const offset = Math.sin(t * Math.PI * s.curveFreq + s.curvePhase) * s.curveAmp * envelope
  return [s.ax + dx * t + nx * offset, s.az + dz * t + nz * offset]
}

/** Fast point-to-segment distance helper. */
function distToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az)
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq
  if (t < 0) t = 0
  else if (t > 1) t = 1
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz))
}

/** Find the current Karnataka district for HUD / missions. */
export function getNearestDistrict(x: number, z: number): KarnatakaDistrict {
  if (Math.abs(x) <= 220 && Math.abs(z) <= 220) return KARNATAKA_DISTRICTS[0]
  let best = KARNATAKA_DISTRICTS[0]
  let bestD = Infinity
  for (let i = 0; i < KARNATAKA_DISTRICTS.length; i++) {
    const d = KARNATAKA_DISTRICTS[i]
    const dist = Math.hypot(x - d.x, z - d.z)
    if (dist < bestD) {
      bestD = dist
      best = d
    }
  }
  return best
}

/** Natural terrain height outside the core Bengaluru Urban ring (±240). */
export function getKarnatakaRawHeight(x: number, z: number): number {
  const maxAbs = Math.max(Math.abs(x), Math.abs(z))
  if (maxAbs <= 235) return 0

  // Smooth Arabian Sea flat coastal plain on the far West
  if (x < -1080) return -0.8
  const coastBlend = Math.max(0, Math.min(1, (x + 1080) / 140))

  // Western Ghats ridge (runs North-South along x ≈ -830..-680)
  const ghatDist = Math.abs(x + 760 + Math.sin(z * 0.0045) * 45)
  const ghatHeight =
    Math.exp(-Math.pow(ghatDist / 135, 2)) * (26 + Math.sin(z * 0.012) * 8 + Math.cos(x * 0.018) * 5)

  // Deccan gentle rolling plateau & hills
  const roll =
    Math.sin(x * 0.0065) * Math.cos(z * 0.0072) * 6.5 +
    Math.cos((x + z) * 0.004) * 4.5 +
    3.5

  // Smoothly rise away from Bengaluru Urban core
  const coreFade = Math.max(0, Math.min(1, (maxAbs - 235) / 120))
  let h = (ghatHeight + Math.max(0, roll)) * coreFade * coastBlend

  // Flatten under every District HQ town
  for (let i = 1; i < KARNATAKA_DISTRICTS.length; i++) {
    const d = KARNATAKA_DISTRICTS[i]
    const dist = Math.hypot(x - d.x, z - d.z)
    const flatR = d.radius * 0.72
    if (dist < d.radius) {
      const t = Math.max(0, (dist - flatR) / (d.radius - flatR))
      const baseTownH = d.biome === 'ghats' ? 8 : d.biome === 'malnad' ? 4 : d.biome === 'coastal' ? 0.5 : 1.5
      h = baseTownH * (1 - t * t) + h * (t * t)
    }
  }

  // Flatten under small rural villages
  for (let i = 0; i < KARNATAKA_VILLAGES.length; i++) {
    const v = KARNATAKA_VILLAGES[i]
    const dist = Math.hypot(x - v.x, z - v.z)
    if (dist < 28) {
      const t = Math.max(0, (dist - 16) / 12)
      h = h * (t * t) + 1.2 * (1 - t * t)
    }
  }

  return Math.max(-0.5, h)
}

/** Check proximity to any curved Karnataka 6-lane expressway, 4-lane highway, ghat pass, or 2-lane rural road. */
export function distanceToKarnatakaRoad(
  x: number,
  z: number,
): { dist: number; isRural: boolean; isGhat: boolean; laneTier: RoadLaneTier; halfWidth: number } {
  let best = Infinity
  let rural = false
  let ghat = false
  let laneTier: RoadLaneTier = '4lane'
  let halfWidth = 7.4
  for (let i = 0; i < ALL_ROAD_SEGMENTS.length; i++) {
    const s = ALL_ROAD_SEGMENTS[i]
    // Quick bounding-box reject before sampling curves
    const pad = s.curveAmp + s.halfWidth + 10
    if (
      x < Math.min(s.ax, s.bx) - pad ||
      x > Math.max(s.ax, s.bx) + pad ||
      z < Math.min(s.az, s.bz) - pad ||
      z > Math.max(s.az, s.bz) + pad
    ) {
      continue
    }
    const samples = s.isGhat ? 10 : 5
    let [px, pz] = sampleRoadCenter(s, 0)
    for (let k = 1; k <= samples; k++) {
      const [nx, nz] = sampleRoadCenter(s, k / samples)
      const d = distToSeg(x, z, px, pz, nx, nz)
      if (d < best) {
        best = d
        rural = s.isRural
        ghat = s.isGhat
        laneTier = s.laneTier
        halfWidth = s.halfWidth
      }
      px = nx
      pz = nz
    }
  }
  return { dist: best, isRural: rural, isGhat: ghat, laneTier, halfWidth }
}

export type SurfaceType = 'city' | 'highway' | 'rural' | 'offroad'
export interface RoadCondition {
  surface: SurfaceType
  bumpY: number
  roughness: number
  potholeHit: number // 0..1 impulse strength when hitting a deterministic pothole
  isGhat: boolean
}

/** Deterministic road surface undulations, potholes, cracks & gravel roughness shared by physics & camera. */
export function getRoadCondition(x: number, z: number): RoadCondition {
  const potholeCell = Math.sin(x * 0.43 + z * 0.29) * Math.cos(x * 0.19 - z * 0.37)

  // Real-scale Bengaluru OSM map: always classify paved road surface from OSM data
  // (previously fell through to legacy Karnataka segments beyond ±232m, turning real
  // city roads into 'offroad' with 3x drag and collapsing speed to 11–25 km/h!).
  if (osmWorld.isReady()) {
    const s = osmWorld.sampleSurface(x, z)
    if (s.onRoad) {
      const isHighway = s.roadClass === 'motorway' || s.roadClass === 'trunk' || s.roadClass === 'primary'
      const bump = Math.sin(x * 0.18) * Math.cos(z * 0.18) * (isHighway ? 0.008 : 0.011)
      return {
        surface: isHighway ? 'highway' : 'city',
        bumpY: bump,
        roughness: isHighway ? 0.14 : 0.18,
        potholeHit: 0,
        isGhat: false,
      }
    }
    // Wide junctions, kerb aprons & lane shoulders within 12m of road center remain paved urban surface
    if (s.distFromCenter < 12) {
      return { surface: 'city', bumpY: 0, roughness: 0.22, potholeHit: 0, isGhat: false }
    }
    // Genuinely off paved roads (parks / empty lots far from streets)
    const bump = Math.sin(x * 0.42) * Math.cos(z * 0.39) * 0.045
    return { surface: 'offroad', bumpY: bump, roughness: 0.65, potholeHit: 0, isGhat: false }
  }

  if (Math.abs(x) <= 232 && Math.abs(z) <= 232) {
    // Inner Bengaluru city streets: subtle asphalt undulation + rare potholes
    const hit = potholeCell > 0.89 ? (potholeCell - 0.89) / 0.11 : 0
    const bump = Math.sin(x * 0.21) * Math.cos(z * 0.19) * 0.014 - hit * 0.045
    return { surface: 'city', bumpY: bump, roughness: 0.18, potholeHit: hit * 0.55, isGhat: false }
  }
  const r = distanceToKarnatakaRoad(x, z)
  if (r.dist < r.halfWidth + 0.6) {
    if (r.isRural) {
      const hit = potholeCell > 0.72 ? (potholeCell - 0.72) / 0.28 : 0
      const bump =
        Math.sin(x * 0.36 + z * 0.25) * 0.055 +
        Math.cos(x * 0.75 - z * 0.62) * 0.025 -
        hit * 0.085
      return { surface: 'rural', bumpY: bump, roughness: 0.82, potholeHit: hit * 0.9, isGhat: false }
    }
    const hit = potholeCell > 0.88 ? (potholeCell - 0.88) / 0.12 : 0
    const bump = Math.sin(x * 0.14) * Math.cos(z * 0.15) * (r.laneTier === '6lane' ? 0.012 : 0.022) - hit * 0.04
    return {
      surface: 'highway',
      bumpY: bump,
      roughness: r.isGhat ? 0.38 : r.laneTier === '6lane' ? 0.16 : 0.24,
      potholeHit: hit * 0.5,
      isGhat: r.isGhat,
    }
  }
  // Offroad fields / hills / mud verges
  const bump = Math.sin(x * 0.52) * Math.cos(z * 0.48) * 0.09
  return { surface: 'offroad', bumpY: bump, roughness: 1.0, potholeHit: 0, isGhat: false }
}

/** Unified drivable surface elevation across ALL of Bengaluru Urban + Karnataka State (bridges, bumps, water beds). */
export function getKarnatakaSurfaceY(x: number, z: number): number {
  if (osmWorld.isReady()) {
    return osmWorld.sampleSurface(x, z).elevationY
  }
  // Always honor connected bridge decks FIRST so vehicles glide smoothly over rivers/canals
  const br = sampleBridgeAt(x, z)
  if (br) return br.deckY

  // When inside a water body off a bridge, return the submerged bed elevation
  const water = sampleWater(x, z)
  if (water.inWater) {
    return water.bedY
  }

  if (Math.abs(x) <= 232 && Math.abs(z) <= 232) {
    return getRoadElevation(x, z)
  }
  const h = getKarnatakaRawHeight(x, z)
  const r = distanceToKarnatakaRoad(x, z)
  const cond = getRoadCondition(x, z)
  if (r.dist < r.halfWidth + 1.0) {
    return Math.max(0.18, h + (r.laneTier === '6lane' ? 0.18 : 0.14) + cond.bumpY * 0.5)
  }
  return Math.max(0.08, h + 0.08 + cond.bumpY * 0.4)
}

/** Build a single low-draw-call curved ribbon mesh for a specific road lane tier (6-lane, 4-lane, or 2-lane). */
export function createTieredRoadsGeo(laneTier: RoadLaneTier): BufferGeometry {
  const segs = ALL_ROAD_SEGMENTS.filter((s) => s.laneTier === laneTier)
  const isRural = laneTier === '2lane'
  const isSixLane = laneTier === '6lane'
  const halfW = isSixLane ? 11.2 : isRural ? 3.8 : 7.4
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const up = new Vector3(0, 1, 0)
  const dir = new Vector3()
  const right = new Vector3()
  let vertBase = 0

  for (const s of segs) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az)
    const steps = s.isGhat ? Math.max(24, Math.min(48, Math.ceil(len / 12))) : Math.max(12, Math.min(34, Math.ceil(len / 18)))

    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const [cx, cz] = sampleRoadCenter(s, t)
      const [nx, nz] = sampleRoadCenter(s, Math.min(1, t + 0.015))
      const [px, pz] = sampleRoadCenter(s, Math.max(0, t - 0.015))
      dir.set(nx - px, 0, nz - pz).normalize()
      right.crossVectors(dir, up).normalize()

      const baseRaw = getKarnatakaRawHeight(cx, cz)
      const crown = isRural ? 0.04 : isSixLane ? 0.1 : 0.08
      const undul = isRural ? Math.sin(t * 28 + s.curvePhase) * 0.04 : 0
      const cy = baseRaw + (isRural ? 0.22 : isSixLane ? 0.34 : 0.29) + undul
      const yLift = Math.abs(cx) < 134 && Math.abs(cz) < 134 ? -0.55 : cy

      positions.push(cx - right.x * halfW, yLift - (isRural ? 0.03 : 0.05), cz - right.z * halfW)
      positions.push(cx, yLift + crown, cz)
      positions.push(cx + right.x * halfW, yLift - (isRural ? 0.03 : 0.05), cz + right.z * halfW)
      const vCoord = t * (len * (isRural ? 0.085 : isSixLane ? 0.038 : 0.055))
      uvs.push(0, vCoord, 0.5, vCoord, 1, vCoord)
    }

    for (let i = 0; i < steps; i++) {
      const a = vertBase + i * 3
      indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3)
      indices.push(a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
    }
    vertBase += (steps + 1) * 3
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Raised concrete central median barrier along all 6-lane expressways. */
export function createSixLaneMedianGeo(): BufferGeometry {
  const segs = ALL_ROAD_SEGMENTS.filter((s) => s.laneTier === '6lane')
  const positions: number[] = []
  const indices: number[] = []
  const up = new Vector3(0, 1, 0)
  const dir = new Vector3()
  const right = new Vector3()
  const hw = 0.52
  const mh = 0.58
  let base = 0

  for (const s of segs) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az)
    const steps = Math.max(10, Math.min(30, Math.ceil(len / 22)))
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const [cx, cz] = sampleRoadCenter(s, t)
      const [nx, nz] = sampleRoadCenter(s, Math.min(1, t + 0.02))
      const [px, pz] = sampleRoadCenter(s, Math.max(0, t - 0.02))
      dir.set(nx - px, 0, nz - pz).normalize()
      right.crossVectors(dir, up).normalize()
      const baseRaw = getKarnatakaRawHeight(cx, cz)
      const hidden = Math.abs(cx) < 142 && Math.abs(cz) < 142
      const y0 = hidden ? -2 : baseRaw + 0.34
      positions.push(cx - right.x * hw, y0, cz - right.z * hw)
      positions.push(cx - right.x * (hw * 0.65), y0 + mh, cz - right.z * (hw * 0.65))
      positions.push(cx + right.x * (hw * 0.65), y0 + mh, cz + right.z * (hw * 0.65))
      positions.push(cx + right.x * hw, y0, cz + right.z * hw)
    }
    for (let i = 0; i < steps; i++) {
      const a = base + i * 4
      indices.push(a, a + 1, a + 4, a + 1, a + 5, a + 4)
      indices.push(a + 1, a + 2, a + 5, a + 2, a + 6, a + 5)
      indices.push(a + 2, a + 3, a + 6, a + 3, a + 7, a + 6)
    }
    base += (steps + 1) * 4
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Legacy wrapper kept for backward compatibility. */
export function createStateRoadsGeo(isRural: boolean): BufferGeometry {
  return createTieredRoadsGeo(isRural ? '2lane' : '4lane')
}

/** Audit the entire connected Karnataka road graph across all 31 cities & 24 villages. */
export function auditKarnatakaRoadGraph(): {
  cities: number
  villages: number
  sixLane: number
  fourLane: number
  twoLane: number
  reachableCityPairs: number
  totalCityPairs: number
  disconnectedSegments: number
  allCitiesConnected: boolean
} {
  const adj = new Map<number, number[]>()
  for (const d of KARNATAKA_DISTRICTS) adj.set(d.id, [])
  for (const [a, b] of HIGHWAY_LINKS) {
    adj.get(a)!.push(b)
    adj.get(b)!.push(a)
  }
  let reachablePairs = 0
  const n = KARNATAKA_DISTRICTS.length
  for (const start of KARNATAKA_DISTRICTS) {
    const seen = new Set<number>([start.id])
    const q = [start.id]
    while (q.length) {
      const u = q.shift()!
      for (const v of adj.get(u) ?? []) {
        if (!seen.has(v)) {
          seen.add(v)
          q.push(v)
        }
      }
    }
    reachablePairs += seen.size
  }
  const disconnectedVillages = KARNATAKA_VILLAGES.filter((v) => !byId.has(v.parentDistrictId)).length
  const sixLane = ALL_ROAD_SEGMENTS.filter((s) => s.laneTier === '6lane').length
  const fourLane = ALL_ROAD_SEGMENTS.filter((s) => s.laneTier === '4lane').length
  const twoLane = ALL_ROAD_SEGMENTS.filter((s) => s.laneTier === '2lane').length
  return {
    cities: n,
    villages: KARNATAKA_VILLAGES.length,
    sixLane,
    fourLane,
    twoLane,
    reachableCityPairs: reachablePairs,
    totalCityPairs: n * n,
    disconnectedSegments: disconnectedVillages + (n * n - reachablePairs),
    allCitiesConnected: reachablePairs === n * n && disconnectedVillages === 0,
  }
}

export interface RoadPropPlacement {
  x: number
  y: number
  z: number
  rotY: number
}

/** Precompute Karnataka highway double-arm median streetlights, milestones & ghat guardrails along curved roads. */
export function buildHighwayProps(): {
  lamps: RoadPropPlacement[]
  milestones: RoadPropPlacement[]
  guardrails: RoadPropPlacement[]
  bridgePiers: RoadPropPlacement[]
} {
  const lamps: RoadPropPlacement[] = []
  const milestones: RoadPropPlacement[] = []
  const guardrails: RoadPropPlacement[] = []
  const bridgePiers: RoadPropPlacement[] = []

  for (const s of ALL_ROAD_SEGMENTS) {
    if (s.isRural) continue
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az)
    const count = Math.max(4, Math.floor(len / 58))
    for (let i = 1; i < count; i++) {
      const t = i / count
      const [cx, cz] = sampleRoadCenter(s, t)
      if (Math.abs(cx) < 165 && Math.abs(cz) < 165) continue
      const [nx, nz] = sampleRoadCenter(s, Math.min(1, t + 0.02))
      const yaw = Math.atan2(nx - cx, nz - cz)
      const h = getKarnatakaRawHeight(cx, cz)
      lamps.push({ x: cx, y: h + 0.25, z: cz, rotY: yaw + Math.PI / 2 })

      // Yellow-white NH milestone stones on alternate intervals
      if (i % 2 === 0) {
        const side = 7.4
        const rx = Math.cos(yaw) * side
        const rz = -Math.sin(yaw) * side
        milestones.push({ x: cx + rx, y: getKarnatakaRawHeight(cx + rx, cz + rz) + 0.1, z: cz + rz, rotY: yaw })
      }
    }

    // Ghat hairpin retaining barriers & safety reflectors
    if (s.isGhat) {
      const railSteps = Math.floor(len / 20)
      for (let i = 2; i < railSteps - 1; i++) {
        const t = i / railSteps
        const [cx, cz] = sampleRoadCenter(s, t)
        const [nx, nz] = sampleRoadCenter(s, Math.min(1, t + 0.02))
        const yaw = Math.atan2(nx - cx, nz - cz)
        const h = getKarnatakaRawHeight(cx, cz)
        for (const side of [-6.4, 6.4]) {
          const rx = Math.cos(yaw) * side
          const rz = -Math.sin(yaw) * side
          guardrails.push({ x: cx + rx, y: h + 0.55, z: cz + rz, rotY: yaw })
        }
        // Subtle elevated bridge pier visual support on steep valley spans
        if (i % 4 === 0 && h > 9) {
          bridgePiers.push({ x: cx, y: h - 3.6, z: cz, rotY: yaw })
        }
      }
    }
  }
  return { lamps, milestones, guardrails, bridgePiers }
}
