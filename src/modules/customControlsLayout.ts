/**
 * Central HUD Control Layout Manager & Sync Store — Rapid Taxi World
 *
 * Single source of truth shared between:
 *  - MobileControlEditor (interactive preview & editor)
 *  - Actual gameplay HUD (App.tsx, BgmiJoystick.tsx, mobileControls.tsx, KillFeedHud.tsx)
 *
 * Every button stores normalized viewport % coordinates (xPct / yPct) in state
 * and exports/imports normalized 0..1 coordinates in a strict, versioned JSON
 * Layout Code format so layouts stay responsive across phones, tablets,
 * desktops, and orientation changes without ever resetting or clipping.
 */
import { useEffect, useState, type CSSProperties } from 'react'

export type LayoutTabKey = 'onFoot' | 'combat' | 'vehicle' | 'hud'

export type OnFootControlId =
  | 'joystick'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'interact'
  | 'weaponSwitch'
  | 'fight'
  | 'phone'
  | 'map'
  | 'jobs'
  | 'settings'
  | 'pause'

export type CombatControlId =
  | 'joystick'
  | 'aim'
  | 'fire'
  | 'reload'
  | 'crouch'
  | 'jump'
  | 'fight'
  | 'weaponSwitch'
  | 'phone'
  | 'map'

export type VehControlId =
  | 'steer'
  | 'gas'
  | 'brake'
  | 'handbrake'
  | 'horn'
  | 'camera'
  | 'exit'
  | 'tow'
  | 'phone'
  | 'map'
  | 'jobs'
  | 'pause'

export type GlobalHudControlId =
  | 'healthBar'
  | 'moneyBadge'
  | 'minimap'
  | 'phone'
  | 'map'
  | 'jobs'
  | 'settings'
  | 'pause'
  | 'killFeed'

export interface ControlNodePlacement {
  id: string
  label: string
  /** Normalized horizontal center % of viewport (4..96). */
  xPct: number
  /** Normalized vertical center % of viewport (4..96). */
  yPct: number
  /** Button scale multiplier (0.65..1.6). */
  scale: number
  /** Button opacity (0.3..1.0). */
  opacity: number
  /** Whether the button is shown during gameplay (default true). */
  visible?: boolean
}

export interface CustomControlsLayout {
  onFoot: Record<OnFootControlId, ControlNodePlacement>
  combat: Record<CombatControlId, ControlNodePlacement>
  vehicle: Record<VehControlId, ControlNodePlacement>
  hud: Record<GlobalHudControlId, ControlNodePlacement>
  /** Backwards-compatible alias mirroring `onFoot` / `combat` core controls. */
  character: Record<string, ControlNodePlacement>
}

export interface ExportedControlNode {
  x: number
  y: number
  size: number
  opacity: number
  visible: boolean
}

export interface ExportedLayoutCode {
  game: 'Rapid Taxi World'
  type: 'hud-control-layout'
  version: 1
  screenReference: {
    width: number
    height: number
  }
  layouts: {
    onFoot: Record<string, ExportedControlNode>
    combat: Record<string, ExportedControlNode>
    vehicle: Record<string, ExportedControlNode>
    hud: Record<string, ExportedControlNode>
  }
}

export type LayoutImportResult =
  | {
      ok: true
      layout: CustomControlsLayout
      summary: string
      recognizedCount: number
      missingCount: number
    }
  | {
      ok: false
      error: string
    }

export const HUD_LAYOUT_GAME = 'Rapid Taxi World' as const
export const HUD_LAYOUT_TYPE = 'hud-control-layout' as const
export const HUD_LAYOUT_VERSION = 1 as const
export const DEFAULT_SCREEN_REFERENCE = { width: 1000, height: 600 }

const STORAGE_KEY_V2 = 'rts_custom_layout_v2'
const STORAGE_KEY_V1 = 'rts_custom_layout_v1'
const MAX_IMPORT_BYTES = 65536

export const MIN_PCT = 4
export const MAX_PCT = 96
export const MIN_SCALE = 0.65
export const MAX_SCALE = 1.6
export const MIN_OPACITY = 0.3
export const MAX_OPACITY = 1.0

