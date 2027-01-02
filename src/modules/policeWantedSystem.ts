/**
 * GTA-Style 5-Star Police & Wanted Level System
 *
 * Uses strictly real GLB assets already installed in `/public/models/`:
 * - Officers: indian-police-officer.glb, indian-female-police-officer.glb
 * - Vehicles: indian-police-car.glb, police-motorcycle.glb
 *
 * Features:
 * - 1★ to 5★ escalation driven by witnessed offences
 * - Distance & line-of-sight detection (`seenByPolice`)
 * - Wanted decays ONLY after escaping police detection
 * - Apprehension ("BUSTED") & Escape ("EVADED") states with saved consequences
 */

export const POLICE_ASSET_URLS = {
  maleOfficer: '/models/npcs/indian-police-officer.glb',
  femaleOfficer: '/models/npcs/indian-female-police-officer.glb',
  policeCar: '/models/vehicles/indian-police-car.glb',
  policeBike: '/models/vehicles/police-motorcycle.glb',
} as const

export const POLICE_NPC_IDS = ['indian-police-officer', 'indian-female-police-officer'] as const

export type WantedPhase = 'clear' | 'pursuit' | 'escaping' | 'busted' | 'evaded'

export interface WantedSnapshot {
  stars: number // 0..5
  phase: WantedPhase
  seenByPolice: boolean
  /** 0..1 progress toward losing wanted level while out of sight. */
  escapeProgress: number
  /** 0..1 progress toward getting busted when surrounded/stopped. */
  bustedProgress: number
  activeUnits: number
  activeOfficers: number
  lastFine: number
  lastOffence: string
}

export interface WantedStatsSave {
  timesBusted: number
  timesEscaped: number
  totalFinesPaid: number
  highestStars: number
}

const WANTED_STATS_KEY = 'rts_wanted_stats_v1'

export function loadWantedStats(): WantedStatsSave {
  const def: WantedStatsSave = { timesBusted: 0, timesEscaped: 0, totalFinesPaid: 0, highestStars: 0 }
  try {
    if (typeof localStorage === 'undefined') return def
    const raw = localStorage.getItem(WANTED_STATS_KEY)
    if (!raw) return def
    const p = JSON.parse(raw) as Partial<WantedStatsSave>
    return {
      timesBusted: Number(p.timesBusted) || 0,
      timesEscaped: Number(p.timesEscaped) || 0,
      totalFinesPaid: Number(p.totalFinesPaid) || 0,
      highestStars: Math.min(5, Number(p.highestStars) || 0),
    }
  } catch {
    return def
  }
}

export function saveWantedStats(stats: WantedStatsSave): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WANTED_STATS_KEY, JSON.stringify(stats))
    }
  } catch {
    // ignore storage errors
  }
}

