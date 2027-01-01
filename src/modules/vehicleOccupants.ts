// ─── Vehicle Drivers, Riders & Passengers — Shared Seat, Pose & Window System ───
// Pure TypeScript module shared by AI Traffic (Scene.tsx), Player Vehicle (drive.tsx),
// GLB material shader (kit.ts), and automated verification tests.
//
// Coordinate Convention (matches kit.ts & vehicleModels.ts):
//   +Z = vehicle forward (hood / windshield)
//   -Z = vehicle rear (trunk / tail)
//   +Y = up (y = 0 is bottom of tyres flush on asphalt)
//   +X = LEFT side (curb / passenger door side in India LHT)
//   -X = RIGHT side (driver side in India RHD)
//
// Human Archetype Reference (humanModels.ts, unscaled):
//   Hip pivot (pelvis/butt)   = y: 0.72
//   Shoulder pivot (arms)     = y: 1.24 (0.52 above hip)
//   Top of head / hair        = y: 1.72 (1.00 above hip)

export type OccupantVehicleClass =
  | 'motorcycle'
  | 'scooter'
  | 'auto'
  | 'coupe'
  | 'sedan'
  | 'hatchback'
  | 'taxi'
  | 'police'
  | 'van'
  | 'truck'
  | 'minibus'
  | 'citybus'
  | 'coach'

export interface SeatSlot {
  id: string
  role: 'driver' | 'passenger'
  /** Local pelvis/hip anchor point inside the vehicle (meters, y = seat cushion top). */
  x: number
  seatY: number
  z: number
  /** Character scale guaranteed to keep head inside roofInnerY. */
  scale: number
  /** Door exit side on X (+1 = India LEFT curb door, -1 = RIGHT door). */
  doorSide: -1 | 1
  /** Extra outward thigh rotation (rad) for straddling motorcycle tanks. */
  legSpread: number
  /** Forward torso lean (rad) — bikes lean slightly into handlebars. */
  torsoLean: number
}

export interface SteeringWheelSpec {
  x: number
  y: number
  z: number
  radius: number
  tiltX: number
  isHandlebar: boolean
}

/**
 * Local-space cabin window aperture mask for GLB vehicles whose windows are painted
 * into a single opaque texture. Keeps pillars, roofline, hood, doors & floor 100% solid.
 */
export interface CabinWindowSpec {
  enabled: boolean
  /** Window lower beltline Y (above doors/hood). */
  minY: number
  /** Window upper header Y (strictly below roof edge). */
  maxY: number
  /** Cabin rear-to-front Z bounds for side windows. */
  sideMinZ: number
  sideMaxZ: number
  /** Front windshield Z threshold (forward faces with z > frontZ and y in [minY, maxY]). */
  frontZ: number
  /** Rear window Z threshold (rear faces with z < rearZ and y in [minY, maxY]). */
  rearZ: number
  /** Maximum luminance (0..1) considered dark tinted window glass (0 = cut whole aperture). */
  maxGlassLuma: number
  /** Minimum abs(x) for side-wall cutout (preserves interior seats/floor). */
  sideMinAbsX: number
  /** If true, cuts open side cabin bays (like Bengaluru auto-rickshaws) regardless of tint. */
  openSides: boolean
  /** Interior dark floor/seat-backing anchor height inside vehicle. */
  interiorFloorY: number
  /** Approximate inner roof clearance Y for head-clip assertions. */
  roofInnerY: number
}

export interface VehicleOccupantSpec {
  vehicleClass: OccupantVehicleClass
  /** True for motorcycles/scooters where rider sits exposed on saddle. */
  isOpenTwoWheeler: boolean
  /** True if vehicle carries a steering wheel / handlebar visible behind glass. */
  showSteeringControl: boolean
  steering: SteeringWheelSpec
  driverSeat: SeatSlot
  passengerSeats: SeatSlot[]
  maxAiPassengers: number
  windowSpec: CabinWindowSpec
}

export interface SeatedPose {
  /** Local Y origin for the human group so hip pivot lands exactly at seat.seatY. */
  originY: number
  torsoPitch: number
  torsoRoll: number
  torsoYaw: number
  leftArmX: number
  leftArmZ: number
  rightArmX: number
  rightArmZ: number
  leftLegX: number
  leftLegZ: number
  rightLegX: number
  rightLegZ: number
}

