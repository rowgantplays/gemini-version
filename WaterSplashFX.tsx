import { useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, Mesh } from 'three'

export interface SplashState {
  active: boolean
  x: number
  y: number
  z: number
  intensity: number // 0..1
  speed: number
}

/**
 * Lightweight zero-GC water splash & expanding ripple rings shared by
 * vehicles entering water and the swimming/splashing player character.
 */
export function WaterSplashFX({ stateRef }: { stateRef: MutableRefObject<SplashState> }) {
  const ring1Ref = useRef<Mesh>(null)
  const ring2Ref = useRef<Mesh>(null)
  const ring3Ref = useRef<Mesh>(null)
  const dropGroupRef = useRef<Mesh[]>([])
  const phaseRef = useRef(0)

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05)
    const st = stateRef.current
    const rings = [ring1Ref.current, ring2Ref.current, ring3Ref.current]

    if (!st.active || st.intensity <= 0.02) {
      rings.forEach((r) => r && (r.visible = false))
      dropGroupRef.current.forEach((d) => d && (d.visible = false))
      return
    }

    phaseRef.current += dt * (1.8 + st.intensity * 2.4 + Math.min(3, st.speed * 0.25))

    rings.forEach((r, idx) => {
      if (!r) return
      r.visible = true
      const p = (phaseRef.current + idx * 0.33) % 1
      const scale = 0.7 + p * (2.6 + st.intensity * 2.4)
      r.position.set(st.x, st.y + 0.035, st.z)
      r.scale.set(scale, scale, 1)
      const mat = r.material as { opacity?: number }
      if (mat && typeof mat.opacity === 'number') {
        mat.opacity = (1 - p) * (0.55 + st.intensity * 0.25)
      }
    })

    // Spray arcs leaping outward on both sides when moving through water
    dropGroupRef.current.forEach((d, idx) => {
      if (!d) return
      d.visible = st.intensity > 0.12
      const side = idx % 2 === 0 ? -1 : 1
      const life = (phaseRef.current * 1.4 + idx * 0.19) % 1
      const spread = 0.9 + life * (1.2 + Math.min(2.2, st.speed * 0.2))
      const height = Math.sin(life * Math.PI) * (0.55 + st.intensity * 0.85 + Math.min(0.9, st.speed * 0.08))
      const fwdOffset = ((idx % 3) - 1) * 0.85
      d.position.set(st.x + side * spread, st.y + height, st.z + fwdOffset)
      const s = 0.18 + (1 - life) * 0.24 * st.intensity
      d.scale.setScalar(s)
    })
  })

  return (
    <group>
      {[ring1Ref, ring2Ref, ring3Ref].map((ref, i) => (
        <mesh key={i} ref={ref} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}>
          <ringGeometry args={[0.72, 0.92, 24]} />
          <meshBasicMaterial color="#e0f2fe" transparent opacity={0.6} depthWrite={false} side={DoubleSide} />
        </mesh>
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <mesh
          key={'d' + i}
          visible={false}
          ref={(el) => {
            if (el) dropGroupRef.current[i] = el
          }}
        >
          <sphereGeometry args={[1, 6, 5]} />
          <meshBasicMaterial color="#f0f9ff" transparent opacity={0.78} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}
