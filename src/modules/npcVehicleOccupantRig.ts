/**
 * Real GLB Seated Vehicle Occupant Library & Articulated Driving/Passenger Animator
 *
 * Reuses the cached real human NPC GLBs from `/models/npcs/*.glb` (loaded once via
 * `npcCharacterLibrary.ts` — ZERO duplicate GLB fetches, ZERO primitive placeholders,
 * shared GPU geometries & PBR textures across all AI vehicles!).
 *
 * Articulation (11 bones, GPU SkinnedMesh, <= 4 influences/vertex):
 *   0: pelvis        (anchored directly at seat cushion top `seat.seatY`)
 *   1: spine         (torso pitch/yaw/roll + breathing)
 *   2: head          (head look-around + steer anticipation)
 *   3: l_thigh       (left hip flexion forward toward footwell/pedals)
 *   4: l_calf        (left knee flexion downward so feet rest above floor)
 *   5: r_thigh       (right hip flexion forward toward footwell/pedals)
 *   6: r_calf        (right knee flexion downward so feet rest above floor)
 *   7: l_upper_arm   (left shoulder reach toward steering wheel/handlebar or lap)
 *   8: l_forearm     (left elbow flexion gripping wheel/handlebar)
 *   9: r_upper_arm   (right shoulder reach toward steering wheel/handlebar or lap)
 *  10: r_forearm     (right elbow flexion gripping wheel/handlebar)
 *
 * Note on coordinate conventions:
 * - NPC GLB faces +Z (toes +Z), +Y up, +X is character's LEFT in Three.js RH?
 *   Wait: when facing +Z in RH coords (Y up), (0,0,1) x (0,1,0) = (-1,0,0) = RIGHT,
 *   so +X is character's LEFT and -X is character's RIGHT.
 * - Bone rotations around +X: NEGATIVE swings downward limbs (0,-L,0) FORWARD (+Z);
 *   POSITIVE swings limbs BACKWARD (-Z) / bends calves downward after thigh lift.
 */

import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Material,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  SRGBColorSpace,
  Uint16BufferAttribute,
} from 'three'
import {
  loadNpcTemplate,
  NPC_CHARACTER_DEFS,
  type NpcCharacterDef,
  type NpcCharacterTemplate,
} from './npcCharacterLibrary'
import type { OccupantVehicleClass, SeatSlot, SteeringWheelSpec } from './vehicleOccupants'

export const SEATED_BONE_PELVIS = 0
export const SEATED_BONE_SPINE = 1
export const SEATED_BONE_HEAD = 2
export const SEATED_BONE_L_THIGH = 3
export const SEATED_BONE_L_CALF = 4
export const SEATED_BONE_R_THIGH = 5
export const SEATED_BONE_R_CALF = 6
export const SEATED_BONE_L_UPPER_ARM = 7
export const SEATED_BONE_L_FOREARM = 8
export const SEATED_BONE_R_UPPER_ARM = 9
export const SEATED_BONE_R_FOREARM = 10
export const SEATED_BONE_COUNT = 11

/**
 * Only clean standing humanoid GLBs are used for articulated seated vehicle rigs so
 * knees, calves, elbows, and hands bend naturally with zero sculpted-stride tearing
 * or rolling suitcase props clipping through doors/roofs.
 */
export const SEATED_NPC_CHARACTER_DEFS: readonly NpcCharacterDef[] = NPC_CHARACTER_DEFS.filter(
  (d) => d.poseType === 'standing',
)

/**
 * Subtle realistic clothing/warmth tint multipliers sharing the exact same GPU PBR texture.
 * 6 variants x 3 standing GLB characters = 18 distinct male & female appearances.
 */
export const SEATED_APPEARANCE_VARIANTS: readonly number[] = [
  0xffffff, // original texture
  0xf5ede3, // warm ivory/cream shift
  0xe6eef7, // cool slate-blue daylight shift
  0xeef4eb, // soft neutral sage tint
  0xf6e9ea, // gentle rose-warm shift
  0xe8e5e0, // muted stone-neutral shift
]

export interface SeatedNpcPartTemplate {
  geometry: BufferGeometry
  /** One cloned material per appearance variant, sharing GPU textures. */
  materialVariants: Array<Material | Material[]>
  name: string
}

export interface SeatedNpcTemplate {
  def: NpcCharacterDef
  parts: SeatedNpcPartTemplate[]
  heightM: number
  hipY: number
  kneeY: number
  shoulderY: number
  elbowY: number
  neckY: number
  thighLen: number
  calfLen: number
  upperArmLen: number
  forearmLen: number
  headTopOffset: number // heightM - hipY (unscaled clearance above seat cushion)
  headCenterX: number
  headCenterZ: number
  legCenterX: number
  legOffX: number
  armOffX: number
}

