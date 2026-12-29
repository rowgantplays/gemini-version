import type { VehicleCategory } from './catalog'
import type { PresetName } from './graphicsSettings'
import { getKarnatakaSurfaceY, getRoadCondition, type SurfaceType } from './karnatakaWorld'
import { osmWorld } from './src/modules/osmWorldState'

export interface WheelGroundSample {
  y: number
  bumpY: number
  potholeHit: number
  speedBreaker: number
  roughness: number
  surface: SurfaceType
  isGhat: boolean
}

export interface WheelMount {
  ox: number // local X (+left in vehicle space facing +Z)
  oy: number // rest hub height above bottom-center origin (y=0)
  oz: number // local Z (+forward)
  radius: number
  isFront: boolean
}

export interface WheelSimState {
  compression: number // +upward compression from rest (m), clamped [-maxDroop, maxComp]
  prevCompression: number
  velocity: number // compression velocity (m/s)
  wheelWorldX: number
  wheelWorldZ: number
  groundY: number
  wheelWorldY: number // hub Y in world space (road + radius - tyreSquashOffset)
  hubOffsetY: number // vertical displacement relative to rest hub height
  tyreSquash: number // 0..0.14 vertical flattening under load
  steerAngle: number // Ackermann steering angle (rad)
  grip: number // 0.52..1.0 based on surface & rain
  grounded: boolean
  speedBreakerHit: number
  potholeHit: number
}

export interface SuspensionConfig {
  springK: number
  damperC: number
  maxComp: number // upward wheel travel limit (m)
  maxDroop: number // downward wheel droop limit (m)
  restLen: number
  antiRollK: number // anti-roll bar stiffness coupling left/right
  pitchTransferGain: number
  rollTransferGain: number
  maxPitchRad: number
  maxRollRad: number
  tyreCompliance: number // tyre squash per unit normalized load
  maxSteerRad: number
}

export interface SuspensionState {
  wheels: WheelSimState[]
  chassisY: number // sprung chassis bottom-center world Y
  chassisPitch: number // +dive forward on braking, -squat on accel (rad)
  chassisRoll: number // +roll right in left turn (rad)
  slopePitch: number // road slope along forward axis (rad)
  slopeRoll: number // road cross-slope along right axis (rad)
  heave: number // chassis vertical displacement from static road height (m)
  pitchVel: number
  rollVel: number
  frontCompAvg: number
  rearCompAvg: number
  avgGrip: number
  avgRoughness: number
  speedBreakerImpulse: number
  potholeImpulse: number
  surface: SurfaceType
  isGhat: boolean
}

/** Deterministic Indian road speed breakers on city avenues (smooth sinusoidal humps). */
export function getSpeedBreakerHeight(wx: number, wz: number): number {
  if (Math.abs(wx) > 102 || Math.abs(wz) > 102) return 0
  // Place speed breakers 7m before intersections along major avenues (every 40m block)
  const modX = ((wx % 40) + 40) % 40
  const modZ = ((wz % 40) + 40) % 40
  const nearXRoad = Math.abs(modZ - 0) < 3.2 || Math.abs(modZ - 20) < 3.2 || Math.abs(modZ - 40) < 3.2
  const nearZRoad = Math.abs(modX - 0) < 3.2 || Math.abs(modX - 20) < 3.2 || Math.abs(modX - 40) < 3.2
  let h = 0
  if (nearXRoad) {
    const d = Math.abs(modX - 13)
    if (d < 0.85) h = Math.max(h, Math.cos((d / 0.85) * (Math.PI * 0.5)) ** 2 * 0.095)
  }
  if (nearZRoad) {
    const d = Math.abs(modZ - 13)
    if (d < 0.85) h = Math.max(h, Math.cos((d / 0.85) * (Math.PI * 0.5)) ** 2 * 0.095)
  }
  return h
}