export function classifyVehicleForOccupants(name: string): OccupantVehicleClass {
  const n = name.toLowerCase()
  if (n.includes('moto')) return 'motorcycle'
  if (n.includes('scooter')) return 'scooter'
  if (n.includes('auto')) return 'auto'
  if (n.includes('truck')) return 'truck'
  if (n.includes('police')) return 'police'
  if (n.includes('taxi') || n.includes('cab')) return 'taxi'
  if (n.includes('coupe')) return 'coupe'
  if (n.includes('hatch')) return 'hatchback'
  if (n.includes('van')) return 'van'
  if (n.includes('mini bus') || n.includes('sbus') || n.includes('shuttle')) return 'minibus'
  if (n.includes('sleeper') || n.includes('coach')) return 'coach'
  if (n.includes('bus') || n.includes('city bus')) return 'citybus'
  return 'sedan'
}

/**
 * Clamp seated scale so hip + 1.00 * scale never exceeds roofInnerY (zero head clipping!).
 */
function safeSeatedScale(desired: number, seatY: number, roofInnerY: number, isOpenTwoWheeler: boolean): number {
  if (isOpenTwoWheeler) return desired
  const maxAllowed = (roofInnerY - seatY - 0.04) / 1.0
  return Math.max(0.56, Math.min(desired, maxAllowed))
}

/**
 * Compute accurate driver seat, passenger seats, steering control, and window cutout bounds
 * directly from each vehicle's real scaled dimensions (length, width, height).
 */
