/**
 * Persistent Combat, Camera, Crosshair & Mobile HUD Settings
 *
 * Stored cleanly in `localStorage` under `rts_combat_settings_v1` so players
 * keep their preferred Free Fire / BGMI-style sensitivity, camera distance,
 * button scale/opacity, fire-button side, gyroscope, and aim assist settings.
 */

export type FireButtonSide = 'right' | 'left'

export interface CombatSettings {
  /** Base hip-fire camera look sensitivity (0.35..2.2). */
  cameraSensitivity: number
  /** Aim-shoulder (non-ADS) sensitivity multiplier (0.25..1.8). */
  aimSensitivity: number
  /** Scoped / ADS sensitivity multiplier (0.2..1.6). */
  adsSensitivity: number
  /** Third-person follow camera distance in meters (3.6..7.5). */
  cameraDistance: number
  /** Mobile combat button scale multiplier (0.75..1.35). */
  buttonSize: number
  /** Mobile combat button opacity (0.45..1.0). */
  buttonOpacity: number
  /** Preferred side for primary mobile FIRE button. */
  fireButtonSide: FireButtonSide
  /** Optional mobile gyroscope aiming toggle. */
  gyroEnabled: boolean
  /** Gyroscope sensitivity multiplier (0.2..2.5). */
  gyroSensitivity: number
  /** Gentle aim-assist magnetism when aiming near targets. */
  aimAssist: boolean
  /** Show subtle right-side shoulder offset even when unarmed. */
  shoulderOffset: boolean
  /** Show compact real-event Kill & Arrest feed. */
  showKillFeed: boolean
}

export const COMBAT_SETTINGS_KEY = 'rts_combat_settings_v1'

export const DEFAULT_COMBAT_SETTINGS: CombatSettings = {
  cameraSensitivity: 1.0,
  aimSensitivity: 0.72,
  adsSensitivity: 0.42,
  cameraDistance: 5.0,
  buttonSize: 1.0,
  buttonOpacity: 0.92,
  fireButtonSide: 'right',
  gyroEnabled: false,
  gyroSensitivity: 1.0,
  aimAssist: true,
  shoulderOffset: true,
  showKillFeed: true,
}

function clamp(v: number, min: number, max: number, fallback: number): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

export function loadCombatSettings(): CombatSettings {
  const d = DEFAULT_COMBAT_SETTINGS
  try {
    if (typeof localStorage === 'undefined') return { ...d }
    const raw = localStorage.getItem(COMBAT_SETTINGS_KEY)
    if (!raw) return { ...d }
    const p = JSON.parse(raw) as Partial<CombatSettings>
    return {
      cameraSensitivity: clamp(p.cameraSensitivity ?? d.cameraSensitivity, 0.35, 2.2, d.cameraSensitivity),
      aimSensitivity: clamp(p.aimSensitivity ?? d.aimSensitivity, 0.25, 1.8, d.aimSensitivity),
      adsSensitivity: clamp(p.adsSensitivity ?? d.adsSensitivity, 0.2, 1.6, d.adsSensitivity),
      cameraDistance: clamp(p.cameraDistance ?? d.cameraDistance, 3.6, 7.5, d.cameraDistance),
      buttonSize: clamp(p.buttonSize ?? d.buttonSize, 0.75, 1.35, d.buttonSize),
      buttonOpacity: clamp(p.buttonOpacity ?? d.buttonOpacity, 0.45, 1.0, d.buttonOpacity),
      fireButtonSide: p.fireButtonSide === 'left' ? 'left' : 'right',
      gyroEnabled: Boolean(p.gyroEnabled),
      gyroSensitivity: clamp(p.gyroSensitivity ?? d.gyroSensitivity, 0.2, 2.5, d.gyroSensitivity),
      aimAssist: p.aimAssist === undefined ? d.aimAssist : Boolean(p.aimAssist),
      shoulderOffset: p.shoulderOffset === undefined ? d.shoulderOffset : Boolean(p.shoulderOffset),
      showKillFeed: p.showKillFeed === undefined ? d.showKillFeed : Boolean(p.showKillFeed),
    }
  } catch {
    return { ...d }
  }
}

export function saveCombatSettings(settings: CombatSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(COMBAT_SETTINGS_KEY, JSON.stringify(settings))
    }
  } catch {
    // ignore private-mode / quota errors
  }
}

export function resetCombatSettings(): CombatSettings {
  const next = { ...DEFAULT_COMBAT_SETTINGS }
  saveCombatSettings(next)
  return next
}
