/**
 * Living Brown Cow AI NPC Layer (uses the real Brown Cow.glb with 11-bone GPU skinning).
 *
 * Guarantees:
 * - Authentic four-beat lateral-sequence quadruped walking (RL -> FL -> RR -> FR) with knee/hock
 *   bend on swing, planted hooves synchronized 1:1 with ground speed, and smooth state transitions
 *   between standing (idle), grazing, turning, walking, and fleeing.
 * - Preserves 100% of the actual Brown Cow GLB mesh, UVs, and PBR textures (zero primitive models).
 * - Strict road-edge & junction exclusion: cows stay strictly on parks, open fields, sidewalks, and
 *   quiet roadside verges — NEVER entering road centers, crossing vehicle lanes, or gathering in
 *   intersections/junctions.
 * - Smooth steering with road/junction repulsion, 5-ray obstacle avoidance, vehicle avoidance,
 *   cow-to-cow separation, and anti-stuck recovery.
 * - Full OBB vehicle-vs-cow collision detection via the existing `trafficBus` spatial hash and
 *   `pendingAiImpacts` recoil feedback system.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  CanvasTexture,
  Group,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { OsmRoadClass } from '../modules/bengaluruOsm'
import type { OsmRoadGraph } from '../modules/bengaluruRoadGraph'
import { osmWorld } from '../modules/osmWorldState'
import type { VehiclePhysicsBody } from '../modules/collisionPhysics'
import { trafficBus } from '../modules/trafficBus'
import {
  buildSkinnedCowTemplateFromGltf,
  instantiateSkinnedCow,
  updateCowQuadrupedPose,
  type CowAnimParams,
  type CowAnimState,
  type CowRigInstance,
  type SkinnedCowTemplate,
} from '../modules/brownCowRig'
import { world, clock } from '../../signals'

const COW_GLB_URL = '/models/brown_cow.glb'
const NODE_CELL = 16 // matches bengaluruRoadGraph.ts nodeGrid cell size

// Road / junction strict safety clearances (meters outside carriageway & intersections)
const ROAD_HARD_MARGIN_QUIET = 1.85 // outside road half-width
const ROAD_HARD_MARGIN_BUSY = 3.2 // extra clearance away from busy arterials
const ROAD_SOFT_MARGIN = 4.6 // smooth turn-back zone outside road edge
const JUNCTION_HARD_RADIUS = 14.5 // deg >= 3 intersection exclusion
const JUNCTION_SIGNAL_HARD_RADIUS = 18.0 // signalized junction exclusion
const JUNCTION_SOFT_RADIUS = 22.0 // smooth turn-away buffer

interface CowActor {
  id: number
  scale: number
  state: CowAnimState
  stateTimer: number
  x: number
  y: number
  z: number
  homeX: number
  homeZ: number
  targetX: number
  targetZ: number
  heading: number
  speed: number
  turnRate: number
  inPark: boolean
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
  fleeCooldown: number
  stuckTimer: number
  lastCheckX: number
  lastCheckZ: number
  anim: CowAnimParams
}

interface SafeZoneEval {
  safe: boolean // true iff strictly outside roads, junctions, buildings, water & bridges
  busyRoad: boolean
  repulseX: number // smooth outward push away from roads/junctions
  repulseZ: number
  nearestJuncDist: number
}

const _camDirScratch = new Vector3()
const _safeEvalScratch: SafeZoneEval = {
  safe: true,
  busyRoad: false,
  repulseX: 0,
  repulseZ: 0,
  nearestJuncDist: Infinity,
}
const _feelers = [0, 0.62, -0.62, 1.18, -1.18] // 0°, ±35°, ±68°

let _cowTemplatePromise: Promise<SkinnedCowTemplate | null> | null = null
let _contactShadowTex: CanvasTexture | null = null
let _contactShadowGeo: PlaneGeometry | null = null
let _contactShadowMat: MeshBasicMaterial | null = null
let _lastMooAtMs = 0

function seededRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function wrapAngle(a: number): number {
  let r = a
  while (r > Math.PI) r -= Math.PI * 2
  while (r < -Math.PI) r += Math.PI * 2
  return r
}

function isBusyRoadClass(rc: OsmRoadClass | ''): boolean {
  return rc === 'motorway' || rc === 'trunk' || rc === 'primary' || rc === 'secondary'
}

function cellKey(ix: number, iz: number): string {
  return `${ix},${iz}`
}

/** O(1) lookup against graph.nodeGrid for the nearest road junction (deg >= 3 or signalized). */
function findNearestJunction(
  graph: OsmRoadGraph,
  x: number,
  z: number,
  maxRadius: number,
): { jx: number; jz: number; dist: number; signalized: boolean } | null {
  const cx = Math.floor(x / NODE_CELL)
  const cz = Math.floor(z / NODE_CELL)
  const rCells = Math.ceil(maxRadius / NODE_CELL)
  let bestD = maxRadius
  let bestNodeId = -1
  let bestSig = false

  for (let dx = -rCells; dx <= rCells; dx++) {
    for (let dz = -rCells; dz <= rCells; dz++) {
      const bucket = graph.nodeGrid.get(cellKey(cx + dx, cz + dz))
      if (!bucket) continue
      for (let i = 0; i < bucket.length; i++) {
        const nid = bucket[i]
        const n = graph.nodes[nid]
        if (!n) continue
        const isSig = graph.signalByNode.has(nid)
        if (!isSig && n.undirDeg < 3) continue
        const d = Math.hypot(x - n.x, z - n.z)
        if (d < bestD) {
          bestD = d
          bestNodeId = nid
          bestSig = isSig
        }
      }
    }
  }
  if (bestNodeId < 0) return null
  const bn = graph.nodes[bestNodeId]
  return { jx: bn.x, jz: bn.z, dist: bestD, signalized: bestSig }
}

