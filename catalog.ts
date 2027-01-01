import type { EngineKind } from './audio'

export type VehicleCategory = 'auto' | 'bike' | 'car' | 'bus'
export type JobId = 'Auto' | 'BikeTaxi' | 'CarTaxi' | 'Bus' | 'Free'

export interface VehicleDef {
  id: string
  name: string
  subtitle: string
  category: VehicleCategory
  price: number
  seats: number
  engineKind: EngineKind
  glbKey?: 'auto' | 'car_hatchback' | 'car_taxi' | 'modern' | 'city' | 'sleeper'
  customKey?: 'motorcycle' | 'scooter'
  baseTop: number // m/s
  baseAcc: number // m/s^2
  baseTurn: number // rad/s
  baseBrake: number // multiplier
  length: number
  width: number
  height: number
  fppHeight: number
  fppOffsetZ: number
  tppBack: number
  tppHigh: number
  fareMultiplier: number
  taxiTier?: 'Mini' | 'Sedan' | 'Prime'
  defaultColor: string
}

export const PAINT_OPTIONS = [
  { id: 'stock', label: 'Factory', hex: '#ffffff' },
  { id: 'emerald', label: 'Emerald', hex: '#059669' },
  { id: 'amber', label: 'Mango', hex: '#f59e0b' },
  { id: 'crimson', label: 'Crimson', hex: '#dc2626' },
  { id: 'royal', label: 'Royal Blue', hex: '#2563eb' },
] as const

export const VEHICLE_CATALOG: VehicleDef[] = [
  {
    id: 'auto',
    name: 'Namma Auto',
    subtitle: 'Classic Bengaluru 3-Wheeler',
    category: 'auto',
    price: 0,
    seats: 3,
    engineKind: 'auto',
    glbKey: 'auto',
    baseTop: 15,
    baseAcc: 6.4,
    baseTurn: 2.65,
    baseBrake: 2.4,
    length: 2.75,
    width: 1.35,
    height: 2.03,
    fppHeight: 1.62,
    fppOffsetZ: 0.56,
    tppBack: 7.4,
    tppHigh: 3.7,
    fareMultiplier: 1.0,
    defaultColor: '#facc15',
  },
  {
    id: 'auto2',
    name: 'AUTO 2',
    subtitle: 'Upgraded 3-Wheeler · Glass Windshield',
    category: 'auto',
    price: 0,
    seats: 3,
    engineKind: 'auto',
    glbKey: 'auto',
    baseTop: 16,
    baseAcc: 6.6,
    baseTurn: 2.65,
    baseBrake: 2.45,
    length: 2.75,
    width: 1.16,
    height: 2.28,
    fppHeight: 1.62,
    fppOffsetZ: -0.02,
    tppBack: 7.4,
    tppHigh: 3.9,
    fareMultiplier: 1.05,
    defaultColor: '#d97706',
  },
  {
    id: 'scooter',
    name: 'City Scooter',
    subtitle: 'Agile Commuter Scooter',
    category: 'bike',
    price: 140,
    seats: 1,
    engineKind: 'bike',
    customKey: 'scooter',
    baseTop: 18,
    baseAcc: 7.8,
    baseTurn: 3.1,
    baseBrake: 2.8,
    length: 2.02,
    width: 0.75,
    height: 1.98,
    fppHeight: 1.52,
    fppOffsetZ: 0.44,
    tppBack: 6.0,
    tppHigh: 2.9,
    fareMultiplier: 1.15,
    defaultColor: '#0d9488',
  },
  {
    id: 'motorcycle',
    name: 'Bengaluru Moto',
    subtitle: 'Sporty Bike Taxi Cruiser',
    category: 'bike',
    price: 220,
    seats: 1,
    engineKind: 'bike',
    customKey: 'motorcycle',
    baseTop: 23,
    baseAcc: 9.8,
    baseTurn: 3.0,
    baseBrake: 3.1,
    length: 2.18,
    width: 0.8,
    height: 1.92,
    fppHeight: 1.5,
    fppOffsetZ: 0.46,
    tppBack: 6.2,
    tppHigh: 2.9,
    fareMultiplier: 1.35,
    defaultColor: '#b91c1c',
  },
  {
    id: 'hatchback',
    name: 'City Hatchback',
    subtitle: 'Mini Cab · Compact & Nimble',
    category: 'car',
    price: 420,
    seats: 4,
    engineKind: 'car',
    glbKey: 'car_hatchback',
    baseTop: 22,
    baseAcc: 7.5,
    baseTurn: 2.35,
    baseBrake: 2.7,
    length: 4.0,
    width: 2.08,
    height: 1.88,
    fppHeight: 1.38,
    fppOffsetZ: 0.52,
    tppBack: 9.5,
    tppHigh: 4.2,
    fareMultiplier: 1.4,
    taxiTier: 'Mini',
    defaultColor: '#e2e8f0',
  },
  {
    id: 'taxi',
    name: 'Classic City Cab',
    subtitle: 'Sedan Cab · Trusted Daily Ride',
    category: 'car',
    price: 680,
    seats: 4,
    engineKind: 'car',
    glbKey: 'car_taxi',
    baseTop: 24,
    baseAcc: 8.2,
    baseTurn: 2.3,
    baseBrake: 2.9,
    length: 4.45,
    width: 1.99,
    height: 2.11,
    fppHeight: 1.42,
    fppOffsetZ: 0.58,
    tppBack: 10.2,
    tppHigh: 4.4,
    fareMultiplier: 1.75,
    taxiTier: 'Sedan',
    defaultColor: '#fbbf24',
  },
  {
    id: 'modern',
    name: 'Executive Prime',
    subtitle: 'Prime Cab · Luxury City & Highway',
    category: 'car',
    price: 1150,
    seats: 4,
    engineKind: 'car',
    glbKey: 'modern',
    baseTop: 28,
    baseAcc: 10.0,
    baseTurn: 2.45,
    baseBrake: 3.25,
    length: 4.7,
    width: 2.09,
    height: 1.52,
    fppHeight: 1.24,
    fppOffsetZ: 0.62,
    tppBack: 10.6,
    tppHigh: 4.4,
    fareMultiplier: 2.35,
    taxiTier: 'Prime',
    defaultColor: '#cbd5e1',
  },
  {
    id: 'citybus',
    name: 'Namma City Bus',
    subtitle: 'High-Capacity Urban Route Bus',
    category: 'bus',
    price: 1650,
    seats: 42,
    engineKind: 'bus',
    glbKey: 'city',
    baseTop: 18,
    baseAcc: 4.5,
    baseTurn: 1.48,
    baseBrake: 2.1,
    length: 10.2,
    width: 3.27,
    height: 3.85,
    fppHeight: 2.48,
    fppOffsetZ: 3.85,
    tppBack: 18.5,
    tppHigh: 7.4,
    fareMultiplier: 2.8,
    defaultColor: '#0284c7',
  },
  {
    id: 'sleeper',
    name: 'Highway Coach',
    subtitle: 'Express Sleeper & Hill Route Coach',
    category: 'bus',
    price: 2400,
    seats: 36,
    engineKind: 'bus',
    glbKey: 'sleeper',
    baseTop: 21,
    baseAcc: 5.1,
    baseTurn: 1.4,
    baseBrake: 2.35,
    length: 11.2,
    width: 3.04,
    height: 4.44,
    fppHeight: 2.72,
    fppOffsetZ: 4.25,
    tppBack: 20.5,
    tppHigh: 8.2,
    fareMultiplier: 3.5,
    defaultColor: '#1e3a8a',
  },
]

