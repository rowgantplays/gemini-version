// ─── Central External GLB Vehicle Model Manager ───
// Loads binary .glb vehicle models via Three.js GLTFLoader, preserves original
// hierarchy/materials/textures/transparency/animations, normalizes scale/orientation/
// ground alignment (minY = 0), rigs front steering + wheel rotation pivots when wheel
// nodes are detected, and optimizes textures/shadows for desktop & Android WebView.

import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  validateGlbBuffer,
  validateModelUrl,
  type ExternalVehicleModelConfig,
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
}

export interface ExternalWheelRig {
  name: string
  steerPivot: THREE.Group
  spinPivot: THREE.Group
  isFront: boolean
}

export interface LoadedExternalVehicleRig {
  root: THREE.Group
  innerGroup: THREE.Group
  gltfScene: THREE.Group
  wheels: ExternalWheelRig[]
  animations: THREE.AnimationClip[]
  stats: ExternalVehicleModelStats
  applyTransform: (cfg: ExternalVehicleModelConfig) => void
  setWheelState: (steerRad: number, spinRad: number) => void
  dispose: () => void
}

export type LoadExternalResult =
  | { ok: true; rig: LoadedExternalVehicleRig }
  | { ok: false; error: string }

const WHEEL_INCLUDE_RE = /(?:^|[\s_\-.])(wheel|wheels|tyre|tire|rim|roda|hub|front_w|rear_w)(?:[\s_\-.\d]|$)|wheel|tyre|tire/i
const WHEEL_EXCLUDE_RE = /brake|caliper|disc|rotor|fender|arch|well|guard|mud|shield|steer|steering|spare|trunk|door|light|lamp|glass|window|seat|dash|mirror|hood|bonnet|bumper|exhaust/i

const MAX_SHADOW_TRIS_DESKTOP = 85000
const MAX_SHADOW_TRIS_MOBILE = 40000

const _tmpBox = new THREE.Box3()
const _tmpSize = new THREE.Vector3()
const _tmpCenter = new THREE.Vector3()
const _tmpWorldPos = new THREE.Vector3()
const _tmpRootInv = new THREE.Matrix4()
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
 * Safely wraps detected wheel nodes inside steerPivot -> spinPivot directly inside
 * each wheel node's existing parent so the original GLB hierarchy & materials remain intact.
 */