export function createDefaultOnFootLayout(): Record<OnFootControlId, ControlNodePlacement> {
  return {
    joystick: { id: 'joystick', label: 'Joystick', xPct: 14, yPct: 79, scale: 1.0, opacity: 0.9, visible: true },
    sprint: { id: 'sprint', label: 'Sprint', xPct: 14, yPct: 58, scale: 0.95, opacity: 0.88, visible: true },
    jump: { id: 'jump', label: 'Jump', xPct: 91, yPct: 80, scale: 1.0, opacity: 0.92, visible: true },
    crouch: { id: 'crouch', label: 'Crouch', xPct: 76, yPct: 83, scale: 0.95, opacity: 0.9, visible: true },
    interact: { id: 'interact', label: 'Interact', xPct: 84, yPct: 65, scale: 0.95, opacity: 0.9, visible: true },
    fight: { id: 'fight', label: 'Punch', xPct: 68, yPct: 73, scale: 0.95, opacity: 0.9, visible: true },
    weaponSwitch: { id: 'weaponSwitch', label: 'Weapons', xPct: 18, yPct: 24, scale: 0.95, opacity: 0.94, visible: true },
    jobs: { id: 'jobs', label: 'Jobs', xPct: 58, yPct: 6, scale: 0.95, opacity: 0.92, visible: true },
    map: { id: 'map', label: 'Map', xPct: 67, yPct: 6, scale: 0.95, opacity: 0.92, visible: true },
    settings: { id: 'settings', label: 'Settings', xPct: 76, yPct: 6, scale: 0.95, opacity: 0.92, visible: true },
    phone: { id: 'phone', label: 'Phone', xPct: 85, yPct: 6, scale: 1.0, opacity: 0.95, visible: true },
    pause: { id: 'pause', label: 'Pause', xPct: 94, yPct: 6, scale: 0.95, opacity: 0.95, visible: true },
  }
}

export function createDefaultCombatLayout(): Record<CombatControlId, ControlNodePlacement> {
  return {
    joystick: { id: 'joystick', label: 'Joystick', xPct: 14, yPct: 79, scale: 1.0, opacity: 0.9, visible: true },
    aim: { id: 'aim', label: 'Aim / Scope', xPct: 77, yPct: 63, scale: 1.0, opacity: 0.92, visible: true },
    fire: { id: 'fire', label: 'Fire', xPct: 89, yPct: 56, scale: 1.08, opacity: 0.95, visible: true },
    reload: { id: 'reload', label: 'Reload', xPct: 67, yPct: 74, scale: 0.95, opacity: 0.92, visible: true },
    crouch: { id: 'crouch', label: 'Crouch', xPct: 76, yPct: 84, scale: 0.95, opacity: 0.9, visible: true },
    jump: { id: 'jump', label: 'Jump', xPct: 91, yPct: 80, scale: 1.0, opacity: 0.92, visible: true },
    fight: { id: 'fight', label: 'Punch', xPct: 62, yPct: 85, scale: 0.92, opacity: 0.88, visible: true },
    weaponSwitch: { id: 'weaponSwitch', label: 'Weapons', xPct: 18, yPct: 24, scale: 0.95, opacity: 0.94, visible: true },
    map: { id: 'map', label: 'Map', xPct: 67, yPct: 6, scale: 0.95, opacity: 0.92, visible: true },
    phone: { id: 'phone', label: 'Phone', xPct: 85, yPct: 6, scale: 0.95, opacity: 0.92, visible: true },
  }
}

export function createDefaultVehicleLayout(): Record<VehControlId, ControlNodePlacement> {
  return {
    steer: { id: 'steer', label: 'Steer', xPct: 15, yPct: 82, scale: 1.0, opacity: 0.9, visible: true },
    gas: { id: 'gas', label: 'Gas', xPct: 91, yPct: 80, scale: 1.0, opacity: 0.92, visible: true },
    brake: { id: 'brake', label: 'Brake / Rev', xPct: 74, yPct: 83, scale: 1.0, opacity: 0.92, visible: true },
    handbrake: { id: 'handbrake', label: 'Handbrake', xPct: 90, yPct: 58, scale: 0.95, opacity: 0.9, visible: true },
    horn: { id: 'horn', label: 'Horn', xPct: 77, yPct: 61, scale: 0.95, opacity: 0.88, visible: true },
    camera: { id: 'camera', label: 'Camera', xPct: 89, yPct: 28, scale: 0.95, opacity: 0.9, visible: true },
    exit: { id: 'exit', label: 'Exit Veh', xPct: 89, yPct: 39, scale: 0.95, opacity: 0.92, visible: true },
    tow: { id: 'tow', label: 'Tow', xPct: 89, yPct: 48, scale: 0.95, opacity: 0.92, visible: true },
    jobs: { id: 'jobs', label: 'Jobs', xPct: 62, yPct: 7, scale: 0.95, opacity: 0.92, visible: true },
    map: { id: 'map', label: 'Map', xPct: 71, yPct: 7, scale: 0.95, opacity: 0.92, visible: true },
    phone: { id: 'phone', label: 'Phone', xPct: 83, yPct: 7, scale: 1.0, opacity: 0.95, visible: true },
    pause: { id: 'pause', label: 'Pause', xPct: 94, yPct: 7, scale: 0.95, opacity: 0.95, visible: true },
  }
}