/** Sample exact wheel contact ground height + road texture characteristics under a single tyre. */
export function sampleWheelGround(wx: number, wz: number): WheelGroundSample {
  const baseY = getKarnatakaSurfaceY(wx, wz)
  const cond = getRoadCondition(wx, wz)
  const osmActive = osmWorld.isReady()
  const sb = !osmActive && cond.surface === 'city' ? getSpeedBreakerHeight(wx, wz) : 0
  // Inside legacy inner city grid, getKarnatakaSurfaceY returns flat road elevation — add bump & pothole depth per wheel.
  // On real Bengaluru OSM roads, keep the asphalt deck cleanly smooth so cars never hit phantom grid bumps.
  const localRelief = !osmActive && Math.abs(wx) <= 232 && Math.abs(wz) <= 232 ? cond.bumpY * 0.85 : 0
  return {
    y: baseY + localRelief + sb,
    bumpY: cond.bumpY,
    potholeHit: cond.potholeHit,
    speedBreaker: sb / 0.095,
    roughness: cond.roughness,
    surface: cond.surface,
    isGhat: cond.isGhat,
  }
}

export function getSuspensionConfig(category: VehicleCategory): SuspensionConfig {
  if (category === 'bus') {
    return {
      springK: 56,
      damperC: 12.2,
      maxComp: 0.14,
      maxDroop: 0.11,
      restLen: 0.14,
      antiRollK: 18,
      pitchTransferGain: 0.0042,
      rollTransferGain: 0.0055,
      maxPitchRad: 0.048,
      maxRollRad: 0.068,
      tyreCompliance: 0.055,
      maxSteerRad: 0.44,
    }
  }
  if (category === 'bike') {
    return {
      springK: 92,
      damperC: 15.0,
      maxComp: 0.10,
      maxDroop: 0.09,
      restLen: 0.11,
      antiRollK: 0,
      pitchTransferGain: 0.0062,
      rollTransferGain: 0.0,
      maxPitchRad: 0.068,
      maxRollRad: 0.34,
      tyreCompliance: 0.048,
      maxSteerRad: 0.50,
    }
  }
  if (category === 'auto') {
    return {
      springK: 82,
      damperC: 13.8,
      maxComp: 0.11,
      maxDroop: 0.09,
      restLen: 0.12,
      antiRollK: 12,
      pitchTransferGain: 0.0052,
      rollTransferGain: 0.0072,
      maxPitchRad: 0.058,
      maxRollRad: 0.095,
      tyreCompliance: 0.055,
      maxSteerRad: 0.52,
    }
  }
  // Cars (Hatchback, Classic Taxi, Executive Sedan) — realistic passenger suspension
  return {
    springK: 72,
    damperC: 14.0,
    maxComp: 0.13,
    maxDroop: 0.10,
    restLen: 0.13,
    antiRollK: 22,
    pitchTransferGain: 0.0054,
    rollTransferGain: 0.0064,
    maxPitchRad: 0.062,
    maxRollRad: 0.085,
    tyreCompliance: 0.065,
    maxSteerRad: 0.48,
  }
}

/** Build wheel mount points from real GLB wheels or virtual corner points for baked rigs. */
export function buildWheelMounts(
  rigWheels: { offset: [number, number, number]; radius: number; isFront: boolean }[],
  length: number,
  width: number,
  category: VehicleCategory,
): WheelMount[] {
  if (rigWheels.length >= 2) {
    return rigWheels.map((w) => ({
      ox: w.offset[0],
      oy: w.offset[1],
      oz: w.offset[2],
      radius: Math.max(0.14, w.radius),
      isFront: w.isFront || w.offset[2] > 0.05,
    }))
  }
  // Virtual suspension corners for models without separated wheel meshes (e.g. baked auto/bus/modern)
  const halfW = width * 0.42
  const frontZ = length * 0.31
  const rearZ = -length * 0.31
  const r = category === 'bus' ? 0.42 : category === 'auto' ? 0.24 : 0.31
  if (category === 'auto') {
    return [
      { ox: 0, oy: r, oz: frontZ, radius: r, isFront: true },
      { ox: halfW, oy: r, oz: rearZ, radius: r, isFront: false },
      { ox: -halfW, oy: r, oz: rearZ, radius: r, isFront: false },
    ]
  }
  return [
    { ox: halfW, oy: r, oz: frontZ, radius: r, isFront: true },
    { ox: -halfW, oy: r, oz: frontZ, radius: r, isFront: true },
    { ox: halfW, oy: r, oz: rearZ, radius: r, isFront: false },
    { ox: -halfW, oy: r, oz: rearZ, radius: r, isFront: false },
  ]
}

