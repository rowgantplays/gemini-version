// ─── Real-Scale Bengaluru AI Traffic, Pedestrians, Bus-Stop Waiters & Parked Vehicles ───
// Runs exclusively on the connected real OSM road graph (`OsmRoadGraph`).
// Zero-blocking frame-1 rendering using sculpted Indian fallback rigs + safe progressive GLB upgrades.
// Isolated ErrorBoundaries ensure cars, pedestrians, and parked vehicles never hide each other.

import { Component, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  NormalBlending,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLEET_DEFS, classifyVehicleMat, enforceSolidOpaqueMaterial, type MatHint } from '../../kit'
import {
  createScooterRig,
  createSculptedAutoGeometry,
  createSculptedBusGeometry,
  createSculptedCarGeometry,
  type VehicleRig,
  type WheelSpec,
} from '../../vehicleModels'
import { BUS_ROUTES } from '../../jobsSystem'
import {
  getVehicleOccupantSpec,
  type SeatSlot,
  type VehicleOccupantSpec,
} from '../modules/vehicleOccupants'
import {
  SEATED_NPC_CHARACTER_DEFS,
  assignUniqueVehicleOccupants,
  getLoadedSeatedNpcTemplate,
  instantiateSeatedNpcRig,
  loadSeatedNpcTemplate,
  updateSeatedNpcPose,
  type SeatedNpcRigInstance,
  type SeatedNpcTemplate,
  type SeatedOccupantAssignment,
} from '../modules/npcVehicleOccupantRig'
import {
  getSignalAspectForHeading,
  pickNextOsmEdge,
  sampleOsmEdgeLanePose,
  type OsmRoadGraph,
} from '../modules/bengaluruRoadGraph'
import { osmWorld } from '../modules/osmWorldState'
import {
  NPC_CHARACTER_DEFS,
  getLoadedNpcTemplate,
  getNpcContactShadowAssets,
  instantiateNpcRig,
  loadNpcTemplate,
  updateNpcRigPose,
  type NpcAnimParams,
  type NpcCharacterTemplate,
  type NpcRigInstance,
} from '../modules/npcCharacterLibrary'
import {
  cloneOfficialCityGlbInstance,
  loadOfficialCityGlbTemplate,
  type ClonedOfficialWheelRef,
  type OfficialCityGlbTemplate,
  type OfficialGlbKind,
} from '../modules/vehicleModelManager'
import { estimateVehicleMass, type VehiclePhysicsBody } from '../modules/collisionPhysics'
import { trafficBus } from '../modules/trafficBus'
import {
  clampLaneOffset,
  computeSignalApproachSpeed,
  getVehicleDynamics,
  type AiVehicleDynamics,
} from '../modules/aiTrafficLogic'
import { OsmCowNpcsLayer } from './OsmCowNpcs'

// Zero-GC shared scratch helpers for hot useFrame loops
const _reusedEdgeMap = new Map<number, number>()
const _camDirScratch = new Vector3()
// Module-level cache for non-official GLB rigs so each URL is downloaded & parsed AT MOST ONCE
const _nonOfficialGlbRigCache = new Map<string, Promise<VehicleRig | null>>()

type PedBehavior = 'walking' | 'running' | 'standing' | 'talking' | 'crossing' | 'bus_stop'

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
  steerAngle: number
  wheelRot: number
  radius: number
  halfLength: number
  halfWidth: number
  height: number
  mass: number
  yawRate: number
  recoilX: number
  recoilZ: number
  recoilVx: number
  recoilVz: number
  crashTimer: number
  bouncePitch: number
  bounceRoll: number
  bounceVelP: number
  bounceVelR: number
  damage: number
  spec: VehicleOccupantSpec
  driverOcc: SeatedOccupantAssignment
  paxOccs: SeatedOccupantAssignment[]
  paxCount: number
  seed: number
  stuckSec: number
  overtakeOffset: number
  dynamics: AiVehicleDynamics
  cruiseFactor: number
  nextEdgeId: number
}

interface OsmPed {
  id: number
  edgeId: number
  t: number
  dir: 1 | -1
  baseSpeed: number
  speed: number
  sideSign: 1 | -1
  sidePos: number
  sideExtra: number
  archIndex: number
  charId: string
  tintIdx: number
  scaleMul: number
  phase: number
  state: PedBehavior
  stateTimer: number
  isBusWaiter: boolean
  moveBlend: number
  runBlend: number
  talkBlend: number
  turnRate: number
  prevHeading: number
  x: number
  y: number
  z: number
  heading: number
}

interface ParkedVehicle {
  id: number
  rigIndex: number
  edgeId: number
  t: number
  sideSign: 1 | -1
  x: number
  y: number
  z: number
  heading: number
  halfLength: number
  halfWidth: number
  height: number
  mass: number
  recoilVx: number
  recoilVz: number
  yawRate: number
  bouncePitch: number
  bounceRoll: number
  bounceVelP: number
  bounceVelR: number
  damage: number
}

export interface TrafficFleetSlot {
  key: string
  glbUrl?: string
  officialKind?: OfficialGlbKind
  targetLength: number
  fallback: VehicleRig
  active: VehicleRig
  glbLoaded: boolean
  glbFailed: boolean
}

type OfficialTemplateMap = Partial<Record<OfficialGlbKind, OfficialCityGlbTemplate>>

/**
 * Lightweight clone renderer for official bundled GLBs (`auto.glb`, `scooter.glb`, `taxi.glb`).
 * Shares GPU geometries & PBR textures while keeping independent `steerPivot -> spinPivot` groups per car.
 */
function OfficialGlbVehicleVisual({
  template,
  onWheelsReady,
}: {
  template: OfficialCityGlbTemplate
  onWheelsReady?: (wheels: ClonedOfficialWheelRef[] | null) => void
}) {
  const inst = useMemo(() => cloneOfficialCityGlbInstance(template), [template])
  useEffect(() => {
    if (!onWheelsReady) return
    onWheelsReady(inst.wheels)
    return () => onWheelsReady(null)
  }, [inst, onWheelsReady])
  return <primitive object={inst.root} />
}

/** Realistic busy commercial & junction corridors across the real Bengaluru map. */
const HIGH_TRAFFIC_ZONES: ReadonlyArray<{ name: string; x: number; z: number; radius: number; weight: number }> = [
  { name: 'MG Road / Brigade Junction', x: 180, z: 30, radius: 560, weight: 1.65 },
  { name: 'Kasturba / Cubbon Circle', x: -620, z: 120, radius: 520, weight: 1.62 },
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

function seededRng(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s * 1664525 + 1013904223) | 0
    return ((s >>> 0) % 100000) / 100000
  }
}

/** Closest distance squared from point (px, pz) to edge segment (a -> b). */
function distPointToEdgeSq(e: OsmRoadGraph['edges'][number], graph: OsmRoadGraph, px: number, pz: number): number {
  const a = graph.nodes[e.from]
  const b = graph.nodes[e.to]
  if (!a || !b) return Infinity
  const vx = b.x - a.x
  const vz = b.z - a.z
  const len2 = vx * vx + vz * vz
  if (len2 < 0.01) {
    const dx = a.x - px
    const dz = a.z - pz
    return dx * dx + dz * dz
  }
  const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / len2))
  const dx = a.x + vx * t - px
  const dz = a.z + vz * t - pz
  return dx * dx + dz * dz
}

/**
 * Find the player's current road edge and walk connected road edges outward
 * so newly seeded traffic/pedestrians/parked cars appear immediately down the visible road ahead!
 */
export function findCorridorEdges(
  graph: OsmRoadGraph,
  px: number,
  pz: number,
  maxCount = 18,
  allowBridges = true,
): number[] {
  let bestEid = -1
  let bestD2 = Infinity
  const pool = graph.drivableEdgeIds
  for (let i = 0; i < pool.length; i++) {
    const eid = pool[i]
    const e = graph.edges[eid]
    if (!e || (!allowBridges && e.isBridge)) continue
    const d2 = distPointToEdgeSq(e, graph, px, pz)
    if (d2 < bestD2) {
      bestD2 = d2
      bestEid = eid
    }
  }
  if (bestEid < 0) return []

  const visited = new Set<number>([bestEid])
  const queue: number[] = [bestEid]
  const result: number[] = [bestEid]

  // Include opposite direction edge sharing the same endpoints (common on two-way OSM roads)
  const seedEdge = graph.edges[bestEid]
  const seedFrom = graph.nodes[seedEdge.from]
  if (seedFrom) {
    for (const oe of seedFrom.inEdges) {
      const rev = graph.edges[oe]
      if (rev && rev.from === seedEdge.to && (allowBridges || !rev.isBridge) && !visited.has(oe)) {
        visited.add(oe)
        queue.push(oe)
        result.push(oe)
      }
    }
  }

  let qi = 0
  while (qi < queue.length && result.length < maxCount) {
    const curId = queue[qi++]
    const cur = graph.edges[curId]
    if (!cur) continue
    const endNodes = [graph.nodes[cur.to], graph.nodes[cur.from]]
    for (const n of endNodes) {
      if (!n) continue
      const adj = [...n.outEdges, ...n.inEdges]
      for (let j = 0; j < adj.length; j++) {
        const nid = adj[j]
        if (visited.has(nid)) continue
        const ne = graph.edges[nid]
        if (!ne || !ne.inMainComp || (!allowBridges && ne.isBridge)) continue
        if (distPointToEdgeSq(ne, graph, px, pz) > 220 * 220) continue
        visited.add(nid)
        result.push(nid)
        queue.push(nid)
        if (result.length >= maxCount) break
      }
      if (result.length >= maxCount) break
    }
  }
  return result
}

function findSpawnEdgeNear(
  graph: OsmRoadGraph,
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  rng: () => number,
  preferMajor = true,
  forPeds = false,
): number {
  const minD2 = minDist * minDist
  const maxD2 = maxDist * maxDist
  const expandD2 = (maxDist + 150) * (maxDist + 150)
  const candidates: number[] = []
  const fallbackCandidates: number[] = []
  const pool = preferMajor && graph.majorEdgeIds.length > 0 ? graph.majorEdgeIds : graph.drivableEdgeIds

  for (let i = 0; i < pool.length; i++) {
    const eid = pool[i]
    const e = graph.edges[eid]
    if (!e || (forPeds && e.isBridge)) continue
    const d2 = distPointToEdgeSq(e, graph, px, pz)
    if (d2 >= minD2 && d2 <= maxD2) candidates.push(eid)
    else if (d2 <= expandD2) fallbackCandidates.push(eid)
  }

  if (candidates.length < 8 && preferMajor) {
    const all = graph.drivableEdgeIds
    for (let i = 0; i < all.length; i++) {
      const eid = all[i]
      const e = graph.edges[eid]
      if (!e || (forPeds && e.isBridge)) continue
      const d2 = distPointToEdgeSq(e, graph, px, pz)
      if (d2 >= minD2 && d2 <= maxD2) candidates.push(eid)
      else if (d2 <= expandD2) fallbackCandidates.push(eid)
    }
  }

  const pickFrom = candidates.length > 0 ? candidates : fallbackCandidates
  if (pickFrom.length > 0) {
    let best = pickFrom[Math.floor(rng() * pickFrom.length)]
    let bestScore = -Infinity
    const checks = Math.min(10, pickFrom.length)
    for (let k = 0; k < checks; k++) {
      const eid = pickFrom[Math.floor(rng() * pickFrom.length)]
      const e = graph.edges[eid]
      const a = graph.nodes[e.from]
      const score = getZoneTrafficFactor(a.x, a.z) + rng() * 0.65
      if (score > bestScore) {
        bestScore = score
        best = eid
      }
    }
    return best
  }

  let nearestId = graph.drivableEdgeIds[0] ?? 0
  let nearestD2 = Infinity
  const all = graph.drivableEdgeIds
  for (let i = 0; i < all.length; i++) {
    const eid = all[i]
    const e = graph.edges[eid]
    if (!e || (forPeds && e.isBridge)) continue
    const d2 = distPointToEdgeSq(e, graph, px, pz)
    if (d2 < nearestD2) {
      nearestD2 = d2
      nearestId = eid
    }
  }
  return nearestId
}

function findSpreadSpawnEdge(
  graph: OsmRoadGraph,
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  usedEdgeCounts: Map<number, number>,
  rng: () => number,
  preferMajor = true,
): number {
  const minD2 = minDist * minDist
  const maxD2 = maxDist * maxDist
  const expandD2 = (maxDist + 140) * (maxDist + 140)
  const candidates: number[] = []
  const fallback: number[] = []

  const scan = (pool: number[]) => {
    for (let i = 0; i < pool.length; i++) {
      const eid = pool[i]
      const e = graph.edges[eid]
      if (!e || !e.inMainComp) continue
      const d2 = distPointToEdgeSq(e, graph, px, pz)
      if (d2 >= minD2 && d2 <= maxD2) candidates.push(eid)
      else if (d2 <= expandD2) fallback.push(eid)
    }
  }

  if (preferMajor && graph.majorEdgeIds.length > 0) scan(graph.majorEdgeIds)
  if (candidates.length < 12) scan(graph.drivableEdgeIds)

  const pool = candidates.length > 0 ? candidates : fallback
  if (pool.length > 0) {
    let best = pool[Math.floor(rng() * pool.length)]
    let bestScore = -Infinity
    const checks = Math.min(14, pool.length)
    for (let k = 0; k < checks; k++) {
      const eid = pool[Math.floor(rng() * pool.length)]
      const e = graph.edges[eid]
      const a = graph.nodes[e.from]
      const uses = usedEdgeCounts.get(eid) ?? 0
      const score = getZoneTrafficFactor(a.x, a.z) + rng() * 0.85 - uses * 1.1
      if (score > bestScore) {
        bestScore = score
        best = eid
      }
    }
    return best
  }

  return findSpawnEdgeNear(graph, px, pz, minDist, maxDist, rng, preferMajor, false)
}

/** Isolated React ErrorBoundary so one failing layer never wipes out the rest of the living city. */
class LayerErrorBoundary extends Component<
  { name: string; onError: (msg: string) => void; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    const msg = error?.message || String(error)
    console.error(`[CityLife:${this.props.name}] Caught error:`, error, info)
    this.props.onError(`${this.props.name}: ${msg}`)
  }
  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

interface MountedVehicleOccupant {
  rig: SeatedNpcRigInstance
  seat: SeatSlot
  seed: number
}

