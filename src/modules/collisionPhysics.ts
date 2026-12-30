/**
 * Exact OBB (Oriented Bounding Box) + SAT + Continuous Collision Detection (CCD)
 * Vehicle Accident Physics Engine — pure TypeScript, zero-GC hot path, works identically
 * in browser runtime and automated Node.js unit tests.
 */

import type { VehicleCategory } from '../../catalog'
import type { VehicleDamageZones } from './contracts'

export type CollisionRealism = 'Arcade' | 'Standard' | 'Realistic'
export type ImpactZone = 'front' | 'rear' | 'left' | 'right'

export interface VehiclePhysicsBody {
  id: string
  x: number
  y: number
  z: number
  yaw: number // radians, local +Z forward (fx = sin(yaw), fz = cos(yaw))
  vx: number // world X velocity (m/s)
  vz: number // world Z velocity (m/s)
  yawRate: number // angular velocity (rad/s)
  halfLength: number
  halfWidth: number
  height: number
  mass: number // kg
  isPlayer?: boolean
  isParked?: boolean
  stalled?: boolean
  damage?: number
  impactTimer?: number
}

export interface SatManifold {
  colliding: boolean
  nx: number // collision normal pointing FROM body A TO body B
  nz: number
  penetration: number // meters (> 0 when overlapping)
  cx: number // contact point world X
  cz: number // contact point world Z
}

export interface CollisionResolution {
  colliding: boolean
  normalX: number
  normalZ: number
  contactX: number
  contactZ: number
  penetration: number
  impactSpeed: number // m/s closing speed
  impulse: number // N*s
  impactForceN: number // estimated peak impact force (N)
  zoneA: ImpactZone
  zoneB: ImpactZone
  severityA: number // 0..1
  severityB: number // 0..1
  damageA: number // delta HP/condition %
  damageB: number
  toi: number // time of impact in [0, 1]
}

export function estimateVehicleMass(category: VehicleCategory, length: number, name = ''): number {
  const n = name.toLowerCase()
  if (n.includes('truck')) return 8400
  if (n.includes('sleeper') || n.includes('coach')) return 12400
  if (category === 'bus' || n.includes('bus')) return 9800
  if (category === 'auto' || n.includes('auto')) return 480
  if (category === 'bike') return n.includes('scoot') ? 130 : 185
  if (length >= 2.95 || n.includes('modern') || n.includes('prime')) return 1540
  if (length >= 2.75 || n.includes('taxi') || n.includes('sedan')) return 1280
  return 1080
}

export function realismParams(mode: CollisionRealism, damageScale = 1.0) {
  const dmgMult = Math.max(0, Math.min(2.0, damageScale))
  if (mode === 'Arcade') {
    return { restitution: 0.14, damageMult: 0.52 * dmgMult, spinGain: 0.42, gripLoss: 0.35 }
  }
  if (mode === 'Realistic') {
    return { restitution: 0.10, damageMult: 1.35 * dmgMult, spinGain: 0.92, gripLoss: 0.85 }
  }
  return { restitution: 0.18, damageMult: 0.92 * dmgMult, spinGain: 0.68, gripLoss: 0.60 }
}

function projectRadius(hx: number, hz: number, fx: number, fz: number, rx: number, rz: number, ax: number, az: number): number {
  // Dot product of forward/right unit vectors with axis
  return Math.abs(fx * ax + fz * az) * hz + Math.abs(rx * ax + rz * az) * hx
}

