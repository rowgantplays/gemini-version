/**
 * Real GLB Pedestrian Character Library & GPU SkinnedMesh Animator
 *
 * Loads the 6 real GLB character models from `/models/npcs/*.glb`:
 * - female-office-worker.glb   (standing, full leg/arm/torso/head rig)
 * - indian-security-guard.glb  (standing, full leg/arm/torso/head rig)
 * - office-worker-character.glb (standing, full leg/subtle-arm/torso/head rig)
 * - traveler-with-suitcase.glb (sculpted suitcase pose, torso/head/sway rig)
 * - walking-pedestrian-man.glb (sculpted mid-stride, torso/head/sway rig)
 * - walking-pedestrian-woman.glb (sculpted mid-stride, torso/head/sway rig)
 *
 * Preserves 100% of original GLB geometry, UVs, and PBR textures (zero box or
 * primitive replacement parts), shares GPU geometry/textures globally across
 * clones, and uses lightweight C1 smoothstep skinning weights for Android FPS.
 */

import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Skeleton,
  SkinnedMesh,
  SRGBColorSpace,
  Uint16BufferAttribute,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export type NpcPoseType = 'standing' | 'stride' | 'suitcase'
export type NpcAnimState = 'walking' | 'running' | 'standing' | 'talking' | 'crossing' | 'bus_stop'

export interface NpcCharacterDef {
  id: string
  label: string
  url: string
  gender: 'male' | 'female'
  poseType: NpcPoseType
  /** Rotation around +Y so model forward faces local +Z. All 6 verified +Z. */
  yawOffset: number
  /** Base scale from ~1.90 m raw GLB to natural Indian adult height (1.60–1.76 m). */
  baseScale: number
  /** Measured midline X dividing left/right legs in raw GLB space. */
  legCenterX: number
  /** How much arms swing relative to legs (lower for clipboard/held prop poses). */
  armSwingFactor: number
  /** Skirt/tight-leg damping factor for knee bend (0.45 for dress/skirt, 1.0 trousers). */
  legSwingFactor: number
  /** Upper body X half-width separating torso from outer arms (raw GLB meters). */
  torsoHalfW: number
  /** Subtle neutral brightness/warmth tints sharing the same GPU textures. */
  tintHexes: readonly [number, number, number]
  walkSpeed: number
  preferMoving: boolean
}

