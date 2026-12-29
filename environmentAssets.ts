import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Material,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface TreeAsset {
  name: string
  trunkGeo: BufferGeometry
  foliageGeo: BufferGeometry
  /** Simplified single-mesh silhouette for distant LOD beyond view threshold */
  lodGeo: BufferGeometry
  trunkMat: Material
  foliageMat: Material
}

function paint(raw: BufferGeometry, hex: string, shadeJitter = 0): BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
  }
  const pos = g.getAttribute('position')
  const count = pos.count
  const arr = new Float32Array(count * 3)
  const base = new Color(hex)
  const tmp = new Color()
  for (let i = 0; i < count; i++) {
    const j = shadeJitter ? 1 + ((((i * 17 + Math.round(pos.getY(i) * 19)) % 11) - 5) / 5) * shadeJitter : 1
    tmp.copy(base).multiplyScalar(j)
    arr[i * 3] = Math.min(1, tmp.r)
    arr[i * 3 + 1] = Math.min(1, tmp.g)
    arr[i * 3 + 2] = Math.min(1, tmp.b)
  }
  g.setAttribute('color', new Float32BufferAttribute(arr, 3))
  return g
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  if (parts.length === 1) return parts[0]
  const m = mergeGeometries(parts, false)
  if (!m) throw new Error('Failed to merge environment geometry')
  m.computeBoundingBox()
  m.computeBoundingSphere()
  return m
}

// =========================================================================
// Procedural High-Sharpness PBR Canvas Textures (Zero 404 / External Files)
// =========================================================================
const _texCache = new Map<string, CanvasTexture>()

function makeNoise(seedStart: number) {
  let s = seedStart
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

export function getAsphaltTexture(anisotropy = 8): CanvasTexture {
  if (_texCache.has('asphalt')) return _texCache.get('asphalt')!
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(101)

  // Rich weathered Bengaluru tarmac base
  ctx.fillStyle = '#36393f'
  ctx.fillRect(0, 0, size, size)

  // Tire wear lanes + oily darker centers
  const wear = ctx.createLinearGradient(0, 0, size, 0)
  wear.addColorStop(0, 'rgba(82,78,70,0.22)')
  wear.addColorStop(0.24, 'rgba(22,24,28,0.34)')
  wear.addColorStop(0.5, 'rgba(58,62,68,0.18)')
  wear.addColorStop(0.76, 'rgba(22,24,28,0.34)')
  wear.addColorStop(1, 'rgba(82,78,70,0.22)')
  ctx.fillStyle = wear
  ctx.fillRect(0, 0, size, size)

  // Asphalt repair patches (slightly darker/smoother rectangles)
  for (let i = 0; i < 6; i++) {
    const px = rnd() * (size - 90)
    const py = rnd() * (size - 110)
    const pw = 42 + rnd() * 68
    const ph = 36 + rnd() * 78
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(30,32,36,0.52)' : 'rgba(66,68,72,0.4)'
    ctx.fillRect(px, py, pw, ph)
    ctx.strokeStyle = 'rgba(18,20,24,0.48)'
    ctx.lineWidth = 2
    ctx.strokeRect(px, py, pw, ph)
  }

  // Fine mineral stone aggregate speckles
  for (let i = 0; i < 11000; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const v = 38 + Math.floor(rnd() * 52)
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 2},0.34)`
    ctx.fillRect(x, y, rnd() > 0.7 ? 2 : 1, 1)
  }

  // Realistic tar cracks (branching spider lines)
  ctx.strokeStyle = 'rgba(14,15,18,0.58)'
  for (let i = 0; i < 16; i++) {
    ctx.lineWidth = 1 + rnd() * 1.4
    ctx.beginPath()
    let x = rnd() * size
    let y = rnd() * size
    ctx.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
      x += (rnd() - 0.5) * 44
      y += (rnd() - 0.5) * 44
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  // Scattered shallow potholes with crumbling gravel rims
  for (let i = 0; i < 4; i++) {
    const cx = 48 + rnd() * (size - 96)
    const cy = 48 + rnd() * (size - 96)
    const rx = 10 + rnd() * 14
    const ry = 8 + rnd() * 12
    ctx.fillStyle = 'rgba(98,84,68,0.55)'
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx + 4, ry + 3, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(20,18,16,0.78)'
    ctx.beginPath()
    ctx.ellipse(cx + 1, cy + 1, rx, ry, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(2, 2)
  tex.anisotropy = anisotropy
  _texCache.set('asphalt', tex)
  return tex
}

/**
 * Procedural tangent-space normal map for cracked/aggregate tarmac (linear NoColorSpace).
 * Adds genuine micro-relief catching directional sunlight and wet-road specular highlights.
 */
export function getAsphaltNormalMap(anisotropy = 8): CanvasTexture {
  if (_texCache.has('asphalt_normal')) return _texCache.get('asphalt_normal')!
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const data = img.data
  const height = new Float32Array(size * size)
  const rnd = makeNoise(515)

  for (let i = 0; i < size * size; i++) {
    height[i] = 0.5 + (rnd() - 0.5) * 0.36
  }
  // Carve subtle linear cracks into heightfield
  for (let c = 0; c < 12; c++) {
    let x = rnd() * size
    let y = rnd() * size
    for (let k = 0; k < 28; k++) {
      const ix = ((Math.round(x) % size) + size) % size
      const iy = ((Math.round(y) % size) + size) % size
      height[iy * size + ix] = 0.1
      height[iy * size + ((ix + 1) % size)] = 0.22
      x += (rnd() - 0.5) * 4.5
      y += (rnd() - 0.5) * 4.5
    }
  }

  const strength = 2.4
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size
    const yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength
      const dz = 1
      const len = Math.hypot(dx, dy, dz)
      const idx = (y * size + x) * 4
      data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255)
      data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255)
      data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255)
      data[idx + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = NoColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(2, 2)
  tex.anisotropy = anisotropy
  _texCache.set('asphalt_normal', tex)
  return tex
}

/**
 * Procedural asphalt roughness map (linear NoColorSpace) with glossy oily tire tracks
 * and rougher stone aggregate patches for realistic sunlight & rain reflections.
 */
export function getAsphaltRoughnessMap(anisotropy = 8): CanvasTexture {
  if (_texCache.has('asphalt_rough')) return _texCache.get('asphalt_rough')!
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(616)

  ctx.fillStyle = '#cfcfcf'
  ctx.fillRect(0, 0, size, size)

  // Darker (= smoother/glossier) wheel wear ruts and subtle puddles
  const wear = ctx.createLinearGradient(0, 0, size, 0)
  wear.addColorStop(0, 'rgba(220,220,220,0.4)')
  wear.addColorStop(0.24, 'rgba(128,128,128,0.55)')
  wear.addColorStop(0.5, 'rgba(205,205,205,0.3)')
  wear.addColorStop(0.76, 'rgba(128,128,128,0.55)')
  wear.addColorStop(1, 'rgba(220,220,220,0.4)')
  ctx.fillStyle = wear
  ctx.fillRect(0, 0, size, size)

  // Shallow smooth rain-holding depressions
  for (let i = 0; i < 8; i++) {
    const cx = rnd() * size
    const cy = rnd() * size
    const r = 16 + rnd() * 28
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r)
    g.addColorStop(0, 'rgba(72,72,72,0.72)')
    g.addColorStop(1, 'rgba(200,200,200,0)')
    ctx.fillStyle = g
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
  }

  for (let i = 0; i < 3600; i++) {
    const v = 140 + Math.floor(rnd() * 95)
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`
    ctx.fillRect(rnd() * size, rnd() * size, 2, 1)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = NoColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(2, 2)
  tex.anisotropy = anisotropy
  _texCache.set('asphalt_rough', tex)
  return tex
}

