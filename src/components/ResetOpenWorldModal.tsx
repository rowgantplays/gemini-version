import type { CompletedCitySnapshot } from '../modules/publishedWorld'

export function ResetOpenWorldModal({
  published,
  backups,
  onConfirmReset,
  onRestoreBackupToLive,
  onClose,
}: {
  published: CompletedCitySnapshot
  backups: CompletedCitySnapshot[]
  onConfirmReset: () => void
  onRestoreBackupToLive: (backup: CompletedCitySnapshot) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-sky-400/45 bg-slate-950 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-sky-950/50 px-5 py-3.5">
          <div>
            <h2 className="text-base font-black tracking-wide text-sky-300">
              Reset Open World to Completed City
            </h2>
            <p className="text-[11px] text-slate-300">
              Restore the latest published city cleanly without losing your progress.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-bold hover:bg-white/15"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-xs">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
              Target Published City
            </div>
            <div className="mt-1 text-sm font-black text-white">
              v{published.version} · {published.label}
            </div>
            <div className="mt-1 text-[11px] text-slate-300">
              Published {new Date(published.publishedAt).toLocaleString()}
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="rounded bg-white/10 px-2 py-0.5 text-slate-100">{published.buildingCount} buildings</span>
              <span className="rounded bg-white/10 px-2 py-0.5 text-slate-100">{published.roadCount} roads</span>
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300">{published.signalCount} signals</span>
              {published.bridgeCount > 0 && (
                <span className="rounded bg-sky-500/20 px-2 py-0.5 text-sky-300">{published.bridgeCount} bridges</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2.5 text-[11px] leading-relaxed text-emerald-200">
            <strong>Safe Restore:</strong> A safety backup of your current Open World state is saved first. Roads, buildings, bridges, signals, collision boxes, and AI navigation are synchronized together.
            <br />
            <strong>Always Preserved:</strong> Player profile, wallet balance, vehicles, garage upgrades, achievements, and statistics.
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-bold hover:bg-white/15"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirmReset()
                onClose()
              }}
              className="flex-[1.5] rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:bg-sky-400"
            >
              Reset to Completed City (v{published.version})
            </button>
          </div>

          {backups.length > 0 && (
            <div className="space-y-1.5 border-t border-white/10 pt-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Or Restore an Earlier Published Backup
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                {backups.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      onRestoreBackupToLive(b)
                      onClose()
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-left hover:bg-white/10"
                  >
                    <span className="truncate font-semibold text-slate-200">
                      v{b.version} · {b.label}
                    </span>
                    <span className="shrink-0 text-[10px] font-bold text-sky-300">Restore</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