export function getVehicleOccupantSpec(
  name: string,
  length: number,
  width: number,
  height: number,
): VehicleOccupantSpec {
  const vc = classifyVehicleForOccupants(name)

  // ── Motorcycle (open two-wheeler, contoured saddle y≈0.76..0.86) ──
  if (vc === 'motorcycle') {
    const rider: SeatSlot = {
      id: 'driver',
      role: 'driver',
      x: 0,
      seatY: 0.78,
      z: -0.22,
      scale: 0.94,
      doorSide: 1,
      legSpread: 0.24,
      torsoLean: 0.22,
    }
    const pillion: SeatSlot = {
      id: 'pax_0',
      role: 'passenger',
      x: 0,
      seatY: 0.87,
      z: -0.58,
      scale: 0.91,
      doorSide: 1,
      legSpread: 0.22,
      torsoLean: 0.14,
    }
    return {
      vehicleClass: vc,
      isOpenTwoWheeler: true,
      showSteeringControl: false, // bike already has procedural handlebars
      steering: { x: 0, y: 1.02, z: 0.34, radius: 0.28, tiltX: -0.2, isHandlebar: true },
      driverSeat: rider,
      passengerSeats: [pillion],
      maxAiPassengers: 1,
      windowSpec: {
        enabled: false,
        minY: 0,
        maxY: 0,
        sideMinZ: 0,
        sideMaxZ: 0,
        frontZ: 99,
        rearZ: -99,
        maxGlassLuma: 0,
        sideMinAbsX: 99,
        openSides: false,
        interiorFloorY: 0.4,
        roofInnerY: 3.0,
      },
    }
  }

  // ── Scooter (open step-through scooter.glb, scaled 2.02m, saddle y≈0.76..0.82) ──
  if (vc === 'scooter') {
    const rider: SeatSlot = {
      id: 'driver',
      role: 'driver',
      x: 0,
      seatY: 0.76,
      z: -0.18,
      scale: 0.90,
      doorSide: 1,
      legSpread: 0.12,
      torsoLean: 0.08,
    }
    const pillion: SeatSlot = {
      id: 'pax_0',
      role: 'passenger',
      x: 0,
      seatY: 0.81,
      z: -0.56,
      scale: 0.88,
      doorSide: 1,
      legSpread: 0.14,
      torsoLean: 0.06,
    }
    return {
      vehicleClass: vc,
      isOpenTwoWheeler: true,
      showSteeringControl: false,
      steering: { x: 0, y: 0.99, z: 0.34, radius: 0.27, tiltX: -0.15, isHandlebar: true },
      driverSeat: rider,
      passengerSeats: [pillion],
      maxAiPassengers: 1,
      windowSpec: {
        enabled: false,
        minY: 0,
        maxY: 0,
        sideMinZ: 0,
        sideMaxZ: 0,
        frontZ: 99,
        rearZ: -99,
        maxGlassLuma: 0,
        sideMinAbsX: 99,
        openSides: false,
        interiorFloorY: 0.26,
        roofInnerY: 3.0,
      },
    }
  }

  // ── Auto Rickshaw (auto.glb 2.75x1.51x1.79m & auto2.glb 2.75x1.50x2.03m) ──
  if (vc === 'auto') {
    const isTallAuto2 = height >= 1.92
    const roofInnerY = isTallAuto2 ? Math.min(height * 0.86, 1.76) : Math.min(height * 0.89, 1.58)
    const seatY = isTallAuto2 ? 0.66 : 0.56
    const drvScale = safeSeatedScale(isTallAuto2 ? 0.90 : 0.86, seatY, roofInnerY, false)
    const paxScale = safeSeatedScale(isTallAuto2 ? 0.86 : 0.82, seatY + 0.02, roofInnerY, false)
    return {
      vehicleClass: vc,
      isOpenTwoWheeler: false,
      showSteeringControl: true,
      steering: {
        x: 0,
        y: isTallAuto2 ? 1.04 : 0.94,
        z: 0.64,
        radius: 0.25,
        tiltX: -0.25,
        isHandlebar: true,
      },
      driverSeat: {
        id: 'driver',
        role: 'driver',
        x: 0,
        seatY,
        z: isTallAuto2 ? 0.24 : 0.28,
        scale: drvScale,
        doorSide: 1,
        legSpread: 0.16,
        torsoLean: 0.12,
      },
      passengerSeats: [
        { id: 'pax_0', role: 'passenger', x: 0.34, seatY: seatY + 0.02, z: -0.44, scale: paxScale * 0.94, doorSide: 1, legSpread: 0.05, torsoLean: 0.02 },
        { id: 'pax_1', role: 'passenger', x: -0.34, seatY: seatY + 0.02, z: -0.44, scale: paxScale * 0.94, doorSide: -1, legSpread: 0.05, torsoLean: 0.02 },
        { id: 'pax_2', role: 'passenger', x: 0, seatY: seatY + 0.02, z: -0.52, scale: paxScale * 0.88, doorSide: 1, legSpread: 0.03, torsoLean: 0.02 },
      ],
      maxAiPassengers: 3,
      windowSpec: {
        enabled: true,
        minY: height * 0.44,
        maxY: height * 0.86,
        sideMinZ: -length * 0.36,
        sideMaxZ: length * 0.3,
        frontZ: length * 0.24,
        rearZ: -length * 0.42,
        maxGlassLuma: 0.48,
        sideMinAbsX: width * 0.34,
        openSides: true,
        interiorFloorY: isTallAuto2 ? 0.34 : 0.26,
        roofInnerY,
      },
    }
  }

  // ── Cargo Truck (procedural translucent glass cab! Right-hand drive) ──
  if (vc === 'truck') {
    const roofInnerY = 1.96
    const seatY = 0.96
    const drvScale = safeSeatedScale(0.92, seatY, roofInnerY, false)
    return {
      vehicleClass: vc,
      isOpenTwoWheeler: false,
      showSteeringControl: true,
      steering: { x: -0.33, y: 1.38, z: 1.62, radius: 0.24, tiltX: -0.45, isHandlebar: false },
      driverSeat: {
        id: 'driver',
        role: 'driver',
        x: -0.33,
        seatY,
        z: 1.24,
        scale: drvScale,
        doorSide: -1,
        legSpread: 0.06,
        torsoLean: 0.08,
      },
      passengerSeats: [
        { id: 'pax_0', role: 'passenger', x: 0.33, seatY, z: 1.24, scale: drvScale * 0.98, doorSide: 1, legSpread: 0.04, torsoLean: 0.02 },
      ],
      maxAiPassengers: 1,
      windowSpec: {
        // Procedural truck already uses translucent MeshPhysicalMaterial glass
        enabled: false,
        minY: 1.26,
        maxY: 1.82,
        sideMinZ: 0.82,
        sideMaxZ: 1.62,
        frontZ: 1.6,
        rearZ: 0.72,
        maxGlassLuma: 0.5,
        sideMinAbsX: 0.55,
        openSides: false,
        interiorFloorY: 0.72,
        roofInnerY,
      },
    }
  }

  // ── Buses (Mini Bus, Shuttle, City Bus, Coach, Sleeper) ──
  if (vc === 'minibus' || vc === 'citybus' || vc === 'coach') {
    const isLong = vc !== 'minibus'
    const roofInnerY = height * 0.87
    const seatY = height * (vc === 'coach' ? 0.44 : 0.38)
    const drvScale = safeSeatedScale(0.92, seatY, roofInnerY, false)
    const paxScale = safeSeatedScale(0.88, seatY, roofInnerY, false)
    const halfW = width * 0.5
    const rowX = halfW * 0.62
    const drvX = -halfW * 0.52
    const drvZ = length * 0.35

    // Arrange multiple window-row passenger seats on BOTH left and right sides
    const passengerSeats: SeatSlot[] = []
    const rowCount = isLong ? 6 : 4
    const startZ = length * 0.16
    const endZ = -length * 0.34
    for (let r = 0; r < rowCount; r++) {
      const t = r / (rowCount - 1)
      const z = startZ + (endZ - startZ) * t
      passengerSeats.push(
        {
          id: `pax_l_${r}`,
          role: 'passenger',
          x: rowX,
          seatY,
          z,
          scale: paxScale,
          doorSide: 1,
          legSpread: 0.03,
          torsoLean: 0,
        },
        {
          id: `pax_r_${r}`,
          role: 'passenger',
          x: -rowX,
          seatY,
          z,
          scale: paxScale,
          doorSide: 1,
          legSpread: 0.03,
          torsoLean: 0,
        },
      )
    }

    return {
      vehicleClass: vc,
      isOpenTwoWheeler: false,
      showSteeringControl: true,
      steering: { x: drvX, y: seatY + 0.46, z: drvZ + 0.46, radius: 0.27, tiltX: -0.52, isHandlebar: false },
      driverSeat: {
        id: 'driver',
        role: 'driver',
        x: drvX,
        seatY,
        z: drvZ,
        scale: drvScale,
        doorSide: 1,
        legSpread: 0.06,
        torsoLean: 0.08,
      },
      passengerSeats,
      maxAiPassengers: isLong ? 8 : 5,
      windowSpec: {
        enabled: true,
        minY: height * (vc === 'coach' ? 0.5 : 0.46),
        maxY: height * 0.84,
        sideMinZ: -length * 0.42,
        sideMaxZ: length * 0.42,
        frontZ: length * 0.4,
        rearZ: -length * 0.44,
        maxGlassLuma: 0.44,
        sideMinAbsX: halfW * 0.72,
        openSides: false,
        interiorFloorY: seatY - 0.36,
        roofInnerY,
      },
    }
  }

  // ── Vans ──
  if (vc === 'van') {
    const roofInnerY = height * 0.89
    const seatY = height * 0.38
    const drvScale = safeSeatedScale(0.92, seatY, roofInnerY, false)
    const seatX = width * 0.25
    return {
      vehicleClass: vc,
      isOpenTwoWheeler: false,
      showSteeringControl: true,
      steering: { x: -seatX, y: seatY + 0.4, z: 0.92, radius: 0.21, tiltX: -0.42, isHandlebar: false },
      driverSeat: {
        id: 'driver',
        role: 'driver',
        x: -seatX,
        seatY,
        z: 0.56,
        scale: drvScale,
        doorSide: -1,
        legSpread: 0.05,
        torsoLean: 0.06,
      },
      passengerSeats: [
        { id: 'pax_0', role: 'passenger', x: seatX, seatY, z: 0.56, scale: drvScale * 0.96, doorSide: 1, legSpread: 0.04, torsoLean: 0 },
        { id: 'pax_1', role: 'passenger', x: seatX, seatY, z: -0.42, scale: drvScale * 0.94, doorSide: 1, legSpread: 0.04, torsoLean: 0 },
        { id: 'pax_2', role: 'passenger', x: -seatX, seatY, z: -0.42, scale: drvScale * 0.94, doorSide: 1, legSpread: 0.04, torsoLean: 0 },
      ],
      maxAiPassengers: 2,
      windowSpec: {
        enabled: true,
        minY: height * 0.48,
        maxY: height * 0.86,
        sideMinZ: -length * 0.34,
        sideMaxZ: length * 0.34,
        frontZ: length * 0.28,
        rearZ: -length * 0.42,
        maxGlassLuma: 0.46,
        sideMinAbsX: width * 0.36,
        openSides: false,
        interiorFloorY: seatY - 0.3,
        roofInnerY,
      },
    }
  }

  // ── Cars, Taxis, Hatchbacks, Station Wagons, Police, Coupe & Modern Sedan ──
  const isLowCoupe = vc === 'coupe'
  const isTaxi = vc === 'taxi'
  const isModern = vc === 'sedan' && height < 1.65
  // Taxi/Police GLBs include roof signs/lightbars above cabin ceiling (~1.69m outer / ~1.52m inner)
  const cabinRoofTop = isTaxi || vc === 'police' ? Math.min(height * 0.85, 1.66) : height * 0.9
  const roofInnerY = Math.max(1.12, cabinRoofTop - 0.12)
  const seatY = isLowCoupe ? 0.26 : isModern ? 0.34 : isTaxi ? 0.44 : 0.46
  const drvScale = safeSeatedScale(isLowCoupe ? 0.72 : isModern ? 0.80 : isTaxi ? 0.82 : 0.88, seatY, roofInnerY, false)
  const paxScale = drvScale * 0.96
  const seatX = isTaxi ? Math.min(0.44, width * 0.23) : Math.min(0.46, width * 0.23)
  const frontZ = isTaxi ? length * 0.055 : length * 0.06
  const rearZ = isTaxi ? -length * 0.165 : -length * 0.17

  return {
    vehicleClass: vc,
    isOpenTwoWheeler: false,
    showSteeringControl: true,
    steering: {
      x: -seatX,
      y: seatY + 0.34 * drvScale / 0.88,
      z: frontZ + 0.42,
      radius: 0.19,
      tiltX: -0.42,
      isHandlebar: false,
    },
    driverSeat: {
      id: 'driver',
      role: 'driver',
      x: -seatX,
      seatY,
      z: frontZ,
      scale: drvScale,
      doorSide: -1,
      legSpread: 0.05,
      torsoLean: 0.08,
    },
    passengerSeats: [
      { id: 'pax_0', role: 'passenger', x: seatX, seatY, z: rearZ, scale: paxScale, doorSide: 1, legSpread: 0.04, torsoLean: 0 },
      { id: 'pax_1', role: 'passenger', x: -seatX, seatY, z: rearZ, scale: paxScale, doorSide: -1, legSpread: 0.04, torsoLean: 0 },
      { id: 'pax_2', role: 'passenger', x: seatX, seatY, z: frontZ, scale: paxScale, doorSide: 1, legSpread: 0.04, torsoLean: 0 },
    ],
    maxAiPassengers: isLowCoupe ? 1 : isTaxi ? 3 : 2,
    windowSpec: {
      enabled: true,
      minY: isLowCoupe ? height * 0.5 : isModern ? height * 0.5 : height * 0.46,
      maxY: Math.min(cabinRoofTop - 0.06, height * 0.84),
      sideMinZ: -length * 0.28,
      sideMaxZ: length * 0.22,
      frontZ: length * 0.16,
      rearZ: -length * 0.22,
      maxGlassLuma: 0.46,
      sideMinAbsX: width * 0.3,
      openSides: false,
      interiorFloorY: Math.max(0.18, seatY - 0.24),
      roofInnerY,
    },
  }
}

