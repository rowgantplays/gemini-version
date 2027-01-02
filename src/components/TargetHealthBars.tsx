/**
 * Floating World-Space NPC & Police Health Bars
 *
 * Shows a health bar above an NPC or police officer ONLY after the player hits/damages
 * that target. Hides automatically when the target is eliminated, when the player moves
 * away (>45m), or after 6.5s without further hits. Zero permanent labels across the city.
 */
import { useEffect, useState } from 'react'
import { type ActiveHealthBar, trafficBus } from '../modules/trafficBus'

const MAX_SHOW_AGE_MS = 6500

export function TargetHealthBars({ enabled = true }: { enabled?: boolean }) {
  const [bars, setBars] = useState<ActiveHealthBar[]>([])

  useEffect(() => {
    if (!enabled) {
      setBars([])
      return
    }
    let raf = 0
    let lastPush = 0
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop)
      if (ts - lastPush < 45) return // ~22Hz ultra-lightweight mobile update
      lastPush = ts
      const now = Date.now()
      const src = trafficBus.activeHealthBars
      const next = src.filter(
        (b) => b.hp > 0 && b.dist <= 45 && now - b.lastHitAt < MAX_SHOW_AGE_MS && b.screenX >= -40 && b.screenX <= window.innerWidth + 40 && b.screenY >= -40 && b.screenY <= window.innerHeight + 40,
      )
      setBars((prev) => {
        if (prev.length === 0 && next.length === 0) return prev
        return next.map((b) => ({ ...b }))
      })
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [enabled])

  if (!enabled || bars.length === 0) return null

  return (
    <div className="pointer-events-none fixed inset-0 z-[17] overflow-hidden" aria-hidden="true">
      {bars.map((b) => {
        const pct = Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100))
        const isPolice = b.kind === 'officer'
        const barCol =
          pct <= 30 ? 'bg-rose-500' : pct <= 60 ? 'bg-amber-400' : isPolice ? 'bg-sky-400' : 'bg-emerald-400'
        return (
          <div
            key={b.id}
            style={{
              transform: `translate(${Math.round(b.screenX)}px, ${Math.round(b.screenY)}px) translate(-50%, -100%)`,
            }}
            className="absolute left-0 top-0 w-24 rounded-md border border-white/25 bg-slate-950/82 px-1.5 py-0.5 shadow-lg backdrop-blur-[2px]"
          >
            <div className="flex items-center justify-between gap-1 text-[8.5px] font-black leading-tight text-white">
              <span className="truncate">{b.name}</span>
              <span className="shrink-0 font-mono text-[8px] text-white/80">{Math.ceil(b.hp)}</span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-black/75">
              <div
                className={`h-full rounded-full transition-all duration-100 ${barCol}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