export function createDefaultGlobalHudLayout(): Record<GlobalHudControlId, ControlNodePlacement> {
  return {
    healthBar: { id: 'healthBar', label: 'Health Bar', xPct: 14, yPct: 12, scale: 1.0, opacity: 0.96, visible: true },
    moneyBadge: { id: 'moneyBadge', label: 'Money (₹)', xPct: 14, yPct: 6, scale: 1.0, opacity: 0.96, visible: true },
    minimap: { id: 'minimap', label: 'Minimap', xPct: 10, yPct: 26, scale: 1.0, opacity: 0.96, visible: true },
    jobs: { id: 'jobs', label: 'Jobs / Mission', xPct: 58, yPct: 6, scale: 0.95, opacity: 0.94, visible: true },
    map: { id: 'map', label: 'Map', xPct: 67, yPct: 6, scale: 0.95, opacity: 0.94, visible: true },
    settings: { id: 'settings', label: 'Settings', xPct: 76, yPct: 6, scale: 0.95, opacity: 0.92, visible: true },
    phone: { id: 'phone', label: 'Phone', xPct: 85, yPct: 6, scale: 1.0, opacity: 0.95, visible: true },
    pause: { id: 'pause', label: 'Pause', xPct: 94, yPct: 6, scale: 0.95, opacity: 0.95, visible: true },
    killFeed: { id: 'killFeed', label: 'Kill Feed', xPct: 84, yPct: 20, scale: 1.0, opacity: 0.95, visible: true },
  }
}

export function getDefaultTabLayout(tab: LayoutTabKey): Record<string, ControlNodePlacement> {
  if (tab === 'onFoot') return createDefaultOnFootLayout()
  if (tab === 'combat') return createDefaultCombatLayout()
  if (tab === 'vehicle') return createDefaultVehicleLayout()
  return createDefaultGlobalHudLayout()
}

export function getDefaultCustomLayout(): CustomControlsLayout {
  const onFoot = createDefaultOnFootLayout()
  const combat = createDefaultCombatLayout()
  const vehicle = createDefaultVehicleLayout()
  const hud = createDefaultGlobalHudLayout()
  return {
    onFoot,
    combat,
    vehicle,
    hud,
    character: { ...onFoot, ...combat },
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function clampNode(raw: Partial<ControlNodePlacement> | undefined, def: ControlNodePlacement): ControlNodePlacement {
  if (!raw) return { ...def, visible: def.visible !== false }
  const xPct = Number.isFinite(raw.xPct)
    ? round1(Math.max(MIN_PCT, Math.min(MAX_PCT, Number(raw.xPct))))
    : def.xPct
  const yPct = Number.isFinite(raw.yPct)
    ? round1(Math.max(MIN_PCT, Math.min(MAX_PCT, Number(raw.yPct))))
    : def.yPct
  const scale = Number.isFinite(raw.scale)
    ? Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(raw.scale))) * 100) / 100
    : def.scale
  const opacity = Number.isFinite(raw.opacity)
    ? Math.round(Math.max(MIN_OPACITY, Math.min(MAX_OPACITY, Number(raw.opacity))) * 100) / 100
    : def.opacity
  const visible = typeof raw.visible === 'boolean' ? raw.visible : def.visible !== false
  return { id: def.id, label: def.label, xPct, yPct, scale, opacity, visible }
}

function hydrateRecord<T extends string>(
  raw: Record<string, Partial<ControlNodePlacement>> | undefined,
  defaults: Record<T, ControlNodePlacement>,
): Record<T, ControlNodePlacement> {
  const out = {} as Record<T, ControlNodePlacement>
  for (const k of Object.keys(defaults) as T[]) {
    out[k] = clampNode(raw?.[k], defaults[k])
  }
  return out
}

