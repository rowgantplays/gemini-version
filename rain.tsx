import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferGeometry, Float32BufferAttribute, LineSegments, PointLight } from 'three'

const SPREAD = 60
const HEIGHT = 30

/**
 * GPU-friendly diagonal rain & storm streaks using a single LineSegments draw call.
 * Storm mode adds stronger wind slant and occasional soft lightning flashes!
 */
export default function Rain({ storm = false }: { storm?: boolean }) {
  const ref = useRef<LineSegments>(null)
  const flashRef = useRef<PointLight>(null)
  const nextFlash = useRef(5.5)
  const flashPower = useRef(0)

  const count = storm ? 880 : 520
  const windX = storm ? 0.42 : 0.08
  const windZ = storm ? 0.16 : 0.04
  const streakY = storm ? 1.85 : 1.15

  const geo = useMemo(() => {
    const positions = new Float32Array(count * 6)
    for (let i = 0; i < count; i++) {
      const x = ((i * 37.7) % SPREAD) - SPREAD * 0.5
      const y = (i * 7.3) % HEIGHT
      const z = ((i * 91.3) % SPREAD) - SPREAD * 0.5
      const base = i * 6
      positions[base] = x
      positions[base + 1] = y
      positions[base + 2] = z
      positions[base + 3] = x + windX
      positions[base + 4] = y - streakY
      positions[base + 5] = z + windZ
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(positions, 3))
    return g
  }, [count, windX, windZ, streakY])

  useFrame(({ camera }, raw) => {
    const lines = ref.current
    if (!lines) return
    const dt = Math.min(raw, 0.05)
    const fall = dt * (storm ? 46 : 32)
    const driftX = dt * (storm ? 11 : 2.2)
    const attr = lines.geometry.getAttribute('position') as Float32BufferAttribute
    const arr = attr.array as Float32Array
    const cx = camera.position.x
    const cz = camera.position.z
    const half = SPREAD * 0.5

    for (let i = 0; i < count; i++) {
      const b = i * 6
      let x = arr[b] - driftX
      let y = arr[b + 1] - fall
      let z = arr[b + 2]
      if (y < 0) y += HEIGHT
      if (x - cx > half) x -= SPREAD
      else if (x - cx < -half) x += SPREAD
      if (z - cz > half) z -= SPREAD
      else if (z - cz < -half) z += SPREAD
      arr[b] = x
      arr[b + 1] = y
      arr[b + 2] = z
      arr[b + 3] = x + windX
      arr[b + 4] = y - streakY
      arr[b + 5] = z + windZ
    }
    attr.needsUpdate = true

    if (storm && flashRef.current) {
      nextFlash.current -= dt
      if (nextFlash.current <= 0) {
        nextFlash.current = 5.5 + Math.random() * 8
        flashPower.current = 320
      } else {
        flashPower.current *= Math.max(0, 1 - dt * 7.5)
      }
      flashRef.current.intensity = flashPower.current
      flashRef.current.position.set(cx + 25, 45, cz - 35)
    }
  })

  return (
    <>
      <lineSegments ref={ref} geometry={geo} frustumCulled={false}>
        <lineBasicMaterial
          color={storm ? '#b9d4f2' : '#cfe4f7'}
          transparent
          opacity={storm ? 0.62 : 0.48}
          depthWrite={false}
        />
      </lineSegments>
      {storm && <pointLight ref={flashRef} color="#dcebff" intensity={0} distance={260} />}
    </>
  )
}
