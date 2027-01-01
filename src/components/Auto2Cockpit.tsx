import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  CanvasTexture,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { CockpitTelemetry } from '../../FppCockpit'
import type { ExternalHandlebarRig } from '../modules/vehicleModelManager'
import { getRemainingFuelRangeKm } from '../modules/fuelEfficiency'

// Realistic Indian male driver seated cleanly on auto2.glb's actual built-in seat (Z = 0.12)
const DRIVER_PELVIS_Z = 0.12
const DRIVER_PELVIS_Y = 0.72
const UPPER_ARM_LEN = 0.31
const FOREARM_LEN = 0.285
// Three.js RH (+Z forward): +X is driver's LEFT, -X is driver's RIGHT!
const SHOULDER_OFFSET_L = new Vector3(0.195, 0.52, 0.025)
const SHOULDER_OFFSET_R = new Vector3(-0.195, 0.52, 0.025)
const POLE_L = new Vector3(0.6, -0.74, -0.3).normalize()
const POLE_R = new Vector3(-0.6, -0.74, -0.3).normalize()

// Zero-GC module-scope math helpers
const _qTorso = new Quaternion()
const _qTmp = new Quaternion()
const _xAxis = new Vector3(1, 0, 0)
const _yAxis = new Vector3(0, 1, 0)
const _zAxis = new Vector3(0, 0, 1)
const _rootInv = new Matrix4()
const _barInRoot = new Matrix4()
const _barRot = new Matrix4()
const _vGripL = new Vector3()
const _vGripR = new Vector3()
const _vAxisL = new Vector3()
const _vAxisR = new Vector3()
const _vWristL = new Vector3()
const _vWristR = new Vector3()
const _vShoulderL = new Vector3()
const _vShoulderR = new Vector3()
const _vElbowL = new Vector3()
const _vElbowR = new Vector3()
const _vDir = new Vector3()
const _vOrtho = new Vector3()
const _vPalmRight = new Vector3()
const _vPalmUp = new Vector3()
const _vPalmFwd = new Vector3()
const _vTorsoPos = new Vector3()
const _segMid = new Vector3()
const _segDir = new Vector3()

function dampExp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt))
}

function solveTwoBoneIK(
  shoulder: Vector3,
  target: Vector3,
  l1: number,
  l2: number,
  pole: Vector3,
  outElbow: Vector3,
) {
  _vDir.subVectors(target, shoulder)
  const rawDist = _vDir.length()
  const maxReach = (l1 + l2) * 0.99
  const minReach = Math.abs(l1 - l2) + 0.04
  const d = Math.max(minReach, Math.min(maxReach, rawDist))
  if (rawDist > 1e-5) _vDir.divideScalar(rawDist)
  else _vDir.set(0, 0, 1)

  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along))

  const dot = pole.dot(_vDir)
  _vOrtho.copy(pole).addScaledVector(_vDir, -dot)
  if (_vOrtho.lengthSq() < 1e-6) _vOrtho.set(0, -1, 0)
  else _vOrtho.normalize()

  outElbow.copy(shoulder).addScaledVector(_vDir, along).addScaledVector(_vOrtho, h)
}

function placeSegment(grp: Group | null, a: Vector3, b: Vector3) {
  if (!grp) return
  _segMid.addVectors(a, b).multiplyScalar(0.5)
  grp.position.copy(_segMid)
  _segDir.subVectors(b, a)
  const len = _segDir.length()
  if (len > 1e-5) {
    _segDir.divideScalar(len)
    grp.quaternion.setFromUnitVectors(_yAxis, _segDir)
    grp.scale.set(1, len, 1)
  }
}

/**
 * Aligns sculpted anatomical hand frame onto the real GLB handlebar grip:
 * local +Z = toward wrapped fingers, local +Y = dorsal back-of-hand up, local +X = driver's LEFT.
 */