export const NPC_CHARACTER_DEFS: readonly NpcCharacterDef[] = [
  {
    id: 'female-office-worker',
    label: 'Female Office Worker',
    url: '/models/npcs/female-office-worker.glb',
    gender: 'female',
    poseType: 'standing',
    yawOffset: 0,
    baseScale: 0.865, // ~1.65 m
    legCenterX: -0.005,
    armSwingFactor: 0.72,
    legSwingFactor: 0.72,
    torsoHalfW: 0.165,
    tintHexes: [0xffffff, 0xf6f0ea, 0xeef3f8],
    walkSpeed: 1.28,
    preferMoving: false,
  },
  {
    id: 'indian-security-guard',
    label: 'Indian Security Guard',
    url: '/models/npcs/indian-security-guard.glb',
    gender: 'male',
    poseType: 'standing',
    yawOffset: 0,
    baseScale: 0.92, // ~1.75 m
    legCenterX: 0.002,
    armSwingFactor: 0.92,
    legSwingFactor: 0.95,
    torsoHalfW: 0.21,
    tintHexes: [0xffffff, 0xf7f5f0, 0xf0f2f4],
    walkSpeed: 1.24,
    preferMoving: false,
  },
  {
    id: 'office-worker-character',
    label: 'Office Worker',
    url: '/models/npcs/office-worker-character.glb',
    gender: 'male',
    poseType: 'standing',
    yawOffset: 0,
    baseScale: 0.905, // ~1.73 m
    legCenterX: -0.001,
    armSwingFactor: 0.42, // gentle swing preserves held folder/arm posture
    legSwingFactor: 0.92,
    torsoHalfW: 0.19,
    tintHexes: [0xffffff, 0xf4f1ed, 0xedf2f6],
    walkSpeed: 1.32,
    preferMoving: false,
  },
  {
    id: 'walking-pedestrian-man',
    label: 'Walking Man',
    url: '/models/npcs/walking-pedestrian-man.glb',
    gender: 'male',
    poseType: 'stride',
    yawOffset: 0,
    baseScale: 0.91, // ~1.73 m
    legCenterX: 0.0,
    armSwingFactor: 0,
    legSwingFactor: 0,
    torsoHalfW: 0.19,
    tintHexes: [0xffffff, 0xf7efe8, 0xecf1f7],
    walkSpeed: 1.38,
    preferMoving: true,
  },
  {
    id: 'walking-pedestrian-woman',
    label: 'Walking Woman',
    url: '/models/npcs/walking-pedestrian-woman.glb',
    gender: 'female',
    poseType: 'stride',
    yawOffset: 0,
    baseScale: 0.855, // ~1.62 m
    legCenterX: 0.0,
    armSwingFactor: 0,
    legSwingFactor: 0,
    torsoHalfW: 0.175,
    tintHexes: [0xffffff, 0xf8f0ee, 0xedf4f2],
    walkSpeed: 1.30,
    preferMoving: true,
  },
  {
    id: 'traveler-with-suitcase',
    label: 'Traveler with Suitcase',
    url: '/models/npcs/traveler-with-suitcase.glb',
    gender: 'male',
    poseType: 'suitcase',
    yawOffset: 0,
    baseScale: 0.90, // ~1.72 m
    legCenterX: 0.0,
    armSwingFactor: 0,
    legSwingFactor: 0,
    torsoHalfW: 0.2,
    tintHexes: [0xffffff, 0xf5f2ec, 0xeff2f6],
    walkSpeed: 1.15,
    preferMoving: true,
  },
  {
    id: 'indian-police-officer',
    label: 'Indian Police Officer',
    url: '/models/npcs/indian-police-officer.glb',
    gender: 'male',
    poseType: 'standing',
    yawOffset: 0,
    baseScale: 0.92, // ~1.75 m
    legCenterX: 0.002,
    armSwingFactor: 0.88,
    legSwingFactor: 0.95,
    torsoHalfW: 0.191,
    tintHexes: [0xffffff, 0xf7f5ef, 0xf0f2f4],
    walkSpeed: 1.26,
    preferMoving: false,
  },
  {
    id: 'indian-female-police-officer',
    label: 'Indian Female Police Officer',
    url: '/models/npcs/indian-female-police-officer.glb',
    gender: 'female',
    poseType: 'standing',
    yawOffset: 0,
    baseScale: 0.875, // ~1.66 m
    legCenterX: 0.001,
    armSwingFactor: 0.82,
    legSwingFactor: 0.82,
    torsoHalfW: 0.188,
    tintHexes: [0xffffff, 0xf6f2ec, 0xf0f2f5],
    walkSpeed: 1.22,
    preferMoving: false,
  },
]

// Bone indices for full standing rig (6 bones)
export const NPC_BONE_TORSO = 0
export const NPC_BONE_HEAD = 1
export const NPC_BONE_L_LEG = 2
export const NPC_BONE_R_LEG = 3
export const NPC_BONE_L_ARM = 4
export const NPC_BONE_R_ARM = 5

export interface NpcPartTemplate {
  geometry: BufferGeometry
  /** 3 subtle tint-variant material pools sharing identical GPU textures. */
  materialVariants: Array<Material | Material[]>
  name: string
}

export interface NpcCharacterTemplate {
  def: NpcCharacterDef
  parts: NpcPartTemplate[]
  heightM: number
  hipY: number
  shoulderY: number
  neckY: number
  headCenterX: number
  headCenterZ: number
  legCenterX: number
  legLengthM: number
}

export interface NpcRigInstance {
  def: NpcCharacterDef
  root: Group
  bones: Bone[]
  skeleton: Skeleton
  meshes: SkinnedMesh[]
  hipY: number
  legLengthM: number
  dispose: () => void
}

