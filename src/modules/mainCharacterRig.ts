/**
 * Permanent Main Playable Character Rig & Unified Seated/On-Foot Controller
 *
 * Powered by the REAL 65-bone rigged `farmer-idle.glb` extracted from the
 * user's GitHub repository (`/models/player/main_driver.glb`):
 * - Preserves 100% of original meshes, WebP PBR textures, 65-bone skeleton,
 *   5-finger hands, and built-in `Idle` animation clip (zero primitives).
 * - Clones via `SkeletonUtils.clone()` so driving & on-foot rigs have isolated
 *   skeletons while sharing GPU geometries & textures.
 * - Supports separate saved per-vehicle driver seating calibration profiles
 *   (`auto`, `auto2`, `taxi`, plus smart fallbacks for every other vehicle).
 * - Uses mathematically exact world-space 2-bone IK + live handlebar / wheel
 *   grip tracking so BOTH hands stay firmly attached while steering.
 * - Cleanly hides ONLY the head & facial meshes in Driver FPP (leaving full
 *   shoulders, arms, hands, torso, and legs intact — complete character in TPP/PAX).
 */

import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  Bone,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { ExternalHandlebarRig } from './vehicleModelManager'
import type { SeatSlot } from './vehicleOccupants'
import type { WeaponDef } from './weaponSystem'

export interface DriverSteeringAnchor {
  x: number
  y: number
  z: number
  radius: number
  tiltX: number
  isHandlebar: boolean
}

export const MAIN_CHARACTER_URL = '/models/player/main_driver.glb'
const PROFILE_STORAGE_KEY = 'rts_main_driver_profiles_v1'

export interface VehicleDriverProfile {
  /** Uniform character scale inside this vehicle (calibrated so crown clears roof). */
  scale: number
  /** Character root offset relative to vehicle origin in vehicle-local space. */
  pelvisX: number
  pelvisY: number
  pelvisZ: number
  /** Forward torso lean (radians, + = leaning forward toward wheel/handlebar). */
  torsoLean: number
  /** Thigh pitch forward (radians, negative bends legs forward in +Z). */
  thighPitch: number
  /** Thigh outward splay (radians). */
  thighSpread: number
  /** Knee bend pitch (radians, positive bends calves downward/back). */
  calfPitch: number
  /** Ankle dorsiflexion so boots sit flat on floor/pedals. */
  footPitch: number
  /** Natural finger curl 0..1 when gripping wheel/handlebar. */
  gripCurl: number
  /** Whether the steering anchor is a handlebar (vs circular steering wheel). */
  isHandlebar: boolean
  /** Optional grip override distance from steering center when not using live handlebarRig. */
  gripHalfSpan?: number
}

/**
 * Calibrated factory seating profiles measured against the actual GLB interiors
 * (`auto.glb`, `auto2.glb`, `taxi.glb`) and `main_driver.glb` proportions
 * (standing height 1.85 m, pelvis 0.933 m, upperarm 0.244 m, forearm 0.234 m).
 */
export const DEFAULT_VEHICLE_DRIVER_PROFILES: Record<string, VehicleDriverProfile> = {
  auto2: {
    scale: 0.90,
    pelvisX: 0,
    pelvisY: 0.80, // seat cushion top ~0.72-0.80 m in scaled auto2.glb
    pelvisZ: 0.22, // seated comfortably forward so 0.43 m arms reach live grips smoothly
    torsoLean: 0.22,
    thighPitch: -1.36,
    thighSpread: 0.17,
    calfPitch: 1.38,
    footPitch: -0.06,
    gripCurl: 0.88,
    isHandlebar: true,
    gripHalfSpan: 0.40,
  },
  auto: {
    scale: 0.86,
    pelvisX: 0,
    pelvisY: 0.74, // Auto 1 seat cushion (~0.64-0.74 m)
    pelvisZ: 0.30,
    torsoLean: 0.19,
    thighPitch: -1.38,
    thighSpread: 0.16,
    calfPitch: 1.36,
    footPitch: -0.04,
    gripCurl: 0.88,
    isHandlebar: true,
    gripHalfSpan: 0.25,
  },
  taxi: {
    scale: 0.80,
    pelvisX: -0.45, // India RHD driver bay (-X)
    pelvisY: 0.56,
    pelvisZ: 0.29, // natural bent-elbow reach to RHD steering wheel rim
    torsoLean: 0.15,
    thighPitch: -1.46,
    thighSpread: 0.08,
    calfPitch: 1.36,
    footPitch: 0.02,
    gripCurl: 0.82,
    isHandlebar: false,
  },
}

const _savedOverridesCache: { loaded: boolean; map: Record<string, Partial<VehicleDriverProfile>> } = {
  loaded: false,
  map: {},
}

function ensureSavedOverrides(): Record<string, Partial<VehicleDriverProfile>> {
  if (_savedOverridesCache.loaded) return _savedOverridesCache.map
  _savedOverridesCache.loaded = true
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') {
          _savedOverridesCache.map = parsed as Record<string, Partial<VehicleDriverProfile>>
        }
      }
    }
  } catch {
    // ignore storage errors in restricted webviews
  }
  return _savedOverridesCache.map
}

export function saveVehicleDriverProfile(vehicleId: string, patch: Partial<VehicleDriverProfile>): void {
  const map = ensureSavedOverrides()
  map[vehicleId] = { ...(map[vehicleId] ?? {}), ...patch }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(map))
    }
  } catch {
    // ignore quota/private-mode errors
  }
}

export function getVehicleDriverProfile(
  vehicleId: string,
  driverSeat: SeatSlot,
  steering: DriverSteeringAnchor,
  isTwoWheeler: boolean,
): VehicleDriverProfile {
  const saved = ensureSavedOverrides()[vehicleId]
  const baseDefault = DEFAULT_VEHICLE_DRIVER_PROFILES[vehicleId]
  if (baseDefault) {
    return saved ? { ...baseDefault, ...saved } : baseDefault
  }

  // Derive accurate calibration for any other vehicle (hatchback, sedan, coupe, van, truck, bus, scooter, moto)
  const scale = Math.max(0.68, Math.min(0.92, driverSeat.scale * 0.90))
  const derived: VehicleDriverProfile = {
    scale,
    pelvisX: driverSeat.x,
    pelvisY: driverSeat.seatY + 0.04,
    pelvisZ: driverSeat.z,
    torsoLean: isTwoWheeler ? 0.24 : Math.max(0.10, driverSeat.torsoLean + 0.08),
    thighPitch: isTwoWheeler ? -1.08 : -1.42,
    thighSpread: isTwoWheeler ? 0.22 : Math.max(0.06, driverSeat.legSpread),
    calfPitch: isTwoWheeler ? 1.25 : 1.44,
    footPitch: -0.06,
    gripCurl: steering.isHandlebar || isTwoWheeler ? 0.88 : 0.82,
    isHandlebar: steering.isHandlebar || isTwoWheeler,
    gripHalfSpan: isTwoWheeler ? 0.29 : steering.radius,
  }
  return saved ? { ...derived, ...saved } : derived
}