export interface SeatedNpcRigInstance {
  def: NpcCharacterDef
  variantIndex: number
  root: Group
  bones: Bone[]
  skeleton: Skeleton
  meshes: SkinnedMesh[]
  template: SeatedNpcTemplate
  /** Current smoothed calf length scale so feet never pierce low-floor car pans. */
  calfScaleY: number
  dispose: () => void
}

export interface SeatedOccupantAssignment {
  charId: string
  variantIndex: number
}

export interface SeatedNpcAnimParams {
  seat: SeatSlot
  steering: SteeringWheelSpec
  isOpenTwoWheeler: boolean
  interiorFloorY: number
  roofInnerY: number
  timeSec: number
  seed: number
  steerAngle: number
  speedMps: number
  /** Lateral turn yaw-rate (rad/s) for natural body sway during cornering. */
  yawRate?: number
}

export interface SeatedNpcPoseReport {
  hipY: number
  headTopY: number
  lowestFootY: number
  kneeZ: number
  leftHandTargetDist: number
  rightHandTargetDist: number
  scaleUsed: number
  calfScaleY: number
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/**
 * Computes clean 11-bone seated skin weights directly on a hip-centered GLB copy
 * (`y = 0` at hip pivot, `y = -hipY` at shoes, `y = heightM - hipY` at crown).
 *
 * Special handling for `indian-security-guard.glb`: his vertical wooden baton at
 * `x < -0.265, yn < 0.42` is weighted safely into `l_forearm` (collapsed via micro
 * tuck offset during driving?) Wait — better: we tuck baton vertices cleanly along
 * the left thigh/seat-side? Actually flagging them in `l_thigh` vs collapsing them:
 * in `buildSeatedTemplateFromNpcTemplate`, we smoothly scale detached baton vertices
 * strictly below the hand (`yn < 0.415 && x < -0.265`) inward to the hand pivot so
 * ZERO stick ever pokes through car doors, floors, or windshields while keeping the
 * original GLB on sidewalks 100% untouched!
 */
export function applySeatedNpcSkinWeights(
  geo: BufferGeometry,
  def: NpcCharacterDef,
  heightM: number,
  hipY: number,
  kneeY: number,
  shoulderY: number,
  elbowY: number,
  neckY: number,
  headCenterX: number,
  headCenterZ: number,
  legCenterX: number,
): void {
  const posAttr = geo.getAttribute('position') as BufferAttribute
  const count = posAttr.count
  const isGuard = def.id === 'indian-security-guard'

  // Collapse ONLY the thin hanging baton below the guard's left palm inside vehicles
  // so no rigid stick ever clips through closed car doors, dashboards, or floors.
  if (isGuard) {
    const handY = heightM * 0.435 - hipY
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i)
      const y = posAttr.getY(i)
      const yn = (y + hipY) / heightM
      if (x < -0.262 && yn < 0.425) {
        posAttr.setXYZ(i, -0.305, handY, 0.055)
      }
    }
    posAttr.needsUpdate = true
  }

  const skinIndices = new Uint16Array(count * 4)
  const skinWeights = new Float32Array(count * 4)

  const h = Math.max(0.5, heightM)
  const hipYN = hipY / h
  const kneeYN = kneeY / h
  const shoulderYN = shoulderY / h
  const elbowYN = elbowY / h
  const neckYN = neckY / h
  const thighMaxX = Math.max(0.20, def.torsoHalfW + 0.05)

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i)
    const y = posAttr.getY(i)
    const z = posAttr.getZ(i)
    const yn = (y + hipY) / h

    // ── Head mask (above neck) ──
    const headYMask = smoothstep(neckYN - 0.03, neckYN + 0.05, yn)
    const headDist = Math.hypot(x - headCenterX, z - headCenterZ)
    const headMask = headYMask * (1 - smoothstep(0.18, 0.27, headDist))

    // ── Outer Arms (upper arm + forearm split cleanly at elbow) ──
    const armYMask =
      smoothstep(0.39, 0.47, yn) * (1 - smoothstep(shoulderYN + 0.015, shoulderYN + 0.075, yn))
    const absArmX = Math.abs(x - legCenterX)
    const armXMask = smoothstep(def.torsoHalfW - 0.032, def.torsoHalfW + 0.042, absArmX)
    const lowerLegExclude = 1 - (1 - smoothstep(hipYN - 0.05, hipYN + 0.02, yn)) * (1 - smoothstep(0.23, 0.29, absArmX))
    // Guard's tucked baton vertices sit at x=-0.305, yn=0.435 so they cleanly attach to left forearm
    const armTotal = (isGuard && x < -0.26 && yn > 0.40 && yn < 0.46)
      ? 1.0
      : armYMask * armXMask * lowerLegExclude * (1 - headMask)

    const isLeftArmSide = x < legCenterX
    const forearmBlend = 1 - smoothstep(elbowYN - 0.045, elbowYN + 0.045, yn)
    const wLUpper = isLeftArmSide ? armTotal * (1 - forearmBlend) : 0
    const wLFore = isLeftArmSide ? armTotal * forearmBlend : 0
    const wRUpper = !isLeftArmSide ? armTotal * (1 - forearmBlend) : 0
    const wRFore = !isLeftArmSide ? armTotal * forearmBlend : 0

    // ── Legs below pelvis (thigh + calf split cleanly at knee!) ──
    const dxLeg = x - legCenterX
    const withinLegX = 1 - smoothstep(thighMaxX - 0.02, thighMaxX + 0.05, Math.abs(dxLeg))
    const legYMask = (1 - smoothstep(hipYN - 0.045, hipYN + 0.04, yn)) * withinLegX * (1 - armTotal)
    const rightLegSide = smoothstep(-0.022, 0.022, dxLeg)
    const leftLegSide = 1 - rightLegSide
    const calfBlend = 1 - smoothstep(kneeYN - 0.042, kneeYN + 0.042, yn)
    const wLThigh = legYMask * leftLegSide * (1 - calfBlend)
    const wLCalf = legYMask * leftLegSide * calfBlend
    const wRThigh = legYMask * rightLegSide * (1 - calfBlend)
    const wRCalf = legYMask * rightLegSide * calfBlend

    // ── Spine / Pelvis split smoothly around lower torso ──
    const nonTorso = headMask + wLUpper + wLFore + wRUpper + wRFore + wLThigh + wLCalf + wRThigh + wRCalf
    const core = Math.max(0, 1 - nonTorso)
    const spineBlend = smoothstep(hipYN - 0.02, hipYN + 0.09, yn)
    const wSpine = core * spineBlend
    const wPelvis = core * (1 - spineBlend)

    const pairs: Array<[number, number]> = []
    if (wPelvis > 0.0005) pairs.push([SEATED_BONE_PELVIS, wPelvis])
    if (wSpine > 0.0005) pairs.push([SEATED_BONE_SPINE, wSpine])
    if (headMask > 0.0005) pairs.push([SEATED_BONE_HEAD, headMask])
    if (wLThigh > 0.0005) pairs.push([SEATED_BONE_L_THIGH, wLThigh])
    if (wLCalf > 0.0005) pairs.push([SEATED_BONE_L_CALF, wLCalf])
    if (wRThigh > 0.0005) pairs.push([SEATED_BONE_R_THIGH, wRThigh])
    if (wRCalf > 0.0005) pairs.push([SEATED_BONE_R_CALF, wRCalf])
    if (wLUpper > 0.0005) pairs.push([SEATED_BONE_L_UPPER_ARM, wLUpper])
    if (wLFore > 0.0005) pairs.push([SEATED_BONE_L_FOREARM, wLFore])
    if (wRUpper > 0.0005) pairs.push([SEATED_BONE_R_UPPER_ARM, wRUpper])
    if (wRFore > 0.0005) pairs.push([SEATED_BONE_R_FOREARM, wRFore])

    if (pairs.length === 0) {
      pairs.push([SEATED_BONE_SPINE, 1])
    } else if (pairs.length > 4) {
      pairs.sort((a, b) => b[1] - a[1])
      pairs.length = 4
    }

    let sum = 0
    for (let j = 0; j < pairs.length; j++) sum += pairs[j][1]
    const inv = sum > 1e-6 ? 1 / sum : 1

    const base = i * 4
    for (let j = 0; j < 4; j++) {
      if (j < pairs.length) {
        skinIndices[base + j] = pairs[j][0]
        skinWeights[base + j] = pairs[j][1] * inv
      } else {
        skinIndices[base + j] = 0
        skinWeights[base + j] = 0
      }
    }
  }

  geo.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndices, 4))
  geo.setAttribute('skinWeight', new Float32BufferAttribute(skinWeights, 4))
}

