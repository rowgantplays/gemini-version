export type CompanyType =
  | 'auto_services'
  | 'bike_taxi'
  | 'car_taxi'
  | 'bus_transport'
  | 'cargo_logistics'
  | 'multi_transport'

export type FleetVehicleClass = 'auto' | 'bike' | 'car' | 'minibus' | 'bus' | 'van' | 'truck'

export type EmployeeRole =
  | 'auto_driver'
  | 'bike_rider'
  | 'taxi_driver'
  | 'bus_driver'
  | 'truck_driver'
  | 'mechanic'
  | 'office_manager'

export type ContractType =
  | 'passenger'
  | 'corporate'
  | 'airport'
  | 'school_bus'
  | 'city_bus'
  | 'goods_delivery'
  | 'warehouse'
  | 'long_distance'

export type AccountKind = 'personal_cash' | 'personal_bank' | 'company_bank'

export interface PlayerProfile {
  id: string
  playerCode: string
  username: string
  displayName: string
  email?: string
  avatarUrl?: string
  isGuest: boolean
  provider: 'local_guest' | 'supabase_guest' | 'email' | 'google'
  registeredAt: string
}

export const COMPANY_TYPES: { id: CompanyType; label: string; desc: string; setupCost: number }[] = [
  { id: 'auto_services', label: 'Auto Rickshaw Services', desc: 'Short city hops & metro feeder fleets.', setupCost: 350 },
  { id: 'bike_taxi', label: 'Bike Taxi Services', desc: 'Fast rush-hour express two-wheeler rides.', setupCost: 420 },
  { id: 'car_taxi', label: 'Car Taxi Services', desc: 'AC sedans, corporate cabs & airport drops.', setupCost: 650 },
  { id: 'bus_transport', label: 'Bus Transport', desc: 'City routes, school buses & intercity coaches.', setupCost: 900 },
  { id: 'cargo_logistics', label: 'Truck & Cargo Logistics', desc: 'Warehouse deliveries & freight contracts.', setupCost: 850 },
  { id: 'multi_transport', label: 'Multi-Transport Company', desc: 'Full-spectrum Bengaluru mobility empire.', setupCost: 1200 },
]

export const COMPANY_LOGOS = [
  { id: 'emerald_wheel', label: 'Emerald Wheel', bg: '#065f46', accent: '#fbbf24' },
  { id: 'royal_wing', label: 'Royal Wing', bg: '#1e3a8a', accent: '#38bdf8' },
  { id: 'saffron_express', label: 'Saffron Express', bg: '#9a3412', accent: '#fde047' },
  { id: 'metro_shield', label: 'Metro Shield', bg: '#3f3f46', accent: '#a3e635' },
  { id: 'deccan_star', label: 'Deccan Star', bg: '#581c87', accent: '#f472b6' },
  { id: 'namma_fleet', label: 'Namma Fleet', bg: '#14532d', accent: '#34d399' },
] as const

export interface FleetCatalogItem {
  id: string
  name: string
  vehicleClass: FleetVehicleClass
  price: number
  maintenanceCost: number
  baseEarnPerCycle: number
  distancePerCycle: number
  desc: string
}

export const FLEET_CATALOG: FleetCatalogItem[] = [
  { id: 'auto_std', name: 'Namma Auto CNG', vehicleClass: 'auto', price: 220, maintenanceCost: 18, baseEarnPerCycle: 52, distancePerCycle: 4.5, desc: 'Low upkeep city auto rickshaw.' },
  { id: 'bike_commuter', name: 'Commuter Motorcycle', vehicleClass: 'bike', price: 160, maintenanceCost: 12, baseEarnPerCycle: 42, distancePerCycle: 5.2, desc: 'Agile bike taxi for traffic.' },
  { id: 'car_hatch', name: 'City Hatchback Cab', vehicleClass: 'car', price: 540, maintenanceCost: 34, baseEarnPerCycle: 108, distancePerCycle: 8.6, desc: 'Reliable daily cab.' },
  { id: 'car_sedan', name: 'Executive Sedan Taxi', vehicleClass: 'car', price: 780, maintenanceCost: 48, baseEarnPerCycle: 155, distancePerCycle: 10.4, desc: 'Corporate & airport specialist.' },
  { id: 'van_delivery', name: 'City Delivery Van', vehicleClass: 'van', price: 690, maintenanceCost: 44, baseEarnPerCycle: 142, distancePerCycle: 11.0, desc: 'E-commerce & parcel runs.' },
  { id: 'minibus_shuttle', name: 'Tech Park Mini Bus', vehicleClass: 'minibus', price: 1120, maintenanceCost: 68, baseEarnPerCycle: 215, distancePerCycle: 13.5, desc: 'School & office shuttle.' },
  { id: 'bus_city', name: 'Bengaluru City Bus', vehicleClass: 'bus', price: 1580, maintenanceCost: 92, baseEarnPerCycle: 305, distancePerCycle: 16.0, desc: 'High-capacity arterial bus.' },
  { id: 'truck_cargo', name: 'Heavy Cargo Truck', vehicleClass: 'truck', price: 1450, maintenanceCost: 86, baseEarnPerCycle: 288, distancePerCycle: 18.5, desc: 'Warehouse & long-distance freight.' },
]