export function normalizeCustomLayout(raw: Partial<CustomControlsLayout>): CustomControlsLayout {
  const def = getDefaultCustomLayout()
  const onFoot = hydrateRecord(raw.onFoot, def.onFoot)
  const combat = hydrateRecord(raw.combat, def.combat)
  const vehicle = hydrateRecord(raw.vehicle, def.vehicle)
  const hud = hydrateRecord(raw.hud, def.hud)
  return {
    onFoot,
    combat,
    vehicle,
    hud,
    character: { ...onFoot, ...combat },
  }
}

export function cloneCustomLayout(layout: CustomControlsLayout): CustomControlsLayout {
  return normalizeCustomLayout(layout)
}

export function loadCustomControlsLayout(): CustomControlsLayout {
  const def = getDefaultCustomLayout()
  try {
    if (typeof localStorage === 'undefined') return def
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2)
    if (rawV2) {
      const p = JSON.parse(rawV2) as Partial<CustomControlsLayout>
      if (p && typeof p === 'object') {
        return normalizeCustomLayout(p)
      }
    }
    const rawV1 = localStorage.getItem(STORAGE_KEY_V1)
    if (rawV1) {
      const p = JSON.parse(rawV1) as {
        character?: Record<string, Partial<ControlNodePlacement>>
        vehicle?: Record<string, Partial<ControlNodePlacement>>
      }
      if (p && typeof p === 'object') {
        const onFoot = hydrateRecord(p.character, def.onFoot)
        const combat = hydrateRecord(p.character, def.combat)
        const vehicle = hydrateRecord(p.vehicle, def.vehicle)
        return { onFoot, combat, vehicle, hud: def.hud, character: { ...onFoot, ...combat } }
      }
    }
    return def
  } catch {
    return def
  }
}

export function saveCustomControlsLayout(layout: CustomControlsLayout): void {
  try {
    if (typeof localStorage === 'undefined') return
    const payload = normalizeCustomLayout(layout)
    localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(payload))
  } catch {
    // ignore storage errors
  }
}

/* ============================================================================
 * Central Runtime Layout Manager (Single Source of Truth)
 * ========================================================================== */

type LayoutListener = (layout: CustomControlsLayout) => void
let activeLayoutCache: CustomControlsLayout | null = null
const listeners = new Set<LayoutListener>()

export function getActiveCustomLayout(): CustomControlsLayout {
  if (!activeLayoutCache) {
    activeLayoutCache = loadCustomControlsLayout()
  }
  return activeLayoutCache
}

export function applyCustomControlsLayout(next: CustomControlsLayout): CustomControlsLayout {
  const clean = normalizeCustomLayout(next)
  activeLayoutCache = clean
  saveCustomControlsLayout(clean)
  listeners.forEach((fn) => {
    try {
      fn(clean)
    } catch {
      /* ignore subscriber error */
    }
  })
  return clean
}

export function subscribeCustomLayout(listener: LayoutListener): () => void {
  listeners.add(listener)
  listener(getActiveCustomLayout())
  return () => {
    listeners.delete(listener)
  }
}

/** Sync shared top-bar button placements (jobs, map, settings, phone, pause) from Global HUD into mode tabs. */
export function syncGlobalHudToModes(layout: CustomControlsLayout): CustomControlsLayout {
  const next = cloneCustomLayout(layout)
  const h = next.hud
  const copy = (n: ControlNodePlacement, target: ControlNodePlacement): ControlNodePlacement => ({
    ...target,
    xPct: n.xPct,
    yPct: n.yPct,
    scale: n.scale,
    opacity: n.opacity,
    visible: n.visible !== false,
  })
  next.onFoot.jobs = copy(h.jobs, next.onFoot.jobs)
  next.onFoot.map = copy(h.map, next.onFoot.map)
  next.onFoot.settings = copy(h.settings, next.onFoot.settings)
  next.onFoot.phone = copy(h.phone, next.onFoot.phone)
  next.onFoot.pause = copy(h.pause, next.onFoot.pause)

  next.combat.map = copy(h.map, next.combat.map)
  next.combat.phone = copy(h.phone, next.combat.phone)

  next.vehicle.jobs = copy(h.jobs, next.vehicle.jobs)
  next.vehicle.map = copy(h.map, next.vehicle.map)
  next.vehicle.phone = copy(h.phone, next.vehicle.phone)
  next.vehicle.pause = copy(h.pause, next.vehicle.pause)

  next.character = { ...next.onFoot, ...next.combat }
  return next
}

