// ─── CC0 3D Environment Asset Library (GitHub: petroulacl/fps-buildings-env-kit) ───
// Loads real CC0 buildings (Kenney City Kit Suburban), street/road props (Kenney City Kit Roads),
// vegetation (Kenney + Quaternius Stylized Nature), and ambientCG PBR ground textures.
//
// Strategy:
//   - Tries the pre-fetched & mobile-optimized local copy in /env-assets/ first (offline Android APK ready).
//   - Automatically falls back to the publicly accessible GitHub raw URL if a local asset is missing.
//   - Enforces timeouts and catches every network/parse error so broken URLs never crash the game.
//   - Normalizes each single-mesh GLB's BufferGeometry to exact origin/ground (minY = 0) & metre scale
//     for zero-overhead InstancedMesh rendering at 60 FPS on desktop and Android browsers.

import {
  Box3,
  BufferGeometry,
  CanvasTexture,
  Color,
  LinearFilter,
  Material,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const ENV_REPO_RAW_BASE =
  'https://raw.githubusercontent.com/petroulacl/fps-buildings-env-kit/main/'

export interface NormalizedAssetMesh {
  id: string
  geometry: BufferGeometry
  material: MeshStandardMaterial
  sourceUrl: string
}

export interface LoadedEnvAssetPack {
  buildings: NormalizedAssetMesh[]
  treeLarge: NormalizedAssetMesh | null
  treeSmall: NormalizedAssetMesh | null
  bush: NormalizedAssetMesh | null
  grass: NormalizedAssetMesh | null
  lightCurved: NormalizedAssetMesh | null
  bridgePillar: NormalizedAssetMesh | null
  signHighway: NormalizedAssetMesh | null
  barrier: NormalizedAssetMesh | null
  cone: NormalizedAssetMesh | null
  planter: NormalizedAssetMesh | null
  textures: {
    asphaltColor: Texture | null
    asphaltRoughness: Texture | null
    concreteColor: Texture | null
    grassColor: Texture | null
    groundColor: Texture | null
    bricksColor: Texture | null
  }
  loadedCount: number
  failedCount: number
}

interface AssetSpec {
  id: string
  localPath: string
  remotePath: string
  mode: 'unit_box' | 'fit_height' | 'prop_light'
  targetHeightM?: number
  yawRad?: number
}

const BUILDING_SPECS: AssetSpec[] = [
  { id: 'house_a', localPath: '/env-assets/buildings/house_a.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-a.glb', mode: 'unit_box' },
  { id: 'house_b', localPath: '/env-assets/buildings/house_b.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-b.glb', mode: 'unit_box' },
  { id: 'house_c', localPath: '/env-assets/buildings/house_c.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-c.glb', mode: 'unit_box' },
  { id: 'house_d', localPath: '/env-assets/buildings/house_d.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-d.glb', mode: 'unit_box' },
  { id: 'house_g', localPath: '/env-assets/buildings/house_g.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-g.glb', mode: 'unit_box' },
  { id: 'house_h', localPath: '/env-assets/buildings/house_h.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-h.glb', mode: 'unit_box' },
  { id: 'house_k', localPath: '/env-assets/buildings/house_k.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-k.glb', mode: 'unit_box' },
]

const PROP_SPECS = {
  treeLarge: { id: 'tree_large', localPath: '/env-assets/vegetation/tree_large.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/tree-large.glb', mode: 'fit_height', targetHeightM: 9.0 } satisfies AssetSpec,
  treeSmall: { id: 'tree_small', localPath: '/env-assets/vegetation/tree_small.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/tree-small.glb', mode: 'fit_height', targetHeightM: 6.2 } satisfies AssetSpec,
  bush: { id: 'bush', localPath: '/env-assets/vegetation/bush.glb', remotePath: 'environment/vegetation/polypizza-stylized-nature-gltf/Bush.glb', mode: 'fit_height', targetHeightM: 1.55 } satisfies AssetSpec,
  grass: { id: 'grass', localPath: '/env-assets/vegetation/grass.glb', remotePath: 'environment/vegetation/polypizza-stylized-nature-gltf/Grass.glb', mode: 'fit_height', targetHeightM: 0.9 } satisfies AssetSpec,
  lightCurved: { id: 'light_curved', localPath: '/env-assets/props/light_curved.glb', remotePath: 'props/kenney-city-kit-roads/Models/GLB format/light-curved.glb', mode: 'prop_light', targetHeightM: 6.8 } satisfies AssetSpec,
  bridgePillar: { id: 'bridge_pillar', localPath: '/env-assets/props/bridge_pillar.glb', remotePath: 'props/kenney-city-kit-roads/Models/GLB format/bridge-pillar.glb', mode: 'unit_box' } satisfies AssetSpec,
  signHighway: { id: 'sign_highway', localPath: '/env-assets/props/sign_highway.glb', remotePath: 'props/kenney-city-kit-roads/Models/GLB format/sign-highway.glb', mode: 'fit_height', targetHeightM: 6.6, yawRad: Math.PI / 2 } satisfies AssetSpec,
  barrier: { id: 'barrier', localPath: '/env-assets/props/construction_barrier.glb', remotePath: 'props/kenney-city-kit-roads/Models/GLB format/construction-barrier.glb', mode: 'fit_height', targetHeightM: 1.15 } satisfies AssetSpec,
  cone: { id: 'cone', localPath: '/env-assets/props/construction_cone.glb', remotePath: 'props/kenney-city-kit-roads/Models/GLB format/construction-cone.glb', mode: 'fit_height', targetHeightM: 0.72 } satisfies AssetSpec,
  planter: { id: 'planter', localPath: '/env-assets/props/planter.glb', remotePath: 'buildings/kenney-city-kit-suburban/Models/GLB format/planter.glb', mode: 'fit_height', targetHeightM: 0.78 } satisfies AssetSpec,
}

const TEXTURE_SPECS = {
  asphaltColor: { local: '/env-assets/textures/asphalt_color.jpg', remote: 'environment/ground-textures/ambientcg/Asphalt021_2K-JPG/Asphalt021_2K-JPG_Color.jpg', srgb: true },
  asphaltRoughness: { local: '/env-assets/textures/asphalt_roughness.jpg', remote: 'environment/ground-textures/ambientcg/Asphalt021_2K-JPG/Asphalt021_2K-JPG_Roughness.jpg', srgb: false },
  concreteColor: { local: '/env-assets/textures/concrete_color.jpg', remote: 'environment/ground-textures/ambientcg/Concrete012_2K-JPG/Concrete012_2K-JPG_Color.jpg', srgb: true },
  grassColor: { local: '/env-assets/textures/grass_color.jpg', remote: 'environment/ground-textures/ambientcg/Grass004_2K-JPG/Grass004_2K-JPG_Color.jpg', srgb: true },
  groundColor: { local: '/env-assets/textures/ground_color.jpg', remote: 'environment/ground-textures/ambientcg/Ground037_2K-JPG/Ground037_2K-JPG_Color.jpg', srgb: true },
  bricksColor: { local: '/env-assets/textures/bricks_color.jpg', remote: 'environment/ground-textures/ambientcg/Bricks066_2K-JPG/Bricks066_2K-JPG_Color.jpg', srgb: true },
}

export function isMobileEnv(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
}

function encodeRemoteUrl(remotePath: string): string {
  return ENV_REPO_RAW_BASE + remotePath.split('/').map(encodeURIComponent).join('/')
}

function getResourceBase(url: string): string {
  const idx = url.lastIndexOf('/')
  return idx >= 0 ? url.slice(0, idx + 1) : ''
}

const _loader = new GLTFLoader()
const _texLoader = new TextureLoader()
_texLoader.setCrossOrigin('anonymous')

async function fetchBinaryWithTimeout(url: string, timeoutMs: number): Promise<ArrayBuffer | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || ''
    if (ct.includes('text/html')) return null
    const buf = await res.arrayBuffer()
    if (buf.byteLength < 12) return null
    const dv = new DataView(buf)
    // Verify glTF 2.0 binary magic ('glTF')
    if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) return null
    return buf
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function normalizeGeometry(geo: BufferGeometry, spec: AssetSpec): BufferGeometry {
  const g = geo.clone()
  if (spec.yawRad) g.rotateY(spec.yawRad)

  g.computeBoundingBox()
  const bb = g.boundingBox ?? new Box3()
  const size = new Vector3()
  const center = new Vector3()
  bb.getSize(size)
  bb.getCenter(center)

  if (spec.mode === 'prop_light') {
    // Orient curved lamp arm so the overhanging head always points toward +Z (over the road lane)
    const pos = g.getAttribute('position')
    if (pos) {
      let sumZ = 0
      let topCount = 0
      const threshY = bb.min.y + size.y * 0.72
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) >= threshY) {
          sumZ += pos.getZ(i) - center.z
          topCount++
        }
      }
      if (topCount > 0 && sumZ < 0) {
        g.rotateY(Math.PI)
        g.computeBoundingBox()
        g.boundingBox?.getSize(size)
        g.boundingBox?.getCenter(center)
      }
    }
    const h = Math.max(0.01, size.y)
    const s = (spec.targetHeightM ?? 6.8) / h
    g.translate(-center.x, -bb.min.y, -center.z)
    g.scale(s, s, s)
  } else if (spec.mode === 'unit_box') {
    const sx = 1 / Math.max(0.01, size.x)
    const sy = 1 / Math.max(0.01, size.y)
    const sz = 1 / Math.max(0.01, size.z)
    g.translate(-center.x, -bb.min.y, -center.z)
    g.scale(sx, sy, sz)
  } else {
    const h = Math.max(0.01, size.y)
    const s = (spec.targetHeightM ?? 2.0) / h
    g.translate(-center.x, -bb.min.y, -center.z)
    g.scale(s, s, s)
  }

  g.computeVertexNormals()
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

