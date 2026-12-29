// ─── Real-Scale Bengaluru AI Traffic (with Seated Drivers/Passengers & Bus Routes) & Animated Full-Body Crowd ───
// Runs exclusively on the connected real OSM road graph (`OsmRoadGraph`).
// Reuses existing realistic Indian vehicle rigs (auto, hatchback, taxi, sedan, city bus,
// mini bus, scooter, motorcycle, van, truck) and `vehicleOccupants.ts` seated poses.

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, Mesh } from 'three'
import { useVehicleKit } from '../../kit'
import { createMotorcycleRig, createScooterRig, createTruckRig, type VehicleRig } from '../../vehicleModels'
import { getHumanArchetypes, getHumanMaterial } from '../../humanModels'
import { BUS_ROUTES } from '../../jobsSystem'
import {
  computeSeatedPose,
  getVehicleOccupantSpec,
  selectOccupantArchetypeIndex,
  type SeatSlot,
  type VehicleOccupantSpec,
} from '../modules/vehicleOccupants'
import {
  getSignalAspectForHeading,
  pickNextOsmEdge,
  sampleOsmEdgeLanePose,
  type OsmRoadGraph,
} from '../modules/bengaluruRoadGraph'
import { osmWorld } from '../modules/osmWorldState'

type PedBehavior = 'walking' | 'running' | 'standing' | 'talking' | 'dodge'

interface AiCar {
  id: number
  rigIndex: number
  isBus: boolean
  busRouteIdx: number
  busStopIdx: number
  edgeId: number
  t: number
  speed: number
  targetSpeed: number
  laneExtra: number
  x: number
  y: number
  z: number
  heading: number
  wheelRot: number
  radius: number
  spec: VehicleOccupantSpec
  driverArch: number
  paxArches: number[]
  paxCount: number
  seed: number
  stuckSec: number
  overtakeOffset: number
}

/** Realistic busy commercial & junction corridors across the real Bengaluru map. */
const HIGH_TRAFFIC_ZONES: ReadonlyArray<{ name: string; x: number; z: number; radius: number; weight: number }> = [
  { name: 'MG Road / Brigade Junction', x: 180, z: 30, radius: 560, weight: 1.65 },
  { name: 'St. Marks / Residency Circle', x: -420, z: -260, radius: 480, weight: 1.5 },
  { name: 'Commercial St / Shivajinagar', x: 160, z: -760, radius: 500, weight: 1.55 },
  { name: 'Trinity / Ulsoor Circle', x: 1180, z: -720, radius: 500, weight: 1.45 },
  { name: 'Richmond / Shanthinagar', x: -240, z: 1080, radius: 480, weight: 1.42 },
  { name: 'Cubbon / Vidhana Soudha', x: -1120, z: -480, radius: 500, weight: 1.38 },
]

function getZoneTrafficFactor(x: number, z: number): number {
  let factor = 1.0
  for (const zn of HIGH_TRAFFIC_ZONES) {
    const d = Math.hypot(x - zn.x, z - zn.z)
    if (d < zn.radius) {
      const f = 1 + (zn.weight - 1) * (1 - d / zn.radius)
      if (f > factor) factor = f
    }
  }
  return factor
}

interface OsmPed {
  id: number
  edgeId: number
  t: number
  dir: 1 | -1
  baseSpeed: number
  speed: number
  sideSign: 1 | -1
  sideExtra: number
  archIndex: number
  phase: number
  state: PedBehavior
  stateTimer: number
  x: number
  y: number
  z: number
  heading: number
}

function seededRng(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s * 1664525 + 1013904223) | 0
    return ((s >>> 0) % 100000) / 100000
  }
}

function findSpawnEdgeNear(
  graph: OsmRoadGraph,
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  rng: () => number,
  preferMajor = true,
): number {
  const pool =
    preferMajor && graph.majorEdgeIds.length > 50
      ? graph.majorEdgeIds
      : graph.drivableEdgeIds
  if (pool.length === 0) return -1
  // Favor busy commercial zones & major roads for authentic Bengaluru density
  let best = -1
  let bestScore = -Infinity
  for (let tries = 0; tries < 96; tries++) {
    const eid = pool[Math.floor(rng() * pool.length)]
    const e = graph.edges[eid]
    const a = graph.nodes[e.from]
    const d = Math.hypot(a.x - px, a.z - pz)
    if (d >= minDist && d <= maxDist) {
      const score = getZoneTrafficFactor(a.x, a.z) + rng() * 0.45
      if (score > bestScore) {
        bestScore = score
        best = eid
      }
      if (tries > 24 && best >= 0) return best
    }
  }
  if (best >= 0) return best
  for (let i = 0; i < pool.length; i += Math.max(1, Math.floor(pool.length / 120))) {
    const eid = pool[i]
    const a = graph.nodes[graph.edges[eid].from]
    if (Math.hypot(a.x - px, a.z - pz) <= maxDist * 1.25) return eid
  }
  return pool[0]
}