export interface CompanyVehicle {
  id: string
  catalogId: string
  name: string
  vehicleClass: FleetVehicleClass
  registrationNo: string
  purchasePrice: number
  condition: number // 0..100
  fuel: number // 0..100
  maintenanceCost: number
  assignedDriverId: string | null
  assignedRoute: string
  dailyEarnings: number
  totalDistanceKm: number
  status: 'idle' | 'active' | 'maintenance'
}

export interface EmployeeCandidate {
  id: string
  name: string
  role: EmployeeRole
  roleLabel: string
  avatarColor: string
  hireFee: number
  salary: number
  skill: number
  rating: number
}

export const EMPLOYEE_ROLE_LABELS: Record<EmployeeRole, string> = {
  auto_driver: 'Auto Driver',
  bike_rider: 'Bike Taxi Rider',
  taxi_driver: 'Taxi Driver',
  bus_driver: 'Bus Driver',
  truck_driver: 'Truck Driver',
  mechanic: 'Mechanic',
  office_manager: 'Office Manager',
}

export const EMPLOYEE_CANDIDATES: EmployeeCandidate[] = [
  { id: 'cand_ravi', name: 'Ravi Kumar', role: 'auto_driver', roleLabel: 'Auto Driver', avatarColor: '#d97706', hireFee: 120, salary: 18, skill: 4, rating: 4.5 },
  { id: 'cand_ananya', name: 'Ananya Rao', role: 'bike_rider', roleLabel: 'Bike Taxi Rider', avatarColor: '#0284c7', hireFee: 100, salary: 16, skill: 5, rating: 4.7 },
  { id: 'cand_karthik', name: 'Karthik Shetty', role: 'taxi_driver', roleLabel: 'Taxi Driver', avatarColor: '#059669', hireFee: 180, salary: 28, skill: 6, rating: 4.6 },
  { id: 'cand_farhan', name: 'Farhan Ali', role: 'bus_driver', roleLabel: 'Bus Driver', avatarColor: '#4f46e5', hireFee: 240, salary: 38, skill: 7, rating: 4.8 },
  { id: 'cand_manoj', name: 'Manoj Gowda', role: 'truck_driver', roleLabel: 'Truck Driver', avatarColor: '#b91c1c', hireFee: 230, salary: 36, skill: 6, rating: 4.4 },
  { id: 'cand_deepak', name: 'Deepak Nair', role: 'mechanic', roleLabel: 'Mechanic', avatarColor: '#475569', hireFee: 200, salary: 30, skill: 7, rating: 4.9 },
  { id: 'cand_meera', name: 'Meera Joshi', role: 'office_manager', roleLabel: 'Office Manager', avatarColor: '#9333ea', hireFee: 260, salary: 42, skill: 8, rating: 4.8 },
]

export interface CompanyEmployee {
  id: string
  name: string
  role: EmployeeRole
  avatarColor: string
  salary: number
  skill: number
  experience: number
  rating: number
  assignedVehicleId: string | null
  status: 'idle' | 'driving' | 'resting' | 'managing'
}

export interface CompanyContract {
  id: string
  type: ContractType
  title: string
  client: string
  requiredClass: FleetVehicleClass
  payout: number
  penalty: number
  durationSec: number
  remainingSec: number
  assignedVehicleId: string | null
  status: 'available' | 'active' | 'completed' | 'failed'
}