export interface MainCharacterTemplate {
  scene: Group
  animations: AnimationClip[]
  /** Measured raw pelvis height above feet (y = 0) in unscaled GLB space (~0.933 m). */
  pelvisRestY: number
  /** Measured raw crown height above feet (~1.84 m). */
  heightM: number
  /** Measured raw upper-arm & forearm lengths in meters. */
  upperArmLen: number
  forearmLen: number
}

interface FingerChain {
  bones: Bone[]
  restQuats: Quaternion[]
}

export interface MainCharacterRig {
  root: Group
  modelRoot: Group
  /** Dedicated rig-root-aligned weapon socket decoupled from arbitrary bone bind rotations. */
  weaponMount: Group
  mixer: AnimationMixer | null
  idleAction: AnimationAction | null
  bones: Map<string, Bone>
  restQuats: Map<string, Quaternion>
  restPos: Map<string, Vector3>
  /** Unit bone-to-child axis vectors in each bone's own local rest frame. */
  boneLocalChildAxis: Map<string, Vector3>
  /** Meshes that belong strictly to the head/hair/beard/eyes (hidden in Driver FPP). */
  headOnlyMeshes: Mesh[]
  /** Cached upper/lower arm & leg bones for zero-GC per-frame updates. */
  pelvis: Bone | null
  spine01: Bone | null
  spine02: Bone | null
  spine03: Bone | null
  neck01: Bone | null
  head: Bone | null
  clavicleL: Bone | null
  clavicleR: Bone | null
  upperArmL: Bone | null
  lowerArmL: Bone | null
  handL: Bone | null
  upperArmR: Bone | null
  lowerArmR: Bone | null
  handR: Bone | null
  thighL: Bone | null
  calfL: Bone | null
  footL: Bone | null
  thighR: Bone | null
  calfR: Bone | null
  footR: Bone | null
  fingersL: FingerChain[]
  fingersR: FingerChain[]
  pelvisRestY: number
  upperArmLen: number
  forearmLen: number
  headVisible: boolean
  dispose: () => void
}

// ---------------------------------------------------------------------------
// Module-level Cached GLB Loader (single fetch, shared GPU textures/geometries)
// ---------------------------------------------------------------------------

let _cachedTemplate: MainCharacterTemplate | null = null
let _loadPromise: Promise<MainCharacterTemplate | null> | null = null
const _gltfLoader = new GLTFLoader()

function tuneCharacterMaterials(root: Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return
    obj.castShadow = true
    obj.receiveShadow = false
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      if (!m) continue
      m.side = DoubleSide
      if (m instanceof MeshStandardMaterial) {
        if (m.map) {
          m.map.colorSpace = SRGBColorSpace
          m.map.needsUpdate = true
        }
        // Keep skin/fabric/hair natural (no glossy plastic glare in Bengaluru sun)
        const name = (m.name || '').toLowerCase()
        if (name.includes('eye')) {
          m.roughness = Math.min(0.28, m.roughness)
          m.metalness = 0.05
        } else if (name.includes('hair')) {
          m.roughness = Math.max(0.78, m.roughness)
          m.metalness = 0.02
        } else {
          m.roughness = Math.max(0.62, Math.min(0.95, m.roughness))
          m.metalness = Math.min(0.12, m.metalness)
        }
      }
    }
  })
}

export function getLoadedMainCharacterTemplate(): MainCharacterTemplate | null {
  return _cachedTemplate
}

export function loadMainCharacterTemplate(): Promise<MainCharacterTemplate | null> {
  if (_cachedTemplate) return Promise.resolve(_cachedTemplate)
  if (_loadPromise) return _loadPromise

  _loadPromise = new Promise<MainCharacterTemplate | null>((resolve) => {
    _gltfLoader.load(
      MAIN_CHARACTER_URL,
      (gltf) => {
        try {
          const scene = gltf.scene
          scene.updateMatrixWorld(true)
          tuneCharacterMaterials(scene)

          const findBone = (name: string): Bone | null => {
            let hit: Bone | null = null
            scene.traverse((o) => {
              if (!hit && o instanceof Bone && o.name === name) hit = o
            })
            return hit
          }

          const _pA = new Vector3()
          const _pB = new Vector3()
          const pelvis = findBone('pelvis')
          const uL = findBone('upperarm_l')
          const lL = findBone('lowerarm_l')
          const hL = findBone('hand_l')

          const pelvisRestY = pelvis ? pelvis.getWorldPosition(_pA).y : 0.933
          const upperArmLen = uL && lL ? uL.getWorldPosition(_pA).distanceTo(lL.getWorldPosition(_pB)) : 0.244
          const forearmLen = lL && hL ? lL.getWorldPosition(_pA).distanceTo(hL.getWorldPosition(_pB)) : 0.234

          const tpl: MainCharacterTemplate = {
            scene,
            animations: gltf.animations ?? [],
            pelvisRestY,
            heightM: 1.84,
            upperArmLen,
            forearmLen,
          }
          _cachedTemplate = tpl
          resolve(tpl)
        } catch (err) {
          console.warn('[MainCharacterRig] Parse error:', err)
          resolve(null)
        }
      },
      undefined,
      (err) => {
        console.warn('[MainCharacterRig] Failed to load main_driver.glb:', err)
        resolve(null)
      },
    )
  })
  return _loadPromise
}

/**
 * Instantiate an isolated animated clone of the permanent main character GLB.
 * Shares GPU geometries & WebP PBR textures with zero extra VRAM duplication.
 */