export interface NpcAnimParams {
  state: NpcAnimState
  speed: number
  phase: number
  turnRate: number
  elapsed: number
  seed: number
  /** Smoothed 0..1 locomotion amplitude (prevents pops on state change). */
  moveBlend: number
  /** Smoothed 0..1 run amplitude. */
  runBlend: number
  /** Smoothed 0..1 talking gesture amplitude. */
  talkBlend: number
  /** Optional 0..1 baton/melee overhead-to-forward strike progress (0 = none). */
  meleeSwing?: number
  /** Optional true when officer aims a firearm forward (4★–5★ only). */
  aimGun?: boolean
  /** Optional 0..1 firearm recoil kick timer. */
  shootKick?: number
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/**
 * Computes C1 smoothstep skin weights on a normalized GLB mesh (shoes flush at y = 0).
 * - Standing characters get 6 articulated bones (torso, head, L/R leg, L/R arm).
 * - Sculpted stride/suitcase characters get 2-3 safe bones (torso + head only) so
 *   sculpted mid-stride legs and the rolling suitcase NEVER tear or distort.
 */
export function applyNpcSkinWeights(
  geo: BufferGeometry,
  def: NpcCharacterDef,
  heightM: number,
  headCenterX: number,
  headCenterZ: number,
  legCenterX = 0,
): void {
  const posAttr = geo.getAttribute('position') as BufferAttribute
  const count = posAttr.count
  const skinIndices = new Uint16Array(count * 4)
  const skinWeights = new Float32Array(count * 4)

  const h = Math.max(0.5, heightM)
  const isFullRig = def.poseType === 'standing'
  const hipYN = 0.50
  const shoulderYN = 0.77
  const neckYN = 0.815
  const isSuitcase = def.poseType === 'suitcase'

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i)
    const y = posAttr.getY(i)
    const z = posAttr.getZ(i)
    const yn = y / h

    let wTorso = 0
    let wHead = 0
    let wLLeg = 0
    let wRLeg = 0
    let wLArm = 0
    let wRArm = 0

    // Head mask (keeps neck/shoulders smooth and excludes suitcase handle behind -Z)
    const headYMask = smoothstep(neckYN - 0.035, neckYN + 0.055, yn)
    const headDist = Math.hypot(x - headCenterX, z - headCenterZ)
    const headRadialMask = 1 - smoothstep(0.18, 0.28, headDist)
    wHead = headYMask * headRadialMask * (isSuitcase ? (1 - smoothstep(-0.18, -0.32, z)) : 1)

    if (isFullRig) {
      // Legs below hip (with narrow smooth midline separation across shifted legCenterX)
      const legYMask = 1 - smoothstep(hipYN - 0.07, hipYN + 0.05, yn)
      const dxLeg = x - legCenterX
      const rightLegSide = smoothstep(-0.025, 0.025, dxLeg) // +X side
      const leftLegSide = 1 - rightLegSide // -X side
      wLLeg = legYMask * leftLegSide
      wRLeg = legYMask * rightLegSide

      // Outer arms (strictly outside torsoHalfW and within vertical arm span)
      if (def.armSwingFactor > 0.01) {
        const armYMask =
          smoothstep(0.39, 0.47, yn) * (1 - smoothstep(shoulderYN + 0.01, shoulderYN + 0.07, yn))
        const absX = Math.abs(x - legCenterX)
        const armXMask = smoothstep(def.torsoHalfW - 0.025, def.torsoHalfW + 0.055, absX)
        const armW = armYMask * armXMask * (1 - legYMask * 0.75) * (1 - wHead)
        if (x < legCenterX) wLArm = armW
        else wRArm = armW
      }
    }

    const nonTorso = wHead + wLLeg + wRLeg + wLArm + wRArm
    wTorso = Math.max(0, 1 - nonTorso)

    // Collect active weights (max 4 influences) and normalize strictly to 1.0
    const pairs: Array<[number, number]> = []
    if (wTorso > 0.0005) pairs.push([NPC_BONE_TORSO, wTorso])
    if (wHead > 0.0005) pairs.push([NPC_BONE_HEAD, wHead])
    if (wLLeg > 0.0005) pairs.push([NPC_BONE_L_LEG, wLLeg])
    if (wRLeg > 0.0005) pairs.push([NPC_BONE_R_LEG, wRLeg])
    if (wLArm > 0.0005) pairs.push([NPC_BONE_L_ARM, wLArm])
    if (wRArm > 0.0005) pairs.push([NPC_BONE_R_ARM, wRArm])