/**
 * Compute natural articulated seated limb rotations & torso offset.
 * Reuses humanModels.ts hip (y=0.72) and shoulder (y=1.24) pivots directly.
 */
export function computeSeatedPose(
  seat: SeatSlot,
  timeSec: number,
  seed: number,
  steerAngle: number,
  speedMps: number,
  isBike: boolean,
): SeatedPose {
  const breath = Math.sin(timeSec * 2.1 + seed) * 0.018
  const bounce = speedMps > 0.35 ? Math.sin(timeSec * 12 + seed * 1.7) * 0.008 : 0

  if (seat.role === 'driver') {
    const steerClamped = Math.max(-0.6, Math.min(0.6, steerAngle))
    // Right-hand-drive steering: turning left (+steer) raises left hand slightly & lowers/pulls right
    const armReach = isBike ? -1.16 : -1.08
    return {
      originY: seat.seatY - 0.72 * seat.scale + bounce,
      torsoPitch: seat.torsoLean + breath,
      torsoRoll: isBike ? -steerClamped * 0.26 : -steerClamped * 0.06,
      torsoYaw: steerClamped * 0.22,
      leftArmX: armReach + steerClamped * 0.24,
      leftArmZ: isBike ? 0.18 : 0.14 - steerClamped * 0.16,
      rightArmX: armReach - steerClamped * 0.24,
      rightArmZ: isBike ? -0.18 : -0.14 - steerClamped * 0.16,
      leftLegX: isBike ? -1.12 : -1.46,
      leftLegZ: seat.legSpread,
      rightLegX: isBike ? -1.12 : -1.46,
      rightLegZ: -seat.legSpread,
    }
  }

  // Natural relaxed passenger pose (subtle look-around head/torso motion + road sway)
  const look = Math.sin(timeSec * 0.65 + seed * 2.3) * 0.12
  const armRest = isBike ? -0.82 : -0.58
  return {
    originY: seat.seatY - 0.72 * seat.scale + bounce,
    torsoPitch: seat.torsoLean + breath,
    torsoRoll: isBike ? -steerAngle * 0.22 : Math.sin(timeSec * 1.6 + seed) * 0.025,
    torsoYaw: look,
    leftArmX: armRest,
    leftArmZ: isBike ? 0.12 : 0.06,
    rightArmX: armRest,
    rightArmZ: isBike ? -0.12 : -0.06,
    leftLegX: isBike ? -1.1 : -1.44,
    leftLegZ: seat.legSpread,
    rightLegX: isBike ? -1.1 : -1.44,
    rightLegZ: -seat.legSpread,
  }
}

