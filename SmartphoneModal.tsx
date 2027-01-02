import { useEffect, useMemo, useState } from 'react'
import { MapView, type P } from './gps'
import {
  BUS_ROUTES,
  buildBusDispatchJob,
  filterOffersForVehicleDef,
  generateDeliveryOrdersForVehicle,
  generateLateNightJobs,
  generateRideOffers,
  getCompatibleDispatchKindsForVehicle,
  getDriverLevel,
  getNextBusArrivalSec,
  getVehicleJobLabel,
  getVehicleJobRole,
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
import { getVehicleDef, type VehicleCategory, type VehicleDef } from './catalog'
import type { CombatSettings } from './src/modules/combatSettings'
import type { IstClockSnapshot, TimeSettings } from './src/modules/istTime'
import {
  BENGALURU_HOSPITALS,
  BENGALURU_POLICE_STATIONS,
  type PoliceStationSpawn,
} from './src/modules/safeSpawn'
import {
  AI_DRIVER_ROSTER,
  getDriverProfile,
  getEligibleFleetVehicles,
  type AiCabSaveState,
} from './src/modules/aiCabService'
import { getStableNpcName } from './src/modules/npcNames'
import { subscribeKillFeed, type KillFeedEntry } from './src/modules/killFeed'
import { WEAPON_LIST, type WeaponId } from './src/modules/weaponSystem'

export type PhoneTab =
  | 'jobs'
  | 'rides'
  | 'food'
  | 'bus'
  | 'garage'
  | 'map'
  | 'character'
  | 'settings'
  | 'messages'
  | 'help'
  | 'bank'
  | 'wallet'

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
  vehicleDef,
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
  // Main Menu Hub props
  ownedVehicleIds,
  selectedVehicleId,
  onSelectVehicle,
  onSpawnVehicleNearYou,
  onStoreVehicle,
  onOpenShowroom,
  onNavigateTo,
  onRespawnPoliceStation,
  playerHp = 100,
  wantedLevel = 0,
  activeWeaponId = 'unarmed',
  onSelectWeapon,
  combatSettings,
  onCombatSettingsChange,
  istClock,
  timeSettings,
  onTimeSettingsChange,
  muted,
  onToggleMute,
  onOpenControlEditor,
  onOpenGraphics,
  onSaveGame,
  savedFlag,
  aiCabState,
  onHireAiDriver,
  onAssignAiVehicle,
  onToggleAiDriverPause,
  onRemoveAiDriver,
  onReplaceAiDriver,
  onCollectAiEarnings,
}: {
  open: boolean
  onClose: () => void
  vehicleCategory: VehicleCategory
  vehicleDef?: Pick<VehicleDef, 'id' | 'name' | 'category' | 'seats'>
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
  ownedVehicleIds?: string[]
  selectedVehicleId?: string
  onSelectVehicle?: (id: string) => void
  onSpawnVehicleNearYou?: (id: string) => void
  onStoreVehicle?: () => void
  onOpenShowroom?: () => void
  onNavigateTo?: (pos: P, name: string) => void
  onRespawnPoliceStation?: (station: PoliceStationSpawn) => void
  playerHp?: number
  wantedLevel?: number
  activeWeaponId?: WeaponId
  onSelectWeapon?: (id: WeaponId) => void
  combatSettings?: CombatSettings
  onCombatSettingsChange?: (next: CombatSettings) => void
  istClock?: IstClockSnapshot
  timeSettings?: TimeSettings
  onTimeSettingsChange?: (next: TimeSettings) => void
  muted?: boolean
  onToggleMute?: () => void
  onOpenControlEditor?: () => void
  onOpenGraphics?: () => void
  onSaveGame?: () => void
  savedFlag?: boolean
  aiCabState?: AiCabSaveState
  onHireAiDriver?: (driverId: string) => void
  onAssignAiVehicle?: (driverId: string, vehicleId: string | null) => void
  onToggleAiDriverPause?: (driverId: string, paused: boolean) => void
  onRemoveAiDriver?: (driverId: string) => void
  onReplaceAiDriver?: (oldDriverId: string, newDriverId: string) => void
  onCollectAiEarnings?: () => void
}) {
  const effectiveDef = useMemo<Pick<VehicleDef, 'id' | 'name' | 'category' | 'seats'>>(
    () =>
      vehicleDef ?? {
        id: vehicleCategory === 'bus' ? 'citybus' : vehicleCategory === 'auto' ? 'auto' : vehicleCategory === 'bike' ? 'scooter' : 'modern',
        name: vehicleCategory,
        category: vehicleCategory,
        seats: vehicleCategory === 'bus' ? 42 : vehicleCategory === 'car' ? 4 : vehicleCategory === 'auto' ? 3 : 2,
      },
    [vehicleDef, vehicleCategory],
  )
  const jobRole = useMemo(() => getVehicleJobRole(effectiveDef), [effectiveDef])
  const compatibleKinds = useMemo(() => getCompatibleDispatchKindsForVehicle(effectiveDef), [effectiveDef])
  const hasPassengerRides = compatibleKinds.includes('BikeTaxi') || compatibleKinds.includes('Auto') || compatibleKinds.includes('CarTaxi')
  const hasDeliveryOrders = compatibleKinds.includes('Delivery')
  const hasBusRoutes = compatibleKinds.includes('Bus')
  const isCargoVehicle = jobRole === 'cargo_only'
  const isPoliceVehicle = jobRole === 'police_patrol'

  const allowedTabs = useMemo<PhoneTab[]>(() => {
    const tabs: PhoneTab[] = ['jobs', 'garage', 'map']
    if (hasPassengerRides) tabs.push('rides')
    if (hasDeliveryOrders) tabs.push('food')
    if (hasBusRoutes) tabs.push('bus')
    tabs.push('character', 'messages', 'bank', 'wallet', 'settings', 'help')
    return tabs
  }, [hasPassengerRides, hasDeliveryOrders, hasBusRoutes])

  const defaultTab: PhoneTab = initialTab && allowedTabs.includes(initialTab)
    ? initialTab
    : hasPassengerRides
      ? 'rides'
      : hasDeliveryOrders
        ? 'food'
        : hasBusRoutes
          ? 'bus'
          : 'jobs'
  const [tab, setTab] = useState<PhoneTab>(defaultTab)
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / 15000))
  const [tickSec, setTickSec] = useState(() => Math.floor(Date.now() / 1000))
  const [bankMsg, setBankMsg] = useState('')
  const [showQr, setShowQr] = useState(true)
  const [rejectedIds, setRejectedIds] = useState<Record<string, boolean>>({})
  const [jobCategory, setJobCategory] = useState<'taxi' | 'bike' | 'delivery' | 'premium' | 'night' | 'business'>('night')
  const [feedEntries, setFeedEntries] = useState<KillFeedEntry[]>([])
  const [garageNotice, setGarageNotice] = useState('')

  useEffect(() => {
    setTab((prev) => (allowedTabs.includes(prev) ? prev : 'jobs'))
  }, [allowedTabs])

  useEffect(() => {
    if (open) {
      setBankMsg('')
      setGarageNotice('')
      if (initialTab && allowedTabs.includes(initialTab)) {
        setTab(initialTab)
      }
    }
  }, [open, initialTab, allowedTabs])

  useEffect(() => {
    setBankMsg('')
  }, [tab])

  useEffect(() => {
    if (!open) return
    const id = setInterval(() => setTickSec(Math.floor(Date.now() / 1000)), 1000)
    const unsub = subscribeKillFeed(setFeedEntries)
    return () => {
      clearInterval(id)
      unsub()
    }
  }, [open])

  const level = getDriverLevel(dispatchSave)
  const rideOffers = useMemo(
    () => (hasPassengerRides ? filterOffersForVehicleDef(effectiveDef, generateRideOffers(level, seed)) : []),
    [hasPassengerRides, effectiveDef, level, seed],
  )
  const foodOrders = useMemo(
    () => (hasDeliveryOrders ? generateDeliveryOrdersForVehicle(effectiveDef, level, seed) : []),
    [hasDeliveryOrders, effectiveDef, level, seed],
  )
  const nightJobs = useMemo(
    () => generateLateNightJobs(level, effectiveDef, istClock?.isLateNight ?? false, seed),
    [level, effectiveDef, istClock?.isLateNight, seed],
  )
  const statement = useMemo(() => getStatementSummary(bankWallet), [bankWallet])

  const ownedDefs = useMemo(() => {
    const ids = ownedVehicleIds && ownedVehicleIds.length > 0 ? ownedVehicleIds : [effectiveDef.id]
    return ids.map((id) => getVehicleDef(id))
  }, [ownedVehicleIds, effectiveDef.id])

  if (!open) return null

  const vehicleLabel = getVehicleJobLabel(effectiveDef)
  const nextUnlockTrips = Math.max(0, level * 3 - dispatchSave.totalCompleted)
  const clockLabel = istClock
    ? istClock.mode === 'ist_realtime'
      ? istClock.istFormatted
      : `${istClock.gameFormatted} · Real ${istClock.istFormatted}`
    : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  const activeWeaponDef = WEAPON_LIST.find((w) => w.id === activeWeaponId) ?? WEAPON_LIST[0]

  const dockItems: Array<[PhoneTab, string, string]> = [
    ['jobs', 'Jobs', '💼'],
    ['garage', 'Garage', '🚗'],
    ['map', 'Map', '🗺️'],
    ...(hasPassengerRides
      ? ([[
          'rides',
          vehicleCategory === 'bike' ? 'Bike' : vehicleCategory === 'auto' ? 'Auto' : 'Taxi',
          vehicleCategory === 'bike' ? '🏍️' : vehicleCategory === 'auto' ? '🛺' : '🚕',
        ]] as Array<[PhoneTab, string, string]>)
      : []),
    ...(hasDeliveryOrders
      ? ([[
          'food',
          isCargoVehicle ? 'Cargo' : jobRole === 'food_truck' ? 'Catering' : 'Delivery',
          isCargoVehicle ? '📦' : '🍔',
        ]] as Array<[PhoneTab, string, string]>)
      : []),
    ...(hasBusRoutes ? ([['bus', 'Bus', '🚌']] as Array<[PhoneTab, string, string]>) : []),
    ['character', 'Char', '🧑'],
    ['messages', 'Msgs', '💬'],
    ['bank', 'Bank', '💳'],
    ['wallet', 'Stats', '📊'],
    ['settings', 'Settings', '⚙️'],
    ['help', 'Help', '💾'],
  ]

  const visibleNightJobs = nightJobs.filter((j) => !rejectedIds[j.id])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-3 backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
      onClick={onClose}
    >
      {/* Responsive Smartphone / Tablet Main Menu Bezel */}
      <div
        className="flex h-[92dvh] max-h-[720px] w-full max-w-[440px] sm:max-w-[500px] flex-col overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] border-4 sm:border-[5px] border-slate-800 bg-slate-950 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Status Bar with IST Clock & Mode Badge */}
        <div className="flex shrink-0 items-center justify-between gap-2 bg-slate-900 px-3.5 sm:px-5 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold text-slate-200">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate tabular-nums text-white">{clockLabel}</span>
            {istClock?.isLateNight && (
              <span className="shrink-0 rounded bg-indigo-500/30 px-1.5 py-0.5 text-[8px] font-black uppercase text-indigo-200">
                Night Jobs
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-amber-300 tabular-nums">★ {dispatchSave.rating.toFixed(1)}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close phone"
              className="min-h-[30px] rounded-lg bg-white/15 px-2.5 text-[11px] font-bold text-white hover:bg-white/25 active:scale-95 transition"
            >
              Close
            </button>
          </div>
        </div>

        {/* Active Trip Banner inside Phone */}
        {activeJob && (
          <div className="flex shrink-0 items-center justify-between border-b border-amber-400/30 bg-emerald-950 px-3 py-1.5 text-[11px]">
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
              className="min-h-[30px] shrink-0 rounded-lg bg-rose-700/85 px-2.5 text-[10px] font-bold hover:bg-rose-600"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Vehicle-specific role notice for Patrol vehicles */}
        {isPoliceVehicle && (
          <div className="shrink-0 border-b border-sky-500/30 bg-sky-950/90 px-3 py-1.5 text-[10px] text-sky-200">
            <span className="font-black text-sky-300">{effectiveDef.name}:</span> Police Patrol &amp; Free Roam only. Select a civilian vehicle in Garage for jobs.
          </div>
        )}

        {/* Main Screen Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-950 p-2.5 sm:p-3">
          {/* JOBS HUB — Cleanly Structured: Taxi, Bike Taxi, Delivery, Premium, Night & Business/AI Cab */}
          {tab === 'jobs' && (() => {
            const dedupe = (list: DispatchOffer[]) => {
              const seen = new Set<string>()
              return list.filter((o) => {
                if (rejectedIds[o.id] || seen.has(o.id)) return false
                seen.add(o.id)
                return true
              })
            }
            const taxiList = dedupe(rideOffers.filter((o) => o.kind === 'CarTaxi' || o.kind === 'Auto'))
            const bikeList = dedupe(rideOffers.filter((o) => o.kind === 'BikeTaxi'))
            const deliveryList = dedupe(foodOrders)
            const premiumList = dedupe([
              ...rideOffers.filter((o) => o.kind === 'CarTaxi' && (o.baseFare >= 1200 || /prime|executive|airport|luxury/i.test(o.title))),
              ...visibleNightJobs.filter((o) => o.riskLevel !== 'high'),
            ])
            const fleetVehicles = getEligibleFleetVehicles(ownedVehicleIds && ownedVehicleIds.length > 0 ? ownedVehicleIds : [effectiveDef.id])
            const hiredList = aiCabState?.drivers ?? []
            const usedVehicleIds = new Set(hiredList.map((d) => d.assignedVehicleId).filter(Boolean) as string[])
            const pendingFleetEarnings = hiredList.reduce((acc, d) => acc + Math.round(d.pendingCollect), 0)
            const availableToHire = AI_DRIVER_ROSTER.filter((p) => !hiredList.some((h) => h.driverId === p.id))

            const renderOfferCard = (offer: DispatchOffer, descFallback: string) => {
              const riskBadge =
                offer.riskLevel === 'high'
                  ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                  : offer.riskLevel === 'medium'
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                    : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
              return (
                <div
                  key={offer.id}
                  className={`rounded-xl border p-2.5 ${
                    offer.riskLevel === 'high'
                      ? 'border-rose-500/40 bg-slate-900/95'
                      : 'border-slate-700/80 bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs font-black text-white">{offer.title}</span>
                        {offer.riskLevel && (
                          <span className={`rounded px-1.5 py-0.5 text-[8px] font-black uppercase ${riskBadge}`}>
                            {offer.riskLevel} risk
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-300">
                        {offer.cargoStatus ?? offer.items?.join(', ') ?? descFallback}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-black text-emerald-400">{formatInr(offer.baseFare)}</div>
                      <div className="text-[9px] text-amber-300">+{formatInr(offer.potentialTip)} tip</div>
                    </div>
                  </div>
                  <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-400">
                    <div><b className="text-cyan-300">Pickup:</b> {offer.pickupName}</div>
                    <div><b className="text-emerald-300">Destination:</b> {offer.dropoffName} · {formatDist(offer.distanceM)}</div>
                    <div>
                      <b className="text-amber-300">Vehicle:</b> {offer.eligibleVehicleLabel ?? vehicleLabel}
                      {offer.timeLimitSec ? ` · Limit ${formatDuration(offer.timeLimitSec)}` : ''}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRejectedIds((r) => ({ ...r, [offer.id]: true }))}
                      className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-slate-300 hover:bg-white/15"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAcceptOffer(offer)
                        onClose()
                      }}
                      className="rounded-lg bg-emerald-400 px-3 py-1 text-[10px] font-black text-slate-950 hover:bg-emerald-300"
                    >
                      Accept
                    </button>
                  </div>
                </div>
              )
            }

            const catTabs: Array<{ id: typeof jobCategory; label: string; count?: number }> = [
              { id: 'taxi', label: 'Taxi', count: taxiList.length },
              { id: 'bike', label: 'Bike Taxi', count: bikeList.length },
              { id: 'delivery', label: 'Delivery', count: deliveryList.length },
              { id: 'premium', label: 'Premium', count: premiumList.length },
              { id: 'night', label: 'Night', count: visibleNightJobs.length },
              { id: 'business', label: 'AI Cabs', count: hiredList.length },
            ]

            return (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-amber-300">Jobs &amp; Business Hub</h3>
                    <p className="text-[10px] text-slate-400">
                      Active: {effectiveDef.name} · {vehicleLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRejectedIds({})
                      setSeed((s) => s + 1)
                    }}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-amber-300 hover:bg-slate-700"
                  >
                    Refresh
                  </button>
                </div>

                {/* Clean 6-Category Selector */}
                <div className="flex flex-wrap gap-1">
                  {catTabs.map((ct) => (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => setJobCategory(ct.id)}
                      className={`rounded-lg px-2 py-1 text-[10px] font-black transition ${
                        jobCategory === ct.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {ct.label}{typeof ct.count === 'number' ? ` (${ct.count})` : ''}
                    </button>
                  ))}
                </div>

                {/* Active Category Body */}
                {jobCategory === 'taxi' && (
                  <div className="space-y-2">
                    {taxiList.length === 0 ? (
                      <div className="rounded-xl bg-slate-900 p-3 text-[10px] text-slate-400">
                        Switch to an Auto or Car/Taxi in Garage to receive Taxi Jobs.
                      </div>
                    ) : (
                      taxiList.map((o) => renderOfferCard(o, 'Passenger trip across Bengaluru roads'))
                    )}
                  </div>
                )}

                {jobCategory === 'bike' && (
                  <div className="space-y-2">
                    {bikeList.length === 0 ? (
                      <div className="rounded-xl bg-slate-900 p-3 text-[10px] text-slate-400">
                        Switch to a Scooter or Bike in Garage to take fast Bike Taxi rides.
                      </div>
                    ) : (
                      bikeList.map((o) => renderOfferCard(o, 'Express pillion bike taxi pickup'))
                    )}
                  </div>
                )}

                {jobCategory === 'delivery' && (
                  <div className="space-y-2">
                    {deliveryList.length === 0 ? (
                      <div className="rounded-xl bg-slate-900 p-3 text-[10px] text-slate-400">
                        Switch to a Scooter, Delivery Bike, Auto, or Pickup for Delivery Jobs.
                      </div>
                    ) : (
                      deliveryList.map((o) => renderOfferCard(o, 'Local city parcel & food drop'))
                    )}
                  </div>
                )}

                {jobCategory === 'premium' && (
                  <div className="space-y-2">
                    {premiumList.length === 0 ? (
                      <div className="rounded-xl bg-slate-900 p-3 text-[10px] text-slate-400">
                        Use a Sedan/Prime SUV or refresh offers to unlock Premium contracts.
                      </div>
                    ) : (
                      premiumList.map((o) => renderOfferCard(o, 'High-value executive or priority contract'))
                    )}
                  </div>
                )}

                {jobCategory === 'night' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between rounded-lg border border-indigo-400/25 bg-indigo-950/35 px-2.5 py-1.5 text-[9px] text-indigo-200">
                      <span>{istClock?.isLateNight ? 'Night Surge Active (21:00–05:00 IST)' : 'Peak surge window 21:00–05:00 IST'}</span>
                      <span className="font-black text-emerald-300">Single 10× Rate</span>
                    </div>
                    {isPoliceVehicle ? (
                      <div className="rounded-xl bg-slate-900 p-3 text-[10px] text-slate-300">
                        Switch to a civilian Taxi, Auto, Scooter, or Truck to accept night runs.
                      </div>
                    ) : visibleNightJobs.length === 0 ? (
                      <div className="rounded-xl bg-slate-900 p-3 text-[10px] text-slate-400">
                        No night contracts remaining. Tap Refresh.
                      </div>
                    ) : (
                      visibleNightJobs.map((o) => renderOfferCard(o, 'Late-night delivery contract'))
                    )}
                  </div>
                )}

                {jobCategory === 'business' && (
                  <div className="space-y-2.5">
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-black text-emerald-300">Bengaluru AI Cab Service</div>
                          <div className="text-[9px] text-slate-300">
                            {hiredList.length} drivers · {aiCabState?.totalFleetTrips ?? 0} trips · Total {formatInr(aiCabState?.totalFleetEarnings ?? 0)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={pendingFleetEarnings <= 0}
                          onClick={() => onCollectAiEarnings?.()}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${
                            pendingFleetEarnings > 0
                              ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                              : 'bg-slate-800 text-slate-500'
                          }`}
                        >
                          Collect {formatInr(pendingFleetEarnings)}
                        </button>
                      </div>
                    </div>

                    {/* Hired Fleet Drivers */}
                    {hiredList.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Active Fleet</div>
                        {hiredList.map((d) => {
                          const prof = getDriverProfile(d.driverId)
                          const statusLabel =
                            d.status === 'to_pickup' ? 'Driving to Pickup'
                              : d.status === 'onboarding' ? 'Boarding Passenger'
                                : d.status === 'to_dropoff' ? 'Trip in Progress'
                                  : d.status === 'paused' ? 'Paused'
                                    : d.status === 'unassigned' ? 'No Vehicle'
                                      : 'Idle'
                          return (
                            <div key={d.driverId} className="rounded-xl border border-slate-700/80 bg-slate-900 p-2.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-xs font-black text-white">{prof?.name ?? d.driverId}</div>
                                  <div className="text-[9px] text-slate-400">
                                    ★{prof?.rating ?? 4.7} · {d.completedTrips} trips · Earned {formatInr(d.totalOwnerEarned)}
                                  </div>
                                </div>
                                <span className={`rounded px-1.5 py-0.5 text-[9px] font-black ${
                                  d.status === 'to_dropoff' || d.status === 'to_pickup' || d.status === 'onboarding'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : d.status === 'paused'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-slate-700 text-slate-300'
                                }`}>
                                  {statusLabel}
                                </span>
                              </div>
                              {d.activeTrip && (
                                <div className="text-[9px] text-cyan-200/90">
                                  {d.activeTrip.pickupName} → {d.activeTrip.dropoffName} · {formatInr(d.activeTrip.netOwnerEarnings)} net
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={d.assignedVehicleId ?? ''}
                                  onChange={(e) => onAssignAiVehicle?.(d.driverId, e.target.value || null)}
                                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] text-white"
                                >
                                  <option value="">-- Assign Owned Cab --</option>
                                  {fleetVehicles.map((fv) => {
                                    const taken = usedVehicleIds.has(fv.id) && d.assignedVehicleId !== fv.id
                                    return (
                                      <option key={fv.id} value={fv.id} disabled={taken}>
                                        {fv.name}{taken ? ' (In Use)' : ''}
                                      </option>
                                    )
                                  })}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => onToggleAiDriverPause?.(d.driverId, !d.paused)}
                                  className="rounded-lg bg-slate-800 px-2 py-1 text-[9px] font-bold text-amber-200 hover:bg-slate-700"
                                >
                                  {d.paused ? 'Resume' : 'Pause'}
                                </button>
                                {availableToHire.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => onReplaceAiDriver?.(d.driverId, availableToHire[0].id)}
                                    className="rounded-lg bg-slate-800 px-2 py-1 text-[9px] font-bold text-sky-200 hover:bg-slate-700"
                                  >
                                    Replace
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemoveAiDriver?.(d.driverId)}
                                  className="rounded-lg bg-rose-950/70 px-2 py-1 text-[9px] font-bold text-rose-200 hover:bg-rose-900"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Hire Available Drivers */}
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Hire AI Drivers</div>
                      {availableToHire.length === 0 ? (
                        <div className="rounded-xl bg-slate-900 p-2.5 text-[10px] text-slate-400">
                          All roster drivers are currently hired.
                        </div>
                      ) : (
                        availableToHire.map((p) => (
                          <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-900 p-2">
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white">{p.name} <span className="text-[9px] text-amber-300">★{p.rating}</span></div>
                              <div className="text-[9px] text-slate-400">{p.experienceLabel} · Keeps {Math.round(p.driverCut * 100)}%</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onHireAiDriver?.(p.id)}
                              className="shrink-0 rounded-lg bg-sky-400 px-2.5 py-1 text-[10px] font-black text-slate-950 hover:bg-sky-300"
                            >
                              Hire {formatInr(p.hireFee)}
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {/* GARAGE — Owned Vehicles, Select, Spawn Vehicle Near You, Store/Return */}
          {tab === 'garage' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-sky-400">Garage &amp; Vehicles</h3>
                  <p className="text-[10px] text-slate-400">
                    {ownedDefs.length} owned · Active: {effectiveDef.name}
                  </p>
                </div>
                {onOpenShowroom && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenShowroom()
                    }}
                    className="rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black text-slate-950 hover:bg-amber-300"
                  >
                    3D Showroom
                  </button>
                )}
              </div>

              {/* Primary Moved Action: Spawn Vehicle Near You + Store/Return */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = selectedVehicleId ?? effectiveDef.id
                    onSpawnVehicleNearYou?.(targetId)
                    setGarageNotice(`Spawned ${getVehicleDef(targetId).name} safely nearby!`)
                  }}
                  className="rounded-xl bg-emerald-500 px-3 py-2.5 text-[11px] font-black text-slate-950 shadow hover:bg-emerald-400 active:scale-95 transition"
                >
                  📍 Spawn Vehicle Near You
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStoreVehicle?.()
                    setGarageNotice('Active vehicle stored safely in garage.')
                  }}
                  className="rounded-xl border border-white/15 bg-slate-800 px-3 py-2.5 text-[11px] font-bold text-white hover:bg-slate-700 active:scale-95 transition"
                >
                  ↩ Store / Return Vehicle
                </button>
              </div>
              {garageNotice && (
                <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/70 px-2.5 py-1.5 text-[10px] font-bold text-emerald-200">
                  {garageNotice}
                </div>
              )}

              <div className="space-y-2">
                {ownedDefs.map((veh) => {
                  const isSel = veh.id === (selectedVehicleId ?? effectiveDef.id)
                  return (
                    <div
                      key={veh.id}
                      className={`rounded-xl border p-2.5 ${
                        isSel ? 'border-amber-400/70 bg-amber-500/10' : 'border-slate-800 bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-black text-white">{veh.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {veh.category.toUpperCase()} · {veh.seats} seats · {getVehicleJobLabel(veh)}
                          </div>
                        </div>
                        {isSel && (
                          <span className="shrink-0 rounded bg-amber-400/25 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectVehicle?.(veh.id)
                            setGarageNotice(`Selected ${veh.name}.`)
                          }}
                          className="flex-1 rounded-lg bg-slate-800 py-1.5 text-[10px] font-bold text-white hover:bg-slate-700"
                        >
                          {isSel ? 'Selected' : 'Select'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSpawnVehicleNearYou?.(veh.id)
                            onClose()
                          }}
                          className="flex-1 rounded-lg bg-sky-500 py-1.5 text-[10px] font-black text-slate-950 hover:bg-sky-400"
                        >
                          Spawn Near You
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* MAP — Live GPS + Both Genuine Bengaluru OSM Police Stations */}
          {tab === 'map' && (
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-black text-emerald-400">City Map &amp; Safe Stations</h3>
                <p className="text-[10px] text-slate-400">
                  Real Bengaluru OSM coordinates · Tap a station to navigate or respawn
                </p>
              </div>
              <div className="flex flex-col items-center overflow-hidden rounded-xl border border-slate-800 bg-slate-900 p-2">
                <MapView size={210} me={playerPos} target={activeTarget} path={activePath} />
              </div>
              <div className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                  Genuine Police Station Safe Spawns
                </div>
                {BENGALURU_POLICE_STATIONS.map((ps) => {
                  const distM = Math.round(Math.hypot(ps.x - playerPos[0], ps.z - playerPos[1]))
                  return (
                    <div
                      key={ps.id}
                      className="rounded-xl border border-sky-500/35 bg-slate-900 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[9px] font-black uppercase text-sky-300">
                            {ps.slotLabel}
                          </div>
                          <div className="text-xs font-black text-white">{ps.name}</div>
                          <div className="font-mono text-[9px] text-slate-400">
                            X {ps.x.toFixed(1)} · Z {ps.z.toFixed(1)} · {formatDist(distM)} away
                          </div>
                        </div>
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                          OSM Verified
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTo?.([ps.x + ps.safeOffset[0], ps.z + ps.safeOffset[1]], ps.name)
                            onClose()
                          }}
                          className="rounded-lg bg-sky-500 py-1.5 text-[10px] font-black text-slate-950 hover:bg-sky-400"
                        >
                          Navigate Here
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRespawnPoliceStation?.(ps)
                            onClose()
                          }}
                          className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 py-1.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-900/70"
                        >
                          Safe Respawn
                        </button>
                      </div>
                    </div>
                  )
                })}
                <div className="pt-1 text-[10px] font-black uppercase tracking-wider text-rose-300">
                  Genuine OSM Hospitals (Death Recovery)
                </div>
                {BENGALURU_HOSPITALS.map((h) => {
                  const distM = Math.round(Math.hypot(h.x - playerPos[0], h.z - playerPos[1]))
                  return (
                    <div
                      key={h.id}
                      className="rounded-xl border border-rose-500/35 bg-slate-900 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[9px] font-black uppercase text-rose-300">
                            {h.slotLabel}
                          </div>
                          <div className="text-xs font-black text-white">{h.name}</div>
                          <div className="font-mono text-[9px] text-slate-400">
                            X {h.x.toFixed(1)} · Z {h.z.toFixed(1)} · {formatDist(distM)} away
                          </div>
                        </div>
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-200">
                          Hospital
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateTo?.([h.x + h.safeOffset[0], h.z + h.safeOffset[1]], h.name)
                          onClose()
                        }}
                        className="mt-2 w-full rounded-lg bg-rose-500 py-1.5 text-[10px] font-black text-white hover:bg-rose-400"
                      >
                        Navigate to Hospital
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* CHARACTER — HP, Wanted, Active Weapon & Optic Loadout */}
          {tab === 'character' && (
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-black text-amber-300">Character &amp; Loadout</h3>
                <p className="text-[10px] text-slate-400">Driver Level {level}/10 · On-foot gear &amp; optics</p>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-xl bg-slate-900 p-2">
                  <div className="text-[9px] uppercase text-slate-400">Health</div>
                  <div className="text-sm font-black text-emerald-400">{Math.round(playerHp)}%</div>
                </div>
                <div className="rounded-xl bg-slate-900 p-2">
                  <div className="text-[9px] uppercase text-slate-400">Wanted</div>
                  <div className="text-sm font-black text-amber-300">{wantedLevel > 0 ? `${wantedLevel}★` : 'Clear'}</div>
                </div>
                <div className="rounded-xl bg-slate-900 p-2">
                  <div className="text-[9px] uppercase text-slate-400">Trips</div>
                  <div className="text-sm font-black text-sky-300">{dispatchSave.totalCompleted}</div>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-200">Active Weapon</span>
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-300">
                    {activeWeaponDef.label} · {activeWeaponDef.opticType.replace('_', ' ')}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {WEAPON_LIST.map((w) => {
                    const active = w.id === activeWeaponId
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onSelectWeapon?.(w.id)}
                        className={`rounded-lg border px-2 py-2 text-left text-[10px] transition ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="font-black">{w.label}</div>
                        <div className="text-[9px] text-slate-400">
                          {w.opticType === 'none' ? 'Unarmed' : `Optic: ${w.opticType.replace('_', ' ')}`}
                        </div>
                      </button>
                    )
                  })}
                </div>
                <div className="mt-2 text-[9px] text-slate-400">
                  M416, AKM, and AWM currently use detailed modular 3D procedural meshes (swappable when external GLBs are supplied).
                </div>
              </div>
            </div>
          )}

          {/* MESSAGES — Fictional Indian NPC Dispatch & Live Genuine Police Events */}
          {tab === 'messages' && (
            <div className="space-y-2.5">
              <div>
                <h3 className="text-base font-black text-sky-300">Messages &amp; Dispatch Feed</h3>
                <p className="text-[10px] text-slate-400">Stable NPC contacts &amp; genuine event notices</p>
              </div>
              {feedEntries.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[9px] font-black uppercase text-rose-300">Live Events</div>
                  {feedEntries.map((ev) => (
                    <div key={ev.id} className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-[10px]">
                      <div className="font-black text-white">
                        {ev.actor} {ev.target ? `▸ ${ev.target}` : ''}
                      </div>
                      <div className="text-slate-400">{ev.detail}</div>
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <div className="text-[9px] font-black uppercase text-amber-300">Recent Contacts</div>
                {['disp-1', 'bakery-2', 'night-3'].map((seedId, idx) => {
                  const name = getStableNpcName(seedId, true)
                  const body =
                    idx === 0
                      ? 'Keep an eye on the 21:00–05:00 IST dispatch window for Premium Flour drops.'
                      : idx === 1
                        ? 'Sealed flour sacks pay 10× bonus rate when delivered on time with zero damage.'
                        : 'Two police station safe points are pinned in your Phone Map app.'
                  return (
                    <div key={seedId} className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-[10px]">
                      <div className="font-black text-emerald-300">{name}</div>
                      <div className="mt-0.5 text-slate-300">{body}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* SETTINGS — IST Clock Mode, Controls Editor, Sensitivities, Gyro, Kill Feed, Graphics, Audio */}
          {tab === 'settings' && (
            <div className="space-y-3 text-[11px]">
              <div>
                <h3 className="text-base font-black text-amber-300">Phone Settings</h3>
                <p className="text-[10px] text-slate-400">Clock sync, controls editor, camera, optics &amp; audio</p>
              </div>

              {/* Control Layout Editor Shortcut */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenControlEditor?.()
                  }}
                  className="rounded-xl bg-sky-500 py-2.5 px-2 text-[10px] font-black text-slate-950 hover:bg-sky-400"
                >
                  🎛 Edit Controls
                </button>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`rounded-xl border py-2.5 px-2 text-[10px] font-bold ${
                    muted
                      ? 'border-rose-400/50 bg-rose-950/60 text-rose-200'
                      : 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200'
                  }`}
                >
                  {muted ? '🔇 Audio Muted' : '🔊 Audio On'}
                </button>
              </div>

              {onOpenGraphics && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenGraphics()
                  }}
                  className="w-full rounded-xl border border-white/15 bg-slate-900 py-2 text-[10px] font-bold text-slate-200 hover:bg-slate-800"
                >
                  Graphics &amp; Performance Presets
                </button>
              )}

              {/* Day-Night IST Sync vs Accelerated Game Time */}
              {timeSettings && onTimeSettingsChange && (
                <div className="rounded-xl border border-indigo-400/30 bg-slate-900 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-indigo-200">Day-Night Clock Mode</span>
                    <span className="font-mono text-[9px] text-slate-300">{istClock?.istFormatted}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => onTimeSettingsChange({ ...timeSettings, mode: 'ist_realtime' })}
                      className={`rounded-lg py-1.5 ${
                        timeSettings.mode === 'ist_realtime'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Real IST (UTC+5:30)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onTimeSettingsChange({
                          ...timeSettings,
                          mode: 'accelerated',
                          accelBaseEpochMs: Date.now(),
                          accelBaseHour: istClock?.gameHour ?? 10.5,
                        })
                      }
                      className={`rounded-lg py-1.5 ${
                        timeSettings.mode === 'accelerated'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Accelerated Time
                    </button>
                  </div>
                  {timeSettings.mode === 'accelerated' && (
                    <label className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-slate-300">24h Cycle ({timeSettings.cycleMinutes}m)</span>
                      <input
                        type="range"
                        min={2}
                        max={45}
                        step={1}
                        value={timeSettings.cycleMinutes}
                        onChange={(e) =>
                          onTimeSettingsChange({
                            ...timeSettings,
                            accelBaseEpochMs: Date.now(),
                            accelBaseHour: istClock?.gameHour ?? 10.5,
                            cycleMinutes: Number(e.target.value),
                          })
                        }
                        className="w-28 accent-amber-400"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Camera, Aim, ADS-Scope, Gyroscope & Kill Feed */}
              {combatSettings && onCombatSettingsChange && (
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 space-y-2">
                  <div className="font-black text-amber-300">Camera, Optics &amp; HUD</div>
                  <label className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-300">Camera Sensitivity</span>
                    <input
                      type="range"
                      min={0.3}
                      max={2.0}
                      step={0.05}
                      value={combatSettings.cameraSensitivity}
                      onChange={(e) =>
                        onCombatSettingsChange({ ...combatSettings, cameraSensitivity: Number(e.target.value) })
                      }
                      className="w-28 accent-sky-400"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-300">Red-Dot / Iron Aim Sens</span>
                    <input
                      type="range"
                      min={0.2}
                      max={1.6}
                      step={0.05}
                      value={combatSettings.aimSensitivity}
                      onChange={(e) =>
                        onCombatSettingsChange({ ...combatSettings, aimSensitivity: Number(e.target.value) })
                      }
                      className="w-28 accent-emerald-400"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-300">4× Scope Sens</span>
                    <input
                      type="range"
                      min={0.15}
                      max={1.2}
                      step={0.05}
                      value={combatSettings.adsSensitivity}
                      onChange={(e) =>
                        onCombatSettingsChange({ ...combatSettings, adsSensitivity: Number(e.target.value) })
                      }
                      className="w-28 accent-rose-400"
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 pt-1 text-[9px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        onCombatSettingsChange({ ...combatSettings, aimAssist: !combatSettings.aimAssist })
                      }
                      className={`rounded-lg py-1.5 ${
                        combatSettings.aimAssist ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      Aim Assist {combatSettings.aimAssist ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCombatSettingsChange({ ...combatSettings, gyroEnabled: !combatSettings.gyroEnabled })
                      }
                      className={`rounded-lg py-1.5 ${
                        combatSettings.gyroEnabled ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      Gyro {combatSettings.gyroEnabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCombatSettingsChange({ ...combatSettings, showKillFeed: !combatSettings.showKillFeed })
                      }
                      className={`rounded-lg py-1.5 ${
                        combatSettings.showKillFeed ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      Feed {combatSettings.showKillFeed ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SAVE & HELP */}
          {tab === 'help' && (
            <div className="space-y-3 text-[11px]">
              <div>
                <h3 className="text-base font-black text-emerald-400">Save &amp; Controls Guide</h3>
                <p className="text-[10px] text-slate-400">Manual save &amp; mobile/desktop quick reference</p>
              </div>
              {onSaveGame && (
                <button
                  type="button"
                  onClick={onSaveGame}
                  className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                >
                  {savedFlag ? 'Progress Saved ✓' : 'Save Game Progress Now'}
                </button>
              )}
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 space-y-1 text-[10px] text-slate-300">
                <div className="font-black text-amber-300">Controls</div>
                <div>• Move/Drive: Joystick or WASD / Arrow Keys</div>
                <div>• Aim &amp; Shoot: Aim (RMB / button) + Fire (LMB / button)</div>
                <div>• Optics: M416 Red-Dot · AKM Iron Sight · AWM 4× Scope</div>
                <div>• Phone Menu: Tap 📱 or press M / Tab (pauses controls)</div>
                <div>• Customize Touch Buttons: Settings → Edit Controls</div>
                <div>• Safe Spawn: Map → Police Station 1 or 2</div>
              </div>
            </div>
          )}

          {/* EXISTING RIDEGO TAB */}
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
                {rideOffers.map((offer) => {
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
                          {locked ? `Unlocks at Driver Lv ${offer.minLevel}` : 'Ready to accept'}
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

          {/* EXISTING DELIVERY / CARGO TAB */}
          {tab === 'food' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-orange-400">
                    {isCargoVehicle ? 'CargoHaul Freight' : jobRole === 'food_truck' ? 'Catering Dispatch' : 'QuickBite Delivery'}
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    {isCargoVehicle
                      ? `Locked to ${effectiveDef.name}: Goods & freight loads`
                      : jobRole === 'food_truck'
                        ? `Locked to ${effectiveDef.name}: Mobile kitchen orders`
                        : 'Restaurants, bakeries & groceries'}
                  </p>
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
                          <div className="mt-0.5 text-[10px] text-slate-300">{ord.items?.join(', ')}</div>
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
                          {locked ? `Unlocks at Driver Lv ${ord.minLevel}` : isCargoVehicle ? 'Load ready at dock' : 'Hot-bag ready for pickup'}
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

          {/* EXISTING BMTC BUS TAB */}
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
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-black text-sky-300">
                          {r.code}
                        </span>
                        <div className="mt-1 text-xs font-black text-white">{r.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {r.stops.length} stops · {formatDist(jobPreview.distanceM)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-black text-emerald-400">₹{jobPreview.baseFare}</div>
                        <div className="text-[9px] text-amber-300">+₹{jobPreview.potentialTip} bonus</div>
                      </div>
                    </div>
                    <div className="mt-2 space-y-1">
                      {r.stops.slice(0, 4).map((st, sIdx) => (
                        <div key={`${r.code}-${sIdx}`} className="flex items-center justify-between text-[10px] text-slate-300">
                          <span className="truncate">{st.name}</span>
                          <span className="shrink-0 font-mono text-emerald-300">
                            {formatEta(getNextBusArrivalSec(rIdx, sIdx, tickSec))}
                          </span>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onStartBusRoute(rIdx)
                        onClose()
                      }}
                      className="mt-2 w-full rounded-lg bg-sky-500 py-1.5 text-[11px] font-black text-slate-950 hover:bg-sky-400"
                    >
                      Drive Route {r.code}
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {/* EXISTING BANK / UPI TAB */}
          {tab === 'bank' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-amber-400/30 bg-slate-900 p-2.5">
                  <div className="text-[9px] uppercase text-slate-400">Cash in Hand</div>
                  <div className="text-base font-black text-amber-300">{formatInr(bankWallet.cashBalance)}</div>
                </div>
                <div className="rounded-xl border border-sky-400/30 bg-slate-900 p-2.5">
                  <div className="text-[9px] uppercase text-slate-400">Bank Balance</div>
                  <div className="text-base font-black text-sky-300">{formatInr(bankWallet.bankBalance)}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBankMsg(onDepositCash(Math.min(500, bankWallet.cashBalance)) ?? 'Deposited cash to bank.')}
                  className="rounded-lg bg-emerald-500 py-2 text-[11px] font-black text-slate-950 hover:bg-emerald-400"
                >
                  Deposit ₹500
                </button>
                <button
                  type="button"
                  onClick={() => setBankMsg(onWithdrawBank(Math.min(500, bankWallet.bankBalance)) ?? 'Withdrew cash to wallet.')}
                  className="rounded-lg bg-sky-500 py-2 text-[11px] font-black text-slate-950 hover:bg-sky-400"
                >
                  Withdraw ₹500
                </button>
              </div>
              {bankMsg && (
                <div className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-amber-300">{bankMsg}</div>
              )}
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-2.5">
                <button
                  type="button"
                  onClick={() => setShowQr((s) => !s)}
                  className="flex w-full items-center justify-between text-[10px] font-bold text-slate-200"
                >
                  <span>Simulated UPI QR Code</span>
                  <span className="text-sky-300">{showQr ? 'Hide' : 'Show'}</span>
                </button>
                {showQr && (
                  <div className="mt-2 flex flex-col items-center gap-1.5">
                    <MiniUpiQr payload={`upi://pay?pa=${bankWallet.upiId}&pn=RapidTaxiSim&cu=INR`} size={118} />
                    <div className="font-mono text-[10px] text-slate-200">{bankWallet.upiId}</div>
                    <div className="text-[8px] text-slate-500">In-game simulated UPI only · No real money</div>
                  </div>
                )}
              </div>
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
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase text-slate-300">
                  Transaction History ({bankWallet.transactions.length})
                </div>
                <div className="space-y-1.5">
                  {bankWallet.transactions.slice(0, 14).map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2 text-[10px]">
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
                      <div className={`shrink-0 text-right font-black ${tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {tx.amount >= 0 ? '+' : ''}{formatInr(tx.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* EXISTING STATS / WALLET TAB */}
          {tab === 'wallet' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-emerald-400">Driver Hub &amp; Stats</h3>
                  <p className="text-[10px] text-slate-400">
                    Level {level}/10 · {nextUnlockTrips > 0 ? `${nextUnlockTrips} trips to Lv ${level + 1}` : 'Max rank unlocked'}
                  </p>
                </div>
                <span className="rounded-lg bg-amber-400/20 px-2 py-1 text-xs font-black text-amber-300">
                  ₹{wallet}
                </span>
              </div>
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
              <div>
                <div className="mb-1.5 text-xs font-bold text-slate-300">Recent Trip History</div>
                {dispatchSave.history.length === 0 ? (
                  <div className="rounded-xl bg-slate-900 p-3 text-center text-[11px] text-slate-400">
                    Accept a ride, delivery, night job, or bus route to build your history.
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

        {/* Scrollable Bottom Phone App Dock (phone & tablet friendly) */}
        <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-t border-slate-800 bg-slate-900 px-1.5 py-1">
          {dockItems.map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex min-h-[46px] min-w-[54px] shrink-0 flex-col items-center justify-center rounded-xl px-1.5 py-1 text-[9px] font-bold transition ${
                tab === id ? 'bg-amber-400/20 text-amber-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span className="text-base leading-none">{icon}</span>
              <span className="mt-0.5 whitespace-nowrap">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
