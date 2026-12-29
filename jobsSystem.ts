import type { VehicleCategory } from './catalog'
import type { P } from './gps'
import { route } from './gps'
import { KARNATAKA_DISTRICTS } from './karnatakaWorld'
import { findOsmRouteDetailed, snapToOsmRoad } from './src/modules/bengaluruRoadGraph'
import { osmWorld } from './src/modules/osmWorldState'
import {
  calculateBengaluruFare,
  recommendVehicleForDistance,
  type FareBreakdown,
} from './src/modules/fareSystem'

export type DispatchKind = 'BikeTaxi' | 'Auto' | 'CarTaxi' | 'Bus' | 'Delivery'

export interface ShopOutlet {
  id: string
  name: string
  category: 'chicken' | 'pizza' | 'burger' | 'bakery' | 'grocery' | 'biryani' | 'dessert' | 'supermarket'
  label: string
  area: string
  x: number // building position (beside road)
  z: number
  pickup: P // exact road coordinate for vehicle stop & GPS
  rot: number
  brandColor: string
  accentColor: string
  menu: string[]
  basePay: number
  prepSec: number
}

export interface CityBusStation {
  cityId: number
  cityCode: string
  cityName: string
  name: string
  at: P
  platforms: number
  parkingSlots: number
  amenities: string[]
  routeCodes: string[]
}

export interface BusRouteDef {
  code: string
  name: string
  destination: string
  headwaySec: number // ~120s (2 min game time)
  stops: { at: P; name: string; kind?: 'station' | 'market' | 'hospital' | 'residential' | 'hub' }[]
}

export interface DispatchOffer {
  id: string
  kind: DispatchKind
  title: string
  customer: string
  pickupName: string
  pickup: P
  dropoffName: string
  dropoff: P
  items?: string[]
  distanceM: number
  estDurationSec: number
  timeLimitSec?: number // food delivery countdown
  baseFare: number
  potentialTip: number
  routeCode?: string
  busStops?: { at: P; name: string }[]
  minLevel: number
  surgeLabel?: string
  recommendedNote?: string
  estimatedBreakdown?: FareBreakdown
}

export interface ActiveDispatchJob extends DispatchOffer {
  acceptedAt: number
  stage: 'to_pickup' | 'to_dropoff' | 'boarding' | 'exiting'
  timeLeftSec?: number
  waitingSec?: number
}

export interface TripRecord {
  id: string
  kind: DispatchKind
  title: string
  from: string
  to: string
  distanceM: number
  fare: number
  tip: number
  rating: number
  at: number
}

export interface DispatchSave {
  rating: number
  ratingCount: number
  totalCompleted: number
  todayDate: string
  todayEarned: number
  todayExpenses: number
  todayTrips: number
  history: TripRecord[]
}

export const DISPATCH_STORAGE_KEY = 'blr-dispatch-v1'

function todayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

export function createDefaultDispatchSave(): DispatchSave {
  return {
    rating: 4.6,
    ratingCount: 5,
    totalCompleted: 0,
    todayDate: todayKey(),
    todayEarned: 0,
    todayExpenses: 0,
    todayTrips: 0,
    history: [],
  }
}

export function loadDispatchSave(): DispatchSave {
  try {
    const raw = localStorage.getItem(DISPATCH_STORAGE_KEY)
    if (!raw) return createDefaultDispatchSave()
    const parsed = JSON.parse(raw) as Partial<DispatchSave>
    const d = createDefaultDispatchSave()
    const isSameDay = parsed.todayDate === d.todayDate
    return {
      rating: typeof parsed.rating === 'number' ? Math.max(1, Math.min(5, parsed.rating)) : d.rating,
      ratingCount: typeof parsed.ratingCount === 'number' ? parsed.ratingCount : d.ratingCount,
      totalCompleted: typeof parsed.totalCompleted === 'number' ? parsed.totalCompleted : 0,
      todayDate: d.todayDate,
      todayEarned: isSameDay && typeof parsed.todayEarned === 'number' ? parsed.todayEarned : 0,
      todayExpenses: isSameDay && typeof parsed.todayExpenses === 'number' ? parsed.todayExpenses : 0,
      todayTrips: isSameDay && typeof parsed.todayTrips === 'number' ? parsed.todayTrips : 0,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 25) : [],
    }
  } catch {
    return createDefaultDispatchSave()
  }
}

export function saveDispatchSave(save: DispatchSave): void {
  try {
    localStorage.setItem(DISPATCH_STORAGE_KEY, JSON.stringify(save))
  } catch {
    /* ignore storage quota */
  }
}

/** Driver rank 1..10 unlocking higher-paying routes, bulk orders & surge trips. */
export function getDriverLevel(save: DispatchSave): number {
  return Math.max(1, Math.min(10, 1 + Math.floor(save.totalCompleted / 3)))
}

