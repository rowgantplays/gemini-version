// ─── Central External GLB Vehicle Model Manager ───
// Loads binary .glb vehicle models via Three.js GLTFLoader, preserves original
// hierarchy/materials/textures/skeletons/animations, normalizes scale/orientation/
// ground alignment (minY = 0) strictly in LOCAL SPACE (never polluted by parent world
// position/yaw/pitch/roll), fixes common third-party GLB visibility bugs (stale frustum
// culling, inverted single-sided panels, accidental transparent bodywork), and safely
// rigs front steering + wheel rotation pivots without detaching chassis or body parts.

import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  getVehicleFitProfile,
  validateGlbBuffer,
  validateModelUrl,
  type ExternalVehicleModelConfig,
  type SeatAnchorOverride,
  type VehicleFitProfile,
} from './vehicleModelStore'

export interface ExternalVehicleModelStats {
  triangles: number
  meshes: number
  textures: number
  wheelsFound: number
  frontWheelsFound: number
  animations: number
  sizeKB: number
  dimensionsM: [number, number, number]
  mobileOptimized: boolean
  materialsFixed: number
  detectedYawDeg: number
  detectedYawReason: string
  groundSource: 'wheels' | 'body'
  fitArchetype: string
}

export interface ExternalWheelRig {
  name: string
  steerPivot: THREE.Group
  spinPivot: THREE.Group
  isFront: boolean
  /** Exact tyre radius in root-local metres after scaling (used for omega = v / radius). */
  radius: number
  /** Current accumulated spin angle in radians. */
  spinRad: number
}

export interface ExternalHandlebarRig {
  /** Dedicated rotating pivot placed at the real GLB handlebar stem in gltfScene space. */
  pivot: THREE.Group
  /** Exact left (+X) grip center relative to pivot (gltfScene unscaled metres). */
  gripLeftLocal: THREE.Vector3
  /** Exact right (-X) grip center relative to pivot (gltfScene unscaled metres). */
  gripRightLocal: THREE.Vector3
  /** Outward tangent direction along the left (+X) grip bar relative to pivot. */
  gripAxisLeftLocal: THREE.Vector3
  /** Outward tangent direction along the right (-X) grip bar relative to pivot. */
  gripAxisRightLocal: THREE.Vector3
  /** Maximum safe visual turn angle in radians so outer grips clear the cowl. */
  maxTurnRad: number
  /** Current smoothed handlebar yaw angle in radians. */
  currentAngle: number
}

export interface LoadedExternalVehicleRig {
  root: THREE.Group
  innerGroup: THREE.Group
  gltfScene: THREE.Group
  wheels: ExternalWheelRig[]
  handlebarRig: ExternalHandlebarRig | null
  animations: THREE.AnimationClip[]
  stats: ExternalVehicleModelStats
  detectedYawDeg: number
  detectedYawReason: string
  suggestedDriverSeat: SeatAnchorOverride
  suggestedPassengerSeat: SeatAnchorOverride
  applyTransform: (cfg: ExternalVehicleModelConfig) => void
  autoFitConfig: (baseCfg: ExternalVehicleModelConfig) => ExternalVehicleModelConfig
  setWheelState: (steerRad: number, spinRad: number) => void
  advanceWheels: (linearSpeedMs: number, steerRad: number, dt: number) => void
  dispose: () => void
}

export type LoadExternalResult =
  | { ok: true; rig: LoadedExternalVehicleRig }
  | { ok: false; error: string }

const WHEEL_INCLUDE_RE =
  /(?:^|[\s_\-.])(wheel|wheels|tyre|tire|rim|roda|hub|front_w|rear_w|ban)(?:[\s_\-.\d]|$)|wheel|tyre|tire/i
const WHEEL_EXCLUDE_RE =
  /brake|caliper|disc|rotor|fender|arch|well|guard|mud|shield|steer|steering|spare|trunk|door|light|lamp|glass|window|seat|dash|mirror|hood|bonnet|bumper|exhaust|chassis|body|frame|car|vehicle|bike|scooter|auto|bus|truck|handlebar|fork/i
const GLASS_RE = /glass|window|windshield|windscreen|visor|lens|headlight_cover|clear_coat/i
const HELPER_RE = /collider|shadow|dummy|helper|empty|bounding|hitbox|occluder/i
const FRONT_PART_RE =
  /(?:^|[\s_\-.])(front|headlight|headlamp|windshield|windscreen|hood|bonnet|grille|grill|radiator|handlebar|fork|steer|steering|nose|cab|avant|visor|dash|fl|fr|f_l|f_r|front_w|f_bumper|bumper_f)(?:[\s_\-.\d]|$)/i
const REAR_PART_RE =
  /(?:^|[\s_\-.])(rear|back|taillight|taillamp|brake_light|trunk|boot|exhaust|muffler|silencer|spoiler|tail|cargo|bed|pillion|tras|arr|rl|rr|r_l|r_r|rear_w|r_bumper|bumper_r)(?:[\s_\-.\d]|$)/i

const MAX_SHADOW_TRIS_DESKTOP = 85000
const MAX_SHADOW_TRIS_MOBILE = 40000

const _tmpBox = new THREE.Box3()
const _tmpMeshBox = new THREE.Box3()
const _tmpLocalPartBox = new THREE.Box3()
const _tmpSize = new THREE.Vector3()
const _tmpCenter = new THREE.Vector3()
const _tmpMat4 = new THREE.Matrix4()
const _tmpNodePos = new THREE.Vector3()
const _tmpParentMat = new THREE.Matrix4()
const _tmpParentInv = new THREE.Matrix4()

function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
}

function isWheelCandidateName(name: string): boolean {
  if (!name) return false
  if (WHEEL_EXCLUDE_RE.test(name)) return false
  return WHEEL_INCLUDE_RE.test(name)
}

/**
 * Computes the local matrix of `node` relative strictly to `ancestor` by walking
 * parent pointers WITHOUT depending on `ancestor`'s world position, yaw, pitch, or roll!
 * Guarantees alignment stays identical whether mounted at (0,0,0) or (2400, 5.2, -1800).
 */
function computeRelativeMatrix(node: THREE.Object3D, ancestor: THREE.Object3D, out: THREE.Matrix4): THREE.Matrix4 {
  const chain: THREE.Object3D[] = []
  let cur: THREE.Object3D | null = node
  while (cur && cur !== ancestor) {
    chain.push(cur)
    cur = cur.parent
  }
  out.identity()
  for (let i = chain.length - 1; i >= 0; i--) {
    chain[i].updateMatrix()
    out.multiply(chain[i].matrix)
  }
  return out
}

/**
 * Computes a rock-solid local-space Box3 of all Mesh geometries under `target`,
 * expressed purely in `relativeTo`'s coordinate system. Immune to parent world transforms!
 */
function computeLocalBounds(target: THREE.Object3D, relativeTo: THREE.Object3D, outBox: THREE.Box3): THREE.Box3 {
  outBox.makeEmpty()
  target.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    if (HELPER_RE.test(obj.name)) return
    const geo = obj.geometry as THREE.BufferGeometry | undefined
    if (!geo) return
    if (!geo.boundingBox) geo.computeBoundingBox()
    if (!geo.boundingBox || geo.boundingBox.isEmpty()) return
    computeRelativeMatrix(obj, relativeTo, _tmpMat4)
    _tmpLocalPartBox.copy(geo.boundingBox).applyMatrix4(_tmpMat4)
    if (
      Number.isFinite(_tmpLocalPartBox.min.x) &&
      Number.isFinite(_tmpLocalPartBox.max.x) &&
      Number.isFinite(_tmpLocalPartBox.min.y) &&
      Number.isFinite(_tmpLocalPartBox.max.y) &&
      Number.isFinite(_tmpLocalPartBox.min.z) &&
      Number.isFinite(_tmpLocalPartBox.max.z)
    ) {
      outBox.union(_tmpLocalPartBox)
    }
  })
  return outBox
}

function collectTextureSet(root: THREE.Object3D): Set<THREE.Texture> {
  const texSet = new Set<THREE.Texture>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      if (!m) continue
      const rec = m as unknown as Record<string, unknown>
      for (const key of [
        'map',
        'normalMap',
        'roughnessMap',
        'metalnessMap',
        'emissiveMap',
        'aoMap',
        'alphaMap',
        'bumpMap',
        'clearcoatMap',
        'clearcoatNormalMap',
        'clearcoatRoughnessMap',
        'transmissionMap',
        'sheenColorMap',
        'specularMap',
      ]) {
        const val = rec[key]
        if (val instanceof THREE.Texture) texSet.add(val)
      }
    }
  })
  return texSet
}

function countSceneMetrics(root: THREE.Object3D): { meshes: number; triangles: number } {
  let meshes = 0
  let triangles = 0
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    meshes++
    const geo = obj.geometry as THREE.BufferGeometry | undefined
    if (!geo) return
    if (geo.index) {
      triangles += Math.floor(geo.index.count / 3)
    } else {
      const pos = geo.getAttribute('position')
      if (pos) triangles += Math.floor(pos.count / 3)
    }
  })
  return { meshes, triangles }
}

/**
 * Ensures all vehicle body panels, doors, wheels, windows, lights & mirrors render reliably:
 *  - Fixes accidental alphaMode BLEND exported with opacity ~1 on solid bodywork
 *  - Preserves genuine transparent glass with depthWrite=false & renderOrder=2
 *  - Ensures inverted single-sided third-party panels/mirrors render via DoubleSide
 *  - Keeps textures/colors/metallic/roughness intact and boosts envMap readability
 */