export const CONTRACT_TEMPLATES: Omit<CompanyContract, 'id' | 'remainingSec' | 'assignedVehicleId' | 'status'>[] = [
  { type: 'passenger', title: 'MG Road – Indiranagar Feeder', client: 'Metro Commuters', requiredClass: 'auto', payout: 140, penalty: 40, durationSec: 45 },
  { type: 'corporate', title: 'ITPL Evening Employee Shift', client: 'Infosys Park Vendor', requiredClass: 'car', payout: 360, penalty: 90, durationSec: 65 },
  { type: 'airport', title: 'KIA Airport VIP Pickup', client: 'Deccan Aviation Lounge', requiredClass: 'car', payout: 440, penalty: 120, durationSec: 60 },
  { type: 'school_bus', title: 'Morning School Shuttle', client: 'Vidya Public School', requiredClass: 'minibus', payout: 520, penalty: 140, durationSec: 75 },
  { type: 'city_bus', title: 'Majestic – Silk Board Route', client: 'City Transit Desk', requiredClass: 'bus', payout: 680, penalty: 180, durationSec: 80 },
  { type: 'goods_delivery', title: 'Fresh Market Parcel Drop', client: 'KR Bazaar Co-op', requiredClass: 'van', payout: 390, penalty: 100, durationSec: 60 },
  { type: 'warehouse', title: 'Whitefield Warehouse Transfer', client: 'Orion Supply Chain', requiredClass: 'truck', payout: 740, penalty: 200, durationSec: 85 },
  { type: 'long_distance', title: 'Hosur – Bengaluru Freight', client: 'Apex Logistics India', requiredClass: 'truck', payout: 960, penalty: 260, durationSec: 95 },
]

export interface FinancialTx {
  id: string
  account: AccountKind
  txType: 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'salary' | 'maintenance' | 'purchase' | 'sale' | 'penalty'
  amount: number
  description: string
  createdAt: string
}

export interface TripLog {
  id: string
  vehicleName: string
  driverName: string
  routeLabel: string
  distanceKm: number
  payout: number
  source: 'player' | 'ai_driver' | 'contract'
  createdAt: string
}

export interface TransportCompany {
  id: string
  companyCode: string
  name: string
  logoId: string
  type: CompanyType
  officeMode: 'rented' | 'owned'
  officeTier: number
  garageMode: 'rented' | 'owned'
  garageCapacity: number
  bankBalance: number
  reputation: number
  dailyRevenue: number
  monthlyRevenue: number
  operatingExpenses: number
  salaryExpenses: number
  maintenanceExpenses: number
  vehicles: CompanyVehicle[]
  employees: CompanyEmployee[]
  contracts: CompanyContract[]
  trips: TripLog[]
  createdAt: string
}

export interface CompanySave {
  personalBank: number
  company: TransportCompany | null
  transactions: FinancialTx[]
}

export const DEFAULT_COMPANY_SAVE: CompanySave = {
  personalBank: 2000,
  company: null,
  transactions: [],
}

export const ROUTES_BY_CLASS: Record<FleetVehicleClass, string[]> = {
  auto: ['Indiranagar ↔ MG Road', 'Jayanagar 4th Block Loop', 'Koramangala ↔ HSR'],
  bike: ['Silk Board Express', 'BTM ↔ Bellandur', 'Malleshwaram Sprint'],
  car: ['Whitefield Tech Run', 'KIA Airport Transfer', 'UB City ↔ Electronic City'],
  minibus: ['Hebbal School Run', 'Manyata Tech Shuttle', 'Yelahanka Corporate Loop'],
  bus: ['Majestic ↔ Silk Board', 'KR Market ↔ Whitefield', 'Banashankari ↔ Hebbal'],
  van: ['KR Bazaar Delivery', 'Indiranagar Parcel Loop', 'Peenya Distribution'],
  truck: ['Peenya ↔ Hosur Freight', 'Whitefield Depot Run', 'Ring Road Cargo Express'],
}