/** Helper to check if a control node should be rendered in gameplay. */
export function isControlVisible(node: ControlNodePlacement | undefined): boolean {
  return node ? node.visible !== false : true
}

/* ============================================================================
 * Shared Viewport-Responsive Dimensions & Placement Math (Editor === Gameplay)
 * ========================================================================== */

export interface ControlDimensions {
  w: number
  h: number
  round?: boolean
  accent: string
}

/**
 * Computes the exact base width/height (before `node.scale`) for each control
 * at the given viewport dimensions. Both MobileControlEditor and the real
 * gameplay HUD call this exact helper so preview matches live gameplay 1:1.
 */
export function getControlBaseDimensions(id: string, vpW: number, vpH: number): ControlDimensions {
  const isPhone = vpW < 640
  const isCompactH = vpH < 500
  const joyBase = isPhone ? (isCompactH ? 96 : 112) : 128
  const steerBase = isPhone ? Math.min(116, Math.round((vpW - 24) * 0.32)) : 148
  const steerH = isPhone ? 58 : 76
  const gasW = isPhone ? 56 : 68
  const gasH = isPhone ? 74 : 92
  const brakeW = isPhone ? 102 : 126
  const brakeH = isPhone ? 56 : 68
  const chipW = isPhone ? 40 : 48
  const chipH = isPhone ? 32 : 36

  switch (id) {
    case 'joystick':
      return { w: joyBase, h: joyBase, round: true, accent: 'border-sky-300/85 bg-sky-500/25' }
    case 'sprint':
      return { w: isPhone ? 66 : 74, h: isPhone ? 30 : 32, accent: 'border-amber-300/85 bg-amber-500/25' }
    case 'jump':
      return { w: isPhone ? 54 : 58, h: isPhone ? 54 : 58, round: true, accent: 'border-emerald-300/85 bg-emerald-500/25' }
    case 'crouch':
      return { w: isPhone ? 46 : 50, h: isPhone ? 46 : 50, round: true, accent: 'border-white/75 bg-slate-800/80' }
    case 'interact':
      return { w: isPhone ? 46 : 50, h: isPhone ? 46 : 50, round: true, accent: 'border-sky-300/85 bg-sky-600/35' }
    case 'fight':
      return { w: isPhone ? 44 : 48, h: isPhone ? 44 : 48, round: true, accent: 'border-orange-300/85 bg-orange-600/35' }
    case 'aim':
      return { w: isPhone ? 52 : 56, h: isPhone ? 52 : 56, round: true, accent: 'border-cyan-300/85 bg-cyan-500/30' }
    case 'fire':
      return { w: isPhone ? 64 : 72, h: isPhone ? 64 : 72, round: true, accent: 'border-rose-400/95 bg-rose-600/45' }
    case 'reload':
      return { w: isPhone ? 42 : 46, h: isPhone ? 42 : 46, round: true, accent: 'border-amber-200/85 bg-amber-900/65' }
    case 'weaponSwitch':
      return { w: isPhone ? 196 : 228, h: isPhone ? 34 : 38, accent: 'border-amber-200/80 bg-slate-900/85' }
    case 'steer':
      return { w: steerBase, h: steerH, accent: 'border-sky-300/85 bg-sky-500/25' }
    case 'gas':
      return { w: gasW, h: gasH, accent: 'border-emerald-300/90 bg-emerald-500/30' }
    case 'brake':
      return { w: brakeW, h: brakeH, accent: 'border-rose-300/90 bg-rose-500/30' }
    case 'handbrake':
      return { w: isPhone ? 50 : 58, h: isPhone ? 50 : 58, round: true, accent: 'border-amber-300/85 bg-amber-500/30' }
    case 'horn':
      return { w: isPhone ? 46 : 54, h: isPhone ? 46 : 54, round: true, accent: 'border-white/75 bg-slate-800/80' }
    case 'camera':
      return { w: isPhone ? 54 : 62, h: isPhone ? 34 : 36, accent: 'border-indigo-300/85 bg-indigo-500/30' }
    case 'exit':
      return { w: isPhone ? 58 : 66, h: isPhone ? 34 : 36, accent: 'border-rose-300/85 bg-rose-900/75' }
    case 'tow':
      return { w: isPhone ? 62 : 70, h: isPhone ? 36 : 40, accent: 'border-amber-300/85 bg-amber-950/80' }
    case 'phone':
      return { w: chipW, h: chipH, accent: 'border-emerald-300/85 bg-emerald-950/80' }
    case 'map':
      return { w: chipW, h: chipH, accent: 'border-sky-300/85 bg-sky-950/80' }
    case 'jobs':
      return { w: isPhone ? 44 : 56, h: chipH, accent: 'border-amber-300/85 bg-amber-950/80' }
    case 'settings':
      return { w: chipW, h: chipH, accent: 'border-white/75 bg-slate-800/85' }
    case 'pause':
      return { w: chipW, h: chipH, accent: 'border-white/80 bg-slate-900/85' }
    case 'healthBar':
      return { w: isPhone ? 148 : 168, h: 32, accent: 'border-emerald-400/90 bg-slate-950/85' }
    case 'moneyBadge':
      return { w: isPhone ? 116 : 132, h: 28, accent: 'border-amber-400/90 bg-slate-950/85' }
    case 'minimap':
      return { w: isPhone ? 88 : 104, h: isPhone ? 88 : 104, round: true, accent: 'border-sky-300/90 bg-slate-900/85' }
    case 'killFeed':
      return { w: isPhone ? 180 : 220, h: 48, accent: 'border-rose-400/85 bg-slate-950/85' }
    default:
      return { w: 54, h: 36, accent: 'border-white/70 bg-slate-800/80' }
  }
}

