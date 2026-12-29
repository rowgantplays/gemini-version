// ─── Unified Menu Structure & Searchable Guide (Real-Scale Bengaluru Only) ───
// Pure TypeScript (no asset imports) so both UI and CLI/TSX tests can load it.

import { HTML_PICKUP_COORDS, lngLatToWorld } from './bengaluruOsm'

export type MenuCategoryId =
  | 'play'
  | 'cities'
  | 'vehicles'
  | 'speed'
  | 'jobs'
  | 'character'
  | 'traffic'
  | 'finance'
  | 'saves'
  | 'settings'
  | 'help'

export type MenuKey = 'main' | MenuCategoryId | 'freeride' | 'controls' | 'map'

export type MenuIconKey =
  | 'play'
  | 'map'
  | 'car'
  | 'briefcase'
  | 'person'
  | 'traffic'
  | 'wallet'
  | 'save'
  | 'sliders'
  | 'book'

export type GuideImageKey = 'driving' | 'roads' | 'map'

export type MenuGroup = 'Play' | 'World & Rides' | 'Progress' | 'System'

export interface MenuCategoryDef {
  id: MenuCategoryId
  group: MenuGroup
  title: string
  shortTitle: string
  summary: string
  tooltip: string
  path: string
  icon: MenuIconKey
}

export const MENU_GROUPS: MenuGroup[] = ['Play', 'World & Rides', 'Progress', 'System']

export const MENU_CATEGORIES: MenuCategoryDef[] = [
  {
    id: 'play',
    group: 'Play',
    title: 'Play / Free Ride',
    shortTitle: 'Play Modes',
    summary: 'Jump into Free Ride, taxi jobs, bike taxi, delivery runs, or on-foot exploring across real Bengaluru.',
    tooltip: 'Start driving or walking across MG Road & Central Bengaluru right away.',
    path: 'Main Menu → Play / Free Ride',
    icon: 'play',
  },
  {
    id: 'cities',
    group: 'Play',
    title: 'Bengaluru Map & Landmarks',
    shortTitle: 'Bengaluru Map',
    summary: 'Explore the real-scale OpenStreetMap Bengaluru layout and jump to major pickup landmarks.',
    tooltip: 'Open the full-screen zoomable map or fast-travel to pickup junctions.',
    path: 'Main Menu → Bengaluru Map → Pick Landmark',
    icon: 'map',
  },
  {
    id: 'vehicles',
    group: 'World & Rides',
    title: 'Garage & Purchases',
    shortTitle: 'Garage',
    summary: 'Browse the 3D showroom, customize liveries, upgrade, repair, or finance vehicles with loans.',
    tooltip: 'Manage owned vehicles or launch any vehicle in Free Roam.',
    path: 'Main Menu → Garage → Showroom / Buy',
    icon: 'car',
  },
  {
    id: 'speed',
    group: 'World & Rides',
    title: 'Vehicle Speed Settings',
    shortTitle: 'Vehicle Settings',
    summary: 'Set individual maximum speeds (20–350 km/h) for every owned vehicle with live physics caps.',
    tooltip: 'Customize each vehicle top speed separately and save automatically.',
    path: 'Main Menu → Vehicle Settings → Adjust Speed',
    icon: 'sliders',
  },
  {
    id: 'jobs',
    group: 'Progress',
    title: 'Jobs and Career',
    shortTitle: 'Jobs & Career',
    summary: 'Take auto, bike taxi, car taxi, bus routes, food delivery, career goals, and vehicle loans.',
    tooltip: 'Earn cash, buy vehicles by cash or EMI loan, and level up reputation.',
    path: 'Main Menu → Jobs and Career → Pick Job or Career',
    icon: 'briefcase',
  },
  {
    id: 'character',
    group: 'World & Rides',
    title: 'Character and NPC Settings',
    shortTitle: 'Character & NPCs',
    summary: 'Explore on foot, tune pedestrian density, and customize the on-foot joystick.',
    tooltip: 'Control walking speed feel, joystick placement, and crowd density.',
    path: 'Main Menu → Character and NPC Settings',
    icon: 'person',
  },
  {
    id: 'traffic',
    group: 'World & Rides',
    title: 'Traffic and World Settings',
    shortTitle: 'Traffic & World',
    summary: 'Toggle AI traffic, set density, time of day, weather, and collision realism.',
    tooltip: 'Tune living Bengaluru traffic simulation and sky lighting.',
    path: 'Main Menu → Traffic and World Settings',
    icon: 'traffic',
  },
  {
    id: 'finance',
    group: 'Progress',
    title: 'Wallet, Loans & Stats',
    shortTitle: 'Wallet & Loans',
    summary: 'Review personal cash, total earnings, expenses, active vehicle loans, EMI balance, and stats.',
    tooltip: 'Track personal earnings, repayments, and driving records.',
    path: 'Main Menu → Wallet, Loans & Stats',
    icon: 'wallet',
  },
  {
    id: 'saves',
    group: 'System',
    title: 'Save and Load',
    shortTitle: 'Save & Load',
    summary: 'Save progress locally, sync to cloud, or manage offline profiles and JSON backups.',
    tooltip: 'Protect your wallet, vehicles, loans, and career progress.',
    path: 'Main Menu → Save and Load',
    icon: 'save',
  },
  {
    id: 'settings',
    group: 'System',
    title: 'Settings and Controls',
    shortTitle: 'Settings & Controls',
    summary: 'Graphics presets, shadows, view distance, FPS cap, audio mute, and driving controls.',
    tooltip: 'Tune visual clarity and steering feel for desktop or mobile.',
    path: 'Main Menu → Settings and Controls',
    icon: 'sliders',
  },
  {
    id: 'help',
    group: 'System',
    title: 'Help and Tutorials',
    shortTitle: 'Help & Guide',
    summary: 'Searchable beginner guide with step-by-step instructions and desktop/mobile controls.',
    tooltip: 'Learn jobs, vehicle loans, map controls, and driving quickly.',
    path: 'Main Menu → Help and Tutorials → Search Topic',
    icon: 'book',
  },
]

