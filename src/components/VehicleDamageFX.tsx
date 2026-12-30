/**
 * Procedural 3D Visual Vehicle Damage, Engine Smoke/Steam & Tyre Skid Marks Pool.
 * Attaches directly to vehicle chassis group (zero extra GLBs needed, mobile-friendly).
 */

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, DoubleSide, InstancedMesh, Matrix4, Object3D, SRGBColorSpace } from 'three'
import type { VehicleDef } from '../../catalog'
import type { VehicleDamageZones } from '../modules/contracts'
import { trafficBus } from '../modules/trafficBus'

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
  const frontLightBreakRef = useRef<Object3D>(null)
  const rearLightBreakRef = useRef<Object3D>(null)
  const hoodDentRef = useRef<Object3D>(null)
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
      frontDentRef.current.visible = d.front >= 14
      frontDentRef.current.position.z = vehicleDef.length * 0.5 - Math.min(0.22, d.front * 0.0022)
      frontDentRef.current.rotation.z = d.front >= 40 ? 0.11 : 0.03
      frontDentRef.current.rotation.x = d.front >= 35 ? 0.08 : 0
    }
    if (rearDentRef.current) {
      rearDentRef.current.visible = d.rear >= 14
      rearDentRef.current.position.z = -vehicleDef.length * 0.5 + Math.min(0.18, d.rear * 0.0018)
      rearDentRef.current.rotation.z = d.rear >= 40 ? -0.09 : -0.03
    }
    if (leftScrapeRef.current) leftScrapeRef.current.visible = d.left >= 12
    if (rightScrapeRef.current) rightScrapeRef.current.visible = d.right >= 12
    if (crackRef.current) crackRef.current.visible = d.windshieldCracked
    if (frontLightBreakRef.current) frontLightBreakRef.current.visible = d.headlightsBroken
    if (rearLightBreakRef.current) rearLightBreakRef.current.visible = d.taillightsBroken
    if (hoodDentRef.current) {
      hoodDentRef.current.visible = d.front >= 32 || d.engine >= 45
      hoodDentRef.current.rotation.x = -Math.min(0.16, Math.max(0, d.front - 28) * 0.0026)
    }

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
      {/* Broken front headlight shattered dark lens overlays (visible on ALL vehicles incl. external GLBs) */}
      <group ref={frontLightBreakRef} visible={false}>
        {(vehicleDef.category === 'bike' ? [0] : [-1, 1]).map((side) => (
          <mesh
            key={`bhl-${side}`}
            position={[side * hw * 0.62, Math.max(0.42, vehicleDef.height * 0.36), hl - 0.02]}
            rotation={[0, 0, side * 0.22]}
          >
            <boxGeometry args={[vehicleDef.category === 'bike' ? 0.18 : 0.26, 0.14, 0.07]} />
            <meshStandardMaterial color="#0b0f17" roughness={0.35} metalness={0.6} />
          </mesh>
        ))}
      </group>
      {/* Broken rear taillight dark shattered overlays */}
      <group ref={rearLightBreakRef} visible={false}>
        {(vehicleDef.category === 'bike' ? [0] : [-1, 1]).map((side) => (
          <mesh
            key={`btl-${side}`}
            position={[side * hw * 0.62, Math.max(0.42, vehicleDef.height * 0.38), -hl + 0.02]}
            rotation={[0, 0, -side * 0.18]}
          >
            <boxGeometry args={[vehicleDef.category === 'bike' ? 0.16 : 0.26, 0.13, 0.07]} />
            <meshStandardMaterial color="#1a0709" roughness={0.4} metalness={0.4} />
          </mesh>
        ))}
      </group>
      {/* Subtle hood crease / scorch dent panel on severe front/engine impact */}
      {vehicleDef.category !== 'bike' && (
        <mesh
          ref={hoodDentRef}
          visible={false}
          position={[0, Math.max(0.68, vehicleDef.height * 0.49), hl * 0.54]}
        >
          <boxGeometry args={[vehicleDef.width * 0.56, 0.04, vehicleDef.length * 0.22]} />
          <meshStandardMaterial color="#111827" roughness={0.95} metalness={0.25} transparent opacity={0.58} />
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

// === Zero-GC Pooled Crash Sparks & Debris Particle System ===
const MAX_SPARKS = 48
const MAX_DEBRIS = 28
const _fxObj = new Object3D()

interface ParticleSlot {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  scale: number
  rot: number
  rotSpeed: number
}

function makePool(n: number): ParticleSlot[] {
  return Array.from({ length: n }, () => ({
    active: false,
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.5,
    scale: 1,
    rot: 0,
    rotSpeed: 0,
  }))
}

/** Pooled metallic impact sparks + tumbling debris chips driven by trafficBus.pendingCrashSparks. */
export function CrashSparksAndDebris() {
  const sparkMeshRef = useRef<InstancedMesh>(null)
  const debrisMeshRef = useRef<InstancedMesh>(null)
  const sparkPool = useMemo(() => makePool(MAX_SPARKS), [])
  const debrisPool = useMemo(() => makePool(MAX_DEBRIS), [])
  const sparkCursor = useRef(0)
  const debrisCursor = useRef(0)

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05)
    const queue = trafficBus.pendingCrashSparks
    if (queue.length > 0) {
      for (let q = 0; q < queue.length; q++) {
        const ev = queue[q]
        const sev = ev.severity
        const sparkCount = Math.min(18, Math.round(6 + sev * 12))
        for (let k = 0; k < sparkCount; k++) {
          const p = sparkPool[sparkCursor.current % MAX_SPARKS]
          sparkCursor.current++
          const spread = (Math.random() - 0.5) * 2.2
          const spd = 2.5 + Math.random() * (6.5 + sev * 5.0)
          p.active = true
          p.x = ev.x + (Math.random() - 0.5) * 0.25
          p.y = ev.y + 0.1 + Math.random() * 0.3
          p.z = ev.z + (Math.random() - 0.5) * 0.25
          p.vx = (ev.nx + spread * -ev.nz) * spd * (Math.random() > 0.35 ? 1 : -0.6)
          p.vy = 2.2 + Math.random() * (3.5 + sev * 2.8)
          p.vz = (ev.nz + spread * ev.nx) * spd * (Math.random() > 0.35 ? 1 : -0.6)
          p.life = 0
          p.maxLife = 0.28 + Math.random() * 0.32
          p.scale = 0.08 + sev * 0.08
          p.rot = Math.random() * Math.PI * 2
          p.rotSpeed = (Math.random() - 0.5) * 12
        }
        const debrisCount = Math.min(10, Math.round(2 + sev * 8))
        for (let k = 0; k < debrisCount; k++) {
          const d = debrisPool[debrisCursor.current % MAX_DEBRIS]
          debrisCursor.current++
          const ang = Math.random() * Math.PI * 2
          const spd = 1.6 + Math.random() * (3.2 + sev * 3.0)
          d.active = true
          d.x = ev.x + (Math.random() - 0.5) * 0.35
          d.y = ev.y + 0.2 + Math.random() * 0.35
          d.z = ev.z + (Math.random() - 0.5) * 0.35
          d.vx = Math.cos(ang) * spd
          d.vy = 2.0 + Math.random() * 3.6
          d.vz = Math.sin(ang) * spd
          d.life = 0
          d.maxLife = 0.65 + Math.random() * 0.75
          d.scale = 0.06 + Math.random() * 0.09
          d.rot = Math.random() * Math.PI * 2
          d.rotSpeed = (Math.random() - 0.5) * 14
        }
      }
      queue.length = 0
    }

    const sm = sparkMeshRef.current
    if (sm) {
      let anySpark = false
      for (let i = 0; i < MAX_SPARKS; i++) {
        const p = sparkPool[i]
        if (!p.active) continue
        p.life += dt
        if (p.life >= p.maxLife) {
          p.active = false
          _fxObj.position.set(0, -50, 0)
          _fxObj.scale.set(0.001, 0.001, 0.001)
          _fxObj.updateMatrix()
          sm.setMatrixAt(i, _fxObj.matrix)
          continue
        }
        anySpark = true
        p.vy -= 13.5 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        if (p.y < 0.06) {
          p.y = 0.06
          p.vy = Math.abs(p.vy) * 0.28
          p.vx *= 0.72
          p.vz *= 0.72
        }
        const fade = Math.max(0.05, 1 - p.life / p.maxLife)
        _fxObj.position.set(p.x, p.y, p.z)
        _fxObj.rotation.set(p.rot, Math.atan2(p.vx, p.vz), 0)
        _fxObj.scale.set(p.scale * 0.45 * fade, p.scale * 0.45 * fade, p.scale * 2.8 * fade)
        _fxObj.updateMatrix()
        sm.setMatrixAt(i, _fxObj.matrix)
      }
      sm.visible = anySpark
      if (anySpark) sm.instanceMatrix.needsUpdate = true
    }

    const dm = debrisMeshRef.current
    if (dm) {
      let anyDebris = false
      for (let i = 0; i < MAX_DEBRIS; i++) {
        const d = debrisPool[i]
        if (!d.active) continue
        d.life += dt
        if (d.life >= d.maxLife) {
          d.active = false
          _fxObj.position.set(0, -50, 0)
          _fxObj.scale.set(0.001, 0.001, 0.001)
          _fxObj.updateMatrix()
          dm.setMatrixAt(i, _fxObj.matrix)
          continue
        }
        anyDebris = true
        d.vy -= 14.5 * dt
        d.x += d.vx * dt
        d.y += d.vy * dt
        d.z += d.vz * dt
        if (d.y < 0.06) {
          d.y = 0.06
          d.vy = Math.abs(d.vy) * 0.22
          d.vx *= 0.62
          d.vz *= 0.62
          d.rotSpeed *= 0.5
        }
        d.rot += d.rotSpeed * dt
        const fade = Math.max(0.1, 1 - Math.max(0, (d.life / d.maxLife - 0.65) / 0.35))
        _fxObj.position.set(d.x, d.y, d.z)
        _fxObj.rotation.set(d.rot, d.rot * 0.7, d.rot * 0.4)
        _fxObj.scale.setScalar(d.scale * fade)
        _fxObj.updateMatrix()
        dm.setMatrixAt(i, _fxObj.matrix)
      }
      dm.visible = anyDebris
      if (anyDebris) dm.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group name="crash_sparks_and_debris">
      <instancedMesh ref={sparkMeshRef} visible={false} args={[undefined, undefined, MAX_SPARKS]} frustumCulled={false} renderOrder={4}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffb703" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={debrisMeshRef} visible={false} args={[undefined, undefined, MAX_DEBRIS]} frustumCulled={false} renderOrder={3}>
        <boxGeometry args={[1, 0.5, 0.8]} />
        <meshStandardMaterial color="#1f2937" roughness={0.75} metalness={0.35} />
      </instancedMesh>
    </group>
  )
}