/**
 * Lightweight GPU-skinned real NPC GLB seated occupant mounted in vehicle-local coordinates.
 * Shares cached template geometries & PBR textures across all AI vehicles; disposes only
 * its own Skeleton instance on unmount. Zero primitive placeholder geometry.
 */
function NpcGlbSeatedOccupant({
  template,
  variantIndex,
  seat,
  spec,
  seed,
  onReady,
}: {
  template: SeatedNpcTemplate
  variantIndex: number
  seat: SeatSlot
  spec: VehicleOccupantSpec
  seed: number
  onReady: (entry: MountedVehicleOccupant | null) => void
}) {
  const hostRef = useRef<Group | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const rig = instantiateSeatedNpcRig(template, variantIndex)
    // Apply exact initial seated pose immediately on mount so frame 1 is never T-posed
    updateSeatedNpcPose(rig, {
      seat,
      steering: spec.steering,
      isOpenTwoWheeler: spec.isOpenTwoWheeler,
      interiorFloorY: spec.windowSpec.interiorFloorY,
      roofInnerY: spec.windowSpec.roofInnerY,
      timeSec: 0,
      seed,
      steerAngle: 0,
      speedMps: 0,
    })
    host.add(rig.root)
    const entry: MountedVehicleOccupant = { rig, seat, seed }
    onReady(entry)
    return () => {
      onReady(null)
      host.remove(rig.root)
      rig.dispose()
    }
  }, [template, variantIndex, seat, spec, seed, onReady])

  return <group ref={hostRef} />
}

function createSolidVertexMat(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.22,
    side: DoubleSide,
    transparent: false,
    depthWrite: true,
  })
}

function createSimpleGlassMat(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: '#334e68',
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: FrontSide,
  })
}

function createSimpleLightMat(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.08,
    emissive: '#fef3c7',
    emissiveIntensity: 0.28,
    side: DoubleSide,
    transparent: false,
    depthWrite: true,
  })
}

/**
 * Strip any custom GLSL `onBeforeCompile` shaders from procedural vehicle rigs
 * so fallback AI & parked vehicles are guaranteed to compile cleanly on every Android WebGL driver.
 */
function sanitizeFallbackRig(rig: VehicleRig, solidMat: Material, glassMat: Material, lightMat: Material): VehicleRig {
  const remap = (mat: Material): Material => {
    if (mat.transparent) return glassMat
    if (mat instanceof MeshStandardMaterial && mat.emissiveIntensity > 0.2) return lightMat
    if (mat.onBeforeCompile !== Material.prototype.onBeforeCompile) return solidMat
    const m = mat as MeshStandardMaterial
    if (m.vertexColors) {
      const cloned = new MeshStandardMaterial({
        vertexColors: true,
        roughness: typeof m.roughness === 'number' ? Math.max(0.28, Math.min(0.88, m.roughness)) : 0.46,
        metalness: typeof m.metalness === 'number' ? Math.min(0.75, m.metalness) : 0.2,
        side: DoubleSide,
        transparent: false,
        depthWrite: true,
      })
      return cloned
    }
    return solidMat
  }
  return {
    ...rig,
    bodyParts: rig.bodyParts.map((p) => ({ geo: p.geo, mat: remap(p.mat) })),
    wheels: rig.wheels.map((w) => ({ ...w, mat: remap(w.mat) })),
  }
}

function normalizeSculptedRig(
  name: string,
  geo: BufferGeometry,
  targetLength: number,
  mat: Material,
): VehicleRig {
  geo.computeBoundingBox()
  const box = geo.boundingBox!
  const mid = box.getCenter(new Vector3())
  const dz = Math.max(0.1, box.max.z - box.min.z)
  const s = targetLength / dz
  geo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const nb = geo.boundingBox!
  return {
    name,
    bodyParts: [{ geo, mat }],
    wheels: [],
    length: targetLength,
    width: Math.max(0.8, nb.max.x - nb.min.x),
    height: Math.max(0.8, nb.max.y - nb.min.y),
  }
}

/** Check whether a fleet slot has a genuine loaded GLB ready to render (never procedural boxes). */
function isSlotGlbReady(slot: TrafficFleetSlot | undefined, official: OfficialTemplateMap): boolean {
  if (!slot) return false
  return slot.officialKind ? !!official[slot.officialKind] : slot.glbLoaded
}

/**
 * Modular GLB-only Bengaluru traffic fleet.
 * Every slot MUST reference either a bundled official GLB (`officialKind`) or a real
 * GLB asset URL (`glbUrl`). No placeholder box vehicles are included.
 * To add future vehicle GLBs, add a new `make('my_key', lengthM, ..., findUrl('...'))` entry here
 * (or add a new `OfficialGlbKind` in `vehicleModelManager.ts`).
 */
export function buildFallbackTrafficFleet(): TrafficFleetSlot[] {
  const vMat = createSolidVertexMat()
  const gMat = createSimpleGlassMat()
  const lMat = createSimpleLightMat()
  const make = (
    key: string,
    targetLength: number,
    rig: VehicleRig,
    glbUrl?: string,
    officialKind?: OfficialGlbKind,
  ): TrafficFleetSlot => {
    // Metadata rig is only used for dimensions/class until its real GLB finishes loading;
    // it is NEVER rendered in the scene.
    const safeRig = sanitizeFallbackRig(rig, vMat, gMat, lMat)
    return {
      key,
      glbUrl,
      officialKind,
      targetLength,
      fallback: safeRig,
      active: safeRig,
      glbLoaded: false,
      glbFailed: false,
    }
  }

  const findUrl = (substr: string) => FLEET_DEFS.find(([, n]) => n.toLowerCase().includes(substr))?.[0]

  const candidates: TrafficFleetSlot[] = [
    // Official bundled GLBs: auto.glb -> auto_*, scooter.glb -> scooter_*, taxi.glb -> taxi_*
    make('auto_1', 2.75, normalizeSculptedRig('Auto Rickshaw', createSculptedAutoGeometry(), 2.75, vMat), undefined, 'auto'),
    make('taxi_1', 4.45, normalizeSculptedRig('Taxi', createSculptedCarGeometry('#facc15', 4.45, 0.08, true, 1.8), 4.45, vMat), undefined, 'modern'),
    make('scooter_1', 2.02, createScooterRig('#0d9488', '#334155', 'Scooter', false), undefined, 'scooter'),
    make('hatch_1', 4.0, normalizeSculptedRig('Hatchback', createSculptedCarGeometry('#dc2626', 4.0, 0.06, false, 1.72), 4.0, vMat), findUrl('hatchback')),
    make('auto_2', 2.75, normalizeSculptedRig('Auto Rickshaw B', createSculptedAutoGeometry(), 2.75, vMat), undefined, 'auto'),
    make('sedan_1', 4.55, normalizeSculptedRig('Sedan', createSculptedCarGeometry('#2563eb', 4.55, 0.05, false, 1.82), 4.55, vMat), findUrl('sedan')),
    make('city_bus', 10.2, normalizeSculptedRig('City Bus', createSculptedBusGeometry(), 10.2, vMat), findUrl('city bus')),
    make('taxi_2', 4.45, normalizeSculptedRig('Taxi White', createSculptedCarGeometry('#f1f5f9', 4.45, 0.08, true, 1.8), 4.45, vMat), undefined, 'modern'),
    make('van_1', 4.8, normalizeSculptedRig('Delivery Van', createSculptedCarGeometry('#e2e8f0', 4.8, 0.56, false, 1.95), 4.8, vMat), findUrl('van')),
    make('scooter_2', 2.02, createScooterRig('#e11d48', '#1e293b', 'Scooter Red', false), undefined, 'scooter'),
    make('hatch_2', 4.0, normalizeSculptedRig('Hatchback Silver', createSculptedCarGeometry('#cbd5e1', 4.0, 0.06, false, 1.72), 4.0, vMat), findUrl('hatchback')),
    make('auto_3', 2.75, normalizeSculptedRig('Auto Rickshaw C', createSculptedAutoGeometry(), 2.75, vMat), undefined, 'auto'),
    make('modern_1', 4.7, normalizeSculptedRig('Modern Sedan', createSculptedCarGeometry('#334155', 4.7, 0.04, false, 1.88), 4.7, vMat), findUrl('modern sedan')),
    make('mini_bus', 7.8, normalizeSculptedRig('Mini Bus', createSculptedBusGeometry(), 7.8, vMat), findUrl('mini bus')),
    make('coupe_1', 4.5, normalizeSculptedRig('Coupe', createSculptedCarGeometry('#ea580c', 4.5, -0.02, false, 1.86), 4.5, vMat), findUrl('coupe')),
  ]

  // Strictly retain only entries backed by a real GLB source (never box placeholders).
  return candidates.filter((slot) => Boolean(slot.officialKind || slot.glbUrl))
}

/** Merge geometries safely while preserving shared `uv` and `color` attributes. */
function safeMergeTrafficParts(parts: BufferGeometry[]): BufferGeometry {
  if (parts.length === 1) return parts[0]
  const keepUv = parts.every((p) => !!p.getAttribute('uv'))
  const keepColor = parts.every((p) => !!p.getAttribute('color'))
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone()
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    for (const key of Object.keys(g.attributes)) {
      if (key === 'position' || key === 'normal') continue
      if (key === 'uv' && keepUv) continue
      if (key === 'color' && keepColor) continue
      g.deleteAttribute(key)
    }
    return g
  })
  const merged = mergeGeometries(normalized, false)
  if (!merged) throw new Error('Failed to merge traffic GLB geometry')
  return merged
}

/** Rock-solid standard PBR conversion (zero custom GLSL). */
function makeTrafficMaterial(rawMat: Material, hint: MatHint, isWheel: boolean, hasVertexColor: boolean): Material {
  if (rawMat instanceof MeshStandardMaterial) {
    if (isWheel) {
      const m = enforceSolidOpaqueMaterial(rawMat.clone())
      m.roughness = 0.85
      m.metalness = 0.08
      m.side = DoubleSide
      m.vertexColors = hasVertexColor && rawMat.vertexColors
      return m
    }
    if (hint === 'glass') {
      return new MeshStandardMaterial({
        name: rawMat.name,
        color: rawMat.color.clone().multiplyScalar(0.55),
        map: rawMat.map,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: NormalBlending,
        roughness: 0.12,
        metalness: 0.28,
        side: FrontSide,
      })
    }
    const solid = enforceSolidOpaqueMaterial(rawMat.clone())
    solid.roughness = Math.min(0.68, Math.max(0.26, rawMat.roughness))
    solid.metalness = Math.min(0.7, rawMat.metalness)
    solid.side = DoubleSide
    solid.vertexColors = hasVertexColor && rawMat.vertexColors
    return solid
  }
  const fallback = enforceSolidOpaqueMaterial(rawMat.clone())
  fallback.side = DoubleSide
  return fallback
}

function buildRigFromGltfScene(scene: Group, name: string, targetLength: number): VehicleRig {
  scene.updateMatrixWorld(true)
  const bodyBuckets = new Map<MatHint, { geos: BufferGeometry[]; mat: Material }>()
  const allBodyGeosForBounds: BufferGeometry[] = []
  const wheelMeshes: { mesh: Mesh; isFront: boolean; localCenter: Vector3; radius: number }[] = []
  let wheelMat: Material | null = null

  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const isWheel = /wheel|tire|tyre/i.test(o.name)
    const rawMat = Array.isArray(o.material) ? o.material[0] : o.material
    if (!rawMat || !o.geometry) return
    if (isWheel) {
      if (!wheelMat) wheelMat = rawMat
      const g = o.geometry.clone()
      g.computeBoundingBox()
      const wb = g.boundingBox
      if (!wb) { g.dispose(); return }
      const radius = Math.max(0.1, (wb.max.y - wb.min.y) * 0.5)
      const localMid = wb.getCenter(new Vector3()).applyMatrix4(o.matrixWorld)
      wheelMeshes.push({ mesh: o, isFront: /front/i.test(o.name), localCenter: localMid, radius })
      g.dispose()
    } else {
      const hint = classifyVehicleMat(o.name, rawMat.name || '', rawMat)
      const transformed = o.geometry.clone().applyMatrix4(o.matrixWorld)
      allBodyGeosForBounds.push(transformed)
      const existing = bodyBuckets.get(hint)
      if (existing) existing.geos.push(transformed)
      else bodyBuckets.set(hint, { geos: [transformed], mat: rawMat })
    }
  })

  if (allBodyGeosForBounds.length === 0 && wheelMeshes.length === 0) {
    throw new Error(`GLB "${name}" has no renderable meshes`)
  }

  const fullParts = [
    ...allBodyGeosForBounds.map((g) => g.clone()),
    ...wheelMeshes.map((w) => w.mesh.geometry.clone().applyMatrix4(w.mesh.matrixWorld)),
  ]
  const fullGeo = safeMergeTrafficParts(fullParts)
  fullGeo.computeBoundingBox()
  const box = fullGeo.boundingBox!
  const dx = box.max.x - box.min.x
  const dy = box.max.y - box.min.y
  const dz = box.max.z - box.min.z
  if (!Number.isFinite(dz) || !Number.isFinite(dx) || !Number.isFinite(dy) || dz < 0.1 || dx < 0.05 || dy < 0.05) {
    fullGeo.dispose()
    fullParts.forEach((p) => p.dispose())
    throw new Error(`GLB "${name}" has invalid bounds (${dx.toFixed(2)}, ${dy.toFixed(2)}, ${dz.toFixed(2)})`)
  }
  const mid = box.getCenter(new Vector3())
  const s = targetLength / dz
  const width = dx * s
  const height = dy * s
  fullGeo.dispose()
  fullParts.forEach((p) => p.dispose())

  // Sanity guard: reject wildly stretched/tiny/flat GLB exports before they replace a valid fallback rig
  if (width < 0.5 || width > 5.0 || height < 0.6 || height > 5.5) {
    throw new Error(`GLB "${name}" scaled to suspicious dimensions (${width.toFixed(2)}m x ${height.toFixed(2)}m)`)
  }

  const order: MatHint[] = ['paint', 'glass', 'chrome', 'light']
  const ordered = order
    .map((h) => ({ hint: h, entry: bodyBuckets.get(h) }))
    .filter((x): x is { hint: MatHint; entry: { geos: BufferGeometry[]; mat: Material } } => !!x.entry)

  const fallbackMat = ordered[0]?.entry.mat ?? wheelMat!
  const bodyParts = ordered.map(({ hint, entry }) => {
    const geo = safeMergeTrafficParts(entry.geos)
    geo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    return { geo, mat: makeTrafficMaterial(entry.mat, hint, false, !!geo.getAttribute('color')) }
  })

  const wheels: WheelSpec[] = wheelMeshes.map((w) => {
    const wg = w.mesh.geometry.clone()
    wg.computeBoundingBox()
    const wMid = wg.boundingBox!.getCenter(new Vector3())
    wg.translate(-wMid.x, -wMid.y, -wMid.z).scale(s, s, s)
    wg.computeBoundingBox()
    wg.computeBoundingSphere()
    return {
      geo: wg,
      mat: makeTrafficMaterial(wheelMat ?? fallbackMat, 'paint', true, !!wg.getAttribute('color')),
      offset: [
        (w.localCenter.x - mid.x) * s,
        (w.localCenter.y - box.min.y) * s,
        (w.localCenter.z - mid.z) * s,
      ],
      radius: Math.max(0.12, w.radius * s),
      isFront: w.isFront,
    }
  })

  return { name, bodyParts, wheels, length: targetLength, width, height }
}

