import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PointerLockControls } from '@react-three/drei'
import { Vector3 } from 'three'
import { blocked, type Built } from './build'
import { getKarnatakaSurfaceY } from './karnatakaWorld'

const dir = new Vector3()
export default function Walker({ built, keys, owned }: { owned: string[]; built: Built; keys: { current: Set<string> } }) {
  const camera = useThree(s => s.camera), gl = useThree(s => s.gl)
  useEffect(() => {
    camera.rotation.order = 'YXZ'; camera.position.set(0, 1.7, 0); camera.rotation.set(0, 0, 0)
    const look = (e: PointerEvent) => { if (e.pointerType === 'touch') { camera.rotation.y -= e.movementX * .006; camera.rotation.x = Math.max(-1.2, Math.min(1.2, camera.rotation.x - e.movementY * .006)) } }
    gl.domElement.addEventListener('pointermove', look)
    const down = (e: KeyboardEvent) => keys.current.add(e.code), up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const clear = () => keys.current.clear()
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', clear)
    return () => {
      removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', clear)
      document.exitPointerLock?.(); clear(); gl.domElement.removeEventListener('pointermove', look)
      camera.position.set(100, 120, 160); camera.lookAt(0, 0, 0)
    }
  }, [camera, gl, keys])
  useFrame((_, dt) => {
    const k = keys.current
    const f = Number(k.has('KeyW')) - Number(k.has('KeyS')), r = Number(k.has('KeyD')) - Number(k.has('KeyA'))
    if (!f && !r) return
    camera.getWorldDirection(dir); dir.y = 0; dir.normalize()
    const step = (8 * Math.min(dt, 0.05)) / Math.hypot(f, r), p = camera.position
    const dx = (dir.x * f - dir.z * r) * step, dz = (dir.z * f + dir.x * r) * step
    // test each axis separately so you slide along walls
    if (!blocked(p.x + dx, p.z, built, owned)) p.x += dx
    if (!blocked(p.x, p.z + dz, built, owned)) p.z += dz
    p.y = getKarnatakaSurfaceY(p.x, p.z) + 1.65
  })
  return matchMedia('(pointer: fine)').matches ? <PointerLockControls selector="canvas" /> : null
}
