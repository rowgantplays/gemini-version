import { useEffect, useState } from 'react'
import {
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { VehicleRig } from '../../vehicleModels'
import type { VehicleDef } from '../../catalog'
import type { LightMount, VehicleLightLayout } from '../../vehicleLights'

const _loader = new GLTFLoader()
const _rigCache = new Map<string, Promise<VehicleRig | null>>()
const _resolvedCache = new Map<string, VehicleRig | null>()

function enhanceStaticVehicleMat(raw: Material, isGlass = false): Material {
  if (raw instanceof MeshStandardMaterial) {
    if (isGlass) {
      const glass = new MeshPhysicalMaterial({
        name: raw.name,
        color: raw.color.clone().multiplyScalar(0.45),
        map: raw.map,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: NormalBlending,
        roughness: 0.08,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.4,
        side: FrontSide,
      })
      if (glass.map) glass.map.anisotropy = 8
      return glass
    }
    const phys = new MeshPhysicalMaterial({
      name: raw.name,
      color: raw.color.clone(),
      map: raw.map,
      normalMap: raw.normalMap,
      roughnessMap: raw.roughnessMap,
      metalnessMap: raw.metalnessMap,
      emissive: raw.emissive.clone(),
      emissiveMap: raw.emissiveMap,
      emissiveIntensity: raw.emissiveIntensity,
      vertexColors: raw.vertexColors,
      roughness: Math.min(raw.roughness, 0.36),
      metalness: Math.max(raw.metalness, 0.18),
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
      reflectivity: 0.88,
      envMapIntensity: 1.1,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      alphaTest: 0,
      blending: NormalBlending,
      side: DoubleSide,
    })
    if (phys.map) phys.map.anisotropy = 8
    return phys
  }
  const cloned = raw.clone()
  cloned.transparent = isGlass
  cloned.opacity = isGlass ? 0.42 : 1.0
  cloned.depthWrite = !isGlass
  cloned.side = isGlass ? FrontSide : DoubleSide
  cloned.needsUpdate = true
  return cloned
}

function safeMerge(parts: BufferGeometry[]): BufferGeometry {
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
  if (!merged) throw new Error('Failed to merge external garage GLB geometries')
  return merged
}

/**
 * Lazily load and normalize a static single-mesh vehicle GLB from `/public/models/vehicles/`.
 * Cached globally so each GLB is downloaded & parsed at most once across Showroom and Drive.
 */
export function loadExternalGarageGlb(url: string, targetLength: number, name: string): Promise<VehicleRig | null> {
  const cacheKey = `${url}|${targetLength}`
  const existing = _rigCache.get(cacheKey)
  if (existing) return existing

  const promise = _loader
    .loadAsync(url)
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true)
      const solidParts: BufferGeometry[] = []
      let solidMat: Material | null = null
      const glassParts: BufferGeometry[] = []
      let glassMat: Material | null = null

      gltf.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const rawMat = Array.isArray(o.material) ? o.material[0] : o.material
        const key = `${o.name} ${rawMat?.name || ''}`.toLowerCase()
        const isGlass = /glass|window|windshield|windscreen/.test(key)
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
        if (isGlass) {
          glassParts.push(g)
          if (!glassMat) glassMat = rawMat
        } else {
          solidParts.push(g)
          if (!solidMat) solidMat = rawMat
        }
      })

      if (solidParts.length === 0) {
        console.warn('[ExternalGarageVehicles] No solid meshes found in', url)
        _resolvedCache.set(cacheKey, null)
        return null
      }

      const fullParts = [...solidParts.map((g) => g.clone()), ...glassParts.map((g) => g.clone())]
      const fullGeo = safeMerge(fullParts)
      fullGeo.computeBoundingBox()
      const box = fullGeo.boundingBox!
      const mid = box.getCenter(new Vector3())
      const rawLenZ = Math.max(0.01, box.max.z - box.min.z)
      const s = targetLength / rawLenZ
      const width = (box.max.x - box.min.x) * s
      const height = (box.max.y - box.min.y) * s
      fullGeo.dispose()
      fullParts.forEach((p) => p.dispose())

      const bodyParts: { geo: BufferGeometry; mat: Material }[] = []
      const solidGeo = safeMerge(solidParts)
      solidGeo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
      solidGeo.computeBoundingBox()
      solidGeo.computeBoundingSphere()
      bodyParts.push({ geo: solidGeo, mat: enhanceStaticVehicleMat(solidMat!, false) })

      if (glassParts.length > 0 && glassMat) {
        const glassGeo = safeMerge(glassParts)
        glassGeo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
        glassGeo.computeBoundingBox()
        glassGeo.computeBoundingSphere()
        bodyParts.push({ geo: glassGeo, mat: enhanceStaticVehicleMat(glassMat, true) })
      }

      const rig: VehicleRig = {
        name,
        bodyParts,
        wheels: [],
        length: targetLength,
        width,
        height,
      }
      _resolvedCache.set(cacheKey, rig)
      return rig
    })
    .catch((err) => {
      console.warn('[ExternalGarageVehicles] Failed to load', url, err)
      _resolvedCache.set(cacheKey, null)
      return null
    })

  _rigCache.set(cacheKey, promise)
  return promise
}

