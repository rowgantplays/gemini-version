import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import splashBg from '../assets/images/rickshaw_splash_screen_1798357361976.jpg'
import appLogo from '../assets/images/rickshaw_app_icon_1798357360995.jpg'
import { MapView } from '../../gps'
import { GraphicsSettingsPanel } from '../../GraphicsSettingsPanel'
import { ControlCustomization, DEFAULT_CONTROL_CONFIG, type ControlConfig } from '../../mobileControls'
import { FppCameraSettingsPanel } from './FppCameraPanel'
import { JOB_META, VEHICLE_CATALOG, getVehicleDef, type GarageSave, type VehicleDef } from '../../catalog'
import { CHAPTER_INFO, type CareerSave } from '../../career'
import type { PlayerProfile } from '../../company'
import type { Job } from '../../drive'
import {
  TRAFFIC_DENSITY_COUNTS,
  TRAFFIC_DENSITY_PRESETS,
  getTrafficDensityPreset,
  type GraphicsSettings,
} from '../../graphicsSettings'
import { TIMES, type Time, type Weather } from '../../world'
import type { JoystickConfig } from './BgmiJoystick'
import { HelpGuidePanel } from './HelpGuidePanel'
import { VehicleSpeedSettingsPanel } from './VehicleSpeedSettingsPanel'
import { summarizeLoans, type ActiveVehicleLoan } from '../modules/vehicleLoans'
import type { PreferredCameraMode } from '../modules/playerPreferences'
import {
  MENU_CATEGORIES,
  MENU_GROUPS,
  getBengaluruLandmarks,
  getMenuCategory,
  normalizeMenuKey,
  type GuideActionTarget,
  type MenuCategoryId,
  type MenuIconKey,
  type MenuKey,
} from '../modules/menuCatalog'

export interface GameMenuHubProps {
  menu: MenuKey
  onNavigate: (next: MenuKey) => void
  onBack: () => void
  profile: PlayerProfile
  appVersion: string
  wallet: number
  loans: ActiveVehicleLoan[]
  career: CareerSave
  unclaimedGoals: number
  garage: GarageSave
  activeVehicle: VehicleDef
  gfx: GraphicsSettings
  onGfxChange: (next: GraphicsSettings) => void
  time: Time
  onTimeChange: (t: Time) => void
  weather: Weather
  onWeatherChange: (w: Weather) => void
  cycle: boolean
  onCycleChange: (next: boolean) => void
  muted: boolean
  onToggleMute: () => void
  soundVolume: number
  onSoundVolumeChange: (v: number) => void
  musicVolume: number
  onMusicVolumeChange: (v: number) => void
  navVoiceEnabled: boolean
  onToggleNavVoice: () => void
  navVoiceVolume: number
  onNavVoiceVolumeChange: (v: number) => void
  showGpsStats: boolean
  onToggleGpsStats: () => void
  orderSoundEnabled: boolean
  onToggleOrderSound: () => void
  preferredCam: PreferredCameraMode
  onPreferredCamChange: (cam: PreferredCameraMode) => void
  aiTrafficEnabled: boolean
  onToggleAiTraffic: () => void
  controlConfig: ControlConfig
  onControlConfigChange: (next: ControlConfig) => void
  joystickCfg: JoystickConfig
  onJoystickCfgChange: (next: JoystickConfig) => void
  onSetVehicleSpeed: (vehicleId: string, speedKmh: number) => void
  onResetVehicleSpeed: (vehicleId: string) => void
  onLandmarkDrive: (x: number, z: number, name: string) => void
  onOpenFullMap: () => void
  saved: boolean
  syncStatus: string
  onSaveLocal: () => void
  onSyncNow: () => void
  onSaveBackup: () => void
  onSelectRestoreBackup: (jsonText: string) => void
  backupNotice?: { kind: 'ok' | 'err'; text: string } | null
  onDismissBackupNotice?: () => void
  onLogout: () => void
  onStartJob: (job: Job, vehicleId?: string) => void
  onStartWalk: () => void
  onOpenShowroom: () => void
  onOpenCareer: () => void
  onOpenPhone: () => void
  onOpenBanking?: () => void
  onOpenStats: () => void
  onOpenLivery: () => void
}

function MenuIcon({ icon, className = 'h-5 w-5' }: { icon: MenuIconKey; className?: string }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  }
  switch (icon) {
    case 'play':
      return (
        <svg {...props}>
          <polygon points="6 4 20 12 6 20 6 4" />
        </svg>
      )
    case 'map':
      return (
        <svg {...props}>
          <path d="M9 18 3 21V6l6-3 6 3 6-3v15l-6 3-6-3Z" />
          <path d="M9 3v15M15 6v15" />
        </svg>
      )
    case 'car':
      return (
        <svg {...props}>
          <path d="M5 17h14M6 17l-1-4 2-5h10l2 5-1 4" />
          <circle cx="7.5" cy="17.5" r="1.5" />
          <circle cx="16.5" cy="17.5" r="1.5" />
        </svg>
      )
    case 'briefcase':
      return (
        <svg {...props}>
          <rect x="3" y="7" width="18" height="13" rx="2" />
          <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M3 13h18" />
        </svg>
      )
    case 'person':
      return (
        <svg {...props}>
          <circle cx="12" cy="7" r="3.5" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      )
    case 'traffic':
      return (
        <svg {...props}>
          <rect x="7" y="2" width="10" height="20" rx="3" />
          <circle cx="12" cy="7" r="1.5" />
          <circle cx="12" cy="12" r="1.5" />
          <circle cx="12" cy="17" r="1.5" />
        </svg>
      )
    case 'wallet':
      return (
        <svg {...props}>
          <path d="M3 7a2 2 0 0 1 2-2h14v14H5a2 2 0 0 1-2-2V7Z" />
          <path d="M16 12h5" />
          <circle cx="17" cy="12" r="1" />
        </svg>
      )
    case 'save':
      return (
        <svg {...props}>
          <path d="M5 3h11l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
          <path d="M8 3v5h8V3M8 21v-7h8v7" />
        </svg>
      )
    case 'sliders':
      return (
        <svg {...props}>
          <path d="M4 6h16M4 12h16M4 18h16" />
          <circle cx="8" cy="6" r="2" />
          <circle cx="15" cy="12" r="2" />
          <circle cx="10" cy="18" r="2" />
        </svg>
      )
    case 'book':
      return (
        <svg {...props}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
        </svg>
      )
  }
}

