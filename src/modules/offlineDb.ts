/**
 * Offline Persistent Database (IndexedDB) + Multi-Profile Statistics & Achievements Engine.
 * Works 100% offline with zero login or internet required.
 * Includes schema validation, corruption guards, rolling transaction ledger,
 * and manual JSON backup/restore. Falls back cleanly to in-memory storage in Node tests.
 */

import {
  LOCAL_ECONOMY_VALIDATOR,
  createEntityId,
  type EconomyTransaction,
  type EconomyTxCategory,
  type PlayerIdentityRecord,
} from './contracts'

export interface AchievementDef {
  id: string
  title: string
  desc: string
  icon: string
}

export const OFFLINE_ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_ride', title: 'First Ride', desc: 'Complete your first trip or delivery.', icon: '🛺' },
  { id: 'distance_5km', title: 'City Cruiser', desc: 'Drive 5 km across Bengaluru & Karnataka.', icon: '🛣️' },
  { id: 'speed_demon', title: 'Highway Flyer', desc: 'Reach 80 km/h top speed.', icon: '⚡' },
  { id: 'delivery_pro', title: 'QuickBite Pro', desc: 'Complete 5 successful deliveries or rides.', icon: '🍔' },
  { id: 'collector', title: 'Fleet Collector', desc: 'Drive 3 different vehicle types.', icon: '🚗' },
  { id: 'explorer', title: 'On-Foot Explorer', desc: 'Walk 500 m and visit a shop interior.', icon: '🏪' },
  { id: 'tycoon', title: 'Transport Tycoon', desc: 'Earn ₹2,000 total revenue.', icon: '💰' },
  { id: 'survivor', title: 'Crash Survivor', desc: 'Recover safely after a vehicle accident.', icon: '🚑' },
]

export interface OfflineStatsRecord {
  profileId: string
  schemaVersion: number
  updatedAt: number
  // Driving Statistics
  driving: {
    totalDistanceM: number
    totalDrivingSec: number
    maxSpeedKmh: number
    avgSpeedKmh: number
    vehiclesDriven: Record<string, number> // vehicleId -> drive sessions/count
    accidentsCount: number // significant impacts >= 6 dmg or >= 5.5 m/s
    collisionsCount: number // all vehicle-to-vehicle or wall contacts
    damageCaused: number
    damageReceived: number
    trafficViolations: number
  }
  // Career Statistics
  career: {
    bikeTaxiTrips: number
    autoTrips: number
    taxiTrips: number
    busTrips: number
    foodDeliveries: number
    passengersTransported: number
    successfulDeliveries: number
    ratingAvg: number
    ratingCount: number
  }
  // Financial Statistics
  finance: {
    totalEarnings: number
    dailyEarnings: number
    dailyDate: string // YYYY-MM-DD
    fuelExpenses: number
    repairExpenses: number
    vehiclePurchases: number
    netProfit: number
    walletBalance: number
    transactions: EconomyTransaction[]
  }
  // World & Activity Statistics
  world: {
    walkingDistanceM: number
    shopsVisited: number
    buildingsEntered: number
    missionsCompleted: number
    playtimeSec: number
    characterInteractions: number
    achievementsUnlocked: string[]
  }
}

export interface OfflineProfileSaveSnapshot {
  profileId: string
  wallet: number
  garage?: unknown
  career?: unknown
  company?: unknown
  dispatch?: unknown
  built?: unknown
  funds?: number
  ownedZones?: string[]
  cleared?: string[]
  closed?: string[]
  updatedAt: number
  checksum: string
}

export interface OfflineBackupEnvelope {
  format: 'bengaluru_rp_backup_v1' | 'bengaluru_rp_backup_v2'
  exportedAt: string
  appName?: string
  profiles: PlayerIdentityRecord[]
  statistics: OfflineStatsRecord[]
  saves: OfflineProfileSaveSnapshot[]
  /** Full snapshot of all local `blr-*` save keys (profile, wallet, bank, garage, loans, career, jobs, settings, liveries, GLB configs). */
  localState?: Record<string, string>
  checksum?: string
}