export interface PlacementOptions {
  baseW?: number
  baseH?: number
  extraScale?: number
  extraOpacity?: number
  marginPx?: number
  safeTopPx?: number
  safeBottomPx?: number
  /** Use `'absolute'` inside an editor container or `'fixed'` in live gameplay. */
  positioning?: 'fixed' | 'absolute'
}

export interface ResolvedPlacement {
  cx: number
  cy: number
  width: number
  height: number
  scale: number
  opacity: number
  style: CSSProperties
}

/**
 * Single shared coordinate converter used identically by BOTH MobileControlEditor
 * and the real gameplay HUD. Converts normalized `%` center into safe, clamped
 * pixel coordinates so no button ever clips off-screen at any resolution or
 * orientation.
 */
export function resolveControlPlacement(
  node: ControlNodePlacement,
  vpW: number,
  vpH: number,
  opts: PlacementOptions = {},
): ResolvedPlacement {
  const safeVpW = Math.max(240, vpW)
  const safeVpH = Math.max(240, vpH)
  const dims = getControlBaseDimensions(node.id, safeVpW, safeVpH)
  const width = opts.baseW ?? dims.w
  const height = opts.baseH ?? dims.h
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, node.scale)) * (opts.extraScale ?? 1)
  const opacity = Math.max(
    MIN_OPACITY,
    Math.min(MAX_OPACITY, node.opacity * (opts.extraOpacity ?? 1)),
  )
  const margin = opts.marginPx ?? 6
  const safeTop = opts.safeTopPx ?? 6
  const safeBottom = opts.safeBottomPx ?? 6

  const halfW = (width * scale) * 0.5
  const halfH = (height * scale) * 0.5

  const rawCx = (Math.max(0, Math.min(100, node.xPct)) / 100) * safeVpW
  const rawCy = (Math.max(0, Math.min(100, node.yPct)) / 100) * safeVpH

  const minX = margin + halfW
  const maxX = safeVpW - margin - halfW
  const cx = minX <= maxX ? Math.max(minX, Math.min(maxX, rawCx)) : safeVpW * 0.5

  const minY = safeTop + halfH
  const maxY = safeVpH - safeBottom - halfH
  const cy = minY <= maxY ? Math.max(minY, Math.min(maxY, rawCy)) : safeVpH * 0.5

  const style: CSSProperties = {
    position: opts.positioning ?? 'fixed',
    left: `${Math.round(cx)}px`,
    top: `${Math.round(cy)}px`,
    transform: `translate(-50%, -50%) scale(${Math.round(scale * 1000) / 1000})`,
    transformOrigin: 'center center',
    opacity: Math.round(opacity * 1000) / 1000,
  }

  return { cx: Math.round(cx), cy: Math.round(cy), width, height, scale, opacity, style }
}

export function getControlFixedStyle(
  node: ControlNodePlacement,
  vpW: number,
  vpH: number,
  opts: PlacementOptions = {},
): CSSProperties {
  return resolveControlPlacement(node, vpW, vpH, opts).style
}