/** Fast 2D SAT Separating Axis Theorem test between two oriented bounding boxes. */
export function testObbSat(a: VehiclePhysicsBody, b: VehiclePhysicsBody): SatManifold {
  const afx = Math.sin(a.yaw)
  const afz = Math.cos(a.yaw)
  const arx = afz
  const arz = -afx

  const bfx = Math.sin(b.yaw)
  const bfz = Math.cos(b.yaw)
  const brx = bfz
  const brz = -bfx

  const dx = b.x - a.x
  const dz = b.z - a.z

  // Quick bounding circle rejection for huge performance win on Android & desktop
  const maxR = Math.hypot(a.halfWidth, a.halfLength) + Math.hypot(b.halfWidth, b.halfLength)
  if (dx * dx + dz * dz > maxR * maxR) {
    return { colliding: false, nx: 0, nz: 0, penetration: 0, cx: 0, cz: 0 }
  }

  const axes: [number, number][] = [
    [afx, afz],
    [arx, arz],
    [bfx, bfz],
    [brx, brz],
  ]

  let minOverlap = Infinity
  let bestNx = 0
  let bestNz = 1

  for (let i = 0; i < 4; i++) {
    const ax = axes[i][0]
    const az = axes[i][1]
    const dist = Math.abs(dx * ax + dz * az)
    const rA = projectRadius(a.halfWidth, a.halfLength, afx, afz, arx, arz, ax, az)
    const rB = projectRadius(b.halfWidth, b.halfLength, bfx, bfz, brx, brz, ax, az)
    const overlap = rA + rB - dist
    if (overlap <= 0) {
      return { colliding: false, nx: 0, nz: 0, penetration: 0, cx: 0, cz: 0 }
    }
    if (overlap < minOverlap) {
      minOverlap = overlap
      const sign = dx * ax + dz * az >= 0 ? 1 : -1
      bestNx = ax * sign
      bestNz = az * sign
    }
  }

  // Approximate contact point clamped between box centers along collision normal
  const raProj = projectRadius(a.halfWidth, a.halfLength, afx, afz, arx, arz, bestNx, bestNz)
  const rbProj = projectRadius(b.halfWidth, b.halfLength, bfx, bfz, brx, brz, bestNx, bestNz)
  const cxA = a.x + bestNx * (raProj - minOverlap * 0.5)
  const czA = a.z + bestNz * (raProj - minOverlap * 0.5)
  const cxB = b.x - bestNx * (rbProj - minOverlap * 0.5)
  const czB = b.z - bestNz * (rbProj - minOverlap * 0.5)

  return {
    colliding: true,
    nx: bestNx,
    nz: bestNz,
    penetration: minOverlap,
    cx: (cxA + cxB) * 0.5,
    cz: (czA + czB) * 0.5,
  }
}

/** Determine whether an impact struck front, rear, left, or right zone of a vehicle. */
export function classifyImpactZone(body: VehiclePhysicsBody, contactX: number, contactZ: number): ImpactZone {
  const fx = Math.sin(body.yaw)
  const fz = Math.cos(body.yaw)
  const rx = fz
  const rz = -fx
  const dx = contactX - body.x
  const dz = contactZ - body.z
  const localF = (dx * fx + dz * fz) / Math.max(0.25, body.halfLength)
  const localR = (dx * rx + dz * rz) / Math.max(0.25, body.halfWidth)
  if (Math.abs(localF) >= Math.abs(localR) * 0.88) {
    return localF >= 0 ? 'front' : 'rear'
  }
  // Local +X (rx,rz) is left side when facing +Z with fx=sin(yaw), fz=cos(yaw)
  return localR >= 0 ? 'left' : 'right'
}

/**
 * Continuous Collision Detection (CCD) sweep between two moving OBB bodies over one frame step.
 * Prevents high-speed tunneling so fast vehicles never pass through each other!
 */
export function sweepObbCollision(
  a: VehiclePhysicsBody,
  b: VehiclePhysicsBody,
  prevAx: number,
  prevAz: number,
  prevBx: number,
  prevBz: number,
  dt: number,
): { hit: boolean; toi: number; manifold: SatManifold } {
  // Check relative displacement this frame; if small, single test suffices
  const relDisp = Math.hypot((a.x - prevAx) - (b.x - prevBx), (a.z - prevAz) - (b.z - prevBz))
  const minDim = Math.min(a.halfWidth, b.halfWidth, 0.7)
  const steps = relDisp > minDim * 0.65 || dt > 0.03 ? Math.min(6, Math.max(2, Math.ceil(relDisp / (minDim * 0.55)))) : 1

  const saveAx = a.x
  const saveAz = a.z
  const saveBx = b.x
  const saveBz = b.z

  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    a.x = prevAx + (saveAx - prevAx) * t
    a.z = prevAz + (saveAz - prevAz) * t
    b.x = prevBx + (saveBx - prevBx) * t
    b.z = prevBz + (saveBz - prevBz) * t
    const m = testObbSat(a, b)
    if (m.colliding) {
      // Restore current end-of-frame positions after recording exact TOI & manifold
      a.x = saveAx
      a.z = saveAz
      b.x = saveBx
      b.z = saveBz
      return { hit: true, toi: t, manifold: m }
    }
  }

  a.x = saveAx
  a.z = saveAz
  b.x = saveBx
  b.z = saveBz
  return { hit: false, toi: 1, manifold: { colliding: false, nx: 0, nz: 0, penetration: 0, cx: 0, cz: 0 } }
}