export interface OfflineBackupSummary {
  format: string
  exportedAt: string
  profileCount: number
  displayName: string
  wallet: number
  bankBalance: number
  vehiclesOwned: number
  totalTrips: number
  activeLoans: number
  localKeysCount: number
}

const DB_NAME = 'bengaluru_rp_offline_v1'
const DB_VERSION = 1
const STORES = ['profiles', 'statistics', 'saves', 'meta'] as const

const todayStr = () => new Date().toISOString().slice(0, 10)

export function computeChecksum(payload: string): string {
  // Fast deterministic FNV-1a 32-bit checksum for offline corruption detection
  let h = 0x811c9dc5
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export function createEmptyStats(profileId: string, walletBalance = 500): OfflineStatsRecord {
  return {
    profileId,
    schemaVersion: 1,
    updatedAt: Date.now(),
    driving: {
      totalDistanceM: 0,
      totalDrivingSec: 0,
      maxSpeedKmh: 0,
      avgSpeedKmh: 0,
      vehiclesDriven: {},
      accidentsCount: 0,
      collisionsCount: 0,
      damageCaused: 0,
      damageReceived: 0,
      trafficViolations: 0,
    },
    career: {
      bikeTaxiTrips: 0,
      autoTrips: 0,
      taxiTrips: 0,
      busTrips: 0,
      foodDeliveries: 0,
      passengersTransported: 0,
      successfulDeliveries: 0,
      ratingAvg: 4.8,
      ratingCount: 0,
    },
    finance: {
      totalEarnings: 0,
      dailyEarnings: 0,
      dailyDate: todayStr(),
      fuelExpenses: 0,
      repairExpenses: 0,
      vehiclePurchases: 0,
      netProfit: 0,
      walletBalance,
      transactions: [],
    },
    world: {
      walkingDistanceM: 0,
      shopsVisited: 0,
      buildingsEntered: 0,
      missionsCompleted: 0,
      playtimeSec: 0,
      characterInteractions: 0,
      achievementsUnlocked: [],
    },
  }
}

/** Safely heal/hydrate any older or partially damaged stats object without losing existing numbers. */
export function sanitizeStats(raw: Partial<OfflineStatsRecord> | null | undefined, profileId: string): OfflineStatsRecord {
  const base = createEmptyStats(profileId)
  if (!raw || typeof raw !== 'object') return base
  const num = (v: unknown, fb = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fb)
  const d = raw.driving ?? ({} as OfflineStatsRecord['driving'])
  const c = raw.career ?? ({} as OfflineStatsRecord['career'])
  const f = raw.finance ?? ({} as OfflineStatsRecord['finance'])
  const w = raw.world ?? ({} as OfflineStatsRecord['world'])
  const today = todayStr()

  const out: OfflineStatsRecord = {
    profileId,
    schemaVersion: 1,
    updatedAt: num(raw.updatedAt, Date.now()),
    driving: {
      totalDistanceM: num(d.totalDistanceM),
      totalDrivingSec: num(d.totalDrivingSec),
      maxSpeedKmh: Math.min(450, num(d.maxSpeedKmh)),
      avgSpeedKmh: Math.min(450, num(d.avgSpeedKmh)),
      vehiclesDriven: d.vehiclesDriven && typeof d.vehiclesDriven === 'object' ? { ...d.vehiclesDriven } : {},
      accidentsCount: num(d.accidentsCount),
      collisionsCount: num(d.collisionsCount),
      damageCaused: num(d.damageCaused),
      damageReceived: num(d.damageReceived),
      trafficViolations: num(d.trafficViolations),
    },
    career: {
      bikeTaxiTrips: num(c.bikeTaxiTrips),
      autoTrips: num(c.autoTrips),
      taxiTrips: num(c.taxiTrips),
      busTrips: num(c.busTrips),
      foodDeliveries: num(c.foodDeliveries),
      passengersTransported: num(c.passengersTransported),
      successfulDeliveries: num(c.successfulDeliveries),
      ratingAvg: Math.max(1, Math.min(5, num(c.ratingAvg, 4.8))),
      ratingCount: num(c.ratingCount),
    },
    finance: {
      totalEarnings: num(f.totalEarnings),
      dailyEarnings: f.dailyDate === today ? num(f.dailyEarnings) : 0,
      dailyDate: today,
      fuelExpenses: num(f.fuelExpenses),
      repairExpenses: num(f.repairExpenses),
      vehiclePurchases: num(f.vehiclePurchases),
      netProfit: typeof f.netProfit === 'number' && Number.isFinite(f.netProfit) ? f.netProfit : 0,
      walletBalance: num(f.walletBalance, base.finance.walletBalance),
      transactions: Array.isArray(f.transactions) ? f.transactions.slice(0, 80) : [],
    },
    world: {
      walkingDistanceM: num(w.walkingDistanceM),
      shopsVisited: num(w.shopsVisited),
      buildingsEntered: num(w.buildingsEntered),
      missionsCompleted: num(w.missionsCompleted),
      playtimeSec: num(w.playtimeSec),
      characterInteractions: num(w.characterInteractions),
      achievementsUnlocked: Array.isArray(w.achievementsUnlocked) ? [...new Set(w.achievementsUnlocked)] : [],
    },
  }
  out.finance.netProfit = Math.round(
    out.finance.totalEarnings - out.finance.fuelExpenses - out.finance.repairExpenses - out.finance.vehiclePurchases,
  )
  return out
}

export function evaluateOfflineAchievements(stats: OfflineStatsRecord): string[] {
  const unlocked = new Set(stats.world.achievementsUnlocked)
  const totalTrips =
    stats.career.autoTrips +
    stats.career.bikeTaxiTrips +
    stats.career.taxiTrips +
    stats.career.busTrips +
    stats.career.foodDeliveries
  const checks: [string, boolean][] = [
    ['first_ride', totalTrips >= 1],
    ['distance_5km', stats.driving.totalDistanceM >= 5000],
    ['speed_demon', stats.driving.maxSpeedKmh >= 80],
    ['delivery_pro', totalTrips >= 5],
    ['collector', Object.keys(stats.driving.vehiclesDriven).length >= 3],
    ['explorer', stats.world.walkingDistanceM >= 500 && stats.world.shopsVisited >= 1],
    ['tycoon', stats.finance.totalEarnings >= 2000],
    ['survivor', stats.driving.accidentsCount >= 1 && stats.finance.repairExpenses > 0],
  ]
  const newly: string[] = []
  for (const [id, ok] of checks) {
    if (ok && !unlocked.has(id)) {
      unlocked.add(id)
      newly.push(id)
    }
  }
  if (newly.length) {
    stats.world.achievementsUnlocked = Array.from(unlocked)
  }
  return newly
}

export function recordStatsTransaction(
  stats: OfflineStatsRecord,
  category: EconomyTxCategory,
  amount: number,
  description: string,
  currentWallet: number,
): OfflineStatsRecord {
  const today = todayStr()
  const rawTx: EconomyTransaction = {
    txId: createEntityId('tx'),
    playerId: stats.profileId,
    category,
    amount: Math.round(amount),
    balanceAfter: Math.max(0, Math.round(currentWallet)),
    description,
    timestamp: Date.now(),
    authoritativeSource: 'local_offline',
  }
  const check = LOCAL_ECONOMY_VALIDATOR.validateTransaction(rawTx, currentWallet)
  if (!check.accepted) return stats
  const amt = check.sanitizedAmount ?? rawTx.amount
  rawTx.amount = amt

  const next = sanitizeStats(stats, stats.profileId)
  if (amt > 0) {
    next.finance.totalEarnings += amt
    next.finance.dailyEarnings = (next.finance.dailyDate === today ? next.finance.dailyEarnings : 0) + amt
    next.finance.dailyDate = today
  } else {
    const abs = Math.abs(amt)
    if (category === 'fuel') next.finance.fuelExpenses += abs
    else if (category === 'repair' || category === 'tow_emergency') next.finance.repairExpenses += abs
    else if (category === 'vehicle_purchase' || category === 'vehicle_upgrade') next.finance.vehiclePurchases += abs
  }
  next.finance.walletBalance = Math.max(0, Math.round(currentWallet))
  next.finance.netProfit = Math.round(
    next.finance.totalEarnings - next.finance.fuelExpenses - next.finance.repairExpenses - next.finance.vehiclePurchases,
  )
  next.finance.transactions = [rawTx, ...next.finance.transactions].slice(0, 80)
  next.updatedAt = Date.now()
  evaluateOfflineAchievements(next)
  return next
}

// ---------------------------------------------------------------------------
// IndexedDB Storage Driver + Safe Memory Fallback (for SSR / Node test runs)
// ---------------------------------------------------------------------------
const memStores: Record<(typeof STORES)[number], Map<string, unknown>> = {
  profiles: new Map(),
  statistics: new Map(),
  saves: new Map(),
  meta: new Map(),
}

let _dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (_dbPromise) return _dbPromise
  _dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'playerId' })
        if (!db.objectStoreNames.contains('statistics')) db.createObjectStore('statistics', { keyPath: 'profileId' })
        if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves', { keyPath: 'profileId' })
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return _dbPromise
}

