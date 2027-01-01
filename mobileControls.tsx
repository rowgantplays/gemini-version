import { useEffect, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react'
import type { Hud } from './drive'

export type SteeringMode = 'buttons' | 'wheel' | 'gyro'

export interface ControlConfig {
  steeringMode: SteeringMode
  steeringSensitivity?: number // 0.5 to 2.0 (applies to Buttons, Wheel & Gyro)
  gyroSensitivity: number // 0.5 to 2.5
  scale: number // 0.7 to 1.4
  opacity: number // 0.35 to 0.95
  edgeOffset: number // px from left/right safe edge
  bottomOffset: number // px from bottom safe edge
  showOnDesktop: boolean
}

export const DEFAULT_CONTROL_CONFIG: ControlConfig = {
  steeringMode: 'buttons',
  steeringSensitivity: 1.0,
  gyroSensitivity: 1.2,
  scale: 1,
  opacity: 0.78,
  edgeOffset: 16,
  bottomOffset: 16,
  showOnDesktop: true,
}

interface TouchControlsProps {
  keys: MutableRefObject<Set<string>>
  steerWheel: MutableRefObject<number | null>
  hud: Hud | null
  config: ControlConfig
  muted: boolean
  onToggleMute: () => void
  onPause: () => void
  onTrigger: (code: string) => void
  onConfigChange?: (next: ControlConfig) => void
  onOpenPhone?: () => void
  phoneAlert?: boolean
}

/** Multi-touch safe hold button supporting simultaneous thumbs without losing capture. */
function HoldPad({
  code,
  keys,
  label,
  sublabel,
  className,
  style,
}: {
  code: string
  keys: MutableRefObject<Set<string>>
  label: string
  sublabel?: string
  className: string
  style?: React.CSSProperties
}) {
  const [active, setActive] = useState(false)
  const pointerIds = useRef(new Set<number>())

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore capture failure */
    }
    pointerIds.current.add(e.pointerId)
    keys.current.add(code)
    setActive(true)
  }

  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    pointerIds.current.delete(e.pointerId)
    if (pointerIds.current.size === 0) {
      keys.current.delete(code)
      setActive(false)
    }
  }

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={(e) => {
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) up(e)
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={style}
      className={`touch-control flex flex-col items-center justify-center overflow-hidden rounded-2xl border px-0.5 transition-transform duration-75 ${
        active ? 'scale-95 border-amber-300 bg-amber-400/80 text-black shadow-lg shadow-amber-400/30' : ''
      } ${className}`}
    >
      <span className="text-base sm:text-lg font-extrabold leading-none">{label}</span>
      {sublabel && (
        <span className="mt-0.5 max-w-full truncate text-[6.5px] sm:text-[9px] font-bold uppercase leading-none tracking-tight sm:tracking-wider opacity-90">
          {sublabel}
        </span>
      )}
    </button>
  )
}

/**
 * Dedicated directional steering button (Left or Right).
 * - Arrow smoothly rotates/tilts in the pressed direction (never drops down or disappears).
 * - Ramps steerWheel smoothly while held and smoothly springs back to neutral on release.
 */
