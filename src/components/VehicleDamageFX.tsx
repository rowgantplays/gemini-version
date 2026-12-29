/**
 * Procedural 3D Visual Vehicle Damage, Engine Smoke/Steam & Tyre Skid Marks Pool.
 * Attaches directly to vehicle chassis group (zero extra GLBs needed, mobile-friendly).
 */

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, DoubleSide, InstancedMesh, Matrix4, Object3D, SRGBColorSpace } from 'three'
import type { VehicleDef } from '../../catalog'
import type { VehicleDamageZones } from '../modules/contracts'

function makeCrackTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.clearRect(0, 0, 256, 128)
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)'
  ctx.lineWidth = 2.2
  const ox = 116
  const oy = 62
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (i % 2) * 0.2
    ctx.beginPath()
    ctx.moveTo(ox, oy)
    let px = ox
    let py = oy
    for (let s = 1; s <= 4; s++) {
      px += Math.cos(a + Math.sin(s * 2 + i) * 0.24) * (16 + s * 4)
      py += Math.sin(a + Math.cos(s * 1.7 + i) * 0.22) * (10 + s * 3)
      ctx.lineTo(px, py)
    }
    ctx.stroke()
  }
  // Spiderweb inner ring
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(ox, oy, 18, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(ox, oy, 34, 0, Math.PI * 2)
  ctx.stroke()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function makeScratchTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.clearRect(0, 0, 256, 64)
  for (let i = 0; i < 16; i++) {
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(30, 41, 59, 0.82)' : 'rgba(203, 213, 225, 0.72)'
    ctx.lineWidth = 1 + (i % 3) * 0.9
    const y = 8 + ((i * 19) % 48)
    const x0 = (i * 23) % 120
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x0 + 60 + (i % 4) * 28, y + ((i % 5) - 2) * 3.5)
    ctx.stroke()
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

export function VehicleDamageOverlay({
  vehicleDef,
  damageRef,
}: {
  vehicleDef: VehicleDef
  damageRef: MutableRefObject<VehicleDamageZones>
}) {
  const crackTex = useMemo(() => makeCrackTexture(), [])
  const scratchTex = useMemo(() => makeScratchTexture(), [])
  const frontDentRef = useRef<Object3D>(null)
  const rearDentRef = useRef<Object3D>(null)
  const leftScrapeRef = useRef<Object3D>(null)
  const rightScrapeRef = useRef<Object3D>(null)
  const crackRef = useRef<Object3D>(null)
  const smokeRef = useRef<InstancedMesh>(null)

  const smokeState = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => ({
        life: i * 0.12,
        ox: ((i % 3) - 1) * 0.18,
        oz: ((i * 7) % 5) * 0.05 - 0.1,
      })),
    [],
  )
  const dummy = useMemo(() => new Object3D(), [])

  useEffect(() => {
    return () => {
      crackTex?.dispose()
      scratchTex?.dispose()
    }
  }, [crackTex, scratchTex])

  useFrame((_, raw) => {
    const d = damageRef.current
    const dt = Math.min(raw, 0.05)

    if (frontDentRef.current) {
      frontDentRef.current.visible = d.front >= 18
      frontDentRef.current.position.z = vehicleDef.length * 0.5 - Math.min(0.18, d.front * 0.0018)
      frontDentRef.current.rotation.z = d.front >= 40 ? 0.08 : 0.02
    }
    if (rearDentRef.current) {
      rearDentRef.current.visible = d.rear >= 18
      rearDentRef.current.position.z = -vehicleDef.length * 0.5 + Math.min(0.16, d.rear * 0.0016)
      rearDentRef.current.rotation.z = d.rear >= 40 ? -0.07 : -0.02
    }
    if (leftScrapeRef.current) leftScrapeRef.current.visible = d.left >= 15
    if (rightScrapeRef.current) rightScrapeRef.current.visible = d.right >= 15
    if (crackRef.current) crackRef.current.visible = d.windshieldCracked

    const mesh = smokeRef.current
    if (mesh) {
      const active = d.engine >= 48 || d.brokenDown
      mesh.visible = active
      if (active) {
        const rate = d.brokenDown ? 1.15 : 0.72
        const hoodZ = vehicleDef.category === 'bus' ? vehicleDef.length * 0.42 : vehicleDef.length * 0.34
        const hoodY = vehicleDef.category === 'bus' ? 1.25 : 0.85
        for (let i = 0; i < smokeState.length; i++) {
          const p = smokeState[i]
          p.life += dt * rate
          if (p.life >= 1.2) p.life = 0
          const u = p.life / 1.2
          const sc = 0.16 + u * (d.brokenDown ? 0.75 : 0.48)
          dummy.position.set(p.ox + Math.sin(u * 5 + i) * 0.18, hoodY + u * (d.brokenDown ? 2.1 : 1.3), hoodZ + p.oz - u * 0.4)
          dummy.scale.setScalar(sc)
          dummy.updateMatrix()
          mesh.setMatrixAt(i, dummy.matrix)
        }
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  })

  const hw = vehicleDef.width * 0.5
  const hl = vehicleDef.length * 0.5
  const bodyMidY = Math.max(0.45, vehicleDef.height * 0.38)

  return (
    <group>
      {/* Front crumpled/damaged bumper bar */}
      <mesh ref={frontDentRef} visible={false} position={[0, 0.34, hl]}>
        <boxGeometry args={[vehicleDef.width * 0.84, 0.18, 0.16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.85} metalness={0.35} />
      </mesh>
      {/* Rear crumpled/damaged bumper bar */}
      <mesh ref={rearDentRef} visible={false} position={[0, 0.34, -hl]}>
        <boxGeometry args={[vehicleDef.width * 0.84, 0.18, 0.16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.85} metalness={0.35} />
      </mesh>
      {/* Left side scrapes */}
      {scratchTex && (
        <mesh ref={leftScrapeRef} visible={false} position={[hw + 0.025, bodyMidY, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[vehicleDef.length * 0.7, 0.42]} />
          <meshBasicMaterial map={scratchTex} transparent opacity={0.88} depthWrite={false} side={DoubleSide} />
        </mesh>
      )}
      {/* Right side scrapes */}
      {scratchTex && (
        <mesh ref={rightScrapeRef} visible={false} position={[-hw - 0.025, bodyMidY, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[vehicleDef.length * 0.7, 0.42]} />
          <meshBasicMaterial map={scratchTex} transparent opacity={0.88} depthWrite={false} side={DoubleSide} />
        </mesh>
      )}
      {/* Cracked windshield decal */}
      {crackTex && (
        <mesh ref={crackRef} visible={false} position={[0, vehicleDef.height * 0.68, hl * 0.46]} rotation={[-0.36, 0, 0]}>
          <planeGeometry args={[vehicleDef.width * 0.74, vehicleDef.height * 0.32]} />
          <meshBasicMaterial map={crackTex} transparent opacity={0.92} depthWrite={false} side={DoubleSide} />
        </mesh>
      )}
      {/* Engine smoke / breakdown steam puffs */}
      <instancedMesh ref={smokeRef} visible={false} args={[undefined, undefined, 10]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.38, 0]} />
        <meshStandardMaterial color="#475569" roughness={1} transparent opacity={0.62} depthWrite={false} />
      </instancedMesh>
    </group>
  )
}

export interface SkidEmitterState {
  active: boolean
  x: number
  y: number
  z: number
  yaw: number
  halfTrack: number
  rearOffset: number
}

const MAX_SKIDS = 90
const _skidMat = new Matrix4()
const _skidObj = new Object3D()

/** Persistent pooled asphalt tyre skid marks rendered flush on the road surface. */
export function TyreSkidMarks({ emitterRef }: { emitterRef: MutableRefObject<SkidEmitterState> }) {
  const meshRef = useRef<InstancedMesh>(null)
  const cursorRef = useRef(0)
  const timerRef = useRef(0)

  useEffect(() => {
    const m = meshRef.current
    if (!m) return
    _skidObj.position.set(0, -50, 0)
    _skidObj.scale.set(0.001, 0.001, 0.001)
    _skidObj.updateMatrix()
    for (let i = 0; i < MAX_SKIDS; i++) {
      m.setMatrixAt(i, _skidObj.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  }, [])

  useFrame((_, raw) => {
    const e = emitterRef.current
    if (!e.active) return
    timerRef.current += Math.min(raw, 0.05)
    if (timerRef.current < 0.038) return
    timerRef.current = 0
    const m = meshRef.current
    if (!m) return

    const fx = Math.sin(e.yaw)
    const fz = Math.cos(e.yaw)
    const rx = fz
    const rz = -fx
    const bx = e.x - fx * e.rearOffset
    const bz = e.z - fz * e.rearOffset

    for (const side of [-1, 1]) {
      const idx = cursorRef.current % MAX_SKIDS
      cursorRef.current++
      _skidObj.position.set(bx + rx * e.halfTrack * side, e.y + 0.024, bz + rz * e.halfTrack * side)
      _skidObj.rotation.set(-Math.PI / 2, 0, -e.yaw)
      _skidObj.scale.set(0.24, 0.85, 1)
      _skidObj.updateMatrix()
      _skidMat.copy(_skidObj.matrix)
      m.setMatrixAt(idx, _skidMat)
    }
    m.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_SKIDS]} frustumCulled={false} renderOrder={2}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color="#0f172a" transparent opacity={0.44} depthWrite={false} />
    </instancedMesh>
  )
}