async function idbPut<T extends object>(store: (typeof STORES)[number], key: string, value: T): Promise<void> {
  memStores[store].set(key, value)
  const db = await openDb()
  if (!db) {
    // Also mirror critical stats snapshot to localStorage fallback if available
    try {
      if (typeof localStorage !== 'undefined' && store === 'statistics') {
        localStorage.setItem(`blr-idb-fb-stats-${key}`, JSON.stringify(value))
      }
    } catch {
      /* ignore */
    }
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

async function idbGet<T>(store: (typeof STORES)[number], key: string): Promise<T | null> {
  const db = await openDb()
  if (!db) {
    const cached = memStores[store].get(key) as T | undefined
    if (cached) return cached
    try {
      if (typeof localStorage !== 'undefined' && store === 'statistics') {
        const raw = localStorage.getItem(`blr-idb-fb-stats-${key}`)
        if (raw) return JSON.parse(raw) as T
      }
    } catch {
      /* ignore */
    }
    return null
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly')
      const req = tx.objectStore(store).get(key)
      req.onsuccess = () => resolve((req.result as T) ?? null)
      req.onerror = () => resolve((memStores[store].get(key) as T) ?? null)
    } catch {
      resolve((memStores[store].get(key) as T) ?? null)
    }
  })
}

