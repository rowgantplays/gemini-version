// ─── External GLB Vehicle Model Configuration & Offline Storage ───
// Pure TypeScript (no React or Vite asset imports) so it is unit-testable in Node/TSX.
// Stores per-vehicle GLB assignments & alignment/seating/camera overrides in localStorage,
// and stores imported binary .glb files offline in IndexedDB (desktop + Android WebView).

import type { VehicleCategory, VehicleDef } from '../../catalog'

export const EXTERNAL_GLB_CONFIG_KEY = 'blr-external-glb-config-v1'
export const EXTERNAL_GLB_IDB_NAME = 'blr-external-glb-blobs-v1'
export const EXTERNAL_GLB_IDB_STORE = 'glb_models'
export const MAX_RECOMMENDED_GLB_BYTES = 25 * 1024 * 1024 // 25 MB mobile advisory threshold

export interface SeatAnchorOverride {
  x: number
  y: number
  z: number
  scale: number
}

export interface CameraRigOverride {
  tppBack: number
  tppHigh: number
  fppHeight: number
  fppOffsetZ: number
}

export interface ExternalVehicleModelConfig {
  vehicleId: string
  enabled: boolean
  label: string
  sourceKind: 'idb' | 'url'
  sourceRef: string // IndexedDB blob key OR URL path like '/models/swift_dzire.glb'
  fileName?: string
  fileSizeBytes?: number
  targetLengthM: number
  scaleMultiplier: number
  yawOffsetDeg: number
  offsetX: number
  offsetY: number
  offsetZ: number
  hideBuiltInLights: boolean
  autoAligned?: boolean
  detectedYawDeg?: number
  driverSeatOverride?: SeatAnchorOverride
  passengerSeatOverride?: SeatAnchorOverride
  cameraOverride?: CameraRigOverride
  updatedAt: number
}

export interface ExternalVehicleModelRegistry {
  version: 1
  configs: Record<string, ExternalVehicleModelConfig>
}

export type VehicleFitArchetype =
  | 'hatchback'
  | 'taxi'
  | 'sedan'
  | 'scooter'
  | 'motorcycle'
  | 'auto'
  | 'citybus'
  | 'truck'

export interface VehicleFitProfile {
  archetype: VehicleFitArchetype
  label: string
  targetLengthM: number
  maxWidthM: number
  maxHeightM: number
  wheelGroundSnap: boolean
  defaultCamera: CameraRigOverride
  driverSeatRatio: { xRatio: number; yRatio: number; zRatio: number; scale: number }
  passengerSeatRatio: { xRatio: number; yRatio: number; zRatio: number; scale: number }
}

/**
 * Separate fitting profiles per vehicle category so cars, taxis, scooters,
 * motorcycles, 3-wheel autos, city buses, and trucks are NEVER fitted with one
 * universal scale or seat layout.
 */