function SteeringArrowButton({
  dir,
  steerWheel,
  sensitivity,
  size,
  label,
}: {
  dir: 'left' | 'right'
  steerWheel: MutableRefObject<number | null>
  sensitivity: number
  size: number
  label: string
}) {
  const [pressed, setPressed] = useState(false)
  const [tiltDeg, setTiltDeg] = useState(0)
  const pointerIds = useRef(new Set<number>())
  const heldRef = useRef(false)
  const valRef = useRef(0)
  const rafRef = useRef<number | null>(null)
  const sign = dir === 'left' ? 1 : -1

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      if (heldRef.current) steerWheel.current = null
    }
  }, [steerWheel])

  const stepAnim = () => {
    const sens = Math.max(0.5, Math.min(2.0, sensitivity))
    const target = heldRef.current ? sign * Math.min(1, 0.88 * sens) : 0
    const rate = heldRef.current ? 0.16 * Math.max(0.75, sens) : 0.22
    const next = valRef.current + (target - valRef.current) * rate
    valRef.current = Math.abs(next) < 0.015 && !heldRef.current ? 0 : next

    if (heldRef.current || valRef.current !== 0) {
      steerWheel.current = valRef.current
      setTiltDeg(Math.round(-valRef.current * 28))
      rafRef.current = requestAnimationFrame(stepAnim)
    } else {
      if (steerWheel.current !== null && Math.sign(steerWheel.current) === sign) {
        steerWheel.current = null
      }
      setTiltDeg(0)
      rafRef.current = null
    }
  }

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore capture failure */
    }
    pointerIds.current.add(e.pointerId)
    heldRef.current = true
    setPressed(true)
    if (rafRef.current === null) rafRef.current = requestAnimationFrame(stepAnim)
  }

  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    pointerIds.current.delete(e.pointerId)
    if (pointerIds.current.size === 0) {
      heldRef.current = false
      setPressed(false)
      if (rafRef.current === null) rafRef.current = requestAnimationFrame(stepAnim)
    }
  }

  const activeAngle = pressed || tiltDeg !== 0 ? tiltDeg : 0

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={(e) => {
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) up(e)
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: size, height: size }}
      className={`touch-control relative flex flex-col items-center justify-center rounded-2xl border-2 transition-colors duration-100 select-none ${
        pressed
          ? 'border-amber-300 bg-amber-400/35 text-amber-200 shadow-lg shadow-amber-400/30'
          : 'border-white/35 bg-black/50 text-white shadow-lg hover:bg-black/60'
      }`}
    >
      <span
        className={`pointer-events-none absolute top-2 bottom-2 w-1 rounded-full transition-opacity duration-100 ${
          dir === 'left' ? 'left-1.5' : 'right-1.5'
        } ${pressed ? 'bg-amber-300 opacity-100' : 'bg-white/20 opacity-0'}`}
      />
      <svg
        viewBox="0 0 64 64"
        className="h-[58%] w-[58%] will-change-transform"
        style={{
          transform: `rotate(${activeAngle}deg)`,
          transition: pressed ? 'transform 60ms linear' : 'transform 160ms ease-out',
        }}
        aria-hidden="true"
      >
        {dir === 'left' ? (
          <path
            d="M42 12 L18 32 L42 52 L42 39 L52 39 L52 25 L42 25 Z"
            fill="currentColor"
            stroke="rgba(15,23,42,0.75)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M22 12 L46 32 L22 52 L22 39 L12 39 L12 25 L22 25 Z"
            fill="currentColor"
            stroke="rgba(15,23,42,0.75)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider opacity-90">
        {dir === 'left' ? 'Left' : 'Right'}
      </span>
    </button>
  )
}

/** Smooth draggable virtual steering wheel that springs back to center on release. */
function VirtualSteeringWheel({
  steerWheel,
  size,
  opacity,
  sensitivity = 1.0,
}: {
  steerWheel: MutableRefObject<number | null>
  size: number
  opacity: number
  sensitivity?: number
}) {
  const [angleDeg, setAngleDeg] = useState(0)
  const dragging = useRef<number | null>(null)
  const startAngle = useRef(0)
  const centerRef = useRef({ x: 0, y: 0 })

  const getPointerAngle = (clientX: number, clientY: number) =>
    Math.atan2(clientY - centerRef.current.y, clientX - centerRef.current.x)

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    const rect = e.currentTarget.getBoundingClientRect()
    centerRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    dragging.current = e.pointerId
    startAngle.current = getPointerAngle(e.clientX, e.clientY)
    setAngleDeg(0)
    steerWheel.current = 0
  }

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    const current = getPointerAngle(e.clientX, e.clientY)
    let delta = current - startAngle.current
    while (delta > Math.PI) delta -= Math.PI * 2
    while (delta < -Math.PI) delta += Math.PI * 2
    const dx = (e.clientX - centerRef.current.x) / (size * 0.45)
    const radDeg = (delta * 180) / Math.PI
    const clampedDeg = Math.max(-105, Math.min(105, Math.abs(radDeg) > 4 ? radDeg : dx * 70))
    setAngleDeg(clampedDeg)
    steerWheel.current = Math.max(-1, Math.min(1, (-clampedDeg / 75) * Math.max(0.5, Math.min(2.0, sensitivity))))
  }

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    dragging.current = null
    setAngleDeg(0)
    steerWheel.current = null
  }

  return (
    <div
      role="slider"
      aria-label="Steering wheel"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(-angleDeg)}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onContextMenu={(e) => e.preventDefault()}
      className="touch-control relative flex items-center justify-center rounded-full"
      style={{ width: size, height: size, opacity }}
    >
      <svg
        viewBox="0 0 120 120"
        className={`h-full w-full drop-shadow-xl ${dragging.current === null ? 'transition-transform duration-150 ease-out' : ''}`}
        style={{ transform: `rotate(${angleDeg}deg)` }}
      >
        <circle cx="60" cy="60" r="52" fill="rgba(10,18,16,0.42)" stroke="rgba(255,255,255,0.88)" strokeWidth="10" />
        <path d="M52 8 A52 52 0 0 1 68 8" fill="none" stroke="#fbbf24" strokeWidth="10" strokeLinecap="round" />
        <line x1="16" y1="60" x2="104" y2="60" stroke="rgba(255,255,255,0.82)" strokeWidth="8" strokeLinecap="round" />
        <line x1="60" y1="60" x2="60" y2="108" stroke="rgba(255,255,255,0.82)" strokeWidth="9" strokeLinecap="round" />
        <circle cx="60" cy="60" r="16" fill="#064e3b" stroke="#fbbf24" strokeWidth="3" />
        <circle cx="60" cy="60" r="6" fill="#fbbf24" />
      </svg>
    </div>
  )
}