async function idbGetAll<T>(store: (typeof STORES)[number]): Promise<T[]> {
  const db = await openDb()
  if (!db) return Array.from(memStores[store].values()) as T[]
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly')
      const req = tx.objectStore(store).getAll()
      req.onsuccess = () => resolve((req.result as T[]) ?? [])
      req.onerror = () => resolve(Array.from(memStores[store].values()) as T[])
    } catch {
      resolve(Array.from(memStores[store].values()) as T[])
    }
  })
}

async function idbDelete(store: (typeof STORES)[number], key: string): Promise<void> {
  memStores[store].delete(key)
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

// Public Offline DB API
export async function listOfflineProfiles(): Promise<PlayerIdentityRecord[]> {
  const list = await idbGetAll<PlayerIdentityRecord>('profiles')
  return list.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
}

export async function createOfflineProfile(displayName: string): Promise<PlayerIdentityRecord> {
  const cleanName = displayName.trim().slice(0, 24) || 'Bengaluru Driver'
  const rec: PlayerIdentityRecord = {
    playerId: createEntityId('plr'),
    profileName: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    displayName: cleanName,
    rpCallsign: `KA-01-${Math.floor(100 + Math.random() * 899)}`,
    role: 'driver',
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
    offlineOnly: true,
  }
  await idbPut('profiles', rec.playerId, rec)
  await idbPut('statistics', rec.playerId, createEmptyStats(rec.playerId))
  await idbPut('meta', 'active_profile', { key: 'active_profile', value: rec.playerId })
  return rec
}

export async function getActiveOfflineProfile(): Promise<PlayerIdentityRecord> {
  const meta = await idbGet<{ key: string; value: string }>('meta', 'active_profile')
  if (meta?.value) {
    const existing = await idbGet<PlayerIdentityRecord>('profiles', meta.value)
    if (existing) {
      existing.lastActiveAt = Date.now()
      await idbPut('profiles', existing.playerId, existing)
      return existing
    }
  }
  const all = await listOfflineProfiles()
  if (all.length > 0) {
    await idbPut('meta', 'active_profile', { key: 'active_profile', value: all[0].playerId })
    return all[0]
  }
  return createOfflineProfile('Local Driver')
}

export async function switchOfflineProfile(playerId: string): Promise<PlayerIdentityRecord | null> {
  const found = await idbGet<PlayerIdentityRecord>('profiles', playerId)
  if (!found) return null
  found.lastActiveAt = Date.now()
  await idbPut('profiles', found.playerId, found)
  await idbPut('meta', 'active_profile', { key: 'active_profile', value: playerId })
  return found
}

export async function deleteOfflineProfile(playerId: string): Promise<void> {
  await idbDelete('profiles', playerId)
  await idbDelete('statistics', playerId)
  await idbDelete('saves', playerId)
}

export async function loadOfflineStats(profileId: string): Promise<OfflineStatsRecord> {
  const raw = await idbGet<OfflineStatsRecord>('statistics', profileId)
  const clean = sanitizeStats(raw, profileId)
  if (!raw) await idbPut('statistics', profileId, clean)
  return clean
}

export async function saveOfflineStats(stats: OfflineStatsRecord): Promise<void> {
  stats.updatedAt = Date.now()
  evaluateOfflineAchievements(stats)
  await idbPut('statistics', stats.profileId, stats)
}

export async function saveOfflineProfileSnapshot(snap: Omit<OfflineProfileSaveSnapshot, 'checksum' | 'updatedAt'>): Promise<void> {
  const body = JSON.stringify(snap)
  const record: OfflineProfileSaveSnapshot = {
    ...snap,
    updatedAt: Date.now(),
    checksum: computeChecksum(body),
  }
  await idbPut('saves', snap.profileId, record)
}

export async function loadOfflineProfileSnapshot(profileId: string): Promise<{ snapshot: OfflineProfileSaveSnapshot | null; valid: boolean }> {
  const raw = await idbGet<OfflineProfileSaveSnapshot>('saves', profileId)
  if (!raw) return { snapshot: null, valid: true }
  const { checksum, updatedAt: _u, ...rest } = raw
  const check = computeChecksum(JSON.stringify(rest))
  return { snapshot: raw, valid: checksum === check }
}

function collectLocalSaveState(): Record<string, string> {
  const out: Record<string, string> = {}
  try {
    if (typeof localStorage === 'undefined') return out
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('blr-')) continue
      // Skip ephemeral fallback/cache mirrors
      if (k.startsWith('blr-idb-fb-')) continue
      const val = localStorage.getItem(k)
      if (typeof val === 'string') out[k] = val
    }
  } catch {
    /* ignore storage read errors */
  }
  return out
}