export const VEHICLE_FIT_PROFILES: Record<VehicleFitArchetype, VehicleFitProfile> = {
  hatchback: {
    archetype: 'hatchback',
    label: 'Compact Hatchback / Car',
    targetLengthM: 4.0,
    maxWidthM: 2.15,
    maxHeightM: 1.85,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 9.5, tppHigh: 4.2, fppHeight: 1.38, fppOffsetZ: 0.52 },
    driverSeatRatio: { xRatio: 0.22, yRatio: 0.34, zRatio: 0.04, scale: 0.9 },
    passengerSeatRatio: { xRatio: -0.22, yRatio: 0.34, zRatio: -0.18, scale: 0.9 },
  },
  taxi: {
    archetype: 'taxi',
    label: 'Swift Dzire Taxi / Sedan',
    targetLengthM: 4.45,
    maxWidthM: 2.12,
    maxHeightM: 1.82,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 10.2, tppHigh: 4.4, fppHeight: 1.42, fppOffsetZ: 0.58 },
    driverSeatRatio: { xRatio: 0.22, yRatio: 0.34, zRatio: 0.05, scale: 0.9 },
    passengerSeatRatio: { xRatio: -0.22, yRatio: 0.34, zRatio: -0.18, scale: 0.9 },
  },
  sedan: {
    archetype: 'sedan',
    label: 'Executive Sedan / SUV',
    targetLengthM: 4.7,
    maxWidthM: 2.2,
    maxHeightM: 2.02,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 10.6, tppHigh: 4.4, fppHeight: 1.24, fppOffsetZ: 0.62 },
    driverSeatRatio: { xRatio: 0.22, yRatio: 0.34, zRatio: 0.05, scale: 0.9 },
    passengerSeatRatio: { xRatio: -0.22, yRatio: 0.34, zRatio: -0.18, scale: 0.9 },
  },
  scooter: {
    archetype: 'scooter',
    label: 'Honda Activa Scooter',
    targetLengthM: 2.02,
    maxWidthM: 0.96,
    maxHeightM: 1.38,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 6.0, tppHigh: 2.9, fppHeight: 1.52, fppOffsetZ: 0.44 },
    driverSeatRatio: { xRatio: 0.0, yRatio: 0.56, zRatio: -0.02, scale: 0.88 },
    passengerSeatRatio: { xRatio: 0.0, yRatio: 0.58, zRatio: -0.26, scale: 0.88 },
  },
  motorcycle: {
    archetype: 'motorcycle',
    label: 'Motorcycle / Bike',
    targetLengthM: 2.18,
    maxWidthM: 1.0,
    maxHeightM: 1.45,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 6.2, tppHigh: 2.9, fppHeight: 1.5, fppOffsetZ: 0.46 },
    driverSeatRatio: { xRatio: 0.0, yRatio: 0.58, zRatio: -0.02, scale: 0.88 },
    passengerSeatRatio: { xRatio: 0.0, yRatio: 0.62, zRatio: -0.28, scale: 0.88 },
  },
  auto: {
    archetype: 'auto',
    label: 'Indian Auto-Rickshaw (3-Wheeler)',
    targetLengthM: 2.75,
    maxWidthM: 1.55,
    maxHeightM: 2.05,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 7.4, tppHigh: 3.7, fppHeight: 1.62, fppOffsetZ: 0.56 },
    driverSeatRatio: { xRatio: 0.0, yRatio: 0.34, zRatio: 0.14, scale: 0.88 },
    passengerSeatRatio: { xRatio: 0.0, yRatio: 0.34, zRatio: -0.24, scale: 0.88 },
  },
  citybus: {
    archetype: 'citybus',
    label: 'City Bus / BMTC',
    targetLengthM: 10.2,
    maxWidthM: 2.95,
    maxHeightM: 3.65,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 18.5, tppHigh: 7.4, fppHeight: 2.48, fppOffsetZ: 3.85 },
    driverSeatRatio: { xRatio: 0.28, yRatio: 0.36, zRatio: 0.4, scale: 0.92 },
    passengerSeatRatio: { xRatio: -0.25, yRatio: 0.34, zRatio: 0.12, scale: 0.9 },
  },
  truck: {
    archetype: 'truck',
    label: 'Coach / Truck',
    targetLengthM: 11.2,
    maxWidthM: 3.05,
    maxHeightM: 3.95,
    wheelGroundSnap: true,
    defaultCamera: { tppBack: 20.5, tppHigh: 8.2, fppHeight: 2.72, fppOffsetZ: 4.25 },
    driverSeatRatio: { xRatio: 0.28, yRatio: 0.36, zRatio: 0.38, scale: 0.92 },
    passengerSeatRatio: { xRatio: -0.26, yRatio: 0.36, zRatio: 0.32, scale: 0.9 },
  },
}