export interface BengaluruLandmarkEntry {
  name: string
  area: string
  x: number
  z: number
  lng: number
  lat: number
}

export function getBengaluruLandmarks(): BengaluruLandmarkEntry[] {
  return HTML_PICKUP_COORDS.map((p) => {
    const [x, z] = lngLatToWorld(p.lngLat[0], p.lngLat[1])
    return {
      name: p.name,
      area: 'Central Bengaluru (OSM)',
      x: Math.round(x),
      z: Math.round(z),
      lng: p.lngLat[0],
      lat: p.lngLat[1],
    }
  })
}

export function getMenuCategory(key: MenuKey): MenuCategoryDef | undefined {
  const normalized = normalizeMenuKey(key)
  return MENU_CATEGORIES.find((c) => c.id === normalized)
}

/** Map legacy submenu keys cleanly onto the unified Bengaluru-only hub. */
export function normalizeMenuKey(key: string): MenuKey {
  if (key === 'freeride') return 'play'
  if (key === 'map') return 'cities'
  if (key === 'controls') return 'settings'
  if (key === 'builder') return 'play'
  if (MENU_CATEGORIES.some((c) => c.id === key)) return key as MenuCategoryId
  return 'main'
}

export type GuideFilterId =
  | 'all'
  | 'getting-started'
  | 'driving'
  | 'loans'
  | 'traffic'
  | 'saves'
  | 'controls'

export interface GuideFilterDef {
  id: GuideFilterId
  label: string
}

export const GUIDE_FILTERS: GuideFilterDef[] = [
  { id: 'all', label: 'All Topics' },
  { id: 'getting-started', label: 'Quick Start' },
  { id: 'driving', label: 'Driving & Jobs' },
  { id: 'loans', label: 'Vehicles & Loans' },
  { id: 'traffic', label: 'Traffic & Map' },
  { id: 'saves', label: 'Saves & Profiles' },
  { id: 'controls', label: 'Controls' },
]

export interface GuideActionTarget {
  label: string
  action:
    | 'open_play'
    | 'open_cities'
    | 'open_vehicles'
    | 'open_jobs'
    | 'open_character'
    | 'open_traffic'
    | 'open_finance'
    | 'open_saves'
    | 'open_settings'
    | 'launch_freeride'
    | 'open_showroom'
    | 'open_career'
}

