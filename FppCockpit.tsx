import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  CanvasTexture,
  Color,
  Group,
  LinearFilter,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import type { VehicleCategory } from './catalog'
import type { P } from './gps'
import type { ReflectionQuality } from './graphicsSettings'
import { getRemainingFuelRangeKm } from './src/modules/fuelEfficiency'
import type { Weather } from './world'

export interface CockpitTelemetry {
  steer: number // -1..1 (positive = left, negative = right)
  speedKmh: number
  gear: number
  fuel: number // 0..100
  damage: number // 0..100
  lights: boolean
  blink: string // '' | 'KeyQ' | 'KeyE'
  accelPitch: number
  bumpY: number
  roll: number
  yaw: number
  pos: [number, number, number]
  district: string
  dist: number
  path: P[]
  target: P
  isElectric?: boolean
  surface: string
  throttle: number // 0..1
  brake: number // 0..1
  handbrake: number // 0..1
  lookYaw: number // radians (head-look left/right)
  lookPitch: number // radians (head-look up/down)
  odometerKm?: number
  nextTurn?: string
  maneuver?: string
  isReversing?: boolean
}

const _rearPos = new Vector3()
const _rearLook = new Vector3()
const _sidePos = new Vector3()
const _sideLook = new Vector3()

/**
 * Full Interactive 3D First-Person Driver-Seat Cockpit:
 * - Animated 3D steering wheel (or auto/bike handlebars) + forearms/hands gripping & turning
 * - Live canvas-textured instrument cluster (speedometer needle, gear, fuel/battery, blinkers, beams)
 * - Functional 3D dashboard GPS navigation screen showing real route & district
 * - REAL reflected rear-view & side mirrors rendered via a lightweight WebGLRenderTarget
 * - Animated windshield wipers (active during rain/storm)
 */