function SeatedHuman({
  seat,
  archIndex,
  steerAngle,
  isBike,
  seed,
  humanMat,
}: {
  seat: SeatSlot
  archIndex: number
  steerAngle: number
  isBike: boolean
  seed: number
  humanMat: ReturnType<typeof getHumanMaterial>
}) {
  const arch = useMemo(() => {
    const all = getHumanArchetypes()
    return all[Math.abs(archIndex) % all.length]
  }, [archIndex])

  const pose = useMemo(
    () => computeSeatedPose(seat, 0, seed, steerAngle, 6, isBike),
    [seat, seed, steerAngle, isBike],
  )

  return (
    <group position={[seat.x, pose.originY, seat.z]} scale={seat.scale}>
      <mesh
        geometry={arch.bodyGeo}
        material={humanMat}
        rotation={[pose.torsoPitch, pose.torsoYaw, pose.torsoRoll]}
      />
      <mesh
        geometry={arch.leftArmGeo}
        material={humanMat}
        position={[-0.22, 1.24, 0]}
        rotation={[pose.leftArmX, 0, pose.leftArmZ]}
      />
      <mesh
        geometry={arch.rightArmGeo}
        material={humanMat}
        position={[0.22, 1.24, 0]}
        rotation={[pose.rightArmX, 0, pose.rightArmZ]}
      />
      <mesh
        geometry={arch.leftLegGeo}
        material={humanMat}
        position={[-0.1, 0.72, 0]}
        rotation={[pose.leftLegX, 0, pose.leftLegZ]}
      />
      <mesh
        geometry={arch.rightLegGeo}
        material={humanMat}
        position={[0.1, 0.72, 0]}
        rotation={[pose.rightLegX, 0, pose.rightLegZ]}
      />
    </group>
  )
}

