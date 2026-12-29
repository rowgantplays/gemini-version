/**
 * Zero-GC Shared Traffic & Collision Runtime Bus.
 * Links player vehicle, AI traffic vehicles, emergency dispatch, and debug wireframe renderer
 * through ONE single source of truth so physics never drifts from rendered meshes.
 */

import { SpatialHash2D, type VehiclePhysicsBody } from './collisionPhysics'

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

export const trafficBus = {
  playerBody: null as VehiclePhysicsBody | null,
  playerId: 'plr_local',
  playerVehicleId: 'veh_player_auto',
  aiBodies: [] as VehiclePhysicsBody[],
  spatialHash: new SpatialHash2D<VehiclePhysicsBody>(10),
  pendingAiImpacts: new Map<string, AiImpactFeedback>(),
  debugContacts: [] as DebugContactEvent[],
  recentAccidentAt: 0,
  recentAccidentPos: [0, 0] as [number, number],
  recentAccidentSeverity: 0,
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