    if (pairs.length === 0) {
      pairs.push([NPC_BONE_TORSO, 1])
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

function createNpcBoneHierarchy(tpl: NpcCharacterTemplate): Bone[] {
  const makeBone = (name: string, px: number, py: number, pz: number, parent?: Bone): Bone => {
    const b = new Bone()
    b.name = name
    b.position.set(px, py, pz)
    if (parent) parent.add(b)
    return b
  }

  const hipY = tpl.hipY
  const torso = makeBone('npc_torso', 0, hipY, 0)
  const head = makeBone(
    'npc_head',
    tpl.headCenterX,
    tpl.neckY - hipY,
    tpl.headCenterZ,
    torso,
  )
  const legOffX = Math.max(0.08, tpl.def.torsoHalfW * 0.52)
  const lLeg = makeBone('npc_l_leg', tpl.legCenterX - legOffX, 0, 0, torso)
  const rLeg = makeBone('npc_r_leg', tpl.legCenterX + legOffX, 0, 0, torso)
  const armOffX = tpl.def.torsoHalfW + 0.02
  const lArm = makeBone('npc_l_arm', tpl.legCenterX - armOffX, tpl.shoulderY - hipY, 0, torso)
  const rArm = makeBone('npc_r_arm', tpl.legCenterX + armOffX, tpl.shoulderY - hipY, 0, torso)
  return [torso, head, lLeg, rLeg, lArm, rArm]
}

function normalizeMaterialVariants(
  srcMat: Material | Material[],
  tintHexes: readonly [number, number, number],
): Array<Material | Material[]> {
  const tune = (m: Material, tintHex: number): Material => {
    const cloned = m.clone()
    cloned.side = DoubleSide
    if (cloned instanceof MeshStandardMaterial) {
      if (cloned.map) {
        cloned.map.colorSpace = SRGBColorSpace
        cloned.map.needsUpdate = true
      }
      // Keep original character fabrics matte & realistic (avoid plastic sheen)
      cloned.roughness = Math.max(0.58, Math.min(0.95, cloned.roughness))
      cloned.metalness = Math.min(0.18, cloned.metalness)
      if (tintHex !== 0xffffff) {
        cloned.color = cloned.color.clone().multiply(new Color(tintHex))
      }
    }
    return cloned
  }

  return tintHexes.map((hex) =>
    Array.isArray(srcMat) ? srcMat.map((m) => tune(m, hex)) : tune(srcMat, hex),
  )
}

/**
 * Converts a loaded static GLB character into a reusable GPU-skinned template
 * with shoes grounded precisely on y = 0.0.
 */
export function buildNpcTemplateFromGltf(
  gltfScene: Group,
  def: NpcCharacterDef,
): NpcCharacterTemplate | null {
  gltfScene.updateMatrixWorld(true)

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity

  const rawMeshes: Mesh[] = []
  gltfScene.traverse((obj) => {
    if (obj instanceof Mesh && obj.geometry && obj.geometry.getAttribute('position')) {
      rawMeshes.push(obj)
      const geo = obj.geometry.clone()
      geo.applyMatrix4(obj.matrixWorld)
      const pos = geo.getAttribute('position') as BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const z = pos.getZ(i)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        if (z < minZ) minZ = z
        if (z > maxZ) maxZ = z
      }
      geo.dispose()
    }
  })

  if (rawMeshes.length === 0 || !Number.isFinite(minY)) return null

  const heightM = Math.max(0.5, maxY - minY)
  const centerX = (minX + maxX) * 0.5
  // Keep standing feet centered neatly under (0,0,0), while keeping suitcase offset natural
  const shiftX = def.poseType === 'suitcase' ? -centerX * 0.45 : -def.legCenterX
  const shiftY = -minY // shoes flush at ground y = 0.0 (zero floating!)

  // Measure head centroid for crisp neck pivot
  let hsx = 0
  let hsz = 0
  let hcnt = 0

  const parts: NpcPartTemplate[] = []
  const bakedGeos: BufferGeometry[] = []

  for (let m = 0; m < rawMeshes.length; m++) {
    const src = rawMeshes[m]
    const geo = src.geometry.clone()
    geo.applyMatrix4(src.matrixWorld)
    geo.translate(shiftX, shiftY, 0)
    if (!geo.getAttribute('normal')) geo.computeVertexNormals()
    const pos = geo.getAttribute('position') as BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const yn = pos.getY(i) / heightM
      if (yn >= 0.85 && yn <= 0.96) {
        hsx += pos.getX(i)
        hsz += pos.getZ(i)
        hcnt++
      }
    }
    bakedGeos.push(geo)
    parts.push({
      geometry: geo,
      materialVariants: normalizeMaterialVariants(src.material, def.tintHexes),
      name: src.name || `${def.id}_part_${m}`,
    })
  }