/** Original fictional Bengaluru-style restaurants, bakeries & grocery stores. */
export const SHOP_OUTLETS: ShopOutlet[] = [
  {
    id: 'crispco',
    name: 'CrispCo Chicken',
    category: 'chicken',
    label: 'Fried Chicken',
    area: 'Koramangala',
    x: 40,
    z: 45.2,
    pickup: [40, 40],
    rot: Math.PI,
    brandColor: '#dc2626',
    accentColor: '#fef2f2',
    menu: ['Crispy 6pc Bucket', 'Spicy Wing Box', 'Masala Drumsticks + Cola', 'Family Feast Combo'],
    basePay: 55,
    prepSec: 65,
  },
  {
    id: 'slicecraft',
    name: 'SliceCraft Pizza',
    category: 'pizza',
    label: 'Wood-Fired Pizza',
    area: 'Indiranagar',
    x: 60,
    z: -25.2,
    pickup: [60, -20],
    rot: 0,
    brandColor: '#ea580c',
    accentColor: '#fff7ed',
    menu: ['Paneer Tikka Pizza', 'Margherita Large', 'Garlic Bread + Dip', 'Tandoori Duo Box'],
    basePay: 60,
    prepSec: 70,
  },
  {
    id: 'bunrush',
    name: 'BunRush Burgers',
    category: 'burger',
    label: 'Burgers & Fries',
    area: 'MG Road',
    x: -20,
    z: 5.2,
    pickup: [-20, 0],
    rot: Math.PI,
    brandColor: '#d97706',
    accentColor: '#1f2937',
    menu: ['Double Crunch Burger', 'Aloo Tikki Meal', 'Peri-Peri Fries + Shake', 'Midnight Smash Box'],
    basePay: 50,
    prepSec: 55,
  },
  {
    id: 'nammatiffin',
    name: 'Namma Tiffin Bakery',
    category: 'bakery',
    label: 'Bakery & Tiffin',
    area: 'Jayanagar',
    x: -60,
    z: 25.2,
    pickup: [-60, 20],
    rot: Math.PI,
    brandColor: '#15803d',
    accentColor: '#fef9c3',
    menu: ['Honey Cake + Puffs', 'Masala Dosa Pack', 'Filter Coffee & Bun Maska', 'Egg Puff Dozen'],
    basePay: 45,
    prepSec: 55,
  },
  {
    id: 'freshkart',
    name: 'FreshKart Mart',
    category: 'grocery',
    label: 'Grocery Store',
    area: 'Malleshwaram',
    x: -40,
    z: -45.2,
    pickup: [-40, -40],
    rot: 0,
    brandColor: '#0284c7',
    accentColor: '#e0f2fe',
    menu: ['Fresh Milk & Veggies', 'Rice 5kg + Dal Pack', 'Morning Breakfast Basket', 'Fruit & Essentials Bag'],
    basePay: 68,
    prepSec: 80,
  },
  {
    id: 'spicebay',
    name: 'SpiceBay Biryani',
    category: 'biryani',
    label: 'Biryani & Grill',
    area: 'HSR Layout',
    x: 40,
    z: 65.2,
    pickup: [40, 60],
    rot: Math.PI,
    brandColor: '#b45309',
    accentColor: '#fde68a',
    menu: ['Hyderabadi Dum Box', 'Kebab Platter', 'Paneer Pulao + Raita', 'Bucket Biryani (Serves 4)'],
    basePay: 62,
    prepSec: 75,
  },
  {
    id: 'frostcone',
    name: 'FrostCone Treats',
    category: 'dessert',
    label: 'Ice Cream & Cafe',
    area: 'Church Street',
    x: 20,
    z: -5.2,
    pickup: [20, 0],
    rot: 0,
    brandColor: '#db2777',
    accentColor: '#fdf2f8',
    menu: ['Belgian Sundae Cup', 'Mango Gelato Tub', 'Cold Brew + Waffle', 'Brownie Shake Duo'],
    basePay: 48,
    prepSec: 50,
  },
  {
    id: 'deccansuper',
    name: 'Deccan SuperMarket',
    category: 'supermarket',
    label: 'Supermarket',
    area: 'West Market',
    x: -80,
    z: 5.2,
    pickup: [-80, 0],
    rot: Math.PI,
    brandColor: '#0f766e',
    accentColor: '#ccfbf1',
    menu: ['Monthly Pantry Crate', 'Dairy & Bakery Bundle', 'Snacks & Beverages Box', 'Household Essentials'],
    basePay: 78,
    prepSec: 90,
  },
]