/** Exact target active AI vehicle count obeying user setting (default 8, supports 0..32 cleanly). */
export function computeTargetTrafficCount(
  trafficCountOrDensity: number,
  _timeOfDay: 'Morning' | 'Day' | 'Evening' | 'Night',
): number {
  if (!Number.isFinite(trafficCountOrDensity)) return 8
  return Math.max(0, Math.min(32, Math.round(trafficCountOrDensity)))
}

/** Returns true if a spawn candidate is safely hidden outside the player's forward view and clear of nearby vehicles. */
function isSpawnSpotHiddenAndClear(
  x: number,
  z: number,
  halfLength: number,
  px: number,
  pz: number,
  camFx: number,
  camFz: number,
  allCars: AiCar[] | null,
  selfIdx: number,
  requireHidden: boolean,
): boolean {
  const dx = x - px
  const dz = z - pz
  const dist = Math.hypot(dx, dz)

  if (requireHidden) {
    // Reject anything close behind/beside the player
    if (dist < 62) return false
    // Strictly reject anything inside the player's visible forward road cone (< 150m)
    const dotCam = dx * camFx + dz * camFz
    if (dotCam > 0.2 * dist && dist < 150) return false
  } else if (dist < 14) {
    return false
  }

  // Prevent duplicate/overlapping stacked vehicles on the same road spot
  if (allCars) {
    for (let j = 0; j < allCars.length; j++) {
      if (j === selfIdx) continue
      const o = allCars[j]
      if (!o) continue
      const minSep = halfLength + o.halfLength + 9.0
      const ox = o.x - x
      const oz = o.z - z
      if (ox * ox + oz * oz < minSep * minSep) return false
    }
  }
  return true
}

/** Safely position a vehicle on a chosen road edge while preventing overlap and visible pop-in. */
function placeCarOnEdge(
  car: AiCar,
  eid: number,
  graph: OsmRoadGraph,
  px: number,
  pz: number,
  rng: () => number,
  slotOffset = 0,
  allCars: AiCar[] | null = null,
  selfIdx = -1,
  camFx = 0,
  camFz = 1,
  requireHidden = false,
): boolean {
  const edge = graph.edges[eid]
  if (!edge) return false
  const attempts = requireHidden ? 5 : 3
  for (let attempt = 0; attempt < attempts; attempt++) {
    const t = ((0.08 + rng() * 0.82 + slotOffset * 0.27 + attempt * 0.23) % 0.86) + 0.07
    const pose = sampleOsmEdgeLanePose(edge, graph, t, car.laneExtra)
    if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.z)) continue
    if (
      !isSpawnSpotHiddenAndClear(
        pose.x,
        pose.z,
        car.halfLength,
        px,
        pz,
        camFx,
        camFz,
        allCars,
        selfIdx,
        requireHidden,
      )
    ) {
      continue
    }
    car.edgeId = eid
    car.nextEdgeId = -1
    car.t = t
    car.x = pose.x
    car.y = pose.y
    car.z = pose.z
    car.heading = pose.heading
    car.speed = Math.max(3.6, edge.speedLimitMs * car.cruiseFactor * (0.62 + rng() * 0.24))
    car.stuckSec = 0
    car.overtakeOffset = 0
    return true
  }
  return false
}

/**
 * Guaranteed non-blocking AI traffic manager.
 * - Starts immediately on frame 1 with 42–60 moving mixed vehicles on safe procedural rigs.
 * - Actively keeps 14+ vehicles inside the player's visible road corridor (< 180m) at all times.
 * - Progressively upgrades rigs to GLB models safely without blocking or resetting live traffic.
 */