/** Update anisotropic filtering across all cached procedural surface textures dynamically. */
export function updateTextureAnisotropy(aniso: number): void {
  const clamped = Math.max(1, Math.min(16, Math.round(aniso)))
  for (const tex of _texCache.values()) {
    if (tex.anisotropy !== clamped) {
      tex.anisotropy = clamped
      tex.needsUpdate = true
    }
  }
}

/** Compute PBR surface response for asphalt/highways based on live weather & reflection setting. */
export function getWetRoadProps(
  weather: 'clear' | 'fog' | 'rain' | 'storm',
  reflectionQuality: 'Off' | 'Low' | 'Medium' | 'High',
  baseRoughness = 0.9,
): { roughness: number; metalness: number; envMapIntensity: number } {
  const isWet = weather === 'rain' || weather === 'storm'
  const refMult =
    reflectionQuality === 'Off'
      ? 0
      : reflectionQuality === 'Low'
        ? 0.55
        : reflectionQuality === 'Medium'
          ? 0.95
          : 1.35
  if (isWet) {
    return {
      roughness: weather === 'storm' ? 0.26 : 0.34,
      metalness: reflectionQuality === 'Off' ? 0.08 : 0.24,
      envMapIntensity: reflectionQuality === 'Off' ? 0.15 : 1.15 * refMult,
    }
  }
  return {
    roughness: baseRoughness,
    metalness: 0.04,
    envMapIntensity: reflectionQuality === 'Off' ? 0.1 : 0.45 * refMult,
  }
}