export function instantiateMainCharacterRig(tpl: MainCharacterTemplate): MainCharacterRig {
  const root = new Group()
  root.name = 'main_playable_character'

  const modelRoot = SkeletonUtils.clone(tpl.scene) as Group
  modelRoot.updateMatrixWorld(true)
  root.add(modelRoot)

  // Dedicated weapon mount directly in rig-root frame (+Z forward, +Y up, +X left, -X right)
  const weaponMount = new Group()
  weaponMount.name = 'weapon_aim_mount'
  weaponMount.visible = false
  root.add(weaponMount)

  const bones = new Map<string, Bone>()
  const restQuats = new Map<string, Quaternion>()
  const restPos = new Map<string, Vector3>()
  const boneLocalChildAxis = new Map<string, Vector3>()
  const headOnlyMeshes: Mesh[] = []

  const childMap = new Map<string, string>([
    ['upperarm_l', 'lowerarm_l'],
    ['lowerarm_l', 'hand_l'],
    ['upperarm_r', 'lowerarm_r'],
    ['lowerarm_r', 'hand_r'],
    ['thigh_l', 'calf_l'],
    ['calf_l', 'foot_l'],
    ['thigh_r', 'calf_r'],
    ['calf_r', 'foot_r'],
  ])

  modelRoot.traverse((obj) => {
    if (obj instanceof Bone && obj.name) {
      bones.set(obj.name, obj)
      restQuats.set(obj.name, obj.quaternion.clone())
      restPos.set(obj.name, obj.position.clone())
    } else if (obj instanceof Mesh) {
      obj.frustumCulled = false
      // Identify strictly facial/hair/eye attachments (separate meshes in farmer-idle.glb)
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      const matName = mats.map((m) => (m?.name || '').toLowerCase()).join(' ')
      const bbMinY = (() => {
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox()
        return obj.geometry.boundingBox ? obj.geometry.boundingBox.min.y : 0
      })()
      if (
        matName.includes('hair') ||
        matName.includes('eye') ||
        bbMinY > 1.48
      ) {
        headOnlyMeshes.push(obj)
      }
    }
  })

  // Measure each limb bone's actual local axis pointing toward its child bone
  for (const [bName, cName] of childMap.entries()) {
    const b = bones.get(bName)
    const c = bones.get(cName)
    if (b && c && c.position.lengthSq() > 1e-6) {
      boneLocalChildAxis.set(bName, c.position.clone().normalize())
    } else {
      boneLocalChildAxis.set(bName, new Vector3(0, 1, 0))
    }
  }

  const getChain = (prefix: string, side: 'l' | 'r'): FingerChain => {
    const chainBones: Bone[] = []
    const chainQuats: Quaternion[] = []
    for (const seg of ['01', '02', '03']) {
      const b = bones.get(`${prefix}_${seg}_${side}`)
      if (b) {
        chainBones.push(b)
        chainQuats.push(restQuats.get(b.name)!.clone())
      }
    }
    return { bones: chainBones, restQuats: chainQuats }
  }

  const fingersL = ['index', 'middle', 'ring', 'pinky', 'thumb'].map((p) => getChain(p, 'l'))
  const fingersR = ['index', 'middle', 'ring', 'pinky', 'thumb'].map((p) => getChain(p, 'r'))

  // Set up real AnimationMixer for the built-in `Idle` clip (used on foot!)
  let mixer: AnimationMixer | null = null
  let idleAction: AnimationAction | null = null
  if (tpl.animations.length > 0) {
    mixer = new AnimationMixer(modelRoot)
    const idleClip = tpl.animations.find((c) => /idle/i.test(c.name)) ?? tpl.animations[0]
    idleAction = mixer.clipAction(idleClip)
    idleAction.play()
  }

  return {
    root,
    modelRoot,
    weaponMount,
    mixer,
    idleAction,
    bones,
    restQuats,
    restPos,
    boneLocalChildAxis,
    headOnlyMeshes,
    pelvis: bones.get('pelvis') ?? null,
    spine01: bones.get('spine_01') ?? null,
    spine02: bones.get('spine_02') ?? null,
    spine03: bones.get('spine_03') ?? null,
    neck01: bones.get('neck_01') ?? null,
    head: bones.get('Head') ?? null,
    clavicleL: bones.get('clavicle_l') ?? null,
    clavicleR: bones.get('clavicle_r') ?? null,
    upperArmL: bones.get('upperarm_l') ?? null,
    lowerArmL: bones.get('lowerarm_l') ?? null,
    handL: bones.get('hand_l') ?? null,
    upperArmR: bones.get('upperarm_r') ?? null,
    lowerArmR: bones.get('lowerarm_r') ?? null,
    handR: bones.get('hand_r') ?? null,
    thighL: bones.get('thigh_l') ?? null,
    calfL: bones.get('calf_l') ?? null,
    footL: bones.get('foot_l') ?? null,
    thighR: bones.get('thigh_r') ?? null,
    calfR: bones.get('calf_r') ?? null,
    footR: bones.get('foot_r') ?? null,
    fingersL,
    fingersR,
    pelvisRestY: tpl.pelvisRestY,
    upperArmLen: tpl.upperArmLen,
    forearmLen: tpl.forearmLen,
    headVisible: true,
    dispose: () => {
      if (mixer) {
        mixer.stopAllAction()
        mixer.uncacheRoot(modelRoot)
      }
    },
  }
}

/**
 * Cleanly hides ONLY the head & facial attachments in Driver FPP (no headless seam,
 * no camera clipping), and restores the complete character in TPP, PAX, CIN & 360°.
 */
export function setMainCharacterHeadVisible(rig: MainCharacterRig, visible: boolean): void {
  if (rig.headVisible === visible) return
  rig.headVisible = visible
  for (let i = 0; i < rig.headOnlyMeshes.length; i++) {
    rig.headOnlyMeshes[i].visible = visible
  }
  if (rig.head) {
    rig.head.scale.setScalar(visible ? 1 : 0.0001)
  }
}

// ---------------------------------------------------------------------------
// Zero-GC Module-Scope Math Scratch Objects
// ---------------------------------------------------------------------------

const _xAxis = new Vector3(1, 0, 0)
const _yAxis = new Vector3(0, 1, 0)
const _zAxis = new Vector3(0, 0, 1)
const _qDelta = new Quaternion()
const _qWorldCur = new Quaternion()
const _qWorldTarget = new Quaternion()
const _qParentWorld = new Quaternion()
const _qParentInv = new Quaternion()
const _vWorldPos = new Vector3()
const _vWorldDir = new Vector3()
const _vChildWorld = new Vector3()
const _vAimDir = new Vector3()
const _vOrtho = new Vector3()
const _vElbowW = new Vector3()
const _vShoulderW = new Vector3()
const _vTargetL = new Vector3()
const _vTargetR = new Vector3()
const _vPoleL = new Vector3()
const _vPoleR = new Vector3()
const _vRim = new Vector3()
const _qSteer = new Quaternion()
const _mRootInv = new Matrix4()
const _mBarInRoot = new Matrix4()

/**
 * Reset a bone to its rest local quaternion and compose additive world-space
 * rotations (X then Y then Z around rig-root local axes) without overwriting axes.
 */