export function getVehicleFitProfile(
  vehicleId: string,
  category?: VehicleCategory,
  customKey?: string,
): VehicleFitProfile {
  const id = (vehicleId || '').toLowerCase()
  const ck = (customKey || '').toLowerCase()
  if (id === 'auto' || category === 'auto' || id.includes('rick')) return VEHICLE_FIT_PROFILES.auto
  if (id === 'scooter' || ck === 'scooter' || id.includes('activa')) return VEHICLE_FIT_PROFILES.scooter
  if (id === 'motorcycle' || id.includes('bike') || category === 'bike') return VEHICLE_FIT_PROFILES.motorcycle
  if (id === 'taxi' || id.includes('dzire') || id.includes('cab')) return VEHICLE_FIT_PROFILES.taxi
  if (id === 'hatchback' || id.includes('hatch') || id.includes('mini')) return VEHICLE_FIT_PROFILES.hatchback
  if (id === 'modern' || id.includes('prime') || id.includes('suv') || id.includes('sedan')) return VEHICLE_FIT_PROFILES.sedan
  if (id === 'citybus' || id.includes('bmtc')) return VEHICLE_FIT_PROFILES.citybus
  if (id === 'sleeper' || id.includes('truck') || id.includes('lorry') || id.includes('coach')) return VEHICLE_FIT_PROFILES.truck
  if (category === 'bus') return VEHICLE_FIT_PROFILES.citybus
  return VEHICLE_FIT_PROFILES.hatchback
}

export interface RecommendedGlbSlotPreset {
  vehicleId: string
  suggestedModelName: string
  categoryLabel: string
  defaultUrlPath: string
  defaultLengthM: number
  defaultCamera: CameraRigOverride
  notes: string
}

/**
 * Recommended external GLB presets mapped onto the existing Rapid Taxi Simulator fleet.
 * Additional vehicles can be added here without rewriting Drive or physics code.
 */
export const RECOMMENDED_GLB_SLOTS: RecommendedGlbSlotPreset[] = [
  {
    vehicleId: 'auto',
    suggestedModelName: 'Namma Auto (Official GLB)',
    categoryLabel: 'Auto-Rickshaw',
    defaultUrlPath: '/models/auto.glb',
    defaultLengthM: 2.75,
    defaultCamera: { tppBack: 7.4, tppHigh: 3.7, fppHeight: 1.62, fppOffsetZ: 0.56 },
    notes: 'Permanent built-in 3-wheeler GLB with independent spinning tyres & front steering.',
  },
  {
    vehicleId: 'auto2',
    suggestedModelName: 'AUTO 2 (Official GLB)',
    categoryLabel: 'Auto-Rickshaw',
    defaultUrlPath: '/models/auto2.glb',
    defaultLengthM: 2.75,
    defaultCamera: { tppBack: 7.4, tppHigh: 3.9, fppHeight: 1.62, fppOffsetZ: -0.02 },
    notes: 'Second built-in 3-wheeler GLB with transparent glass windshield, original paint & independent wheels.',
  },
  {
    vehicleId: 'scooter',
    suggestedModelName: 'City Scooter (Official GLB)',
    categoryLabel: 'Scooter',
    defaultUrlPath: '/models/scooter.glb',
    defaultLengthM: 2.02,
    defaultCamera: { tppBack: 6.0, tppHigh: 2.9, fppHeight: 1.52, fppOffsetZ: 0.44 },
    notes: 'Permanent built-in scooter GLB with independent front/rear spinning tyres & steering.',
  },
  {
    vehicleId: 'modern',
    suggestedModelName: 'Executive Prime (Official GLB)',
    categoryLabel: 'Car / Prime',
    defaultUrlPath: '/models/taxi.glb',
    defaultLengthM: 4.45,
    defaultCamera: { tppBack: 10.2, tppHigh: 4.4, fppHeight: 1.38, fppOffsetZ: 0.6 },
    notes: 'Permanent built-in Executive Prime GLB with 4 independent spinning tyres & front steering.',
  },
  {
    vehicleId: 'taxi',
    suggestedModelName: 'Classic City Cab',
    categoryLabel: 'Car / Taxi',
    defaultUrlPath: '/models/taxi.glb',
    defaultLengthM: 4.45,
    defaultCamera: { tppBack: 10.2, tppHigh: 4.4, fppHeight: 1.42, fppOffsetZ: 0.58 },
    notes: 'Optional sedan taxi visual replacement.',
  },
  {
    vehicleId: 'motorcycle',
    suggestedModelName: 'Commuter / Sports Bike',
    categoryLabel: 'Bike',
    defaultUrlPath: '/models/indian_bike.glb',
    defaultLengthM: 2.18,
    defaultCamera: { tppBack: 6.2, tppHigh: 2.9, fppHeight: 1.5, fppOffsetZ: 0.46 },
    notes: 'Single rider + pillion passenger behind rider.',
  },
  {
    vehicleId: 'citybus',
    suggestedModelName: 'BMTC City Bus',
    categoryLabel: 'City Bus',
    defaultUrlPath: '/models/city_bus.glb',
    defaultLengthM: 10.2,
    defaultCamera: { tppBack: 18.5, tppHigh: 7.4, fppHeight: 2.48, fppOffsetZ: 3.85 },
    notes: 'Wide-angle bus camera & elevated driver cab seat.',
  },
  {
    vehicleId: 'sleeper',
    suggestedModelName: 'Highway Coach / Truck',
    categoryLabel: 'Coach / Heavy',
    defaultUrlPath: '/models/highway_coach.glb',
    defaultLengthM: 11.2,
    defaultCamera: { tppBack: 20.5, tppHigh: 8.2, fppHeight: 2.72, fppOffsetZ: 4.25 },
    notes: 'Suitable for long coaches, sleeper buses, or heavy truck visuals.',
  },
  {
    vehicleId: 'hatchback',
    suggestedModelName: 'Compact City Hatchback',
    categoryLabel: 'Car / Mini',
    defaultUrlPath: '/models/city_hatchback.glb',
    defaultLengthM: 4.0,
    defaultCamera: { tppBack: 9.5, tppHigh: 4.2, fppHeight: 1.38, fppOffsetZ: 0.52 },
    notes: 'Compact hatchback cab visual replacement.',
  },
]

