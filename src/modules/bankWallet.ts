// ─── In-Game Cash Wallet & Simulated Bank / UPI Account (NO Real Banking!) ───
// Fully persisted in localStorage (`blr-bank-wallet-v1`).
// Keeps Cash Wallet balance and Simulated Bank Account balance strictly separated.

export type PaymentMethod = 'cash' | 'upi'

export type BankTxKind =
  | 'cash_fare'
  | 'upi_fare'
  | 'fuel'
  | 'repair'
  | 'upgrade'
  | 'vehicle_buy'
  | 'loan_down'
  | 'loan_emi'
  | 'loan_payoff'
  | 'reward'
  | 'shop'
  | 'deposit'
  | 'withdraw'

export interface BankTransaction {
  id: string
  /** Simulated reference / UPI transaction ID (e.g. BLRUPI20261229123456). */
  txId: string
  kind: BankTxKind
  channel: 'cash' | 'bank' | 'upi'
  /** Positive for credits, negative for debits. */
  amount: number
  title: string
  subtitle?: string
  balanceAfter: number
  at: number
}

export interface BankWalletState {
  cashBalance: number
  bankBalance: number
  upiId: string
  accountNo: string
  accountHolder: string
  bankName: string
  transactions: BankTransaction[]
}

export const BANK_WALLET_STORAGE_KEY = 'blr-bank-wallet-v1'
const MAX_TRANSACTIONS = 80

export function generateUpiTxId(prefix: 'BLRUPI' | 'BLRCSH' | 'BLRBNK' = 'BLRUPI'): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6)
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `${prefix}${stamp}${rand}`
}

export function createDefaultBankWallet(migratedCash = 500): BankWalletState {
  const safeCash = Math.max(0, Math.round(migratedCash))
  return {
    cashBalance: safeCash,
    bankBalance: 500,
    upiId: 'driver.rapidtaxi@okblr',
    accountNo: 'XXXX-XXXX-4821',
    accountHolder: 'Bengaluru Driver',
    bankName: 'Namma Digital Bank (Simulated)',
    transactions: [
      {
        id: 'init-bank-0',
        txId: 'BLRBNKOPEN01',
        kind: 'reward',
        channel: 'bank',
        amount: 500,
        title: 'Opening Bank Balance',
        subtitle: 'Simulated in-game account',
        balanceAfter: 500,
        at: Date.now(),
      },
    ],
  }
}

export function loadBankWallet(fallbackLegacyWallet = 500): BankWalletState {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BANK_WALLET_STORAGE_KEY) : null
    if (!raw) return createDefaultBankWallet(fallbackLegacyWallet)
    const p = JSON.parse(raw) as Partial<BankWalletState>
    const d = createDefaultBankWallet(fallbackLegacyWallet)
    return {
      cashBalance: typeof p.cashBalance === 'number' && Number.isFinite(p.cashBalance) ? Math.max(0, Math.round(p.cashBalance)) : d.cashBalance,
      bankBalance: typeof p.bankBalance === 'number' && Number.isFinite(p.bankBalance) ? Math.max(0, Math.round(p.bankBalance)) : d.bankBalance,
      upiId: typeof p.upiId === 'string' && p.upiId.includes('@') ? p.upiId : d.upiId,
      accountNo: typeof p.accountNo === 'string' ? p.accountNo : d.accountNo,
      accountHolder: typeof p.accountHolder === 'string' ? p.accountHolder : d.accountHolder,
      bankName: typeof p.bankName === 'string' ? p.bankName : d.bankName,
      transactions: Array.isArray(p.transactions) ? p.transactions.slice(0, MAX_TRANSACTIONS) : [],
    }
  } catch {
    return createDefaultBankWallet(fallbackLegacyWallet)
  }
}

export function saveBankWallet(state: BankWalletState): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(BANK_WALLET_STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* ignore storage quota */
  }
}