function placeHandOnGrip(
  grp: Group | null,
  gripPos: Vector3,
  gripOutwardAxis: Vector3,
  elbowPos: Vector3,
  isRight: boolean,
  outWrist: Vector3,
) {
  _vPalmFwd.subVectors(gripPos, elbowPos)
  if (_vPalmFwd.lengthSq() < 1e-6) _vPalmFwd.set(0, 0, 1)
  else _vPalmFwd.normalize()

  // Local +X always points LEFT (+X in vehicle space):
  // left hand's outward grip is LEFT (+X), right hand's outward grip is RIGHT (-X -> negate!).
  _vPalmRight.copy(gripOutwardAxis).normalize()
  if (isRight) _vPalmRight.negate()

  // Dorsal UP = FORWARD × LEFT -> wait: in RH, Z × X = Y!
  _vPalmUp.crossVectors(_vPalmFwd, _vPalmRight)
  if (_vPalmUp.lengthSq() < 1e-5) _vPalmUp.set(0, 1, 0)
  else _vPalmUp.normalize()
  // Flip if palm ever inverted upside down
  if (_vPalmUp.y < 0.0) _vPalmUp.negate()

  // Re-orthogonalize forward perpendicular to grip bar & dorsal up
  _vPalmFwd.crossVectors(_vPalmRight, _vPalmUp).normalize()

  // Forearm attaches cleanly into wrist just behind palm back (prevents arm piercing rubber grip!)
  outWrist.copy(gripPos).addScaledVector(_vPalmFwd, -0.056).addScaledVector(_vPalmUp, 0.012)

  if (!grp) return
  grp.position.copy(gripPos)

  const m00 = _vPalmRight.x, m01 = _vPalmUp.x, m02 = _vPalmFwd.x
  const m10 = _vPalmRight.y, m11 = _vPalmUp.y, m12 = _vPalmFwd.y
  const m20 = _vPalmRight.z, m21 = _vPalmUp.z, m22 = _vPalmFwd.z
  const tr = m00 + m11 + m22
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2
    grp.quaternion.set((m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s)
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2
    grp.quaternion.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s)
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2
    grp.quaternion.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s)
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2
    grp.quaternion.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s)
  }
  grp.quaternion.normalize()
}

function makeFabricTexture(baseHex: string, stripeAlpha = 0.06): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = `rgba(0,0,0,${stripeAlpha})`
  for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 128, 1)
  ctx.fillStyle = `rgba(255,255,255,${stripeAlpha * 0.65})`
  for (let x = 0; x < 128; x += 6) ctx.fillRect(x, 0, 1, 128)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(2, 2)
  return tex
}

function makeSkinTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  // Warm realistic South Asian skin undertone with subtle tonal variation
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#966141')
  grad.addColorStop(0.5, '#8a5536')
  grad.addColorStop(1, '#79482d')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  let seed = 4271
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(rand() * 256)
    const y = Math.floor(rand() * 256)
    const light = rand() > 0.48 ? 255 : 40
    ctx.fillStyle = `rgba(${light},${light > 100 ? 220 : 20},${light > 100 ? 190 : 10},${(rand() * 0.045).toFixed(3)})`
    ctx.fillRect(x, y, 2, 1)
  }
  // Faint natural crease & forearm hair hints
  ctx.strokeStyle = 'rgba(28, 16, 10, 0.07)'
  ctx.lineWidth = 1
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256
    const y = rand() * 256
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rand() - 0.5) * 4, y + 3 + rand() * 5)
    ctx.stroke()
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(1, 1)
  return tex
}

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
  isDriverFppRef,
  handlebarRig,
  extRoot,
}: {
  telemetryRef: MutableRefObject<CockpitTelemetry>
  isDriverFppRef: MutableRefObject<boolean>
  handlebarRig?: ExternalHandlebarRig | null
  extRoot?: Group | null
}) {
  const { gl } = useThree()
  const maxAniso = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy?.() ?? 4), [gl])

  // Complete driver body (hidden as one unit in Driver FPP so ZERO headless torso ever shows!)
  const driverBodyRef = useRef<Group>(null)
  const torsoRef = useRef<Group>(null)
  const headGroupRef = useRef<Group>(null)
  const uArmLRef = useRef<Group>(null)
  const uArmRRef = useRef<Group>(null)
  const elbowLRef = useRef<Mesh>(null)
  const elbowRRef = useRef<Mesh>(null)
  // Exactly TWO sculpted realistic forearms & hands locked to the real GLB handlebar grips!
  const fArmLRef = useRef<Group>(null)
  const fArmRRef = useRef<Group>(null)
  const handLRef = useRef<Group>(null)
  const handRRef = useRef<Group>(null)

  const animRef = useRef({
    steer: 0,
    torsoRoll: 0,
    torsoPitch: 0.14,
    headYaw: 0,
    hudTimer: 1.0,
  })

  const textures = useMemo(() => {
    const skinTex = makeSkinTexture()
    const shirtTex = makeFabricTexture('#957f55', 0.06)
    const pantTex = makeFabricTexture('#21262e', 0.065)
    skinTex.anisotropy = maxAniso
    shirtTex.anisotropy = maxAniso
    pantTex.anisotropy = maxAniso
    return { skinTex, shirtTex, pantTex }
  }, [maxAniso])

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
      chrome: new MeshStandardMaterial({ color: '#d4dae2', roughness: 0.18, metalness: 0.92 }),
      brass: new MeshStandardMaterial({ color: '#d4a135', roughness: 0.26, metalness: 0.86 }),
      // Realistic soft-matte skin (slightly lower roughness for natural subsurface-like sheen on knuckles)
      skin: new MeshStandardMaterial({ map: textures.skinTex, color: '#ffffff', roughness: 0.58, metalness: 0.02 }),
      skinKnuckle: new MeshStandardMaterial({ map: textures.skinTex, color: '#e5cab8', roughness: 0.54, metalness: 0.02 }),
      skinShade: new MeshStandardMaterial({ map: textures.skinTex, color: '#c49d86', roughness: 0.66, metalness: 0.01 }),
      fingernail: new MeshStandardMaterial({ color: '#cbb1a1', roughness: 0.28, metalness: 0.06 }),
      hair: new MeshStandardMaterial({ color: '#141110', roughness: 0.88, metalness: 0.03 }),
      eyeWhite: new MeshStandardMaterial({ color: '#e6dfd7', roughness: 0.22, metalness: 0 }),
      iris: new MeshStandardMaterial({ color: '#24150d', roughness: 0.12, metalness: 0.1 }),
      shirt: new MeshStandardMaterial({ map: textures.shirtTex, color: '#f0e8da', roughness: 0.86, metalness: 0.02 }),
      shirtDark: new MeshStandardMaterial({ color: '#6c5a3b', roughness: 0.88, metalness: 0.02 }),
      trousers: new MeshStandardMaterial({ map: textures.pantTex, color: '#e5e9f0', roughness: 0.88, metalness: 0.02 }),
      leather: new MeshStandardMaterial({ color: '#3b2416', roughness: 0.56, metalness: 0.06 }),
      watchBand: new MeshStandardMaterial({ color: '#1b1d21', roughness: 0.52, metalness: 0.22 }),
      watchDial: new MeshStandardMaterial({ color: '#0f172a', roughness: 0.18, metalness: 0.72 }),
    }),
    [textures],
  )

  const geoms = useMemo(() => {
    // Smooth sculpted organic palm (flattened ellipsoid with natural curved dome — ZERO boxy edges!)
    const palm = new SphereGeometry(1, 18, 14)
    palm.scale(0.039, 0.016, 0.044)

    // Rounded wrist bridge connecting forearm seamlessly to palm
    const wristPad = new SphereGeometry(1, 14, 10)
    wristPad.scale(0.029, 0.018, 0.025)

    // Thenar eminence (fleshy thumb muscle base)
    const thumbPad = new SphereGeometry(1, 12, 10)
    thumbPad.scale(0.019, 0.016, 0.026)

    const torsoPts = [
      new Vector2(0.0, 0.0),
      new Vector2(0.135, 0.02),
      new Vector2(0.152, 0.12),
      new Vector2(0.146, 0.24),
      new Vector2(0.165, 0.37),
      new Vector2(0.186, 0.48),
      new Vector2(0.152, 0.545),
      new Vector2(0.075, 0.57),
      new Vector2(0.0, 0.575),
    ]
    const torso = new LatheGeometry(torsoPts, 18)
    torso.scale(1.1, 1.0, 0.67)

    const headPts = [
      new Vector2(0.0, 0.0),
      new Vector2(0.048, 0.012),
      new Vector2(0.076, 0.048),
      new Vector2(0.092, 0.105),
      new Vector2(0.095, 0.165),
      new Vector2(0.087, 0.214),
      new Vector2(0.052, 0.242),
      new Vector2(0.0, 0.25),
    ]
    const head = new LatheGeometry(headPts, 18)
    head.scale(0.95, 1.0, 1.08)

    const hairPts = [
      new Vector2(0.09, 0.118),
      new Vector2(0.101, 0.155),
      new Vector2(0.102, 0.19),
      new Vector2(0.092, 0.222),
      new Vector2(0.055, 0.25),
      new Vector2(0.0, 0.258),
    ]
    const hairCap = new LatheGeometry(hairPts, 16, Math.PI * 0.18, Math.PI * 1.64)
    hairCap.scale(0.96, 1.0, 1.09)

    // Smooth anatomical tapered forearm (unit length Y in [-0.5..+0.5])
    const forearmPts = [
      new Vector2(0.0, -0.5),
      new Vector2(0.036, -0.49),
      new Vector2(0.043, -0.3),
      new Vector2(0.041, -0.05),
      new Vector2(0.033, 0.24),
      new Vector2(0.025, 0.44),
      new Vector2(0.024, 0.5),
      new Vector2(0.0, 0.5),
    ]
    const forearm = new LatheGeometry(forearmPts, 16)

    return { palm, wristPad, thumbPad, forearm, torso, head, hairCap }
  }, [])

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose())
      dashCanvas.tex.dispose()
      gpsCanvas.tex.dispose()
      Object.values(mats).forEach((m) => m.dispose())
      Object.values(geoms).forEach((g) => g.dispose())
    }
  }, [textures, dashCanvas, gpsCanvas, mats, geoms])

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
    const t = telemetryRef.current
    const a = animRef.current
    const isDriverFpp = isDriverFppRef.current

    // Hide COMPLETE body/head/neck/upper-arms group as one unit in Driver FPP — NEVER headless!
    // In Passenger FPP & TPP, the COMPLETE realistic driver is visible.
    if (driverBodyRef.current) driverBodyRef.current.visible = !isDriverFpp
    if (uArmLRef.current) uArmLRef.current.visible = !isDriverFpp
    if (uArmRRef.current) uArmRRef.current.visible = !isDriverFpp
    if (elbowLRef.current) elbowLRef.current.visible = !isDriverFpp
    if (elbowRRef.current) elbowRRef.current.visible = !isDriverFpp
    if (headGroupRef.current) headGroupRef.current.visible = true

    a.steer = dt > 0 ? dampExp(a.steer, t.steer, 15, dt) : t.steer

    // Natural driver posture leaning gently with speed, steering, acceleration & braking
    const breath = Math.sin(clock.elapsedTime * 1.9) * 0.004
    const targetRoll = a.steer * Math.min(1, t.speedKmh / 35) * 0.062
    const targetPitch = 0.14 + Math.max(-0.06, Math.min(0.07, t.brake * 0.05 - t.throttle * 0.035))
    const targetHeadYaw = a.steer * 0.2
    a.torsoRoll = dt > 0 ? dampExp(a.torsoRoll, targetRoll, 7, dt) : targetRoll
    a.torsoPitch = dt > 0 ? dampExp(a.torsoPitch, targetPitch, 7, dt) : targetPitch
    a.headYaw = dt > 0 ? dampExp(a.headYaw, targetHeadYaw, 8, dt) : targetHeadYaw

    _vTorsoPos.set(0, DRIVER_PELVIS_Y + breath + t.bumpY * 0.03, DRIVER_PELVIS_Z)
    _qTorso.setFromAxisAngle(_yAxis, a.steer * 0.06)
    _qTmp.setFromAxisAngle(_zAxis, a.torsoRoll)
    _qTorso.multiply(_qTmp)
    _qTmp.setFromAxisAngle(_xAxis, a.torsoPitch)
    _qTorso.multiply(_qTmp)

    if (torsoRef.current) {
      torsoRef.current.position.copy(_vTorsoPos)
      torsoRef.current.quaternion.copy(_qTorso)
    }
    if (headGroupRef.current) {
      headGroupRef.current.rotation.set(-a.torsoPitch * 0.52, a.headYaw, -a.torsoRoll * 0.5)
    }

    // Lock BOTH hands mathematically to the LIVE transforming real auto2.glb handlebar grips!
    if (handlebarRig && extRoot) {
      handlebarRig.pivot.updateWorldMatrix(true, false)
      extRoot.updateWorldMatrix(true, false)
      _rootInv.copy(extRoot.matrixWorld).invert()
      _barInRoot.multiplyMatrices(_rootInv, handlebarRig.pivot.matrixWorld)
      _barRot.extractRotation(_barInRoot)

      _vGripL.copy(handlebarRig.gripLeftLocal).applyMatrix4(_barInRoot)
      _vGripR.copy(handlebarRig.gripRightLocal).applyMatrix4(_barInRoot)
      _vAxisL.copy(handlebarRig.gripAxisLeftLocal).applyMatrix4(_barRot).normalize()
      _vAxisR.copy(handlebarRig.gripAxisRightLocal).applyMatrix4(_barRot).normalize()
    } else {
      // Exact fallback matching measured auto2.glb scaled grips (k = 1.04364)
      _vGripL.set(0.415, 1.286, 0.581)
      _vGripR.set(-0.409, 1.253, 0.558)
      _vAxisL.set(1, -0.095, -0.262).normalize()
      _vAxisR.set(-1, -0.187, -0.164).normalize()
    }

    // First-pass elbow placement from shoulder -> grip, then hand alignment & wrist anchor!
    _vShoulderL.copy(SHOULDER_OFFSET_L).applyQuaternion(_qTorso).add(_vTorsoPos)
    _vShoulderR.copy(SHOULDER_OFFSET_R).applyQuaternion(_qTorso).add(_vTorsoPos)

    solveTwoBoneIK(_vShoulderL, _vGripL, UPPER_ARM_LEN, FOREARM_LEN, POLE_L, _vElbowL)
    solveTwoBoneIK(_vShoulderR, _vGripR, UPPER_ARM_LEN, FOREARM_LEN, POLE_R, _vElbowR)

    placeHandOnGrip(handLRef.current, _vGripL, _vAxisL, _vElbowL, false, _vWristL)
    placeHandOnGrip(handRRef.current, _vGripR, _vAxisR, _vElbowR, true, _vWristR)

    // Re-solve clean 2-bone IK straight to exact wrist centers so forearms join wrists seamlessly!
    solveTwoBoneIK(_vShoulderL, _vWristL, UPPER_ARM_LEN, FOREARM_LEN, POLE_L, _vElbowL)
    solveTwoBoneIK(_vShoulderR, _vWristR, UPPER_ARM_LEN, FOREARM_LEN, POLE_R, _vElbowR)

    placeSegment(uArmLRef.current, _vShoulderL, _vElbowL)
    placeSegment(fArmLRef.current, _vElbowL, _vWristL)
    if (elbowLRef.current) elbowLRef.current.position.copy(_vElbowL)

    placeSegment(uArmRRef.current, _vShoulderR, _vElbowR)
    placeSegment(fArmRRef.current, _vElbowR, _vWristR)
    if (elbowRRef.current) elbowRRef.current.position.copy(_vElbowR)

    // Update live compact dashboard & GPS screens (~12 Hz)
    a.hudTimer += dt
    if (a.hudTimer >= 0.085) {
      a.hudTimer = 0
      const blinkOn = clock.elapsedTime % 0.8 < 0.4
      drawDashboard(t, blinkOn)
      drawGps(t)
    }
  })

  /** Sculpted, smooth, anatomical human hand wrapping tightly around the real auto2.glb handlebar grip. */
  const renderHand = (ref: MutableRefObject<Group | null>, isRight: boolean) => {
    // In local hand space: +Z = forward over grip to fingers, +Y = dorsal back-of-hand up, +X = driver's LEFT
    const thumbSide = isRight ? 1 : -1 // Inner side toward center stem!
    const fingerSpecs = [
      // Index, Middle, Ring, Pinky: realistic length ratios & lateral spread
      { x: thumbSide * 0.024, len1: 0.032, len2: 0.024, len3: 0.019, r: 0.0086 },
      { x: thumbSide * 0.008, len1: 0.035, len2: 0.026, len3: 0.02, r: 0.0088 },
      { x: -thumbSide * 0.009, len1: 0.033, len2: 0.025, len3: 0.019, r: 0.0084 },
      { x: -thumbSide * 0.025, len1: 0.026, len2: 0.019, len3: 0.016, r: 0.0074 },
    ]

    return (
      <group ref={ref} name={isRight ? 'auto2_hand_right' : 'auto2_hand_left'}>
        {/* Smooth sculpted dorsal palm dome resting naturally over top/back of the real rubber grip */}
        <mesh geometry={geoms.palm} position={[0, 0.023, -0.022]} rotation={[0.16, 0, 0]} material={mats.skin} />
        {/* Rounded fleshy wrist bridge connecting smoothly into the tapered forearm */}
        <mesh geometry={geoms.wristPad} position={[0, 0.013, -0.056]} rotation={[0.1, 0, 0]} material={mats.skinShade} />
        {/* Thenar eminence (natural muscle cushion at base of thumb) */}
        <mesh
          geometry={geoms.thumbPad}
          position={[thumbSide * 0.026, 0.008, -0.025]}
          rotation={[0.25, thumbSide * 0.3, -thumbSide * 0.25]}
          material={mats.skinShade}
        />

        {/* Smooth rounded metacarpal knuckles arch across top-front of the grip */}
        {fingerSpecs.map((f, i) => (
          <mesh key={`kn_${i}`} position={[f.x, 0.024, 0.015]} material={mats.skinKnuckle}>
            <sphereGeometry args={[f.r * 1.18, 10, 8]} />
          </mesh>
        ))}

        {/* 4 articulated 3-segment curved fingers wrapping snugly around the real grip cylinder */}
        {fingerSpecs.map((f, i) => (
          <group key={`fg_${i}`} position={[f.x, 0.022, 0.017]} rotation={[0.68, 0, 0]}>
            {/* Proximal phalanx */}
            <mesh position={[0, 0, f.len1 * 0.5]} rotation={[Math.PI / 2, 0, 0]} material={mats.skin}>
              <capsuleGeometry args={[f.r, Math.max(0.006, f.len1 - f.r * 1.2), 5, 8]} />
            </mesh>
            {/* Fingernail highlight hint on middle/distal knuckle curvature */}
            <group position={[0, 0, f.len1]} rotation={[0.88, 0, 0]}>
              {/* Middle phalanx */}
              <mesh position={[0, 0, f.len2 * 0.5]} rotation={[Math.PI / 2, 0, 0]} material={mats.skinKnuckle}>
                <capsuleGeometry args={[f.r * 0.9, Math.max(0.005, f.len2 - f.r), 5, 8]} />
              </mesh>
              {/* Subtle slim brass wedding ring on RIGHT ring finger */}
              {isRight && i === 2 && (
                <mesh position={[0, 0, f.len2 * 0.32]} material={mats.brass}>
                  <torusGeometry args={[f.r * 0.96, 0.0018, 6, 12]} />
                </mesh>
              )}
              <group position={[0, 0, f.len2]} rotation={[0.76, 0, 0]}>
                {/* Distal fingertip curling firmly underneath the rubber grip */}
                <mesh position={[0, 0, f.len3 * 0.45]} rotation={[Math.PI / 2, 0, 0]} material={mats.skinShade}>
                  <capsuleGeometry args={[f.r * 0.8, Math.max(0.004, f.len3 - f.r * 0.9), 5, 8]} />
                </mesh>
                {/* Natural fingernail plate */}
                <mesh position={[0, f.r * 0.62, f.len3 * 0.52]} rotation={[0.08, 0, 0]} material={mats.fingernail}>
                  <boxGeometry args={[f.r * 0.92, 0.0022, f.len3 * 0.48]} />
                </mesh>
              </group>
            </group>
          </group>
        ))}

        {/* Articulated opposable thumb curving beneath the inner grip surface */}
        <group
          position={[thumbSide * 0.036, 0.004, -0.015]}
          rotation={[0.42, thumbSide * 0.58, -thumbSide * 0.48]}
        >
          <mesh position={[0, 0, 0.019]} rotation={[Math.PI / 2, 0, 0]} material={mats.skin}>
            <capsuleGeometry args={[0.0102, 0.022, 5, 8]} />
          </mesh>
          <group position={[0, 0, 0.033]} rotation={[0.46, -thumbSide * 0.28, 0]}>
            <mesh position={[0, 0, 0.013]} rotation={[Math.PI / 2, 0, 0]} material={mats.skinShade}>
              <capsuleGeometry args={[0.0088, 0.016, 5, 8]} />
            </mesh>
            <mesh position={[0, 0.0055, 0.018]} material={mats.fingernail}>
              <boxGeometry args={[0.009, 0.002, 0.01]} />
            </mesh>
          </group>
        </group>

        {/* Wristwatch worn realistically on the LEFT wrist */}
        {!isRight && (
          <group position={[0, 0.012, -0.068]}>
            <mesh material={mats.watchBand}>
              <torusGeometry args={[0.027, 0.0052, 6, 16]} />
            </mesh>
            <mesh position={[0, 0.026, 0]} material={mats.chrome}>
              <cylinderGeometry args={[0.0135, 0.0135, 0.005, 14]} />
            </mesh>
            <mesh position={[0, 0.029, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.watchDial}>
              <circleGeometry args={[0.0112, 14]} />
            </mesh>
          </group>
        )}
      </group>
    )
  }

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

      {/* ── 2. ONE COMPLETE REALISTIC DRIVER (hidden as whole unit in Driver FPP — NEVER headless!) ── */}
      <group ref={driverBodyRef} name="auto2_driver_body">
        <group position={[0, DRIVER_PELVIS_Y, DRIVER_PELVIS_Z]}>
          <mesh position={[0, 0.015, 0.01]} material={mats.trousers}>
            <boxGeometry args={[0.29, 0.135, 0.21]} />
          </mesh>
          <mesh position={[0, 0.072, 0.015]} material={mats.leather}>
            <boxGeometry args={[0.3, 0.03, 0.215]} />
          </mesh>
          <mesh position={[0, 0.072, 0.125]} material={mats.brass}>
            <boxGeometry args={[0.04, 0.032, 0.012]} />
          </mesh>
          {/* Left (+X) & right (-X) thighs, shins & shoes resting cleanly on auto2.glb floor */}
          <mesh position={[0.11, 0.0, 0.175]} rotation={[1.48, -0.08, 0]} material={mats.trousers}>
            <capsuleGeometry args={[0.064, 0.22, 6, 12]} />
          </mesh>
          <group position={[0.13, -0.03, 0.33]} rotation={[-0.12, -0.06, 0]}>
            <mesh position={[0, -0.135, 0.02]} material={mats.trousers}>
              <capsuleGeometry args={[0.05, 0.2, 6, 10]} />
            </mesh>
            <mesh position={[0, -0.24, 0.06]} material={mats.leather}>
              <boxGeometry args={[0.078, 0.045, 0.15]} />
            </mesh>
          </group>
          <mesh position={[-0.11, 0.0, 0.175]} rotation={[1.48, 0.08, 0]} material={mats.trousers}>
            <capsuleGeometry args={[0.064, 0.22, 6, 12]} />
          </mesh>
          <group position={[-0.13, -0.03, 0.33]} rotation={[-0.12, 0.06, 0]}>
            <mesh position={[0, -0.135, 0.02]} material={mats.trousers}>
              <capsuleGeometry args={[0.05, 0.2, 6, 10]} />
            </mesh>
            <mesh position={[0, -0.24, 0.06]} material={mats.leather}>
              <boxGeometry args={[0.078, 0.045, 0.15]} />
            </mesh>
          </group>
        </group>

        <group ref={torsoRef} position={[0, DRIVER_PELVIS_Y, DRIVER_PELVIS_Z]}>
          <mesh geometry={geoms.torso} material={mats.shirt} castShadow />
          <mesh position={[0, 0.33, 0.118]} material={mats.shirtDark}>
            <boxGeometry args={[0.03, 0.42, 0.012]} />
          </mesh>
          <mesh position={[0.085, 0.4, 0.112]} material={mats.shirtDark}>
            <boxGeometry args={[0.068, 0.078, 0.012]} />
          </mesh>
          <mesh position={[0.07, 0.45, 0.116]} material={mats.brass}>
            <cylinderGeometry args={[0.004, 0.004, 0.036, 6]} />
          </mesh>
          {[-0.145, 0.145].map((sx, i) => (
            <mesh key={i} position={[sx, 0.53, 0.008]} rotation={[0, 0, i === 0 ? 0.24 : -0.24]} material={mats.shirtDark}>
              <boxGeometry args={[0.074, 0.012, 0.04]} />
            </mesh>
          ))}
          <mesh position={[0, 0.565, 0.005]} rotation={[0.14, 0, 0]} material={mats.shirtDark}>
            <torusGeometry args={[0.08, 0.017, 6, 14]} />
          </mesh>
          <mesh position={[0.19, 0.51, 0.02]} material={mats.shirt}>
            <sphereGeometry args={[0.064, 10, 8]} />
          </mesh>
          <mesh position={[-0.19, 0.51, 0.02]} material={mats.shirt}>
            <sphereGeometry args={[0.064, 10, 8]} />
          </mesh>

          <group ref={headGroupRef} position={[0, 0.57, 0.01]}>
            <mesh position={[0, 0.038, 0]} material={mats.skin}>
              <cylinderGeometry args={[0.052, 0.062, 0.095, 12]} />
            </mesh>
            <mesh geometry={geoms.head} position={[0, 0.058, 0.012]} material={mats.skin} castShadow />
            <mesh geometry={geoms.hairCap} position={[0, 0.056, 0.004]} material={mats.hair} castShadow />
            <mesh position={[0, 0.165, -0.048]} material={mats.hair}>
              <sphereGeometry args={[0.088, 12, 10]} />
            </mesh>
            {[-0.086, 0.086].map((ex, i) => (
              <group key={i}>
                <mesh position={[ex, 0.172, 0.005]} scale={[0.45, 1.0, 0.72]} material={mats.skinShade}>
                  <sphereGeometry args={[0.026, 8, 6]} />
                </mesh>
                <mesh position={[ex * 0.94, 0.165, 0.042]} material={mats.hair}>
                  <boxGeometry args={[0.012, 0.048, 0.024]} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 0.158, 0.114]} rotation={[0.25, 0, 0]} material={mats.skin}>
              <boxGeometry args={[0.022, 0.048, 0.03]} />
            </mesh>
            {[-0.034, 0.034].map((bx, i) => (
              <mesh key={i} position={[bx, 0.194, 0.102]} rotation={[0, 0, i === 0 ? 0.08 : -0.08]} material={mats.hair}>
                <boxGeometry args={[0.032, 0.009, 0.01]} />
              </mesh>
            ))}
            {[-0.032, 0.032].map((ex, i) => (
              <group key={i} position={[ex, 0.178, 0.098]}>
                <mesh material={mats.eyeWhite}>
                  <sphereGeometry args={[0.012, 8, 6]} />
                </mesh>
                <mesh position={[0, 0, 0.0085]} material={mats.iris}>
                  <sphereGeometry args={[0.0068, 8, 6]} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 0.128, 0.104]} material={mats.hair}>
              <boxGeometry args={[0.056, 0.014, 0.018]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Upper arms & elbows (hidden cleanly together with body in Driver FPP) */}
      <group ref={uArmLRef}>
        <mesh position={[0, -0.18, 0]} material={mats.shirt}>
          <cylinderGeometry args={[0.051, 0.058, 0.52, 12]} />
        </mesh>
        <mesh position={[0, 0.24, 0]} material={mats.skin}>
          <cylinderGeometry args={[0.043, 0.049, 0.44, 12]} />
        </mesh>
      </group>
      <mesh ref={elbowLRef} material={mats.skin}>
        <sphereGeometry args={[0.043, 10, 8]} />
      </mesh>
      <group ref={uArmRRef}>
        <mesh position={[0, -0.18, 0]} material={mats.shirt}>
          <cylinderGeometry args={[0.051, 0.058, 0.52, 12]} />
        </mesh>
        <mesh position={[0, 0.24, 0]} material={mats.skin}>
          <cylinderGeometry args={[0.043, 0.049, 0.44, 12]} />
        </mesh>
      </group>
      <mesh ref={elbowRRef} material={mats.skin}>
        <sphereGeometry args={[0.043, 10, 8]} />
      </mesh>

      {/* Exactly TWO smooth sculpted forearms & realistic hands locked to auto2.glb's actual grips! */}
      <group ref={fArmLRef}>
        <mesh geometry={geoms.forearm} material={mats.skin} />
      </group>
      {renderHand(handLRef, false)}

      <group ref={fArmRRef}>
        <mesh geometry={geoms.forearm} material={mats.skin} />
      </group>
      {renderHand(handRRef, true)}
    </group>
  )
}