/**
 * EXACTLY ONE Main Bus Station per city across all 31 Karnataka cities.
 * Every station features multiple bus platforms/bays, parking, route boards & passenger facilities
 * connected directly to its city's road junction.
 */
export const CITY_BUS_STATIONS: CityBusStation[] = KARNATAKA_DISTRICTS.map((d) => {
  const isBlr = d.id === 1
  const isMajor = ['MYS', 'DWD', 'BGM', 'VJP', 'KLB', 'DK', 'TMK', 'DVG', 'SMG', 'BLY'].includes(d.code)
  const platforms = isBlr ? 6 : isMajor ? 4 : 3
  const parkingSlots = isBlr ? 14 : isMajor ? 8 : 5
  const stationAt: P = isBlr ? [0, -20] : [d.x, d.z]
  const stationName = isBlr ? 'Bengaluru Majestic Central' : `${d.hq} KSRTC Central`
  return {
    cityId: d.id,
    cityCode: d.code,
    cityName: d.hq,
    name: stationName,
    at: stationAt,
    platforms,
    parkingSlots,
    amenities: isBlr
      ? ['Waiting Hall', 'Ticket Counter', 'Restrooms', 'Food Court', 'EV Charging', 'Clock Tower']
      : isMajor
        ? ['Waiting Hall', 'Ticket Counter', 'Restrooms', 'Canteen', 'Live Route Board']
        : ['Covered Shelter', 'Ticket Counter', 'Seating', 'Route Board'],
    routeCodes: isBlr
      ? ['500-R', 'NH275-MYS', 'NH48-NW', 'NH75-COAST', 'NE-KLR']
      : d.division === 'Mysuru'
        ? ['NH275-MYS', 'NH75-COAST']
        : d.division === 'Belagavi'
          ? ['NH48-NW']
          : ['NE-KLR'],
  }
})

/**
 * Fixed BMTC City Bus Routes placed strictly on the REAL Bengaluru OpenStreetMap road network.
 * Every stop corresponds to an authentic Bengaluru landmark/bus stop inside `bengaluru_osm.json`.
 * Kept cleanly separate from Taxi/Auto/Bike Taxi on-demand booking mechanics.
 */
export const BUS_ROUTES: BusRouteDef[] = [
  {
    code: '315-E',
    name: 'Central MG Road Loop',
    destination: 'Shivajinagar Bus Station',
    headwaySec: 120,
    stops: [
      { at: [-206, -936], name: 'Shivajinagar Bus Station', kind: 'station' },
      { at: [522, -614], name: 'Commercial Street', kind: 'market' },
      { at: [858, -103], name: 'Manipal Center', kind: 'hub' },
      { at: [805, 90], name: 'MG Road', kind: 'market' },
      { at: [194, -59], name: 'MG Road Metro Station', kind: 'station' },
      { at: [-743, -428], name: 'Chinnaswamy Stadium', kind: 'hub' },
      { at: [-206, -936], name: 'Shivajinagar Bus Station', kind: 'station' },
    ],
  },
  {
    code: '335-S',
    name: 'Vidhana Soudha – Shanthinagar',
    destination: 'Vidhana Soudha',
    headwaySec: 120,
    stops: [
      { at: [-1627, -246], name: 'Vidhana Soudha', kind: 'hub' },
      { at: [-805, -663], name: 'Cubbon Park', kind: 'residential' },
      { at: [-330, -303], name: 'Anil Kumble Circle', kind: 'hub' },
      { at: [-937, 1265], name: 'Richmond Circle', kind: 'hub' },
      { at: [-429, 1620], name: 'Nanjappa Circle', kind: 'residential' },
      { at: [-2224, 1269], name: 'Town Hall', kind: 'market' },
      { at: [-1627, -246], name: 'Vidhana Soudha', kind: 'hub' },
    ],
  },
  {
    code: '201-R',
    name: 'Trinity – Hosmat – Richmond',
    destination: 'Ulsoor / Trinity Circle',
    headwaySec: 120,
    stops: [
      { at: [1302, -779], name: 'Ulsoor / Trinity Circle', kind: 'station' },
      { at: [618, -656], name: 'Dickenson Road', kind: 'residential' },
      { at: [858, -103], name: 'Manipal Center', kind: 'hub' },
      { at: [743, 569], name: 'Hosmat Hospital', kind: 'hospital' },
      { at: [646, 829], name: "D'Souza Circle", kind: 'hub' },
      { at: [-429, 1620], name: 'Nanjappa Circle', kind: 'residential' },
      { at: [1302, -779], name: 'Ulsoor / Trinity Circle', kind: 'station' },
    ],
  },
  {
    code: '402-N',
    name: 'Town Hall – Shivajinagar Ring',
    destination: 'Town Hall',
    headwaySec: 120,
    stops: [
      { at: [-2224, 1269], name: 'Town Hall', kind: 'market' },
      { at: [-2077, 454], name: 'St Marthas Hospital', kind: 'hospital' },
      { at: [-715, -639], name: 'Cubbon Park Metro Station', kind: 'station' },
      { at: [-206, -936], name: 'Shivajinagar Bus Station', kind: 'station' },
      { at: [-611, -1642], name: 'CSI Hospital', kind: 'hospital' },
      { at: [733, -1041], name: 'Naga Talkies', kind: 'market' },
      { at: [-2224, 1269], name: 'Town Hall', kind: 'market' },
    ],
  },
]