  const headCenterX = hcnt > 0 ? hsx / hcnt : 0
  const headCenterZ = hcnt > 0 ? hsz / hcnt : 0
  const shiftedLegCenterX = def.legCenterX + shiftX

  for (let i = 0; i < bakedGeos.length; i++) {
    applyNpcSkinWeights(bakedGeos[i], def, heightM, headCenterX, headCenterZ, shiftedLegCenterX)
    bakedGeos[i].computeBoundingSphere()
  }

  const hipY = heightM * 0.50
  const shoulderY = heightM * 0.77
  const neckY = heightM * 0.815

  return {
    def,
    parts,
    heightM,
    hipY,
    shoulderY,
    neckY,
    headCenterX,
    headCenterZ,
    legCenterX: shiftedLegCenterX,
    legLengthM: hipY,
  }
}

/**
 * Instantiate one lightweight animated character clone sharing template geometry & textures.
 */
export function instantiateNpcRig(
  tpl: NpcCharacterTemplate,
  variantIndex = 0,
): NpcRigInstance {
  const root = new Group()
  root.name = `npc_${tpl.def.id}`
  const bones = createNpcBoneHierarchy(tpl)
  root.add(bones[NPC_BONE_TORSO])
  root.updateMatrixWorld(true)

  const skeleton = new Skeleton(bones)
  const meshes: SkinnedMesh[] = []

  const vIdx = Math.abs(variantIndex) % 3
  for (let i = 0; i < tpl.parts.length; i++) {
    const part = tpl.parts[i]
    const mat = part.materialVariants[vIdx] ?? part.materialVariants[0]
    const sm = new SkinnedMesh(part.geometry, mat)
    sm.name = part.name
    // Disable inner SkinnedMesh culling because root group + distance check handle culling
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
    root,
    bones,
    skeleton,
    meshes,
    hipY: tpl.hipY,
    legLengthM: tpl.legLengthM,
    dispose: () => {
      skeleton.dispose()
    },
  }
}

/**
 * Zero-GC per-frame bone pose updater.
 * - Full-rig standing models animate legs, arms, hips, torso, and head naturally
 *   with hip drop matched to leg swing so shoes stay planted on the sidewalk.
 * - Sculpted mid-stride / suitcase models animate subtle torso bob, lean, sway,
 *   breathing, and head turns while keeping sculpted legs/suitcases tear-free.
 */