/**
 * Evaluate exact road-edge & junction safety + smooth outward repulsion vector (zero GC).
 * Prevents cows from ever walking into road centers, crossing vehicle lanes, or entering junctions.
 */
function evaluateSafeZone(graph: OsmRoadGraph, x: number, z: number, out = _safeEvalScratch): SafeZoneEval {
  out.safe = true
  out.busyRoad = false
  out.repulseX = 0
  out.repulseZ = 0
  out.nearestJuncDist = Infinity

  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    out.safe = false
    return out
  }

  // 1. Buildings & water hard exclusion
  if (osmWorld.isBlocked(x, z, 1.45)) out.safe = false
  if (osmWorld.sampleWater(x, z).inWater) out.safe = false

  // 2. Road carriageway & shoulder clearance
  const surf = osmWorld.sampleSurface(x, z)
  const halfW = surf.roadWidth * 0.5
  const busy = isBusyRoadClass(surf.roadClass)
  out.busyRoad = busy
  const hardMargin = busy ? ROAD_HARD_MARGIN_BUSY : ROAD_HARD_MARGIN_QUIET
  const hardLimit = halfW + hardMargin
  const softLimit = halfW + (busy ? ROAD_SOFT_MARGIN + 1.8 : ROAD_SOFT_MARGIN)

  if (surf.isBridge && surf.onRoad) out.safe = false
  if (surf.distFromCenter < hardLimit) out.safe = false

  // Compute outward road-edge repulsion via fast finite gradient when inside soft margin
  if (surf.distFromCenter < softLimit) {
    const eps = 1.6
    const dxP = osmWorld.sampleSurface(x + eps, z).distFromCenter
    const dxM = osmWorld.sampleSurface(x - eps, z).distFromCenter
    const dzP = osmWorld.sampleSurface(x, z + eps).distFromCenter
    const dzM = osmWorld.sampleSurface(x, z - eps).distFromCenter
    let gx = dxP - dxM
    let gz = dzP - dzM
    const gl = Math.hypot(gx, gz)
    if (gl > 0.01) {
      gx /= gl
      gz /= gl
      const pen = Math.max(0, 1 - surf.distFromCenter / softLimit)
      const strength = surf.distFromCenter < hardLimit ? 2.8 : pen * 1.9
      out.repulseX += gx * strength
      out.repulseZ += gz * strength
    }
  }

  // 3. Intersection / junction exclusion & repulsion
  const junc = findNearestJunction(graph, x, z, JUNCTION_SOFT_RADIUS)
  if (junc) {
    out.nearestJuncDist = junc.dist
    const hardR = junc.signalized ? JUNCTION_SIGNAL_HARD_RADIUS : JUNCTION_HARD_RADIUS
    if (junc.dist < hardR) out.safe = false
    const ox = x - junc.jx
    const oz = z - junc.jz
    const ol = Math.hypot(ox, oz) || 1
    const pen = Math.max(0, 1 - junc.dist / JUNCTION_SOFT_RADIUS)
    const strength = junc.dist < hardR ? 3.2 : pen * 2.1
    out.repulseX += (ox / ol) * strength
    out.repulseZ += (oz / ol) * strength
  }

  return out
}

function isStrictlySafeSpot(graph: OsmRoadGraph, x: number, z: number): boolean {
  return evaluateSafeZone(graph, x, z, _safeEvalScratch).safe
}