export function OsmTrafficAndPeds({
  graph,
  enabled = true,
  trafficDensity = 1.0,
  npcDensity = 1.0,
  timeOfDay = 'Day',
}: {
  graph: OsmRoadGraph
  enabled?: boolean
  trafficDensity?: number
  npcDensity?: number
  timeOfDay?: 'Morning' | 'Day' | 'Evening' | 'Night'
}) {
  const glbRigs = useVehicleKit()
  const humanMat = useMemo(() => getHumanMaterial(), [])
  const archetypes = useMemo(() => getHumanArchetypes(), [])

  // Build authentic Bengaluru mixed fleet: autos, hatchbacks, taxis, sedans, vans, delivery, buses, scooters, bikes & trucks
  const fleet = useMemo<VehicleRig[]>(() => {
    const out: VehicleRig[] = []
    const byName = (sub: string) => glbRigs.find((r) => r.name.toLowerCase().includes(sub))
    const auto = byName('auto')
    const hatch = byName('hatch')
    const taxi = byName('taxi')
    const sedan = byName('sedan')
    const bus = byName('city bus')
    const miniBus = byName('mini bus')
    const van = byName('van')
    if (auto) { out.push(auto); out.push(auto); out.push(auto) } // authentic heavy Bengaluru auto mix!
    if (hatch) out.push(hatch)
    if (taxi) { out.push(taxi); out.push(taxi) }
    if (sedan) out.push(sedan)
    if (van) out.push(van) // delivery van
    if (bus) out.push(bus)
    if (miniBus) out.push(miniBus)
    out.push(createScooterRig('#0d9488', '#334155', 'Scooter', false))
    out.push(createScooterRig('#e11d48', '#1e293b', 'Scooter Red', false))
    out.push(createMotorcycleRig('#b91c1c', '#1f2937', 'Motorcycle', false))
    out.push(createMotorcycleRig('#2563eb', '#1e293b', 'Delivery Bike', false))
    out.push(createTruckRig('#d96b1f', '#e2e6ea', 'Truck'))
    return out.length > 0 ? out : glbRigs
  }, [glbRigs])

  const todFactor = timeOfDay === 'Evening' ? 1.28 : timeOfDay === 'Morning' ? 1.18 : timeOfDay === 'Night' ? 0.62 : 1.0
  // Higher density on major Bengaluru roads & commercial hubs without tanking FPS
  const maxCars = Math.max(18, Math.min(68, Math.round(48 * todFactor * Math.max(0.35, Math.min(1.5, trafficDensity)))))
  const maxPeds = Math.max(16, Math.min(60, Math.round(42 * todFactor * Math.max(0.35, Math.min(1.5, npcDensity)))))

  const cars = useMemo<AiCar[]>(() => {
    if (!enabled || fleet.length === 0 || graph.drivableEdgeIds.length === 0) return []
    const rng = seededRng(202607)
    const archRoles = archetypes.map((a) => a.role)
    const list: AiCar[] = []
    for (let i = 0; i < maxCars; i++) {
      const rigIndex = Math.floor(rng() * fleet.length)
      const rig = fleet[rigIndex]
      const isBus = rig.name.toLowerCase().includes('bus')
      const spec = getVehicleOccupantSpec(rig.name, rig.length, rig.width, rig.height)
      // 75% spawn on major/commercial Bengaluru arteries, 25% on secondary/residential roads
      const preferMajor = rng() < 0.78 || isBus
      const eid = findSpawnEdgeNear(graph, osmWorld.playerX, osmWorld.playerZ, 22, 460, rng, preferMajor)
      if (eid < 0) continue
      const edge = graph.edges[eid]
      const t = 0.08 + rng() * 0.84
      const pose = sampleOsmEdgeLanePose(edge, graph, t)
      const paxCount = Math.min(
        spec.passengerSeats.length,
        isBus
          ? 2 + Math.floor(rng() * Math.max(1, spec.maxAiPassengers - 1))
          : spec.maxAiPassengers > 0
            ? Math.floor(rng() * (spec.maxAiPassengers + 1))
            : 0,
      )
      const paxArches: number[] = []
      for (let p = 0; p < paxCount; p++) {
        paxArches.push(selectOccupantArchetypeIndex(spec.vehicleClass, 'passenger', archRoles, i * 11 + p + 3))
      }
      const busRouteIdx = i % Math.max(1, BUS_ROUTES.length)
      list.push({
        id: i,
        rigIndex,
        isBus,
        busRouteIdx,
        busStopIdx: i % Math.max(1, BUS_ROUTES[busRouteIdx]?.stops.length ?? 1),
        edgeId: eid,
        t,
        speed: edge.speedLimitMs * (0.5 + rng() * 0.3),
        targetSpeed: edge.speedLimitMs * 0.75,
        laneExtra: (rng() - 0.5) * 0.45,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        heading: pose.heading,
        wheelRot: 0,
        radius: Math.max(1.2, Math.min(3.8, rig.length * 0.38)),
        spec,
        driverArch: selectOccupantArchetypeIndex(spec.vehicleClass, 'driver', archRoles, i * 7 + 1),
        paxArches,
        paxCount,
        seed: i * 97 + 13,
        stuckSec: 0,
        overtakeOffset: 0,
      })
    }
    return list
  }, [enabled, fleet, graph, maxCars, archetypes])

  const peds = useMemo<OsmPed[]>(() => {
    if (!enabled || graph.majorEdgeIds.length === 0) return []
    const rng = seededRng(884422)
    const out: OsmPed[] = []
    for (let i = 0; i < maxPeds; i++) {
      const eid = findSpawnEdgeNear(graph, osmWorld.playerX, osmWorld.playerZ, 10, 260, rng, rng() < 0.8)
      if (eid < 0) continue
      const edge = graph.edges[eid]
      const t = rng()
      const sideSign: 1 | -1 = rng() > 0.5 ? 1 : -1
      const a = graph.nodes[edge.from]
      const b = graph.nodes[edge.to]
      const off = edge.width * 0.5 + 1.05
      const lx = Math.cos(edge.heading) * sideSign * off
      const lz = -Math.sin(edge.heading) * sideSign * off
      const arch = archetypes[i % archetypes.length]
      const roll = rng()
      const state: PedBehavior =
        roll < 0.68 ? 'walking' : roll < 0.78 ? 'running' : roll < 0.9 ? 'standing' : 'talking'
      const baseSpeed = state === 'running' ? 2.6 + rng() * 0.6 : arch.walkSpeed * (0.85 + rng() * 0.35)
      out.push({
        id: i,
        edgeId: eid,
        t,
        dir: rng() > 0.5 ? 1 : -1,
        baseSpeed,
        speed: state === 'standing' || state === 'talking' ? 0 : baseSpeed,
        sideSign,
        sideExtra: (rng() - 0.5) * 0.45,
        archIndex: i % archetypes.length,
        phase: rng() * Math.PI * 2,
        state,
        stateTimer: 4 + rng() * 10,
        x: a.x + (b.x - a.x) * t + lx,
        y: edge.y0 + (edge.y1 - edge.y0) * t + 0.14,
        z: a.z + (b.z - a.z) * t + lz,
        heading: edge.heading,
      })
    }
    return out
  }, [enabled, graph, maxPeds, archetypes])

  const carRefs = useRef<Array<Group | null>>([])
  const pedRefs = useRef<Array<Group | null>>([])
  const pedBodyRefs = useRef<Array<Mesh | null>>([])
  const pedLArmRefs = useRef<Array<Mesh | null>>([])
  const pedRArmRefs = useRef<Array<Mesh | null>>([])
  const pedLLegRefs = useRef<Array<Mesh | null>>([])
  const pedRLegRefs = useRef<Array<Mesh | null>>([])
  const rngRef = useRef(seededRng(424242))

  useEffect(() => {
    return () => {
      osmWorld.aiVehicles.length = 0
    }
  }, [])

  useFrame(({ clock }, raw) => {
    if (!enabled) {
      osmWorld.aiVehicles.length = 0
      return
    }
    const dt = Math.min(raw, 0.05)
    const elapsed = clock.elapsedTime
    const px = osmWorld.playerX
    const pz = osmWorld.playerZ
    const rng = rngRef.current

    const buf = osmWorld.aiVehicles
    buf.length = cars.length

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]
      const edge = graph.edges[c.edgeId]
      if (!edge) continue

      // Streaming respawn around player across the entire 4.56 × 3.78 km Bengaluru world
      if (Math.hypot(c.x - px, c.z - pz) > 580) {
        const nextEid = findSpawnEdgeNear(graph, px, pz, 160, 460, rng, c.isBus || rng() < 0.78)
        if (nextEid >= 0) {
          c.edgeId = nextEid
          c.t = 0.05
          c.speed = graph.edges[nextEid].speedLimitMs * 0.65
          const p = sampleOsmEdgeLanePose(graph.edges[nextEid], graph, c.t, c.laneExtra)
          c.x = p.x; c.y = p.y; c.z = p.z; c.heading = p.heading
        }
      }

      const activeEdge = graph.edges[c.edgeId]
      const zoneFactor = getZoneTrafficFactor(c.x, c.z)
      let desired = Math.min(c.isBus ? 10.5 : 14, activeEdge.speedLimitMs * (zoneFactor > 1.25 ? 0.65 : 0.88))

      // 1. Obey R/Y/G traffic signals at major intersections ahead
      const endNode = graph.nodes[activeEdge.to]
      const sig = graph.signalByNode.get(endNode.id)
      const distToEnd = (1 - c.t) * activeEdge.length
      let stoppedAtSignal = false
      if (sig && distToEnd > 2 && distToEnd < 26) {
        const aspect = getSignalAspectForHeading(sig, osmWorld.elapsedSec, activeEdge.heading)
        if (aspect === 'red' || (aspect === 'yellow' && distToEnd > 7.5)) {
          desired = distToEnd < 8.5 ? 0 : Math.min(desired, (distToEnd - 6.5) * 0.65)
          stoppedAtSignal = distToEnd < 10
        }
      }

      // 2. Smooth car-following, player yielding, pedestrian awareness & safe overtaking
      const fwdX = Math.sin(c.heading)
      const fwdZ = Math.cos(c.heading)
      const dPlayerX = px - c.x
      const dPlayerZ = pz - c.z
      const pFwd = dPlayerX * fwdX + dPlayerZ * fwdZ
      const pLat = Math.abs(dPlayerX * fwdZ - dPlayerZ * fwdX)
      if (pFwd > 0 && pFwd < c.radius + 9.5 && pLat < 2.6) {
        desired = Math.min(desired, pFwd < c.radius + 4.5 ? 0 : 2.8)
      }

      for (let pi = 0; pi < peds.length; pi++) {
        const ped = peds[pi]
        const dx = ped.x - c.x
        const dz = ped.z - c.z
        if (dx * dx + dz * dz > 14 * 14) continue
        const fwd = dx * fwdX + dz * fwdZ
        const lat = Math.abs(dx * fwdZ - dz * fwdX)
        if (fwd > 0 && fwd < c.radius + 5.8 && lat < 1.95) {
          desired = Math.min(desired, fwd < c.radius + 2.8 ? 0 : 1.6)
        }
      }

      let wantsOvertake = false
      let overtakeBlocked = false
      for (let j = 0; j < cars.length; j++) {
        if (i === j) continue
        const other = cars[j]
        const dx = other.x - c.x
        const dz = other.z - c.z
        if (dx * dx + dz * dz > 26 * 26) continue
        const fwd = dx * fwdX + dz * fwdZ
        const lat = Math.abs(dx * fwdZ - dz * fwdX)
        const minGap = c.radius + other.radius + 4.0
        if (fwd > 0 && fwd < minGap + 9 && lat < 2.35) {
          if (fwd < minGap) {
            desired = 0
          } else {
            desired = Math.min(desired, other.speed * 0.88)
            if (activeEdge.width >= 9.2 && other.speed < 4.5 && !stoppedAtSignal && !c.isBus) wantsOvertake = true
          }
        }
        if (Math.abs(fwd) < 9.5 && lat >= 1.8 && lat < 4.6) overtakeBlocked = true
      }

      const targetOvertake = wantsOvertake && !overtakeBlocked ? -1.4 : 0
      c.overtakeOffset += (targetOvertake - c.overtakeOffset) * Math.min(1, dt * 2.2)

      const rate = desired < c.speed ? 5.2 : 2.9
      c.speed += (desired - c.speed) * Math.min(1, dt * rate)
      if (c.speed < 0.05) c.speed = 0

      if (c.speed < 0.25 && !stoppedAtSignal) {
        c.stuckSec += dt
        if (c.stuckSec > 8.5) {
          c.stuckSec = 0
          const respawnEid = findSpawnEdgeNear(graph, px, pz, 140, 440, rng, true)
          if (respawnEid >= 0) {
            c.edgeId = respawnEid
            c.t = 0.08
            c.speed = graph.edges[respawnEid].speedLimitMs * 0.65
          }
        }
      } else {
        c.stuckSec = 0
      }

      // Advance along connected OSM edge (AI buses bias toward their assigned fixed Bengaluru route stops!)
      const stepT = (c.speed * dt) / Math.max(1.5, activeEdge.length)
      c.t += stepT
      if (c.t >= 1) {
        let next = pickNextOsmEdge(activeEdge, graph, rng)
        if (c.isBus && BUS_ROUTES[c.busRouteIdx]) {
          const r = BUS_ROUTES[c.busRouteIdx]
          const goalStop = r.stops[c.busStopIdx % r.stops.length]
          if (Math.hypot(endNode.x - goalStop.at[0], endNode.z - goalStop.at[1]) < 90) {
            c.busStopIdx = (c.busStopIdx + 1) % r.stops.length
          }
          const outIds = endNode.outEdges ?? []
          let bestDist = Infinity
          let bestEdge = next
          for (const outId of outIds) {
            const oe = graph.edges[outId]
            if (!oe || !oe.inMainComp || oe.to === activeEdge.from) continue
            const toN = graph.nodes[oe.to]
            const d = Math.hypot(toN.x - goalStop.at[0], toN.z - goalStop.at[1])
            if (d < bestDist) {
              bestDist = d
              bestEdge = oe
            }
          }
          if (bestEdge) next = bestEdge
        }
        if (next) {
          c.edgeId = next.id
          c.t = 0.02
        } else {
          c.edgeId = findSpawnEdgeNear(graph, px, pz, 120, 440, rng, true)
          c.t = 0.05
        }
      }

      const maxLaneShift = Math.max(0.35, activeEdge.width * 0.22)
      const clampedOffset = Math.max(-maxLaneShift, Math.min(maxLaneShift, c.laneExtra + c.overtakeOffset))
      const pose = sampleOsmEdgeLanePose(graph.edges[c.edgeId], graph, c.t, clampedOffset)
      c.x = pose.x
      c.y = pose.y
      c.z = pose.z
      let diff = pose.heading - c.heading
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      c.heading += diff * Math.min(1, dt * 8.0)
      c.wheelRot += c.speed * dt * 2.2

      const grp = carRefs.current[i]
      if (grp) {
        grp.position.set(c.x, c.y, c.z)
        grp.rotation.y = c.heading
        grp.visible = Math.hypot(c.x - px, c.z - pz) <= 460
      }

      buf[i] = { x: c.x, y: c.y, z: c.z, h: c.heading, radius: c.radius, speed: c.speed }
    }

    // Update full-body articulated pedestrians with stride-matched limb animations & vehicle reactions!
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]
      const edge = graph.edges[p.edgeId]
      if (!edge) continue
      if (Math.hypot(p.x - px, p.z - pz) > 300) {
        const nextEid = findSpawnEdgeNear(graph, px, pz, 35, 220, rng, true)
        if (nextEid >= 0) {
          p.edgeId = nextEid
          p.t = rng()
        }
      }

      // Periodically transition between natural pedestrian states
      p.stateTimer -= dt
      if (p.stateTimer <= 0) {
        const roll = rng()
        if (roll < 0.65) {
          p.state = 'walking'
          p.stateTimer = 7 + rng() * 12
        } else if (roll < 0.76) {
          p.state = 'running'
          p.stateTimer = 3.5 + rng() * 4.5
        } else if (roll < 0.89) {
          p.state = 'standing'
          p.stateTimer = 2.5 + rng() * 4.0
        } else {
          p.state = 'talking'
          p.stateTimer = 3.0 + rng() * 4.5
        }
      }

      // React safely if player vehicle comes close to footpath edge
      const distPlayer = Math.hypot(p.x - px, p.z - pz)
      const nearVehicle = distPlayer < 7.5
      let targetSpeed =
        p.state === 'walking' ? p.baseSpeed : p.state === 'running' ? Math.max(2.3, p.baseSpeed * 1.65) : 0
      let dodgeExtra = 0
      if (nearVehicle) {
        targetSpeed = 0.2
        dodgeExtra = 0.85
      }
      p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 6)

      const ae = graph.edges[p.edgeId]
      p.t += (p.speed * p.dir * dt) / Math.max(2, ae.length)
      if (p.t > 1) { p.t = 1; p.dir = -1 }
      if (p.t < 0) { p.t = 0; p.dir = 1 }
      const a = graph.nodes[ae.from]
      const b = graph.nodes[ae.to]
      const off = ae.width * 0.5 + 1.05 + p.sideExtra + dodgeExtra
      const lx = Math.cos(ae.heading) * p.sideSign * off
      const lz = -Math.sin(ae.heading) * p.sideSign * off
      p.x = a.x + (b.x - a.x) * p.t + lx
      p.y = ae.y0 + (ae.y1 - ae.y0) * p.t + 0.14
      p.z = a.z + (b.z - a.z) * p.t + lz
      p.heading = nearVehicle
        ? Math.atan2(px - p.x, pz - p.z)
        : p.dir === 1
          ? ae.heading
          : ae.heading + Math.PI

      // Stride-matched cycle rate prevents sliding feet!
      const strideRate = p.speed > 0.15 ? p.speed * 3.1 : 1.8
      p.phase += strideRate * dt

      const pGrp = pedRefs.current[i]
      if (!pGrp) continue
      const vis = !ae.isBridge && distPlayer <= 240
      pGrp.visible = vis
      if (!vis) continue

      const movingAmp = Math.min(1, p.speed / 1.5)
      const isRun = p.state === 'running' && p.speed > 1.8
      const legSwing = Math.sin(p.phase) * (isRun ? 0.72 : 0.48) * movingAmp
      const armSwing = -Math.sin(p.phase) * (isRun ? 0.68 : 0.42) * movingAmp
      const bob = Math.abs(Math.sin(p.phase)) * (isRun ? 0.065 : 0.032) * movingAmp

      pGrp.position.set(p.x, p.y + bob, p.z)
      pGrp.rotation.y = p.heading

      const body = pedBodyRefs.current[i]
      const la = pedLArmRefs.current[i]
      const ra = pedRArmRefs.current[i]
      const ll = pedLLegRefs.current[i]
      const rl = pedRLegRefs.current[i]

      if (body) {
        body.rotation.x = isRun ? 0.14 : movingAmp * 0.04
        body.rotation.y = p.state === 'talking' ? Math.sin(elapsed * 2.1 + p.id) * 0.16 : Math.sin(p.phase) * 0.04 * movingAmp
      }
      if (p.speed > 0.18) {
        if (ll) ll.rotation.x = legSwing
        if (rl) rl.rotation.x = -legSwing
        if (la) { la.rotation.x = armSwing; la.rotation.z = 0.08 }
        if (ra) { ra.rotation.x = -armSwing; ra.rotation.z = -0.08 }
      } else if (p.state === 'talking') {
        if (ll) ll.rotation.x = 0
        if (rl) rl.rotation.x = 0
        if (la) { la.rotation.x = -0.5 + Math.sin(elapsed * 3.8 + p.id) * 0.25; la.rotation.z = 0.18 }
        if (ra) { ra.rotation.x = -0.65 + Math.cos(elapsed * 3.2 + p.id) * 0.28; ra.rotation.z = -0.18 }
      } else {
        // Calm idle breathing & slight look-around
        if (ll) ll.rotation.x = 0
        if (rl) rl.rotation.x = 0
        if (la) { la.rotation.x = Math.sin(elapsed * 1.4 + p.id) * 0.04; la.rotation.z = 0.06 }
        if (ra) { ra.rotation.x = -Math.sin(elapsed * 1.4 + p.id) * 0.04; ra.rotation.z = -0.06 }
      }
    }
  })

  if (!enabled) return null

  return (
    <group>
      {/* AI Vehicles with VISIBLE seated Indian drivers & passengers */}
      {cars.map((c, idx) => {
        const rig = fleet[c.rigIndex]
        if (!rig) return null
        return (
          <group
            key={c.id}
            ref={(el) => {
              carRefs.current[idx] = el
            }}
          >
            {rig.bodyParts.map((part, pi) => (
              <mesh key={pi} geometry={part.geo} material={part.mat} castShadow={false} receiveShadow />
            ))}
            {rig.wheels.map((w, wi) => (
              <mesh
                key={wi}
                geometry={w.geo}
                material={w.mat}
                position={w.offset}
              />
            ))}
            <SeatedHuman
              seat={c.spec.driverSeat}
              archIndex={c.driverArch}
              steerAngle={0}
              isBike={c.spec.isOpenTwoWheeler}
              seed={c.seed}
              humanMat={humanMat}
            />
            {c.paxArches.map((pa, pi) => {
              const seat = c.spec.passengerSeats[pi]
              if (!seat) return null
              return (
                <SeatedHuman
                  key={seat.id}
                  seat={seat}
                  archIndex={pa}
                  steerAngle={0}
                  isBike={c.spec.isOpenTwoWheeler}
                  seed={c.seed + pi * 17}
                  humanMat={humanMat}
                />
              )
            })}
          </group>
        )
      })}

      {/* Animated Full-Body Footpath Pedestrians */}
      {peds.map((p, idx) => {
        const arch = archetypes[p.archIndex % archetypes.length]
        return (
          <group
            key={p.id}
            ref={(el) => {
              pedRefs.current[idx] = el
            }}
            scale={arch.scale}
          >
            <mesh
              ref={(el) => {
                pedBodyRefs.current[idx] = el
              }}
              geometry={arch.bodyGeo}
              material={humanMat}
            />
            <mesh
              ref={(el) => {
                pedLArmRefs.current[idx] = el
              }}
              geometry={arch.leftArmGeo}
              material={humanMat}
              position={[-0.22, 1.24, 0]}
            />
            <mesh
              ref={(el) => {
                pedRArmRefs.current[idx] = el
              }}
              geometry={arch.rightArmGeo}
              material={humanMat}
              position={[0.22, 1.24, 0]}
            />
            <mesh
              ref={(el) => {
                pedLLegRefs.current[idx] = el
              }}
              geometry={arch.leftLegGeo}
              material={humanMat}
              position={[-0.1, 0.72, 0]}
            />
            <mesh
              ref={(el) => {
                pedRLegRefs.current[idx] = el
              }}
              geometry={arch.rightLegGeo}
              material={humanMat}
              position={[0.1, 0.72, 0]}
            />
          </group>
        )
      })}
    </group>
  )
}
