import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Color, Euler, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import { route as gps, type P } from './gps'
import { blocked, type Built } from './build'
import {
  buildNavRoute,
  trackNavProgress,
  type LiveNavSnapshot,
  type NavRoute,
} from './src/modules/navigationEngine'
import { NavigationVoiceCoach } from './src/modules/navigationVoice'
import {
  FUEL_EFFICIENCY_MULTIPLIER,
  getEffectiveFuelBurnPerMeter,
  getRemainingFuelRangeKm,
  loadFuelEfficiencyConfig,
} from './src/modules/fuelEfficiency'
import {
  calculateBengaluruFare,
  type FareBreakdown,
} from './src/modules/fareSystem'
import {
  DEFAULT_VEHICLE_STATE,
  getVehicleStats,
  type JobId,
  type VehicleCategory,
  type VehicleDef,
  type VehicleState,
} from './catalog'
import { useVehicleKit } from './kit'
import {
  createMotorcycleRig,
  createScooterRig,
  getContactShadowGeo,
  getContactShadowMat,
} from './vehicleModels'
import { getHumanArchetypes, getHumanMaterial } from './humanModels'
import {
  computeDoorWorldPoint,
  computeSeatedPose,
  getVehicleOccupantSpec,
  selectOccupantArchetypeIndex,
} from './src/modules/vehicleOccupants'
import { useExternalVehicleModel } from './src/modules/useExternalVehicleModel'
import { soundEngine } from './audio'
import { BUS_ROUTE_STOPS } from './worldTerrain'
import { getKarnatakaSurfaceY, getNearestDistrict } from './karnatakaWorld'
import {
  buildWheelMounts,
  createSuspensionState,
  getPhysicsSubsteps,
  getSuspensionConfig,
  stepSuspension,
} from './vehiclePhysics'
import {
  buildSpinningWheelGroup,
  buildStaticBrakeAssembly,
  disposeWheelGroupGeometries,
  getBakedWheelMounts,
} from './wheelAssets'
import {
  getHeadlightBeamTexture,
  getVehicleLightLayout,
  type LightMount,
} from './vehicleLights'
import { FppCockpit, type CockpitTelemetry } from './FppCockpit'
import { Auto2Cockpit } from './src/components/Auto2Cockpit'
import { computeEffectiveFppFov, getFppCameraProfile } from './src/modules/fppCameraSettings'
import type { PresetName, ReflectionQuality } from './graphicsSettings'
import type { Weather } from './world'
import { clock, getJunctionAt, getSignalState, green, world } from './signals'
import {
  BUS_ROUTES,
  computeDeliveryRating,
  getNextBusArrivalSec,
  type ActiveDispatchJob,
  type DispatchKind,
} from './jobsSystem'
import { sampleWater } from './waterPhysics'
import { osmWorld } from './src/modules/osmWorldState'
import {
  evaluateRecoveryNeed,
  findNearestSafeRoadSpot,
  type RecoveryReason,
} from './src/modules/vehicleRecovery'
import { WaterSplashFX, type SplashState } from './WaterSplashFX'
import { VehicleDamageOverlay, TyreSkidMarks, CrashSparksAndDebris, type SkidEmitterState } from './src/components/VehicleDamageFX'
import { VehicleLiveryOverlay } from './src/components/VehicleLiveryOverlay'
import type { VehicleLivery } from './src/modules/liveries'
import { createCleanDamageZones, type VehicleDamageZones } from './src/modules/contracts'
import {
  applyZoneDamage,
  estimateVehicleMass,
  resolveVehicleCollision,
  sweepObbCollision,
  type CollisionRealism,
  type VehiclePhysicsBody,
} from './src/modules/collisionPhysics'
import { queueAiImpact, queueCrashSpark, recordDebugContact, trafficBus } from './src/modules/trafficBus'

const _camTarget = new Vector3()
const _lookTarget = new Vector3()
const _camFwdAxis = new Vector3()
const _camRollQuat = new Quaternion()
const _camUp = new Vector3(0, 1, 0)
const _vehBasePos = new Vector3()
const _vehBaseEuler = new Euler(0, 0, 0, 'YXZ')
const _fppEyeWorld = new Vector3()
const _paxEyeWorld = new Vector3()
const _fppLookWorld = new Vector3()
const _paxLookWorld = new Vector3()

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

function dampExp(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current
  return current + (target - current) * (1 - Math.exp(-lambda * dt))
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current
  return current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt))
}

export type Job = JobId

const GLB_NAME_MAP: Record<NonNullable<VehicleDef['glbKey']>, string> = {
  auto: 'Auto Rickshaw',
  car_hatchback: 'Hatchback',
  car_taxi: 'Taxi',
  modern: 'Modern Sedan',
  city: 'City Bus',
  sleeper: 'Sleeper Bus',
}

const NAMES = ['Asha', 'Ravi', 'Meena', 'Imran', 'Joseph', 'Lakshmi', 'Kavya', 'Arjun', 'Deepa', 'Vikram']

const stop = (i: number, j: number): P => [-80 + (i % 9) * 20, -70 + (j % 8) * 20]

function buildMissionLegs(job: Job, n: number): { at: P; text: string }[] {
  const who = NAMES[n % NAMES.length]
  if (job === 'Bus') {
    const startIdx = n % BUS_ROUTE_STOPS.length
    return [0, 1, 2, 3].map((k) => {
      const s = BUS_ROUTE_STOPS[(startIdx + k) % BUS_ROUTE_STOPS.length]
      return {
        at: [s[0], s[1]],
        text: k === 3 ? `Final Stop: ${s[2]}` : `Stop ${k + 1}/4: ${s[2]}`,
      }
    })
  }
  if (job === 'CarTaxi') {
    // Mix inner city, Ring Highway, Village, and Hill Viewpoint rides!
    const outskirts: [P, string][] = [
      [[136, -20], 'East Highway Plaza'],
      [[-32, 174], 'Kanakapura Village'],
      [[-136, 20], 'West Market Hub'],
      [[72, -220], 'Nandi Hills Viewpoint'],
    ]
    const pickA = n % 2 === 0 ? stop(n * 3 + 2, n * 5 + 1) : outskirts[n % outskirts.length][0]
    const pickB = n % 2 === 0 ? outskirts[(n + 1) % outskirts.length][0] : stop(n * 7 + 4, n * 3 + 5)
    return [
      { at: pickA, text: `Pick up ${who}` },
      { at: pickB, text: `Drop ${who}` },
    ]
  }
  if (job === 'BikeTaxi') {
    return [
      { at: stop(n * 5 + 3, n * 2 + 1), text: `Pick up ${who} (Bike Taxi)` },
      { at: stop(n * 3 + 6, n * 7 + 4), text: `Express drop: ${who}` },
    ]
  }
  return [
    { at: stop(n * 4 + 1, n * 3 + 2), text: `Pick up ${who}` },
    { at: stop(n * 7 + 5, n * 5 + 6), text: `Drop ${who}` },
  ]
}

export type Hud = {
  speed: number
  gear: number
  fuel: number
  fuelRangeKm?: number
  fuelEfficiencyMult?: number
  damage: number
  vehicleName: string
  vehicleCategory: VehicleCategory
  district: string
  elevation: number
  text: string
  dist: number
  turn: string
  time: number
  signal: string
  message: string
  me: P
  heading?: number
  target: P
  path: P[]
  fpp: boolean
  pax?: boolean
  cinematic: boolean
  lights: boolean
  blink: string
  routeCode?: string
  busNextEtaSec?: number
  deliveryTimerSec?: number
  stageLabel?: string
  inWater?: boolean
  waterDepth?: number
  waterBody?: string
  engineFlooded?: boolean
  engineDamage?: number
  brokenDown?: boolean
  lastImpactZone?: string
  needsRecovery?: boolean
  recoveryReason?: RecoveryReason
  recoveryTag?: string
  recoveryLabel?: string
  recoverySeverity?: 'none' | 'warn' | 'critical'
}

type Props = {
  job: Job
  vehicleDef: VehicleDef
  vehicleState: VehicleState
  spawnAt?: [number, number] | null
  weather?: Weather
  reflectionQuality?: ReflectionQuality
  ambientOcclusion?: boolean
  physicsQuality?: PresetName
  cameraSensitivity?: number
  cameraShake?: number
  preferredCam?: 'tpp' | 'fpp' | 'cinematic'
  paused?: boolean
  keys: MutableRefObject<Set<string>>
  steerWheel?: MutableRefObject<number | null>
  built: Built
  owned: string[]
  externalJob?: ActiveDispatchJob | null
  onDispatchProgress?: (next: ActiveDispatchJob | null) => void
  onDispatchComplete?: (rec: {
    kind: DispatchKind
    title: string
    customer: string
    from: string
    to: string
    distanceM: number
    fare: number
    tip: number
    rating: number
    fastBonus: boolean
    breakdown: FareBreakdown
    waitingSec?: number
  }) => void
  onHud: (h: Hud) => void
  onMoney: (n: number) => void
  onExpense?: (amount: number) => void
  onOutskirts?: () => void
  onDamageChange?: (dmg: number) => void
  onJobComplete?: (job: Exclude<Job, 'Free'>, payout: number, fastBonus: boolean) => void
  onExitVehicle?: (pos: [number, number]) => void
  collisionRealism?: CollisionRealism
  accidentDamage?: number
  onCollisionEvent?: (ev: {
    severity: number
    damageReceived: number
    damageCaused: number
    zone: string
    impactSpeed: number
    isSerious: boolean
    brokenDown: boolean
  }) => void
  onDriveTick?: (distanceM: number, dtSec: number, speedKmh: number) => void
  onFuelExpense?: (cost: number) => void
  onRepairExpense?: (cost: number) => void
  vehicleLivery?: VehicleLivery
  manualDest?: { name: string; pos: [number, number] } | null
  onClearManualDest?: () => void
  onNavState?: (nav: LiveNavSnapshot | null) => void
  navVoiceEnabled?: boolean
  navVoiceVolume?: number
}