/** Compute live ETA seconds until the next bus arrives (~2-minute in-game headway). */
export function getNextBusArrivalSec(routeIdx: number, stopIdx: number, gameTimeSec: number): number {
  const r = BUS_ROUTES[routeIdx % BUS_ROUTES.length]
  const offset = (stopIdx * 23 + routeIdx * 47) % r.headwaySec
  const rem = r.headwaySec - ((Math.max(0, gameTimeSec) + offset) % r.headwaySec)
  return Math.max(0, Math.round(rem))
}

/** Valid road-snapped city & outskirts locations (zero unreachable/blocked targets!). */
export const CITY_LOCATIONS: { at: P; name: string }[] = [
  { at: [-80, -60], name: 'Malleshwaram North' },
  { at: [-40, -60], name: 'Sadashivanagar' },
  { at: [0, -60], name: 'Palace Grounds Gate' },
  { at: [40, -60], name: 'Frazer Town' },
  { at: [80, -60], name: 'Ulsoor East' },
  { at: [-60, -20], name: 'Race Course Road' },
  { at: [-20, -20], name: 'Cubbon Park West' },
  { at: [20, -20], name: 'Brigade Corner' },
  { at: [60, -20], name: 'Indiranagar Depot' },
  { at: [-80, 0], name: 'West Market Cross' },
  { at: [-60, 0], name: 'Jayanagar Central' },
  { at: [-20, 0], name: 'MG Road Plaza' },
  { at: [20, 0], name: 'Church Street' },
  { at: [60, 0], name: 'Domlur Signal' },
  { at: [80, 20], name: 'EGL Tech Gate' },
  { at: [-60, 20], name: 'Jayanagar 4th Block' },
  { at: [0, 20], name: 'Richmond Circle' },
  { at: [40, 40], name: 'Koramangala 4th Block' },
  { at: [-40, 40], name: 'Basavanagudi' },
  { at: [-80, 60], name: 'Banashankari Stage 2' },
  { at: [0, 60], name: 'BTM Water Tank' },
  { at: [40, 60], name: 'HSR Layout Sector 2' },
  { at: [80, 80], name: 'Silk Board Junction' },
  { at: [-40, 80], name: 'JP Nagar 3rd Phase' },
]

export const OUTSKIRT_LOCATIONS: { at: P; name: string }[] = [
  { at: [0, -136], name: 'North Ring Hub' },
  { at: [136, -20], name: 'East Highway Plaza' },
  { at: [136, 40], name: 'Whitefield Tech Park' },
  { at: [48, 136], name: 'SE Flyover Terminal' },
  { at: [-136, 20], name: 'West Market Hub' },
  { at: [-136, -60], name: 'Peenya Industrial Gate' },
  { at: [-32, 136], name: 'Kanakapura Road Entry' },
]

const CUSTOMERS = ['Asha R.', 'Ravi K.', 'Meena S.', 'Imran M.', 'Joseph D.', 'Lakshmi V.', 'Kavya N.', 'Arjun B.', 'Deepa P.', 'Vikram H.', 'Sneha G.', 'Karthik T.']

/** Measure actual connected road distance (uses real Bengaluru OSM graph when loaded). */
export function measureRouteDistance(a: P, b: P): number {
  const active = osmWorld.get()
  if (active) {
    const detailed = findOsmRouteDetailed(a[0], a[1], b[0], b[1], active.graph)
    if (detailed.found && detailed.distanceM > 0) {
      return Math.max(50, Math.round(detailed.distanceM))
    }
  }
  const pts = route(a, b)
  let sum = 0
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  }
  return Math.max(10, Math.round(sum))
}