export interface VehicleState {
  engineLv: number // 1..5
  handlingLv: number // 1..5
  brakesLv: number // 1..5
  paint: string // hex or 'stock'
  damage: number // 0..100
  /** Optional custom max speed limit in km/h (20..350). When unset, uses realistic default speed. */
  maxSpeedKmh?: number
}

export interface GarageSave {
  owned: string[]
  selectedId: string
  states: Record<string, VehicleState>
  jobs: Record<'Auto' | 'BikeTaxi' | 'CarTaxi' | 'Bus', { trips: number; earned: number }>
}

export const DEFAULT_VEHICLE_STATE: VehicleState = {
  engineLv: 1,
  handlingLv: 1,
  brakesLv: 1,
  paint: 'stock',
  damage: 0,
}

export const DEFAULT_GARAGE: GarageSave = {
  owned: ['auto', 'auto2'],
  selectedId: 'auto',
  states: {
    auto: { ...DEFAULT_VEHICLE_STATE },
    auto2: { ...DEFAULT_VEHICLE_STATE },
  },
  jobs: {
    Auto: { trips: 0, earned: 0 },
    BikeTaxi: { trips: 0, earned: 0 },
    CarTaxi: { trips: 0, earned: 0 },
    Bus: { trips: 0, earned: 0 },
  },
}

export const UPGRADE_COST = (currentLv: number) => 80 + currentLv * 65

export function getVehicleDef(id: string): VehicleDef {
  return VEHICLE_CATALOG.find((v) => v.id === id) ?? VEHICLE_CATALOG[0]
}

export function getVehicleStats(def: VehicleDef, st: VehicleState) {
  const defaultTopMs = def.baseTop + (st.engineLv - 1) * 1.65
  const top =
    typeof st.maxSpeedKmh === 'number' && Number.isFinite(st.maxSpeedKmh)
      ? Math.max(20, Math.min(350, st.maxSpeedKmh)) / 3.6
      : defaultTopMs
  return {
    top,
    acc: def.baseAcc + (st.engineLv - 1) * 0.9,
    turn: def.baseTurn + (st.handlingLv - 1) * 0.22,
    brake: def.baseBrake + (st.brakesLv - 1) * 0.45,
  }
}

export const JOB_META: {
  id: Exclude<JobId, 'Free'>
  title: string
  desc: string
  category: VehicleCategory
  badge: string
}[] = [
  {
    id: 'Auto',
    title: 'Auto Rickshaw Driver',
    desc: 'Quick inner-city passenger hops with fast bonus payouts.',
    category: 'auto',
    badge: 'Auto',
  },
  {
    id: 'BikeTaxi',
    title: 'Bike Taxi Driver',
    desc: 'Zip through traffic on a scooter or motorcycle for express fares.',
    category: 'bike',
    badge: 'Bike',
  },
  {
    id: 'CarTaxi',
    title: 'Car Taxi Driver',
    desc: 'City, Highway & Village trips across Mini, Sedan & Prime tiers.',
    category: 'car',
    badge: 'Car',
  },
  {
    id: 'Bus',
    title: 'Bus Driver',
    desc: '4-stop urban & Ring Highway routes with high passenger payouts.',
    category: 'bus',
    badge: 'Bus',
  },
]