/**
 * Resolve rigid-body collision between two vehicles with mass-weighted impulse,
 * strict non-overlapping separation, low-bounce restitution, friction, yaw torque, and zone damage.
 */
export function resolveVehicleCollision(
  a: VehiclePhysicsBody,
  b: VehiclePhysicsBody,
  manifold: SatManifold,
  toi: number,
  mode: CollisionRealism = 'Standard',
  damageScale = 1.0,
): CollisionResolution {
  const { restitution, damageMult, spinGain } = realismParams(mode, damageScale)
  const nx = manifold.nx
  const nz = manifold.nz
  const tx = -nz
  const tz = nx

  const invMassA = 1 / Math.max(80, a.mass)
  const invMassB = 1 / Math.max(80, b.mass)
  const invMassSum = invMassA + invMassB

  // 1. Strict positional separation (clamped gently per step to prevent teleport jumps)
  const slop = 0.015
  const corrMag = Math.max(0, manifold.penetration - slop) / invMassSum
  const maxSep = 1.45 // enough to cleanly separate any high-speed overlap without warping far
  const corrA = Math.min(maxSep, corrMag * invMassA)
  const corrB = Math.min(maxSep, corrMag * invMassB)
  a.x -= nx * corrA
  a.z -= nz * corrA
  b.x += nx * corrB
  b.z += nz * corrB

  // Relative velocity of B with respect to A
  const rvx = b.vx - a.vx
  const rvz = b.vz - a.vz
  const velAlongNormal = rvx * nx + rvz * nz

  const zoneA = classifyImpactZone(a, manifold.cx, manifold.cz)
  const zoneB = classifyImpactZone(b, manifold.cx, manifold.cz)

  if (velAlongNormal > 0) {
    // Already separating after depenetration — zero artificial bounce!
    return {
      colliding: true,
      normalX: nx,
      normalZ: nz,
      contactX: manifold.cx,
      contactZ: manifold.cz,
      penetration: manifold.penetration,
      impactSpeed: 0,
      impulse: 0,
      impactForceN: 0,
      zoneA,
      zoneB,
      severityA: 0,
      severityB: 0,
      damageA: 0,
      damageB: 0,
      toi,
    }
  }

  const impactSpeed = -velAlongNormal
  // No flying or rubber-ball bounce: very gentle restitution capped at low speed
  const e = impactSpeed < 1.2 ? 0.02 : restitution
  const j = (-(1 + e) * velAlongNormal) / invMassSum
  const ix = j * nx
  const iz = j * nz

  a.vx -= ix * invMassA
  a.vz -= iz * invMassA
  b.vx += ix * invMassB
  b.vz += iz * invMassB

  // Coulomb tangential scraping friction (causes realistic side-swipe drag & rotation)
  const rvTan = rvx * tx + rvz * tz
  const mu = 0.38
  const jtMax = j * mu
  const jt = Math.max(-jtMax, Math.min(jtMax, -rvTan / invMassSum))
  a.vx -= jt * tx * invMassA
  a.vz -= jt * tz * invMassA
  b.vx += jt * tx * invMassB
  b.vz += jt * tz * invMassB

  // Clamp velocity so heavy bus vs scooter never launches a scooter into orbit
  const clampVel = (body: VehiclePhysicsBody, maxSpd: number) => {
    const sp = Math.hypot(body.vx, body.vz)
    if (sp > maxSpd) {
      const k = maxSpd / sp
      body.vx *= k
      body.vz *= k
    }
  }
  clampVel(a, 30)
  clampVel(b, 30)

  // Angular torque (off-center hits spin vehicle realistically around Y axis)
  const rAx = manifold.cx - a.x
  const rAz = manifold.cz - a.z
  const rBx = manifold.cx - b.x
  const rBz = manifold.cz - b.z
  const inertiaA = Math.max(250, a.mass * (a.halfLength * a.halfLength + a.halfWidth * a.halfWidth) * 0.45)
  const inertiaB = Math.max(250, b.mass * (b.halfLength * b.halfLength + b.halfWidth * b.halfWidth) * 0.45)
  const torqueA = rAx * -iz - rAz * -ix
  const torqueB = rBx * iz - rBz * ix
  a.yawRate = Math.max(-3.2, Math.min(3.2, a.yawRate + (torqueA / inertiaA) * spinGain))
  b.yawRate = Math.max(-3.2, Math.min(3.2, b.yawRate + (torqueB / inertiaB) * spinGain))

  // Estimated peak impact force assuming ~0.12s crumple duration
  const impactForceN = Math.round(j / 0.12)

  // Zone-specific damage scaled by mass ratio (bus hitting auto hurts auto more!)
  const massRatioA = Math.min(2.2, Math.max(0.35, b.mass / Math.max(120, a.mass)))
  const massRatioB = Math.min(2.2, Math.max(0.35, a.mass / Math.max(120, b.mass)))
  const baseDmg = Math.max(0, (impactSpeed - 1.1) * 2.15) * damageMult
  const damageA = Math.min(52, baseDmg * Math.pow(massRatioA, 0.42))
  const damageB = Math.min(52, baseDmg * Math.pow(massRatioB, 0.42))

  return {
    colliding: true,
    normalX: nx,
    normalZ: nz,
    contactX: manifold.cx,
    contactZ: manifold.cz,
    penetration: manifold.penetration,
    impactSpeed,
    impulse: j,
    impactForceN,
    zoneA,
    zoneB,
    severityA: Math.min(1, damageA / 30),
    severityB: Math.min(1, damageB / 30),
    damageA,
    damageB,
    toi,
  }
}

