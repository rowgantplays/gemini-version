import { memo, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { DISTRICTS, ROADS, buildings, trees, parks, walks, lamps, type Item } from './city'
import { getHumanArchetypes, getHumanMaterial } from './humanModels'
import { ExpandedWorld } from './ExpandedWorld'
import { KarnatakaWorld } from './KarnatakaWorld'
import { KarnatakaRivers } from './KarnatakaRivers'
import { useBuildingKit, useKit, useVehicleKit, RUIN, HUMAN } from './kit'
import {
  createBanyanTreeAsset,
  createFloweringTreeAsset,
  createPalmTreeAsset,
  createParkWallGeo,
  createStreetlampGeos,
  getAsphaltNormalMap,
  getAsphaltRoughnessMap,
  getAsphaltTexture,
  getFootpathTexture,
  getGrassTexture,
  getTerrainTexture,
  getWetRoadProps,
  type TreeAsset,
} from './environmentAssets'
import type { LightingQuality, ReflectionQuality } from './graphicsSettings'
import {
  createMotorcycleRig,
  createScooterRig,
  createTruckRig,
  getContactShadowGeo,
  getContactShadowMat,
  type VehicleRig,
} from './vehicleModels'
import {
  addJunctionQueue,
  clock,
  computeDynamicSignalizedJunctions,
  getJunctionAt,
  getSignalState,
  getTrafficDayProfile,
  resetJunctionDensities,
  setActiveSignalJunctions,
  setTrafficTimeOfDay,
  SIGNALIZED_JUNCTIONS,
  world,
  segment,
} from './signals'
import { Atmosphere, TIMES, type Time, type Weather } from './world'
import { CityLifeEnhancements } from './CityLifeEnhancements'
import { TrafficSignalsLayer } from './src/components/TrafficSignalsLayer'
import { UrbanPlanningLayer } from './src/components/UrbanPlanningLayer'
import { CollisionDebugOverlay } from './src/components/CollisionDebugOverlay'
import { CustomRoadsLayer, type RoadPreviewState } from './src/components/CustomRoadsLayer'
import type { CustomRoadSegment } from './src/modules/roadBuilder'
import type { TileBuilding } from './src/modules/cityBuilder'
import {
  clampLaneOffset,
  computeLodTier,
  computeMaxLateralOffset,
  computeSignalApproachSpeed,
  computeStridePhaseDelta,
  computeTurnSign,
  getHeadlightProfile,
  getSidewalkOffset,
  getVehicleDynamics,
  isIndicatorBlinkOn,
  pickRoutineSeed,
  type AiVehicleDynamics,
  type PedRoutineState,
} from './src/modules/aiTrafficLogic'
import {
  computeDoorWorldPoint,
  computeSeatedPose,
  getVehicleOccupantSpec,
  selectOccupantArchetypeIndex,
  type VehicleOccupantSpec,
} from './src/modules/vehicleOccupants'
import {
  estimateVehicleMass,
  resolveVehicleCollision,
  testObbSat,
  type VehiclePhysicsBody,
} from './src/modules/collisionPhysics'
import { trafficBus } from './src/modules/trafficBus'
import {
  isPointBlockedByBuilding,
  sampleEdgePose,
  worldManager,
  type GraphEdge,
  type RoadGraph,
} from './src/modules/worldManager'

const ROAD_TOP_Y = 0.055
const o = new Object3D()
const col = new Color()
const _vehMat = new Matrix4()
const _wheelObj = new Object3D()
const _wheelMat = new Matrix4()
const _treeMat = new Matrix4()
const _lightObj = new Object3D()
const _lightMat = new Matrix4()
const _nearbyBuf: VehiclePhysicsBody[] = []
const _colHead = new Color('#fff6d6')
const _colHeadDrl = new Color('#dde8f6')
const _colBrake = new Color('#ff2020')
const _colTail = new Color('#9c1111')
const _colInd = new Color('#ff9e0b')
const _busStopCoords: ReadonlyArray<[number, number]> = [
  [-12, 0],
  [42, 0],
  [-62, -40],
  [62, 40],
  [-60, 0],
  [60, -20],
]

export const Many = memo(function Many({
  items,
  children,
  onClick,
  receiveShadow = false,
  castShadow = false,
}: {
  items: Item[]
  children: ReactNode
  onClick?: (e: ThreeEvent<MouseEvent>) => void
  receiveShadow?: boolean
  castShadow?: boolean
}) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      o.position.set(it.p[0], it.p[1], it.p[2])
      o.scale.set(it.s[0], it.s[1], it.s[2])
      o.rotation.set(0, 0, 0)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, col.set(it.c))
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [items])
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, items.length]}
      onClick={onClick}
      receiveShadow={receiveShadow}
      castShadow={castShadow}
    >
      {children}
    </instancedMesh>
  )
})

/** Crisp 3D canvas-textured district billboard sprites — zero per-frame DOM layout thrashing. */
function DistrictLabels() {
  const sprites = useMemo(() => {
    return DISTRICTS.map((d) => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 64
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'rgba(2, 44, 34, 0.86)'
      ctx.beginPath()
      ctx.roundRect(8, 8, 240, 48, 12)
      ctx.fill()
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)'
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(d.name, 128, 33)
      const tex = new CanvasTexture(canvas)
      tex.colorSpace = SRGBColorSpace
      const mat = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
      return { name: d.name, pos: [d.x, 22, d.z] as [number, number, number], mat, tex }
    })
  }, [])

  useEffect(() => {
    return () => {
      for (const s of sprites) {
        s.tex.dispose()
        s.mat.dispose()
      }
    }
  }, [sprites])

  return (
    <>
      {sprites.map((s) => (
        <sprite key={s.name} position={s.pos} scale={[18, 4.5, 1]} material={s.mat} renderOrder={5} />
      ))}
    </>
  )
}

interface TreePlacement {
  x: number
  y: number
  z: number
  rotY: number
  scale: number
  species: 0 | 1 | 2 // 0 = Coconut Palm, 1 = Banyan/Rain Tree, 2 = Pink Tabebuia
  mat: Matrix4
  tint: Color
}

function hashPos(x: number, z: number): number {
  const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return n - Math.floor(n)
}

// Precompute outer horizon forest ring around Bengaluru perimeter so the city meets the sky naturally
const OUTER_TREES: TreePlacement[] = (() => {
  const out: TreePlacement[] = []
  for (let i = 0; i < 190; i++) {
    const angle = (i / 190) * Math.PI * 2 + (hashPos(i, 3) - 0.5) * 0.06
    const ring = i % 3
    const radius = 118 + ring * 26 + hashPos(i, 11) * 18
    const x = Math.cos(angle) * radius
    const z = Math.sin(angle) * radius
    // Keep north/east/west expansion corridors tidy close to edge
    if (Math.abs(x) < 112 && Math.abs(z) < 112) continue
    const h = hashPos(x, z)
    const species: 0 | 1 | 2 = h < 0.36 ? 0 : h < 0.78 ? 1 : 2
    const scale = 1.0 + hashPos(z, x) * 0.65
    const rotY = h * Math.PI * 2
    o.position.set(x, 0, z)
    o.rotation.set(0, rotY, 0)
    o.scale.setScalar(scale)
    o.updateMatrix()
    out.push({
      x,
      y: 0,
      z,
      rotY,
      scale,
      species,
      mat: o.matrix.clone(),
      tint: new Color().setScalar(0.84 + hashPos(x * 2, z * 3) * 0.24),
    })
  }
  return out
})()

/**
 * Instanced Bengaluru Trees (Coconut Palms, Banyan/Rain Trees, Pink Tabebuia)
 * with throttled zero-allocation camera-distance LOD swapping + outer horizon ring!
 */
const Trees = memo(function Trees({
  cleared,
  shadows,
  lodDist,
  vegetationDensity = 1,
}: {
  cleared: string[]
  shadows: boolean
  lodDist: number
  vegetationDensity?: number
}) {
  const { camera } = useThree()
  const assets = useMemo<TreeAsset[]>(
    () => [createPalmTreeAsset(), createBanyanTreeAsset(), createFloweringTreeAsset()],
    [],
  )

  const grouped = useMemo(() => {
    const bySpecies: [TreePlacement[], TreePlacement[], TreePlacement[]] = [[], [], []]
    for (let i = 0; i < trees.length; i++) {
      const [x, , z] = trees[i]
      // Skip trees inside bulldozed parks
      let removed = false
      for (let c = 0; c < cleared.length; c++) {
        const [cx, cz] = cleared[c].split(',').map(Number)
        if (Math.abs(x - cx) < 7 && Math.abs(z - cz) < 7 && parks.some((p) => p.p[0] === cx && p.p[2] === cz)) {
          removed = true
          break
        }
      }
      if (removed) continue

      const inPark = parks.some((p) => Math.abs(x - p.p[0]) < 6.5 && Math.abs(z - p.p[2]) < 6.5)
      const h = hashPos(x, z)
      // Mix coconut palms, banyans, and flowering pink tabebuias realistically
      const species: 0 | 1 | 2 = inPark
        ? h < 0.34
          ? 0
          : h < 0.72
            ? 1
            : 2
        : h < 0.42
          ? 0
          : h < 0.7
            ? 2
            : 1
      const scale = (inPark ? 0.88 : 0.76) + hashPos(z + 5, x - 3) * (inPark ? 0.36 : 0.24)
      if (hashPos(x * 3.1, z * 2.7) > vegetationDensity) continue
      const y = inPark ? 0.3 : 0.2
      const rotY = h * Math.PI * 2
      o.position.set(x, y, z)
      o.rotation.set(0, rotY, 0)
      o.scale.setScalar(scale)
      o.updateMatrix()
      bySpecies[species].push({
        x,
        y,
        z,
        rotY,
        scale,
        species,
        mat: o.matrix.clone(),
        tint: new Color().setScalar(0.88 + hashPos(x * 1.7, z * 2.3) * 0.2),
      })
    }
    return bySpecies
  }, [cleared, vegetationDensity])

  const outerBySpecies = useMemo(() => {
    const out: [TreePlacement[], TreePlacement[], TreePlacement[]] = [[], [], []]
    for (const t of OUTER_TREES) {
      if (hashPos(t.x * 2.1, t.z * 1.9) <= vegetationDensity) out[t.species].push(t)
    }
    return out
  }, [vegetationDensity])

  const trunkRefs = useRef<(InstancedMesh | null)[]>([null, null, null])
  const foliageRefs = useRef<(InstancedMesh | null)[]>([null, null, null])
  const lodRefs = useRef<(InstancedMesh | null)[]>([null, null, null])
  const timerRef = useRef(1) // Force immediate placement on first frame
  const lastCamX = useRef(99999)
  const lastCamZ = useRef(99999)
  const lastLodDist = useRef(-1)

  useLayoutEffect(() => {
    timerRef.current = 1
    lastLodDist.current = -1
  }, [grouped, lodDist])

  useFrame((_, raw) => {
    timerRef.current += raw
    if (timerRef.current < 0.2 && lastLodDist.current === lodDist) return
    const cx = camera.position.x
    const cy = camera.position.y
    const cz = camera.position.z
    // Skip expensive re-bucketing if camera barely moved
    if (
      lastLodDist.current === lodDist &&
      (cx - lastCamX.current) * (cx - lastCamX.current) + (cz - lastCamZ.current) * (cz - lastCamZ.current) < 4
    ) {
      timerRef.current = 0
      return
    }
    timerRef.current = 0
    lastCamX.current = cx
    lastCamZ.current = cz
    lastLodDist.current = lodDist

    const maxSq = lodDist * lodDist
    for (let s = 0; s < 3; s++) {
      const list = grouped[s]
      const tr = trunkRefs.current[s]
      const fl = foliageRefs.current[s]
      const ld = lodRefs.current[s]
      if (!tr || !fl || !ld) continue

      let nearIdx = 0
      let farIdx = 0
      // Account for aerial camera height so zoomed-out views smoothly use distant LOD
      const heightBoost = cy > 40 ? cy * 0.45 : 0
      const threshSq = (lodDist + heightBoost) * (lodDist + heightBoost)
      const useClose = maxSq > 0

      for (let i = 0; i < list.length; i++) {
        const tp = list[i]
        const dx = tp.x - cx
        const dy = tp.y - cy
        const dz = tp.z - cz
        const dSq = dx * dx + dy * dy + dz * dz
        if (useClose && dSq <= threshSq) {
          tr.setMatrixAt(nearIdx, tp.mat)
          fl.setMatrixAt(nearIdx, tp.mat)
          nearIdx++
        } else {
          ld.setMatrixAt(farIdx, tp.mat)
          farIdx++
        }
      }
      tr.count = nearIdx
      fl.count = nearIdx
      ld.count = farIdx
      tr.instanceMatrix.needsUpdate = true
      fl.instanceMatrix.needsUpdate = true
      ld.instanceMatrix.needsUpdate = true
    }
  })

  // Apply subtle deterministic foliage tint on outer horizon trees once
  return (
    <>
      {assets.map((asset, s) => {
        const count = grouped[s].length
        const outer = outerBySpecies[s]
        return (
          <group key={asset.name + '-' + count + '-' + shadows}>
            <instancedMesh
              ref={(el) => {
                trunkRefs.current[s] = el
              }}
              args={[asset.trunkGeo, asset.trunkMat, count]}
              castShadow={shadows}
              receiveShadow={shadows}
              frustumCulled={false}
            />
            <instancedMesh
              ref={(el) => {
                foliageRefs.current[s] = el
              }}
              args={[asset.foliageGeo, asset.foliageMat, count]}
              castShadow={shadows}
              receiveShadow={shadows}
              frustumCulled={false}
            />
            <instancedMesh
              ref={(el) => {
                lodRefs.current[s] = el
              }}
              args={[asset.lodGeo, asset.foliageMat, count]}
              frustumCulled={false}
            />
            <instancedMesh
              args={[asset.lodGeo, asset.foliageMat, outer.length]}
              ref={(mesh) => {
                if (!mesh) return
                for (let i = 0; i < outer.length; i++) {
                  _treeMat.copy(outer[i].mat)
                  mesh.setMatrixAt(i, _treeMat)
                  mesh.setColorAt(i, outer[i].tint)
                }
                mesh.instanceMatrix.needsUpdate = true
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
                mesh.computeBoundingSphere()
              }}
            />
          </group>
        )
      })}
    </>
  )
})