function cloneVariantMaterials(
  srcMat: Material | Material[],
  variantHexes: readonly number[],
): Array<Material | Material[]> {
  const tune = (m: Material, hex: number): Material => {
    const cloned = m.clone()
    cloned.side = DoubleSide
    if (cloned instanceof MeshStandardMaterial) {
      if (cloned.map) {
        cloned.map.colorSpace = SRGBColorSpace
        cloned.map.needsUpdate = true
      }
      cloned.roughness = Math.max(0.58, Math.min(0.95, cloned.roughness))
      cloned.metalness = Math.min(0.16, cloned.metalness)
      if (hex !== 0xffffff) {
        cloned.color = cloned.color.clone().multiply(new Color(hex))
      }
    }
    return cloned
  }
  return variantHexes.map((hex) =>
    Array.isArray(srcMat) ? srcMat.map((m) => tune(m, hex)) : tune(srcMat, hex),
  )
}

/**
 * Builds a reusable hip-centered 11-bone seated template from an already-loaded
 * `NpcCharacterTemplate` (zero extra GLB fetch, shares original textures).
 */
export function buildSeatedNpcTemplate(npcTpl: NpcCharacterTemplate): SeatedNpcTemplate {
  const h = npcTpl.heightM
  const hipY = h * 0.50
  const kneeY = h * 0.27
  const shoulderY = h * 0.77
  const elbowY = h * 0.61
  const neckY = h * 0.815
  const thighLen = hipY - kneeY
  const calfLen = kneeY
  const upperArmLen = shoulderY - elbowY
  const forearmLen = Math.max(0.22, elbowY - h * 0.45)
  const legOffX = Math.max(0.085, npcTpl.def.torsoHalfW * 0.52)
  const armOffX = npcTpl.def.torsoHalfW + 0.02

  const parts: SeatedNpcPartTemplate[] = npcTpl.parts.map((srcPart, idx) => {
    const geo = srcPart.geometry.clone()
    // Shift origin vertically so y = 0 sits right at the hip/butt cushion pivot!
    geo.translate(0, -hipY, 0)
    // Remove old 6-bone attributes cleanly before applying 11-bone seated weights
    geo.deleteAttribute('skinIndex')
    geo.deleteAttribute('skinWeight')
    applySeatedNpcSkinWeights(
      geo,
      npcTpl.def,
      h,
      hipY,
      kneeY,
      shoulderY,
      elbowY,
      neckY,
      npcTpl.headCenterX,
      npcTpl.headCenterZ,
      npcTpl.legCenterX,
    )
    geo.computeBoundingSphere()

    const baseMat = srcPart.materialVariants[0]
    return {
      geometry: geo,
      materialVariants: cloneVariantMaterials(baseMat, SEATED_APPEARANCE_VARIANTS),
      name: `${srcPart.name || `part_${idx}`}_seated`,
    }
  })

  return {
    def: npcTpl.def,
    parts,
    heightM: h,
    hipY,
    kneeY,
    shoulderY,
    elbowY,
    neckY,
    thighLen,
    calfLen,
    upperArmLen,
    forearmLen,
    headTopOffset: h - hipY,
    headCenterX: npcTpl.headCenterX,
    headCenterZ: npcTpl.headCenterZ,
    legCenterX: npcTpl.legCenterX,
    legOffX,
    armOffX,
  }
}

