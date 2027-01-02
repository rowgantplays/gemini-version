/**
 * Compact GTA-Style Kill Feed HUD — Confirmed Eliminations Only
 *
 * Displays strictly `Actor Name → Target Name` (e.g. `Player → Raju`,
 * `SI Ravi Gowda → Player`, `NPC Kiran → NPC Manju`).
 * Zero hit/damage/arrest/fake entries.
 */
import { useEffect, useState } from 'react'
import { type KillFeedEntry, subscribeEliminationFeed } from '../modules/killFeed'

export function KillFeedHud({
  enabled = true,
  compact = false,
  style,
}: {
  enabled?: boolean
  compact?: boolean
  style?: React.CSSProperties
}) {
  const [entries, setEntries] = useState<KillFeedEntry[]>([])

  useEffect(() => {
    if (!enabled) {
      setEntries([])
      return
    }
    const unsub = subscribeEliminationFeed(setEntries)
    const timer = window.setInterval(() => {
      setEntries((prev) => {
        const now = Date.now()
        const next = prev.filter((e) => now - e.createdAt < 7500)
        return next.length === prev.length ? prev : next
      })
    }, 800)
    return () => {
      unsub()
      window.clearInterval(timer)
    }
  }, [enabled])

  if (!enabled || entries.length === 0) return null

  return (
    <div
      style={style}
      data-hud-control="killFeed"
      className={`pointer-events-none z-[18] flex flex-col items-end gap-1 ${
        style
          ? compact
            ? 'max-w-[200px]'
            : 'max-w-[230px]'
          : compact
            ? 'fixed right-2.5 top-20 max-w-[235px]'
            : 'fixed right-2.5 top-24 max-w-[260px] sm:max-w-[290px]'
      }`}
      aria-live="polite"
    >
      {entries.map((entry) => {
        const isPlayerKill = entry.actor === 'Player'
        const isPlayerDeath = entry.target === 'Player'
        const bar = isPlayerDeath
          ? 'border-l-rose-500'
          : isPlayerKill
            ? 'border-l-amber-400'
            : 'border-l-sky-400'
        return (
          <div
            key={entry.id}
            className={`w-full rounded-r-md border border-white/10 border-l-2 ${bar} bg-slate-950/78 px-2.5 py-1 text-[10px] leading-tight shadow-lg backdrop-blur-sm`}
          >
            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
              <span className={`truncate font-black ${isPlayerKill ? 'text-amber-300' : 'text-white/95'}`}>
                {entry.actor}
              </span>
              <span className="shrink-0 text-[11px] font-black text-rose-400">→</span>
              <span className={`truncate font-bold ${isPlayerDeath ? 'text-rose-300' : 'text-slate-100'}`}>
                {entry.target}
              </span>
            </div>
            {entry.detail ? (
              <div className="mt-0.5 truncate text-right text-[8.5px] font-semibold uppercase tracking-wide text-white/55">
                {entry.detail}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