function repairAndOptimizeMaterials(gltfScene: THREE.Group, mobile: boolean, triangles: number): number {
  const maxAniso = mobile ? 4 : 8
  const shadowLimit = mobile ? MAX_SHADOW_TRIS_MOBILE : MAX_SHADOW_TRIS_DESKTOP
  const allowCastShadow = triangles <= shadowLimit
  const visitedMats = new Set<THREE.Material>()
  let materialsFixed = 0

  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    // Always keep hero vehicle parts visible regardless of stale exported bounding spheres or tight turns
    obj.frustumCulled = false
    if (obj.geometry instanceof THREE.BufferGeometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox()
      if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere()
    }
    if (HELPER_RE.test(obj.name)) {
      obj.visible = false
      return
    }
    // Restore accidentally hidden solid vehicle body meshes exported by some GLB converters
    if (!obj.visible) {
      obj.visible = true
      materialsFixed++
    }
    obj.castShadow = allowCastShadow
    obj.receiveShadow = true

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i]
      if (!mat) continue
      const std = mat as THREE.MeshStandardMaterial
      const matName = `${obj.name} ${mat.name || ''}`
      const looksLikeGlass = GLASS_RE.test(matName)

      if (looksLikeGlass && (mat.transparent || std.opacity < 0.92)) {
        obj.renderOrder = 3
        obj.castShadow = false
        obj.receiveShadow = false
        // Replace cloudy/double-layered GLB glass (like auto2 windscreen_glass) with crystal-clear automotive glass.
        // Using FrontSide on thick glass meshes prevents 4-layer milky stacking while keeping exact original shape & thickness.
        const isWindscreen = /windscreen|windshield/i.test(matName)
        if (isWindscreen) {
          const cleanGlass = new THREE.MeshPhysicalMaterial({
            name: `${mat.name || 'windscreen'}_clean_clear`,
            color: '#d8f0fa',
            transparent: true,
            opacity: 0.085,
            roughness: 0.03,
            metalness: 0.04,
            clearcoat: 1.0,
            clearcoatRoughness: 0.03,
            reflectivity: 0.9,
            envMapIntensity: 1.35,
            depthWrite: false,
            side: THREE.FrontSide,
            fog: false,
          })
          if (Array.isArray(obj.material)) {
            obj.material[i] = cleanGlass
          } else {
            obj.material = cleanGlass
          }
          if (!visitedMats.has(mat)) {
            visitedMats.add(mat)
            mat.dispose()
          }
          visitedMats.add(cleanGlass)
          materialsFixed++
          continue
        }
      }

      if (visitedMats.has(mat)) continue
      visitedMats.add(mat)

      // Textures: cap anisotropy for Android while keeping crisp detail
      const rec = mat as unknown as Record<string, unknown>
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
        const tex = rec[key]
        if (tex instanceof THREE.Texture) {
          tex.anisotropy = Math.min(maxAniso, Math.max(tex.anisotropy || 1, maxAniso))
          tex.needsUpdate = true
        }
      }

      const hasAlphaMap = Boolean(std.alphaMap)
      const alphaTest = std.alphaTest ?? 0
      if (looksLikeGlass && (mat.transparent || std.opacity < 0.92)) {
        mat.transparent = true
        mat.depthWrite = false
        mat.side = THREE.FrontSide
        std.roughness = Math.min(std.roughness ?? 0.06, 0.08)
        std.opacity = Math.max(0.08, Math.min(0.22, std.opacity))
        std.fog = false
        materialsFixed++
      } else if (!looksLikeGlass && !hasAlphaMap && alphaTest <= 0 && (mat.transparent || std.opacity < 0.96)) {
        // Common Blender/Sketchfab export bug: solid paint/bodywork/panels marked BLEND or
        // accidentally exported with opacity < 1, causing missing panels or ghost chassis.
        std.opacity = 1
        mat.transparent = false
        mat.depthWrite = true
        mat.side = THREE.DoubleSide
        materialsFixed++
      } else if (!mat.transparent) {
        mat.depthWrite = true
        // Render thin/single-sided panels, doors, fenders, and mirrors cleanly from both sides
        mat.side = THREE.DoubleSide
      }

      // Improve readability of dark metallic paint/chrome under game lighting
      if ('envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
        std.envMapIntensity = Math.max(std.envMapIntensity, (std.metalness ?? 0) >= 0.7 ? 1.15 : 0.85)
      }
      mat.needsUpdate = true
    }
  })

  return materialsFixed
}

const _tmpVtx = new THREE.Vector3()

/**
 * Automatically detects the GLB's true forward direction and returns the yawOffsetDeg
 * (0, 90, 180, or -90) needed to align its front to the game's +Z axis.
 * Works for multi-part named vehicles, 3-wheel auto-rickshaws, AND single merged meshes.
 */
function autoDetectVehicleYawDeg(
  gltfScene: THREE.Group,
  wheels: ExternalWheelRig[],
  profile: VehicleFitProfile,
): { yawDeg: number; reason: string } {
  computeLocalBounds(gltfScene, gltfScene, _tmpBox)
  if (_tmpBox.isEmpty()) return { yawDeg: 0, reason: 'default (+Z)' }
  const sceneSize = _tmpBox.getSize(new THREE.Vector3())
  const sceneCenter = _tmpBox.getCenter(new THREE.Vector3())

  // ── Step A: Determine longitudinal axis ('z' or 'x') ──
  let axis: 'z' | 'x' = 'z'
  let axisReason = 'mesh length along Z'

  const wheelPositions: THREE.Vector3[] = []
  for (const w of wheels) {
    computeRelativeMatrix(w.steerPivot, gltfScene, _tmpMat4)
    wheelPositions.push(new THREE.Vector3().setFromMatrixPosition(_tmpMat4))
  }

  if (wheelPositions.length >= 2) {
    let minWX = Infinity,
      maxWX = -Infinity,
      minWZ = Infinity,
      maxWZ = -Infinity
    for (const p of wheelPositions) {
      if (p.x < minWX) minWX = p.x
      if (p.x > maxWX) maxWX = p.x
      if (p.z < minWZ) minWZ = p.z
      if (p.z > maxWZ) maxWZ = p.z
    }
    const spanX = maxWX - minWX
    const spanZ = maxWZ - minWZ
    if (spanX > spanZ * 1.15 && spanX > 0.1) {
      axis = 'x'
      axisReason = 'wheelbase along X'
    } else if (spanZ > spanX * 1.15 && spanZ > 0.1) {
      axis = 'z'
      axisReason = 'wheelbase along Z'
    } else if (sceneSize.x > sceneSize.z * 1.12) {
      axis = 'x'
      axisReason = 'mesh length along X'
    }
  } else if (sceneSize.x > sceneSize.z * 1.12) {
    axis = 'x'
    axisReason = 'mesh length along X'
  }

  // ── Step B: Determine front polarity along the longitudinal axis (+1 or -1) ──
  let frontScore = 0 // positive => +axis is front, negative => -axis is front
  const reasons: string[] = []
  const axisLen = axis === 'z' ? sceneSize.z : sceneSize.x
  const axisCenter = axis === 'z' ? sceneCenter.z : sceneCenter.x
  const axisCoord = (v: THREE.Vector3) => (axis === 'z' ? v.z : v.x)
  const crossCoord = (v: THREE.Vector3) => (axis === 'z' ? v.x : v.z)

  // Signal 1: Auto-rickshaw 3-wheeler rule — single front wheel vs dual rear wheels
  if (profile.archetype === 'auto' && wheelPositions.length === 3) {
    const posSide = wheelPositions.filter((p) => axisCoord(p) >= axisCenter).length
    const negSide = wheelPositions.length - posSide
    if (posSide === 1 && negSide === 2) {
      frontScore += 100
      reasons.push('3-wheel auto (1 front wheel)')
    } else if (negSide === 1 && posSide === 2) {
      frontScore -= 100
      reasons.push('3-wheel auto (1 front wheel)')
    }
  }

  // Signal 2: Named front / rear parts (headlights, windshield, hood, exhaust, trunk, fork, handlebars)
  let nameScore = 0
  gltfScene.traverse((obj) => {
    if (obj === gltfScene || !obj.name) return
    if (HELPER_RE.test(obj.name)) return
    const isFront = FRONT_PART_RE.test(obj.name)
    const isRear = REAR_PART_RE.test(obj.name)
    if (!isFront && !isRear) return
    computeRelativeMatrix(obj, gltfScene, _tmpMat4)
    _tmpNodePos.setFromMatrixPosition(_tmpMat4)
    const rel = axisCoord(_tmpNodePos) - axisCenter
    if (Math.abs(rel) < axisLen * 0.06) return
    const dir = rel > 0 ? 1 : -1
    const weight = obj instanceof THREE.Mesh ? 3 : 2
    if (isFront && !isRear) nameScore += dir * weight
    else if (isRear && !isFront) nameScore -= dir * weight
  })
  if (Math.abs(nameScore) >= 2) {
    frontScore += Math.max(-40, Math.min(40, nameScore * 3))
    reasons.push('named parts')
  }

  // Signal 3: Vertex cross-section profile (works even on single merged meshes with zero part names!)
  if (axisLen > 0.1 && Math.abs(frontScore) < 60) {
    const posMinCross = { v: Infinity },
      posMaxCross = { v: -Infinity },
      negMinCross = { v: Infinity },
      negMaxCross = { v: -Infinity }
    let posSamples = 0,
      negSamples = 0
    let posUpperCount = 0,
      negUpperCount = 0
    let posMaxY = -Infinity,
      negMaxY = -Infinity
    const posThresh = axisCenter + axisLen * 0.2
    const negThresh = axisCenter - axisLen * 0.2
    const midY = _tmpBox.min.y + sceneSize.y * 0.55

    gltfScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || HELPER_RE.test(obj.name)) return
      const posAttr = obj.geometry?.getAttribute?.('position')
      if (!posAttr || posAttr.count === 0) return
      computeRelativeMatrix(obj, gltfScene, _tmpMat4)
      const stride = Math.max(1, Math.floor(posAttr.count / 1200))
      for (let i = 0; i < posAttr.count; i += stride) {
        _tmpVtx.fromBufferAttribute(posAttr, i).applyMatrix4(_tmpMat4)
        const a = axisCoord(_tmpVtx)
        const c = crossCoord(_tmpVtx)
        if (a >= posThresh) {
          posSamples++
          if (c < posMinCross.v) posMinCross.v = c
          if (c > posMaxCross.v) posMaxCross.v = c
          if (_tmpVtx.y >= midY) posUpperCount++
          if (_tmpVtx.y > posMaxY) posMaxY = _tmpVtx.y
        } else if (a <= negThresh) {
          negSamples++
          if (c < negMinCross.v) negMinCross.v = c
          if (c > negMaxCross.v) negMaxCross.v = c
          if (_tmpVtx.y >= midY) negUpperCount++
          if (_tmpVtx.y > negMaxY) negMaxY = _tmpVtx.y
        }
      }
    })

    if (posSamples >= 4 && negSamples >= 4) {
      const posWidth = posMaxCross.v - posMinCross.v
      const negWidth = negMaxCross.v - negMinCross.v
      const posUpperRatio = posUpperCount / posSamples
      const negUpperRatio = negUpperCount / negSamples

      if (profile.archetype === 'auto') {
        // Auto-rickshaw nose is narrower & has less upper cabin mass than the wide boxy passenger rear
        const widthDiff = negWidth - posWidth // >0 means +end is narrower (front!)
        if (Math.abs(widthDiff) > sceneSize.y * 0.04) {
          frontScore += widthDiff > 0 ? 35 : -35
          reasons.push('tapered auto nose')
        }
        const upperDiff = negUpperRatio - posUpperRatio // >0 means +end has open nose vs full rear canopy
        if (Math.abs(upperDiff) > 0.08) {
          frontScore += upperDiff > 0 ? 18 : -18
          reasons.push('auto canopy profile')
        }
      } else if (profile.archetype === 'scooter' || profile.archetype === 'motorcycle') {
        // Front fork/handlebar/visor end tends to sit higher than the rear seat/fender tail
        const hDiff = posMaxY - negMaxY
        if (Math.abs(hDiff) > sceneSize.y * 0.05) {
          frontScore += hDiff > 0 ? 22 : -22
          reasons.push('handlebar height profile')
        }
      } else if (profile.archetype === 'truck') {
        // Truck cab tends to carry more upper-half height than a flatbed/lower cargo rear
        const hDiff = posMaxY - negMaxY
        if (Math.abs(hDiff) > sceneSize.y * 0.06) {
          frontScore += hDiff > 0 ? 16 : -16
          reasons.push('cab height profile')
        }
      }
    }
  }

  // Signal 4: Default to +axis if symmetrical/ambiguous
  const frontSign: 1 | -1 = frontScore < -5 ? -1 : 1
  if (reasons.length === 0) reasons.push(axisReason)

  // Three.js right-handed rotation.y mapping to align front to +Z:
  //   axis='z', +1 -> 0°   |  axis='z', -1 -> 180°
  //   axis='x', +1 -> -90° |  axis='x', -1 -> +90°
  let yawDeg = 0
  if (axis === 'z') yawDeg = frontSign === 1 ? 0 : 180
  else yawDeg = frontSign === 1 ? -90 : 90

  return { yawDeg, reason: reasons.join(', ') }
}