/**
 * Permanent built-in default GLB vehicle assignments bundled inside public/models/.
 * Every player automatically receives these three official models with zero uploads
 * or external URLs required:
 *   - auto.glb    -> NAMMA AUTO      (id: 'auto')
 *   - scooter.glb -> CITY SCOOTER    (id: 'scooter')
 *   - taxi.glb    -> EXECUTIVE PRIME (id: 'modern')
 */
export const BUILT_IN_DEFAULT_GLB_CONFIGS: Record<string, ExternalVehicleModelConfig> = {
  auto: {
    vehicleId: 'auto',
    enabled: true,
    label: 'Namma Auto (Official GLB)',
    sourceKind: 'url',
    sourceRef: '/models/auto.glb',
    fileName: 'auto.glb',
    targetLengthM: 2.75,
    scaleMultiplier: 1.0,
    yawOffsetDeg: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    hideBuiltInLights: true,
    autoAligned: true,
    detectedYawDeg: 0,
    updatedAt: 0,
  },
  auto2: {
    vehicleId: 'auto2',
    enabled: true,
    label: 'AUTO 2 (Official GLB)',
    sourceKind: 'url',
    sourceRef: '/models/auto2.glb',
    fileName: 'auto2.glb',
    targetLengthM: 2.75,
    scaleMultiplier: 1.0,
    yawOffsetDeg: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    hideBuiltInLights: true,
    autoAligned: true,
    detectedYawDeg: 0,
    cameraOverride: { tppBack: 7.4, tppHigh: 3.9, fppHeight: 1.62, fppOffsetZ: -0.02 },
    updatedAt: 0,
  },
  scooter: {
    vehicleId: 'scooter',
    enabled: true,
    label: 'City Scooter (Official GLB)',
    sourceKind: 'url',
    sourceRef: '/models/scooter.glb',
    fileName: 'scooter.glb',
    targetLengthM: 2.02,
    scaleMultiplier: 1.0,
    yawOffsetDeg: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    hideBuiltInLights: true,
    autoAligned: true,
    detectedYawDeg: 0,
    updatedAt: 0,
  },
  modern: {
    vehicleId: 'modern',
    enabled: true,
    label: 'Executive Prime (Official GLB)',
    sourceKind: 'url',
    sourceRef: '/models/taxi.glb',
    fileName: 'taxi.glb',
    targetLengthM: 4.45,
    scaleMultiplier: 1.0,
    yawOffsetDeg: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    hideBuiltInLights: true,
    autoAligned: true,
    detectedYawDeg: 0,
    updatedAt: 0,
  },
}