function OsmAiTrafficLayer({
  graph,
  enabled,
  trafficDensity,
  timeOfDay,
  pedPositionsRef,
  sharedFleet,
  officialTemplates,
}: {
  graph: OsmRoadGraph
  enabled: boolean
  trafficDensity: number
  timeOfDay: 'Morning' | 'Day' | 'Evening' | 'Night'
  pedPositionsRef: { current: Array<{ x: number; z: number }> }
  sharedFleet: TrafficFleetSlot[]
  officialTemplates: OfficialTemplateMap
}) {
  // Load real seated NPC GLB templates ONCE globally (shares GLB fetch & textures with pedestrians!)
  const [seatedNpcTemplates, setSeatedNpcTemplates] = useState<Record<string, SeatedNpcTemplate>>(() => {
    const init: Record<string, SeatedNpcTemplate> = {}
    for (const def of SEATED_NPC_CHARACTER_DEFS) {
      const cached = getLoadedSeatedNpcTemplate(def.id)
      if (cached) init[def.id] = cached
    }
    return init
  })

  useEffect(() => {
    let cancelled = false
    for (const def of SEATED_NPC_CHARACTER_DEFS) {
      if (seatedNpcTemplates[def.id]) continue
      loadSeatedNpcTemplate(def).then((tpl) => {
        if (cancelled || !tpl) return
        setSeatedNpcTemplates((prev) => (prev[def.id] ? prev : { ...prev, [def.id]: tpl }))
      })
    }
    return () => {
      cancelled = true
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const fleet = sharedFleet
  const fleetRef = useRef<TrafficFleetSlot[]>(sharedFleet)
  useEffect(() => {
    fleetRef.current = sharedFleet
  }, [sharedFleet])
  const officialTemplatesRef = useRef<OfficialTemplateMap>(officialTemplates)
  useEffect(() => {
    officialTemplatesRef.current = officialTemplates
  }, [officialTemplates])

  // Cache exact occupant specs per fleet slot using real official GLB dimensions once loaded
  const slotOccSpecs = useMemo<Map<string, VehicleOccupantSpec>>(() => {
    const map = new Map<string, VehicleOccupantSpec>()
    for (const slot of sharedFleet) {
      const officialTpl = slot.officialKind ? officialTemplates[slot.officialKind] : undefined
      if (officialTpl) {
        const [w, h, l] = officialTpl.rig.stats.dimensionsM
        if (l > 0.5 && w > 0.3 && h > 0.5) {
          map.set(slot.key, getVehicleOccupantSpec(slot.active.name, l, w, h))
          continue
        }
      }
      map.set(slot.key, getVehicleOccupantSpec(slot.active.name, slot.active.length, slot.active.width, slot.active.height))
    }
    return map
  }, [sharedFleet, officialTemplates])
  const slotOccSpecsRef = useRef<Map<string, VehicleOccupantSpec>>(slotOccSpecs)
  useEffect(() => {
    slotOccSpecsRef.current = slotOccSpecs
  }, [slotOccSpecs])

  const targetCars = computeTargetTrafficCount(trafficDensity, timeOfDay)
  const spawnCounterRef = useRef(0)
  const failCounterRef = useRef(0)
  const runtimeErrLoggedRef = useRef(false)

  const cars = useMemo<AiCar[]>(() => {
    if (!enabled || graph.drivableEdgeIds.length === 0) {
      osmWorld.trafficStats.enabled = enabled
      osmWorld.trafficStats.status = enabled ? 'Error' : 'Disabled'
      osmWorld.trafficStats.lastError = enabled ? 'No drivable OSM edges in road graph' : ''
      return []
    }
    const baseFleet = fleetRef.current
    if (baseFleet.length === 0) return []
    const rng = seededRng(202607)
    const usedEdges = new Map<number, number>()
    const list: AiCar[] = []

    const px = osmWorld.playerX
    const pz = osmWorld.playerZ
    const corridorEdges = findCorridorEdges(graph, px, pz, 18, true)

    for (let i = 0; i < targetCars; i++) {
      const rigIndex = i % baseFleet.length
      const rig = baseFleet[rigIndex].active
      const isBus = rig.name.toLowerCase().includes('bus')
      const spec = getVehicleOccupantSpec(rig.name, rig.length, rig.width, rig.height)

      let eid = -1
      if (i < 16 && corridorEdges.length > 0) {
        // First 16 vehicles populate the player's own road & immediate connected junctions!
        eid = corridorEdges[i % corridorEdges.length]
      } else {
        const ringRoll = (i - 16) / Math.max(1, targetCars - 16)
        const minR = ringRoll < 0.45 ? 18 : ringRoll < 0.8 ? 115 : 230
        const maxR = ringRoll < 0.45 ? 165 : ringRoll < 0.8 ? 290 : 440
        eid = findSpreadSpawnEdge(graph, px, pz, minR, maxR, usedEdges, rng, isBus || i % 4 !== 0)
      }
      const edge = graph.edges[eid]
      if (!edge) {
        failCounterRef.current++
        continue
      }
      const edgeSlot = usedEdges.get(eid) ?? 0
      usedEdges.set(eid, edgeSlot + 1)

      const t = (0.08 + rng() * 0.8 + edgeSlot * 0.29) % 0.86 + 0.07
      const pose = sampleOsmEdgeLanePose(edge, graph, t)
      if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.z)) {
        failCounterRef.current++
        continue
      }

      const paxCount = Math.min(
        spec.passengerSeats.length,
        isBus
          ? 2 + Math.floor(rng() * Math.max(1, spec.maxAiPassengers - 1))
          : spec.vehicleClass === 'taxi'
            ? 1 + Math.floor(rng() * Math.max(1, spec.maxAiPassengers))
            : spec.maxAiPassengers > 0
              ? Math.floor(rng() * (spec.maxAiPassengers + 1))
              : 0,
      )
      const occAssignments = assignUniqueVehicleOccupants(spec.vehicleClass, paxCount, i * 97 + 13)
      const busRouteIdx = i % Math.max(1, BUS_ROUTES.length)
      const catForMass =
        spec.vehicleClass === 'scooter' || spec.vehicleClass === 'motorcycle'
          ? 'bike'
          : spec.vehicleClass === 'auto'
            ? 'auto'
            : spec.vehicleClass === 'minibus' || spec.vehicleClass === 'citybus' || spec.vehicleClass === 'coach'
              ? 'bus'
              : 'car'
      const mass = estimateVehicleMass(catForMass, rig.length, rig.name)
      list.push({
        id: i,
        rigIndex,
        isBus,
        busRouteIdx,
        busStopIdx: i % Math.max(1, BUS_ROUTES[busRouteIdx]?.stops.length ?? 1),
        edgeId: eid,
        t,
        speed: Math.max(4.0, edge.speedLimitMs * (0.58 + rng() * 0.26)),
        targetSpeed: edge.speedLimitMs * 0.8,
        laneExtra: (rng() - 0.5) * 0.35,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        heading: pose.heading,
        steerAngle: 0,
        wheelRot: 0,
        radius: Math.max(1.2, Math.min(3.8, rig.length * 0.38)),
        halfLength: Math.max(0.85, rig.length * 0.48),
        halfWidth: Math.max(0.45, rig.width * 0.48),
        height: Math.max(1.1, rig.height),
        mass,
        yawRate: 0,
        recoilX: 0,
        recoilZ: 0,
        recoilVx: 0,
        recoilVz: 0,
        crashTimer: 0,
        bouncePitch: 0,
        bounceRoll: 0,
        bounceVelP: 0,
        bounceVelR: 0,
        damage: 0,
        spec,
        driverOcc: occAssignments.driver,
        paxOccs: occAssignments.passengers,
        paxCount,
        seed: i * 97 + 13,
        stuckSec: 0,
        overtakeOffset: 0,
        dynamics: getVehicleDynamics(rig.name),
        cruiseFactor: 0.82 + rng() * 0.26,
        nextEdgeId: -1,
      })
      spawnCounterRef.current++
    }

    osmWorld.trafficStats.enabled = true
    osmWorld.trafficStats.spawnedTotal = spawnCounterRef.current
    osmWorld.trafficStats.failedSpawns = failCounterRef.current
    osmWorld.trafficStats.targetCount = targetCars
    osmWorld.trafficStats.status = list.length > 0 ? 'Active' : 'Error'
    return list
  }, [enabled, graph, targetCars])

  // Zero-GC pooled rigid-body physics descriptors for nearby AI cars published into trafficBus
  const aiPhysPoolRef = useRef<VehiclePhysicsBody[]>([])
  const tickRef = useRef(0)

  const carRefs = useRef<Array<Group | null>>([])
  const carWheelRefs = useRef<Array<Array<Mesh | null>>>([])
  const carOfficialWheelRefs = useRef<Array<ClonedOfficialWheelRef[] | null>>([])
  const carOccGroupRefs = useRef<Array<Group | null>>([])
  const carOccRefs = useRef<Array<Array<MountedVehicleOccupant | null>>>([])
  const occTimeRef = useRef(0)
  const rngRef = useRef(seededRng(424242))
  const lastCenterRef = useRef<[number, number]>([osmWorld.playerX, osmWorld.playerZ])
  const diagTimerRef = useRef(0)
  const replenishTimerRef = useRef(0)

  // Clean up unused pooled refs & physics bodies immediately when traffic count shrinks
  useEffect(() => {
    carRefs.current.length = cars.length
    carWheelRefs.current.length = cars.length
    carOfficialWheelRefs.current.length = cars.length
    carOccGroupRefs.current.length = cars.length
    carOccRefs.current.length = cars.length
    aiPhysPoolRef.current.length = cars.length
    osmWorld.aiVehicles.length = cars.length
  }, [cars.length])

  useEffect(() => {
    return () => {
      osmWorld.aiVehicles.length = 0
      trafficBus.aiBodies.length = 0
      trafficBus.spatialHash.clear()
      osmWorld.trafficStats.activeCount = 0
      osmWorld.trafficStats.visibleCount = 0
      osmWorld.trafficStats.movingCount = 0
    }
  }, [])

  useFrame(({ camera }, raw) => {
    osmWorld.trafficStats.frameTicks++
    tickRef.current++
    if (!enabled) {
      osmWorld.aiVehicles.length = 0
      trafficBus.aiBodies.length = 0
      trafficBus.spatialHash.clear()
      osmWorld.trafficStats.enabled = false
      osmWorld.trafficStats.status = 'Disabled'
      osmWorld.trafficStats.activeCount = 0
      osmWorld.trafficStats.visibleCount = 0
      osmWorld.trafficStats.corridorCount = 0
      osmWorld.trafficStats.movingCount = 0
      return
    }
    try {
      const dt = Math.min(raw, 0.05)
      occTimeRef.current += dt
      const px = osmWorld.playerX
      const pz = osmWorld.playerZ
      const rng = rngRef.current
      const peds = pedPositionsRef.current
      const frameTick = tickRef.current
      camera.getWorldDirection(_camDirScratch)
      const camFlen = Math.hypot(_camDirScratch.x, _camDirScratch.z) || 1
      const camFx = _camDirScratch.x / camFlen
      const camFz = _camDirScratch.z / camFlen

      // Rebuild shared spatialHash ONCE per frame with zero GC (ONLY nearby AI & parked cars within 95m!)
      trafficBus.spatialHash.clear()
      trafficBus.aiBodies.length = 0
      const parkedBodies = (osmWorld as unknown as { parkedBodies?: VehiclePhysicsBody[] }).parkedBodies
      if (parkedBodies) {
        for (let pi = 0; pi < parkedBodies.length; pi++) {
          const pb = parkedBodies[pi]
          const dx = pb.x - px
          const dz = pb.z - pz
          if (dx * dx + dz * dz <= 95 * 95) {
            trafficBus.aiBodies.push(pb)
            trafficBus.spatialHash.insert(pb)
          }
        }
      }
      const cowBodies = (osmWorld as unknown as { cowBodies?: VehiclePhysicsBody[] }).cowBodies
      if (cowBodies) {
        for (let ci = 0; ci < cowBodies.length; ci++) {
          const cb = cowBodies[ci]
          const dx = cb.x - px
          const dz = cb.z - pz
          if (dx * dx + dz * dz <= 95 * 95) {
            trafficBus.aiBodies.push(cb)
            trafficBus.spatialHash.insert(cb)
          }
        }
      }

      const jumpDist = Math.hypot(px - lastCenterRef.current[0], pz - lastCenterRef.current[1])
      const forceReseedClose = jumpDist > 140
      let corridorEdges: number[] | null = null
      if (forceReseedClose) {
        lastCenterRef.current = [px, pz]
        corridorEdges = findCorridorEdges(graph, px, pz, 18, true)
      }

      const buf = osmWorld.aiVehicles
      buf.length = cars.length
      const usedEdges = forceReseedClose ? new Map<number, number>() : null

      let activeCount = 0
      let visibleCount = 0
      let corridorCount = 0
      let movingCount = 0

      for (let i = 0; i < cars.length; i++) {
        const c = cars[i]
        const slot = fleetRef.current[c.rigIndex]
        const activeRig = slot?.active
        // Strictly skip slots whose real GLB is not loaded yet (no invisible physics or box fallbacks).
        if (!activeRig || !isSlotGlbReady(slot, officialTemplatesRef.current)) {
          const unloadedGrp = carRefs.current[i]
          if (unloadedGrp) unloadedGrp.visible = false
          continue
        }

        const edge = graph.edges[c.edgeId]
        const invalidPos = !edge || !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)

        const cDist = Math.hypot(c.x - px, c.z - pz)
        const cDotCam = (c.x - px) * camFx + (c.z - pz) * camFz
        const tooFarToKeep = cDist > 540 || (cDist > 475 && cDotCam < 0.2 * cDist)

        if (invalidPos || forceReseedClose || tooFarToKeep) {
          const requireHiddenSpawn = !forceReseedClose && !invalidPos
          let placed = false
          if (forceReseedClose && corridorEdges && corridorEdges.length > 0 && i < 16) {
            const nextEid = corridorEdges[i % corridorEdges.length]
            placed = placeCarOnEdge(c, nextEid, graph, px, pz, rng, usedEdges?.get(nextEid) ?? 0, cars, i, camFx, camFz, false)
          } else {
            const edgeMap = usedEdges ?? _reusedEdgeMap
            if (!usedEdges) edgeMap.clear()
            for (let tryR = 0; tryR < 4 && !placed; tryR++) {
              const nextMinR = requireHiddenSpawn ? 78 + tryR * 28 : 22
              const nextMaxR = requireHiddenSpawn ? 280 + tryR * 45 : 340
              const nextEid = findSpreadSpawnEdge(graph, px, pz, nextMinR, nextMaxR, edgeMap, rng, c.isBus || rng() < 0.72)
              edgeMap.set(nextEid, (edgeMap.get(nextEid) ?? 0) + 1)
              placed = placeCarOnEdge(
                c,
                nextEid,
                graph,
                px,
                pz,
                rng,
                edgeMap.get(nextEid) ?? 0,
                cars,
                i,
                camFx,
                camFz,
                requireHiddenSpawn,
              )
            }
          }
          if (placed) {
            c.recoilX = 0; c.recoilZ = 0; c.recoilVx = 0; c.recoilVz = 0; c.yawRate = 0; c.crashTimer = 0
            spawnCounterRef.current++
          } else if (invalidPos) {
            failCounterRef.current++
            continue
          }
        }

        // Drain exact mass-weighted player crash impulse onto this AI vehicle!
        const fbKey = `ai_osm_${c.id}`
        const fb = trafficBus.pendingAiImpacts.get(fbKey)
        if (fb) {
          trafficBus.pendingAiImpacts.delete(fbKey)
          const invWeight = Math.min(1.8, Math.max(0.25, 1100 / Math.max(120, c.mass)))
          c.recoilX = Math.max(-2.6, Math.min(2.6, c.recoilX + fb.sepX))
          c.recoilZ = Math.max(-2.6, Math.min(2.6, c.recoilZ + fb.sepZ))
          c.recoilVx = Math.max(-9.5, Math.min(9.5, c.recoilVx + fb.dvx))
          c.recoilVz = Math.max(-9.5, Math.min(9.5, c.recoilVz + fb.dvz))
          const projFwd = fb.dvx * Math.sin(c.heading) + fb.dvz * Math.cos(c.heading)
          c.speed = Math.max(-4.5, Math.min(16, c.speed + projFwd * 0.75))
          c.yawRate = Math.max(-2.6, Math.min(2.6, c.yawRate + fb.dYawRate))
          c.damage = Math.min(100, c.damage + fb.damageDelta)
          const impactMag = Math.hypot(fb.dvx, fb.dvz)
          c.crashTimer = Math.max(c.crashTimer, Math.min(4.8, 1.4 + impactMag * 0.35 + fb.damageDelta * 0.08))
          c.bounceVelP += Math.min(2.6, (0.6 + impactMag * 0.25) * invWeight) * (projFwd >= 0 ? -1 : 1)
          c.bounceVelR += Math.min(2.8, (0.5 + impactMag * 0.24) * invWeight) * (fb.dYawRate >= 0 ? 1 : -1)
        }

        // Update damped AI suspension reaction after impact (never bounces wildly)
        if (Math.abs(c.bouncePitch) > 0.001 || Math.abs(c.bounceVelP) > 0.001) {
          c.bounceVelP += (-36 * c.bouncePitch - 7.5 * c.bounceVelP) * dt
          c.bouncePitch = Math.max(-0.18, Math.min(0.18, c.bouncePitch + c.bounceVelP * dt))
        }
        if (Math.abs(c.bounceRoll) > 0.001 || Math.abs(c.bounceVelR) > 0.001) {
          c.bounceVelR += (-32 * c.bounceRoll - 6.8 * c.bounceVelR) * dt
          c.bounceRoll = Math.max(-0.22, Math.min(0.22, c.bounceRoll + c.bounceVelR * dt))
        }

        // Fast distance-tiered update scheduling:
        // < 80m = every frame, 80-140m = alternate frames, > 140m = every 3rd frame (lightweight distant traffic!)
        const distSq = (c.x - px) * (c.x - px) + (c.z - pz) * (c.z - pz)
        const isMid = distSq > 80 * 80 && distSq <= 140 * 140
        const isDistant = distSq > 140 * 140
        const skipHeavy = (isDistant && ((i + frameTick) % 3) !== 0) || (isMid && ((i + frameTick) & 1) === 1)
        const effDt = isDistant ? Math.min(0.14, dt * 3) : isMid ? Math.min(0.1, dt * 2) : dt

        const activeEdge = graph.edges[c.edgeId]
        if (!activeEdge) continue
        const dyn = c.dynamics
        const zoneFactor = isDistant ? 1.0 : getZoneTrafficFactor(c.x, c.z)
        const baseCap = dyn.kind === 'truck' ? 9.8 : dyn.kind === 'bus' ? 10.6 : dyn.kind === 'bike' ? 13.8 : 14.5
        let desired = Math.min(
          baseCap,
          activeEdge.speedLimitMs * c.cruiseFactor * (zoneFactor > 1.25 ? 0.72 : 0.94),
        )

        // Crash emergency braking & gradual recovery
        if (c.crashTimer > 0) {
          c.crashTimer = Math.max(0, c.crashTimer - dt)
          desired = 0
        }

        // Pre-select upcoming edge cleanly so vehicles brake realistically for sharp junction turns
        const endNode = graph.nodes[activeEdge.to]
        const distToEnd = (1 - c.t) * activeEdge.length
        if (c.nextEdgeId < 0 && c.t > 0.62) {
          const preNext = pickNextOsmEdge(activeEdge, graph, rng)
          if (preNext) c.nextEdgeId = preNext.id
        }
        if (c.nextEdgeId >= 0 && distToEnd < 18) {
          const nxt = graph.edges[c.nextEdgeId]
          if (nxt) {
            const turnDot = Math.sin(activeEdge.heading) * Math.sin(nxt.heading) + Math.cos(activeEdge.heading) * Math.cos(nxt.heading)
            if (turnDot < 0.76) {
              desired = Math.min(desired, dyn.turnSpeedMps * (turnDot < 0.2 ? 0.78 : 0.92))
            }
          }
        }

        // 1. Physics-based traffic signal stopping (smooth deceleration to stop line)
        const sig = endNode ? graph.signalByNode.get(endNode.id) : undefined
        let stoppedAtSignal = false
        if (sig && distToEnd > 1.5 && distToEnd < 32) {
          const aspect = getSignalAspectForHeading(sig, osmWorld.elapsedSec, activeEdge.heading)
          if (aspect === 'red' || (aspect === 'yellow' && distToEnd > 8.0)) {
            const sigTarget = computeSignalApproachSpeed(distToEnd, 6.2, desired, dyn.brakeMps2)
            desired = Math.min(desired, sigTarget)
            stoppedAtSignal = distToEnd < 10.5 && sigTarget < 0.9
          }
        }

        // 2. Player yielding, pedestrian awareness & safe car-following/overtaking
        const fwdX = Math.sin(c.heading)
        const fwdZ = Math.cos(c.heading)
        const dPlayerX = px - c.x
        const dPlayerZ = pz - c.z
        const pDistSq = dPlayerX * dPlayerX + dPlayerZ * dPlayerZ
        if (pDistSq < 18 * 18) {
          const pFwd = dPlayerX * fwdX + dPlayerZ * fwdZ
          const pLat = Math.abs(dPlayerX * fwdZ - dPlayerZ * fwdX)
          if (pFwd > 0 && pFwd < c.radius + 9.0 && pLat < 2.55) {
            desired = Math.min(desired, pFwd < c.radius + 4.2 ? 0 : 2.8)
          }
        }

        if (!skipHeavy && pDistSq < 170 * 170) {
          for (let pi = 0; pi < peds.length; pi++) {
            const ped = peds[pi]
            if (!ped) continue
            const dx = ped.x - c.x
            const dz = ped.z - c.z
            if (dx * dx + dz * dz > 13 * 13) continue
            const fwd = dx * fwdX + dz * fwdZ
            const lat = Math.abs(dx * fwdZ - dz * fwdX)
            if (fwd > 0 && fwd < c.radius + 5.5 && lat < 1.95) {
              desired = Math.min(desired, fwd < c.radius + 2.8 ? 0 : 1.6)
            }
          }
        }

        let wantsOvertake = false
        let overtakeBlocked = false
        if (!skipHeavy) {
          for (let j = 0; j < cars.length; j++) {
            if (i === j) continue
            const other = cars[j]
            if (!other) continue
            const dx = other.x - c.x
            const dz = other.z - c.z
            if (dx * dx + dz * dz > 26 * 26) continue
            const fwd = dx * fwdX + dz * fwdZ
            const lat = Math.abs(dx * fwdZ - dz * fwdX)
            const minGap = c.halfLength + other.halfLength + 3.2 + Math.max(0, c.speed * 0.85)
            if (fwd > 0 && fwd < minGap + 11 && lat < c.halfWidth + other.halfWidth + 0.65) {
              if (fwd < minGap * 0.88) {
                desired = 0
              } else {
                const headwayFactor = Math.max(0, Math.min(1, (fwd - minGap * 0.88) / Math.max(2, minGap * 0.55)))
                desired = Math.min(desired, other.speed * (0.85 + 0.15 * headwayFactor))
                const canPass =
                  !stoppedAtSignal &&
                  !c.isBus &&
                  dyn.kind !== 'truck' &&
                  (dyn.nimblePass ? activeEdge.width >= 6.8 : activeEdge.width >= 9.0) &&
                  other.speed < desired - 2.2
                if (canPass) wantsOvertake = true
              }
            }
            if (Math.abs(fwd) < c.halfLength + other.halfLength + 4.8 && lat >= 1.55 && lat < 4.5) {
              overtakeBlocked = true
            }
          }

          // Also avoid driving straight through nearby parked vehicles!
          if (parkedBodies && pDistSq < 150 * 150) {
            for (let pi = 0; pi < parkedBodies.length; pi++) {
              const pb = parkedBodies[pi]
              const dx = pb.x - c.x
              const dz = pb.z - c.z
              if (dx * dx + dz * dz > 16 * 16) continue
              const fwd = dx * fwdX + dz * fwdZ
              const lat = Math.abs(dx * fwdZ - dz * fwdX)
              if (fwd > 0 && fwd < c.halfLength + pb.halfLength + 3.6 && lat < c.halfWidth + pb.halfWidth + 0.55) {
                desired = Math.min(desired, fwd < c.halfLength + pb.halfLength + 1.5 ? 0 : 2.8)
                if (!stoppedAtSignal && !c.isBus && dyn.kind !== 'truck') wantsOvertake = true
              }
            }
          }

          // Slow down & brake naturally for nearby brown cows near the carriageway
          if (cowBodies && pDistSq < 130 * 130) {
            for (let ci = 0; ci < cowBodies.length; ci++) {
              const cb = cowBodies[ci]
              const dx = cb.x - c.x
              const dz = cb.z - c.z
              if (dx * dx + dz * dz > 18 * 18) continue
              const fwd = dx * fwdX + dz * fwdZ
              const lat = Math.abs(dx * fwdZ - dz * fwdX)
              if (fwd > 0 && fwd < c.halfLength + cb.halfLength + 4.8 && lat < c.halfWidth + cb.halfWidth + 1.1) {
                desired = Math.min(desired, fwd < c.halfLength + cb.halfLength + 2.2 ? 0 : 2.1)
                if (!stoppedAtSignal && !c.isBus && dyn.kind !== 'truck') wantsOvertake = true
              }
            }
          }

          // Android-friendly distance LOD & live steering/idle animation for seated NPC GLB occupants
          const occGrp = carOccGroupRefs.current[i]
          const showOcc = dist <= 135 && (dist < 22 || dotCam > -0.2 * dist)
          if (occGrp) occGrp.visible = showOcc
          if (showOcc) {
            const occList = carOccRefs.current[i]
            const shouldTick = dist <= 55 || (tickRef.current + i) % 3 === 0
            if (occList && shouldTick) {
              const slotKey = fleetRef.current[c.rigIndex]?.key
              const effSpec = (slotKey ? slotOccSpecsRef.current.get(slotKey) : undefined) ?? c.spec
              for (let oi = 0; oi < occList.length; oi++) {
                const entry = occList[oi]
                if (!entry) continue
                updateSeatedNpcPose(entry.rig, {
                  seat: entry.seat,
                  steering: effSpec.steering,
                  isOpenTwoWheeler: effSpec.isOpenTwoWheeler,
                  interiorFloorY: effSpec.windowSpec.interiorFloorY,
                  roofInnerY: effSpec.windowSpec.roofInnerY,
                  timeSec: occTimeRef.current,
                  seed: entry.seed,
                  steerAngle: c.steerAngle,
                  speedMps: c.speed,
                  yawRate: c.yawRate,
                })
              }
            }
          }
        }

        const overtakeShift = dyn.kind === 'bike' ? -1.15 : -1.45
        const targetOvertake = wantsOvertake && !overtakeBlocked ? overtakeShift : 0
        c.overtakeOffset += (targetOvertake - c.overtakeOffset) * Math.min(1, dt * (dyn.nimblePass ? 2.8 : 2.0))

        // Realistic asymmetric acceleration & braking per vehicle class
        const maxAccel = c.crashTimer > 0 ? dyn.brakeMps2 * 1.6 : desired < c.speed ? dyn.brakeMps2 : dyn.accelMps2
        const dv = desired - c.speed
        const maxDv = maxAccel * dt
        c.speed += Math.max(-maxDv, Math.min(maxDv, dv))
        if (Math.abs(c.speed) < 0.04) c.speed = 0

        if (c.speed < 0.25 && !stoppedAtSignal && c.crashTimer <= 0) {
          c.stuckSec += dt
          if (c.stuckSec > 6.5) {
            // NEVER pop/vanish in front of the player! Only recycle when hidden outside view.
            const isVisibleFront = cDist < 120 && cDotCam > 0.15 * cDist
            if (isVisibleFront) {
              c.overtakeOffset = c.overtakeOffset < -0.2 ? 0.6 : -1.1
              c.stuckSec = 3.5
            } else {
              _reusedEdgeMap.clear()
              const respawnEid = findSpreadSpawnEdge(graph, px, pz, 80, 300, _reusedEdgeMap, rng, true)
              if (placeCarOnEdge(c, respawnEid, graph, px, pz, rng, i, cars, i, camFx, camFz, true)) {
                c.recoilX = 0; c.recoilZ = 0; c.recoilVx = 0; c.recoilVz = 0; c.yawRate = 0
                spawnCounterRef.current++
              }
            }
          }
        } else {
          c.stuckSec = 0
        }

        if (!skipHeavy) {
          const stepT = (c.speed * effDt) / Math.max(1.5, activeEdge.length)
          c.t += stepT
          if (c.t >= 1) {
            let next = (c.nextEdgeId >= 0 ? graph.edges[c.nextEdgeId] : undefined) ?? pickNextOsmEdge(activeEdge, graph, rng)
            c.nextEdgeId = -1
            if (c.isBus && endNode && BUS_ROUTES[c.busRouteIdx]) {
              const r = BUS_ROUTES[c.busRouteIdx]
              const goalStop = r.stops[c.busStopIdx % r.stops.length]
              if (goalStop && Math.hypot(endNode.x - goalStop.at[0], endNode.z - goalStop.at[1]) < 90) {
                c.busStopIdx = (c.busStopIdx + 1) % r.stops.length
              }
              const outIds = endNode.outEdges ?? []
              let bestDist = Infinity
              let bestEdge = next
              if (goalStop) {
                for (const outId of outIds) {
                  const oe = graph.edges[outId]
                  if (!oe || !oe.inMainComp || oe.to === activeEdge.from) continue
                  const toN = graph.nodes[oe.to]
                  if (!toN) continue
                  const d = Math.hypot(toN.x - goalStop.at[0], toN.z - goalStop.at[1])
                  if (d < bestDist) {
                    bestDist = d
                    bestEdge = oe
                  }
                }
              }
              if (bestEdge) next = bestEdge
            }
            if (next) {
              c.edgeId = next.id
              c.t = 0.02
            } else {
              // Dead-end edge: recycle invisibly onto an off-screen road edge
              _reusedEdgeMap.clear()
              const fallbackEid = findSpreadSpawnEdge(graph, px, pz, 80, 310, _reusedEdgeMap, rng, true)
              if (placeCarOnEdge(c, fallbackEid, graph, px, pz, rng, i, cars, i, camFx, camFz, true)) {
                spawnCounterRef.current++
              } else {
                c.t = 0.96
                c.speed = 0
              }
            }
          } else if (c.t < 0) {
            c.t = 0
          }
        }

        // Integrate & smoothly decay crash recoil offset + yaw wobble (prevents teleporting or flying!)
        if (Math.abs(c.recoilVx) > 0.01 || Math.abs(c.recoilVz) > 0.01) {
          c.recoilX = Math.max(-3.0, Math.min(3.0, c.recoilX + c.recoilVx * dt))
          c.recoilZ = Math.max(-3.0, Math.min(3.0, c.recoilZ + c.recoilVz * dt))
          const damp = Math.exp(-5.2 * dt)
          c.recoilVx *= damp
          c.recoilVz *= damp
        }
        if (c.crashTimer <= 0 && (Math.abs(c.recoilX) > 0.005 || Math.abs(c.recoilZ) > 0.005)) {
          const recDamp = Math.exp(-1.4 * dt)
          c.recoilX *= recDamp
          c.recoilZ *= recDamp
        }

        const finalEdge = graph.edges[c.edgeId]
        if (!finalEdge) continue
        if (!skipHeavy) {
          const laneCount: 1 | 2 = finalEdge.width >= 9.0 ? 2 : 1
          const clampedOffset = clampLaneOffset(c.laneExtra + c.overtakeOffset, finalEdge.width, c.halfWidth * 2, laneCount)
          const pose = sampleOsmEdgeLanePose(finalEdge, graph, c.t, clampedOffset)
          if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.z)) continue
          c.x = pose.x + c.recoilX
          c.y = pose.y
          c.z = pose.z + c.recoilZ
          let diff = pose.heading - c.heading
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          if (Math.abs(c.yawRate) > 0.02) {
            c.heading += c.yawRate * dt * 0.65
            c.yawRate *= Math.exp(-3.8 * dt)
          } else {
            c.heading += diff * Math.min(1, effDt * 8.0)
          }
          const steerTarget = Math.max(-0.45, Math.min(0.45, diff * 1.45))
          c.steerAngle += (steerTarget - c.steerAngle) * Math.min(1, effDt * 8.0)
        }
        if (Math.abs(c.speed) >= 0.03) {
          c.wheelRot += c.speed * dt * 2.2
        }

        const dist = Math.hypot(c.x - px, c.z - pz)
        const vis = dist <= 520

        // Publish pooled VehiclePhysicsBody into trafficBus ONLY within 95m (player + nearby physics only!)
        if (dist <= 95) {
          let pb = aiPhysPoolRef.current[i]
          if (!pb) {
            pb = {
              id: fbKey,
              x: c.x, y: c.y, z: c.z,
              yaw: c.heading,
              vx: 0, vz: 0,
              yawRate: 0,
              halfLength: c.halfLength,
              halfWidth: c.halfWidth,
              height: c.height,
              mass: c.mass,
            }
            aiPhysPoolRef.current[i] = pb
          }
          pb.x = c.x
          pb.y = c.y
          pb.z = c.z
          pb.yaw = c.heading
          pb.vx = Math.sin(c.heading) * c.speed + c.recoilVx
          pb.vz = Math.cos(c.heading) * c.speed + c.recoilVz
          pb.yawRate = c.yawRate
          pb.halfLength = c.halfLength
          pb.halfWidth = c.halfWidth
          pb.height = c.height
          pb.mass = c.mass
          pb.damage = c.damage
          pb.stalled = c.crashTimer > 0.2
          trafficBus.aiBodies.push(pb)
          trafficBus.spatialHash.insert(pb)
        }

        const grp = carRefs.current[i]
        if (grp) {
          grp.position.set(c.x, c.y, c.z)
          grp.rotation.set(c.bouncePitch, c.heading, c.bounceRoll, 'YXZ')
          grp.visible = vis
        }
        if (vis) {
          activeCount++
          if (dist <= 180) visibleCount++
          if (dist <= 120) corridorCount++
          if (c.speed > 0.2) movingCount++
          // Skip off-screen & distant wheel matrix writes (wheels spin crisply within 95m in view!)
          const dotCam = (c.x - px) * camFx + (c.z - pz) * camFz
          const inFrontOrClose = dist < 24 || dotCam > -0.15 * dist
          if (dist <= 95 && inFrontOrClose) {
            const officialW = carOfficialWheelRefs.current[i]
            if (officialW && officialW.length > 0) {
              const moving = Math.abs(c.speed) >= 0.03 && dt > 0
              for (let wi = 0; wi < officialW.length; wi++) {
                const w = officialW[wi]
                w.steerPivot.rotation.y = w.isFront ? c.steerAngle : 0
                if (moving) {
                  w.spinRad += (c.speed * dt) / Math.max(0.12, w.radius)
                }
                w.spinPivot.rotation.x = w.spinRad
              }
            } else {
              const wList = carWheelRefs.current[i]
              if (wList) {
                for (let wi = 0; wi < wList.length; wi++) {
                  const wm = wList[wi]
                  if (wm) wm.rotation.x = c.wheelRot
                }
              }
            }
          }
        }

        // Reuse pooled object slot in osmWorld.aiVehicles (zero GC!)
        let slotBuf = buf[i]
        if (!slotBuf) {
          slotBuf = { x: c.x, y: c.y, z: c.z, h: c.heading, radius: c.radius, speed: c.speed }
          buf[i] = slotBuf
        } else {
          slotBuf.x = c.x
          slotBuf.y = c.y
          slotBuf.z = c.z
          slotBuf.h = c.heading
          slotBuf.radius = c.radius
          slotBuf.speed = c.speed
        }
      }

      // Seamless off-screen corridor replenishment: only recycle far off-screen cars onto road spots outside the player's view!
      replenishTimerRef.current += dt
      if (replenishTimerRef.current >= 2.2) {
        replenishTimerRef.current = 0
        const desiredNear = Math.min(cars.length, Math.min(10, Math.ceil(cars.length * 0.78)))
        if (visibleCount < desiredNear && cars.length > 0) {
          const nearCorridor = findCorridorEdges(graph, px, pz, 24, true)
          if (nearCorridor.length > 0) {
            let needed = Math.min(3, desiredNear - visibleCount)
            for (let idx = 0; idx < cars.length && needed > 0; idx++) {
              const car = cars[idx]
              const carDist = Math.hypot(car.x - px, car.z - pz)
              const carDot = (car.x - px) * camFx + (car.z - pz) * camFz
              // Only recycle cars already far away AND outside the player's forward view
              if (carDist < 260 || (carDist < 360 && carDot > 0.1 * carDist)) continue
              for (let ei = 0; ei < nearCorridor.length; ei++) {
                const eid = nearCorridor[(idx + ei) % nearCorridor.length]
                if (placeCarOnEdge(car, eid, graph, px, pz, rng, idx + ei, cars, idx, camFx, camFz, true)) {
                  car.recoilX = 0; car.recoilZ = 0; car.recoilVx = 0; car.recoilVz = 0; car.yawRate = 0; car.crashTimer = 0
                  spawnCounterRef.current++
                  needed--
                  break
                }
              }
            }
          }
        }
      }

      // Publish live diagnostics ~4x per second (zero React re-renders!)
      diagTimerRef.current += dt
      if (diagTimerRef.current >= 0.25) {
        diagTimerRef.current = 0
        const stats = osmWorld.trafficStats
        stats.enabled = true
        stats.status = activeCount > 0 ? 'Active' : 'Initializing'
        stats.activeCount = activeCount
        stats.visibleCount = visibleCount
        stats.corridorCount = corridorCount
        stats.movingCount = movingCount
        stats.targetCount = targetCars
        stats.spawnedTotal = spawnCounterRef.current
        stats.failedSpawns = failCounterRef.current
        const loadedCount = fleetRef.current.filter((s) =>
          s.officialKind ? !!officialTemplatesRef.current[s.officialKind] : s.glbLoaded,
        ).length
        stats.loadedGlbModels = loadedCount
        stats.fallbackModels = 0
        stats.failedGlbModels = fleetRef.current.filter((s) => s.glbFailed).length
        stats.playerX = px
        stats.playerZ = pz
        if (typeof window !== 'undefined') {
          ;(window as unknown as Record<string, unknown>).__RAPID_TAXI_TRAFFIC_STATS__ = { ...stats }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      osmWorld.trafficStats.status = 'Error'
      osmWorld.trafficStats.lastError = `useFrame: ${msg}`
      if (!runtimeErrLoggedRef.current) {
        runtimeErrLoggedRef.current = true
        console.error('[AiTraffic] useFrame runtime error:', err)
      }
    }
  })

  if (!enabled) return null

  return (
    <group name="osm_ai_vehicles">
      {cars.map((c, idx) => {
        const slot = fleet[c.rigIndex]
        const rig = slot?.active
        const officialTpl = slot?.officialKind ? officialTemplates[slot.officialKind] : undefined
        const glbRigReady = !!slot && !slot.officialKind && slot.glbLoaded && !!rig && rig.bodyParts.length > 0
        if (!slot || (!officialTpl && !glbRigReady)) return null
        const slotSpec = slotOccSpecs.get(slot.key) ?? c.spec
        const drvTpl = seatedNpcTemplates[c.driverOcc.charId]
        return (
          <group
            key={c.id}
            name={`ai_vehicle_${c.id}_${slot.key}`}
            position={[c.x, c.y, c.z]}
            rotation={[0, c.heading, 0]}
            frustumCulled={true}
            ref={(el) => {
              carRefs.current[idx] = el
            }}
          >
            {officialTpl ? (
              <OfficialGlbVehicleVisual
                template={officialTpl}
                onWheelsReady={(w) => {
                  carOfficialWheelRefs.current[idx] = w
                }}
              />
            ) : (
              <>
                {rig.bodyParts.map((part, pi) => (
                  <mesh
                    key={`g-${pi}`}
                    geometry={part.geo}
                    material={part.mat}
                    castShadow={false}
                    receiveShadow
                    frustumCulled={true}
                  />
                ))}
                {rig.wheels.map((w, wi) => (
                  <mesh
                    key={`gw-${wi}`}
                    ref={(el) => {
                      if (!carWheelRefs.current[idx]) carWheelRefs.current[idx] = []
                      carWheelRefs.current[idx][wi] = el
                    }}
                    geometry={w.geo}
                    material={w.mat}
                    position={w.offset}
                    frustumCulled={true}
                  />
                ))}
              </>
            )}
            <group
              name={`ai_occupants_${c.id}`}
              ref={(el) => {
                carOccGroupRefs.current[idx] = el
              }}
            >
              {drvTpl && (
                <NpcGlbSeatedOccupant
                  template={drvTpl}
                  variantIndex={c.driverOcc.variantIndex}
                  seat={slotSpec.driverSeat}
                  spec={slotSpec}
                  seed={c.seed}
                  onReady={(entry) => {
                    if (!carOccRefs.current[idx]) carOccRefs.current[idx] = []
                    carOccRefs.current[idx][0] = entry
                  }}
                />
              )}
              {c.paxOccs.map((po, pi) => {
                const seat = slotSpec.passengerSeats[pi]
                const paxTpl = seatedNpcTemplates[po.charId]
                if (!seat || !paxTpl) return null
                return (
                  <NpcGlbSeatedOccupant
                    key={seat.id}
                    template={paxTpl}
                    variantIndex={po.variantIndex}
                    seat={seat}
                    spec={slotSpec}
                    seed={c.seed + (pi + 1) * 19}
                    onReady={(entry) => {
                      if (!carOccRefs.current[idx]) carOccRefs.current[idx] = []
                      carOccRefs.current[idx][pi + 1] = entry
                    }}
                  />
                )
              })}
            </group>
          </group>
        )
      })}
    </group>
  )
}