function buildWheelRigs(gltfScene: THREE.Group): ExternalWheelRig[] {
  gltfScene.updateMatrixWorld(true)
  const candidates: THREE.Object3D[] = []
  gltfScene.traverse((obj) => {
    if (obj === gltfScene) return
    if (!isWheelCandidateName(obj.name)) return
    // Must contain at least one Mesh underneath (or be a Mesh itself)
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
  for (const wheelObj of topCandidates) {
    const parent = wheelObj.parent
    if (!parent) continue

    parent.updateMatrixWorld(true)
    wheelObj.updateMatrixWorld(true)

    // Measure wheel bounding box in world space, then transform center into parent local space
    _tmpBox.setFromObject(wheelObj)
    if (_tmpBox.isEmpty()) continue
    _tmpBox.getSize(_tmpSize)
    // Skip absurdly wide nodes accidentally named "wheel" (e.g. entire chassis or steering bar)
    const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z)
    if (maxDim < 0.05 || _tmpSize.y < 0.05) continue

    _tmpBox.getCenter(_tmpCenter)
    _tmpParentMat.copy(parent.matrixWorld)
    _tmpParentInv.copy(_tmpParentMat).invert()
    const localCenter = _tmpCenter.clone().applyMatrix4(_tmpParentInv)

    // Build steer -> spin pivot at exact wheel axle center in parent's frame
    const steerPivot = new THREE.Group()
    steerPivot.name = `${wheelObj.name}_steerPivot`
    steerPivot.position.copy(localCenter)

    const spinPivot = new THREE.Group()
    spinPivot.name = `${wheelObj.name}_spinPivot`
    steerPivot.add(spinPivot)

    // Re-parent wheelObj while preserving its exact world transform
    parent.add(steerPivot)
    steerPivot.updateMatrixWorld(true)
    spinPivot.attach(wheelObj)

    const isFrontHint = /front|fl|fr|f_l|f_r|steer|avant/i.test(wheelObj.name) && !/rear|back|rl|rr|r_l|r_r/i.test(wheelObj.name)
    rigs.push({
      name: wheelObj.name || `wheel_${rigs.length}`,
      steerPivot,
      spinPivot,
      isFront: isFrontHint,
    })
  }

  return rigs
}

/**
 * Normalizes a parsed GLTF into a ready-to-drive rig with:
 * - preserved materials, textures, transparency settings, and hierarchy
 * - mobile/desktop anisotropy capping and shadow budget gating
 * - uniform auto-scaling, yaw alignment, centering, and ground snapping (minY = 0)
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

  // Optimize textures/shadows while strictly preserving author materials & transparency
  const { meshes, triangles } = countSceneMetrics(gltfScene)
  const textures = collectTextureSet(gltfScene)
  const maxAniso = mobile ? 4 : 8
  for (const tex of textures) {
    if (tex.anisotropy > maxAniso || tex.anisotropy === 1) {
      tex.anisotropy = maxAniso
    }
  }

  const shadowLimit = mobile ? MAX_SHADOW_TRIS_MOBILE : MAX_SHADOW_TRIS_DESKTOP
  const allowCastShadow = triangles <= shadowLimit
  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = allowCastShadow
    obj.receiveShadow = true
    // Ensure skinned/morph/custom GLB meshes don't randomly vanish when tightly turned
    obj.frustumCulled = true
  })

  // Detect & rig wheel nodes safely
  const wheels = buildWheelRigs(gltfScene)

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
  }

  const applyTransform = (nextCfg: ExternalVehicleModelConfig) => {
    // 1. Reset innerGroup to clean unscaled rotated state
    innerGroup.position.set(0, 0, 0)
    innerGroup.scale.set(1, 1, 1)
    innerGroup.rotation.set(0, THREE.MathUtils.degToRad(nextCfg.yawOffsetDeg || 0), 0)
    root.updateMatrixWorld(true)

    // 2. Measure rotated bounding box to derive uniform scale matching targetLengthM along +Z
    _tmpBox.setFromObject(innerGroup)
    if (_tmpBox.isEmpty()) return
    _tmpBox.getSize(_tmpSize)
    const rawLen = _tmpSize.z > 0.01 ? _tmpSize.z : Math.max(_tmpSize.x, _tmpSize.y, 0.01)
    const targetLen = Math.max(0.8, Math.min(25, Number(nextCfg.targetLengthM) || 4.0))
    const mult = Math.max(0.25, Math.min(3.0, Number(nextCfg.scaleMultiplier) || 1.0))
    const s = (targetLen / rawLen) * mult

    innerGroup.scale.set(s, s, s)
    root.updateMatrixWorld(true)

    // 3. Re-measure scaled bounding box to center X/Z and snap minY flush onto ground (y = 0)
    _tmpBox.setFromObject(innerGroup)
    _tmpBox.getCenter(_tmpCenter)
    _tmpBox.getSize(_tmpSize)

    // Note: subtract root's own world position so centering works even inside Showroom turntable
    const cx = _tmpCenter.x - root.position.x
    const cz = _tmpCenter.z - root.position.z
    const minY = _tmpBox.min.y - root.position.y

    innerGroup.position.set(
      -cx + (Number(nextCfg.offsetX) || 0),
      -minY + (Number(nextCfg.offsetY) || 0),
      -cz + (Number(nextCfg.offsetZ) || 0),
    )
    root.updateMatrixWorld(true)

    stats.dimensionsM = [
      Number(_tmpSize.x.toFixed(2)),
      Number(_tmpSize.y.toFixed(2)),
      Number(_tmpSize.z.toFixed(2)),
    ]

    // 4. Reclassify front vs rear wheels along oriented +Z forward axis in root local space
    _tmpRootInv.copy(root.matrixWorld).invert()
    let frontCount = 0
    for (const w of wheels) {
      w.steerPivot.getWorldPosition(_tmpWorldPos)
      _tmpWorldPos.applyMatrix4(_tmpRootInv)
      // If wheel sits noticeably ahead of vehicle center, treat as front steerable wheel
      const byPos = _tmpWorldPos.z > _tmpSize.z * 0.08
      const isRearName = /(?:^|[\s_\-.])(rear|back|rl|rr|r_l|r_r|tras|arr)(?:[\s_\-.\d]|$)/i.test(w.name)
      const isFrontName = /(?:^|[\s_\-.])(front|avant|fl|fr|f_l|f_r|steer|dian)(?:[\s_\-.\d]|$)/i.test(w.name)
      w.isFront = isFrontName ? true : isRearName ? false : byPos
      if (w.isFront) frontCount++
    }
    stats.frontWheelsFound = frontCount
  }

  applyTransform(cfg)

  const setWheelState = (steerRad: number, spinRad: number) => {
    const clampedSteer = Math.max(-0.52, Math.min(0.52, steerRad))
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i]
      w.steerPivot.rotation.y = w.isFront ? clampedSteer : 0
      w.spinPivot.rotation.x = spinRad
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
    geoSet.forEach((g) => g.dispose())
    texSet.forEach((t) => t.dispose())
    matSet.forEach((m) => m.dispose())
  }

  return {
    root,
    innerGroup,
    gltfScene,
    wheels,
    animations: gltf.animations ?? [],
    stats,
    applyTransform,
    setWheelState,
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