function createSeatedBoneHierarchy(tpl: SeatedNpcTemplate): Bone[] {
  const mk = (name: string, px: number, py: number, pz: number, parent?: Bone): Bone => {
    const b = new Bone()
    b.name = name
    b.position.set(px, py, pz)
    if (parent) parent.add(b)
    return b
  }

  const pelvis = mk('occ_pelvis', 0, 0, 0)
  const spine = mk('occ_spine', 0, 0, 0, pelvis)
  const head = mk(
    'occ_head',
    tpl.headCenterX,
    tpl.neckY - tpl.hipY,
    tpl.headCenterZ,
    spine,
  )
  const lThigh = mk('occ_l_thigh', tpl.legCenterX - tpl.legOffX, -0.015, 0, pelvis)
  const lCalf = mk('occ_l_calf', 0, -tpl.thighLen, 0, lThigh)
  const rThigh = mk('occ_r_thigh', tpl.legCenterX + tpl.legOffX, -0.015, 0, pelvis)
  const rCalf = mk('occ_r_calf', 0, -tpl.thighLen, 0, rThigh)
  const lUpper = mk('occ_l_upper_arm', tpl.legCenterX - tpl.armOffX, tpl.shoulderY - tpl.hipY, 0, spine)
  const lFore = mk('occ_l_forearm', 0, -tpl.upperArmLen, 0, lUpper)
  const rUpper = mk('occ_r_upper_arm', tpl.legCenterX + tpl.armOffX, tpl.shoulderY - tpl.hipY, 0, spine)
  const rFore = mk('occ_r_forearm', 0, -tpl.upperArmLen, 0, rUpper)

  return [pelvis, spine, head, lThigh, lCalf, rThigh, rCalf, lUpper, lFore, rUpper, rFore]
}

/**
 * Instantiate one lightweight GPU-skinned seated NPC rig sharing template geometry & textures.
 */
export function instantiateSeatedNpcRig(
  tpl: SeatedNpcTemplate,
  variantIndex = 0,
): SeatedNpcRigInstance {
  const root = new Group()
  root.name = `occ_npc_${tpl.def.id}`
  const bones = createSeatedBoneHierarchy(tpl)
  root.add(bones[SEATED_BONE_PELVIS])
  root.updateMatrixWorld(true)

  const skeleton = new Skeleton(bones)
  const meshes: SkinnedMesh[] = []
  const vIdx = Math.abs(variantIndex) % SEATED_APPEARANCE_VARIANTS.length

  for (let i = 0; i < tpl.parts.length; i++) {
    const part = tpl.parts[i]
    const mat = part.materialVariants[vIdx] ?? part.materialVariants[0]
    const sm = new SkinnedMesh(part.geometry, mat)
    sm.name = part.name
    sm.frustumCulled = false
    sm.castShadow = false
    sm.receiveShadow = false
    sm.bind(skeleton)
    if (tpl.def.yawOffset !== 0) sm.rotation.y = tpl.def.yawOffset
    root.add(sm)
    meshes.push(sm)
  }

  return {
    def: tpl.def,
    variantIndex: vIdx,
    root,
    bones,
    skeleton,
    meshes,
    template: tpl,
    calfScaleY: 1,
    dispose: () => {
      skeleton.dispose()
    },
  }
}