/** Reactive viewport dimensions hook — tracks resize & orientation changes without resetting layouts. */
export function useViewportSize(): { w: number; h: number } {
  const readSize = () => ({
    w: typeof window !== 'undefined' ? Math.max(240, window.innerWidth) : 1280,
    h: typeof window !== 'undefined' ? Math.max(240, window.innerHeight) : 720,
  })
  const [size, setSize] = useState(readSize)
  useEffect(() => {
    const onResize = () => setSize(readSize())
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    const vv = window.visualViewport
    if (vv) vv.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      if (vv) vv.removeEventListener('resize', onResize)
    }
  }, [])
  return size
}

/* ============================================================================
 * Versioned Copyable Layout Code (Export / Strict Validate / Import)
 * ========================================================================== */

function encodeTab(rec: Record<string, ControlNodePlacement>): Record<string, ExportedControlNode> {
  const out: Record<string, ExportedControlNode> = {}
  for (const [id, node] of Object.entries(rec)) {
    out[id] = {
      x: round3(Math.max(0.04, Math.min(0.96, node.xPct / 100))),
      y: round3(Math.max(0.04, Math.min(0.96, node.yPct / 100))),
      size: Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, node.scale)) * 100) / 100,
      opacity: Math.round(Math.max(MIN_OPACITY, Math.min(MAX_OPACITY, node.opacity)) * 100) / 100,
      visible: node.visible !== false,
    }
  }
  return out
}

export function buildExportLayoutObject(
  layout: CustomControlsLayout,
  screenRef: { width: number; height: number } = DEFAULT_SCREEN_REFERENCE,
): ExportedLayoutCode {
  const clean = normalizeCustomLayout(layout)
  return {
    game: HUD_LAYOUT_GAME,
    type: HUD_LAYOUT_TYPE,
    version: HUD_LAYOUT_VERSION,
    screenReference: {
      width: Math.max(320, Math.round(screenRef.width)),
      height: Math.max(240, Math.round(screenRef.height)),
    },
    layouts: {
      onFoot: encodeTab(clean.onFoot),
      combat: encodeTab(clean.combat),
      vehicle: encodeTab(clean.vehicle),
      hud: encodeTab(clean.hud),
    },
  }
}

