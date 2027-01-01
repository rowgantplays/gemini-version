// ─── Per-Vehicle, Per-View Live FPP Camera Adjustment Settings ───
// Saved locally in localStorage; supports separate configurations for Auto 1 ('auto'),
// Auto 2 ('auto2'), and any other vehicle, and separate Driver vs Passenger FPP views.

export type FppVehicleKey = 'auto' | 'auto2' | 'other'
export type FppViewMode = 'driver' | 'passenger'

export interface FppCameraProfile {
  height: number // meters offset (Up / Down)
  forward: number // meters offset (Forward / Backward)
  side: number // meters offset (Left / Right)
  pitchDeg: number // degrees (Up / Down look angle)
  fov: number // degrees (45..95)
  zoom: number // multiplier (0.75..1.50, applied as fov / zoom)
}

export interface FppCameraSettingsMap {
  auto: Record<FppViewMode, FppCameraProfile>
  auto2: Record<FppViewMode, FppCameraProfile>
  other: Record<FppViewMode, FppCameraProfile>
}

export const FPP_CAM_STORAGE_KEY = 'blr-fpp-cam-settings-v1'

export const FPP_SLIDER_LIMITS = {
  height: { min: -0.4, max: 0.4, step: 0.01 },
  forward: { min: -0.5, max: 0.5, step: 0.01 },
  side: { min: -0.35, max: 0.35, step: 0.01 },
  pitchDeg: { min: -25, max: 20, step: 0.5 },
  fov: { min: 45, max: 95, step: 1 },
  zoom: { min: 0.75, max: 1.5, step: 0.02 },
} as const

export const DEFAULT_FPP_CAMERA_SETTINGS: FppCameraSettingsMap = {
  auto: {
    driver: { height: 0, forward: 0, side: 0, pitchDeg: -1, fov: 62, zoom: 1.0 },
    passenger: { height: 0, forward: 0, side: 0, pitchDeg: -2, fov: 62, zoom: 1.0 },
  },
  auto2: {
    driver: { height: 0, forward: 0, side: 0, pitchDeg: -5.5, fov: 72, zoom: 1.0 },
    passenger: { height: 0, forward: 0, side: 0, pitchDeg: -2.0, fov: 70, zoom: 1.0 },
  },
  other: {
    driver: { height: 0, forward: 0, side: 0, pitchDeg: -0.6, fov: 62, zoom: 1.0 },
    passenger: { height: 0, forward: 0, side: 0, pitchDeg: -1.5, fov: 62, zoom: 1.0 },
  },
}

export function getFppVehicleKey(vehicleId: string): FppVehicleKey {
  if (vehicleId === 'auto2') return 'auto2'
  if (vehicleId === 'auto') return 'auto'
  return 'other'
}

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
  return Math.max(min, Math.min(max, v))
}

function sanitizeProfile(raw: Partial<FppCameraProfile> | undefined, def: FppCameraProfile): FppCameraProfile {
  if (!raw) return { ...def }
  return {
    height: clamp(raw.height ?? def.height, FPP_SLIDER_LIMITS.height.min, FPP_SLIDER_LIMITS.height.max, def.height),
    forward: clamp(raw.forward ?? def.forward, FPP_SLIDER_LIMITS.forward.min, FPP_SLIDER_LIMITS.forward.max, def.forward),
    side: clamp(raw.side ?? def.side, FPP_SLIDER_LIMITS.side.min, FPP_SLIDER_LIMITS.side.max, def.side),
    pitchDeg: clamp(raw.pitchDeg ?? def.pitchDeg, FPP_SLIDER_LIMITS.pitchDeg.min, FPP_SLIDER_LIMITS.pitchDeg.max, def.pitchDeg),
    fov: clamp(raw.fov ?? def.fov, FPP_SLIDER_LIMITS.fov.min, FPP_SLIDER_LIMITS.fov.max, def.fov),
    zoom: clamp(raw.zoom ?? def.zoom, FPP_SLIDER_LIMITS.zoom.min, FPP_SLIDER_LIMITS.zoom.max, def.zoom),
  }
}

