import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'
import type { NavRoute } from '../modules/navigationEngine'

const RIBBON_WIDTH = 3.2 // wide readable lane guidance ribbon matching reference visual
const TILE_METERS = 9.0 // world length of one scrolling chevron arrow tile
const RIBBON_LIFT_Y = 0.14 // flush above asphalt & bridge decks, zero Z-fighting with polygonOffset

function createChevronRibbonTexture(maxAnisotropy: number): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  ctx.clearRect(0, 0, size, size)

  // Translucent deep blue road lane backing
  const bg = ctx.createLinearGradient(0, 0, size, 0)
  bg.addColorStop(0, 'rgba(37, 99, 235, 0.0)')
  bg.addColorStop(0.12, 'rgba(29, 78, 216, 0.58)')
  bg.addColorStop(0.5, 'rgba(37, 99, 235, 0.68)')
  bg.addColorStop(0.88, 'rgba(29, 78, 216, 0.58)')
  bg.addColorStop(1, 'rgba(37, 99, 235, 0.0)')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size, size)

  // Crisp glowing blue edge rails
  ctx.fillStyle = 'rgba(125, 211, 252, 0.9)'
  ctx.fillRect(26, 0, 10, size)
  ctx.fillRect(size - 36, 0, 10, size)

  // Forward-pointing sky-blue chevron (points toward +V / bottom-to-top UV progression)
  const drawChevron = (tipY: number, baseOffset: number, thickness: number, color: string) => {
    ctx.beginPath()
    ctx.moveTo(size * 0.5, tipY)
    ctx.lineTo(size * 0.82, tipY + baseOffset)
    ctx.lineTo(size * 0.82, tipY + baseOffset + thickness)
    ctx.lineTo(size * 0.5, tipY + thickness)
    ctx.lineTo(size * 0.18, tipY + baseOffset + thickness)
    ctx.lineTo(size * 0.18, tipY + baseOffset)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

  // Two stacked bright chevrons per tile for crisp continuous flow
  drawChevron(26, 62, 34, '#38bdf8')
  drawChevron(154, 62, 34, '#0ea5e9')

  // Bright core highlight inside primary chevron
  ctx.beginPath()
  ctx.moveTo(size * 0.5, 36)
  ctx.lineTo(size * 0.72, 82)
  ctx.lineTo(size * 0.72, 92)
  ctx.lineTo(size * 0.5, 48)
  ctx.lineTo(size * 0.28, 92)
  ctx.lineTo(size * 0.28, 82)
  ctx.closePath()
  ctx.fillStyle = '#e0f2fe'
  ctx.fill()

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy))
  tex.needsUpdate = true
  return tex
}

/**
 * Builds a single indexed ribbon BufferGeometry along real OSM route coordinates and elevations.
 * Uses corner miter-clamped normals so sharp Bengaluru turns never twist or fold.
 */
function buildRouteRibbonGeometry(route: NavRoute): BufferGeometry | null {
  const pts = route.points
  const elevs = route.elevs
  if (!route.found || pts.length < 2) return null

  const n = pts.length
  const halfW = RIBBON_WIDTH * 0.5
  const positions = new Float32Array(n * 2 * 3)
  const uvs = new Float32Array(n * 2 * 2)
  const normals = new Float32Array(n * 2 * 3)
  const indices: number[] = []

  const getRight = (i: number): [number, number] => {
    const pPrev = pts[Math.max(0, i - 1)]
    const pCur = pts[i]
    const pNext = pts[Math.min(n - 1, i + 1)]

    let tx = 0
    let tz = 0
    if (i > 0) {
      const dx = pCur[0] - pPrev[0]
      const dz = pCur[1] - pPrev[1]
      const l = Math.hypot(dx, dz) || 1
      tx += dx / l
      tz += dz / l
    }
    if (i < n - 1) {
      const dx = pNext[0] - pCur[0]
      const dz = pNext[1] - pCur[1]
      const l = Math.hypot(dx, dz) || 1
      tx += dx / l
      tz += dz / l
    }
    const tl = Math.hypot(tx, tz) || 1
    tx /= tl
    tz /= tl
    // Right perpendicular in XZ plane
    return [-tz, tx]
  }

  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i]
    const y = (elevs[i] ?? 0.06) + RIBBON_LIFT_Y
    const [rx, rz] = getRight(i)
    const vCoord = (route.cumDistM[i] ?? 0) / TILE_METERS

    const vi = i * 2
    // Left edge vertex
    positions[vi * 3 + 0] = x - rx * halfW
    positions[vi * 3 + 1] = y
    positions[vi * 3 + 2] = z - rz * halfW
    normals[vi * 3 + 0] = 0
    normals[vi * 3 + 1] = 1
    normals[vi * 3 + 2] = 0
    uvs[vi * 2 + 0] = 0
    uvs[vi * 2 + 1] = vCoord

    // Right edge vertex
    positions[(vi + 1) * 3 + 0] = x + rx * halfW
    positions[(vi + 1) * 3 + 1] = y
    positions[(vi + 1) * 3 + 2] = z + rz * halfW
    normals[(vi + 1) * 3 + 0] = 0
    normals[(vi + 1) * 3 + 1] = 1
    normals[(vi + 1) * 3 + 2] = 0
    uvs[(vi + 1) * 2 + 0] = 1
    uvs[(vi + 1) * 2 + 1] = vCoord

    if (i < n - 1) {
      const a = vi
      const b = vi + 1
      const c = vi + 2
      const d = vi + 3
      indices.push(a, c, b, b, c, d)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('normal', new BufferAttribute(normals, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}

export function NavRouteRibbon3D({ route }: { route: NavRoute | null }) {
  const { gl } = useThree()
  const texRef = useRef<CanvasTexture | null>(null)

  const texture = useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy?.() ?? 4
    const tex = createChevronRibbonTexture(aniso)
    texRef.current = tex
    return tex
  }, [gl])

  useEffect(() => {
    return () => {
      texture.dispose()
    }
  }, [texture])

  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [texture],
  )

  useEffect(() => {
    return () => {
      material.dispose()
    }
  }, [material])

  const geometry = useMemo(() => {
    if (!route || !route.found) return null
    return buildRouteRibbonGeometry(route)
  }, [route])

  useEffect(() => {
    return () => {
      geometry?.dispose()
    }
  }, [geometry])

  // Zero-allocation smooth chevron scroll along the real road route direction
  useFrame((_, dt) => {
    const tex = texRef.current
    if (!tex || !geometry) return
    tex.offset.y -= Math.min(dt, 0.05) * 1.15
  })

  if (!geometry || !route || !route.found) return null

  return (
    <group name="nav-route-ribbon-3d">
      <mesh geometry={geometry} material={material} renderOrder={4} frustumCulled={false} />
    </group>
  )
}