/** Shared soft elliptical radial contact shadow under hooves (zero shadow-map cost on Android). */
function getCowShadowResources(): { geo: PlaneGeometry; mat: MeshBasicMaterial } {
  if (!_contactShadowTex && typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 64
    const ctx = c.getContext('2d')
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
      grad.addColorStop(0, 'rgba(12, 10, 8, 0.56)')
      grad.addColorStop(0.55, 'rgba(12, 10, 8, 0.28)')
      grad.addColorStop(1, 'rgba(12, 10, 8, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 64, 64)
    }
    _contactShadowTex = new CanvasTexture(c)
    _contactShadowTex.colorSpace = SRGBColorSpace
    _contactShadowTex.needsUpdate = true
  }
  if (!_contactShadowGeo) {
    _contactShadowGeo = new PlaneGeometry(1.15, 2.55)
    _contactShadowGeo.rotateX(-Math.PI / 2)
  }
  if (!_contactShadowMat) {
    _contactShadowMat = new MeshBasicMaterial({
      map: _contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  }
  return { geo: _contactShadowGeo, mat: _contactShadowMat }
}

/** Subtle synthesized cow bellow when bumped or honked close (throttled & autoplay-safe). */
function playCowReactionSound(strong: boolean): void {
  const nowMs = Date.now()
  if (nowMs - _lastMooAtMs < (strong ? 1800 : 4800)) return
  _lastMooAtMs = nowMs
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(strong ? 165 : 138, now)
    osc.frequency.exponentialRampToValueAtTime(strong ? 112 : 104, now + (strong ? 0.42 : 0.65))
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(strong ? 420 : 310, now)
    const peak = strong ? 0.08 : 0.045
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.06)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (strong ? 0.46 : 0.7))
    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.74)
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined)
    }, 880)
  } catch {
    // Ignore autoplay restrictions safely
  }
}

/** Load & cache the real Brown Cow GLB once and build its 11-bone SkinnedMesh template. */
function loadSkinnedCowTemplate(): Promise<SkinnedCowTemplate | null> {
  if (_cowTemplatePromise) return _cowTemplatePromise
  _cowTemplatePromise = new Promise<SkinnedCowTemplate | null>((resolve) => {
    const loader = new GLTFLoader()
    loader.load(
      COW_GLB_URL,
      (gltf) => {
        try {
          const tpl = buildSkinnedCowTemplateFromGltf(gltf.scene)
          resolve(tpl)
        } catch (err) {
          console.warn('[BrownCow] Failed building skinned cow template:', err)
          resolve(null)
        }
      },
      undefined,
      (err) => {
        console.warn('[BrownCow] Failed loading /models/brown_cow.glb:', err)
        resolve(null)
      },
    )
  })
  return _cowTemplatePromise
}

/**
 * Pick a guaranteed safe cow spawn spot:
 * 1. Real OpenStreetMap green parks / open fields (strictly away from roads & junctions).
 * 2. Quiet residential/village roadside verges & sidewalks (skipping busy arterials & junctions).
 */
function pickSafeCowSpawnSpot(
  graph: OsmRoadGraph,
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  rng: () => number,
  existing: CowActor[],
  selfIdx: number,
  camFx: number,
  camFz: number,
  requireHidden: boolean,
): { x: number; y: number; z: number; heading: number; inPark: boolean } | null {
  const active = osmWorld.get()
  const parks = active?.index.parks ?? []

  const isSpacedAndHidden = (cx: number, cz: number): boolean => {
    const d = Math.hypot(cx - px, cz - pz)
    if (d < minDist || d > maxDist) return false
    if (requireHidden) {
      const dot = ((cx - px) * camFx + (cz - pz) * camFz) / Math.max(1, d)
      if (d < 160 && dot > 0.14) return false
    }
    for (let j = 0; j < existing.length; j++) {
      if (j === selfIdx) continue
      const o = existing[j]
      if (!o) continue
      if (Math.hypot(o.x - cx, o.z - cz) < 6.0) return false
    }
    return true
  }

  // 1. Strongly prefer real open green fields / parks
  if (parks.length > 0 && rng() < 0.72) {
    const nearbyParks: number[] = []
    for (let i = 0; i < parks.length; i++) {
      const pb = parks[i]
      const d = Math.hypot(pb.cx - px, pb.cz - pz)
      if (d >= Math.max(0, minDist - 40) && d <= maxDist + 75 && pb.maxX - pb.minX >= 14 && pb.maxZ - pb.minZ >= 14) {
        nearbyParks.push(i)
      }
    }
    if (nearbyParks.length > 0) {
      for (let attempt = 0; attempt < 16; attempt++) {
        const pb = parks[nearbyParks[Math.floor(rng() * nearbyParks.length)]]
        const padX = Math.min(10, (pb.maxX - pb.minX) * 0.22)
        const padZ = Math.min(10, (pb.maxZ - pb.minZ) * 0.22)
        const rx = pb.minX + padX + rng() * Math.max(1, pb.maxX - pb.minX - padX * 2)
        const rz = pb.minZ + padZ + rng() * Math.max(1, pb.maxZ - pb.minZ - padZ * 2)
        if (!isSpacedAndHidden(rx, rz)) continue
        const ev = evaluateSafeZone(graph, rx, rz)
        if (!ev.safe || ev.nearestJuncDist < JUNCTION_SIGNAL_HARD_RADIUS) continue
        return { x: rx, y: 0.04, z: rz, heading: rng() * Math.PI * 2, inPark: true }
      }
    }
  }

  // 2. Otherwise pick quiet village/residential/tertiary roadside verges strictly off busy roads & junctions
  const edges = graph.drivableEdgeIds
  if (edges.length > 0) {
    for (let attempt = 0; attempt < 36; attempt++) {
      const eid = edges[Math.floor(rng() * edges.length)]
      const e = graph.edges[eid]
      if (!e || e.isBridge || e.length < 44) continue
      if (isBusyRoadClass(e.roadClass)) continue // NEVER spawn alongside busy highways/arterials
      const a = graph.nodes[e.from]
      const b = graph.nodes[e.to]
      if (!a || !b) continue
      const midD = Math.hypot((a.x + b.x) * 0.5 - px, (a.z + b.z) * 0.5 - pz)
      if (midD < minDist - 20 || midD > maxDist + 30) continue
      // Keep well clear of both endpoint intersections of this edge
      const marginT = Math.min(0.36, 18 / e.length)
      if (1 - marginT * 2 <= 0.08) continue
      const t = marginT + rng() * (1 - marginT * 2)
      const sideSign = rng() > 0.5 ? 1 : -1
      const off = e.width * 0.5 + 2.6 + rng() * 2.8
      const cx = a.x + (b.x - a.x) * t + Math.cos(e.heading) * sideSign * off
      const cz = a.z + (b.z - a.z) * t - Math.sin(e.heading) * sideSign * off
      if (!isSpacedAndHidden(cx, cz)) continue
      const ev = evaluateSafeZone(graph, cx, cz)
      if (!ev.safe || ev.busyRoad || ev.nearestJuncDist < JUNCTION_SIGNAL_HARD_RADIUS) continue
      return {
        x: cx,
        y: 0.04,
        z: cz,
        heading: e.heading + (rng() > 0.5 ? 0 : Math.PI) + (rng() - 0.5) * 0.35,
        inPark: false,
      }
    }
  }

  return null
}