/** Computes category-proportional driver & passenger seating anchors in root local space. */
function computeSuggestedSeats(
  profile: VehicleFitProfile,
  dimensionsM: [number, number, number],
): { driver: SeatAnchorOverride; passenger: SeatAnchorOverride } {
  const [w, h, l] = dimensionsM
  const width = w > 0.2 ? w : profile.maxWidthM * 0.7
  const height = h > 0.2 ? h : profile.maxHeightM * 0.75
  const length = l > 0.2 ? l : profile.targetLengthM
  const d = profile.driverSeatRatio
  const p = profile.passengerSeatRatio
  return {
    driver: {
      x: Number((width * d.xRatio).toFixed(2)),
      y: Number((height * d.yRatio).toFixed(2)),
      z: Number((length * d.zRatio).toFixed(2)),
      scale: d.scale,
    },
    passenger: {
      x: Number((width * p.xRatio).toFixed(2)),
      y: Number((height * p.yRatio).toFixed(2)),
      z: Number((length * p.zRatio).toFixed(2)),
      scale: p.scale,
    },
  }
}

/**
 * Safely wraps detected wheel nodes inside steerPivot -> spinPivot directly inside
 * each wheel node's existing parent so the original GLB hierarchy & materials remain intact.
 * Runs in clean local space with root unattached, and excludes giant misnamed body meshes.
 */
function buildWheelRigs(gltfScene: THREE.Group, bodySize: THREE.Vector3): ExternalWheelRig[] {
  gltfScene.updateMatrixWorld(true)
  const candidates: THREE.Object3D[] = []
  gltfScene.traverse((obj) => {
    if (obj === gltfScene) return
    if (obj instanceof THREE.SkinnedMesh) return // never detach skinned bones/meshes from skeleton
    if (!isWheelCandidateName(obj.name)) return
    let hasMesh = obj instanceof THREE.Mesh
    if (!hasMesh) {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) hasMesh = true
      })
    }
    if (!hasMesh) return
    candidates.push(obj)
  })

  // Keep only the outermost matching wheel node in each branch (avoid double-wrapping tire + rim)
  const candidateSet = new Set(candidates)
  const topCandidates = candidates.filter((node) => {
    let p = node.parent
    while (p) {
      if (candidateSet.has(p)) return false
      p = p.parent
    }
    return true
  })

  const rigs: ExternalWheelRig[] = []
  const maxAllowedH = bodySize.y > 0.05 ? bodySize.y * 0.78 : Infinity
  const maxAllowedLen = Math.max(bodySize.x, bodySize.z) > 0.05 ? Math.max(bodySize.x, bodySize.z) * 0.58 : Infinity

  for (const wheelObj of topCandidates) {
    const parent = wheelObj.parent
    if (!parent) continue

    parent.updateMatrixWorld(true)
    wheelObj.updateMatrixWorld(true)

    computeLocalBounds(wheelObj, gltfScene, _tmpBox)
    if (_tmpBox.isEmpty()) continue
    _tmpBox.getSize(_tmpSize)
    const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z)
    // Skip tiny bolts/caps AND giant misnamed chassis/fender groups
    if (maxDim < 0.04 || _tmpSize.y < 0.04) continue
    if (_tmpSize.y > maxAllowedH || _tmpSize.z > maxAllowedLen || _tmpSize.x > maxAllowedLen) continue

    // Compute exact wheel center in `parent`'s local coordinate frame
    computeLocalBounds(wheelObj, parent, _tmpBox)
    _tmpBox.getCenter(_tmpCenter)
    const localCenter = _tmpCenter.clone()

    // Also compute local bounding box of `wheelObj` inside `parent` to preserve exact offset
    _tmpParentMat.copy(parent.matrixWorld)
    _tmpParentInv.copy(_tmpParentMat).invert()

    // Build steer -> spin pivot at exact wheel axle center in parent's frame
    const steerPivot = new THREE.Group()
    steerPivot.name = `${wheelObj.name}_steerPivot`
    steerPivot.position.copy(localCenter)

    const spinPivot = new THREE.Group()
    spinPivot.name = `${wheelObj.name}_spinPivot`
    steerPivot.add(spinPivot)

    parent.add(steerPivot)
    steerPivot.updateMatrixWorld(true)
    // Preserve wheelObj's exact relative transform inside its new pivot (works only because root is unparented here)
    spinPivot.attach(wheelObj)

    const isFrontHint =
      /front|fl|fr|f_l|f_r|steer|avant/i.test(wheelObj.name) &&
      !/rear|back|rl|rr|r_l|r_r/i.test(wheelObj.name)
    rigs.push({
      name: wheelObj.name || `wheel_${rigs.length}`,
      steerPivot,
      spinPivot,
      isFront: isFrontHint,
      radius: Math.max(0.14, _tmpSize.y * 0.5),
      spinRad: 0,
    })
  }

  return rigs
}

interface BakedWheelSliceSpec {
  name: string
  /** Exact wheel center in raw GLB metres (front +Z, ground y = 0). */
  cx: number
  cy: number
  cz: number
  /** Exact circular tyre outer radius (equals cy so bottom sits flush at y = 0.0000). */
  r: number
  /** Exact tyre half-width (total tyre width = 2 * hw). */
  hw: number
  /** Tight surgical cutout cylinder radius (slightly larger than r, never eats mudguard!). */
  cutR: number
  /** Tight surgical cutout half-width (never eats fender/fork/bumper!). */
  cutHW: number
  /** -1 = left side outward face, +1 = right side outward face, 0 = centered dual-sided. */
  sideSign: -1 | 0 | 1
  isFront: boolean
  style: 'auto' | 'scooter' | 'taxi'
}

/**
 * Exact measured axle-cylinder profiles for the three bundled official single-mesh GLBs
 * (front +Z, ground y = 0, metres). Measured directly from raw binary vertex cross-sections
 * so mudguards, forks, wheel arches, and body skirts remain 100% untouched and strictly static.
 */
