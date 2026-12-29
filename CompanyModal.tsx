import { useEffect, useState } from 'react'
import {
  COMPANY_LOGOS,
  COMPANY_TYPES,
  EMPLOYEE_CANDIDATES,
  EMPLOYEE_ROLE_LABELS,
  FLEET_CATALOG,
  ROUTES_BY_CLASS,
  roleMatchesVehicle,
  type AccountKind,
  type CompanySave,
  type CompanyType,
  type EmployeeCandidate,
  type FleetCatalogItem,
  type PlayerProfile,
} from './company'
import {
  fetchCompanyLeaderboard,
  isSupabaseConfigured,
  linkGoogleToGuest,
  type LeaderboardEntry,
} from './supabaseClient'

type Tab = 'overview' | 'fleet' | 'employees' | 'contracts' | 'finances' | 'profile'

function CompanyBadge({ logoId, size = 38 }: { logoId: string; size?: number }) {
  const logo = COMPANY_LOGOS.find((l) => l.id === logoId) ?? COMPANY_LOGOS[0]
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-xl border border-white/20 shadow"
      style={{ width: size, height: size, backgroundColor: logo.bg }}
    >
      <svg viewBox="0 0 24 24" style={{ width: size * 0.58, height: size * 0.58 }} fill="none" stroke={logo.accent} strokeWidth="2.2">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4v16M4 12h16" />
        <circle cx="12" cy="12" r="2.2" fill={logo.accent} />
      </svg>
    </div>
  )
}