export function exportLayoutCode(
  layout: CustomControlsLayout,
  screenRef: { width: number; height: number } = DEFAULT_SCREEN_REFERENCE,
): string {
  return JSON.stringify(buildExportLayoutObject(layout, screenRef), null, 2)
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function decodeTab<T extends string>(
  rawTab: unknown,
  defaults: Record<T, ControlNodePlacement>,
  tabName: string,
): { ok: true; record: Record<T, ControlNodePlacement>; recognized: number; missing: number } | { ok: false; error: string } {
  if (rawTab === undefined) {
    return {
      ok: true,
      record: hydrateRecord(undefined, defaults),
      recognized: 0,
      missing: Object.keys(defaults).length,
    }
  }
  if (!isPlainObject(rawTab)) {
    return { ok: false, error: `Section "${tabName}" must be an object.` }
  }

  const out = {} as Record<T, ControlNodePlacement>
  let recognized = 0
  let missing = 0

  for (const key of Object.keys(defaults) as T[]) {
    const def = defaults[key]
    // Accept alias "move" for "joystick"
    const rawNode =
      rawTab[key] !== undefined
        ? rawTab[key]
        : key === 'joystick' && rawTab.move !== undefined
          ? rawTab.move
          : undefined

    if (rawNode === undefined) {
      out[key] = { ...def, visible: def.visible !== false }
      missing++
      continue
    }

    if (!isPlainObject(rawNode)) {
      return { ok: false, error: `Control "${tabName}.${key}" must be an object.` }
    }

    const xVal = rawNode.x
    const yVal = rawNode.y
    const sizeVal = rawNode.size ?? rawNode.scale
    const opVal = rawNode.opacity
    const visVal = rawNode.visible

    if (xVal !== undefined && (typeof xVal !== 'number' || !Number.isFinite(xVal))) {
      return { ok: false, error: `Invalid x coordinate for "${tabName}.${key}" (expected number 0..1).` }
    }
    if (yVal !== undefined && (typeof yVal !== 'number' || !Number.isFinite(yVal))) {
      return { ok: false, error: `Invalid y coordinate for "${tabName}.${key}" (expected number 0..1).` }
    }
    if (sizeVal !== undefined && (typeof sizeVal !== 'number' || !Number.isFinite(sizeVal))) {
      return { ok: false, error: `Invalid size for "${tabName}.${key}" (expected number).` }
    }
    if (opVal !== undefined && (typeof opVal !== 'number' || !Number.isFinite(opVal))) {
      return { ok: false, error: `Invalid opacity for "${tabName}.${key}" (expected number 0.3..1).` }
    }
    if (visVal !== undefined && typeof visVal !== 'boolean') {
      return { ok: false, error: `Invalid visible flag for "${tabName}.${key}" (expected true/false).` }
    }

    // Reject wildly out-of-range coordinates (e.g. raw pixels accidentally pasted > 100 or negative)
    if (typeof xVal === 'number' && (xVal < -0.5 || xVal > 1.5)) {
      return { ok: false, error: `Out-of-range x (${xVal}) for "${tabName}.${key}". Expected normalized 0..1.` }
    }
    if (typeof yVal === 'number' && (yVal < -0.5 || yVal > 1.5)) {
      return { ok: false, error: `Out-of-range y (${yVal}) for "${tabName}.${key}". Expected normalized 0..1.` }
    }

    const xPct = typeof xVal === 'number' ? xVal * 100 : def.xPct
    const yPct = typeof yVal === 'number' ? yVal * 100 : def.yPct
    const scale = typeof sizeVal === 'number' ? sizeVal : def.scale
    const opacity = typeof opVal === 'number' ? opVal : def.opacity
    const visible = typeof visVal === 'boolean' ? visVal : def.visible !== false

    out[key] = clampNode({ xPct, yPct, scale, opacity, visible }, def)
    recognized++
  }

  return { ok: true, record: out, recognized, missing }
}

/**
 * Strictly parses and validates a pasted Layout Code string using JSON.parse only.
 * Never executes arbitrary code and never mutates the active layout.
 */
export function validateAndImportLayoutCode(raw: string): LayoutImportResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, error: 'Paste a Layout Code JSON block before previewing or importing.' }
  }
  if (trimmed.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'Layout Code is too large (max 64 KB).' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { ok: false, error: 'Invalid Layout Code format — text is not valid JSON.' }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Invalid Layout Code — expected a JSON object.' }
  }

  if (parsed.game !== HUD_LAYOUT_GAME) {
    return {
      ok: false,
      error: `Incompatible layout code: expected game "${HUD_LAYOUT_GAME}".`,
    }
  }
  if (parsed.type !== HUD_LAYOUT_TYPE) {
    return {
      ok: false,
      error: `Incompatible layout code: expected type "${HUD_LAYOUT_TYPE}".`,
    }
  }
  if (parsed.version !== HUD_LAYOUT_VERSION) {
    return {
      ok: false,
      error: `Unsupported layout code version (${String(parsed.version)}). Expected version ${HUD_LAYOUT_VERSION}.`,
    }
  }
  if (!isPlainObject(parsed.layouts)) {
    return {
      ok: false,
      error: 'Invalid Layout Code — missing "layouts" section.',
    }
  }

  const def = getDefaultCustomLayout()
  const rOnFoot = decodeTab(parsed.layouts.onFoot, def.onFoot, 'onFoot')
  if (!rOnFoot.ok) return rOnFoot
  const rCombat = decodeTab(parsed.layouts.combat, def.combat, 'combat')
  if (!rCombat.ok) return rCombat
  const rVehicle = decodeTab(parsed.layouts.vehicle, def.vehicle, 'vehicle')
  if (!rVehicle.ok) return rVehicle
  const rHud = decodeTab(parsed.layouts.hud, def.hud, 'hud')
  if (!rHud.ok) return rHud

  const recognizedCount = rOnFoot.recognized + rCombat.recognized + rVehicle.recognized + rHud.recognized
  const missingCount = rOnFoot.missing + rCombat.missing + rVehicle.missing + rHud.missing

  if (recognizedCount === 0) {
    return {
      ok: false,
      error: 'Layout Code contains no recognized controls for Rapid Taxi World.',
    }
  }

  const layout: CustomControlsLayout = {
    onFoot: rOnFoot.record,
    combat: rCombat.record,
    vehicle: rVehicle.record,
    hud: rHud.record,
    character: { ...rOnFoot.record, ...rCombat.record },
  }

  const summary =
    missingCount > 0
      ? `Valid layout (${recognizedCount} controls loaded, ${missingCount} missing filled with defaults).`
      : `Valid layout (${recognizedCount} controls across all 4 modes).`

  return { ok: true, layout, summary, recognizedCount, missingCount }
}
