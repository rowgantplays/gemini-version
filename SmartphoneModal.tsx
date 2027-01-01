import { useEffect, useMemo, useState } from 'react'
import { MapView, type P } from './gps'
import {
  BUS_ROUTES,
  buildBusDispatchJob,
  filterOffersForVehicle,
  generateFoodOrders,
  generateRideOffers,
  getDriverLevel,
  getNextBusArrivalSec,
  type ActiveDispatchJob,
  type DispatchOffer,
  type DispatchSave,
} from './jobsSystem'
import {
  buildSimulatedQrMatrix,
  getStatementSummary,
  type BankWalletState,
} from './src/modules/bankWallet'
import { formatInr } from './src/modules/fareSystem'
import type { VehicleCategory } from './catalog'

type PhoneTab = 'rides' | 'food' | 'bus' | 'bank' | 'wallet'

function formatEta(sec: number): string {
  if (sec <= 8) return 'Arriving'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

function formatDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`
}

function MiniUpiQr({ payload, size = 128 }: { payload: string; size?: number }) {
  const grid = useMemo(() => buildSimulatedQrMatrix(payload, 21), [payload])
  const cell = size / grid.length
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="rounded-lg border-4 border-white bg-white shadow"
      role="img"
      aria-label="Simulated UPI QR code"
    >
      <rect width={size} height={size} fill="#ffffff" />
      {grid.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect key={`${r}-${c}`} x={c * cell} y={r * cell} width={cell + 0.2} height={cell + 0.2} fill="#0f172a" />
          ) : null,
        ),
      )}
    </svg>
  )
}

export function SmartphoneModal({
  open,
  onClose,
  vehicleCategory,
  activeJob,
  dispatchSave,
  wallet,
  bankWallet,
  playerPos,
  activePath,
  activeTarget,
  onAcceptOffer,
  onStartBusRoute,
  onCancelJob,
  onDepositCash,
  onWithdrawBank,
  initialTab,
}: {
  open: boolean
  onClose: () => void
  vehicleCategory: VehicleCategory
  activeJob: ActiveDispatchJob | null
  dispatchSave: DispatchSave
  wallet: number
  bankWallet: BankWalletState
  playerPos: P
  activePath: P[]
  activeTarget?: P
  onAcceptOffer: (offer: DispatchOffer) => void
  onStartBusRoute: (routeIdx: number) => void
  onCancelJob: () => void
  onDepositCash: (amount: number) => string | null
  onWithdrawBank: (amount: number) => string | null
  initialTab?: PhoneTab
}) {
  const allowedTabs = useMemo<PhoneTab[]>(() => {
    if (vehicleCategory === 'bike') return ['rides', 'food', 'bank', 'wallet']
    if (vehicleCategory === 'bus') return ['bus', 'bank', 'wallet']
    return ['rides', 'bank', 'wallet']
  }, [vehicleCategory])

  const defaultTab: PhoneTab = vehicleCategory === 'bus' ? 'bus' : 'rides'
  const [tab, setTab] = useState<PhoneTab>(defaultTab)
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / 15000))
  const [tickSec, setTickSec] = useState(() => Math.floor(Date.now() / 1000))
  const [bankMsg, setBankMsg] = useState('')
  const [showQr, setShowQr] = useState(true)

  // Immediately lock active smartphone tab whenever the player switches vehicle category
  useEffect(() => {
    setTab((prev) => (allowedTabs.includes(prev) ? prev : defaultTab))
  }, [allowedTabs, defaultTab])

  // Switch to requested initial tab whenever the modal opens & clear stale bank notices
  useEffect(() => {
    if (open) {
      setBankMsg('')
      if (initialTab && allowedTabs.includes(initialTab)) {
        setTab(initialTab)
      }
    }
  }, [open, initialTab, allowedTabs])

  // Clear stale bank messages whenever switching phone tabs
  useEffect(() => {
    setBankMsg('')
  }, [tab])

  // Keep bus arrivals & countdowns ticking live while phone is open
  useEffect(() => {
    if (!open) return
    const id = setInterval(() => setTickSec(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(id)
  }, [open])

  const level = getDriverLevel(dispatchSave)
  const rideOffers = useMemo(
    () => filterOffersForVehicle(vehicleCategory, generateRideOffers(level, seed)),
    [vehicleCategory, level, seed],
  )
  const foodOrders = useMemo(
    () => (vehicleCategory === 'bike' ? generateFoodOrders(level, seed) : []),
    [vehicleCategory, level, seed],
  )
  const statement = useMemo(() => getStatementSummary(bankWallet), [bankWallet])

  if (!open) return null

  const filteredRides = rideOffers
  const vehicleLabel =
    vehicleCategory === 'bike'
      ? 'Bike Taxi & Food Delivery'
      : vehicleCategory === 'auto'
        ? 'Auto Passenger Rides (≤ 2 km)'
        : vehicleCategory === 'car'
          ? 'Taxi Passenger Rides (3–5+ km)'
          : 'BMTC City Bus Routes'
  const nextUnlockTrips = Math.max(0, level * 3 - dispatchSave.totalCompleted)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-3"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
      onClick={onClose}
    >
      {/* Sleek Smartphone Bezel Frame (responsive for short landscape phones, portrait, tablet & desktop) */}
      <div
        className="flex h-[92dvh] max-h-[680px] w-full max-w-[400px] flex-col overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] border-4 sm:border-[5px] border-slate-800 bg-slate-950 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Status Bar & Dynamic Notch */}
        <div className="flex shrink-0 items-center justify-between gap-2 bg-slate-900 px-3.5 sm:px-5 py-1.5 sm:py-2 text-[11px] font-bold text-slate-200">
          <span className="tabular-nums">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <div className="hidden sm:block h-3.5 w-20 rounded-full bg-black" />
          <div className="flex items-center gap-2">
            <span className="text-amber-300 tabular-nums">★ {dispatchSave.rating.toFixed(1)}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close phone"
              className="min-h-[32px] rounded-lg bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25 active:scale-95 transition"
            >
              Close
            </button>
          </div>
        </div>

        {/* Active Trip Banner inside Phone */}
        {activeJob && (
          <div className="flex shrink-0 items-center justify-between border-b border-amber-400/30 bg-emerald-950 px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px]">
            <div className="min-w-0 pr-2">
              <div className="truncate font-black text-amber-300">{activeJob.title}</div>
              <div className="truncate text-emerald-100/85">
                {activeJob.stage === 'boarding'
                  ? `Boarding at ${activeJob.pickupName}`
                  : activeJob.stage === 'to_pickup'
                    ? `Pickup: ${activeJob.pickupName}`
                    : `Drop: ${activeJob.dropoffName}`}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelJob}
              className="min-h-[32px] shrink-0 rounded-lg bg-rose-700/85 px-2.5 text-[10px] font-bold hover:bg-rose-600"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Main Screen Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-950 p-2.5 sm:p-3">
          {tab === 'rides' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-amber-400">RideGo Dispatch</h3>
                  <p className="text-[10px] text-slate-400">Locked to vehicle: {vehicleLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSeed((s) => s + 1)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-amber-300 hover:bg-slate-700"
                >
                  Refresh
                </button>
              </div>

              <div className="space-y-2">
                {filteredRides.map((offer) => {
                  const locked = level < offer.minLevel
                  return (
                    <div
                      key={offer.id}
                      className={`rounded-xl border p-2.5 ${
                        locked ? 'border-slate-800 bg-slate-900/50 opacity-60' : 'border-slate-800 bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black text-white">{offer.title}</span>
                            {offer.surgeLabel && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                {offer.surgeLabel}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-300">
                            {offer.customer} · {formatDist(offer.distanceM)} · ~{formatDuration(offer.estDurationSec)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-black text-emerald-400">Est. {formatInr(offer.baseFare)}</div>
                          <div className="text-[9px] text-amber-300">+₹{offer.potentialTip} tip</div>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-400">
                        <div><b className="text-cyan-300">Pickup:</b> {offer.pickupName}</div>
                        <div><b className="text-emerald-300">Drop-off:</b> {offer.dropoffName}</div>
                        {offer.recommendedNote && (
                          <div className="text-[9px] text-sky-300/90">💡 {offer.recommendedNote}</div>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[9px] text-emerald-300">
                          {locked
                            ? `Unlocks at Driver Lv ${offer.minLevel}`
                            : 'Ready to accept'}
                        </span>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            onAcceptOffer(offer)
                            onClose()
                          }}
                          className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-black text-black hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400"
                        >
                          Accept Ride
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {tab === 'food' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-orange-400">QuickBite Delivery</h3>
                  <p className="text-[10px] text-slate-400">Restaurants, bakeries &amp; groceries</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSeed((s) => s + 1)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-orange-300 hover:bg-slate-700"
                >
                  New Orders
                </button>
              </div>

              <div className="space-y-2">
                {foodOrders.map((ord) => {
                  const locked = level < ord.minLevel
                  return (
                    <div
                      key={ord.id}
                      className={`rounded-xl border p-2.5 ${
                        locked ? 'border-slate-800 bg-slate-900/50 opacity-60' : 'border-orange-500/25 bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black text-white">{ord.title}</span>
                            {ord.surgeLabel && (
                              <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-[9px] font-bold text-orange-300">
                                {ord.surgeLabel}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-300">
                            {ord.items?.join(', ')}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-black text-emerald-400">₹{ord.baseFare}</div>
                          <div className="text-[9px] text-amber-300">+₹{ord.potentialTip} tip</div>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-400">
                        <div><b className="text-orange-300">Pickup:</b> {ord.pickupName}</div>
                        <div><b className="text-emerald-300">Deliver to:</b> {ord.dropoffName} ({ord.customer})</div>
                        <div><b className="text-sky-300">Limit:</b> {formatDuration(ord.timeLimitSec ?? 90)} · {ord.distanceM}m</div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-[9px] text-slate-400">
                          {locked ? `Unlocks at Driver Lv ${ord.minLevel}` : 'Hot-bag ready for pickup'}
                        </span>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            onAcceptOffer(ord)
                            onClose()
                          }}
                          className="rounded-lg bg-orange-400 px-3 py-1 text-[11px] font-black text-black hover:bg-orange-300 disabled:bg-slate-700 disabled:text-slate-400"
                        >
                          Accept Order
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {tab === 'bus' && (
            <div className="space-y-2.5">
              <div>
                <h3 className="text-base font-black text-sky-400">BMTC Live Routes</h3>
                <p className="text-[10px] text-slate-400">Fixed stop sequences · Return journeys · ~2m headway</p>
              </div>

              {BUS_ROUTES.map((r, rIdx) => {
                const jobPreview = buildBusDispatchJob(rIdx)
                return (
                  <div key={r.code} className="rounded-xl border border-sky-500/30 bg-slate-900 p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-black text-black">
                          {r.code}
                        </span>
                        <span className="ml-1.5 text-xs font-black text-white">{r.name}</span>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          Dest: {r.destination} · {jobPreview.distanceM}m
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-black text-emerald-400">₹{jobPreview.baseFare}</div>
                        <div className="text-[9px] text-sky-300">Every 2 min</div>
                      </div>
                    </div>

                    <div className="mt-2 space-y-1 border-t border-slate-800 pt-2">
                      {r.stops.map((st, sIdx) => {
                        const eta = getNextBusArrivalSec(rIdx, sIdx, tickSec)
                        return (
                          <div key={sIdx} className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-300">
                              <b className="mr-1 text-sky-400">{sIdx + 1}.</b>
                              {st.name}
                            </span>
                            <span className={`font-bold ${eta <= 12 ? 'text-emerald-400' : 'text-amber-300'}`}>
                              {formatEta(eta)}
                            </span>
                          </div>
                        )
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onStartBusRoute(rIdx)
                        onClose()
                      }}
                      className="mt-2.5 w-full rounded-lg bg-sky-400 py-1.5 text-xs font-black text-black hover:bg-sky-300"
                    >
                      Start Route {r.code}
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {tab === 'bank' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-sky-400">Bank &amp; Wallet</h3>
                  <p className="text-[10px] text-slate-400">{bankWallet.bankName}</p>
                </div>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[9px] text-slate-300">
                  {bankWallet.accountNo}
                </span>
              </div>

              {/* Separate Cash Wallet & Simulated Bank Account Balances */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5">
                  <div className="text-[9px] font-bold uppercase text-amber-200/80">Cash Wallet</div>
                  <div className="mt-0.5 text-lg font-black text-amber-300">{formatInr(bankWallet.cashBalance)}</div>
                  <div className="text-[9px] text-slate-400">In-hand cash fares</div>
                </div>
                <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-2.5">
                  <div className="text-[9px] font-bold uppercase text-sky-200/80">Bank Account</div>
                  <div className="mt-0.5 text-lg font-black text-sky-300">{formatInr(bankWallet.bankBalance)}</div>
                  <div className="text-[9px] text-slate-400">UPI fares &amp; savings</div>
                </div>
              </div>

              {/* Quick Cash <-> Bank ATM/CDM Transfer */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const err = onDepositCash(Math.min(500, bankWallet.cashBalance))
                    setBankMsg(err ?? 'Deposited cash to Bank Account.')
                  }}
                  disabled={bankWallet.cashBalance <= 0}
                  className="flex-1 rounded-xl bg-sky-500/20 py-1.5 text-[10px] font-bold text-sky-300 hover:bg-sky-500/30 disabled:opacity-40"
                >
                  Deposit ₹{Math.min(500, bankWallet.cashBalance)} → Bank
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const err = onWithdrawBank(Math.min(500, bankWallet.bankBalance))
                    setBankMsg(err ?? 'Withdrew cash to Cash Wallet.')
                  }}
                  disabled={bankWallet.bankBalance <= 0}
                  className="flex-1 rounded-xl bg-amber-500/20 py-1.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30 disabled:opacity-40"
                >
                  Withdraw ₹{Math.min(500, bankWallet.bankBalance)} → Cash
                </button>
              </div>
              {bankMsg && (
                <div className="rounded-lg bg-emerald-950/70 px-2.5 py-1 text-center text-[10px] font-bold text-emerald-300">
                  {bankMsg}
                </div>
              )}

              {/* Simulated UPI QR Receiver */}
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-center">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-sky-300">Simulated UPI QR</span>
                  <button
                    type="button"
                    onClick={() => setShowQr((s) => !s)}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[9px] text-slate-300"
                  >
                    {showQr ? 'Hide' : 'Show QR'}
                  </button>
                </div>
                {showQr && (
                  <div className="mt-2 flex flex-col items-center gap-1.5">
                    <MiniUpiQr payload={`upi://pay?pa=${bankWallet.upiId}&pn=RapidTaxiSim&cu=INR`} size={118} />
                    <div className="font-mono text-[10px] text-slate-200">{bankWallet.upiId}</div>
                    <div className="text-[8px] text-slate-500">In-game simulated UPI only · No real money</div>
                  </div>
                )}
              </div>

              {/* Account Statement Summary */}
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase text-slate-300">Account Statement</div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="flex justify-between rounded bg-slate-950 px-2 py-1">
                    <span className="text-slate-400">Cash Fares</span>
                    <span className="font-bold text-amber-300">+{formatInr(statement.cashEarned)}</span>
                  </div>
                  <div className="flex justify-between rounded bg-slate-950 px-2 py-1">
                    <span className="text-slate-400">UPI Fares</span>
                    <span className="font-bold text-sky-300">+{formatInr(statement.upiEarned)}</span>
                  </div>
                  <div className="flex justify-between rounded bg-slate-950 px-2 py-1">
                    <span className="text-slate-400">Fuel</span>
                    <span className="font-bold text-rose-400">-{formatInr(statement.fuelExpenses)}</span>
                  </div>
                  <div className="flex justify-between rounded bg-slate-950 px-2 py-1">
                    <span className="text-slate-400">Repairs</span>
                    <span className="font-bold text-rose-400">-{formatInr(statement.repairExpenses)}</span>
                  </div>
                  <div className="flex justify-between rounded bg-slate-950 px-2 py-1">
                    <span className="text-slate-400">Loans</span>
                    <span className="font-bold text-rose-400">-{formatInr(statement.loanPayments)}</span>
                  </div>
                  <div className="flex justify-between rounded bg-slate-950 px-2 py-1">
                    <span className="text-slate-400">Net Flow</span>
                    <span className={`font-bold ${statement.netFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {statement.netFlow >= 0 ? '+' : ''}{formatInr(statement.netFlow)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Transaction History */}
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase text-slate-300">
                  Transaction History ({bankWallet.transactions.length})
                </div>
                <div className="space-y-1.5">
                  {bankWallet.transactions.slice(0, 16).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2 text-[10px]"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1 py-0.5 text-[8px] font-black uppercase ${
                              tx.channel === 'upi'
                                ? 'bg-sky-500/25 text-sky-300'
                                : tx.channel === 'bank'
                                  ? 'bg-indigo-500/25 text-indigo-300'
                                  : 'bg-amber-500/25 text-amber-300'
                            }`}
                          >
                            {tx.channel}
                          </span>
                          <span className="truncate font-bold text-white">{tx.title}</span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[8px] text-slate-400">
                          {tx.txId} · Bal {formatInr(tx.balanceAfter)}
                        </div>
                      </div>
                      <div
                        className={`shrink-0 text-right font-black ${
                          tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {tx.amount >= 0 ? '+' : ''}{formatInr(tx.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'wallet' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-emerald-400">Driver Hub &amp; GPS</h3>
                  <p className="text-[10px] text-slate-400">Level {level}/10 · {nextUnlockTrips > 0 ? `${nextUnlockTrips} trips to Lv ${level + 1}` : 'Max rank unlocked'}</p>
                </div>
                <span className="rounded-lg bg-amber-400/20 px-2 py-1 text-xs font-black text-amber-300">
                  ₹{wallet}
                </span>
              </div>

              {/* Daily Economy Summary */}
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-xl bg-slate-900 p-2">
                  <div className="text-[9px] uppercase text-slate-400">Today Earned</div>
                  <div className="text-sm font-black text-emerald-400">₹{dispatchSave.todayEarned}</div>
                </div>
                <div className="rounded-xl bg-slate-900 p-2">
                  <div className="text-[9px] uppercase text-slate-400">Fuel/Maint</div>
                  <div className="text-sm font-black text-rose-400">₹{dispatchSave.todayExpenses}</div>
                </div>
                <div className="rounded-xl bg-slate-900 p-2">
                  <div className="text-[9px] uppercase text-slate-400">Trips Today</div>
                  <div className="text-sm font-black text-amber-300">{dispatchSave.todayTrips}</div>
                </div>
              </div>

              {/* Live GPS Map inside Smartphone */}
              <div className="flex flex-col items-center overflow-hidden rounded-xl border border-slate-800 bg-slate-900 p-2">
                <div className="mb-1 flex w-full justify-between text-[10px] font-bold text-slate-300">
                  <span>Live City GPS</span>
                  <span className="text-amber-300">★ {dispatchSave.rating.toFixed(1)} ({dispatchSave.ratingCount})</span>
                </div>
                <div className="flex w-full justify-center overflow-hidden max-w-full">
                  <MapView size={188} me={playerPos} target={activeTarget} path={activePath} />
                </div>
              </div>

              {/* Recent Trip History */}
              <div>
                <div className="mb-1.5 text-xs font-bold text-slate-300">Recent Trip History</div>
                {dispatchSave.history.length === 0 ? (
                  <div className="rounded-xl bg-slate-900 p-3 text-center text-[11px] text-slate-400">
                    Accept a ride, delivery, or bus route to build your history.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {dispatchSave.history.slice(0, 8).map((rec) => (
                      <div key={rec.id} className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2 text-[10px]">
                        <div className="min-w-0 pr-2">
                          <div className="truncate font-bold text-white">{rec.title}</div>
                          <div className="truncate text-slate-400">
                            {rec.from} → {rec.to} · {rec.distanceM}m
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-black text-emerald-400">+₹{rec.fare + rec.tip}</div>
                          <div className="text-amber-300">★ {rec.rating.toFixed(1)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Phone App Dock (strictly filtered to current vehicle category) */}
        <div
          className="grid shrink-0 border-t border-slate-800 bg-slate-900 px-1 py-1 sm:py-1.5 gap-0.5"
          style={{ gridTemplateColumns: `repeat(${allowedTabs.length}, minmax(0, 1fr))` }}
        >
          {(
            [
              ['rides', vehicleCategory === 'bike' ? 'Bike Taxi' : vehicleCategory === 'auto' ? 'Auto' : 'Taxi', vehicleCategory === 'bike' ? '🏍️' : vehicleCategory === 'auto' ? '🛺' : '🚕'],
              ['food', 'Delivery', '🍔'],
              ['bus', 'Bus', '🚌'],
              ['bank', 'Bank/UPI', '💳'],
              ['wallet', 'Stats', '📊'],
            ] as const
          )
            .filter(([id]) => allowedTabs.includes(id))
            .map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex min-h-[46px] min-w-0 flex-col items-center justify-center rounded-xl px-1 py-1 text-[10px] font-bold transition ${
                  tab === id ? 'bg-amber-400/15 text-amber-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                <span className="text-base leading-none">{icon}</span>
                <span className="mt-0.5 w-full truncate whitespace-nowrap text-center">{label}</span>
              </button>
            ))}
        </div>
      </div>
    </div>
  )
}