function ActionChip({
  active,
  onClick,
  label,
  children,
}: {
  active?: boolean
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        e.currentTarget.blur()
        onClick()
      }}
      className={`touch-control flex h-8 sm:h-9 min-w-[2rem] sm:min-w-[2.2rem] shrink-0 items-center justify-center rounded-xl border px-1.5 sm:px-2 text-[11px] sm:text-xs font-bold shadow transition active:scale-95 ${
        active
          ? 'border-amber-300 bg-amber-400/90 text-black'
          : 'border-white/30 bg-black/50 text-white hover:bg-black/65'
      }`}
    >
      {children}
    </button>
  )
}

export function MobileDrivingControls({
  keys,
  steerWheel,
  hud,
  config,
  muted,
  onToggleMute,
  onPause,
  onTrigger,
  onConfigChange,
  onOpenPhone,
  phoneAlert,
}: TouchControlsProps) {
  const [vpWidth, setVpWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1024))
  useEffect(() => {
    const onResize = () => setVpWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Mobile-only (<640px) sizing so portrait phones fit cleanly with zero overlap; tablet & desktop stay 100% unchanged!
  const isPhone = vpWidth < 640
  const unit = isPhone
    ? Math.max(44, Math.min(Math.round(52 * config.scale), Math.round((vpWidth - 28) * 0.14)))
    : Math.round(62 * config.scale)
  const wheelSize = isPhone
    ? Math.min(Math.round(112 * config.scale), Math.round(vpWidth * 0.31))
    : Math.round(142 * config.scale)
  const gap = isPhone ? Math.max(6, Math.round(7 * config.scale)) : Math.round(10 * config.scale)
  const arrowSize = isPhone ? Math.round(unit * 1.04) : Math.round(unit * 1.24)
  const edgePx = isPhone ? Math.min(config.edgeOffset, 8) : config.edgeOffset
  const bottomPx = isPhone ? Math.max(config.bottomOffset, 20) : config.bottomOffset

  // Live Gyroscope Steering State (gracefully falls back to touch buttons if unsupported)
  const [gyroAvailable, setGyroAvailable] = useState(true)
  const [gyroDeg, setGyroDeg] = useState(0)
  const zeroOffsetRef = useRef<number>(0)
  const lastRawTiltRef = useRef<number>(0)

  useEffect(() => {
    if (config.steeringMode !== 'gyro') {
      steerWheel.current = null
      setGyroDeg(0)
      return
    }
    if (typeof DeviceOrientationEvent === 'undefined') {
      setGyroAvailable(false)
      return
    }

    let gotSample = false
    const onOrientation = (e: DeviceOrientationEvent) => {
      // In landscape mode, beta reflects left-right steering tilt; fall back to gamma in portrait
      const isLandscape = window.innerWidth >= window.innerHeight
      const angle = (screen.orientation?.angle ?? 0) as number
      let raw = isLandscape ? (e.beta ?? 0) : (e.gamma ?? 0)
      if (isLandscape && (angle === 270 || angle === -90)) raw = -raw
      if (raw === null || Number.isNaN(raw)) return
      gotSample = true
      setGyroAvailable(true)
      lastRawTiltRef.current = raw
      const centered = raw - zeroOffsetRef.current
      const deadzone = 1.6
      const eff = Math.abs(centered) < deadzone ? 0 : centered - Math.sign(centered) * deadzone
      const steer = Math.max(-1, Math.min(1, (-eff / 26) * config.gyroSensitivity))
      steerWheel.current = steer
      setGyroDeg(Math.round(-steer * 45))
    }

    const attach = () => {
      window.addEventListener('deviceorientation', onOrientation, true)
    }

    const reqPerm = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      .requestPermission
    if (typeof reqPerm === 'function') {
      reqPerm()
        .then((res) => {
          if (res === 'granted') attach()
          else setGyroAvailable(false)
        })
        .catch(() => setGyroAvailable(false))
    } else {
      attach()
    }

    const timeout = setTimeout(() => {
      if (!gotSample) setGyroAvailable(false)
    }, 1800)

    return () => {
      clearTimeout(timeout)
      window.removeEventListener('deviceorientation', onOrientation, true)
      steerWheel.current = null
    }
  }, [config.steeringMode, config.gyroSensitivity, steerWheel])

  const calibrateGyro = () => {
    zeroOffsetRef.current = lastRawTiltRef.current
    setGyroDeg(0)
    steerWheel.current = 0
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Top Bar */}
      <div
        className="pointer-events-auto fixed left-2 right-2 top-1.5 sm:top-2 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        {/* Minimal mission, gear & speedometer HUD */}
        <div className="flex w-full sm:w-auto items-center gap-2 rounded-xl border border-white/20 bg-black/60 sm:bg-black/55 px-2 sm:px-2.5 py-1 sm:py-1.5 text-white shadow overflow-hidden">
          <div className="shrink-0 text-center leading-none">
            <span className="text-base sm:text-lg font-black text-amber-400">{hud?.speed ?? 0}</span>
            <span className="ml-0.5 text-[8px] sm:text-[9px] font-semibold uppercase opacity-80">km/h</span>
          </div>
          <div className="flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-md bg-emerald-900/90 text-[11px] sm:text-xs font-black text-amber-300">
            {hud?.gear ?? 1}
          </div>
          <div className="h-5 w-px shrink-0 bg-white/20" />
          <div className="min-w-0 flex-1 text-[10px] sm:text-[11px] leading-tight">
            <div className="flex items-center gap-1.5 truncate font-bold">
              <span>
                {hud?.text ?? 'Driving'}
                {hud && hud.text !== 'Free drive' ? ` · ${hud.dist}m` : ''}
              </span>
              {hud?.deliveryTimerSec !== undefined && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-black ${
                    hud.deliveryTimerSec <= 15
                      ? 'bg-rose-600 text-white'
                      : hud.deliveryTimerSec <= 35
                        ? 'bg-amber-400 text-black'
                        : 'bg-emerald-600 text-white'
                  }`}
                >
                  ⏱ {hud.deliveryTimerSec < 0 ? 'LATE' : `${Math.floor(hud.deliveryTimerSec / 60)}:${String(hud.deliveryTimerSec % 60).padStart(2, '0')}`}
                </span>
              )}
              {hud?.routeCode && (
                <span className="rounded bg-sky-500/90 px-1.5 py-0.5 text-[9px] font-black text-white">
                  {hud.routeCode}
                  {hud.busNextEtaSec !== undefined
                    ? ` · ETA ${hud.busNextEtaSec <= 8 ? 'Now' : `${Math.floor(hud.busNextEtaSec / 60)}:${String(hud.busNextEtaSec % 60).padStart(2, '0')}`}`
                    : ''}
                </span>
              )}
              {hud?.inWater && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-black ${
                    hud.engineFlooded ? 'animate-pulse bg-rose-600 text-white' : 'bg-cyan-500 text-black'
                  }`}
                >
                  {hud.engineFlooded ? `🌊 FLOODED ${hud.waterDepth}m` : `💧 WATER ${hud.waterDepth}m`}
                </span>
              )}
            </div>
            <div className="truncate text-[9px] sm:text-[10px] text-white/80">
              <span className="font-bold text-amber-300">{hud?.district ?? 'Bengaluru Urban'}</span> · {hud?.vehicleName ?? 'Auto'} · Fuel {hud?.fuel ?? 100}%
              {hud?.fuelRangeKm !== undefined ? ` (${hud.fuelRangeKm.toFixed(1)} km)` : ''} · Dmg {hud?.damage ?? 0}%
              {hud && hud.elevation > 1 ? ` · Elev ${hud.elevation}m` : ''}
            </div>
          </div>
        </div>

        {/* Camera / Lights / Indicators / Phone / Exit / Audio / Gyro quick toggle / Pause */}
        <div
          className="flex w-full sm:w-auto flex-nowrap items-center gap-1 overflow-x-auto sm:overflow-visible pb-0.5 sm:pb-0"
          style={{ opacity: Math.max(0.75, config.opacity), scrollbarWidth: 'none' }}
        >
          <ActionChip onClick={() => onTrigger('EXIT_VEH')} label="Exit vehicle to walk">
            🚶
          </ActionChip>
          {onOpenPhone && (
            <div className="relative">
              <ActionChip active={!!phoneAlert} onClick={onOpenPhone} label="Open smartphone jobs">
                📱
              </ActionChip>
              {phoneAlert && (
                <span className="pointer-events-none absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500 ring-2 ring-black" />
              )}
            </div>
          )}
          <ActionChip active={!!hud?.fpp} onClick={() => onTrigger('CAM_FPP')} label="FPP camera">
            FPP
          </ActionChip>
          {hud?.vehicleName === 'AUTO 2' && (
            <ActionChip active={!!hud?.pax} onClick={() => onTrigger('CAM_PAX')} label="Passenger FPP camera">
              PAX
            </ActionChip>
          )}
          <ActionChip active={!hud?.fpp && !hud?.pax && !hud?.cinematic} onClick={() => onTrigger('CAM_TPP')} label="Third-person camera">
            TPP
          </ActionChip>
          <ActionChip active={!!hud?.cinematic} onClick={() => onTrigger('CAM_CINE')} label="Cinematic camera">
            CIN
          </ActionChip>
          <ActionChip onClick={() => onTrigger('CAM_RESET')} label="Reset camera view">
            360°
          </ActionChip>
          {onConfigChange && (
            <ActionChip
              active={config.steeringMode === 'gyro'}
              onClick={() => {
                const order: SteeringMode[] = ['buttons', 'wheel', 'gyro']
                const next = order[(order.indexOf(config.steeringMode) + 1) % order.length]
                onConfigChange({ ...config, steeringMode: next })
              }}
              label="Switch steering mode"
            >
              {config.steeringMode === 'gyro' ? 'GYRO' : config.steeringMode === 'wheel' ? 'WHL' : 'BTN'}
            </ActionChip>
          )}
          <ActionChip active={!!hud?.lights} onClick={() => onTrigger('KeyL')} label="Headlights">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M12 4a6 6 0 0 0-3 11.2V17a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1.8A6 6 0 0 0 12 4Z" />
              <line x1="9" y1="21" x2="15" y2="21" />
            </svg>
          </ActionChip>
          <ActionChip active={hud?.blink === 'KeyQ' || hud?.blink === 'Hazard'} onClick={() => onTrigger('KeyQ')} label="Left indicator">
            ◀
          </ActionChip>
          <ActionChip active={hud?.blink === 'Hazard'} onClick={() => onTrigger('KeyX')} label="Hazard lights">
            ⚠
          </ActionChip>
          <ActionChip active={hud?.blink === 'KeyE' || hud?.blink === 'Hazard'} onClick={() => onTrigger('KeyE')} label="Right indicator">
            ▶
          </ActionChip>
          <ActionChip active={!muted} onClick={onToggleMute} label={muted ? 'Unmute audio' : 'Mute audio'}>
            {muted ? '🔇' : '🔊'}
          </ActionChip>
          <ActionChip onClick={onPause} label="Pause menu">
            ❚❚
          </ActionChip>
        </div>
      </div>

      {/* Status message banner */}
      {hud?.message && (
        <div
          className="pointer-events-none fixed left-1/2 top-[186px] sm:top-16 max-w-[90vw] -translate-x-1/2 truncate rounded-lg bg-black/75 px-3 py-1 text-center text-[11px] sm:text-xs font-semibold text-amber-300"
          style={{ marginTop: 'env(safe-area-inset-top)' }}
        >
          {hud.message}
        </div>
      )}

      {/* Note: True 3D driver-seat cockpit (steering wheel, animated hands, live gauges, GPS screen, wipers & real reflected mirrors) is rendered in Three.js via FppCockpit.tsx */}

      {/* LEFT SIDE: Steering Buttons OR Virtual Wheel OR Gyroscope Indicator (+ fallback buttons) */}
      <div
        className="pointer-events-auto fixed flex flex-col items-start"
        style={{
          left: `calc(${edgePx}px + env(safe-area-inset-left))`,
          bottom: `calc(${bottomPx}px + env(safe-area-inset-bottom))`,
          gap: 8,
          opacity: config.opacity,
        }}
      >
        {config.steeringMode === 'gyro' && (
          <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2 max-w-[104px] sm:max-w-none rounded-xl border border-amber-400/50 bg-black/60 sm:bg-black/55 px-2 sm:px-2.5 py-1.5 text-center sm:text-left text-white shadow">
            <svg viewBox="0 0 36 24" className="h-4 w-6 sm:h-5 sm:w-7 shrink-0 transition-transform duration-75" style={{ transform: `rotate(${gyroDeg}deg)` }}>
              <rect x="2" y="4" width="32" height="16" rx="4" fill="none" stroke="#fbbf24" strokeWidth="2.5" />
              <line x1="18" y1="8" x2="18" y2="16" stroke="#22d3ee" strokeWidth="2" />
            </svg>
            <div className="text-[9px] sm:text-[10px] leading-tight">
              <div className="font-bold text-amber-300">{gyroAvailable ? (isPhone ? 'Gyro On' : 'Gyro Active') : 'No Gyro'}</div>
              <button type="button" onClick={calibrateGyro} className="underline opacity-90">
                {isPhone ? 'Calibrate' : 'Calibrate Center'}
              </button>
            </div>
          </div>
        )}

        <div className="flex items-end" style={{ gap }}>
          {config.steeringMode === 'wheel' ? (
            <VirtualSteeringWheel
              steerWheel={steerWheel}
              size={wheelSize}
              opacity={config.opacity}
              sensitivity={config.steeringSensitivity ?? 1.0}
            />
          ) : (
            (config.steeringMode === 'buttons' || !gyroAvailable) && (
              <>
                <SteeringArrowButton
                  dir="left"
                  steerWheel={steerWheel}
                  sensitivity={config.steeringSensitivity ?? 1.0}
                  size={arrowSize}
                  label="Steer Left"
                />
                <SteeringArrowButton
                  dir="right"
                  steerWheel={steerWheel}
                  sensitivity={config.steeringSensitivity ?? 1.0}
                  size={arrowSize}
                  label="Steer Right"
                />
              </>
            )
          )}
        </div>
      </div>

      {/* RIGHT SIDE: Accelerator, Brake, Reverse, Handbrake, Horn */}
      <div
        className="pointer-events-auto fixed flex flex-col items-end"
        style={{
          right: `calc(${edgePx}px + env(safe-area-inset-right))`,
          bottom: `calc(${bottomPx}px + env(safe-area-inset-bottom))`,
          gap,
          opacity: config.opacity,
        }}
      >
        <div className="flex items-center" style={{ gap }}>
          <button
            type="button"
            aria-label="Horn"
            onPointerDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onTrigger('KeyH')
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="touch-control flex flex-col items-center justify-center rounded-full border border-amber-300/60 bg-black/45 text-amber-300 shadow-lg active:scale-95 active:bg-amber-400 active:text-black"
            style={{ width: unit * 0.88, height: unit * 0.88 }}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1">
              <path d="M11 5 6 9H3v6h3l5 4V5Z" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M18.5 5.5a9 9 0 0 1 0 13" />
            </svg>
            <span className="text-[8px] font-bold uppercase">Horn</span>
          </button>

          <HoldPad
            code="Space"
            keys={keys}
            label="P"
            sublabel="Handbrake"
            className="rounded-full border-red-400/60 bg-black/50 text-red-300 shadow-lg"
            style={{ width: unit * 0.94, height: unit * 0.94 }}
          />
        </div>

        <div className="flex items-end" style={{ gap }}>
          <HoldPad
            code="KeyS"
            keys={keys}
            label="R"
            sublabel="Reverse"
            className="border-sky-300/50 bg-black/45 text-sky-200 shadow-lg"
            style={{ width: unit * 0.95, height: unit * 0.98 }}
          />

          <HoldPad
            code="Brake"
            keys={keys}
            label="■"
            sublabel="Brake"
            className="border-rose-400/65 bg-rose-950/60 text-rose-100 shadow-lg"
            style={{ width: unit * 1.05, height: unit * 1.12 }}
          />

          <HoldPad
            code="KeyW"
            keys={keys}
            label="▲"
            sublabel="Gas"
            className="border-emerald-300/75 bg-emerald-900/65 text-emerald-100 shadow-lg"
            style={{ width: unit * 1.12, height: unit * 1.5 }}
          />
        </div>
      </div>
    </div>
  )
}

