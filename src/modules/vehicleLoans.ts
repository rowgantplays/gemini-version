// ─── Personal Vehicle Purchase & Loan Financing System ───
// Pure TypeScript (no DOM requirement) so both React UI and CLI tests can import it.
// Fully independent of any company or fleet management system.

export const VEHICLE_LOANS_STORAGE_KEY = 'blr-vehicle-loans-v1'

export interface LoanTermOption {
  termMonths: 6 | 12 | 24 | 36
  label: string
  annualRatePct: number
}

export const LOAN_TERM_OPTIONS: ReadonlyArray<LoanTermOption> = [
  { termMonths: 6, label: '6 Months', annualRatePct: 8.0 },
  { termMonths: 12, label: '12 Months', annualRatePct: 10.0 },
  { termMonths: 24, label: '24 Months', annualRatePct: 12.0 },
  { termMonths: 36, label: '36 Months', annualRatePct: 14.0 },
]

export const MIN_DOWN_PAYMENT_PCT = 10
export const MAX_DOWN_PAYMENT_PCT = 70

export interface VehicleLoanQuote {
  price: number
  downPaymentPct: number
  downPayment: number
  principal: number
  annualRatePct: number
  termMonths: number
  monthlyEmi: number
  totalInterest: number
  totalRepayment: number
  totalOutlay: number
}

export interface ActiveVehicleLoan {
  id: string
  vehicleId: string
  vehicleName: string
  price: number
  downPayment: number
  principal: number
  annualRatePct: number
  termMonths: number
  monthlyEmi: number
  totalInterest: number
  totalRepayment: number
  paidInstalments: number
  paidAmount: number
  remainingBalance: number
  status: 'active' | 'paid'
  createdAt: number
  lastPaymentAt?: number
}

export interface LoanSummary {
  activeCount: number
  paidCount: number
  totalRemainingBalance: number
  totalMonthlyEmi: number
  totalPaidAmount: number
}

export interface LoanPaymentResult {
  ok: boolean
  error?: string
  paidAmount: number
  nextLoan: ActiveVehicleLoan
}

export function getLoanRateForTerm(termMonths: number): number {
  const exact = LOAN_TERM_OPTIONS.find((t) => t.termMonths === termMonths)
  if (exact) return exact.annualRatePct
  if (termMonths <= 6) return 8.0
  if (termMonths <= 12) return 10.0
  if (termMonths <= 24) return 12.0
  return 14.0
}

/**
 * Computes exact reducing-balance EMI financing quote for any vehicle.
 * Guarantees integer rupee amounts where:
 *   downPayment + principal === price
 *   totalInterest === totalRepayment - principal
 *   totalOutlay === downPayment + totalRepayment
 */
export function calculateVehicleLoanQuote(
  rawPrice: number,
  rawDownPaymentPct: number,
  rawTermMonths: number,
  overrideAnnualRatePct?: number,
): VehicleLoanQuote {
  const price = Math.max(0, Math.round(rawPrice))
  const downPaymentPct = Math.max(
    MIN_DOWN_PAYMENT_PCT,
    Math.min(MAX_DOWN_PAYMENT_PCT, Math.round(rawDownPaymentPct)),
  )
  const termMonths = Math.max(1, Math.round(rawTermMonths))
  const annualRatePct =
    overrideAnnualRatePct !== undefined
      ? Math.max(0, overrideAnnualRatePct)
      : getLoanRateForTerm(termMonths)

  const downPayment = Math.min(price, Math.round((price * downPaymentPct) / 100))
  const principal = Math.max(0, price - downPayment)

  if (principal === 0) {
    return {
      price,
      downPaymentPct,
      downPayment,
      principal: 0,
      annualRatePct,
      termMonths,
      monthlyEmi: 0,
      totalInterest: 0,
      totalRepayment: 0,
      totalOutlay: downPayment,
    }
  }

  const monthlyRate = annualRatePct / 12 / 100
  let rawEmi: number
  if (monthlyRate <= 0) {
    rawEmi = principal / termMonths
  } else {
    const factor = Math.pow(1 + monthlyRate, termMonths)
    rawEmi = (principal * monthlyRate * factor) / (factor - 1)
  }

  const monthlyEmi = Math.max(1, Math.ceil(rawEmi))
  const totalRepayment = Math.max(principal, monthlyEmi * termMonths)
  const totalInterest = Math.max(0, totalRepayment - principal)
  const totalOutlay = downPayment + totalRepayment

  return {
    price,
    downPaymentPct,
    downPayment,
    principal,
    annualRatePct,
    termMonths,
    monthlyEmi,
    totalInterest,
    totalRepayment,
    totalOutlay,
  }
}