export function FppCockpit({
  active,
  category,
  weather = 'clear',
  reflectionQuality = 'Medium',
  cameraShake = 0.25,
  telemetryRef,
  rootGroupRef,
}: {
  active: boolean
  category: VehicleCategory
  weather?: Weather
  reflectionQuality?: ReflectionQuality
  cameraShake?: number
  telemetryRef: MutableRefObject<CockpitTelemetry>
  rootGroupRef?: MutableRefObject<Group | null>
}) {
  const { gl, scene, camera } = useThree()
  const internalRootRef = useRef<Group>(null)
  const rootRef = rootGroupRef ?? internalRootRef
  const wheelGroupRef = useRef<Group>(null)
  const wiperLeftRef = useRef<Group>(null)
  const wiperRightRef = useRef<Group>(null)
  const gasPedalRef = useRef<Group>(null)
  const brakePedalRef = useRef<Group>(null)
  const gearStickRef = useRef<Group>(null)
  const handbrakeRef = useRef<Group>(null)
  const stalkRef = useRef<Group>(null)
  const frameCountRef = useRef(0)
  const hudTimerRef = useRef(0)

  const mirrorSpec = useMemo(() => {
    if (reflectionQuality === 'Off') return { enabled: false, w: 0, h: 0, skip: 0, far: 0, sideEnabled: false }
    if (reflectionQuality === 'Low') return { enabled: true, w: 128, h: 64, skip: 6, far: 180, sideEnabled: false }
    if (reflectionQuality === 'High') return { enabled: true, w: 256, h: 128, skip: 2, far: 420, sideEnabled: true }
    return { enabled: true, w: 192, h: 96, skip: 3, far: 280, sideEnabled: true }
  }, [reflectionQuality])

  // Real rear-view + left/right side-view mirror WebGLRenderTargets scaled by Reflections & Mirrors setting
  const { mirrorTarget, mirrorCam, leftTarget, leftCam, rightTarget, rightCam } = useMemo(() => {
    if (!mirrorSpec.enabled) {
      return { mirrorTarget: null, mirrorCam: null, leftTarget: null, leftCam: null, rightTarget: null, rightCam: null }
    }
    const opts = {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    }
    const rt = new WebGLRenderTarget(mirrorSpec.w, mirrorSpec.h, opts)
    const mc = new PerspectiveCamera(52, 2.0, 0.8, mirrorSpec.far)
    const sw = Math.max(96, Math.round(mirrorSpec.w * 0.6))
    const sh = Math.max(64, Math.round(mirrorSpec.h * 0.72))
    const lt = mirrorSpec.sideEnabled ? new WebGLRenderTarget(sw, sh, opts) : null
    const lcam = mirrorSpec.sideEnabled ? new PerspectiveCamera(50, 1.5, 0.8, mirrorSpec.far * 0.85) : null
    const rgt = mirrorSpec.sideEnabled ? new WebGLRenderTarget(sw, sh, opts) : null
    const rcam = mirrorSpec.sideEnabled ? new PerspectiveCamera(50, 1.5, 0.8, mirrorSpec.far * 0.85) : null
    return { mirrorTarget: rt, mirrorCam: mc, leftTarget: lt, leftCam: lcam, rightTarget: rgt, rightCam: rcam }
  }, [mirrorSpec.enabled, mirrorSpec.sideEnabled, mirrorSpec.w, mirrorSpec.h, mirrorSpec.far])

  // Live dashboard gauge canvas texture
  const dashCanvas = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 112
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return { canvas, ctx: canvas.getContext('2d')!, tex }
  }, [])

  // Live dashboard GPS screen canvas texture
  const gpsCanvas = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 112
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return { canvas, ctx: canvas.getContext('2d')!, tex }
  }, [])

  // Dispose GPU resources cleanly on unmount or when mirror resolution changes
  useEffect(() => {
    return () => {
      mirrorTarget?.dispose()
      leftTarget?.dispose()
      rightTarget?.dispose()
    }
  }, [mirrorTarget, leftTarget, rightTarget])

  useEffect(() => {
    return () => {
      dashCanvas.tex.dispose()
      gpsCanvas.tex.dispose()
    }
  }, [dashCanvas, gpsCanvas])

  const drawDashboard = (t: CockpitTelemetry, blinkOn: boolean) => {
    const { ctx, canvas, tex } = dashCanvas
    ctx.fillStyle = '#0a0f14'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Subtle bezel border
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4)

    // Analog speedometer gauge
    const cx = 74
    const cy = 62
    const r = 42
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22)
    ctx.stroke()

    const maxSpd = category === 'bus' ? 85 : category === 'auto' ? 65 : 120
    const spdRatio = Math.min(1, t.speedKmh / maxSpd)
    const startA = Math.PI * 0.78
    const endA = startA + Math.PI * 1.44 * spdRatio

    ctx.strokeStyle = spdRatio > 0.78 ? '#ef4444' : '#f59e0b'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(cx, cy, r, startA, endA)
    ctx.stroke()

    // Needle
    ctx.strokeStyle = '#f8fafc'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(endA) * (r - 6), cy + Math.sin(endA) * (r - 6))
    ctx.stroke()
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2)
    ctx.fill()

    // Digital readout
    ctx.fillStyle = '#fbbf24'
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(String(Math.round(t.speedKmh)), cx, cy + 28)
    ctx.fillStyle = '#94a3b8'
    ctx.font = 'bold 8px system-ui, sans-serif'
    ctx.fillText('KM/H', cx, cy + 39)

    // Gear badge
    ctx.fillStyle = '#065f46'
    ctx.fillRect(142, 16, 40, 32)
    ctx.fillStyle = '#fde68a'
    ctx.font = 'bold 20px system-ui, sans-serif'
    ctx.fillText(`G${t.gear}`, 162, 39)

    // Turn & hazard indicator arrows
    ctx.font = 'bold 18px system-ui, sans-serif'
    const isHaz = t.blink === 'Hazard'
    const leftOn = (t.blink === 'KeyQ' || isHaz) && blinkOn
    const rightOn = (t.blink === 'KeyE' || isHaz) && blinkOn
    ctx.fillStyle = leftOn ? (isHaz ? '#f59e0b' : '#22c55e') : '#1e293b'
    ctx.fillText('◀', 206, 36)
    ctx.fillStyle = rightOn ? (isHaz ? '#f59e0b' : '#22c55e') : '#1e293b'
    ctx.fillText('▶', 234, 36)

    // Fuel / Battery meter bar + live remaining range (5× efficiency)
    ctx.fillStyle = '#cbd5e1'
    ctx.font = 'bold 9px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(t.isElectric ? `BATT ${Math.round(t.fuel)}%` : `FUEL ${Math.round(t.fuel)}%`, 142, 66)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#38bdf8'
    ctx.fillText(`${getRemainingFuelRangeKm(t.fuel, category).toFixed(1)} km`, 240, 66)
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(142, 71, 98, 9)
    ctx.fillStyle = t.fuel < 22 ? '#ef4444' : '#22c55e'
    ctx.fillRect(142, 71, Math.max(0, (t.fuel / 100) * 98), 9)

    // Lights & Damage / Bus Air-Brake readout
    ctx.fillStyle = t.lights ? '#38bdf8' : '#334155'
    ctx.fillText(t.lights ? 'BEAM ON' : 'BEAM OFF', 142, 96)
    ctx.fillStyle = t.damage > 50 ? '#ef4444' : '#94a3b8'
    ctx.textAlign = 'right'
    if (category === 'bus') {
      const airBar = Math.max(4.5, 8.6 - t.brake * 0.9 - (t.damage / 100) * 1.4).toFixed(1)
      ctx.fillStyle = t.damage > 60 ? '#ef4444' : '#38bdf8'
      ctx.fillText(`AIR ${airBar} BAR`, 240, 96)
    } else {
      ctx.fillText(`DMG ${Math.round(t.damage)}%`, 240, 96)
    }

    tex.needsUpdate = true
  }

  const drawGps = (t: CockpitTelemetry) => {
    const { ctx, canvas, tex } = gpsCanvas
    ctx.fillStyle = '#062620'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Grid lines
    ctx.strokeStyle = 'rgba(34,211,238,0.16)'
    ctx.lineWidth = 1
    for (let i = 20; i < canvas.width; i += 24) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i, canvas.height)
      ctx.stroke()
    }
    for (let j = 18; j < canvas.height; j += 24) {
      ctx.beginPath()
      ctx.moveTo(0, j)
      ctx.lineTo(canvas.width, j)
      ctx.stroke()
    }

    // Center heading-up GPS map of local path
    const mx = canvas.width * 0.5
    const my = canvas.height * 0.62
    const [px, pz] = t.pos[0] !== undefined ? [t.pos[0], t.pos[2]] : [0, 0]
    const scale = Math.abs(px) > 220 || Math.abs(pz) > 220 ? 0.14 : 0.72
    const cosY = Math.cos(t.yaw)
    const sinY = Math.sin(t.yaw)

    const toScreen = (wx: number, wz: number): [number, number] => {
      const dx = wx - px
      const dz = wz - pz
      const right = -dx * cosY + dz * sinY
      const fwd = dx * sinY + dz * cosY
      return [mx + right * scale, my - fwd * scale]
    }

    if (t.path.length > 1) {
      ctx.strokeStyle = '#22d3ee'
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.beginPath()
      t.path.forEach((pt, idx) => {
        const [sx, sy] = toScreen(pt[0], pt[1])
        if (idx === 0) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      })
      ctx.stroke()
    }

    // Target pin
    if (t.dist > 0) {
      const [tx, ty] = toScreen(t.target[0], t.target[1])
      ctx.fillStyle = '#38bdf8'
      ctx.beginPath()
      ctx.arc(Math.max(8, Math.min(canvas.width - 8, tx)), Math.max(22, Math.min(canvas.height - 10, ty)), 5, 0, Math.PI * 2)
      ctx.fill()
    }

    // Player chevron arrow
    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    ctx.moveTo(mx, my - 8)
    ctx.lineTo(mx - 6, my + 7)
    ctx.lineTo(mx, my + 3)
    ctx.lineTo(mx + 6, my + 7)
    ctx.closePath()
    ctx.fill()

    // Top banner with live district & distance
    ctx.fillStyle = 'rgba(2, 18, 15, 0.92)'
    ctx.fillRect(0, 0, canvas.width, 20)
    ctx.fillStyle = '#fde68a'
    ctx.font = 'bold 10px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(t.district.slice(0, 16), 6, 13)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#22d3ee'
    ctx.fillText(t.dist > 0 ? `${t.dist}m` : 'FREE', canvas.width - 6, 13)

    tex.needsUpdate = true
  }

  useFrame(({ clock }, raw) => {
    const root = rootRef.current
    if (!root) return
    root.visible = active
    if (!active) return

    const t = telemetryRef.current
    const dt = Math.min(raw, 0.05)

    // When parent drive.tsx passes rootGroupRef, it locks cockpit position/quaternion strictly
    // AFTER camera.lookAt() in the same frame so there is zero 1-frame cockpit lag/vibration.
    if (!rootGroupRef) {
      if (camera instanceof PerspectiveCamera && camera.near > 0.1) {
        camera.near = 0.08
        camera.updateProjectionMatrix()
      }
      root.position.copy(camera.position)
      root.quaternion.copy(camera.quaternion)
      // Counter-rotate cockpit gently against driver head-look so you can inspect side mirrors & doors smoothly
      root.rotateX(-t.lookPitch * 0.96)
      root.rotateY(-t.lookYaw * 0.96)
      // Ultra-subtle, cushioned vertical suspension feel scaled by user's FPP Shake slider (zero sideways horizon roll!)
      const cushion = Math.max(0, Math.min(1, cameraShake))
      const subtleDrop = Math.max(-0.012, Math.min(0.012, -t.bumpY * 0.14 * cushion - t.accelPitch * 0.06 * cushion))
      root.translateY(subtleDrop)
    }

    const d16 = dt > 0 ? 1 - Math.exp(-16 * dt) : 1
    const d18 = dt > 0 ? 1 - Math.exp(-18 * dt) : 1
    const d14 = dt > 0 ? 1 - Math.exp(-14 * dt) : 1
    const d12 = dt > 0 ? 1 - Math.exp(-12 * dt) : 1
    const d10 = dt > 0 ? 1 - Math.exp(-10 * dt) : 1

    // Animate 3D steering wheel (or handlebars) & gripping driver hands synchronized smoothly to steer input!
    if (wheelGroupRef.current) {
      const targetRot = t.steer * (category === 'auto' || category === 'bike' ? 0.54 : 1.48)
      if (category === 'auto' || category === 'bike') {
        wheelGroupRef.current.rotation.y += (targetRot - wheelGroupRef.current.rotation.y) * d16
        wheelGroupRef.current.rotation.z = wheelGroupRef.current.rotation.y * 0.15
      } else {
        wheelGroupRef.current.rotation.z += (targetRot - wheelGroupRef.current.rotation.z) * d16
      }
    }

    // Animate footwell accelerator & brake pedals
    if (gasPedalRef.current) {
      const target = -0.35 + t.throttle * 0.42
      gasPedalRef.current.rotation.x += (target - gasPedalRef.current.rotation.x) * d18
    }
    if (brakePedalRef.current) {
      const target = -0.32 + t.brake * 0.4
      brakePedalRef.current.rotation.x += (target - brakePedalRef.current.rotation.x) * d18
    }

    // Animate center-console gear shifter & handbrake lever
    if (gearStickRef.current) {
      const gearPitch = t.gear <= 1 ? -0.18 : t.gear === 2 ? 0.18 : t.gear === 3 ? -0.16 : 0.16
      const gearRoll = t.gear <= 2 ? 0.12 : t.gear >= 4 ? -0.12 : 0
      gearStickRef.current.rotation.x += (gearPitch - gearStickRef.current.rotation.x) * d12
      gearStickRef.current.rotation.z += (gearRoll - gearStickRef.current.rotation.z) * d12
    }
    if (handbrakeRef.current) {
      const targetHb = t.handbrake > 0.5 ? 0.42 : 0.04
      handbrakeRef.current.rotation.x += (targetHb - handbrakeRef.current.rotation.x) * d14
    }
    // Animate turn-indicator stalk
    if (stalkRef.current) {
      const targetStalk = t.blink === 'KeyQ' ? 0.24 : t.blink === 'KeyE' ? -0.24 : 0
      stalkRef.current.rotation.z += (targetStalk - stalkRef.current.rotation.z) * d16
    }

    // Animate working windshield wipers (sweep smoothly during rain/storm!)
    const raining = weather === 'rain' || weather === 'storm'
    const wipeSpeed = weather === 'storm' ? 7.2 : 4.2
    const targetWipe = raining ? Math.sin(clock.elapsedTime * wipeSpeed) * 0.95 - 0.1 : -1.15
    if (wiperLeftRef.current) {
      wiperLeftRef.current.rotation.z += (targetWipe - wiperLeftRef.current.rotation.z) * d10
    }
    if (wiperRightRef.current) {
      wiperRightRef.current.rotation.z += (targetWipe - wiperRightRef.current.rotation.z) * d10
    }

    // Update live dashboard & GPS canvas textures (~10Hz to save GPU bandwidth)
    hudTimerRef.current += dt
    if (hudTimerRef.current >= 0.1) {
      hudTimerRef.current = 0
      const blinkOn = clock.elapsedTime % 0.8 < 0.4
      drawDashboard(t, blinkOn)
      drawGps(t)
    }

    // Update REAL rear-view & independent left/right side-view mirrors scaled to real-world vehicle body bounds!
    if (mirrorTarget && mirrorCam && mirrorSpec.enabled) {
      frameCountRef.current += 1
      const fc = frameCountRef.current
      if (fc % mirrorSpec.skip === 0) {
        const fx = Math.sin(t.yaw)
        const fz = Math.cos(t.yaw)
        const rx = -fz
        const rz = fx
        const prevTarget = gl.getRenderTarget()
        const prevVis = root.visible
        root.visible = false

        const rearBack = category === 'bus' ? 6.2 : category === 'car' ? 2.65 : category === 'auto' ? 1.65 : 1.15
        const rearY = category === 'bus' ? 2.6 : 1.52
        const sideOut = category === 'bus' ? 1.88 : category === 'car' ? 1.28 : category === 'auto' ? 0.92 : 0.65
        const sideFwd = category === 'bus' ? 3.2 : category === 'car' ? 0.25 : 0.35
        const sideY = category === 'bus' ? 2.25 : category === 'car' ? 1.18 : 1.26

        // Center rear-view mirror camera (positioned cleanly behind vehicle exterior so it never clips inside a bus/car)
        _rearPos.set(t.pos[0] - fx * rearBack, t.pos[1] + rearY, t.pos[2] - fz * rearBack)
        _rearLook.set(t.pos[0] - fx * (rearBack + 28), t.pos[1] + rearY * 0.72, t.pos[2] - fz * (rearBack + 28))
        mirrorCam.position.copy(_rearPos)
        mirrorCam.lookAt(_rearLook)
        gl.setRenderTarget(mirrorTarget)
        gl.render(scene, mirrorCam)

        // Independent Left & Right side mirrors (staggered on alternate ticks for ultra-smooth FPS!)
        if (leftTarget && leftCam && fc % (mirrorSpec.skip * 2) === 0) {
          _sidePos.set(t.pos[0] + rx * sideOut + fx * sideFwd, t.pos[1] + sideY, t.pos[2] + rz * sideOut + fz * sideFwd)
          _sideLook.set(t.pos[0] + rx * (sideOut + 4.0) - fx * 26, t.pos[1] + sideY * 0.78, t.pos[2] + rz * (sideOut + 4.0) - fz * 26)
          leftCam.position.copy(_sidePos)
          leftCam.lookAt(_sideLook)
          gl.setRenderTarget(leftTarget)
          gl.render(scene, leftCam)
        } else if (rightTarget && rightCam) {
          _sidePos.set(t.pos[0] - rx * sideOut + fx * sideFwd, t.pos[1] + sideY, t.pos[2] - rz * sideOut + fz * sideFwd)
          _sideLook.set(t.pos[0] - rx * (sideOut + 4.0) - fx * 26, t.pos[1] + sideY * 0.78, t.pos[2] - rz * (sideOut + 4.0) - fz * 26)
          rightCam.position.copy(_sidePos)
          rightCam.lookAt(_sideLook)
          gl.setRenderTarget(rightTarget)
          gl.render(scene, rightCam)
        }

        gl.setRenderTarget(prevTarget)
        root.visible = prevVis
      }
    }
  })

  const skinColor = useMemo(() => new Color('#9e6442'), [])
  const sleeveColor = useMemo(() => new Color('#1e3a8a'), [])
  const isHandlebar = category === 'auto' || category === 'bike'
  const isBus = category === 'bus'
  const isAuto = category === 'auto'
  const isBike = category === 'bike'
  const pillarX = isBus ? 0.92 : 0.68
  const dashW = isBus ? 1.88 : isBike ? 0.56 : 1.32
  const mirrorX = isBus ? 0.86 : isBike ? 0.42 : 0.64

  return (
    <group ref={rootRef} visible={active} renderOrder={10}>
      {/* Subtle Cabin Interior Fill Light so gauges, steering wheel & hands read cleanly day or night */}
      <pointLight
        position={[0, 0.22, -0.35]}
        color="#fef3c7"
        intensity={0.45}
        distance={2.2}
        decay={2}
      />

      {/* Bike front cowl & tinted sport windscreen rim */}
      {isBike && (
        <group>
          <mesh position={[0, -0.22, -0.62]} rotation={[0.42, 0, 0]}>
            <boxGeometry args={[0.46, 0.18, 0.24]} />
            <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.35} />
          </mesh>
          <mesh position={[0, -0.05, -0.68]} rotation={[-0.58, 0, 0]} renderOrder={11}>
            <planeGeometry args={[0.38, 0.26]} />
            <meshStandardMaterial
              color="#bae6fd"
              transparent
              opacity={0.14}
              depthWrite={false}
              roughness={0.1}
              metalness={0.2}
            />
          </mesh>
        </group>
      )}

      {/* Windshield A-Pillars & Roof Header (Auto / Car / Bus) */}
      {!isBike && (
        <group>
          <mesh position={[-pillarX, isBus ? 0.08 : 0.06, -0.78]} rotation={[0.18, 0, isBus ? -0.06 : -0.18]}>
            <cylinderGeometry args={[isBus ? 0.036 : 0.032, isBus ? 0.044 : 0.04, isBus ? 1.02 : 0.92, 7]} />
            <meshStandardMaterial color={isAuto ? '#064e3b' : '#18181b'} roughness={0.62} />
          </mesh>
          <mesh position={[pillarX, isBus ? 0.08 : 0.06, -0.78]} rotation={[0.18, 0, isBus ? 0.06 : 0.18]}>
            <cylinderGeometry args={[isBus ? 0.036 : 0.032, isBus ? 0.044 : 0.04, isBus ? 1.02 : 0.92, 7]} />
            <meshStandardMaterial color={isAuto ? '#064e3b' : '#18181b'} roughness={0.62} />
          </mesh>
          {/* Canopy / Roof top edge */}
          <mesh position={[0, isBus ? 0.50 : 0.44, -0.72]}>
            <boxGeometry args={[isBus ? 1.98 : 1.45, isBus ? 0.10 : 0.08, 0.24]} />
            <meshStandardMaterial color={isAuto ? '#f59e0b' : isBus ? '#7f1d1d' : '#18181b'} roughness={0.55} />
          </mesh>
          {/* Bus overhead illuminated destination / route header bar */}
          {isBus && (
            <mesh position={[0, 0.46, -0.60]}>
              <boxGeometry args={[0.92, 0.048, 0.03]} />
              <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.45} roughness={0.3} />
            </mesh>
          )}
        </group>
      )}

      {/* Subtle tinted windshield sheen */}
      {!isBike && (
        <mesh position={[0, isBus ? 0.10 : 0.08, -0.82]} renderOrder={11}>
          <planeGeometry args={[isBus ? 1.84 : 1.38, isBus ? 0.88 : 0.78]} />
          <meshStandardMaterial
            color="#e0f2fe"
            transparent
            opacity={weather === 'rain' || weather === 'storm' ? 0.11 : 0.04}
            depthWrite={false}
            roughness={0.08}
            metalness={0.1}
          />
        </mesh>
      )}

      {/* Animated Windshield Wipers (active in rain & storm) */}
      {!isBike && (
        <>
          <group ref={wiperLeftRef} position={[isAuto ? 0.0 : isBus ? -0.34 : -0.22, -0.24, -0.80]}>
            <mesh position={[0, isBus ? 0.24 : 0.19, 0]}>
              <boxGeometry args={[0.015, isBus ? 0.48 : 0.38, 0.015]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.6} />
            </mesh>
          </group>
          {!isAuto && (
            <group ref={wiperRightRef} position={[isBus ? 0.34 : 0.26, -0.24, -0.80]}>
              <mesh position={[0, isBus ? 0.24 : 0.19, 0]}>
                <boxGeometry args={[0.015, isBus ? 0.48 : 0.38, 0.015]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.6} />
              </mesh>
            </group>
          )}
        </>
      )}

      {/* Sculpted Main Dashboard Body */}
      <mesh position={[0, isBike ? -0.32 : -0.34, isBike ? -0.58 : -0.68]} rotation={[-0.22, 0, 0]}>
        <boxGeometry args={[dashW, isBike ? 0.12 : 0.24, isBike ? 0.22 : 0.42]} />
        <meshStandardMaterial color={isAuto ? '#064e3b' : '#1e2024'} roughness={0.78} metalness={0.08} />
      </mesh>
      {/* Dashboard trim strip */}
      <mesh position={[0, isBike ? -0.255 : -0.215, isBike ? -0.56 : -0.66]}>
        <boxGeometry args={[dashW - 0.04, 0.018, isBike ? 0.18 : 0.36]} />
        <meshStandardMaterial color={isAuto ? '#fbbf24' : isBus ? '#991b1b' : '#334155'} roughness={0.45} metalness={0.3} />
      </mesh>

      {/* LIVE Instrument Cluster (Speedometer Needle, Gear, Fuel/Batt, Blinkers, Air-Brake on Bus) */}
      <mesh position={[isAuto || isBike ? 0.0 : -0.05, isBike ? -0.22 : -0.23, isBike ? -0.49 : -0.50]} rotation={[-0.28, 0, 0]}>
        <planeGeometry args={[isBike ? 0.22 : 0.31, isBike ? 0.10 : 0.135]} />
        <meshBasicMaterial map={dashCanvas.tex} />
      </mesh>

      {/* LIVE Functional 3D GPS Navigation Screen */}
      <group position={[isBike ? 0.18 : isAuto ? 0.28 : isBus ? 0.36 : 0.29, -0.22, -0.51]} rotation={[-0.22, -0.26, 0]}>
        <mesh position={[0, 0, -0.01]}>
          <boxGeometry args={[isBike ? 0.16 : 0.24, isBike ? 0.115 : 0.17, 0.018]} />
          <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.5} />
        </mesh>
        <mesh>
          <planeGeometry args={[isBike ? 0.14 : 0.22, isBike ? 0.095 : 0.15]} />
          <meshBasicMaterial map={gpsCanvas.tex} />
        </mesh>
      </group>

      {/* REAL REFLECTED Rear-View Mirror (live WebGLRenderTarget scaled by Reflections setting) */}
      {!isBike && (
        <group position={[0, isBus ? 0.38 : 0.33, -0.60]} rotation={[0.08, 0, 0]}>
          <mesh position={[0, 0, -0.012]}>
            <boxGeometry args={[isBus ? 0.38 : 0.32, isBus ? 0.13 : 0.115, 0.02]} />
            <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.4} />
          </mesh>
          <mesh scale={[-1, 1, 1]}>
            <planeGeometry args={[isBus ? 0.34 : 0.29, isBus ? 0.105 : 0.095]} />
            {mirrorTarget ? (
              <meshBasicMaterial map={mirrorTarget.texture} />
            ) : (
              <meshStandardMaterial color="#1e293b" roughness={0.18} metalness={0.8} />
            )}
          </mesh>
        </group>
      )}

      {/* REAL REFLECTED Left & Right Side-View Mirrors (tall vertical coach mirrors for bus, stalk mirrors for bike!) */}
      {[-mirrorX, mirrorX].map((mx, idx) => {
        const tex = idx === 0 ? (leftTarget?.texture ?? mirrorTarget?.texture) : (rightTarget?.texture ?? mirrorTarget?.texture)
        const mw = isBus ? 0.14 : isBike ? 0.11 : 0.17
        const mh = isBus ? 0.24 : isBike ? 0.075 : 0.105
        return (
          <group
            key={idx}
            position={[mx, isBus ? 0.06 : isBike ? -0.10 : -0.04, isBike ? -0.52 : -0.68]}
            rotation={[0, idx === 0 ? 0.26 : -0.26, 0]}
          >
            {isBike && (
              <mesh position={[idx === 0 ? 0.06 : -0.06, -0.08, 0.02]} rotation={[0, 0, idx === 0 ? -0.65 : 0.65]}>
                <cylinderGeometry args={[0.008, 0.008, 0.18, 6]} />
                <meshStandardMaterial color="#1f2937" roughness={0.4} metalness={0.7} />
              </mesh>
            )}
            <mesh position={[0, 0, -0.012]}>
              <boxGeometry args={[mw, mh, 0.02]} />
              <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.4} />
            </mesh>
            <mesh scale={[-1, 1, 1]}>
              <planeGeometry args={[mw - 0.02, mh - 0.02]} />
              {tex ? (
                <meshBasicMaterial map={tex} />
              ) : (
                <meshStandardMaterial color="#1e293b" roughness={0.18} metalness={0.8} />
              )}
            </mesh>
          </group>
        )
      })}

      {/* Rich Interior Trim: Door Panels, Armrests, Sun Visors, AC Vents, Floor Mat & Animated Pedals */}
      {!isBike && (
        <group>
          {/* Left & Right Door Panels + Armrests */}
          {[-pillarX - 0.04, pillarX + 0.04].map((dx, i) => (
            <group key={dx} position={[dx, -0.38, -0.34]}>
              <mesh>
                <boxGeometry args={[0.06, 0.56, 0.85]} />
                <meshStandardMaterial color={isAuto ? '#064e3b' : '#18181b'} roughness={0.82} />
              </mesh>
              <mesh position={[i === 0 ? 0.05 : -0.05, 0.06, 0.02]}>
                <boxGeometry args={[0.07, 0.05, 0.42]} />
                <meshStandardMaterial color="#27272a" roughness={0.65} />
              </mesh>
            </group>
          ))}
          {/* Center AC Vents */}
          {[-0.12, 0.12].map((vx) => (
            <mesh key={vx} position={[vx, -0.29, -0.46]}>
              <boxGeometry args={[0.11, 0.045, 0.025]} />
              <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.35} />
            </mesh>
          ))}
          {/* Overhead Sun Visor */}
          <mesh position={[-0.22, isBus ? 0.44 : 0.39, -0.66]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[isBus ? 0.56 : 0.38, 0.018, 0.14]} />
            <meshStandardMaterial color="#262626" roughness={0.88} />
          </mesh>
          {/* Driver Footwell Floor Mat */}
          <mesh position={[0, -0.78, -0.58]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[isBus ? 1.05 : 0.78, 0.52]} />
            <meshStandardMaterial color="#0f172a" roughness={0.95} />
          </mesh>
          {/* Animated Brake Pedal (depresses on Brake / Reverse input) */}
          <group ref={brakePedalRef} position={[-0.14, -0.56, -0.64]}>
            <mesh position={[0, -0.09, 0]}>
              <boxGeometry args={[0.018, 0.18, 0.016]} />
              <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.7} />
            </mesh>
            <mesh position={[0, -0.17, 0.012]} rotation={[0.25, 0, 0]}>
              <boxGeometry args={[0.078, 0.052, 0.014]} />
              <meshStandardMaterial color="#1f2937" roughness={0.85} />
            </mesh>
          </group>
          {/* Animated Accelerator Pedal (depresses on Gas input) */}
          <group ref={gasPedalRef} position={[0.02, -0.56, -0.64]}>
            <mesh position={[0, -0.095, 0]}>
              <boxGeometry args={[0.016, 0.19, 0.016]} />
              <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.7} />
            </mesh>
            <mesh position={[0, -0.175, 0.012]} rotation={[0.25, 0, 0]}>
              <boxGeometry args={[0.055, 0.088, 0.014]} />
              <meshStandardMaterial color="#1e293b" roughness={0.82} />
            </mesh>
          </group>
          {/* Center Console, Animated Gear Shifter & Handbrake Lever */}
          <group position={[isBus ? 0.30 : 0.24, -0.58, -0.44]}>
            <mesh position={[0, -0.08, 0.05]}>
              <boxGeometry args={[0.18, 0.16, 0.48]} />
              <meshStandardMaterial color="#171717" roughness={0.78} />
            </mesh>
            <group ref={gearStickRef} position={[0, 0, -0.08]}>
              <mesh position={[0, isBus ? 0.18 : 0.12, 0]}>
                <cylinderGeometry args={[0.012, 0.015, isBus ? 0.36 : 0.24, 8]} />
                <meshStandardMaterial color="#64748b" roughness={0.35} metalness={0.75} />
              </mesh>
              <mesh position={[0, isBus ? 0.36 : 0.24, 0]}>
                <sphereGeometry args={[isBus ? 0.034 : 0.028, 10, 8]} />
                <meshStandardMaterial color={isAuto ? '#f59e0b' : isBus ? '#1d4ed8' : '#dc2626'} roughness={0.42} />
              </mesh>
            </group>
            <group ref={handbrakeRef} position={[-0.04, 0.01, 0.15]}>
              <mesh position={[0, 0.02, -0.09]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.015, 0.018, 0.19, 8]} />
                <meshStandardMaterial color="#1e293b" roughness={0.62} />
              </mesh>
            </group>
          </group>
          {/* Animated Turn-Indicator Stalk on Steering Column */}
          <group ref={stalkRef} position={[-0.14, -0.31, -0.45]}>
            <mesh position={[-0.07, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.009, 0.011, 0.14, 7]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} />
            </mesh>
          </group>
        </group>
      )}

      {/* Classic Auto Rickshaw Brass Fare Meter */}
      {isAuto && (
        <group position={[-0.27, -0.19, -0.52]} rotation={[0, 0.18, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.055, 0.058, 0.035, 14]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.3} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.019]}>
            <circleGeometry args={[0.045, 14]} />
            <meshBasicMaterial color="#022c22" />
          </mesh>
        </group>
      )}

      {/* Animated Steering Wheel / Handlebars + Driver Hands & Forearms */}
      {isHandlebar ? (
        <group ref={wheelGroupRef} position={[0, -0.26, -0.44]}>
          {/* Center handlebar stem */}
          <mesh position={[0, -0.06, 0]} rotation={[0.4, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.028, 0.18, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.7} />
          </mesh>
          {/* Left & Right Handlebar Grips */}
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.14, 0, 0]} rotation={[0, side * -0.18, side * 0.08]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.019, 0.021, 0.24, 10]} />
                <meshStandardMaterial color="#111827" roughness={0.85} />
              </mesh>
              {/* Animated Hand gripping handlebar */}
              <mesh position={[side * 0.075, 0.008, 0.012]}>
                <sphereGeometry args={[0.038, 10, 8]} />
                <meshStandardMaterial color={skinColor} roughness={0.72} />
              </mesh>
              {/* Forearm angling back toward driver */}
              <mesh position={[side * 0.095, -0.055, 0.14]} rotation={[1.25, 0, side * 0.22]}>
                <capsuleGeometry args={[0.03, 0.22, 4, 8]} />
                <meshStandardMaterial color={sleeveColor} roughness={0.8} />
              </mesh>
            </group>
          ))}
        </group>
      ) : (
        <group ref={wheelGroupRef} position={[-0.05, isBus ? -0.30 : -0.32, -0.41]} rotation={[isBus ? -0.68 : -0.45, 0, 0]}>
          {/* Outer leather steering rim */}
          <mesh>
            <torusGeometry args={[isBus ? 0.22 : 0.165, 0.021, 12, 32]} />
            <meshStandardMaterial color="#171717" roughness={0.62} metalness={0.1} />
          </mesh>
          {/* Center top yellow motorsport/driver alignment marker */}
          <mesh position={[0, isBus ? 0.22 : 0.165, 0]}>
            <boxGeometry args={[0.026, 0.042, 0.046]} />
            <meshStandardMaterial color="#facc15" roughness={0.4} />
          </mesh>
          {/* Center airbag hub */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.058, 0.062, 0.036, 16]} />
            <meshStandardMaterial color="#262626" roughness={0.58} metalness={0.2} />
          </mesh>
          {/* Three sculpted spokes */}
          {[0, Math.PI * 0.85, -Math.PI * 0.85].map((a, idx) => (
            <mesh
              key={idx}
              position={[Math.sin(a) * (isBus ? 0.105 : 0.082), -Math.cos(a) * (isBus ? 0.105 : 0.082), -0.004]}
              rotation={[0, 0, a]}
            >
              <boxGeometry args={[0.028, isBus ? 0.19 : 0.145, 0.022]} />
              <meshStandardMaterial color="#404040" roughness={0.42} metalness={0.45} />
            </mesh>
          ))}
          {/* Animated Driver Hands gripping 9-and-3 positions & Forearms */}
          {[-1, 1].map((side) => (
            <group key={side} position={[side * (isBus ? 0.215 : 0.16), 0.03, 0.014]}>
              <mesh scale={[0.92, 1.15, 0.85]}>
                <sphereGeometry args={[0.036, 10, 8]} />
                <meshStandardMaterial color={skinColor} roughness={0.72} />
              </mesh>
              <mesh position={[side * 0.03, -0.075, 0.125]} rotation={[1.22, 0, side * -0.25]}>
                <capsuleGeometry args={[0.028, 0.21, 4, 8]} />
                <meshStandardMaterial color={sleeveColor} roughness={0.8} />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  )
}