function appendTx(state: BankWalletState, tx: Omit<BankTransaction, 'id' | 'at'>): BankWalletState {
  const entry: BankTransaction = {
    ...tx,
    id: `tx-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    at: Date.now(),
  }
  return {
    ...state,
    transactions: [entry, ...state.transactions].slice(0, MAX_TRANSACTIONS),
  }
}

/** Credit a completed ride fare in CASH directly to the Cash Wallet. */
export function receiveCashFare(
  state: BankWalletState,
  amount: number,
  title: string,
  subtitle?: string,
): { next: BankWalletState; tx: BankTransaction } {
  const credit = Math.max(0, Math.round(amount))
  const nextCash = state.cashBalance + credit
  const updated = appendTx(
    { ...state, cashBalance: nextCash },
    {
      txId: generateUpiTxId('BLRCSH'),
      kind: 'cash_fare',
      channel: 'cash',
      amount: credit,
      title,
      subtitle: subtitle ?? 'Received in Cash Wallet',
      balanceAfter: nextCash,
    },
  )
  return { next: updated, tx: updated.transactions[0] }
}

/** Credit a completed ride fare via SIMULATED UPI directly to the in-game Bank Account. */
export function receiveUpiFare(
  state: BankWalletState,
  amount: number,
  title: string,
  subtitle?: string,
): { next: BankWalletState; tx: BankTransaction } {
  const credit = Math.max(0, Math.round(amount))
  const nextBank = state.bankBalance + credit
  const updated = appendTx(
    { ...state, bankBalance: nextBank },
    {
      txId: generateUpiTxId('BLRUPI'),
      kind: 'upi_fare',
      channel: 'upi',
      amount: credit,
      title,
      subtitle: subtitle ?? `Credited to ${state.upiId}`,
      balanceAfter: nextBank,
    },
  )
  return { next: updated, tx: updated.transactions[0] }
}

/** Record an expense debit (prefers Cash or Bank, splits cleanly if combined balance suffices). */
export function debitExpense(
  state: BankWalletState,
  amount: number,
  kind: BankTxKind,
  title: string,
  preferredChannel: 'cash' | 'bank' = 'cash',
  subtitle?: string,
): { ok: boolean; next: BankWalletState; error?: string; paidFromCash: number; paidFromBank: number } {
  const cost = Math.max(0, Math.round(amount))
  if (cost === 0) return { ok: true, next: state, paidFromCash: 0, paidFromBank: 0 }
  const totalAvailable = state.cashBalance + state.bankBalance
  if (totalAvailable < cost) {
    return {
      ok: false,
      next: state,
      error: `Insufficient funds (need ₹${cost - totalAvailable} more).`,
      paidFromCash: 0,
      paidFromBank: 0,
    }
  }

  let fromCash = 0
  let fromBank = 0
  if (preferredChannel === 'cash') {
    fromCash = Math.min(state.cashBalance, cost)
    fromBank = cost - fromCash
  } else {
    fromBank = Math.min(state.bankBalance, cost)
    fromCash = cost - fromBank
  }

  let next: BankWalletState = {
    ...state,
    cashBalance: state.cashBalance - fromCash,
    bankBalance: state.bankBalance - fromBank,
  }
  if (fromCash > 0) {
    next = appendTx(next, {
      txId: generateUpiTxId('BLRCSH'),
      kind,
      channel: 'cash',
      amount: -fromCash,
      title,
      subtitle: subtitle ?? 'Paid from Cash Wallet',
      balanceAfter: next.cashBalance,
    })
  }
  if (fromBank > 0) {
    next = appendTx(next, {
      txId: generateUpiTxId('BLRBNK'),
      kind,
      channel: 'bank',
      amount: -fromBank,
      title,
      subtitle: subtitle ?? 'Debited from Bank Account',
      balanceAfter: next.bankBalance,
    })
  }
  return { ok: true, next, paidFromCash: fromCash, paidFromBank: fromBank }
}

/** Credit a career reward / non-fare bonus. */
export function creditReward(
  state: BankWalletState,
  amount: number,
  title: string,
  channel: 'cash' | 'bank' = 'bank',
): BankWalletState {
  const credit = Math.max(0, Math.round(amount))
  if (credit <= 0) return state
  if (channel === 'bank') {
    const nextBank = state.bankBalance + credit
    return appendTx(
      { ...state, bankBalance: nextBank },
      {
        txId: generateUpiTxId('BLRBNK'),
        kind: 'reward',
        channel: 'bank',
        amount: credit,
        title,
        subtitle: 'Credited to Bank Account',
        balanceAfter: nextBank,
      },
    )
  }
  const nextCash = state.cashBalance + credit
  return appendTx(
    { ...state, cashBalance: nextCash },
    {
      txId: generateUpiTxId('BLRCSH'),
      kind: 'reward',
      channel: 'cash',
      amount: credit,
      title,
      subtitle: 'Added to Cash Wallet',
      balanceAfter: nextCash,
    },
  )
}

/** Transfer cash into the simulated bank account (CDM deposit). */
export function depositCashToBank(
  state: BankWalletState,
  amount: number,
): { ok: boolean; next: BankWalletState; error?: string } {
  const amt = Math.max(0, Math.round(amount))
  if (amt <= 0) return { ok: false, next: state, error: 'Enter a valid amount.' }
  if (state.cashBalance < amt) return { ok: false, next: state, error: 'Insufficient cash balance.' }
  const nextCash = state.cashBalance - amt
  const nextBank = state.bankBalance + amt
  const next = appendTx(
    { ...state, cashBalance: nextCash, bankBalance: nextBank },
    {
      txId: generateUpiTxId('BLRBNK'),
      kind: 'deposit',
      channel: 'bank',
      amount: amt,
      title: 'Cash Deposited to Bank',
      subtitle: `Cash Wallet → ${state.accountNo}`,
      balanceAfter: nextBank,
    },
  )
  return { ok: true, next }
}

/** Withdraw money from the simulated bank account into Cash Wallet (ATM). */
export function withdrawBankToCash(
  state: BankWalletState,
  amount: number,
): { ok: boolean; next: BankWalletState; error?: string } {
  const amt = Math.max(0, Math.round(amount))
  if (amt <= 0) return { ok: false, next: state, error: 'Enter a valid amount.' }
  if (state.bankBalance < amt) return { ok: false, next: state, error: 'Insufficient bank balance.' }
  const nextCash = state.cashBalance + amt
  const nextBank = state.bankBalance - amt
  const next = appendTx(
    { ...state, cashBalance: nextCash, bankBalance: nextBank },
    {
      txId: generateUpiTxId('BLRCSH'),
      kind: 'withdraw',
      channel: 'cash',
      amount: amt,
      title: 'ATM Cash Withdrawal',
      subtitle: `${state.accountNo} → Cash Wallet`,
      balanceAfter: nextCash,
    },
  )
  return { ok: true, next }
}

export interface StatementSummary {
  totalCombined: number
  cashEarned: number
  upiEarned: number
  fuelExpenses: number
  repairExpenses: number
  loanPayments: number
  otherExpenses: number
  netFlow: number
}

export function getStatementSummary(state: BankWalletState): StatementSummary {
  let cashEarned = 0
  let upiEarned = 0
  let fuelExpenses = 0
  let repairExpenses = 0
  let loanPayments = 0
  let otherExpenses = 0
  for (const tx of state.transactions) {
    if (tx.kind === 'cash_fare' && tx.amount > 0) cashEarned += tx.amount
    else if (tx.kind === 'upi_fare' && tx.amount > 0) upiEarned += tx.amount
    else if (tx.kind === 'fuel' && tx.amount < 0) fuelExpenses += Math.abs(tx.amount)
    else if (tx.kind === 'repair' && tx.amount < 0) repairExpenses += Math.abs(tx.amount)
    else if ((tx.kind === 'loan_down' || tx.kind === 'loan_emi' || tx.kind === 'loan_payoff') && tx.amount < 0) {
      loanPayments += Math.abs(tx.amount)
    } else if (tx.amount < 0 && tx.kind !== 'deposit' && tx.kind !== 'withdraw') {
      otherExpenses += Math.abs(tx.amount)
    }
  }
  const netFlow = cashEarned + upiEarned - (fuelExpenses + repairExpenses + loanPayments + otherExpenses)
  return {
    totalCombined: state.cashBalance + state.bankBalance,
    cashEarned,
    upiEarned,
    fuelExpenses,
    repairExpenses,
    loanPayments,
    otherExpenses,
    netFlow,
  }
}

/** Deterministic pseudo-QR matrix generator for the SIMULATED in-game UPI QR code. */
export function buildSimulatedQrMatrix(payload: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))
  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4
        grid[r0 + r][c0 + c] = border || center
      }
    }
  }
  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  let hash = 2166136261
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)
      if (inFinder) continue
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0
        continue
      }
      hash ^= (r * 31 + c * 17) | 0
      hash = Math.imul(hash, 16777619)
      grid[r][c] = ((hash >>> 0) % 100) < 52
    }
  }
  return grid
}