function pickPair(
  poolA: { at: P; name: string }[],
  poolB: { at: P; name: string }[],
  minDist: number,
  maxDist: number,
  seed: number,
): { from: { at: P; name: string }; to: { at: P; name: string }; dist: number } {
  for (let attempt = 0; attempt < 28; attempt++) {
    const a = poolA[(seed * 7 + attempt * 11) % poolA.length]
    const b = poolB[(seed * 13 + attempt * 17 + 3) % poolB.length]
    if (a.name === b.name) continue
    const d = measureRouteDistance(a.at, b.at)
    if (d >= minDist && d <= maxDist) {
      return { from: a, to: b, dist: d }
    }
  }
  const fallbackA = poolA[seed % poolA.length]
  const fallbackB = poolB[(seed + 5) % poolB.length]
  return { from: fallbackA, to: fallbackB, dist: measureRouteDistance(fallbackA.at, fallbackB.at) }
}

function getOsmJobPools(): {
  pickups: { at: P; name: string }[]
  dropoffs: { at: P; name: string }[]
  foods: { at: P; name: string; label: string; area: string; menu: string[]; basePay: number; prepSec: number }[]
} | null {
  const active = osmWorld.get()
  if (!active) return null
  const sets = active.index.poiSets
  const snapPt = (x: number, z: number): P => {
    const s = snapToOsmRoad(x, z, active.graph, false)
    return [s.x, s.z]
  }
  const dedupe = (list: { at: P; name: string }[]) => {
    const seen = new Set<string>()
    return list.filter((item) => {
      const k = item.name.trim().toLowerCase()
      if (!k || seen.has(k)) return false
      seen.add(k)
      return true
    })
  }
  const pickups = dedupe([
    ...sets.pickupPoints.map((p) => ({ at: snapPt(p.x, p.z), name: p.name })),
    ...sets.transitStops.slice(0, 18).map((p) => ({ at: snapPt(p.x, p.z), name: p.name })),
  ])
  const dropoffs = dedupe([
    ...pickups,
    ...sets.transitStops.slice(0, 28).map((p) => ({ at: snapPt(p.x, p.z), name: p.name })),
    ...sets.hospitals.slice(0, 10).map((p) => ({ at: snapPt(p.x, p.z), name: p.name })),
    ...sets.colleges.slice(0, 10).map((p) => ({ at: snapPt(p.x, p.z), name: p.name })),
    ...sets.shops.slice(0, 12).map((p) => ({ at: snapPt(p.x, p.z), name: p.name })),
  ])
  const foods = (sets.restaurants.length > 0 ? sets.restaurants.slice(0, 18) : sets.shops.slice(0, 12)).map((r) => ({
    at: snapPt(r.x, r.z),
    name: r.name,
    label: r.sub ? r.sub.replace(/_/g, ' ') : 'Bengaluru Kitchen',
    area: 'Central Bengaluru',
    menu: ['Masala Dosa', 'Filter Coffee', 'Biryani Box', 'Idli Vada', 'Bun Maska', 'Gobi Manchurian'],
    basePay: 42,
    prepSec: 120,
  }))
  if (pickups.length < 3 || dropoffs.length < 4) return null
  return { pickups, dropoffs, foods }
}

/**
 * Find a verified, drivable, deduplicated OSM pickup→dropoff pair within the target distance band.
 * Never returns disconnected straight-line fallbacks or duplicate pairs.
 */
function pickVerifiedOsmPair(
  poolA: { at: P; name: string }[],
  poolB: { at: P; name: string }[],
  minDistM: number,
  maxDistM: number,
  seed: number,
  usedPairKeys: Set<string>,
): { from: { at: P; name: string }; to: { at: P; name: string }; distM: number } | null {
  const active = osmWorld.get()
  if (!active) return null
  let bestFallback: { from: { at: P; name: string }; to: { at: P; name: string }; distM: number; err: number } | null = null

  for (let attempt = 0; attempt < 42; attempt++) {
    const a = poolA[(seed * 7 + attempt * 11) % poolA.length]
    const b = poolB[(seed * 13 + attempt * 17 + 3) % poolB.length]
    if (!a || !b || a.name === b.name) continue
    const key = `${a.name}→${b.name}`
    if (usedPairKeys.has(key)) continue
    const crowdDist = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])
    if (crowdDist < 220) continue
    if (attempt < 26 && (crowdDist < minDistM * 0.45 || crowdDist > maxDistM * 1.15)) continue
    const res = findOsmRouteDetailed(a.at[0], a.at[1], b.at[0], b.at[1], active.graph)
    if (!res.found || res.distanceM < 250) continue
    const distM = Math.round(res.distanceM)
    if (distM >= minDistM && distM <= maxDistM) {
      usedPairKeys.add(key)
      return { from: a, to: b, distM }
    }
    const mid = (minDistM + maxDistM) * 0.5
    const err = Math.abs(distM - mid)
    if (!bestFallback || err < bestFallback.err) {
      bestFallback = { from: a, to: b, distM, err }
    }
  }
  if (bestFallback) {
    usedPairKeys.add(`${bestFallback.from.name}→${bestFallback.to.name}`)
    return { from: bestFallback.from, to: bestFallback.to, distM: bestFallback.distM }
  }
  return null
}