export interface GuideSection {
  id: string
  category: Exclude<GuideFilterId, 'all'>
  title: string
  summary: string
  path: string
  imageKey?: GuideImageKey
  imageAlt?: string
  keywords: string[]
  steps: string[]
  tips: string[]
  action?: GuideActionTarget
}

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'quick-start',
    category: 'getting-started',
    title: 'First 2 Minutes — Quick Start',
    summary: 'Start driving across real-scale Central Bengaluru immediately.',
    path: 'Main Menu → Play / Free Ride',
    imageKey: 'driving',
    imageAlt: 'Yellow and green auto rickshaw driving along a sunny palm-lined Bengaluru avenue',
    keywords: ['start', 'beginner', 'new', 'first', 'how to play', 'free ride', 'explore', 'walk'],
    steps: [
      'Open Play / Free Ride to launch any vehicle freely around MG Road, Brigade Road, Residency, Richmond, and Ulsoor.',
      'Tap the minimap in the top-left corner while driving to open the full-screen zoomable Bengaluru map.',
      'Use Smartphone Dispatch (📱) to accept passenger pickups, bike taxi trips, and food deliveries.',
      'Open Jobs & Career anytime to claim rewards or buy a new vehicle with full cash or a loan.',
    ],
    tips: [
      'No automatic traffic fines are charged when you drive — explore freely.',
      'Tap Pause (❚❚ or Esc) during driving for camera views, repairs, refueling, or settings.',
    ],
    action: { label: 'Go to Play Modes', action: 'open_play' },
  },
  {
    id: 'vehicle-driving-jobs',
    category: 'driving',
    title: 'Driving Jobs & Food Delivery',
    summary: 'Complete auto, bike taxi, car taxi, bus route, and delivery jobs across real OSM roads.',
    path: 'Main Menu → Jobs and Career',
    imageKey: 'driving',
    imageAlt: 'Auto rickshaw navigating a bustling Bengaluru road with sunlight',
    keywords: ['vehicle', 'auto', 'rickshaw', 'bike', 'car', 'taxi', 'bus', 'delivery', 'phone', 'dispatch', 'pickup', 'dropoff', 'repair', 'refuel'],
    steps: [
      'Pick a matching job from Jobs and Career or open the Smartphone Dispatch panel while driving.',
      'Follow the cyan metric GPS route line along actual Bengaluru streets and flyovers.',
      'Stop near the glowing green pickup beacon to board passengers, then drop them at the cyan beacon.',
      'For bike taxis, one rider drives and one passenger sits behind. For autos, up to 3 passengers sit in the rear bench.',
    ],
    tips: [
      'Run low on fuel or damaged? Press F to refuel, R to repair, or tap Call Tow & Repair.',
    ],
    action: { label: 'Open Jobs & Career', action: 'open_jobs' },
  },
  {
    id: 'vehicle-loans',
    category: 'loans',
    title: 'Buying Vehicles & Personal Loans',
    summary: 'Purchase any vehicle with full cash or affordable EMI financing — no company needed.',
    path: 'Career → Buy Vehicles & Loans',
    keywords: ['loan', 'emi', 'finance', 'buy', 'vehicle', 'down payment', 'interest', 'instalment', 'installment', 'wallet', 'pay off'],
    steps: [
      'Open Career → Buy Vehicles & Loans and pick any scooter, bike, car, taxi, or bus.',
      'Choose Buy with Loan (EMI) or Pay Full Cash.',
      'Adjust the down-payment slider and select a duration (6, 12, 24, or 36 months) to preview principal, interest rate, EMI, and total repayment.',
      'Track remaining balance and make EMI payments or pay off early anytime from Career → My Loans.',
    ],
    tips: [
      'Higher down payments reduce both your monthly EMI and total interest paid.',
      'Active loan balances are always visible in the Wallet & Loans menu and Career header.',
    ],
    action: { label: 'Open Career & Loans', action: 'open_career' },
  },
  {
    id: 'traffic-and-map',
    category: 'traffic',
    title: 'Full-Screen Map, AI Traffic & NPCs',
    summary: 'Zoom and pan real Bengaluru streets and tune AI traffic density for smooth FPS.',
    path: 'Main Menu → Bengaluru Map / Traffic & World',
    imageKey: 'roads',
    imageAlt: 'Bengaluru intersection with lane markings, zebra crossings, signals, and Indian vehicles',
    keywords: ['map', 'zoom', 'pan', 'minimap', 'traffic', 'ai', 'signal', 'npc', 'pedestrian', 'weather', 'rain', 'time', 'night'],
    steps: [
      'Tap or click the driving minimap to open the full-screen interactive Bengaluru map.',
      'Drag to pan, scroll or pinch to zoom, press ⌖ to recenter on your vehicle, or tap Close Map to return.',
      'In Traffic and World Settings, toggle AI Traffic ON/OFF, adjust density, or change time of day and weather.',
      'AI vehicles follow lanes, obey signals, yield to pedestrians, overtake safely on wide roads, and thicken at busy junctions.',
    ],
    tips: [
      'Evening and Morning rush hours increase AI traffic naturally around MG Road, Brigade, Trinity, and Richmond Circle.',
    ],
    action: { label: 'Open Traffic & World', action: 'open_traffic' },
  },
  {
    id: 'save-load-guide',
    category: 'saves',
    title: 'Save, Load & Offline Backups',
    summary: 'Keep your wallet, vehicles, loans, and career progress safe across sessions.',
    path: 'Main Menu → Save and Load',
    keywords: ['save', 'load', 'sync', 'cloud', 'backup', 'export', 'import', 'json', 'profile'],
    steps: [
      'Open Save and Load and tap Save Game Now to persist all progress locally.',
      'Use Offline Profiles & JSON Backup to export a .json backup file or restore one anytime.',
      'Wallet balance, owned vehicles, upgrades, and vehicle loans auto-save automatically.',
    ],
    tips: [
      'Works fully offline — real Bengaluru OSM data is cached locally in IndexedDB.',
    ],
    action: { label: 'Open Save & Load', action: 'open_saves' },
  },
  {
    id: 'controls-reference',
    category: 'controls',
    title: 'Desktop & Mobile Controls',
    summary: 'Every key, button, camera shortcut, and joystick option in one place.',
    path: 'Main Menu → Settings and Controls',
    keywords: ['control', 'keyboard', 'wasd', 'arrow', 'touch', 'mobile', 'android', 'joystick', 'gyro', 'steering', 'wheel', 'camera', 'fpp', 'horn', 'brake', 'pause'],
    steps: [
      'Open Settings and Controls to switch touch steering between Buttons, Wheel, or Tilt/Gyro.',
      'Adjust graphics preset (Low / Medium / High / Ultra / Auto) for smooth FPS on Android.',
      'Open Character and NPC Settings to resize and reposition the on-foot joystick.',
    ],
    tips: [
      'On Android devices, Medium preset or Auto Quality keeps frame rates steady in high-traffic zones.',
    ],
    action: { label: 'Open Settings & Controls', action: 'open_settings' },
  },
]

