import { TYPES, type Built } from './build'
import type { CityEconomyReport } from './cityEconomy'

export interface ChallengeObjective {
  label: string
  current: number
  target: number
  unit?: string
  done: boolean
}

export interface CityChallengeDef {
  id: string
  title: string
  subtitle: string
  badge: string
  budgetGrant: number // ₹ lakh starting grant once accepted
  rewardFunds: number // ₹ lakh reward upon completion
  rewardWallet: number // ₹ auto/driver wallet bonus
  rewardRep: number // career reputation bonus
  evaluate: (built: Built, econ: CityEconomyReport) => ChallengeObjective[]
}

function countByName(built: Built, name: string): number {
  let n = 0
  for (const b of Object.values(built)) {
    if (TYPES[b.type]?.name === name) n++
  }
  return n
}

export const CITY_CHALLENGES: readonly CityChallengeDef[] = [
  {
    id: 'waste-zero',
    title: 'Swachh Bengaluru Drive',
    subtitle: 'Solve urban garbage dumps with collection & green recycling centres.',
    badge: 'WASTE',
    budgetGrant: 300,
    rewardFunds: 650,
    rewardWallet: 250,
    rewardRep: 45,
    evaluate: (built, econ) => {
      const gs = countByName(built, 'Garbage station')
      const rc = countByName(built, 'Recycling centre')
      const waste = econ.coverage.Waste
      return [
        { label: 'Garbage station', current: gs, target: 1, done: gs >= 1 },
        { label: 'Recycling centre', current: rc, target: 1, done: rc >= 1 },
        { label: 'Waste coverage', current: waste, target: 85, unit: '%', done: waste >= 85 },
      ]
    },
  },
  {
    id: 'clean-grid',
    title: 'Karnataka Green Grid',
    subtitle: 'Shift from coal to Solar plants, Wind farms & reliable Substations.',
    badge: 'ENERGY',
    budgetGrant: 450,
    rewardFunds: 950,
    rewardWallet: 350,
    rewardRep: 60,
    evaluate: (built, econ) => {
      const sp = countByName(built, 'Solar plant')
      const wf = countByName(built, 'Wind farm')
      const sub = countByName(built, 'Substation')
      const pwr = econ.coverage.Power
      return [
        { label: 'Solar plant', current: sp, target: 1, done: sp >= 1 },
        { label: 'Wind farm', current: wf, target: 1, done: wf >= 1 },
        { label: 'Substation', current: sub, target: 1, done: sub >= 1 },
        { label: 'Power coverage', current: pwr, target: 90, unit: '%', done: pwr >= 90 },
      ]
    },
  },
  {
    id: 'pure-water',
    title: 'Clean Water & Drainage',
    subtitle: 'Build water treatment and sewage plants to keep our rivers clean.',
    badge: 'WATER',
    budgetGrant: 380,
    rewardFunds: 800,
    rewardWallet: 300,
    rewardRep: 55,
    evaluate: (built, econ) => {
      const wt = countByName(built, 'Water treatment')
      const sw = countByName(built, 'Sewage plant')
      const wc = econ.coverage.Water
      const sc = econ.coverage.Sewage
      return [
        { label: 'Water treatment', current: wt, target: 1, done: wt >= 1 },
        { label: 'Sewage plant', current: sw, target: 1, done: sw >= 1 },
        { label: 'Water coverage', current: wc, target: 90, unit: '%', done: wc >= 90 },
        { label: 'Sewage coverage', current: sc, target: 85, unit: '%', done: sc >= 85 },
      ]
    },
  },
  {
    id: 'civic-heart',
    title: 'Safe & Healthy Neighbourhood',
    subtitle: 'Provide parks, police safety, schools, and hospitals for citizens.',
    badge: 'CIVIC',
    budgetGrant: 420,
    rewardFunds: 900,
    rewardWallet: 320,
    rewardRep: 65,
    evaluate: (built, econ) => {
      const pk = countByName(built, 'Park')
      const ps = countByName(built, 'Police station')
      const sch = countByName(built, 'School')
      const hsp = countByName(built, 'Hospital')
      return [
        { label: 'Parks', current: pk, target: 2, done: pk >= 2 },
        { label: 'Police station', current: ps, target: 1, done: ps >= 1 },
        { label: 'School', current: sch, target: 1, done: sch >= 1 },
        { label: 'Hospital', current: hsp, target: 1, done: hsp >= 1 },
        { label: 'Happiness', current: econ.happiness, target: 82, unit: '%', done: econ.happiness >= 82 },
      ]
    },
  },
  {
    id: 'low-pollution',
    title: 'Eco-Capital Masterplan',
    subtitle: 'Keep pollution under 25% while delivering green power & clean water.',
    badge: 'ECO',
    budgetGrant: 500,
    rewardFunds: 1400,
    rewardWallet: 550,
    rewardRep: 95,
    evaluate: (_built, econ) => {
      const clean = econ.cleanEnergyPct
      const pol = econ.pollution
      return [
        { label: 'Pollution (lower is better)', current: pol, target: 25, unit: '%', done: pol <= 25 },
        { label: 'Clean energy share', current: clean, target: 50, unit: '%', done: clean >= 50 },
        { label: 'Waste coverage', current: econ.coverage.Waste, target: 90, unit: '%', done: econ.coverage.Waste >= 90 },
        { label: 'Sewage coverage', current: econ.coverage.Sewage, target: 90, unit: '%', done: econ.coverage.Sewage >= 90 },
      ]
    },
  },
]

export interface ChallengeSave {
  accepted: string[]
  completed: string[]
}

export const DEFAULT_CHALLENGE_SAVE: ChallengeSave = {
  accepted: [],
  completed: [],
}
