import { useEffect, useMemo, useState } from 'react'
import {
  buildSimulatedQrMatrix,
  type BankTransaction,
  type PaymentMethod,
} from '../modules/bankWallet'
import { formatInr, type FareBreakdown } from '../modules/fareSystem'
import type { DispatchKind } from '../../jobsSystem'

export interface PendingTripPayment {
  kind: DispatchKind
  title: string
  customer: string
  from: string
  to: string
  distanceM: number
  fare: number
  tip: number
  rating: number
  fastBonus: boolean
  breakdown: FareBreakdown
  waitingSec?: number
}

function SimulatedQrSvg({ payload, size = 168 }: { payload: string; size?: number }) {
  const matrix = useMemo(() => buildSimulatedQrMatrix(payload, 21), [payload])
  const cell = size / matrix.length
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="rounded-xl border-4 border-white bg-white shadow-inner"
      role="img"
      aria-label="Simulated in-game UPI QR code"
    >
      <rect width={size} height={size} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c * cell}
              y={r * cell}
              width={cell + 0.2}
              height={cell + 0.2}
              fill="#0f172a"
            />
          ) : null,
        ),
      )}
    </svg>
  )
}

export function PaymentModal({
  trip,
  upiId,
  cashBalance,
  bankBalance,
  onConfirmPayment,
  onDone,
}: {
  trip: PendingTripPayment | null
  upiId: string
  cashBalance: number
  bankBalance: number
  onConfirmPayment: (method: PaymentMethod, trip: PendingTripPayment) => BankTransaction
  onDone: () => void
}) {
  const [step, setStep] = useState<'choose' | 'upi_scan' | 'upi_processing' | 'done'>('choose')
  const [chosenMethod, setChosenMethod] = useState<PaymentMethod | null>(null)
  const [receipt, setReceipt] = useState<BankTransaction | null>(null)
  const [scanPct, setScanPct] = useState(0)

  useEffect(() => {
    if (trip) {
      setStep('choose')
      setChosenMethod(null)
      setReceipt(null)
      setScanPct(0)
    }
  }, [trip])

  // Simulated passenger QR scan & UPI processing animation (strictly in-game!)
  useEffect(() => {
    if (!trip || step !== 'upi_scan') return
    setScanPct(8)
    const id = window.setInterval(() => {
      setScanPct((p) => {
        if (p >= 100) {
          window.clearInterval(id)
          setStep('upi_processing')
          return 100
        }
        return Math.min(100, p + 18)
      })
    }, 220)
    return () => window.clearInterval(id)
  }, [trip, step])

  useEffect(() => {
    if (!trip || step !== 'upi_processing') return
    const t = window.setTimeout(() => {
      const tx = onConfirmPayment('upi', trip)
      setReceipt(tx)
      setStep('done')
    }, 850)
    return () => window.clearTimeout(t)
  }, [trip, step, onConfirmPayment])

  if (!trip) return null

  const totalPay = trip.breakdown.finalFare
  const distText =
    trip.distanceM >= 1000
      ? `${(trip.distanceM / 1000).toFixed(2)} km`
      : `${Math.round(trip.distanceM)} m`

  const qrPayload = `upi://pay?pa=${upiId}&pn=RapidTaxiSim&am=${totalPay}&cu=INR&tn=${encodeURIComponent(trip.title)}`

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="w-full max-w-[400px] overflow-hidden rounded-3xl border border-amber-400/35 bg-slate-950 text-white shadow-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-900 to-slate-900 px-5 py-3.5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                {step === 'done' ? 'Payment Received' : 'Trip Completed'}
              </div>
              <h2 className="text-lg font-black text-white">{trip.title}</h2>
            </div>
            <div className="rounded-xl bg-amber-400/20 px-2.5 py-1 text-right">
              <div className="text-xs font-black text-amber-300">★ {trip.rating.toFixed(1)}</div>
              <div className="text-[9px] text-amber-100/80">{distText}</div>
            </div>
          </div>
          <div className="mt-1.5 text-[11px] text-emerald-100/90">
            Passenger: <b>{trip.customer}</b> · {trip.from} → {trip.to}
          </div>
        </div>

        <div className="p-4">
          {step === 'choose' && (
            <div className="space-y-3">
              {/* Detailed Bengaluru INR Fare Breakdown */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-3 text-xs">
                <div className="mb-1.5 flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="font-bold text-slate-300">Fare Breakdown (Bengaluru INR)</span>
                  <span className="text-[10px] text-slate-400">{distText}</span>
                </div>
                <div className="space-y-1 text-[11px] text-slate-300">
                  <div className="flex justify-between">
                    <span>Base Fare</span>
                    <span>{formatInr(trip.breakdown.baseFare)}</span>
                  </div>
                  {trip.breakdown.distanceCharge > 0 && (
                    <div className="flex justify-between">
                      <span>Distance Charge</span>
                      <span>{formatInr(trip.breakdown.distanceCharge)}</span>
                    </div>
                  )}
                  {trip.breakdown.waitingCharge > 0 && (
                    <div className="flex justify-between">
                      <span>Waiting Charge</span>
                      <span>{formatInr(trip.breakdown.waitingCharge)}</span>
                    </div>
                  )}
                  {trip.breakdown.longTripCharge > 0 && (
                    <div className="flex justify-between">
                      <span>Long-Trip Charge</span>
                      <span>{formatInr(trip.breakdown.longTripCharge)}</span>
                    </div>
                  )}
                  {trip.breakdown.surgeCharge > 0 && (
                    <div className="flex justify-between text-amber-300">
                      <span>Peak Surge</span>
                      <span>+{formatInr(trip.breakdown.surgeCharge)}</span>
                    </div>
                  )}
                  {trip.breakdown.tip > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>{trip.fastBonus ? 'Fast Trip Tip' : 'Passenger Tip'}</span>
                      <span>+{formatInr(trip.breakdown.tip)}</span>
                    </div>
                  )}
                  {trip.breakdown.damagePenalty > 0 && (
                    <div className="flex justify-between text-rose-400">
                      <span>Ride Smoothness Deduction</span>
                      <span>-{formatInr(trip.breakdown.damagePenalty)}</span>
                    </div>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-slate-700 pt-2 text-base font-black">
                  <span className="text-white">Final Fare</span>
                  <span className="text-emerald-400">{formatInr(totalPay)}</span>
                </div>
              </div>

              <div className="text-center text-[11px] font-bold text-slate-300">
                Choose how {trip.customer} pays (in-game simulated):
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setChosenMethod('cash')
                    const tx = onConfirmPayment('cash', trip)
                    setReceipt(tx)
                    setStep('done')
                  }}
                  className="flex flex-col items-center rounded-2xl border-2 border-amber-400/50 bg-amber-500/15 p-3 text-center transition hover:bg-amber-500/25 active:scale-95"
                >
                  <span className="text-2xl">💵</span>
                  <span className="mt-1 text-sm font-black text-amber-300">Collect Cash</span>
                  <span className="mt-0.5 text-[10px] text-slate-300">
                    Adds to Cash Wallet
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChosenMethod('upi')
                    setStep('upi_scan')
                  }}
                  className="flex flex-col items-center rounded-2xl border-2 border-sky-400/50 bg-sky-500/15 p-3 text-center transition hover:bg-sky-500/25 active:scale-95"
                >
                  <span className="text-2xl">📱</span>
                  <span className="mt-1 text-sm font-black text-sky-300">Receive via UPI</span>
                  <span className="mt-0.5 text-[10px] text-slate-300">
                    Simulated QR → Bank
                  </span>
                </button>
              </div>
              <p className="text-center text-[9px] text-slate-500">
                In-game currency only. No real bank or UPI transaction occurs.
              </p>
            </div>
          )}

          {step === 'upi_scan' && (
            <div className="flex flex-col items-center space-y-3 py-1 text-center">
              <div className="text-xs font-bold text-sky-300">
                Simulated UPI QR · {upiId}
              </div>
              <div className="relative flex items-center justify-center rounded-2xl bg-white p-2 shadow-lg">
                <SimulatedQrSvg payload={qrPayload} size={164} />
                {/* Animated green scan laser */}
                <div
                  className="pointer-events-none absolute left-2 right-2 h-1 rounded-full bg-emerald-500 shadow-[0_0_12px_#10b981] transition-all duration-200"
                  style={{ top: `${12 + scanPct * 1.45}px` }}
                />
              </div>
              <div className="text-xl font-black text-emerald-400">{formatInr(totalPay)}</div>
              <div className="w-full max-w-[240px]">
                <div className="mb-1 flex justify-between text-[10px] text-slate-300">
                  <span>{trip.customer} scanning QR…</span>
                  <span>{scanPct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-sky-400 transition-all duration-200"
                    style={{ width: `${scanPct}%` }}
                  />
                </div>
              </div>
              <div className="text-[9px] text-slate-500">SIMULATED IN-GAME UPI ONLY</div>
            </div>
          )}

          {step === 'upi_processing' && (
            <div className="flex flex-col items-center space-y-3 py-8 text-center">
              <div className="h-12 w-12 animate-spin rounded-full border-4 border-sky-400/25 border-t-sky-400" />
              <div className="text-sm font-black text-white">Processing Simulated UPI Payment…</div>
              <div className="text-xs text-slate-400">
                Crediting {formatInr(totalPay)} to Namma Digital Bank
              </div>
            </div>
          )}

          {step === 'done' && receipt && (
            <div className="space-y-3">
              <div className="flex flex-col items-center rounded-2xl border border-emerald-500/40 bg-emerald-950/60 p-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-2xl font-black text-black">
                  ✓
                </div>
                <div className="mt-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  {chosenMethod === 'upi' ? 'Simulated UPI Successful' : 'Cash Collected'}
                </div>
                <div className="mt-0.5 text-2xl font-black text-white">+{formatInr(receipt.amount)}</div>
                <div className="mt-1 font-mono text-[10px] text-slate-300">TX ID: {receipt.txId}</div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <div className={`rounded-xl border p-2.5 ${chosenMethod === 'cash' ? 'border-amber-400 bg-amber-500/15' : 'border-slate-800 bg-slate-900'}`}>
                  <div className="text-[9px] uppercase text-slate-400">Cash Wallet</div>
                  <div className="mt-0.5 text-sm font-black text-amber-300">{formatInr(cashBalance)}</div>
                </div>
                <div className={`rounded-xl border p-2.5 ${chosenMethod === 'upi' ? 'border-sky-400 bg-sky-500/15' : 'border-slate-800 bg-slate-900'}`}>
                  <div className="text-[9px] uppercase text-slate-400">Bank Account</div>
                  <div className="mt-0.5 text-sm font-black text-sky-300">{formatInr(bankBalance)}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onDone}
                className="w-full rounded-2xl bg-emerald-500 py-3 text-sm font-black text-black transition hover:bg-emerald-400 active:scale-95"
              >
                Ready for Next Booking
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