export function roleMatchesVehicle(role: EmployeeRole, vc: FleetVehicleClass): boolean {
  if (role === 'auto_driver') return vc === 'auto'
  if (role === 'bike_rider') return vc === 'bike'
  if (role === 'taxi_driver') return vc === 'car' || vc === 'van'
  if (role === 'bus_driver') return vc === 'minibus' || vc === 'bus'
  if (role === 'truck_driver') return vc === 'truck' || vc === 'van'
  return false
}

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`
}

export function makeRegNo(): string {
  const rto = ['KA-01', 'KA-02', 'KA-03', 'KA-04', 'KA-05', 'KA-51'][Math.floor(Math.random() * 6)]
  const series = String.fromCharCode(65 + Math.floor(Math.random() * 26)) + String.fromCharCode(65 + Math.floor(Math.random() * 26))
  const num = String(1000 + Math.floor(Math.random() * 8999))
  return `${rto} ${series} ${num}`
}

export function generateContracts(): CompanyContract[] {
  return CONTRACT_TEMPLATES.map((tpl, i) => ({
    ...tpl,
    id: `ctr_${i}_${Date.now().toString(36)}`,
    remainingSec: tpl.durationSec,
    assignedVehicleId: null,
    status: 'available',
  }))
}

export function createCompanyRecord(
  name: string,
  logoId: string,
  type: CompanyType,
  officeMode: 'rented' | 'owned',
  garageMode: 'rented' | 'owned',
  seedCapital: number,
): TransportCompany {
  const code = 'CMP-' + Math.random().toString(36).slice(2, 10).toUpperCase()
  return {
    id: makeId('cmp'),
    companyCode: code,
    name: name.trim().slice(0, 60),
    logoId,
    type,
    officeMode,
    officeTier: officeMode === 'owned' ? 2 : 1,
    garageMode,
    garageCapacity: garageMode === 'owned' ? 8 : 4,
    bankBalance: Math.max(0, seedCapital),
    reputation: 15,
    dailyRevenue: 0,
    monthlyRevenue: 0,
    operatingExpenses: 0,
    salaryExpenses: 0,
    maintenanceExpenses: 0,
    vehicles: [],
    employees: [],
    contracts: generateContracts(),
    trips: [],
    createdAt: new Date().toISOString(),
  }
}

export function appendTx(
  list: FinancialTx[],
  account: AccountKind,
  txType: FinancialTx['txType'],
  amount: number,
  description: string,
): FinancialTx[] {
  if (amount <= 0) return list
  const tx: FinancialTx = {
    id: makeId('tx'),
    account,
    txType,
    amount: Math.round(amount),
    description,
    createdAt: new Date().toISOString(),
  }
  return [tx, ...list].slice(0, 120)
}

/**
 * Runs one 20-second company simulation tick:
 * - Active AI drivers earn revenue, log trips, gain XP, consume fuel & condition.
 * - Mechanics reduce maintenance cost & gently restore idle vehicle condition.
 * - Office managers boost trip revenue (+12% each, capped).
 * - Salaries & maintenance deducted from company bank account.
 * - Active contracts count down and resolve payout (or penalty if deadline missed).
 */
export function runCompanyCycle(save: CompanySave, elapsedSec: number): CompanySave {
  const cmp = save.company
  if (!cmp) return save

  const mechanics = cmp.employees.filter((e) => e.role === 'mechanic').length
  const managers = cmp.employees.filter((e) => e.role === 'office_manager').length
  const mgrBoost = 1 + Math.min(0.4, managers * 0.12)
  const maintDiscount = Math.max(0.45, 1 - mechanics * 0.18)
  const rentCost = (cmp.officeMode === 'rented' ? 20 : 0) + (cmp.garageMode === 'rented' ? 25 : 0)

  let bank = cmp.bankBalance
  let rev = 0
  let salExp = 0
  let maintExp = 0
  let txList = save.transactions
  let trips = cmp.trips
  let rep = cmp.reputation

  const empMap = new Map(cmp.employees.map((e) => [e.id, { ...e }]))
  const nextVehicles = cmp.vehicles.map((v) => {
    const next = { ...v }
    const driver = next.assignedDriverId ? empMap.get(next.assignedDriverId) : undefined
    if (driver && next.condition > 15 && next.fuel > 10) {
      const cat = FLEET_CATALOG.find((c) => c.id === next.catalogId)
      const base = cat?.baseEarnPerCycle ?? 60
      const dist = cat?.distancePerCycle ?? 6
      const skillMult = 0.85 + driver.skill * 0.08
      const payout = Math.round(base * skillMult * mgrBoost)
      rev += payout
      bank += payout
      next.dailyEarnings += payout
      next.totalDistanceKm = Math.round((next.totalDistanceKm + dist) * 10) / 10
      next.fuel = Math.max(0, next.fuel - 9)
      next.condition = Math.max(10, next.condition - 4)
      next.status = 'active'
      driver.experience += 10
      if (driver.experience >= driver.skill * 100 && driver.skill < 10) {
        driver.skill += 1
        driver.rating = Math.min(5, Math.round((driver.rating + 0.05) * 100) / 100)
      }
      driver.status = 'driving'
      trips = [
        {
          id: makeId('trip'),
          vehicleName: next.name,
          driverName: driver.name,
          routeLabel: next.assignedRoute || ROUTES_BY_CLASS[next.vehicleClass][0],
          distanceKm: dist,
          payout,
          source: 'ai_driver' as const,
          createdAt: new Date().toISOString(),
        },
        ...trips,
      ].slice(0, 80)
      maintExp += Math.round(next.maintenanceCost * 0.25 * maintDiscount)
    } else {
      next.status = next.condition <= 15 || next.fuel <= 10 ? 'maintenance' : 'idle'
      if (driver) driver.status = 'resting'
      if (mechanics > 0 && next.condition < 100) {
        next.condition = Math.min(100, next.condition + mechanics * 4)
      }
    }
    return next
  })

  // Pay employee salaries
  for (const e of empMap.values()) {
    salExp += e.salary
  }
  const totalOutflow = salExp + maintExp + rentCost
  if (totalOutflow > 0) {
    bank = Math.max(0, bank - totalOutflow)
  }

  if (rev > 0) {
    txList = appendTx(txList, 'company_bank', 'income', rev, 'AI Fleet operations revenue')
  }
  if (salExp > 0) {
    txList = appendTx(txList, 'company_bank', 'salary', salExp, `Payroll for ${cmp.employees.length} employees`)
  }
  if (maintExp > 0) {
    txList = appendTx(txList, 'company_bank', 'maintenance', maintExp, 'Fleet fuel & routine maintenance')
  }
  if (rentCost > 0) {
    txList = appendTx(txList, 'company_bank', 'expense', rentCost, 'Office & garage lease')
  }

  // Advance active contracts
  const nextContracts: CompanyContract[] = cmp.contracts.map((c): CompanyContract => {
    if (c.status !== 'active') return c
    const rem = Math.max(0, c.remainingSec - elapsedSec)
    const assigned = nextVehicles.find((v) => v.id === c.assignedVehicleId)
    if (assigned && assigned.assignedDriverId && assigned.condition > 15 && assigned.fuel > 5) {
      if (rem === 0) {
        bank += c.payout
        rep += 15
        txList = appendTx(txList, 'company_bank', 'income', c.payout, `Contract complete: ${c.title}`)
        trips = [
          {
            id: makeId('trip'),
            vehicleName: assigned.name,
            driverName: empMap.get(assigned.assignedDriverId)?.name ?? 'Fleet Crew',
            routeLabel: c.title,
            distanceKm: 18,
            payout: c.payout,
            source: 'contract' as const,
            createdAt: new Date().toISOString(),
          },
          ...trips,
        ].slice(0, 80)
        return { ...c, remainingSec: 0, status: 'completed' }
      }
      return { ...c, remainingSec: rem }
    }
    if (rem === 0) {
      bank = Math.max(0, bank - c.penalty)
      rep = Math.max(0, rep - 5)
      txList = appendTx(txList, 'company_bank', 'penalty', c.penalty, `Missed deadline: ${c.title}`)
      return { ...c, remainingSec: 0, status: 'failed' }
    }
    return { ...c, remainingSec: rem }
  })

  return {
    ...save,
    transactions: txList,
    company: {
      ...cmp,
      bankBalance: Math.round(bank),
      reputation: rep,
      dailyRevenue: cmp.dailyRevenue + rev,
      monthlyRevenue: cmp.monthlyRevenue + rev,
      operatingExpenses: cmp.operatingExpenses + totalOutflow,
      salaryExpenses: cmp.salaryExpenses + salExp,
      maintenanceExpenses: cmp.maintenanceExpenses + maintExp,
      vehicles: nextVehicles,
      employees: Array.from(empMap.values()),
      contracts: nextContracts,
      trips,
    },
  }
}

export function createLocalGuestProfile(): PlayerProfile {
  const short = Math.random().toString(36).slice(2, 10).toUpperCase()
  return {
    id: `local_${short.toLowerCase()}`,
    playerCode: `BLR-${short}`,
    username: `guest_${short.slice(0, 6).toLowerCase()}`,
    displayName: 'Bengaluru Guest Driver',
    isGuest: true,
    provider: 'local_guest',
    registeredAt: new Date().toISOString(),
  }
}
