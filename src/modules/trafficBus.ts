/**
 * Zero-GC Shared Traffic & Collision Runtime Bus.
 * Links player vehicle, AI traffic vehicles, hijacked vehicle state, police units,
 * emergency dispatch, and debug wireframe renderer through ONE single source of truth.
 */

import type { VehicleCategory } from '../../catalog'
import { SpatialHash2D, type VehiclePhysicsBody } from './collisionPhysics'
import type { OfficialGlbKind } from './vehicleModelManager'

export interface AiImpactFeedback {
  id: string
  dvx: number
  dvz: number
  dYawRate: number
  damageDelta: number
  sepX: number
  sepZ: number
}

export interface DebugContactEvent {
  x: number
  y: number
  z: number
  nx: number
  nz: number
  force: number
  until: number
}

export interface CrashSparkEvent {
  x: number
  y: number
  z: number
  nx: number
  nz: number
  severity: number
}

export interface AiInteractableVehicle {
  id: string
  aiIndex: number
  slotKey: string
  label: string
  category: VehicleCategory
  x: number
  y: number
  z: number
  heading: number
  speed: number
  length: number
  width: number
  height: number
  glbUrl?: string
  officialKind?: OfficialGlbKind
  driverArch: number
  paxArches: number[]
  locked: boolean
  isPolice: boolean
  isBus: boolean
}

export interface HitMeta {
  headshot?: boolean
  isMelee?: boolean
  hitPos?: [number, number, number]
  attackerName?: string
  weaponLabel?: string
}

export interface HitResult {
  dealt: number
  hpAfter: number
  killed: boolean
  headshot: boolean
}

export interface PoliceHitTarget {
  id: string
  kind: 'officer' | 'vehicle' | 'npc'
  displayName?: string
  x: number
  y: number
  z: number
  radius: number
  height: number
  hp: number
  maxHp?: number
  onHit?: (damage: number, meta?: HitMeta) => HitResult | void
}

export interface ActiveHealthBar {
  id: string
  name: string
  kind: 'npc' | 'officer'
  hp: number
  maxHp: number
  screenX: number
  screenY: number
  dist: number
  lastHitAt: number
}

export interface HitFxEvent {
  x: number
  y: number
  z: number
  kind: 'blood' | 'headshot' | 'fist' | 'spark'
  createdAt: number
}

export interface PlayerDamageEvent {
  damage: number
  attackerName: string
  attackerKind: 'npc' | 'officer' | 'weapon'
  weaponLabel?: string
}

export interface WeaponTracerEvent {
  sx: number
  sy: number
  sz: number
  ex: number
  ey: number
  ez: number
  hit: boolean
  createdAt: number
}

export const trafficBus = {
  playerBody: null as VehiclePhysicsBody | null,
  playerId: 'plr_local',
  playerVehicleId: 'veh_player_auto',
  aiBodies: [] as VehiclePhysicsBody[],
  spatialHash: new SpatialHash2D<VehiclePhysicsBody>(10),
  pendingAiImpacts: new Map<string, AiImpactFeedback>(),
  pendingCrashSparks: [] as CrashSparkEvent[],
  debugContacts: [] as DebugContactEvent[],
  recentAccidentAt: 0,
  recentAccidentPos: [0, 0] as [number, number],
  recentAccidentSeverity: 0,
  /** AI vehicles within interaction range (~20m) published by OsmTrafficAndPeds each frame. */
  nearbyInteractables: [] as AiInteractableVehicle[],
  /** IDs (`ai_${c.id}`) currently driven/parked by the player so AI never duplicates them or their driver. */
  hijackedAiIds: new Set<string>(),
  /** Optional active police officers/vehicles exposed for weapon ray-hit detection & LOS checks. */
  policeTargets: [] as PoliceHitTarget[],
  /** Active civilian pedestrians exposed for gunfire & fist combat detection. */
  npcTargets: [] as PoliceHitTarget[],
  /** Damaged NPCs/officers whose floating health bar is currently shown. */
  activeHealthBars: [] as ActiveHealthBar[],
  /** Lightweight pooled hit-FX queue consumed inside OpenWorldPlayer useFrame. */
  pendingHitFx: [] as HitFxEvent[],
  /** Player damage events emitted by angry NPCs and police officers. */
  pendingPlayerDamage: [] as PlayerDamageEvent[],
  /** Recent weapon tracer streaks (drawn inside existing 3D canvas). */
  tracers: [] as WeaponTracerEvent[],
  /** Live player HP (0..100) synced from OpenWorldPlayer / App for fair baton-first arrest checks. */
  playerHp: 100,
  /** True while player is playing death collapse animation & awaiting hospital respawn. */
  playerDead: false,
  /** Epoch ms until which incoming damage is ignored after safe hospital respawn. */
  playerSpawnShieldUntil: 0,
}

export function queueHitFx(x: number, y: number, z: number, kind: HitFxEvent['kind']): void {
  const list = trafficBus.pendingHitFx
  list.push({ x, y, z, kind, createdAt: Date.now() })
  if (list.length > 16) list.shift()
}

export function queuePlayerDamage(ev: PlayerDamageEvent): void {
  if (!Number.isFinite(ev.damage) || ev.damage <= 0) return
  const list = trafficBus.pendingPlayerDamage
  list.push(ev)
  if (list.length > 12) list.shift()
}

export function upsertHealthBar(entry: ActiveHealthBar): void {
  const bars = trafficBus.activeHealthBars
  if (entry.hp <= 0) {
    removeHealthBar(entry.id)
    return
  }
  const idx = bars.findIndex((b) => b.id === entry.id)
  if (idx >= 0) {
    bars[idx] = entry
  } else {
    bars.push(entry)
    if (bars.length > 10) bars.shift()
  }
}

export function removeHealthBar(id: string): void {
  const bars = trafficBus.activeHealthBars
  const idx = bars.findIndex((b) => b.id === id)
  if (idx >= 0) bars.splice(idx, 1)
}

export function queueCrashSpark(
  x: number,
  y: number,
  z: number,
  nx: number,
  nz: number,
  severity: number,
): void {
  const list = trafficBus.pendingCrashSparks
  list.push({ x, y, z, nx, nz, severity: Math.max(0.15, Math.min(1, severity)) })
  if (list.length > 10) list.shift()
}

export function queueAiImpact(fb: AiImpactFeedback): void {
  const existing = trafficBus.pendingAiImpacts.get(fb.id)
  if (!existing) {
    trafficBus.pendingAiImpacts.set(fb.id, fb)
  } else {
    existing.dvx += fb.dvx
    existing.dvz += fb.dvz
    existing.dYawRate += fb.dYawRate
    existing.damageDelta += fb.damageDelta
    existing.sepX += fb.sepX
    existing.sepZ += fb.sepZ
  }
}

export function recordDebugContact(
  x: number,
  y: number,
  z: number,
  nx: number,
  nz: number,
  force: number,
  nowSec: number,
): void {
  const list = trafficBus.debugContacts
  list.push({ x, y, z, nx, nz, force, until: nowSec + 1.4 })
  if (list.length > 24) list.shift()
}