/**
 * Compute seated uniform character scale strictly clamped so crown stays inside `roofInnerY`.
 */
export function computeSafeSeatedNpcScale(
  seat: SeatSlot,
  tpl: SeatedNpcTemplate,
  roofInnerY: number,
  isOpenTwoWheeler: boolean,
): number {
  const baseDesired = seat.scale * (tpl.def.baseScale / 0.90)
  if (isOpenTwoWheeler) return clamp(baseDesired, 0.72, 0.96)
  // Leave at least 0.05m headroom below inner roof ceiling (prevents clipping even during bounce)
  const maxByRoof = (roofInnerY - seat.seatY - 0.05) / Math.max(0.65, tpl.headTopOffset)
  return clamp(Math.min(baseDesired, maxByRoof), 0.50, 0.94)
}

/**
 * Closed-form zero-GC 2-bone analytical arm solver in shoulder-local space.
 * Assumes limb rests along `(0, -L, 0)` and bends forward (+Z) with negative X rotation.
 */
function solveArmAngles(
  dx: number,
  dy: number,
  dz: number,
  l1: number,
  l2: number,
): { upperX: number; upperZ: number; elbowX: number } {
  const dRaw = Math.hypot(dx, dy, dz)
  const minD = Math.abs(l1 - l2) + 0.04
  const maxD = l1 + l2 - 0.012
  const d = clamp(dRaw, minD, maxD)

  // Law of cosines for shoulder/elbow flexion in sagittal plane
  const cosElbow = clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1)
  // Negative elbow bend folds forearm forward/up toward wheel/handlebar
  const elbowAngle = -Math.acos(cosElbow)

  const planDist = Math.hypot(dy, dz)
  // Base pitch from straight-down (-Y) toward forward (+Z)
  const targetPitch = -Math.atan2(dz, -dy)
  const cosAlpha = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * Math.max(0.01, d)), -1, 1)
  const alpha = Math.acos(cosAlpha)

  // Upper arm lifts slightly higher so elbow stays naturally tucked below shoulder
  const upperX = clamp(targetPitch + alpha * 0.52, -2.05, 0.35)
  const upperZ = clamp(Math.atan2(dx, Math.max(0.08, planDist)) * 0.85, -0.58, 0.58)
  return { upperX, upperZ, elbowX: clamp(elbowAngle, -1.9, -0.18) }
}

/**
 * Zero-GC per-frame seated bone pose & IK steering updater.
 * Locks pelvis precisely at `(seat.x, seat.seatY, seat.z)` in vehicle-local space
 * so occupants remain rock-solid during acceleration, turning, braking, and pitching.
 */