const BUNDLED_BAKED_WHEEL_SLICES: Record<string, BakedWheelSliceSpec[]> = {
  auto: [
    { name: 'auto_wheel_f',  cx:  0.000, cy: 0.220, cz:  1.072, r: 0.220, hw: 0.080, cutR: 0.228, cutHW: 0.084, sideSign:  0, isFront: true,  style: 'auto' },
    { name: 'auto_wheel_rl', cx: -0.522, cy: 0.242, cz: -0.824, r: 0.242, hw: 0.082, cutR: 0.250, cutHW: 0.086, sideSign: -1, isFront: false, style: 'auto' },
    { name: 'auto_wheel_rr', cx:  0.523, cy: 0.242, cz: -0.825, r: 0.242, hw: 0.082, cutR: 0.250, cutHW: 0.086, sideSign:  1, isFront: false, style: 'auto' },
  ],
  auto2: [
    { name: 'auto2_wheel_f',  cx:  0.085, cy: 0.215, cz:  1.059, r: 0.215, hw: 0.068, cutR: 0.232, cutHW: 0.082, sideSign:  0, isFront: true,  style: 'auto' },
    { name: 'auto2_wheel_rl', cx: -0.403, cy: 0.228, cz: -0.933, r: 0.228, hw: 0.075, cutR: 0.242, cutHW: 0.086, sideSign: -1, isFront: false, style: 'auto' },
    { name: 'auto2_wheel_rr', cx:  0.425, cy: 0.228, cz: -0.977, r: 0.228, hw: 0.075, cutR: 0.242, cutHW: 0.086, sideSign:  1, isFront: false, style: 'auto' },
  ],
  scooter: [
    { name: 'scooter_wheel_f', cx: 0.000, cy: 0.212, cz:  0.692, r: 0.212, hw: 0.048, cutR: 0.220, cutHW: 0.052, sideSign: 0, isFront: true,  style: 'scooter' },
    { name: 'scooter_wheel_r', cx: 0.000, cy: 0.212, cz: -0.654, r: 0.212, hw: 0.048, cutR: 0.220, cutHW: 0.052, sideSign: 0, isFront: false, style: 'scooter' },
  ],
  modern: [
    { name: 'prime_wheel_fl', cx: -0.738, cy: 0.312, cz:  1.250, r: 0.312, hw: 0.092, cutR: 0.322, cutHW: 0.096, sideSign: -1, isFront: true,  style: 'taxi' },
    { name: 'prime_wheel_fr', cx:  0.739, cy: 0.312, cz:  1.250, r: 0.312, hw: 0.092, cutR: 0.322, cutHW: 0.096, sideSign:  1, isFront: true,  style: 'taxi' },
    { name: 'prime_wheel_rl', cx: -0.739, cy: 0.312, cz: -1.190, r: 0.312, hw: 0.090, cutR: 0.322, cutHW: 0.094, sideSign: -1, isFront: false, style: 'taxi' },
    { name: 'prime_wheel_rr', cx:  0.740, cy: 0.312, cz: -1.190, r: 0.312, hw: 0.090, cutR: 0.322, cutHW: 0.094, sideSign:  1, isFront: false, style: 'taxi' },
  ],
  taxi: [
    { name: 'taxi_wheel_fl', cx: -0.738, cy: 0.312, cz:  1.250, r: 0.312, hw: 0.092, cutR: 0.322, cutHW: 0.096, sideSign: -1, isFront: true,  style: 'taxi' },
    { name: 'taxi_wheel_fr', cx:  0.739, cy: 0.312, cz:  1.250, r: 0.312, hw: 0.092, cutR: 0.322, cutHW: 0.096, sideSign:  1, isFront: true,  style: 'taxi' },
    { name: 'taxi_wheel_rl', cx: -0.739, cy: 0.312, cz: -1.190, r: 0.312, hw: 0.090, cutR: 0.322, cutHW: 0.094, sideSign: -1, isFront: false, style: 'taxi' },
    { name: 'taxi_wheel_rr', cx:  0.740, cy: 0.312, cz: -1.190, r: 0.312, hw: 0.090, cutR: 0.322, cutHW: 0.094, sideSign:  1, isFront: false, style: 'taxi' },
  ],
}

// Shared zero-shader PBR wheel materials (reused across player, AI traffic & parked vehicles!)
let _sharedTyreMat: THREE.MeshStandardMaterial | null = null
let _sharedTreadMat: THREE.MeshStandardMaterial | null = null
let _sharedBrakeMat: THREE.MeshStandardMaterial | null = null
let _sharedLugMat: THREE.MeshStandardMaterial | null = null
const _sharedRimMats: Record<'auto' | 'scooter' | 'taxi', THREE.MeshStandardMaterial | null> = {
  auto: null,
  scooter: null,
  taxi: null,
}

function getSharedWheelMaterials(style: 'auto' | 'scooter' | 'taxi') {
  if (!_sharedTyreMat) {
    _sharedTyreMat = new THREE.MeshStandardMaterial({
      color: '#1b1f24',
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  }
  if (!_sharedTreadMat) {
    _sharedTreadMat = new THREE.MeshStandardMaterial({
      color: '#2c323a',
      roughness: 0.82,
      metalness: 0.06,
      side: THREE.DoubleSide,
    })
  }
  if (!_sharedBrakeMat) {
    _sharedBrakeMat = new THREE.MeshStandardMaterial({
      color: '#464d56',
      roughness: 0.52,
      metalness: 0.65,
      side: THREE.DoubleSide,
    })
  }
  if (!_sharedLugMat) {
    _sharedLugMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.24,
      metalness: 0.88,
      side: THREE.DoubleSide,
    })
  }
  if (!_sharedRimMats[style]) {
    _sharedRimMats[style] =
      style === 'taxi'
        ? new THREE.MeshStandardMaterial({
            color: '#d2d8e0',
            roughness: 0.26,
            metalness: 0.82,
            side: THREE.DoubleSide,
          })
        : style === 'scooter'
          ? new THREE.MeshStandardMaterial({
              color: '#9aa4b2',
              roughness: 0.32,
              metalness: 0.72,
              side: THREE.DoubleSide,
            })
          : new THREE.MeshStandardMaterial({
              color: '#c9d1da',
              roughness: 0.36,
              metalness: 0.65,
              side: THREE.DoubleSide,
            })
  }
  return {
    tyreMat: _sharedTyreMat,
    treadMat: _sharedTreadMat,
    brakeMat: _sharedBrakeMat,
    lugMat: _sharedLugMat,
    rimMat: _sharedRimMats[style]!,
  }
}

/**
 * Builds a mathematically circular, wobble-free, realistic automotive wheel assembly
 * centered precisely at local (0, 0, 0) with spin axis along local +X.
 * Outer rubber radius equals `radius` EXACTLY so `minY = -radius` touches ground flush at y = 0.
 */