function applyWorldEulerDelta(
  rig: MainCharacterRig,
  bone: Bone | null,
  xRad: number,
  yRad: number,
  zRad: number,
  rootWorldQuat: Quaternion,
): void {
  if (!bone) return
  const restQ = rig.restQuats.get(bone.name)
  if (!restQ) return
  bone.quaternion.copy(restQ)
  const hasX = Math.abs(xRad) > 1e-5
  const hasY = Math.abs(yRad) > 1e-5
  const hasZ = Math.abs(zRad) > 1e-5
  if ((!hasX && !hasY && !hasZ) || !bone.parent) return

  bone.parent.updateWorldMatrix(true, false)
  bone.parent.getWorldQuaternion(_qParentWorld)
  _qParentInv.copy(_qParentWorld).invert()

  // Current bone world quat from rest local
  _qWorldTarget.multiplyQuaternions(_qParentWorld, restQ)

  // Apply Z (roll/arm-drop) first, then X (pitch/swing), then Y (yaw) in rig-root frame
  if (hasZ) {
    _vWorldDir.copy(_zAxis).applyQuaternion(rootWorldQuat).normalize()
    _qDelta.setFromAxisAngle(_vWorldDir, zRad)
    _qWorldTarget.premultiply(_qDelta)
  }
  if (hasX) {
    _vWorldDir.copy(_xAxis).applyQuaternion(rootWorldQuat).normalize()
    _qDelta.setFromAxisAngle(_vWorldDir, xRad)
    _qWorldTarget.premultiply(_qDelta)
  }
  if (hasY) {
    _vWorldDir.copy(_yAxis).applyQuaternion(rootWorldQuat).normalize()
    _qDelta.setFromAxisAngle(_vWorldDir, yRad)
    _qWorldTarget.premultiply(_qDelta)
  }

  bone.quaternion.multiplyQuaternions(_qParentInv, _qWorldTarget).normalize()
  bone.updateWorldMatrix(false, false)
}

function applyWorldAxisDelta(
  rig: MainCharacterRig,
  bone: Bone | null,
  axisWorld: Vector3,
  angleRad: number,
  rootWorldQuat: Quaternion,
): void {
  if (axisWorld === _xAxis) applyWorldEulerDelta(rig, bone, angleRad, 0, 0, rootWorldQuat)
  else if (axisWorld === _yAxis) applyWorldEulerDelta(rig, bone, 0, angleRad, 0, rootWorldQuat)
  else applyWorldEulerDelta(rig, bone, 0, 0, angleRad, rootWorldQuat)
}

/**
 * Exact world-space 2-bone analytical IK aiming a limb's real bone-to-child
 * axes onto `targetWorldPos` without Euler flipping or floating wrists.
 */
function solveRigArmIKWorld(
  rig: MainCharacterRig,
  upper: Bone | null,
  lower: Bone | null,
  upperName: string,
  lowerName: string,
  targetWorldPos: Vector3,
  poleWorldDir: Vector3,
  l1World: number,
  l2World: number,
): void {
  if (!upper || !lower || !upper.parent || !lower.parent) return
  const restU = rig.restQuats.get(upperName)
  const restL = rig.restQuats.get(lowerName)
  const axisU = rig.boneLocalChildAxis.get(upperName)
  const axisL = rig.boneLocalChildAxis.get(lowerName)
  if (!restU || !restL || !axisU || !axisL) return

  upper.parent.updateWorldMatrix(true, false)
  upper.quaternion.copy(restU)
  upper.updateWorldMatrix(false, false)
  upper.getWorldPosition(_vShoulderW)

  // Law-of-cosines elbow position in world space
  _vAimDir.subVectors(targetWorldPos, _vShoulderW)
  const rawDist = _vAimDir.length()
  const maxReach = (l1World + l2World) * 0.992
  const minReach = Math.abs(l1World - l2World) + 0.03
  const d = Math.max(minReach, Math.min(maxReach, rawDist))
  if (rawDist > 1e-5) _vAimDir.divideScalar(rawDist)
  else _vAimDir.set(0, 0, 1)

  const along = (l1World * l1World - l2World * l2World + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1World * l1World - along * along))

  const pd = poleWorldDir.dot(_vAimDir)
  _vOrtho.copy(poleWorldDir).addScaledVector(_vAimDir, -pd)
  if (_vOrtho.lengthSq() < 1e-6) _vOrtho.set(0, -1, 0)
  else _vOrtho.normalize()

  _vElbowW.copy(_vShoulderW).addScaledVector(_vAimDir, along).addScaledVector(_vOrtho, h)

  // Aim upper arm bone -> elbow
  upper.parent.getWorldQuaternion(_qParentWorld)
  _qWorldCur.multiplyQuaternions(_qParentWorld, restU)
  _vChildWorld.copy(axisU).applyQuaternion(_qWorldCur).normalize()
  _vWorldDir.subVectors(_vElbowW, _vShoulderW).normalize()
  _qDelta.setFromUnitVectors(_vChildWorld, _vWorldDir)
  _qWorldTarget.multiplyQuaternions(_qDelta, _qWorldCur)
  upper.quaternion.copy(_qParentWorld).invert().multiply(_qWorldTarget).normalize()
  upper.updateWorldMatrix(false, false)

  // Aim forearm bone -> exact wrist target
  lower.quaternion.copy(restL)
  lower.updateWorldMatrix(false, false)
  lower.getWorldPosition(_vElbowW) // exact elbow world position after upper arm rotation
  upper.getWorldQuaternion(_qParentWorld)
  _qWorldCur.multiplyQuaternions(_qParentWorld, restL)
  _vChildWorld.copy(axisL).applyQuaternion(_qWorldCur).normalize()
  _vWorldDir.subVectors(targetWorldPos, _vElbowW)
  if (_vWorldDir.lengthSq() > 1e-6) {
    _vWorldDir.normalize()
    _qDelta.setFromUnitVectors(_vChildWorld, _vWorldDir)
    _qWorldTarget.multiplyQuaternions(_qDelta, _qWorldCur)
    lower.quaternion.copy(_qParentWorld).invert().multiply(_qWorldTarget).normalize()
    lower.updateWorldMatrix(false, false)
  }
}

function applyFingerCurl(chains: FingerChain[], curl01: number): void {
  const curl = Math.max(0, Math.min(1, curl01))
  for (let f = 0; f < chains.length; f++) {
    const ch = chains[f]
    const isThumb = f === 4
    const baseAngle = isThumb ? 0.42 * curl : 0.92 * curl
    for (let s = 0; s < ch.bones.length; s++) {
      const b = ch.bones[s]
      const rq = ch.restQuats[s]
      // In UE5 skeleton finger bones bend naturally around local Z axis
      const a = baseAngle * (s === 0 ? 0.9 : s === 1 ? 1.05 : 0.78)
      _qDelta.setFromAxisAngle(_zAxis, a)
      b.quaternion.multiplyQuaternions(rq, _qDelta)
    }
  }
}

export interface SeatedDriverAnimParams {
  profile: VehicleDriverProfile
  steering: DriverSteeringAnchor
  steerAngle: number
  speedMps: number
  throttle: number
  brake: number
  bumpY: number
  elapsed: number
  isDriverFpp: boolean
  /** Optional live rotating handlebar rig (used for Auto 2's real GLB handlebar!). */
  handlebarRig?: ExternalHandlebarRig | null
  extRoot?: Group | null
  /** Vehicle root group (used to convert local grip targets cleanly into world space). */
  vehicleHost: Group
}

const _qRootW = new Quaternion()