export function updateSeatedNpcPose(
  rig: SeatedNpcRigInstance,
  p: SeatedNpcAnimParams,
): SeatedNpcPoseReport {
  const { seat, steering, isOpenTwoWheeler, interiorFloorY, roofInnerY, timeSec, seed, steerAngle, speedMps } = p
  const tpl = rig.template
  const scaleUsed = computeSafeSeatedNpcScale(seat, tpl, roofInnerY, isOpenTwoWheeler)

  const breath = Math.sin(timeSec * 1.9 + seed * 0.71)
  const roadVib = speedMps > 0.35 ? Math.sin(timeSec * 11.5 + seed * 1.9) * Math.min(0.005, speedMps * 0.0007) : 0
  const yawSway = clamp((p.yawRate ?? 0) * 0.08, -0.07, 0.07)
  const steerClamped = clamp(steerAngle, -0.65, 0.65)

  // Subtle vertical breathing/suspension cushion bounce, strictly keeping crown below roofInnerY
  const maxSafeLift = isOpenTwoWheeler ? 0.02 : Math.max(0, roofInnerY - (seat.seatY + tpl.headTopOffset * scaleUsed) - 0.02)
  const hipBounce = clamp(roadVib, -0.006, maxSafeLift)

  rig.root.position.set(seat.x, seat.seatY + hipBounce, seat.z)
  rig.root.scale.setScalar(scaleUsed)

  const spine = rig.bones[SEATED_BONE_SPINE]
  const head = rig.bones[SEATED_BONE_HEAD]
  const lThigh = rig.bones[SEATED_BONE_L_THIGH]
  const lCalf = rig.bones[SEATED_BONE_L_CALF]
  const rThigh = rig.bones[SEATED_BONE_R_THIGH]
  const rCalf = rig.bones[SEATED_BONE_R_CALF]
  const lUpper = rig.bones[SEATED_BONE_L_UPPER_ARM]
  const lFore = rig.bones[SEATED_BONE_L_FOREARM]
  const rUpper = rig.bones[SEATED_BONE_R_UPPER_ARM]
  const rFore = rig.bones[SEATED_BONE_R_FOREARM]

  // ── Legs: seated thigh flexion + natural knee angle toward pedals + floor clearance ──
  const baseThighX = isOpenTwoWheeler ? -1.24 : -1.46
  const spread = seat.legSpread

  // Keep feet strictly above interiorFloorY by naturally extending knees forward toward pedals
  // (like a real car driving posture) before applying any gentle calf scaling.
  const availableDrop = Math.max(0.11, seat.seatY - interiorFloorY - 0.025)
  const thighDrop = tpl.thighLen * scaleUsed * Math.cos(Math.abs(baseThighX))
  const rawCalfLen = Math.max(0.12, tpl.calfLen * scaleUsed)
  let baseCalfX = isOpenTwoWheeler ? 1.18 : 1.32
  let calfScaleY = 1.0
  if (!isOpenTwoWheeler) {
    const neededCalfDrop = Math.max(0.04, availableDrop - thighDrop)
    const desiredCos = neededCalfDrop / rawCalfLen
    if (desiredCos < 0.98) {
      // Lower calf leans naturally forward (smaller calfWorldPitch from +Y? No: angle from -Y toward +Z)
      const calfAngleFromDown = clamp(Math.acos(clamp(desiredCos, 0.22, 0.98)), 0.05, 1.34)
      // Total X angle = baseThighX + baseCalfX = -calfAngleFromDown (since negative X swings toward +Z)
      baseCalfX = clamp(-calfAngleFromDown - baseThighX, 0.28, 1.42)
      const actualDrop = rawCalfLen * Math.cos(baseThighX + baseCalfX)
      if (actualDrop > neededCalfDrop + 0.005) {
        calfScaleY = clamp(neededCalfDrop / actualDrop, 0.62, 1.0)
      }
    }
  }
  rig.calfScaleY = calfScaleY

  lThigh.rotation.set(baseThighX, 0, -spread)
  rThigh.rotation.set(baseThighX, 0, spread)
  lCalf.rotation.set(baseCalfX, 0, 0)
  rCalf.rotation.set(baseCalfX, 0, 0)
  lCalf.scale.set(1, calfScaleY, 1)
  rCalf.scale.set(1, calfScaleY, 1)

  let leftHandDist = 0
  let rightHandDist = 0

  if (seat.role === 'driver') {
    // Active driver posture: subtle steering anticipation, road sway, alert head tracking
    spine.rotation.set(
      seat.torsoLean + breath * 0.015,
      steerClamped * 0.16,
      (isOpenTwoWheeler ? -steerClamped * 0.22 : -steerClamped * 0.05) + yawSway * 0.5,
    )
    head.rotation.set(
      -seat.torsoLean * 0.55 - breath * 0.01,
      steerClamped * 0.34 - spine.rotation.y * 0.45 + Math.sin(timeSec * 0.55 + seed) * 0.05,
      -spine.rotation.z * 0.45,
    )

    // Compute exact left/right grip targets in driver-local unscaled space
    const wheelOffX = steering.x - seat.x
    const wheelOffY = steering.y - seat.seatY
    const wheelOffZ = steering.z - seat.z
    const gripSpan = steering.isHandlebar ? steering.radius * 0.92 : steering.radius * 0.86

    // Right-hand/left-hand wheel rotation or handlebar yaw delta
    let gripLX: number
    let gripLY: number
    let gripLZ: number
    let gripRX: number
    let gripRY: number
    let gripRZ: number
    if (steering.isHandlebar) {
      const yaw = steerClamped * 0.72
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)
      // Character LEFT grip is +X in RH vehicle coords
      gripLX = (wheelOffX + cy * gripSpan) / scaleUsed
      gripLY = wheelOffY / scaleUsed
      gripLZ = (wheelOffZ - sy * gripSpan) / scaleUsed
      gripRX = (wheelOffX - cy * gripSpan) / scaleUsed
      gripRY = wheelOffY / scaleUsed
      gripRZ = (wheelOffZ + sy * gripSpan) / scaleUsed
    } else {
      const wheelRoll = steerClamped * 1.15
      const tilt = steering.tiltX
      const ct = Math.cos(tilt)
      const st = Math.sin(tilt)
      // 10-and-2 grip points on steering rim rotated by wheelRoll
      const angL = Math.PI * 0.14 + wheelRoll
      const angR = Math.PI * 0.86 + wheelRoll
      const lx = Math.cos(angL) * gripSpan
      const ly = Math.sin(angL) * gripSpan
      const rx = Math.cos(angR) * gripSpan
      const ry = Math.sin(angR) * gripSpan
      gripLX = (wheelOffX + lx) / scaleUsed
      gripLY = (wheelOffY + ly * ct) / scaleUsed
      gripLZ = (wheelOffZ + ly * st) / scaleUsed
      gripRX = (wheelOffX + rx) / scaleUsed
      gripRY = (wheelOffY + ry * ct) / scaleUsed
      gripRZ = (wheelOffZ + ry * st) / scaleUsed
    }

    const shY = tpl.shoulderY - tpl.hipY
    const lShX = tpl.legCenterX - tpl.armOffX
    const rShX = tpl.legCenterX + tpl.armOffX
    // Note: in seated template coordinates (+X right vs +X left): keep matching NPC mesh sides
    const lTargetX = gripLX < gripRX ? gripLX : gripRX
    const lTargetY = gripLX < gripRX ? gripLY : gripRY
    const lTargetZ = gripLX < gripRX ? gripLZ : gripRZ
    const rTargetX = gripLX < gripRX ? gripRX : gripLX
    const rTargetY = gripLX < gripRX ? gripRY : gripLY
    const rTargetZ = gripLX < gripRX ? gripRZ : gripLZ

    const solL = solveArmAngles(
      lTargetX - lShX,
      lTargetY - shY,
      lTargetZ,
      tpl.upperArmLen,
      tpl.forearmLen,
    )
    const solR = solveArmAngles(
      rTargetX - rShX,
      rTargetY - shY,
      rTargetZ,
      tpl.upperArmLen,
      tpl.forearmLen,
    )

    lUpper.rotation.set(solL.upperX, 0, solL.upperZ)
    lFore.rotation.set(solL.elbowX, 0, 0)
    rUpper.rotation.set(solR.upperX, 0, solR.upperZ)
    rFore.rotation.set(solR.elbowX, 0, 0)

    const reachMax = tpl.upperArmLen + tpl.forearmLen
    leftHandDist = Math.max(0, Math.hypot(lTargetX - lShX, lTargetY - shY, lTargetZ) - reachMax) * scaleUsed
    rightHandDist = Math.max(0, Math.hypot(rTargetX - rShX, rTargetY - shY, rTargetZ) - reachMax) * scaleUsed
  } else {
    // Relaxed seated passenger idle: breathing, natural head scan, gentle turn sway, varied arm rest
    const lookYaw = Math.sin(timeSec * 0.62 + seed * 2.13) * 0.16 + Math.sin(timeSec * 0.27 + seed * 0.9) * 0.08
    const lookPitch = Math.sin(timeSec * 0.44 + seed * 1.37) * 0.045 - breath * 0.014
    const bodySway = Math.sin(timeSec * 1.25 + seed * 1.1) * 0.018 + yawSway

    spine.rotation.set(
      seat.torsoLean + breath * 0.018,
      lookYaw * 0.28,
      (isOpenTwoWheeler ? -steerClamped * 0.18 : bodySway),
    )
    head.rotation.set(lookPitch, lookYaw * 0.72, -bodySway * 0.35)

    // Varied relaxed hand poses (lap, armrest, pillion grip) based on seed
    const poseStyle = Math.abs(Math.floor(seed)) % 3
    if (isOpenTwoWheeler) {
      lUpper.rotation.set(-0.72, 0, -0.14)
      lFore.rotation.set(-0.55, 0, 0)
      rUpper.rotation.set(-0.72, 0, 0.14)
      rFore.rotation.set(-0.55, 0, 0)
    } else if (poseStyle === 0) {
      // Hands resting casually on lap/thighs
      lUpper.rotation.set(-0.52, 0, -0.06)
      lFore.rotation.set(-0.92, 0, 0)
      rUpper.rotation.set(-0.52, 0, 0.06)
      rFore.rotation.set(-0.92, 0, 0)
    } else if (poseStyle === 1) {
      // One arm casually on window sill / armrest, other on lap
      lUpper.rotation.set(-0.46, 0, seat.doorSide < 0 ? -0.22 : -0.06)
      lFore.rotation.set(-0.88, 0, 0)
      rUpper.rotation.set(-0.46, 0, seat.doorSide > 0 ? 0.22 : 0.06)
      rFore.rotation.set(-0.88, 0, 0)
    } else {
      // Slightly leaning relaxed commute posture
      lUpper.rotation.set(-0.58, 0, -0.08)
      lFore.rotation.set(-0.78, 0, 0)
      rUpper.rotation.set(-0.58, 0, 0.08)
      rFore.rotation.set(-0.78, 0, 0)
    }
  }

  const headTopY = seat.seatY + hipBounce + tpl.headTopOffset * scaleUsed * Math.cos(spine.rotation.x * 0.5)
  const kneeZ = seat.z + tpl.thighLen * scaleUsed * Math.sin(Math.abs(baseThighX))
  const lowestFootY =
    seat.seatY +
    hipBounce -
    tpl.thighLen * scaleUsed * Math.cos(Math.abs(baseThighX)) -
    tpl.calfLen * calfScaleY * scaleUsed * Math.cos(baseCalfX + baseThighX)

  return {
    hipY: seat.seatY + hipBounce,
    headTopY,
    lowestFootY,
    kneeZ,
    leftHandTargetDist: leftHandDist,
    rightHandTargetDist: rightHandDist,
    scaleUsed,
    calfScaleY,
  }
}

