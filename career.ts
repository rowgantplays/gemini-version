export interface CareerGoal {
  id: string
  chapter: 1 | 2 | 3
  title: string
  desc: string
  speaker: string
  role: string
  reward: number
  repReward: number
}

export interface HiredDriver {
  id: string
  name: string
  hireCost: number
  incomePerTick: number // ₹ every 15s of active play
  specialty: string
}

export interface CareerSave {
  chapter: 1 | 2 | 3
  reputation: number
  totalTrips: number
  totalEarned: number
  expensesPaid: number
  rainTrips: number
  fastTrips: number
  discoveredOutskirts: boolean
  completedGoals: string[]
  claimedGoals: string[]
  hiredDrivers: string[]
  pendingFleetIncome: number
  storyToast?: string
}

export const CHAPTER_INFO: Record<
  1 | 2 | 3,
  { title: string; subtitle: string; speaker: string; quote: string }
> = {
  1: {
    title: 'Chapter 1 — A New Beginning',
    subtitle: 'Ordinary Driver, Big Bengaluru Dreams',
    speaker: 'Uncle Murthy',
    quote: 'Every transport empire in Bengaluru starts with one honest auto ride. Take care of fuel, drive safe, and know your streets.',
  },
  2: {
    title: 'Chapter 2 — City Driver',
    subtitle: 'Rain, Rush Hour & Rising Reputation',
    speaker: 'Inspector Shetty',
    quote: 'The city is counting on reliable drivers. Handle urgent trips and monsoon traffic cleanly to earn Bengaluru’s trust.',
  },
  3: {
    title: 'Chapter 3 — Business Expansion',
    subtitle: 'Multi-Vehicle Fleet & Transport Boss',
    speaker: 'Vikram Mehta',
    quote: 'Buy bikes and cars, unlock higher fares, and hire trusted drivers. Turn your daily grind into a thriving fleet.',
  },
}

export const CAREER_GOALS: CareerGoal[] = [
  // Chapter 1 — A New Beginning
  {
    id: 'ch1_first_trip',
    chapter: 1,
    title: 'First Passenger Trip',
    desc: 'Complete 1 passenger trip in your auto rickshaw.',
    speaker: 'Priya Nair',
    role: 'Tech Lead',
    reward: 120,
    repReward: 20,
  },
  {
    id: 'ch1_earn_salary',
    chapter: 1,
    title: 'First Salary Earned',
    desc: 'Earn ₹250 total from driving missions.',
    speaker: 'Uncle Murthy',
    role: 'Veteran Driver',
    reward: 150,
    repReward: 20,
  },
  {
    id: 'ch1_maintain',
    chapter: 1,
    title: 'Fuel & Maintenance',
    desc: 'Pay for fuel or repair your vehicle once.',
    speaker: 'Uncle Murthy',
    role: 'Veteran Driver',
    reward: 100,
    repReward: 15,
  },
  {
    id: 'ch1_explore',
    chapter: 1,
    title: 'Discover the Outskirts',
    desc: 'Drive past the city onto the Ring Highway, Flyover, or Hills.',
    speaker: 'Ramesh Rao',
    role: 'KR Market Merchant',
    reward: 180,
    repReward: 25,
  },
  // Chapter 2 — City Driver
  {
    id: 'ch2_trips',
    chapter: 2,
    title: 'Trusted City Driver',
    desc: 'Complete 3 total passenger trips across Bengaluru.',
    speaker: 'Priya Nair',
    role: 'Tech Lead',
    reward: 250,
    repReward: 30,
  },
  {
    id: 'ch2_rain_run',
    chapter: 2,
    title: 'Monsoon Shift',
    desc: 'Complete a trip while Rain or Storm weather is active.',
    speaker: 'Inspector Shetty',
    role: 'Traffic Liaison',
    reward: 300,
    repReward: 35,
  },
  {
    id: 'ch2_urgent',
    chapter: 2,
    title: 'Beat the Clock',
    desc: 'Finish an urgent trip fast enough to earn a quick-trip bonus.',
    speaker: 'Ramesh Rao',
    role: 'KR Market Merchant',
    reward: 260,
    repReward: 30,
  },
  {
    id: 'ch2_reputation',
    chapter: 2,
    title: 'Local Legend',
    desc: 'Reach 100 Reputation in the city.',
    speaker: 'Vikram Mehta',
    role: 'Fleet Investor',
    reward: 320,
    repReward: 40,
  },
  // Chapter 3 — Business Expansion
  {
    id: 'ch3_buy_bike',
    chapter: 3,
    title: 'Two-Wheeler Expansion',
    desc: 'Buy a Scooter or Motorcycle from the Showroom.',
    speaker: 'Vikram Mehta',
    role: 'Fleet Investor',
    reward: 350,
    repReward: 40,
  },
  {
    id: 'ch3_bike_job',
    chapter: 3,
    title: 'Express Bike Taxi',
    desc: 'Complete 1 Bike Taxi mission.',
    speaker: 'Priya Nair',
    role: 'Tech Lead',
    reward: 300,
    repReward: 35,
  },
  {
    id: 'ch3_buy_car',
    chapter: 3,
    title: 'Enter the Cab Business',
    desc: 'Purchase any Car (Mini, Sedan, or Prime) in the Showroom.',
    speaker: 'Vikram Mehta',
    role: 'Fleet Investor',
    reward: 550,
    repReward: 60,
  },
  {
    id: 'ch3_hire_driver',
    chapter: 3,
    title: 'Build Your Team',
    desc: 'Hire your first fleet driver to earn passive income.',
    speaker: 'Uncle Murthy',
    role: 'Veteran Driver',
    reward: 500,
    repReward: 75,
  },
]

