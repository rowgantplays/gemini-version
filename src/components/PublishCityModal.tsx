import { useState } from 'react'
import type { CompletedCitySnapshot, PublishDiffSummary } from '../modules/publishedWorld'

export function PublishCityModal({
  published,
  diff,
  backups,
  onConfirmPublish,
  onRestoreBackupToLive,
  onLoadBackupToDraft,
  onClose,
}: {
  published: CompletedCitySnapshot
  diff: PublishDiffSummary
  backups: CompletedCitySnapshot[]
  onConfirmPublish: (label: string) => void
  onRestoreBackupToLive: (backup: CompletedCitySnapshot) => void
  onLoadBackupToDraft: (backup: CompletedCitySnapshot) => void
  onClose: () => void
}) {
  const [label, setLabel] = useState(`City Update v${published.version + 1}`)

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-emerald-400/45 bg-slate-950 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-emerald-950/50 px-5 py-3.5">
          <div>
            <h2 className="text-base font-black tracking-wide text-emerald-300">
              Sync / Publish City to Live Open World
            </h2>
            <p className="text-[11px] text-slate-300">
              Preview changes before updating the playable world. A backup is saved automatically.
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

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Builder Draft vs Published Open World Preview */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-amber-400/35 bg-amber-950/25 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Source · Builder Draft
              </div>
              <div className="mt-1.5 space-y-1 text-slate-200">
                <div>Buildings: <strong className="text-white">{diff.draftBuildings}</strong></div>
                <div>Roads: <strong className="text-white">{diff.draftRoads}</strong></div>
                <div>Signals: <strong className="text-emerald-300">{diff.draftSignals}</strong></div>
                <div>Bridges: <strong className="text-sky-300">{diff.draftBridges}</strong></div>
              </div>
            </div>

            <div className="rounded-xl border border-sky-400/35 bg-sky-950/25 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                Current Live World (v{published.version})
              </div>
              <div className="mt-1.5 space-y-1 text-slate-200">
                <div>Buildings: <strong className="text-white">{diff.publishedBuildings}</strong></div>
                <div>Roads: <strong className="text-white">{diff.publishedRoads}</strong></div>
                <div>Signals: <strong className="text-emerald-300">{published.signalCount}</strong></div>
                <div>Pop / Jobs: <strong className="text-white">{published.population} / {published.jobs}</strong></div>
              </div>
            </div>
          </div>

          {/* Change Summary Chips */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="mb-2 font-bold text-slate-200">Change Preview</div>
            {!diff.hasChanges ? (
              <div className="text-slate-400">
                Your Builder Draft matches the current Live Open World. Publishing will still save a fresh backup snapshot.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="rounded-md bg-emerald-500/20 px-2 py-1 text-emerald-300">
                  +{diff.addedBuildings} buildings
                </span>
                <span className="rounded-md bg-rose-500/20 px-2 py-1 text-rose-300">
                  -{diff.removedBuildings} buildings
                </span>
                <span className="rounded-md bg-amber-500/20 px-2 py-1 text-amber-200">
                  ~{diff.modifiedBuildings} modified
                </span>
                <span className="rounded-md bg-sky-500/20 px-2 py-1 text-sky-300">
                  +{diff.addedRoads} / -{diff.removedRoads} roads
                </span>
                <span className="rounded-md bg-indigo-500/20 px-2 py-1 text-indigo-200">
                  Pop {diff.populationDelta >= 0 ? '+' : ''}{diff.populationDelta}
                </span>
                <span className="rounded-md bg-teal-500/20 px-2 py-1 text-teal-200">
                  Jobs {diff.jobsDelta >= 0 ? '+' : ''}{diff.jobsDelta}
                </span>
              </div>
            )}
          </div>

          {diff.disconnectedBridges > 0 && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-950/40 px-3 py-2 text-[11px] font-semibold text-amber-200">
              Warning: {diff.disconnectedBridges} bridge segment(s) are not connected to dry land on both sides. AI traffic will pause at those bridge approaches until connected.
            </div>
          )}

          {/* Release Label */}
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-300">Version Label (saved in backups)</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={48}
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-emerald-400"
              placeholder="e.g. East Tech Park & Ring Road"
            />
          </label>

          {/* Safe Sync Explanation */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/25 px-3 py-2 text-[11px] text-emerald-200">
            Publishing atomically updates roads, buildings, bridges, adaptive traffic signals, collision boxes, and AI navigation in Live Open World. Your current live city (v{published.version}) is archived as a backup. Player money, vehicles, profile, and stats are never affected.
          </div>

          {/* Publish Confirmation */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/15"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirmPublish(label)
                onClose()
              }}
              className="flex-[1.6] rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/30 hover:bg-emerald-400"
            >
              ✓ Confirm &amp; Publish to Live World
            </button>
          </div>

          {/* Version Backups History */}
          {backups.length > 0 && (
            <div className="space-y-2 border-t border-white/10 pt-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Previous Completed-World Backups ({backups.length})
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {backups.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-100">
                        v{b.version} · {b.label}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {new Date(b.publishedAt).toLocaleString()} · {b.buildingCount} bldg · {b.roadCount} roads · {b.signalCount} signals
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadBackupToDraft(b)
                          onClose()
                        }}
                        className="rounded-md bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35"
                      >
                        Load to Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreBackupToLive(b)
                          onClose()
                        }}
                        className="rounded-md bg-sky-500/20 px-2 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
                      >
                        Restore Live
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