function tuneMaterial(src: Material | Material[], maxAniso: number, isBuilding: boolean): MeshStandardMaterial {
  const first = Array.isArray(src) ? src[0] : src
  let mat: MeshStandardMaterial
  if (first instanceof MeshStandardMaterial) {
    mat = first.clone()
  } else {
    mat = new MeshStandardMaterial({ color: new Color('#d6d3cd') })
  }
  if (mat.map) {
    mat.map.colorSpace = SRGBColorSpace
    mat.map.anisotropy = maxAniso
    // Preserve clean color-atlas edges on Kenney low-poly models
    if (isBuilding) {
      mat.map.magFilter = LinearFilter
    }
    mat.map.needsUpdate = true
  }
  mat.roughness = isBuilding ? 0.78 : Math.max(0.65, mat.roughness || 0.8)
  mat.metalness = isBuilding ? 0.08 : Math.min(0.15, mat.metalness || 0.04)
  mat.envMapIntensity = 0.75
  return mat
}

async function loadOneGlb(spec: AssetSpec, maxAniso: number): Promise<NormalizedAssetMesh | null> {
  const remoteUrl = encodeRemoteUrl(spec.remotePath)
  // Prefer local optimized asset (fast + offline Android APK); fall back to GitHub raw URL
  const attempts = [
    { url: spec.localPath, timeout: 6000 },
    { url: remoteUrl, timeout: 10000 },
  ]

  for (const attempt of attempts) {
    const buf = await fetchBinaryWithTimeout(attempt.url, attempt.timeout)
    if (!buf) continue
    try {
      const resourcePath = getResourceBase(attempt.url)
      const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
        _loader.parse(buf, resourcePath, resolve, reject)
      })
      let found: Mesh | null = null
      gltf.scene.traverse((obj) => {
        if (!found && obj instanceof Mesh) found = obj
      })
      if (!found) continue
      const mesh = found as Mesh
      const geometry = normalizeGeometry(mesh.geometry, spec)
      const material = tuneMaterial(mesh.material, maxAniso, spec.mode === 'unit_box')
      // Dispose raw temporary GLTF geometries (material cloned cleanly)
      mesh.geometry.dispose()
      return { id: spec.id, geometry, material, sourceUrl: attempt.url }
    } catch {
      // Try next source URL gracefully
    }
  }
  return null
}