export function createSuspensionState(mounts: WheelMount[], startX: number, startZ: number, startY: number): SuspensionState {
  return {
    wheels: mounts.map((m) => ({
      compression: 0,
      prevCompression: 0,
      velocity: 0,
      wheelWorldX: startX + m.ox,
      wheelWorldZ: startZ + m.oz,
      groundY: startY,
      wheelWorldY: startY + m.radius,
      hubOffsetY: 0,
      tyreSquash: 0,
      steerAngle: 0,
      grip: 1,
      grounded: true,
      speedBreakerHit: 0,
      potholeHit: 0,
    })),
    chassisY: startY,
    chassisPitch: 0,
    chassisRoll: 0,
    slopePitch: 0,
    slopeRoll: 0,
    heave: 0,
    pitchVel: 0,
    rollVel: 0,
    frontCompAvg: 0,
    rearCompAvg: 0,
    avgGrip: 1,
    avgRoughness: 0.18,
    speedBreakerImpulse: 0,
    potholeImpulse: 0,
    surface: 'city',
    isGhat: false,
  }
}

/** Physics sub-steps matched to the user's Low / Medium / High / Ultra setting. */
export function getPhysicsSubsteps(quality: PresetName | 'Custom'): number {
  if (quality === 'Low') return 1
  if (quality === 'Medium') return 2
  if (quality === 'High') return 3
  return 4
}