export interface ControlReferenceRow {
  action: string
  desktop: string
  mobile: string
}

export const CONTROL_REFERENCE_ROWS: ControlReferenceRow[] = [
  { action: 'Accelerate / Brake / Reverse', desktop: 'W / S or ↑ / ↓', mobile: 'Gas & Brake pedals' },
  { action: 'Steer Left / Right', desktop: 'A / D or ← / →', mobile: 'Buttons, Wheel, or Gyro' },
  { action: 'Handbrake / Drift', desktop: 'Space', mobile: 'Handbrake button' },
  { action: 'Horn / Headlights', desktop: 'H / L', mobile: 'Horn & Light icons' },
  { action: 'Refuel / Repair Vehicle', desktop: 'F / R', mobile: 'Pause menu → Refuel / Repair' },
  { action: 'Switch Camera (FPP / 3rd / Cine)', desktop: 'C or Pause menu', mobile: 'Camera icon or Pause menu' },
  { action: 'Expand Full-Screen Map', desktop: 'Click minimap', mobile: 'Tap minimap' },
  { action: 'Exit / Enter Vehicle (Walk Mode)', desktop: 'Pause → Walk / Explore', mobile: 'Pause → Walk / Drive button' },
  { action: 'On-Foot Move & Actions', desktop: 'WASD + Mouse Look', mobile: 'Joystick + Talk/Dance/Jump' },
  { action: 'Open Smartphone Dispatch', desktop: '📱 HUD icon', mobile: '📱 HUD button' },
  { action: 'Pause / Back in Menus', desktop: 'Esc', mobile: '❚❚ Pause / ← Back' },
]

export function searchGuideSections(
  query: string,
  filter: GuideFilterId = 'all',
  sections: GuideSection[] = GUIDE_SECTIONS,
): GuideSection[] {
  const q = query.trim().toLowerCase()
  return sections.filter((s) => {
    if (filter !== 'all' && s.category !== filter) return false
    if (!q) return true
    const haystack = [
      s.title,
      s.summary,
      s.path,
      ...s.keywords,
      ...s.steps,
      ...s.tips,
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
}