export function CompanyModal({
  profile,
  wallet,
  careerLevel,
  reputation,
  completedMissions,
  ownedVehicleCount,
  save,
  syncStatus,
  onClose,
  onLogout,
  onSyncNow,
  onCreateCompany,
  onBuyVehicle,
  onSellVehicle,
  onServiceVehicle,
  onAssignRoute,
  onHireEmployee,
  onFireEmployee,
  onAssignDriver,
  onAcceptContract,
  onRefreshContracts,
  onUpgradeGarage,
  onExpandOffice,
  onTransfer,
}: {
  profile: PlayerProfile
  wallet: number
  careerLevel: number
  reputation: number
  completedMissions: number
  ownedVehicleCount: number
  save: CompanySave
  syncStatus: string
  onClose: () => void
  onLogout: () => void
  onSyncNow: () => void
  onCreateCompany: (
    name: string,
    logoId: string,
    type: CompanyType,
    officeMode: 'rented' | 'owned',
    garageMode: 'rented' | 'owned',
  ) => string | null
  onBuyVehicle: (item: FleetCatalogItem) => string | null
  onSellVehicle: (vehicleId: string) => void
  onServiceVehicle: (vehicleId: string, kind: 'fuel' | 'repair') => string | null
  onAssignRoute: (vehicleId: string, route: string) => void
  onHireEmployee: (cand: EmployeeCandidate) => string | null
  onFireEmployee: (empId: string) => void
  onAssignDriver: (empId: string, vehicleId: string | null) => void
  onAcceptContract: (contractId: string, vehicleId: string) => string | null
  onRefreshContracts: () => void
  onUpgradeGarage: () => string | null
  onExpandOffice: () => string | null
  onTransfer: (from: AccountKind, to: AccountKind, amount: number) => string | null
}) {
  const cmp = save.company
  const [tab, setTab] = useState<Tab>(cmp ? 'overview' : 'overview')
  const [notice, setNotice] = useState<string | null>(null)

  // Company creation wizard state
  const [cName, setCName] = useState('')
  const [cLogo, setCLogo] = useState<string>(COMPANY_LOGOS[0].id)
  const [cType, setCType] = useState<CompanyType>('auto_services')
  const [officeMode, setOfficeMode] = useState<'rented' | 'owned'>('rented')
  const [garageMode, setGarageMode] = useState<'rented' | 'owned'>('rented')

  // Transfer form
  const [tFrom, setTFrom] = useState<AccountKind>('personal_bank')
  const [tTo, setTTo] = useState<AccountKind>(cmp ? 'company_bank' : 'personal_cash')
  const [tAmount, setTAmount] = useState('250')

  // Contract vehicle selection map
  const [ctrVeh, setCtrVeh] = useState<Record<string, string>>({})

  // Optional live leaderboard read when Supabase configured
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>([])
  useEffect(() => {
    if (tab === 'profile' && isSupabaseConfigured) {
      fetchCompanyLeaderboard().then(setLeaders)
    }
  }, [tab])

  const notify = (errOrOk: string | null, okText?: string) => {
    if (errOrOk) setNotice(errOrOk)
    else if (okText) setNotice(okText)
  }

  const totalBalance = wallet + save.personalBank
  const selectedType = COMPANY_TYPES.find((x) => x.id === cType) ?? COMPANY_TYPES[0]
  const officeCost = officeMode === 'owned' ? 450 : 80
  const garageCost = garageMode === 'owned' ? 500 : 90
  const totalSetupCost = selectedType.setupCost + officeCost + garageCost
  const unlocked = reputation >= 25 || careerLevel >= 2

  const handleCreate = () => {
    const err = onCreateCompany(cName, cLogo, cType, officeMode, garageMode)
    if (err) setNotice(err)
    else {
      setNotice('Transport company registered successfully!')
      setTab('overview')
    }
  }

  const netProfit = cmp ? cmp.dailyRevenue - cmp.operatingExpenses : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2.5 text-white sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-emerald-950 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2.5">
            {cmp && <CompanyBadge logoId={cmp.logoId} size={36} />}
            <div>
              <h2 className="text-lg font-black text-amber-400">
                {cmp ? cmp.name : 'Transport Company & Player Hub'}
              </h2>
              <p className="text-[11px] text-emerald-100/80">
                {cmp ? `ID: ${cmp.companyCode} · Rep ${cmp.reputation}` : `Player ${profile.playerCode} · ${profile.displayName}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="rounded-lg bg-black/45 px-2.5 py-1 text-amber-300">Cash ₹{wallet}</span>
            <span className="rounded-lg bg-black/45 px-2.5 py-1 text-sky-300">Bank ₹{save.personalBank}</span>
            {cmp && <span className="rounded-lg bg-black/45 px-2.5 py-1 text-emerald-300">Co. ₹{cmp.bankBalance}</span>}
            <button type="button" onClick={onClose} className="rounded-lg bg-white/10 px-3 py-1 hover:bg-white/20">
              Close
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-white/10 bg-black/25 px-3 py-2 text-xs font-bold">
          {([
            ['overview', cmp ? 'Dashboard' : 'Start Company'],
            ['fleet', `Fleet${cmp ? ` (${cmp.vehicles.length})` : ''}`],
            ['employees', `Employees${cmp ? ` (${cmp.employees.length})` : ''}`],
            ['contracts', 'Contracts'],
            ['finances', 'Finances'],
            ['profile', 'Profile & Sync'],
          ] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id)
                setNotice(null)
              }}
              className={`shrink-0 rounded-lg px-3 py-1.5 transition ${
                tab === id ? 'bg-amber-400 text-black' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {notice && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="opacity-75 hover:opacity-100">
              ✕
            </button>
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {/* OVERVIEW / CREATE COMPANY */}
          {tab === 'overview' && !cmp && (
            <div className="mx-auto max-w-2xl space-y-3 rounded-2xl border border-white/15 bg-black/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-amber-300">Register Your Transport Company</h3>
                  <p className="text-xs text-emerald-100/80">
                    Unlocks at Career Chapter 2 or Reputation 25 (Current: Ch.{careerLevel}, Rep {reputation})
                  </p>
                </div>
                <span className={`rounded-lg px-2.5 py-1 text-[10px] font-black uppercase ${unlocked ? 'bg-emerald-500/25 text-emerald-200' : 'bg-rose-500/25 text-rose-200'}`}>
                  {unlocked ? 'Eligible' : 'Earn More Rep'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold">
                  Company Name
                  <input
                    type="text"
                    placeholder="e.g. Deccan Express Travels"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    maxLength={60}
                    className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  />
                </label>
                <label className="text-xs font-bold">
                  Company Type
                  <select
                    value={cType}
                    onChange={(e) => setCType(e.target.value as CompanyType)}
                    className="mt-1 w-full rounded-lg border border-white/20 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                  >
                    {COMPANY_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label} (₹{t.setupCost})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-bold">Select Logo Emblem</div>
                <div className="flex flex-wrap gap-2">
                  {COMPANY_LOGOS.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setCLogo(l.id)}
                      className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-semibold ${
                        cLogo === l.id ? 'border-amber-400 bg-amber-400/20' : 'border-white/15 bg-black/30'
                      }`}
                    >
                      <CompanyBadge logoId={l.id} size={22} />
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="mb-1 font-bold text-amber-200">Company Office</div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setOfficeMode('rented')} className={`flex-1 rounded-lg py-1.5 font-bold ${officeMode === 'rented' ? 'bg-amber-400 text-black' : 'bg-white/10'}`}>
                      Rent ₹80
                    </button>
                    <button type="button" onClick={() => setOfficeMode('owned')} className={`flex-1 rounded-lg py-1.5 font-bold ${officeMode === 'owned' ? 'bg-amber-400 text-black' : 'bg-white/10'}`}>
                      Buy ₹450
                    </button>
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 p-2.5">
                  <div className="mb-1 font-bold text-amber-200">Company Garage</div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setGarageMode('rented')} className={`flex-1 rounded-lg py-1.5 font-bold ${garageMode === 'rented' ? 'bg-amber-400 text-black' : 'bg-white/10'}`}>
                      Rent ₹90
                    </button>
                    <button type="button" onClick={() => setGarageMode('owned')} className={`flex-1 rounded-lg py-1.5 font-bold ${garageMode === 'owned' ? 'bg-amber-400 text-black' : 'bg-white/10'}`}>
                      Buy ₹500
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <div className="text-xs">
                  <div className="font-bold text-amber-300">Total Registration Cost: ₹{totalSetupCost}</div>
                  <div className="text-[11px] text-emerald-100/75">
                    Available (Cash + Bank): ₹{totalBalance} · {selectedType.desc}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!unlocked || totalBalance < totalSetupCost || cName.trim().length < 3}
                  onClick={handleCreate}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-black hover:bg-amber-300 disabled:opacity-40"
                >
                  Establish Company
                </button>
              </div>
            </div>
          )}

          {tab === 'overview' && cmp && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  ['Company Bank', `₹${cmp.bankBalance}`, 'text-emerald-300'],
                  ['Net Profit', `₹${netProfit}`, netProfit >= 0 ? 'text-amber-300' : 'text-rose-300'],
                  ['Daily Revenue', `₹${cmp.dailyRevenue}`, 'text-sky-300'],
                  ['Monthly Revenue', `₹${cmp.monthlyRevenue}`, 'text-sky-200'],
                  ['Total / Active Vehicles', `${cmp.vehicles.length} / ${cmp.vehicles.filter((v) => v.status === 'active').length}`, 'text-white'],
                  ['Employees', `${cmp.employees.length}`, 'text-white'],
                  ['Driver Salaries', `₹${cmp.salaryExpenses}`, 'text-rose-200'],
                  ['Maintenance Costs', `₹${cmp.maintenanceExpenses}`, 'text-rose-200'],
                ].map(([label, val, cls]) => (
                  <div key={label} className="rounded-xl border border-white/10 bg-black/35 p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-100/70">{label}</div>
                    <div className={`mt-0.5 text-lg font-black ${cls}`}>{val}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/15 bg-black/30 p-3 text-xs">
                  <div className="font-black text-amber-300">Operations & Facilities</div>
                  <p className="mt-1 text-emerald-100/80">
                    Type: {COMPANY_TYPES.find((t) => t.id === cmp.type)?.label}
                    <br />
                    Office: {cmp.officeMode.toUpperCase()} (Tier {cmp.officeTier}/5)
                    <br />
                    Garage: {cmp.garageMode.toUpperCase()} ({cmp.vehicles.length}/{cmp.garageCapacity} slots)
                    <br />
                    Operating Expenses Total: ₹{cmp.operatingExpenses}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => notify(onUpgradeGarage(), 'Garage upgraded (+4 vehicle slots)!')}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold hover:bg-emerald-600"
                    >
                      Upgrade Garage (₹350)
                    </button>
                    <button
                      type="button"
                      disabled={cmp.officeTier >= 5}
                      onClick={() => notify(onExpandOffice(), 'Office expanded!')}
                      className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-black hover:bg-amber-300 disabled:opacity-40"
                    >
                      Expand Office (₹500)
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/15 bg-black/30 p-3 text-xs">
                  <div className="mb-1.5 font-black text-amber-300">Recent Company Trips</div>
                  {cmp.trips.length === 0 ? (
                    <p className="text-emerald-100/70">Buy a vehicle and assign a driver in the Fleet & Employees tabs to begin earning automated revenue every 20 seconds.</p>
                  ) : (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto">
                      {cmp.trips.slice(0, 8).map((tr) => (
                        <div key={tr.id} className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-1.5">
                          <div>
                            <div className="font-bold">{tr.routeLabel}</div>
                            <div className="text-[10px] text-white/65">{tr.vehicleName} · {tr.driverName} · {tr.distanceKm} km</div>
                          </div>
                          <span className="font-black text-emerald-300">+₹{tr.payout}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* FLEET */}
          {tab === 'fleet' && (
            !cmp ? (
              <div className="rounded-xl bg-black/30 p-6 text-center text-xs text-emerald-100/80">Register your company first in the Dashboard tab.</div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="mb-2 text-sm font-black text-amber-300">Owned Fleet ({cmp.vehicles.length}/{cmp.garageCapacity})</h3>
                  {cmp.vehicles.length === 0 ? (
                    <p className="rounded-xl bg-black/25 p-3 text-xs text-emerald-100/75">No company vehicles yet. Buy one from the showroom list below.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {cmp.vehicles.map((v) => {
                        const drv = cmp.employees.find((e) => e.id === v.assignedDriverId)
                        return (
                          <div key={v.id} className="rounded-xl border border-white/15 bg-black/35 p-3 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-black text-amber-300">{v.name}</div>
                                <div className="text-[10px] text-white/70">{v.registrationNo} · {v.vehicleClass.toUpperCase()} · {v.status.toUpperCase()}</div>
                              </div>
                              <button type="button" onClick={() => { onSellVehicle(v.id); setNotice(`Sold ${v.name}`) }} className="rounded bg-rose-900/70 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-800">
                                Sell ₹{Math.round(v.purchasePrice * 0.65)}
                              </button>
                            </div>
                            <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10px]">
                              <div className="rounded bg-white/5 px-2 py-1">Cond: <b>{v.condition}%</b></div>
                              <div className="rounded bg-white/5 px-2 py-1">Fuel: <b>{v.fuel}%</b></div>
                              <div className="rounded bg-white/5 px-2 py-1">Maint: <b>₹{v.maintenanceCost}</b></div>
                              <div className="rounded bg-white/5 px-2 py-1">Earn: <b>₹{v.dailyEarnings}</b></div>
                              <div className="rounded bg-white/5 px-2 py-1 col-span-2">Driver: <b>{drv ? drv.name : 'Unassigned'}</b></div>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <select
                                value={v.assignedRoute}
                                onChange={(e) => onAssignRoute(v.id, e.target.value)}
                                className="flex-1 rounded bg-black/50 px-2 py-1 text-[10px] text-white"
                              >
                                {ROUTES_BY_CLASS[v.vehicleClass].map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                              <button type="button" onClick={() => notify(onServiceVehicle(v.id, 'fuel'), 'Refuelled')} className="rounded bg-sky-700 px-2 py-1 text-[10px] font-bold hover:bg-sky-600">Refuel</button>
                              <button type="button" onClick={() => notify(onServiceVehicle(v.id, 'repair'), 'Serviced')} className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-bold hover:bg-emerald-600">Repair</button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-black text-amber-300">Buy Fleet Vehicles (Uses Company Bank ₹{cmp.bankBalance})</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {FLEET_CATALOG.map((item) => (
                      <div key={item.id} className="flex flex-col justify-between rounded-xl border border-white/10 bg-black/30 p-3 text-xs">
                        <div>
                          <div className="font-bold text-white">{item.name}</div>
                          <div className="text-[10px] text-emerald-100/70">{item.desc}</div>
                          <div className="mt-1 text-[10px] text-amber-200">
                            Earn ~₹{item.baseEarnPerCycle}/cycle · Maint ₹{item.maintenanceCost}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={cmp.bankBalance < item.price || cmp.vehicles.length >= cmp.garageCapacity}
                          onClick={() => notify(onBuyVehicle(item), `Purchased ${item.name}!`)}
                          className="mt-2 rounded-lg bg-amber-400 py-1.5 text-xs font-black text-black hover:bg-amber-300 disabled:opacity-40"
                        >
                          Buy ₹{item.price}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}

          {/* EMPLOYEES */}
          {tab === 'employees' && (
            !cmp ? (
              <div className="rounded-xl bg-black/30 p-6 text-center text-xs text-emerald-100/80">Register your company first in the Dashboard tab.</div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="mb-2 text-sm font-black text-amber-300">Active Staff ({cmp.employees.length})</h3>
                  {cmp.employees.length === 0 ? (
                    <p className="rounded-xl bg-black/25 p-3 text-xs text-emerald-100/75">No employees hired yet. Recruit drivers, mechanics & office managers below.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {cmp.employees.map((e) => {
                        const isSupport = e.role === 'mechanic' || e.role === 'office_manager'
                        const compatible = cmp.vehicles.filter((v) => roleMatchesVehicle(e.role, v.vehicleClass))
                        return (
                          <div key={e.id} className="rounded-xl border border-white/15 bg-black/35 p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="flex h-8 w-8 items-center justify-center rounded-full font-black text-white" style={{ backgroundColor: e.avatarColor }}>
                                  {e.name[0]}
                                </div>
                                <div>
                                  <div className="font-bold">{e.name}</div>
                                  <div className="text-[10px] text-emerald-200/80">
                                    {EMPLOYEE_ROLE_LABELS[e.role]} · Lv.{e.skill} · ★{e.rating} · ₹{e.salary}/cycle
                                  </div>
                                </div>
                              </div>
                              <button type="button" onClick={() => { onFireEmployee(e.id); setNotice(`Released ${e.name}`) }} className="rounded bg-rose-900/70 px-2 py-1 text-[10px] font-bold text-rose-200">
                                Fire
                              </button>
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                              <span className="rounded bg-white/10 px-2 py-0.5 uppercase">{e.status} · {e.experience} XP</span>
                              {!isSupport && (
                                <select
                                  value={e.assignedVehicleId ?? ''}
                                  onChange={(ev) => onAssignDriver(e.id, ev.target.value || null)}
                                  className="rounded bg-black/50 px-2 py-1 text-white"
                                >
                                  <option value="">Unassigned</option>
                                  {compatible.map((v) => (
                                    <option key={v.id} value={v.id}>{v.name} ({v.registrationNo})</option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-black text-amber-300">Recruit AI Employees</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {EMPLOYEE_CANDIDATES.map((cand) => (
                      <div key={cand.id} className="flex flex-col justify-between rounded-xl border border-white/10 bg-black/30 p-3 text-xs">
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-black text-white" style={{ backgroundColor: cand.avatarColor }}>
                            {cand.name[0]}
                          </div>
                          <div>
                            <div className="font-bold">{cand.name}</div>
                            <div className="text-[10px] text-amber-200">{cand.roleLabel}</div>
                          </div>
                        </div>
                        <div className="mt-2 text-[10px] text-emerald-100/75">
                          Skill Lv.{cand.skill} · ★{cand.rating} · Salary ₹{cand.salary}/cycle
                        </div>
                        <button
                          type="button"
                          disabled={cmp.bankBalance < cand.hireFee}
                          onClick={() => notify(onHireEmployee(cand), `Hired ${cand.name}!`)}
                          className="mt-2 rounded-lg bg-emerald-600 py-1.5 text-xs font-black text-white hover:bg-emerald-500 disabled:opacity-40"
                        >
                          Hire (₹{cand.hireFee})
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}

          {/* CONTRACTS */}
          {tab === 'contracts' && (
            !cmp ? (
              <div className="rounded-xl bg-black/30 p-6 text-center text-xs text-emerald-100/80">Register your company first in the Dashboard tab.</div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-amber-300">Business Contracts & Tenders</h3>
                  <button type="button" onClick={onRefreshContracts} className="rounded-lg bg-white/10 px-3 py-1 text-xs font-bold hover:bg-white/20">
                    Refresh Offers
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {cmp.contracts.map((c) => {
                    const matching = cmp.vehicles.filter((v) => v.vehicleClass === c.requiredClass)
                    const chosen = ctrVeh[c.id] || matching[0]?.id || ''
                    return (
                      <div key={c.id} className="rounded-xl border border-white/15 bg-black/35 p-3 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-black text-amber-300">{c.title}</div>
                            <div className="text-[10px] text-white/70">{c.client} · Needs: {c.requiredClass.toUpperCase()}</div>
                          </div>
                          <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            c.status === 'completed' ? 'bg-emerald-500/30 text-emerald-200'
                              : c.status === 'failed' ? 'bg-rose-500/30 text-rose-200'
                                : c.status === 'active' ? 'bg-amber-400/25 text-amber-200'
                                  : 'bg-white/10 text-white/80'
                          }`}>
                            {c.status === 'active' ? `${c.remainingSec}s left` : c.status}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[10px] text-emerald-100/80">
                          Payout: <b className="text-emerald-300">₹{c.payout}</b> · Penalty: <b className="text-rose-300">₹{c.penalty}</b> · Deadline: {c.durationSec}s
                        </div>
                        {c.status === 'available' && (
                          <div className="mt-2 flex gap-1.5">
                            <select
                              value={chosen}
                              onChange={(ev) => setCtrVeh({ ...ctrVeh, [c.id]: ev.target.value })}
                              className="flex-1 rounded bg-black/50 px-2 py-1 text-[10px]"
                            >
                              {matching.length === 0 ? (
                                <option value="">Buy a {c.requiredClass} first</option>
                              ) : (
                                matching.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.registrationNo})</option>)
                              )}
                            </select>
                            <button
                              type="button"
                              disabled={!chosen}
                              onClick={() => notify(onAcceptContract(c.id, chosen), `Started ${c.title}`)}
                              className="rounded-lg bg-amber-400 px-3 py-1 text-[10px] font-black text-black disabled:opacity-40"
                            >
                              Assign
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          )}

          {/* FINANCES */}
          {tab === 'finances' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-amber-400/25 bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-amber-200/80">Personal Cash Wallet</div>
                  <div className="text-xl font-black text-amber-300">₹{wallet}</div>
                </div>
                <div className="rounded-xl border border-sky-400/25 bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-sky-200/80">Personal Bank Account</div>
                  <div className="text-xl font-black text-sky-300">₹{save.personalBank}</div>
                </div>
                <div className="rounded-xl border border-emerald-400/25 bg-black/35 p-3">
                  <div className="text-[10px] uppercase text-emerald-200/80">Company Bank Account</div>
                  <div className="text-xl font-black text-emerald-300">{cmp ? `₹${cmp.bankBalance}` : 'Locked'}</div>
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-black/30 p-3 text-xs">
                <div className="mb-2 font-black text-amber-300">Account Transfer</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <select value={tFrom} onChange={(e) => setTFrom(e.target.value as AccountKind)} className="rounded-lg bg-black/50 px-2 py-2">
                    <option value="personal_cash">From: Personal Cash</option>
                    <option value="personal_bank">From: Personal Bank</option>
                    {cmp && <option value="company_bank">From: Company Bank</option>}
                  </select>
                  <select value={tTo} onChange={(e) => setTTo(e.target.value as AccountKind)} className="rounded-lg bg-black/50 px-2 py-2">
                    <option value="personal_bank">To: Personal Bank</option>
                    <option value="personal_cash">To: Personal Cash</option>
                    {cmp && <option value="company_bank">To: Company Bank</option>}
                  </select>
                  <input type="number" min={1} value={tAmount} onChange={(e) => setTAmount(e.target.value)} className="rounded-lg bg-black/50 px-3 py-2" placeholder="Amount ₹" />
                  <button
                    type="button"
                    onClick={() => notify(onTransfer(tFrom, tTo, Number(tAmount)), `Transferred ₹${tAmount}`)}
                    className="rounded-lg bg-amber-400 px-3 py-2 font-black text-black hover:bg-amber-300"
                  >
                    Transfer
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-black/30 p-3 text-xs">
                <div className="mb-2 font-black text-amber-300">Transaction Ledger ({save.transactions.length})</div>
                {save.transactions.length === 0 ? (
                  <p className="text-emerald-100/70">No transactions recorded yet.</p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {save.transactions.slice(0, 30).map((tx) => {
                      const credit = tx.txType === 'income' || tx.txType === 'transfer_in' || tx.txType === 'sale'
                      return (
                        <div key={tx.id} className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-1.5">
                          <div>
                            <div className="font-semibold">{tx.description}</div>
                            <div className="text-[10px] text-white/60">
                              {tx.account.replace('_', ' ')} · {tx.txType.replace('_', ' ')}
                            </div>
                          </div>
                          <span className={`font-black ${credit ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {credit ? '+' : '-'}₹{tx.amount}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PROFILE & MULTIPLAYER-READY */}
          {tab === 'profile' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-white/15 bg-black/35 p-4 text-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-400 bg-emerald-800 text-lg font-black">
                    {profile.displayName[0]?.toUpperCase() || 'D'}
                  </div>
                  <div>
                    <div className="text-base font-black text-amber-300">{profile.displayName}</div>
                    <div className="text-[11px] text-emerald-100/80">@{profile.username} · ID {profile.playerCode}</div>
                    <div className="text-[10px] text-white/60">
                      Registered {new Date(profile.registeredAt).toLocaleDateString()} · {profile.isGuest ? 'Guest Account' : profile.provider.toUpperCase()}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-white/5 p-2">Career Level: <b>{careerLevel}</b></div>
                  <div className="rounded-lg bg-white/5 p-2">Reputation: <b>{reputation}</b></div>
                  <div className="rounded-lg bg-white/5 p-2">Missions Done: <b>{completedMissions}</b></div>
                  <div className="rounded-lg bg-white/5 p-2">Owned Vehicles: <b>{ownedVehicleCount}</b></div>
                </div>

                <div className="rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] text-emerald-100/85">
                  Sync status: <b>{syncStatus}</b>
                </div>

                <div className="flex flex-wrap gap-2">
                  {profile.isGuest && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await linkGoogleToGuest()
                        if (res.error) setNotice(res.error)
                        else setNotice('Redirecting to Google to link your guest progress...')
                      }}
                      className="rounded-lg bg-sky-600 px-3 py-2 font-bold hover:bg-sky-500"
                    >
                      Link Google Account
                    </button>
                  )}
                  <button type="button" onClick={onSyncNow} className="rounded-lg bg-emerald-700 px-3 py-2 font-bold hover:bg-emerald-600">
                    Sync Progress Now
                  </button>
                  <button type="button" onClick={onLogout} className="rounded-lg bg-rose-800 px-3 py-2 font-bold hover:bg-rose-700">
                    Logout
                  </button>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-white/15 bg-black/35 p-4 text-xs">
                <div className="font-black text-amber-300">Multiplayer-Ready Schema Status</div>
                <p className="text-emerald-100/80">
                  Your database migration includes <code>company_members</code>, <code>company_invites</code>, and the{' '}
                  <code>company_leaderboard</code> view with strict Row Level Security so future co-op hiring, partnerships, and company rankings can be enabled cleanly.
                </p>
                <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  Live multiplayer invites and shared driving sessions are not active yet — only solo play and cloud-synced company management are currently live.
                </div>

                {leaders.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-bold text-emerald-200">Top Registered Companies</div>
                    {leaders.map((l, idx) => (
                      <div key={l.company_code} className="flex items-center justify-between rounded bg-white/5 px-2.5 py-1.5">
                        <span>#{idx + 1} {l.name} ({l.company_code})</span>
                        <span className="font-bold text-amber-300">Rep {l.reputation}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