function safeParseJson<T>(raw: string | undefined): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function buildBackupPayloadChecksum(env: Omit<OfflineBackupEnvelope, 'checksum'>): string {
  return computeChecksum(JSON.stringify(env))
}

export async function exportOfflineBackup(): Promise<OfflineBackupEnvelope> {
  const [profiles, statistics, saves] = await Promise.all([
    idbGetAll<PlayerIdentityRecord>('profiles'),
    idbGetAll<OfflineStatsRecord>('statistics'),
    idbGetAll<OfflineProfileSaveSnapshot>('saves'),
  ])
  const localState = collectLocalSaveState()
  const base: Omit<OfflineBackupEnvelope, 'checksum'> = {
    format: 'bengaluru_rp_backup_v2',
    appName: 'Rapid Taxi Simulator',
    exportedAt: new Date().toISOString(),
    profiles,
    statistics,
    saves,
    localState,
  }
  return {
    ...base,
    checksum: buildBackupPayloadChecksum(base),
  }
}

/** Validates a backup JSON string (v1 or v2) WITHOUT modifying any existing data. */
export function validateOfflineBackup(jsonText: string): {
  ok: boolean
  error?: string
  summary?: OfflineBackupSummary
  envelope?: OfflineBackupEnvelope
} {
  if (!jsonText || jsonText.trim().length < 2) {
    return { ok: false, error: 'Backup file is empty.' }
  }
  let parsed: Partial<OfflineBackupEnvelope>
  try {
    parsed = JSON.parse(jsonText) as Partial<OfflineBackupEnvelope>
  } catch {
    return { ok: false, error: 'Invalid backup file: could not parse JSON.' }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Invalid backup file structure.' }
  }
  if (parsed.format !== 'bengaluru_rp_backup_v1' && parsed.format !== 'bengaluru_rp_backup_v2') {
    return { ok: false, error: 'Unrecognized backup file format. Please choose a Rapid Taxi Simulator backup (.json).' }
  }
  if (!Array.isArray(parsed.profiles)) {
    return { ok: false, error: 'Backup file is missing player profile records.' }
  }

  // Verify integrity checksum if present (v2 exports always include one)
  if (parsed.format === 'bengaluru_rp_backup_v2' && typeof parsed.checksum === 'string' && parsed.checksum.length > 0) {
    const { checksum, ...rest } = parsed as OfflineBackupEnvelope
    const expected = buildBackupPayloadChecksum(rest)
    if (checksum !== expected) {
      return { ok: false, error: 'Backup file failed integrity check — file may be modified or corrupted.' }
    }
  }

  const ls = parsed.localState && typeof parsed.localState === 'object' ? parsed.localState : {}
  const profLocal = safeParseJson<{ displayName?: string }>(ls['blr-player-profile'])
  const walletLocal = safeParseJson<number>(ls['blr-wallet'])
  const companyLocal = safeParseJson<{ personalBank?: number }>(ls['blr-company-v1'])
  const bankLocal = safeParseJson<{ balance?: number }>(ls['blr-bank-wallet-v1'])
  const garageLocal = safeParseJson<{ owned?: string[] }>(ls['blr-garage-v2'])
  const careerLocal = safeParseJson<{ totalTrips?: number }>(ls['blr-career-v1'])
  const loansLocal = safeParseJson<Array<{ remainingBalance?: number; status?: string }>>(ls['blr-vehicle-loans-v1'])

  const firstStat = Array.isArray(parsed.statistics) && parsed.statistics[0] ? parsed.statistics[0] : null
  const totalTripsFromStats = firstStat
    ? (firstStat.career?.autoTrips ?? 0) +
      (firstStat.career?.bikeTaxiTrips ?? 0) +
      (firstStat.career?.taxiTrips ?? 0) +
      (firstStat.career?.busTrips ?? 0) +
      (firstStat.career?.foodDeliveries ?? 0)
    : 0

  const summary: OfflineBackupSummary = {
    format: parsed.format,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    profileCount: parsed.profiles.length,
    displayName: profLocal?.displayName || parsed.profiles[0]?.displayName || 'Local Driver',
    wallet: typeof walletLocal === 'number' && Number.isFinite(walletLocal) ? Math.round(walletLocal) : Math.round(firstStat?.finance?.walletBalance ?? 0),
    bankBalance:
      typeof bankLocal?.balance === 'number' && Number.isFinite(bankLocal.balance)
        ? Math.round(bankLocal.balance)
        : typeof companyLocal?.personalBank === 'number' && Number.isFinite(companyLocal.personalBank)
          ? Math.round(companyLocal.personalBank)
          : 0,
    vehiclesOwned: Array.isArray(garageLocal?.owned) ? garageLocal.owned.length : 0,
    totalTrips: typeof careerLocal?.totalTrips === 'number' ? careerLocal.totalTrips : totalTripsFromStats,
    activeLoans: Array.isArray(loansLocal) ? loansLocal.filter((l) => (l?.remainingBalance ?? 0) > 0 && l?.status !== 'paid').length : 0,
    localKeysCount: Object.keys(ls).length,
  }

  return { ok: true, summary, envelope: parsed as OfflineBackupEnvelope }
}