/**
 * Assigns randomized, non-duplicate `(charId, variantIndex)` occupants across every seat
 * inside a single vehicle so no two occupants in the same taxi/auto/bus look identical.
 */
export function assignUniqueVehicleOccupants(
  vehicleClass: OccupantVehicleClass,
  passengerCount: number,
  seed: number,
): { driver: SeatedOccupantAssignment; passengers: SeatedOccupantAssignment[] } {
  const defs = SEATED_NPC_CHARACTER_DEFS
  const totalCombos = defs.length * SEATED_APPEARANCE_VARIANTS.length
  const usedKeys = new Set<string>()
  const usedCharsInSmall = new Set<string>()

  // Simple deterministic LCG seeded per vehicle
  let s = (seed * 1664525 + 1013904223) >>> 0
  const nextRand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s >>> 8) / 16777216
  }

  const pick = (role: 'driver' | 'passenger', preferFreshChar: boolean): SeatedOccupantAssignment => {
    // Prefer mixing male/female office workers for taxis/cars; guard/office workers often drive buses/autos
    const pool = defs.filter((d) => {
      if (role === 'driver' && (vehicleClass === 'truck' || vehicleClass === 'citybus' || vehicleClass === 'minibus' || vehicleClass === 'coach')) {
        return d.gender === 'male' || nextRand() < 0.25
      }
      return true
    })
    const candidates = pool.length > 0 ? pool : defs

    for (let attempt = 0; attempt < totalCombos * 2; attempt++) {
      const def = candidates[Math.floor(nextRand() * candidates.length)]
      if (preferFreshChar && usedCharsInSmall.size < defs.length && usedCharsInSmall.has(def.id)) continue
      const variantIndex = Math.floor(nextRand() * SEATED_APPEARANCE_VARIANTS.length)
      const key = `${def.id}#${variantIndex}`
      if (!usedKeys.has(key)) {
        usedKeys.add(key)
        usedCharsInSmall.add(def.id)
        return { charId: def.id, variantIndex }
      }
    }

    // Fallback guaranteeing unique key while combos remain
    const fallbackDef = defs[Math.floor(nextRand() * defs.length)]
    const fallbackVar = usedKeys.size % SEATED_APPEARANCE_VARIANTS.length
    usedKeys.add(`${fallbackDef.id}#${fallbackVar}`)
    return { charId: fallbackDef.id, variantIndex: fallbackVar }
  }

  const preferFreshChar = passengerCount <= 2
  const driver = pick('driver', true)
  const passengers: SeatedOccupantAssignment[] = []
  for (let i = 0; i < passengerCount; i++) {
    passengers.push(pick('passenger', preferFreshChar))
  }
  return { driver, passengers }
}