function ActionTile({
  title,
  desc,
  cta,
  accent = false,
  onClick,
}: {
  title: string
  desc: string
  cta: string
  accent?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex min-h-[88px] w-full flex-col justify-between gap-2 rounded-xl border p-4 text-left transition ${
        accent
          ? 'border-amber-400/50 bg-amber-400/12 hover:bg-amber-400/20'
          : 'border-white/10 bg-slate-900/70 hover:border-white/25 hover:bg-slate-800/80'
      }`}
    >
      <div>
        <div className={`text-sm font-bold ${accent ? 'text-amber-300' : 'text-white'}`}>{title}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{desc}</p>
      </div>
      <span
        className={`text-xs font-bold ${
          accent ? 'text-amber-300' : 'text-emerald-300 group-hover:text-amber-300'
        }`}
      >
        {cta} →
      </span>
    </button>
  )
}

function Metric({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: string
  tone?: 'default' | 'good' | 'warn' | 'bad'
}) {
  const color =
    tone === 'good'
      ? 'text-emerald-300'
      : tone === 'warn'
        ? 'text-amber-300'
        : tone === 'bad'
          ? 'text-rose-300'
          : 'text-white'
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/70 px-3.5 py-2.5">
      <div className="text-[11px] font-medium text-slate-400">{label}</div>
      <div className={`mt-0.5 text-base font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  )
}

function SectionHeading({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="border-b border-white/10 pb-2.5">
      <h3 className="text-base font-bold text-white">{title}</h3>
      {desc && <p className="mt-0.5 text-xs text-slate-300">{desc}</p>}
    </div>
  )
}