export function createRealisticCircularWheelAssembly(
  style: 'auto' | 'scooter' | 'taxi',
  radius: number,
  halfWidth: number,
  sideSign: -1 | 0 | 1,
): THREE.Group {
  const { tyreMat, treadMat, brakeMat, lugMat, rimMat } = getSharedWheelMaterials(style)
  const wheelGroup = new THREE.Group()
  wheelGroup.name = `circular_wheel_${style}`

  const rimR = radius * (style === 'taxi' ? 0.61 : style === 'scooter' ? 0.56 : 0.52)
  const hw = Math.max(0.035, halfWidth)

  // 1. Rounded radial tyre profile revolved around Y then rotated so spin axis = X
  const shoulderR = radius * 0.965
  const bulgeHW = hw * 1.01
  const treadHW = hw * 0.82
  const tyrePts = [
    new THREE.Vector2(rimR * 0.97, -hw * 0.86),
    new THREE.Vector2(rimR + (radius - rimR) * 0.42, -bulgeHW),
    new THREE.Vector2(shoulderR, -hw * 0.92),
    new THREE.Vector2(radius, -treadHW),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, treadHW),
    new THREE.Vector2(shoulderR, hw * 0.92),
    new THREE.Vector2(rimR + (radius - rimR) * 0.42, bulgeHW),
    new THREE.Vector2(rimR * 0.97, hw * 0.86),
  ]
  const tyreGeo = new THREE.LatheGeometry(tyrePts, 32)
  tyreGeo.rotateZ(Math.PI / 2)
  tyreGeo.computeVertexNormals()

  // Group identical-material parts and merge into 5 crisp draw calls (down from up to 48 per wheel!)
  // Zero visual or dimensional loss — identical 32-seg lathe profile, tread ribs, spokes, lugs & PBR materials.
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const _m = new THREE.Matrix4()
  const _q = new THREE.Quaternion()
  const _e = new THREE.Euler()
  const _p = new THREE.Vector3()
  const _s = new THREE.Vector3(1, 1, 1)
  const pushPart = (
    src: THREE.BufferGeometry,
    mat: THREE.Material,
    px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const g = src.index ? src.toNonIndexed() : src.clone()
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    // Keep only position + normal so mergeGeometries attributes always match cleanly
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
    }
    if (px !== 0 || py !== 0 || pz !== 0 || rx !== 0 || ry !== 0 || rz !== 0) {
      _e.set(rx, ry, rz)
      _q.setFromEuler(_e)
      _p.set(px, py, pz)
      _m.compose(_p, _q, _s)
      g.applyMatrix4(_m)
    }
    let arr = buckets.get(mat)
    if (!arr) {
      arr = []
      buckets.set(mat, arr)
    }
    arr.push(g)
  }

  pushPart(tyreGeo, tyreMat)
  tyreGeo.dispose()

  // 2. Subtle high-contrast shoulder tread blocks (strictly within outer radius for exact circularity!)
  const ribCount = style === 'taxi' ? 12 : 8
  const ribGeo = new THREE.BoxGeometry(hw * 1.72, radius * 0.052, radius * 0.024)
  const ribR = radius * 0.978
  for (let i = 0; i < ribCount; i++) {
    const ang = (i / ribCount) * Math.PI * 2
    pushPart(ribGeo, treadMat, 0, Math.sin(ang) * ribR, Math.cos(ang) * ribR, -ang, 0, 0)
  }
  ribGeo.dispose()

  // 3. Solid inner barrel & brake drum/disc so wheels never show gaps from low angles
  const barrelGeo = new THREE.CylinderGeometry(rimR * 0.985, rimR * 0.985, hw * 1.68, 24)
  barrelGeo.rotateZ(Math.PI / 2)
  pushPart(barrelGeo, brakeMat)
  barrelGeo.dispose()

  // Helper to build one detailed alloy/steel wheel face facing along +1 or -1 X
  const addWheelFace = (dir: -1 | 1) => {
    const faceX = dir * hw * 0.82

    // Outer metallic rim lip ring
    const lipGeo = new THREE.TorusGeometry(rimR * 0.96, radius * 0.042, 10, 28)
    lipGeo.rotateY(Math.PI / 2)
    pushPart(lipGeo, rimMat, faceX, 0, 0)
    lipGeo.dispose()

    // Center hub cap
    const hubR = rimR * (style === 'taxi' ? 0.28 : 0.34)
    const hubGeo = new THREE.CylinderGeometry(hubR, hubR * 1.06, hw * 0.26, 16)
    hubGeo.rotateZ(Math.PI / 2)
    pushPart(hubGeo, rimMat, faceX - dir * hw * 0.06, 0, 0)
    hubGeo.dispose()

    // Spokes (crisp 5-twin-spoke alloy on taxi, 5-spoke on scooter, pressed steel dish + bolts on auto)
    const spokeCount = style === 'taxi' ? 5 : style === 'scooter' ? 5 : 4
    const spokeLen = rimR * 0.72
    const spokeGeo = new THREE.BoxGeometry(
      hw * 0.14,
      spokeLen,
      radius * (style === 'auto' ? 0.14 : style === 'scooter' ? 0.08 : 0.062),
    )
    for (let s = 0; s < spokeCount; s++) {
      const a = (s / spokeCount) * Math.PI * 2
      if (style === 'taxi') {
        for (const spread of [-0.14, 0.14]) {
          const sa = a + spread
          pushPart(
            spokeGeo,
            rimMat,
            faceX - dir * hw * 0.04,
            Math.sin(sa) * (rimR * 0.54),
            Math.cos(sa) * (rimR * 0.54),
            Math.PI / 2 - sa,
            0,
            0,
          )
        }
      } else {
        pushPart(
          spokeGeo,
          rimMat,
          faceX - dir * hw * 0.04,
          Math.sin(a) * (rimR * 0.5),
          Math.cos(a) * (rimR * 0.5),
          Math.PI / 2 - a,
          0,
          0,
        )
      }
    }
    spokeGeo.dispose()

    // Bright chrome lug nuts (4 bolts around hub give crystal-clear spin readability!)
    const lugR = hubR * 0.72
    const lugGeo = new THREE.CylinderGeometry(radius * 0.025, radius * 0.025, hw * 0.18, 8)
    lugGeo.rotateZ(Math.PI / 2)
    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2
      pushPart(lugGeo, lugMat, faceX + dir * hw * 0.06, Math.sin(ba) * lugR, Math.cos(ba) * lugR)
    }
    lugGeo.dispose()

    // Single subtle bright valve/balance marker on rim edge so rotation direction reads effortlessly!
    const markGeo = new THREE.BoxGeometry(hw * 0.16, radius * 0.06, radius * 0.06)
    pushPart(markGeo, lugMat, faceX + dir * hw * 0.04, rimR * 0.88, 0)
    markGeo.dispose()
  }

  if (sideSign === 0) {
    addWheelFace(-1)
    addWheelFace(1)
  } else {
    addWheelFace(sideSign)
  }

  const nameMap = new Map<THREE.Material, string>([
    [tyreMat, 'tyre_rubber'],
    [treadMat, 'tyre_tread'],
    [brakeMat, 'brake_barrel'],
    [rimMat, 'wheel_rim'],
    [lugMat, 'wheel_lugs'],
  ])
  for (const [mat, geos] of buckets) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false)
    if (geos.length > 1) {
      for (const g of geos) g.dispose()
    }
    if (!merged) continue
    merged.computeBoundingBox()
    merged.computeBoundingSphere()
    const m = new THREE.Mesh(merged, mat)
    m.name = nameMap.get(mat) ?? 'wheel_part'
    m.frustumCulled = true
    wheelGroup.add(m)
  }

  // Ensure exact ground contact metadata (minY === -radius, maxY === +radius)
  wheelGroup.userData.radius = radius
  return wheelGroup
}

function buildSubGeometryFromTris(
  srcGeo: THREE.BufferGeometry,
  triIndices: number[],
  originX: number,
  originY: number,
  originZ: number,
): THREE.BufferGeometry {
  const srcIndex = srcGeo.index
  const pos = srcGeo.getAttribute('position')
  const norm = srcGeo.getAttribute('normal')
  const uv = srcGeo.getAttribute('uv')
  const uv1 = srcGeo.getAttribute('uv1')
  const color = srcGeo.getAttribute('color')
  const colorSize = color ? color.itemSize : 0
  const nVerts = triIndices.length * 3

  const outPos = new Float32Array(nVerts * 3)
  const outNorm = norm ? new Float32Array(nVerts * 3) : null
  const outUv = uv ? new Float32Array(nVerts * 2) : null
  const outUv1 = uv1 ? new Float32Array(nVerts * 2) : null
  const outColor = color && (colorSize === 3 || colorSize === 4) ? new Float32Array(nVerts * colorSize) : null

  for (let t = 0; t < triIndices.length; t++) {
    const tri = triIndices[t]
    for (let k = 0; k < 3; k++) {
      const vi = srcIndex ? srcIndex.getX(tri * 3 + k) : tri * 3 + k
      const dst = t * 3 + k
      outPos[dst * 3] = pos.getX(vi) - originX
      outPos[dst * 3 + 1] = pos.getY(vi) - originY
      outPos[dst * 3 + 2] = pos.getZ(vi) - originZ
      if (outNorm && norm) {
        outNorm[dst * 3] = norm.getX(vi)
        outNorm[dst * 3 + 1] = norm.getY(vi)
        outNorm[dst * 3 + 2] = norm.getZ(vi)
      }
      if (outUv && uv) {
        outUv[dst * 2] = uv.getX(vi)
        outUv[dst * 2 + 1] = uv.getY(vi)
      }
      if (outUv1 && uv1) {
        outUv1[dst * 2] = uv1.getX(vi)
        outUv1[dst * 2 + 1] = uv1.getY(vi)
      }
      if (outColor && color) {
        outColor[dst * colorSize] = color.getX(vi)
        outColor[dst * colorSize + 1] = color.getY(vi)
        outColor[dst * colorSize + 2] = color.getZ(vi)
        if (colorSize === 4) outColor[dst * colorSize + 3] = color.getW(vi)
      }
    }
  }

  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3))
  if (outNorm) out.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3))
  else out.computeVertexNormals()
  if (outUv) out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2))
  if (outUv1) out.setAttribute('uv1', new THREE.BufferAttribute(outUv1, 2))
  if (outColor) out.setAttribute('color', new THREE.BufferAttribute(outColor, colorSize))
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

/**
 * Removes ONLY the deformed/fused baked tyre triangles inside each exact tight axle cylinder
 * from the original single-mesh GLB (leaving mudguards, forks, fenders, bumpers, glass,
 * lights, textures & chassis 100% intact and strictly static), then mounts a mathematically
 * circular, realistic lathe-profiled tyre + alloy/steel rim + spoke wheel assembly inside
 * independent `steerPivot -> spinPivot` pivots centered exactly at `(cx, cy, cz)`.
 */