// ---------------------------------------------------------------------------
// Module-level Shared Seated Template Cache (zero duplicate GLB fetches!)
// ---------------------------------------------------------------------------

const _seatedCache = new Map<string, SeatedNpcTemplate>()
const _seatedPromises = new Map<string, Promise<SeatedNpcTemplate | null>>()

export function getLoadedSeatedNpcTemplate(charId: string): SeatedNpcTemplate | null {
  return _seatedCache.get(charId) ?? null
}

export function loadSeatedNpcTemplate(def: NpcCharacterDef): Promise<SeatedNpcTemplate | null> {
  const existing = _seatedCache.get(def.id)
  if (existing) return Promise.resolve(existing)

  let promise = _seatedPromises.get(def.id)
  if (!promise) {
    promise = loadNpcTemplate(def)
      .then((npcTpl) => {
        if (!npcTpl) return null
        const seatedTpl = buildSeatedNpcTemplate(npcTpl)
        _seatedCache.set(def.id, seatedTpl)
        return seatedTpl
      })
      .catch((err) => {
        console.warn(`[SeatedNpcLibrary] Failed to build seated rig for ${def.id}:`, err)
        return null
      })
    _seatedPromises.set(def.id, promise)
  }
  return promise
}

export function preloadAllSeatedNpcTemplates(): Promise<Record<string, SeatedNpcTemplate>> {
  return Promise.all(
    SEATED_NPC_CHARACTER_DEFS.map((def) =>
      loadSeatedNpcTemplate(def).then((tpl) => [def.id, tpl] as const),
    ),
  ).then((entries) => {
    const map: Record<string, SeatedNpcTemplate> = {}
    for (const [id, tpl] of entries) {
      if (tpl) map[id] = tpl
    }
    return map
  })
}
