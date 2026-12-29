import { useEffect, useMemo, useState } from 'react'
import { VEHICLE_CATALOG, type VehicleDef } from './catalog'
import { CAREER_GOALS, CHAPTER_INFO, type CareerSave } from './career'
import {
  LOAN_TERM_OPTIONS,
  MAX_DOWN_PAYMENT_PCT,
  MIN_DOWN_PAYMENT_PCT,
  calculateVehicleLoanQuote,
  getSuggestedDownPaymentPct,
  summarizeLoans,
  type ActiveVehicleLoan,
} from './src/modules/vehicleLoans'

type CareerTab = 'goals' | 'buy' | 'loans'

export function CareerModal({
  wallet,
  career,
  ownedVehicleIds,
  loans,
  initialTab,
  initialVehicleId,
  onClose,
  onClaimGoal,
  onBuyCash,
  onFinanceVehicle,
  onPayLoanInstalment,
  onPayOffLoan,
}: {
  wallet: number
  career: CareerSave
  ownedVehicleIds: string[]
  loans: ActiveVehicleLoan[]
  initialTab?: CareerTab
  initialVehicleId?: string
  onClose: () => void
  onClaimGoal: (goalId: string, reward: number, repReward: number) => void
  onBuyCash: (def: VehicleDef) => string | null
  onFinanceVehicle: (def: VehicleDef, downPaymentPct: number, termMonths: number) => string | null
  onPayLoanInstalment: (loanId: string) => string | null
  onPayOffLoan: (loanId: string) => string | null
}) {
  const [tab, setTab] = useState<CareerTab>(initialTab ?? 'goals')
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(() => {
    if (initialVehicleId && VEHICLE_CATALOG.some((v) => v.id === initialVehicleId)) {
      return initialVehicleId
    }
    const firstUnowned = VEHICLE_CATALOG.find((v) => !ownedVehicleIds.includes(v.id))
    return firstUnowned?.id ?? VEHICLE_CATALOG[0].id
  })
  const [payMode, setPayMode] = useState<'loan' | 'cash'>('loan')
  const [downPct, setDownPct] = useState<number>(() => {
    const def =
      (initialVehicleId && VEHICLE_CATALOG.find((v) => v.id === initialVehicleId)) ||
      VEHICLE_CATALOG.find((v) => !ownedVehicleIds.includes(v.id)) ||
      VEHICLE_CATALOG[0]
    return getSuggestedDownPaymentPct(def.price, wallet)
  })
  const [termMonths, setTermMonths] = useState<6 | 12 | 24 | 36>(12)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    if (initialTab) setTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    if (initialVehicleId && VEHICLE_CATALOG.some((v) => v.id === initialVehicleId)) {
      setSelectedVehicleId(initialVehicleId)
      const def = VEHICLE_CATALOG.find((v) => v.id === initialVehicleId)
      if (def) setDownPct(getSuggestedDownPaymentPct(def.price, wallet))
      setPayMode('loan')
    }
  }, [initialVehicleId, wallet])

  const chInfo = CHAPTER_INFO[career.chapter]
  const loanSummary = useMemo(() => summarizeLoans(loans), [loans])

  const selectedDef = useMemo(
    () => VEHICLE_CATALOG.find((v) => v.id === selectedVehicleId) ?? VEHICLE_CATALOG[0],
    [selectedVehicleId],
  )
  const isSelectedOwned = ownedVehicleIds.includes(selectedDef.id)
  const quote = useMemo(
    () => calculateVehicleLoanQuote(selectedDef.price, downPct, termMonths),
    [selectedDef.price, downPct, termMonths],
  )

  const pickVehicle = (def: VehicleDef) => {
    setSelectedVehicleId(def.id)
    setDownPct(getSuggestedDownPaymentPct(def.price, wallet))
    setFeedback(null)
  }

  const handleCashBuy = () => {
    const err = onBuyCash(selectedDef)
    if (err) {
      setFeedback({ kind: 'err', text: err })
    } else {
      setFeedback({ kind: 'ok', text: `Purchased ${selectedDef.name} in full cash!` })
    }
  }

  const handleLoanBuy = () => {
    const err = onFinanceVehicle(selectedDef, downPct, termMonths)
    if (err) {
      setFeedback({ kind: 'err', text: err })
    } else {
      setFeedback({
        kind: 'ok',
        text: `Financed ${selectedDef.name}! Down payment ₹${quote.downPayment} paid · EMI ₹${quote.monthlyEmi}/mo.`,
      })
    }
  }

  const activeLoans = loans.filter((l) => l.status === 'active' && l.remainingBalance > 0)
  const paidLoans = loans.filter((l) => l.status === 'paid' || l.remainingBalance <= 0)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 text-white">
      <div className="flex max-h-[93vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-emerald-950 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-lg font-black text-amber-400 sm:text-xl">Career &amp; Vehicle Finance</h2>
            <p className="text-xs text-emerald-100/80">
              {chInfo.title} · Reputation {career.reputation} · {career.totalTrips} Trips
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-black/45 px-3 py-1.5 text-xs font-bold text-amber-300 sm:text-sm">
              Wallet ₹{wallet}
            </span>
            {loanSummary.totalRemainingBalance > 0 && (
              <span className="rounded-lg border border-rose-400/40 bg-rose-950/70 px-3 py-1.5 text-xs font-bold text-rose-200">
                Loan Due ₹{loanSummary.totalRemainingBalance}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-bold hover:bg-white/20"
            >
              Close
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex shrink-0 gap-1.5 border-b border-white/10 bg-black/25 px-4 py-2">
          {(
            [
              ['goals', 'Career Goals'],
              ['buy', 'Buy Vehicles & Loans'],
              ['loans', `My Loans${loanSummary.activeCount > 0 ? ` (${loanSummary.activeCount})` : ''}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id)
                setFeedback(null)
              }}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-bold transition ${
                tab === id ? 'bg-amber-400 text-slate-950' : 'bg-white/8 text-emerald-100 hover:bg-white/15'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {feedback && (
            <div
              className={`mb-3 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                feedback.kind === 'ok'
                  ? 'border-emerald-400/50 bg-emerald-900/60 text-emerald-100'
                  : 'border-rose-400/50 bg-rose-950/75 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {tab === 'goals' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              {/* Left: Storyline & Chapter Goals */}
              <div className="space-y-3 md:col-span-8">
                <div className="rounded-xl border border-amber-400/30 bg-black/35 p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">{chInfo.subtitle}</div>
                  <p className="mt-1 text-sm italic text-emerald-50">“{chInfo.quote}”</p>
                  <div className="mt-1.5 text-[11px] font-semibold text-amber-200">— {chInfo.speaker}</div>
                </div>

                {([1, 2, 3] as const).map((chNum) => {
                  const goals = CAREER_GOALS.filter((g) => g.chapter === chNum)
                  const locked = chNum > career.chapter
                  return (
                    <div
                      key={chNum}
                      className={`rounded-xl border p-3 ${locked ? 'border-white/10 bg-black/20 opacity-70' : 'border-white/15 bg-black/30'}`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-sm font-black text-amber-300">{CHAPTER_INFO[chNum].title}</h3>
                        {locked && <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold">Locked</span>}
                      </div>
                      <div className="space-y-1.5">
                        {goals.map((g) => {
                          const done = career.completedGoals.includes(g.id)
                          const claimed = career.claimedGoals.includes(g.id)
                          return (
                            <div key={g.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-bold">
                                  <span className={done ? 'text-emerald-300' : 'text-white'}>
                                    {done ? '✓' : '○'} {g.title}
                                  </span>
                                </div>
                                <div className="text-[11px] text-emerald-100/75">{g.desc}</div>
                                <div className="text-[10px] text-amber-200/80">
                                  {g.speaker} ({g.role}) · +₹{g.reward} · +{g.repReward} Rep
                                </div>
                              </div>
                              {done && !claimed ? (
                                <button
                                  type="button"
                                  onClick={() => onClaimGoal(g.id, g.reward, g.repReward)}
                                  className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-black hover:bg-amber-300"
                                >
                                  Claim
                                </button>
                              ) : (
                                <span className="shrink-0 text-[10px] font-bold uppercase opacity-75">
                                  {claimed ? 'Claimed' : 'In Progress'}
                                </span>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Right: Personal Earnings & Loan Snapshot */}
              <div className="space-y-3 md:col-span-4">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-black/35 p-3">
                    <div className="text-[10px] uppercase text-emerald-200/75">Total Earned</div>
                    <div className="text-lg font-black text-amber-300">₹{career.totalEarned}</div>
                  </div>
                  <div className="rounded-xl bg-black/35 p-3">
                    <div className="text-[10px] uppercase text-emerald-200/75">Fuel / Repair Paid</div>
                    <div className="text-lg font-black text-rose-300">₹{career.expensesPaid}</div>
                  </div>
                  <div className="rounded-xl bg-black/35 p-3">
                    <div className="text-[10px] uppercase text-emerald-200/75">Vehicles Owned</div>
                    <div className="text-lg font-black text-emerald-300">
                      {ownedVehicleIds.length}/{VEHICLE_CATALOG.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/35 p-3">
                    <div className="text-[10px] uppercase text-emerald-200/75">Loan Balance</div>
                    <div className="text-lg font-black text-rose-200">₹{loanSummary.totalRemainingBalance}</div>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-400/25 bg-black/35 p-3.5 space-y-2">
                  <h3 className="text-sm font-black text-amber-300">Upgrade Your Ride</h3>
                  <p className="text-xs leading-relaxed text-emerald-100/80">
                    Buy any scooter, bike, hatchback, taxi, sedan, or bus personally using full cash or an easy monthly loan — no company required.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('buy')}
                      className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                    >
                      Buy / Finance Vehicle
                    </button>
                    {loanSummary.activeCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setTab('loans')}
                        className="rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                      >
                        Manage Loans ({loanSummary.activeCount})
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'buy' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left: All vehicles */}
              <div className="space-y-2 lg:col-span-6">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-200/80">
                  Select Any Vehicle ({VEHICLE_CATALOG.length})
                </div>
                <div className="space-y-2">
                  {VEHICLE_CATALOG.map((def) => {
                    const owned = ownedVehicleIds.includes(def.id)
                    const active = selectedDef.id === def.id
                    return (
                      <button
                        key={def.id}
                        type="button"
                        onClick={() => pickVehicle(def)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-amber-400 bg-amber-400/15'
                            : 'border-white/10 bg-black/30 hover:border-white/25 hover:bg-black/45'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="h-9 w-9 shrink-0 rounded-lg border border-white/25"
                            style={{ backgroundColor: def.defaultColor }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-white">{def.name}</div>
                            <div className="truncate text-[11px] text-emerald-100/75">
                              {def.category.toUpperCase()} · {def.seats} seats · {Math.round(def.baseTop * 3.6)} km/h
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          {owned ? (
                            <span className="rounded bg-emerald-500/25 px-2 py-1 text-[10px] font-bold text-emerald-200">
                              Owned
                            </span>
                          ) : (
                            <span className="text-sm font-black text-amber-300">₹{def.price}</span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Right: Cash vs Loan calculator */}
              <div className="lg:col-span-6">
                <div className="rounded-xl border border-amber-400/30 bg-black/40 p-4 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-black text-white">{selectedDef.name}</h3>
                      <p className="text-xs text-emerald-100/80">{selectedDef.subtitle}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase text-slate-300">Price</div>
                      <div className="text-xl font-black text-amber-300">₹{selectedDef.price}</div>
                    </div>
                  </div>

                  {isSelectedOwned ? (
                    <div className="rounded-xl border border-emerald-400/40 bg-emerald-900/45 p-3 text-xs font-bold text-emerald-100">
                      You already own this vehicle. Open Garage / Showroom to drive, paint, or upgrade it.
                    </div>
                  ) : (
                    <>
                      {/* Mode toggle */}
                      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/40 p-1">
                        <button
                          type="button"
                          onClick={() => setPayMode('loan')}
                          className={`min-h-[38px] rounded-lg text-xs font-black transition ${
                            payMode === 'loan' ? 'bg-amber-400 text-slate-950' : 'text-emerald-100 hover:bg-white/10'
                          }`}
                        >
                          Buy with Loan (EMI)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayMode('cash')}
                          className={`min-h-[38px] rounded-lg text-xs font-black transition ${
                            payMode === 'cash' ? 'bg-amber-400 text-slate-950' : 'text-emerald-100 hover:bg-white/10'
                          }`}
                        >
                          Pay Full Cash
                        </button>
                      </div>

                      {payMode === 'cash' ? (
                        <div className="space-y-3">
                          <div className="rounded-xl bg-white/5 p-3 text-xs space-y-1.5">
                            <div className="flex justify-between">
                              <span className="text-slate-300">Full Price</span>
                              <span className="font-bold text-white">₹{selectedDef.price}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-300">Interest</span>
                              <span className="font-bold text-emerald-300">₹0</span>
                            </div>
                            <div className="flex justify-between border-t border-white/10 pt-1.5">
                              <span className="font-bold text-amber-200">Wallet After Purchase</span>
                              <span className="font-bold text-white">₹{wallet - selectedDef.price}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={wallet < selectedDef.price}
                            onClick={handleCashBuy}
                            className="w-full min-h-[44px] rounded-xl bg-emerald-400 text-sm font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-40"
                          >
                            {wallet < selectedDef.price
                              ? `Need ₹${selectedDef.price - wallet} more (or switch to Loan)`
                              : `Buy Now for ₹${selectedDef.price}`}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {/* Down payment slider */}
                          <div>
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-emerald-100">Down Payment ({downPct}%)</span>
                              <span className="text-amber-300">₹{quote.downPayment}</span>
                            </div>
                            <input
                              type="range"
                              min={MIN_DOWN_PAYMENT_PCT}
                              max={MAX_DOWN_PAYMENT_PCT}
                              step={5}
                              value={downPct}
                              onChange={(e) => setDownPct(Number(e.target.value))}
                              className="mt-2 h-2 w-full accent-amber-400"
                            />
                            <div className="mt-1 flex justify-between text-[10px] text-slate-300">
                              <span>{MIN_DOWN_PAYMENT_PCT}% (Low upfront)</span>
                              <span>{MAX_DOWN_PAYMENT_PCT}% (Low interest)</span>
                            </div>
                          </div>

                          {/* Duration picker */}
                          <div>
                            <div className="mb-1.5 text-xs font-bold text-emerald-100">Loan Duration &amp; Rate</div>
                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                              {LOAN_TERM_OPTIONS.map((opt) => (
                                <button
                                  key={opt.termMonths}
                                  type="button"
                                  onClick={() => setTermMonths(opt.termMonths)}
                                  className={`rounded-lg border px-2 py-2 text-center text-[11px] font-bold transition ${
                                    termMonths === opt.termMonths
                                      ? 'border-amber-400 bg-amber-400 text-slate-950'
                                      : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                                  }`}
                                >
                                  <div>{opt.termMonths} mo</div>
                                  <div className="text-[10px] opacity-80">{opt.annualRatePct}% APR</div>
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Live Loan Breakdown */}
                          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs space-y-1.5">
                            <div className="flex justify-between">
                              <span className="text-slate-300">Down Payment (Pay Now)</span>
                              <span className="font-bold text-amber-300">₹{quote.downPayment}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-300">Loan Principal Remaining</span>
                              <span className="font-bold text-white">₹{quote.principal}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-300">Interest Rate</span>
                              <span className="font-bold text-white">{quote.annualRatePct}% / year</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-300">Total Interest</span>
                              <span className="font-bold text-rose-200">₹{quote.totalInterest}</span>
                            </div>
                            <div className="flex justify-between border-t border-white/10 pt-1.5">
                              <span className="font-bold text-emerald-200">EMI / Instalment</span>
                              <span className="text-sm font-black text-emerald-300">
                                ₹{quote.monthlyEmi} × {quote.termMonths}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="font-bold text-slate-200">Total Loan Repayment</span>
                              <span className="font-bold text-white">₹{quote.totalRepayment}</span>
                            </div>
                            <div className="flex justify-between text-[11px] text-slate-300">
                              <span>Total Cost (Down + Loan)</span>
                              <span>₹{quote.totalOutlay}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={wallet < quote.downPayment}
                            onClick={handleLoanBuy}
                            className="w-full min-h-[44px] rounded-xl bg-amber-400 text-sm font-black text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                          >
                            {wallet < quote.downPayment
                              ? `Need ₹${quote.downPayment - wallet} more for Down Payment`
                              : `Finance ${selectedDef.name} (Pay ₹${quote.downPayment} Now)`}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'loans' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-emerald-200/75">Active Loans</div>
                  <div className="text-lg font-black text-white">{loanSummary.activeCount}</div>
                </div>
                <div className="rounded-xl bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-emerald-200/75">Remaining Balance</div>
                  <div className="text-lg font-black text-rose-300">₹{loanSummary.totalRemainingBalance}</div>
                </div>
                <div className="rounded-xl bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-emerald-200/75">Total Monthly EMI</div>
                  <div className="text-lg font-black text-amber-300">₹{loanSummary.totalMonthlyEmi}</div>
                </div>
                <div className="rounded-xl bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-emerald-200/75">Paid So Far</div>
                  <div className="text-lg font-black text-emerald-300">₹{loanSummary.totalPaidAmount}</div>
                </div>
              </div>

              {activeLoans.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-black/30 p-6 text-center">
                  <div className="text-sm font-bold text-white">No Active Vehicle Loans</div>
                  <p className="mt-1 text-xs text-emerald-100/75">
                    Finance any vehicle from the Buy Vehicles &amp; Loans tab with an affordable down payment.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('buy')}
                    className="mt-3 rounded-lg bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                  >
                    Browse Vehicles
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeLoans.map((loan) => {
                    const nextDue = Math.min(loan.monthlyEmi, loan.remainingBalance)
                    const pct = loan.totalRepayment > 0
                      ? Math.round((loan.paidAmount / loan.totalRepayment) * 100)
                      : 100
                    return (
                      <div key={loan.id} className="rounded-xl border border-amber-400/25 bg-black/35 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-black text-white">{loan.vehicleName}</div>
                            <div className="text-[11px] text-emerald-100/75">
                              {loan.paidInstalments}/{loan.termMonths} instalments paid · {loan.annualRatePct}% APR
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] uppercase text-slate-300">Remaining</div>
                            <div className="text-base font-black text-rose-300">₹{loan.remainingBalance}</div>
                          </div>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-300">
                            Down ₹{loan.downPayment} · Principal ₹{loan.principal} · EMI ₹{loan.monthlyEmi}
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={wallet < nextDue}
                              onClick={() => {
                                const err = onPayLoanInstalment(loan.id)
                                setFeedback(
                                  err
                                    ? { kind: 'err', text: err }
                                    : { kind: 'ok', text: `Paid ₹${nextDue} EMI for ${loan.vehicleName}.` },
                                )
                              }}
                              className="min-h-[36px] rounded-lg bg-amber-400 px-3 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                            >
                              Pay EMI ₹{nextDue}
                            </button>
                            <button
                              type="button"
                              disabled={wallet < loan.remainingBalance}
                              onClick={() => {
                                const err = onPayOffLoan(loan.id)
                                setFeedback(
                                  err
                                    ? { kind: 'err', text: err }
                                    : { kind: 'ok', text: `Paid off ${loan.vehicleName} loan in full!` },
                                )
                              }}
                              className="min-h-[36px] rounded-lg bg-emerald-400 px-3 text-xs font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-40"
                            >
                              Pay Off ₹{loan.remainingBalance}
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {paidLoans.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-200/75">
                    Completed Loans ({paidLoans.length})
                  </div>
                  {paidLoans.map((loan) => (
                    <div
                      key={loan.id}
                      className="flex items-center justify-between rounded-xl border border-emerald-400/20 bg-emerald-950/50 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-bold text-white">{loan.vehicleName}</span>
                        <span className="ml-2 text-emerald-200/80">Total paid ₹{loan.downPayment + loan.paidAmount}</span>
                      </div>
                      <span className="rounded bg-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        Paid Off ✓
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