export function getRecommendedSlotPreset(vehicleId: string): RecommendedGlbSlotPreset | undefined {
  return RECOMMENDED_GLB_SLOTS.find((p) => p.vehicleId === vehicleId)
}

/** Category-based default camera presets (car, scooter, bike, auto, bus). */
export function getCategoryDefaultCamera(category: VehicleCategory, isScooter = false): CameraRigOverride {
  if (category === 'bus') return { tppBack: 18.5, tppHigh: 7.4, fppHeight: 2.48, fppOffsetZ: 3.85 }
  if (category === 'auto') return { tppBack: 7.4, tppHigh: 3.7, fppHeight: 1.62, fppOffsetZ: 0.56 }
  if (category === 'bike') {
    return isScooter
      ? { tppBack: 6.0, tppHigh: 2.9, fppHeight: 1.52, fppOffsetZ: 0.44 }
      : { tppBack: 6.2, tppHigh: 2.9, fppHeight: 1.5, fppOffsetZ: 0.46 }
  }
  return { tppBack: 10.0, tppHigh: 4.3, fppHeight: 1.4, fppOffsetZ: 0.56 }
}

/** Resolve active camera rig for a vehicle, honoring optional external GLB camera override. */
export function resolveVehicleCameraRig(
  def: VehicleDef,
  modelConfig?: ExternalVehicleModelConfig | null,
): CameraRigOverride {
  if (modelConfig?.enabled && modelConfig.cameraOverride) {
    const c = modelConfig.cameraOverride
    return {
      tppBack: Number.isFinite(c.tppBack) ? Math.max(3, Math.min(35, c.tppBack)) : def.tppBack,
      tppHigh: Number.isFinite(c.tppHigh) ? Math.max(1.2, Math.min(18, c.tppHigh)) : def.tppHigh,
      fppHeight: Number.isFinite(c.fppHeight) ? Math.max(0.8, Math.min(4.5, c.fppHeight)) : def.fppHeight,
      fppOffsetZ: Number.isFinite(c.fppOffsetZ) ? Math.max(-2, Math.min(6, c.fppOffsetZ)) : def.fppOffsetZ,
    }
  }
  return {
    tppBack: def.tppBack,
    tppHigh: def.tppHigh,
    fppHeight: def.fppHeight,
    fppOffsetZ: def.fppOffsetZ,
  }
}

/** Creates a safe default external model configuration for any VehicleDef. */
export function createDefaultExternalConfig(
  def: VehicleDef,
  sourceKind: 'idb' | 'url',
  sourceRef: string,
  extra?: Partial<ExternalVehicleModelConfig>,
): ExternalVehicleModelConfig {
  const preset = getRecommendedSlotPreset(def.id)
  return {
    vehicleId: def.id,
    enabled: true,
    label: extra?.label ?? preset?.suggestedModelName ?? def.name,
    sourceKind,
    sourceRef,
    fileName: extra?.fileName,
    fileSizeBytes: extra?.fileSizeBytes,
    targetLengthM: extra?.targetLengthM ?? preset?.defaultLengthM ?? def.length,
    scaleMultiplier: extra?.scaleMultiplier ?? 1.0,
    yawOffsetDeg: extra?.yawOffsetDeg ?? 0,
    offsetX: extra?.offsetX ?? 0,
    offsetY: extra?.offsetY ?? 0,
    offsetZ: extra?.offsetZ ?? 0,
    hideBuiltInLights: extra?.hideBuiltInLights ?? false,
    autoAligned: extra?.autoAligned,
    detectedYawDeg: extra?.detectedYawDeg,
    driverSeatOverride: extra?.driverSeatOverride,
    passengerSeatOverride: extra?.passengerSeatOverride,
    cameraOverride: extra?.cameraOverride,
    updatedAt: Date.now(),
  }
}

