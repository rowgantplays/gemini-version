import type { VehicleDef } from './catalog'
import { buildExternalGarageLightLayout } from './src/modules/externalGarageVehicles'

export interface LightMount {
  x: number
  y: number
  z: number
  w: number // lens width along local X
  h: number // lens height along local Y
  d: number // housing depth along local Z (embedded halfway inside body for zero floating!)
  yaw?: number // rotation around local Y to hug curved bumper corners
  pitch?: number // subtle pitch around local X
}

export interface VehicleLightLayout {
  headlights: LightMount[]
  frontIndicators: { left: LightMount; right: LightMount }
  tailBrake: LightMount[] // outer symmetric pair (single center bar on bikes)
  reverseLights: LightMount[] // empty on 2-wheelers (authentic!)
  rearIndicators: { left: LightMount; right: LightMount }
  beamOriginZ: number
  beamSpreadX: number
  beamHeightY: number
}

function mirrorPair(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw = 0,
  pitch = 0,
): { left: LightMount; right: LightMount } {
  // Vehicle faces +Z: +X is LEFT, -X is RIGHT.
  return {
    left: { x: +Math.abs(x), y, z, w, h, d, yaw: +yaw, pitch },
    right: { x: -Math.abs(x), y, z, w, h, d, yaw: -yaw, pitch },
  }
}

/**
 * Exact, symmetric vehicle lighting mount positions measured directly against each
 * scaled GLB body mesh via triangle raycasting (and procedural bike rigs in vehicleModels.ts).
 * Every lens is embedded half its depth inside the fascia so it sits flush with zero floating.
 */