export function Drive({
  job,
  vehicleDef,
  vehicleState,
  spawnAt = null,
  weather = 'clear',
  reflectionQuality = 'Medium',
  ambientOcclusion = true,
  physicsQuality = 'Medium',
  cameraSensitivity = 1.0,
  cameraShake = 0.25,
  preferredCam = 'tpp',
  paused = false,
  keys,
  steerWheel,
  built,
  owned,
  externalJob = null,
  onDispatchProgress,
  onDispatchComplete,
  onHud,
  onMoney,
  onExpense,
  onOutskirts,
  onDamageChange,
  onJobComplete,
  onExitVehicle,
  collisionRealism = 'Standard',
  accidentDamage = 1.0,
  onCollisionEvent,
  onDriveTick,
  onFuelExpense,
  onRepairExpense,
  vehicleLivery,
  manualDest = null,
  onClearManualDest,
  onNavState,
  navVoiceEnabled = true,
  navVoiceVolume = 0.85,
}: Props) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const free = job === 'Free'

  // Live GPS turn-by-turn navigation state (zero per-frame React re-renders!)
  const manualDestRef = useRef(manualDest)
  manualDestRef.current = manualDest
  const onClearManualDestRef = useRef(onClearManualDest)
  onClearManualDestRef.current = onClearManualDest
  const onNavStateRef = useRef(onNavState)
  onNavStateRef.current = onNavState
  const navRouteRef = useRef<NavRoute | null>(null)
  const navDestKeyRef = useRef<string>('')
  const offRouteTimerRef = useRef(0)
  const recalcBannerRef = useRef(0)
  const navVoiceRef = useRef<NavigationVoiceCoach | null>(null)
  if (!navVoiceRef.current) navVoiceRef.current = new NavigationVoiceCoach()
  const fuelEffMultRef = useRef<number>(FUEL_EFFICIENCY_MULTIPLIER)

  useEffect(() => {
    fuelEffMultRef.current = loadFuelEfficiencyConfig().multiplier
  }, [])

  useEffect(() => {
    navVoiceRef.current?.setSettings(navVoiceEnabled, navVoiceVolume)
  }, [navVoiceEnabled, navVoiceVolume])

  useEffect(() => {
    return () => {
      navVoiceRef.current?.cancel()
      onNavStateRef.current?.(null)
    }
  }, [])

  const glbFleet = useVehicleKit()
  const motoRig = useMemo(
    () =>
      createMotorcycleRig(
        vehicleState.paint === 'stock' ? vehicleDef.defaultColor : vehicleState.paint,
        '#1e293b',
        'Player Moto',
      ),
    [vehicleDef.defaultColor, vehicleState.paint],
  )
  const scootRig = useMemo(
    () =>
      createScooterRig(
        vehicleState.paint === 'stock' ? vehicleDef.defaultColor : vehicleState.paint,
        '#334155',
        'Player Scooter',
      ),
    [vehicleDef.defaultColor, vehicleState.paint],
  )

  const activeRig = useMemo(() => {
    if (vehicleDef.customKey === 'motorcycle') return motoRig
    if (vehicleDef.customKey === 'scooter') return scootRig
    const targetName = GLB_NAME_MAP[vehicleDef.glbKey ?? 'auto']
    return glbFleet.find((r) => r.name === targetName) ?? glbFleet[0]
  }, [vehicleDef, glbFleet, motoRig, scootRig])

  const bodyMat = useMemo(() => {
    const base = activeRig.bodyParts[0].mat.clone()
    const isWet = weather === 'rain' || weather === 'storm'
    const refMult =
      reflectionQuality === 'Off'
        ? 0.1
        : reflectionQuality === 'Low'
          ? 0.65
          : reflectionQuality === 'Medium'
            ? 1.0
            : 1.35
    if (base instanceof MeshStandardMaterial) {
      base.roughness = isWet ? Math.min(base.roughness, 0.18) : Math.min(base.roughness, 0.32)
      base.metalness = Math.max(base.metalness, 0.18)
      base.envMapIntensity = (isWet ? 1.3 : 1.0) * refMult
      if (base instanceof MeshPhysicalMaterial) {
        base.clearcoat = isWet ? 0.92 : 0.68
        base.clearcoatRoughness = isWet ? 0.08 : 0.18
      }
      if (vehicleDef.glbKey && vehicleState.paint !== 'stock') {
        base.color = new Color(vehicleState.paint).lerp(new Color('#ffffff'), 0.28)
      }
    }
    return base
  }, [activeRig, vehicleDef.glbKey, vehicleState.paint, weather, reflectionQuality])

  const shadowGeo = useMemo(() => getContactShadowGeo(), [])
  const shadowMat = useMemo(() => getContactShadowMat(), [])
  const lightLayout = useMemo(() => getVehicleLightLayout(vehicleDef), [vehicleDef])
  const beamTex = useMemo(() => getHeadlightBeamTexture(CanvasTexture, SRGBColorSpace), [])

  const lampBezelMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#181c22',
        roughness: 0.45,
        metalness: 0.55,
      }),
    [],
  )
  const headlightMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#fff8e1',
        emissive: '#fff0be',
        emissiveIntensity: 0.16,
        roughness: 0.08,
        metalness: 0.12,
      }),
    [],
  )
  const brakeMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#991b1b',
        emissive: '#ff1e1e',
        emissiveIntensity: 0.08,
        roughness: 0.16,
        metalness: 0.08,
      }),
    [],
  )
  const reverseMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#dbe4ee',
        emissive: '#f8fafc',
        emissiveIntensity: 0.05,
        roughness: 0.18,
        metalness: 0.1,
      }),
    [],
  )
  const leftIndMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#5e3406',
        emissive: '#ff9500',
        emissiveIntensity: 0.05,
        roughness: 0.2,
        metalness: 0.08,
      }),
    [],
  )
  const rightIndMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#5e3406',
        emissive: '#ff9500',
        emissiveIntensity: 0.05,
        roughness: 0.2,
        metalness: 0.08,
      }),
    [],
  )
  const humanMat = useMemo(() => getHumanMaterial(), [])
  const archetypes = useMemo(() => getHumanArchetypes(), [])
  const archetypeRoles = useMemo(() => archetypes.map((a) => a.role), [archetypes])
  const extModel = useExternalVehicleModel(vehicleDef.id, vehicleDef)
  const useExtGlb = extModel.status === 'ready' && !!extModel.rig
  const camRig = extModel.cameraRig
  const camRigRef = useRef(camRig)
  camRigRef.current = camRig
  const baseOccSpec = useMemo(
    () => getVehicleOccupantSpec(vehicleDef.name, vehicleDef.length, vehicleDef.width, vehicleDef.height),
    [vehicleDef.name, vehicleDef.length, vehicleDef.width, vehicleDef.height],
  )
  const occSpec = useMemo(() => {
    const cfg = extModel.config
    if (!cfg?.enabled) return baseOccSpec
    const drvOv = cfg.driverSeatOverride
    const paxOv = cfg.passengerSeatOverride
    if (!drvOv && !paxOv) return baseOccSpec
    return {
      ...baseOccSpec,
      driverSeat: drvOv ? { ...baseOccSpec.driverSeat, ...drvOv } : baseOccSpec.driverSeat,
      passengerSeats: paxOv
        ? baseOccSpec.passengerSeats.map((s, idx) => (idx === 0 ? { ...s, ...paxOv } : s))
        : baseOccSpec.passengerSeats,
    }
  }, [baseOccSpec, extModel.config])
  const driverArch = useMemo(() => {
    const idx = selectOccupantArchetypeIndex(occSpec.vehicleClass, 'driver', archetypeRoles, 1)
    return archetypes[idx] ?? archetypes[0]
  }, [occSpec.vehicleClass, archetypeRoles, archetypes])
  const occInteriorMat = useMemo(
    () => new MeshStandardMaterial({ color: '#1b1d24', roughness: 0.92, metalness: 0.05 }),
    [],
  )
  const occWheelMat = useMemo(
    () => new MeshStandardMaterial({ color: '#14161b', roughness: 0.55, metalness: 0.25 }),
    [],
  )

  const stats = useMemo(
    () => getVehicleStats(vehicleDef, vehicleState ?? DEFAULT_VEHICLE_STATE),
    [vehicleDef, vehicleState],
  )

  useEffect(() => {
    soundEngine.startEngine(vehicleDef.engineKind)
    return () => {
      soundEngine.stopEngine()
    }
  }, [vehicleDef.engineKind])

  useEffect(
    () => () => {
      lampBezelMat.dispose()
      headlightMat.dispose()
      brakeMat.dispose()
      reverseMat.dispose()
      leftIndMat.dispose()
      rightIndMat.dispose()
      bodyMat.dispose()
      occInteriorMat.dispose()
      occWheelMat.dispose()
    },
    [lampBezelMat, headlightMat, brakeMat, reverseMat, leftIndMat, rightIndMat, bodyMat, occInteriorMat, occWheelMat],
  )

  const steer = useRef(0)
  const wheelSpinsRef = useRef<number[]>([0, 0, 0, 0])
  const car = useRef<Group>(null)
  const contactShadowRef = useRef<Mesh>(null)
  const wheelGroupsRef = useRef<(Group | null)[]>([])
  const wheelSteerRefs = useRef<(Group | null)[]>([])
  const wheelRefs = useRef<(Group | null)[]>([])
  const bakedSteerRefs = useRef<(Group | null)[]>([])
  const bakedSpinRefs = useRef<(Group | null)[]>([])
  const splashRef = useRef<SplashState>({ active: false, x: 0, y: 0, z: 0, intensity: 0, speed: 0 })
  const skidRef = useRef<SkidEmitterState>({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    halfTrack: vehicleDef.width * 0.36,
    rearOffset: vehicleDef.length * 0.3,
  })
  const damageZonesRef = useRef<VehicleDamageZones>(createCleanDamageZones(vehicleState.damage ?? 0))
  const playerMass = useMemo(
    () => estimateVehicleMass(vehicleDef.category, vehicleDef.length, vehicleDef.name),
    [vehicleDef.category, vehicleDef.length, vehicleDef.name],
  )
  const impactCooldownRef = useRef<Map<string, number>>(new Map())
  const nearbyAiBuf = useRef<VehiclePhysicsBody[]>([])
  const floodedRef = useRef(false)
  const stuckTimerRef = useRef(0)
  const lastProgressRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 })
  const onExitVehicleRef = useRef(onExitVehicle)
  onExitVehicleRef.current = onExitVehicle

  const bakedMounts = useMemo(
    () => (activeRig.wheels.length === 0 ? getBakedWheelMounts(vehicleDef.glbKey) : null),
    [activeRig.wheels.length, vehicleDef.glbKey],
  )

  // Detailed procedural spinning wheels + non-spinning brake rotor/caliper assemblies for GLB cars with separate wheels
  const glbCarWheelAssemblies = useMemo(() => {
    if (vehicleDef.customKey || activeRig.wheels.length === 0) return null
    return activeRig.wheels.map((ws) => {
      ws.geo.computeBoundingBox()
      const bb = ws.geo.boundingBox
      const width = bb ? Math.max(0.14, bb.max.x - bb.min.x) : Math.max(0.15, ws.radius * 0.78)
      const side: -1 | 0 | 1 = ws.offset[0] > 0.04 ? 1 : ws.offset[0] < -0.04 ? -1 : 0
      return {
        spin: buildSpinningWheelGroup(ws.radius, width, side, vehicleDef.category, false),
        brake: buildStaticBrakeAssembly(ws.radius, width, side, vehicleDef.category),
      }
    })
  }, [vehicleDef.customKey, vehicleDef.category, activeRig.wheels])

  // Flush spinning alloy wheel caps for baked-wheel GLBs (auto, modern sedan, city/sleeper buses)
  const bakedWheelAssemblies = useMemo(() => {
    if (!bakedMounts) return null
    return bakedMounts.map((bm) =>
      buildSpinningWheelGroup(bm.radius, bm.width, bm.side, vehicleDef.category, bm.flushCap),
    )
  }, [bakedMounts, vehicleDef.category])

  useEffect(() => {
    return () => {
      glbCarWheelAssemblies?.forEach((wa) => {
        disposeWheelGroupGeometries(wa.spin)
        disposeWheelGroupGeometries(wa.brake)
      })
    }
  }, [glbCarWheelAssemblies])

  useEffect(() => {
    return () => {
      bakedWheelAssemblies?.forEach(disposeWheelGroupGeometries)
    }
  }, [bakedWheelAssemblies])

  useEffect(() => {
    wheelSpinsRef.current = [0, 0, 0, 0]
  }, [vehicleDef.id])

  const suspCfg = useMemo(() => getSuspensionConfig(vehicleDef.category), [vehicleDef.category])
  const wheelMounts = useMemo(
    () => buildWheelMounts(activeRig.wheels, vehicleDef.length, vehicleDef.width, vehicleDef.category),
    [activeRig.wheels, vehicleDef.length, vehicleDef.width, vehicleDef.category],
  )
  const wheelDims = useMemo(() => {
    let minZ = Infinity
    let maxZ = -Infinity
    let minX = Infinity
    let maxX = -Infinity
    for (const m of wheelMounts) {
      if (m.oz < minZ) minZ = m.oz
      if (m.oz > maxZ) maxZ = m.oz
      if (m.ox < minX) minX = m.ox
      if (m.ox > maxX) maxX = m.ox
    }
    return {
      wheelbase: Math.max(1.2, maxZ - minZ),
      trackWidth: Math.max(0.8, maxX - minX),
    }
  }, [wheelMounts])
  const suspRef = useRef(
    createSuspensionState(
      wheelMounts,
      spawnAt ? spawnAt[0] : 0,
      spawnAt ? spawnAt[1] : 10,
      spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) : 0.055,
    ),
  )
  useEffect(() => {
    suspRef.current = createSuspensionState(wheelMounts, s.current.x, s.current.z, s.current.y)
  }, [wheelMounts])
  const paxRef = useRef<Group>(null)
  const paxLeftArm = useRef<Mesh>(null)
  const paxRightArm = useRef<Mesh>(null)
  const paxLeftLeg = useRef<Mesh>(null)
  const paxRightLeg = useRef<Mesh>(null)

  const driverRef = useRef<Group>(null)
  const driverLArm = useRef<Mesh>(null)
  const driverRArm = useRef<Mesh>(null)
  const driverLLeg = useRef<Mesh>(null)
  const driverRLeg = useRef<Mesh>(null)
  const steerWheelRef = useRef<Mesh>(null)

  const seatedPaxRef = useRef<Group>(null)
  const seatedPaxLArm = useRef<Mesh>(null)
  const seatedPaxRArm = useRef<Mesh>(null)
  const seatedPaxLLeg = useRef<Mesh>(null)
  const seatedPaxRLeg = useRef<Mesh>(null)

  const busPaxRefs = useRef<(Group | null)[]>([])
  const busPaxLArms = useRef<(Mesh | null)[]>([])
  const busPaxRArms = useRef<(Mesh | null)[]>([])
  const busPaxLLegs = useRef<(Mesh | null)[]>([])
  const busPaxRLegs = useRef<(Mesh | null)[]>([])


  const [step, setStep] = useState(0)
  const [n, setN] = useState(0)
  const [busStopIdx, setBusStopIdx] = useState(0)
  const [lights, setLights] = useState(false)
  const [blink, setBlink] = useState('')
  const lightsRef = useRef(false)
  const blinkRef = useRef('')
  lightsRef.current = lights
  blinkRef.current = blink

  const extJobRef = useRef<ActiveDispatchJob | null>(externalJob)
  const onDispatchProgressRef = useRef(onDispatchProgress)
  const onDispatchCompleteRef = useRef(onDispatchComplete)
  extJobRef.current = externalJob
  onDispatchProgressRef.current = onDispatchProgress
  onDispatchCompleteRef.current = onDispatchComplete

  const deliveryLeftRef = useRef<number | undefined>(externalJob?.timeLimitSec)
  const startDamageRef = useRef<number>(vehicleState.damage ?? 0)
  const busStopIdxRef = useRef<number>(0)
  const lastExtIdRef = useRef<string | null>(externalJob?.id ?? null)

  useEffect(() => {
    const nextId = externalJob?.id ?? null
    if (nextId !== lastExtIdRef.current) {
      lastExtIdRef.current = nextId
      busStopIdxRef.current = 0
      setBusStopIdx(0)
      deliveryLeftRef.current = externalJob?.timeLimitSec
      startDamageRef.current = s.current.damage
      s.current.start = s.current.time
      if (externalJob) {
        s.current.message =
          externalJob.kind === 'Bus'
            ? `Route ${externalJob.routeCode}: Head to ${externalJob.busStops?.[0]?.name ?? externalJob.pickupName}`
            : externalJob.kind === 'Delivery'
              ? `Pick up order at ${externalJob.pickupName}`
              : `Pick up ${externalJob.customer} at ${externalJob.pickupName}`
      }
    }
  }, [externalJob])

  const legs = useMemo(() => buildMissionLegs(job, n), [job, n])
  const passenger = useMemo(() => {
    const idx = selectOccupantArchetypeIndex(occSpec.vehicleClass, 'passenger', archetypeRoles, n + 2)
    return archetypes[idx] ?? archetypes[0]
  }, [occSpec.vehicleClass, archetypeRoles, archetypes, n])
  const busPaxArchs = useMemo(
    () =>
      occSpec.passengerSeats.map((_, idx) => {
        const ai = selectOccupantArchetypeIndex(occSpec.vehicleClass, 'passenger', archetypeRoles, n * 7 + idx * 3 + 1)
        return archetypes[ai] ?? archetypes[0]
      }),
    [occSpec.passengerSeats, occSpec.vehicleClass, archetypeRoles, archetypes, n],
  )
  const hasObjective = !free || !!externalJob || !!manualDest

  const [fppActive, setFppActive] = useState(preferredCam === 'fpp')
  const cockpitTelRef = useRef<CockpitTelemetry>({
    steer: 0,
    speedKmh: 0,
    gear: 1,
    fuel: 100,
    damage: vehicleState.damage ?? 0,
    lights: false,
    blink: '',
    accelPitch: 0,
    bumpY: 0,
    roll: 0,
    yaw: 0,
    pos: [0, 0, 10],
    district: 'Bengaluru Urban',
    dist: 0,
    path: [],
    target: [0, 0],
    surface: 'city',
    throttle: 0,
    brake: 0,
    handbrake: 0,
    lookYaw: 0,
    lookPitch: 0,
  })

  // Dedicated stabilized camera rig state separated from raw physics (zero React re-renders!)
  const cockpitRootRef = useRef<Group | null>(null)
  const camStateRef = useRef({
    initialized: false,
    posX: spawnAt ? spawnAt[0] : 0,
    posY: spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) : 0.055,
    posZ: spawnAt ? spawnAt[1] : 10,
    yaw: 0,
    slopePitch: 0,
    accelMs2: 0,
    suspHeave: 0,
    suspPitch: 0,
    suspRoll: 0,
    accelShift: 0,
    latShift: 0,
    terrainY: spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) : 0.055,
    camPosX: 0,
    camPosY: 4,
    camPosZ: 0,
    lookX: spawnAt ? spawnAt[0] : 0,
    lookY: (spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) : 0.055) + 1.35,
    lookZ: spawnAt ? spawnAt[1] : 10,
    crashOffX: 0,
    crashOffY: 0,
    crashOffZ: 0,
    crashVelX: 0,
    crashVelY: 0,
    crashVelZ: 0,
    lastCrashTime: -99,
    lastYaw: 0,
  })

  useEffect(() => {
    camStateRef.current.initialized = false
  }, [vehicleDef.id])

  // 360° TPP orbit camera + FPP driver head-look state (zero React re-renders!)
  const orbitRef = useRef({
    yaw: 0, // relative horizontal angle around vehicle (0 = straight behind)
    pitch: 0.24, // vertical pitch in radians
    zoomOffset: 0, // distance delta from default tppBack
    dragging: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
    idleTime: 0,
    lookYaw: 0,
    lookPitch: 0,
    pinchDist: 0,
    cinematic: preferredCam === 'cinematic',
  })

  const s = useRef({
    x: spawnAt ? spawnAt[0] : 0,
    z: spawnAt ? spawnAt[1] : 10,
    y: spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) : 0.055,
    yaw: 0,
    v: 0,
    pitch: 0,
    slopePitch: 0,
    suspY: 0,
    suspVel: 0,
    camBlend: preferredCam === 'fpp' ? 1 : 0, // Smooth 0 (TPP) -> 1 (FPP) camera transition
    paxBlend: 0, // Smooth 0 -> 1 transition into rear Passenger FPP (AUTO 2)
    smoothEyeY: spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) + vehicleDef.fppHeight : vehicleDef.fppHeight,
    smoothLookY: spawnAt ? getKarnatakaSurfaceY(spawnAt[0], spawnAt[1]) + vehicleDef.fppHeight - 0.14 : vehicleDef.fppHeight - 0.14,
    yawRate: 0,
    kickSteer: 0,
    latVx: 0,
    latVz: 0,
    controlLossTimer: 0,
    controlLossBias: 0,
    crashShake: 0,
    fuel: 100,
    damage: vehicleState.damage ?? 0,
    time: 0,
    tick: 0,
    gear: 1,
    honkCooldown: 3.5,
    message: '',
    cockpit: preferredCam === 'fpp',
    passengerCam: false,
    start: 0,
    boardingTimer: 0,
    boardingDur: 1.1,
    exitingTimer: 0,
    exitDur: 1.4,
    exitYaw: 0,
    exitPos: [0, 0, 0] as [number, number, number],
    outskirtsReported: false,
    waitingSec: 0,
    odometerKm: (() => {
      try {
        const raw = Number(localStorage.getItem('blr-auto2-odo-km'))
        return Number.isFinite(raw) && raw >= 0 ? raw : 142.6
      } catch {
        return 142.6
      }
    })(),
    odoSaveTimer: 0,
  })
  const isDriverFppRef = useRef(false)
  const pendingExitCompletionRef = useRef<{
    kind: DispatchKind
    title: string
    customer: string
    from: string
    to: string
    distanceM: number
    fare: number
    tip: number
    rating: number
    fastBonus: boolean
    breakdown: FareBreakdown
    waitingSec?: number
  } | null>(null)
  const pendingBoardingJobRef = useRef<ActiveDispatchJob | null>(null)

  // Keep local damage & visual damage zones in sync if repaired externally from garage/EMS
  useEffect(() => {
    const nextDmg = vehicleState.damage ?? 0
    s.current.damage = nextDmg
    if (nextDmg <= 0.5) {
      damageZonesRef.current = createCleanDamageZones(0)
    } else if (Math.abs(damageZonesRef.current.overall - nextDmg) > 12) {
      damageZonesRef.current = createCleanDamageZones(nextDmg)
    }
  }, [vehicleState.damage])

  useEffect(() => {
    const emitHud = (forceLights?: boolean, forceBlink?: string) => {
      const g = s.current
      const fx = Math.sin(g.yaw)
      const fz = Math.cos(g.yaw)
      const [tx, tz] = legs[Math.min(step, legs.length - 1)].at
      const dist = Math.hypot(tx - g.x, tz - g.z)
      const path: P[] = free ? [] : gps([g.x, g.z], [tx, tz])
      const next = path.find((p) => Math.hypot(p[0] - g.x, p[1] - g.z) > 5) ?? [tx, tz]
      const angle = Math.atan2(next[0] - g.x, next[1] - g.z)
      const rel = Math.atan2(Math.sin(angle - g.yaw), Math.cos(angle - g.yaw))
      onHud({
        speed: Math.round(Math.abs(g.v) * 3.6),
        gear: g.gear,
        fuel: Math.round(g.fuel),
        fuelRangeKm: getRemainingFuelRangeKm(g.fuel, vehicleDef.category, fuelEffMultRef.current),
        fuelEfficiencyMult: fuelEffMultRef.current,
        damage: Math.round(g.damage),
        vehicleName: vehicleDef.name,
        vehicleCategory: vehicleDef.category,
        district: getNearestDistrict(g.x, g.z).name,
        elevation: Math.max(0, Math.round(g.y)),
        text: free ? 'Free drive' : legs[Math.min(step, legs.length - 1)].text,
        me: [g.x, g.z],
        target: [tx, tz],
        path,
        fpp: g.cockpit,
        pax: g.passengerCam,
        cinematic: orbitRef.current.cinematic,
        lights: forceLights ?? lightsRef.current,
        blink: forceBlink ?? blinkRef.current,
        dist: Math.round(dist),
        turn:
          Math.abs(rel) < 0.5
            ? 'ahead'
            : Math.abs(rel) > 2.4
              ? 'behind you'
              : rel > 0
                ? 'to the left'
                : 'to the right',
        time: Math.round(g.time),
        signal: green(clock.t, Math.abs(fx) > Math.abs(fz)) ? 'Green' : 'Red',
        message: g.message,
      })
    }

    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') e.preventDefault()
      keys.current.add(e.code)
      if (!e.repeat) press(e.code)
    }
    const press = (c: string) => {
      const g = s.current
      if (c === 'KeyH') {
        soundEngine.playHorn(vehicleDef.engineKind, 0, 0)
        world.disturbance = { kind: 'horn', x: g.x, z: g.z, until: clock.t + 2.4 }
      }
      if (c === 'KeyU' || c === 'EXIT_VEH') {
        const ex = g.x + Math.cos(g.yaw) * (vehicleDef.width * 0.95 + 1.1)
        const ez = g.z - Math.sin(g.yaw) * (vehicleDef.width * 0.95 + 1.1)
        onExitVehicleRef.current?.([ex, ez])
      }
      if (c === 'KeyL') {
        setLights((v) => {
          const next = !v
          emitHud(next, blinkRef.current)
          return next
        })
      }
      if (c === 'KeyC') {
        if (vehicleDef.id === 'auto2') {
          if (!g.cockpit && !g.passengerCam) {
            g.cockpit = true
            g.passengerCam = false
            orbitRef.current.cinematic = false
            setFppActive(true)
          } else if (g.cockpit) {
            g.cockpit = false
            g.passengerCam = true
            orbitRef.current.cinematic = false
            setFppActive(false)
            g.message = 'Passenger FPP'
          } else {
            g.cockpit = false
            g.passengerCam = false
            setFppActive(false)
          }
        } else {
          g.cockpit = !g.cockpit
          g.passengerCam = false
          if (g.cockpit) orbitRef.current.cinematic = false
          setFppActive(g.cockpit)
        }
        emitHud()
      }
      if (c === 'CAM_FPP') {
        g.cockpit = true
        g.passengerCam = false
        orbitRef.current.cinematic = false
        setFppActive(true)
        emitHud()
      }
      if (c === 'CAM_PAX') {
        if (vehicleDef.id !== 'auto2') {
          g.message = 'Passenger view available in AUTO 2'
          emitHud()
          return
        }
        g.cockpit = false
        g.passengerCam = true
        orbitRef.current.cinematic = false
        setFppActive(false)
        g.message = 'Passenger FPP'
        emitHud()
      }
      if (c === 'CAM_TPP') {
        g.cockpit = false
        g.passengerCam = false
        orbitRef.current.cinematic = false
        setFppActive(false)
        emitHud()
      }
      if (c === 'CAM_CINE') {
        g.cockpit = false
        g.passengerCam = false
        setFppActive(false)
        orbitRef.current.cinematic = !orbitRef.current.cinematic
        g.message = orbitRef.current.cinematic ? 'Cinematic camera on' : 'Chase camera'
        emitHud()
      }
      if (c === 'CAM_RESET' || c === 'KeyV') {
        orbitRef.current.yaw = 0
        orbitRef.current.pitch = 0.24
        orbitRef.current.zoomOffset = 0
        orbitRef.current.lookYaw = 0
        orbitRef.current.lookPitch = 0
        orbitRef.current.cinematic = false
        g.message = 'Camera centered'
        emitHud()
      }
      if (c === 'KeyQ' || c === 'KeyE') {
        setBlink((b) => {
          const next = b === c ? '' : c
          emitHud(lightsRef.current, next)
          return next
        })
      }
      if (c === 'KeyX') {
        setBlink((b) => {
          const next = b === 'Hazard' ? '' : 'Hazard'
          g.message = next === 'Hazard' ? 'Hazard lights ON' : 'Hazard lights OFF'
          emitHud(lightsRef.current, next)
          return next
        })
      }
      if (c === 'KeyF') {
        if (Math.abs(g.v) < 1) {
          const cost = Math.ceil(100 - g.fuel)
          if (cost > 0) {
            onMoney(-cost)
            onExpense?.(cost)
            onFuelExpense?.(cost)
            g.fuel = 100
            g.message = 'Refuelled'
          } else {
            g.message = 'Tank already full'
          }
        } else {
          g.message = 'Stop first to refuel'
        }
        emitHud()
      }
      if (c === 'KeyR') {
        if (Math.abs(g.v) < 1) {
          const cost = Math.ceil(g.damage * 2)
          if (cost > 0) {
            onMoney(-cost)
            onExpense?.(cost)
            onRepairExpense?.(cost)
            g.damage = 0
            g.latVx = 0
            g.latVz = 0
            g.controlLossTimer = 0
            g.controlLossBias = 0
            g.crashShake = 0
            camStateRef.current.crashOffX = 0
            camStateRef.current.crashOffY = 0
            camStateRef.current.crashOffZ = 0
            camStateRef.current.crashVelX = 0
            camStateRef.current.crashVelY = 0
            camStateRef.current.crashVelZ = 0
            damageZonesRef.current = createCleanDamageZones(0)
            onDamageChange?.(0)
            g.message = 'Repaired'
          } else {
            g.message = 'No damage to repair'
          }
        } else {
          g.message = 'Stop first to repair'
        }
        emitHud()
      }
      if (c === 'TOW_RECOVER') {
        const activeOsm = osmWorld.get()
        const spot = findNearestSafeRoadSpot(
          g.x,
          g.z,
          activeOsm?.graph ?? null,
          activeOsm?.index ?? null,
          osmWorld.aiVehicles,
          {
            vehicleRadius: Math.max(1.25, Math.min(2.6, Math.max(vehicleDef.width, vehicleDef.length) * 0.42)),
            fallback: activeOsm?.spawn ?? { x: 0, y: 0.06, z: 0, heading: 0, roadName: 'Mahatma Gandhi Road' },
          },
        )
        g.x = spot.x
        g.z = spot.z
        g.y = spot.y
        g.yaw = spot.heading
        g.v = 0
        g.yawRate = 0
        g.pitch = 0
        g.slopePitch = 0
        g.suspY = 0
        g.suspVel = 0
        g.kickSteer = 0
        g.latVx = 0
        g.latVz = 0
        g.controlLossTimer = 0
        g.controlLossBias = 0
        g.crashShake = 0
        g.outskirtsReported = false
        g.smoothEyeY = spot.y + camRigRef.current.fppHeight
        g.smoothLookY = spot.y + camRigRef.current.fppHeight - 0.14
        camStateRef.current.initialized = false
        camStateRef.current.crashOffX = 0
        camStateRef.current.crashOffY = 0
        camStateRef.current.crashOffZ = 0
        camStateRef.current.crashVelX = 0
        camStateRef.current.crashVelY = 0
        camStateRef.current.crashVelZ = 0
        const susp = suspRef.current
        susp.chassisY = spot.y
        susp.chassisPitch = 0
        susp.chassisRoll = 0
        susp.slopePitch = 0
        susp.slopeRoll = 0
        susp.pitchVel = 0
        susp.rollVel = 0
        susp.heave = 0
        susp.avgGrip = 1
        susp.surface = 'city'
        for (let i = 0; i < susp.wheels.length; i++) {
          const w = susp.wheels[i]
          w.compression = 0
          w.prevCompression = 0
          w.velocity = 0
          w.tyreSquash = 0
          w.steerAngle = 0
          w.grip = 1
        }
        impactCooldownRef.current.clear()
        floodedRef.current = false
        splashRef.current.active = false
        stuckTimerRef.current = 0
        lastProgressRef.current = { x: spot.x, z: spot.z }
        steer.current = 0
        if (steerWheel) steerWheel.current = null
        keys.current.clear()
        orbitRef.current.yaw = 0
        orbitRef.current.pitch = 0.24
        orbitRef.current.zoomOffset = 0
        orbitRef.current.lookYaw = 0
        orbitRef.current.lookPitch = 0
        orbitRef.current.cinematic = false
        if (osmWorld.isReady()) {
          osmWorld.playerX = spot.x
          osmWorld.playerY = spot.y
          osmWorld.playerZ = spot.z
          osmWorld.currentRoadName = spot.roadName
        }
        g.message = `Recovered to ${spot.roadName}`
        emitHud()
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const tap = (e: Event) => press((e as CustomEvent<string>).detail)
    const clearHeldInputs = () => {
      keys.current.clear()
      if (steerWheel) steerWheel.current = null
    }
    const onVisChange = () => {
      if (document.hidden) clearHeldInputs()
    }
    const held = keys.current
    addEventListener('keydown', down)
    addEventListener('keyup', up)
    addEventListener('drivekey', tap)
    addEventListener('blur', clearHeldInputs)
    document.addEventListener('visibilitychange', onVisChange)
    return () => {
      removeEventListener('keydown', down)
      removeEventListener('keyup', up)
      removeEventListener('drivekey', tap)
      removeEventListener('blur', clearHeldInputs)
      document.removeEventListener('visibilitychange', onVisChange)
      held.clear()
    }
  }, [keys, steerWheel, onMoney, onExpense, onHud, onDamageChange, free, legs, step, vehicleDef.id, vehicleDef.category, vehicleDef.engineKind, vehicleDef.name, vehicleDef.width, vehicleDef.length, vehicleDef.fppHeight])

  // Pointer drag (360° TPP orbit / FPP driver head-look) + wheel & pinch zoom on canvas
  useEffect(() => {
    const el = gl.domElement
    const touches = new Map<number, { x: number; y: number }>()

    const onDown = (e: PointerEvent) => {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const ob = orbitRef.current
      if (touches.size === 2) {
        const [a, b] = Array.from(touches.values())
        ob.pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
        ob.dragging = false
        return
      }
      if (!ob.dragging && (e.button === 0 || e.pointerType === 'touch')) {
        ob.dragging = true
        ob.pointerId = e.pointerId
        ob.lastX = e.clientX
        ob.lastY = e.clientY
        ob.idleTime = 0
      }
    }

    const onMove = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      }
      const ob = orbitRef.current
      if (touches.size === 2) {
        const [a, b] = Array.from(touches.values())
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (ob.pinchDist > 0) {
          ob.zoomOffset = Math.max(-camRigRef.current.tppBack * 0.35, Math.min(12, ob.zoomOffset - (d - ob.pinchDist) * 0.03))
        }
        ob.pinchDist = d
        return
      }
      if (!ob.dragging || e.pointerId !== ob.pointerId) return
      const dx = e.clientX - ob.lastX
      const dy = e.clientY - ob.lastY
      ob.lastX = e.clientX
      ob.lastY = e.clientY
      ob.idleTime = 0
      const sens = Math.max(0.4, Math.min(2.0, cameraSensitivity))
      if (s.current.cockpit || s.current.passengerCam) {
        ob.lookYaw = Math.max(-1.05, Math.min(1.05, ob.lookYaw - dx * 0.0046 * sens))
        ob.lookPitch = Math.max(-0.34, Math.min(0.38, ob.lookPitch - dy * 0.0034 * sens))
      } else {
        ob.yaw -= dx * 0.0064 * sens
        ob.pitch = Math.max(0.06, Math.min(1.18, ob.pitch + dy * 0.0044 * sens))
      }
    }

    const onUp = (e: PointerEvent) => {
      touches.delete(e.pointerId)
      const ob = orbitRef.current
      if (touches.size < 2) ob.pinchDist = 0
      if (e.pointerId === ob.pointerId) {
        ob.dragging = false
        ob.pointerId = -1
      }
    }

    const onWheel = (e: WheelEvent) => {
      if (s.current.cockpit || s.current.passengerCam) return
      const ob = orbitRef.current
      ob.zoomOffset = Math.max(-camRigRef.current.tppBack * 0.35, Math.min(12, ob.zoomOffset + e.deltaY * 0.008))
      ob.idleTime = 0
    }

    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    el.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.removeEventListener('wheel', onWheel)
    }
  }, [gl, vehicleDef.tppBack, cameraSensitivity])

  useFrame(({ clock: c }, raw) => {
    const g = s.current
    const k = keys.current
    const dt = paused ? 0 : Math.min(raw, 0.05)

    const gasPressed = k.has('KeyW')
    const revPressed = k.has('KeyS')
    const brakePressed = k.has('Brake')
    const handbrakePressed = k.has('Space')
    const braking = brakePressed || revPressed || handbrakePressed

    if (dt > 0) {
      const prevV = g.v
      const susp = suspRef.current
      const isWet = weather === 'rain' || weather === 'storm'
      const grip = susp.avgGrip

      const isBrokenDown = damageZonesRef.current.brokenDown || g.damage >= 98
      // Normal driving wear / minor bumps must NEVER silently throttle top speed over long journeys.
      // Only severe engine damage (>= 75%) applies a mild limp penalty down to 0.78×.
      const engDmg = damageZonesRef.current.engine
      const engineHealthFactor = engDmg >= 75 ? Math.max(0.78, 1 - (engDmg - 75) * 0.0088) : 1.0
      const activeThrottle = g.fuel > 0 && !isBrokenDown && !brakePressed && !handbrakePressed && (gasPressed !== revPressed)
      const accelTraction = susp.surface === 'offroad' ? Math.max(0.78, grip) : Math.max(0.92, grip)

      if (brakePressed) {
        const decel = stats.acc * stats.brake * (0.65 + 0.35 * grip) * dt
        if (Math.abs(g.v) <= decel) g.v = 0
        else g.v -= Math.sign(g.v) * decel
      } else {
        const gas = g.fuel > 0 && !isBrokenDown ? Number(gasPressed) - Number(revPressed) : 0
        const traction = gas * g.v < 0 ? 2.4 * Math.max(0.75, grip) : accelTraction
        g.v += gas * stats.acc * traction * dt
      }

      // Gentle slope gravity assist from real 4-wheel road pitch (clamped so bridge ramps never bog heavy buses)
      g.slopePitch = susp.slopePitch
      const clampedSlope = Math.max(-0.22, Math.min(0.22, g.slopePitch))
      g.v -= Math.sin(clampedSlope) * 3.8 * dt

      // Frame-rate-independent exponential damping:
      // - While actively on throttle, DO NOT apply coasting drag that creates a fake terminal velocity
      //   below the vehicle's configured max speed (20–350 km/h)!
      // - Only apply natural rolling resistance when coasting, handbraking, or far off-road.
      if (handbrakePressed) {
        g.v *= Math.exp(-3.2 * Math.max(0.65, grip) * dt)
      } else if (!activeThrottle) {
        const coastExtra = susp.surface === 'offroad' ? 0.32 : susp.surface === 'rural' ? 0.08 : 0
        g.v *= Math.exp(-(0.32 + coastExtra) * dt)
      } else if (susp.surface === 'offroad') {
        // Gentle off-road rolling drag that never traps the player at crawling speed
        g.v *= Math.exp(-0.08 * dt)
      }

      // Clean dead-stop lock & hill-hold when braking or coasting slowly (zero residual tyre creep!)
      if (
        (brakePressed && Math.abs(g.v) < 0.16) ||
        (handbrakePressed && Math.abs(g.v) < 0.28) ||
        (!gasPressed && !revPressed && Math.abs(g.v) < 0.035)
      ) {
        g.v = 0
      }
      g.v = isBrokenDown ? g.v * Math.exp(-2.8 * dt) : Math.max(-6.5, Math.min(stats.top * engineHealthFactor, g.v))
      const accel = (g.v - prevV) / dt
      camStateRef.current.accelMs2 = accel

      const crashWeightMult =
        vehicleDef.category === 'bike'
          ? 1.45
          : vehicleDef.category === 'auto'
            ? 1.18
            : vehicleDef.category === 'bus'
              ? 0.35
              : 0.82

      // Steering with speed-dependent handling, automatic self-centering return & damped crash wobble
      const targetSteer =
        steerWheel && steerWheel.current !== null ? steerWheel.current : Number(k.has('KeyA')) - Number(k.has('KeyD'))
      const autoCenterRate = 6.5 + Math.min(5.5, Math.abs(g.v) * 0.32)
      const steerRate = targetSteer === 0 ? autoCenterRate : 7.8
      steer.current += (targetSteer - steer.current) * Math.min(1, steerRate * dt)

      let wobbleSteer = 0
      if (g.controlLossTimer > 0) {
        g.controlLossTimer = Math.max(0, g.controlLossTimer - dt)
        const lossFade = Math.min(1, g.controlLossTimer / 0.8)
        wobbleSteer = g.controlLossBias * Math.sin(g.time * 18) * 0.48 * lossFade * Math.min(1.25, crashWeightMult)
        g.controlLossBias *= Math.exp(-3.4 * dt)
      }

      // Realistic turning radius scaled cleanly with speed, grip & skid loss of control
      const speedRatio = Math.min(1, Math.abs(g.v) / 28)
      const highSpeedDamp = 1 - 0.34 * speedRatio
      const skidSlip = handbrakePressed && Math.abs(g.v) > 5 ? 1.32 : 1.0
      const turnFactor = Math.max(-1, Math.min(1, g.v / (vehicleDef.category === 'bus' ? 7.2 : 4.6)))
      const prevYaw = g.yaw
      g.yaw += (steer.current + wobbleSteer) * stats.turn * highSpeedDamp * skidSlip * (0.72 + 0.28 * grip) * turnFactor * dt
      // Decay residual impact yaw spin-out smoothly via tyre friction
      if (Math.abs(g.yawRate) > 0.01 && Math.abs(g.yawRate) > Math.abs(g.yaw - prevYaw) / dt + 0.35) {
        g.yawRate = Math.max(-3.2, Math.min(3.2, g.yawRate))
        g.yaw += g.yawRate * dt * 0.45
        g.yawRate *= Math.max(0, 1 - (2.8 + grip * 2.1) * dt)
      } else {
        g.yawRate = (g.yaw - prevYaw) / dt
      }

      const prevX = g.x
      const prevZ = g.z
      const fx = Math.sin(g.yaw)
      const fz = Math.cos(g.yaw)
      // Decay damped lateral crash recoil via tyre friction
      if (Math.abs(g.latVx) > 0.005 || Math.abs(g.latVz) > 0.005) {
        const latDecay = Math.exp(-(4.8 + grip * 2.5) * dt)
        g.latVx *= latDecay
        g.latVz *= latDecay
        if (Math.hypot(g.latVx, g.latVz) < 0.02) {
          g.latVx = 0
          g.latVz = 0
        }
      }
      const x = g.x + (fx * g.v + g.latVx) * dt
      const z = g.z + (fz * g.v + g.latVz) * dt
      const nose = Math.sign(g.v) * (vehicleDef.length * 0.52)

      if (blocked(x + fx * nose, z + fz * nose, built, owned)) {
        const impactSpd = Math.abs(g.v)
        const wallSev = Math.min(1, impactSpd / 18)
        const wallDmg = Math.max(0, (impactSpd - 1.2) * (vehicleDef.category === 'bus' ? 0.72 : 1.15) * accidentDamage)
        if (impactSpd >= 1.2) {
          soundEngine.playCrash(vehicleDef.engineKind, wallSev, 'wall', 0)
          const dirSign = Math.sign(g.v || 1)
          queueCrashSpark(
            x + fx * nose,
            g.y + 0.55,
            z + fz * nose,
            -fx * dirSign,
            -fz * dirSign,
            Math.min(1, impactSpd / 16),
          )
          const wallPunch = Math.min(1, impactSpd / 16) * 0.55 * Math.min(1.25, crashWeightMult)
          g.crashShake = Math.max(g.crashShake, wallPunch)
          if (c.elapsedTime - camStateRef.current.lastCrashTime > 0.25) {
            camStateRef.current.lastCrashTime = c.elapsedTime
            const impV = Math.min(1.9, wallPunch * 2.6)
            camStateRef.current.crashVelX += -fx * dirSign * impV
            camStateRef.current.crashVelY += impV * 0.28
            camStateRef.current.crashVelZ += -fz * dirSign * impV
          }
          if (impactSpd >= 6.5) {
            const dur = Math.min(1.05, 0.28 + (impactSpd - 6.5) * 0.06 * crashWeightMult)
            g.controlLossTimer = Math.max(g.controlLossTimer, dur)
            g.controlLossBias = (Math.random() < 0.5 ? -1 : 1) * Math.min(1, wallSev * 1.15)
          }
        }
        if (wallDmg > 0.2) {
          const zHit = g.v >= 0 ? 'front' : 'rear'
          damageZonesRef.current = applyZoneDamage(damageZonesRef.current, zHit, wallDmg)
          g.damage = Math.min(100, damageZonesRef.current.overall)
          onDamageChange?.(Math.round(g.damage))
          onCollisionEvent?.({
            severity: Math.min(1, wallDmg / 25),
            damageReceived: wallDmg,
            damageCaused: 0,
            zone: zHit,
            impactSpeed: impactSpd,
            isSerious: wallDmg >= 6,
            brokenDown: damageZonesRef.current.brokenDown,
          })
          suspRef.current.pitchVel += (g.v >= 0 ? 1 : -1) * Math.min(3.0, impactSpd * 0.24 * crashWeightMult)
        }
        const wallRecoil = vehicleDef.category === 'bike' ? 0.22 : vehicleDef.category === 'bus' ? 0.1 : 0.16
        g.v *= -wallRecoil
        g.latVx *= 0.25
        g.latVz *= 0.25
        g.message = damageZonesRef.current.brokenDown ? 'Engine Breakdown! Call Tow / Repair' : 'Impact! Stop and tap Repair'
      } else {
        // Player-controlled vehicles receive no automatic red-light fines or penalties.
        // AI traffic continues to obey all traffic signals independently.
        g.x = x
        g.z = z
        if (osmWorld.isReady()) {
          osmWorld.playerX = g.x
          osmWorld.playerY = g.y
          osmWorld.playerZ = g.z
        }
        if (!g.outskirtsReported && !osmWorld.isReady() && (Math.abs(g.x) > 105 || Math.abs(g.z) > 105 || Math.hypot(g.x, g.z) > 108)) {
          g.outskirtsReported = true
          onOutskirts?.()
        }
      }

      // === Exact OBB + Continuous Collision Detection (CCD) vs ALL Nearby AI & Parked Vehicles ===
      const pBody: VehiclePhysicsBody = trafficBus.playerBody ?? {
        id: trafficBus.playerVehicleId,
        x: g.x,
        y: g.y,
        z: g.z,
        yaw: g.yaw,
        vx: fx * g.v + g.latVx,
        vz: fz * g.v + g.latVz,
        yawRate: g.yawRate,
        halfLength: vehicleDef.length * 0.5,
        halfWidth: vehicleDef.width * 0.5,
        height: vehicleDef.height,
        mass: playerMass,
        isPlayer: true,
        stalled: isBrokenDown,
      }
      pBody.x = g.x
      pBody.y = g.y
      pBody.z = g.z
      pBody.yaw = g.yaw
      pBody.vx = fx * g.v + g.latVx
      pBody.vz = fz * g.v + g.latVz
      pBody.yawRate = g.yawRate
      pBody.halfLength = vehicleDef.length * 0.5
      pBody.halfWidth = vehicleDef.width * 0.5
      pBody.height = vehicleDef.height
      pBody.mass = playerMass
      pBody.stalled = isBrokenDown
      trafficBus.playerBody = pBody

      const nearby = trafficBus.spatialHash.query(g.x, g.z, Math.max(8, vehicleDef.length + 5), nearbyAiBuf.current)
      for (let i = 0; i < nearby.length; i++) {
        const ai = nearby[i]
        const prevAiX = ai.x - ai.vx * dt
        const prevAiZ = ai.z - ai.vz * dt
        const sweep = sweepObbCollision(pBody, ai, prevX, prevZ, prevAiX, prevAiZ, dt)
        if (!sweep.hit) continue

        const preVx = ai.vx
        const preVz = ai.vz
        const preYawR = ai.yawRate
        const preAx = ai.x
        const preAz = ai.z
        const res = resolveVehicleCollision(pBody, ai, sweep.manifold, sweep.toi, collisionRealism, accidentDamage)

        // Apply post-impact position & longitudinal + lateral recoil velocity back to player smoothly (zero teleportation!)
        if (!blocked(pBody.x, pBody.z, built, owned)) {
          g.x = pBody.x
          g.z = pBody.z
        }
        const curSin = Math.sin(g.yaw)
        const curCos = Math.cos(g.yaw)
        const newLongV = pBody.vx * curSin + pBody.vz * curCos
        const newLatVx = pBody.vx - newLongV * curSin
        const newLatVz = pBody.vz - newLongV * curCos
        if (Number.isFinite(newLongV)) {
          g.v = Math.max(-8, Math.min(stats.top, newLongV))
        }
        if (Number.isFinite(newLatVx) && Number.isFinite(newLatVz)) {
          const blendLat = Math.min(1.25, Math.max(0.65, crashWeightMult))
          const nextLatX = g.latVx * 0.25 + newLatVx * blendLat
          const nextLatZ = g.latVz * 0.25 + newLatVz * blendLat
          const latMag = Math.hypot(nextLatX, nextLatZ)
          const maxLat = 7.5
          if (latMag > maxLat) {
            const sClamp = maxLat / latMag
            g.latVx = nextLatX * sClamp
            g.latVz = nextLatZ * sClamp
          } else {
            g.latVx = nextLatX
            g.latVz = nextLatZ
          }
        }
        if (Number.isFinite(pBody.yawRate)) {
          g.yawRate = Math.max(-3.2, Math.min(3.2, pBody.yawRate * Math.min(1.25, 0.7 + crashWeightMult * 0.3)))
        }

        // Queue accurate impulse reaction onto AI traffic or parked vehicle agent
        queueAiImpact({
          id: ai.id,
          dvx: ai.vx - preVx,
          dvz: ai.vz - preVz,
          dYawRate: ai.yawRate - preYawR,
          damageDelta: res.damageB,
          sepX: ai.x - preAx,
          sepZ: ai.z - preAz,
        })

        // Cooldown gate prevents spam-counting a single scrape across consecutive frames
        const lastT = impactCooldownRef.current.get(ai.id) ?? -99
        if (c.elapsedTime - lastT > 0.38 && res.impactSpeed > 0.85) {
          if (impactCooldownRef.current.size > 64) {
            for (const [keyId, tStamp] of impactCooldownRef.current) {
              if (c.elapsedTime - tStamp > 10) impactCooldownRef.current.delete(keyId)
            }
          }
          impactCooldownRef.current.set(ai.id, c.elapsedTime)
          damageZonesRef.current = applyZoneDamage(damageZonesRef.current, res.zoneA, res.damageA)
          g.damage = Math.min(100, damageZonesRef.current.overall)
          onDamageChange?.(Math.round(g.damage))

          const sev = Math.max(res.severityA, res.severityB, Math.min(1, res.impactSpeed / 20))
          const rx = curCos
          const rz = -curSin
          const pan = Math.max(-0.85, Math.min(0.85, ((res.contactX - g.x) * rx + (res.contactZ - g.z) * rz) * 0.45))

          // Natural weight-scaled chassis suspension pitch/roll impact kick!
          suspRef.current.pitchVel +=
            (res.zoneA === 'front' ? 1 : res.zoneA === 'rear' ? -1 : 0) * Math.min(3.4, res.impactSpeed * 0.28 * crashWeightMult)
          suspRef.current.rollVel +=
            (res.zoneA === 'left' ? -1 : res.zoneA === 'right' ? 1 : 0) * Math.min(3.4, res.impactSpeed * 0.28 * crashWeightMult)

          // Realistic layered crash SFX (replaces old horn sound) + pooled metallic sparks & debris
          soundEngine.playCrash(vehicleDef.engineKind, sev, res.impactSpeed < 2.2 ? 'scrape' : 'vehicle', pan)
          queueCrashSpark(res.contactX, g.y + 0.55, res.contactZ, res.normalX, res.normalZ, sev)

          // Brief damped crash camera spring punch & temporary steering wobble on strong impacts
          const aiPunch = Math.min(1, sev * 0.72 * Math.min(1.25, crashWeightMult))
          g.crashShake = Math.max(g.crashShake, aiPunch)
          if (c.elapsedTime - camStateRef.current.lastCrashTime > 0.25) {
            camStateRef.current.lastCrashTime = c.elapsedTime
            const impV = Math.min(2.1, aiPunch * 2.8)
            camStateRef.current.crashVelX += res.normalX * impV
            camStateRef.current.crashVelY += impV * 0.26
            camStateRef.current.crashVelZ += res.normalZ * impV
          }
          const isSerious = res.impactSpeed >= 5.5 || res.damageA >= 5
          if (isSerious) {
            const dur = Math.min(1.15, 0.32 + Math.max(0, res.impactSpeed - 5.5) * 0.065 * crashWeightMult)
            g.controlLossTimer = Math.max(g.controlLossTimer, dur)
            const sideSign = res.zoneA === 'left' ? 1 : res.zoneA === 'right' ? -1 : Math.random() < 0.5 ? -1 : 1
            g.controlLossBias = sideSign * Math.min(1, sev * 1.1)
          }

          recordDebugContact(res.contactX, g.y, res.contactZ, res.normalX, res.normalZ, res.impactForceN, c.elapsedTime)
          world.disturbance = { kind: 'horn', x: g.x, z: g.z, until: clock.t + 3.2 }
          trafficBus.recentAccidentAt = c.elapsedTime
          trafficBus.recentAccidentPos = [res.contactX, res.contactZ]
          trafficBus.recentAccidentSeverity = Math.max(res.severityA, res.severityB)

          onCollisionEvent?.({
            severity: Math.max(res.severityA, res.severityB),
            damageReceived: res.damageA,
            damageCaused: res.damageB,
            zone: res.zoneA,
            impactSpeed: res.impactSpeed,
            isSerious,
            brokenDown: damageZonesRef.current.brokenDown,
          })

          g.message = damageZonesRef.current.brokenDown
            ? 'Engine Breakdown! Call Emergency Tow / Repair'
            : ai.isParked
              ? `Hit parked vehicle (${res.zoneA.toUpperCase()})`
              : isSerious
                ? `Collision (${res.zoneA.toUpperCase()}) · ${Math.round(res.impactSpeed * 3.6)} km/h!`
                : `Minor bump (${res.zoneA})`
        }
      }

      // Accumulate real driving telemetry for offline statistics
      const stepDist = Math.hypot(g.x - prevX, g.z - prevZ)
      if (stepDist > 0.005 || Math.abs(g.v) > 0.2) {
        onDriveTick?.(stepDist, dt, Math.abs(g.v) * 3.6)
      }

      // Real independent 4-corner spring-damper suspension physics with fixed sub-steps!
      stepSuspension(susp, wheelMounts, suspCfg, {
        x: g.x,
        z: g.z,
        yaw: g.yaw,
        speedMs: g.v,
        accelMs2: accel,
        steerInput: steer.current,
        yawRate: g.yawRate,
        isWet,
        category: vehicleDef.category,
        wheelbase: wheelDims.wheelbase,
        trackWidth: wheelDims.trackWidth,
        dt,
        substeps: getPhysicsSubsteps(physicsQuality),
      })

      // Realistic Water Physics: buoyancy, drag, splashing, engine stalling/flooding & sinking!
      const water = sampleWater(g.x, g.z)
      if (water.inWater && !water.isOnBridge) {
        const depth = water.depth
        const drag = Math.min(4.8, 0.95 + depth * 2.2)
        g.v *= Math.max(0, 1 - drag * dt)
        splashRef.current = {
          active: true,
          x: g.x,
          y: water.waterY,
          z: g.z,
          intensity: Math.min(1, 0.25 + depth * 0.35 + Math.abs(g.v) * 0.08),
          speed: Math.abs(g.v),
        }
        if (depth > 0.68) {
          // Deep water floods engine & sinks chassis gently into riverbed
          floodedRef.current = true
          g.v *= Math.max(0, 1 - 3.6 * dt)
          g.damage = Math.min(100, g.damage + dt * 4.5)
          g.message = `Engine flooded in ${water.bodyName}! Tap Exit to swim ashore`
          const floatTarget = Math.max(water.bedY + 0.1, water.waterY - Math.min(1.15, depth * 0.65) + Math.sin(g.time * 2.8) * 0.06)
          susp.chassisY += (floatTarget - susp.chassisY) * Math.min(1, dt * 3.5)
        } else {
          floodedRef.current = false
          g.message = `Shallow water (${depth.toFixed(1)}m) — slow down!`
        }
      } else {
        splashRef.current.active = false
        floodedRef.current = false
      }

      g.y = susp.chassisY
      g.suspY = susp.heave
      g.pitch = susp.chassisPitch

      // Smart stuck detection (only when player tries to drive and isn't waiting on boarding/exiting)
      const tryingToMove = (gasPressed || revPressed) && !brakePressed && !handbrakePressed && g.fuel > 0 && !isBrokenDown
      const inAnimPause = g.boardingTimer > 0 || g.exitingTimer > 0
      const movedSince = Math.hypot(g.x - lastProgressRef.current.x, g.z - lastProgressRef.current.z)
      if (movedSince > 0.65) {
        lastProgressRef.current.x = g.x
        lastProgressRef.current.z = g.z
        stuckTimerRef.current = 0
      } else if (tryingToMove && !inAnimPause && Math.abs(g.v) < 0.65) {
        stuckTimerRef.current = Math.min(20, stuckTimerRef.current + dt)
      } else {
        stuckTimerRef.current = Math.max(0, stuckTimerRef.current - dt * 1.5)
      }

      // Subtle steering kickback on potholes / speed breakers / rough gravel
      const speedNorm = Math.min(1, Math.abs(g.v) / 14)
      const kickTarget =
        (susp.potholeImpulse * Math.sin(g.x * 1.9 + g.z * 2.1) * 0.065 +
          (susp.surface === 'rural' ? Math.sin(g.time * 14) * 0.014 : 0)) *
        speedNorm
      g.kickSteer += (kickTarget - g.kickSteer) * Math.min(1, dt * 12)
      if (Math.abs(g.v) > 2 && susp.surface !== 'offroad') {
        g.yaw += g.kickSteer * dt * 0.25
      }

      g.fuel = Math.max(
        0,
        g.fuel - Math.abs(g.v) * dt * getEffectiveFuelBurnPerMeter(vehicleDef.category, fuelEffMultRef.current),
      )
      g.time += dt

      // Exact per-wheel rolling rotation matching linear vehicle speed & each tyre's true circumference.
      // Strictly locks to delta = 0 when vehicle is stopped so tyres never creep or jitter.
      if (Math.abs(g.v) >= 0.03) {
        const slipScale = handbrakePressed ? 0.18 : brakePressed ? 0.88 : 1.0
        const spins = wheelSpinsRef.current
        const count = Math.max(activeRig.wheels.length, bakedMounts?.length ?? 0, wheelMounts.length)
        for (let i = 0; i < count; i++) {
          const r =
            activeRig.wheels[i]?.radius ??
            bakedMounts?.[i]?.radius ??
            wheelMounts[i]?.radius ??
            0.25
          spins[i] = (spins[i] ?? 0) + (g.v * slipScale * dt) / Math.max(0.14, r)
        }
      }

      // Boarding / exiting animation timers — strictly advance trip stages AFTER animations finish!
      if (g.boardingTimer > 0) {
        g.boardingTimer = Math.max(0, g.boardingTimer - dt)
        if (g.boardingTimer <= 0 && pendingBoardingJobRef.current) {
          const advanced = pendingBoardingJobRef.current
          pendingBoardingJobRef.current = null
          extJobRef.current = advanced
          onDispatchProgressRef.current?.(advanced)
          g.start = g.time
          g.waitingSec = 0
          g.message =
            advanced.kind === 'Delivery'
              ? `Order collected! Deliver to ${advanced.dropoffName}`
              : `${advanced.customer} seated! Drive to ${advanced.dropoffName}`
          soundEngine.playCashChime()
        }
      }
      if (g.exitingTimer > 0) {
        g.exitingTimer = Math.max(0, g.exitingTimer - dt)
        if (g.exitingTimer <= 0 && pendingExitCompletionRef.current) {
          const payload = pendingExitCompletionRef.current
          pendingExitCompletionRef.current = null
          extJobRef.current = null
          onDispatchCompleteRef.current?.(payload)
          onDispatchProgressRef.current?.(null)
          g.waitingSec = 0
          soundEngine.playCashChime()
          g.message =
            payload.kind === 'Delivery'
              ? `Delivered! ₹${payload.breakdown.finalFare} · ★${payload.rating.toFixed(1)}`
              : `${payload.customer} exited · Final fare ₹${payload.breakdown.finalFare}`
        }
      }
      // Track realistic waiting seconds while stopped mid-trip
      if (!paused && extJobRef.current && extJobRef.current.stage === 'to_dropoff' && Math.abs(g.v) < 0.8) {
        g.waitingSec += dt
      }

      // Occasional 3D positional ambient city honk from nearby traffic
      g.honkCooldown -= dt
      if (g.honkCooldown <= 0 && Math.abs(g.x) < 105 && Math.abs(g.z) < 105) {
        g.honkCooldown = 9 + Math.random() * 10
        const side = Math.random() > 0.5 ? 1 : -1
        soundEngine.playPositionalHonk(side * (8 + Math.random() * 18), 10 + Math.random() * 14, Math.random() > 0.7 ? 'bus' : 'auto')
      }
    }

    // Update authentic Web Audio vehicle engine
    g.gear = soundEngine.updateEngine(g.v, gasPressed ? 1 : 0, braking, paused, vehicleDef.engineKind)

    const fx = Math.sin(g.yaw)
    const fz = Math.cos(g.yaw)
    const ext = extJobRef.current
    const activeBusStops = ext?.kind === 'Bus' && ext.busStops && ext.busStops.length > 0 ? ext.busStops : null
    const clampedBusIdx = activeBusStops ? Math.min(busStopIdxRef.current, activeBusStops.length - 1) : 0
    const legIdx = Math.min(step, legs.length - 1)

    let tx = legs[legIdx].at[0]
    let tz = legs[legIdx].at[1]
    let hudText = free ? 'Free drive' : legs[legIdx].text
    let routeCodeOut: string | undefined
    let busEtaOut: number | undefined
    let deliveryTimerOut: number | undefined
    let stageLabelOut: string | undefined

    if (ext) {
      if (activeBusStops) {
        const st = activeBusStops[clampedBusIdx]
        tx = st.at[0]
        tz = st.at[1]
        routeCodeOut = ext.routeCode
        const rIdx = BUS_ROUTES.findIndex((r) => r.code === ext.routeCode)
        busEtaOut = getNextBusArrivalSec(Math.max(0, rIdx), clampedBusIdx, clock.t)
        hudText = `Stop ${clampedBusIdx + 1}/${activeBusStops.length}: ${st.name}`
        stageLabelOut = clampedBusIdx === activeBusStops.length - 1 ? 'Final Return Stop' : 'Next Stop'
      } else if (ext.stage === 'to_pickup' || ext.stage === 'boarding') {
        tx = ext.pickup[0]
        tz = ext.pickup[1]
        hudText =
          ext.stage === 'boarding'
            ? `${ext.customer} boarding…`
            : ext.kind === 'Delivery'
              ? `Pick up: ${ext.pickupName}`
              : `Pick up ${ext.customer}`
        stageLabelOut = ext.stage === 'boarding' ? 'Boarding' : 'Pickup'
      } else if (ext.stage === 'exiting') {
        tx = ext.dropoff[0]
        tz = ext.dropoff[1]
        hudText = `${ext.customer} exiting…`
        stageLabelOut = 'Exiting'
      } else {
        tx = ext.dropoff[0]
        tz = ext.dropoff[1]
        hudText = ext.kind === 'Delivery' ? `Deliver: ${ext.dropoffName}` : `Drop ${ext.customer}`
        stageLabelOut = 'Drop-off'
      }
      if (ext.kind === 'Delivery' && deliveryLeftRef.current !== undefined) {
        if (!paused) deliveryLeftRef.current -= dt
        deliveryTimerOut = Math.round(deliveryLeftRef.current)
      }
    } else if (job === 'Bus') {
      routeCodeOut = BUS_ROUTES[n % BUS_ROUTES.length].code
      busEtaOut = getNextBusArrivalSec(n % BUS_ROUTES.length, step, clock.t)
    }

    const objectiveActive = !free || !!ext
    const dist = Math.hypot(tx - g.x, tz - g.z)

    // Mission stops & payouts (strict sequence: wait -> board -> in_transit -> exit -> payment modal!)
    const stopRadius = vehicleDef.category === 'bus' ? 7 : 6.0
    const isTransitioning = g.boardingTimer > 0 || g.exitingTimer > 0 || !!pendingExitCompletionRef.current || !!pendingBoardingJobRef.current
    if (!paused && objectiveActive && !isTransitioning && dist < stopRadius && Math.abs(g.v) < 2.2) {
      if (ext) {
        if (activeBusStops) {
          if (clampedBusIdx < activeBusStops.length - 1) {
            const nextStop = clampedBusIdx + 1
            busStopIdxRef.current = nextStop
            setBusStopIdx(nextStop)
            g.boardingTimer = 1.4
            g.boardingDur = 1.4
            g.message = `Passengers boarded! Next: ${activeBusStops[nextStop].name}`
            soundEngine.playCashChime()
          } else {
            const dmgDelta = Math.max(0, g.damage - startDamageRef.current)
            const rating = computeDeliveryRating(20, 40, dmgDelta)
            const breakdown = calculateBengaluruFare({
              category: 'Bus',
              distanceM: ext.distanceM,
              tip: Math.round(ext.potentialTip * 0.6),
              damagePenalty: Math.round(dmgDelta * 0.8),
            })
            g.exitingTimer = 1.9
            g.exitDur = 1.9
            g.exitYaw = g.yaw
            g.exitPos = computeDoorWorldPoint(g.x, g.y, g.z, g.yaw, vehicleDef.width, 1, 0)
            extJobRef.current = { ...ext, stage: 'exiting' }
            onDispatchProgressRef.current?.(extJobRef.current)
            pendingExitCompletionRef.current = {
              kind: 'Bus',
              title: ext.title,
              customer: 'Bus Passengers',
              from: ext.pickupName,
              to: ext.dropoffName,
              distanceM: ext.distanceM,
              fare: breakdown.subtotal,
              tip: breakdown.tip,
              rating,
              fastBonus: true,
              breakdown,
            }
            g.message = `Route ${ext.routeCode} arrived! Passengers exiting…`
            busStopIdxRef.current = 0
            setBusStopIdx(0)
          }
        } else if (ext.stage === 'to_pickup') {
          const boardSec = ext.kind === 'Delivery' ? 0.9 : 1.65
          g.boardingTimer = boardSec
          g.boardingDur = boardSec
          g.start = g.time
          g.message =
            ext.kind === 'Delivery'
              ? `Collecting order from ${ext.pickupName}…`
              : `${ext.customer} walking to vehicle…`
          const boardingJob: ActiveDispatchJob = {
            ...ext,
            stage: 'boarding',
            timeLeftSec: deliveryLeftRef.current,
          }
          extJobRef.current = boardingJob
          onDispatchProgressRef.current?.(boardingJob)
          pendingBoardingJobRef.current = {
            ...ext,
            stage: 'to_dropoff',
            timeLeftSec: deliveryLeftRef.current,
          }
        } else if (ext.stage === 'to_dropoff') {
          const dmgDelta = Math.max(0, g.damage - startDamageRef.current)
          const limit = ext.timeLimitSec ?? ext.estDurationSec
          const timeLeft =
            ext.kind === 'Delivery' && deliveryLeftRef.current !== undefined
              ? deliveryLeftRef.current
              : limit - (g.time - g.start)
          const fastBonus = timeLeft > 0
          const rating = computeDeliveryRating(timeLeft, limit, dmgDelta)
          const tip = fastBonus ? Math.round(ext.potentialTip * (rating >= 4.5 ? 1 : 0.6)) : 0
          const surgeMult = ext.surgeLabel?.includes('1.15') ? 1.15 : ext.surgeLabel?.includes('1.25') ? 1.25 : 1.0
          const breakdown = calculateBengaluruFare({
            category: ext.kind,
            distanceM: ext.distanceM,
            waitingSec: Math.round(g.waitingSec),
            surgeMultiplier: surgeMult,
            tip,
            damagePenalty: Math.round(dmgDelta * 0.5),
          })
          const exitDoorSide = occSpec.passengerSeats[0]?.doorSide ?? 1
          const exitSec = ext.kind === 'Delivery' ? 1.0 : 1.9
          g.exitingTimer = exitSec
          g.exitDur = exitSec
          g.exitYaw = g.yaw
          g.exitPos = computeDoorWorldPoint(g.x, g.y, g.z, g.yaw, vehicleDef.width, exitDoorSide, 0)
          extJobRef.current = { ...ext, stage: 'exiting' }
          onDispatchProgressRef.current?.(extJobRef.current)
          pendingExitCompletionRef.current = {
            kind: ext.kind,
            title: ext.title,
            customer: ext.customer,
            from: ext.pickupName,
            to: ext.dropoffName,
            distanceM: ext.distanceM,
            fare: breakdown.subtotal,
            tip: breakdown.tip,
            rating,
            fastBonus,
            breakdown,
            waitingSec: Math.round(g.waitingSec),
          }
          g.message =
            ext.kind === 'Delivery'
              ? `Handing order to ${ext.customer}…`
              : `${ext.customer} exiting vehicle…`
        }
      } else if (step < legs.length - 1) {
        if (step === 0) g.start = g.time
        g.boardingTimer = 1.1
        g.boardingDur = 1.1
        g.message =
          job === 'Bus'
            ? `Boarding passengers! Next: ${legs[step + 1].text}`
            : 'Passenger aboard! Follow the cyan route'
        soundEngine.playCashChime()
        setStep(step + 1)
      } else {
        const totalDist = Math.hypot(legs[legs.length - 1].at[0] - legs[0].at[0], legs[legs.length - 1].at[1] - legs[0].at[1])
        const bonus = g.time - g.start < totalDist / 4.5 + 18 ? 40 : 0
        const baseFare = job === 'Bus' ? 140 : 40
        const pay = Math.max(
          30,
          Math.round((baseFare + totalDist * 1.45 + bonus) * vehicleDef.fareMultiplier - g.damage * 0.6),
        )
        g.exitingTimer = 1.4
        g.exitDur = 1.4
        g.exitYaw = g.yaw
        g.exitPos = computeDoorWorldPoint(g.x, g.y, g.z, g.yaw, vehicleDef.width, 1, 0)
        onMoney(pay)
        if (job !== 'Free') onJobComplete?.(job, pay, bonus > 0)
        soundEngine.playCashChime()
        g.message = `${job === 'Bus' ? 'Route' : 'Trip'} complete! +₹${pay}${bonus ? ' (Fast bonus!)' : ''}`
        g.time = 0
        setStep(0)
        setN(n + 1)
      }
    }

    // Live Turn-by-Turn GPS Navigation over the REAL Bengaluru OSM road graph
    const activeManual = manualDestRef.current
    const navActiveGoal = objectiveActive || !!activeManual
    let navTx = tx
    let navTz = tz
    let navDestName = hudText
    let navIsManual = false
    if (!objectiveActive && activeManual) {
      navTx = activeManual.pos[0]
      navTz = activeManual.pos[1]
      navDestName = activeManual.name
      navIsManual = true
    } else if (ext) {
      if (activeBusStops) {
        navDestName = activeBusStops[clampedBusIdx].name
      } else {
        navDestName = ext.stage === 'to_pickup' ? ext.pickupName : ext.dropoffName
      }
    }

    const activeOsmGraph = osmWorld.get()?.graph ?? null
    const destKey = navActiveGoal
      ? `${navIsManual ? 'm' : 'j'}:${Math.round(navTx)}:${Math.round(navTz)}:${navDestName}`
      : ''

    if (!navActiveGoal) {
      if (navRouteRef.current !== null || navDestKeyRef.current !== '') {
        navRouteRef.current = null
        navDestKeyRef.current = ''
        offRouteTimerRef.current = 0
        recalcBannerRef.current = 0
        navVoiceRef.current?.reset()
        onNavStateRef.current?.(null)
      }
    } else if (activeOsmGraph && destKey !== navDestKeyRef.current) {
      const builtRoute = buildNavRoute(g.x, g.z, navTx, navTz, navDestName, activeOsmGraph)
      navRouteRef.current = builtRoute
      navDestKeyRef.current = destKey
      offRouteTimerRef.current = 0
      recalcBannerRef.current = 0
      navVoiceRef.current?.reset()
    }

    let path: P[] = []
    let next: P = [navTx, navTz]
    let liveNavSnapshot: LiveNavSnapshot | null = null

    if (navActiveGoal) {
      const currRoute = navRouteRef.current
      if (currRoute && currRoute.found) {
        const prog = trackNavProgress(currRoute, g.x, g.z, g.v)
        path = currRoute.points
        if (prog.isOffRoute && !paused) {
          offRouteTimerRef.current += dt || 0.016
          if (offRouteTimerRef.current >= 1.6 && activeOsmGraph) {
            offRouteTimerRef.current = 0
            recalcBannerRef.current = 2.6
            const recalcRoute = buildNavRoute(g.x, g.z, navTx, navTz, navDestName, activeOsmGraph)
            if (recalcRoute.found) {
              navRouteRef.current = recalcRoute
              navVoiceRef.current?.announceRecalculating()
            }
          }
        } else {
          offRouteTimerRef.current = 0
        }
        if (recalcBannerRef.current > 0) recalcBannerRef.current = Math.max(0, recalcBannerRef.current - (dt || 0.016))

        // Guidance arrow follows upcoming point along the real connected OSM path
        const segPt = currRoute.points[Math.min(currRoute.points.length - 1, prog.closestSegIdx + 2)]
        next = segPt ?? [navTx, navTz]

        // Voice announcements for upcoming turns & arrival
        if (!paused && recalcBannerRef.current <= 0.1) {
          navVoiceRef.current?.announceStep(
            currRoute.createdAt,
            prog.currentStep.id,
            prog.currentStep.maneuver,
            prog.distToNextTurnM,
            prog.currentStep.maneuver === 'arrive' ? currRoute.destinationName : prog.currentStep.roadName,
          )
        }

        // Clear manual Free Roam destination automatically once arrived
        if (navIsManual && prog.arrived && !paused) {
          g.message = `Arrived at ${currRoute.destinationName}!`
          navVoiceRef.current?.announceStep(currRoute.createdAt, prog.currentStep.id, 'arrive', 0, currRoute.destinationName)
          onClearManualDestRef.current?.()
        }

        liveNavSnapshot = {
          active: true,
          destinationName: currRoute.destinationName,
          destinationPos: currRoute.destinationPos,
          maneuver: prog.currentStep.maneuver,
          instruction: prog.currentStep.instruction,
          roadName: prog.currentStep.roadName,
          distToNextTurnM: prog.distToNextTurnM,
          remainingDistanceM: prog.remainingDistanceM,
          etaSeconds: prog.etaSeconds,
          upcomingSteps: prog.nextSteps,
          recalculating: recalcBannerRef.current > 0,
          isManual: navIsManual,
          arrived: prog.arrived,
        }
      } else if (currRoute && !currRoute.found) {
        liveNavSnapshot = {
          active: false,
          destinationName: navDestName,
          destinationPos: [navTx, navTz],
          maneuver: 'straight',
          instruction: 'Route Unavailable',
          roadName: navDestName,
          distToNextTurnM: 0,
          remainingDistanceM: 0,
          etaSeconds: 0,
          upcomingSteps: [],
          recalculating: false,
          isManual: navIsManual,
          error: currRoute.error || 'No connected road route found.',
          arrived: false,
        }
      } else if (!activeOsmGraph) {
        // Legacy fallback only if OSM graph isn't loaded yet
        path = gps([g.x, g.z], [navTx, navTz])
        next = path.find((p) => Math.hypot(p[0] - g.x, p[1] - g.z) > 5) ?? [navTx, navTz]
      }
    }
    world.player = [g.x, g.z]

    // Sprung chassis pose driven by independent 4-corner spring-damper forces (pitch dive/squat, corner roll, slope)
    const susp = suspRef.current
    const engineVib = Math.sin(g.time * (Math.abs(g.v) > 0.5 ? 21 : 12)) * (Math.abs(g.v) > 0.5 ? 0.003 : 0.001)
    const rollAngle = susp.chassisRoll
    const isAuto2Veh = vehicleDef.id === 'auto2'
    const hideExt = !isAuto2Veh && g.camBlend >= 0.65
    if (car.current) {
      car.current.position.set(g.x, susp.chassisY + engineVib, g.z)
      car.current.rotation.set(susp.chassisPitch - susp.slopePitch, g.yaw, rollAngle + susp.slopeRoll, 'YXZ')
      car.current.visible = !hideExt
    }

    // Contact shadow stays pinned flush to the road beneath the vehicle (never floats when chassis heaves!)
    if (contactShadowRef.current) {
      const roadAtCenter = getKarnatakaSurfaceY(g.x, g.z)
      contactShadowRef.current.position.set(g.x, roadAtCenter + 0.012, g.z)
      contactShadowRef.current.rotation.set(-susp.slopePitch, g.yaw, susp.slopeRoll, 'YXZ')
      contactShadowRef.current.visible = !hideExt
    }

    // Independently grounded world-space wheels: vertical suspension travel, front-only Ackermann steer,
    // exact per-wheel spin on local +X axle, stationary brake rotor/caliper on knuckle, and tyre squash!
    const spins = wheelSpinsRef.current
    if (useExtGlb && extModel.rig) {
      // Drive detected external GLB front steering & wheel rotation pivots directly from physics state
      let frontSteerAngle = steer.current * suspCfg.maxSteerRad
      for (let i = 0; i < susp.wheels.length; i++) {
        if (wheelMounts[i]?.isFront) {
          frontSteerAngle = susp.wheels[i].steerAngle
          break
        }
      }
      const extSlip = handbrakePressed ? 0.18 : brakePressed ? 0.88 : 1.0
      extModel.rig.advanceWheels(g.v * extSlip, frontSteerAngle, dt)
    }
    for (let i = 0; i < activeRig.wheels.length; i++) {
      const wg = wheelGroupsRef.current[i]
      const wSteer = wheelSteerRefs.current[i]
      const wm = wheelRefs.current[i]
      const wSim = susp.wheels[i]
      const wMount = wheelMounts[i]
      if (!wg || !wSteer || !wm || !wSim) continue
      wg.visible = !hideExt && !useExtGlb
      if (useExtGlb) continue
      wg.position.set(wSim.wheelWorldX, wSim.wheelWorldY, wSim.wheelWorldZ)
      wg.rotation.set(0, g.yaw, 0)
      // Strictly front wheels steer; rear wheels stay rigidly straight (0 rad)
      wSteer.rotation.y = wMount?.isFront ? wSim.steerAngle : 0
      wm.rotation.x = spins[i] ?? 0
      // Subtle visible tyre contact patch squash under heavy braking, bumps & corner load
      const sq = Math.min(0.085, wSim.tyreSquash)
      wm.scale.set(1 + sq * 0.42, 1 - sq, 1 + sq * 0.14)
    }

    // Flush rotating outer wheel assemblies for baked-wheel GLBs (locked cleanly inside painted wheel arches)
    if (bakedMounts && !useExtGlb) {
      for (let i = 0; i < bakedMounts.length; i++) {
        const bm = bakedMounts[i]
        const bs = bakedSteerRefs.current[i]
        const br = bakedSpinRefs.current[i]
        if (!bs || !br) continue
        const refSteer = susp.wheels[i]?.steerAngle ?? (bm.isFront ? steer.current * suspCfg.maxSteerRad * 0.8 : 0)
        // Subtle front steering angle capped tightly so flush rim never clips baked wheel well
        bs.rotation.y = bm.isFront ? Math.max(-0.26, Math.min(0.26, refSteer * 0.55)) : 0
        br.rotation.x = spins[i] ?? 0
      }
    }

    const angle = Math.atan2(next[0] - g.x, next[1] - g.z)

    // Live seated player driver, rotating steering wheel & seated passengers (auto/car/taxi/bus/bike)
    const alive = g.damage < 100
    const isBusVeh = vehicleDef.category === 'bus'
    const isDeliveryJob = ext?.kind === 'Delivery'
    const hasBoardedSingle =
      !isBusVeh &&
      !isDeliveryJob &&
      objectiveActive &&
      (ext ? ext.stage === 'to_dropoff' : step >= 1 && job !== 'Bus')

    if (steerWheelRef.current) {
      steerWheelRef.current.visible = alive && occSpec.showSteeringControl && !isAuto2Veh
      steerWheelRef.current.rotation.z = steer.current * 2.2
    }

    if (driverRef.current) {
      // AUTO 2 uses the realistic articulated Indian male driver + 2-bone IK hands inside Auto2Cockpit
      driverRef.current.visible = alive && !isAuto2Veh
      if (alive && !isAuto2Veh) {
        const dp = computeSeatedPose(
          occSpec.driverSeat,
          c.elapsedTime,
          0,
          steer.current,
          Math.abs(g.v),
          occSpec.isOpenTwoWheeler,
        )
        driverRef.current.position.set(occSpec.driverSeat.x, dp.originY, occSpec.driverSeat.z)
        driverRef.current.rotation.set(dp.torsoPitch, dp.torsoYaw, dp.torsoRoll)
        if (driverLArm.current) {
          driverLArm.current.rotation.x = dp.leftArmX
          driverLArm.current.rotation.z = dp.leftArmZ
        }
        if (driverRArm.current) {
          driverRArm.current.rotation.x = dp.rightArmX
          driverRArm.current.rotation.z = dp.rightArmZ
        }
        if (driverLLeg.current) {
          driverLLeg.current.rotation.x = dp.leftLegX
          driverLLeg.current.rotation.z = dp.leftLegZ
        }
        if (driverRLeg.current) {
          driverRLeg.current.rotation.x = dp.rightLegX
          driverRLeg.current.rotation.z = dp.rightLegZ
        }
      }
    }

    if (seatedPaxRef.current) {
      const seat = occSpec.passengerSeats[0]
      // Stay visibly seated throughout transit AND never disappear while exiting until exit walker spawns!
      const showSeated = alive && !!seat && hasBoardedSingle && g.boardingTimer <= 0 && g.exitingTimer <= 0
      seatedPaxRef.current.visible = showSeated
      if (showSeated && seat) {
        const pp = computeSeatedPose(seat, c.elapsedTime, 2.7, steer.current, Math.abs(g.v), occSpec.isOpenTwoWheeler)
        seatedPaxRef.current.position.set(seat.x, pp.originY, seat.z)
        seatedPaxRef.current.rotation.set(pp.torsoPitch, pp.torsoYaw, pp.torsoRoll)
        if (seatedPaxLArm.current) {
          seatedPaxLArm.current.rotation.x = pp.leftArmX
          seatedPaxLArm.current.rotation.z = pp.leftArmZ
        }
        if (seatedPaxRArm.current) {
          seatedPaxRArm.current.rotation.x = pp.rightArmX
          seatedPaxRArm.current.rotation.z = pp.rightArmZ
        }
        if (seatedPaxLLeg.current) {
          seatedPaxLLeg.current.rotation.x = pp.leftLegX
          seatedPaxLLeg.current.rotation.z = pp.leftLegZ
        }
        if (seatedPaxRLeg.current) {
          seatedPaxRLeg.current.rotation.x = pp.rightLegX
          seatedPaxRLeg.current.rotation.z = pp.rightLegZ
        }
      }
    }

    if (isBusVeh) {
      const busActiveCount =
        alive && objectiveActive
          ? Math.min(
              occSpec.passengerSeats.length,
              activeBusStops ? clampedBusIdx * 2 + 2 : Math.max(2, step * 2 + 2),
            )
          : 0
      for (let i = 0; i < occSpec.passengerSeats.length; i++) {
        const grp = busPaxRefs.current[i]
        if (!grp) continue
        const show = i < busActiveCount
        grp.visible = show
        if (!show) continue
        const seat = occSpec.passengerSeats[i]
        const bp = computeSeatedPose(seat, c.elapsedTime, 1.3 + i * 2.1, steer.current, Math.abs(g.v), false)
        grp.position.set(seat.x, bp.originY, seat.z)
        grp.rotation.set(bp.torsoPitch, bp.torsoYaw, bp.torsoRoll)
        const la = busPaxLArms.current[i]
        const ra = busPaxRArms.current[i]
        const ll = busPaxLLegs.current[i]
        const rl = busPaxRLegs.current[i]
        if (la) { la.rotation.x = bp.leftArmX; la.rotation.z = bp.leftArmZ }
        if (ra) { ra.rotation.x = bp.rightArmX; ra.rotation.z = bp.rightArmZ }
        if (ll) { ll.rotation.x = bp.leftLegX; ll.rotation.z = bp.leftLegZ }
        if (rl) { rl.rotation.x = bp.rightLegX; rl.rotation.z = bp.rightLegZ }
      }
    }

    // Realistic passenger walking animation: waiting at pickup curb -> walking into correct door -> exiting & walking away!
    if (paxRef.current) {
      const doorSide = occSpec.passengerSeats[0]?.doorSide ?? 1
      const showWaiting = !isDeliveryJob && objectiveActive && (ext ? ext.stage === 'to_pickup' : step === 0) && g.boardingTimer <= 0 && g.exitingTimer <= 0
      const showBoarding = !isDeliveryJob && g.boardingTimer > 0 && alive
      const showExiting = !isDeliveryJob && g.exitingTimer > 0
      paxRef.current.visible = showWaiting || showBoarding || showExiting
      if (showExiting) {
        const prog = Math.min(1, Math.max(0, 1 - g.exitingTimer / Math.max(0.4, g.exitDur)))
        const [ex, ey, ez] = g.exitPos
        const walkOut = prog * 2.9
        const cosE = Math.cos(g.exitYaw)
        const sinE = Math.sin(g.exitYaw)
        const bob = Math.abs(Math.sin(prog * 14)) * 0.045
        paxRef.current.position.set(ex + cosE * doorSide * walkOut, ey + 0.06 + bob, ez - sinE * doorSide * walkOut)
        paxRef.current.rotation.y = g.exitYaw + (doorSide > 0 ? Math.PI / 2 : -Math.PI / 2)
        const swing = Math.sin(prog * 14) * 0.58
        if (paxLeftArm.current) paxLeftArm.current.rotation.x = swing
        if (paxRightArm.current) paxRightArm.current.rotation.x = -swing
        if (paxLeftLeg.current) paxLeftLeg.current.rotation.x = -swing
        if (paxRightLeg.current) paxRightLeg.current.rotation.x = swing
      } else if (showBoarding) {
        const prog = Math.min(1, Math.max(0, 1 - g.boardingTimer / Math.max(0.4, g.boardingDur)))
        const [dx, dy, dz] = computeDoorWorldPoint(g.x, g.y, g.z, g.yaw, vehicleDef.width, doorSide, 0)
        const walkIn = (1 - prog) * 2.5
        const cosY = Math.cos(g.yaw)
        const sinY = Math.sin(g.yaw)
        const bob = Math.abs(Math.sin(prog * 14)) * 0.045
        paxRef.current.position.set(dx + cosY * doorSide * walkIn, dy + 0.06 + bob, dz - sinY * doorSide * walkIn)
        paxRef.current.rotation.y = g.yaw + (doorSide > 0 ? -Math.PI / 2 : Math.PI / 2)
        const swing = Math.sin(prog * 14) * 0.58
        if (paxLeftArm.current) paxLeftArm.current.rotation.x = swing
        if (paxRightArm.current) paxRightArm.current.rotation.x = -swing
        if (paxLeftLeg.current) paxLeftLeg.current.rotation.x = -swing
        if (paxRightLeg.current) paxRightLeg.current.rotation.x = swing
      } else if (showWaiting) {
        const ty = getKarnatakaSurfaceY(tx, tz)
        const shift = Math.sin(c.elapsedTime * 1.4) * 0.25
        paxRef.current.position.set(tx + 2.8 + shift, ty + 0.14, tz)
        paxRef.current.rotation.y = Math.atan2(g.x - tx, g.z - tz)
        const wave = Math.sin(c.elapsedTime * 5.2) * 0.48
        if (paxRightArm.current) paxRightArm.current.rotation.x = -2.15 + wave
        if (paxLeftArm.current) paxLeftArm.current.rotation.x = 0.08
        if (paxLeftLeg.current) paxLeftLeg.current.rotation.x = 0
        if (paxRightLeg.current) paxRightLeg.current.rotation.x = 0
      }
    }

    // === Stabilized Camera Rig (separated from raw physics, frame-rate-independent) ===
    const ob = orbitRef.current
    const cs = camStateRef.current
    const targetBlend = g.cockpit ? 1 : 0
    const targetPaxBlend = isAuto2Veh && g.passengerCam ? 1 : 0
    g.camBlend = dt > 0 ? dampExp(g.camBlend, targetBlend, 7.5, dt) : g.camBlend
    g.paxBlend = dt > 0 ? dampExp(g.paxBlend, targetPaxBlend, 7.5, dt) : g.paxBlend
    const b = g.camBlend
    const pB = g.paxBlend
    const interiorB = Math.max(b, pB)

    // Keep Auto2Cockpit informed whether Driver FPP is active (hides complete body/head group as one unit — never headless!)
    isDriverFppRef.current = isAuto2Veh && g.cockpit && b > 0.35 && !g.passengerCam

    // Read live per-vehicle, per-view FPP camera adjustment profiles (cached, zero allocations, instant live preview!)
    const drvFppProf = getFppCameraProfile(vehicleDef.id, 'driver')
    const paxFppProf = getFppCameraProfile(vehicleDef.id, 'passenger')
    const activeIntProf = isAuto2Veh && g.passengerCam ? paxFppProf : drvFppProf
    const intTargetFov = computeEffectiveFppFov(activeIntProf)

    // Smooth FOV transition: 55° chase -> user-configured live FPP/PAX effective FOV (fov / zoom)
    if (camera instanceof PerspectiveCamera) {
      const targetFov = 55 + (intTargetFov - 55) * interiorB
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = targetFov
        camera.updateProjectionMatrix()
      }
      if (interiorB > 0.45 && camera.near > 0.1) {
        camera.near = 0.06
        camera.updateProjectionMatrix()
      } else if (interiorB <= 0.1 && camera.near < 0.35) {
        camera.near = 0.5
        camera.updateProjectionMatrix()
      }
    }

    // Frame-rate-independent auto-recenter when driving & not dragging
    if (!ob.dragging && dt > 0) {
      ob.idleTime += dt
      if (g.cockpit || (isAuto2Veh && g.passengerCam)) {
        ob.lookYaw = dampExp(ob.lookYaw, 0, 5.2, dt)
        ob.lookPitch = dampExp(ob.lookPitch, 0, 5.2, dt)
      } else if (ob.idleTime > 2.8 && Math.abs(g.v) > 2.2) {
        ob.yaw = dampAngle(ob.yaw, 0, 2.4, dt)
        ob.pitch = dampExp(ob.pitch, 0.24, 2.0, dt)
      }
    }

    const shakeScale = Math.max(0, Math.min(1, cameraShake))
    const speedAbs = Math.abs(g.v)
    const isMoving = speedAbs > 0.35
    const speedFrac = isMoving ? Math.min(1, speedAbs / 14) : 0

    // Decay legacy crashShake indicator cleanly
    if (dt > 0) {
      g.crashShake = g.crashShake > 0.002 ? g.crashShake * Math.exp(-8.5 * dt) : 0
    }

    // Initialize smoothed rig cleanly on spawn / tow recovery / vehicle switch (no swoops!)
    const justInitialized = !cs.initialized
    if (justInitialized) {
      cs.initialized = true
      cs.posX = g.x
      cs.posY = g.y
      cs.posZ = g.z
      cs.yaw = g.yaw
      cs.lastYaw = g.yaw
      cs.slopePitch = g.slopePitch
      cs.accelMs2 = 0
      cs.suspHeave = 0
      cs.suspPitch = 0
      cs.suspRoll = 0
      cs.accelShift = 0
      cs.latShift = 0
      const initCamCheckX = g.x - Math.sin(g.yaw + ob.yaw) * Math.cos(ob.pitch) * camRigRef.current.tppBack
      const initCamCheckZ = g.z - Math.cos(g.yaw + ob.yaw) * Math.cos(ob.pitch) * camRigRef.current.tppBack
      cs.terrainY = getKarnatakaSurfaceY(initCamCheckX, initCamCheckZ)
      cs.crashOffX = 0
      cs.crashOffY = 0
      cs.crashOffZ = 0
      cs.crashVelX = 0
      cs.crashVelY = 0
      cs.crashVelZ = 0
    }

    // Smoothly interpolate vehicle transform so raw physics jitter, wheel math, and impact snaps never hit the camera
    const posFollowLambda = interiorB > 0.8 ? 22 : 16
    const yawFollowLambda = interiorB > 0.8 ? 20 : ob.cinematic ? 5.5 : 10.5
    cs.posX = dt > 0 ? dampExp(cs.posX, g.x, posFollowLambda, dt) : cs.posX
    cs.posY = dt > 0 ? dampExp(cs.posY, g.y, 10.5, dt) : cs.posY
    cs.posZ = dt > 0 ? dampExp(cs.posZ, g.z, posFollowLambda, dt) : cs.posZ
    cs.yaw = dt > 0 ? dampAngle(cs.yaw, g.yaw, yawFollowLambda, dt) : cs.yaw
    cs.slopePitch = dt > 0 ? dampExp(cs.slopePitch, g.slopePitch, 5.5, dt) : cs.slopePitch

    // Critically damped spring for crash camera impulse (k=130, c=22.8 => zeta=1.0, zero ringing/continuous shake!)
    if (dt > 0) {
      const subDt = dt * 0.5
      const springK = 130
      const springC = 22.8
      for (let stepIdx = 0; stepIdx < 2; stepIdx++) {
        cs.crashVelX += (-springK * cs.crashOffX - springC * cs.crashVelX) * subDt
        cs.crashVelY += (-springK * cs.crashOffY - springC * cs.crashVelY) * subDt
        cs.crashVelZ += (-springK * cs.crashOffZ - springC * cs.crashVelZ) * subDt
        cs.crashOffX += cs.crashVelX * subDt
        cs.crashOffY += cs.crashVelY * subDt
        cs.crashOffZ += cs.crashVelZ * subDt
      }
      // Clamp max offset so camera never clips into auto-rickshaw roof/dash or ground
      const maxCrashOff = 0.24 * shakeScale
      const offMag = Math.hypot(cs.crashOffX, cs.crashOffY, cs.crashOffZ)
      if (offMag > maxCrashOff && offMag > 1e-5) {
        const sc = maxCrashOff / offMag
        cs.crashOffX *= sc
        cs.crashOffY *= sc
        cs.crashOffZ *= sc
      } else if (offMag < 0.0008 && Math.hypot(cs.crashVelX, cs.crashVelY, cs.crashVelZ) < 0.004) {
        cs.crashOffX = 0
        cs.crashOffY = 0
        cs.crashOffZ = 0
        cs.crashVelX = 0
        cs.crashVelY = 0
        cs.crashVelZ = 0
      }
    }

    // Low-pass filtered suspension feel & gentle weight transfer (zero vibration when stationary!)
    const targetSuspHeave = isMoving ? susp.heave * 0.32 * shakeScale : 0
    const targetSuspPitch = isMoving ? susp.chassisPitch * 0.28 * shakeScale : 0
    const targetSuspRoll = isMoving ? susp.chassisRoll * 0.34 * shakeScale : 0
    const targetAccelShift = isMoving ? Math.max(-0.18, Math.min(0.16, -cs.accelMs2 * 0.016)) * (0.45 + 0.55 * shakeScale) : 0
    const targetLatShift = isMoving ? Math.max(-0.14, Math.min(0.14, steer.current * speedFrac * 0.09)) * (1 - interiorB) : 0
    cs.suspHeave = dt > 0 ? dampExp(cs.suspHeave, targetSuspHeave, 5.2, dt) : cs.suspHeave
    cs.suspPitch = dt > 0 ? dampExp(cs.suspPitch, targetSuspPitch, 5.6, dt) : cs.suspPitch
    cs.suspRoll = dt > 0 ? dampExp(cs.suspRoll, targetSuspRoll, 5.0, dt) : cs.suspRoll
    cs.accelShift = dt > 0 ? dampExp(cs.accelShift, targetAccelShift, 4.2, dt) : cs.accelShift
    cs.latShift = dt > 0 ? dampExp(cs.latShift, targetLatShift, 4.8, dt) : cs.latShift
    if (dt > 0) cs.accelMs2 = dampExp(cs.accelMs2, 0, 5.0, dt)

    // Subtle uneven-road cushion only while driving on rough patches (no aliasing sine waves!)
    const roadCushion =
      isMoving ? Math.max(-0.025, Math.min(0.025, (susp.speedBreakerImpulse * 0.012 - susp.potholeImpulse * 0.01) * speedFrac * shakeScale)) : 0

    const smFx = Math.sin(cs.yaw)
    const smFz = Math.cos(cs.yaw)
    const smRx = smFz
    const smRz = -smFx
    const activeCam = camRigRef.current

    const totalYaw = ob.cinematic ? cs.yaw + c.elapsedTime * 0.34 : cs.yaw + ob.yaw
    const baseDist = ob.cinematic ? activeCam.tppBack * 1.18 + Math.sin(c.elapsedTime * 0.45) * 1.0 : activeCam.tppBack + ob.zoomOffset
    const orbitDist = Math.max(activeCam.tppBack * 0.65, baseDist)
    const pitchAngle = ob.cinematic ? 0.16 + Math.sin(c.elapsedTime * 0.38) * 0.05 : ob.pitch
    const horizDist = Math.cos(pitchAngle) * orbitDist - cs.accelShift * (1 - interiorB)
    const vertHeight = activeCam.tppHigh * 0.62 + Math.sin(pitchAngle) * orbitDist

    const rawTppX = cs.posX - Math.sin(totalYaw) * horizDist + smRx * cs.latShift
    const rawTppZ = cs.posZ - Math.cos(totalYaw) * horizDist + smRz * cs.latShift
    const sampleCamTerrain = getKarnatakaSurfaceY(rawTppX, rawTppZ)
    cs.terrainY = dt > 0 ? dampExp(cs.terrainY, sampleCamTerrain, 6.0, dt) : sampleCamTerrain
    const tppCrashScale = 1.0
    const tppX = rawTppX + cs.crashOffX * tppCrashScale
    const tppY =
      Math.max(cs.terrainY + 0.9, cs.posY + vertHeight - Math.sin(cs.slopePitch) * 1.45 + cs.suspHeave * 0.55 + roadCushion) +
      cs.crashOffY * tppCrashScale
    const tppZ = rawTppZ + cs.crashOffZ * tppCrashScale

    // Ultra-stable vehicle-local FPP & PAX eye positions locked RIGIDLY to the live vehicle transform!
    // Uses actual vehicle position (g.x, g.y, g.z) and base road slope/heading (NO double exponential lag,
    // NO speed-based backward accelShift, NO wheel/suspension/hand/animation attachment, ZERO high-speed drift!)
    const fppCrashScale = 0.18
    const maxFppCrash = 0.045
    const fCrashX = Math.max(-maxFppCrash, Math.min(maxFppCrash, cs.crashOffX * fppCrashScale))
    const fCrashY = Math.max(-maxFppCrash, Math.min(maxFppCrash, cs.crashOffY * fppCrashScale))
    const fCrashZ = Math.max(-maxFppCrash, Math.min(maxFppCrash, cs.crashOffZ * fppCrashScale))

    _vehBasePos.set(g.x, g.y, g.z)
    _vehBaseEuler.set(-susp.slopePitch, g.yaw, susp.slopeRoll, 'YXZ')

    const drvEyeX = drvFppProf.side
    const drvEyeY = activeCam.fppHeight + drvFppProf.height
    const drvEyeZ = activeCam.fppOffsetZ + drvFppProf.forward
    _fppEyeWorld.set(drvEyeX, drvEyeY, drvEyeZ).applyEuler(_vehBaseEuler).add(_vehBasePos)
    _fppEyeWorld.x += fCrashX
    _fppEyeWorld.y += fCrashY
    _fppEyeWorld.z += fCrashZ
    g.smoothEyeY = _fppEyeWorld.y

    const paxEyeX = 0.14 + paxFppProf.side
    const paxEyeY = 1.54 + paxFppProf.height
    const paxEyeZ = -0.56 + paxFppProf.forward
    _paxEyeWorld.set(paxEyeX, paxEyeY, paxEyeZ).applyEuler(_vehBaseEuler).add(_vehBasePos)
    _paxEyeWorld.x += fCrashX
    _paxEyeWorld.y += fCrashY
    _paxEyeWorld.z += fCrashZ

    // Vehicle-local look targets for Driver FPP & Passenger FPP (live heading + exact user pitch/look yaw)
    const deg2rad = Math.PI / 180
    const intLookDist = 16.0
    const lookSinYaw = Math.sin(ob.lookYaw)
    const lookCosYaw = Math.cos(ob.lookYaw)
    const lookSinPitch = Math.sin(ob.lookPitch) * 7.0

    _fppLookWorld
      .set(
        drvEyeX + lookSinYaw * intLookDist,
        drvEyeY + Math.tan(drvFppProf.pitchDeg * deg2rad) * intLookDist + lookSinPitch,
        drvEyeZ + lookCosYaw * intLookDist,
      )
      .applyEuler(_vehBaseEuler)
      .add(_vehBasePos)

    _paxLookWorld
      .set(
        paxEyeX + lookSinYaw * intLookDist,
        paxEyeY + Math.tan(paxFppProf.pitchDeg * deg2rad) * intLookDist + lookSinPitch,
        paxEyeZ + lookCosYaw * intLookDist,
      )
      .applyEuler(_vehBaseEuler)
      .add(_vehBasePos)

    // Smoothed chase target for TPP mode
    const tppLookAhead = 1.8
    const tppLookX = cs.posX + Math.sin(cs.yaw) * tppLookAhead
    const tppLookY = cs.posY + 1.35 + cs.suspPitch * 0.28
    const tppLookZ = cs.posZ + Math.cos(cs.yaw) * tppLookAhead

    if (justInitialized || camera.position.lengthSq() < 1e-4) {
      cs.camPosX = tppX
      cs.camPosY = tppY
      cs.camPosZ = tppZ
      cs.lookX = tppLookX
      cs.lookY = tppLookY
      cs.lookZ = tppLookZ
    } else if (dt > 0) {
      const camLambda = ob.cinematic ? 4.8 : 9.5
      const lookLambda = 11.5
      // Only damp the TPP chase camera; NEVER apply velocity lag to FPP/PAX interior coordinates!
      cs.camPosX = dampExp(cs.camPosX, tppX, camLambda, dt)
      cs.camPosY = dampExp(cs.camPosY, tppY, camLambda, dt)
      cs.camPosZ = dampExp(cs.camPosZ, tppZ, camLambda, dt)
      cs.lookX = dampExp(cs.lookX, tppLookX, lookLambda, dt)
      cs.lookY = dampExp(cs.lookY, tppLookY, lookLambda, dt)
      cs.lookZ = dampExp(cs.lookZ, tppLookZ, lookLambda, dt)
    }

    // Blend smoothly between lagged TPP chase and EXACT zero-lag vehicle-locked FPP/PAX!
    const wTpp = Math.max(0, 1 - interiorB)
    const wSum = wTpp + b + pB || 1
    if (interiorB >= 0.995) {
      const intSum = b + pB || 1
      _camTarget.set(
        (_fppEyeWorld.x * b + _paxEyeWorld.x * pB) / intSum,
        (_fppEyeWorld.y * b + _paxEyeWorld.y * pB) / intSum,
        (_fppEyeWorld.z * b + _paxEyeWorld.z * pB) / intSum,
      )
      _lookTarget.set(
        (_fppLookWorld.x * b + _paxLookWorld.x * pB) / intSum,
        (_fppLookWorld.y * b + _paxLookWorld.y * pB) / intSum,
        (_fppLookWorld.z * b + _paxLookWorld.z * pB) / intSum,
      )
    } else {
      _camTarget.set(
        (cs.camPosX * wTpp + _fppEyeWorld.x * b + _paxEyeWorld.x * pB) / wSum,
        (cs.camPosY * wTpp + _fppEyeWorld.y * b + _paxEyeWorld.y * pB) / wSum,
        (cs.camPosZ * wTpp + _fppEyeWorld.z * b + _paxEyeWorld.z * pB) / wSum,
      )
      _lookTarget.set(
        (cs.lookX * wTpp + _fppLookWorld.x * b + _paxLookWorld.x * pB) / wSum,
        (cs.lookY * wTpp + _fppLookWorld.y * b + _paxLookWorld.y * pB) / wSum,
        (cs.lookZ * wTpp + _fppLookWorld.z * b + _paxLookWorld.z * pB) / wSum,
      )
    }

    camera.position.copy(_camTarget)
    camera.up.copy(_camUp)
    g.smoothLookY = _lookTarget.y
    camera.lookAt(_lookTarget)

    // Subtle bounded body roll during turns (consistent horizon, zero drift, disabled when stationary or cinematic!)
    if (!ob.cinematic && isMoving && Math.abs(cs.suspRoll) > 0.0002) {
      const maxRoll = interiorB > 0.5 ? 0.008 : 0.024
      const subtleRoll = Math.max(-maxRoll, Math.min(maxRoll, cs.suspRoll * (interiorB > 0.5 ? 0.25 : 0.55)))
      camera.getWorldDirection(_camFwdAxis)
      _camRollQuat.setFromAxisAngle(_camFwdAxis, subtleRoll)
      camera.quaternion.premultiply(_camRollQuat)
    }

    // Lock 3D FPP cockpit directly to the updated camera in the exact same frame (eliminates 1-frame cockpit shake!)
    const cockpitRoot = cockpitRootRef.current
    if (cockpitRoot && cockpitRoot.visible) {
      cockpitRoot.position.copy(camera.position)
      cockpitRoot.quaternion.copy(camera.quaternion)
      cockpitRoot.rotateX(-ob.lookPitch * b * 0.96)
      cockpitRoot.rotateY(-ob.lookYaw * b * 0.96)
      const subtleDrop = Math.max(-0.01, Math.min(0.01, -cs.suspHeave * 0.25 * shakeScale - cs.suspPitch * 0.08 * shakeScale))
      cockpitRoot.translateY(subtleDrop)
    }

    // Increment & periodically persist live odometer (km)
    if (!paused && dt > 0 && speedAbs > 0.05) {
      g.odometerKm += (speedAbs * dt) / 1000
      g.odoSaveTimer += dt
      if (g.odoSaveTimer >= 5) {
        g.odoSaveTimer = 0
        try {
          localStorage.setItem('blr-auto2-odo-km', g.odometerKm.toFixed(2))
        } catch {
          // ignore storage quota errors
        }
      }
    }

    // Update live 3D FPP cockpit telemetry ref (zero React re-renders per frame!)
    const ct = cockpitTelRef.current
    ct.steer = steer.current
    ct.speedKmh = speedAbs * 3.6
    ct.gear = g.gear
    ct.fuel = g.fuel
    ct.damage = g.damage
    ct.lights = lightsRef.current
    ct.blink = blinkRef.current
    ct.accelPitch = cs.suspPitch
    ct.bumpY = cs.suspHeave
    ct.roll = cs.suspRoll
    ct.yaw = cs.yaw
    ct.pos[0] = cs.posX
    ct.pos[1] = cs.posY
    ct.pos[2] = cs.posZ
    ct.district = osmWorld.isReady() ? osmWorld.currentRoadName || getNearestDistrict(g.x, g.z).name : getNearestDistrict(g.x, g.z).name
    ct.dist = liveNavSnapshot?.active ? Math.round(liveNavSnapshot.remainingDistanceM) : free ? 0 : Math.round(dist)
    ct.path = path
    ct.target = [tx, tz]
    ct.throttle = gasPressed ? 1 : 0
    ct.brake = brakePressed || revPressed ? 1 : 0
    ct.handbrake = handbrakePressed ? 1 : 0
    ct.lookYaw = ob.lookYaw * interiorB
    ct.lookPitch = ob.lookPitch * interiorB
    ct.odometerKm = g.odometerKm
    ct.nextTurn = liveNavSnapshot?.active ? liveNavSnapshot.instruction : undefined
    ct.maneuver = liveNavSnapshot?.active ? liveNavSnapshot.maneuver : undefined
    ct.isReversing = g.v < -0.15 || (revPressed && g.v <= 0.12)

    // Realistic vehicle lighting: headlights, tail vs brake, reverse, left/right amber indicators & hazard mode
    const blinkOn = c.elapsedTime % 0.8 < 0.4
    const isHazard = blink === 'Hazard'
    const leftIndOn = (blink === 'KeyQ' || isHazard) && blinkOn
    const rightIndOn = (blink === 'KeyE' || isHazard) && blinkOn
    const reversing = g.v < -0.15 || (revPressed && g.v <= 0.12)
    const brakeLit = brakePressed || handbrakePressed || (revPressed && g.v > 0.12)

    // Tyre skid mark emitter during heavy braking, handbrake drift, or collision spinout
    const skidActive =
      !paused &&
      !splashRef.current.active &&
      ((handbrakePressed && Math.abs(g.v) > 3.2) ||
        (brakePressed && Math.abs(g.v) > 9.5) ||
        Math.abs(g.yawRate) > 1.75)
    skidRef.current.active = skidActive
    skidRef.current.x = g.x
    skidRef.current.y = getKarnatakaSurfaceY(g.x, g.z)
    skidRef.current.z = g.z
    skidRef.current.yaw = g.yaw

    if (blink && !paused) soundEngine.playIndicatorTick(blinkOn)
    const hlBroken = damageZonesRef.current.headlightsBroken
    const tlBroken = damageZonesRef.current.taillightsBroken
    const hlFlicker = hlBroken ? (Math.sin(c.elapsedTime * 29) > 0.35 ? 0.45 : 0.0) : lights ? 3.0 : 0.16
    headlightMat.emissiveIntensity = hlFlicker
    brakeMat.emissiveIntensity = tlBroken ? (Math.sin(c.elapsedTime * 23) > 0.5 ? 0.4 : 0.0) : brakeLit ? 3.6 : lights ? 1.15 : 0.08
    reverseMat.emissiveIntensity = reversing ? 3.1 : 0.05
    leftIndMat.emissiveIntensity = leftIndOn ? 3.4 : 0.05
    leftIndMat.color.set(leftIndOn ? '#ffb020' : '#5e3406')
    rightIndMat.emissiveIntensity = rightIndOn ? 3.4 : 0.05
    rightIndMat.color.set(rightIndOn ? '#ffb020' : '#5e3406')

    if ((g.tick += dt || 0.016) > 0.16) {
      g.tick = 0
      const rel = Math.atan2(Math.sin(angle - g.yaw), Math.cos(angle - g.yaw))
      onHud({
        speed: Math.round(Math.abs(g.v) * 3.6),
        gear: g.gear,
        fuel: Math.round(g.fuel),
        fuelRangeKm: getRemainingFuelRangeKm(g.fuel, vehicleDef.category, fuelEffMultRef.current),
        fuelEfficiencyMult: fuelEffMultRef.current,
        damage: Math.round(g.damage),
        vehicleName: vehicleDef.name,
        vehicleCategory: vehicleDef.category,
        district: osmWorld.isReady()
          ? (() => {
              const s = osmWorld.sampleSurface(g.x, g.z)
              osmWorld.currentRoadName = s.roadName
              return s.roadName
            })()
          : getNearestDistrict(g.x, g.z).name,
        elevation: Math.max(0, Math.round(g.y)),
        text: hudText,
        me: [g.x, g.z],
        heading: g.yaw,
        target: [tx, tz],
        path,
        fpp: g.cockpit,
        pax: g.passengerCam,
        cinematic: ob.cinematic,
        lights,
        blink,
        routeCode: routeCodeOut,
        busNextEtaSec: busEtaOut,
        deliveryTimerSec: deliveryTimerOut,
        stageLabel: stageLabelOut,
        inWater: splashRef.current.active,
        waterDepth: splashRef.current.active ? Math.round(sampleWater(g.x, g.z).depth * 10) / 10 : 0,
        waterBody: splashRef.current.active ? sampleWater(g.x, g.z).bodyName : '',
        engineFlooded: floodedRef.current,
        engineDamage: Math.round(damageZonesRef.current.engine),
        brokenDown: damageZonesRef.current.brokenDown,
        lastImpactZone: damageZonesRef.current.lastImpactZone,
        ...(() => {
          const wNow = splashRef.current.active ? sampleWater(g.x, g.z) : null
          const osmSurf = osmWorld.isReady() ? osmWorld.sampleSurface(g.x, g.z) : null
          const blockedNow = osmWorld.isReady()
            ? osmWorld.isBlocked(g.x, g.z, Math.max(1.1, Math.min(2.2, vehicleDef.width * 0.6)))
            : false
          const rec = evaluateRecoveryNeed({
            x: g.x,
            z: g.z,
            speedMs: g.v,
            inWater: splashRef.current.active,
            waterDepth: wNow?.depth ?? 0,
            engineFlooded: floodedRef.current,
            rollRad: suspRef.current.chassisRoll,
            pitchRad: suspRef.current.chassisPitch,
            blockedByObstacle: blockedNow,
            stuckDurationSec: stuckTimerRef.current,
            distFromRoad: osmSurf?.distFromCenter ?? 0,
          })
          return {
            needsRecovery: rec.needsRecovery,
            recoveryReason: rec.reason,
            recoveryTag: rec.shortTag,
            recoveryLabel: rec.label,
            recoverySeverity: rec.severity,
          }
        })(),
        dist: liveNavSnapshot?.active ? Math.round(liveNavSnapshot.remainingDistanceM) : Math.round(dist),
        turn:
          Math.abs(rel) < 0.5
            ? 'ahead'
            : Math.abs(rel) > 2.4
              ? 'behind you'
              : rel > 0
                ? 'to the left'
                : 'to the right',
        time: Math.round(g.time),
        signal: (() => {
          const ew = Math.abs(fx) > Math.abs(fz)
          const sigJ = getJunctionAt(g.x, g.z)
          if (!sigJ) return green(clock.t, ew) ? 'Green' : 'Red'
          const st = getSignalState(clock.t, sigJ.x, sigJ.z, ew)
          const lbl = st.phase === 'green' ? 'Green' : st.phase === 'yellow' ? 'Yellow' : 'Red'
          return `${lbl} ${st.remainingSec}s`
        })(),
        message: g.message,
      })
      onNavStateRef.current?.(liveNavSnapshot)
    }
  })

  const [tx, tz] =
    externalJob?.kind === 'Bus' && externalJob.busStops && externalJob.busStops.length > 0
      ? externalJob.busStops[Math.min(busStopIdx, externalJob.busStops.length - 1)].at
      : externalJob
        ? externalJob.stage === 'to_pickup'
          ? externalJob.pickup
          : externalJob.dropoff
        : !free
          ? legs[Math.min(step, legs.length - 1)].at
          : manualDest
            ? manualDest.pos
            : legs[0].at

  return (
    <>
      <group ref={car}>
        {/* External User-Imported GLB Vehicle Visual (falls back seamlessly to built-in vehicle on error/none) */}
        {useExtGlb && extModel.rig ? (
          <primitive object={extModel.rig.root} />
        ) : (
          activeRig.bodyParts.map((part, idx) => (
            <mesh
              key={idx}
              geometry={part.geo}
              material={idx === 0 ? bodyMat : part.mat}
              castShadow
              receiveShadow
            />
          ))
        )}
        {/* Exact body-aligned vehicle lighting: dark flush bezel housing + glowing lens */}
        {!(useExtGlb && extModel.config?.hideBuiltInLights) && (() => {
          const renderLamp = (key: string, m: LightMount, mat: MeshStandardMaterial, isFront: boolean) => (
            <group
              key={key}
              position={[m.x, m.y, m.z]}
              rotation={[m.pitch ?? 0, m.yaw ?? 0, 0]}
            >
              {/* Recessed dark bezel housing embedded cleanly into fascia (prevents floating/gaps) */}
              <mesh material={lampBezelMat} position={[0, 0, isFront ? -m.d * 0.25 : m.d * 0.25]}>
                <boxGeometry args={[m.w * 1.12, m.h * 1.14, m.d]} />
              </mesh>
              {/* Flush glowing lens */}
              <mesh material={mat} position={[0, 0, isFront ? m.d * 0.14 : -m.d * 0.14]}>
                <boxGeometry args={[m.w, m.h, m.d * 0.52]} />
              </mesh>
            </group>
          )
          return (
            <>
              {lightLayout.headlights.map((m, i) => renderLamp('hl' + i, m, headlightMat, true))}
              {renderLamp('ind-fl', lightLayout.frontIndicators.left, leftIndMat, true)}
              {renderLamp('ind-fr', lightLayout.frontIndicators.right, rightIndMat, true)}
              {lightLayout.tailBrake.map((m, i) => renderLamp('tb' + i, m, brakeMat, false))}
              {lightLayout.reverseLights.map((m, i) => renderLamp('rev' + i, m, reverseMat, false))}
              {renderLamp('ind-rl', lightLayout.rearIndicators.left, leftIndMat, false)}
              {renderLamp('ind-rr', lightLayout.rearIndicators.right, rightIndMat, false)}
            </>
          )
        })()}
        {/* Forward-pointing volumetric headlight beams anchored strictly to exact headlamp positions */}
        {lights && (
          <>
            <pointLight
              position={[0, Math.max(0.85, lightLayout.beamHeightY + 0.35), lightLayout.beamOriginZ + 3.2]}
              intensity={65}
              distance={32}
              color="#fff0c4"
            />
            {(lightLayout.beamSpreadX > 0.05 ? [-lightLayout.beamSpreadX, lightLayout.beamSpreadX] : [0]).map((bx) => (
              <mesh
                key={'beam' + bx}
                position={[bx, 0.055, lightLayout.beamOriginZ + 6.2]}
                rotation={[-Math.PI / 2, 0, 0]}
                renderOrder={2}
              >
                <planeGeometry args={[lightLayout.beamSpreadX > 0.05 ? 2.5 : 3.2, 12.4]} />
                <meshBasicMaterial
                  map={beamTex}
                  color="#fff3c4"
                  transparent
                  opacity={0.28}
                  blending={AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </>
        )}
        {/* Flush rotating detailed alloy rims + tread bands for baked-wheel GLBs (auto, modern sedan, buses) */}
        {!useExtGlb && bakedMounts && bakedWheelAssemblies && bakedMounts.map((bm, i) => (
          <group
            key={'bw' + vehicleDef.id + i}
            position={[bm.ox, bm.oy, bm.oz]}
          >
            <group
              ref={(el) => {
                bakedSteerRefs.current[i] = el
              }}
            >
              <group
                ref={(el) => {
                  bakedSpinRefs.current[i] = el
                }}
              >
                <primitive object={bakedWheelAssemblies[i]} />
              </group>
            </group>
          </group>
        ))}
        {/* Real auto2.glb handlebar IK hands, compact screens & complete driver for AUTO 2 */}
        {vehicleDef.id === 'auto2' && (
          <Auto2Cockpit
            telemetryRef={cockpitTelRef}
            isDriverFppRef={isDriverFppRef}
            handlebarRig={extModel.rig?.handlebarRig ?? null}
            extRoot={extModel.rig?.root ?? null}
          />
        )}
        {/* Dark interior floor/seat bench visible behind transparent windows (skipped for AUTO 2 which has its own sculpted interior) */}
        {occSpec.windowSpec.enabled && vehicleDef.id !== 'auto2' && (
          <mesh
            position={[
              0,
              occSpec.windowSpec.interiorFloorY + 0.18,
              (occSpec.windowSpec.sideMinZ + occSpec.windowSpec.sideMaxZ) * 0.5,
            ]}
            material={occInteriorMat}
          >
            <boxGeometry
              args={[
                Math.max(0.7, vehicleDef.width * 0.72),
                0.32,
                Math.max(0.7, (occSpec.windowSpec.sideMaxZ - occSpec.windowSpec.sideMinZ) * 0.92),
              ]}
            />
          </mesh>
        )}
        {/* Live rotating steering wheel mounted in India RHD driver bay */}
        {occSpec.showSteeringControl && (
          <mesh
            ref={steerWheelRef}
            position={[occSpec.steering.x, occSpec.steering.y, occSpec.steering.z]}
            rotation={[occSpec.steering.tiltX, 0, 0]}
            material={occWheelMat}
          >
            <torusGeometry args={[occSpec.steering.radius, Math.max(0.02, occSpec.steering.radius * 0.14), 6, 16]} />
          </mesh>
        )}
        {/* Visible Player Driver seated in exact RHD driver seat */}
        <group ref={driverRef} scale={occSpec.driverSeat.scale} visible={vehicleState.damage < 100}>
          <mesh geometry={driverArch.bodyGeo} material={humanMat} castShadow />
          <mesh ref={driverLArm} geometry={driverArch.leftArmGeo} material={humanMat} position={[-0.22, 1.24, 0]} />
          <mesh ref={driverRArm} geometry={driverArch.rightArmGeo} material={humanMat} position={[0.22, 1.24, 0]} />
          <mesh ref={driverLLeg} geometry={driverArch.leftLegGeo} material={humanMat} position={[-0.1, 0.72, 0]} />
          <mesh ref={driverRLeg} geometry={driverArch.rightLegGeo} material={humanMat} position={[0.1, 0.72, 0]} />
        </group>
        {/* Visible Seated Job Passenger (auto, bike pillion, car, taxi, van) */}
        {vehicleDef.category !== 'bus' && occSpec.passengerSeats[0] && (
          <group ref={seatedPaxRef} scale={occSpec.passengerSeats[0].scale} visible={false}>
            <mesh geometry={passenger.bodyGeo} material={humanMat} castShadow />
            <mesh ref={seatedPaxLArm} geometry={passenger.leftArmGeo} material={humanMat} position={[-0.22, 1.24, 0]} />
            <mesh ref={seatedPaxRArm} geometry={passenger.rightArmGeo} material={humanMat} position={[0.22, 1.24, 0]} />
            <mesh ref={seatedPaxLLeg} geometry={passenger.leftLegGeo} material={humanMat} position={[-0.1, 0.72, 0]} />
            <mesh ref={seatedPaxRLeg} geometry={passenger.rightLegGeo} material={humanMat} position={[0.1, 0.72, 0]} />
          </group>
        )}
        {/* Multiple Seated Bus Passengers in real window seats */}
        {vehicleDef.category === 'bus' &&
          occSpec.passengerSeats.map((seat, i) => {
            const arch = busPaxArchs[i] ?? passenger
            return (
              <group
                key={'bpax-' + seat.id}
                ref={(el) => {
                  busPaxRefs.current[i] = el
                }}
                scale={seat.scale}
                visible={false}
              >
                <mesh geometry={arch.bodyGeo} material={humanMat} />
                <mesh
                  ref={(el) => {
                    busPaxLArms.current[i] = el
                  }}
                  geometry={arch.leftArmGeo}
                  material={humanMat}
                  position={[-0.22, 1.24, 0]}
                />
                <mesh
                  ref={(el) => {
                    busPaxRArms.current[i] = el
                  }}
                  geometry={arch.rightArmGeo}
                  material={humanMat}
                  position={[0.22, 1.24, 0]}
                />
                <mesh
                  ref={(el) => {
                    busPaxLLegs.current[i] = el
                  }}
                  geometry={arch.leftLegGeo}
                  material={humanMat}
                  position={[-0.1, 0.72, 0]}
                />
                <mesh
                  ref={(el) => {
                    busPaxRLegs.current[i] = el
                  }}
                  geometry={arch.rightLegGeo}
                  material={humanMat}
                  position={[0.1, 0.72, 0]}
                />
              </group>
            )
          })}
        {/* Procedural Visual Damage: crumpled bumpers, side scrapes, cracked windshield & hood smoke */}
        <VehicleDamageOverlay vehicleDef={vehicleDef} damageRef={damageZonesRef} />
        {/* Player Vehicle Livery: stripes, two-tone decals & taxi/delivery/bus roof sign */}
        <VehicleLiveryOverlay vehicleDef={vehicleDef} livery={vehicleLivery} />
      </group>

      {/* Independently Grounded World-Space Wheels (never float or sink when chassis pitches/rolls/heaves!) */}
      {activeRig.wheels.map((ws, i) => {
        const detailed = glbCarWheelAssemblies?.[i]
        return (
          <group
            key={vehicleDef.id + '-w-' + i}
            ref={(el) => {
              wheelGroupsRef.current[i] = el
            }}
            position={[ws.offset[0], ws.offset[1], ws.offset[2]]}
          >
            <group
              ref={(el) => {
                wheelSteerRefs.current[i] = el
              }}
            >
              {/* Non-spinning brake rotor + caliper mounted directly on steering knuckle */}
              {detailed && <primitive object={detailed.brake} />}
              {/* Spinning wheel assembly (strictly around local X axle) */}
              <group
                ref={(el) => {
                  wheelRefs.current[i] = el
                }}
              >
                {detailed ? (
                  <primitive object={detailed.spin} />
                ) : (
                  <mesh geometry={ws.geo} material={ws.mat} castShadow />
                )}
              </group>
            </group>
          </group>
        )
      })}

      {/* Road-pinned ambient occlusion contact shadow */}
      {ambientOcclusion && (
        <mesh
          ref={contactShadowRef}
          geometry={shadowGeo}
          material={shadowMat}
          position={[0, 0.012, 10]}
          scale={[vehicleDef.width * 1.25, 1, vehicleDef.length * 1.15]}
          renderOrder={1}
        />
      )}

      {/* Road-surface route ribbon, floating arrow, and duplicate cylinder beacon removed for clean driving view */}

      {/* Realistic Animated Passenger (waving on pickup / walking out on drop-off) */}
      <group ref={paxRef} scale={passenger.scale} visible={hasObjective && (externalJob ? externalJob.stage === 'to_pickup' : step === 0)}>
        <mesh geometry={passenger.bodyGeo} material={humanMat} castShadow />
        <mesh ref={paxLeftArm} geometry={passenger.leftArmGeo} material={humanMat} position={[-0.22, 1.24, 0]} />
        <mesh ref={paxRightArm} geometry={passenger.rightArmGeo} material={humanMat} position={[0.22, 1.24, 0]} />
        <mesh ref={paxLeftLeg} geometry={passenger.leftLegGeo} material={humanMat} position={[-0.1, 0.72, 0]} />
        <mesh ref={paxRightLeg} geometry={passenger.rightLegGeo} material={humanMat} position={[0.1, 0.72, 0]} />
      </group>

      {/* Dynamic Water Splash & Expanding Ripple Rings */}
      <WaterSplashFX stateRef={splashRef} />
      {/* Persistent Asphalt Tyre Skid Marks */}
      <TyreSkidMarks emitterRef={skidRef} />
      {/* Pooled Crash Sparks & Tumbling Debris FX */}
      <CrashSparksAndDebris />

      {/* Full Interactive 3D First-Person Driver-Seat Cockpit + Quality-Scaled Reflected Mirrors */}
      <FppCockpit
        active={fppActive && vehicleDef.id !== 'auto2'}
        category={vehicleDef.category}
        weather={weather}
        reflectionQuality={reflectionQuality}
        cameraShake={cameraShake}
        telemetryRef={cockpitTelRef}
        rootGroupRef={cockpitRootRef}
      />
    </>
  )
}