export function getCachedExternalGarageRig(url?: string, targetLength?: number): VehicleRig | null {
  if (!url || !targetLength) return null
  return _resolvedCache.get(`${url}|${targetLength}`) ?? null
}

export function useExternalGarageRig(
  url?: string,
  targetLength?: number,
  name = 'Vehicle',
): { rig: VehicleRig | null; loading: boolean } {
  const [state, setState] = useState<{ key: string; rig: VehicleRig | null; loading: boolean }>(() => {
    const key = url && targetLength ? `${url}|${targetLength}` : ''
    if (!key) return { key: '', rig: null, loading: false }
    if (_resolvedCache.has(key)) return { key, rig: _resolvedCache.get(key) ?? null, loading: false }
    return { key, rig: null, loading: true }
  })

  useEffect(() => {
    if (!url || !targetLength) {
      setState({ key: '', rig: null, loading: false })
      return
    }
    const key = `${url}|${targetLength}`
    if (_resolvedCache.has(key)) {
      setState({ key, rig: _resolvedCache.get(key) ?? null, loading: false })
      return
    }
    let cancelled = false
    setState({ key, rig: null, loading: true })
    loadExternalGarageGlb(url, targetLength, name).then((rig) => {
      if (!cancelled) setState({ key, rig, loading: false })
    })
    return () => {
      cancelled = true
    }
  }, [url, targetLength, name])

  const currentKey = url && targetLength ? `${url}|${targetLength}` : ''
  if (!currentKey) return { rig: null, loading: false }
  if (state.key !== currentKey) {
    return { rig: _resolvedCache.get(currentKey) ?? null, loading: !_resolvedCache.has(currentKey) }
  }
  return { rig: state.rig, loading: state.loading }
}

/**
 * Compute authentic per-vehicle real-position lights for external GLB vehicles
 * using each vehicle's real-world dimensions (length/width/height) and category.
 * Vehicle faces +Z: +X is LEFT, -X is RIGHT.
 */
