export type PresetName = 'Low' | 'Medium' | 'High' | 'Ultra'
export type TrafficDensityPreset = 'Very Low' | 'Low' | 'Medium' | 'High'
export type TextureQuality = 'Low' | 'Medium' | 'High'
export type ReflectionQuality = 'Off' | 'Low' | 'Medium' | 'High'
export type LightingQuality = 'Basic' | 'Standard' | 'Enhanced'
export type FpsTarget = 30 | 60 | 120

export const TRAFFIC_DENSITY_PRESETS: readonly TrafficDensityPreset[] = ['Very Low', 'Low', 'Medium', 'High']
export const TRAFFIC_DENSITY_COUNTS: Record<TrafficDensityPreset, number> = {
  'Very Low': 8,
  Low: 12,
  Medium: 15,
  High: 25,
}

export function getTrafficDensityPreset(count: number): TrafficDensityPreset {
  if (count <= 8) return 'Very Low'
  if (count <= 12) return 'Low'
  if (count <= 18) return 'Medium'
  return 'High'
}

export interface GraphicsSettings {
  preset: PresetName | 'Custom'
  textureQuality: TextureQuality
  shadowResolution: 0 | 512 | 1024 | 2048
  shadowDistance: 45 | 85 | 130 | 185
  antialias: boolean
  reflectionQuality: ReflectionQuality
  viewDistance: 320 | 650 | 1200 | 2400
  vegetationDensity: number // 0.35 .. 1.0
  trafficDensity: number // 0 .. 25 (Very Low=8, Low=12, Medium=15, High=25)
  pedestrianDensity: number // 0 .. 32
  ambientOcclusion: boolean
  lightingQuality: LightingQuality
  renderScale: 0.65 | 0.8 | 1.0 | 1.25 | 1.5
  fpsTarget: FpsTarget
  autoQuality: boolean
  showPerfOverlay: boolean
  physicsQuality: PresetName
  cameraSensitivity: number // 0.4 .. 2.0
  cameraShake: number // 0 .. 1.0
  collisionRealism: 'Arcade' | 'Standard' | 'Realistic'
  accidentDamage: number // 0 .. 1.5
  debugCollisions: boolean
  trafficPerfMigratedV1?: boolean
}

export const PRESET_NAMES: readonly PresetName[] = ['Low', 'Medium', 'High', 'Ultra']

export const GRAPHICS_PRESETS: Record<PresetName, GraphicsSettings> = {
  Low: {
    preset: 'Low',
    textureQuality: 'Low',
    shadowResolution: 0,
    shadowDistance: 45,
    antialias: false,
    reflectionQuality: 'Off',
    viewDistance: 320,
    vegetationDensity: 0.4,
    trafficDensity: 8,
    pedestrianDensity: 12,
    ambientOcclusion: false,
    lightingQuality: 'Basic',
    renderScale: 0.65,
    fpsTarget: 30,
    autoQuality: true,
    showPerfOverlay: true,
    physicsQuality: 'Low',
    cameraSensitivity: 1.0,
    cameraShake: 0.2,
    collisionRealism: 'Standard',
    accidentDamage: 1.0,
    debugCollisions: false,
    trafficPerfMigratedV1: true,
  },
  Medium: {
    preset: 'Medium',
    textureQuality: 'Medium',
    shadowResolution: 512,
    shadowDistance: 85,
    antialias: false,
    reflectionQuality: 'Low',
    viewDistance: 650,
    vegetationDensity: 0.65,
    trafficDensity: 8,
    pedestrianDensity: 16,
    ambientOcclusion: true,
    lightingQuality: 'Standard',
    renderScale: 0.8,
    fpsTarget: 60,
    autoQuality: true,
    showPerfOverlay: true,
    physicsQuality: 'Medium',
    cameraSensitivity: 1.0,
    cameraShake: 0.25,
    collisionRealism: 'Standard',
    accidentDamage: 1.0,
    debugCollisions: false,
    trafficPerfMigratedV1: true,
  },
  High: {
    preset: 'High',
    textureQuality: 'High',
    shadowResolution: 1024,
    shadowDistance: 130,
    antialias: true,
    reflectionQuality: 'Medium',
    viewDistance: 1200,
    vegetationDensity: 0.85,
    trafficDensity: 8,
    pedestrianDensity: 20,
    ambientOcclusion: true,
    lightingQuality: 'Enhanced',
    renderScale: 1.0,
    fpsTarget: 60,
    autoQuality: true,
    showPerfOverlay: true,
    physicsQuality: 'High',
    cameraSensitivity: 1.0,
    cameraShake: 0.25,
    collisionRealism: 'Realistic',
    accidentDamage: 1.0,
    debugCollisions: false,
    trafficPerfMigratedV1: true,
  },
  Ultra: {
    preset: 'Ultra',
    textureQuality: 'High',
    shadowResolution: 2048,
    shadowDistance: 185,
    antialias: true,
    reflectionQuality: 'High',
    viewDistance: 2400,
    vegetationDensity: 1.0,
    trafficDensity: 15,
    pedestrianDensity: 24,
    ambientOcclusion: true,
    lightingQuality: 'Enhanced',
    renderScale: 1.25,
    fpsTarget: 60,
    autoQuality: false,
    showPerfOverlay: true,
    physicsQuality: 'Ultra',
    cameraSensitivity: 1.0,
    cameraShake: 0.28,
    collisionRealism: 'Realistic',
    accidentDamage: 1.0,
    debugCollisions: false,
    trafficPerfMigratedV1: true,
  },
}

