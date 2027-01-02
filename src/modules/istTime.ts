/**
 * Continuous Day-Night Cycle Synchronised with Indian Standard Time (IST, UTC+05:30)
 *
 * Supports:
 * - Real-time IST sync (zero drift across reloads, handles midnight & date rollover).
 * - Optional accelerated game-time mode clearly distinguished from real IST.
 * - Smooth lighting interpolation (sun/moon position, sky, fog, ambient, window/street/headlights).
 * - Late-night job window detection (21:00–05:00 IST / Game Hour).
 */

export type TimeSyncMode = 'ist_realtime' | 'accelerated'
export type CoarseTimeLabel = 'Morning' | 'Day' | 'Evening' | 'Night'

export interface TimeSettings {
  mode: TimeSyncMode
  /** Only used when `mode === 'accelerated'` (real minutes per full 24h game day). */
  cycleMinutes: number
  /** Starting offset minutes for accelerated mode so reloads stay continuous. */
  accelBaseEpochMs: number
  accelBaseHour: number
}

const TIME_SETTINGS_KEY = 'rts_time_settings_v1'
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000 // UTC+05:30

export const DEFAULT_TIME_SETTINGS: TimeSettings = {
  mode: 'ist_realtime',
  cycleMinutes: 12,
  accelBaseEpochMs: Date.now(),
  accelBaseHour: 10.5,
}

export function loadTimeSettings(): TimeSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_TIME_SETTINGS }
    const raw = localStorage.getItem(TIME_SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_TIME_SETTINGS }
    const p = JSON.parse(raw) as Partial<TimeSettings>
    return {
      mode: p.mode === 'accelerated' ? 'accelerated' : 'ist_realtime',
      cycleMinutes: Math.max(2, Math.min(60, Number(p.cycleMinutes) || 12)),
      accelBaseEpochMs: Number.isFinite(p.accelBaseEpochMs) ? Number(p.accelBaseEpochMs) : Date.now(),
      accelBaseHour: Number.isFinite(p.accelBaseHour) ? ((Number(p.accelBaseHour) % 24) + 24) % 24 : 10.5,
    }
  } catch {
    return { ...DEFAULT_TIME_SETTINGS }
  }
}

export function saveTimeSettings(settings: TimeSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TIME_SETTINGS_KEY, JSON.stringify(settings))
    }
  } catch {
    // ignore storage errors
  }
}

export interface IstClockSnapshot {
  /** Exact real-world IST fractional hour (0..24). */
  istHour: number
  /** Active in-game fractional hour (equals `istHour` in IST mode). */
  gameHour: number
  mode: TimeSyncMode
  istFormatted: string
  istDateStr: string
  gameFormatted: string
  coarseLabel: CoarseTimeLabel
  /** Continuous 0 (bright day) .. 1 (full midnight) lighting blend factor. */
  nightFactor: number
  /** True during late-night delivery window (21:00 – 05:00). */
  isLateNight: boolean
  /** Sun/Moon world direction offset relative to player. */
  celestialPos: [number, number, number]
  skyHex: string
  fogHex: string
  sunHex: string
  groundHex: string
  sunPower: number
  ambPower: number
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t))
  const a = parseInt(hexA.slice(1), 16)
  const b = parseInt(hexB.slice(1), 16)
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255
  const r = Math.round(lerp(ar, br, c))
  const g = Math.round(lerp(ag, bg, c))
  const bl = Math.round(lerp(ab, bb, c))
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`
}

interface Keyframe {
  h: number
  sky: string
  fog: string
  sun: string
  ground: string
  power: number
  amb: number
  night: number
}

const DAY_KEYS: Keyframe[] = [
  { h: 0.0, sky: '#060e1f', fog: '#0a1428', sun: '#7e9be3', ground: '#151e30', power: 0.56, amb: 0.64, night: 1.0 },
  { h: 4.8, sky: '#0b162e', fog: '#12203b', sun: '#8aa4de', ground: '#1a2335', power: 0.60, amb: 0.68, night: 0.96 },
  { h: 6.2, sky: '#e2a882', fog: '#d8b294', sun: '#ffb885', ground: '#5c4c3f', power: 1.45, amb: 0.86, night: 0.25 },
  { h: 7.8, sky: '#b6cce0', fog: '#cad6df', sun: '#ffe8c8', ground: '#646652', power: 2.05, amb: 1.06, night: 0.0 },
  { h: 12.5, sky: '#9bc4e6', fog: '#b8d1e4', sun: '#fff4df', ground: '#626852', power: 2.48, amb: 1.18, night: 0.0 },
  { h: 16.5, sky: '#a9c5de', fog: '#c6cdd6', sun: '#ffe5be', ground: '#605c4d', power: 2.05, amb: 1.04, night: 0.0 },
  { h: 18.2, sky: '#cc8664', fog: '#c48d72', sun: '#ff9457', ground: '#4f3f36', power: 1.48, amb: 0.78, night: 0.52 },
  { h: 19.6, sky: '#1a2645', fog: '#1b2740', sun: '#7d92cf', ground: '#212738', power: 0.72, amb: 0.66, night: 0.92 },
  { h: 21.0, sky: '#071022', fog: '#0b162c', sun: '#8ba4e8', ground: '#182133', power: 0.58, amb: 0.65, night: 1.0 },
  { h: 24.0, sky: '#060e1f', fog: '#0a1428', sun: '#7e9be3', ground: '#151e30', power: 0.56, amb: 0.64, night: 1.0 },
]

function fmtHour(h: number): string {
  const norm = ((h % 24) + 24) % 24
  const hh = Math.floor(norm)
  const mm = Math.floor((norm - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function getRealIstParts(nowMs = Date.now()): { hour: number; formatted: string; dateStr: string } {
  const shifted = new Date(nowMs + IST_OFFSET_MS)
  const hh = shifted.getUTCHours()
  const mm = shifted.getUTCMinutes()
  const ss = shifted.getUTCSeconds()
  const hour = hh + mm / 60 + ss / 3600
  const dd = String(shifted.getUTCDate()).padStart(2, '0')
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const yy = shifted.getUTCFullYear()
  return {
    hour,
    formatted: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} IST`,
    dateStr: `${dd}/${mo}/${yy}`,
  }
}

