/**
 * Dedicated Offline Statistics, Multi-Profile Save Manager & Backup Dashboard.
 * Works completely offline via IndexedDB with zero internet or account required.
 */

import { useRef, useState } from 'react'
import type { PlayerIdentityRecord } from '../modules/contracts'
import {
  OFFLINE_ACHIEVEMENTS,
  isIndexedDbAvailable,
  type OfflineStatsRecord,
} from '../modules/offlineDb'

type Tab = 'driving' | 'career' | 'finance' | 'world' | 'profiles'

function StatCard({ label, value, accent = 'text-white' }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`mt-0.5 text-lg font-black ${accent}`}>{value}</div>
    </div>
  )
}

export function StatsDashboardModal({
  stats,
  activeProfile,
  profiles,
  walletBalance,
  onClose,
  onCreateProfile,
  onSwitchProfile,
  onDeleteProfile,
  onExportBackup,
  onImportBackup,
}: {
  stats: OfflineStatsRecord
  activeProfile: PlayerIdentityRecord | null
  profiles: PlayerIdentityRecord[]
  walletBalance: number
  onClose: () => void
  onCreateProfile: (name: string) => void
  onSwitchProfile: (playerId: string) => void
  onDeleteProfile: (playerId: string) => void
  onExportBackup: () => void
  onImportBackup: (jsonText: string) => Promise<string>
}) {
  const [tab, setTab] = useState<Tab>('driving')
  const [newName, setNewName] = useState('')
  const [backupMsg, setBackupMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const distKm = (stats.driving.totalDistanceM / 1000).toFixed(2)
  const driveMins = Math.floor(stats.driving.totalDrivingSec / 60)
  const driveSecs = Math.floor(stats.driving.totalDrivingSec % 60)
  const playMins = Math.floor(stats.world.playtimeSec / 60)
  const vehiclesDrivenCount = Object.keys(stats.driving.vehiclesDriven).length
  const totalTrips =
    stats.career.autoTrips +
    stats.career.bikeTaxiTrips +
    stats.career.taxiTrips +
    stats.career.busTrips +
    stats.career.foodDeliveries

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const resMsg = await onImportBackup(text)
    setBackupMsg(resMsg)
    e.target.value = ''
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-slate-950/95 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-emerald-950/80 px-4 py-3">
          <div>
            <h2 className="text-lg font-black text-amber-400">Offline Statistics & Profiles</h2>
            <p className="text-[11px] text-emerald-100/80">
              {activeProfile?.displayName ?? 'Local Driver'} · {isIndexedDbAvailable() ? 'IndexedDB Persistent' : 'Local Fallback'} · Zero internet needed
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/10 px-2.5 py-1 text-sm font-bold text-white hover:bg-white/20"
          >
            ✕
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex gap-1 overflow-x-auto border-b border-white/10 bg-black/40 px-3 py-2">
          {(
            [
              ['driving', 'Driving'],
              ['career', 'Career'],
              ['finance', 'Finance'],
              ['world', 'World & Awards'],
              ['profiles', 'Profiles & Backup'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === id ? 'bg-amber-400 text-black' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'driving' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <StatCard label="Total Distance" value={`${distKm} km`} accent="text-cyan-300" />
                <StatCard label="Driving Time" value={`${driveMins}m ${driveSecs}s`} />
                <StatCard label="Max Speed" value={`${Math.round(stats.driving.maxSpeedKmh)} km/h`} accent="text-amber-300" />
                <StatCard label="Avg Speed" value={`${stats.driving.avgSpeedKmh.toFixed(1)} km/h`} />
                <StatCard label="Vehicles Driven" value={vehiclesDrivenCount} accent="text-emerald-300" />
                <StatCard label="Collisions" value={stats.driving.collisionsCount} />
                <StatCard label="Serious Accidents" value={stats.driving.accidentsCount} accent="text-rose-400" />
                <StatCard label="Damage Caused" value={`${Math.round(stats.driving.damageCaused)}%`} accent="text-orange-300" />
                <StatCard label="Damage Received" value={`${Math.round(stats.driving.damageReceived)}%`} accent="text-rose-300" />
              </div>
              {vehiclesDrivenCount > 0 && (
                <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="mb-1.5 text-xs font-bold text-amber-300">Vehicle Usage Breakdown</div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(stats.driving.vehiclesDriven).map(([vid, count]) => (
                      <span key={vid} className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold">
                        {vid}: {count}×
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'career' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <StatCard label="Bike Taxi Trips" value={stats.career.bikeTaxiTrips} accent="text-cyan-300" />
              <StatCard label="Auto Trips" value={stats.career.autoTrips} accent="text-amber-300" />
              <StatCard label="Taxi Trips" value={stats.career.taxiTrips} accent="text-sky-300" />
              <StatCard label="Bus Trips" value={stats.career.busTrips} accent="text-indigo-300" />
              <StatCard label="Food Deliveries" value={stats.career.foodDeliveries} accent="text-orange-300" />
              <StatCard label="Total Completed" value={totalTrips} accent="text-emerald-300" />
              <StatCard label="Passengers Carried" value={stats.career.passengersTransported} />
              <StatCard label="Successful Deliveries" value={stats.career.successfulDeliveries} />
              <StatCard label="Customer Rating" value={`★ ${stats.career.ratingAvg.toFixed(1)}`} accent="text-amber-300" />
            </div>
          )}

          {tab === 'finance' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCard label="Wallet Balance" value={`₹${walletBalance}`} accent="text-emerald-300" />
                <StatCard label="Total Earnings" value={`₹${stats.finance.totalEarnings}`} accent="text-amber-300" />
                <StatCard label="Daily Earnings" value={`₹${stats.finance.dailyEarnings}`} accent="text-cyan-300" />
                <StatCard
                  label="Net Profit"
                  value={`${stats.finance.netProfit >= 0 ? '' : '-'}₹${Math.abs(stats.finance.netProfit)}`}
                  accent={stats.finance.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}
                />
                <StatCard label="Fuel Expenses" value={`₹${stats.finance.fuelExpenses}`} accent="text-orange-300" />
                <StatCard label="Repair & Tow" value={`₹${stats.finance.repairExpenses}`} accent="text-rose-300" />
                <StatCard label="Purchases & Upgrades" value={`₹${stats.finance.vehiclePurchases}`} accent="text-purple-300" />
                <StatCard label="Ledger Entries" value={stats.finance.transactions.length} />
              </div>

              <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                <div className="mb-2 text-xs font-bold text-amber-300">Recent Transactions</div>
                {stats.finance.transactions.length === 0 ? (
                  <p className="text-xs text-slate-400">No transactions recorded yet.</p>
                ) : (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {stats.finance.transactions.map((tx) => (
                      <div key={tx.txId} className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-1.5 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-white">{tx.description}</div>
                          <div className="text-[10px] text-slate-400">
                            {tx.txId} · {new Date(tx.timestamp).toLocaleTimeString()}
                          </div>
                        </div>
                        <span className={`shrink-0 pl-2 font-black ${tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tx.amount >= 0 ? `+₹${tx.amount}` : `-₹${Math.abs(tx.amount)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'world' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <StatCard label="Walking Distance" value={`${Math.round(stats.world.walkingDistanceM)} m`} accent="text-emerald-300" />
                <StatCard label="Shops Visited" value={stats.world.shopsVisited} accent="text-amber-300" />
                <StatCard label="Buildings Entered" value={stats.world.buildingsEntered} />
                <StatCard label="Missions Completed" value={stats.world.missionsCompleted} accent="text-cyan-300" />
                <StatCard label="Total Playtime" value={`${playMins} min`} />
                <StatCard label="Interactions" value={stats.world.characterInteractions} />
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="mb-2 text-xs font-bold text-amber-300">
                  Achievements ({stats.world.achievementsUnlocked.length}/{OFFLINE_ACHIEVEMENTS.length})
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {OFFLINE_ACHIEVEMENTS.map((a) => {
                    const done = stats.world.achievementsUnlocked.includes(a.id)
                    return (
                      <div
                        key={a.id}
                        className={`flex items-center gap-2.5 rounded-lg border p-2 ${
                          done ? 'border-amber-400/50 bg-amber-400/10' : 'border-white/10 bg-black/30 opacity-60'
                        }`}
                      >
                        <span className="text-xl">{a.icon}</span>
                        <div>
                          <div className="text-xs font-bold text-white">{a.title}</div>
                          <div className="text-[10px] text-slate-300">{a.desc}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'profiles' && (
            <div className="space-y-3">
              {/* Create new profile */}
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="mb-2 text-xs font-bold text-amber-300">Create Offline Profile</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Driver name (e.g. Karthik)"
                    maxLength={24}
                    className="flex-1 rounded-lg border border-white/20 bg-black/50 px-3 py-1.5 text-xs text-white placeholder-slate-400 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newName.trim()) return
                      onCreateProfile(newName.trim())
                      setNewName('')
                    }}
                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-black hover:bg-amber-300"
                  >
                    Create
                  </button>
                </div>
              </div>

              {/* Saved profiles list */}
              <div className="space-y-1.5">
                {profiles.map((p) => {
                  const isAct = p.playerId === activeProfile?.playerId
                  return (
                    <div
                      key={p.playerId}
                      className={`flex items-center justify-between rounded-xl border p-2.5 ${
                        isAct ? 'border-emerald-400/60 bg-emerald-950/60' : 'border-white/10 bg-white/5'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">
                          {p.displayName} {isAct && <span className="ml-1 text-[10px] text-emerald-300">(Active)</span>}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          ID: {p.playerId} · Callsign: {p.rpCallsign}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {!isAct && (
                          <button
                            type="button"
                            onClick={() => onSwitchProfile(p.playerId)}
                            className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-black"
                          >
                            Switch
                          </button>
                        )}
                        {profiles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteProfile(p.playerId)}
                            className="rounded-lg bg-rose-600/80 px-2 py-1 text-[11px] font-bold text-white"
                          >
                            Del
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Manual Backup Export & Restore */}
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="mb-1 text-xs font-bold text-amber-300">Manual Backup &amp; Restore</div>
                <p className="mb-2 text-[11px] text-slate-300">
                  All stats and saves auto-save offline in IndexedDB with checksum verification. Export JSON anytime to keep a safe backup.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onExportBackup()
                      setBackupMsg('Backup JSON downloaded.')
                    }}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-black hover:bg-emerald-400"
                  >
                    Download Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
                  >
                    Restore from JSON
                  </button>
                  <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={handleFileChange} />
                </div>
                {backupMsg && <p className="mt-2 text-xs font-semibold text-amber-300">{backupMsg}</p>}
              </div>

              {/* Future Multiplayer RP Readiness Summary */}
              <div className="rounded-xl border border-cyan-400/25 bg-cyan-950/25 p-3">
                <div className="mb-1 text-xs font-bold text-cyan-300">Multiplayer-Ready Architecture (Offline Mode Active)</div>
                <p className="text-[10px] leading-relaxed text-slate-300">
                  Systems isolated into independent modules with unique IDs (`plr_`, `veh_`, `tx_`, `ems_`): Identity, Character Sync, Vehicle OBB/CCD Physics, Traffic AI, Anti-Cheat Economy Validator, Jobs/Orgs, Inventory/Properties, Emergency Services, Statistics, and Chat/Voice Adapters.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