/** Pre-allocated scratch object for zero-GC per-frame NPC bone animation. */
const _tmpNpcAnim: NpcAnimParams = {
  state: 'standing',
  speed: 0,
  phase: 0,
  turnRate: 0,
  elapsed: 0,
  seed: 0,
  moveBlend: 0,
  runBlend: 0,
  talkBlend: 0,
}

function wrapAngleRad(a: number): number {
  let d = a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

/**
 * Lightweight GPU-skinned GLB character visual clone sharing template geometry/textures.
 * Disposes only its own Skeleton instance on unmount (shared assets stay cached).
 */
function NpcGlbVisual({
  template,
  variantIndex,
  scale,
  onRigReady,
}: {
  template: NpcCharacterTemplate
  variantIndex: number
  scale: number
  onRigReady: (rig: NpcRigInstance | null) => void
}) {
  const hostRef = useRef<Group | null>(null)
  const shadowAssets = useMemo(() => getNpcContactShadowAssets(), [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const rig = instantiateNpcRig(template, variantIndex)
    rig.root.scale.setScalar(scale)
    host.add(rig.root)
    onRigReady(rig)
    return () => {
      onRigReady(null)
      host.remove(rig.root)
      rig.dispose()
    }
  }, [template, variantIndex, scale, onRigReady])

  return (
    <group ref={hostRef}>
      <mesh
        geometry={shadowAssets.geometry}
        material={shadowAssets.material}
        position={[0, 0.016, 0]}
        renderOrder={1}
        frustumCulled={true}
      />
    </group>
  )
}

/**
 * Sidewalk, Bus-Stop Waiting & Crossing Pedestrian Layer
 * Powered exclusively by the 6 real GLB character models in `/models/npcs/`
 * (zero box/primitive placeholders; characters fade in progressively as GLBs finish loading).
 */
function OsmPedestriansLayer({
  graph,
  npcDensity,
  timeOfDay: _timeOfDay,
  pedPositionsRef,
}: {
  graph: OsmRoadGraph
  npcDensity: number
  timeOfDay: 'Morning' | 'Day' | 'Evening' | 'Night'
  pedPositionsRef: { current: Array<{ x: number; z: number }> }
}) {
  const maxPeds = Math.max(0, Math.min(32, Math.round(Number.isFinite(npcDensity) ? npcDensity : 16)))

  // Progressive non-blocking global GLB loader for all 6 real NPC characters
  const [npcTemplates, setNpcTemplates] = useState<Record<string, NpcCharacterTemplate>>(() => {
    const initial: Record<string, NpcCharacterTemplate> = {}
    for (const def of NPC_CHARACTER_DEFS) {
      const cached = getLoadedNpcTemplate(def.id)
      if (cached) initial[def.id] = cached
    }
    return initial
  })

  useEffect(() => {
    let cancelled = false
    for (const def of NPC_CHARACTER_DEFS) {
      if (npcTemplates[def.id]) continue
      loadNpcTemplate(def).then((tpl) => {
        if (cancelled || !tpl) return
        setNpcTemplates((prev) => (prev[def.id] ? prev : { ...prev, [def.id]: tpl }))
      })
    }
    return () => {
      cancelled = true
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const peds = useMemo<OsmPed[]>(() => {
    if (graph.drivableEdgeIds.length === 0) return []
    const rng = seededRng(884422)
    const out: OsmPed[] = []
    const px = osmWorld.playerX
    const pz = osmWorld.playerZ
    const corridorEdges = findCorridorEdges(graph, px, pz, 12, false)

    // Standing-rig characters look crispest inside static 3-person bus-stop queues
    const standingDefs = NPC_CHARACTER_DEFS.filter((d) => d.poseType === 'standing')
    // Non-repeating shuffled deck over all 6 unique characters for sidewalk diversity
    const deck: number[] = []
    let lastDeckIdx = -1
    const drawNextCharIdx = (): number => {
      if (deck.length === 0) {
        for (let k = 0; k < NPC_CHARACTER_DEFS.length; k++) deck.push(k)
        for (let k = deck.length - 1; k > 0; k--) {
          const j = Math.floor(rng() * (k + 1))
          const tmp = deck[k]
          deck[k] = deck[j]
          deck[j] = tmp
        }
        // Prevent duplicate back-to-back character across deck wraps
        if (deck.length > 1 && deck[deck.length - 1] === lastDeckIdx) {
          const tmp = deck[deck.length - 1]
          deck[deck.length - 1] = deck[0]
          deck[0] = tmp
        }
      }
      const picked = deck.pop()!
      lastDeckIdx = picked
      return picked
    }

    for (let i = 0; i < maxPeds; i++) {
      // Reserve 9 pedestrians as realistic bus-stop waiting groups (3 clusters of 3 distinct characters!)
      const isBusWaiter = i < 9 && corridorEdges.length > 0
      const clusterIdx = Math.floor(i / 3)
      const clusterSlot = i % 3
      let eid = -1
      if (isBusWaiter) {
        eid = corridorEdges[(clusterIdx * 2) % corridorEdges.length]
      } else if (i < 28 && corridorEdges.length > 0) {
        eid = corridorEdges[i % corridorEdges.length]
      } else {
        const closeRing = rng() < 0.65
        eid = findSpawnEdgeNear(graph, px, pz, closeRing ? 0 : 60, closeRing ? 95 : 195, rng, rng() < 0.65, true)
      }
      if (eid < 0) continue
      const edge = graph.edges[eid]
      const a = graph.nodes[edge.from]
      const b = graph.nodes[edge.to]
      if (!edge || !a || !b) continue

      const t = isBusWaiter
        ? Math.min(0.82, Math.max(0.18, 0.35 + (clusterSlot - 1) * (1.25 / Math.max(8, edge.length))))
        : 0.06 + rng() * 0.88
      const sideSign: 1 | -1 = isBusWaiter ? 1 : rng() > 0.5 ? 1 : -1
      const off = edge.width * 0.5 + (isBusWaiter ? 1.25 : 1.05)
      const sidePos = sideSign * off
      const lx = Math.cos(edge.heading) * sidePos
      const lz = -Math.sin(edge.heading) * sidePos

      const def = isBusWaiter
        ? standingDefs[(clusterSlot + clusterIdx) % standingDefs.length]
        : NPC_CHARACTER_DEFS[drawNextCharIdx()]
      const charIdx = Math.max(0, NPC_CHARACTER_DEFS.indexOf(def))

      const roll = rng()
      const state: PedBehavior = isBusWaiter
        ? clusterSlot === 1
          ? 'talking'
          : 'bus_stop'
        : def.preferMoving
          ? roll < 0.72
            ? 'walking'
            : roll < 0.82 && def.poseType !== 'suitcase'
              ? 'running'
              : roll < 0.90
                ? 'crossing'
                : 'standing'
          : roll < 0.58
            ? 'walking'
            : roll < 0.68
              ? 'running'
              : roll < 0.80
                ? 'standing'
                : roll < 0.90
                  ? 'talking'
                  : 'crossing'

      const baseSpeed =
        state === 'running'
          ? 2.4 + rng() * 0.55
          : def.walkSpeed * (0.86 + rng() * 0.28)
      const initHeading = isBusWaiter
        ? Math.atan2(-Math.cos(edge.heading) * sideSign, Math.sin(edge.heading) * sideSign)
        : edge.heading
      const isMovingInit = state === 'walking' || state === 'running' || state === 'crossing'
      const scaleMul = def.baseScale * (0.94 + rng() * 0.11) // realistic height variation (±5.5%)

      out.push({
        id: i,
        edgeId: eid,
        t,
        dir: rng() > 0.5 ? 1 : -1,
        baseSpeed,
        speed: isMovingInit ? baseSpeed : 0,
        sideSign,
        sidePos,
        sideExtra: isBusWaiter ? 0 : (rng() - 0.5) * 0.4,
        archIndex: charIdx,
        charId: def.id,
        tintIdx: Math.floor(rng() * 3),
        scaleMul,
        phase: rng() * Math.PI * 2,
        state,
        stateTimer: isBusWaiter ? 999 : 4 + rng() * 10,
        isBusWaiter,
        moveBlend: isMovingInit ? 1 : 0,
        runBlend: state === 'running' ? 1 : 0,
        talkBlend: state === 'talking' ? 1 : 0,
        turnRate: 0,
        prevHeading: initHeading,
        x: a.x + (b.x - a.x) * t + lx,
        y: edge.y0 + (edge.y1 - edge.y0) * t + 0.16,
        z: a.z + (b.z - a.z) * t + lz,
        heading: initHeading,
      })
    }
    osmWorld.trafficStats.pedCount = out.length
    osmWorld.trafficStats.busStopWaiters = out.filter((p) => p.isBusWaiter).length
    return out
  }, [graph, maxPeds])

  const pedRefs = useRef<Array<Group | null>>([])
  const pedRigsRef = useRef<Array<NpcRigInstance | null>>([])
  const rngRef = useRef(seededRng(717171))
  const lastPedCenterRef = useRef<[number, number]>([osmWorld.playerX, osmWorld.playerZ])
  const pedDiagTimer = useRef(0)
  const pedTickRef = useRef(0)

  // Stable callback cache so NpcGlbVisual never re-instantiates rigs on re-renders
  const rigCallbacks = useMemo(
    () =>
      peds.map((_, idx) => (rig: NpcRigInstance | null) => {
        pedRigsRef.current[idx] = rig
      }),
    [peds],
  )

  useFrame(({ clock }, raw) => {
    try {
      const dt = Math.min(raw, 0.05)
      if (dt <= 0) return
      pedTickRef.current++
      const pedTick = pedTickRef.current
      const elapsed = clock.elapsedTime
      const px = osmWorld.playerX
      const pz = osmWorld.playerZ
      const rng = rngRef.current
      const forceReseed = Math.hypot(px - lastPedCenterRef.current[0], pz - lastPedCenterRef.current[1]) > 130
      let corridorEdges: number[] | null = null
      if (forceReseed) {
        lastPedCenterRef.current = [px, pz]
        corridorEdges = findCorridorEdges(graph, px, pz, 12, false)
      }

      const posBuf = pedPositionsRef.current
      let posWrite = 0
      let pedVisCount = 0
      let pedNearCount = 0
      let stopCount = 0

      for (let i = 0; i < peds.length; i++) {
        const p = peds[i]
        const edge = graph.edges[p.edgeId]
        if (!edge) continue
        if (forceReseed || Math.hypot(p.x - px, p.z - pz) > 220) {
          let nextEid = -1
          if (corridorEdges && corridorEdges.length > 0 && i < 24) {
            nextEid = corridorEdges[(p.isBusWaiter ? Math.floor(i / 3) * 2 : i) % corridorEdges.length]
          } else {
            const closeSlot = i % 2 === 0
            nextEid = findSpawnEdgeNear(graph, px, pz, closeSlot ? 0 : 50, closeSlot ? 95 : 180, rng, rng() < 0.65, true)
          }
          const ae0 = graph.edges[nextEid]
          const a0 = ae0 ? graph.nodes[ae0.from] : null
          const b0 = ae0 ? graph.nodes[ae0.to] : null
          if (ae0 && a0 && b0) {
            p.edgeId = nextEid
            p.t = p.isBusWaiter
              ? Math.min(0.82, Math.max(0.18, 0.35 + ((i % 3) - 1) * (1.25 / Math.max(8, ae0.length))))
              : 0.08 + rng() * 0.84
            const off0 = ae0.width * 0.5 + (p.isBusWaiter ? 1.25 : 1.05) + p.sideExtra
            p.sidePos = p.sideSign * off0
            p.x = a0.x + (b0.x - a0.x) * p.t + Math.cos(ae0.heading) * p.sidePos
            p.y = ae0.y0 + (ae0.y1 - ae0.y0) * p.t + 0.16
            p.z = a0.z + (b0.z - a0.z) * p.t - Math.sin(ae0.heading) * p.sidePos
          }
        }

        if (!p.isBusWaiter) {
          p.stateTimer -= dt
          if (p.stateTimer <= 0) {
            const def = NPC_CHARACTER_DEFS[p.archIndex]
            const roll = rng()
            if (def && def.poseType === 'suitcase') {
              if (roll < 0.72) { p.state = 'walking'; p.stateTimer = 8 + rng() * 12 }
              else if (roll < 0.88) { p.state = 'standing'; p.stateTimer = 2.5 + rng() * 4.0 }
              else {
                p.state = 'crossing'
                p.sideSign = p.sideSign === 1 ? -1 : 1
                p.stateTimer = 6 + rng() * 5
              }
            } else if (roll < 0.58) { p.state = 'walking'; p.stateTimer = 7 + rng() * 12 }
            else if (roll < 0.68) { p.state = 'running'; p.stateTimer = 3.5 + rng() * 4.5 }
            else if (roll < 0.8) { p.state = 'standing'; p.stateTimer = 2.5 + rng() * 4.0 }
            else if (roll < 0.9) { p.state = 'talking'; p.stateTimer = 3.0 + rng() * 4.5 }
            else {
              p.state = 'crossing'
              p.sideSign = p.sideSign === 1 ? -1 : 1
              p.stateTimer = 6 + rng() * 5
            }
          }
        } else {
          stopCount++
        }

        const distPlayer = Math.hypot(p.x - px, p.z - pz)
        // Throttle distant pedestrians beyond 80m to every 3rd frame
        if (distPlayer > 80 && ((i + pedTick) % 3) !== 0) {
          if (distPlayer <= 250) pedVisCount++
          continue
        }
        const nearVehicle = distPlayer < 7.5
        let targetSpeed =
          p.state === 'walking' ? p.baseSpeed : p.state === 'running' ? Math.max(2.25, p.baseSpeed * 1.6) : 0
        let dodgeExtra = 0
        if (nearVehicle && p.state !== 'crossing' && !p.isBusWaiter) {
          targetSpeed = 0.2
          dodgeExtra = 0.85
        }
        p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 6)

        const ae = graph.edges[p.edgeId]
        const a = ae ? graph.nodes[ae.from] : null
        const b = ae ? graph.nodes[ae.to] : null
        if (!ae || !a || !b) continue

        const walkOff = ae.width * 0.5 + (p.isBusWaiter ? 1.25 : 1.05) + p.sideExtra + dodgeExtra
        const targetSidePos = p.sideSign * walkOff
        if (p.state === 'crossing') {
          const crossStep = (nearVehicle ? 0.2 : 1.45) * dt
          const delta = targetSidePos - p.sidePos
          if (Math.abs(delta) <= crossStep) {
            p.sidePos = targetSidePos
            p.state = 'walking'
            p.stateTimer = 6 + rng() * 8
          } else {
            p.sidePos += Math.sign(delta) * crossStep
          }
        } else {
          p.sidePos += (targetSidePos - p.sidePos) * Math.min(1, dt * 3.5)
          if (!p.isBusWaiter) {
            p.t += (p.speed * p.dir * dt) / Math.max(2, ae.length)
            if (p.t > 1) { p.t = 1; p.dir = -1 }
            if (p.t < 0) { p.t = 0; p.dir = 1 }
          }
        }

        const lx = Math.cos(ae.heading) * p.sidePos
        const lz = -Math.sin(ae.heading) * p.sidePos
        p.x = a.x + (b.x - a.x) * p.t + lx
        const onRoadCrossing = Math.abs(p.sidePos) < ae.width * 0.48
        p.y = ae.y0 + (ae.y1 - ae.y0) * p.t + (onRoadCrossing ? 0.02 : 0.16)
        p.z = a.z + (b.z - a.z) * p.t + lz

        const desiredHeading = p.isBusWaiter
          ? Math.atan2(-Math.cos(ae.heading) * p.sideSign, Math.sin(ae.heading) * p.sideSign)
          : nearVehicle && !onRoadCrossing
            ? Math.atan2(px - p.x, pz - p.z)
            : p.state === 'crossing'
              ? Math.atan2(Math.cos(ae.heading) * p.sideSign, -Math.sin(ae.heading) * p.sideSign)
              : p.dir === 1
                ? ae.heading
                : ae.heading + Math.PI

        // Smooth natural turn interpolation (no instant 180° snaps at sidewalk ends!)
        const hDiff = wrapAngleRad(desiredHeading - p.heading)
        const turnStep = hDiff * Math.min(1, dt * 7.5)
        p.prevHeading = p.heading
        p.heading = wrapAngleRad(p.heading + turnStep)
        const rawTurnRate = turnStep / dt
        p.turnRate += (rawTurnRate - p.turnRate) * Math.min(1, dt * 6)

        // Zero-GC reuse of nearby pedestrian position slots (AI only checks peds <= 60m)
        if (distPlayer <= 60) {
          let slotPos = posBuf[posWrite]
          if (!slotPos) {
            slotPos = { x: p.x, z: p.z }
            posBuf[posWrite] = slotPos
          } else {
            slotPos.x = p.x
            slotPos.z = p.z
          }
          posWrite++
        }

        const effectiveMoveSpeed = p.state === 'crossing' ? (nearVehicle ? 0.2 : 1.45) : p.speed
        // Match stride cycle frequency directly to ground speed to prevent foot sliding
        const strideRate = effectiveMoveSpeed > 0.12 ? effectiveMoveSpeed * 4.35 : 0.9
        p.phase += strideRate * dt

        // Smooth state blends for tear-free pose transitions
        const targetMove = Math.min(1, effectiveMoveSpeed / 1.15)
        const targetRun = p.state === 'running' && effectiveMoveSpeed > 1.75 ? 1 : 0
        const targetTalk = p.state === 'talking' && effectiveMoveSpeed < 0.25 ? 1 : 0
        const bLerp = Math.min(1, dt * 6.5)
        p.moveBlend += (targetMove - p.moveBlend) * bLerp
        p.runBlend += (targetRun - p.runBlend) * bLerp
        p.talkBlend += (targetTalk - p.talkBlend) * bLerp

        const pGrp = pedRefs.current[i]
        if (!pGrp) continue
        const rig = pedRigsRef.current[i]
        const vis = !ae.isBridge && distPlayer <= 205 && !!rig
        pGrp.visible = vis
        if (!vis) continue
        pedVisCount++
        if (distPlayer <= 95) pedNearCount++

        // Shoes sit at local y = 0.0; hip drop & bounce are handled inside updateNpcRigPose
        pGrp.position.set(p.x, p.y, p.z)
        pGrp.rotation.y = p.heading

        // Distance-based animation LOD (full bones <= 65m, throttled 65..95m, frozen > 95m)
        if (distPlayer > 95) continue
        if (distPlayer > 65 && ((i + pedTick) % 3) !== 0) continue

        _tmpNpcAnim.state = p.state
        _tmpNpcAnim.speed = effectiveMoveSpeed
        _tmpNpcAnim.phase = p.phase
        _tmpNpcAnim.turnRate = p.turnRate
        _tmpNpcAnim.elapsed = elapsed
        _tmpNpcAnim.seed = p.id * 1.37
        _tmpNpcAnim.moveBlend = p.moveBlend
        _tmpNpcAnim.runBlend = p.runBlend
        _tmpNpcAnim.talkBlend = p.talkBlend
        updateNpcRigPose(rig, _tmpNpcAnim)
      }
      posBuf.length = posWrite

      pedDiagTimer.current += dt
      if (pedDiagTimer.current >= 0.35) {
        pedDiagTimer.current = 0
        osmWorld.trafficStats.pedCount = pedVisCount
        osmWorld.trafficStats.pedNearCount = pedNearCount
        osmWorld.trafficStats.busStopWaiters = stopCount
      }
    } catch (err) {
      osmWorld.trafficStats.pedError = err instanceof Error ? err.message : String(err)
    }
  })

  return (
    <group name="osm_ai_pedestrians">
      {peds.map((p, idx) => {
        const tpl = npcTemplates[p.charId]
        return (
          <group
            key={p.id}
            position={[p.x, p.y, p.z]}
            rotation={[0, p.heading, 0]}
            visible={!!tpl}
            frustumCulled={true}
            ref={(el) => {
              pedRefs.current[idx] = el
            }}
          >
            {tpl && (
              <NpcGlbVisual
                template={tpl}
                variantIndex={p.tintIdx}
                scale={p.scaleMul}
                onRigReady={rigCallbacks[idx]}
              />
            )}
          </group>
        )
      })}
    </group>
  )
}

/**
 * Curbside Parked Vehicles Layer (uses official bundled GLBs with strictly stationary wheels,
 * tucked safely along shoulders outside moving lanes and well clear of intersections!).
 */
function OsmParkedVehiclesLayer({
  graph,
  sharedFleet,
  officialTemplates,
  parkCount,
}: {
  graph: OsmRoadGraph
  sharedFleet: TrafficFleetSlot[]
  officialTemplates: OfficialTemplateMap
  parkCount: number
}) {
  const PARK_COUNT = Math.max(0, Math.min(14, parkCount))
  const fleetRef = useRef<TrafficFleetSlot[]>(sharedFleet)
  useEffect(() => {
    fleetRef.current = sharedFleet
  }, [sharedFleet])
  const officialTemplatesRef = useRef<OfficialTemplateMap>(officialTemplates)
  useEffect(() => {
    officialTemplatesRef.current = officialTemplates
  }, [officialTemplates])

  const parkRigPool = useMemo(() => {
    const officialIdxs: number[] = []
    const otherGlbIdxs: number[] = []
    fleetRef.current.forEach((s, idx) => {
      if (s.key.includes('bus') || s.key.includes('truck')) return
      if (s.officialKind) officialIdxs.push(idx)
      else if (s.glbUrl) otherGlbIdxs.push(idx)
    })
    if (officialIdxs.length === 0) return otherGlbIdxs
    const mixed: number[] = []
    const maxLen = Math.max(officialIdxs.length, otherGlbIdxs.length)
    for (let i = 0; i < maxLen; i++) {
      if (i < officialIdxs.length) mixed.push(officialIdxs[i])
      if (i < otherGlbIdxs.length) mixed.push(otherGlbIdxs[i])
    }
    return mixed
  }, [sharedFleet.length])

  const placeParked = (
    item: ParkedVehicle,
    eid: number,
    rng: () => number,
    existing: ParkedVehicle[],
  ): boolean => {
    const edge = graph.edges[eid]
    if (!edge || edge.isBridge || edge.length < 34) return false
    const a = graph.nodes[edge.from]
    const b = graph.nodes[edge.to]
    if (!a || !b) return false
    const margin = Math.min(0.36, 14 / edge.length)
    if (1 - margin * 2 <= 0.04) return false
    // Tuck neatly onto curbside bay outside main moving lane (even on narrower roads)
    const shoulderOff = edge.width >= 9.0 ? edge.width * 0.5 - 1.05 : edge.width * 0.5 + 0.45
    const signed = item.sideSign * shoulderOff
    const lx = Math.cos(edge.heading) * signed
    const lz = -Math.sin(edge.heading) * signed

    for (let attempt = 0; attempt < 5; attempt++) {
      const t = margin + rng() * Math.max(0.04, 1 - margin * 2)
      const cx = a.x + (b.x - a.x) * t + lx
      const cz = a.z + (b.z - a.z) * t + lz
      let overlaps = false
      for (let j = 0; j < existing.length; j++) {
        const other = existing[j]
        if (other === item || other.id === item.id) continue
        if (Math.hypot(other.x - cx, other.z - cz) < 9.0) {
          overlaps = true
          break
        }
      }
      if (!overlaps) {
        item.edgeId = eid
        item.t = t
        item.x = cx
        item.y = edge.y0 + (edge.y1 - edge.y0) * t
        item.z = cz
        item.heading = item.sideSign > 0 ? edge.heading : edge.heading + Math.PI
        return true
      }
    }
    return false
  }

  const parked = useMemo<ParkedVehicle[]>(() => {
    if (graph.drivableEdgeIds.length === 0 || parkRigPool.length === 0) return []
    const rng = seededRng(551923)
    const corridor = findCorridorEdges(graph, osmWorld.playerX, osmWorld.playerZ, 18, false)
    const list: ParkedVehicle[] = []
    for (let i = 0; i < PARK_COUNT; i++) {
      const rigIdx = parkRigPool[i % parkRigPool.length]
      const slot = fleetRef.current[rigIdx]
      const rig = slot?.fallback
      const len = rig?.length ?? 3.5
      const wid = rig?.width ?? 1.7
      const hgt = rig?.height ?? 1.5
      const item: ParkedVehicle = {
        id: i,
        rigIndex: rigIdx,
        edgeId: 0,
        t: 0.5,
        sideSign: i % 2 === 0 ? 1 : -1,
        x: 0,
        y: 0.06,
        z: 0,
        heading: 0,
        halfLength: Math.max(0.85, len * 0.48),
        halfWidth: Math.max(0.45, wid * 0.48),
        height: Math.max(1.0, hgt),
        mass: estimateVehicleMass(
          slot?.key.includes('scooter') ? 'bike' : slot?.key.includes('auto') ? 'auto' : 'car',
          len,
          slot?.key ?? '',
        ),
        recoilVx: 0,
        recoilVz: 0,
        yawRate: 0,
        bouncePitch: 0,
        bounceRoll: 0,
        bounceVelP: 0,
        bounceVelR: 0,
        damage: 0,
      }
      let placed = false
      for (let tries = 0; tries < 6 && !placed; tries++) {
        const eid = corridor.length > 0 && i < corridor.length * 2 && tries < 2
          ? corridor[(i + tries) % corridor.length]
          : findSpawnEdgeNear(graph, osmWorld.playerX, osmWorld.playerZ, 15, 220, rng, false, true)
        placed = placeParked(item, eid, rng, list)
      }
      if (placed) list.push(item)
    }
    osmWorld.trafficStats.parkedCount = list.length
    return list
  }, [graph, parkRigPool, PARK_COUNT])

  const parkedRefs = useRef<Array<Group | null>>([])
  const parkedPhysPoolRef = useRef<VehiclePhysicsBody[]>([])
  const lastCenterRef = useRef<[number, number]>([osmWorld.playerX, osmWorld.playerZ])
  const rngRef = useRef(seededRng(616161))
  const diagTimerRef = useRef(0)

  useEffect(() => {
    parkedRefs.current.length = parked.length
    parkedPhysPoolRef.current.length = parked.length
  }, [parked.length])

  useEffect(() => {
    return () => {
      const host = osmWorld as unknown as { parkedBodies?: VehiclePhysicsBody[] }
      host.parkedBodies = []
    }
  }, [])

  useFrame((_, raw) => {
    try {
      const dt = Math.min(raw, 0.05)
      const px = osmWorld.playerX
      const pz = osmWorld.playerZ
      const forceReseed = Math.hypot(px - lastCenterRef.current[0], pz - lastCenterRef.current[1]) > 140
      let corridor: number[] | null = null
      if (forceReseed) {
        lastCenterRef.current = [px, pz]
        corridor = findCorridorEdges(graph, px, pz, 18, false)
      }
      const pBodies: VehiclePhysicsBody[] = []
      let visCount = 0
      for (let i = 0; i < parked.length; i++) {
        const pv = parked[i]
        const pSlot = fleetRef.current[pv.rigIndex]
        // Only collide with & show parked vehicles whose genuine GLB model has finished loading!
        if (!isSlotGlbReady(pSlot, officialTemplatesRef.current)) {
          const unloadedGrp = parkedRefs.current[i]
          if (unloadedGrp) unloadedGrp.visible = false
          continue
        }
        const d = Math.hypot(pv.x - px, pv.z - pz)
        if (forceReseed || d > 250) {
          for (let tries = 0; tries < 5; tries++) {
            const eid = corridor && corridor.length > 0 && i < 14 && tries < 2
              ? corridor[(i + tries) % corridor.length]
              : findSpawnEdgeNear(graph, px, pz, 16, 220, rngRef.current, false, true)
            if (placeParked(pv, eid, rngRef.current, parked)) {
              pv.recoilVx = 0; pv.recoilVz = 0; pv.yawRate = 0
              break
            }
          }
        }

        const fbKey = `parked_osm_${pv.id}`
        const fb = trafficBus.pendingAiImpacts.get(fbKey)
        const activeRecoil =
          !!fb ||
          Math.abs(pv.recoilVx) > 0.01 ||
          Math.abs(pv.recoilVz) > 0.01 ||
          Math.abs(pv.yawRate) > 0.01 ||
          Math.abs(pv.bouncePitch) > 0.001 ||
          Math.abs(pv.bounceVelP) > 0.001 ||
          Math.abs(pv.bounceRoll) > 0.001 ||
          Math.abs(pv.bounceVelR) > 0.001

        // Apply solid damped recoil when player crashes into a parked vehicle (wheels stay strictly 0!)
        if (fb) {
          trafficBus.pendingAiImpacts.delete(fbKey)
          pv.x += Math.max(-1.2, Math.min(1.2, fb.sepX * 0.75))
          pv.z += Math.max(-1.2, Math.min(1.2, fb.sepZ * 0.75))
          pv.recoilVx = Math.max(-6.5, Math.min(6.5, pv.recoilVx + fb.dvx * 0.62))
          pv.recoilVz = Math.max(-6.5, Math.min(6.5, pv.recoilVz + fb.dvz * 0.62))
          pv.yawRate = Math.max(-1.8, Math.min(1.8, pv.yawRate + fb.dYawRate * 0.55))
          pv.damage = Math.min(100, pv.damage + fb.damageDelta)
          const invWeight = Math.min(1.6, Math.max(0.3, 950 / Math.max(120, pv.mass)))
          const imp = Math.hypot(fb.dvx, fb.dvz)
          pv.bounceVelP += Math.min(2.2, (0.45 + imp * 0.22) * invWeight)
          pv.bounceVelR += Math.min(2.4, (0.4 + imp * 0.2) * invWeight) * (fb.dYawRate >= 0 ? 1 : -1)
        }
        if (activeRecoil) {
          if (Math.abs(pv.recoilVx) > 0.01 || Math.abs(pv.recoilVz) > 0.01) {
            pv.x += pv.recoilVx * dt
            pv.z += pv.recoilVz * dt
            const damp = Math.exp(-7.5 * dt) // parking brake resists sliding cleanly!
            pv.recoilVx *= damp
            pv.recoilVz *= damp
          }
          if (Math.abs(pv.yawRate) > 0.01) {
            pv.heading += pv.yawRate * dt * 0.5
            pv.yawRate *= Math.exp(-6.5 * dt)
          }
          if (Math.abs(pv.bouncePitch) > 0.001 || Math.abs(pv.bounceVelP) > 0.001) {
            pv.bounceVelP += (-38 * pv.bouncePitch - 8 * pv.bounceVelP) * dt
            pv.bouncePitch = Math.max(-0.15, Math.min(0.15, pv.bouncePitch + pv.bounceVelP * dt))
          }
          if (Math.abs(pv.bounceRoll) > 0.001 || Math.abs(pv.bounceVelR) > 0.001) {
            pv.bounceVelR += (-34 * pv.bounceRoll - 7.5 * pv.bounceVelR) * dt
            pv.bounceRoll = Math.max(-0.18, Math.min(0.18, pv.bounceRoll + pv.bounceVelR * dt))
          }
        }

        let pb = parkedPhysPoolRef.current[i]
        if (!pb) {
          pb = {
            id: fbKey,
            x: pv.x, y: pv.y, z: pv.z,
            yaw: pv.heading,
            vx: pv.recoilVx, vz: pv.recoilVz,
            yawRate: pv.yawRate,
            halfLength: pv.halfLength,
            halfWidth: pv.halfWidth,
            height: pv.height,
            mass: pv.mass,
            isParked: true,
          }
          parkedPhysPoolRef.current[i] = pb
        } else if (activeRecoil || forceReseed || d <= 100) {
          pb.x = pv.x
          pb.y = pv.y
          pb.z = pv.z
          pb.yaw = pv.heading
          pb.vx = pv.recoilVx
          pb.vz = pv.recoilVz
          pb.yawRate = pv.yawRate
          pb.damage = pv.damage
        }
        pBodies.push(pb)

        const grp = parkedRefs.current[i]
        const vis = d <= 190
        if (grp) {
          if (activeRecoil || forceReseed || grp.visible !== vis || grp.position.x !== pv.x) {
            grp.position.set(pv.x, pv.y, pv.z)
            grp.rotation.set(pv.bouncePitch, pv.heading, pv.bounceRoll, 'YXZ')
          }
          grp.visible = vis
        }
        if (vis) visCount++
      }
      ;(osmWorld as unknown as { parkedBodies: VehiclePhysicsBody[] }).parkedBodies = pBodies

      diagTimerRef.current += dt
      if (diagTimerRef.current >= 0.4) {
        diagTimerRef.current = 0
        osmWorld.trafficStats.parkedCount = visCount
      }
    } catch (err) {
      osmWorld.trafficStats.parkedError = err instanceof Error ? err.message : String(err)
    }
  })

  return (
    <group name="osm_parked_vehicles">
      {parked.map((pv, idx) => {
        const slot = sharedFleet[pv.rigIndex]
        const rig = slot?.active
        const officialTpl = slot?.officialKind ? officialTemplates[slot.officialKind] : undefined
        const glbRigReady = !!slot && !slot.officialKind && slot.glbLoaded && !!rig && rig.bodyParts.length > 0
        // Strictly render only loaded GLB parked vehicles — never boxy fallback placeholders!
        if (!slot || (!officialTpl && !glbRigReady)) return null
        return (
          <group
            key={pv.id}
            name={`parked_vehicle_${pv.id}_${slot.key}`}
            position={[pv.x, pv.y, pv.z]}
            rotation={[0, pv.heading, 0]}
            frustumCulled={true}
            ref={(el) => {
              parkedRefs.current[idx] = el
            }}
          >
            {officialTpl ? (
              // Strictly stationary official GLB wheels (no onWheelsReady hook -> rotation always 0!)
              <OfficialGlbVehicleVisual template={officialTpl} />
            ) : (
              <>
                {rig.bodyParts.map((part, pi) => (
                  <mesh
                    key={`pg-${pi}`}
                    geometry={part.geo}
                    material={part.mat}
                    castShadow={false}
                    receiveShadow
                    frustumCulled={true}
                  />
                ))}
                {rig.wheels.map((w, wi) => (
                  <mesh
                    key={`pgw-${wi}`}
                    geometry={w.geo}
                    material={w.mat}
                    position={w.offset}
                    frustumCulled={true}
                  />
                ))}
              </>
            )}
          </group>
        )
      })}
    </group>
  )
}

export function OsmTrafficAndPeds({
  graph,
  enabled = true,
  trafficDensity = 8,
  npcDensity = 16,
  timeOfDay = 'Day',
}: {
  graph: OsmRoadGraph
  enabled?: boolean
  trafficDensity?: number
  npcDensity?: number
  timeOfDay?: 'Morning' | 'Day' | 'Evening' | 'Night'
}) {
  const pedPositionsRef = useRef<Array<{ x: number; z: number }>>([])
  const parkCount = trafficDensity <= 8 ? 6 : trafficDensity <= 12 ? 8 : trafficDensity <= 18 ? 10 : 14
  // Shared GLB-only traffic fleet reused cleanly by AI traffic AND curbside parked vehicles
  const [sharedFleet, setSharedFleet] = useState<TrafficFleetSlot[]>(() => buildFallbackTrafficFleet())
  // Load official bundled GLBs (auto.glb, scooter.glb, taxi.glb) ONCE and share across AI + parked vehicles
  const [officialTemplates, setOfficialTemplates] = useState<OfficialTemplateMap>({})

  useEffect(() => {
    let cancelled = false
    const kinds: OfficialGlbKind[] = ['auto', 'scooter', 'modern']
    for (const kind of kinds) {
      loadOfficialCityGlbTemplate(kind).then((tpl) => {
        if (cancelled || !tpl) return
        setOfficialTemplates((prev) => (prev[kind] === tpl ? prev : { ...prev, [kind]: tpl }))
      })
    }
    return () => {
      cancelled = true
    }
  }, [])

  // Single non-blocking cached GLB loader shared by BOTH AI traffic and curbside parked cars
  useEffect(() => {
    let cancelled = false
    const loader = new GLTFLoader()
    const uniqueEntries = new Map<string, { name: string; targetLength: number }>()
    for (const s of sharedFleet) {
      if (s.glbUrl && !s.glbLoaded && !uniqueEntries.has(s.glbUrl)) {
        uniqueEntries.set(s.glbUrl, { name: s.fallback.name, targetLength: s.targetLength })
      }
    }

    for (const [url, meta] of uniqueEntries) {
      let cachedPromise = _nonOfficialGlbRigCache.get(url)
      if (!cachedPromise) {
        cachedPromise = new Promise<VehicleRig | null>((resolve) => {
          loader.load(
            url,
            (gltf) => {
              try {
                resolve(buildRigFromGltfScene(gltf.scene, meta.name, meta.targetLength))
              } catch (err) {
                console.warn(`[AiTraffic] GLB parse failed for ${meta.name} (${url}), skipping slot:`, err)
                resolve(null)
              }
            },
            undefined,
            (err) => {
              console.warn(`[AiTraffic] Failed to load GLB ${url}, skipping slot:`, err)
              resolve(null)
            },
          )
        })
        _nonOfficialGlbRigCache.set(url, cachedPromise)
      }

      cachedPromise.then((glbRig) => {
        if (cancelled) return
        setSharedFleet((prev) => {
          let changed = false
          const next = prev.map((slot) => {
            if (slot.glbUrl !== url || slot.glbLoaded) return slot
            changed = true
            return glbRig
              ? { ...slot, active: glbRig, glbLoaded: true, glbFailed: false }
              : { ...slot, glbFailed: true }
          })
          return changed ? next : prev
        })
      })
    }

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <group name="osm_ai_world_entities">
      <LayerErrorBoundary
        name="Pedestrians"
        onError={(msg) => { osmWorld.trafficStats.pedError = msg }}
      >
        <OsmPedestriansLayer
          graph={graph}
          npcDensity={npcDensity}
          timeOfDay={timeOfDay}
          pedPositionsRef={pedPositionsRef}
        />
      </LayerErrorBoundary>

      <LayerErrorBoundary
        name="Parked"
        onError={(msg) => { osmWorld.trafficStats.parkedError = msg }}
      >
        <OsmParkedVehiclesLayer
          graph={graph}
          sharedFleet={sharedFleet}
          officialTemplates={officialTemplates}
          parkCount={parkCount}
        />
      </LayerErrorBoundary>

      <LayerErrorBoundary
        name="AiTraffic"
        onError={(msg) => {
          osmWorld.trafficStats.status = 'Error'
          osmWorld.trafficStats.lastError = msg
        }}
      >
        <OsmAiTrafficLayer
          graph={graph}
          enabled={enabled}
          trafficDensity={trafficDensity}
          timeOfDay={timeOfDay}
          pedPositionsRef={pedPositionsRef}
          sharedFleet={sharedFleet}
          officialTemplates={officialTemplates}
        />
      </LayerErrorBoundary>

      <LayerErrorBoundary
        name="BrownCows"
        onError={(msg) => { console.warn('[BrownCows] Layer error:', msg) }}
      >
        <OsmCowNpcsLayer
          graph={graph}
          npcDensity={npcDensity}
        />
      </LayerErrorBoundary>
    </group>
  )
}