/** Compute Ackermann left/right front wheel steering angles so inner wheel turns tighter. */
export function computeAckermannAngle(
  steerInput: number, // -1 (right) .. +1 (left)
  ox: number,
  speedMs: number,
  wheelbase: number,
  trackWidth: number,
  maxSteerRad: number,
): number {
  // Speed-sensitive steering limit: full lock at low speeds, gentler on highways
  const speedScale = 1 - 0.36 * Math.min(1, Math.abs(speedMs) / 28)
  const centerAngle = steerInput * maxSteerRad * speedScale
  if (Math.abs(centerAngle) < 0.002 || trackWidth < 0.2) return centerAngle
  const turnRadius = wheelbase / Math.tan(Math.abs(centerAngle))
  const isLeftTurn = centerAngle > 0
  const isLeftWheel = ox > 0
  const isInner = (isLeftTurn && isLeftWheel) || (!isLeftTurn && !isLeftWheel)
  const effRadius = Math.max(wheelbase * 0.65, turnRadius + (isInner ? -trackWidth * 0.5 : trackWidth * 0.5))
  return Math.sign(centerAngle) * Math.atan(wheelbase / effRadius)
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Step independent multi-wheel spring-damper suspension, chassis pitch/roll/heave,
 * tyre contact squash deformation, and Ackermann steering angles.
 */
export function stepSuspension(
  state: SuspensionState,
  mounts: WheelMount[],
  cfg: SuspensionConfig,
  params: {
    x: number
    z: number
    yaw: number
    speedMs: number
    accelMs2: number
    steerInput: number
    yawRate: number
    isWet: boolean
    category: VehicleCategory
    wheelbase: number
    trackWidth: number
    dt: number
    substeps?: number
  },
): void {
  const { x, z, yaw, speedMs, accelMs2, steerInput, yawRate, isWet, category, wheelbase, trackWidth } = params
  const steps = Math.max(1, Math.min(4, params.substeps ?? 2))
  const h = clamp(params.dt, 0, 0.05) / steps
  if (h <= 0) return

  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = fz // local +X points left when facing +Z (since fx=sin, fz=cos)
  const rz = -fx

  const wetGripMult = isWet ? 0.78 : 1.0
  // Lateral acceleration (m/s^2) driving outer-wheel load & body roll
  const lateralG = clamp(speedMs * yawRate, -11, 11)
  // Longitudinal acceleration (+accel = rear squat, -accel/braking = front dive)
  const longG = clamp(accelMs2, -12, 10)

  let sumGroundY = 0
  let sumFrontGround = 0
  let frontCount = 0
  let sumRearGround = 0
  let rearCount = 0
  let sumLeftGround = 0
  let leftCount = 0
  let sumRightGround = 0
  let rightCount = 0
  let maxSb = 0
  let maxPh = 0
  let sumRough = 0
  let sumGrip = 0
  let refSurface: SurfaceType = 'city'
  let refGhat = false

  // Sample exact terrain under EVERY individual wheel corner
  for (let i = 0; i < mounts.length; i++) {
    const m = mounts[i]
    const w = state.wheels[i]
    const wx = x + rx * m.ox + fx * m.oz
    const wz = z + rz * m.ox + fz * m.oz
    const gSample = sampleWheelGround(wx, wz)

    w.wheelWorldX = wx
    w.wheelWorldZ = wz
    w.groundY = gSample.y
    w.speedBreakerHit = gSample.speedBreaker
    w.potholeHit = gSample.potholeHit
    if (gSample.speedBreaker > maxSb) maxSb = gSample.speedBreaker
    if (gSample.potholeHit > maxPh) maxPh = gSample.potholeHit
    sumRough += gSample.roughness
    sumGroundY += gSample.y

    const surfaceGrip =
      gSample.surface === 'offroad' ? 0.66 : gSample.surface === 'rural' ? 0.80 : gSample.surface === 'highway' ? 1.0 : 0.96
    w.grip = clamp(surfaceGrip * wetGripMult, 0.52, 1.0)
    sumGrip += w.grip

    if (i === 0) {
      refSurface = gSample.surface
      refGhat = gSample.isGhat
    }
    if (m.isFront) {
      sumFrontGround += gSample.y
      frontCount++
    } else {
      sumRearGround += gSample.y
      rearCount++
    }
    if (m.ox > 0.05) {
      sumLeftGround += gSample.y
      leftCount++
    } else if (m.ox < -0.05) {
      sumRightGround += gSample.y
      rightCount++
    }
  }

  const avgGround = sumGroundY / Math.max(1, mounts.length)
  const targetSlopePitch =
    frontCount > 0 && rearCount > 0
      ? Math.atan2(sumFrontGround / frontCount - sumRearGround / rearCount, Math.max(1.1, wheelbase))
      : 0
  const targetSlopeRoll =
    leftCount > 0 && rightCount > 0
      ? Math.atan2(sumLeftGround / leftCount - sumRightGround / rightCount, Math.max(0.8, trackWidth))
      : 0

  state.slopePitch += (targetSlopePitch - state.slopePitch) * clamp(params.dt * 4.5, 0, 1)
  state.slopeRoll += (targetSlopeRoll - state.slopeRoll) * clamp(params.dt * 5.5, 0, 1)
  state.avgRoughness = sumRough / Math.max(1, mounts.length)
  state.avgGrip = sumGrip / Math.max(1, mounts.length)
  state.speedBreakerImpulse = maxSb
  state.potholeImpulse = maxPh
  state.surface = refSurface
  state.isGhat = refGhat

  // Run fixed sub-steps for crisp, bounce-free spring-damper integration
  for (let sub = 0; sub < steps; sub++) {
    let frontC = 0
    let rearC = 0

    for (let i = 0; i < mounts.length; i++) {
      const m = mounts[i]
      const w = state.wheels[i]
      w.prevCompression = w.compression

      // Expected local road height relative to smoothed macro plane + direct speed breaker / pothole travel
      const relGround = w.groundY - (avgGround + Math.sin(state.slopePitch) * m.oz + Math.sin(state.slopeRoll) * m.ox)
      const bumpTravel = (w.speedBreakerHit * 0.085 - w.potholeHit * 0.065) * clamp(Math.abs(speedMs) / 4, 0.25, 1.0)
      // Dynamic weight-transfer target compression from acceleration, braking & cornering
      const longWeight = (m.isFront ? -longG : longG) * cfg.pitchTransferGain
      const latSign = m.ox > 0.05 ? -1 : m.ox < -0.05 ? 1 : 0
      const latWeight = category === 'bike' ? 0 : latSign * lateralG * cfg.rollTransferGain * (1 + (cfg.antiRollK > 0 ? 0 : 0.25))

      let targetComp = clamp(relGround + bumpTravel + longWeight + latWeight, -cfg.maxDroop, cfg.maxComp)

      // Progressive bump-stop stiffness when approaching max travel (prevents clipping/bottoming out!)
      const nearLimit =
        w.compression > cfg.maxComp * 0.78 || w.compression < -cfg.maxDroop * 0.78 ? 1.85 : 1.0
      const force = (targetComp - w.compression) * (cfg.springK * nearLimit) - w.velocity * cfg.damperC
      w.velocity += force * h
      w.compression += w.velocity * h

      if (w.compression > cfg.maxComp) {
        w.compression = cfg.maxComp
        if (w.velocity > 0) w.velocity *= -0.15
      } else if (w.compression < -cfg.maxDroop) {
        w.compression = -cfg.maxDroop
        if (w.velocity < 0) w.velocity *= -0.15
      }

      if (m.isFront) frontC += w.compression
      else rearC += w.compression
    }

    // Anti-roll bar coupling between left/right pairs to prevent excessive sideways wobble
    if (cfg.antiRollK > 0 && mounts.length >= 4) {
      for (const isF of [true, false]) {
        const leftIdx = mounts.findIndex((m) => m.isFront === isF && m.ox > 0.05)
        const rightIdx = mounts.findIndex((m) => m.isFront === isF && m.ox < -0.05)
        if (leftIdx >= 0 && rightIdx >= 0) {
          const wl = state.wheels[leftIdx]
          const wr = state.wheels[rightIdx]
          const diff = wl.compression - wr.compression
          const corr = diff * cfg.antiRollK * h * 0.08
          wl.velocity -= corr * 6
          wr.velocity += corr * 6
        }
      }
    }

    const fAvg = frontCount > 0 ? frontC / frontCount : 0
    const rAvg = rearCount > 0 ? rearC / rearCount : 0
    state.frontCompAvg = fAvg
    state.rearCompAvg = rAvg

    // Chassis pitch & roll emerge organically from independent corner compressions!
    const compPitch = (fAvg - rAvg) / Math.max(1.2, wheelbase)
    let targetPitch = clamp(compPitch, -cfg.maxPitchRad, cfg.maxPitchRad)

    let targetRoll = 0
    if (category === 'bike') {
      targetRoll = clamp(-steerInput * speedMs * 0.032, -cfg.maxRollRad, cfg.maxRollRad)
    } else if (leftCount > 0 && rightCount > 0) {
      let lSum = 0
      let rSum = 0
      for (let i = 0; i < mounts.length; i++) {
        if (mounts[i].ox > 0.05) lSum += state.wheels[i].compression
        else if (mounts[i].ox < -0.05) rSum += state.wheels[i].compression
      }
      const compRoll = (rSum / rightCount - lSum / leftCount) / Math.max(0.9, trackWidth)
      targetRoll = clamp(compRoll * 1.15, -cfg.maxRollRad, cfg.maxRollRad)
    }

    // Damped chassis rotational spring-dampers for silky, natural body movement
    const pForce = (targetPitch - state.chassisPitch) * 64 - state.pitchVel * 13.5
    state.pitchVel += pForce * h
    state.chassisPitch += state.pitchVel * h

    const rForce = (targetRoll - state.chassisRoll) * 58 - state.rollVel * 12.8
    state.rollVel += rForce * h
    state.chassisRoll += state.rollVel * h
  }

  // Compute sprung chassis height from average corner compressions so body sits naturally over tyres
  let avgComp = 0
  for (let i = 0; i < mounts.length; i++) {
    const m = mounts[i]
    const w = state.wheels[i]
    avgComp += w.compression

    // Visible tyre contact patch deformation (vertical squash) under load/bumps/braking
    const loadNorm = clamp(0.28 + Math.max(0, w.compression) / cfg.maxComp, 0, 1.45)
    w.tyreSquash = clamp(loadNorm * cfg.tyreCompliance, 0, 0.12)
    // Pin wheel bottom flush on road surface (minus half squash so bottom contact stays glued!)
    const effectiveRadius = m.radius * (1 - w.tyreSquash)
    w.wheelWorldY = w.groundY + effectiveRadius
    w.hubOffsetY = w.compression
    w.grounded = true

    // Ackermann steering angle on front wheels
    w.steerAngle = m.isFront
      ? computeAckermannAngle(steerInput, m.ox, speedMs, wheelbase, trackWidth, cfg.maxSteerRad)
      : 0
  }
  avgComp /= Math.max(1, mounts.length)

  // Chassis settles down under positive average compression (braking squat / corner load / bump absorption)
  state.heave = clamp(-avgComp * 0.62, -cfg.maxComp * 0.72, cfg.maxDroop * 0.65)
  state.chassisY = avgGround + state.heave
}