/** Generate live ride offers tailored to vehicle distance bands, verified OSM routing & realistic INR fares. */
export function generateRideOffers(level: number, seed = Math.floor(Date.now() / 15000)): DispatchOffer[] {
  const offers: DispatchOffer[] = []
  const surge = level >= 3 ? 1.15 : 1.0
  const osmPools = getOsmJobPools()
  if (osmPools) {
    const usedKeys = new Set<string>()
    const makeOsmOffer = (
      kind: 'BikeTaxi' | 'Auto' | 'CarTaxi',
      title: string,
      idx: number,
      minDistM: number,
      maxDistM: number,
      tip: number,
    ): DispatchOffer | null => {
      const pair = pickVerifiedOsmPair(osmPools.pickups, osmPools.dropoffs, minDistM, maxDistM, seed + idx * 9, usedKeys)
      if (!pair) return null
      const breakdown = calculateBengaluruFare({
        category: kind,
        distanceM: pair.distM,
        surgeMultiplier: surge,
      })
      const rec = recommendVehicleForDistance(pair.distM)
      return {
        id: `${kind.toLowerCase()}-osm-${seed}-${idx}`,
        kind,
        title,
        customer: CUSTOMERS[(seed + idx * 2) % CUSTOMERS.length],
        pickupName: pair.from.name,
        pickup: pair.from.at,
        dropoffName: pair.to.name,
        dropoff: pair.to.at,
        distanceM: pair.distM,
        estDurationSec: Math.round(pair.distM / (kind === 'CarTaxi' ? 9.5 : 7.8) + 28),
        baseFare: breakdown.subtotal,
        potentialTip: tip,
        minLevel: 1,
        surgeLabel: surge > 1 ? `Peak ×${surge.toFixed(2)}` : undefined,
        recommendedNote: rec.reason,
        estimatedBreakdown: breakdown,
      }
    }
    // Bike Taxi & Auto: primarily short practical rides (≤ 2.2 km)
    const specs: Array<['BikeTaxi' | 'Auto' | 'CarTaxi', string, number, number, number]> = [
      ['BikeTaxi', 'Bike Taxi · Quick Hop', 450, 1900, 18],
      ['BikeTaxi', 'Bike Taxi · Express', 600, 2100, 22],
      ['Auto', 'Auto Ride · Local Trip', 550, 2000, 25],
      ['Auto', 'Auto Ride · Meter+', 750, 2200, 30],
      // City Taxi: longer 2.6–5.5 km cross-Bengaluru rides
      ['CarTaxi', 'City Taxi · Bengaluru Ride', 2400, 4800, 45],
      ['CarTaxi', 'Prime Cab · Cross-City', 2800, 5800, 60],
    ]
    specs.forEach(([kind, title, minD, maxD, tip], idx) => {
      const offer = makeOsmOffer(kind, title, idx, minD, maxD, tip)
      if (offer) offers.push(offer)
    })
    if (offers.length > 0) return offers
  }

  // Fallback synthetic offers (only if OSM graph has not finished loading)
  for (let i = 0; i < 2; i++) {
    const pair = pickPair(CITY_LOCATIONS, CITY_LOCATIONS, 35, 95, seed + i * 3)
    const cust = CUSTOMERS[(seed + i * 2) % CUSTOMERS.length]
    const bd = calculateBengaluruFare({ category: 'BikeTaxi', distanceM: pair.dist * 10, surgeMultiplier: surge })
    offers.push({
      id: `bike-${seed}-${i}`,
      kind: 'BikeTaxi',
      title: 'Bike Taxi · Short Hop',
      customer: cust,
      pickupName: pair.from.name,
      pickup: pair.from.at,
      dropoffName: pair.to.name,
      dropoff: pair.to.at,
      distanceM: pair.dist,
      estDurationSec: Math.round(pair.dist / 8.5 + 14),
      baseFare: bd.subtotal,
      potentialTip: 15 + i * 5,
      minLevel: 1,
      surgeLabel: surge > 1 ? `Peak ×${surge.toFixed(2)}` : undefined,
      recommendedNote: 'Best for short rides (≤ 2 km)',
      estimatedBreakdown: bd,
    })
  }

  for (let i = 0; i < 2; i++) {
    const pair = pickPair(CITY_LOCATIONS, CITY_LOCATIONS, 75, 160, seed + 19 + i * 5)
    const cust = CUSTOMERS[(seed + 3 + i * 3) % CUSTOMERS.length]
    const bd = calculateBengaluruFare({ category: 'Auto', distanceM: pair.dist * 10, surgeMultiplier: surge })
    offers.push({
      id: `auto-${seed}-${i}`,
      kind: 'Auto',
      title: 'Auto Ride · Neighbourhood',
      customer: cust,
      pickupName: pair.from.name,
      pickup: pair.from.at,
      dropoffName: pair.to.name,
      dropoff: pair.to.at,
      distanceM: pair.dist,
      estDurationSec: Math.round(pair.dist / 7.2 + 20),
      baseFare: bd.subtotal,
      potentialTip: 25 + i * 10,
      minLevel: 1,
      surgeLabel: surge > 1 ? `Peak ×${surge.toFixed(2)}` : undefined,
      recommendedNote: 'Best for local rides (≤ 2 km)',
      estimatedBreakdown: bd,
    })
  }

  for (let i = 0; i < 2; i++) {
    const targetPool = i === 1 || level >= 2 ? OUTSKIRT_LOCATIONS : CITY_LOCATIONS
    const pair = pickPair(CITY_LOCATIONS, targetPool, 130, 320, seed + 41 + i * 7)
    const cust = CUSTOMERS[(seed + 6 + i * 2) % CUSTOMERS.length]
    const vipMult = i === 1 && level >= 4 ? 1.25 : surge
    const bd = calculateBengaluruFare({ category: 'CarTaxi', distanceM: pair.dist * 12, surgeMultiplier: vipMult })
    offers.push({
      id: `taxi-${seed}-${i}`,
      kind: 'CarTaxi',
      title: i === 1 ? 'Prime Taxi · Cross-City' : 'City Taxi · Long Trip',
      customer: cust,
      pickupName: pair.from.name,
      pickup: pair.from.at,
      dropoffName: pair.to.name,
      dropoff: pair.to.at,
      distanceM: pair.dist,
      estDurationSec: Math.round(pair.dist / 10.5 + 22),
      baseFare: bd.subtotal,
      potentialTip: 45 + (i === 1 ? 25 : 0),
      minLevel: i === 1 ? 2 : 1,
      surgeLabel: vipMult > 1 ? `Peak ×${vipMult.toFixed(2)}` : undefined,
      recommendedNote: 'Best for 3–5+ km city rides',
      estimatedBreakdown: bd,
    })
  }

  return offers
}