/** Realistic Karnataka National / State Highway surface: gravel shoulders, yellow edges, worn lane dashes, cracks & patches. */
export function getHighwayTexture(anisotropy = 8): CanvasTexture {
  if (_texCache.has('highway')) return _texCache.get('highway')!
  const w = 512
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(707)

  // Earthy gravel road shoulders on both outer edges
  ctx.fillStyle = '#7c6f59'
  ctx.fillRect(0, 0, w, h)

  // Main tarmac carriageways
  ctx.fillStyle = '#33363c'
  ctx.fillRect(34, 0, w - 68, h)

  // Subtle shoulder transition dirt bleed
  const leftBleed = ctx.createLinearGradient(28, 0, 74, 0)
  leftBleed.addColorStop(0, 'rgba(130,108,82,0.78)')
  leftBleed.addColorStop(1, 'rgba(51,54,60,0)')
  ctx.fillStyle = leftBleed
  ctx.fillRect(28, 0, 46, h)

  const rightBleed = ctx.createLinearGradient(w - 74, 0, w - 28, 0)
  rightBleed.addColorStop(0, 'rgba(51,54,60,0)')
  rightBleed.addColorStop(1, 'rgba(130,108,82,0.78)')
  ctx.fillStyle = rightBleed
  ctx.fillRect(w - 74, 0, 46, h)

  // Dark tire ruts on both lanes
  for (const lx of [140, 200, 312, 372]) {
    ctx.fillStyle = 'rgba(18,20,24,0.28)'
    ctx.fillRect(lx - 18, 0, 36, h)
  }

  // Asphalt patches
  for (let i = 0; i < 6; i++) {
    const px = 60 + rnd() * (w - 190)
    const py = rnd() * (h - 90)
    ctx.fillStyle = 'rgba(26,28,32,0.52)'
    ctx.fillRect(px, py, 36 + rnd() * 58, 30 + rnd() * 68)
  }

  // Mineral aggregate + dust specks
  for (let i = 0; i < 12000; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const v = 36 + Math.floor(rnd() * 60)
    ctx.fillStyle = x < 42 || x > w - 42 ? `rgba(${102 + Math.floor(rnd() * 52)},${88 + Math.floor(rnd() * 44)},${66 + Math.floor(rnd() * 34)},0.45)` : `rgba(${v},${v + 1},${v + 2},0.32)`
    ctx.fillRect(x, y, rnd() > 0.65 ? 2 : 1, 1)
  }

  // Cracks across worn pavement
  ctx.strokeStyle = 'rgba(12,13,16,0.55)'
  for (let i = 0; i < 14; i++) {
    ctx.lineWidth = 1 + rnd() * 1.4
    ctx.beginPath()
    let x = 50 + rnd() * (w - 100)
    let y = rnd() * h
    ctx.moveTo(x, y)
    for (let k = 0; k < 5; k++) {
      x += (rnd() - 0.5) * 48
      y += (rnd() - 0.5) * 48
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  // Worn continuous yellow shoulder lines
  ctx.fillStyle = 'rgba(232,188,68,0.82)'
  ctx.fillRect(54, 0, 8, h)
  ctx.fillRect(w - 62, 0, 8, h)

  // Center raised median divider strip + double yellow edge
  ctx.fillStyle = '#474c54'
  ctx.fillRect(w / 2 - 14, 0, 28, h)
  ctx.fillStyle = 'rgba(238,196,74,0.85)'
  ctx.fillRect(w / 2 - 18, 0, 4, h)
  ctx.fillRect(w / 2 + 14, 0, 4, h)

  // Black & yellow reflective median stripes
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = y % 128 === 0 ? '#e5c13b' : '#23262b'
    ctx.fillRect(w / 2 - 6, y, 12, 48)
  }

  // Faded dashed white lane dividers
  ctx.fillStyle = 'rgba(236,236,232,0.72)'
  for (let y = 18; y < h; y += 96) {
    ctx.fillRect(156, y, 7, 52)
    ctx.fillRect(w - 163, y, 7, 52)
  }

  // Light wear speckles over markings so they look genuinely driven-on
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = 'rgba(48,50,56,0.45)'
    ctx.fillRect(rnd() * w, rnd() * h, 3, 2)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.anisotropy = anisotropy
  _texCache.set('highway', tex)
  return tex
}

/** Realistic 6-Lane National Expressway surface (3 lanes each side + wide median barrier + yellow shoulders). */
export function getSixLaneHighwayTexture(anisotropy = 8): CanvasTexture {
  if (_texCache.has('highway6')) return _texCache.get('highway6')!
  const w = 1024
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(808)

  // Gravel & green verge shoulders
  ctx.fillStyle = '#6f6552'
  ctx.fillRect(0, 0, w, h)

  // Wide dual 3-lane tarmac carriageways
  ctx.fillStyle = '#2f3238'
  ctx.fillRect(36, 0, w - 72, h)

  // Subtle tyre wear ruts across all 6 lanes
  for (const lx of [125, 255, 385, 639, 769, 899]) {
    ctx.fillStyle = 'rgba(14,16,20,0.28)'
    ctx.fillRect(lx - 26, 0, 52, h)
  }

  // Asphalt mineral aggregate
  for (let i = 0; i < 14000; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const v = 34 + Math.floor(rnd() * 54)
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 2},0.32)`
    ctx.fillRect(x, y, 2, 1)
  }

  // Outer continuous yellow shoulder lines
  ctx.fillStyle = 'rgba(242,196,68,0.9)'
  ctx.fillRect(58, 0, 10, h)
  ctx.fillRect(w - 68, 0, 10, h)

  // Center raised concrete median with greenery hint + black/yellow kerbs
  ctx.fillStyle = '#4f545c'
  ctx.fillRect(w / 2 - 28, 0, 56, h)
  ctx.fillStyle = '#365836'
  ctx.fillRect(w / 2 - 12, 0, 24, h)
  ctx.fillStyle = 'rgba(242,196,68,0.92)'
  ctx.fillRect(w / 2 - 34, 0, 6, h)
  ctx.fillRect(w / 2 + 28, 0, 6, h)
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = y % 128 === 0 ? '#eab308' : '#18181b'
    ctx.fillRect(w / 2 - 26, y, 8, 44)
    ctx.fillRect(w / 2 + 18, y, 8, 44)
  }

  // Crisp dashed white lane lines separating 3 lanes on each side
  ctx.fillStyle = 'rgba(244,244,240,0.84)'
  for (let y = 18; y < h; y += 92) {
    ctx.fillRect(190, y, 8, 52)
    ctx.fillRect(320, y, 8, 52)
    ctx.fillRect(w - 198, y, 8, 52)
    ctx.fillRect(w - 328, y, 8, 52)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.anisotropy = anisotropy
  _texCache.set('highway6', tex)
  return tex
}

/**
 * Seamless procedural Karnataka landscape detail texture (agricultural farmland patchwork,
 * paddy greens, red laterite earth, hedgerows & natural grass grain) blended with vertex colors.
 */
export function getTerrainDetailTexture(anisotropy = 8): CanvasTexture {
  if (_texCache.has('terrain_detail')) return _texCache.get('terrain_detail')!
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(1212)

  // Neutral-bright lush base so multiplying with vertex biome colors preserves richness without darkening too much
  ctx.fillStyle = '#c8d2b4'
  ctx.fillRect(0, 0, size, size)

  // Subtle agricultural field patches (rectangular paddy, sugarcane & fallow earth plots)
  const cell = 64
  for (let gx = 0; gx < size; gx += cell) {
    for (let gy = 0; gy < size; gy += cell) {
      const r = rnd()
      if (r < 0.35) ctx.fillStyle = 'rgba(130, 170, 96, 0.35)' // lush crop plot
      else if (r < 0.62) ctx.fillStyle = 'rgba(176, 152, 108, 0.28)' // dry/ploughed red-ochre earth
      else ctx.fillStyle = 'rgba(92, 134, 72, 0.30)' // deep grassland/orchard
      ctx.fillRect(gx + 2, gy + 2, cell - 4, cell - 4)

      // Crop furrow rows inside field
      ctx.strokeStyle = 'rgba(62, 78, 46, 0.14)'
      ctx.lineWidth = 1.5
      const horiz = rnd() > 0.5
      for (let k = 8; k < cell - 4; k += 8) {
        ctx.beginPath()
        if (horiz) {
          ctx.moveTo(gx + 4, gy + k)
          ctx.lineTo(gx + cell - 4, gy + k)
        } else {
          ctx.moveTo(gx + k, gy + 4)
          ctx.lineTo(gx + k, gy + cell - 4)
        }
        ctx.stroke()
      }

      // Soft tree/hedgerow border along field perimeter
      ctx.strokeStyle = 'rgba(46, 68, 36, 0.26)'
      ctx.lineWidth = 2.5
      ctx.strokeRect(gx + 1, gy + 1, cell - 2, cell - 2)
    }
  }

  // Fine organic grass/rock grain noise
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const shade = rnd() > 0.5 ? 'rgba(255,255,240,0.08)' : 'rgba(28,38,22,0.12)'
    ctx.fillStyle = shade
    ctx.fillRect(x, y, 2, 2)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(36, 36)
  tex.anisotropy = anisotropy
  _texCache.set('terrain_detail', tex)
  return tex
}

/** Realistic Karnataka Rural Village Road: red laterite mud edges, gravel center, dual wheel ruts, potholes & grass. */
export function getRuralRoadTexture(anisotropy = 8): CanvasTexture {
  if (_texCache.has('rural')) return _texCache.get('rural')!
  const w = 512
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(909)

  // Grassy/muddy field verge
  ctx.fillStyle = '#5c6638'
  ctx.fillRect(0, 0, w, h)

  // Wide uneven Karnataka laterite red-brown mud & gravel bed
  ctx.fillStyle = '#8b6848'
  ctx.fillRect(28, 0, w - 56, h)

  // Soft mud edge blending
  const edgeL = ctx.createLinearGradient(16, 0, 78, 0)
  edgeL.addColorStop(0, '#5a6337')
  edgeL.addColorStop(1, 'rgba(139,104,72,0)')
  ctx.fillStyle = edgeL
  ctx.fillRect(16, 0, 62, h)

  const edgeR = ctx.createLinearGradient(w - 78, 0, w - 16, 0)
  edgeR.addColorStop(0, 'rgba(139,104,72,0)')
  edgeR.addColorStop(1, '#5a6337')
  ctx.fillStyle = edgeR
  ctx.fillRect(w - 78, 0, 62, h)

  // Broken worn tar/gravel strip down center
  ctx.fillStyle = 'rgba(84,78,70,0.42)'
  ctx.fillRect(92, 0, w - 184, h)

  // Dual compacted tire ruts
  for (const rx of [165, 345]) {
    ctx.fillStyle = 'rgba(64,46,32,0.42)'
    ctx.fillRect(rx - 30, 0, 60, h)
  }

  // Abundant gravel stones & mud grain
  for (let i = 0; i < 12000; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const c = rnd()
    ctx.fillStyle =
      c < 0.35
        ? 'rgba(176,148,116,0.48)'
        : c < 0.7
          ? 'rgba(104,74,48,0.45)'
          : 'rgba(62,56,48,0.42)'
    ctx.fillRect(x, y, rnd() > 0.75 ? 3 : 2, rnd() > 0.75 ? 2 : 1)
  }

  // Deep muddy potholes with wet dark centers
  for (let i = 0; i < 7; i++) {
    const cx = 80 + rnd() * (w - 160)
    const cy = 40 + rnd() * (h - 80)
    const rx = 14 + rnd() * 20
    const ry = 10 + rnd() * 16
    ctx.fillStyle = 'rgba(72,48,30,0.65)'
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx + 5, ry + 4, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(42,32,24,0.78)'
    ctx.beginPath()
    ctx.ellipse(cx + 2, cy + 1, rx, ry, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  // Stray grass tufts encroaching from edges
  for (let i = 0; i < 90; i++) {
    const side = i % 2 === 0 ? 18 + rnd() * 44 : w - 62 + rnd() * 44
    ctx.fillStyle = 'rgba(74,98,42,0.72)'
    ctx.fillRect(side, rnd() * h, 6 + rnd() * 8, 4 + rnd() * 6)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.anisotropy = anisotropy
  _texCache.set('rural', tex)
  return tex
}

export function getFootpathTexture(anisotropy = 4): CanvasTexture {
  if (_texCache.has('footpath')) return _texCache.get('footpath')!
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(202)

  // Warm concrete paver base
  ctx.fillStyle = '#c8c0b0'
  ctx.fillRect(0, 0, size, size)

  const tile = 32
  for (let y = 0; y < size; y += tile) {
    const offset = ((y / tile) % 2) * (tile / 2)
    for (let x = -tile; x < size + tile; x += tile) {
      const shade = 188 + Math.floor((rnd() - 0.5) * 26)
      const warm = Math.floor(rnd() * 14)
      ctx.fillStyle = `rgb(${shade + warm},${shade + Math.floor(warm * 0.5)},${shade - 10})`
      ctx.fillRect(x + offset + 2, y + 2, tile - 4, tile - 4)
      ctx.strokeStyle = 'rgba(110,104,94,0.45)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(x + offset + 1, y + 1, tile - 2, tile - 2)
    }
  }

  // Fine stone grain
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,250,240,0.16)' : 'rgba(80,72,62,0.14)'
    ctx.fillRect(rnd() * size, rnd() * size, 2, 1)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(3, 3)
  tex.anisotropy = anisotropy
  _texCache.set('footpath', tex)
  return tex
}

export function getGrassTexture(anisotropy = 4): CanvasTexture {
  if (_texCache.has('grass')) return _texCache.get('grass')!
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(303)

  ctx.fillStyle = '#4e8c42'
  ctx.fillRect(0, 0, size, size)

  // Soft sunlit/shaded lawn patches
  for (let i = 0; i < 70; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 14 + rnd() * 28
    const g = ctx.createRadialGradient(x, y, 2, x, y, r)
    g.addColorStop(0, rnd() > 0.45 ? 'rgba(110,168,78,0.28)' : 'rgba(52,98,42,0.28)')
    g.addColorStop(1, 'rgba(78,140,66,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  // Fine blades of grass
  for (let i = 0; i < 3200; i++) {
    const x = rnd() * size
    const y = rnd() * size
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(130,185,88,0.32)' : 'rgba(42,82,36,0.32)'
    ctx.fillRect(x, y, 1, 2 + rnd() * 2)
  }

  // Occasional fallen pink blossoms (classic Bengaluru parks!)
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = 'rgba(244,164,190,0.45)'
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, 1.4, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(2, 2)
  tex.anisotropy = anisotropy
  _texCache.set('grass', tex)
  return tex
}

export function getTerrainTexture(anisotropy = 4): CanvasTexture {
  if (_texCache.has('terrain')) return _texCache.get('terrain')!
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rnd = makeNoise(404)

  // Warm Deccan garden-city ground (earthy olive/green blend)
  ctx.fillStyle = '#6c7c4e'
  ctx.fillRect(0, 0, size, size)

  for (let i = 0; i < 90; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 18 + rnd() * 44
    const gr = ctx.createRadialGradient(x, y, 4, x, y, r)
    gr.addColorStop(0, rnd() > 0.5 ? 'rgba(138,128,88,0.28)' : 'rgba(72,110,58,0.3)')
    gr.addColorStop(1, 'rgba(108,124,78,0)')
    ctx.fillStyle = gr
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(150,140,100,0.2)' : 'rgba(58,86,46,0.22)'
    ctx.fillRect(rnd() * size, rnd() * size, 2, 2)
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(36, 36)
  tex.anisotropy = anisotropy
  _texCache.set('terrain', tex)
  return tex
}

// =========================================================================
// Realistic Multi-Part Sculpted Bengaluru Trees (Zero Cubes / Blobs!)
// =========================================================================
let _sharedTrunkMat: MeshStandardMaterial | null = null
let _sharedFoliageMat: MeshStandardMaterial | null = null

function getTrunkMat(): MeshStandardMaterial {
  if (!_sharedTrunkMat) {
    _sharedTrunkMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02 })
  }
  return _sharedTrunkMat
}

function getFoliageMat(): MeshStandardMaterial {
  if (!_sharedFoliageMat) {
    _sharedFoliageMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 })
  }
  return _sharedFoliageMat
}

/** Sculpted arching feathered coconut palm frond blade (points outward along +Z with graceful droop). */
function createPalmFrond(len = 2.6, width = 0.52, droop = 0.95): BufferGeometry {
  const segs = 5
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const z = t * len
    const y = Math.sin(t * Math.PI * 0.78) * 0.52 - t * t * droop
    const w = width * Math.sin(Math.pow(t, 0.7) * Math.PI)
    // Slight V-fold along midrib for realistic light catching
    positions.push(-w, y - w * 0.22, z)
    positions.push(0, y + 0.04, z)
    positions.push(w, y - w * 0.22, z)
    normals.push(-0.25, 0.94, 0.1, 0, 1, 0, 0.25, 0.94, 0.1)
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 3
    const b = (i + 1) * 3
    // Double-sided triangles (top + underside) so fronds never disappear from below
    indices.push(a, a + 1, b, a + 1, b + 1, b)
    indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1)
    indices.push(a, b, a + 1, a + 1, b, b + 1)
    indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

/**
 * Coconut Palm Tree — curved ringed trunk, coconut cluster, 11 gracefully arching feathered fronds.
 */
export function createPalmTreeAsset(): TreeAsset {
  const trunkParts: BufferGeometry[] = []
  const foliageParts: BufferGeometry[] = []

  // Flared root base
  const base = new CylinderGeometry(0.24, 0.36, 0.45, 7)
  base.translate(0, 0.22, 0)
  trunkParts.push(paint(base, '#6e5844', 0.08))

  // Curved palm trunk with gentle tropical lean
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0.1, 0),
    new Vector3(0.22, 1.8, 0.08),
    new Vector3(0.55, 3.6, 0.18),
    new Vector3(0.76, 5.2, 0.24),
  ])
  const trunkTube = new TubeGeometry(curve, 12, 0.16, 7, false)
  // Taper tube slightly upward
  const tPos = trunkTube.getAttribute('position')
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i)
    const pt = curve.getPoint(Math.max(0, Math.min(1, y / 5.2)))
    const scale = 1.25 - (y / 5.2) * 0.42
    tPos.setX(i, pt.x + (tPos.getX(i) - pt.x) * scale)
    tPos.setZ(i, pt.z + (tPos.getZ(i) - pt.z) * scale)
  }
  trunkTube.computeVertexNormals()
  trunkParts.push(paint(trunkTube, '#8a6f54', 0.12))

  // Cluster of coconuts below fronds
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4
    const nut = new SphereGeometry(0.14, 6, 5)
    nut.translate(0.76 + Math.cos(a) * 0.18, 4.95, 0.24 + Math.sin(a) * 0.18)
    trunkParts.push(paint(nut, '#6a4b25', 0.06))
  }

  // Arching crown fronds in 2 tiers
  const outerFrond = createPalmFrond(2.55, 0.46, 1.05)
  const upperFrond = createPalmFrond(2.05, 0.4, 0.6)

  for (let i = 0; i < 7; i++) {
    const f = outerFrond.clone()
    f.rotateX(0.18)
    f.rotateY((i / 7) * Math.PI * 2)
    f.translate(0.76, 5.18, 0.24)
    foliageParts.push(paint(f, i % 2 === 0 ? '#2f7d32' : '#3d8f3c', 0.12))
  }
  for (let i = 0; i < 5; i++) {
    const f = upperFrond.clone()
    f.rotateX(-0.28)
    f.rotateY((i / 5) * Math.PI * 2 + 0.35)
    f.translate(0.76, 5.26, 0.24)
    foliageParts.push(paint(f, '#4ea343', 0.12))
  }

  // Simple lightweight distant LOD silhouette
  const lodTrunk = new CylinderGeometry(0.13, 0.24, 5.1, 5)
  lodTrunk.translate(0.38, 2.55, 0.12)
  const lodCrown = new ConeGeometry(2.1, 1.6, 6)
  lodCrown.rotateX(Math.PI)
  lodCrown.translate(0.76, 5.3, 0.24)
  const lodGeo = merge([paint(lodTrunk, '#7a6046'), paint(lodCrown, '#357f35')])

  return {
    name: 'Coconut Palm',
    trunkGeo: merge(trunkParts),
    foliageGeo: merge(foliageParts),
    lodGeo,
    trunkMat: getTrunkMat(),
    foliageMat: getFoliageMat(),
  }
}

/**
 * Bengaluru Banyan / Rain Tree — broad gnarled trunk, spreading limbs, aerial prop roots & wide layered canopy.
 */
export function createBanyanTreeAsset(): TreeAsset {
  const trunkParts: BufferGeometry[] = []
  const foliageParts: BufferGeometry[] = []

  // Flared root trunk base
  const mainCurve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(0.08, 1.1, -0.05),
    new Vector3(-0.04, 2.2, 0.04),
  ])
  const mainTrunk = new TubeGeometry(mainCurve, 8, 0.34, 7, false)
  const mtPos = mainTrunk.getAttribute('position')
  for (let i = 0; i < mtPos.count; i++) {
    const y = mtPos.getY(i)
    const flare = y < 0.8 ? 1 + (0.8 - y) * 0.65 : 1 - (y - 0.8) * 0.12
    mtPos.setX(i, mtPos.getX(i) * flare)
    mtPos.setZ(i, mtPos.getZ(i) * flare)
  }
  mainTrunk.computeVertexNormals()
  trunkParts.push(paint(mainTrunk, '#5d4633', 0.1))

  // Spreading branches + hanging aerial prop roots
  const branchAngles = [0.2, 1.45, 2.75, 4.1, 5.25]
  branchAngles.forEach((ang, idx) => {
    const reach = 1.65 + (idx % 2) * 0.35
    const endX = Math.cos(ang) * reach
    const endZ = Math.sin(ang) * reach
    const bCurve = new CatmullRomCurve3([
      new Vector3(0, 1.9, 0),
      new Vector3(endX * 0.52, 2.65, endZ * 0.52),
      new Vector3(endX, 3.15 + (idx % 2) * 0.25, endZ),
    ])
    trunkParts.push(paint(new TubeGeometry(bCurve, 6, 0.11, 6, false), '#5a4230', 0.08))

    // Hanging banyan aerial roots dropping down from alternating wide limbs
    if (idx % 2 === 0) {
      const root = new CylinderGeometry(0.035, 0.045, 2.8, 5)
      root.translate(endX * 0.72, 1.4, endZ * 0.72)
      trunkParts.push(paint(root, '#6b533d', 0.06))
    }

    // Broad layered organic foliage cluster around each branch tip
    const cluster = new SphereGeometry(1.18 + (idx % 2) * 0.18, 9, 6)
    cluster.scale(1.28, 0.62, 1.24)
    cluster.translate(endX * 0.88, 3.45 + (idx % 2) * 0.28, endZ * 0.88)
    foliageParts.push(paint(cluster, idx % 2 === 0 ? '#2d6e30' : '#3a8438', 0.14))
  })

  // Upper umbrella crown cap
  const crown = new SphereGeometry(1.68, 10, 7)
  crown.scale(1.25, 0.54, 1.22)
  crown.translate(0, 4.15, 0)
  foliageParts.push(paint(crown, '#45943f', 0.14))

  // Lightweight LOD silhouette
  const lodT = new CylinderGeometry(0.28, 0.44, 2.3, 5)
  lodT.translate(0, 1.15, 0)
  const lodF = new SphereGeometry(2.35, 7, 5)
  lodF.scale(1.25, 0.58, 1.22)
  lodF.translate(0, 3.55, 0)
  const lodGeo = merge([paint(lodT, '#5d4633'), paint(lodF, '#387e36')])

  return {
    name: 'Banyan Tree',
    trunkGeo: merge(trunkParts),
    foliageGeo: merge(foliageParts),
    lodGeo,
    trunkMat: getTrunkMat(),
    foliageMat: getFoliageMat(),
  }
}

/**
 * Bengaluru Pink Tabebuia / Flowering Rain Avenue Tree — iconic pink-magenta blossoms along roads & parks!
 */
export function createFloweringTreeAsset(): TreeAsset {
  const trunkParts: BufferGeometry[] = []
  const foliageParts: BufferGeometry[] = []

  const tCurve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(-0.08, 1.3, 0.06),
    new Vector3(0.05, 2.4, -0.02),
  ])
  trunkParts.push(paint(new TubeGeometry(tCurve, 7, 0.19, 6, false), '#524034', 0.08))

  const dirs = [0.4, 1.9, 3.6, 5.1]
  dirs.forEach((ang, idx) => {
    const ex = Math.cos(ang) * 1.15
    const ez = Math.sin(ang) * 1.15
    const bCurve = new CatmullRomCurve3([
      new Vector3(0.03, 2.0, 0),
      new Vector3(ex * 0.55, 2.7, ez * 0.55),
      new Vector3(ex, 3.15, ez),
    ])
    trunkParts.push(paint(new TubeGeometry(bCurve, 5, 0.08, 5, false), '#524034', 0.08))

    const blossom = new SphereGeometry(1.02, 8, 6)
    blossom.scale(1.18, 0.68, 1.15)
    blossom.translate(ex * 0.85, 3.35 + (idx % 2) * 0.25, ez * 0.85)
    foliageParts.push(paint(blossom, idx % 2 === 0 ? '#e586a8' : '#f0a6c0', 0.12))
  })

  const topBloom = new SphereGeometry(1.22, 9, 6)
  topBloom.scale(1.15, 0.62, 1.12)
  topBloom.translate(0, 3.9, 0)
  foliageParts.push(paint(topBloom, '#f4b6cc', 0.12))

  // LOD silhouette
  const lodT = new CylinderGeometry(0.14, 0.22, 2.4, 5)
  lodT.translate(0, 1.2, 0)
  const lodF = new SphereGeometry(1.82, 7, 5)
  lodF.scale(1.15, 0.64, 1.15)
  lodF.translate(0, 3.4, 0)
  const lodGeo = merge([paint(lodT, '#524034'), paint(lodF, '#ea92b2')])

  return {
    name: 'Tabebuia Tree',
    trunkGeo: merge(trunkParts),
    foliageGeo: merge(foliageParts),
    lodGeo,
    trunkMat: getTrunkMat(),
    foliageMat: getFoliageMat(),
  }
}

/** Modern curved Bengaluru LED streetlamp pole + luminaire (replaces cube poles/bulbs). */
export function createStreetlampGeos(): { poleGeo: BufferGeometry; bulbGeo: BufferGeometry } {
  const parts: BufferGeometry[] = []
  const base = new CylinderGeometry(0.14, 0.18, 0.45, 7)
  base.translate(0, 0.22, 0)
  parts.push(paint(base, '#2d3238'))

  const curve = new CatmullRomCurve3([
    new Vector3(0, 0.3, 0),
    new Vector3(0, 2.5, 0),
    new Vector3(0.08, 3.25, 0.1),
    new Vector3(0.45, 3.55, 0.35),
  ])
  parts.push(paint(new TubeGeometry(curve, 9, 0.06, 6, false), '#3b424c'))

  const hood = new SphereGeometry(0.24, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)
  hood.scale(1.3, 0.5, 0.9)
  hood.translate(0.55, 3.52, 0.42)
  parts.push(paint(hood, '#23282e'))

  const bulbGeo = new SphereGeometry(0.18, 8, 5)
  bulbGeo.scale(1.2, 0.38, 0.85)
  bulbGeo.translate(0.55, 3.46, 0.42)

  return { poleGeo: merge(parts), bulbGeo }
}

/** Classic Karnataka highway double-arm median streetlight pole + dual LED luminaires. */
export function createHighwayLampGeos(): { poleGeo: BufferGeometry; bulbGeo: BufferGeometry } {
  const parts: BufferGeometry[] = []
  const bulbParts: BufferGeometry[] = []
  const base = new CylinderGeometry(0.18, 0.25, 0.65, 7)
  base.translate(0, 0.32, 0)
  parts.push(paint(base, '#2c333b'))

  const mast = new CylinderGeometry(0.085, 0.14, 6.2, 7)
  mast.translate(0, 3.4, 0)
  parts.push(paint(mast, '#475569'))

  for (const s of [-1, 1]) {
    const curve = new CatmullRomCurve3([
      new Vector3(0, 5.9, 0),
      new Vector3(s * 0.75, 6.55, 0),
      new Vector3(s * 1.65, 6.72, 0),
    ])
    parts.push(paint(new TubeGeometry(curve, 7, 0.055, 6, false), '#334155'))
    const hood = new SphereGeometry(0.28, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)
    hood.scale(1.35, 0.45, 0.9)
    hood.translate(s * 1.75, 6.7, 0)
    parts.push(paint(hood, '#1e293b'))

    const bulb = new SphereGeometry(0.22, 7, 5)
    bulb.scale(1.2, 0.35, 0.85)
    bulb.translate(s * 1.75, 6.62, 0)
    bulbParts.push(bulb)
  }
  return { poleGeo: merge(parts), bulbGeo: merge(bulbParts) }
}

/** Authentic yellow-white Karnataka NH/SH milestone marker stone. */
export function createMilestoneGeo(): BufferGeometry {
  const base = new CylinderGeometry(0.24, 0.28, 0.55, 6)
  base.scale(1.2, 1, 0.55)
  base.translate(0, 0.275, 0)
  const cap = new SphereGeometry(0.24, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5)
  cap.scale(1.2, 1.0, 0.55)
  cap.translate(0, 0.55, 0)
  return merge([paint(base, '#f8fafc', 0.03), paint(cap, '#facc15', 0.03)])
}

/** Low compound stone wall border around parks (adds realistic Bengaluru street feel). */
export function createParkWallGeo(): BufferGeometry {
  const parts: BufferGeometry[] = []
  const side = 13.4
  const h = 0.58
  const thick = 0.26
  // Build 4 slender wall curb edges with corner pillars
  for (const s of [-1, 1]) {
    const north = new CylinderGeometry(thick * 0.55, thick * 0.65, side, 6)
    north.rotateZ(Math.PI / 2)
    north.scale(1, h / thick, 1)
    north.translate(0, h * 0.5, s * (side * 0.5))
    parts.push(paint(north, '#b8ae9e'))

    const east = new CylinderGeometry(thick * 0.55, thick * 0.65, side, 6)
    east.rotateX(Math.PI / 2)
    east.scale(1, h / thick, 1)
    east.translate(s * (side * 0.5), h * 0.5, 0)
    parts.push(paint(east, '#b8ae9e'))
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cap = new CylinderGeometry(0.22, 0.24, 0.85, 6)
      cap.translate(sx * (side * 0.5), 0.42, sz * (side * 0.5))
      parts.push(paint(cap, '#8d8374'))
    }
  }
  return merge(parts)
}