function loadOneTexture(localUrl: string, remotePath: string, srgb: boolean, maxAniso: number): Promise<Texture | null> {
  const remoteUrl = encodeRemoteUrl(remotePath)
  const tryUrl = (url: string) =>
    new Promise<Texture | null>((resolve) => {
      let settled = false
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          resolve(null)
        }
      }, 8000)
      _texLoader.load(
        url,
        (tex) => {
          if (settled) {
            tex.dispose()
            return
          }
          settled = true
          clearTimeout(timer)
          tex.wrapS = RepeatWrapping
          tex.wrapT = RepeatWrapping
          tex.anisotropy = maxAniso
          if (srgb) tex.colorSpace = SRGBColorSpace
          tex.needsUpdate = true
          resolve(tex)
        },
        undefined,
        () => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            resolve(null)
          }
        },
      )
    })

  return tryUrl(localUrl).then((t) => t ?? tryUrl(remoteUrl))
}

/**
 * Enhances the concrete sidewalk texture with Bengaluru's signature yellow/black kerb border
 * so OSM footpaths remain crisp and unmistakable at driving speed.
 */
export function buildBengaluruSidewalkTexture(concreteTex: Texture | null): CanvasTexture | null {
  if (!concreteTex || typeof document === 'undefined') return null
  const img = concreteTex.image as HTMLImageElement | HTMLCanvasElement | undefined
  if (!img) return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, 256, 256)
    ctx.fillStyle = 'rgba(218, 212, 200, 0.24)'
    ctx.fillRect(0, 0, 256, 256)
    // Crisp interlocking concrete footpath slab seams aligned with road direction
    ctx.strokeStyle = 'rgba(42,40,36,0.22)'
    ctx.lineWidth = 2
    for (let y = 0; y < 256; y += 64) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(256, y)
      ctx.stroke()
      const off = (y / 64) % 2 === 0 ? 0 : 32
      for (let x = off; x < 256; x += 64) {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + 64)
        ctx.stroke()
      }
    }
    const out = new CanvasTexture(canvas)
    out.colorSpace = SRGBColorSpace
    out.wrapS = RepeatWrapping
    out.wrapT = RepeatWrapping
    out.anisotropy = concreteTex.anisotropy
    return out
  } catch {
    return null
  }
}

