import { TYPES, type Built } from './build'
import { buildings, parks } from './city'

export type TaxRate = 'low' | 'balanced' | 'high'

export const TAX_CONFIG: Record<TaxRate, { label: string; pct: number; revenuePerPop: number; happinessDelta: number }> = {
  low: { label: 'Low (6%)', pct: 6, revenuePerPop: 0.018, happinessDelta: 8 },
  balanced: { label: 'Balanced (9%)', pct: 9, revenuePerPop: 0.027, happinessDelta: 0 },
  high: { label: 'High (12%)', pct: 12, revenuePerPop: 0.036, happinessDelta: -10 },
}

export interface CityEconomyReport {
  population: number
  jobs: number
  upkeep: number
  taxIncome: number
  netIncome: number
  buildingCount: number
  happiness: number
  coverage: {
    Housing: number
    Employment: number
    Education: number
    Healthcare: number
    Transport: number
    Recreation: number
    Power: number
    Water: number
    Safety: number
    Waste: number
    Sewage: number
  }
  cleanEnergyPct: number
  pollution: number // 0..100 (lower is better)
  demand: {
    residential: number // -100..100
    commercial: number // -100..100
    industrial: number // -100..100
  }
  warnings: string[]
}

const HOMES = new Set(['House', 'Apartment'])
const COMMERCIAL = new Set(['Shop', 'Office', 'Mall'])
const INDUSTRIAL = new Set(['IT park', 'Factory'])