interface AgentState {
  id: string
  car: boolean
  edgeId: string
  plannedNextEdgeId: string
  plannedTurnSign: -1 | 0 | 1
  s: number
  lastX: number
  lastY: number
  lastZ: number
  lastYaw: number
  lastTx: number
  lastTz: number
  sideSign: number
  laneOffset: number
  targetLaneOffset: number
  overtakeTimer: number
  overtakeSign: -1 | 0 | 1
  speed: number
  curSpeed: number
  lastAccel: number
  isBraking: boolean
  vx: number
  vz: number
  yawRate: number
  damage: number
  impactTimer: number
  stuckTimer: number
  mass: number
  idle: boolean
  moving: boolean
  wheelAngle: number
  steerAngle: number
  turnTimer: number
  pitch: number
  roll: number
  archetypeIdx: number
  running: boolean
  walkPhase: number
  pedState: PedRoutineState
  pedTimer: number
  crossTargetSide: number
  crossProgress: number
  shopOffset: number
  talkPartnerIdx: number
  busStopTimer: number
  lastStopKey: string
  driverArchIdx: number
  basePaxArchs: number[]
  boardedPaxArchs: number[]
  boardedBusIdx: number
  exitTimer: number
  exitX: number
  exitY: number
  exitZ: number
  exitYaw: number
  visible: boolean
}

function pickNearestValidEdge(graph: RoadGraph, x: number, z: number, seed: number): GraphEdge | null {
  const list = graph.traversableEdgeIndices
  if (list.length === 0) return null
  let best: GraphEdge | null = null
  let bestD = Infinity
  // Check up to 36 edges spread evenly for O(1) relocation on huge graphs
  const step = Math.max(1, Math.floor(list.length / 36))
  for (let i = seed % step; i < list.length; i += step) {
    const e = graph.edges[list[i]]
    const mid = e.points[e.points.length >> 1]
    const d = Math.hypot(mid.x - x, mid.z - z)
    if (d < bestD) {
      bestD = d
      best = e
    }
  }
  return best ?? graph.edges[list[seed % list.length]]
}

function pickNextOutgoingEdge(graph: RoadGraph, edge: GraphEdge, tx: number, tz: number, seed: number): GraphEdge | null {
  const toNode = graph.nodes[edge.toNode]
  if (!toNode) return null
  const nonUturn: Array<{ e: GraphEdge; weight: number }> = []
  let reverseFallback: GraphEdge | null = null

  for (let k = 0; k < toNode.outgoing.length; k++) {
    const cand = graph.edges[toNode.outgoing[k]]
    if (!cand || !cand.traversable) continue
    if (cand.toNode === edge.fromNode) {
      reverseFallback = cand
      continue
    }
    const p0 = cand.points[0]
    const dot = p0 ? p0.tx * tx + p0.tz * tz : 0
    // Slight preference for straight continuation so platoons flow smoothly
    const weight = dot > 0.5 ? 2.4 : dot > -0.2 ? 1.2 : 0.7
    nonUturn.push({ e: cand, weight })
  }

  if (nonUturn.length === 0) {
    if (reverseFallback) return reverseFallback
    if (edge.reverseEdgeIndex >= 0) {
      const rev = graph.edges[edge.reverseEdgeIndex]
      if (rev && rev.traversable) return rev
    }
    return null
  }
  let totalW = 0
  for (let i = 0; i < nonUturn.length; i++) totalW += nonUturn[i].weight
  let pick = ((seed * 2654435761) >>> 0) / 4294967296 * totalW
  for (let i = 0; i < nonUturn.length; i++) {
    pick -= nonUturn[i].weight
    if (pick <= 0) return nonUturn[i].e
  }
  return nonUturn[0].e
}

const _hiddenMat = new Matrix4().makeScale(0, 0, 0)
const _occObj = new Object3D()
const _occMat = new Matrix4()
const _occLimbObj = new Object3D()
const _occLimbMat = new Matrix4()
const _steerObj = new Object3D()
const _steerMat = new Matrix4()