function separateBakedWheelsFromMergedMesh(
  gltfScene: THREE.Group,
  cfg: ExternalVehicleModelConfig,
): { wheels: ExternalWheelRig[]; handlebarRig: ExternalHandlebarRig | null } {
  const isOfficialUrl =
    cfg.sourceKind === 'url' &&
    (cfg.sourceRef.endsWith('/auto.glb') ||
      cfg.sourceRef.endsWith('/auto2.glb') ||
      cfg.sourceRef.endsWith('/scooter.glb') ||
      cfg.sourceRef.endsWith('/taxi.glb'))
  let specKey = cfg.vehicleId
  if (cfg.sourceRef.endsWith('/auto2.glb')) specKey = 'auto2'
  else if (cfg.sourceRef.endsWith('/auto.glb')) specKey = 'auto'
  else if (cfg.sourceRef.endsWith('/scooter.glb')) specKey = 'scooter'
  else if (cfg.sourceRef.endsWith('/taxi.glb')) specKey = 'modern'

  const slices = BUNDLED_BAKED_WHEEL_SLICES[specKey]
  if (!slices || slices.length === 0) return { wheels: [], handlebarRig: null }

  const meshes: THREE.Mesh[] = []
  gltfScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !HELPER_RE.test(obj.name)) meshes.push(obj)
  })
  // Allow single-mesh GLBs (auto, scooter, taxi) OR multi-primitive auto2 (body + transparent glass)
  if (meshes.length === 0) return { wheels: [], handlebarRig: null }
  if (specKey !== 'auto2' && meshes.length !== 1) return { wheels: [], handlebarRig: null }
  let srcMesh = meshes[0]
  if (meshes.length > 1) {
    let bestCount = -1
    for (const m of meshes) {
      const mMat = Array.isArray(m.material) ? m.material[0] : m.material
      const matLabel = `${m.name} ${mMat?.name || ''}`
      if (GLASS_RE.test(matLabel)) continue
      const pAttr = (m.geometry as THREE.BufferGeometry | undefined)?.getAttribute('position')
      if (pAttr && pAttr.count > bestCount) {
        bestCount = pAttr.count
        srcMesh = m
      }
    }
  }
  const srcGeo = srcMesh.geometry as THREE.BufferGeometry | undefined
  if (!srcGeo) return { wheels: [], handlebarRig: null }
  const pos = srcGeo.getAttribute('position')
  const col = srcGeo.getAttribute('color')
  if (!pos || pos.count < 100) return { wheels: [], handlebarRig: null }

  // Transform mesh vertices into gltfScene space so quantized node transforms (scale/translation) align exactly with slices
  const meshToScene = computeRelativeMatrix(srcMesh, gltfScene, new THREE.Matrix4())
  const _p0 = new THREE.Vector3()
  const _p1 = new THREE.Vector3()
  const _p2 = new THREE.Vector3()
  const sceneBb = new THREE.Box3()
  if (!srcGeo.boundingBox) srcGeo.computeBoundingBox()
  if (!srcGeo.boundingBox) return { wheels: [], handlebarRig: null }
  sceneBb.copy(srcGeo.boundingBox).applyMatrix4(meshToScene)
  const size = sceneBb.getSize(new THREE.Vector3())
  const expectLen = specKey === 'auto' || specKey === 'auto2' ? 2.64 : specKey === 'scooter' ? 1.8 : 4.0
  if (!isOfficialUrl && (size.z < expectLen * 0.72 || size.z > expectLen * 1.32)) return { wheels: [], handlebarRig: null }
  if (size.z < expectLen * 0.7 || size.z > expectLen * 1.35 || Math.abs(sceneBb.min.y) > 0.2) return { wheels: [], handlebarRig: null }

  const triCount = srcGeo.index ? Math.floor(srcGeo.index.count / 3) : Math.floor(pos.count / 3)
  const bodyTris: number[] = []
  const handlebarTris: number[] = []
  const removedCounts = slices.map(() => 0)
  const extractAuto2Handlebar = specKey === 'auto2'

  const isOrangeVert = (vi: number): boolean => {
    if (!col) return false
    const r = col.getX(vi)
    const g = col.getY(vi)
    const b = col.getZ(vi)
    return r > 0.3 && r > g * 1.45 && r > b * 2.0
  }
  // Measured directly from auto2.glb quantized cross-sections (2 cm clean air gap behind handlebar at Z=0.63..0.65)
  const isAuto2HandlebarVert = (x: number, y: number, z: number): boolean => {
    if (z < 0.46 || z > 0.632 || Math.abs(x) > 0.47) return false
    if (Math.abs(x) > 0.14) return y >= 1.135 && y <= 1.31
    return y >= 1.14 && y <= 1.31 && z <= 0.625
  }

  const idx = srcGeo.index
  for (let f = 0; f < triCount; f++) {
    const i0 = idx ? idx.getX(f * 3) : f * 3
    const i1 = idx ? idx.getX(f * 3 + 1) : f * 3 + 1
    const i2 = idx ? idx.getX(f * 3 + 2) : f * 3 + 2
    _p0.set(pos.getX(i0), pos.getY(i0), pos.getZ(i0)).applyMatrix4(meshToScene)
    _p1.set(pos.getX(i1), pos.getY(i1), pos.getZ(i1)).applyMatrix4(meshToScene)
    _p2.set(pos.getX(i2), pos.getY(i2), pos.getZ(i2)).applyMatrix4(meshToScene)
    const x0 = _p0.x, y0 = _p0.y, z0 = _p0.z
    const x1 = _p1.x, y1 = _p1.y, z1 = _p1.z
    const x2 = _p2.x, y2 = _p2.y, z2 = _p2.z
    const tx = (x0 + x1 + x2) / 3
    const ty = (y0 + y1 + y2) / 3
    const tz = (z0 + z1 + z2) / 3

    let insideTyre = false
    for (let wi = 0; wi < slices.length; wi++) {
      const s = slices[wi]
      // Strictly cut ONLY triangles whose centroid AND all 3 vertices sit inside the exact tight tyre cylinder!
      // This prevents ripping ANY connected mudguard, fender lip, fork leg, exhaust, or body panel!
      if (
        Math.abs(tx - s.cx) <= s.cutHW &&
        Math.abs(x0 - s.cx) <= s.cutHW * 1.08 &&
        Math.abs(x1 - s.cx) <= s.cutHW * 1.08 &&
        Math.abs(x2 - s.cx) <= s.cutHW * 1.08 &&
        Math.hypot(ty - s.cy, tz - s.cz) <= s.cutR &&
        Math.hypot(y0 - s.cy, z0 - s.cz) <= s.cutR * 1.06 &&
        Math.hypot(y1 - s.cy, z1 - s.cz) <= s.cutR * 1.06 &&
        Math.hypot(y2 - s.cy, z2 - s.cz) <= s.cutR * 1.06
      ) {
        removedCounts[wi]++
        insideTyre = true
        break
      }
    }

    if (insideTyre) continue

    if (
      extractAuto2Handlebar &&
      isAuto2HandlebarVert(tx, ty, tz) &&
      isAuto2HandlebarVert(x0, y0, z0) &&
      isAuto2HandlebarVert(x1, y1, z1) &&
      isAuto2HandlebarVert(x2, y2, z2) &&
      !isOrangeVert(i0) &&
      !isOrangeVert(i1) &&
      !isOrangeVert(i2)
    ) {
      handlebarTris.push(f)
      continue
    }

    bodyTris.push(f)
  }

  // Require every wheel slot to have actually intersected genuine tyre geometry
  if (removedCounts.some((c) => c < 120)) return { wheels: [], handlebarRig: null }

  // Replace body mesh with strictly static geometry (zero mudguard/chassis rotation!)
  const bodyGeo = buildSubGeometryFromTris(srcGeo, bodyTris, 0, 0, 0)
  srcMesh.geometry = bodyGeo
  srcMesh.name = `${specKey}_chassis_static`
  srcMesh.frustumCulled = false

  // Extract the REAL original auto2.glb handlebar into a dedicated rotating pivot at its stem!
  let handlebarRig: ExternalHandlebarRig | null = null
  if (extractAuto2Handlebar && handlebarTris.length >= 250) {
    const pivX = 0.005
    const pivY = 1.21
    const pivZ = 0.585
    const handlebarGeo = buildSubGeometryFromTris(srcGeo, handlebarTris, 0, 0, 0)
    handlebarGeo.applyMatrix4(meshToScene)
    handlebarGeo.translate(-pivX, -pivY, -pivZ)
    handlebarGeo.computeBoundingBox()
    handlebarGeo.computeBoundingSphere()

    const handlebarMesh = new THREE.Mesh(handlebarGeo, srcMesh.material)
    handlebarMesh.name = 'auto2_original_handlebar_mesh'
    handlebarMesh.castShadow = srcMesh.castShadow
    handlebarMesh.receiveShadow = srcMesh.receiveShadow
    handlebarMesh.frustumCulled = false

    const pivot = new THREE.Group()
    pivot.name = 'auto2_handlebar_steerPivot'
    pivot.position.set(pivX, pivY, pivZ)
    pivot.add(handlebarMesh)
    gltfScene.add(pivot)

    handlebarRig = {
      pivot,
      // Measured directly in auto2.glb gltfScene space: +X is driver's LEFT, -X is driver's RIGHT!
      gripLeftLocal: new THREE.Vector3(0.398 - pivX, 1.233 - pivY, 0.557 - pivZ),
      gripRightLocal: new THREE.Vector3(-0.392 - pivX, 1.201 - pivY, 0.535 - pivZ),
      gripAxisLeftLocal: new THREE.Vector3(1, -0.095, -0.262).normalize(),
      gripAxisRightLocal: new THREE.Vector3(-1, -0.187, -0.164).normalize(),
      // ±0.38 rad (~21.8°) swings outer tips ~0.15 m while staying cleanly clear of front cowl at Z=0.715
      maxTurnRad: 0.38,
      currentAngle: 0,
    }
  }

  // Mount perfectly circular realistic lathe tyres + rims + spokes at exact measured axle centers in gltfScene space
  const rigs: ExternalWheelRig[] = []
  for (let wi = 0; wi < slices.length; wi++) {
    const s = slices[wi]
    const wheelAssembly = createRealisticCircularWheelAssembly(s.style, s.r, s.hw, s.sideSign)
    wheelAssembly.name = `${s.name}_circular_mesh`
    wheelAssembly.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = srcMesh.castShadow
        obj.receiveShadow = srcMesh.receiveShadow
      }
    })

    const steerPivot = new THREE.Group()
    steerPivot.name = `${s.name}_steerPivot`
    steerPivot.position.set(s.cx, s.cy, s.cz)

    const spinPivot = new THREE.Group()
    spinPivot.name = `${s.name}_spinPivot`
    spinPivot.add(wheelAssembly)
    steerPivot.add(spinPivot)
    gltfScene.add(steerPivot)

    rigs.push({
      name: s.name,
      steerPivot,
      spinPivot,
      isFront: s.isFront,
      radius: s.r,
      spinRad: 0,
    })
  }

  srcGeo.dispose()
  return { wheels: rigs, handlebarRig }
}