const LIGHT_LAYOUTS: Record<string, VehicleLightLayout> = {
  auto: {
    headlights: [{ x: 0, y: 0.72, z: 0.876, w: 0.145, h: 0.115, d: 0.044 }],
    frontIndicators: mirrorPair(0.34, 0.74, 0.837, 0.072, 0.052, 0.032),
    tailBrake: [
      { x: 0.33, y: 0.38, z: -1.008, w: 0.085, h: 0.062, d: 0.03 },
      { x: -0.33, y: 0.38, z: -1.008, w: 0.085, h: 0.062, d: 0.03 },
    ],
    reverseLights: [
      { x: 0.21, y: 0.38, z: -1.005, w: 0.058, h: 0.044, d: 0.028 },
      { x: -0.21, y: 0.38, z: -1.005, w: 0.058, h: 0.044, d: 0.028 },
    ],
    rearIndicators: mirrorPair(0.42, 0.38, -1.007, 0.062, 0.054, 0.028),
    beamOriginZ: 0.895,
    beamSpreadX: 0.18,
    beamHeightY: 0.72,
  },
  car_hatchback: {
    headlights: [
      { x: 0.39, y: 0.38, z: 1.196, w: 0.165, h: 0.08, d: 0.034 },
      { x: -0.39, y: 0.38, z: 1.196, w: 0.165, h: 0.08, d: 0.034 },
    ],
    frontIndicators: mirrorPair(0.51, 0.38, 1.195, 0.066, 0.062, 0.032),
    tailBrake: [
      { x: 0.39, y: 0.43, z: -1.192, w: 0.155, h: 0.076, d: 0.032, pitch: -0.14 },
      { x: -0.39, y: 0.43, z: -1.192, w: 0.155, h: 0.076, d: 0.032, pitch: -0.14 },
    ],
    reverseLights: [
      { x: 0.27, y: 0.43, z: -1.186, w: 0.066, h: 0.052, d: 0.028, pitch: -0.12 },
      { x: -0.27, y: 0.43, z: -1.186, w: 0.066, h: 0.052, d: 0.028, pitch: -0.12 },
    ],
    rearIndicators: mirrorPair(0.51, 0.43, -1.191, 0.066, 0.066, 0.03, 0, -0.12),
    beamOriginZ: 1.21,
    beamSpreadX: 0.39,
    beamHeightY: 0.38,
  },
  car_taxi: {
    headlights: [
      { x: 0.36, y: 0.35, z: 1.297, w: 0.158, h: 0.082, d: 0.034 },
      { x: -0.36, y: 0.35, z: 1.297, w: 0.158, h: 0.082, d: 0.034 },
    ],
    frontIndicators: mirrorPair(0.47, 0.35, 1.295, 0.062, 0.062, 0.032),
    tailBrake: [
      { x: 0.36, y: 0.38, z: -1.295, w: 0.152, h: 0.076, d: 0.032 },
      { x: -0.36, y: 0.38, z: -1.295, w: 0.152, h: 0.076, d: 0.032 },
    ],
    reverseLights: [
      { x: 0.24, y: 0.38, z: -1.252, w: 0.066, h: 0.054, d: 0.03 },
      { x: -0.24, y: 0.38, z: -1.252, w: 0.066, h: 0.054, d: 0.03 },
    ],
    rearIndicators: mirrorPair(0.47, 0.38, -1.29, 0.062, 0.062, 0.03),
    beamOriginZ: 1.31,
    beamSpreadX: 0.36,
    beamHeightY: 0.35,
  },
  modern: {
    headlights: [
      { x: 0.38, y: 0.32, z: 1.291, w: 0.15, h: 0.066, d: 0.034, yaw: 0.54, pitch: -0.14 },
      { x: -0.38, y: 0.32, z: 1.291, w: 0.15, h: 0.066, d: 0.034, yaw: -0.54, pitch: -0.14 },
    ],
    frontIndicators: mirrorPair(0.47, 0.32, 1.206, 0.058, 0.046, 0.028, 0.92),
    tailBrake: [
      { x: 0.38, y: 0.36, z: -1.306, w: 0.155, h: 0.064, d: 0.03, yaw: -0.49 },
      { x: -0.38, y: 0.36, z: -1.306, w: 0.155, h: 0.064, d: 0.03, yaw: 0.49 },
    ],
    reverseLights: [
      { x: 0.26, y: 0.36, z: -1.347, w: 0.072, h: 0.046, d: 0.028, yaw: -0.22 },
      { x: -0.26, y: 0.36, z: -1.347, w: 0.072, h: 0.046, d: 0.028, yaw: 0.22 },
    ],
    rearIndicators: mirrorPair(0.46, 0.36, -1.245, 0.056, 0.05, 0.028, -0.76),
    beamOriginZ: 1.32,
    beamSpreadX: 0.38,
    beamHeightY: 0.32,
  },
  city: {
    headlights: [
      { x: 0.44, y: 0.4, z: 2.15, w: 0.185, h: 0.092, d: 0.038, yaw: 0.21 },
      { x: -0.44, y: 0.4, z: 2.15, w: 0.185, h: 0.092, d: 0.038, yaw: -0.21 },
    ],
    frontIndicators: mirrorPair(0.56, 0.4, 2.118, 0.082, 0.07, 0.034, 0.32),
    tailBrake: [
      { x: 0.44, y: 0.48, z: -2.195, w: 0.185, h: 0.092, d: 0.034 },
      { x: -0.44, y: 0.48, z: -2.195, w: 0.185, h: 0.092, d: 0.034 },
    ],
    reverseLights: [
      { x: 0.3, y: 0.48, z: -2.195, w: 0.086, h: 0.07, d: 0.032 },
      { x: -0.3, y: 0.48, z: -2.195, w: 0.086, h: 0.07, d: 0.032 },
    ],
    rearIndicators: mirrorPair(0.58, 0.48, -2.196, 0.078, 0.074, 0.032),
    beamOriginZ: 2.17,
    beamSpreadX: 0.44,
    beamHeightY: 0.4,
  },
  sleeper: {
    headlights: [
      { x: 0.39, y: 0.48, z: 2.19, w: 0.175, h: 0.092, d: 0.038, yaw: 0.24 },
      { x: -0.39, y: 0.48, z: 2.19, w: 0.175, h: 0.092, d: 0.038, yaw: -0.24 },
    ],
    frontIndicators: mirrorPair(0.5, 0.48, 2.138, 0.078, 0.068, 0.034, 0.48),
    tailBrake: [
      { x: 0.39, y: 0.52, z: -2.288, w: 0.175, h: 0.092, d: 0.034 },
      { x: -0.39, y: 0.52, z: -2.288, w: 0.175, h: 0.092, d: 0.034 },
    ],
    reverseLights: [
      { x: 0.26, y: 0.52, z: -2.292, w: 0.078, h: 0.066, d: 0.032 },
      { x: -0.26, y: 0.52, z: -2.292, w: 0.078, h: 0.066, d: 0.032 },
    ],
    rearIndicators: mirrorPair(0.51, 0.52, -2.267, 0.074, 0.072, 0.032, -0.34),
    beamOriginZ: 2.21,
    beamSpreadX: 0.39,
    beamHeightY: 0.48,
  },
  motorcycle: {
    headlights: [{ x: 0, y: 0.9, z: 0.65, w: 0.135, h: 0.105, d: 0.04 }],
    frontIndicators: mirrorPair(0.16, 0.9, 0.6, 0.048, 0.032, 0.026),
    tailBrake: [{ x: 0, y: 0.85, z: -0.86, w: 0.115, h: 0.046, d: 0.028 }],
    reverseLights: [],
    rearIndicators: mirrorPair(0.14, 0.84, -0.82, 0.046, 0.03, 0.024),
    beamOriginZ: 0.68,
    beamSpreadX: 0.0,
    beamHeightY: 0.9,
  },
  scooter: {
    headlights: [{ x: 0, y: 1.04, z: 0.52, w: 0.145, h: 0.088, d: 0.038 }],
    frontIndicators: mirrorPair(0.18, 0.8, 0.59, 0.056, 0.032, 0.026),
    tailBrake: [{ x: 0, y: 0.64, z: -0.84, w: 0.14, h: 0.048, d: 0.028 }],
    reverseLights: [],
    rearIndicators: mirrorPair(0.15, 0.64, -0.81, 0.05, 0.032, 0.024),
    beamOriginZ: 0.56,
    beamSpreadX: 0.0,
    beamHeightY: 1.04,
  },
}