export function cloneDefaultFppSettings(): FppCameraSettingsMap {
  return {
    auto: {
      driver: { ...DEFAULT_FPP_CAMERA_SETTINGS.auto.driver },
      passenger: { ...DEFAULT_FPP_CAMERA_SETTINGS.auto.passenger },
    },
    auto2: {
      driver: { ...DEFAULT_FPP_CAMERA_SETTINGS.auto2.driver },
      passenger: { ...DEFAULT_FPP_CAMERA_SETTINGS.auto2.passenger },
    },
    other: {
      driver: { ...DEFAULT_FPP_CAMERA_SETTINGS.other.driver },
      passenger: { ...DEFAULT_FPP_CAMERA_SETTINGS.other.passenger },
    },
  }
}

let cachedSettings: FppCameraSettingsMap | null = null
const listeners = new Set<(next: FppCameraSettingsMap) => void>()

export function loadFppCameraSettings(): FppCameraSettingsMap {
  if (cachedSettings) return cachedSettings
  const base = cloneDefaultFppSettings()
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      cachedSettings = base
      return base
    }
    const raw = window.localStorage.getItem(FPP_CAM_STORAGE_KEY)
    if (!raw) {
      cachedSettings = base
      return base
    }
    const parsed = JSON.parse(raw) as Partial<FppCameraSettingsMap>
    cachedSettings = {
      auto: {
        driver: sanitizeProfile(parsed.auto?.driver, base.auto.driver),
        passenger: sanitizeProfile(parsed.auto?.passenger, base.auto.passenger),
      },
      auto2: {
        driver: sanitizeProfile(parsed.auto2?.driver, base.auto2.driver),
        passenger: sanitizeProfile(parsed.auto2?.passenger, base.auto2.passenger),
      },
      other: {
        driver: sanitizeProfile(parsed.other?.driver, base.other.driver),
        passenger: sanitizeProfile(parsed.other?.passenger, base.other.passenger),
      },
    }
    return cachedSettings
  } catch {
    cachedSettings = base
    return base
  }
}

function persistAndNotify(next: FppCameraSettingsMap): void {
  cachedSettings = next
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FPP_CAM_STORAGE_KEY, JSON.stringify(next))
    }
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((cb) => {
    try {
      cb(next)
    } catch {
      // ignore subscriber errors
    }
  })
}

export function getFppCameraProfile(vehicleId: string, viewMode: FppViewMode): FppCameraProfile {
  const key = getFppVehicleKey(vehicleId)
  return loadFppCameraSettings()[key][viewMode]
}

export function updateFppCameraProfile(
  vehicleKey: FppVehicleKey,
  viewMode: FppViewMode,
  patch: Partial<FppCameraProfile>,
): FppCameraSettingsMap {
  const cur = loadFppCameraSettings()
  const def = DEFAULT_FPP_CAMERA_SETTINGS[vehicleKey][viewMode]
  const nextProfile = sanitizeProfile({ ...cur[vehicleKey][viewMode], ...patch }, def)
  const next: FppCameraSettingsMap = {
    ...cur,
    [vehicleKey]: {
      ...cur[vehicleKey],
      [viewMode]: nextProfile,
    },
  }
  persistAndNotify(next)
  return next
}

export function resetFppCameraProfile(vehicleKey: FppVehicleKey, viewMode: FppViewMode): FppCameraSettingsMap {
  const cur = loadFppCameraSettings()
  const next: FppCameraSettingsMap = {
    ...cur,
    [vehicleKey]: {
      ...cur[vehicleKey],
      [viewMode]: { ...DEFAULT_FPP_CAMERA_SETTINGS[vehicleKey][viewMode] },
    },
  }
  persistAndNotify(next)
  return next
}

export function subscribeFppCameraSettings(cb: (next: FppCameraSettingsMap) => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function computeEffectiveFppFov(profile: FppCameraProfile): number {
  const z = Math.max(0.5, profile.zoom || 1)
  return Math.max(32, Math.min(105, profile.fov / z))
}
