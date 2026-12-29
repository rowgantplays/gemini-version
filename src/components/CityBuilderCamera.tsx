import { useEffect, useRef, type ComponentRef } from 'react'
import { MapControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { MOUSE, TOUCH, Vector3 } from 'three'

const _fwd = new Vector3()
const _right = new Vector3()
const _up = new Vector3(0, 1, 0)

/**
 * Dedicated City-Building Camera Controller:
 * - Decoupled from road drawing & building placement! When `drawingLocked` is true,
 *   left-click/drag is reserved strictly for road drawing / tile selection while
 *   right-drag pan, middle-drag rotate/tilt, scroll zoom, and WASD/Arrow/Q/E/R/F stay active.
 * - Smooth damped panning, rotation, tilt, and zoom across the entire Karnataka landscape.
 */
export function CityBuilderCamera({
  drawingLocked,
  focus,
  resetTick,
}: {
  drawingLocked: boolean
  focus?: [number, number, number] | null
  resetTick?: number
}) {
  const controlsRef = useRef<ComponentRef<typeof MapControls>>(null)
  const { camera } = useThree()
  const keysRef = useRef<Set<string>>(new Set())

  // Track keyboard pan (WASD / Arrows), rotate (Q/E), tilt (R/F)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      keysRef.current.add(e.code)
    }
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code)
    }
    const blur = () => keysRef.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // Recenter smoothly on requested focus tile or Reset button
  useEffect(() => {
    const c = controlsRef.current
    if (!c) return
    if (focus) {
      c.target.set(focus[0], focus[1], focus[2])
      camera.position.set(focus[0] + 58, Math.max(48, focus[1] + 58), focus[2] + 64)
      c.update()
    }
  }, [focus, resetTick, camera])

  useFrame((_, raw) => {
    const c = controlsRef.current
    if (!c) return
    const dt = Math.min(raw, 0.05)
    const keys = keysRef.current
    if (keys.size === 0) return

    const dist = camera.position.distanceTo(c.target)
    const panSpeed = Math.max(24, dist * 0.72) * dt

    camera.getWorldDirection(_fwd)
    _fwd.y = 0
    if (_fwd.lengthSq() > 1e-6) _fwd.normalize()
    _right.crossVectors(_fwd, _up).normalize()

    let mx = 0
    let mz = 0
    if (keys.has('KeyW') || keys.has('ArrowUp')) {
      mx += _fwd.x * panSpeed
      mz += _fwd.z * panSpeed
    }
    if (keys.has('KeyS') || keys.has('ArrowDown')) {
      mx -= _fwd.x * panSpeed
      mz -= _fwd.z * panSpeed
    }
    if (keys.has('KeyA') || keys.has('ArrowLeft')) {
      mx -= _right.x * panSpeed
      mz -= _right.z * panSpeed
    }
    if (keys.has('KeyD') || keys.has('ArrowRight')) {
      mx += _right.x * panSpeed
      mz += _right.z * panSpeed
    }

    if (mx !== 0 || mz !== 0) {
      c.target.x = Math.max(-240, Math.min(240, c.target.x + mx))
      c.target.z = Math.max(-240, Math.min(240, c.target.z + mz))
      camera.position.x += mx
      camera.position.z += mz
    }

    // Smooth Q/E yaw rotation around target
    const rotAmt = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0)
    if (rotAmt !== 0) {
      const ang = rotAmt * 1.45 * dt
      const ox = camera.position.x - c.target.x
      const oz = camera.position.z - c.target.z
      const cos = Math.cos(ang)
      const sin = Math.sin(ang)
      camera.position.x = c.target.x + ox * cos - oz * sin
      camera.position.z = c.target.z + ox * sin + oz * cos
    }

    // Smooth R/F tilt adjustment (zoom elevation / pitch)
    const tiltAmt = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0)
    if (tiltAmt !== 0) {
      const nextY = camera.position.y + tiltAmt * panSpeed * 0.9
      camera.position.y = Math.max(14, Math.min(260, nextY))
    }

    c.update()
  })

  return (
    <MapControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={18}
      maxDistance={460}
      maxPolarAngle={1.36}
      minPolarAngle={0.2}
      screenSpacePanning={false}
      // Left-drag NEVER hijacks the camera when drawing roads or placing buildings!
      mouseButtons={
        drawingLocked
          ? { LEFT: undefined as unknown as MOUSE, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.PAN }
          : { LEFT: MOUSE.PAN, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.ROTATE }
      }
      touches={
        drawingLocked
          ? { ONE: undefined as unknown as TOUCH, TWO: TOUCH.DOLLY_PAN }
          : { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }
      }
    />
  )
}