/**
 * Saves backup envelope using the native device Save File dialog when supported,
 * otherwise triggers a standard downloadable .json file (Android WebView & older browsers).
 */
export async function saveBackupToFile(
  env: OfflineBackupEnvelope,
): Promise<{ ok: boolean; cancelled?: boolean; fileName: string; method: 'picker' | 'download'; error?: string }> {
  const fileName = `rapid-taxi-backup-${new Date().toISOString().slice(0, 10)}.json`
  const jsonText = JSON.stringify(env, null, 2)
  try {
    const win = window as unknown as {
      AndroidBackup?: {
        saveFile?: (fileName: string, jsonContent: string) => void
      }
      __onAndroidBackupResult?: (ok: boolean, cancelled: boolean, error: string | null) => void
      showSaveFilePicker?: (opts: {
        suggestedName: string
        types: Array<{ description: string; accept: Record<string, string[]> }>
      }) => Promise<{
        createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>
      }>
    }
    if (typeof window !== 'undefined' && typeof win.AndroidBackup?.saveFile === 'function') {
      return await new Promise((resolve) => {
        let settled = false
        const finish = (res: { ok: boolean; cancelled?: boolean; fileName: string; method: 'picker' | 'download'; error?: string }) => {
          if (settled) return
          settled = true
          delete win.__onAndroidBackupResult
          resolve(res)
        }
        win.__onAndroidBackupResult = (ok, cancelled, error) => {
          finish({
            ok,
            cancelled: cancelled || undefined,
            fileName,
            method: 'picker',
            error: error ?? undefined,
          })
        }
        try {
          win.AndroidBackup!.saveFile!(fileName, jsonText)
        } catch (err) {
          finish({
            ok: false,
            fileName,
            method: 'picker',
            error: err instanceof Error ? err.message : 'Failed to open Android save dialog.',
          })
        }
      })
    }
    if (typeof window !== 'undefined' && typeof win.showSaveFilePicker === 'function') {
      try {
        const handle = await win.showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: 'Rapid Taxi Backup (JSON)', accept: { 'application/json': ['.json'] } }],
        })
        const writable = await handle.createWritable()
        await writable.write(jsonText)
        await writable.close()
        return { ok: true, fileName, method: 'picker' }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { ok: false, cancelled: true, fileName, method: 'picker' }
        }
        // Fall through smoothly to standard file download if blocked in iframe/WebView
      }
    }
    const blob = new Blob([jsonText], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return { ok: true, fileName, method: 'download' }
  } catch (err) {
    return { ok: false, fileName, method: 'download', error: err instanceof Error ? err.message : 'Failed to save backup file.' }
  }
}