export function buildExternalGarageLightLayout(def: VehicleDef): VehicleLightLayout {
  const hw = def.width * 0.5
  const hl = def.length * 0.5
  const h = def.height

  const mirror = (x: number, y: number, z: number, w: number, lh: number, d: number, yaw = 0): { left: LightMount; right: LightMount } => ({
    left: { x: +Math.abs(x), y, z, w, h: lh, d, yaw: +yaw },
    right: { x: -Math.abs(x), y, z, w, h: lh, d, yaw: -yaw },
  })

  if (def.category === 'bike') {
    const hlY = h * 0.56
    const tlY = h * 0.52
    return {
      headlights: [{ x: 0, y: hlY, z: hl - 0.14, w: 0.14, h: 0.1, d: 0.04 }],
      frontIndicators: mirror(hw * 0.42, hlY - 0.06, hl - 0.22, 0.052, 0.036, 0.028),
      tailBrake: [{ x: 0, y: tlY, z: -hl + 0.08, w: 0.12, h: 0.05, d: 0.028 }],
      reverseLights: [],
      rearIndicators: mirror(hw * 0.36, tlY - 0.02, -hl + 0.12, 0.05, 0.034, 0.024),
      beamOriginZ: hl - 0.08,
      beamSpreadX: 0,
      beamHeightY: hlY,
    }
  }

  if (def.category === 'auto') {
    return {
      headlights: [{ x: 0, y: h * 0.38, z: hl - 0.04, w: 0.16, h: 0.12, d: 0.044 }],
      frontIndicators: mirror(hw * 0.68, h * 0.4, hl - 0.12, 0.08, 0.055, 0.032),
      tailBrake: [
        { x: hw * 0.66, y: h * 0.28, z: -hl + 0.03, w: 0.11, h: 0.075, d: 0.032 },
        { x: -hw * 0.66, y: h * 0.28, z: -hl + 0.03, w: 0.11, h: 0.075, d: 0.032 },
      ],
      reverseLights: [
        { x: hw * 0.42, y: h * 0.28, z: -hl + 0.035, w: 0.075, h: 0.052, d: 0.03 },
        { x: -hw * 0.42, y: h * 0.28, z: -hl + 0.035, w: 0.075, h: 0.052, d: 0.03 },
      ],
      rearIndicators: mirror(hw * 0.82, h * 0.28, -hl + 0.032, 0.08, 0.068, 0.03),
      beamOriginZ: hl + 0.02,
      beamSpreadX: hw * 0.25,
      beamHeightY: h * 0.38,
    }
  }

  const isHeavy = def.category === 'bus'
  const hlY = isHeavy ? Math.min(1.05, h * 0.29) : h * 0.42
  const tlY = isHeavy ? Math.min(1.1, h * 0.31) : h * 0.46
  const lampW = isHeavy ? 0.28 : 0.2
  const lampH = isHeavy ? 0.14 : 0.1
  return {
    headlights: [
      { x: hw * 0.64, y: hlY, z: hl - 0.05, w: lampW, h: lampH, d: 0.05 },
      { x: -hw * 0.64, y: hlY, z: hl - 0.05, w: lampW, h: lampH, d: 0.05 },
    ],
    frontIndicators: mirror(hw * 0.84, hlY, hl - 0.07, isHeavy ? 0.12 : 0.088, isHeavy ? 0.1 : 0.08, 0.04, 0.18),
    tailBrake: [
      { x: hw * 0.64, y: tlY, z: -hl + 0.04, w: lampW, h: lampH, d: 0.046 },
      { x: -hw * 0.64, y: tlY, z: -hl + 0.04, w: lampW, h: lampH, d: 0.046 },
    ],
    reverseLights: [
      { x: hw * 0.4, y: tlY, z: -hl + 0.044, w: isHeavy ? 0.14 : 0.095, h: isHeavy ? 0.1 : 0.072, d: 0.042 },
      { x: -hw * 0.4, y: tlY, z: -hl + 0.044, w: isHeavy ? 0.14 : 0.095, h: isHeavy ? 0.1 : 0.072, d: 0.042 },
    ],
    rearIndicators: mirror(hw * 0.84, tlY, -hl + 0.042, isHeavy ? 0.12 : 0.088, isHeavy ? 0.1 : 0.08, 0.04, -0.14),
    beamOriginZ: hl + 0.04,
    beamSpreadX: hw * 0.64,
    beamHeightY: hlY,
  }
}

export interface ExtWheelMount {
  ox: number
  oy: number
  oz: number
  radius: number
  width: number
  side: -1 | 0 | 1
  flushCap: boolean
  isFront: boolean
}

interface ExtWheelSpec {
  fZ: number // normalized front axle Z / length
  rZ: number // normalized rear axle Z / length
  fX: number // normalized front outer wheel center X / width (0 for bikes/auto front)
  rX: number // normalized rear outer wheel center X / width (0 for bikes)
  radiusM: number // wheel radius in meters (at target catalog length)
  widthM: number // wheel/tyre width in meters
}

/**
 * Per-vehicle wheel specifications measured directly from each GLB's actual
 * vertex bounds in `/public/models/vehicles/*.glb`. Every single vehicle type
 * (scooter, bikes, cargo auto, sedans, SUVs, pickup, food truck, lorry, truck)
 * has its own calibrated axle positions, lateral track width, tyre radius & width.
 */