export const AVAILABLE_DRIVERS: HiredDriver[] = [
  { id: 'suresh', name: 'Suresh K.', hireCost: 280, incomePerTick: 28, specialty: 'Auto & City Shortcuts' },
  { id: 'kavitha', name: 'Kavitha R.', hireCost: 420, incomePerTick: 44, specialty: 'Express Bike Taxi' },
  { id: 'imran', name: 'Imran S.', hireCost: 680, incomePerTick: 72, specialty: 'Airport & Tech Cabs' },
  { id: 'lakshmi', name: 'Lakshmi N.', hireCost: 980, incomePerTick: 110, specialty: 'Highway Coach Routes' },
]

export const DEFAULT_CAREER: CareerSave = {
  chapter: 1,
  reputation: 10,
  totalTrips: 0,
  totalEarned: 0,
  expensesPaid: 0,
  rainTrips: 0,
  fastTrips: 0,
  discoveredOutskirts: false,
  completedGoals: [],
  claimedGoals: [],
  hiredDrivers: [],
  pendingFleetIncome: 0,
}

export function evaluateCareerProgress(
  curr: CareerSave,
  ownedVehicleIds: string[],
  hasBike: boolean,
  hasCar: boolean,
  bikeTrips: number,
): CareerSave {
  const done = new Set(curr.completedGoals)
  const checks: [string, boolean][] = [
    ['ch1_first_trip', curr.totalTrips >= 1],
    ['ch1_earn_salary', curr.totalEarned >= 250],
    ['ch1_maintain', curr.expensesPaid > 0],
    ['ch1_explore', curr.discoveredOutskirts],
    ['ch2_trips', curr.totalTrips >= 3],
    ['ch2_rain_run', curr.rainTrips >= 1],
    ['ch2_urgent', curr.fastTrips >= 1],
    ['ch2_reputation', curr.reputation >= 100],
    ['ch3_buy_bike', hasBike || ownedVehicleIds.some((id) => id === 'scooter' || id === 'motorcycle')],
    ['ch3_bike_job', bikeTrips >= 1],
    ['ch3_buy_car', hasCar || ownedVehicleIds.some((id) => ['hatchback', 'taxi', 'modern'].includes(id))],
    ['ch3_hire_driver', curr.hiredDrivers.length >= 1],
  ]

  let changed = false
  let newlyDoneTitle = ''
  for (const [id, ok] of checks) {
    if (ok && !done.has(id)) {
      done.add(id)
      changed = true
      const g = CAREER_GOALS.find((x) => x.id === id)
      if (g) newlyDoneTitle = g.title
    }
  }

  const ch1Done = CAREER_GOALS.filter((g) => g.chapter === 1).every((g) => done.has(g.id))
  const ch2Done = CAREER_GOALS.filter((g) => g.chapter === 2).every((g) => done.has(g.id))
  const nextChapter: 1 | 2 | 3 = ch1Done && ch2Done ? 3 : ch1Done ? 2 : 1
  if (nextChapter !== curr.chapter) changed = true

  if (!changed) return curr
  return {
    ...curr,
    chapter: nextChapter,
    completedGoals: Array.from(done),
    storyToast:
      nextChapter !== curr.chapter
        ? `Unlocked ${CHAPTER_INFO[nextChapter].title}!`
        : newlyDoneTitle
          ? `Goal complete: ${newlyDoneTitle} — open Career to claim reward`
          : curr.storyToast,
  }
}