export function GameMenuHub(props: GameMenuHubProps) {
  const {
    menu,
    onNavigate,
    onBack,
    profile,
    appVersion,
    wallet,
    loans,
    career,
    unclaimedGoals,
    garage,
    activeVehicle,
    gfx,
    onGfxChange,
    time,
    onTimeChange,
    weather,
    onWeatherChange,
    cycle,
    onCycleChange,
    muted,
    onToggleMute,
    soundVolume,
    onSoundVolumeChange,
    musicVolume,
    onMusicVolumeChange,
    navVoiceEnabled,
    onToggleNavVoice,
    navVoiceVolume,
    onNavVoiceVolumeChange,
    showGpsStats,
    onToggleGpsStats,
    orderSoundEnabled,
    onToggleOrderSound,
    preferredCam,
    onPreferredCamChange,
    aiTrafficEnabled,
    onToggleAiTraffic,
    controlConfig,
    onControlConfigChange,
    joystickCfg,
    onJoystickCfgChange,
    onSetVehicleSpeed,
    onResetVehicleSpeed,
    onLandmarkDrive,
    onOpenFullMap,
    saved,
    syncStatus,
    onSaveLocal,
    onSyncNow,
    onSaveBackup,
    onSelectRestoreBackup,
    backupNotice,
    onDismissBackupNotice,
    onStartJob,
    onStartWalk,
    onOpenShowroom,
    onOpenCareer,
    onOpenPhone,
    onOpenBanking,
    onOpenStats,
    onOpenLivery,
  } = props

  const restoreFileRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const activeCategoryId: MenuCategoryId =
    menu === 'main' ? 'play' : (normalizeMenuKey(menu) as MenuCategoryId)
  const activeDef = getMenuCategory(activeCategoryId)

  const landmarks = useMemo(() => getBengaluruLandmarks(), [])
  const filteredLandmarks = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return landmarks
    return landmarks.filter((l) => l.name.toLowerCase().includes(q) || l.area.toLowerCase().includes(q))
  }, [landmarks, query])

  const loanSummary = useMemo(() => summarizeLoans(loans), [loans])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (menu !== 'main') {
        e.preventDefault()
        onBack()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menu, onBack])

  const handleGuideAction = (action: GuideActionTarget['action']) => {
    switch (action) {
      case 'open_play':
        onNavigate('play')
        break
      case 'open_cities':
        onNavigate('cities')
        break
      case 'open_vehicles':
        onNavigate('vehicles')
        break
      case 'open_jobs':
        onNavigate('jobs')
        break
      case 'open_character':
        onNavigate('character')
        break
      case 'open_traffic':
        onNavigate('traffic')
        break
      case 'open_finance':
        onNavigate('finance')
        break
      case 'open_saves':
        onNavigate('saves')
        break
      case 'open_settings':
        onNavigate('settings')
        break
      case 'launch_freeride':
        onStartJob('Free', activeVehicle.id)
        break
      case 'open_showroom':
        onOpenShowroom()
        break
      case 'open_career':
        onOpenCareer()
        break
    }
  }

  // ── SCREEN 2: Dedicated Commercial Main Menu Hub ───────────────────────────
  if (menu === 'main') {
    const levelNum = career.chapter
    const ownedPct = Math.round((garage.owned.length / VEHICLE_CATALOG.length) * 100)
    return (
      <div className="fixed inset-0 z-30 flex flex-col overflow-hidden bg-slate-950 text-white">
        <img
          src={splashBg}
          alt="Bengaluru open world backdrop"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/92 via-slate-950/75 to-emerald-950/85" />

        {/* Top Profile & Wallet Bar */}
        <header className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-950/65 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={appLogo}
              alt="Rapid Taxi Simulator"
              className="h-10 w-10 shrink-0 rounded-xl border border-amber-400/60 object-cover shadow"
            />
            <div className="min-w-0">
              <h1 className="truncate text-base font-black tracking-tight text-amber-400 sm:text-lg">
                Rapid Taxi Simulator
              </h1>
              <p className="truncate text-[11px] text-emerald-100/80">
                {profile.displayName} · Level {levelNum} · {CHAPTER_INFO[career.chapter].title}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <div className="rounded-xl border border-amber-400/35 bg-slate-900/85 px-3 py-1.5 font-bold text-amber-300">
              Wallet ₹{wallet}
            </div>
            {loanSummary.totalRemainingBalance > 0 && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-950/75 px-3 py-1.5 font-bold text-rose-200">
                Loan ₹{loanSummary.totalRemainingBalance}
              </div>
            )}
            <div className="hidden rounded-xl border border-white/15 bg-slate-900/85 px-3 py-1.5 font-semibold text-emerald-200 sm:block">
              Garage {garage.owned.length}/{VEHICLE_CATALOG.length} ({ownedPct}%)
            </div>
            <button
              type="button"
              onClick={() => onNavigate('help')}
              className="min-h-[34px] rounded-xl border border-white/15 bg-white/10 px-3 font-bold text-white hover:bg-white/20"
            >
              ? Help
            </button>
          </div>
        </header>

        {/* Main 8-Button Commercial Launcher */}
        <main className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-4 sm:p-8">
          <div className="w-full max-w-4xl space-y-6">
            {/* Hero Vehicle & Progress Summary */}
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/12 bg-slate-950/65 p-5 backdrop-blur-md sm:flex-row sm:items-center">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                  Real-Scale Bengaluru · Ready to Drive
                </div>
                <h2 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                  {activeVehicle.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-300">
                  {career.totalTrips} Trips Completed · Reputation {career.reputation} · ₹{career.totalEarned} Total Earned
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartJob('Free', activeVehicle.id)}
                className="w-full min-h-[52px] shrink-0 rounded-xl bg-amber-400 px-8 text-base font-black text-slate-950 shadow-xl shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.98] sm:w-auto"
              >
                PLAY ▶
              </button>
            </div>

            {/* Exact 8 Main Menu Buttons */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              <button
                type="button"
                onClick={() => onNavigate('play')}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-amber-400/50 bg-amber-400/15 p-4 text-left backdrop-blur-sm transition hover:bg-amber-400/25"
              >
                <MenuIcon icon="play" className="h-5 w-5 text-amber-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-amber-300">PLAY</div>
                  <div className="text-[11px] text-amber-100/80">Start or pick mode</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('jobs')}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/15 bg-slate-900/75 p-4 text-left backdrop-blur-sm transition hover:border-emerald-400/50 hover:bg-slate-800/85"
              >
                <MenuIcon icon="briefcase" className="h-5 w-5 text-emerald-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-white">
                    CAREER{unclaimedGoals > 0 ? ` (${unclaimedGoals})` : ''}
                  </div>
                  <div className="text-[11px] text-slate-300">Taxi, bike, delivery</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartJob('Free', activeVehicle.id)}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/15 bg-slate-900/75 p-4 text-left backdrop-blur-sm transition hover:border-cyan-400/50 hover:bg-slate-800/85"
              >
                <MenuIcon icon="traffic" className="h-5 w-5 text-cyan-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-white">FREE ROAM</div>
                  <div className="text-[11px] text-slate-300">Explore Bengaluru</div>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenShowroom}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/15 bg-slate-900/75 p-4 text-left backdrop-blur-sm transition hover:border-amber-400/50 hover:bg-slate-800/85"
              >
                <MenuIcon icon="car" className="h-5 w-5 text-amber-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-white">GARAGE</div>
                  <div className="text-[11px] text-slate-300">Own, buy &amp; finance</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('speed')}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/15 bg-slate-900/75 p-4 text-left backdrop-blur-sm transition hover:border-amber-400/50 hover:bg-slate-800/85"
              >
                <MenuIcon icon="sliders" className="h-5 w-5 text-sky-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-white">VEHICLE SETTINGS</div>
                  <div className="text-[11px] text-slate-300">Speed 20–350 km/h</div>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenFullMap}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/15 bg-slate-900/75 p-4 text-left backdrop-blur-sm transition hover:border-emerald-400/50 hover:bg-slate-800/85"
              >
                <MenuIcon icon="map" className="h-5 w-5 text-emerald-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-white">MAP</div>
                  <div className="text-[11px] text-slate-300">Interactive Bengaluru</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/15 bg-slate-900/75 p-4 text-left backdrop-blur-sm transition hover:border-white/40 hover:bg-slate-800/85"
              >
                <MenuIcon icon="sliders" className="h-5 w-5 text-slate-200" />
                <div>
                  <div className="text-sm font-black tracking-wide text-white">SETTINGS</div>
                  <div className="text-[11px] text-slate-300">Graphics, audio, ctrl</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartJob('Free', garage.selectedId)}
                className="flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-emerald-400/45 bg-emerald-500/15 p-4 text-left backdrop-blur-sm transition hover:bg-emerald-500/25"
              >
                <MenuIcon icon="save" className="h-5 w-5 text-emerald-300" />
                <div>
                  <div className="text-sm font-black tracking-wide text-emerald-200">CONTINUE GAME</div>
                  <div className="text-[11px] text-emerald-100/80">Resume last vehicle</div>
                </div>
              </button>
            </div>

            {/* Subtle Footer Links */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => onNavigate('finance')} className="hover:text-amber-300 transition">
                  Banking &amp; Loans
                </button>
                <button type="button" onClick={() => onNavigate('traffic')} className="hover:text-amber-300 transition">
                  Traffic &amp; World
                </button>
                <button type="button" onClick={() => onNavigate('character')} className="hover:text-amber-300 transition">
                  On-Foot &amp; NPCs
                </button>
                <button type="button" onClick={() => onNavigate('saves')} className="hover:text-amber-300 transition">
                  Save &amp; Load
                </button>
              </div>
              <span className="text-slate-400">v{appVersion} · © OpenStreetMap</span>
            </div>
          </div>
        </main>
      </div>
    )
  }

  const renderCategoryContent = (): ReactNode => {
    switch (activeCategoryId) {
      case 'play':
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ActionTile
                accent
                title="Free Roam — Real Bengaluru"
                desc="Drive any vehicle across MG Road, Brigade Road, Residency, Richmond, and Ulsoor Lake with zero player traffic fines."
                cta="Start Free Roam"
                onClick={() => onStartJob('Free', activeVehicle.id)}
              />
              <ActionTile
                title="Walk & Explore On Foot"
                desc="Step outside your vehicle with the virtual joystick, enter shops, talk to NPCs, and swim in Ulsoor Lake."
                cta="Explore On Foot"
                onClick={onStartWalk}
              />
              <ActionTile
                title="Smartphone Dispatch"
                desc="Accept live passenger pickups, bike taxi rides, food deliveries, and scheduled city bus routes."
                cta="Open Dispatch"
                onClick={onOpenPhone}
              />
              <ActionTile
                title={`Career & Vehicle Loans${loanSummary.activeCount > 0 ? ` (${loanSummary.activeCount} active)` : ''}`}
                desc="Track goals, purchase any vehicle with cash or EMI loans, and manage repayments."
                cta="Open Career"
                onClick={onOpenCareer}
              />
            </div>

            <div className="space-y-3">
              <SectionHeading
                title="Quick Launch Free Roam Vehicle"
                desc="Every vehicle is free to test-drive in Free Roam. Purchase vehicles in Garage or Career for paid jobs."
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {VEHICLE_CATALOG.map((v) => {
                  const isOwned = garage.owned.includes(v.id)
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onStartJob('Free', v.id)}
                      className="flex min-h-[60px] items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2.5 text-left transition hover:border-amber-400/50 hover:bg-slate-800/80"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="h-9 w-9 shrink-0 rounded-lg border border-white/20"
                          style={{ backgroundColor: v.defaultColor }}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-white">{v.name}</div>
                          <div className="text-[11px] text-slate-300 tabular-nums">
                            {v.category.toUpperCase()} · {v.seats} seats · {Math.round(v.baseTop * 3.6)} km/h
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="text-xs font-bold text-amber-300">Drive</span>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {isOwned ? 'Owned' : `₹${v.price}`}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )

      case 'cities':
        return (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <div className="flex shrink-0 flex-col items-center gap-2 rounded-xl border border-white/10 bg-slate-900/75 p-3">
                <button
                  type="button"
                  onClick={onOpenFullMap}
                  className="group relative rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400"
                  title="Open full-screen zoomable Bengaluru map"
                >
                  <MapView size={260} />
                  <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-lg border border-amber-400/40 bg-slate-950/90 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition group-hover:bg-amber-400 group-hover:text-slate-950">
                    Expand Full Map ↗
                  </span>
                </button>
                <p className="text-[11px] text-slate-300">Real-Scale Central Bengaluru (4.56 × 3.79 km)</p>
              </div>

              <div className="min-w-0 flex-1 space-y-3">
                <SectionHeading
                  title={`Bengaluru Pickup Landmarks (${landmarks.length})`}
                  desc="Built strictly from real OpenStreetMap coordinates. Tap Drive to spawn right at any junction."
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter Bengaluru landmarks..."
                  aria-label="Filter Bengaluru landmarks"
                  className="min-h-[42px] w-full rounded-lg border border-white/15 bg-slate-900/90 px-3 text-sm text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                />
                <div className="space-y-2">
                  {filteredLandmarks.map((lm) => (
                    <div
                      key={lm.name}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/75 px-3.5 py-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-white">{lm.name}</div>
                        <div className="text-[11px] text-slate-300 tabular-nums">
                          {lm.lat.toFixed(4)}°N, {lm.lng.toFixed(4)}°E · {lm.area}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onLandmarkDrive(lm.x, lm.z, lm.name)}
                        className="min-h-[38px] shrink-0 rounded-lg bg-amber-400 px-3.5 text-xs font-black text-slate-950 hover:bg-amber-300"
                      >
                        Drive Here
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )

      case 'vehicles':
        return (
          <div className="space-y-5">
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/80 p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3.5">
                <span
                  className="h-12 w-12 shrink-0 rounded-xl border border-white/20"
                  style={{ backgroundColor: activeVehicle.defaultColor }}
                />
                <div>
                  <div className="text-[11px] font-medium text-amber-300">Active Vehicle</div>
                  <div className="text-base font-bold text-white">{activeVehicle.name}</div>
                  <div className="text-xs text-slate-300 tabular-nums">
                    {activeVehicle.category.toUpperCase()} · {activeVehicle.seats} seats · {garage.owned.length}/{VEHICLE_CATALOG.length} owned
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onStartJob('Free', activeVehicle.id)}
                className="min-h-[44px] shrink-0 rounded-lg bg-amber-400 px-4 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                Drive Now
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ActionTile
                accent
                title="3D Showroom & Garage"
                desc="Inspect, buy, paint, upgrade, and repair vehicles in the interactive 3D showroom."
                cta="Open Showroom"
                onClick={onOpenShowroom}
              />
              <ActionTile
                title="Buy Vehicles & EMI Loans"
                desc="Purchase any vehicle with full cash or flexible monthly instalments right under Career."
                cta="Open Financing"
                onClick={onOpenCareer}
              />
              <ActionTile
                title="Vehicle Speed Settings"
                desc="Customize each owned vehicle's maximum speed individually from 20 to 350 km/h."
                cta="Tune Speeds"
                onClick={() => onNavigate('speed')}
              />
              <ActionTile
                title="Vehicle Livery Studio"
                desc="Customize paint colors, stripes, and signage for your active vehicle."
                cta="Customize Livery"
                onClick={onOpenLivery}
              />
            </div>
          </div>
        )

      case 'speed':
        return (
          <VehicleSpeedSettingsPanel
            garage={garage}
            onSetSpeed={onSetVehicleSpeed}
            onResetSpeed={onResetVehicleSpeed}
          />
        )

      case 'jobs':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <ActionTile
                accent
                title="Food Delivery & Dispatch"
                desc="Collect restaurant orders across Bengaluru and deliver them before the timer expires."
                cta="Open Dispatch Phone"
                onClick={onOpenPhone}
              />
              <ActionTile
                title={`Career & Vehicle Loans${unclaimedGoals > 0 ? ` (${unclaimedGoals} ready)` : ''}`}
                desc={`${CHAPTER_INFO[career.chapter].title} · Rep ${career.reputation} · Loan Due ₹${loanSummary.totalRemainingBalance}`}
                cta="Open Career & Loans"
                onClick={onOpenCareer}
              />
              <ActionTile
                title="Free Roam Exploration"
                desc="Cruise Bengaluru freely without active job timers or restrictions."
                cta="Start Free Roam"
                onClick={() => onStartJob('Free', activeVehicle.id)}
              />
            </div>

            <div className="space-y-2.5">
              <SectionHeading
                title="Individual Driving Careers"
                desc="Each career matches its vehicle category. Purchase or finance a matching vehicle in Career or Garage."
              />
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {JOB_META.map((jm) => {
                  const ownedMatch = garage.owned.some((id) => getVehicleDef(id).category === jm.category)
                  const progress = garage.jobs[jm.id]
                  return (
                    <div
                      key={jm.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/75 p-3.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white">{jm.title}</div>
                        <div className="mt-0.5 text-xs text-slate-300">{jm.desc}</div>
                        <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          {progress.trips} trips · ₹{progress.earned} earned
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => (ownedMatch ? onStartJob(jm.id) : onOpenCareer())}
                        className={`min-h-[42px] shrink-0 rounded-lg px-3.5 text-xs font-bold ${
                          ownedMatch
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                            : 'bg-white/12 text-white hover:bg-white/20'
                        }`}
                      >
                        {ownedMatch ? 'Play' : `Buy ${jm.badge}`}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )

      case 'character':
        return (
          <div className="space-y-5">
            <ActionTile
              accent
              title="Launch On-Foot Explore Mode"
              desc="Walk along Bengaluru footpaths, enter shops, talk, dance, sit, jump, or swim in Ulsoor Lake."
              cta="Start Walking"
              onClick={onStartWalk}
            />
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-3">
              <SectionHeading
                title="NPC Crowd & Pedestrian Density"
                desc="Controls men, women, children, and elderly NPCs on footpaths. Lower for smoother Android FPS."
              />
              <label className="block">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Pedestrian Density</span>
                  <span className="text-amber-300 tabular-nums">{gfx.pedestrianDensity} people</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={76}
                  step={4}
                  value={gfx.pedestrianDensity}
                  onChange={(e) => onGfxChange({ ...gfx, pedestrianDensity: Number(e.target.value), preset: 'Custom' })}
                  className="mt-1.5 h-2 w-full accent-amber-400"
                />
              </label>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-3">
              <SectionHeading
                title="On-Foot Joystick"
                desc="Resize and reposition the mobile walking thumbstick."
              />
              <label className="block">
                <div className="flex justify-between text-xs text-slate-200">
                  <span>Joystick Size</span>
                  <span className="text-amber-300 tabular-nums">{joystickCfg.size}px</span>
                </div>
                <input
                  type="range"
                  min={96}
                  max={170}
                  value={joystickCfg.size}
                  onChange={(e) => onJoystickCfgChange({ ...joystickCfg, size: Number(e.target.value) })}
                  className="mt-1 h-2 w-full accent-amber-400"
                />
              </label>
              <label className="block">
                <div className="flex justify-between text-xs text-slate-200">
                  <span>Sensitivity</span>
                  <span className="text-amber-300 tabular-nums">{joystickCfg.sensitivity.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.1}
                  value={joystickCfg.sensitivity}
                  onChange={(e) => onJoystickCfgChange({ ...joystickCfg, sensitivity: Number(e.target.value) })}
                  className="mt-1 h-2 w-full accent-amber-400"
                />
              </label>
            </div>
          </div>
        )

      case 'traffic':
        return (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/75 p-4">
              <div>
                <div className="text-sm font-bold text-white">AI Traffic Simulation</div>
                <p className="mt-0.5 text-xs text-slate-300">
                  AI obeys lanes, signals, one-ways, pedestrian crossings, and rush-hour zones. Zero player fines.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleAiTraffic}
                className={`min-h-[42px] shrink-0 rounded-lg px-4 text-xs font-bold transition ${
                  aiTrafficEnabled ? 'bg-emerald-400 text-slate-950' : 'bg-white/12 text-slate-200 hover:bg-white/20'
                }`}
              >
                {aiTrafficEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-4">
              <div>
                <div className="mb-2 flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">AI Traffic Density</span>
                  <span className="text-amber-300 tabular-nums">
                    {getTrafficDensityPreset(gfx.trafficDensity)} · {gfx.trafficDensity} vehicles
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TRAFFIC_DENSITY_PRESETS.map((tp) => {
                    const cnt = TRAFFIC_DENSITY_COUNTS[tp]
                    return (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => onGfxChange({ ...gfx, trafficDensity: cnt, preset: 'Custom' })}
                        className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                          gfx.trafficDensity === cnt
                            ? 'bg-amber-400 text-slate-950 shadow'
                            : 'bg-white/10 text-slate-100 hover:bg-white/20'
                        }`}
                      >
                        {tp} ({cnt})
                      </button>
                    )
                  })}
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Time of Day (affects rush-hour traffic)</span>
                  <button
                    type="button"
                    onClick={() => onCycleChange(!cycle)}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                      cycle ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    Day Cycle: {cycle ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(Object.keys(TIMES) as Time[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onTimeChange(t)}
                      className={`min-h-[42px] rounded-lg text-xs font-semibold transition ${
                        time === t ? 'bg-amber-400 text-slate-950' : 'bg-white/8 text-slate-200 hover:bg-white/14'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-200">Weather</div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(['clear', 'fog', 'rain', 'storm'] as Weather[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onWeatherChange(w)}
                      className={`min-h-[42px] rounded-lg text-xs font-semibold transition ${
                        weather === w ? 'bg-amber-400 text-slate-950' : 'bg-white/8 text-slate-200 hover:bg-white/14'
                      }`}
                    >
                      {w[0].toUpperCase() + w.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )

      case 'finance':
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              <Metric label="Cash Wallet" value={`₹${wallet}`} tone="warn" />
              <Metric label="Total Earned" value={`₹${career.totalEarned}`} tone="good" />
              <Metric label="Fuel & Repair Paid" value={`₹${career.expensesPaid}`} />
              <Metric label="Reputation" value={`${career.reputation}`} />
              <Metric label="Active Loans" value={`${loanSummary.activeCount}`} tone={loanSummary.activeCount > 0 ? 'warn' : 'default'} />
              <Metric
                label="Loan Balance Due"
                value={`₹${loanSummary.totalRemainingBalance}`}
                tone={loanSummary.totalRemainingBalance > 0 ? 'bad' : 'good'}
              />
              <Metric label="Monthly EMI Total" value={`₹${loanSummary.totalMonthlyEmi}`} />
              <Metric label="Loans Paid So Far" value={`₹${loanSummary.totalPaidAmount}`} tone="good" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <ActionTile
                accent
                title="Banking & Simulated UPI"
                desc="Check separate Cash Wallet and Bank Account balances, simulated UPI QR, transfers, and transaction history."
                cta="Open Banking App"
                onClick={onOpenBanking ?? onOpenPhone}
              />
              <ActionTile
                title="Manage Vehicle Loans & Buy Rides"
                desc="Finance any vehicle with customizable down payment and duration, or pay off existing EMIs early."
                cta="Open Career & Loans"
                onClick={onOpenCareer}
              />
              <ActionTile
                title="Player Statistics & Profiles"
                desc="View earnings history, trips, achievements, and switch offline player profiles."
                cta="Open Statistics"
                onClick={onOpenStats}
              />
            </div>
          </div>
        )

      case 'saves':
        return (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/35 p-4 text-xs text-emerald-100 space-y-1">
              <div className="font-bold text-emerald-300">Local Save Status (No Login Required)</div>
              <p>{syncStatus}</p>
            </div>
            {backupNotice && (
              <div
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
                  backupNotice.kind === 'ok'
                    ? 'border-emerald-400/40 bg-emerald-900/50 text-emerald-100'
                    : 'border-rose-400/40 bg-rose-950/70 text-rose-100'
                }`}
              >
                <span>{backupNotice.text}</span>
                {onDismissBackupNotice && (
                  <button type="button" onClick={onDismissBackupNotice} className="rounded px-2 py-0.5 text-[11px] hover:bg-white/10">
                    ✕
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ActionTile
                accent
                title={saved ? 'Game Saved!' : 'Save Game Locally'}
                desc="Save profile, wallet, bank balance, vehicles, loans, settings, and career progress on this device."
                cta={saved ? 'Saved Just Now' : 'Save Now'}
                onClick={onSaveLocal}
              />
              <ActionTile
                accent
                title="SAVE BACKUP"
                desc="Export a complete backup file (.json) including profile, career, wallet, bank, vehicles, purchases, loans, job history, and settings."
                cta="Export Backup File"
                onClick={onSaveBackup}
              />
              <ActionTile
                title="RESTORE BACKUP"
                desc="Pick a previously exported backup (.json) file. You will review and confirm before existing progress is overwritten."
                cta="Choose Backup File"
                onClick={() => restoreFileRef.current?.click()}
              />
              <ActionTile
                title="Offline Profiles & Statistics"
                desc="View earnings history, trips, achievements, or switch between local player profiles."
                cta="Open Statistics"
                onClick={onOpenStats}
              />
            </div>
          </div>
        )

      case 'settings':
        return (
          <div className="space-y-5">
            {/* Audio & Music Volumes */}
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-white">Sound &amp; Music</div>
                  <p className="text-xs text-slate-300">Engine, horn, ambient city SFX, and background music.</p>
                </div>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`min-h-[40px] shrink-0 rounded-lg px-4 text-xs font-bold transition ${
                    muted ? 'bg-white/12 text-slate-200 hover:bg-white/20' : 'bg-emerald-400 text-slate-950'
                  }`}
                >
                  {muted ? 'Muted' : 'Audio On'}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-200">Sound Effects Volume</span>
                    <span className="text-amber-300 tabular-nums">{Math.round(soundVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(soundVolume * 100)}
                    onChange={(e) => onSoundVolumeChange(Number(e.target.value) / 100)}
                    className="mt-1.5 h-2 w-full accent-amber-400"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-200">Music Volume</span>
                    <span className="text-amber-300 tabular-nums">{Math.round(musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(musicVolume * 100)}
                    onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
                    className="mt-1.5 h-2 w-full accent-amber-400"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-sky-200">GPS Voice Guidance Volume</span>
                    <span className="text-sky-300 tabular-nums">{Math.round(navVoiceVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    disabled={!navVoiceEnabled}
                    value={Math.round(navVoiceVolume * 100)}
                    onChange={(e) => onNavVoiceVolumeChange(Number(e.target.value) / 100)}
                    className="mt-1.5 h-2 w-full accent-sky-400 disabled:opacity-40"
                  />
                </div>
                <button
                  type="button"
                  onClick={onToggleNavVoice}
                  className={`min-h-[38px] shrink-0 rounded-lg px-3.5 text-xs font-bold transition ${
                    navVoiceEnabled ? 'bg-sky-500 text-slate-950' : 'bg-white/12 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {navVoiceEnabled ? 'Voice On' : 'Voice Off'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={onToggleOrderSound}
                  className={`flex min-h-[40px] items-center justify-between gap-2 rounded-lg border px-3 text-xs font-bold transition ${
                    orderSoundEnabled
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/12'
                  }`}
                >
                  <span>Order Alert Sound</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-black ${orderSoundEnabled ? 'bg-amber-400 text-slate-950' : 'bg-white/15 text-slate-300'}`}>
                    {orderSoundEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onToggleGpsStats}
                  className={`flex min-h-[40px] items-center justify-between gap-2 rounded-lg border px-3 text-xs font-bold transition ${
                    showGpsStats
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/12'
                  }`}
                >
                  <span>GPS &amp; Trip Statistics</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-black ${showGpsStats ? 'bg-emerald-400 text-slate-950' : 'bg-white/15 text-slate-300'}`}>
                    {showGpsStats ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            </div>

            {/* Camera & Traffic Quick Controls */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-3">
                <SectionHeading
                  title="Default Camera View"
                  desc="Choose how you start driving every vehicle."
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['tpp', '3rd Person'],
                      ['fpp', '1st Person'],
                      ['cinematic', 'Cinematic'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onPreferredCamChange(id)}
                      className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                        preferredCam === id ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-3">
                <SectionHeading
                  title="Traffic & Vehicle Speed"
                  desc="Balance realism and Android FPS or cap vehicle speeds."
                />
                <div>
                  <div className="mb-2 flex justify-between text-xs font-semibold">
                    <span className="text-slate-200">AI Traffic Density</span>
                    <span className="text-amber-300 tabular-nums">
                      {getTrafficDensityPreset(gfx.trafficDensity)} · {gfx.trafficDensity} vehicles
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {TRAFFIC_DENSITY_PRESETS.map((tp) => {
                      const cnt = TRAFFIC_DENSITY_COUNTS[tp]
                      return (
                        <button
                          key={tp}
                          type="button"
                          onClick={() => onGfxChange({ ...gfx, trafficDensity: cnt, preset: 'Custom' })}
                          className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                            gfx.trafficDensity === cnt
                              ? 'bg-amber-400 text-slate-950 shadow'
                              : 'bg-white/10 text-slate-100 hover:bg-white/20'
                          }`}
                        >
                          {tp} ({cnt})
                        </button>
                      )
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('speed')}
                  className="w-full min-h-[38px] rounded-lg border border-amber-400/40 bg-amber-400/12 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                >
                  Open Vehicle Speed Settings (20–350 km/h) →
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-amber-400/30 bg-slate-900/75 p-4 space-y-3">
              <SectionHeading
                title="FPP Camera Settings"
                desc="Live height, forward/back, left/right, pitch, FOV & zoom sliders saved separately for Auto 1, Auto 2, Driver FPP, and Passenger FPP."
              />
              <FppCameraSettingsPanel initialVehicleId="auto2" initialViewMode="driver" />
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4">
              <SectionHeading
                title="Graphics & Performance"
                desc="Low, Medium, High, Ultra presets plus textures, shadows, view distance, and FPS cap."
              />
              <div className="mt-3">
                <GraphicsSettingsPanel settings={gfx} onChange={onGfxChange} compact />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4">
              <SectionHeading
                title="Steering & Touch Controls"
                desc="Switch between Rotating Arrow Buttons, Wheel, or Gyro Tilt, and adjust sensitivity."
              />
              <div className="mt-3 max-w-md">
                <ControlCustomization
                  config={controlConfig}
                  onChange={onControlConfigChange}
                  onReset={() => onControlConfigChange(DEFAULT_CONTROL_CONFIG)}
                />
              </div>
            </div>

            {/* Local Save & Backup File Section */}
            <div className="rounded-xl border border-emerald-400/30 bg-slate-900/80 p-4 space-y-3">
              <SectionHeading
                title="Local Save & Backup File"
                desc="Your progress is auto-saved offline on this device (no login required). Export or restore a full backup file anytime."
              />
              <p className="text-[11px] text-emerald-200/85">{syncStatus}</p>
              {backupNotice && (
                <div
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs font-semibold ${
                    backupNotice.kind === 'ok'
                      ? 'border-emerald-400/40 bg-emerald-900/50 text-emerald-100'
                      : 'border-rose-400/40 bg-rose-950/70 text-rose-100'
                  }`}
                >
                  <span>{backupNotice.text}</span>
                  {onDismissBackupNotice && (
                    <button type="button" onClick={onDismissBackupNotice} className="rounded px-2 py-0.5 text-[11px] hover:bg-white/10">
                      ✕
                    </button>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onSaveBackup}
                  className="min-h-[44px] rounded-xl bg-amber-400 px-5 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  SAVE BACKUP
                </button>
                <button
                  type="button"
                  onClick={() => restoreFileRef.current?.click()}
                  className="min-h-[44px] rounded-xl border border-sky-400/45 bg-sky-500/20 px-5 text-xs font-black text-sky-200 hover:bg-sky-500/30"
                >
                  RESTORE BACKUP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveLocal()
                    void onSyncNow()
                  }}
                  className="min-h-[44px] rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20"
                >
                  {saved ? 'Saved Locally!' : 'Save Progress Now'}
                </button>
              </div>
              <p className="text-[10px] text-slate-400">
                Includes profile, career, wallet, bank balance, vehicles, purchases, loans, settings, job history, liveries, and GLB alignment configs.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onSaveLocal}
                className="min-h-[44px] rounded-xl bg-emerald-400 px-5 text-xs font-black text-slate-950 hover:bg-emerald-300"
              >
                {saved ? 'Saved!' : 'Save Settings'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveLocal()
                  onStartJob('Free', garage.selectedId)
                }}
                className="min-h-[44px] rounded-xl bg-amber-400 px-5 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                Save &amp; Resume Driving
              </button>
            </div>
          </div>
        )

      case 'help':
        return <HelpGuidePanel onAction={handleGuideAction} />
    }
  }

  // ── Sub-Screen Chrome (Back + Home + Sidebar) ──────────────────────────────
  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-slate-950/92 text-white backdrop-blur-sm">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-emerald-950/85 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-3 text-xs font-bold text-white transition hover:bg-white/15"
            title="Go back to Main Menu (Esc)"
          >
            ← Back
          </button>
          <button
            type="button"
            onClick={() => onNavigate('main')}
            className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 text-xs font-bold text-amber-300 transition hover:bg-white/15"
            title="Return to Main Menu Home"
          >
            ⌂ Home
          </button>
          <div className="min-w-0 pl-1">
            <h1 className="truncate text-sm font-black tracking-tight text-amber-400 sm:text-base">
              Rapid Taxi Simulator · Bengaluru
            </h1>
            <p className="truncate text-[11px] text-emerald-100/80">{activeDef?.path}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-medium text-emerald-100 tabular-nums">
          <span>
            Cash <strong className="text-amber-300">₹{wallet}</strong>
          </span>
          {loanSummary.totalRemainingBalance > 0 && (
            <span className="hidden rounded border border-rose-400/30 bg-rose-950/80 px-2 py-0.5 text-rose-200 sm:inline">
              Loan Due <strong>₹{loanSummary.totalRemainingBalance}</strong>
            </span>
          )}
          <span className="hidden md:inline">
            Rep <strong>{career.reputation}</strong>
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav
          aria-label="Game menu categories"
          className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-white/10 bg-slate-950/75 p-3 md:flex lg:w-72"
        >
          {MENU_GROUPS.map((group) => {
            const items = MENU_CATEGORIES.filter((c) => c.group === group)
            return (
              <div key={group} className="mb-4 last:mb-0">
                <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {items.map((cat) => {
                    const active = activeCategoryId === cat.id
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        title={cat.tooltip}
                        onClick={() => onNavigate(cat.id)}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${
                          active
                            ? 'bg-amber-400 font-bold text-slate-950'
                            : 'font-medium text-slate-200 hover:bg-white/8 hover:text-white'
                        }`}
                      >
                        <MenuIcon icon={cat.icon} className="h-[18px] w-[18px] shrink-0" />
                        <span className="truncate">{cat.shortTitle}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div className="mt-auto border-t border-white/10 px-2 pt-3 text-[11px] text-slate-400">
            v{appVersion} · Real-Scale Bengaluru
          </div>
        </nav>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-5xl space-y-5 pb-8">
            {activeDef && (
              <div className="flex flex-col gap-1 border-b border-white/10 pb-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-white sm:text-2xl">
                    <span className="text-amber-400">
                      <MenuIcon icon={activeDef.icon} className="h-6 w-6" />
                    </span>
                    {activeDef.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 sm:text-sm">{activeDef.summary}</p>
                </div>
              </div>
            )}

            {renderCategoryContent()}
          </div>
        </main>
      </div>
      <input
        ref={restoreFileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            const text = await file.text()
            onSelectRestoreBackup(text)
          } catch {
            // Handled via backup notice in parent
          }
        }}
      />
    </div>
  )
}