const EXT_WHEEL_SPECS: Record<string, ExtWheelSpec> = {
  // 2-wheelers (centered front/rear wheels, front steers smoothly)
  'ext-scooter':       { fZ: 0.367, rZ: -0.329, fX: 0,     rX: 0,     radiusM: 0.24, widthM: 0.10 },
  'ext-delivery-bike': { fZ: 0.328, rZ: -0.324, fX: 0,     rX: 0,     radiusM: 0.30, widthM: 0.10 },
  'ext-commuter-bike': { fZ: 0.343, rZ: -0.330, fX: 0,     rX: 0,     radiusM: 0.31, widthM: 0.09 },
  'ext-sport-bike':    { fZ: 0.336, rZ: -0.328, fX: 0,     rX: 0,     radiusM: 0.32, widthM: 0.13 },
  'ext-police-bike':   { fZ: 0.346, rZ: -0.333, fX: 0,     rX: 0,     radiusM: 0.32, widthM: 0.11 },
  // 3-wheeler cargo auto
  'ext-cargo-auto':    { fZ: 0.376, rZ: -0.353, fX: 0,     rX: 0.405, radiusM: 0.25, widthM: 0.11 },
  // Cars, SUVs & pickup (vertex-measured axle centers & track widths)
  'ext-beige-sedan':   { fZ: 0.307, rZ: -0.283, fX: 0.368, rX: 0.368, radiusM: 0.33, widthM: 0.16 },
  'ext-gold-suv':      { fZ: 0.302, rZ: -0.281, fX: 0.378, rX: 0.378, radiusM: 0.38, widthM: 0.18 },
  'ext-offroad-4x4':   { fZ: 0.318, rZ: -0.266, fX: 0.421, rX: 0.421, radiusM: 0.42, widthM: 0.20 },
  'ext-police-car':    { fZ: 0.290, rZ: -0.306, fX: 0.354, rX: 0.354, radiusM: 0.38, widthM: 0.18 },
  'ext-pickup':        { fZ: 0.315, rZ: -0.279, fX: 0.372, rX: 0.372, radiusM: 0.40, widthM: 0.19 },
  // Trucks & commercial vehicles
  'ext-food-truck':    { fZ: 0.323, rZ: -0.254, fX: 0.284, rX: 0.284, radiusM: 0.43, widthM: 0.22 },
  'ext-cargo-lorry':   { fZ: 0.291, rZ: -0.263, fX: 0.342, rX: 0.336, radiusM: 0.48, widthM: 0.24 },
  'ext-indian-truck':  { fZ: 0.282, rZ: -0.300, fX: 0.358, rX: 0.360, radiusM: 0.50, widthM: 0.25 },
}

export function getExternalGarageWheelMounts(def: VehicleDef): ExtWheelMount[] | null {
  if (!def.extGlbUrl) return null
  const spec = EXT_WHEEL_SPECS[def.id]
  const fZ = (spec?.fZ ?? 0.3) * def.length
  const rZ = (spec?.rZ ?? -0.28) * def.length
  const r = spec?.radiusM ?? (def.category === 'bike' ? 0.29 : def.category === 'auto' ? 0.25 : def.category === 'bus' ? 0.46 : 0.35)
  const w = spec?.widthM ?? (def.category === 'bike' ? 0.10 : 0.14)
  // Keep flush cap centered slightly inside wheel arch edge so tyre tread never floats outside body
  if (def.category === 'bike') {
    return [
      { ox: 0, oy: r, oz: fZ, radius: r, width: w, side: 0, flushCap: false, isFront: true },
      { ox: 0, oy: r, oz: rZ, radius: r, width: w, side: 0, flushCap: false, isFront: false },
    ]
  }
  const fX = (spec?.fX ?? 0.42) * def.width
  const rX = (spec?.rX ?? 0.42) * def.width
  if (def.category === 'auto') {
    return [
      { ox: 0, oy: r, oz: fZ, radius: r, width: w, side: 0, flushCap: false, isFront: true },
      { ox: rX, oy: r, oz: rZ, radius: r, width: Math.min(0.11, w), side: 1, flushCap: true, isFront: false },
      { ox: -rX, oy: r, oz: rZ, radius: r, width: Math.min(0.11, w), side: -1, flushCap: true, isFront: false },
    ]
  }
  return [
    { ox: fX, oy: r, oz: fZ, radius: r, width: Math.min(0.14, w), side: 1, flushCap: true, isFront: true },
    { ox: -fX, oy: r, oz: fZ, radius: r, width: Math.min(0.14, w), side: -1, flushCap: true, isFront: true },
    { ox: rX, oy: r, oz: rZ, radius: r, width: Math.min(0.14, w), side: 1, flushCap: true, isFront: false },
    { ox: -rX, oy: r, oz: rZ, radius: r, width: Math.min(0.14, w), side: -1, flushCap: true, isFront: false },
  ]
}

export function getExternalGarageWheelSpec(defId: string): ExtWheelSpec | null {
  return EXT_WHEEL_SPECS[defId] ?? null
}