/** Suggests a realistic starting down-payment % based on current personal wallet. */
export function getSuggestedDownPaymentPct(price: number, wallet: number): number {
  if (price <= 0) return MIN_DOWN_PAYMENT_PCT
  const affordablePct = Math.floor((Math.max(0, wallet) / price) * 100)
  if (affordablePct >= 40) return 30
  if (affordablePct >= 25) return 20
  if (affordablePct >= 15) return 15
  return MIN_DOWN_PAYMENT_PCT
}

export function createActiveVehicleLoan(
  vehicleId: string,
  vehicleName: string,
  quote: VehicleLoanQuote,
  now = Date.now(),
): ActiveVehicleLoan {
  const safeId = `loan-${vehicleId}-${now}-${Math.floor(Math.random() * 1000)}`
  return {
    id: safeId,
    vehicleId,
    vehicleName,
    price: quote.price,
    downPayment: quote.downPayment,
    principal: quote.principal,
    annualRatePct: quote.annualRatePct,
    termMonths: quote.termMonths,
    monthlyEmi: quote.monthlyEmi,
    totalInterest: quote.totalInterest,
    totalRepayment: quote.totalRepayment,
    paidInstalments: 0,
    paidAmount: 0,
    remainingBalance: quote.totalRepayment,
    status: quote.totalRepayment <= 0 ? 'paid' : 'active',
    createdAt: now,
  }
}

export function payLoanInstalment(
  loan: ActiveVehicleLoan,
  wallet: number,
  now = Date.now(),
): LoanPaymentResult {
  if (loan.status === 'paid' || loan.remainingBalance <= 0) {
    return { ok: false, error: 'Loan is already fully paid.', paidAmount: 0, nextLoan: loan }
  }
  const due = Math.min(loan.monthlyEmi, loan.remainingBalance)
  if (wallet < due) {
    return {
      ok: false,
      error: `Need ₹${due} in your wallet to pay this instalment.`,
      paidAmount: 0,
      nextLoan: loan,
    }
  }
  const remainingBalance = Math.max(0, loan.remainingBalance - due)
  const paidInstalments = loan.paidInstalments + 1
  const paidAmount = loan.paidAmount + due
  const status: 'active' | 'paid' = remainingBalance === 0 ? 'paid' : 'active'
  return {
    ok: true,
    paidAmount: due,
    nextLoan: {
      ...loan,
      paidInstalments,
      paidAmount,
      remainingBalance,
      status,
      lastPaymentAt: now,
    },
  }
}

export function payOffLoanEarly(
  loan: ActiveVehicleLoan,
  wallet: number,
  now = Date.now(),
): LoanPaymentResult {
  if (loan.status === 'paid' || loan.remainingBalance <= 0) {
    return { ok: false, error: 'Loan is already fully paid.', paidAmount: 0, nextLoan: loan }
  }
  const due = loan.remainingBalance
  if (wallet < due) {
    return {
      ok: false,
      error: `Need ₹${due} in your wallet to settle this loan.`,
      paidAmount: 0,
      nextLoan: loan,
    }
  }
  return {
    ok: true,
    paidAmount: due,
    nextLoan: {
      ...loan,
      paidInstalments: loan.termMonths,
      paidAmount: loan.paidAmount + due,
      remainingBalance: 0,
      status: 'paid',
      lastPaymentAt: now,
    },
  }
}

export function summarizeLoans(loans: ReadonlyArray<ActiveVehicleLoan>): LoanSummary {
  let activeCount = 0
  let paidCount = 0
  let totalRemainingBalance = 0
  let totalMonthlyEmi = 0
  let totalPaidAmount = 0

  for (const loan of loans) {
    totalPaidAmount += loan.paidAmount
    if (loan.status === 'active' && loan.remainingBalance > 0) {
      activeCount += 1
      totalRemainingBalance += loan.remainingBalance
      totalMonthlyEmi += Math.min(loan.monthlyEmi, loan.remainingBalance)
    } else {
      paidCount += 1
    }
  }

  return {
    activeCount,
    paidCount,
    totalRemainingBalance,
    totalMonthlyEmi,
    totalPaidAmount,
  }
}

export function loadVehicleLoans(): ActiveVehicleLoan[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return []
    const raw = window.localStorage.getItem(VEHICLE_LOANS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is ActiveVehicleLoan =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.vehicleId === 'string' &&
        typeof item.remainingBalance === 'number' &&
        typeof item.monthlyEmi === 'number',
    )
  } catch {
    return []
  }
}

export function saveVehicleLoans(loans: ReadonlyArray<ActiveVehicleLoan>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(VEHICLE_LOANS_STORAGE_KEY, JSON.stringify(loans))
  } catch {
    // Ignore storage quota failures
  }
}