/** Validate binary GLB header (glTF v2 magic = 0x46546C67 'glTF'). */
export function validateGlbBuffer(buffer: ArrayBuffer): { ok: boolean; error?: string; version?: number; byteLength: number } {
  if (!buffer || buffer.byteLength < 12) {
    return { ok: false, error: 'File is too small to be a valid GLB model.', byteLength: buffer?.byteLength ?? 0 }
  }
  const view = new DataView(buffer)
  const magic = view.getUint32(0, true)
  const version = view.getUint32(4, true)
  const declaredLen = view.getUint32(8, true)
  if (magic !== 0x46546c67) {
    return {
      ok: false,
      error: 'Invalid file format — please select a binary .glb (glTF 2.0) model.',
      byteLength: buffer.byteLength,
    }
  }
  if (version !== 2) {
    return {
      ok: false,
      error: `Unsupported GLB version ${version}. Expected glTF 2.0 binary.`,
      byteLength: buffer.byteLength,
    }
  }
  if (declaredLen > buffer.byteLength + 16) {
    return {
      ok: false,
      error: 'GLB file appears truncated or corrupted.',
      byteLength: buffer.byteLength,
    }
  }
  return { ok: true, version, byteLength: buffer.byteLength }
}

/** Validate and normalize a user-entered external URL or /models/... path. */
export function validateModelUrl(raw: string): { ok: boolean; url: string; error?: string } {
  const url = raw.trim()
  if (!url) return { ok: false, url: '', error: 'Please enter a .glb path or URL.' }
  if (/^javascript:/i.test(url)) return { ok: false, url: '', error: 'Unsupported URL scheme.' }
  if (!(url.startsWith('/') || url.startsWith('./') || /^https?:\/\//i.test(url) || url.startsWith('blob:'))) {
    return { ok: false, url: '', error: 'Use a relative path (e.g. /models/taxi.glb) or http(s):// URL.' }
  }
  return { ok: true, url }
}

// ─── Reactive LocalStorage Registry ───

const _listeners = new Set<() => void>()

function emitChange(): void {
  for (const cb of _listeners) {
    try {
      cb()
    } catch {
      // Ignore individual listener errors so registry stays consistent
    }
  }
}

export function subscribeExternalModelConfigs(cb: () => void): () => void {
  _listeners.add(cb)
  return () => {
    _listeners.delete(cb)
  }
}

export function loadExternalModelRegistry(): ExternalVehicleModelRegistry {
  const merged: Record<string, ExternalVehicleModelConfig> = {}
  // Always seed permanent built-in defaults for Namma Auto, City Scooter & Executive Prime
  for (const [k, v] of Object.entries(BUILT_IN_DEFAULT_GLB_CONFIGS)) {
    merged[k] = { ...v }
  }
  try {
    if (typeof localStorage === 'undefined') return { version: 1, configs: merged }
    const raw = localStorage.getItem(EXTERNAL_GLB_CONFIG_KEY)
    if (!raw) return { version: 1, configs: merged }
    const parsed = JSON.parse(raw) as Partial<ExternalVehicleModelRegistry>
    if (!parsed || typeof parsed.configs !== 'object' || !parsed.configs) {
      return { version: 1, configs: merged }
    }
    for (const [id, cfg] of Object.entries(parsed.configs)) {
      if (!cfg) continue
      // Keep official default URLs if a stale legacy config points nowhere or to missing pre-bundle paths
      if (BUILT_IN_DEFAULT_GLB_CONFIGS[id] && cfg.sourceKind === 'url') {
        const ref = String(cfg.sourceRef || '')
        if (
          ref.includes('swift_dzire') ||
          ref.includes('honda_activa') ||
          ref.includes('indian_auto_rickshaw') ||
          ref.includes('executive_sedan')
        ) {
          continue
        }
      }
      merged[id] = cfg
    }
    return { version: 1, configs: merged }
  } catch {
    return { version: 1, configs: merged }
  }
}

export function saveExternalModelRegistry(reg: ExternalVehicleModelRegistry): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(EXTERNAL_GLB_CONFIG_KEY, JSON.stringify(reg))
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
  emitChange()
}

export function getExternalModelConfig(vehicleId: string): ExternalVehicleModelConfig | null {
  const reg = loadExternalModelRegistry()
  return reg.configs[vehicleId] ?? null
}

export function setExternalModelConfig(cfg: ExternalVehicleModelConfig): void {
  const reg = loadExternalModelRegistry()
  reg.configs[cfg.vehicleId] = { ...cfg, updatedAt: Date.now() }
  saveExternalModelRegistry(reg)
}