export function updateNpcRigPose(rig: NpcRigInstance, p: NpcAnimParams): void {
  const torso = rig.bones[NPC_BONE_TORSO]
  const head = rig.bones[NPC_BONE_HEAD]
  const lLeg = rig.bones[NPC_BONE_L_LEG]
  const rLeg = rig.bones[NPC_BONE_R_LEG]
  const lArm = rig.bones[NPC_BONE_L_ARM]
  const rArm = rig.bones[NPC_BONE_R_ARM]

  const mv = p.moveBlend
  const rn = p.runBlend
  const tk = p.talkBlend
  const s = Math.sin(p.phase)
  const c = Math.cos(p.phase)
  const s2 = Math.sin(p.phase * 2)
  const breath = Math.sin(p.elapsed * 1.9 + p.seed * 0.73)

  const clampedTurn = Math.max(-0.35, Math.min(0.35, p.turnRate * 0.35))

  if (rig.def.poseType === 'standing') {
    const legAmp = (0.36 + rn * 0.32) * rig.def.legSwingFactor * mv
    const legSwing = s * legAmp

    // Compensate hip vertical drop so planted foot stays flush on the ground (zero floating!)
    const maxAbsLeg = Math.abs(legSwing)
    const hipDrop = rig.legLengthM * (1 - Math.cos(maxAbsLeg)) * 0.88
    const strideBounce = Math.abs(c) * (0.014 + rn * 0.028) * mv
    const breathLift = breath * 0.005 * (1 - mv * 0.5)

    torso.position.y = rig.hipY - hipDrop + strideBounce + breathLift
    torso.rotation.x = rn * 0.14 + mv * 0.035 + breath * 0.01
    torso.rotation.y = s * (0.055 + rn * 0.04) * mv + Math.sin(p.elapsed * 1.4 + p.seed) * 0.08 * tk
    torso.rotation.z = c * (0.022 + rn * 0.012) * mv

    // Head leads turns, nods slightly while talking, subtly scans when standing idle
    const idleLook = Math.sin(p.elapsed * 0.65 + p.seed * 1.7) * 0.14 * (1 - mv * 0.75)
    head.rotation.x = -rn * 0.08 + Math.sin(p.elapsed * 3.1 + p.seed) * 0.055 * tk - breath * 0.015
    head.rotation.y = clampedTurn + idleLook + Math.sin(p.elapsed * 1.9 + p.seed) * 0.1 * tk - torso.rotation.y * 0.55

    // Alternating legs (opposite phase)
    lLeg.rotation.x = legSwing
    rLeg.rotation.x = -legSwing

    // Counter-swinging arms with relaxed hang idle, animated talking, baton swing, and 4★+ gun aim
    const af = rig.def.armSwingFactor
    if (af > 0.01) {
      const armWalk = -s * (0.34 + rn * 0.34) * mv * af
      const armTalkL = (-0.28 + Math.sin(p.elapsed * 3.6 + p.seed) * 0.18) * tk * af
      const armTalkR = (-0.34 + Math.cos(p.elapsed * 3.1 + p.seed) * 0.2) * tk * af
      const idleArm = Math.sin(p.elapsed * 1.2 + p.seed) * 0.03 * (1 - mv) * af

      const swing = p.meleeSwing ?? 0
      const kick = p.shootKick ?? 0

      if (swing > 0.001) {
        // Overhead raise (0..0.38) -> crisp forward strike (0.38..0.62) -> recovery (0.62..1.0)
        const raise = swing < 0.38
          ? -2.35 * (swing / 0.38)
          : swing < 0.62
            ? -2.35 + 2.05 * ((swing - 0.38) / 0.24)
            : -0.3 + 0.3 * ((swing - 0.62) / 0.38)
        rArm.rotation.x = raise
        rArm.rotation.z = swing < 0.62 ? 0.28 : 0.08
        lArm.rotation.x = -0.38 - Math.sin(swing * Math.PI) * 0.25
        lArm.rotation.z = -0.14
        torso.rotation.x += Math.sin(swing * Math.PI) * 0.18
        torso.rotation.y += swing < 0.38 ? -0.18 * (swing / 0.38) : 0.26 * Math.sin(((swing - 0.38) / 0.62) * Math.PI)
      } else if (p.aimGun) {
        // Disciplined two-hand/lead-arm forward firearm aim pose with recoil kick
        rArm.rotation.x = -1.52 - kick * 0.26
        rArm.rotation.z = 0.04
        lArm.rotation.x = -1.36 - kick * 0.14
        lArm.rotation.z = -0.26
        torso.rotation.x += 0.04 - kick * 0.07
        torso.rotation.y += 0.12
      } else {
        lArm.rotation.x = armWalk + armTalkL + idleArm
        rArm.rotation.x = -armWalk + armTalkR - idleArm
        lArm.rotation.z = -(0.045 + tk * 0.08) * af
        rArm.rotation.z = (0.045 + tk * 0.08) * af
      }
    }
  } else {
    // Sculpted mid-stride / suitcase pose: keep sculpted legs & suitcase 100% intact!
    const isSuitcase = rig.def.poseType === 'suitcase'
    const bobAmp = isSuitcase ? 0.018 : 0.026
    const stepLift = Math.abs(s2) * (bobAmp + rn * 0.024) * mv
    const idleBreath = breath * 0.005

    torso.position.y = rig.hipY + stepLift + idleBreath
    torso.rotation.x = rn * 0.10 + mv * 0.028 + breath * 0.008
    torso.rotation.y = s * (isSuitcase ? 0.028 : 0.045) * mv + Math.sin(p.elapsed * 1.3 + p.seed) * 0.06 * tk
    torso.rotation.z = c * (isSuitcase ? 0.018 : 0.026) * mv

    const idleLook = Math.sin(p.elapsed * 0.7 + p.seed * 1.9) * 0.16 * (1 - mv * 0.65)
    head.rotation.x = -rn * 0.06 + Math.sin(p.elapsed * 2.9 + p.seed) * 0.05 * tk
    head.rotation.y = clampedTurn + idleLook + Math.sin(p.elapsed * 1.8 + p.seed) * 0.08 * tk
  }
}