/**
 * Pick an appropriate Indian archetype index for a vehicle occupant.
 * Keeps police officers in Police Cars, workers in Cargo Trucks, and avoids placing children in driver seats!
 */
export function selectOccupantArchetypeIndex(
  vehicleClass: OccupantVehicleClass,
  role: 'driver' | 'passenger',
  archetypeRoles: string[],
  seed: number,
): number {
  const len = archetypeRoles.length
  if (len === 0) return 0

  if (role === 'driver') {
    if (vehicleClass === 'police') {
      const idx = archetypeRoles.findIndex((r) => r === 'police')
      if (idx >= 0) return idx
    }
    if (vehicleClass === 'truck') {
      const workers = archetypeRoles.map((r, i) => (r === 'worker' || r === 'man' ? i : -1)).filter((i) => i >= 0)
      if (workers.length > 0) return workers[Math.abs(seed) % workers.length]
    }
    // Exclude children & police from regular civilian driver seats
    const adultDrivers = archetypeRoles
      .map((r, i) => (r !== 'child' && r !== 'police' ? i : -1))
      .filter((i) => i >= 0)
    if (adultDrivers.length > 0) return adultDrivers[Math.abs(seed) % adultDrivers.length]
  }

  // Passengers: mix men, women, seniors, shopkeepers, workers & kids
  const pool = archetypeRoles
    .map((r, i) => (r !== 'police' ? i : -1))
    .filter((i) => i >= 0)
  return pool.length > 0 ? pool[Math.abs(seed) % pool.length] : Math.abs(seed) % len
}

/**
 * Compute world-space door threshold & curb point for boarding/exiting passengers.
 * Uses India LHT curb side (+X local left) unless the seat specifically uses -X.
 */
export function computeDoorWorldPoint(
  vehX: number,
  vehY: number,
  vehZ: number,
  vehYaw: number,
  vehWidth: number,
  doorSide: -1 | 1 = 1,
  extraOffsetM = 0,
): [number, number, number] {
  const lateral = doorSide * (vehWidth * 0.5 + 0.55 + extraOffsetM)
  const cosY = Math.cos(vehYaw)
  const sinY = Math.sin(vehYaw)
  return [vehX + cosY * lateral, vehY, vehZ - sinY * lateral]
}
