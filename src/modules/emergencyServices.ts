/**
 * Independent Police, Ambulance, Roadside Tow & Vehicle Repair Service Module.
 * Works offline today and maps directly onto future Emergency RP dispatch tickets.
 */

import { createEntityId, type EmergencyDispatchTicket } from './contracts'

export interface RepairGarageLocation {
  id: string
  name: string
  area: string
  x: number
  z: number
  hasTow: boolean
  hasHospital: boolean
}

export const SERVICE_GARAGES: RepairGarageLocation[] = [
  { id: 'gar-mg', name: 'MG Road Auto & Car Care', area: 'MG Road', x: 0, z: 20, hasTow: true, hasHospital: false },
  { id: 'gar-kor', name: 'Koramangala Service Bay', area: 'Koramangala', x: 40, z: 60, hasTow: true, hasHospital: false },
  { id: 'gar-ind', name: 'Indiranagar Motor Works', area: 'Indiranagar', x: 60, z: -20, hasTow: true, hasHospital: false },
  { id: 'hosp-st-marthas', name: 'St. Marthas Hospital', area: 'Nrupathunga Road', x: -2077.2, z: 454.1, hasTow: false, hasHospital: true },
  { id: 'hosp-hosmat', name: 'Hosmat Hospital', area: 'Magrath Road', x: 743.0, z: 569.0, hasTow: false, hasHospital: true },
  { id: 'hosp-csi', name: 'CSI Hospital', area: 'Coles Road', x: -611.0, z: -1642.0, hasTow: false, hasHospital: true },
  { id: 'gar-ec', name: 'Electronic City Express Garage', area: 'Electronic City', x: 80, z: 80, hasTow: true, hasHospital: false },
]

export function findNearestRepairGarage(x: number, z: number): { garage: RepairGarageLocation; distanceM: number } {
  let best = SERVICE_GARAGES[0]
  let bestD = Infinity
  for (const g of SERVICE_GARAGES) {
    const d = Math.hypot(g.x - x, g.z - z)
    if (d < bestD) {
      bestD = d
      best = g
    }
  }
  return { garage: best, distanceM: Math.round(bestD) }
}

export function findNearestHospital(x: number, z: number): { garage: RepairGarageLocation; distanceM: number } {
  let best = SERVICE_GARAGES[3]
  let bestD = Infinity
  for (const g of SERVICE_GARAGES) {
    if (!g.hasHospital) continue
    const d = Math.hypot(g.x - x, g.z - z)
    if (d < bestD) {
      bestD = d
      best = g
    }
  }
  return { garage: best, distanceM: Math.round(bestD) }
}

export function estimateRepairCost(damagePct: number, engineDamagePct = 0): number {
  const effective = Math.max(damagePct, engineDamagePct * 1.1)
  return Math.max(0, Math.round(effective * 2.2))
}

export function createEmergencyTicket(
  kind: EmergencyDispatchTicket['kind'],
  requesterId: string,
  pos: [number, number],
  damagePct: number,
): EmergencyDispatchTicket {
  const nearest = kind === 'ambulance' ? findNearestHospital(pos[0], pos[1]) : findNearestRepairGarage(pos[0], pos[1])
  const severity: EmergencyDispatchTicket['severity'] =
    damagePct >= 85 ? 'critical' : damagePct >= 45 ? 'medium' : 'low'
  const fee =
    kind === 'police' ? 0 : kind === 'ambulance' ? 120 : kind === 'tow' ? Math.max(90, Math.round(60 + damagePct * 2.4)) : estimateRepairCost(damagePct)
  return {
    ticketId: createEntityId('ems'),
    kind,
    requesterId,
    position: pos,
    severity,
    etaSec: Math.max(8, Math.round(nearest.distanceM / 6)),
    fee,
    status: 'dispatched',
    createdAt: Date.now(),
  }
}