/**
 * Zero-GC per-frame seated driver animation & 2-bone steering IK.
 * Works identically for Auto 2 (live GLB handlebar), Auto 1 (handlebar),
 * Taxi (RHD 10-and-2 steering wheel), and every other vehicle!
 */
export function updateMainDriverSeatedPose(
  rig: MainCharacterRig,
  p: SeatedDriverAnimParams,
): void {
  setMainCharacterHeadVisible(rig, !p.isDriverFpp)

  const prof = p.profile
  const scale = prof.scale
  const breath = Math.sin(p.elapsed * 2.0) * 0.008
  const steerC = Math.max(-0.65, Math.min(0.65, p.steerAngle))

  // Place root at calibrated seat position so pelvis sits flush on the cushion
  const pelvisOffset = rig.pelvisRestY * scale
  rig.root.scale.setScalar(scale)
  rig.root.position.set(
    prof.pelvisX,
    prof.pelvisY - pelvisOffset + p.bumpY * 0.018,
    prof.pelvisZ,
  )
  rig.root.rotation.set(0, 0, 0)
  rig.root.updateWorldMatrix(true, false)
  rig.root.getWorldQuaternion(_qRootW)

  // Reset pelvis & apply subtle road bounce + steering lean
  if (rig.pelvis) {
    const restP = rig.restPos.get('pelvis')
    if (restP) rig.pelvis.position.copy(restP)
    applyWorldAxisDelta(rig, rig.pelvis, _xAxis, 0, _qRootW)
  }

  // Spine lean reacts naturally to throttle, braking, turning speed & breathing
  const speedLean = Math.min(1, Math.abs(p.speedMps) / 14)
  const pitchTotal = prof.torsoLean + (p.brake * 0.045 - p.throttle * 0.03) + breath
  const rollTotal = -steerC * (prof.isHandlebar ? 0.075 : 0.05) * (0.35 + speedLean * 0.65)
  const yawTotal = steerC * 0.08

  applyWorldEulerDelta(rig, rig.spine01, pitchTotal * 0.38, 0, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.spine02, pitchTotal * 0.36, 0, rollTotal, _qRootW)
  applyWorldEulerDelta(rig, rig.spine03, pitchTotal * 0.26, yawTotal, 0, _qRootW)

  // Slight clavicle protraction makes steering reach comfortable & athletic
  if (rig.clavicleL) applyWorldEulerDelta(rig, rig.clavicleL, 0, -0.10, 0, _qRootW)
  if (rig.clavicleR) applyWorldEulerDelta(rig, rig.clavicleR, 0, 0.10, 0, _qRootW)

  // Head counter-levels horizon & looks naturally into turns (visible in TPP/PAX)
  if (rig.headVisible) {
    applyWorldEulerDelta(rig, rig.neck01, -pitchTotal * 0.42, 0, 0, _qRootW)
    applyWorldEulerDelta(rig, rig.head, 0, steerC * 0.22, 0, _qRootW)
  }

  // Seated legs & feet fitted cleanly inside footwell (right foot subtly presses throttle/brake!)
  const pedalPress = p.brake * 0.16 - p.throttle * 0.14
  applyWorldEulerDelta(rig, rig.thighL, prof.thighPitch, 0, -prof.thighSpread, _qRootW)
  applyWorldEulerDelta(rig, rig.calfL, prof.calfPitch, 0, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.footL, prof.footPitch, 0, 0, _qRootW)

  applyWorldEulerDelta(rig, rig.thighR, prof.thighPitch, 0, prof.thighSpread, _qRootW)
  applyWorldEulerDelta(rig, rig.calfR, prof.calfPitch + pedalPress * 0.45, 0, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.footR, prof.footPitch + pedalPress, 0, 0, _qRootW)

  // Compute exact LEFT & RIGHT hand targets in vehicle-root local space -> convert to world space
  p.vehicleHost.updateWorldMatrix(true, false)
  if (p.handlebarRig && p.extRoot) {
    // Auto 2: lock BOTH hands mathematically to the LIVE rotating real auto2.glb handlebar grips!
    p.handlebarRig.pivot.updateWorldMatrix(true, false)
    p.extRoot.updateWorldMatrix(true, false)
    _mRootInv.copy(p.extRoot.matrixWorld).invert()
    _mBarInRoot.multiplyMatrices(_mRootInv, p.handlebarRig.pivot.matrixWorld)

    _vTargetL.copy(p.handlebarRig.gripLeftLocal).applyMatrix4(_mBarInRoot)
    _vTargetR.copy(p.handlebarRig.gripRightLocal).applyMatrix4(_mBarInRoot)
    // Pull wrist slightly back toward driver so palm wraps over grip cleanly
    _vTargetL.z -= 0.032
    _vTargetR.z -= 0.032
  } else if (prof.isHandlebar) {
    // Auto 1 / Scooter / Moto: rotate handlebar grip pair around steering stem yaw
    const halfSpan = prof.gripHalfSpan ?? p.steering.radius
    const barYaw = steerC * 0.65
    const cs = Math.cos(barYaw)
    const sn = Math.sin(barYaw)
    // Left grip (+X), Right grip (-X) in vehicle local space
    _vTargetL.set(p.steering.x + halfSpan * cs, p.steering.y, p.steering.z - halfSpan * sn - 0.03)
    _vTargetR.set(p.steering.x - halfSpan * cs, p.steering.y, p.steering.z + halfSpan * sn - 0.03)
  } else {
    // Taxi / Cars / Vans / Buses / Trucks: 10-and-2 grip points on rotating steering wheel rim
    const r = p.steering.radius * 0.96
    const wheelRoll = steerC * 2.2
    _qSteer.setFromAxisAngle(_xAxis, p.steering.tiltX)
    _vRim.set(Math.cos(0.45) * r, Math.sin(0.45) * r, 0) // ~10 o'clock (+X left side)
    _vRim.applyAxisAngle(_zAxis, wheelRoll).applyQuaternion(_qSteer)
    _vTargetL.set(p.steering.x + _vRim.x, p.steering.y + _vRim.y, p.steering.z + _vRim.z - 0.025)

    _vRim.set(-Math.cos(0.45) * r, Math.sin(0.45) * r, 0) // ~2 o'clock (-X right side)
    _vRim.applyAxisAngle(_zAxis, wheelRoll).applyQuaternion(_qSteer)
    _vTargetR.set(p.steering.x + _vRim.x, p.steering.y + _vRim.y, p.steering.z + _vRim.z - 0.025)
  }

  // Transform vehicle-local targets & natural elbow poles into world space
  _vTargetL.applyMatrix4(p.vehicleHost.matrixWorld)
  _vTargetR.applyMatrix4(p.vehicleHost.matrixWorld)

  _vPoleL.set(0.62, -0.68, -0.36).normalize().applyQuaternion(_qRootW)
  _vPoleR.set(-0.62, -0.68, -0.36).normalize().applyQuaternion(_qRootW)

  // Solve world-space 2-bone IK directly on the character's REAL arm bones!
  const l1W = rig.upperArmLen * scale
  const l2W = rig.forearmLen * scale
  solveRigArmIKWorld(rig, rig.upperArmL, rig.lowerArmL, 'upperarm_l', 'lowerarm_l', _vTargetL, _vPoleL, l1W, l2W)
  solveRigArmIKWorld(rig, rig.upperArmR, rig.lowerArmR, 'upperarm_r', 'lowerarm_r', _vTargetR, _vPoleR, l1W, l2W)

  // Curl all 5 real fingers on both hands naturally around grips / steering rim
  applyFingerCurl(rig.fingersL, prof.gripCurl)
  applyFingerCurl(rig.fingersR, prof.gripCurl)
}