let _cachedGpuName: string | null = null

/** Probe actual GPU renderer string cleanly and release probe context immediately. */
export function detectGpuInfo(): { name: string; recommended: PresetName; isSoftware: boolean } {
  if (typeof document === 'undefined') {
    return { name: 'Standard GPU', recommended: 'Medium', isSoftware: false }
  }
  let name = _cachedGpuName
  if (!name) {
    try {
      const c = document.createElement('canvas')
      const gl = c.getContext('webgl2') || c.getContext('webgl')
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
        name = String(raw || 'WebGL GPU')
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      } else {
        name = 'No WebGL'
      }
    } catch {
      name = 'WebGL GPU'
    }
    _cachedGpuName = name
  }

  const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(name)
  const isFlagshipMobile = /Adreno.*(730|740|750|830|8)|Apple.*(A17|A18|M1|M2|M3|M4)|Immortalis/i.test(name)
  const isMidMobile = /Adreno.*(6[4-9]|7[0-2])|Mali-G(7|6|5)/i.test(name)
  const isLowDesktop = /Intel.*(HD|UHD|Iris|Xe)/i.test(name)
  const isDedicated = /NVIDIA|RTX|GTX|Radeon RX|GeForce/i.test(name)

  let recommended: PresetName = 'Medium'
  if (isSoftware) recommended = 'Low'
  else if (isDedicated || isFlagshipMobile) recommended = 'Ultra'
  else if (isMidMobile) recommended = 'High'
  else if (isLowDesktop) recommended = 'Low'

  return { name, recommended, isSoftware }
}

export function getAnisotropyValue(q: TextureQuality, maxCap = 8): number {
  if (q === 'Low') return 1
  if (q === 'Medium') return Math.min(4, maxCap)
  return Math.min(16, maxCap)
}

export function getLodDistance(settings: GraphicsSettings): number {
  if (settings.viewDistance <= 320) return 58
  if (settings.viewDistance <= 650) return 86
  if (settings.viewDistance <= 1200) return 118
  return 165
}

export function applyPresetKeepPerf(preset: PresetName, current: GraphicsSettings): GraphicsSettings {
  return {
    ...GRAPHICS_PRESETS[preset],
    showPerfOverlay: current.showPerfOverlay,
    cameraSensitivity: current.cameraSensitivity,
    cameraShake: current.cameraShake,
    collisionRealism: current.collisionRealism,
    accidentDamage: current.accidentDamage,
    debugCollisions: current.debugCollisions,
  }
}

export function loadSavedGraphics(): GraphicsSettings {
  try {
    const raw = JSON.parse(localStorage.getItem('blr-gfx-v2') ?? 'null') as Partial<GraphicsSettings> | null
    if (raw && typeof raw === 'object') {
      const base = raw.preset && raw.preset !== 'Custom' && GRAPHICS_PRESETS[raw.preset]
        ? GRAPHICS_PRESETS[raw.preset]
        : GRAPHICS_PRESETS[detectGpuInfo().recommended]
      const merged: GraphicsSettings = { ...base, ...raw }
      // One-time safe migration: lower old unthrottled 28-60 vehicle defaults to smooth 8 without resetting other settings
      if (!merged.trafficPerfMigratedV1) {
        merged.trafficDensity = 8
        merged.pedestrianDensity = Math.min(20, merged.pedestrianDensity || 16)
        merged.showPerfOverlay = true
        merged.trafficPerfMigratedV1 = true
        saveGraphics(merged)
      }
      return merged
    }
  } catch {
    /* ignore */
  }
  return { ...GRAPHICS_PRESETS[detectGpuInfo().recommended] }
}

export function saveGraphics(settings: GraphicsSettings): void {
  try {
    localStorage.setItem('blr-gfx-v2', JSON.stringify(settings))
  } catch {
    /* ignore */
  }
}
