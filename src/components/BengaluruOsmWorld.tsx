// ─── High-Performance Chunked 3D Real-Scale Bengaluru OpenStreetMap World ───
// Streams 450m × 450m chunks around the camera/player:
//   - Near (<= 950m): full roads, curbs, lane stripes, bridge pillars, streetlights,
//                     parks, instanced trees, animated water, R/Y/G traffic signals, buildings.
//   - Mid  (<= 1750m): arterial roads, parks, water, buildings (culled beyond fog).
// Draw-call disciplined via merged per-chunk BufferGeometry & InstancedMesh.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
} from 'three'
import {
  BRIDGE_DECK_Y,
  CHUNK_SIZE,
  ROAD_SURFACE_Y,
  SIDEWALK_TOP_Y,
  WORLD_HALF_D,
  WORLD_HALF_W,
  chunkCoord,
  pointInPoly,
  type OsmChunkData,
  type OsmRoadSegRef,
  type OsmSpatialIndex,
} from '../modules/bengaluruOsm'
import { evaluateOsmSignal, type OsmRoadGraph } from '../modules/bengaluruRoadGraph'
import { osmWorld } from '../modules/osmWorldState'
import {
  isMobileEnv,
  loadEnvAssetPack,
  type LoadedEnvAssetPack,
  type NormalizedAssetMesh,
} from '../modules/envAssetLibrary'
import {
  buildBengaluruCityMaterials,
  classifyBengaluruBuilding,
  loadBengaluruPbrPack,
  pickBuildingTint,
  type BengaluruPbrPack,
} from '../modules/bengaluruPbrLibrary'
import type { Time } from '../../world'

// Pre-allocated scratch helpers (zero GC inside useFrame)
const _tmpObj = new Object3D()
const _tmpCol = new Color()
const _mat = new Matrix4()

const NEAR_DIST = 950
const MID_DIST = 1750

const BLDG_PALETTE = [
  '#d8cfc2', // warm sandstone
  '#e2ddd2', // painted concrete cream
  '#c9c1b4', // Bengaluru limestone
  '#9ab0c4', // IT park blue-grey glass
  '#8ca3b8', // corporate steel-glass
  '#cf9f88', // terracotta residential
  '#dfd3be', // ochre villa
  '#bfc6c9', // modern grey concrete
  '#c9b8a3', // classic stucco
]

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

function createBuildingFacadeTexture(night: boolean): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#dcd7ce'
  ctx.fillRect(0, 0, 256, 256)

  // Subtle concrete floor bands
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)'
    ctx.fillRect(0, y, 256, 3)
  }

  // Crisp realistic Indian apartment / office window grid
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const wx = col * 32 + 6
      const wy = row * 32 + 7
      const h = hash2(row * 17 + col, col * 31 + row)
      if (night) {
        if (h > 0.56) {
          ctx.fillStyle = h > 0.82 ? '#ffe09b' : '#f4c772'
        } else if (h > 0.35) {
          ctx.fillStyle = '#2c3d52'
        } else {
          ctx.fillStyle = '#1b2633'
        }
      } else {
        ctx.fillStyle = h > 0.55 ? '#5c768d' : h > 0.25 ? '#485f73' : '#6c879c'
      }
      ctx.fillRect(wx, wy, 20, 18)
      // Balcony / mullion highlight
      ctx.fillStyle = night ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.22)'
      ctx.fillRect(wx, wy, 20, 3)
    }
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.anisotropy = 4
  return tex
}

function createAsphaltTileTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  // Rich dark charcoal asphalt base
  ctx.fillStyle = '#33383e'
  ctx.fillRect(0, 0, 512, 512)

  // Subtle longitudinal tyre-wear polish tracks (gives instant real-world scale & depth)
  const wear = ctx.createLinearGradient(0, 0, 512, 0)
  wear.addColorStop(0.0, 'rgba(0,0,0,0.12)')
  wear.addColorStop(0.22, 'rgba(255,255,255,0.04)')
  wear.addColorStop(0.32, 'rgba(0,0,0,0.05)')
  wear.addColorStop(0.5, 'rgba(0,0,0,0.1)')
  wear.addColorStop(0.68, 'rgba(255,255,255,0.04)')
  wear.addColorStop(0.78, 'rgba(0,0,0,0.05)')
  wear.addColorStop(1.0, 'rgba(0,0,0,0.12)')
  ctx.fillStyle = wear
  ctx.fillRect(0, 0, 512, 512)

  // Multi-scale mineral aggregate grain (non-blurry crisp look)
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512
    const y = Math.random() * 512
    const s = Math.random() > 0.85 ? 2 : 1
    const v = 42 + Math.floor(Math.random() * 34)
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`
    ctx.fillRect(x, y, s, s)
  }

  // Subtle asphalt tar repair seams
  ctx.strokeStyle = 'rgba(20, 22, 26, 0.35)'
  ctx.lineWidth = 1.5
  for (let k = 0; k < 4; k++) {
    const sx = Math.random() * 512
    const sy = Math.random() * 512
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + (Math.random() - 0.5) * 90, sy + (Math.random() - 0.5) * 90)
    ctx.stroke()
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.anisotropy = 8
  return tex
}

function createSidewalkTileTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#aba59a'
  ctx.fillRect(0, 0, 256, 256)
  // Interlocking concrete footpath slabs
  ctx.strokeStyle = 'rgba(55,52,48,0.35)'
  ctx.lineWidth = 2
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(256, y)
    ctx.stroke()
    const off = (y / 32) % 2 === 0 ? 0 : 16
    for (let x = off; x < 256; x += 32) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x, y + 32)
      ctx.stroke()
    }
  }
  // Yellow/black Indian kerb accent edge
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#eab308' : '#1f2937'
    ctx.fillRect(0, y, 14, 32)
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.anisotropy = 4
  return tex
}

/** Builds merged BufferGeometry for a chunk's roads, footpaths, lane dashes, and bridge pillars. */
function buildChunkRoadGeometries(segs: OsmRoadSegRef[], isNear: boolean) {
  const roadPos: number[] = []
  const roadNrm: number[] = []
  const roadUv: number[] = []

  const curbPos: number[] = []
  const curbNrm: number[] = []
  const curbUv: number[] = []

  const stripePos: number[] = []
  const yellowPos: number[] = []

  const pillarTransforms: Array<{ x: number; z: number; h: number }> = []
  const lampTransforms: Array<{ x: number; z: number; rot: number }> = []
  const signTransforms: Array<{ x: number; z: number; rot: number }> = []
  const planterTransforms: Array<{ x: number; z: number; rot: number }> = []
  const barrierTransforms: Array<{ x: number; z: number; rot: number }> = []
  const coneTransforms: Array<{ x: number; z: number }> = []

  const pushQuad = (
    pos: number[],
    nrm: number[] | null,
    uv: number[] | null,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number,
    x3: number, y3: number, z3: number,
    len = 1,
    wid = 1,
    tileM = 3.0,
    flipV = false,
  ) => {
    // Two CCW triangles facing +Y
    pos.push(
      x0, y0, z0, x2, y2, z2, x1, y1, z1,
      x1, y1, z1, x2, y2, z2, x3, y3, z3,
    )
    if (nrm) {
      nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
    }
    if (uv) {
      // Exact world-meter UV scaling matched to real CC0 photoscan dimensions
      const uLen = len / tileM
      const vWid = wid / tileM
      const va = flipV ? vWid : 0
      const vb = flipV ? 0 : vWid
      // Note: x0/x2 are edge 0 (v=va), x1/x3 are edge 1 (v=vb)
      uv.push(0, va, uLen, va, 0, vb, 0, vb, uLen, va, uLen, vb)
    }
  }

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]
    const cls = seg.road.c
    if (!isNear && (cls === 'service' || cls === 'minor')) continue

    const dx = seg.bx - seg.ax
    const dz = seg.bz - seg.az
    const len = seg.len
    if (len < 0.8) continue
    const ux = dx / len
    const uz = dz / len
    // Right perpendicular
    const rx = -uz
    const rz = ux
    const hw = seg.road.w * 0.5
    const y0 = seg.elev0 + (seg.road.b === 1 ? 0.08 : 0)
    const y1 = seg.elev1 + (seg.road.b === 1 ? 0.08 : 0)

    // Main asphalt ribbon (3.0m real-world tile matches Poly Haven asphalt_02)
    pushQuad(
      roadPos, roadNrm, roadUv,
      seg.ax - rx * hw, y0, seg.az - rz * hw,
      seg.ax + rx * hw, y0, seg.az + rz * hw,
      seg.bx - rx * hw, y1, seg.bz - rz * hw,
      seg.bx + rx * hw, y1, seg.bz + rz * hw,
      len, seg.road.w, 3.0, false,
    )

    if (!isNear) continue

    // Footpath curbs for primary/secondary/tertiary (and parapet barriers for bridges)
    if (cls === 'primary' || cls === 'secondary' || cls === 'tertiary' || seg.road.b === 1) {
      const cw = seg.road.b === 1 ? 0.75 : 1.55
      const cyOff = seg.road.b === 1 ? 0.65 : SIDEWALK_TOP_Y - ROAD_SURFACE_Y
      // Left curb/parapet (flipV=true puts v=0 along inner road-facing kerb edge)
      pushQuad(
        curbPos, curbNrm, curbUv,
        seg.ax - rx * (hw + cw), y0 + cyOff, seg.az - rz * (hw + cw),
        seg.ax - rx * hw, y0 + cyOff, seg.az - rz * hw,
        seg.bx - rx * (hw + cw), y1 + cyOff, seg.bz - rz * (hw + cw),
        seg.bx - rx * hw, y1 + cyOff, seg.bz - rz * hw,
        len, cw, 1.8, true,
      )
      // Right curb/parapet (v=0 already lies on inner road-facing kerb edge)
      pushQuad(
        curbPos, curbNrm, curbUv,
        seg.ax + rx * hw, y0 + cyOff, seg.az + rz * hw,
        seg.ax + rx * (hw + cw), y0 + cyOff, seg.az + rz * (hw + cw),
        seg.bx + rx * hw, y1 + cyOff, seg.bz + rz * hw,
        seg.bx + rx * (hw + cw), y1 + cyOff, seg.bz + rz * (hw + cw),
        len, cw, 1.8, false,
      )

      // Concrete bridge deck underside & pillars
      if (seg.road.b === 1 && (y0 > 1.8 || y1 > 1.8)) {
        const midY = (y0 + y1) * 0.5
        if (len >= 12) {
          const mx = (seg.ax + seg.bx) * 0.5
          const mz = (seg.az + seg.bz) * 0.5
          pillarTransforms.push({ x: mx, z: mz, h: midY })
        }
      }

      // Helper: keep roadside props strictly off crossing roads at junctions
      const isClearOfOtherRoads = (px: number, pz: number, ownSeg: OsmRoadSegRef, extraPad = 0.7): boolean => {
        for (let oi = 0; oi < segs.length; oi++) {
          const other = segs[oi]
          if (other === ownSeg) continue
          const vx = other.bx - other.ax
          const vz = other.bz - other.az
          const l2 = vx * vx + vz * vz
          if (l2 < 0.01) continue
          const tt = Math.max(0, Math.min(1, ((px - other.ax) * vx + (pz - other.az) * vz) / l2))
          const d = Math.hypot(px - (other.ax + vx * tt), pz - (other.az + vz * tt))
          if (d < other.road.w * 0.5 + extraPad) return false
        }
        return true
      }

      // Streetlights along major corridors
      if (seg.road.b === 0 && (cls === 'primary' || cls === 'secondary' || cls === 'trunk') && len >= 18) {
        const steps = Math.max(1, Math.floor(len / 34))
        for (let s = 0; s < steps; s++) {
          const t = (s + 0.5) / steps
          const lx = seg.ax + dx * t - rx * (hw + 1.0)
          const lz = seg.az + dz * t - rz * (hw + 1.0)
          if (isClearOfOtherRoads(lx, lz, seg, 0.8)) {
            lampTransforms.push({ x: lx, z: lz, rot: Math.atan2(rx, rz) })
          }
        }
      }

      // Roadside CC0 props placed strictly OUTSIDE the drivable road width (hw + margin) and clear of crossing streets
      if (seg.road.b === 0) {
        const hSeg = hash2(seg.ax * 0.13 + seg.bx * 0.07, seg.az * 0.11 + seg.bz * 0.09)
        if ((cls === 'trunk' || cls === 'primary') && len >= 44 && signTransforms.length < 4 && hSeg > 0.62) {
          const sx = seg.ax + dx * 0.5 + rx * (hw + 2.4)
          const sz = seg.az + dz * 0.5 + rz * (hw + 2.4)
          if (isClearOfOtherRoads(sx, sz, seg, 1.0)) {
            signTransforms.push({ x: sx, z: sz, rot: Math.atan2(ux, uz) })
          }
        }
        if ((cls === 'primary' || cls === 'secondary') && len >= 28 && planterTransforms.length < 14 && hSeg > 0.45 && hSeg < 0.72) {
          const px = seg.ax + dx * 0.35 + rx * (hw + 1.25)
          const pz = seg.az + dz * 0.35 + rz * (hw + 1.25)
          if (isClearOfOtherRoads(px, pz, seg, 0.9)) {
            planterTransforms.push({ x: px, z: pz, rot: Math.atan2(ux, uz) })
          }
        }
        if ((cls === 'secondary' || cls === 'tertiary') && len >= 22 && barrierTransforms.length < 6 && hSeg > 0.91) {
          const bx = seg.ax + dx * 0.65 - rx * (hw + 0.85)
          const bz = seg.az + dz * 0.65 - rz * (hw + 0.85)
          const roadYaw = Math.atan2(ux, uz)
          if (isClearOfOtherRoads(bx, bz, seg, 0.9)) {
            barrierTransforms.push({ x: bx, z: bz, rot: roadYaw })
            coneTransforms.push({ x: bx + ux * 1.4, z: bz + uz * 1.4 })
            coneTransforms.push({ x: bx - ux * 1.4, z: bz - uz * 1.4 })
          }
        }
      }
    }

    // Road markings: solid yellow median on wide two-way arterials + crisp white dashed lane dividers + edge lines
    if (seg.road.w >= 6.4 && len >= 4) {
      const mY0 = y0 + 0.035
      const mY1 = y1 + 0.035
      // Yellow center line on two-way arterial roads
      if (seg.road.o === 0 && seg.road.w >= 9.0) {
        const mw = 0.09
        for (const off of [-0.18, 0.18]) {
          pushQuad(
            yellowPos, null, null,
            seg.ax + rx * (off - mw), mY0, seg.az + rz * (off - mw),
            seg.ax + rx * (off + mw), mY0, seg.az + rz * (off + mw),
            seg.bx + rx * (off - mw), mY1, seg.bz + rz * (off - mw),
            seg.bx + rx * (off + mw), mY1, seg.bz + rz * (off + mw),
          )
        }
      }
      // Subtle white edge shoulder lines for high-contrast road boundaries
      if (seg.road.w >= 7.2) {
        const ew = 0.075
        for (const side of [-1, 1]) {
          const eOff = side * (hw - 0.25)
          pushQuad(
            stripePos, null, null,
            seg.ax + rx * (eOff - ew), mY0, seg.az + rz * (eOff - ew),
            seg.ax + rx * (eOff + ew), mY0, seg.az + rz * (eOff + ew),
            seg.bx + rx * (eOff - ew), mY1, seg.bz + rz * (eOff - ew),
            seg.bx + rx * (eOff + ew), mY1, seg.bz + rz * (eOff + ew),
          )
        }
      }
      // Dashed lane dividers
      const markTarget = seg.road.o === 0 && seg.road.w < 9.0 ? yellowPos : stripePos
      const dashOffsets = seg.road.w >= 11 ? [-hw * 0.5, hw * 0.5] : seg.road.o === 0 && seg.road.w >= 9.0 ? [] : [0]
      const dashLen = 3.4
      const gapLen = 3.8
      const period = dashLen + gapLen
      for (const dOff of dashOffsets) {
        for (let d = 0.6; d + 1.0 < len; d += period) {
          const dEnd = Math.min(len - 0.5, d + dashLen)
          const t0 = d / len
          const t1 = dEnd / len
          const sx0 = seg.ax + dx * t0 + rx * dOff
          const sz0 = seg.az + dz * t0 + rz * dOff
          const sx1 = seg.ax + dx * t1 + rx * dOff
          const sz1 = seg.az + dz * t1 + rz * dOff
          const hy0 = mY0 + (mY1 - mY0) * t0
          const hy1 = mY0 + (mY1 - mY0) * t1
          const mw = 0.095
          pushQuad(
            markTarget, null, null,
            sx0 - rx * mw, hy0, sz0 - rz * mw,
            sx0 + rx * mw, hy0, sz0 + rz * mw,
            sx1 - rx * mw, hy1, sz1 - rz * mw,
            sx1 + rx * mw, hy1, sz1 + rz * mw,
          )
        }
      }
    }
  }

  const mkGeo = (pos: number[], nrm: number[] | null, uv: number[] | null): BufferGeometry | null => {
    if (pos.length === 0) return null
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    if (nrm) g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3))
    if (uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.computeBoundingSphere()
    return g
  }

  return {
    roadGeo: mkGeo(roadPos, roadNrm, roadUv),
    curbGeo: mkGeo(curbPos, curbNrm, curbUv),
    stripeGeo: mkGeo(stripePos, null, null),
    yellowGeo: mkGeo(yellowPos, null, null),
    pillars: pillarTransforms,
    lamps: lampTransforms,
    signs: signTransforms,
    planters: planterTransforms,
    barriers: barrierTransforms,
    cones: coneTransforms,
  }
}

/** Builds merged ShapeGeometry with world-space UVs for chunk polygons (parks or water). */
function buildPolyBatchGeometry(
  polyIndices: number[],
  index: OsmSpatialIndex,
  isWater: boolean,
  yLevel: number,
): BufferGeometry | null {
  const source = isWater ? index.water : index.parks
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []

  for (let i = 0; i < polyIndices.length; i++) {
    const pb = source[polyIndices[i]]
    const pts = pb.poly.pts
    if (pts.length < 3) continue
    const shape = new Shape()
    shape.moveTo(pts[0][0], -pts[0][1])
    for (let k = 1; k < pts.length; k++) {
      shape.lineTo(pts[k][0], -pts[k][1])
    }
    shape.closePath()
    const sg = new ShapeGeometry(shape)
    const pAttr = sg.attributes.position
    const idxAttr = sg.index
    if (idxAttr) {
      for (let j = 0; j < idxAttr.count; j++) {
        const vi = idxAttr.getX(j)
        const wx = pAttr.getX(vi)
        const wz = -pAttr.getY(vi)
        positions.push(wx, yLevel, wz)
        normals.push(0, 1, 0)
        uvs.push(wx * 0.16, wz * 0.16)
      }
    } else {
      for (let j = 0; j < pAttr.count; j++) {
        const wx = pAttr.getX(j)
        const wz = -pAttr.getY(j)
        positions.push(wx, yLevel, wz)
        normals.push(0, 1, 0)
        uvs.push(wx * 0.16, wz * 0.16)
      }
    }
    sg.dispose()
  }

  if (positions.length === 0) return null
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  out.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  out.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  out.computeBoundingSphere()
  return out
}

const _bldgUnitGeo = new BoxGeometry(1, 1, 1)
const _roofUnitGeo = new BoxGeometry(1.02, 0.45, 1.02)
const _trunkGeo = new CylinderGeometry(0.18, 0.3, 3.8, 6)
const _canopyGeo = new DodecahedronGeometry(3.1, 0)
const _pillarGeo = new CylinderGeometry(0.85, 1.05, 1, 8)
const _lampPoleGeo = new CylinderGeometry(0.08, 0.12, 6.2, 6)
const _lampHeadGeo = new BoxGeometry(1.1, 0.16, 0.36)

interface InstancedItem {
  x: number
  y: number
  z: number
  rotY: number
  sx: number
  sy: number
  sz: number
}

/** Lightweight generic InstancedMesh renderer for normalized CC0 GLB assets. */
function StaticGlbInstanced({
  asset,
  items,
  receiveShadow = false,
}: {
  asset: NormalizedAssetMesh
  items: InstancedItem[]
  receiveShadow?: boolean
}) {
  const ref = useRef<InstancedMesh>(null)
  useEffect(() => {
    const m = ref.current
    if (!m || items.length === 0) return
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      _tmpObj.position.set(it.x, it.y, it.z)
      _tmpObj.rotation.set(0, it.rotY, 0)
      _tmpObj.scale.set(it.sx, it.sy, it.sz)
      _tmpObj.updateMatrix()
      m.setMatrixAt(i, _tmpObj.matrix)
    }
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [items])

  if (items.length === 0) return null
  return (
    <instancedMesh
      ref={ref}
      args={[asset.geometry, asset.material, items.length]}
      castShadow={false}
      receiveShadow={receiveShadow}
    />
  )
}

function OsmChunkMesh({
  chunk,
  index,
  isNear,
  isMobile,
  envPack,
  roadMat,
  curbMat,
  stripeMat,
  yellowMat,
  resMat,
  commMat,
  officeMat,
  roofMat,
  parkMat,
  waterMat,
  trunkMat,
  canopyMat,
  pillarMat,
  lampPoleMat,
  lampHeadMat,
}: {
  chunk: OsmChunkData
  index: OsmSpatialIndex
  isNear: boolean
  isMobile: boolean
  envPack: LoadedEnvAssetPack | null
  roadMat: MeshStandardMaterial
  curbMat: MeshStandardMaterial
  stripeMat: MeshBasicMaterial
  yellowMat: MeshBasicMaterial
  resMat: MeshStandardMaterial
  commMat: MeshStandardMaterial
  officeMat: MeshStandardMaterial
  roofMat: MeshStandardMaterial
  parkMat: MeshStandardMaterial
  waterMat: MeshStandardMaterial
  trunkMat: MeshStandardMaterial
  canopyMat: MeshStandardMaterial
  pillarMat: MeshStandardMaterial
  lampPoleMat: MeshStandardMaterial
  lampHeadMat: MeshStandardMaterial
}) {
  const resRef = useRef<InstancedMesh>(null)
  const commRef = useRef<InstancedMesh>(null)
  const officeRef = useRef<InstancedMesh>(null)
  const roofRef = useRef<InstancedMesh>(null)
  const trunkRef = useRef<InstancedMesh>(null)
  const canopyRef = useRef<InstancedMesh>(null)
  const pillarRef = useRef<InstancedMesh>(null)
  const lampPoleRef = useRef<InstancedMesh>(null)
  const lampHeadRef = useRef<InstancedMesh>(null)

  const geos = useMemo(() => {
    const roadPack = buildChunkRoadGeometries(chunk.roads, isNear)
    const parkGeo = buildPolyBatchGeometry(chunk.parks, index, false, 0.025)
    const waterGeo = buildPolyBatchGeometry(chunk.water, index, true, 0.03)
    return { ...roadPack, parkGeo, waterGeo }
  }, [chunk, index, isNear])

  useEffect(() => {
    return () => {
      geos.roadGeo?.dispose()
      geos.curbGeo?.dispose()
      geos.stripeGeo?.dispose()
      geos.yellowGeo?.dispose()
      geos.parkGeo?.dispose()
      geos.waterGeo?.dispose()
    }
  }, [geos])

  // Preserve 100% of original city building geometry & hierarchy:
  //   - Restore compact low/mid-rise CC0 Kenney GLB houses (house_a..k.glb) on their exact original footprints & materials
  //   - Partition remaining multi-story towerIndices across 3 pure-PBR MeshStandardMaterial Indian architectural styles
  // Total rendered buildings ALWAYS equals chunk.buildings.length (0 deleted, 0 hidden).
  const { resIndices, commIndices, officeIndices, towerRoofIndices, houseBuckets } = useMemo(() => {
    const cc0Count = isNear && envPack ? envPack.buildings.length : 0
    const res: number[] = []
    const comm: number[] = []
    const office: number[] = []
    const towers: number[] = []
    const buckets: InstancedItem[][] = cc0Count > 0 ? Array.from({ length: cc0Count }, () => []) : []
    const bldgs = index.data.buildings
    const list = chunk.buildings
    for (let i = 0; i < list.length; i++) {
      const bi = list[i]
      const [bx, bz, bw, bd, ang, h, minH, colour] = bldgs[bi]
      const wallH = Math.max(3.5, h - minH)
      const maxDim = Math.max(bw, bd)
      const minDim = Math.max(0.1, Math.min(bw, bd))
      const aspect = maxDim / minDim
      if (cc0Count > 0 && wallH <= 14.5 && maxDim <= 24 && minDim >= 5.5 && aspect <= 2.15) {
        const vIdx = Math.abs(Math.floor(hash2(bx * 0.7, bz * 0.9) * cc0Count)) % cc0Count
        buckets[vIdx].push({
          x: bx,
          y: minH,
          z: bz,
          rotY: -ang,
          sx: bw,
          sy: wallH,
          sz: bd,
        })
      } else {
        towers.push(bi)
        const kind = classifyBengaluruBuilding(bx, bz, bw, bd, wallH, colour)
        if (kind === 'office') office.push(bi)
        else if (kind === 'commercial') comm.push(bi)
        else res.push(bi)
      }
    }
    return {
      resIndices: res,
      commIndices: comm,
      officeIndices: office,
      towerRoofIndices: towers,
      houseBuckets: buckets,
    }
  }, [chunk.buildings, index.data.buildings, isNear, envPack])

  // Populate deterministic real park trees, bushes & grass inside real OSM park polygons (Near chunks only)
  const { treeCoords, treeLargeItems, treeSmallItems, bushItems, grassItems } = useMemo(() => {
    if (!isNear || chunk.parks.length === 0) {
      return { treeCoords: [], treeLargeItems: [], treeSmallItems: [], bushItems: [], grassItems: [] }
    }
    const pts: Array<{ x: number; z: number; s: number; shade: number }> = []
    const large: InstancedItem[] = []
    const small: InstancedItem[] = []
    const bushes: InstancedItem[] = []
    const grasses: InstancedItem[] = []
    const maxTrees = isMobile ? 75 : 110
    const maxBushes = isMobile ? 22 : 48
    const maxGrass = isMobile ? 35 : 70

    for (const pi of chunk.parks) {
      const pb = index.parks[pi]
      const count = Math.min(28, Math.max(2, Math.floor(pb.area / 1200)))
      for (let k = 0; k < count; k++) {
        const hx = hash2(pb.cx + k * 13.7, pb.cz - k * 7.3)
        const hz = hash2(pb.cz + k * 19.1, pb.cx + k * 5.9)
        const tx = pb.minX + (pb.maxX - pb.minX) * hx
        const tz = pb.minZ + (pb.maxZ - pb.minZ) * hz
        if (!pointInPoly(tx, tz, pb.poly.pts)) continue
        const s = 0.8 + hx * 0.65
        const shade = 0.78 + hz * 0.42
        pts.push({ x: tx, z: tz, s, shade })
        if (hx > 0.42) {
          large.push({ x: tx, y: 0.02, z: tz, rotY: hz * Math.PI * 2, sx: s, sy: s, sz: s })
        } else {
          small.push({ x: tx, y: 0.02, z: tz, rotY: hx * Math.PI * 2, sx: s * 1.05, sy: s * 1.05, sz: s * 1.05 })
        }
        if (bushes.length < maxBushes && k % 2 === 0) {
          const bs = 0.85 + hz * 0.75
          bushes.push({ x: tx + (hx - 0.5) * 4.2, y: 0.02, z: tz + (hz - 0.5) * 4.2, rotY: hx * 6.28, sx: bs, sy: bs, sz: bs })
        }
        if (grasses.length < maxGrass && k % 2 === 1) {
          const gs = 0.9 + hx * 0.8
          grasses.push({ x: tx + (hz - 0.5) * 5.0, y: 0.02, z: tz + (hx - 0.5) * 5.0, rotY: hz * 6.28, sx: gs, sy: gs, sz: gs })
        }
        if (pts.length >= maxTrees) break
      }
      if (pts.length >= maxTrees) break
    }
    return { treeCoords: pts, treeLargeItems: large, treeSmallItems: small, bushItems: bushes, grassItems: grasses }
  }, [chunk.parks, index.parks, isNear, isMobile])

  // Convert street props into InstancedItem arrays when CC0 props are available
  const propItems = useMemo(() => {
    const lamps: InstancedItem[] = geos.lamps.map((l) => ({
      x: l.x, y: 0, z: l.z, rotY: l.rot, sx: 1, sy: 1, sz: 1,
    }))
    const pillars: InstancedItem[] = geos.pillars.map((p) => ({
      x: p.x, y: 0, z: p.z, rotY: 0, sx: 1.85, sy: Math.max(0.5, p.h - 0.05), sz: 1.85,
    }))
    const signs: InstancedItem[] = geos.signs.map((s) => ({
      x: s.x, y: 0, z: s.z, rotY: s.rot, sx: 1, sy: 1, sz: 1,
    }))
    const planters: InstancedItem[] = geos.planters.map((p) => ({
      x: p.x, y: 0.08, z: p.z, rotY: p.rot, sx: 1.1, sy: 1.1, sz: 1.1,
    }))
    const barriers: InstancedItem[] = geos.barriers.map((b) => ({
      x: b.x, y: 0, z: b.z, rotY: b.rot, sx: 1, sy: 1, sz: 1,
    }))
    const cones: InstancedItem[] = geos.cones.map((c) => ({
      x: c.x, y: 0, z: c.z, rotY: 0, sx: 1, sy: 1, sz: 1,
    }))
    return { lamps, pillars, signs, planters, barriers, cones }
  }, [geos.lamps, geos.pillars, geos.signs, geos.planters, geos.barriers, geos.cones])

  // Populate all 3 Bengaluru architectural InstancedMesh buckets + shared concrete rooftops
  useEffect(() => {
    const bldgs = index.data.buildings
    const fillBucket = (
      mesh: InstancedMesh | null,
      indices: number[],
      kind: 'residential' | 'commercial' | 'office',
    ) => {
      if (!mesh || indices.length === 0) return
      for (let i = 0; i < indices.length; i++) {
        const [bx, bz, bw, bd, ang, h, minH, colour] = bldgs[indices[i]]
        const wallH = Math.max(3.5, h - minH)
        _tmpObj.position.set(bx, minH + wallH * 0.5, bz)
        _tmpObj.rotation.set(0, -ang, 0)
        _tmpObj.scale.set(bw, wallH, bd)
        _tmpObj.updateMatrix()
        mesh.setMatrixAt(i, _tmpObj.matrix)
        pickBuildingTint(kind, bx, bz, colour, _tmpCol)
        mesh.setColorAt(i, _tmpCol)
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    }

    fillBucket(resRef.current, resIndices, 'residential')
    fillBucket(commRef.current, commIndices, 'commercial')
    fillBucket(officeRef.current, officeIndices, 'office')

    const rm = roofRef.current
    if (rm && towerRoofIndices.length > 0) {
      for (let i = 0; i < towerRoofIndices.length; i++) {
        const [bx, bz, bw, bd, ang, h, minH] = bldgs[towerRoofIndices[i]]
        const wallH = Math.max(3.5, h - minH)
        _tmpObj.position.set(bx, minH + wallH + 0.22, bz)
        _tmpObj.rotation.set(0, -ang, 0)
        _tmpObj.scale.set(bw, 1, bd)
        _tmpObj.updateMatrix()
        rm.setMatrixAt(i, _tmpObj.matrix)
      }
      rm.instanceMatrix.needsUpdate = true
      rm.computeBoundingSphere()
    }
  }, [resIndices, commIndices, officeIndices, towerRoofIndices, index.data.buildings])

  const useCc0Trees = Boolean(envPack?.treeLarge && envPack?.treeSmall)
  const useCc0Lamps = Boolean(envPack?.lightCurved)
  const useCc0Pillars = Boolean(envPack?.bridgePillar)

  // Procedural fallback trees (used only while CC0 trees load or if remote URLs fail)
  useEffect(() => {
    if (useCc0Trees) return
    const tm = trunkRef.current
    const cm = canopyRef.current
    if (!tm || !cm || treeCoords.length === 0) return
    for (let i = 0; i < treeCoords.length; i++) {
      const t = treeCoords[i]
      _tmpObj.position.set(t.x, 1.9 * t.s, t.z)
      _tmpObj.rotation.set(0, t.x * 0.2, 0)
      _tmpObj.scale.set(t.s, t.s, t.s)
      _tmpObj.updateMatrix()
      tm.setMatrixAt(i, _tmpObj.matrix)

      _tmpObj.position.set(t.x, 4.9 * t.s, t.z)
      _tmpObj.rotation.set(t.z * 0.1, t.x * 0.3, 0)
      _tmpObj.scale.set(t.s * 1.15, t.s * 0.78, t.s * 1.05)
      _tmpObj.updateMatrix()
      cm.setMatrixAt(i, _tmpObj.matrix)
      _tmpCol.setRGB(0.18 * t.shade, 0.42 * t.shade, 0.21 * t.shade)
      cm.setColorAt(i, _tmpCol)
    }
    tm.instanceMatrix.needsUpdate = true
    tm.computeBoundingSphere()
    cm.instanceMatrix.needsUpdate = true
    if (cm.instanceColor) cm.instanceColor.needsUpdate = true
    cm.computeBoundingSphere()
  }, [treeCoords, useCc0Trees])

  // Procedural fallback bridge support pillars
  useEffect(() => {
    if (useCc0Pillars) return
    const pm = pillarRef.current
    if (!pm || geos.pillars.length === 0) return
    for (let i = 0; i < geos.pillars.length; i++) {
      const p = geos.pillars[i]
      _tmpObj.position.set(p.x, p.h * 0.5, p.z)
      _tmpObj.rotation.set(0, 0, 0)
      _tmpObj.scale.set(1, Math.max(0.5, p.h - 0.1), 1)
      _tmpObj.updateMatrix()
      pm.setMatrixAt(i, _tmpObj.matrix)
    }
    pm.instanceMatrix.needsUpdate = true
    pm.computeBoundingSphere()
  }, [geos.pillars, useCc0Pillars])

  // Procedural fallback streetlamps (also keeps night emissive glow heads when CC0 curved poles are active)
  useEffect(() => {
    const pm = lampPoleRef.current
    const hm = lampHeadRef.current
    if (!hm || geos.lamps.length === 0) return
    for (let i = 0; i < geos.lamps.length; i++) {
      const l = geos.lamps[i]
      if (pm && !useCc0Lamps) {
        _tmpObj.position.set(l.x, 3.1, l.z)
        _tmpObj.rotation.set(0, l.rot, 0)
        _tmpObj.scale.set(1, 1, 1)
        _tmpObj.updateMatrix()
        pm.setMatrixAt(i, _tmpObj.matrix)
      }
      const headOff = useCc0Lamps ? 1.55 : 0.45
      const headY = useCc0Lamps ? 6.45 : 6.2
      _tmpObj.position.set(l.x + Math.sin(l.rot) * headOff, headY, l.z + Math.cos(l.rot) * headOff)
      _tmpObj.rotation.set(0, l.rot, 0)
      _tmpObj.scale.set(useCc0Lamps ? 0.65 : 1, 1, useCc0Lamps ? 0.85 : 1)
      _tmpObj.updateMatrix()
      hm.setMatrixAt(i, _tmpObj.matrix)
    }
    if (pm && !useCc0Lamps) {
      pm.instanceMatrix.needsUpdate = true
      pm.computeBoundingSphere()
    }
    hm.instanceMatrix.needsUpdate = true
    hm.computeBoundingSphere()
  }, [geos.lamps, useCc0Lamps])

  return (
    <group>
      {geos.parkGeo && <mesh geometry={geos.parkGeo} material={parkMat} receiveShadow={isNear} />}
      {geos.waterGeo && <mesh geometry={geos.waterGeo} material={waterMat} />}
      {geos.roadGeo && <mesh geometry={geos.roadGeo} material={roadMat} receiveShadow={isNear} />}
      {isNear && geos.curbGeo && <mesh geometry={geos.curbGeo} material={curbMat} receiveShadow />}
      {isNear && geos.stripeGeo && <mesh geometry={geos.stripeGeo} material={stripeMat} />}
      {isNear && geos.yellowGeo && <mesh geometry={geos.yellowGeo} material={yellowMat} />}

      {/* Multi-story Bengaluru Architectural Towers (pure MeshStandardMaterial + 2K CC0 PBR) */}
      {resIndices.length > 0 && (
        <instancedMesh
          key={'res-' + resIndices.length}
          ref={resRef}
          args={[_bldgUnitGeo, resMat, resIndices.length]}
          castShadow={false}
          receiveShadow={isNear}
        />
      )}
      {commIndices.length > 0 && (
        <instancedMesh
          key={'com-' + commIndices.length}
          ref={commRef}
          args={[_bldgUnitGeo, commMat, commIndices.length]}
          castShadow={false}
          receiveShadow={isNear}
        />
      )}
      {officeIndices.length > 0 && (
        <instancedMesh
          key={'off-' + officeIndices.length}
          ref={officeRef}
          args={[_bldgUnitGeo, officeMat, officeIndices.length]}
          castShadow={false}
          receiveShadow={isNear}
        />
      )}
      {towerRoofIndices.length > 0 && (
        <instancedMesh
          key={'rf-' + towerRoofIndices.length}
          ref={roofRef}
          args={[_roofUnitGeo, roofMat, towerRoofIndices.length]}
        />
      )}

      {/* Restored original CC0 Kenney City Kit residential buildings (original geometry & atlas materials) */}
      {isNear && envPack && houseBuckets.map((items, vIdx) => (
        <StaticGlbInstanced
          key={envPack.buildings[vIdx].id + '-' + items.length}
          asset={envPack.buildings[vIdx]}
          items={items}
          receiveShadow
        />
      ))}

      {/* Real CC0 Vegetation inside real OSM parks (Kenney Trees + Quaternius Stylized Nature Bushes/Grass) */}
      {isNear && useCc0Trees && envPack ? (
        <>
          {envPack.treeLarge && <StaticGlbInstanced key={'tl-' + treeLargeItems.length} asset={envPack.treeLarge} items={treeLargeItems} />}
          {envPack.treeSmall && <StaticGlbInstanced key={'ts-' + treeSmallItems.length} asset={envPack.treeSmall} items={treeSmallItems} />}
          {envPack.bush && <StaticGlbInstanced key={'bs-' + bushItems.length} asset={envPack.bush} items={bushItems} />}
          {envPack.grass && <StaticGlbInstanced key={'gr-' + grassItems.length} asset={envPack.grass} items={grassItems} />}
        </>
      ) : (
        isNear && treeCoords.length > 0 && (
          <>
            <instancedMesh ref={trunkRef} args={[_trunkGeo, trunkMat, treeCoords.length]} />
            <instancedMesh ref={canopyRef} args={[_canopyGeo, canopyMat, treeCoords.length]} />
          </>
        )
      )}

      {/* Real CC0 Flyover Bridge Support Pillars */}
      {isNear && geos.pillars.length > 0 && (
        useCc0Pillars && envPack?.bridgePillar ? (
          <StaticGlbInstanced key={'bp-' + propItems.pillars.length} asset={envPack.bridgePillar} items={propItems.pillars} />
        ) : (
          <instancedMesh ref={pillarRef} args={[_pillarGeo, pillarMat, geos.pillars.length]} />
        )
      )}

      {/* Real CC0 Curved Streetlights + Night Glow Heads */}
      {isNear && geos.lamps.length > 0 && (
        <>
          {useCc0Lamps && envPack?.lightCurved ? (
            <StaticGlbInstanced key={'lc-' + propItems.lamps.length} asset={envPack.lightCurved} items={propItems.lamps} />
          ) : (
            <instancedMesh ref={lampPoleRef} args={[_lampPoleGeo, lampPoleMat, geos.lamps.length]} />
          )}
          <instancedMesh ref={lampHeadRef} args={[_lampHeadGeo, lampHeadMat, geos.lamps.length]} />
        </>
      )}

      {/* Real CC0 Highway Corridor Signs, Sidewalk Planters, Road-Work Barriers & Cones */}
      {isNear && envPack?.signHighway && propItems.signs.length > 0 && (
        <StaticGlbInstanced key={'sg-' + propItems.signs.length} asset={envPack.signHighway} items={propItems.signs} />
      )}
      {isNear && envPack?.planter && propItems.planters.length > 0 && (
        <StaticGlbInstanced key={'pl-' + propItems.planters.length} asset={envPack.planter} items={propItems.planters} />
      )}
      {isNear && envPack?.barrier && propItems.barriers.length > 0 && (
        <StaticGlbInstanced key={'br-' + propItems.barriers.length} asset={envPack.barrier} items={propItems.barriers} />
      )}
      {isNear && envPack?.cone && propItems.cones.length > 0 && (
        <StaticGlbInstanced key={'cn-' + propItems.cones.length} asset={envPack.cone} items={propItems.cones} />
      )}
    </group>
  )
}

/** Realistic R/Y/G traffic signals only at major detected Bengaluru intersections near player. */
function OsmTrafficSignals({ graph }: { graph: OsmRoadGraph }) {
  const [center, setCenter] = useState<[number, number]>([0, 0])
  const lastCheck = useRef(0)
  const nsRedRef = useRef<InstancedMesh>(null)
  const nsYelRef = useRef<InstancedMesh>(null)
  const nsGrnRef = useRef<InstancedMesh>(null)
  const ewRedRef = useRef<InstancedMesh>(null)
  const ewYelRef = useRef<InstancedMesh>(null)
  const ewGrnRef = useRef<InstancedMesh>(null)

  const nearby = useMemo(() => {
    return graph.signals.filter((s) => Math.hypot(s.x - center[0], s.z - center[1]) <= 620)
  }, [graph.signals, center])

  const poleGeo = useMemo(() => new CylinderGeometry(0.11, 0.14, 5.4, 6), [])
  const armGeo = useMemo(() => new BoxGeometry(3.8, 0.18, 0.18), [])
  const housingGeo = useMemo(() => new BoxGeometry(0.5, 1.35, 0.42), [])
  const bulbGeo = useMemo(() => new BoxGeometry(0.28, 0.28, 0.48), [])
  const stopLineGeo = useMemo(() => new PlaneGeometry(7.2, 0.48), [])
  const zebraGeo = useMemo(() => new PlaneGeometry(0.58, 2.6), [])
  const poleMat = useMemo(() => new MeshStandardMaterial({ color: '#334155', roughness: 0.55, metalness: 0.7 }), [])
  const houseMat = useMemo(() => new MeshStandardMaterial({ color: '#111827', roughness: 0.6 }), [])
  const redMat = useMemo(() => new MeshBasicMaterial({ color: '#ff2b2b' }), [])
  const yelMat = useMemo(() => new MeshBasicMaterial({ color: '#fbbf24' }), [])
  const grnMat = useMemo(() => new MeshBasicMaterial({ color: '#22c55e' }), [])
  const markingMat = useMemo(() => new MeshBasicMaterial({ color: '#f8fafc', polygonOffset: true, polygonOffsetFactor: -3 }), [])
  const sigTickRef = useRef(1)
  const lastPhaseSigRef = useRef('')

  useEffect(() => {
    lastPhaseSigRef.current = ''
    sigTickRef.current = 1
  }, [nearby])

  useEffect(() => {
    return () => {
      poleGeo.dispose(); armGeo.dispose(); housingGeo.dispose(); bulbGeo.dispose()
      stopLineGeo.dispose(); zebraGeo.dispose()
      poleMat.dispose(); houseMat.dispose(); redMat.dispose(); yelMat.dispose(); grnMat.dispose(); markingMat.dispose()
    }
  }, [poleGeo, armGeo, housingGeo, bulbGeo, stopLineGeo, zebraGeo, poleMat, houseMat, redMat, yelMat, grnMat, markingMat])

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05)
    osmWorld.elapsedSec += dt
    lastCheck.current += dt
    if (lastCheck.current > 2.0) {
      lastCheck.current = 0
      if (Math.hypot(osmWorld.playerX - center[0], osmWorld.playerZ - center[1]) > 140) {
        setCenter([osmWorld.playerX, osmWorld.playerZ])
      }
    }

    // Throttle traffic signal bulb updates to 4Hz and only upload GPU buffers when a light actually changes!
    sigTickRef.current += dt
    if (sigTickRef.current < 0.25) return
    sigTickRef.current = 0

    const nsR = nsRedRef.current, nsY = nsYelRef.current, nsG = nsGrnRef.current
    const ewR = ewRedRef.current, ewY = ewYelRef.current, ewG = ewGrnRef.current
    if (!nsR || !nsY || !nsG || !ewR || !ewY || !ewG) return

    let sigHash = ''
    for (let i = 0; i < nearby.length; i++) {
      const ph = evaluateOsmSignal(nearby[i], osmWorld.elapsedSec)
      sigHash += ph.ns[0] + ph.ew[0]
    }
    if (sigHash === lastPhaseSigRef.current) return
    lastPhaseSigRef.current = sigHash

    const hide = (m: InstancedMesh, idx: number) => {
      _mat.makeScale(0, 0, 0)
      m.setMatrixAt(idx, _mat)
    }
    const show = (m: InstancedMesh, idx: number, x: number, y: number, z: number) => {
      _mat.makeTranslation(x, y, z)
      m.setMatrixAt(idx, _mat)
    }

    for (let i = 0; i < nearby.length; i++) {
      const s = nearby[i]
      const ph = evaluateOsmSignal(s, osmWorld.elapsedSec)
      // NS gantry bulbs
      ph.ns === 'red' ? show(nsR, i, s.x - 4.2, s.y + 5.75, s.z - 5.2) : hide(nsR, i)
      ph.ns === 'yellow' ? show(nsY, i, s.x - 4.2, s.y + 5.38, s.z - 5.2) : hide(nsY, i)
      ph.ns === 'green' ? show(nsG, i, s.x - 4.2, s.y + 5.01, s.z - 5.2) : hide(nsG, i)
      // EW gantry bulbs
      ph.ew === 'red' ? show(ewR, i, s.x + 5.2, s.y + 5.75, s.z + 4.2) : hide(ewR, i)
      ph.ew === 'yellow' ? show(ewY, i, s.x + 5.2, s.y + 5.38, s.z + 4.2) : hide(ewY, i)
      ph.ew === 'green' ? show(ewG, i, s.x + 5.2, s.y + 5.01, s.z + 4.2) : hide(ewG, i)
    }
    nsR.instanceMatrix.needsUpdate = true
    nsY.instanceMatrix.needsUpdate = true
    nsG.instanceMatrix.needsUpdate = true
    ewR.instanceMatrix.needsUpdate = true
    ewY.instanceMatrix.needsUpdate = true
    ewG.instanceMatrix.needsUpdate = true
  })

  if (nearby.length === 0) return null

  return (
    <group>
      {nearby.map((s) => (
        <group key={s.id} position={[s.x, s.y, s.z]}>
          {/* NS signal pole + mast */}
          <mesh geometry={poleGeo} material={poleMat} position={[-6.0, 2.7, -5.2]} />
          <mesh geometry={armGeo} material={poleMat} position={[-4.2, 5.25, -5.2]} />
          <mesh geometry={housingGeo} material={houseMat} position={[-4.2, 5.38, -5.2]} />
          {/* EW signal pole + mast */}
          <mesh geometry={poleGeo} material={poleMat} position={[5.2, 2.7, 6.0]} />
          <mesh geometry={armGeo} material={poleMat} position={[5.2, 5.25, 4.2]} rotation={[0, Math.PI / 2, 0]} />
          <mesh geometry={housingGeo} material={houseMat} position={[5.2, 5.38, 4.2]} rotation={[0, Math.PI / 2, 0]} />
          {/* Crisp Pedestrian Zebra Crossings & White Stop Lines (shared geometries/material!) */}
          {s.armAngles.slice(0, 4).map((ang, ai) => (
            <group key={ai} rotation={[0, ang, 0]}>
              <mesh geometry={stopLineGeo} material={markingMat} position={[0, 0.1, 7.6]} rotation={[-Math.PI / 2, 0, 0]} />
              {[-2.8, -1.7, -0.6, 0.6, 1.7, 2.8].map((zx) => (
                <mesh key={zx} geometry={zebraGeo} material={markingMat} position={[zx, 0.105, 5.5]} rotation={[-Math.PI / 2, 0, 0]} />
              ))}
            </group>
          ))}
        </group>
      ))}
      <instancedMesh ref={nsRedRef} args={[bulbGeo, redMat, nearby.length]} frustumCulled={false} />
      <instancedMesh ref={nsYelRef} args={[bulbGeo, yelMat, nearby.length]} frustumCulled={false} />
      <instancedMesh ref={nsGrnRef} args={[bulbGeo, grnMat, nearby.length]} frustumCulled={false} />
      <instancedMesh ref={ewRedRef} args={[bulbGeo, redMat, nearby.length]} frustumCulled={false} />
      <instancedMesh ref={ewYelRef} args={[bulbGeo, yelMat, nearby.length]} frustumCulled={false} />
      <instancedMesh ref={ewGrnRef} args={[bulbGeo, grnMat, nearby.length]} frustumCulled={false} />
    </group>
  )
}

/** In-world glowing taxi pickup / dropoff beacons synced to active job. */
function ActiveJobBeacons() {
  const pickupRef = useRef<Object3D>(null)
  const dropoffRef = useRef<Object3D>(null)
  const tRef = useRef(0)

  useFrame((_, raw) => {
    tRef.current += Math.min(raw, 0.05)
    const p = osmWorld.activePickup
    if (pickupRef.current) {
      pickupRef.current.visible = !!p
      if (p) {
        const surf = osmWorld.sampleSurface(p[0], p[1])
        pickupRef.current.position.set(p[0], surf.elevationY + 0.2, p[1])
        pickupRef.current.rotation.y = tRef.current * 1.4
      }
    }
    const d = osmWorld.activeDropoff
    if (dropoffRef.current) {
      dropoffRef.current.visible = !!d
      if (d) {
        const surf = osmWorld.sampleSurface(d[0], d[1])
        dropoffRef.current.position.set(d[0], surf.elevationY + 0.2, d[1])
        dropoffRef.current.rotation.y = -tRef.current * 1.4
      }
    }
  })

  return (
    <>
      <group ref={pickupRef} visible={false}>
        <mesh position={[0, 4.5, 0]}>
          <cylinderGeometry args={[0.28, 0.9, 9, 12, 1, true]} />
          <meshBasicMaterial color="#22c55e" transparent opacity={0.26} side={DoubleSide} depthWrite={false} />
        </mesh>
      </group>
      <group ref={dropoffRef} visible={false}>
        <mesh position={[0, 4.5, 0]}>
          <cylinderGeometry args={[0.28, 0.9, 9, 12, 1, true]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.28} side={DoubleSide} depthWrite={false} />
        </mesh>
      </group>
    </>
  )
}

export function BengaluruOsmWorld({
  index,
  graph,
  time = 'Day',
}: {
  index: OsmSpatialIndex
  graph: OsmRoadGraph
  time?: Time
}) {
  const camera = useThree((s) => s.camera)
  const night = time === 'Night' || time === 'Evening'
  const [streamCenter, setStreamCenter] = useState<[number, number]>([osmWorld.playerX, osmWorld.playerZ])
  const [envPack, setEnvPack] = useState<LoadedEnvAssetPack | null>(null)
  const [pbrPack, setPbrPack] = useState<BengaluruPbrPack | null>(null)
  const isMobile = useMemo(() => isMobileEnv(), [])
  const timerRef = useRef(0)

  // Async load CC0 GLB props/vegetation + verified CC0 2K PBR city texture pack
  useEffect(() => {
    let active = true
    loadEnvAssetPack().then((pack) => {
      if (active) setEnvPack(pack)
    })
    loadBengaluruPbrPack().then((pack) => {
      if (active) setPbrPack(pack)
    })
    return () => {
      active = false
    }
  }, [])

  // Instant procedural fallbacks stay visible on frame 1 until 2K PBR textures arrive
  const fallbackFacadeTex = useMemo(() => createBuildingFacadeTexture(night), [night])
  const fallbackAsphaltTex = useMemo(() => createAsphaltTileTexture(), [])
  const fallbackSidewalkTex = useMemo(() => createSidewalkTileTexture(), [])

  const matsPack = useMemo(() => {
    const pbrMats = buildBengaluruCityMaterials(pbrPack, {
      night,
      fallbackFacadeTex,
      fallbackAsphaltTex,
      fallbackSidewalkTex,
    })
    const { ownedTextures, ...sharedPbrMats } = pbrMats
    const stripeMat = new MeshBasicMaterial({ color: '#e5e7eb', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
    const yellowMat = new MeshBasicMaterial({ color: '#f5b82e', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
    const waterMat = new MeshStandardMaterial({
      color: night ? '#0e3652' : '#1b7699',
      roughness: 0.14,
      metalness: 0.48,
      side: DoubleSide,
    })
    const trunkMat = new MeshStandardMaterial({ color: '#5c4033', roughness: 0.95 })
    const canopyMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 })
    const lampPoleMat = new MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.7 })
    const lampHeadMat = new MeshStandardMaterial({
      color: night ? '#fff3c4' : '#cbd5e1',
      emissive: night ? '#ffbf47' : '#000000',
      emissiveIntensity: night ? 2.1 : 0,
      roughness: 0.3,
    })
    return {
      ownedTextures,
      mats: {
        ...sharedPbrMats,
        stripeMat,
        yellowMat,
        waterMat,
        trunkMat,
        canopyMat,
        lampPoleMat,
        lampHeadMat,
      },
    }
  }, [pbrPack, night, fallbackFacadeTex, fallbackAsphaltTex, fallbackSidewalkTex])

  const mats = matsPack.mats

  useEffect(() => {
    return () => {
      Object.values(matsPack.mats).forEach((m) => m.dispose())
      matsPack.ownedTextures.forEach((t) => t.dispose())
    }
  }, [matsPack])

  useEffect(() => {
    return () => {
      fallbackFacadeTex.dispose()
      fallbackAsphaltTex.dispose()
      fallbackSidewalkTex.dispose()
    }
  }, [fallbackFacadeTex, fallbackAsphaltTex, fallbackSidewalkTex])

  // Stream chunks smoothly around player/camera every ~0.6s
  useFrame((_, raw) => {
    timerRef.current += Math.min(raw, 0.05)
    if (timerRef.current < 0.6) return
    timerRef.current = 0
    const px = camera.position.x
    const pz = camera.position.z
    if (Math.hypot(px - streamCenter[0], pz - streamCenter[1]) > 140) {
      setStreamCenter([px, pz])
    }
  })

  const visibleChunks = useMemo(() => {
    const out: Array<{ chunk: OsmChunkData; isNear: boolean }> = []
    const ccx = chunkCoord(streamCenter[0])
    const ccz = chunkCoord(streamCenter[1])
    const span = Math.ceil(MID_DIST / CHUNK_SIZE) + 1
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const key = `${ccx + dx},${ccz + dz}`
        const c = index.chunks.get(key)
        if (!c) continue
        const d = Math.hypot(c.worldX - streamCenter[0], c.worldZ - streamCenter[1])
        if (d > MID_DIST + CHUNK_SIZE * 0.6) continue
        out.push({ chunk: c, isNear: d <= NEAR_DIST + CHUNK_SIZE * 0.4 })
      }
    }
    return out
  }, [index, streamCenter])

  // Ground terrain spanning beyond the full real Bengaluru bounding box into horizon fog
  const groundGeo = useMemo(() => new PlaneGeometry(WORLD_HALF_W * 2.8, WORLD_HALF_D * 2.8), [])
  useEffect(() => () => groundGeo.dispose(), [groundGeo])

  return (
    <group>
      {/* Real-scale Bengaluru base earth plane textured with CC0 Poly Haven dry_ground_01 PBR */}
      <mesh
        geometry={groundGeo}
        material={mats.groundMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.02, 0]}
        receiveShadow
      />

      {/* Streamed 450m × 450m Real OpenStreetMap Chunks */}
      {visibleChunks.map(({ chunk, isNear }) => (
        <OsmChunkMesh
          key={`${chunk.key}-${isNear ? 'n' : 'm'}`}
          chunk={chunk}
          index={index}
          isNear={isNear}
          isMobile={isMobile}
          envPack={envPack}
          {...mats}
        />
      ))}

      {/* Real-scale Bengaluru R/Y/G traffic signals at major corridors */}
      <OsmTrafficSignals graph={graph} />

      {/* Active Taxi / Delivery Pickup & Dropoff Markers */}
      <ActiveJobBeacons />
    </group>
  )
}