// ---------------------------------------------------------------------------
// On-Foot Walking / Running / Real GLB Idle Animation Controller
// ---------------------------------------------------------------------------

export interface OnFootAnimParams {
  action: 'idle' | 'walk' | 'run' | 'jump' | 'swim' | 'dance' | 'fight' | 'talk' | 'sit'
  danceStyle: 'bhangra' | 'house' | 'classical'
  fightCombo: number
  fightProgress: number
  groundSpeed: number
  stridePhase: number
  turnLean: number
  elapsed: number
  dt: number
  weaponEquipped?: boolean
  weaponDef?: WeaponDef
  aiming?: boolean
  recoilKick?: number
  crouch?: boolean
  landCompress?: number
  /** Camera pitch offset (radians, + = looking down, - = looking up) for upper-body aim tracking. */
  aimPitch?: number
  /** Optional yaw offset between character facing and camera aim direction. */
  aimYawOffset?: number
  /** Optional exact world-space target point under the crosshair so the barrel points straight at it. */
  aimTargetWorld?: [number, number, number]
  /** Optional exact normalized world-space aim direction vector from the camera. */
  aimWorldDir?: [number, number, number]
  reloading?: boolean
  reloadProgress?: number
  switching?: boolean
  switchProgress?: number
}

const _vMuzzleLocal = new Vector3()
const _vMuzzleAim = new Vector3()
const _qAimPitch = new Quaternion()
const _vBarrelFwd = new Vector3()
const _vWeaponRight = new Vector3()
const _vWeaponUp = new Vector3()
const _vWeaponOriginW = new Vector3()
const _vAimTargetW = new Vector3()
const _mWeaponBasis = new Matrix4()
const _qWeaponWorld = new Quaternion()
const _qRootInv = new Quaternion()
const _vWorldUp = new Vector3(0, 1, 0)

/**
 * Computes the exact world-space muzzle socket position directly from the
 * active `weaponMount` transform (matching the physical barrel tip 1:1).
 */
export function getWeaponMuzzleWorldPos(
  rig: MainCharacterRig,
  weaponDef: WeaponDef | undefined,
  out: Vector3,
  aimPitchRad = 0,
): Vector3 {
  if (!weaponDef || weaponDef.id === 'unarmed') {
    rig.root.getWorldPosition(out)
    out.y += 1.38
    return out
  }
  if (rig.weaponMount.visible && rig.weaponMount.children.length > 0) {
    rig.weaponMount.updateWorldMatrix(true, false)
    const [mx, my, mz] = weaponDef.attachment.muzzleFromGrip
    out.set(mx, my, mz).applyMatrix4(rig.weaponMount.matrixWorld)
    return out
  }
  if (!rig.handR) {
    rig.root.getWorldPosition(out)
    out.y += 1.38
    return out
  }
  rig.handR.updateWorldMatrix(true, false)
  rig.handR.getWorldPosition(out)
  rig.root.updateWorldMatrix(true, false)
  rig.root.getWorldQuaternion(_qRootW)
  const [mx, my, mz] = weaponDef.attachment.muzzleFromGrip
  const scale = rig.root.scale.x || 0.94
  _vMuzzleLocal.set(mx * scale, my * scale, mz * scale)
  if (Math.abs(aimPitchRad) > 1e-4) {
    _qAimPitch.setFromAxisAngle(_xAxis, Math.max(-0.55, Math.min(0.65, aimPitchRad)))
    _vMuzzleLocal.applyQuaternion(_qAimPitch)
  }
  _vMuzzleAim.copy(_vMuzzleLocal).applyQuaternion(_qRootW)
  out.add(_vMuzzleAim)
  return out
}

/**
 * Attaches a loaded weapon GLB or modular procedural weapon directly onto
 * `rig.weaponMount` (rig-root aligned `+Z` forward, `+Y` up) so arbitrary
 * skeleton hand-bone bind rotations never twist the gun barrel.
 */
export function attachWeaponObjectToRig(rig: MainCharacterRig, obj: Object3D | null): void {
  // Clean up any legacy attachment on handR
  if (rig.handR) {
    for (let i = rig.handR.children.length - 1; i >= 0; i--) {
      const ch = rig.handR.children[i]
      if (ch.userData?.isWeaponAttachment) {
        rig.handR.remove(ch)
      }
    }
  }
  // Clear previous weapon from weaponMount
  for (let i = rig.weaponMount.children.length - 1; i >= 0; i--) {
    const ch = rig.weaponMount.children[i]
    if (ch.userData?.isWeaponAttachment) {
      rig.weaponMount.remove(ch)
    }
  }
  if (obj) {
    obj.userData.isWeaponAttachment = true
    rig.weaponMount.add(obj)
    rig.weaponMount.visible = true
  } else {
    rig.weaponMount.visible = false
  }
}

/**
 * Plays the real built-in `Idle` GLB clip when standing still, and smoothly
 * blends articulated speed-matched walking, running, jumping, swimming,
 * sitting, talking, fighting, and dancing poses onto the 65-bone skeleton.
 */