/** Customization panel for steering mode (Buttons / Wheel / Gyro), sensitivity, size, opacity, and position. */
export function ControlCustomization({
  config,
  onChange,
  onReset,
}: {
  config: ControlConfig
  onChange: (next: ControlConfig) => void
  onReset: () => void
}) {
  return (
    <div className="space-y-3 rounded-xl border border-white/15 bg-black/30 p-3 text-left text-xs text-white">
      <div>
        <div className="mb-1.5 font-bold uppercase tracking-wide text-amber-300">Steering Mode</div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['buttons', 'wheel', 'gyro'] as SteeringMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...config, steeringMode: mode })}
              className={`rounded-lg px-2 py-2 font-bold ${
                config.steeringMode === mode ? 'bg-amber-400 text-black' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {mode === 'buttons' ? 'Buttons' : mode === 'wheel' ? 'Wheel' : 'Gyro Tilt'}
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <div className="mb-1 flex justify-between font-semibold">
          <span>Steering Sensitivity</span>
          <span className="text-amber-300">{(config.steeringSensitivity ?? 1.0).toFixed(1)}×</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={2.0}
          step={0.1}
          value={config.steeringSensitivity ?? 1.0}
          onChange={(e) => onChange({ ...config, steeringSensitivity: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />
      </label>

      {config.steeringMode === 'gyro' && (
        <label className="block">
          <div className="mb-1 flex justify-between font-semibold">
            <span>Gyro Sensitivity</span>
            <span className="text-amber-300">{config.gyroSensitivity.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.1}
            value={config.gyroSensitivity}
            onChange={(e) => onChange({ ...config, gyroSensitivity: Number(e.target.value) })}
            className="w-full accent-amber-400"
          />
        </label>
      )}

      <label className="block">
        <div className="mb-1 flex justify-between font-semibold">
          <span>Button Size</span>
          <span className="text-amber-300">{Math.round(config.scale * 100)}%</span>
        </div>
        <input
          type="range"
          min={0.7}
          max={1.35}
          step={0.05}
          value={config.scale}
          onChange={(e) => onChange({ ...config, scale: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />
      </label>

      <label className="block">
        <div className="mb-1 flex justify-between font-semibold">
          <span>Opacity</span>
          <span className="text-amber-300">{Math.round(config.opacity * 100)}%</span>
        </div>
        <input
          type="range"
          min={0.35}
          max={0.95}
          step={0.05}
          value={config.opacity}
          onChange={(e) => onChange({ ...config, opacity: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />
      </label>

      <label className="block">
        <div className="mb-1 flex justify-between font-semibold">
          <span>Side Position</span>
          <span className="text-amber-300">{config.edgeOffset}px</span>
        </div>
        <input
          type="range"
          min={8}
          max={64}
          step={2}
          value={config.edgeOffset}
          onChange={(e) => onChange({ ...config, edgeOffset: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />
      </label>

      <label className="block">
        <div className="mb-1 flex justify-between font-semibold">
          <span>Bottom Height</span>
          <span className="text-amber-300">{config.bottomOffset}px</span>
        </div>
        <input
          type="range"
          min={8}
          max={64}
          step={2}
          value={config.bottomOffset}
          onChange={(e) => onChange({ ...config, bottomOffset: Number(e.target.value) })}
          className="w-full accent-amber-400"
        />
      </label>

      <label className="flex items-center justify-between gap-2 pt-1 font-semibold">
        <span>Show Touch Controls on Desktop</span>
        <input
          type="checkbox"
          checked={config.showOnDesktop}
          onChange={(e) => onChange({ ...config, showOnDesktop: e.target.checked })}
          className="h-4 w-4 accent-amber-400"
        />
      </label>

      <button
        type="button"
        onClick={onReset}
        className="w-full rounded-lg bg-white/15 py-1.5 font-bold text-white hover:bg-white/25"
      >
        Reset Controls to Default
      </button>
    </div>
  )
}