export function computeCityEconomy(
  built: Built,
  ownedZones: string[],
  cleared: string[],
  taxRate: TaxRate = 'balanced',
): CityEconomyReport {
  let homes = buildings.length * 12
  let jobs = buildings.length * 6
  let commercialJobs = Math.round(buildings.length * 3)
  let industrialJobs = Math.round(buildings.length * 3)
  let schoolCap = 1500
  let hospitalCap = 800
  let transportCap = 1200
  let recCap = 900
  let powerCap = 2400
  let cleanPowerCap = 200
  let fossilPowerCap = 2200
  let waterCap = 2400
  let safetyCap = 1400
  let wasteCap = 1800
  let recyclingCap = 0
  let sewageCap = 1800
  let parkCount = 0
  let factoryCount = 0
  let upkeep = 0
  let buildingCount = buildings.length

  for (const b of Object.values(built)) {
    const t = TYPES[b.type]
    if (!t) continue
    const cap = t.capacity * b.level
    upkeep += t.upkeep * b.level
    if (t.name !== 'Lane') buildingCount++
    if (HOMES.has(t.name)) homes += cap
    if (COMMERCIAL.has(t.name)) {
      jobs += cap
      commercialJobs += cap
    } else if (INDUSTRIAL.has(t.name)) {
      jobs += cap
      industrialJobs += cap
      if (t.name === 'Factory') factoryCount += b.level
    } else if (t.name === 'School' || t.name === 'Hospital') {
      jobs += Math.round(cap / 5)
    }
    if (t.name === 'School') schoolCap += cap
    if (t.name === 'Hospital') hospitalCap += cap
    if (t.purpose === 'Transport') transportCap += cap
    if (t.name === 'Park') {
      recCap += cap * 4
      parkCount += b.level
    }
    if (t.name === 'Power station') {
      powerCap += cap
      fossilPowerCap += cap
    }
    if (t.name === 'Solar plant' || t.name === 'Wind farm') {
      powerCap += cap
      cleanPowerCap += cap
    }
    if (t.name === 'Substation') {
      powerCap += Math.round(cap * 0.6)
    }
    if (t.name === 'Water works' || t.name === 'Water treatment') waterCap += cap
    if (t.name === 'Police station') safetyCap += cap * 12
    if (t.name === 'Garbage station') wasteCap += cap
    if (t.name === 'Recycling centre') {
      wasteCap += cap
      recyclingCap += cap
    }
    if (t.name === 'Sewage plant') sewageCap += cap
  }

  homes += ownedZones.length * 400
  jobs += ownedZones.length * 200
  commercialJobs += ownedZones.length * 110
  industrialJobs += ownedZones.length * 90
  powerCap += ownedZones.length * 500
  waterCap += ownedZones.length * 500
  wasteCap += ownedZones.length * 250
  sewageCap += ownedZones.length * 250
  buildingCount += ownedZones.length * 40

  const razed = cleared.filter((id) => !parks.some((p) => `${p.p[0]},${p.p[2]}` === id)).length
  homes = Math.max(20, homes - razed * 12)
  jobs = Math.max(10, jobs - razed * 6)
  buildingCount = Math.max(1, buildingCount - razed)

  const population = homes
  const pct = (supply: number, need: number) => Math.max(0, Math.min(100, Math.round((supply / Math.max(1, need)) * 100)))

  const coverage = {
    Housing: 100,
    Employment: pct(jobs, population * 0.55),
    Education: pct(schoolCap, population * 0.28),
    Healthcare: pct(hospitalCap, population * 0.16),
    Transport: pct(transportCap, population * 0.35),
    Recreation: pct(recCap, population * 0.26),
    Power: pct(powerCap, population * 0.9),
    Water: pct(waterCap, population * 0.9),
    Safety: pct(safetyCap, population * 0.45),
    Waste: pct(wasteCap, population * 0.85),
    Sewage: pct(sewageCap, population * 0.85),
  }

  const totalGen = Math.max(1, cleanPowerCap + fossilPowerCap)
  const cleanEnergyPct = Math.round((cleanPowerCap / totalGen) * 100)
  const rawPollution =
    36 +
    factoryCount * 10 +
    Math.round((100 - coverage.Waste) * 0.35) +
    Math.round((100 - coverage.Sewage) * 0.3) -
    Math.round(cleanEnergyPct * 0.32) -
    Math.min(18, parkCount * 4) -
    Math.min(16, Math.round(recyclingCap / 120))
  const pollution = Math.max(4, Math.min(100, rawPollution))

  const taxInfo = TAX_CONFIG[taxRate]
  const baseHappiness =
    Object.values(coverage).reduce((sum, v) => sum + v, 0) / Object.keys(coverage).length
  const pollutionPenalty = pollution > 40 ? Math.round((pollution - 40) * 0.25) : Math.round((40 - pollution) * 0.12)
  const happiness = Math.max(5, Math.min(100, Math.round(baseHappiness + taxInfo.happinessDelta - (pollution > 40 ? pollutionPenalty : -pollutionPenalty))))

  // RCI demand driven by balance of population, commercial services & industrial jobs
  const jobRatio = jobs / Math.max(1, population * 0.55)
  const residential = Math.max(-100, Math.min(100, Math.round((jobRatio - 0.85) * 95 + (happiness - 60) * 0.9)))
  const commercial = Math.max(-100, Math.min(100, Math.round((population * 0.32 - commercialJobs) / 14 + taxInfo.happinessDelta * 1.4)))
  const industrial = Math.max(-100, Math.min(100, Math.round((population * 0.26 - industrialJobs) / 12)))

  // City budget in ₹ lakh per cycle
  const happyMult = 0.65 + (happiness / 100) * 0.55
  const taxIncome = Math.round(population * taxInfo.revenuePerPop * happyMult)
  const netIncome = taxIncome - Math.round(upkeep * 0.5)

  const warnings: string[] = []
  if (coverage.Power < 80) warnings.push('Low power grid — add Solar, Wind or Power station')
  if (coverage.Water < 80) warnings.push('Water shortage — add Water treatment / Water works')
  if (coverage.Waste < 75) warnings.push('Garbage piling up — build Garbage / Recycling centre')
  if (coverage.Sewage < 75) warnings.push('Drainage overflow — add Sewage plant')
  if (pollution > 50) warnings.push(`High pollution (${pollution}%) — switch to green energy`)
  if (coverage.Healthcare < 65) warnings.push('Citizens need more Hospitals')
  if (coverage.Education < 65) warnings.push('Add Schools to raise education')
  if (coverage.Employment < 70) warnings.push('Low jobs — zone Shops, Offices or IT parks')
  if (coverage.Safety < 65) warnings.push('Build a Police station for safety')
  if (netIncome < 0) warnings.push('City deficit! Lower upkeep or raise tax rate')

  return {
    population,
    jobs,
    upkeep,
    taxIncome,
    netIncome,
    buildingCount,
    happiness,
    coverage,
    cleanEnergyPct,
    pollution,
    demand: { residential, commercial, industrial },
    warnings,
  }
}