export function updateMainCharacterOnFootPose(
  rig: MainCharacterRig,
  p: OnFootAnimParams,
): void {
  setMainCharacterHeadVisible(rig, true)

  const isIdle =
    p.action === 'idle' &&
    p.groundSpeed < 0.08 &&
    !p.weaponEquipped &&
    !p.aiming &&
    !p.crouch &&
    (p.landCompress ?? 0) < 0.02
  if (rig.mixer && rig.idleAction) {
    const targetW = isIdle ? 1 : p.action === 'talk' ? 0.5 : 0
    const curW = rig.idleAction.getEffectiveWeight()
    const nextW = curW + (targetW - curW) * Math.min(1, p.dt * 10)
    rig.idleAction.setEffectiveWeight(nextW)
    rig.mixer.update(p.dt)
  }

  // If pure Idle clip is playing smoothly, keep rest ground height & subtle relaxed fingers
  if (isIdle && rig.idleAction && rig.idleAction.getEffectiveWeight() > 0.92) {
    rig.root.position.y = 0
    applyFingerCurl(rig.fingersL, 0.14)
    applyFingerCurl(rig.fingersR, 0.14)
    return
  }

  rig.root.updateWorldMatrix(true, false)
  rig.root.getWorldQuaternion(_qRootW)

  let bobY = 0
  let spinePitch = 0
  let spineYaw = 0
  let spineRoll = 0
  let headPitch = 0
  let thighL = 0
  let thighR = 0
  let calfL = 0
  let calfR = 0
  let armL = 0
  let armR = 0
  let elbowL = 0.18
  let elbowR = 0.18
  let armSpreadL = -0.10
  let armSpreadR = 0.10

  const t = p.elapsed
  const sp = p.stridePhase
  const isCrouch = Boolean(p.crouch) && p.action !== 'swim' && p.action !== 'sit'
  const landComp = Math.max(0, Math.min(1, p.landCompress ?? 0))

  if (p.action === 'walk' || p.action === 'run') {
    const sn = Math.min(1, p.groundSpeed / 8.5)
    const strideScale = isCrouch ? 0.72 : 1.0
    const swing = Math.sin(sp) * (0.34 + sn * 0.52) * strideScale
    thighL = -swing
    thighR = swing
    // Natural knee bend during forward swing phase (no stiff robot legs!)
    calfL = Math.max(0.06, Math.sin(sp + 0.55) * (0.48 + sn * 0.45) * strideScale)
    calfR = Math.max(0.06, Math.sin(sp + Math.PI + 0.55) * (0.48 + sn * 0.45) * strideScale)
    armL = swing * 0.78
    armR = -swing * 0.78
    elbowL = 0.25 + sn * 0.55
    elbowR = 0.25 + sn * 0.55
    spinePitch = 0.04 + sn * 0.16
    spineRoll = p.turnLean + Math.sin(sp) * (0.025 + sn * 0.025)
    bobY = -Math.abs(Math.sin(sp)) * (0.015 + sn * 0.018)
  } else if (p.action === 'swim') {
    spinePitch = 1.25
    armL = -1.6 + Math.sin(t * 7) * 1.1
    armR = -1.6 - Math.sin(t * 7) * 1.1
    thighL = Math.sin(t * 11) * 0.42
    thighR = -Math.sin(t * 11) * 0.42
    calfL = 0.25
    calfR = 0.25
  } else if (p.action === 'sit') {
    bobY = -0.44
    thighL = -1.42
    thighR = -1.42
    calfL = 1.44
    calfR = 1.44
    armL = -0.45
    armR = -0.45
    elbowL = 0.7
    elbowR = 0.7
  } else if (p.action === 'jump') {
    armL = -0.85
    armR = -0.85
    elbowL = 0.45
    elbowR = 0.45
    thighL = -0.42
    calfL = 0.65
    thighR = 0.25
    calfR = 0.45
  } else if (p.action === 'talk') {
    armR = -0.78 + Math.sin(t * 5.2) * 0.35
    elbowR = 0.85 + Math.cos(t * 4.4) * 0.25
    armL = -0.35 + Math.cos(t * 4.0) * 0.18
    elbowL = 0.55
  } else if (p.action === 'fight') {
    const snap = Math.sin(p.fightProgress * Math.PI)
    if (p.fightCombo === 0) {
      armL = -1.45 * snap - 0.5
      armR = -0.65
      elbowL = 0.15
      elbowR = 0.95
      spinePitch = 0.12 * snap
    } else if (p.fightCombo === 1) {
      armR = -1.55 * snap - 0.5
      armL = -0.6
      elbowR = 0.15
      elbowL = 0.95
      spineRoll = -0.16 * snap
    } else {
      thighR = -1.35 * snap
      calfR = 0.3
      armL = -0.8 * snap
      armR = 0.5 * snap
    }
  } else if (p.action === 'dance') {
    if (p.danceStyle === 'bhangra') {
      bobY = Math.abs(Math.sin(t * 9.5)) * 0.1
      armL = -2.1 + Math.sin(t * 9.5) * 0.4
      armR = -2.1 - Math.sin(t * 9.5) * 0.4
      elbowL = 0.8
      elbowR = 0.8
      thighL = Math.sin(t * 4.75) * 0.45
      thighR = -Math.sin(t * 4.75) * 0.45
      calfL = 0.3
      calfR = 0.3
      spineRoll = Math.sin(t * 4.75) * 0.12
    } else if (p.danceStyle === 'house') {
      bobY = Math.abs(Math.sin(t * 11)) * 0.06
      armL = -0.8 + Math.sin(t * 11) * 0.7
      armR = -0.8 + Math.cos(t * 11) * 0.7
      elbowL = 0.65
      elbowR = 0.65
      spineRoll = Math.sin(t * 5.5) * 0.15
    } else {
      armL = -1.7 + Math.sin(t * 3.8) * 0.55
      armR = -1.1 + Math.cos(t * 3.8) * 0.55
      elbowL = 0.55
      elbowR = 0.55
      spineRoll = Math.sin(t * 3.8) * 0.08
    }
  }

  // Crouch posture (lowers pelvis, bends knees & subtle forward combat lean)
  if (isCrouch) {
    bobY -= 0.31
    thighL -= 0.72
    thighR -= 0.58
    calfL += 1.05
    calfR += 0.96
    spinePitch += 0.20
  }

  // Subtle landing knee absorption compression
  if (landComp > 0.01 && p.action !== 'sit' && p.action !== 'swim') {
    bobY -= landComp * 0.11
    thighL -= landComp * 0.26
    thighR -= landComp * 0.26
    calfL += landComp * 0.48
    calfR += landComp * 0.48
    spinePitch += landComp * 0.12
  }

  const useWeaponIK = Boolean(p.weaponEquipped) && p.action !== 'swim'
  const aimPitch = useWeaponIK ? Math.max(-0.55, Math.min(0.65, p.aimPitch ?? 0)) : 0
  const aimYaw = useWeaponIK ? Math.max(-0.65, Math.min(0.65, p.aimYawOffset ?? 0)) : 0
  const kick = p.recoilKick ?? 0

  if (useWeaponIK) {
    // Combat stance: upper torso & head align smoothly with camera aiming direction
    spineYaw += (p.aiming ? 0.14 : 0.08) + aimYaw * 0.55
    spinePitch += (p.aiming ? 0.04 : 0.02) + aimPitch * 0.45
    headPitch = aimPitch * 0.38
  }

  // Apply clean ground height bob (feet stay planted during walk/run/crouch!)
  rig.root.position.y = bobY

  applyWorldEulerDelta(rig, rig.spine01, spinePitch * 0.45, spineYaw * 0.45, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.spine02, spinePitch * 0.55, spineYaw * 0.55, spineRoll, _qRootW)
  if (rig.head && Math.abs(headPitch) > 1e-4) {
    applyWorldEulerDelta(rig, rig.head, headPitch, -spineYaw * 0.35, 0, _qRootW)
  }

  applyWorldEulerDelta(rig, rig.thighL, thighL, 0, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.thighR, thighR, 0, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.calfL, calfL, 0, 0, _qRootW)
  applyWorldEulerDelta(rig, rig.calfR, calfR, 0, 0, _qRootW)

  if (useWeaponIK) {
    const att = p.weaponDef?.attachment
    const rLocal = p.aiming
      ? (att?.adsGripLocal ?? [-0.15, 1.38, 0.24])
      : (att?.hipGripLocal ?? [-0.20, 1.21, 0.28])
    const foregripLocal = att?.foregripLocal ?? [0, 0, 0.28]
    const recoilBack = kick * (att?.recoilKickDist ?? 0)

    // Subtle natural breathing & locomotion sway
    const breatheY = Math.sin(t * 2.1) * 0.006
    const walkSwayX = p.groundSpeed > 0.25 ? Math.sin(sp) * 0.014 : 0
    const walkSwayY = p.groundSpeed > 0.25 ? Math.abs(Math.sin(sp)) * -0.010 : 0
    const crouchDropY = isCrouch ? -0.30 : 0
    const switchDropY = p.switching ? -Math.sin(Math.min(1, p.switchProgress ?? 0) * Math.PI) * 0.22 : 0

    // Reload motion: left hand drops to mag-well & taps back up cleanly
    const rp = p.reloading ? Math.max(0, Math.min(1, p.reloadProgress ?? 0)) : 0
    const reloadWave = p.reloading ? Math.sin(rp * Math.PI) : 0

    const scale = rig.root.scale.x || 0.94

    // 1. Place weaponMount (pistol grip origin) in rig-root local space
    rig.weaponMount.visible = rig.weaponMount.children.length > 0
    rig.weaponMount.position.set(
      rLocal[0] + walkSwayX * 0.4,
      rLocal[1] + crouchDropY + breatheY + walkSwayY + switchDropY,
      rLocal[2] - recoilBack,
    )
    rig.root.updateWorldMatrix(true, false)
    _vWeaponOriginW.copy(rig.weaponMount.position).multiplyScalar(scale).applyQuaternion(_qRootW)
    rig.root.getWorldPosition(_vWorldPos)
    _vWeaponOriginW.add(_vWorldPos)

    // 2. Compute EXACT forward barrel direction toward the crosshair center / aim target
    if (p.aimTargetWorld) {
      _vAimTargetW.set(p.aimTargetWorld[0], p.aimTargetWorld[1], p.aimTargetWorld[2])
      _vBarrelFwd.subVectors(_vAimTargetW, _vWeaponOriginW)
      if (_vBarrelFwd.lengthSq() > 0.25) {
        _vBarrelFwd.normalize()
      } else if (p.aimWorldDir) {
        _vBarrelFwd.set(p.aimWorldDir[0], p.aimWorldDir[1], p.aimWorldDir[2]).normalize()
      } else {
        _vBarrelFwd.copy(_zAxis).applyQuaternion(_qRootW).normalize()
      }
    } else if (p.aimWorldDir) {
      _vBarrelFwd.set(p.aimWorldDir[0], p.aimWorldDir[1], p.aimWorldDir[2]).normalize()
    } else {
      _vBarrelFwd.set(0, -Math.sin(aimPitch), Math.cos(aimPitch)).applyQuaternion(_qRootW).normalize()
    }

    // Apply gentle downward tilt during reload or weapon switch
    if (reloadWave > 0.01) {
      _vBarrelFwd.y -= reloadWave * 0.14
      _vBarrelFwd.normalize()
    }

    // Build exact right-handed orthonormal basis (+X left, +Y strictly up, +Z barrel forward)
    _vWeaponRight.crossVectors(_vWorldUp, _vBarrelFwd)
    if (_vWeaponRight.lengthSq() < 1e-6) {
      _vWeaponRight.set(1, 0, 0).applyQuaternion(_qRootW)
    } else {
      _vWeaponRight.normalize()
    }
    _vWeaponUp.crossVectors(_vBarrelFwd, _vWeaponRight).normalize()
    _mWeaponBasis.makeBasis(_vWeaponRight, _vWeaponUp, _vBarrelFwd)
    _qWeaponWorld.setFromRotationMatrix(_mWeaponBasis)

    // Convert world barrel orientation into rig-root local quaternion
    _qRootInv.copy(_qRootW).invert()
    rig.weaponMount.quaternion.multiplyQuaternions(_qRootInv, _qWeaponWorld).normalize()
    rig.weaponMount.updateWorldMatrix(true, false)

    // 3. Drive BOTH hands' 2-bone IK directly from the weapon's own exact grip sockets!
    _vTargetR.set(0, -0.025, 0.005).applyMatrix4(rig.weaponMount.matrixWorld)
    if (p.reloading && reloadWave > 0.05) {
      _vTargetL
        .set(
          reloadWave * 0.04,
          -0.085 - reloadWave * 0.06,
          0.13,
        )
        .applyMatrix4(rig.weaponMount.matrixWorld)
    } else {
      _vTargetL
        .set(foregripLocal[0], foregripLocal[1], foregripLocal[2])
        .applyMatrix4(rig.weaponMount.matrixWorld)
    }

    // Natural elbows down & outward
    _vPoleR.set(-0.68, -0.62, -0.32).normalize().applyQuaternion(_qRootW)
    _vPoleL.set(0.55, -0.78, -0.22).normalize().applyQuaternion(_qRootW)

    const l1W = rig.upperArmLen * scale
    const l2W = rig.forearmLen * scale
    solveRigArmIKWorld(rig, rig.upperArmR, rig.lowerArmR, 'upperarm_r', 'lowerarm_r', _vTargetR, _vPoleR, l1W, l2W)
    solveRigArmIKWorld(rig, rig.upperArmL, rig.lowerArmL, 'upperarm_l', 'lowerarm_l', _vTargetL, _vPoleL, l1W, l2W)

    applyFingerCurl(rig.fingersR, 0.94)
    applyFingerCurl(rig.fingersL, p.reloading ? 0.55 : 0.90)
  } else {
    rig.weaponMount.visible = false
    // Drop arms down from T-pose rest frame naturally to sides + compose swing
    applyWorldEulerDelta(rig, rig.upperArmL, armL, 0, -1.32 + armSpreadL, _qRootW)
    applyWorldEulerDelta(rig, rig.upperArmR, armR, 0, 1.32 + armSpreadR, _qRootW)
    applyWorldEulerDelta(rig, rig.lowerArmL, -elbowL, 0, 0, _qRootW)
    applyWorldEulerDelta(rig, rig.lowerArmR, -elbowR, 0, 0, _qRootW)

    const grip = p.action === 'fight' ? 0.95 : p.action === 'run' ? 0.65 : 0.22
    applyFingerCurl(rig.fingersL, grip)
    applyFingerCurl(rig.fingersR, grip)
  }
}