/**
 * Normalizes a parsed GLTF into a ready-to-drive rig with:
 * - dedicated root -> innerGroup -> gltfScene visual pivot strictly centered at (0, 0, 0)
 * - local-space bounding box normalization (immune to parent world position/rotation!)
 * - preserved hierarchy, materials, textures, skeletons, and embedded animations
 * - repaired third-party GLB visibility (frustum culling, DoubleSide panels, solid alpha)
 * - mobile/desktop anisotropy capping and shadow budget gating
 * - dynamic front-wheel classification based on oriented +Z forward direction
 */
export function buildExternalVehicleRig(
  gltf: GLTF,
  cfg: ExternalVehicleModelConfig,
  byteLength = 0,
): LoadedExternalVehicleRig {
  const mobile = isLikelyMobileDevice()
  const root = new THREE.Group()
  root.name = `ext_vehicle_root_${cfg.vehicleId}`

  const innerGroup = new THREE.Group()
  innerGroup.name = `ext_vehicle_align_${cfg.vehicleId}`

  const gltfScene = gltf.scene
  innerGroup.add(gltfScene)
  root.add(innerGroup)

  const { meshes, triangles } = countSceneMetrics(gltfScene)
  const textures = collectTextureSet(gltfScene)
  const materialsFixed = repairAndOptimizeMaterials(gltfScene, mobile, triangles)

  const fitProfile = getVehicleFitProfile(cfg.vehicleId)

  // Measure unscaled body bounds strictly in local space before wheel pivot wrapping
  computeLocalBounds(gltfScene, gltfScene, _tmpBox)
  const unscaledSize = _tmpBox.isEmpty() ? new THREE.Vector3(2, 1.5, 4) : _tmpBox.getSize(new THREE.Vector3())

  // Detect & rig wheel nodes safely in clean unattached local space.
  // If the GLB is a single merged Tripo3D mesh (like bundled auto.glb, scooter.glb, taxi.glb),
  // surgically split the actual tyre triangles into independent steer/spin wheel pivots!
  let wheels = buildWheelRigs(gltfScene, unscaledSize)
  let handlebarRig: ExternalHandlebarRig | null = null
  if (wheels.length === 0) {
    const split = separateBakedWheelsFromMergedMesh(gltfScene, cfg)
    wheels = split.wheels
    handlebarRig = split.handlebarRig
  }

  // Automatically detect front direction (+Z, -Z, +X, -X) using multi-signal category-aware heuristics
  const autoYaw = autoDetectVehicleYawDeg(gltfScene, wheels, fitProfile)

  const stats: ExternalVehicleModelStats = {
    triangles,
    meshes,
    textures: textures.size,
    wheelsFound: wheels.length,
    frontWheelsFound: 0,
    animations: gltf.animations?.length ?? 0,
    sizeKB: Math.round(byteLength / 1024),
    dimensionsM: [0, 0, 0],
    mobileOptimized: mobile,
    materialsFixed,
    detectedYawDeg: autoYaw.yawDeg,
    detectedYawReason: autoYaw.reason,
    groundSource: 'body',
    fitArchetype: fitProfile.archetype,
  }

  let suggestedDriverSeat: SeatAnchorOverride = computeSuggestedSeats(fitProfile, [0, 0, 0]).driver
  let suggestedPassengerSeat: SeatAnchorOverride = computeSuggestedSeats(fitProfile, [0, 0, 0]).passenger

  const applyTransform = (nextCfg: ExternalVehicleModelConfig) => {
    // 1. Reset innerGroup to clean unscaled rotated state
    const activeYaw = nextCfg.autoAligned === false ? autoYaw.yawDeg : nextCfg.yawOffsetDeg || 0
    innerGroup.position.set(0, 0, 0)
    innerGroup.scale.set(1, 1, 1)
    innerGroup.rotation.set(0, THREE.MathUtils.degToRad(activeYaw), 0)
    innerGroup.updateMatrix()

    // 2. Measure rotated bounds STRICTLY IN `root` LOCAL SPACE (never world space!).
    //    This guarantees the vehicle model stays locked at exact (0,0,0) on the physics body
    //    even when <group ref={car}> is at (x=2400, y=5.2, z=-1800) with any yaw/pitch/roll!
    computeLocalBounds(innerGroup, root, _tmpBox)
    if (_tmpBox.isEmpty()) return
    _tmpBox.getSize(_tmpSize)
    const rawLen = _tmpSize.z > 0.01 ? _tmpSize.z : Math.max(_tmpSize.x, _tmpSize.y, 0.01)
    const targetLen = Math.max(0.8, Math.min(25, Number(nextCfg.targetLengthM) || fitProfile.targetLengthM))
    const mult = Math.max(0.25, Math.min(3.0, Number(nextCfg.scaleMultiplier) || 1.0))
    let s = (targetLen / rawLen) * mult

    // When auto-fitting, enforce category max width/height softly (uniformly) so weird GLBs don't clip lanes
    if (nextCfg.autoAligned === false) {
      if (_tmpSize.x * s > fitProfile.maxWidthM && _tmpSize.x > 0.01) {
        s = Math.min(s, fitProfile.maxWidthM / _tmpSize.x)
      }
      if (_tmpSize.y * s > fitProfile.maxHeightM && _tmpSize.y > 0.01) {
        s = Math.min(s, fitProfile.maxHeightM / _tmpSize.y)
      }
    }

    innerGroup.scale.set(s, s, s)
    innerGroup.updateMatrix()

    // 3. Re-measure scaled bounds strictly in `root` LOCAL SPACE to center X/Z and snap ground Y = 0
    computeLocalBounds(innerGroup, root, _tmpBox)
    if (_tmpBox.isEmpty()) return
    _tmpBox.getCenter(_tmpCenter)
    _tmpBox.getSize(_tmpSize)

    // Prefer wheel-bottom grounding when wheels are present so tires sit cleanly on asphalt
    let groundMinY = _tmpBox.min.y
    let groundSource: 'wheels' | 'body' = 'body'
    if (fitProfile.wheelGroundSnap && wheels.length >= 2) {
      let wheelMinY = Infinity
      for (const w of wheels) {
        computeLocalBounds(w.spinPivot, root, _tmpMeshBox)
        if (!_tmpMeshBox.isEmpty() && _tmpMeshBox.min.y < wheelMinY) {
          wheelMinY = _tmpMeshBox.min.y
        }
      }
      if (Number.isFinite(wheelMinY) && Math.abs(wheelMinY - _tmpBox.min.y) <= _tmpSize.y * 0.35) {
        groundMinY = wheelMinY
        groundSource = 'wheels'
      }
    }
    stats.groundSource = groundSource

    innerGroup.position.set(
      -_tmpCenter.x + (Number(nextCfg.offsetX) || 0),
      -groundMinY + (Number(nextCfg.offsetY) || 0),
      -_tmpCenter.z + (Number(nextCfg.offsetZ) || 0),
    )
    innerGroup.updateMatrix()

    stats.dimensionsM = [
      Number(_tmpSize.x.toFixed(2)),
      Number(_tmpSize.y.toFixed(2)),
      Number(_tmpSize.z.toFixed(2)),
    ]

    const seats = computeSuggestedSeats(fitProfile, stats.dimensionsM)
    suggestedDriverSeat = seats.driver
    suggestedPassengerSeat = seats.passenger

    // 4. Reclassify front vs rear wheels along oriented +Z forward axis in `root` LOCAL SPACE
    //    AND update each wheel's exact scaled tyre radius for circumference-matched rolling!
    let frontCount = 0
    for (const w of wheels) {
      computeLocalBounds(w.spinPivot, root, _tmpMeshBox)
      if (!_tmpMeshBox.isEmpty()) {
        w.radius = Math.max(0.12, (_tmpMeshBox.max.y - _tmpMeshBox.min.y) * 0.5)
      }
      computeRelativeMatrix(w.steerPivot, root, _tmpMat4)
      _tmpNodePos.setFromMatrixPosition(_tmpMat4)
      const byPos = _tmpNodePos.z > _tmpSize.z * 0.06
      const isRearName = /(?:^|[\s_\-.])(rear|back|rl|rr|r_l|r_r|tras|arr)(?:[\s_\-.\d]|$)/i.test(w.name)
      const isFrontName = /(?:^|[\s_\-.])(front|avant|fl|fr|f_l|f_r|steer|dian)(?:[\s_\-.\d]|$)/i.test(w.name)
      // Prefer physical +Z position after yaw alignment if it clearly disagrees with generic names
      w.isFront = Math.abs(_tmpNodePos.z) > _tmpSize.z * 0.08 ? byPos : isFrontName ? true : isRearName ? false : byPos
      if (w.isFront) frontCount++
    }
    stats.frontWheelsFound = frontCount
  }

  const autoFitConfig = (baseCfg: ExternalVehicleModelConfig): ExternalVehicleModelConfig => {
    const fitted: ExternalVehicleModelConfig = {
      ...baseCfg,
      yawOffsetDeg: autoYaw.yawDeg,
      detectedYawDeg: autoYaw.yawDeg,
      autoAligned: true,
      targetLengthM: fitProfile.targetLengthM,
      scaleMultiplier: 1.0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      updatedAt: Date.now(),
    }
    applyTransform({ ...fitted, autoAligned: false })
    // Preserve exact aspect-safe fitted length if width/height clamped the scale down
    if (stats.dimensionsM[2] > 0.2) {
      fitted.targetLengthM = stats.dimensionsM[2]
    }
    return fitted
  }

  // If this config hasn't been auto-aligned yet, apply auto-detected orientation + wheel grounding immediately
  applyTransform(cfg.autoAligned === undefined ? { ...cfg, autoAligned: false } : cfg)

  const setWheelState = (steerRad: number, spinRad: number) => {
    const clampedSteer = Math.max(-0.52, Math.min(0.52, steerRad))
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]
      w.spinRad = spinRad
      w.steerPivot.rotation.y = w.isFront ? clampedSteer : 0
      w.spinPivot.rotation.x = spinRad
    }
    if (handlebarRig) {
      const barAngle = Math.max(-handlebarRig.maxTurnRad, Math.min(handlebarRig.maxTurnRad, clampedSteer * 0.88))
      handlebarRig.currentAngle = barAngle
      handlebarRig.pivot.rotation.y = barAngle
    }
  }

  const advanceWheels = (linearSpeedMs: number, steerRad: number, dt: number) => {
    const clampedSteer = Math.max(-0.52, Math.min(0.52, steerRad))
    const moving = Math.abs(linearSpeedMs) >= 0.03 && dt > 0
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]
      w.steerPivot.rotation.y = w.isFront ? clampedSteer : 0
      if (moving) {
        w.spinRad += (linearSpeedMs * dt) / Math.max(0.12, w.radius)
      }
      w.spinPivot.rotation.x = w.spinRad
    }
    if (handlebarRig) {
      const targetBar = Math.max(-handlebarRig.maxTurnRad, Math.min(handlebarRig.maxTurnRad, clampedSteer * 0.88))
      if (dt > 0) {
        const k = 1 - Math.exp(-15 * Math.min(dt, 0.05))
        handlebarRig.currentAngle += (targetBar - handlebarRig.currentAngle) * k
      } else {
        handlebarRig.currentAngle = targetBar
      }
      handlebarRig.pivot.rotation.y = handlebarRig.currentAngle
    }
  }

  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    const matSet = new Set<THREE.Material>()
    const geoSet = new Set<THREE.BufferGeometry>()
    const texSet = collectTextureSet(gltfScene)
    gltfScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      if (obj.geometry instanceof THREE.BufferGeometry) geoSet.add(obj.geometry)
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (m) matSet.add(m)
      }
    })
    const sharedWheelMats = new Set<THREE.Material | null>([
      _sharedTyreMat,
      _sharedTreadMat,
      _sharedBrakeMat,
      _sharedLugMat,
      _sharedRimMats.auto,
      _sharedRimMats.scooter,
      _sharedRimMats.taxi,
    ])
    geoSet.forEach((g) => g.dispose())
    texSet.forEach((t) => t.dispose())
    matSet.forEach((m) => {
      if (!sharedWheelMats.has(m)) m.dispose()
    })
  }

  return {
    root,
    innerGroup,
    gltfScene,
    wheels,
    handlebarRig,
    animations: gltf.animations ?? [],
    stats,
    detectedYawDeg: autoYaw.yawDeg,
    detectedYawReason: autoYaw.reason,
    get suggestedDriverSeat() {
      return suggestedDriverSeat
    },
    get suggestedPassengerSeat() {
      return suggestedPassengerSeat
    },
    applyTransform,
    autoFitConfig,
    setWheelState,
    advanceWheels,
    dispose,
  }
}