export async function importOfflineBackup(jsonText: string): Promise<{
  ok: boolean
  restoredProfiles: number
  restoredLocalKeys: number
  summary?: OfflineBackupSummary
  error?: string
}> {
  const check = validateOfflineBackup(jsonText)
  if (!check.ok || !check.envelope) {
    return { ok: false, restoredProfiles: 0, restoredLocalKeys: 0, error: check.error ?? 'Invalid backup file.' }
  }
  const parsed = check.envelope
  try {
    let count = 0
    for (const p of parsed.profiles) {
      if (p && typeof p.playerId === 'string' && typeof p.displayName === 'string') {
        await idbPut('profiles', p.playerId, p)
        count++
      }
    }
    if (Array.isArray(parsed.statistics)) {
      for (const s of parsed.statistics) {
        if (s && typeof s.profileId === 'string') {
          await idbPut('statistics', s.profileId, sanitizeStats(s, s.profileId))
        }
      }
    }
    if (Array.isArray(parsed.saves)) {
      for (const sv of parsed.saves) {
        if (sv && typeof sv.profileId === 'string') {
          await idbPut('saves', sv.profileId, sv)
        }
      }
    }
    if (count > 0 && parsed.profiles[0]) {
      await idbPut('meta', 'active_profile', { key: 'active_profile', value: parsed.profiles[0].playerId })
    }

    let restoredLocalKeys = 0
    if (parsed.localState && typeof parsed.localState === 'object' && typeof localStorage !== 'undefined') {
      for (const [k, v] of Object.entries(parsed.localState)) {
        if (!k.startsWith('blr-') || typeof v !== 'string') continue
        try {
          localStorage.setItem(k, v)
          restoredLocalKeys++
        } catch {
          /* ignore quota error on single key */
        }
      }
    }

    return { ok: true, restoredProfiles: count, restoredLocalKeys, summary: check.summary }
  } catch {
    return { ok: false, restoredProfiles: 0, restoredLocalKeys: 0, error: 'Failed while restoring backup data.' }
  }
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}