// ---------------------------------------------------------------------------
// Seated Vehicle Occupants (Drivers & Passengers — full 6-bone standing GLBs)
// ---------------------------------------------------------------------------

/** Only full 6-bone standing GLBs so thighs bend cleanly into footwells with zero leg clipping. */
export const SEATED_CIVILIAN_NPC_IDS: readonly string[] = [
  'female-office-worker',
  'office-worker-character',
  'indian-security-guard',
]

export const SEATED_POLICE_NPC_IDS: readonly string[] = [
  'indian-police-officer',
  'indian-female-police-officer',
]

export function getSeatedNpcDef(
  seed: number,
  isPolice = false,
  excludeId?: string,
): NpcCharacterDef {
  const ids = isPolice ? SEATED_POLICE_NPC_IDS : SEATED_CIVILIAN_NPC_IDS
  const pool = NPC_CHARACTER_DEFS.filter((d) => ids.includes(d.id))
  const filtered = excludeId && pool.length > 1 ? pool.filter((d) => d.id !== excludeId) : pool
  const list = filtered.length > 0 ? filtered : NPC_CHARACTER_DEFS.filter((d) => d.poseType === 'standing')
  return list[Math.abs(Math.floor(seed)) % list.length]
}

export interface NpcSeatedParams {
  role: 'driver' | 'passenger'
  isBike: boolean
  steerAngle: number
  legSpread: number
  torsoLean: number
  elapsed: number
  seed: number
  speedMps?: number
}

/**
 * Zero-GC per-frame seated pose updater for real GLB drivers & passengers.
 * Positions hips cleanly at rest hipY while bending legs forward onto cabin floor/pegs
 * and steering/resting arms naturally.
 */
export function updateNpcRigSeatedPose(rig: NpcRigInstance, p: NpcSeatedParams): void {
  const torso = rig.bones[NPC_BONE_TORSO]
  const head = rig.bones[NPC_BONE_HEAD]
  const lLeg = rig.bones[NPC_BONE_L_LEG]
  const rLeg = rig.bones[NPC_BONE_R_LEG]
  const lArm = rig.bones[NPC_BONE_L_ARM]
  const rArm = rig.bones[NPC_BONE_R_ARM]

  const spd = p.speedMps ?? 0
  const breath = Math.sin(p.elapsed * 1.9 + p.seed * 0.73)
  const vib = spd > 0.3 ? Math.sin(p.elapsed * 11.5 + p.seed) * Math.min(0.006, spd * 0.0005) : 0
  const sway = Math.max(-0.08, Math.min(0.08, -p.steerAngle * 0.14))

  torso.position.y = rig.hipY + vib + breath * 0.003
  torso.rotation.x = p.torsoLean + (p.role === 'driver' ? 0.08 : 0.02) + breath * 0.01
  torso.rotation.y = p.role === 'driver' ? p.steerAngle * 0.12 : Math.sin(p.elapsed * 0.45 + p.seed) * 0.05
  torso.rotation.z = sway

  if (p.role === 'driver') {
    head.rotation.x = -0.04 - p.torsoLean * 0.4 + breath * 0.01
    head.rotation.y = Math.max(-0.4, Math.min(0.4, p.steerAngle * 0.45 + Math.sin(p.elapsed * 0.5 + p.seed) * 0.06))
  } else {
    head.rotation.x = -0.02 + breath * 0.012
    head.rotation.y = Math.sin(p.elapsed * 0.55 + p.seed * 1.7) * 0.18
  }

  // Bend legs forward into seat cushion / footwell (bikes straddle wider)
  const legPitch = p.isBike ? -1.08 : -1.32
  const spread = p.legSpread
  lLeg.rotation.x = legPitch
  rLeg.rotation.x = legPitch
  lLeg.rotation.z = -spread
  rLeg.rotation.z = spread

  const af = Math.max(0.45, rig.def.armSwingFactor)
  if (p.role === 'driver') {
    const reach = p.isBike ? -0.96 : -0.82
    const steerArm = p.steerAngle * 0.24
    lArm.rotation.x = (reach + steerArm) * (0.65 + 0.35 * af)
    rArm.rotation.x = (reach - steerArm) * (0.65 + 0.35 * af)
    lArm.rotation.z = p.isBike ? -0.14 : -0.08
    rArm.rotation.z = p.isBike ? 0.14 : 0.08
  } else {
    // Relaxed passenger hands resting near lap / grab rail
    lArm.rotation.x = p.isBike ? -0.68 : -0.52
    rArm.rotation.x = p.isBike ? -0.68 : -0.52
    lArm.rotation.z = -0.07
    rArm.rotation.z = 0.07
  }
}