const _sharedLoader = new GLTFLoader()

/** Parse a binary GLB ArrayBuffer via Three.js GLTFLoader without creating object URLs. */
export function parseExternalVehicleGlb(
  buffer: ArrayBuffer,
  cfg: ExternalVehicleModelConfig,
): Promise<LoadExternalResult> {
  const valid = validateGlbBuffer(buffer)
  if (!valid.ok) {
    return Promise.resolve({ ok: false, error: valid.error || 'Invalid GLB binary.' })
  }
  return new Promise((resolve) => {
    try {
      _sharedLoader.parse(
        buffer,
        '',
        (gltf) => {
          try {
            const rig = buildExternalVehicleRig(gltf, cfg, buffer.byteLength)
            resolve({ ok: true, rig })
          } catch (err) {
            resolve({
              ok: false,
              error: err instanceof Error ? err.message : 'Failed to normalize GLB scene.',
            })
          }
        },
        (err) => {
          resolve({
            ok: false,
            error: err instanceof Error ? err.message : 'GLTFLoader failed to parse the .glb file.',
          })
        },
      )
    } catch (err) {
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'Unexpected error parsing GLB.',
      })
    }
  })
}

/** Load a GLB file from a relative path (e.g. /models/taxi.glb) or HTTP(S) URL. */
export async function loadExternalVehicleModelFromUrl(
  url: string,
  cfg: ExternalVehicleModelConfig,
  signal?: AbortSignal,
): Promise<LoadExternalResult> {
  const check = validateModelUrl(url)
  if (!check.ok) {
    return { ok: false, error: check.error || 'Invalid model URL.' }
  }
  try {
    const res = await fetch(check.url, { signal })
    if (!res.ok) {
      return { ok: false, error: `Could not load ${check.url} (HTTP ${res.status}).` }
    }
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('text/html')) {
      return { ok: false, error: `Model file not found at ${check.url}. Place your .glb in public/models/.` }
    }
    const buffer = await res.arrayBuffer()
    if (signal?.aborted) {
      return { ok: false, error: 'Load cancelled.' }
    }
    return await parseExternalVehicleGlb(buffer, cfg)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Load cancelled.' }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error loading GLB model.',
    }
  }
}

export type OfficialGlbKind = 'auto' | 'scooter' | 'modern'

export interface OfficialCityGlbTemplate {
  kind: OfficialGlbKind
  url: string
  targetLengthM: number
  rig: LoadedExternalVehicleRig
}

export interface ClonedOfficialWheelRef {
  steerPivot: THREE.Group
  spinPivot: THREE.Group
  isFront: boolean
  radius: number
  spinRad: number
}

export interface ClonedOfficialGlbInstance {
  root: THREE.Group
  wheels: ClonedOfficialWheelRef[]
  dimensionsM: [number, number, number]
}

const OFFICIAL_GLB_SPECS: Record<OfficialGlbKind, { url: string; targetLengthM: number; label: string }> = {
  auto: { url: '/models/auto.glb', targetLengthM: 2.75, label: 'Namma Auto (Official GLB)' },
  scooter: { url: '/models/scooter.glb', targetLengthM: 2.02, label: 'City Scooter (Official GLB)' },
  modern: { url: '/models/taxi.glb', targetLengthM: 4.45, label: 'Executive Prime (Official GLB)' },
}

const _officialTemplateCache = new Map<OfficialGlbKind, Promise<OfficialCityGlbTemplate | null>>()

/**
 * Fetches & parses each official bundled GLB (/models/auto.glb, /models/scooter.glb, /models/taxi.glb)
 * ONCE per session with exact circular wheel separation, shared across player, AI traffic & parked cars.
 */
export function loadOfficialCityGlbTemplate(kind: OfficialGlbKind): Promise<OfficialCityGlbTemplate | null> {
  const cached = _officialTemplateCache.get(kind)
  if (cached) return cached

  const spec = OFFICIAL_GLB_SPECS[kind]
  const cfg: ExternalVehicleModelConfig = {
    vehicleId: kind,
    enabled: true,
    label: spec.label,
    sourceKind: 'url',
    sourceRef: spec.url,
    fileName: spec.url.split('/').pop() || `${kind}.glb`,
    targetLengthM: spec.targetLengthM,
    scaleMultiplier: 1.0,
    yawOffsetDeg: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    hideBuiltInLights: true,
    autoAligned: true,
    detectedYawDeg: 0,
    updatedAt: 0,
  }

  const p = loadExternalVehicleModelFromUrl(spec.url, cfg).then((res) => {
    if (!res.ok) {
      console.warn(`[OfficialGLB] Failed to load ${spec.url}:`, res.error)
      return null
    }
    return {
      kind,
      url: spec.url,
      targetLengthM: spec.targetLengthM,
      rig: res.rig,
    }
  })
  _officialTemplateCache.set(kind, p)
  return p
}

/**
 * Creates a lightweight per-vehicle clone sharing the cached GLB body geometry & PBR textures
 * with independent `steerPivot -> spinPivot` circular wheel groups for independent AI steering/spinning
 * (or stationary wheels on parked vehicles).
 */
export function cloneOfficialCityGlbInstance(template: OfficialCityGlbTemplate): ClonedOfficialGlbInstance {
  const clonedRoot = template.rig.root.clone(true)
  const wheelMetaByName = new Map(
    template.rig.wheels.map((w) => [w.name, { isFront: w.isFront, radius: w.radius }]),
  )
  const wheels: ClonedOfficialWheelRef[] = []

  clonedRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !obj.geometry.boundingSphere) {
        obj.geometry.computeBoundingSphere()
      }
      // Enable frustum culling so off-screen AI/parked meshes are skipped automatically by Three.js
      obj.frustumCulled = true
      // AI & parked copies stay lightweight (skip shadow casting for smooth 60 FPS on Android)
      obj.castShadow = false
      obj.receiveShadow = true
    }
    if (obj instanceof THREE.Group && obj.name.endsWith('_steerPivot')) {
      const baseName = obj.name.slice(0, -'_steerPivot'.length)
      const spinChild = obj.children.find(
        (c): c is THREE.Group => c instanceof THREE.Group && c.name === `${baseName}_spinPivot`,
      )
      const meta = wheelMetaByName.get(baseName)
      if (spinChild && meta) {
        // Reset every clone cleanly to neutral parked state
        obj.rotation.set(0, 0, 0)
        spinChild.rotation.set(0, 0, 0)
        wheels.push({
          steerPivot: obj,
          spinPivot: spinChild,
          isFront: meta.isFront,
          radius: meta.radius,
          spinRad: 0,
        })
      }
    }
  })

  return {
    root: clonedRoot,
    wheels,
    dimensionsM: [...template.rig.stats.dimensionsM] as [number, number, number],
  }
}