/** Unit composition & fair pursuit intensity per wanted star (1..5). */
export function getPoliceResponseConfig(stars: number): {
  targetVehicles: number
  targetFootOfficers: number
  chaseSpeedMs: number
  detectionRadiusM: number
  escapeDurationSec: number
  bustedFine: number
  responseDelaySec: number
  bustDurationSec: number
  bustRadiusFootM: number
  bustRadiusVehM: number
  investigateOnly: boolean
  /** 0-3 stars: batons/lathis ONLY. 4-5 stars: firearms authorized. */
  weaponMode: 'baton' | 'firearm'
  /** Player must be sufficiently weakened (HP <= threshold) before officers can complete an arrest. */
  arrestMaxPlayerHp: number
  batonDamage: number
  firearmDamage: number
} {
  switch (Math.max(0, Math.min(5, Math.floor(stars)))) {
    case 1:
      return {
        targetVehicles: 0,
        targetFootOfficers: 2,
        chaseSpeedMs: 4.1,
        detectionRadiusM: 34,
        escapeDurationSec: 10,
        bustedFine: 150,
        responseDelaySec: 2.2,
        bustDurationSec: 2.6,
        bustRadiusFootM: 2.6,
        bustRadiusVehM: 4.5,
        investigateOnly: false,
        weaponMode: 'baton',
        arrestMaxPlayerHp: 40,
        batonDamage: 10,
        firearmDamage: 0,
      }
    case 2:
      return {
        targetVehicles: 1,
        targetFootOfficers: 2,
        chaseSpeedMs: 13.0,
        detectionRadiusM: 48,
        escapeDurationSec: 13,
        bustedFine: 350,
        responseDelaySec: 2.6,
        bustDurationSec: 2.4,
        bustRadiusFootM: 2.7,
        bustRadiusVehM: 4.8,
        investigateOnly: false,
        weaponMode: 'baton',
        arrestMaxPlayerHp: 42,
        batonDamage: 12,
        firearmDamage: 0,
      }
    case 3:
      return {
        targetVehicles: 2,
        targetFootOfficers: 3,
        chaseSpeedMs: 16.0,
        detectionRadiusM: 60,
        escapeDurationSec: 17,
        bustedFine: 650,
        responseDelaySec: 2.0,
        bustDurationSec: 2.2,
        bustRadiusFootM: 2.8,
        bustRadiusVehM: 5.0,
        investigateOnly: false,
        weaponMode: 'baton',
        arrestMaxPlayerHp: 45,
        batonDamage: 14,
        firearmDamage: 0,
      }
    case 4:
      return {
        targetVehicles: 3,
        targetFootOfficers: 4,
        chaseSpeedMs: 18.8,
        detectionRadiusM: 72,
        escapeDurationSec: 21,
        bustedFine: 1100,
        responseDelaySec: 1.6,
        bustDurationSec: 2.1,
        bustRadiusFootM: 2.9,
        bustRadiusVehM: 5.2,
        investigateOnly: false,
        weaponMode: 'firearm',
        arrestMaxPlayerHp: 45,
        batonDamage: 15,
        firearmDamage: 13,
      }
    case 5:
      return {
        targetVehicles: 4,
        targetFootOfficers: 5,
        chaseSpeedMs: 21.0,
        detectionRadiusM: 84,
        escapeDurationSec: 25,
        bustedFine: 1800,
        responseDelaySec: 1.4,
        bustDurationSec: 2.0,
        bustRadiusFootM: 3.0,
        bustRadiusVehM: 5.4,
        investigateOnly: false,
        weaponMode: 'firearm',
        arrestMaxPlayerHp: 45,
        batonDamage: 16,
        firearmDamage: 16,
      }
    default:
      return {
        targetVehicles: 0,
        targetFootOfficers: 0,
        chaseSpeedMs: 0,
        detectionRadiusM: 26,
        escapeDurationSec: 10,
        bustedFine: 0,
        responseDelaySec: 2.4,
        bustDurationSec: 3.0,
        bustRadiusFootM: 2.6,
        bustRadiusVehM: 4.5,
        investigateOnly: true,
        weaponMode: 'baton',
        arrestMaxPlayerHp: 40,
        batonDamage: 0,
        firearmDamage: 0,
      }
  }
}

export type OffenceKind =
  | 'fight'
  | 'gunshot'
  | 'hijack_civilian'
  | 'hijack_police'
  | 'hit_police'
  | 'ram_vehicle'
  | 'high_risk_job'

export const OFFENCE_CONFIG: Record<OffenceKind, { minStars: number; deltaStars: number; label: string; witnessDelaySec: number }> = {
  fight: { minStars: 1, deltaStars: 1, label: 'Street disturbance', witnessDelaySec: 2.2 },
  gunshot: { minStars: 2, deltaStars: 1, label: 'Weapon discharged', witnessDelaySec: 1.8 },
  hijack_civilian: { minStars: 1, deltaStars: 1, label: 'Vehicle stolen', witnessDelaySec: 2.5 },
  hijack_police: { minStars: 3, deltaStars: 2, label: 'Police vehicle stolen!', witnessDelaySec: 0.9 },
  hit_police: { minStars: 2, deltaStars: 2, label: 'Assault on officer!', witnessDelaySec: 0.6 },
  ram_vehicle: { minStars: 1, deltaStars: 1, label: 'Reckless collision', witnessDelaySec: 2.4 },
  high_risk_job: { minStars: 2, deltaStars: 2, label: 'Suspicious late-night cargo', witnessDelaySec: 2.8 },
}

export interface PoliceOffenceEvent {
  kind: OffenceKind
  x: number
  z: number
  atMs: number
}

const _offenceListeners = new Set<(ev: PoliceOffenceEvent) => void>()

export function emitPoliceOffence(kind: OffenceKind, x: number, z: number): void {
  const ev: PoliceOffenceEvent = { kind, x, z, atMs: Date.now() }
  _offenceListeners.forEach((fn) => fn(ev))
}

export function subscribePoliceOffences(fn: (ev: PoliceOffenceEvent) => void): () => void {
  _offenceListeners.add(fn)
  return () => {
    _offenceListeners.delete(fn)
  }
}

/** Shared live runtime wanted snapshot readable by HUD/AI without React prop churn. */
export const policeRuntime: WantedSnapshot = {
  stars: 0,
  phase: 'clear',
  seenByPolice: false,
  escapeProgress: 0,
  bustedProgress: 0,
  activeUnits: 0,
  activeOfficers: 0,
  lastFine: 0,
  lastOffence: '',
}