/** Generate live QuickBite food & grocery delivery orders from real Bengaluru OSM restaurants when loaded. */
export function generateFoodOrders(level: number, seed = Math.floor(Date.now() / 15000)): DispatchOffer[] {
  const osmPools = getOsmJobPools()
  if (osmPools && osmPools.foods.length > 0) {
    const usedKeys = new Set<string>()
    const out: DispatchOffer[] = []
    for (let i = 0; i < 4; i++) {
      const f = osmPools.foods[(seed * 3 + i * 2) % osmPools.foods.length]
      const pair = pickVerifiedOsmPair(
        [{ at: f.at, name: f.name }],
        osmPools.dropoffs,
        450,
        2400,
        seed + i * 13,
        usedKeys,
      )
      if (!pair) continue
      const bd = calculateBengaluruFare({
        category: 'Delivery',
        distanceM: pair.distM,
        surgeMultiplier: level >= 3 ? 1.15 : 1.0,
      })
      out.push({
        id: `food-osm-${seed}-${i}`,
        kind: 'Delivery',
        title: `${f.name} · ${f.label}`,
        customer: CUSTOMERS[(seed + 1 + i * 4) % CUSTOMERS.length],
        pickupName: f.name,
        pickup: pair.from.at,
        dropoffName: pair.to.name,
        dropoff: pair.to.at,
        items: [f.menu[(seed + i) % f.menu.length]],
        distanceM: pair.distM,
        estDurationSec: Math.round(pair.distM / 8 + 25),
        timeLimitSec: Math.round(f.prepSec + pair.distM / 5.5),
        baseFare: bd.subtotal,
        potentialTip: 28,
        minLevel: 1,
        recommendedNote: 'QuickBite 2-wheeler delivery',
        estimatedBreakdown: bd,
      })
    }
    if (out.length > 0) return out
  }
  const out: DispatchOffer[] = []
  for (let i = 0; i < 4; i++) {
    const shop = SHOP_OUTLETS[(seed * 3 + i * 2) % SHOP_OUTLETS.length]
    const pair = pickPair(
      [{ at: shop.pickup, name: shop.name }],
      CITY_LOCATIONS,
      40,
      shop.category === 'supermarket' || shop.category === 'grocery' ? 145 : 115,
      seed + 71 + i * 9,
    )
    const cust = CUSTOMERS[(seed + 1 + i * 4) % CUSTOMERS.length]
    const itemA = shop.menu[(seed + i) % shop.menu.length]
    const itemB = shop.menu[(seed + i + 1) % shop.menu.length]
    const bonusMult = level >= 3 ? 1.2 : 1.0
    const isBulk = shop.category === 'supermarket' || shop.category === 'grocery'
    out.push({
      id: `food-${seed}-${i}`,
      kind: 'Delivery',
      title: `${shop.name} · ${shop.label}`,
      customer: cust,
      pickupName: `${shop.name} (${shop.area})`,
      pickup: shop.pickup,
      dropoffName: pair.to.name,
      dropoff: pair.to.at,
      items: isBulk && level >= 2 ? [itemA, itemB] : [itemA],
      distanceM: pair.dist,
      estDurationSec: Math.round(pair.dist / 8 + 18),
      timeLimitSec: Math.round(shop.prepSec + pair.dist / 4.2),
      baseFare: Math.round((shop.basePay + pair.dist * 0.85) * bonusMult),
      potentialTip: isBulk ? 40 : 28,
      minLevel: isBulk ? 2 : 1,
      surgeLabel: isBulk ? 'Bulk Bonus' : level >= 3 ? 'Hot Order ×1.2' : undefined,
    })
  }
  return out
}