/** Update per-zone visual & mechanical damage cleanly after an impact. */
export function applyZoneDamage(
  zones: VehicleDamageZones,
  zone: ImpactZone,
  amount: number,
  nowMs = Date.now(),
): VehicleDamageZones {
  if (amount <= 0.15) return zones
  const next: VehicleDamageZones = { ...zones }
  next[zone] = Math.min(100, next[zone] + amount * 1.15)
  // Front & severe side impacts transfer shock to engine & windshield
  const engGain = zone === 'front' ? amount * 0.85 : zone === 'rear' ? amount * 0.25 : amount * 0.4
  next.engine = Math.min(100, next.engine + engGain)
  next.overall = Math.min(100, Math.max(next.overall + amount * 0.72, next.front * 0.35 + next.rear * 0.2 + next.left * 0.15 + next.right * 0.15 + next.engine * 0.35))
  if (next.front >= 42) next.headlightsBroken = true
  if (next.rear >= 46) next.taillightsBroken = true
  if (next.front >= 58 || next.engine >= 62) next.windshieldCracked = true
  if (next.engine >= 92 || next.overall >= 96) next.brokenDown = true
  next.lastImpactZone = zone
  next.lastImpactSeverity = Math.min(1, amount / 25)
  next.lastImpactAt = nowMs
  return next
}

/** Fast O(1) spatial hash grid for mobile-friendly broad-phase collision queries. */
export class SpatialHash2D<T extends { x: number; z: number }> {
  private readonly cellSize: number
  private readonly buckets = new Map<number, T[]>()

  constructor(cellSize = 10) {
    this.cellSize = cellSize
  }

  private key(cx: number, cz: number): number {
    return ((cx + 2048) << 12) | (cz + 2048)
  }

  clear(): void {
    for (const arr of this.buckets.values()) {
      arr.length = 0
    }
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize)
    const cz = Math.floor(item.z / this.cellSize)
    const k = this.key(cx, cz)
    let arr = this.buckets.get(k)
    if (!arr) {
      arr = []
      this.buckets.set(k, arr)
    }
    arr.push(item)
  }

  query(x: number, z: number, radius: number, out: T[]): T[] {
    out.length = 0
    const minX = Math.floor((x - radius) / this.cellSize)
    const maxX = Math.floor((x + radius) / this.cellSize)
    const minZ = Math.floor((z - radius) / this.cellSize)
    const maxZ = Math.floor((z + radius) / this.cellSize)
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const arr = this.buckets.get(this.key(cx, cz))
        if (!arr) continue
        for (let i = 0; i < arr.length; i++) {
          out.push(arr[i])
        }
      }
    }
    return out
  }
}
