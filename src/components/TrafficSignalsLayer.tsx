import { memo, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { clock, getSignalState, SIGNALIZED_JUNCTIONS, type SignalizedJunction } from '../../signals'
import type { Time } from '../../world'

function drawCountdown(
  ctx: CanvasRenderingContext2D,
  tex: CanvasTexture,
  sec: number,
  phase: 'green' | 'yellow' | 'red',
) {
  ctx.fillStyle = '#090d16'
  ctx.fillRect(0, 0, 64, 48)
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 3
  ctx.strokeRect(2, 2, 60, 44)
  ctx.fillStyle = phase === 'green' ? '#22ff66' : phase === 'yellow' ? '#facc15' : '#ff3b30'
  ctx.font = 'bold 30px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(Math.min(99, Math.max(1, sec))).padStart(2, '0'), 32, 25)
  tex.needsUpdate = true
}

function SignalAssembly({
  j,
  ew,
  time,
  shadows,
}: {
  j: SignalizedJunction
  ew: boolean
  time: Time
  shadows: boolean
}) {
  const redMat = useRef<MeshStandardMaterial>(null)
  const yelMat = useRef<MeshStandardMaterial>(null)
  const grnMat = useRef<MeshStandardMaterial>(null)
  const pedMat = useRef<MeshBasicMaterial>(null)
  const lastSecRef = useRef(-1)
  const lastPhaseRef = useRef('')

  const cd = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 48
    const ctx = canvas.getContext('2d')!
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return { ctx, tex }
  }, [])

  useEffect(() => {
    return () => cd.tex.dispose()
  }, [cd])

  useFrame(() => {
    const st = getSignalState(clock.t, j.x, j.z, ew, time)
    if (redMat.current) redMat.current.emissiveIntensity = st.phase === 'red' ? 3.2 : 0.08
    if (yelMat.current) yelMat.current.emissiveIntensity = st.phase === 'yellow' ? 3.4 : 0.08
    if (grnMat.current) grnMat.current.emissiveIntensity = st.phase === 'green' ? 3.2 : 0.08
    if (pedMat.current) pedMat.current.color.set(st.pedWalk ? '#22ff66' : '#ff3b30')

    if (st.remainingSec !== lastSecRef.current || st.phase !== lastPhaseRef.current) {
      lastSecRef.current = st.remainingSec
      lastPhaseRef.current = st.phase
      drawCountdown(cd.ctx, cd.tex, st.remainingSec, st.phase)
    }
  })

  // Place signal mast cleanly on footpath corners just outside the 7.6m asphalt carriageway
  const sx = ew ? j.x - 4.4 : j.x + 4.4
  const sz = ew ? j.z - 4.4 : j.z + 4.4
  const rotY = ew ? Math.PI / 2 : 0
  const isMajor = j.priority === 'major'

  return (
    <group position={[sx, 0, sz]} rotation={[0, rotY, 0]}>
      {/* Steel vertical mast */}
      <mesh position={[0, isMajor ? 2.85 : 2.3, 0]} castShadow={shadows}>
        <cylinderGeometry args={[0.11, 0.14, isMajor ? 5.7 : 4.6, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.68} />
      </mesh>
      {/* Concrete plinth base */}
      <mesh position={[0, 0.24, 0]}>
        <boxGeometry args={[0.42, 0.48, 0.42]} />
        <meshStandardMaterial color="#64748b" roughness={0.85} />
      </mesh>
      {/* Overhead cantilever boom arm on major arterial junctions */}
      <mesh position={[isMajor ? 2.0 : 0.55, isMajor ? 5.45 : 4.35, 0]} castShadow={shadows}>
        <boxGeometry args={[isMajor ? 4.2 : 1.3, 0.14, 0.14]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.68} />
      </mesh>

      {/* 3-Aspect Signal Head (Red / Yellow / Green) */}
      <group position={[isMajor ? 3.55 : 0.95, isMajor ? 4.78 : 3.72, 0.12]}>
        <mesh>
          <boxGeometry args={[0.48, 1.24, 0.28]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
        </mesh>
        {/* Visor hoods */}
        {[0.36, 0, -0.36].map((ly) => (
          <mesh key={ly} position={[0, ly + 0.08, 0.19]}>
            <boxGeometry args={[0.3, 0.05, 0.16]} />
            <meshStandardMaterial color="#090d16" roughness={0.6} />
          </mesh>
        ))}
        {/* Red Aspect */}
        <mesh position={[0, 0.36, 0.15]}>
          <circleGeometry args={[0.135, 14]} />
          <meshStandardMaterial ref={redMat} color="#551111" emissive="#ff2a2a" emissiveIntensity={0.08} roughness={0.2} />
        </mesh>
        {/* Yellow Aspect */}
        <mesh position={[0, 0, 0.15]}>
          <circleGeometry args={[0.135, 14]} />
          <meshStandardMaterial ref={yelMat} color="#554408" emissive="#facc15" emissiveIntensity={0.08} roughness={0.2} />
        </mesh>
        {/* Green Aspect */}
        <mesh position={[0, -0.36, 0.15]}>
          <circleGeometry args={[0.135, 14]} />
          <meshStandardMaterial ref={grnMat} color="#0c441e" emissive="#22ff66" emissiveIntensity={0.08} roughness={0.2} />
        </mesh>

        {/* Digital LED Countdown Timer Box right next to signal head */}
        <group position={[0.48, 0.14, 0]}>
          <mesh>
            <boxGeometry args={[0.56, 0.42, 0.2]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.105]}>
            <planeGeometry args={[0.5, 0.36]} />
            <meshBasicMaterial map={cd.tex} />
          </mesh>
          <mesh position={[0, 0, -0.105]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.5, 0.36]} />
            <meshBasicMaterial map={cd.tex} />
          </mesh>
        </group>

        {/* Back-side mirrored indicator dots for approaching opposite direction */}
        <mesh position={[0, 0.36, -0.15]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[0.1, 10]} />
          <meshBasicMaterial color="#1e293b" />
        </mesh>
      </group>

      {/* Pedestrian WALK / DON'T WALK Signal Head facing zebra crossing */}
      <group position={[0, 2.55, 0.22]}>
        <mesh>
          <boxGeometry args={[0.3, 0.32, 0.14]} />
          <meshStandardMaterial color="#0f172a" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0, 0.08]}>
          <planeGeometry args={[0.2, 0.2]} />
          <meshBasicMaterial ref={pedMat} color="#ff3b30" />
        </mesh>
      </group>
    </group>
  )
}

export const TrafficSignalsLayer = memo(function TrafficSignalsLayer({
  time,
  shadows,
  junctions = SIGNALIZED_JUNCTIONS,
}: {
  time: Time
  shadows: boolean
  junctions?: SignalizedJunction[]
}) {
  return (
    <group>
      {junctions.map((j) => (
        <group key={j.id}>
          <SignalAssembly j={j} ew={true} time={time} shadows={shadows} />
          <SignalAssembly j={j} ew={false} time={time} shadows={shadows} />
        </group>
      ))}
    </group>
  )
})
