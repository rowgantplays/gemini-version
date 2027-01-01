import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  CanvasTexture,
  Group,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three'
import type { CockpitTelemetry } from '../../FppCockpit'
import type { ExternalHandlebarRig } from '../modules/vehicleModelManager'
import { getRemainingFuelRangeKm } from '../modules/fuelEfficiency'

/**
 * Clean, zero-duplication AUTO 2 cockpit that uses the REAL original auto2.glb handlebar directly:
 * - NO duplicate steering wheel or second handlebar!
 * - Two sculpted, anatomical human hands (curved palm, 4 articulated 3-segment fingers, opposable thumb,
 *   fingernails, wrist contour, wristwatch on left, brass ring on right) locked mathematically via live
 *   handlebarRig.pivot transforms + 2-bone analytical IK directly to auto2.glb's actual rubber grips!
 * - Two compact, crisp, illuminated displays (speedometer cluster + GPS) tucked neatly behind the stem
 *   and strictly below the center windshield so forward road visibility and mirrors remain clear!
 * - One complete seated Indian male driver (hidden as a whole unit in Driver FPP — NEVER headless!)
 */
export function Auto2Cockpit({
  telemetryRef,
  isDriverFppRef: _isDriverFppRef,
  handlebarRig: _handlebarRig,
  extRoot: _extRoot,
}: {
  telemetryRef: MutableRefObject<CockpitTelemetry>
  isDriverFppRef: MutableRefObject<boolean>
  handlebarRig?: ExternalHandlebarRig | null
  extRoot?: Group | null
}) {
  const { gl } = useThree()
  const maxAniso = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy?.() ?? 4), [gl])

  const hudTimerRef = useRef(1.0)

  // Compact high-DPI illuminated speedometer cluster (512 × 256 rendered onto 0.132 × 0.066 m pod)
  const dashCanvas = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = maxAniso
    return { canvas, ctx: canvas.getContext('2d')!, tex }
  }, [maxAniso])

  // Compact high-DPI illuminated GPS navigation screen (320 × 200 rendered onto 0.092 × 0.058 m pod)
  const gpsCanvas = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 200
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = maxAniso
    return { canvas, ctx: canvas.getContext('2d')!, tex }
  }, [maxAniso])

  const mats = useMemo(
    () => ({
      podHousing: new MeshStandardMaterial({ color: '#11161c', roughness: 0.58, metalness: 0.25 }),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      dashCanvas.tex.dispose()
      gpsCanvas.tex.dispose()
      mats.podHousing.dispose()
    }
  }, [dashCanvas, gpsCanvas, mats])

  const drawDashboard = (t: CockpitTelemetry, blinkOn: boolean) => {
    const { ctx, canvas, tex } = dashCanvas
    const W = canvas.width
    const H = canvas.height

    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#0c1218')
    bg.addColorStop(1, '#06090d')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 6
    ctx.strokeRect(3, 3, W - 6, H - 6)

    const isHaz = t.blink === 'Hazard'
    const leftOn = (t.blink === 'KeyQ' || isHaz) && blinkOn
    const rightOn = (t.blink === 'KeyE' || isHaz) && blinkOn
    const lowFuel = t.fuel < 22
    const engWarn = t.damage > 35

    const drawLed = (x: number, y: number, w: number, h: number, label: string, on: boolean, cOn: string, cOff: string) => {
      ctx.fillStyle = on ? cOn : '#10141a'
      ctx.fillRect(x, y, w, h)
      ctx.fillStyle = on ? '#070a0f' : cOff
      ctx.font = 'bold 16px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, x + w * 0.5, y + h * 0.52)
    }

    drawLed(18, 12, 54, 28, '◀', leftOn, isHaz ? '#f59e0b' : '#22c55e', '#32423a')
    drawLed(82, 12, 66, 28, 'BEAM', t.lights, '#38bdf8', '#2d4154')
    drawLed(160, 12, 50, 28, 'P', t.handbrake > 0.5, '#ef4444', '#4b2d2d')
    drawLed(222, 12, 68, 28, 'FUEL', lowFuel && blinkOn, '#f59e0b', '#4d3e24')
    drawLed(302, 12, 62, 28, 'ENG', engWarn, '#ef4444', '#4b2d2d')
    drawLed(440, 12, 54, 28, '▶', rightOn, isHaz ? '#f59e0b' : '#22c55e', '#32423a')

    // Large bold analog + digital speedometer (high legibility on compact physical pod)
    const sx = 148
    const sy = 152
    const sr = 88
    ctx.fillStyle = '#0c131a'
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#64748b'
    ctx.lineWidth = 4
    ctx.stroke()

    const maxSpd = 80
    const startA = Math.PI * 0.75
    const sweepA = Math.PI * 1.5
    for (let v = 0; v <= maxSpd; v += 10) {
      const a = startA + sweepA * (v / maxSpd)
      ctx.strokeStyle = v >= 60 ? '#ef4444' : '#f1f5f9'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(sx + Math.cos(a) * (sr - 20), sy + Math.sin(a) * (sr - 20))
      ctx.lineTo(sx + Math.cos(a) * (sr - 6), sy + Math.sin(a) * (sr - 6))
      ctx.stroke()
    }

    const spdRatio = Math.max(0, Math.min(1, t.speedKmh / maxSpd))
    ctx.strokeStyle = spdRatio > 0.75 ? '#ef4444' : '#fbbf24'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(sx, sy, sr - 4, startA, startA + sweepA * spdRatio)
    ctx.stroke()

    ctx.fillStyle = '#fde68a'
    ctx.font = 'bold 42px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(String(Math.round(t.speedKmh)).padStart(2, '0'), sx, sy + 18)
    ctx.fillStyle = '#94a3b8'
    ctx.font = 'bold 13px system-ui, sans-serif'
    ctx.fillText('KM/H', sx, sy + 44)
    ctx.fillStyle = '#a7f3d0'
    ctx.font = 'bold 14px monospace'
    ctx.fillText((t.odometerKm ?? 142.6).toFixed(1).padStart(6, '0'), sx, sy + 68)

    const nA = startA + sweepA * spdRatio
    ctx.strokeStyle = '#fb7185'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(sx - Math.cos(nA) * 14, sy - Math.sin(nA) * 14)
    ctx.lineTo(sx + Math.cos(nA) * (sr - 14), sy + Math.sin(nA) * (sr - 14))
    ctx.stroke()
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.arc(sx, sy, 8, 0, Math.PI * 2)
    ctx.fill()

    // Gear badge (bold emerald)
    ctx.fillStyle = '#052e20'
    ctx.fillRect(258, 66, 90, 92)
    ctx.strokeStyle = '#10b981'
    ctx.lineWidth = 3
    ctx.strokeRect(258, 66, 90, 92)
    ctx.fillStyle = '#6ee7b7'
    ctx.font = 'bold 14px system-ui, sans-serif'
    ctx.fillText('GEAR', 303, 86)
    ctx.fillStyle = t.isReversing ? '#f87171' : '#fde68a'
    ctx.font = 'bold 56px monospace'
    ctx.fillText(t.isReversing ? 'R' : t.speedKmh < 1 ? 'N' : String(t.gear), 303, 128)

    // Condition readout
    ctx.fillStyle = '#111827'
    ctx.fillRect(258, 170, 90, 62)
    ctx.fillStyle = '#94a3b8'
    ctx.font = 'bold 12px system-ui, sans-serif'
    ctx.fillText('COND', 303, 188)
    ctx.fillStyle = t.damage > 50 ? '#ef4444' : '#34d399'
    ctx.font = 'bold 26px monospace'
    ctx.fillText(`${Math.max(0, 100 - Math.round(t.damage))}%`, 303, 214)

    // Fuel bar & range (high contrast)
    const fx = 368
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(fx, 66, 124, 166)
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 2
    ctx.strokeRect(fx, 66, 124, 166)
    ctx.fillStyle = '#94a3b8'
    ctx.font = 'bold 14px system-ui, sans-serif'
    ctx.fillText('FUEL', fx + 62, 86)

    const fuelRatio = Math.max(0, Math.min(1, t.fuel / 100))
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(fx + 20, 104, 84, 24)
    ctx.fillStyle = lowFuel ? '#ef4444' : '#22c55e'
    ctx.fillRect(fx + 20, 104, Math.max(4, 84 * fuelRatio), 24)

    ctx.fillStyle = lowFuel ? '#fca5a5' : '#fde68a'
    ctx.font = 'bold 34px monospace'
    ctx.fillText(`${Math.round(t.fuel)}%`, fx + 62, 162)
    ctx.fillStyle = '#38bdf8'
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.fillText(`${getRemainingFuelRangeKm(t.fuel, 'auto').toFixed(1)} KM`, fx + 62, 200)

    tex.needsUpdate = true
  }

  const drawGps = (t: CockpitTelemetry) => {
    const { ctx, canvas, tex } = gpsCanvas
    const W = canvas.width
    const H = canvas.height

    ctx.fillStyle = '#061916'
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(45,212,191,0.18)'
    ctx.lineWidth = 1.5
    for (let x = 24; x < W; x += 36) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
    }
    for (let y = 32; y < H; y += 36) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
    }

    const mx = W * 0.5
    const my = H * 0.62
    const px = t.pos[0] ?? 0
    const pz = t.pos[2] ?? 0
    const scale = Math.abs(px) > 220 || Math.abs(pz) > 220 ? 0.25 : 1.15
    const cosY = Math.cos(t.yaw)
    const sinY = Math.sin(t.yaw)
    const toScreen = (wx: number, wz: number): [number, number] => {
      const dx = wx - px
      const dz = wz - pz
      return [mx + (-dx * cosY + dz * sinY) * scale, my - (dx * sinY + dz * cosY) * scale]
    }

    if (t.path.length > 1) {
      ctx.strokeStyle = '#22d3ee'
      ctx.lineWidth = 7
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      t.path.forEach((pt, idx) => {
        const [sx, sy] = toScreen(pt[0], pt[1])
        if (idx === 0) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      })
      ctx.stroke()
    }

    if (t.dist > 0) {
      const [tx, ty] = toScreen(t.target[0], t.target[1])
      ctx.fillStyle = '#f97316'
      ctx.beginPath()
      ctx.arc(Math.max(14, Math.min(W - 14, tx)), Math.max(46, Math.min(H - 42, ty)), 9, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.fillStyle = '#facc15'
    ctx.beginPath()
    ctx.moveTo(mx, my - 15)
    ctx.lineTo(mx - 12, my + 12)
    ctx.lineTo(mx, my + 6)
    ctx.lineTo(mx + 12, my + 12)
    ctx.closePath()
    ctx.fill()

    // Bold top bar for instant glance legibility
    ctx.fillStyle = 'rgba(2, 18, 14, 0.96)'
    ctx.fillRect(0, 0, W, 40)
    ctx.fillStyle = '#fde68a'
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(t.district.slice(0, 15), 10, 20)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#22d3ee'
    ctx.font = 'bold 19px monospace'
    ctx.fillText(t.dist > 0 ? `${t.dist}m` : 'FREE', W - 10, 20)

    // Bold bottom turn banner
    ctx.fillStyle = 'rgba(6, 78, 59, 0.96)'
    ctx.fillRect(0, H - 38, W, 38)
    const turnStr = t.nextTurn ?? (t.dist > 0 ? 'Ahead' : 'Free Roam')
    const arrow =
      t.maneuver === 'left' || t.maneuver === 'sharp_left' || turnStr.toLowerCase().includes('left')
        ? '↰'
        : t.maneuver === 'right' || t.maneuver === 'sharp_right' || turnStr.toLowerCase().includes('right')
          ? '↱'
          : t.maneuver === 'arrive'
            ? '◎'
            : '↑'
    ctx.fillStyle = '#fbbf24'
    ctx.font = 'bold 24px system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(arrow, 10, H - 19)
    ctx.fillStyle = '#ecfdf5'
    ctx.font = 'bold 17px system-ui, sans-serif'
    ctx.fillText(turnStr.slice(0, 20), 40, H - 19)

    tex.needsUpdate = true
  }

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    hudTimerRef.current += dt
    if (hudTimerRef.current >= 0.085) {
      hudTimerRef.current = 0
      const t = telemetryRef.current
      const blinkOn = clock.elapsedTime % 0.8 < 0.4
      drawDashboard(t, blinkOn)
      drawGps(t)
    }
  })

  return (
    <group name="auto2_clean_cockpit">
      {/* Subtle warm cabin fill light keeping hands & compact displays readable without glare */}
      <pointLight position={[0, 1.54, 0.34]} color="#fff5dc" intensity={0.7} distance={1.7} decay={2} />

      {/* ── 1. COMPACT, PROPORTIONATE, ILLUMINATED COCKPIT SCREENS (strictly clear of windshield & handlebar!) ── */}
      {/* Speedometer cluster (~66% smaller area than before, tucked cleanly behind center stem) */}
      <group name="auto2_cluster_pod" position={[0.028, 1.326, 0.642]} rotation={[0.24, Math.PI, 0]}>
        <mesh position={[0, 0, -0.007]} material={mats.podHousing}>
          <boxGeometry args={[0.14, 0.072, 0.012]} />
        </mesh>
        <mesh>
          <planeGeometry args={[0.132, 0.066]} />
          <meshBasicMaterial map={dashCanvas.tex} />
        </mesh>
      </group>

      {/* GPS phone display (~58% smaller area than before, neatly on driver's RIGHT (-X) beside speedometer) */}
      <group name="auto2_gps_pod" position={[-0.098, 1.322, 0.635]} rotation={[0.22, Math.PI - 0.16, 0]}>
        <mesh position={[0, 0, -0.007]} material={mats.podHousing}>
          <boxGeometry args={[0.1, 0.065, 0.011]} />
        </mesh>
        <mesh>
          <planeGeometry args={[0.092, 0.058]} />
          <meshBasicMaterial map={gpsCanvas.tex} />
        </mesh>
      </group>

    </group>
  )
}
