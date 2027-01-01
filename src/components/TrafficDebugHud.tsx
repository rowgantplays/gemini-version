import { useEffect, useState } from 'react'
import { osmWorld, type OsmTrafficStats } from '../modules/osmWorldState'

/**
 * Temporary compact developer diagnostics overlay showing live AI traffic,
 * nearby visibility, moving vehicles, pedestrians, parked vehicles, model load
 * status, frame ticks, and any caught runtime errors.
 */
export function TrafficDebugHud({
  aiTrafficEnabled,
  onEnableTraffic,
}: {
  aiTrafficEnabled: boolean
  onEnableTraffic?: () => void
}) {
  const [snap, setSnap] = useState<OsmTrafficStats>(() => ({ ...osmWorld.trafficStats }))
  const [expanded, setExpanded] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 640 : true))

  useEffect(() => {
    const id = window.setInterval(() => {
      setSnap({
        ...osmWorld.trafficStats,
        enabled: aiTrafficEnabled,
        playerX: osmWorld.playerX,
        playerZ: osmWorld.playerZ,
      })
    }, 500)
    return () => window.clearInterval(id)
  }, [aiTrafficEnabled])

  const statusColor =
    snap.status === 'Active' && snap.activeCount > 0
      ? 'bg-emerald-500 text-slate-950'
      : snap.status === 'Disabled'
        ? 'bg-amber-400 text-slate-950'
        : snap.status === 'Error' || snap.lastError || snap.pedError || snap.parkedError
          ? 'bg-rose-500 text-white'
          : 'bg-sky-400 text-slate-950'

  const anyError = snap.lastError || snap.pedError || snap.parkedError

  return (
    <div
      className="fixed left-2 bottom-[148px] sm:left-auto sm:bottom-auto sm:right-2.5 sm:top-[60px] z-20 max-w-[205px] sm:max-w-[225px] select-none rounded-lg border border-white/20 bg-slate-950/88 font-mono text-[9px] sm:text-[10px] leading-snug text-white shadow-xl"
      style={{
        marginTop: 'env(safe-area-inset-top)',
        marginRight: 'env(safe-area-inset-right)',
        marginLeft: 'env(safe-area-inset-left)',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left"
      >
        <span className="flex items-center gap-1.5 font-bold">
          <span className={`rounded px-1 py-0.5 text-[8px] font-extrabold uppercase tracking-wide ${statusColor}`}>
            {snap.status}
          </span>
          <span>
            AI {snap.activeCount}/{snap.targetCount}
          </span>
        </span>
        <span className="text-[9px] text-slate-300">{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div className="space-y-0.5 border-t border-white/15 px-2 py-1.5 text-[9px] text-slate-200">
          <div className="flex justify-between gap-2">
            <span>Near &lt;180m: <b className="text-emerald-300">{snap.visibleCount}</b></span>
            <span>Moving: <b className="text-amber-300">{snap.movingCount}</b></span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Peds: <b className="text-sky-300">{snap.pedCount}</b> ({snap.pedNearCount} near)</span>
            <span>Stop: <b>{snap.busStopWaiters}</b></span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Parked: <b className="text-violet-300">{snap.parkedCount}</b></span>
            <span>Tick: <b>{snap.frameTicks}</b></span>
          </div>
          <div className="flex justify-between gap-2 text-slate-300">
            <span>GLB {snap.loadedGlbModels} · FB {snap.fallbackModels}</span>
            <span>Sp {snap.spawnedTotal} · Fail {snap.failedSpawns}</span>
          </div>
          <div className="text-[8px] text-slate-400">
            Pos ({Math.round(snap.playerX)}, {Math.round(snap.playerZ)}) · Cor {snap.corridorCount} · GErr {snap.failedGlbModels}
          </div>
          {!aiTrafficEnabled && onEnableTraffic && (
            <button
              type="button"
              onClick={onEnableTraffic}
              className="mt-1 w-full rounded bg-emerald-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-950"
            >
              ENABLE AI TRAFFIC
            </button>
          )}
          {anyError && (
            <div className="mt-0.5 break-words rounded bg-rose-950/90 px-1 py-0.5 text-[8px] text-rose-200">
              Err: {anyError}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