/** Pick a verified safe pasture or sidewalk waypoint around the cow's home zone. */
function pickSafeWaypoint(
  graph: OsmRoadGraph,
  cow: CowActor,
  rng: () => number,
): { x: number; z: number } | null {
  const wanderR = cow.inPark ? 18 : 10
  for (let attempt = 0; attempt < 12; attempt++) {
    const ang = rng() * Math.PI * 2
    const dist = 4.0 + rng() * wanderR
    const wx = cow.homeX + Math.cos(ang) * dist
    const wz = cow.homeZ + Math.sin(ang) * dist
    if (isStrictlySafeSpot(graph, wx, wz)) {
      return { x: wx, z: wz }
    }
  }
  if (isStrictlySafeSpot(graph, cow.homeX, cow.homeZ)) {
    return { x: cow.homeX, z: cow.homeZ }
  }
  return null
}

/** Individual GPU-skinned Brown Cow visual instance sharing template geometry & PBR textures. */
function SkinnedBrownCowVisual({
  template,
  scale,
  cowIndex,
  onRigReady,
}: {
  template: SkinnedCowTemplate
  scale: number
  cowIndex: number
  onRigReady: (idx: number, rig: CowRigInstance | null) => void
}) {
  const rig = useMemo(() => instantiateSkinnedCow(template), [template])
  const shadowRes = useMemo(() => getCowShadowResources(), [])

  useEffect(() => {
    onRigReady(cowIndex, rig)
    return () => {
      onRigReady(cowIndex, null)
      rig.dispose()
    }
  }, [cowIndex, rig, onRigReady])

  return (
    <group scale={scale}>
      {/* Grounded contact shadow ellipse under hooves */}
      <mesh
        geometry={shadowRes.geo}
        material={shadowRes.mat}
        position={[0, 0.02, 0]}
        frustumCulled={true}
        renderOrder={1}
      />
      <primitive object={rig.root} />
    </group>
  )
}

