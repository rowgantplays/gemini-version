import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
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
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { VehicleRig, WheelSpec } from './vehicleModels'
import { getVehicleOccupantSpec, type CabinWindowSpec } from './src/modules/vehicleOccupants'
import a from './building_A.glb?url'
import b from './building_B.glb?url'
import c from './building_C.glb?url'
import d from './building_D.glb?url'
import e from './building_E.glb?url'
import f from './building_F.glb?url'
import g from './building_G.glb?url'
import h from './building_H.glb?url'
import c1 from './car_hatchback.glb?url'
import c2 from './car_sedan.glb?url'
import c3 from './car_stationwagon.glb?url'
import c4 from './car_police.glb?url'
import coupe from './coupe.glb?url'
import modern from './modern.glb?url'
import ruin from './ruin.glb?url'
import human from './human.glb?url'
import van from './van.glb?url'
import sbus from './sbus.glb?url'
import sleeper from './sleeper.glb?url'
import coach from './coach.glb?url'
import city from './city.glb?url'
import shuttle from './shuttle.glb?url'
import auto from './auto.glb?url'
import taxi from './car_taxi.glb?url'

export const BUILDINGS = [a, b, c, d, e, f, g, h]
export const CARS = [coupe, modern, c1, c2, c3, c4, taxi]
export const COUPE = [coupe]
export const MODERN = [modern]
export const RUIN = [ruin]
export const HUMAN = [human]
export const AUTO = [auto]

// Traffic GLB fleet definitions: [url, name, targetLengthInMetres]
// True real-world metre proportions matching 1.75m humans (auto 2.75m, cars 4.0-4.7m, buses 10.2-11.6m)
export const FLEET_DEFS: [string, string, number][] = [
  [coupe, 'Coupe', 4.55],
  [modern, 'Modern Sedan', 4.7],
  [c1, 'Hatchback', 4.0],
  [c2, 'Sedan', 4.45],
  [c3, 'Station Wagon', 4.55],
  [c4, 'Police Car', 4.45],
  [taxi, 'Taxi', 4.45],
  [auto, 'Auto Rickshaw', 2.75],
  [auto, 'Auto Rickshaw B', 2.75],
  [van, 'Van', 4.8],
  [sbus, 'Mini Bus', 7.8],
  [sleeper, 'Sleeper Bus', 11.2],
  [coach, 'Coach Bus', 11.6],
  [city, 'City Bus', 10.2],
  [shuttle, 'Shuttle Bus', 8.2],
]

export const TRAFFIC = FLEET_DEFS.map((x) => x[0])
export const LENGTHS = FLEET_DEFS.map((x) => x[2])
const UNIQUE_TRAFFIC = Array.from(new Set(TRAFFIC))
const UNIQUE_TRAFFIC_INDEX = new Map(UNIQUE_TRAFFIC.map((url, i) => [url, i]))

export type MatHint = 'paint' | 'glass' | 'chrome' | 'light'

/**
 * Strict GLB material classification.
 * Only explicit glass/window/windshield/windscreen/visor names are treated as transparent glass —
 * NEVER misclassify an entire bus or car body just because its GLB exporter flagged `alphaMode: BLEND`
 * or `opacity < 1`.
 */
export function classifyVehicleMat(meshName: string, matName: string, _rawMat?: Material): MatHint {
  const key = `${meshName} ${matName}`.toLowerCase()
  if (/(^|[\s_-])(glass|window|windshield|windscreen|visor|pane)([\s_-]|$)|glass|window|windshield|windscreen|visor/.test(key)) {
    return 'glass'
  }
  if (/headlight|taillight|brake|lamp|bulb|signal|indicator|emissive/.test(key)) return 'light'
  if (/chrome|metal|rim|exhaust|mirror|grille|trim|steel|alloy/.test(key)) return 'chrome'
  return 'paint'
}