// ---------------------------------------------------------------------------
// Module-level Shared Cache (loads each GLB at most once globally)
// ---------------------------------------------------------------------------

const _templatePromises = new Map<string, Promise<NpcCharacterTemplate | null>>()
const _loadedTemplates = new Map<string, NpcCharacterTemplate>()
const _gltfLoader = new GLTFLoader()

export function getLoadedNpcTemplate(id: string): NpcCharacterTemplate | null {
  return _loadedTemplates.get(id) ?? null
}

export function loadNpcTemplate(def: NpcCharacterDef): Promise<NpcCharacterTemplate | null> {
  const existing = _loadedTemplates.get(def.id)
  if (existing) return Promise.resolve(existing)

  let promise = _templatePromises.get(def.id)
  if (!promise) {
    promise = new Promise<NpcCharacterTemplate | null>((resolve) => {
      _gltfLoader.load(
        def.url,
        (gltf) => {
          try {
            const tpl = buildNpcTemplateFromGltf(gltf.scene, def)
            if (tpl) {
              _loadedTemplates.set(def.id, tpl)
            }
            resolve(tpl)
          } catch (err) {
            console.warn(`[NpcLibrary] Failed to build rig for ${def.id}:`, err)
            resolve(null)
          }
        },
        undefined,
        (err) => {
          console.warn(`[NpcLibrary] Failed to load GLB ${def.url}:`, err)
          resolve(null)
        },
      )
    })
    _templatePromises.set(def.id, promise)
  }
  return promise
}

// ---------------------------------------------------------------------------
// Shared Ground Contact Shadow (zero shadow-map cost on Android)
// ---------------------------------------------------------------------------

let _shadowGeo: PlaneGeometry | null = null
let _shadowMat: MeshBasicMaterial | null = null

export function getNpcContactShadowAssets(): {
  geometry: PlaneGeometry
  material: MeshBasicMaterial
} {
  if (!_shadowGeo) {
    _shadowGeo = new PlaneGeometry(0.68, 0.68)
    _shadowGeo.rotateX(-Math.PI / 2)
  }
  if (!_shadowMat) {
    let tex: CanvasTexture | null = null
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 64
      const ctx = c.getContext('2d')
      if (ctx) {
        const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31)
        grad.addColorStop(0, 'rgba(0,0,0,0.42)')
        grad.addColorStop(0.55, 'rgba(0,0,0,0.18)')
        grad.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, 64, 64)
        tex = new CanvasTexture(c)
      }
    }
    _shadowMat = new MeshBasicMaterial({
      map: tex ?? undefined,
      color: 0x000000,
      transparent: true,
      opacity: tex ? 1 : 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  }
  return { geometry: _shadowGeo, material: _shadowMat }
}