export function OsmCowNpcsLayer({
  graph,
  npcDensity,
}: {
  graph: OsmRoadGraph
  npcDensity: number
}) {
  const { camera } = useThree()
  const [template, setTemplate] = useState<SkinnedCowTemplate | null>(null)

  useEffect(() => {
    let cancelled = false
    loadSkinnedCowTemplate().then((tpl) => {
      if (!cancelled && tpl) setTemplate(tpl)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const cowCount = Math.max(8, Math.min(14, Math.round(npcDensity * 0.65) + 4))

  const cows = useMemo<CowActor[]>(() => {
    if (!template || graph.drivableEdgeIds.length === 0) return []
    const rng = seededRng(884217)
    const px = osmWorld.playerX
    const pz = osmWorld.playerZ
    const list: CowActor[] = []

    for (let i = 0; i < cowCount; i++) {
      const scale = 0.94 + rng() * 0.14
      const minD = i < 4 ? 28 : 55
      const maxD = i < 4 ? 150 : 240
      const spot = pickSafeCowSpawnSpot(graph, px, pz, minD, maxD, rng, list, i, 0, 1, false)
      if (!spot) continue
      const roll = rng()
      const initState: CowAnimState = roll < 0.48 ? 'grazing' : roll < 0.78 ? 'idle' : 'walking'
      const cow: CowActor = {
        id: i,
        scale,
        state: initState,
        stateTimer: 4.5 + rng() * 8.5,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        homeX: spot.x,
        homeZ: spot.z,
        targetX: spot.x,
        targetZ: spot.z,
        heading: spot.heading,
        speed: 0,
        turnRate: 0,
        inPark: spot.inPark,
        halfLength: template.lengthM * 0.46 * scale,
        halfWidth: template.widthM * 0.52 * scale,
        height: template.heightM * scale,
        mass: 450 + Math.round(rng() * 100),
        recoilVx: 0,
        recoilVz: 0,
        yawRate: 0,
        bouncePitch: 0,
        bounceRoll: 0,
        bounceVelP: 0,
        bounceVelR: 0,
        damage: 0,
        fleeCooldown: 0,
        stuckTimer: 0,
        lastCheckX: spot.x,
        lastCheckZ: spot.z,
        anim: {
          state: initState,
          speed: 0,
          turnRate: 0,
          phase: rng(),
          gaitBlend: initState === 'walking' ? 0.6 : 0,
          grazeBlend: initState === 'grazing' ? 1 : 0,
          fleeBlend: 0,
          turnBlend: 0,
          cowId: i,
        },
      }
      const wp = pickSafeWaypoint(graph, cow, rng)
      if (wp) {
        cow.targetX = wp.x
        cow.targetZ = wp.z
      }
      list.push(cow)
    }
    return list
  }, [template, graph, cowCount])

  const groupRefs = useRef<Array<Group | null>>([])
  const rigRefs = useRef<Array<CowRigInstance | null>>([])
  const physPoolRef = useRef<VehiclePhysicsBody[]>([])
  const rngRef = useRef(seededRng(391753))
  const lastCenterRef = useRef<[number, number]>([osmWorld.playerX, osmWorld.playerZ])
  const tickRef = useRef(0)

  const handleRigReady = useCallback((idx: number, rig: CowRigInstance | null) => {
    rigRefs.current[idx] = rig
  }, [])

  useEffect(() => {
    groupRefs.current.length = cows.length
    rigRefs.current.length = cows.length
    physPoolRef.current.length = cows.length
  }, [cows.length])

  useEffect(() => {
    return () => {
      const host = osmWorld as unknown as { cowBodies?: VehiclePhysicsBody[] }
      host.cowBodies = []
    }
  }, [])

  useFrame(({ clock: r3fClock }, raw) => {
    if (!template || cows.length === 0) return
    const dt = Math.min(raw, 0.05)
    tickRef.current++
    const tick = tickRef.current
    const elapsed = r3fClock.elapsedTime
    const px = osmWorld.playerX
    const pz = osmWorld.playerZ
    const rng = rngRef.current

    camera.getWorldDirection(_camDirScratch)
    const camLen = Math.hypot(_camDirScratch.x, _camDirScratch.z) || 1
    const camFx = _camDirScratch.x / camLen
    const camFz = _camDirScratch.z / camLen

    const jumpDist = Math.hypot(px - lastCenterRef.current[0], pz - lastCenterRef.current[1])
    const forceReseed = jumpDist > 140
    if (forceReseed) {
      lastCenterRef.current = [px, pz]
    }

    const hornActive = world.disturbance.kind === 'horn' && clock.t < world.disturbance.until
    const aiVehs = osmWorld.aiVehicles
    const bodies: VehiclePhysicsBody[] = []

    for (let i = 0; i < cows.length; i++) {
      const c = cows[i]
      const distPlayer = Math.hypot(c.x - px, c.z - pz)

      // 1. Seamless off-screen recycling onto verified safe pasture/verge spots
      if (forceReseed || distPlayer > 280) {
        const spot = pickSafeCowSpawnSpot(
          graph,
          px,
          pz,
          forceReseed ? 32 : 100,
          forceReseed ? 190 : 240,
          rng,
          cows,
          i,
          camFx,
          camFz,
          !forceReseed,
        )
        if (spot) {
          c.x = spot.x
          c.y = spot.y
          c.z = spot.z
          c.homeX = spot.x
          c.homeZ = spot.z
          c.heading = spot.heading
          c.inPark = spot.inPark
          c.speed = 0
          c.turnRate = 0
          c.recoilVx = 0
          c.recoilVz = 0
          c.yawRate = 0
          c.stuckTimer = 0
          c.lastCheckX = spot.x
          c.lastCheckZ = spot.z
          c.state = rng() < 0.52 ? 'grazing' : 'idle'
          c.stateTimer = 5 + rng() * 8
          c.anim.state = c.state
          const wp = pickSafeWaypoint(graph, c, rng)
          c.targetX = wp ? wp.x : spot.x
          c.targetZ = wp ? wp.z : spot.z
        }
      }

      const d = Math.hypot(c.x - px, c.z - pz)
      const grp = groupRefs.current[i]
      const vis = d <= 255
      if (grp) grp.visible = vis

      // Throttle distant simulation beyond 100m for mobile GPU efficiency
      const isFar = d > 100
      if (isFar && ((i + tick) % 3) !== 0) continue
      const effDt = isFar ? Math.min(0.12, dt * 3) : dt

      if (c.fleeCooldown > 0) c.fleeCooldown = Math.max(0, c.fleeCooldown - effDt)

      // 2. Consume real OBB collision feedback from player vehicle via trafficBus
      const fbKey = `cow_npc_${c.id}`
      const fb = trafficBus.pendingAiImpacts.get(fbKey)
      if (fb) {
        trafficBus.pendingAiImpacts.delete(fbKey)
        const candX = c.x + Math.max(-1.4, Math.min(1.4, fb.sepX * 0.85))
        const candZ = c.z + Math.max(-1.4, Math.min(1.4, fb.sepZ * 0.85))
        if (isStrictlySafeSpot(graph, candX, candZ)) {
          c.x = candX
          c.z = candZ
        }
        c.recoilVx = Math.max(-6.5, Math.min(6.5, c.recoilVx + fb.dvx * 0.8))
        c.recoilVz = Math.max(-6.5, Math.min(6.5, c.recoilVz + fb.dvz * 0.8))
        c.yawRate = Math.max(-2.6, Math.min(2.6, c.yawRate + fb.dYawRate * 0.7))
        c.damage = Math.min(100, c.damage + fb.damageDelta)
        const imp = Math.hypot(fb.dvx, fb.dvz)
        c.bounceVelP += Math.min(2.4, 0.7 + imp * 0.25)
        c.bounceVelR += Math.min(2.5, 0.7 + imp * 0.28) * (fb.dYawRate >= 0 ? 1 : -1)
        // Flee back toward safe home area, never onto the road
        c.state = 'fleeing'
        c.stateTimer = 3.8 + rng() * 2.2
        c.fleeCooldown = 5.0
        c.targetX = c.homeX
        c.targetZ = c.homeZ
        playCowReactionSound(true)
      }

      // 3. Evaluate safe road-edge & junction field at current position
      const zone = evaluateSafeZone(graph, c.x, c.z)

      // 4. React smoothly to approaching vehicles or horn honks (staying off roads!)
      let threatX = 0
      let threatZ = 0
      let threatened = false
      const playerWarnR =
        hornActive && Math.hypot(c.x - world.disturbance.x, c.z - world.disturbance.z) < 22 ? 20 : 10.5
      if (d < playerWarnR && c.fleeCooldown <= 0) {
        const playerSpeed = trafficBus.playerBody
          ? Math.hypot(trafficBus.playerBody.vx, trafficBus.playerBody.vz)
          : 0
        if (hornActive || playerSpeed > 1.8 || d < 5.5) {
          threatened = true
          threatX = px
          threatZ = pz
          if (hornActive && d < 18) playCowReactionSound(false)
        }
      }
      if (!threatened && d < 85) {
        for (let ai = 0; ai < aiVehs.length; ai++) {
          const av = aiVehs[ai]
          if (!av || av.speed < 1.2) continue
          const ad = Math.hypot(c.x - av.x, c.z - av.z)
          if (ad < 8.5) {
            threatened = true
            threatX = av.x
            threatZ = av.z
            break
          }
        }
      }
      if (threatened && c.state !== 'fleeing') {
        c.state = 'fleeing'
        c.stateTimer = 3.0 + rng() * 2.0
        c.fleeCooldown = 3.2
        // Pick escape direction away from vehicle AND strongly biased into safe area (away from road!)
        let ex = c.x - threatX + zone.repulseX * 5.0
        let ez = c.z - threatZ + zone.repulseZ * 5.0
        const el = Math.hypot(ex, ez) || 1
        ex /= el
        ez /= el
        const candX = c.x + ex * 9.0
        const candZ = c.z + ez * 9.0
        if (isStrictlySafeSpot(graph, candX, candZ)) {
          c.targetX = candX
          c.targetZ = candZ
        } else {
          // Safe fallback: return straight to home pasture/verge
          c.targetX = c.homeX
          c.targetZ = c.homeZ
        }
      }

      // 5. Apply damped recoil slide & spring bounce (clamped safely away from roads/buildings)
      if (Math.abs(c.recoilVx) > 0.01 || Math.abs(c.recoilVz) > 0.01) {
        const nx = c.x + c.recoilVx * effDt
        const nz = c.z + c.recoilVz * effDt
        if (isStrictlySafeSpot(graph, nx, nz)) {
          c.x = nx
          c.z = nz
        } else {
          c.recoilVx *= -0.25
          c.recoilVz *= -0.25
        }
        const damp = Math.exp(-5.8 * effDt)
        c.recoilVx *= damp
        c.recoilVz *= damp
      }
      if (Math.abs(c.yawRate) > 0.01) {
        c.heading = wrapAngle(c.heading + c.yawRate * effDt * 0.5)
        c.yawRate *= Math.exp(-6.0 * effDt)
      }
      if (Math.abs(c.bouncePitch) > 0.001 || Math.abs(c.bounceVelP) > 0.001) {
        c.bounceVelP += (-34 * c.bouncePitch - 7.5 * c.bounceVelP) * effDt
        c.bouncePitch = Math.max(-0.2, Math.min(0.2, c.bouncePitch + c.bounceVelP * effDt))
      }
      if (Math.abs(c.bounceRoll) > 0.001 || Math.abs(c.bounceVelR) > 0.001) {
        c.bounceVelR += (-30 * c.bounceRoll - 7.0 * c.bounceVelR) * effDt
        c.bounceRoll = Math.max(-0.22, Math.min(0.22, c.bounceRoll + c.bounceVelR * effDt))
      }

      // 6. State timer & smooth hysteresis transitions
      c.stateTimer -= effDt
      if (c.stateTimer <= 0) {
        const roll = rng()
        if (c.state === 'fleeing' || c.state === 'walking') {
          c.state = roll < 0.6 ? 'grazing' : 'idle'
          c.stateTimer = 5.5 + rng() * 9.5
        } else if (c.state === 'turning') {
          c.state = 'walking'
          c.stateTimer = 5.0 + rng() * 8.0
          c.stuckTimer = 0
          c.lastCheckX = c.x
          c.lastCheckZ = c.z
        } else {
          const wp = pickSafeWaypoint(graph, c, rng)
          if (wp && Math.hypot(wp.x - c.x, wp.z - c.z) > 2.5) {
            c.targetX = wp.x
            c.targetZ = wp.z
            c.state = 'turning'
            c.stateTimer = 1.0 + rng() * 1.1
          } else {
            c.state = roll < 0.65 ? 'grazing' : 'idle'
            c.stateTimer = 5.0 + rng() * 6.0
          }
        }
      }

      // If somehow nudged too close to a road/junction, immediately turn safely back toward home
      if (!zone.safe && c.state !== 'fleeing') {
        c.targetX = c.homeX
        c.targetZ = c.homeZ
        c.state = 'walking'
        c.stateTimer = Math.max(c.stateTimer, 2.5)
      }

      // 7. Smooth steering vector: waypoint + road/junction repulsion + cow separation
      let steerX = c.targetX - c.x
      let steerZ = c.targetZ - c.z
      const distToTarget = Math.hypot(steerX, steerZ)
      if (distToTarget > 0.01) {
        steerX /= distToTarget
        steerZ /= distToTarget
      }

      // Strong smooth repulsion away from road edges & intersections
      steerX += zone.repulseX * 2.2
      steerZ += zone.repulseZ * 2.2

      // Soft cow-to-cow separation so cows never overlap or gather in clumps
      for (let j = 0; j < cows.length; j++) {
        if (j === i) continue
        const o = cows[j]
        const sdx = c.x - o.x
        const sdz = c.z - o.z
        const sd = Math.hypot(sdx, sdz)
        if (sd > 0.01 && sd < 4.2) {
          const w = (1 - sd / 4.2) * 1.3
          steerX += (sdx / sd) * w
          steerZ += (sdz / sd) * w
        }
      }

      const desiredHeading =
        Math.hypot(steerX, steerZ) > 0.05 ? Math.atan2(steerX, steerZ) : c.heading

      // 5-ray safe-area feeler pick when walking/fleeing so cow smoothly curves around roads/buildings
      let chosenHeading = desiredHeading
      const isMovingIntent = c.state === 'walking' || c.state === 'fleeing' || c.state === 'turning'
      if (isMovingIntent) {
        const probeDist = c.state === 'fleeing' ? 4.2 : 3.2
        for (let fi = 0; fi < _feelers.length; fi++) {
          const candH = wrapAngle(desiredHeading + _feelers[fi])
          const testX = c.x + Math.sin(candH) * probeDist
          const testZ = c.z + Math.cos(candH) * probeDist
          if (isStrictlySafeSpot(graph, testX, testZ)) {
            chosenHeading = candH
            break
          }
        }
      }

      // Smooth angular velocity limiting (zero jerky flipping!)
      const hDiff = wrapAngle(chosenHeading - c.heading)
      const maxTurnRate = c.state === 'fleeing' ? 3.2 : c.state === 'turning' ? 1.55 : 1.35
      const targetTurnRate = isMovingIntent ? Math.max(-maxTurnRate, Math.min(maxTurnRate, hDiff * 2.4)) : 0
      c.turnRate += (targetTurnRate - c.turnRate) * Math.min(1, effDt * 5.2)
      c.heading = wrapAngle(c.heading + c.turnRate * effDt)

      // Smooth ground speed aligned with turning angle (slows naturally on sharp turns!)
      const align = Math.max(0.2, Math.cos(hDiff))
      let targetSpd = 0
      if (c.state === 'fleeing') targetSpd = 2.45 * align
      else if (c.state === 'walking') targetSpd = (distToTarget < 1.8 ? 0 : 0.92) * align

      if (c.state === 'walking' && distToTarget < 1.8) {
        c.state = rng() < 0.65 ? 'grazing' : 'idle'
        c.stateTimer = 5.5 + rng() * 8.5
      }

      c.speed += (targetSpd - c.speed) * Math.min(1, effDt * (c.state === 'fleeing' ? 4.5 : 2.6))

      // 8. Move forward strictly while verifying road/junction/building/water safety
      if (c.speed > 0.03) {
        const nextX = c.x + Math.sin(c.heading) * c.speed * effDt
        const nextZ = c.z + Math.cos(c.heading) * c.speed * effDt
        const nextEval = evaluateSafeZone(graph, nextX, nextZ)
        const moveDotOut = (nextX - c.x) * zone.repulseX + (nextZ - c.z) * zone.repulseZ
        if (nextEval.safe || (!zone.safe && moveDotOut > 0.0)) {
          c.x = nextX
          c.z = nextZ
        } else {
          // Hit a road/junction/wall boundary — stop smoothly & choose a safe inward waypoint
          c.speed *= 0.25
          const wp = pickSafeWaypoint(graph, c, rng)
          if (wp) {
            c.targetX = wp.x
            c.targetZ = wp.z
            if (c.state !== 'fleeing') {
              c.state = 'turning'
              c.stateTimer = 1.2 + rng() * 0.8
            }
          }
        }
      }

      // 9. Anti-stuck check: recover cleanly if blocked against a wall or fence
      if (c.state === 'walking' || c.state === 'fleeing') {
        c.stuckTimer += effDt
        if (c.stuckTimer >= 1.8) {
          const moved = Math.hypot(c.x - c.lastCheckX, c.z - c.lastCheckZ)
          c.lastCheckX = c.x
          c.lastCheckZ = c.z
          c.stuckTimer = 0
          if (moved < 0.25) {
            const wp = pickSafeWaypoint(graph, c, rng)
            if (wp) {
              c.targetX = wp.x
              c.targetZ = wp.z
              c.state = 'turning'
              c.stateTimer = 1.1
            } else {
              c.state = 'grazing'
              c.stateTimer = 6.0
            }
          }
        }
      }

      // Stay softly grounded at y = 0.04 on grass/sidewalks
      c.y += (0.04 - c.y) * Math.min(1, effDt * 8.0)

      // 10. Publish solid OBB physics body into osmWorld.cowBodies -> trafficBus spatialHash
      if (d <= 95) {
        let pb = physPoolRef.current[i]
        if (!pb) {
          pb = {
            id: fbKey,
            x: c.x,
            y: c.y,
            z: c.z,
            yaw: c.heading,
            vx: Math.sin(c.heading) * c.speed + c.recoilVx,
            vz: Math.cos(c.heading) * c.speed + c.recoilVz,
            yawRate: c.yawRate,
            halfLength: c.halfLength,
            halfWidth: c.halfWidth,
            height: c.height,
            mass: c.mass,
          }
          physPoolRef.current[i] = pb
        } else {
          pb.x = c.x
          pb.y = c.y
          pb.z = c.z
          pb.yaw = c.heading
          pb.vx = Math.sin(c.heading) * c.speed + c.recoilVx
          pb.vz = Math.cos(c.heading) * c.speed + c.recoilVz
          pb.yawRate = c.yawRate
          pb.damage = c.damage
        }
        bodies.push(pb)
      }

      if (!vis) continue

      if (grp) {
        grp.position.set(c.x, c.y, c.z)
        grp.rotation.set(c.bouncePitch, c.heading, c.bounceRoll, 'YXZ')
      }

      // 11. Drive true 11-bone GPU quadruped gait animation matched 1:1 to ground speed
      const rig = rigRefs.current[i]
      if (rig && d <= 100) {
        c.anim.state = c.state
        c.anim.speed = c.speed
        c.anim.turnRate = c.turnRate
        updateCowQuadrupedPose(rig.bones, c.anim, effDt, elapsed)
      }
    }

    ;(osmWorld as unknown as { cowBodies: VehiclePhysicsBody[] }).cowBodies = bodies
  })

  if (!template || cows.length === 0) return null

  return (
    <group name="osm_ai_brown_cows">
      {cows.map((c, idx) => (
        <group
          key={c.id}
          name={`ai_brown_cow_${c.id}`}
          position={[c.x, c.y, c.z]}
          rotation={[0, c.heading, 0]}
          frustumCulled={true}
          ref={(el) => {
            groupRefs.current[idx] = el
          }}
        >
          <SkinnedBrownCowVisual
            template={template}
            scale={c.scale}
            cowIndex={idx}
            onRigReady={handleRigReady}
          />
        </group>
      ))}
    </group>
  )
}
