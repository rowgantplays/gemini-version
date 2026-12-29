import { useEffect, useState } from 'react'
import { TOW_ANIMATION_MS, type RecoveryReason } from '../modules/vehicleRecovery'

export function TowTruckIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Cab + flatbed + hook */}
      <path d="M2 16h12V9H5l-3 4v3Z" />
      <path d="M14 16h7v-3h-5l2-4" />
      <path d="M18 9l3-3" />
      <circle cx="21" cy="6" r="1" />
      <circle cx="6.5" cy="17.5" r="2" />
      <circle cx="17.5" cy="17.5" r="2" />
    </svg>
  )
}

export interface TowConfirmModalProps {
  open: boolean
  vehicleName: string
  reason: RecoveryReason
  reasonLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export function TowConfirmModal({
  open,
  vehicleName,
  reason,
  reasonLabel,
  onConfirm,
  onCancel,
}: TowConfirmModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  const isCritical = reason === 'in_water' || reason === 'overturned' || reason === 'out_of_bounds' || reason === 'trapped'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tow-modal-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-amber-400/40 bg-slate-950/96 p-5 text-white shadow-2xl">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              isCritical
                ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                : 'border-amber-400/50 bg-amber-400/15 text-amber-300'
            }`}
          >
            <TowTruckIcon className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h2 id="tow-modal-title" className="text-lg font-black text-amber-300">
              Recover vehicle?
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              {reasonLabel}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-slate-900/80 p-3 text-xs text-slate-200 space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Vehicle</span>
            <span className="font-bold text-white truncate">{vehicleName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Destination</span>
            <span className="font-semibold text-emerald-300">Nearest safe Bengaluru road</span>
          </div>
          <p className="pt-1 text-[11px] leading-relaxed text-slate-400">
            Your vehicle, active trip, fuel, and career progress are kept intact. You will be placed upright facing the road direction.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-white/15 bg-white/8 px-4 text-xs font-bold text-slate-200 transition hover:bg-white/15"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-black text-slate-950 shadow-lg shadow-amber-400/20 transition hover:bg-amber-300 active:scale-[0.98]"
          >
            <TowTruckIcon className="h-4 w-4" />
            Tow Now
          </button>
        </div>
      </div>
    </div>
  )
}

export function TowingTransitionOverlay({ active, vehicleName }: { active: boolean; vehicleName: string }) {
  const [pct, setPct] = useState(0)

  useEffect(() => {
    if (!active) {
      setPct(0)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / TOW_ANIMATION_MS)
      setPct(Math.round(p * 100))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active])

  if (!active) return null

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-slate-950/90 p-6 text-white backdrop-blur-md"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-xs space-y-4 text-center">
        <div className="relative mx-auto h-16 w-full overflow-hidden rounded-xl border border-amber-400/30 bg-slate-900/90">
          {/* Dashed road markings */}
          <div className="absolute inset-x-0 bottom-3 border-t-2 border-dashed border-white/25" />
          {/* Sliding tow truck */}
          <div
            className="absolute bottom-4 flex items-center gap-1 text-amber-300 transition-transform duration-75"
            style={{ left: `calc(${Math.min(82, Math.max(4, pct * 0.78))}%)` }}
          >
            <TowTruckIcon className="h-8 w-8 drop-shadow" />
          </div>
        </div>

        <div>
          <div className="text-base font-black text-amber-300">Towing {vehicleName}…</div>
          <p className="mt-1 text-xs text-slate-300">
            Moving upright onto the nearest safe drivable road
          </p>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-75"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  )
}