/**
 * Enforce strict solid opaque properties on non-glass vehicle surfaces so GLB buses,
 * autos, cars, trucks, and decals never appear see-through or ghostly from any camera angle.
 */
export function enforceSolidOpaqueMaterial<T extends Material>(mat: T): T {
  mat.transparent = false
  mat.opacity = 1.0
  mat.depthWrite = true
  mat.depthTest = true
  mat.alphaTest = 0
  mat.blending = NormalBlending
  mat.side = DoubleSide
  mat.needsUpdate = true
  return mat
}

/** Upgrade imported GLB vehicle materials: SOLID clearcoat paint, reflective tinted glass ONLY on windows, chrome, lights, and matte rubber tyres. */
function enhanceVehicleMaterial(
  rawMat: Material,
  isWheel = false,
  hint: MatHint = 'paint',
  windowSpec?: CabinWindowSpec,
  cacheTag = 'base',
  hasRealGlassMesh = false,
): Material {
  if (rawMat instanceof MeshStandardMaterial) {
    if (isWheel) {
      const m = enforceSolidOpaqueMaterial(rawMat.clone())
      m.roughness = 0.86
      m.metalness = 0.06
      m.envMapIntensity = 0.55
      if (m.map) m.map.anisotropy = 8
      return m
    }
    if (hint === 'glass') {
      const glass = new MeshPhysicalMaterial({
        name: rawMat.name,
        color: rawMat.color.clone().multiplyScalar(0.42),
        map: rawMat.map,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: NormalBlending,
        roughness: 0.06,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.52,
        reflectivity: 0.96,
        envMapIntensity: 1.5,
        side: FrontSide,
      })
      if (glass.map) glass.map.anisotropy = 8
      return glass
    }
    if (hint === 'chrome') {
      const chrome = enforceSolidOpaqueMaterial(
        new MeshPhysicalMaterial({
          name: rawMat.name,
          color: rawMat.color.clone(),
          map: rawMat.map,
          normalMap: rawMat.normalMap,
          roughness: 0.18,
          metalness: 0.9,
          clearcoat: 0.5,
          clearcoatRoughness: 0.08,
          reflectivity: 1.0,
          envMapIntensity: 1.35,
        }),
      )
      if (chrome.map) chrome.map.anisotropy = 8
      return chrome
    }
    if (hint === 'light') {
      const light = enforceSolidOpaqueMaterial(rawMat.clone())
      light.roughness = 0.14
      light.metalness = 0.16
      light.envMapIntensity = 1.25
      if (light.map) light.map.anisotropy = 8
      return light
    }
    const phys = enforceSolidOpaqueMaterial(
      new MeshPhysicalMaterial({
        name: rawMat.name,
        color: rawMat.color.clone(),
        map: rawMat.map,
        normalMap: rawMat.normalMap,
        roughnessMap: rawMat.roughnessMap,
        metalnessMap: rawMat.metalnessMap,
        emissive: rawMat.emissive.clone(),
        emissiveMap: rawMat.emissiveMap,
        emissiveIntensity: rawMat.emissiveIntensity,
        vertexColors: rawMat.vertexColors,
        roughness: Math.min(rawMat.roughness, 0.34),
        metalness: Math.max(rawMat.metalness, 0.18),
        clearcoat: 0.88,
        clearcoatRoughness: 0.14,
        reflectivity: 0.9,
        envMapIntensity: 1.15,
      }),
    )
    if (phys.map) phys.map.anisotropy = 8

    // ONLY apply the surgical viewport cutout on:
    // 1. Open-bay auto-rickshaws (where side openings genuinely have no doors), OR
    // 2. Vehicles that lack a separate GLB glass mesh AND have very dark painted-black window texels (luma < 0.16).
    // Never punch holes through solid painted bus/car bodies!
    const isAutoOpen = !!windowSpec && windowSpec.enabled && windowSpec.openSides
    const isBusClass = cacheTag === 'citybus' || cacheTag === 'coach' || cacheTag === 'minibus'
    const shouldCutout =
      !!windowSpec &&
      windowSpec.enabled &&
      !hasRealGlassMesh &&
      (isAutoOpen || !isBusClass)
    if (shouldCutout && windowSpec) {
      const safeMaxLuma = isAutoOpen ? Math.min(windowSpec.maxGlassLuma, 0.36) : Math.min(windowSpec.maxGlassLuma, 0.16)
      phys.onBeforeCompile = (shader) => {
        shader.uniforms.uWinMinY = { value: windowSpec.minY }
        shader.uniforms.uWinMaxY = { value: windowSpec.maxY }
        shader.uniforms.uWinSideMinZ = { value: windowSpec.sideMinZ }
        shader.uniforms.uWinSideMaxZ = { value: windowSpec.sideMaxZ }
        shader.uniforms.uWinFrontZ = { value: windowSpec.frontZ }
        shader.uniforms.uWinRearZ = { value: windowSpec.rearZ }
        shader.uniforms.uWinMinAbsX = { value: windowSpec.sideMinAbsX }
        shader.uniforms.uWinMaxLuma = { value: safeMaxLuma }
        shader.uniforms.uWinOpenSides = { value: isAutoOpen ? 1.0 : 0.0 }
        shader.vertexShader =
          'varying vec3 vOccLocalPos;\nvarying vec3 vOccLocalNorm;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvOccLocalPos = position;\nvOccLocalNorm = normal;',
          )
        shader.fragmentShader =
          `varying vec3 vOccLocalPos;
varying vec3 vOccLocalNorm;
uniform float uWinMinY;
uniform float uWinMaxY;
uniform float uWinSideMinZ;
uniform float uWinSideMaxZ;
uniform float uWinFrontZ;
uniform float uWinRearZ;
uniform float uWinMinAbsX;
uniform float uWinMaxLuma;
uniform float uWinOpenSides;
` +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
if (vOccLocalPos.y > uWinMinY && vOccLocalPos.y < uWinMaxY && abs(vOccLocalNorm.y) < 0.72) {
  float winLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  bool isSideBand = abs(vOccLocalPos.x) > uWinMinAbsX && vOccLocalPos.z > uWinSideMinZ && vOccLocalPos.z < uWinSideMaxZ;
  bool isFrontPane = vOccLocalPos.z > uWinFrontZ && vOccLocalNorm.z > 0.25;
  bool isRearPane = vOccLocalPos.z < uWinRearZ && vOccLocalNorm.z < -0.25;
  bool keepOpenBay = (uWinOpenSides > 0.5) && isSideBand && vOccLocalPos.z < (uWinSideMaxZ - 0.12) && vOccLocalPos.z > (uWinSideMinZ + 0.14);
  if (keepOpenBay || ((isSideBand || isFrontPane || isRearPane) && winLuma < uWinMaxLuma)) {
    discard;
  }
}`,
          )
      }
      phys.customProgramCacheKey = () => `veh-win-solid-${cacheTag}-${isAutoOpen ? 'open' : 'tint'}`
    }
    return phys
  }
  const cloned = rawMat.clone()
  if (hint === 'glass') {
    cloned.transparent = true
    cloned.opacity = 0.38
    cloned.depthWrite = false
    cloned.side = FrontSide
    return cloned
  }
  return enforceSolidOpaqueMaterial(cloned)
}

/** Merge multiple geometries safely (normalizing index & attributes). */
function safeMergeParts(parts: BufferGeometry[]): BufferGeometry {
  if (parts.length === 1) return parts[0]
  const first = parts[0]
  const hasUv = !!first.getAttribute('uv')
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone()
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    for (const key of Object.keys(g.attributes)) {
      if (key === 'position' || key === 'normal') continue
      if (key === 'uv' && hasUv) continue
      g.deleteAttribute(key)
    }
    return g
  })
  const merged = mergeGeometries(normalized, false)
  if (!merged) throw new Error('Failed to merge GLB vehicle geometries')
  return merged
}

/**
 * Legacy helper: merge each model, stand it on the ground, and scale so the chosen axis equals `size`.
 */
export function useKit(urls: string[], size: number, side: 'x' | 'y' | 'z') {
  const models = useGLTF(urls, false)
  return useMemo(
    () =>
      models.map((m) => {
        const parts: BufferGeometry[] = []
        let mat!: Material
        m.scene.updateMatrixWorld(true)
        m.scene.traverse((o) => {
          if (o instanceof Mesh) {
            parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld))
            mat = Array.isArray(o.material) ? o.material[0] : o.material
          }
        })
        const geo = safeMergeParts(parts)
        geo.computeBoundingBox()
        const box = geo.boundingBox!
        const mid = box.getCenter(new Vector3())
        const s = size / (box.max[side] - box.min[side])
        geo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
        geo.computeBoundingBox()
        geo.computeBoundingSphere()
        return { geo, mat }
      }),
    [models, size, side],
  )
}

/**
 * Vehicle GLB loader that preserves separate wheel meshes for realistic rotation and steering!
 * Aligns every model flush on y = 0 with bottom-center pivot facing +Z.
 */
export function useVehicleKit(): VehicleRig[] {
  const models = useGLTF(UNIQUE_TRAFFIC, false)
  return useMemo(() => {
    const _v = new Vector3()
    return FLEET_DEFS.map(([url, name, targetLength]) => {
      const m = models[UNIQUE_TRAFFIC_INDEX.get(url)!]
      m.scene.updateMatrixWorld(true)

      const bodyBuckets = new Map<MatHint, { geos: BufferGeometry[]; mat: Material }>()
      const allBodyGeosForBounds: BufferGeometry[] = []
      const wheelMeshes: { mesh: Mesh; isFront: boolean; localCenter: Vector3; radius: number }[] = []
      let wheelMat: Material | null = null

      m.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const isWheel = /wheel|tire|tyre/i.test(o.name)
        const rawMat = Array.isArray(o.material) ? o.material[0] : o.material
        if (isWheel) {
          if (!wheelMat) wheelMat = rawMat
          const g = o.geometry.clone()
          g.computeBoundingBox()
          const wb = g.boundingBox!
          const radius = (wb.max.y - wb.min.y) / 2
          const localMid = wb.getCenter(new Vector3())
          localMid.applyMatrix4(o.matrixWorld)
          wheelMeshes.push({
            mesh: o,
            isFront: /front/i.test(o.name),
            localCenter: localMid,
            radius,
          })
        } else {
          const hint = classifyVehicleMat(o.name, rawMat.name || '', rawMat)
          const transformed = o.geometry.clone().applyMatrix4(o.matrixWorld)
          allBodyGeosForBounds.push(transformed)
          const existing = bodyBuckets.get(hint)
          if (existing) existing.geos.push(transformed)
          else bodyBuckets.set(hint, { geos: [transformed], mat: rawMat })
        }
      })

      // Compute full combined bounding box across body + wheels in world space
      const fullParts = [
        ...allBodyGeosForBounds.map((g) => g.clone()),
        ...wheelMeshes.map((w) => w.mesh.geometry.clone().applyMatrix4(w.mesh.matrixWorld)),
      ]
      const fullGeo = safeMergeParts(fullParts)
      fullGeo.computeBoundingBox()
      const box = fullGeo.boundingBox!
      const mid = box.getCenter(_v)
      const s = targetLength / (box.max.z - box.min.z)
      const width = (box.max.x - box.min.x) * s
      const height = (box.max.y - box.min.y) * s

      // Dispose temp combined geo
      fullGeo.dispose()
      fullParts.forEach((p) => p.dispose())

      // Put 'paint' bucket first so bodyParts[0] stays the paintable vehicle body for Showroom/Drive tinting!
      const order: MatHint[] = ['paint', 'glass', 'chrome', 'light']
      const orderedBuckets = order
        .map((h) => ({ hint: h, entry: bodyBuckets.get(h) }))
        .filter((x): x is { hint: MatHint; entry: { geos: BufferGeometry[]; mat: Material } } => !!x.entry)

      const fallbackMat = orderedBuckets[0]?.entry.mat ?? wheelMat!
      const hasRealGlassMesh = bodyBuckets.has('glass')
      const occSpec = getVehicleOccupantSpec(name, targetLength, width, height)
      const bodyParts = orderedBuckets.map(({ hint, entry }) => {
        const geo = safeMergeParts(entry.geos)
        geo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
        geo.computeBoundingBox()
        geo.computeBoundingSphere()
        return {
          geo,
          mat: enhanceVehicleMaterial(entry.mat, false, hint, occSpec.windowSpec, occSpec.vehicleClass, hasRealGlassMesh),
        }
      })

      const enhancedWheelMat = enhanceVehicleMaterial(wheelMat ?? fallbackMat, true)

      // Transform each wheel into its own centered local geometry so X-axis rotation spins cleanly!
      const wheels: WheelSpec[] = wheelMeshes.map((w) => {
        const wg = w.mesh.geometry.clone()
        wg.computeBoundingBox()
        const wBox = wg.boundingBox!
        const wMid = wBox.getCenter(new Vector3())
        // Center wheel geometry around its own axle center and scale
        wg.translate(-wMid.x, -wMid.y, -wMid.z).scale(s, s, s)
        wg.computeBoundingBox()
        wg.computeBoundingSphere()

        const offset: [number, number, number] = [
          (w.localCenter.x - mid.x) * s,
          (w.localCenter.y - box.min.y) * s,
          (w.localCenter.z - mid.z) * s,
        ]
        return {
          geo: wg,
          mat: enhancedWheelMat,
          offset,
          radius: Math.max(0.12, w.radius * s),
          isFront: w.isFront,
        }
      })

      return {
        name,
        bodyParts,
        wheels,
        length: targetLength,
        width,
        height,
      }
    })
  }, [models])
}

export interface BuildingAsset {
  geo: BufferGeometry
  mat: Material
  width: number
  depth: number
  height: number
}

/**
 * Load all 8 supplied GLB buildings (building_A..H.glb) normalized to unit footprint (width/depth ~ 1)
 * with bottom-center pivot flush on y = 0 and crisp anisotropic textures.
 */
export function useBuildingKit(): BuildingAsset[] {
  const models = useGLTF(BUILDINGS, false)
  return useMemo(() => {
    return models.map((m) => {
      const parts: BufferGeometry[] = []
      let mat!: Material
      m.scene.updateMatrixWorld(true)
      m.scene.traverse((o) => {
        if (o instanceof Mesh) {
          parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld))
          mat = Array.isArray(o.material) ? o.material[0] : o.material
        }
      })
      const geo = safeMergeParts(parts)
      geo.computeBoundingBox()
      const box = geo.boundingBox!
      const mid = box.getCenter(new Vector3())
      const footprint = Math.max(box.max.x - box.min.x, box.max.z - box.min.z)
      const s = 1 / footprint
      geo.translate(-mid.x, -box.min.y, -mid.z).scale(s, s, s)
      geo.computeBoundingBox()
      geo.computeBoundingSphere()

      const refined = mat.clone()
      if (refined instanceof MeshStandardMaterial) {
        refined.roughness = Math.max(0.45, Math.min(0.84, refined.roughness))
        refined.metalness = Math.min(0.25, refined.metalness)
        if (refined.map) refined.map.anisotropy = 8
        refined.envMapIntensity = 0.85
      }
      const nb = geo.boundingBox!
      return {
        geo,
        mat: refined,
        width: nb.max.x - nb.min.x,
        depth: nb.max.z - nb.min.z,
        height: nb.max.y - nb.min.y,
      }
    })
  }, [models])
}