let _cachedPromise: Promise<LoadedEnvAssetPack> | null = null

/**
 * Loads & caches the complete CC0 environment asset pack once per session.
 * Safe to call from React components; never rejects or crashes on missing/broken URLs.
 */
export function loadEnvAssetPack(): Promise<LoadedEnvAssetPack> {
  if (_cachedPromise) return _cachedPromise
  const maxAniso = isMobileEnv() ? 4 : 8

  _cachedPromise = (async () => {
    const [
      buildingResults,
      treeLarge,
      treeSmall,
      bush,
      grass,
      lightCurved,
      bridgePillar,
      signHighway,
      barrier,
      cone,
      planter,
      asphaltColor,
      asphaltRoughness,
      concreteColor,
      grassColor,
      groundColor,
      bricksColor,
    ] = await Promise.all([
      Promise.all(BUILDING_SPECS.map((s) => loadOneGlb(s, maxAniso))),
      loadOneGlb(PROP_SPECS.treeLarge, maxAniso),
      loadOneGlb(PROP_SPECS.treeSmall, maxAniso),
      loadOneGlb(PROP_SPECS.bush, maxAniso),
      loadOneGlb(PROP_SPECS.grass, maxAniso),
      loadOneGlb(PROP_SPECS.lightCurved, maxAniso),
      loadOneGlb(PROP_SPECS.bridgePillar, maxAniso),
      loadOneGlb(PROP_SPECS.signHighway, maxAniso),
      loadOneGlb(PROP_SPECS.barrier, maxAniso),
      loadOneGlb(PROP_SPECS.cone, maxAniso),
      loadOneGlb(PROP_SPECS.planter, maxAniso),
      loadOneTexture(TEXTURE_SPECS.asphaltColor.local, TEXTURE_SPECS.asphaltColor.remote, true, maxAniso),
      loadOneTexture(TEXTURE_SPECS.asphaltRoughness.local, TEXTURE_SPECS.asphaltRoughness.remote, false, maxAniso),
      loadOneTexture(TEXTURE_SPECS.concreteColor.local, TEXTURE_SPECS.concreteColor.remote, true, maxAniso),
      loadOneTexture(TEXTURE_SPECS.grassColor.local, TEXTURE_SPECS.grassColor.remote, true, maxAniso),
      loadOneTexture(TEXTURE_SPECS.groundColor.local, TEXTURE_SPECS.groundColor.remote, true, maxAniso),
      loadOneTexture(TEXTURE_SPECS.bricksColor.local, TEXTURE_SPECS.bricksColor.remote, true, maxAniso),
    ])

    const buildings = buildingResults.filter((b): b is NormalizedAssetMesh => b !== null)
    const allItems = [
      ...buildingResults,
      treeLarge,
      treeSmall,
      bush,
      grass,
      lightCurved,
      bridgePillar,
      signHighway,
      barrier,
      cone,
      planter,
      asphaltColor,
      asphaltRoughness,
      concreteColor,
      grassColor,
      groundColor,
      bricksColor,
    ]
    const loadedCount = allItems.filter(Boolean).length
    const failedCount = allItems.length - loadedCount

    return {
      buildings,
      treeLarge,
      treeSmall,
      bush,
      grass,
      lightCurved,
      bridgePillar,
      signHighway,
      barrier,
      cone,
      planter,
      textures: {
        asphaltColor,
        asphaltRoughness,
        concreteColor,
        grassColor,
        groundColor,
        bricksColor,
      },
      loadedCount,
      failedCount,
    }
  })()

  return _cachedPromise
}
