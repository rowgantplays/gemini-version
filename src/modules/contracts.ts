/**
 * Future Multiplayer RP Architecture — Canonical Domain Contracts & Module Boundaries.
 *
 * The current build runs 100% offline with a local authoritative loop.
 * These interfaces isolate local state from future server-authoritative multiplayer
 * so RP features (sessions, sync, chat, orgs, police/EMS, anti-cheat economy)
 * can plug in later without rewriting vehicle physics, AI, or UI modules.
 */

export type EntityIdPrefix = 'plr' | 'veh' | 'tx' | 'evt' | 'job' | 'org' | 'ems' | 'msg'

let _seq = 0
export function createEntityId(prefix: EntityIdPrefix): string {
  _seq = (_seq + 1) & 0xfffff
  const ts = Date.now().toString(36)
  const rand = Math.floor(Math.random() * 0xffff).toString(36).padStart(3, '0')
  return `${prefix}_${ts}_${_seq.toString(36)}_${rand}`
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

// 1. Player Profiles & Identity
export interface PlayerIdentityRecord {
  playerId: string // e.g. plr_...
  profileName: string
  displayName: string
  rpCallsign: string
  role: 'citizen' | 'driver' | 'police' | 'paramedic' | 'mechanic' | 'business_owner'
  createdAt: number
  lastActiveAt: number
  offlineOnly: boolean
}

// 2. Character Movement & Animation Sync State
export interface CharacterSyncSnapshot {
  playerId: string
  position: Vec3
  yaw: number
  velocity: Vec3
  action: 'idle' | 'walk' | 'run' | 'jump' | 'swim' | 'dance' | 'fight' | 'talk' | 'sit' | 'driving'
  danceStyle?: 'bhangra' | 'house' | 'classical'
  hp: number
  oxygen: number
  wantedLevel: number
  vehicleId?: string | null
  timestamp: number
}

// 3. Vehicle Physics & Ownership
export interface VehicleDamageZones {
  front: number // 0..100
  rear: number // 0..100
  left: number // 0..100
  right: number // 0..100
  engine: number // 0..100
  overall: number // 0..100
  headlightsBroken: boolean
  taillightsBroken: boolean
  windshieldCracked: boolean
  brokenDown: boolean
  lastImpactZone: 'none' | 'front' | 'rear' | 'left' | 'right'
  lastImpactSeverity: number // 0..1
  lastImpactAt: number
}

export function createCleanDamageZones(baseDamage = 0): VehicleDamageZones {
  const d = Math.max(0, Math.min(100, baseDamage))
  return {
    front: d * 0.6,
    rear: d * 0.3,
    left: d * 0.2,
    right: d * 0.2,
    engine: d * 0.7,
    overall: d,
    headlightsBroken: d >= 72,
    taillightsBroken: d >= 78,
    windshieldCracked: d >= 60,
    brokenDown: d >= 96,
    lastImpactZone: 'none',
    lastImpactSeverity: 0,
    lastImpactAt: 0,
  }
}

export interface SharedVehicleSnapshot {
  vehicleId: string
  ownerId: string
  catalogId: string
  plateNumber: string
  position: Vec3
  yaw: number
  speedMs: number
  steer: number
  lightsOn: boolean
  indicator: '' | 'KeyQ' | 'KeyE' | 'Hazard'
  damage: VehicleDamageZones
  fuel: number
  locked: boolean
  occupantIds: string[]
  timestamp: number
}

// 4. Economy & Server-Authoritative Transaction Contracts
export type EconomyTxCategory =
  | 'ride_fare'
  | 'delivery_fare'
  | 'bus_fare'
  | 'tip'
  | 'fuel'
  | 'repair'
  | 'tow_emergency'
  | 'vehicle_purchase'
  | 'vehicle_upgrade'
  | 'shop_purchase'
  | 'violation_fine'
  | 'mission_reward'
  | 'fleet_income'
  | 'refund'

export interface EconomyTransaction {
  txId: string
  playerId: string
  category: EconomyTxCategory
  amount: number // positive income, negative expense
  balanceAfter: number
  description: string
  timestamp: number
  authoritativeSource: 'local_offline' | 'server_verified'
}

export interface AntiCheatValidationResult {
  accepted: boolean
  reason?: string
  sanitizedAmount?: number
}

export interface EconomyValidatorAdapter {
  validateTransaction(tx: EconomyTransaction, currentBalance: number): AntiCheatValidationResult
}

// 5. Jobs, Missions, Organizations & Businesses
export interface RpOrganization {
  orgId: string
  name: string
  kind: 'transport_company' | 'police_dept' | 'hospital_ems' | 'mechanic_guild' | 'delivery_coop'
  ownerId: string
  memberIds: string[]
  treasuryBalance: number
}

export interface RpJobContract {
  jobId: string
  kind: 'Auto' | 'BikeTaxi' | 'CarTaxi' | 'Bus' | 'Delivery' | 'Police' | 'Ambulance' | 'Tow'
  assignedPlayerId: string | null
  vehicleId: string | null
  reward: number
  status: 'open' | 'active' | 'completed' | 'cancelled'
}

// 6. Inventory & Properties
export interface InventoryItemRecord {
  itemId: string
  kind: 'food' | 'repair_kit' | 'fuel_can' | 'medkit' | 'key'
  label: string
  qty: number
}

export interface PropertyRecord {
  propertyId: string
  ownerId: string
  kind: 'apartment' | 'garage' | 'shop' | 'office' | 'warehouse'
  worldPos: [number, number]
  tier: number
}

// 7. Police, Hospital & Emergency RP Dispatch
export interface EmergencyDispatchTicket {
  ticketId: string
  kind: 'police' | 'ambulance' | 'tow' | 'repair'
  requesterId: string
  position: [number, number]
  severity: 'low' | 'medium' | 'critical'
  etaSec: number
  fee: number
  status: 'pending' | 'dispatched' | 'arrived' | 'resolved'
  createdAt: number
}

// 8. Communication & Notifications
export type ChatChannel = 'local' | 'global' | 'job' | 'org' | 'police_ems' | 'system'

export interface ChatMessageRecord {
  msgId: string
  channel: ChatChannel
  senderId: string
  senderName: string
  text: string
  timestamp: number
}

export interface VoiceChannelAdapter {
  joinChannel(channel: ChatChannel, playerId: string): Promise<void>
  leaveChannel(): Promise<void>
  setMuted(muted: boolean): void
  isConnected(): boolean
}

// 9. Future Multiplayer Session Adapter (Stub Interface Only — NOT connected yet)
export interface WorldInteractionEvent {
  eventId: string
  actorId: string
  targetId?: string
  kind: 'collision' | 'enter_vehicle' | 'exit_vehicle' | 'enter_shop' | 'horn' | 'talk' | 'dance' | 'fight' | 'emergency_call'
  position: Vec3
  payload?: Record<string, number | string | boolean>
  timestamp: number
}

export interface MultiplayerSessionAdapter {
  readonly mode: 'offline' | 'multiplayer'
  connect(sessionCode: string, identity: PlayerIdentityRecord): Promise<{ ok: boolean; error?: string }>
  disconnect(): Promise<void>
  publishPlayerState(snap: CharacterSyncSnapshot): void
  publishVehicleState(snap: SharedVehicleSnapshot): void
  publishEvent(evt: WorldInteractionEvent): void
  sendChat(msg: Omit<ChatMessageRecord, 'msgId' | 'timestamp'>): void
  onRemotePlayers(cb: (players: CharacterSyncSnapshot[]) => void): () => void
  onRemoteVehicles(cb: (vehicles: SharedVehicleSnapshot[]) => void): () => void
  onChat(cb: (msg: ChatMessageRecord) => void): () => void
}

/** Default offline-only adapter keeping single-player local state cleanly separated. */
export const OFFLINE_SESSION_ADAPTER: MultiplayerSessionAdapter = {
  mode: 'offline',
  async connect() {
    return { ok: false, error: 'Offline single-player mode active' }
  },
  async disconnect() {},
  publishPlayerState() {},
  publishVehicleState() {},
  publishEvent() {},
  sendChat() {},
  onRemotePlayers() {
    return () => {}
  },
  onRemoteVehicles() {
    return () => {}
  },
  onChat() {
    return () => {}
  },
}

/** Safe local validator stub mirroring future server-side anti-cheat economy rules. */
export const LOCAL_ECONOMY_VALIDATOR: EconomyValidatorAdapter = {
  validateTransaction(tx, currentBalance) {
    if (!Number.isFinite(tx.amount) || Math.abs(tx.amount) > 10_000_000) {
      return { accepted: false, reason: 'Invalid transaction amount' }
    }
    const sanitized = Math.round(tx.amount)
    if (sanitized < 0 && currentBalance + sanitized < 0) {
      return { accepted: true, sanitizedAmount: -Math.max(0, currentBalance) }
    }
    return { accepted: true, sanitizedAmount: sanitized }
  },
}