function Life({
  cars,
  people,
  time,
  weather = 'clear',
  paused,
  aiTrafficEnabled = true,
  roadGraph,
  buildingsMap,
  lodDist = 110,
  shadows,
  ambientOcclusion = true,
}: {
  cars: number
  people: number
  time: Time
  weather?: Weather
  paused: boolean
  aiTrafficEnabled?: boolean
  roadGraph: RoadGraph
  buildingsMap?: Record<string, TileBuilding>
  lodDist?: number
  shadows: boolean
  ambientOcclusion?: boolean
}) {
  const camera = useThree((s) => s.camera)
  const bodyRefs = useRef<(InstancedMesh | null)[][]>([])
  const wheelRefs = useRef<(InstancedMesh | null)[][]>([])
  const shadowRef = useRef<InstancedMesh>(null)
  const npcShadowRef = useRef<InstancedMesh>(null)
  const headRef = useRef<InstancedMesh>(null)
  const beamRef = useRef<InstancedMesh>(null)
  const brakeRef = useRef<InstancedMesh>(null)
  const indRef = useRef<InstancedMesh>(null)
  const pBody = useRef<(InstancedMesh | null)[]>([])
  const pLArm = useRef<(InstancedMesh | null)[]>([])
  const pRArm = useRef<(InstancedMesh | null)[]>([])
  const pLLeg = useRef<(InstancedMesh | null)[]>([])
  const pRLeg = useRef<(InstancedMesh | null)[]>([])
  const occBody = useRef<(InstancedMesh | null)[]>([])
  const occLArm = useRef<(InstancedMesh | null)[]>([])
  const occRArm = useRef<(InstancedMesh | null)[]>([])
  const occLLeg = useRef<(InstancedMesh | null)[]>([])
  const occRLeg = useRef<(InstancedMesh | null)[]>([])
  const steerWheelRef = useRef<InstancedMesh>(null)
  const cabinBenchRef = useRef<InstancedMesh>(null)
  const t = useRef(0)
  const frameRef = useRef(0)

  const glbFleet = useVehicleKit()
  const archetypes = useMemo(() => getHumanArchetypes(), [])
  const archetypeRoles = useMemo(() => archetypes.map((a) => a.role), [archetypes])
  const humanMat = useMemo(() => getHumanMaterial(), [])
  const customFleet = useMemo<VehicleRig[]>(
    () => [
      createTruckRig('#d96b1f', '#e8ecf0', 'Cargo Truck Orange'),
      createTruckRig('#1d4ed8', '#dce3ea', 'Cargo Truck Blue'),
      createMotorcycleRig('#b91c1c', '#1f2937', 'Motorcycle Red'),
      createMotorcycleRig('#1e293b', '#374151', 'Motorcycle Dark'),
      createScooterRig('#0d9488', '#334155', 'Scooter Teal'),
      createScooterRig('#d97706', '#1e293b', 'Scooter Amber'),
    ],
    [],
  )

  const fleetList = useMemo<VehicleRig[]>(() => [...glbFleet, ...customFleet], [glbFleet, customFleet])
  const fleetDyn = useMemo<AiVehicleDynamics[]>(
    () => fleetList.map((r) => getVehicleDynamics(r.name)),
    [fleetList],
  )
  const fleetOccSpecs = useMemo<VehicleOccupantSpec[]>(
    () => fleetList.map((r) => getVehicleOccupantSpec(r.name, r.length, r.width, r.height)),
    [fleetList],
  )
  const interiorAssets = useMemo(() => {
    const wheelGeo = new TorusGeometry(1, 0.14, 6, 14)
    const benchGeo = new BoxGeometry(1, 1, 1)
    const darkMat = new MeshStandardMaterial({ color: '#1b2430', roughness: 0.78, metalness: 0.12 })
    return { wheelGeo, benchGeo, darkMat }
  }, [])
  useEffect(() => {
    return () => {
      interiorAssets.wheelGeo.dispose()
      interiorAssets.benchGeo.dispose()
      interiorAssets.darkMat.dispose()
    }
  }, [interiorAssets])
  const shadowGeo = useMemo(() => getContactShadowGeo(), [])
  const shadowMat = useMemo(() => getContactShadowMat(), [])
  const lightGeos = useMemo(() => {
    const lens = new BoxGeometry(1, 1, 1)
    const beam = new PlaneGeometry(1, 1)
    beam.rotateX(-Math.PI / 2)
    return { lens, beam }
  }, [])
  const lightMats = useMemo(() => {
    const solid = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false })
    const beam = new MeshBasicMaterial({
      color: '#fff4cf',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    })
    return { solid, beam }
  }, [])

  useEffect(() => {
    return () => {
      lightGeos.lens.dispose()
      lightGeos.beam.dispose()
      lightMats.solid.dispose()
      lightMats.beam.dispose()
    }
  }, [lightGeos, lightMats])

  const archCursorRef = useRef<number[]>([])
  if (archCursorRef.current.length !== archetypes.length) {
    archCursorRef.current = new Array(archetypes.length).fill(0)
  }
  const occBodyCursorRef = useRef<number[]>([])
  const occLimbCursorRef = useRef<number[]>([])
  if (occBodyCursorRef.current.length !== archetypes.length) {
    occBodyCursorRef.current = new Array(archetypes.length).fill(0)
    occLimbCursorRef.current = new Array(archetypes.length).fill(0)
  }
  const occMaxPerArch = useMemo(() => Math.max(16, Math.ceil(cars * 0.95) + 16), [cars])

  // Mix of Indian men, women, children, seniors, traffic police, shopkeepers & workers
  const pedestrianPool = useMemo(() => {
    const counts = new Array(archetypes.length).fill(0)
    for (let i = 0; i < people; i++) counts[i % archetypes.length]++
    return counts
  }, [people, archetypes.length])

  // Cap active AI vehicles proportionally to actual existing traversable road length
  const activeCars = useMemo(() => {
    if (!aiTrafficEnabled || cars <= 0 || roadGraph.traversableEdgeIndices.length === 0) return 0
    const byRoadLen = Math.floor(roadGraph.totalLengthM / 22)
    if (!roadGraph.includeBaseGrid) {
      return Math.min(cars, Math.max(1, byRoadLen))
    }
    return Math.min(cars, Math.max(6, byRoadLen))
  }, [aiTrafficEnabled, cars, roadGraph.includeBaseGrid, roadGraph.totalLengthM, roadGraph.traversableEdgeIndices.length])

  const agents = useMemo<AgentState[]>(() => {
    const valid = roadGraph.traversableEdgeIndices
    return Array.from({ length: cars + people }, (_, i) => {
      const car = i < cars
      const archIdx = car ? 0 : (i - cars) % archetypes.length
      const arch = archetypes[archIdx]
      const running = !car && i % 13 === 0 && arch.role !== 'senior' && arch.role !== 'police' && arch.role !== 'shopkeeper'
      const basePedSpeed = car ? 0 : arch.walkSpeed * (running ? 1.75 : 1)
      const dyn = car ? fleetDyn[i % fleetDyn.length] : null
      const speed = car
        ? dyn?.kind === 'bike'
          ? 8.5 + (i % 4)
          : dyn?.kind === 'auto'
            ? 6.8 + (i % 3)
            : dyn?.kind === 'bus' || dyn?.kind === 'truck'
              ? 6.2 + (i % 3)
              : 7.5 + (i % 5)
        : basePedSpeed
      const rigForMass = car ? fleetList[i % fleetList.length] : null
      const catGuess =
        dyn?.kind === 'bus' || dyn?.kind === 'truck'
          ? 'bus'
          : dyn?.kind === 'auto'
            ? 'auto'
            : dyn?.kind === 'bike'
              ? 'bike'
              : 'car'

      const initEdge = valid.length > 0 ? roadGraph.edges[valid[(i * 7) % valid.length]] : null
      const sInit = initEdge ? (i * 17.3) % Math.max(1, initEdge.length) : 0
      const sideSign = i % 2 ? 1 : -1
      const pose = initEdge
        ? sampleEdgePose(initEdge, sInit, car ? 0 : getSidewalkOffset(initEdge.width, sideSign))
        : { x: 0, y: 0.055, z: 0, tx: 1, tz: 0, yaw: 0, isBridge: false }

      const initRole = arch.role
      const initPedState: PedRoutineState = car
        ? 'walk'
        : initRole === 'police' || initRole === 'shopkeeper'
          ? 'shop'
          : initRole === 'senior' && i % 4 === 0
            ? 'sit'
            : 'walk'

      // Assign realistic driver + passengers for every AI vehicle type
      let driverArchIdx = 0
      const basePaxArchs: number[] = []
      if (car) {
        const occSpec = fleetOccSpecs[i % fleetOccSpecs.length]
        driverArchIdx = selectOccupantArchetypeIndex(occSpec.vehicleClass, 'driver', archetypeRoles, i * 13 + 7)
        const vc = occSpec.vehicleClass
        const paxCount =
          vc === 'citybus' || vc === 'coach'
            ? 4 + (i % 4)
            : vc === 'minibus'
              ? 3 + (i % 3)
              : vc === 'auto'
                ? i % 3 === 0 ? 0 : 1 + (i % 2)
                : vc === 'motorcycle' || vc === 'scooter'
                  ? i % 5 < 2 ? 1 : 0
                  : vc === 'truck'
                    ? i % 3 === 0 ? 1 : 0
                    : vc === 'police'
                      ? 1
                      : vc === 'taxi' || vc === 'van'
                        ? 1 + (i % 2)
                        : i % 3 === 0 ? 1 : 0
        const cap = Math.min(occSpec.passengerSeats.length, paxCount)
        for (let pk = 0; pk < cap; pk++) {
          basePaxArchs.push(
            vc === 'police'
              ? selectOccupantArchetypeIndex('police', 'driver', archetypeRoles, i + pk)
              : selectOccupantArchetypeIndex(vc, 'passenger', archetypeRoles, i * 7 + pk * 11 + 3),
          )
        }
      }

      return {
        id: car ? `ai_veh_${i}` : `ai_ped_${i}`,
        car,
        edgeId: initEdge?.id ?? '',
        plannedNextEdgeId: '',
        plannedTurnSign: 0,
        s: sInit,
        lastX: pose.x,
        lastY: pose.y,
        lastZ: pose.z,
        lastYaw: pose.yaw,
        lastTx: pose.tx,
        lastTz: pose.tz,
        sideSign,
        laneOffset: 0,
        targetLaneOffset: 0,
        overtakeTimer: 0,
        overtakeSign: 0,
        speed,
        curSpeed: car ? Math.min(speed, initEdge?.speedLimitMps ?? speed) : initPedState === 'walk' ? speed : 0,
        lastAccel: 0,
        isBraking: false,
        vx: 0,
        vz: 0,
        yawRate: 0,
        damage: 0,
        impactTimer: 0,
        stuckTimer: 0,
        mass: rigForMass ? estimateVehicleMass(catGuess, rigForMass.length, rigForMass.name) : 70,
        idle: !car && (initRole === 'police' || initRole === 'shopkeeper'),
        moving: false,
        wheelAngle: (i * 1.1) % (Math.PI * 2),
        steerAngle: 0,
        turnTimer: 0,
        pitch: 0,
        roll: 0,
        archetypeIdx: archIdx,
        running,
        walkPhase: (i * 1.7) % (Math.PI * 2),
        pedState: initPedState,
        pedTimer: initPedState === 'sit' ? 12 + (i % 10) : 0,
        crossTargetSide: sideSign,
        crossProgress: 0,
        shopOffset: 0,
        talkPartnerIdx: -1,
        busStopTimer: 0,
        lastStopKey: '',
        driverArchIdx,
        basePaxArchs,
        boardedPaxArchs: [],
        boardedBusIdx: -1,
        exitTimer: 0,
        exitX: pose.x,
        exitY: pose.y,
        exitZ: pose.z,
        exitYaw: pose.yaw,
        visible: !!initEdge && (!car || i < activeCars),
      }
    })
  }, [cars, people, archetypes, archetypeRoles, fleetList, fleetDyn, fleetOccSpecs]) // eslint-disable-line react-hooks/exhaustive-deps

  // Hide all light & shadow slots initially so skipped LOD frames never flash at world origin
  useLayoutEffect(() => {
    const hideAll = (m: InstancedMesh | null, n: number) => {
      if (!m || n <= 0) return
      for (let k = 0; k < n; k++) m.setMatrixAt(k, _hiddenMat)
      m.instanceMatrix.needsUpdate = true
    }
    hideAll(shadowRef.current, cars)
    hideAll(npcShadowRef.current, people)
    hideAll(headRef.current, cars * 2)
    hideAll(beamRef.current, cars)
    hideAll(brakeRef.current, cars * 2)
    hideAll(indRef.current, cars * 4)
  }, [cars, people])

  // Immediately hide disabled AI vehicles & lights when toggled OFF or when all roads are cleared
  useEffect(() => {
    const fleetLen = fleetList.length
    if (!aiTrafficEnabled || activeCars === 0) {
      trafficBus.aiBodies.length = 0
      for (let fIdx = 0; fIdx < fleetLen; fIdx++) {
        const count = Math.ceil((cars - fIdx) / fleetLen)
        if (count <= 0) continue
        const bGroup = bodyRefs.current[fIdx]
        if (bGroup) {
          for (let pk = 0; pk < bGroup.length; pk++) {
            const m = bGroup[pk]
            if (!m) continue
            for (let n = 0; n < count; n++) m.setMatrixAt(n, _hiddenMat)
            m.instanceMatrix.needsUpdate = true
          }
        }
        const wGroup = wheelRefs.current[fIdx]
        if (wGroup) {
          for (let wk = 0; wk < wGroup.length; wk++) {
            const m = wGroup[wk]
            if (!m) continue
            for (let n = 0; n < count; n++) m.setMatrixAt(n, _hiddenMat)
            m.instanceMatrix.needsUpdate = true
          }
        }
      }
      const hideInst = (m: InstancedMesh | null, n: number) => {
        if (!m) return
        for (let k = 0; k < n; k++) m.setMatrixAt(k, _hiddenMat)
        m.instanceMatrix.needsUpdate = true
      }
      hideInst(shadowRef.current, cars)
      hideInst(headRef.current, cars * 2)
      hideInst(beamRef.current, cars)
      hideInst(brakeRef.current, cars * 2)
      hideInst(indRef.current, cars * 4)
      for (let ai = 0; ai < archetypes.length; ai++) {
        if (occBody.current[ai]) occBody.current[ai]!.count = 0
        if (occLArm.current[ai]) occLArm.current[ai]!.count = 0
        if (occRArm.current[ai]) occRArm.current[ai]!.count = 0
        if (occLLeg.current[ai]) occLLeg.current[ai]!.count = 0
        if (occRLeg.current[ai]) occRLeg.current[ai]!.count = 0
      }
      if (steerWheelRef.current) steerWheelRef.current.count = 0
      if (cabinBenchRef.current) cabinBenchRef.current.count = 0
    }
  }, [aiTrafficEnabled, activeCars, cars, fleetList.length, archetypes.length])

  useEffect(() => {
    setTrafficTimeOfDay(time)
  }, [time])

  useFrame((_, raw) => {
    const dt = paused ? 0 : Math.min(raw, 0.05)
    if (dt === 0) return

    t.current += dt
    const now = t.current
    const frame = ++frameRef.current
    clock.t = now
    setTrafficTimeOfDay(time)
    const dayProf = getTrafficDayProfile(time)
    const lightProf = getHeadlightProfile(time, weather)
    const blinkOn = isIndicatorBlinkOn(now)
    resetJunctionDensities()

    const total = agents.length
    const pX = world.player[0]
    const pZ = world.player[1]
    const camX = camera.position.x
    const camZ = camera.position.z
    const lodNear = Math.min(58, Math.max(36, lodDist * 0.65))
    const lodMid = Math.max(96, lodDist * 1.35)
    const fleetLen = fleetList.length
    const archLen = archetypes.length
    const archCursor = archCursorRef.current
    const occBodyCursor = occBodyCursorRef.current
    const occLimbCursor = occLimbCursorRef.current
    for (let k = 0; k < archLen; k++) {
      archCursor[k] = 0
      occBodyCursor[k] = 0
      occLimbCursor[k] = 0
    }
    let steerCursor = 0
    let benchCursor = 0
    const hasRoads = roadGraph.traversableEdgeIndices.length > 0
    const distObj = world.disturbance
    const distActive = now < distObj.until

    // Track currently stopped AI bus so commuters can visibly board into real bus seats
    let activeBusStopCount = 0
    let stoppedBusIdx = -1
    let stoppedBusX = 9999
    let stoppedBusZ = 9999
    if (aiTrafficEnabled && roadGraph.includeBaseGrid) {
      for (let bi = 0; bi < activeCars; bi++) {
        const bg = agents[bi]
        if (bg.visible && bg.busStopTimer > 0) {
          stoppedBusIdx = bi
          stoppedBusX = bg.lastX
          stoppedBusZ = bg.lastZ
          activeBusStopCount++
          break
        }
      }
    }

    for (let i = 0; i < total; i++) {
      const g = agents[i]

      // ── AI Vehicle OFF / beyond road-scaled cap: hide completely ──
      if (g.car && (!aiTrafficEnabled || i >= activeCars || !hasRoads)) {
        g.visible = false
        g.curSpeed = 0
        g.moving = false
        const fIdx = i % fleetLen
        const n = (i / fleetLen) | 0
        const rig = fleetList[fIdx]
        const bGroup = bodyRefs.current[fIdx]
        if (bGroup) for (let pk = 0; pk < rig.bodyParts.length; pk++) bGroup[pk]?.setMatrixAt(n, _hiddenMat)
        const wGroup = wheelRefs.current[fIdx]
        if (wGroup) for (let wk = 0; wk < rig.wheels.length; wk++) wGroup[wk]?.setMatrixAt(n, _hiddenMat)
        shadowRef.current?.setMatrixAt(i, _hiddenMat)
        if (headRef.current) {
          headRef.current.setMatrixAt(i * 2, _hiddenMat)
          headRef.current.setMatrixAt(i * 2 + 1, _hiddenMat)
        }
        beamRef.current?.setMatrixAt(i, _hiddenMat)
        if (brakeRef.current) {
          brakeRef.current.setMatrixAt(i * 2, _hiddenMat)
          brakeRef.current.setMatrixAt(i * 2 + 1, _hiddenMat)
        }
        if (indRef.current) {
          indRef.current.setMatrixAt(i * 4, _hiddenMat)
          indRef.current.setMatrixAt(i * 4 + 1, _hiddenMat)
          indRef.current.setMatrixAt(i * 4 + 2, _hiddenMat)
          indRef.current.setMatrixAt(i * 4 + 3, _hiddenMat)
        }
        continue
      }

      // ── Validate current edge against live authoritative RoadGraph ──
      let edge = g.edgeId ? roadGraph.edgeById.get(g.edgeId) : undefined
      if (!edge || !edge.traversable) {
        if (!hasRoads) {
          g.visible = false
          if (!g.car) {
            const ai = g.archetypeIdx
            const slot = archCursor[ai]++
            pBody.current[ai]?.setMatrixAt(slot, _hiddenMat)
            pLArm.current[ai]?.setMatrixAt(slot, _hiddenMat)
            pRArm.current[ai]?.setMatrixAt(slot, _hiddenMat)
            pLLeg.current[ai]?.setMatrixAt(slot, _hiddenMat)
            pRLeg.current[ai]?.setMatrixAt(slot, _hiddenMat)
            npcShadowRef.current?.setMatrixAt(i - cars, _hiddenMat)
          }
          continue
        }
        const nextEdge = pickNearestValidEdge(roadGraph, g.lastX, g.lastZ, i + (now | 0))
        if (!nextEdge) {
          g.visible = false
          continue
        }
        edge = nextEdge
        g.edgeId = nextEdge.id
        g.plannedNextEdgeId = ''
        g.plannedTurnSign = 0
        g.s = (i * 7.1) % Math.max(1, nextEdge.length * 0.7)
        g.curSpeed = Math.min(g.curSpeed, nextEdge.speedLimitMps * 0.5)
        g.lastStopKey = ''
      }

      g.visible = true
      const effectiveSide = g.car ? 1 : g.sideSign + (g.crossTargetSide - g.sideSign) * g.crossProgress
      const pedLat = g.car ? 0 : getSidewalkOffset(edge.width, effectiveSide, g.shopOffset)
      const poseNow = sampleEdgePose(edge, g.s, g.car ? g.laneOffset : pedLat)
      const distToEnd = edge.length - g.s
      const endNode = roadGraph.nodes[edge.toNode]

      // ── Lookahead Turn Planning for AI Vehicles (enables early indicators & smooth braking) ──
      if (g.car && distToEnd < 16 && distToEnd > 0.2) {
        let planned = g.plannedNextEdgeId ? roadGraph.edgeById.get(g.plannedNextEdgeId) : undefined
        if (!planned || !planned.traversable || planned.fromNode !== edge.toNode) {
          planned = pickNextOutgoingEdge(roadGraph, edge, poseNow.tx, poseNow.tz, i + (Math.floor(now * 0.5) | 0)) ?? undefined
          g.plannedNextEdgeId = planned?.id ?? ''
          if (planned) {
            const p0 = planned.points[0]
            g.plannedTurnSign = p0 ? computeTurnSign(poseNow.tx, poseNow.tz, p0.tx, p0.tz) : 0
          } else {
            g.plannedTurnSign = 0
          }
        }
      } else if (g.car && distToEnd >= 18) {
        g.plannedNextEdgeId = ''
        g.plannedTurnSign = 0
      }

      // ── Adaptive Traffic Signal Check at end of road edge ──
      let red = false
      let pedSignalWalk = true
      let nearSignalJunc = false
      if (endNode && distToEnd < 16) {
        const sigJunc = getJunctionAt(endNode.x, endNode.z)
        if (sigJunc && Math.hypot(endNode.x - sigJunc.x, endNode.z - sigJunc.z) < 4.5) {
          nearSignalJunc = true
          const isEw = Math.abs(poseNow.tx) > Math.abs(poseNow.tz)
          const sigState = getSignalState(now, sigJunc.x, sigJunc.z, isEw, time)
          if (g.car) addJunctionQueue(sigJunc.x, sigJunc.z, isEw, 1)
          const stopAt = g.car ? 4.4 : 2.9
          const shouldHold = sigState.phase === 'red' || (sigState.phase === 'yellow' && distToEnd > 3.6)
          red = shouldHold && distToEnd > stopAt - 1.4 && distToEnd < stopAt + 11
          pedSignalWalk = sigState.pedWalk
        }
      }

      // ── Distance LOD tier check ──
      const dxCam = poseNow.x - camX
      const dzCam = poseNow.z - camZ
      const lodTier = computeLodTier(dxCam * dxCam + dzCam * dzCam, lodNear, lodMid)

      if (g.car) {
        const fIdx = i % fleetLen
        const n = (i / fleetLen) | 0
        const rig = fleetList[fIdx]
        const dyn = fleetDyn[fIdx]

        // Collision feedback from player/AI impacts
        const fb = trafficBus.pendingAiImpacts.get(g.id)
        if (fb) {
          g.vx += fb.dvx
          g.vz += fb.dvz
          g.yawRate = Math.max(-2.8, Math.min(2.8, g.yawRate + fb.dYawRate))
          g.damage = Math.min(100, g.damage + fb.damageDelta)
          g.impactTimer = Math.max(g.impactTimer, fb.damageDelta > 6 ? 2.8 : 1.35)
          g.curSpeed = Math.max(0, g.curSpeed * (fb.damageDelta > 8 ? 0.12 : 0.45))
          const alongSep = fb.sepX * poseNow.tx + fb.sepZ * poseNow.tz
          g.s = Math.max(0, Math.min(edge.length, g.s + alongSep))
          trafficBus.pendingAiImpacts.delete(g.id)
        }

        // Safe following gap, smooth speed matching & realistic overtaking
        let blockedAhead = false
        let leadSpeedLimit = Infinity
        let overtakingNow = false
        if (g.impactTimer > 0) {
          g.impactTimer = Math.max(0, g.impactTimer - dt)
          g.vx *= Math.max(0, 1 - 3.6 * dt)
          g.vz *= Math.max(0, 1 - 3.6 * dt)
          g.yawRate *= Math.max(0, 1 - 3.2 * dt)
          blockedAhead = true
        } else {
          if (g.overtakeTimer > 0) {
            g.overtakeTimer = Math.max(0, g.overtakeTimer - dt)
            if (g.overtakeTimer <= 0) g.overtakeSign = 0
          }
          const safeDist = rig.length * 0.5 + 3.4 + g.curSpeed * 0.58
          const dxP = pX - poseNow.x
          const dzP = pZ - poseNow.z
          const pf = dxP * poseNow.tx + dzP * poseNow.tz
          const pLat = Math.abs(dxP * poseNow.tz - dzP * poseNow.tx)
          if (pf > 0 && pf < safeDist + 1.2 && pLat < rig.width * 0.5 + 1.05) {
            blockedAhead = true
            leadSpeedLimit = 0
          } else {
            let slowAhead: AgentState | null = null
            let slowGap = Infinity
            for (let j = 0; j < activeCars; j++) {
              if (j === i) continue
              const other = agents[j]
              if (!other.visible) continue
              if (other.edgeId === g.edgeId) {
                const gap = other.s - g.s
                const latDiff = Math.abs(other.laneOffset - g.laneOffset)
                if (gap > 0 && gap < safeDist + 5.0 && latDiff < rig.width * 0.72 + 0.65) {
                  if (gap < safeDist) {
                    blockedAhead = true
                    leadSpeedLimit = Math.min(leadSpeedLimit, other.curSpeed * 0.92)
                  }
                  if (gap < slowGap) {
                    slowGap = gap
                    slowAhead = other
                  }
                }
              } else {
                const dxO = other.lastX - poseNow.x
                const dzO = other.lastZ - poseNow.z
                const distLim = safeDist + 2.5
                if (dxO * dxO + dzO * dzO > distLim * distLim) continue
                const fwd = dxO * poseNow.tx + dzO * poseNow.tz
                const lat = Math.abs(dxO * poseNow.tz - dzO * poseNow.tx)
                const align = other.lastTx * poseNow.tx + other.lastTz * poseNow.tz
                if (fwd > 0.6 && fwd < safeDist && lat < 1.8 && align > 0.3) {
                  blockedAhead = true
                  leadSpeedLimit = Math.min(leadSpeedLimit, other.curSpeed * 0.85)
                }
              }
            }

            // Smart Indian lane-aware overtaking on wider roads or nimble bikes/autos
            const maxLat = computeMaxLateralOffset(edge.width, rig.width, edge.lanes)
            const canOvertakeRoad = edge.width >= 6.8 || (dyn.nimblePass && edge.width >= 5.0)
            if (
              slowAhead &&
              !red &&
              distToEnd > 11 &&
              canOvertakeRoad &&
              maxLat >= 0.75 &&
              g.overtakeTimer <= 0 &&
              (slowAhead.curSpeed < g.speed * 0.72 || slowAhead.impactTimer > 0)
            ) {
              // Prefer overtaking toward right (-1 in +Z-forward LHT frame!) or opposite side if near curb
              const passSign: -1 | 1 = slowAhead.laneOffset > 0 ? -1 : 1
              const candidateOffset = clampLaneOffset(
                passSign * Math.min(maxLat, rig.width * 0.85 + 0.55),
                edge.width,
                rig.width,
                edge.lanes,
              )
              if (Math.abs(candidateOffset - slowAhead.laneOffset) > 0.95) {
                let passClear = true
                for (let j = 0; j < activeCars; j++) {
                  if (j === i) continue
                  const occ = agents[j]
                  if (!occ.visible || occ.edgeId !== g.edgeId) continue
                  const dS = occ.s - g.s
                  if (dS > -3.5 && dS < safeDist + 9.0 && Math.abs(occ.laneOffset - candidateOffset) < rig.width * 0.8 + 0.6) {
                    passClear = false
                    break
                  }
                }
                if (passClear) {
                  g.overtakeSign = passSign
                  g.overtakeTimer = 2.4
                  g.targetLaneOffset = candidateOffset
                  blockedAhead = false
                }
              }
            }
          }

          if (g.overtakeTimer > 0) {
            overtakingNow = true
            g.targetLaneOffset = clampLaneOffset(
              g.overtakeSign * Math.min(maxLatSafe(edge.width, rig.width, edge.lanes), rig.width * 0.85 + 0.55),
              edge.width,
              rig.width,
              edge.lanes,
            )
          } else {
            g.targetLaneOffset = 0
            // Polite dodge when player honks nearby (strictly clamped inside carriageway!)
            if (!blockedAhead && distActive && distObj.kind === 'horn') {
              if (Math.hypot(poseNow.x - distObj.x, poseNow.z - distObj.z) < 9.5) {
                g.targetLaneOffset = clampLaneOffset(0.55, edge.width, rig.width, edge.lanes)
              }
            }
          }

          g.laneOffset += (g.targetLaneOffset - g.laneOffset) * Math.min(1, dt * 2.5)
          g.laneOffset = clampLaneOffset(g.laneOffset, edge.width, rig.width, edge.lanes)
        }

        // AI buses dwell briefly at real bus stops (Full City mode)
        let atBusStop = false
        if (roadGraph.includeBaseGrid && dyn.kind === 'bus') {
          if (g.busStopTimer > 0) {
            g.busStopTimer = Math.max(0, g.busStopTimer - dt)
            atBusStop = true
          } else {
            let nearKey = ''
            for (let sIdx = 0; sIdx < _busStopCoords.length; sIdx++) {
              const [sx, sz] = _busStopCoords[sIdx]
              if (Math.hypot(poseNow.x - sx, poseNow.z - sz) < 2.8) {
                nearKey = `${sx},${sz}`
                break
              }
            }
            if (nearKey && nearKey !== g.lastStopKey) {
              g.busStopTimer = 4.2
              g.lastStopKey = nearKey
              atBusStop = true
            } else if (!nearKey && g.lastStopKey) {
              const [lx, lz] = g.lastStopKey.split(',').map(Number)
              if (Math.hypot(poseNow.x - lx, poseNow.z - lz) > 10) g.lastStopKey = ''
            }
          }
        }

        // Anti-deadlock recovery prevents permanent traffic jams
        if (blockedAhead && g.impactTimer <= 0 && !red && !atBusStop) {
          g.stuckTimer += dt
          if (g.stuckTimer > 4.2) {
            g.stuckTimer = 0
            g.targetLaneOffset = 0
            g.laneOffset = 0
            g.s = Math.min(edge.length, g.s + 0.45)
            g.damage = Math.max(0, g.damage - 20)
          }
        } else {
          g.stuckTimer = 0
        }

        // Compute realistic target speed (respecting road limits, turn speed, red-light ramp & lead car)
        const maxAllowed = Math.min(g.speed * dayProf.speedMultiplier, edge.speedLimitMps) * (g.damage > 60 ? 0.65 : 1)
        let targetSpeed = maxAllowed
        if (g.impactTimer > 0 || atBusStop) {
          targetSpeed = 0
        } else if (red) {
          targetSpeed = computeSignalApproachSpeed(distToEnd, 4.4, maxAllowed, dyn.brakeMps2)
        } else if (blockedAhead) {
          targetSpeed = Math.min(leadSpeedLimit, maxAllowed * 0.1)
        } else if (g.plannedTurnSign !== 0 && distToEnd < 10) {
          targetSpeed = Math.min(maxAllowed, dyn.turnSpeedMps)
        }

        const prevSpeed = g.curSpeed
        const rate = targetSpeed > g.curSpeed ? dyn.accelMps2 : dyn.brakeMps2
        const maxDelta = rate * dt
        if (Math.abs(targetSpeed - g.curSpeed) <= maxDelta) {
          g.curSpeed = targetSpeed
        } else {
          g.curSpeed += Math.sign(targetSpeed - g.curSpeed) * maxDelta
        }
        g.curSpeed = Math.max(0, g.curSpeed)
        g.lastAccel = (g.curSpeed - prevSpeed) / dt
        g.moving = g.curSpeed > 0.08
        g.isBraking = g.lastAccel < -0.55 || red || atBusStop || g.curSpeed < 0.25

        // Advance along RoadGraph edge & follow planned outgoing turn seamlessly
        if (g.moving) {
          g.s += g.curSpeed * dt
          if (g.s >= edge.length) {
            const overflow = g.s - edge.length
            let nextEdge = g.plannedNextEdgeId ? roadGraph.edgeById.get(g.plannedNextEdgeId) : undefined
            if (!nextEdge || !nextEdge.traversable || nextEdge.fromNode !== edge.toNode) {
              nextEdge = pickNextOutgoingEdge(roadGraph, edge, poseNow.tx, poseNow.tz, i + ((now * 7) | 0)) ?? undefined
            }
            if (nextEdge) {
              const nextPose0 = sampleEdgePose(nextEdge, 0, 0)
              const crossY = poseNow.tx * nextPose0.tz - poseNow.tz * nextPose0.tx
              g.steerAngle = Math.max(-0.42, Math.min(0.42, crossY * 0.5))
              g.turnTimer = 0.55
              edge = nextEdge
              g.edgeId = nextEdge.id
              g.plannedNextEdgeId = ''
              g.plannedTurnSign = 0
              g.overtakeTimer = 0
              g.overtakeSign = 0
              g.s = Math.min(overflow, Math.max(0, nextEdge.length - 0.1))
            } else {
              g.s = edge.length
              g.curSpeed = 0
              g.moving = false
            }
          }
        }

        if (g.turnTimer > 0) g.turnTimer -= dt
        else g.steerAngle *= Math.max(0, 1 - dt * 6)

        const pose = sampleEdgePose(edge, g.s, g.laneOffset)
        const x = pose.x
        const y = pose.y
        const z = pose.z
        const yaw = pose.yaw + g.yawRate * 0.14

        if (g.turnTimer <= 0) {
          let dYaw = yaw - g.lastYaw
          while (dYaw > Math.PI) dYaw -= Math.PI * 2
          while (dYaw < -Math.PI) dYaw += Math.PI * 2
          const curveSteer = Math.max(-0.32, Math.min(0.32, dYaw * 1.4))
          g.steerAngle += (curveSteer - g.steerAngle) * Math.min(1, dt * 8)
        }

        g.lastX = x
        g.lastY = y
        g.lastZ = z
        g.lastYaw = yaw
        g.lastTx = pose.tx
        g.lastTz = pose.tz

        if (g.impactTimer <= 0) {
          g.vx = Math.sin(yaw) * g.curSpeed
          g.vz = Math.cos(yaw) * g.curSpeed
          g.yawRate *= Math.max(0, 1 - dt * 5)
        }

        const deckY = Math.max(ROAD_TOP_Y, y)

        // Sync physics body every frame for accurate collisions even at Mid/Far LOD
        let body = trafficBus.aiBodies[i] as VehiclePhysicsBody | undefined
        if (!body) {
          body = {
            id: g.id,
            x,
            y: deckY,
            z,
            yaw,
            vx: g.vx,
            vz: g.vz,
            yawRate: g.yawRate,
            halfLength: Math.max(0.8, rig.length * 0.5),
            halfWidth: Math.max(0.42, rig.width * 0.5),
            height: 1.55,
            mass: g.mass,
            stalled: g.damage >= 90,
            damage: g.damage,
            impactTimer: g.impactTimer,
          }
          trafficBus.aiBodies[i] = body
        } else {
          body.x = x
          body.y = deckY
          body.z = z
          body.yaw = yaw
          body.vx = g.vx
          body.vz = g.vz
          body.yawRate = g.yawRate
          body.stalled = g.damage >= 90
          body.damage = g.damage
          body.impactTimer = g.impactTimer
        }

        // Distance-based LOD update throttling for rendering matrices (always render frame 1 cleanly)
        const skipRender =
          frame > 1 && ((lodTier === 1 && ((frame + i) & 1) !== 0) || (lodTier === 2 && ((frame + i) & 3) !== 0))
        if (skipRender) continue

        const wLen = rig.wheels.length
        const wheelRadius = wLen > 0 ? rig.wheels[0].radius : 0.3
        g.wheelAngle += (g.curSpeed * dt * (lodTier === 0 ? 1 : lodTier === 1 ? 2 : 4)) / Math.max(0.12, wheelRadius)

        let targetPitch = -g.lastAccel * 0.0028
        if (targetPitch > 0.03) targetPitch = 0.03
        else if (targetPitch < -0.03) targetPitch = -0.03
        const speedNorm = g.curSpeed < 6 ? g.curSpeed / 6 : 1
        const targetRoll = -g.steerAngle * speedNorm * 0.085
        const sLerp = Math.min(1, dt * 8)
        g.pitch += (targetPitch - g.pitch) * sLerp
        g.roll += (targetRoll - g.roll) * sLerp

        const bounce = lodTier === 0 && g.curSpeed > 0.4 ? Math.sin(now * 14 + i * 2.3) * 0.006 : 0
        o.position.set(x, deckY + bounce, z)
        o.rotation.set(lodTier === 2 ? 0 : g.pitch, yaw, lodTier === 2 ? 0 : g.roll, 'YXZ')
        o.scale.setScalar(1)
        o.updateMatrix()
        _vehMat.copy(o.matrix)

        const bGroup = bodyRefs.current[fIdx]
        if (bGroup) {
          for (let pk = 0; pk < rig.bodyParts.length; pk++) bGroup[pk]?.setMatrixAt(n, _vehMat)
        }

        if (wLen > 0) {
          const wGroup = wheelRefs.current[fIdx]
          if (wGroup) {
            if (lodTier === 0) {
              for (let wk = 0; wk < wLen; wk++) {
                const wSpec = rig.wheels[wk]
                _wheelObj.position.set(wSpec.offset[0], wSpec.offset[1], wSpec.offset[2])
                _wheelObj.rotation.set(g.wheelAngle, wSpec.isFront ? g.steerAngle : 0, 0, 'YXZ')
                _wheelObj.scale.setScalar(1)
                _wheelObj.updateMatrix()
                _wheelMat.multiplyMatrices(_vehMat, _wheelObj.matrix)
                wGroup[wk]?.setMatrixAt(n, _wheelMat)
              }
            } else {
              // At Mid/Far LOD skip per-frame steering math & keep wheels attached cleanly in neutral pose
              for (let wk = 0; wk < wLen; wk++) {
                const wSpec = rig.wheels[wk]
                _wheelObj.position.set(wSpec.offset[0], wSpec.offset[1], wSpec.offset[2])
                _wheelObj.rotation.set(g.wheelAngle, 0, 0)
                _wheelObj.scale.setScalar(1)
                _wheelObj.updateMatrix()
                _wheelMat.multiplyMatrices(_vehMat, _wheelObj.matrix)
                wGroup[wk]?.setMatrixAt(n, _wheelMat)
              }
            }
          }
        }

        // Vehicle Ground Contact Shadow (hidden in Far LOD)
        if (shadowRef.current) {
          if (lodTier < 2) {
            o.position.set(x, deckY + 0.008, z)
            o.rotation.set(0, yaw, 0)
            o.scale.set(rig.width * 1.28, 1, rig.length * 1.16)
            o.updateMatrix()
            shadowRef.current.setMatrixAt(i, o.matrix)
          } else {
            shadowRef.current.setMatrixAt(i, _hiddenMat)
          }
        }

        // ── Visible Seated Driver, Steering Control, Interior Bench & Passengers (LOD-aware) ──
        if (g.damage < 100 && (!lodTier || fleetOccSpecs[fIdx].isOpenTwoWheeler || lodTier === 1)) {
          const occSpec = fleetOccSpecs[fIdx]
          const isBike = occSpec.isOpenTwoWheeler

          // Steering wheel / handlebar (Near LOD for closed cabs; rotates live with g.steerAngle!)
          if (lodTier === 0 && occSpec.showSteeringControl && steerWheelRef.current && steerCursor < cars) {
            const st = occSpec.steering
            _steerObj.position.set(st.x, st.y, st.z)
            _steerObj.rotation.set(st.tiltX, 0, g.steerAngle * 2.2, 'YXZ')
            _steerObj.scale.set(st.radius, st.radius, 0.25)
            _steerObj.updateMatrix()
            _steerMat.multiplyMatrices(_vehMat, _steerObj.matrix)
            steerWheelRef.current.setMatrixAt(steerCursor++, _steerMat)
          }

          // Subtle dark interior floor/seat backing for closed GLB cabs so windows show realistic depth
          if (lodTier < 2 && !isBike && occSpec.windowSpec.enabled && cabinBenchRef.current && benchCursor < cars) {
            const ws = occSpec.windowSpec
            _steerObj.position.set(0, Math.max(ws.interiorFloorY + 0.14, occSpec.driverSeat.seatY - 0.16), (ws.sideMinZ + ws.sideMaxZ) * 0.5)
            _steerObj.rotation.set(0, 0, 0)
            _steerObj.scale.set(rig.width * 0.68, 0.26, Math.max(0.9, (ws.sideMaxZ - ws.sideMinZ) * 0.88))
            _steerObj.updateMatrix()
            _steerMat.multiplyMatrices(_vehMat, _steerObj.matrix)
            cabinBenchRef.current.setMatrixAt(benchCursor++, _steerMat)
          }

          // Helper to stamp an articulated seated occupant attached cleanly to _vehMat
          const stampOccupant = (seatIdx: number, archIdxOcc: number, isDriver: boolean, withLimbs: boolean) => {
            const seat = isDriver ? occSpec.driverSeat : occSpec.passengerSeats[seatIdx]
            if (!seat) return
            const bMesh = occBody.current[archIdxOcc]
            const bSlot = occBodyCursor[archIdxOcc]
            if (!bMesh || bSlot >= occMaxPerArch) return
            const poseOcc = computeSeatedPose(seat, now, i * 1.9 + seatIdx * 2.7, g.steerAngle, g.curSpeed, isBike)
            _occObj.position.set(seat.x, poseOcc.originY, seat.z)
            _occObj.rotation.set(poseOcc.torsoPitch, poseOcc.torsoYaw, poseOcc.torsoRoll, 'YXZ')
            _occObj.scale.setScalar(seat.scale)
            _occObj.updateMatrix()
            _occMat.multiplyMatrices(_vehMat, _occObj.matrix)
            bMesh.setMatrixAt(bSlot, _occMat)
            occBodyCursor[archIdxOcc] = bSlot + 1

            if (withLimbs) {
              const lSlot = occLimbCursor[archIdxOcc]
              if (lSlot < occMaxPerArch) {
                const lArmM = occLArm.current[archIdxOcc]
                const rArmM = occRArm.current[archIdxOcc]
                const lLegM = occLLeg.current[archIdxOcc]
                const rLegM = occRLeg.current[archIdxOcc]
                if (lArmM) {
                  _occLimbObj.position.set(-0.22, 1.24, 0)
                  _occLimbObj.rotation.set(poseOcc.leftArmX, 0, poseOcc.leftArmZ)
                  _occLimbObj.scale.setScalar(1)
                  _occLimbObj.updateMatrix()
                  _occLimbMat.multiplyMatrices(_occMat, _occLimbObj.matrix)
                  lArmM.setMatrixAt(lSlot, _occLimbMat)
                }
                if (rArmM) {
                  _occLimbObj.position.set(0.22, 1.24, 0)
                  _occLimbObj.rotation.set(poseOcc.rightArmX, 0, poseOcc.rightArmZ)
                  _occLimbObj.scale.setScalar(1)
                  _occLimbObj.updateMatrix()
                  _occLimbMat.multiplyMatrices(_occMat, _occLimbObj.matrix)
                  rArmM.setMatrixAt(lSlot, _occLimbMat)
                }
                if (lLegM) {
                  _occLimbObj.position.set(-0.1, 0.72, 0)
                  _occLimbObj.rotation.set(poseOcc.leftLegX, 0, poseOcc.leftLegZ)
                  _occLimbObj.scale.setScalar(1)
                  _occLimbObj.updateMatrix()
                  _occLimbMat.multiplyMatrices(_occMat, _occLimbObj.matrix)
                  lLegM.setMatrixAt(lSlot, _occLimbMat)
                }
                if (rLegM) {
                  _occLimbObj.position.set(0.1, 0.72, 0)
                  _occLimbObj.rotation.set(poseOcc.rightLegX, 0, poseOcc.rightLegZ)
                  _occLimbObj.scale.setScalar(1)
                  _occLimbObj.updateMatrix()
                  _occLimbMat.multiplyMatrices(_occMat, _occLimbObj.matrix)
                  rLegM.setMatrixAt(lSlot, _occLimbMat)
                }
                occLimbCursor[archIdxOcc] = lSlot + 1
              }
            }
          }

          // Driver / Rider ALWAYS seated in every active AI vehicle (full limbs in Near LOD + open bikes in Mid)
          stampOccupant(-1, g.driverArchIdx, true, lodTier === 0 || (isBike && lodTier === 1))

          // Passengers: base commuters + any NPC who visibly boarded this exact AI bus!
          if (lodTier < 2) {
            const maxSeats = occSpec.passengerSeats.length
            let seatOut = 0
            for (let pk = 0; pk < g.basePaxArchs.length && seatOut < maxSeats; pk++) {
              stampOccupant(seatOut++, g.basePaxArchs[pk], false, lodTier === 0 || isBike)
            }
            for (let bk = 0; bk < g.boardedPaxArchs.length && seatOut < maxSeats; bk++) {
              stampOccupant(seatOut++, g.boardedPaxArchs[bk], false, lodTier === 0)
            }
          }
        }

        // ── AI Vehicle Headlights, Ground Beam Cones, Brake/Tail Lamps & Blinking Indicators ──
        const halfL = rig.length * 0.5
        const halfW = rig.width * 0.5
        const ly = dyn.lightHeightY
        const lampSpreadX = Math.max(0.28, halfW - 0.22)

        if (headRef.current) {
          if (lodTier < 2 && (lightProf.lensOn || dyn.kind === 'bike')) {
            const hCol = lightProf.lensOn ? _colHead : _colHeadDrl
            if (dyn.singleHeadlight) {
              _lightObj.position.set(0, ly, halfL + 0.01)
              _lightObj.rotation.set(0, 0, 0)
              _lightObj.scale.set(0.16, 0.12, 0.06)
              _lightObj.updateMatrix()
              _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
              headRef.current.setMatrixAt(i * 2, _lightMat)
              headRef.current.setColorAt(i * 2, hCol)
              headRef.current.setMatrixAt(i * 2 + 1, _hiddenMat)
            } else {
              for (let sgn = 0; sgn < 2; sgn++) {
                _lightObj.position.set(sgn === 0 ? lampSpreadX : -lampSpreadX, ly, halfL + 0.01)
                _lightObj.rotation.set(0, 0, 0)
                _lightObj.scale.set(0.22, 0.1, 0.06)
                _lightObj.updateMatrix()
                _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
                headRef.current.setMatrixAt(i * 2 + sgn, _lightMat)
                headRef.current.setColorAt(i * 2 + sgn, hCol)
              }
            }
          } else {
            headRef.current.setMatrixAt(i * 2, _hiddenMat)
            headRef.current.setMatrixAt(i * 2 + 1, _hiddenMat)
          }
        }

        if (beamRef.current) {
          if (lightProf.beamOn && lodTier === 0) {
            _lightObj.position.set(0, 0.04, halfL + 3.4)
            _lightObj.rotation.set(0, 0, 0)
            _lightObj.scale.set(dyn.singleHeadlight ? 1.5 : rig.width * 1.45, 1, 6.4)
            _lightObj.updateMatrix()
            _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
            beamRef.current.setMatrixAt(i, _lightMat)
          } else {
            beamRef.current.setMatrixAt(i, _hiddenMat)
          }
        }

        if (brakeRef.current) {
          const showRear = lodTier < 2 && (g.isBraking || lightProf.nightTailOn)
          if (showRear) {
            const rCol = g.isBraking ? _colBrake : _colTail
            if (dyn.kind === 'bike') {
              _lightObj.position.set(0, ly - 0.04, -halfL - 0.01)
              _lightObj.rotation.set(0, 0, 0)
              _lightObj.scale.set(0.16, 0.08, 0.05)
              _lightObj.updateMatrix()
              _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
              brakeRef.current.setMatrixAt(i * 2, _lightMat)
              brakeRef.current.setColorAt(i * 2, rCol)
              brakeRef.current.setMatrixAt(i * 2 + 1, _hiddenMat)
            } else {
              for (let sgn = 0; sgn < 2; sgn++) {
                _lightObj.position.set(sgn === 0 ? lampSpreadX : -lampSpreadX, ly, -halfL - 0.01)
                _lightObj.rotation.set(0, 0, 0)
                _lightObj.scale.set(0.24, 0.11, 0.05)
                _lightObj.updateMatrix()
                _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
                brakeRef.current.setMatrixAt(i * 2 + sgn, _lightMat)
                brakeRef.current.setColorAt(i * 2 + sgn, rCol)
              }
            }
          } else {
            brakeRef.current.setMatrixAt(i * 2, _hiddenMat)
            brakeRef.current.setMatrixAt(i * 2 + 1, _hiddenMat)
          }
        }

        if (indRef.current) {
          const activeIndDir: -1 | 0 | 1 = overtakingNow
            ? g.overtakeSign
            : g.plannedTurnSign !== 0
              ? g.plannedTurnSign
              : g.turnTimer > 0 && Math.abs(g.steerAngle) > 0.12
                ? g.steerAngle > 0
                  ? 1
                  : -1
                : 0
          if (lodTier < 2 && activeIndDir !== 0 && blinkOn) {
            const xSide = activeIndDir > 0 ? lampSpreadX + 0.06 : -(lampSpreadX + 0.06)
            // Front blinker
            _lightObj.position.set(xSide, ly, halfL + 0.015)
            _lightObj.rotation.set(0, 0, 0)
            _lightObj.scale.set(0.11, 0.08, 0.05)
            _lightObj.updateMatrix()
            _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
            indRef.current.setMatrixAt(i * 4, _lightMat)
            indRef.current.setColorAt(i * 4, _colInd)
            // Rear blinker
            _lightObj.position.set(xSide, ly, -halfL - 0.015)
            _lightObj.updateMatrix()
            _lightMat.multiplyMatrices(_vehMat, _lightObj.matrix)
            indRef.current.setMatrixAt(i * 4 + 1, _lightMat)
            indRef.current.setColorAt(i * 4 + 1, _colInd)
            indRef.current.setMatrixAt(i * 4 + 2, _hiddenMat)
            indRef.current.setMatrixAt(i * 4 + 3, _hiddenMat)
          } else {
            indRef.current.setMatrixAt(i * 4, _hiddenMat)
            indRef.current.setMatrixAt(i * 4 + 1, _hiddenMat)
            indRef.current.setMatrixAt(i * 4 + 2, _hiddenMat)
            indRef.current.setMatrixAt(i * 4 + 3, _hiddenMat)
          }
        }
      } else {
        // ── Realistic Indian NPC Characters: Daily Routines, Safe Crossing, Anti-Slide Kinematics & LOD ──
        const ai = g.archetypeIdx
        const slot = archCursor[ai]++
        const arch = archetypes[ai]
        const sc = arch.scale
        const role = arch.role
        const pSlot = i - cars

        // Check disturbance reactions
        const nearDist = distActive && Math.hypot(poseNow.x - distObj.x, poseNow.z - distObj.z) < 11
        const reactHorn = nearDist && distObj.kind === 'horn'
        const reactDance = nearDist && distObj.kind === 'dance'
        const reactFight = nearDist && distObj.kind === 'fight'
        const reactTalk = nearDist && distObj.kind === 'talk'

        // Advance daily routine timer & state transitions
        if (g.pedTimer > 0) g.pedTimer = Math.max(0, g.pedTimer - dt)

        // Check if near a bus stop in Full City mode
        let nearBusStop = false
        if (roadGraph.includeBaseGrid && !g.idle && role !== 'child' && (i % 5 === 0)) {
          for (let bs = 0; bs < _busStopCoords.length; bs++) {
            const [bx, bz] = _busStopCoords[bs]
            if (Math.hypot(poseNow.x - bx, poseNow.z - bz) < 4.5) {
              nearBusStop = true
              break
            }
          }
        }

        if (g.pedState === 'cross') {
          g.crossProgress = Math.min(1, g.crossProgress + dt * 0.42 * (g.running ? 1.5 : 1))
          g.curSpeed = Math.max(arch.walkSpeed, g.speed)
          g.moving = true
          if (g.crossProgress >= 1) {
            g.sideSign = g.crossTargetSide
            g.crossProgress = 0
            g.pedState = 'walk'
            g.pedTimer = 3.0
          }
        } else if (g.pedState === 'wait_cross') {
          g.curSpeed = 0
          g.moving = false
          if (pedSignalWalk || g.pedTimer <= 0) {
            g.crossTargetSide = g.sideSign > 0 ? -1 : 1
            g.crossProgress = 0
            g.pedState = 'cross'
            g.pedTimer = 6.0
          }
        } else if (g.pedState === 'board') {
          g.curSpeed = 0
          g.moving = false
          if (g.pedTimer <= 0) {
            // Detach from bus seat and visibly exit onto LEFT curb door side!
            const busAgent = g.boardedBusIdx >= 0 ? agents[g.boardedBusIdx] : undefined
            if (busAgent) {
              const bIdx = busAgent.boardedPaxArchs.indexOf(ai)
              if (bIdx >= 0) busAgent.boardedPaxArchs.splice(bIdx, 1)
              const bRig = fleetList[g.boardedBusIdx % fleetLen]
              const [dx, dy, dz] = computeDoorWorldPoint(
                busAgent.lastX,
                Math.max(0.06, busAgent.lastY),
                busAgent.lastZ,
                busAgent.lastYaw,
                bRig.width,
                1,
                0.35,
              )
              g.exitX = dx
              g.exitY = dy
              g.exitZ = dz
              g.exitYaw = busAgent.lastYaw + Math.PI / 2
              g.exitTimer = 1.0
            }
            g.boardedBusIdx = -1
            g.pedState = 'walk'
            g.pedTimer = 8.0
          }
        } else if (g.pedState === 'wait_bus') {
          g.curSpeed = 0
          g.moving = false
          if (activeBusStopCount > 0 && stoppedBusIdx >= 0 && Math.hypot(poseNow.x - stoppedBusX, poseNow.z - stoppedBusZ) < 6.5) {
            const busAgent = agents[stoppedBusIdx]
            const bSpec = fleetOccSpecs[stoppedBusIdx % fleetLen]
            if (busAgent && busAgent.boardedPaxArchs.length < 4 && busAgent.basePaxArchs.length + busAgent.boardedPaxArchs.length < bSpec.passengerSeats.length) {
              busAgent.boardedPaxArchs.push(ai)
              g.boardedBusIdx = stoppedBusIdx
              g.pedState = 'board'
              g.pedTimer = 6.5
            } else {
              g.pedState = 'walk'
              g.pedTimer = 5.0
            }
          } else if (g.pedTimer <= 0) {
            g.pedState = 'walk'
            g.pedTimer = 6.0
          }
        } else if (g.pedState === 'sit' || g.pedState === 'talk' || g.pedState === 'shop') {
          g.curSpeed = 0
          g.moving = false
          const targetShopOff =
            g.pedState === 'shop' && role !== 'police'
              ? 0.45
              : 0
          if (buildingsMap && targetShopOff > 0) {
            const testPose = sampleEdgePose(edge, g.s, getSidewalkOffset(edge.width, g.sideSign, targetShopOff))
            const blockedByBldg = isPointBlockedByBuilding(testPose.x, testPose.z, buildingsMap, 4.1)
            g.shopOffset += ((blockedByBldg ? 0 : targetShopOff) - g.shopOffset) * Math.min(1, dt * 3)
          } else {
            g.shopOffset += (0 - g.shopOffset) * Math.min(1, dt * 3)
          }
          if (!g.idle && g.pedTimer <= 0) {
            g.pedState = 'walk'
            g.shopOffset = 0
            g.talkPartnerIdx = -1
            g.pedTimer = 6 + pickRoutineSeed(i, Math.floor(now)) * 8
          }
        } else {
          // 'walk' state — check crossings, bus stops, shops & social chats
          g.shopOffset += (0 - g.shopOffset) * Math.min(1, dt * 3)
          g.curSpeed = reactHorn ? arch.walkSpeed * 0.4 : g.speed
          g.moving = g.curSpeed > 0.05

          if (nearSignalJunc && distToEnd < 5.2 && distToEnd > 1.8 && g.pedTimer <= 0) {
            const roll = pickRoutineSeed(i, Math.floor(now * 0.25))
            if (!pedSignalWalk) {
              g.pedState = 'wait_cross'
              g.pedTimer = 9.0
              g.moving = false
              g.curSpeed = 0
            } else if (roll < 0.42) {
              g.crossTargetSide = g.sideSign > 0 ? -1 : 1
              g.crossProgress = 0
              g.pedState = 'cross'
              g.pedTimer = 6.0
            }
          } else if (nearBusStop && g.pedTimer <= 0 && pickRoutineSeed(i, Math.floor(now * 0.2)) < 0.35) {
            g.pedState = 'wait_bus'
            g.pedTimer = 7.5
            g.moving = false
            g.curSpeed = 0
          } else if (g.pedTimer <= 0 && distToEnd > 6 && distToEnd < edge.length - 6) {
            const roll = pickRoutineSeed(i, Math.floor(now * 0.15))
            if (roll < 0.12 && role === 'senior') {
              g.pedState = 'sit'
              g.pedTimer = 8 + roll * 30
            } else if (roll < 0.24) {
              g.pedState = 'shop'
              g.pedTimer = 4.5 + roll * 10
            } else if (roll < 0.34) {
              // Brief natural conversation with another pedestrian nearby
              for (let j = cars; j < total; j++) {
                if (j === i) continue
                const otherP = agents[j]
                if (!otherP.visible || otherP.pedState !== 'walk') continue
                if (Math.hypot(otherP.lastX - poseNow.x, otherP.lastZ - poseNow.z) < 2.4) {
                  g.pedState = 'talk'
                  g.talkPartnerIdx = j
                  g.pedTimer = 4.8
                  otherP.pedState = 'talk'
                  otherP.talkPartnerIdx = i
                  otherP.pedTimer = 4.8
                  break
                }
              }
            } else {
              g.pedTimer = 6.0
            }
          }
        }

        // Advance along footpath edge (building-pad aware)
        if (g.moving && g.pedState !== 'cross') {
          g.s += g.curSpeed * dt
          if (g.s >= edge.length) {
            const overflow = g.s - edge.length
            const nextEdge = pickNextOutgoingEdge(roadGraph, edge, poseNow.tx, poseNow.tz, i + ((now * 5) | 0))
            if (nextEdge) {
              edge = nextEdge
              g.edgeId = nextEdge.id
              g.s = Math.min(overflow, Math.max(0, nextEdge.length - 0.1))
            } else {
              g.s = edge.length
              g.sideSign = g.sideSign > 0 ? -1 : 1
              const rev = edge.reverseEdgeIndex >= 0 ? roadGraph.edges[edge.reverseEdgeIndex] : null
              if (rev && rev.traversable) {
                edge = rev
                g.edgeId = rev.id
                g.s = 0.2
              }
            }
          }
        }

        const finalSide = g.sideSign + (g.crossTargetSide - g.sideSign) * g.crossProgress
        let finalLat = getSidewalkOffset(edge.width, finalSide, g.shopOffset)
        // Subtle horn step-back away from carriageway edge
        if (reactHorn && g.pedState !== 'cross') finalLat += Math.sign(finalSide) * 0.45

        const pose = sampleEdgePose(edge, g.s, finalLat)
        let px = pose.x
        let pz = pose.z

        // Prevent walking into City Builder buildings
        if (buildingsMap && g.pedState !== 'cross' && isPointBlockedByBuilding(px, pz, buildingsMap, 3.85)) {
          const safePose = sampleEdgePose(edge, g.s, Math.sign(finalSide) * (edge.width * 0.5 + 0.35))
          px = safePose.x
          pz = safePose.z
        }

        // Soft personal-space separation from adjacent NPCs so they don't clip through each other
        if (lodTier === 0 && g.pedState === 'walk') {
          for (let j = cars; j < total; j++) {
            if (j === i) continue
            const op = agents[j]
            if (!op.visible || op.pedState === 'board') continue
            const dx = px - op.lastX
            const dz = pz - op.lastZ
            const d2 = dx * dx + dz * dz
            if (d2 > 0.0004 && d2 < 0.42) {
              const d = Math.sqrt(d2)
              const push = (0.65 - d) * 0.35
              px += (dx / d) * push
              pz += (dz / d) * push
              break
            }
          }
        }

        // Smooth ground height: drop from raised footpath (0.20m) onto road deck (0.06m) during crossings
        const curbY = Math.max(0.2, pose.y + 0.14)
        const roadY = Math.max(0.065, pose.y + 0.01)
        const crossBlend = g.pedState === 'cross' ? Math.sin(g.crossProgress * Math.PI) : 0
        const pyBase = curbY + (roadY - curbY) * crossBlend

        g.lastX = px
        g.lastY = pyBase
        g.lastZ = pz
        g.lastTx = pose.tx
        g.lastTz = pose.tz

        // Smooth step-out from bus curb door when exiting
        if (g.exitTimer > 0) {
          g.exitTimer = Math.max(0, g.exitTimer - dt)
          const prog = 1 - g.exitTimer / 1.0
          const stepOut = prog * 1.35
          px = g.exitX + Math.cos(g.exitYaw - Math.PI / 2) * stepOut
          pz = g.exitZ - Math.sin(g.exitYaw - Math.PI / 2) * stepOut
        }

        // Hide standing NPC mesh while visibly seated inside a boarding AI bus
        if (g.pedState === 'board') {
          pBody.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pLArm.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pRArm.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pLLeg.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pRLeg.current[ai]?.setMatrixAt(slot, _hiddenMat)
          npcShadowRef.current?.setMatrixAt(pSlot, _hiddenMat)
          continue
        }

        // LOD throttling for distant NPCs (always render frame 1 cleanly)
        const skipNpcRender =
          frame > 1 && ((lodTier === 1 && ((frame + i) & 1) !== 0) || (lodTier === 2 && ((frame + i) & 3) !== 0))
        if (skipNpcRender) continue

        // Kinematic stride phase eliminates foot sliding at ALL speeds and character scales!
        if (g.moving) {
          g.walkPhase += computeStridePhaseDelta(g.curSpeed, dt * (lodTier === 0 ? 1 : lodTier === 1 ? 2 : 4), sc, g.running)
        }
        const isSitting = g.pedState === 'sit'
        const isTalking = g.pedState === 'talk' || reactTalk
        const speedRatio = g.moving ? Math.min(1.15, g.curSpeed / Math.max(0.4, arch.walkSpeed)) : 0
        const bob = g.moving ? Math.abs(Math.sin(g.walkPhase)) * 0.032 * sc * speedRatio : 0
        const sitDrop = isSitting ? -0.34 * sc : 0
        const reactBob = reactDance
          ? Math.abs(Math.sin(now * 9 + i)) * 0.14
          : reactHorn
            ? Math.abs(Math.sin(now * 14 + i)) * 0.09
            : reactFight
              ? Math.sin(now * 12 + i) * 0.03
              : 0

        let faceYaw = pose.yaw
        if (reactFight || reactHorn || reactDance || reactTalk) {
          faceYaw = Math.atan2(distObj.x - px, distObj.z - pz) + (reactFight ? Math.PI : 0)
        } else if (g.pedState === 'cross') {
          const cxDir = g.crossTargetSide - g.sideSign
          faceYaw = Math.atan2(pose.tz * cxDir, -pose.tx * cxDir)
        } else if (g.pedState === 'wait_cross' || g.pedState === 'wait_bus') {
          faceYaw = Math.atan2(-pose.tz * g.sideSign, pose.tx * g.sideSign)
        } else if (g.pedState === 'shop' && role !== 'police') {
          faceYaw = Math.atan2(pose.tz * g.sideSign, -pose.tx * g.sideSign)
        } else if (g.pedState === 'talk' && g.talkPartnerIdx >= 0 && agents[g.talkPartnerIdx]) {
          const pt = agents[g.talkPartnerIdx]
          faceYaw = Math.atan2(pt.lastX - px, pt.lastZ - pz)
        }
        g.lastYaw = faceYaw

        const breathPitch = isSitting || isTalking ? Math.sin(now * 2.1 + i) * 0.025 : 0
        o.position.set(px, pyBase + sitDrop + bob + reactBob, pz)
        o.rotation.set(
          reactFight ? 0.22 : g.running ? 0.13 : breathPitch,
          faceYaw,
          reactDance ? Math.sin(now * 5 + i) * 0.14 : 0,
          'YXZ',
        )
        o.scale.setScalar(sc)
        o.updateMatrix()
        _vehMat.copy(o.matrix)
        pBody.current[ai]?.setMatrixAt(slot, _vehMat)

        // NPC Contact Shadow (Near + Mid LOD)
        if (npcShadowRef.current) {
          if (lodTier < 2) {
            o.position.set(px, pyBase + 0.012, pz)
            o.rotation.set(0, faceYaw, 0)
            o.scale.set(0.56 * sc, 1, 0.56 * sc)
            o.updateMatrix()
            npcShadowRef.current.setMatrixAt(pSlot, o.matrix)
          } else {
            npcShadowRef.current.setMatrixAt(pSlot, _hiddenMat)
          }
        }

        // At Far LOD hide tiny limb instanced meshes to save GPU vertex transforms on Android
        if (lodTier === 2) {
          pLArm.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pRArm.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pLLeg.current[ai]?.setMatrixAt(slot, _hiddenMat)
          pRLeg.current[ai]?.setMatrixAt(slot, _hiddenMat)
          continue
        }

        const swingAmp = (g.running || reactFight ? 0.68 : 0.44) * (reactFight ? 1 : speedRatio)
        const swing = g.moving ? Math.sin(g.walkPhase) * swingAmp : reactFight ? Math.sin(now * 11 + i) * 0.72 : 0
        const rArmRot = reactDance
          ? -2.3 + Math.sin(now * 9 + i) * 0.5
          : reactHorn
            ? -1.9
            : isTalking
              ? -0.82 + Math.sin(now * 5.2 + i) * 0.36
              : isSitting
                ? -0.52
                : role === 'police'
                  ? -1.42 + Math.sin(now * 3.6 + i) * 0.48
                  : role === 'worker'
                    ? -0.85 + Math.sin(now * 4.2 + i) * 0.32
                    : role === 'shopkeeper'
                      ? -0.45 + Math.sin(now * 2.4 + i) * 0.2
                      : -swing
        const lArmRot = reactDance
          ? -2.3 - Math.sin(now * 9 + i) * 0.5
          : reactHorn
            ? -1.9
            : isSitting
              ? -0.52
              : isTalking
                ? -0.35 + Math.cos(now * 4.4 + i) * 0.22
                : g.moving || reactFight
                  ? swing
                  : role === 'police'
                    ? 0.15
                    : Math.sin(now * 2.1 + i) * 0.06
        const lLegRot = isSitting ? -1.42 : -swing
        const rLegRot = isSitting ? -1.42 : swing

        _wheelObj.position.set(-0.22, 1.24, 0)
        _wheelObj.rotation.set(lArmRot, 0, 0)
        _wheelObj.scale.setScalar(1)
        _wheelObj.updateMatrix()
        _wheelMat.multiplyMatrices(_vehMat, _wheelObj.matrix)
        pLArm.current[ai]?.setMatrixAt(slot, _wheelMat)

        _wheelObj.position.set(0.22, 1.24, 0)
        _wheelObj.rotation.set(rArmRot, 0, 0)
        _wheelObj.scale.setScalar(1)
        _wheelObj.updateMatrix()
        _wheelMat.multiplyMatrices(_vehMat, _wheelObj.matrix)
        pRArm.current[ai]?.setMatrixAt(slot, _wheelMat)

        _wheelObj.position.set(-0.1, 0.72, 0)
        _wheelObj.rotation.set(lLegRot, 0, 0)
        _wheelObj.scale.setScalar(1)
        _wheelObj.updateMatrix()
        _wheelMat.multiplyMatrices(_vehMat, _wheelObj.matrix)
        pLLeg.current[ai]?.setMatrixAt(slot, _wheelMat)

        _wheelObj.position.set(0.1, 0.72, 0)
        _wheelObj.rotation.set(rLegRot, 0, 0)
        _wheelObj.scale.setScalar(1)
        _wheelObj.updateMatrix()
        _wheelMat.multiplyMatrices(_vehMat, _wheelObj.matrix)
        pRLeg.current[ai]?.setMatrixAt(slot, _wheelMat)
      }
    }

    // Sync active AI physics bodies into shared spatial hash (zero stale bodies when traffic is OFF)
    trafficBus.aiBodies.length = activeCars
    trafficBus.spatialHash.clear()
    for (let i = 0; i < activeCars; i++) {
      const b = trafficBus.aiBodies[i]
      if (b) trafficBus.spatialHash.insert(b)
    }

    // Fast AI-to-AI OBB overlap prevention using zero-GC spatial hash query buffer
    for (let i = 0; i < activeCars; i++) {
      const aBody = trafficBus.aiBodies[i]
      if (!aBody) continue
      _nearbyBuf.length = 0
      trafficBus.spatialHash.query(aBody.x, aBody.z, 6.4, _nearbyBuf)
      for (let k = 0; k < _nearbyBuf.length; k++) {
        const bBody = _nearbyBuf[k]
        if (bBody.id <= aBody.id) continue
        const m = testObbSat(aBody, bBody)
        if (!m.colliding) continue
        resolveVehicleCollision(aBody, bBody, m, 1, 'Standard', 0.5)
        const agA = agents[i]
        const jIdx = Number(bBody.id.slice(7))
        const agB = Number.isFinite(jIdx) ? agents[jIdx] : undefined
        if (agA) {
          agA.curSpeed *= 0.35
          agA.impactTimer = Math.max(agA.impactTimer, 0.45)
        }
        if (agB) {
          agB.curSpeed *= 0.35
          agB.impactTimer = Math.max(agB.impactTimer, 0.45)
        }
      }
    }

    // Flush instanced buffers
    for (let fIdx = 0; fIdx < fleetLen; fIdx++) {
      const bGroup = bodyRefs.current[fIdx]
      if (bGroup) for (let pk = 0; pk < bGroup.length; pk++) if (bGroup[pk]) bGroup[pk]!.instanceMatrix.needsUpdate = true
      const wGroup = wheelRefs.current[fIdx]
      if (wGroup) for (let wk = 0; wk < wGroup.length; wk++) if (wGroup[wk]) wGroup[wk]!.instanceMatrix.needsUpdate = true
    }
    if (shadowRef.current) shadowRef.current.instanceMatrix.needsUpdate = true
    if (npcShadowRef.current) npcShadowRef.current.instanceMatrix.needsUpdate = true
    if (headRef.current) {
      headRef.current.instanceMatrix.needsUpdate = true
      if (headRef.current.instanceColor) headRef.current.instanceColor.needsUpdate = true
    }
    if (beamRef.current) beamRef.current.instanceMatrix.needsUpdate = true
    if (brakeRef.current) {
      brakeRef.current.instanceMatrix.needsUpdate = true
      if (brakeRef.current.instanceColor) brakeRef.current.instanceColor.needsUpdate = true
    }
    if (indRef.current) {
      indRef.current.instanceMatrix.needsUpdate = true
      if (indRef.current.instanceColor) indRef.current.instanceColor.needsUpdate = true
    }
    for (let ai = 0; ai < archLen; ai++) {
      if (pBody.current[ai]) pBody.current[ai]!.instanceMatrix.needsUpdate = true
      if (pLArm.current[ai]) pLArm.current[ai]!.instanceMatrix.needsUpdate = true
      if (pRArm.current[ai]) pRArm.current[ai]!.instanceMatrix.needsUpdate = true
      if (pLLeg.current[ai]) pLLeg.current[ai]!.instanceMatrix.needsUpdate = true
      if (pRLeg.current[ai]) pRLeg.current[ai]!.instanceMatrix.needsUpdate = true

      const bM = occBody.current[ai]
      if (bM) {
        bM.count = occBodyCursor[ai]
        bM.instanceMatrix.needsUpdate = true
      }
      const lCnt = occLimbCursor[ai]
      const lA = occLArm.current[ai]
      const rA = occRArm.current[ai]
      const lL = occLLeg.current[ai]
      const rL = occRLeg.current[ai]
      if (lA) { lA.count = lCnt; lA.instanceMatrix.needsUpdate = true }
      if (rA) { rA.count = lCnt; rA.instanceMatrix.needsUpdate = true }
      if (lL) { lL.count = lCnt; lL.instanceMatrix.needsUpdate = true }
      if (rL) { rL.count = lCnt; rL.instanceMatrix.needsUpdate = true }
    }
    if (steerWheelRef.current) {
      steerWheelRef.current.count = steerCursor
      steerWheelRef.current.instanceMatrix.needsUpdate = true
    }
    if (cabinBenchRef.current) {
      cabinBenchRef.current.count = benchCursor
      cabinBenchRef.current.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <>
      {ambientOcclusion && cars > 0 && (
        <instancedMesh key={'sh-' + cars} ref={shadowRef} args={[shadowGeo, shadowMat, cars]} frustumCulled={false} renderOrder={1} />
      )}
      {ambientOcclusion && people > 0 && (
        <instancedMesh key={'nsh-' + people} ref={npcShadowRef} args={[shadowGeo, shadowMat, people]} frustumCulled={false} renderOrder={1} />
      )}

      {/* Instanced AI Vehicle Lights: Headlights, Night Ground Beams, Brake/Tail Lamps & Turn Indicators (4 draw calls total!) */}
      {cars > 0 && (
        <>
          <instancedMesh key={'hd-' + cars} ref={headRef} args={[lightGeos.lens, lightMats.solid, cars * 2]} frustumCulled={false} />
          <instancedMesh key={'bm-' + cars} ref={beamRef} args={[lightGeos.beam, lightMats.beam, cars]} frustumCulled={false} renderOrder={2} />
          <instancedMesh key={'br-' + cars} ref={brakeRef} args={[lightGeos.lens, lightMats.solid, cars * 2]} frustumCulled={false} />
          <instancedMesh key={'in-' + cars} ref={indRef} args={[lightGeos.lens, lightMats.solid, cars * 4]} frustumCulled={false} />
        </>
      )}

      {fleetList.map((rig, fIdx) => {
        const count = Math.ceil((cars - fIdx) / fleetList.length)
        if (count <= 0) return null
        return (
          <group key={rig.name + '-' + fIdx + '-' + cars}>
            {rig.bodyParts.map((part, pk) => (
              <instancedMesh
                key={'b-' + pk}
                ref={(el) => {
                  if (!bodyRefs.current[fIdx]) bodyRefs.current[fIdx] = []
                  bodyRefs.current[fIdx][pk] = el
                }}
                args={[part.geo, part.mat, count]}
                castShadow={shadows}
                receiveShadow={shadows}
                frustumCulled={false}
              />
            ))}
            {rig.wheels.map((wSpec, wk) => (
              <instancedMesh
                key={'w-' + wk}
                ref={(el) => {
                  if (!wheelRefs.current[fIdx]) wheelRefs.current[fIdx] = []
                  wheelRefs.current[fIdx][wk] = el
                }}
                args={[wSpec.geo, wSpec.mat, count]}
                castShadow={shadows}
                frustumCulled={false}
              />
            ))}
          </group>
        )
      })}

      {/* Sculpted Articulated Indian Human Archetypes */}
      {archetypes.map((arch, ai) => {
        const count = pedestrianPool[ai]
        if (!count) return null
        return (
          <group key={arch.label + '-' + count}>
            <instancedMesh
              ref={(m) => { pBody.current[ai] = m }}
              args={[arch.bodyGeo, humanMat, count]}
              frustumCulled={false}
              castShadow={shadows}
            />
            <instancedMesh
              ref={(m) => { pLArm.current[ai] = m }}
              args={[arch.leftArmGeo, humanMat, count]}
              frustumCulled={false}
            />
            <instancedMesh
              ref={(m) => { pRArm.current[ai] = m }}
              args={[arch.rightArmGeo, humanMat, count]}
              frustumCulled={false}
            />
            <instancedMesh
              ref={(m) => { pLLeg.current[ai] = m }}
              args={[arch.leftLegGeo, humanMat, count]}
              frustumCulled={false}
            />
            <instancedMesh
              ref={(m) => { pRLeg.current[ai] = m }}
              args={[arch.rightLegGeo, humanMat, count]}
              frustumCulled={false}
            />
          </group>
        )
      })}
      {/* Batched Vehicle Steering Wheels & Dark Interior Cabin Benches */}
      {cars > 0 && (
        <>
          <instancedMesh
            key={'sw-' + cars}
            ref={steerWheelRef}
            args={[interiorAssets.wheelGeo, interiorAssets.darkMat, cars]}
            frustumCulled={false}
          />
          <instancedMesh
            key={'cb-' + cars}
            ref={cabinBenchRef}
            args={[interiorAssets.benchGeo, interiorAssets.darkMat, cars]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Batched AI Vehicle Drivers, Riders & Seated Passengers (Shared Archetypes & Material) */}
      {cars > 0 && archetypes.map((arch, ai) => (
        <group key={'occ-' + arch.label + '-' + occMaxPerArch}>
          <instancedMesh
            ref={(m) => { occBody.current[ai] = m }}
            args={[arch.bodyGeo, humanMat, occMaxPerArch]}
            frustumCulled={false}
          />
          <instancedMesh
            ref={(m) => { occLArm.current[ai] = m }}
            args={[arch.leftArmGeo, humanMat, occMaxPerArch]}
            frustumCulled={false}
          />
          <instancedMesh
            ref={(m) => { occRArm.current[ai] = m }}
            args={[arch.rightArmGeo, humanMat, occMaxPerArch]}
            frustumCulled={false}
          />
          <instancedMesh
            ref={(m) => { occLLeg.current[ai] = m }}
            args={[arch.leftLegGeo, humanMat, occMaxPerArch]}
            frustumCulled={false}
          />
          <instancedMesh
            ref={(m) => { occRLeg.current[ai] = m }}
            args={[arch.rightLegGeo, humanMat, occMaxPerArch]}
            frustumCulled={false}
          />
        </group>
      ))}
    </>
  )
}

function maxLatSafe(edgeWidth: number, vehicleWidth: number, lanes: 1 | 2): number {
  return computeMaxLateralOffset(edgeWidth, vehicleWidth, lanes)
}

const marks: Item[] = ROADS.flatMap((v) =>
  Array.from({ length: 50 }, (_, i) => -98 + i * 4)
    .filter((a) => Math.abs(a - Math.round(a / 20) * 20) > 4.2)
    .flatMap((a): Item[] => [
      { p: [a, 0.06, v], s: [1.8, 0.02, 0.14], c: '#f4f4f0' },
      { p: [v, 0.06, a], s: [0.14, 0.02, 1.8], c: '#f4f4f0' },
    ]),
)
// Crisp 4-sided zebra crossings + white stop lines at the 13 strategic signalized junctions
const zebra: Item[] = SIGNALIZED_JUNCTIONS.flatMap(({ x, z }) =>
  [-2.6, -1.3, 0, 1.3, 2.6].flatMap((k): Item[] => [
    { p: [x + k, 0.065, z - 4.1], s: [0.46, 0.02, 1.55], c: '#f4f4f0' },
    { p: [x + k, 0.065, z + 4.1], s: [0.46, 0.02, 1.55], c: '#f4f4f0' },
    { p: [x - 4.1, 0.065, z + k], s: [1.55, 0.02, 0.46], c: '#f4f4f0' },
    { p: [x + 4.1, 0.065, z + k], s: [1.55, 0.02, 0.46], c: '#f4f4f0' },
  ]),
)

type Pick = (id: string) => void

const Standing = memo(function Standing() {
  const h = useKit(HUMAN, 1.7, 'y')
  const m = h[0]
  return (
    <instancedMesh
      args={[m.geo, m.mat, 14]}
      frustumCulled={false}
      ref={(mesh) => {
        if (!mesh) return
        for (let i = 0; i < 14; i++) {
          o.position.set(-60 + (i % 7) * 20 + 7.4, 0.2, -30 + Math.floor(i / 7) * 40 + (i % 3) * 3)
          o.rotation.set(0, i * 1.9, 0)
          o.scale.setScalar(1)
          o.updateMatrix()
          mesh.setMatrixAt(i, o.matrix)
        }
        mesh.instanceMatrix.needsUpdate = true
      }}
    />
  )
})

function pickDistrictModelIndex(x: number, z: number, seed: number): number {
  const d = DISTRICTS.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a))
  // All 8 GLB models (0..7 = building_A..building_H) used in realistic district mixtures
  if (d.name === 'Whitefield' || d.name === 'Electronic City') {
    const pool = [2, 3, 6, 7, 6, 7, 4]
    return pool[seed % pool.length]
  }
  if (d.name === 'Yelahanka') {
    const pool = [0, 1, 4, 5, 0, 1]
    return pool[seed % pool.length]
  }
  // Indiranagar & Jayanagar — vibrant mixed residential/commercial
  const pool = [0, 1, 2, 3, 4, 5, 6]
  return pool[seed % pool.length]
}

const City = memo(function City({ cleared, pick, shadows }: { cleared: string[]; pick?: Pick; shadows: boolean }) {
  const kit = useBuildingKit()
  const ruin = useKit(RUIN, 1, 'x')[0]

  const assignments = useMemo(() => {
    const buckets: Item[][] = kit.map(() => [])
    const heritage: Item[] = []
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]
      if (cleared.includes(`${b.p[0]},${b.p[2]}`)) continue
      if (i % 29 === 5) {
        heritage.push(b)
      } else {
        const hash = Math.abs(Math.round(b.p[0] * 17 + b.p[2] * 31)) + i
        const modelIdx = pickDistrictModelIndex(b.p[0], b.p[2], hash) % kit.length
        buckets[modelIdx].push(b)
      }
    }
    return { buckets, heritage }
  }, [kit, cleared])

  return (
    <>
      <instancedMesh
        key={'r' + assignments.heritage.length + shadows}
        args={[ruin.geo, ruin.mat, assignments.heritage.length]}
        castShadow={shadows}
        receiveShadow={shadows}
        onClick={(e) => {
          if (pick && e.delta < 5) {
            e.stopPropagation()
            const b = assignments.heritage[e.instanceId!]
            pick(`${b.p[0]},${b.p[2]}`)
          }
        }}
        ref={(mesh) => {
          if (!mesh) return
          for (let i = 0; i < assignments.heritage.length; i++) {
            const b = assignments.heritage[i]
            const rot = (i % 4) * (Math.PI / 2)
            o.position.set(b.p[0], 0.2, b.p[2])
            o.rotation.set(0, rot, 0)
            o.scale.setScalar(5.8)
            o.updateMatrix()
            mesh.setMatrixAt(i, o.matrix)
          }
          mesh.instanceMatrix.needsUpdate = true
          mesh.computeBoundingSphere()
        }}
      />
      {kit.map((asset, k) => {
        const list = assignments.buckets[k]
        if (!list.length) return null
        return (
          <instancedMesh
            key={k + ':' + list.length + ':' + shadows}
            args={[asset.geo, asset.mat, list.length]}
            castShadow={shadows}
            receiveShadow={shadows}
            onClick={(e) => {
              if (pick && e.delta < 5) {
                e.stopPropagation()
                const b = list[e.instanceId!]
                pick(`${b.p[0]},${b.p[2]}`)
              }
            }}
            ref={(mesh) => {
              if (!mesh) return
              for (let i = 0; i < list.length; i++) {
                const b = list[i]
                const hash = Math.abs(Math.round(b.p[0] * 13 + b.p[2] * 29))
                const footprint = Math.max(4.4, Math.min(6.0, b.s[0]))
                const inTechHub = b.p[0] > 25 && b.p[2] < 85
                const heightScale = footprint * ((inTechHub ? 1.18 : 0.92) + (hash % 5) * 0.12)
                const rot = (hash % 4) * (Math.PI / 2)
                o.position.set(b.p[0], 0.2, b.p[2])
                o.rotation.set(0, rot, 0)
                o.scale.set(footprint, heightScale, footprint)
                o.updateMatrix()
                mesh.setMatrixAt(i, o.matrix)
              }
              mesh.instanceMatrix.needsUpdate = true
              mesh.computeBoundingSphere()
            }}
          />
        )
      })}
    </>
  )
})