export function removeExternalModelConfig(vehicleId: string): void {
  const reg = loadExternalModelRegistry()
  delete reg.configs[vehicleId]
  saveExternalModelRegistry(reg)
}

export function exportExternalModelRegistryJson(): string {
  return JSON.stringify(loadExternalModelRegistry(), null, 2)
}

export function importExternalModelRegistryJson(jsonText: string): { ok: boolean; count: number; error?: string } {
  try {
    const parsed = JSON.parse(jsonText) as Partial<ExternalVehicleModelRegistry>
    if (!parsed || typeof parsed.configs !== 'object' || !parsed.configs) {
      return { ok: false, count: 0, error: 'Invalid JSON schema: expected { version: 1, configs: { ... } }.' }
    }
    const clean: Record<string, ExternalVehicleModelConfig> = {}
    let count = 0
    for (const [id, raw] of Object.entries(parsed.configs)) {
      if (!raw || typeof raw !== 'object' || !raw.sourceRef || !raw.sourceKind) continue
      clean[id] = {
        ...raw,
        vehicleId: id,
        enabled: Boolean(raw.enabled),
        label: String(raw.label || id),
        sourceKind: raw.sourceKind === 'idb' ? 'idb' : 'url',
        sourceRef: String(raw.sourceRef),
        targetLengthM: Math.max(0.8, Math.min(25, Number(raw.targetLengthM) || 4.0)),
        scaleMultiplier: Math.max(0.25, Math.min(3.0, Number(raw.scaleMultiplier) || 1.0)),
        yawOffsetDeg: Number.isFinite(Number(raw.yawOffsetDeg)) ? Number(raw.yawOffsetDeg) : 0,
        offsetX: Number.isFinite(Number(raw.offsetX)) ? Number(raw.offsetX) : 0,
        offsetY: Number.isFinite(Number(raw.offsetY)) ? Number(raw.offsetY) : 0,
        offsetZ: Number.isFinite(Number(raw.offsetZ)) ? Number(raw.offsetZ) : 0,
        hideBuiltInLights: Boolean(raw.hideBuiltInLights),
        autoAligned: typeof raw.autoAligned === 'boolean' ? raw.autoAligned : undefined,
        detectedYawDeg: Number.isFinite(Number(raw.detectedYawDeg)) ? Number(raw.detectedYawDeg) : undefined,
        updatedAt: Date.now(),
      }
      count++
    }
    saveExternalModelRegistry({ version: 1, configs: clean })
    return { ok: true, count }
  } catch (err) {
    return { ok: false, count: 0, error: err instanceof Error ? err.message : 'Failed to parse JSON.' }
  }
}

// ─── Offline IndexedDB Storage for Imported .GLB Binary Blobs ───

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(EXTERNAL_GLB_IDB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(EXTERNAL_GLB_IDB_STORE)) {
          db.createObjectStore(EXTERNAL_GLB_IDB_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function saveGlbBlob(key: string, buffer: ArrayBuffer): Promise<boolean> {
  const db = await openBlobDb()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(EXTERNAL_GLB_IDB_STORE, 'readwrite')
      const req = tx.objectStore(EXTERNAL_GLB_IDB_STORE).put(buffer, key)
      req.onsuccess = () => resolve(true)
      req.onerror = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

export async function loadGlbBlob(key: string): Promise<ArrayBuffer | null> {
  const db = await openBlobDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(EXTERNAL_GLB_IDB_STORE, 'readonly')
      const req = tx.objectStore(EXTERNAL_GLB_IDB_STORE).get(key)
      req.onsuccess = () => {
        const res = req.result
        if (res instanceof ArrayBuffer) resolve(res)
        else if (res instanceof Uint8Array) resolve(res.buffer.slice(res.byteOffset, res.byteOffset + res.byteLength) as ArrayBuffer)
        else resolve(null)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function deleteGlbBlob(key: string): Promise<void> {
  const db = await openBlobDb()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(EXTERNAL_GLB_IDB_STORE, 'readwrite')
      const req = tx.objectStore(EXTERNAL_GLB_IDB_STORE).delete(key)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}