const LIGHT_SCALE_FACTORS: Record<string, number> = {
  auto: 2.75 / 2.2,
  car_hatchback: 4.0 / 2.4,
  car_taxi: 4.45 / 2.6,
  modern: 4.7 / 2.75,
  city: 10.2 / 4.4,
  sleeper: 11.2 / 4.6,
  motorcycle: 2.18 / 1.95,
  scooter: 2.02 / 1.72,
}

function scaleMount(m: LightMount, s: number): LightMount {
  return {
    x: m.x * s,
    y: m.y * s,
    z: m.z * s,
    w: m.w * s,
    h: m.h * s,
    d: m.d * s,
    yaw: m.yaw,
    pitch: m.pitch,
  }
}

export function getVehicleLightLayout(def: VehicleDef): VehicleLightLayout {
  if (def.extGlbUrl) return buildExternalGarageLightLayout(def)
  const key = def.customKey ?? def.glbKey ?? 'auto'
  const base = LIGHT_LAYOUTS[key] ?? LIGHT_LAYOUTS.auto
  const s = LIGHT_SCALE_FACTORS[key] ?? 1
  if (s === 1) return base
  return {
    headlights: base.headlights.map((m) => scaleMount(m, s)),
    frontIndicators: {
      left: scaleMount(base.frontIndicators.left, s),
      right: scaleMount(base.frontIndicators.right, s),
    },
    tailBrake: base.tailBrake.map((m) => scaleMount(m, s)),
    reverseLights: base.reverseLights.map((m) => scaleMount(m, s)),
    rearIndicators: {
      left: scaleMount(base.rearIndicators.left, s),
      right: scaleMount(base.rearIndicators.right, s),
    },
    beamOriginZ: base.beamOriginZ * s,
    beamSpreadX: base.beamSpreadX * s,
    beamHeightY: base.beamHeightY * s,
  }
}

let _beamTex: import('three').CanvasTexture | null = null
/** Soft tapered forward-pointing headlight beam texture (zero hard rectangle edges). */
export function getHeadlightBeamTexture(
  CanvasTextureCtor: typeof import('three').CanvasTexture,
  srgb: typeof import('three').SRGBColorSpace,
): import('three').CanvasTexture {
  if (_beamTex) return _beamTex
  const w = 128
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  // With planeGeometry rotated [-PI/2, 0, 0], canvas top (y=0, UV v=1) sits at -Z (headlamp bumper)
  // and canvas bottom (y=h, UV v=0) stretches forward to +Z (down the road).
  const vGrad = ctx.createLinearGradient(0, 0, 0, h)
  vGrad.addColorStop(0.0, 'rgba(255, 245, 200, 0.85)')
  vGrad.addColorStop(0.18, 'rgba(255, 240, 185, 0.55)')
  vGrad.addColorStop(0.55, 'rgba(255, 232, 168, 0.22)')
  vGrad.addColorStop(1.0, 'rgba(255, 224, 150, 0.0)')

  // Draw tapered cone silhouette flaring forward from bumper (y=0) toward road ahead (y=h)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(w * 0.36, 0)
  ctx.lineTo(w * 0.64, 0)
  ctx.lineTo(w * 0.98, h)
  ctx.lineTo(w * 0.02, h)
  ctx.closePath()
  ctx.clip()
  ctx.fillStyle = vGrad
  ctx.fillRect(0, 0, w, h)

  // Soft lateral Gaussian-like falloff across cone width
  ctx.globalCompositeOperation = 'destination-in'
  const hGrad = ctx.createLinearGradient(0, 0, w, 0)
  hGrad.addColorStop(0.0, 'rgba(255,255,255,0)')
  hGrad.addColorStop(0.24, 'rgba(255,255,255,0.85)')
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)')
  hGrad.addColorStop(0.76, 'rgba(255,255,255,0.85)')
  hGrad.addColorStop(1.0, 'rgba(255,255,255,0)')
  ctx.fillStyle = hGrad
  ctx.fillRect(0, 0, w, h)
  ctx.restore()

  const tex = new CanvasTextureCtor(canvas)
  tex.colorSpace = srgb
  tex.needsUpdate = true
  _beamTex = tex
  return tex
}