export function computeCoarseTimeLabel(hour: number): CoarseTimeLabel {
  const h = ((hour % 24) + 24) % 24
  if (h >= 5.5 && h < 10.5) return 'Morning'
  if (h >= 10.5 && h < 17.0) return 'Day'
  if (h >= 17.0 && h < 19.75) return 'Evening'
  return 'Night'
}

export function isLateNightHour(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  return h >= 21 || h < 5
}

export function sampleIstClock(settings: TimeSettings, nowMs = Date.now()): IstClockSnapshot {
  const real = getRealIstParts(nowMs)
  let gameHour = real.hour
  if (settings.mode === 'accelerated') {
    const elapsedMin = (nowMs - settings.accelBaseEpochMs) / 60000
    const deltaHours = (elapsedMin / Math.max(1, settings.cycleMinutes)) * 24
    gameHour = (((settings.accelBaseHour + deltaHours) % 24) + 24) % 24
  }

  let k0 = DAY_KEYS[0]
  let k1 = DAY_KEYS[DAY_KEYS.length - 1]
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    if (gameHour >= DAY_KEYS[i].h && gameHour <= DAY_KEYS[i + 1].h) {
      k0 = DAY_KEYS[i]
      k1 = DAY_KEYS[i + 1]
      break
    }
  }
  const span = Math.max(0.001, k1.h - k0.h)
  const t = (gameHour - k0.h) / span

  // Continuous sun (06:00 -> 18:00) and moon (18:00 -> 06:00) arc
  const isNight = gameHour < 5.9 || gameHour > 18.6
  const arcPhase = isNight
    ? (((gameHour >= 18.6 ? gameHour - 18.6 : gameHour + 5.4) / 11.3) * Math.PI)
    : (((gameHour - 5.9) / 12.7) * Math.PI)
  const cx = Math.cos(arcPhase) * 135
  const cy = Math.max(24, Math.sin(arcPhase) * 128)
  const cz = isNight ? -52 : 46

  return {
    istHour: real.hour,
    gameHour,
    mode: settings.mode,
    istFormatted: real.formatted,
    istDateStr: real.dateStr,
    gameFormatted: settings.mode === 'ist_realtime' ? real.formatted : `${fmtHour(gameHour)} (Game)`,
    coarseLabel: computeCoarseTimeLabel(gameHour),
    nightFactor: lerp(k0.night, k1.night, t),
    isLateNight: isLateNightHour(gameHour),
    celestialPos: [cx, cy, cz],
    skyHex: lerpHex(k0.sky, k1.sky, t),
    fogHex: lerpHex(k0.fog, k1.fog, t),
    sunHex: lerpHex(k0.sun, k1.sun, t),
    groundHex: lerpHex(k0.ground, k1.ground, t),
    sunPower: lerp(k0.power, k1.power, t),
    ambPower: lerp(k0.amb, k1.amb, t),
  }
}