const junctions: Item[] = ROADS.flatMap((x) =>
  ROADS.map((z): Item => ({ p: [x, 0.03, z], s: [4, 0.04, 4], c: '#ffffff' })),
)
const segs = ROADS.flatMap((line) =>
  Array.from({ length: 10 }, (_, k) => k).flatMap((k) => {
    const a = -90 + k * 20
    return [
      { id: `h:${line}:${k}`, p: [a, 0.03, line] as [number, number, number], s: [13.6, 0.05, 6.4] as [number, number, number], c: '#ffffff' },
      { id: `v:${line}:${k}`, p: [line, 0.03, a] as [number, number, number], s: [6.4, 0.05, 13.6] as [number, number, number], c: '#ffffff' },
    ]
  }),
)

const whiteWalks: Item[] = walks.map((w) => ({ ...w, c: '#ffffff' }))
const whiteParks: Item[] = parks.map((p) => ({ ...p, c: '#ffffff' }))

/** Curved LED Streetlamps across all Bengaluru blocks. */
const Streetlamps = memo(function Streetlamps({ time }: { time: Time }) {
  const lampGeos = useMemo(() => createStreetlampGeos(), [])
  const lit = TIMES[time].night > 0

  const placeLamps = (mesh: InstancedMesh | null) => {
    if (!mesh) return
    for (let i = 0; i < lamps.length; i++) {
      const [lx, , lz] = lamps[i]
      // Face lamp arm outward from block center toward adjacent street intersection
      const bx = Math.round(lx / 20) * 20
      const bz = Math.round(lz / 20) * 20
      const yaw = Math.atan2(lx - bx, lz - bz)
      o.position.set(lx, 0.2, lz)
      o.rotation.set(0, yaw, 0)
      o.scale.setScalar(1)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }

  return (
    <>
      <instancedMesh args={[lampGeos.poleGeo, undefined, lamps.length]} ref={placeLamps}>
        <meshStandardMaterial vertexColors roughness={0.44} metalness={0.55} />
      </instancedMesh>
      <instancedMesh args={[lampGeos.bulbGeo, undefined, lamps.length]} ref={placeLamps}>
        <meshStandardMaterial
          color={lit ? '#ffdfa0' : '#f1ede0'}
          emissive={lit ? '#ffb444' : '#000000'}
          emissiveIntensity={lit ? 2.4 : 0}
          roughness={0.22}
        />
      </instancedMesh>
    </>
  )
})

const ParkWalls = memo(function ParkWalls({ parksList, shadows }: { parksList: Item[]; shadows: boolean }) {
  const wallGeo = useMemo(() => createParkWallGeo(), [])
  return (
    <instancedMesh
      key={'pw-' + parksList.length + '-' + shadows}
      args={[wallGeo, undefined, parksList.length]}
      castShadow={shadows}
      receiveShadow={shadows}
      ref={(mesh) => {
        if (!mesh) return
        for (let i = 0; i < parksList.length; i++) {
          const p = parksList[i]
          o.position.set(p.p[0], 0.2, p.p[2])
          o.rotation.set(0, 0, 0)
          o.scale.setScalar(1)
          o.updateMatrix()
          mesh.setMatrixAt(i, o.matrix)
        }
        mesh.instanceMatrix.needsUpdate = true
        mesh.computeBoundingSphere()
      }}
    >
      <meshStandardMaterial vertexColors roughness={0.86} metalness={0.04} />
    </instancedMesh>
  )
})

const Scene = memo(function Scene({
  paused,
  cars,
  people,
  time,
  weather = 'clear',
  shadows,
  shadowMapSize = 1024,
  shadowDistance = 98,
  reflectionQuality = 'Medium',
  lightingQuality = 'Standard',
  viewDistance = 1200,
  vegetationDensity = 1,
  ambientOcclusion = true,
  lodDist = 110,
  debugCollisions = false,
  emptyCityMode = false,
  resetDistricts = [],
  customRoads = [],
  roadGraph,
  aiTrafficEnabled = true,
  buildingsMap,
  roadPreview = null,
  roadToolActive = false,
  onRoadGroundClick,
  onRoadGroundHover,
  cleared,
  closed,
  pick,
}: {
  cleared: string[]
  closed: string[]
  pick?: Pick
  time: Time
  weather?: Weather
  shadows: boolean
  shadowMapSize?: number
  shadowDistance?: number
  reflectionQuality?: ReflectionQuality
  lightingQuality?: LightingQuality
  viewDistance?: number
  vegetationDensity?: number
  ambientOcclusion?: boolean
  lodDist?: number
  debugCollisions?: boolean
  emptyCityMode?: boolean
  resetDistricts?: string[]
  customRoads?: CustomRoadSegment[]
  roadGraph?: RoadGraph
  aiTrafficEnabled?: boolean
  buildingsMap?: Record<string, TileBuilding>
  roadPreview?: RoadPreviewState | null
  roadToolActive?: boolean
  onRoadGroundClick?: (x: number, z: number) => void
  onRoadGroundHover?: (x: number, z: number) => void
  paused: boolean
  cars: number
  people: number
}) {
  const activeRoadGraph = useMemo(
    () =>
      roadGraph ??
      worldManager.getOrBuildGraph({
        includeBaseGrid: !emptyCityMode,
        customRoads,
        closedSegments: closed,
      }),
    [roadGraph, emptyCityMode, customRoads, closed],
  )
  const activeSignalJunctions = useMemo(
    () => computeDynamicSignalizedJunctions(activeRoadGraph, !emptyCityMode),
    [activeRoadGraph, emptyCityMode],
  )
  useLayoutEffect(() => {
    setActiveSignalJunctions(activeSignalJunctions, emptyCityMode)
  }, [activeSignalJunctions, emptyCityMode])
  const dynamicZebra = useMemo<Item[]>(() => {
    if (!emptyCityMode || activeSignalJunctions.length === 0) return []
    const out: Item[] = []
    for (const j of activeSignalJunctions) {
      const y = 0.08
      const d = 5.6
      for (let i = -3; i <= 3; i++) {
        out.push(
          { p: [j.x + i * 0.9, y, j.z + d], s: [0.45, 0.04, 1.5], c: '#f1f5f9' },
          { p: [j.x + i * 0.9, y, j.z - d], s: [0.45, 0.04, 1.5], c: '#f1f5f9' },
          { p: [j.x + d, y, j.z + i * 0.9], s: [1.5, 0.04, 0.45], c: '#f1f5f9' },
          { p: [j.x - d, y, j.z + i * 0.9], s: [1.5, 0.04, 0.45], c: '#f1f5f9' },
        )
      }
    }
    return out
  }, [emptyCityMode, activeSignalJunctions])
  const asphalt = useMemo(() => getAsphaltTexture(), [])
  const asphaltNormal = useMemo(() => getAsphaltNormalMap(), [])
  const asphaltRough = useMemo(() => getAsphaltRoughnessMap(), [])
  const footpath = useMemo(() => getFootpathTexture(), [])
  const grass = useMemo(() => getGrassTexture(), [])
  const terrain = useMemo(() => getTerrainTexture(), [])
  const wetRoad = useMemo(() => getWetRoadProps(weather, reflectionQuality, 0.88), [weather, reflectionQuality])

  const parksList = useMemo(() => whiteParks.filter((p) => !cleared.includes(`${p.p[0]},${p.p[2]}`)), [cleared])
  const marksList = useMemo(() => marks.filter((m) => !closed.includes(segment(m.s[0] > 1, m.p[0], m.p[2]))), [closed])

  return (
    <>
      <Atmosphere
        time={time}
        weather={weather}
        shadows={shadows}
        shadowMapSize={shadowMapSize}
        shadowDistance={shadowDistance}
        reflectionQuality={reflectionQuality}
        lightingQuality={lightingQuality}
        viewDistance={viewDistance}
        ambientOcclusion={ambientOcclusion}
      />

      {/* Extended Deccan Garden-City Terrain (also handles interactive Road Builder clicks & hover) */}
      <mesh
        receiveShadow={shadows}
        rotation-x={-Math.PI / 2}
        onClick={(e) => {
          if (roadToolActive && onRoadGroundClick && e.delta < 6) {
            e.stopPropagation()
            onRoadGroundClick(e.point.x, e.point.z)
          }
        }}
        onPointerMove={(e) => {
          if (roadToolActive && onRoadGroundHover) {
            onRoadGroundHover(e.point.x, e.point.z)
          }
        }}
      >
        <planeGeometry args={[680, 680]} />
        <meshStandardMaterial map={terrain} roughness={0.96} metalness={0.02} />
      </mesh>

      {/* Player-built custom roads (single-lane, multi-lane, curved, roundabouts) */}
      <CustomRoadsLayer roads={customRoads} preview={roadPreview} />

      {/* Adaptive 3-aspect R/Y/G traffic signals ONLY at necessary major junctions (live countdown timers) */}
      <TrafficSignalsLayer time={time} shadows={shadows} junctions={activeSignalJunctions} />
      {emptyCityMode && dynamicZebra.length > 0 && (
        <Many items={dynamicZebra}>
          <boxGeometry />
          <meshLambertMaterial />
        </Many>
      )}

      {!emptyCityMode && (
        <>
          {/* Textured Footpaths */}
          <Many items={whiteWalks} receiveShadow={shadows}>
            <boxGeometry />
            <meshStandardMaterial map={footpath} roughness={0.88} metalness={0.02} />
          </Many>

          <Many items={zebra}>
            <boxGeometry />
            <meshLambertMaterial />
          </Many>
          <Many items={marksList}>
            <boxGeometry />
            <meshLambertMaterial />
          </Many>

          {/* Textured PBR Asphalt Junctions & Roads (normal/roughness maps + live rain reflections) */}
          <Many items={junctions} receiveShadow={shadows}>
            <boxGeometry />
            <meshStandardMaterial
              map={asphalt}
              normalMap={asphaltNormal}
              roughnessMap={asphaltRough}
              roughness={wetRoad.roughness}
              metalness={wetRoad.metalness}
              envMapIntensity={wetRoad.envMapIntensity}
            />
          </Many>

          {pick || closed.length ? (
            segs.map((g) => {
              const gone = closed.includes(g.id)
              return (
                <mesh
                  key={g.id}
                  position={g.p}
                  receiveShadow={shadows}
                  onClick={(e) => {
                    if (roadToolActive && onRoadGroundClick && e.delta < 6) {
                      e.stopPropagation()
                      onRoadGroundClick(e.point.x, e.point.z)
                      return
                    }
                    if (pick && e.delta < 5) {
                      e.stopPropagation()
                      pick(g.id)
                    }
                  }}
                >
                  <boxGeometry args={g.s} />
                  <meshStandardMaterial
                    map={gone ? undefined : asphalt}
                    normalMap={gone ? undefined : asphaltNormal}
                    roughnessMap={gone ? undefined : asphaltRough}
                    color={gone ? '#8a6f4d' : '#ffffff'}
                    roughness={gone ? 0.94 : wetRoad.roughness}
                    metalness={gone ? 0.02 : wetRoad.metalness}
                    envMapIntensity={gone ? 0.1 : wetRoad.envMapIntensity}
                  />
                </mesh>
              )
            })
          ) : (
            <Many items={segs} receiveShadow={shadows}>
              <boxGeometry />
              <meshStandardMaterial
                map={asphalt}
                normalMap={asphaltNormal}
                roughnessMap={asphaltRough}
                roughness={wetRoad.roughness}
                metalness={wetRoad.metalness}
                envMapIntensity={wetRoad.envMapIntensity}
              />
            </Many>
          )}

          {/* Textured Lush Parks + Stone Compound Walls */}
          <Many
            items={parksList}
            receiveShadow={shadows}
            onClick={(e) => {
              if (pick && e.delta < 5) {
                e.stopPropagation()
                const p = parksList[e.instanceId!].p
                pick(`${p[0]},${p[2]}`)
              }
            }}
          >
            <boxGeometry />
            <meshStandardMaterial map={grass} roughness={0.92} metalness={0.02} />
          </Many>
          <ParkWalls parksList={parksList} shadows={shadows} />

          {/* Realistic Curved LED Streetlamps */}
          <Streetlamps time={time} />

          {/* Realistic Multi-Part Instanced Bengaluru Trees with Distance LOD & Density Control */}
          <Trees cleared={cleared} shadows={shadows} lodDist={lodDist} vegetationDensity={vegetationDensity} />

          <Standing />
          <City cleared={cleared} pick={pick} shadows={shadows} />
          {!resetDistricts.includes('all') && <CityLifeEnhancements time={time} shadows={shadows} />}
          {!resetDistricts.includes('all') && <UrbanPlanningLayer time={time} shadows={shadows} />}
        </>
      )}

      <ExpandedWorld shadows={shadows} time={time} weather={weather} reflectionQuality={reflectionQuality} />
      <KarnatakaWorld shadows={shadows} time={time} weather={weather} reflectionQuality={reflectionQuality} />
      <KarnatakaRivers time={time} weather={weather} shadows={shadows} />
      <Life
        cars={cars <= 0 ? 0 : Math.max(4, Math.round(cars * getTrafficDayProfile(time).densityMultiplier))}
        people={Math.max(0, people)}
        time={time}
        weather={weather}
        paused={paused}
        aiTrafficEnabled={aiTrafficEnabled}
        roadGraph={activeRoadGraph}
        buildingsMap={buildingsMap}
        lodDist={lodDist}
        shadows={shadows}
        ambientOcclusion={ambientOcclusion}
      />
      <CollisionDebugOverlay enabled={debugCollisions} />
      <DistrictLabels />
    </>
  )
})

export default Scene