/** Build an ActiveDispatchJob from a fixed Bus Route (longest routes with return journey). */
export function buildBusDispatchJob(routeIdx: number): ActiveDispatchJob {
  const r = BUS_ROUTES[routeIdx % BUS_ROUTES.length]
  let totalDist = 0
  for (let i = 1; i < r.stops.length; i++) {
    totalDist += measureRouteDistance(r.stops[i - 1].at, r.stops[i].at)
  }
  return {
    id: `bus-${r.code}-${Date.now()}`,
    kind: 'Bus',
    title: `Route ${r.code} · ${r.name}`,
    customer: `${r.stops.length} Stops · Return`,
    pickupName: r.stops[0].name,
    pickup: r.stops[0].at,
    dropoffName: r.destination,
    dropoff: r.stops[r.stops.length - 1].at,
    distanceM: totalDist,
    estDurationSec: Math.round(totalDist / 7.5 + r.stops.length * 10),
    baseFare: 180 + r.stops.length * 42,
    potentialTip: 75,
    routeCode: r.code,
    busStops: r.stops,
    minLevel: 1,
    acceptedAt: Date.now(),
    stage: 'to_dropoff',
  }
}

export function getRecommendedCategory(kind: DispatchKind): VehicleCategory {
  if (kind === 'BikeTaxi' || kind === 'Delivery') return 'bike'
  if (kind === 'Auto') return 'auto'
  if (kind === 'CarTaxi') return 'car'
  return 'bus'
}

/**
 * STRICT job allocation matrix keyed by current vehicle category:
 * - bike: Bike Taxi + Food Delivery ONLY
 * - auto: Auto passenger rides ONLY
 * - car:  Taxi rides ONLY
 * - bus:  Bus passenger routes ONLY
 */
export function getCompatibleDispatchKinds(category: VehicleCategory): DispatchKind[] {
  if (category === 'bike') return ['BikeTaxi', 'Delivery']
  if (category === 'auto') return ['Auto']
  if (category === 'car') return ['CarTaxi']
  return ['Bus']
}

export function isOfferCompatible(category: VehicleCategory, kind: DispatchKind): boolean {
  return getCompatibleDispatchKinds(category).includes(kind)
}

export function filterOffersForVehicle(category: VehicleCategory, offers: DispatchOffer[]): DispatchOffer[] {
  const allowed = new Set(getCompatibleDispatchKinds(category))
  return offers.filter((o) => allowed.has(o.kind))
}

export function generateCompatibleAlertPool(
  category: VehicleCategory,
  level: number,
  seed: number,
): DispatchOffer[] {
  if (category === 'bike') {
    const pool = seed % 2 === 0 ? generateFoodOrders(level, seed) : generateRideOffers(level, seed)
    return filterOffersForVehicle('bike', pool)
  }
  if (category === 'auto') return filterOffersForVehicle('auto', generateRideOffers(level, seed))
  if (category === 'car') return filterOffersForVehicle('car', generateRideOffers(level, seed))
  return []
}

export function computeDeliveryRating(timeLeftSec: number, totalLimitSec: number, damageDelta: number): number {
  const ratio = totalLimitSec > 0 ? timeLeftSec / totalLimitSec : 0.5
  let stars = 3.6
  if (ratio > 0.35) stars += 1.2
  else if (ratio > 0.12) stars += 0.7
  else if (ratio < 0) stars -= 1.0
  if (damageDelta > 15) stars -= 0.7
  else if (damageDelta > 5) stars -= 0.3
  else stars += 0.2
  return Math.max(1, Math.min(5, Math.round(stars * 10) / 10))
}
