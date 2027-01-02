import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { MapControls } from '@react-three/drei'
import { ACESFilmicToneMapping } from 'three'
import { Capacitor } from '@capacitor/core'
import { StatusBar } from '@capacitor/status-bar'
import { ScreenOrientation } from '@capacitor/screen-orientation'
import { SplashScreen } from '@capacitor/splash-screen'
import Scene, { Many } from './Scene'
import Walker from './Walker'
import { TYPES, problem, type Built } from './build'
import { TAX_CONFIG, computeCityEconomy, type TaxRate } from './cityEconomy'
import { CITY_CHALLENGES, DEFAULT_CHALLENGE_SAVE, type ChallengeSave } from './cityChallenges'
import { MapView } from './gps'
import { Drive, type Job, type Hud } from './drive'
import {
  DEFAULT_GARAGE,
  DEFAULT_VEHICLE_STATE,
  JOB_META,
  UPGRADE_COST,
  VEHICLE_CATALOG,
  getVehicleDef,
  type GarageSave,
  type VehicleDef,
} from './catalog'
import { ShowroomModal } from './Showroom'
import { VehicleModelManagerModal } from './src/components/VehicleModelManagerModal'
import { FppCameraLiveDrawer } from './src/components/FppCameraPanel'
import { CareerModal } from './CareerModal'
import { SmartphoneModal, type PhoneTab } from './SmartphoneModal'
import { ShopInteriorModal, type ShopProduct } from './ShopInterior'
import { OpenWorldPlayer, type OnFootHud } from './OpenWorldPlayer'
import { KillFeedHud } from './src/components/KillFeedHud'
import { TargetHealthBars } from './src/components/TargetHealthBars'
import { MobileControlEditor } from './src/components/MobileControlEditor'
import {
  applyCustomControlsLayout,
  getActiveCustomLayout,
  isControlVisible,
  resolveControlPlacement,
  subscribeCustomLayout,
  useViewportSize,
  type CustomControlsLayout,
} from './src/modules/customControlsLayout'
import {
  loadTimeSettings,
  sampleIstClock,
  saveTimeSettings,
  type IstClockSnapshot,
  type TimeSettings,
} from './src/modules/istTime'
import { ParkedVehicleMesh } from './src/components/ParkedVehicleMesh'
import { PoliceWantedLayer } from './src/components/PoliceWantedLayer'
import { AiCabFleetLayer } from './src/components/AiCabFleetLayer'
import {
  assignAiCabVehicle,
  collectAllAiCabEarnings,
  getDriverProfile,
  hireAiDriver,
  loadAiCabState,
  removeAiDriver,
  replaceAiDriver,
  saveAiCabState,
  setAiDriverPaused,
  type AiCabSaveState,
} from './src/modules/aiCabService'
import { resolveAiVehicleToDef } from './src/modules/aiVehicleBridge'
import type { AiInteractableVehicle } from './src/modules/trafficBus'
import {
  emitPoliceOffence,
  loadWantedStats,
  saveWantedStats,
  type WantedSnapshot,
} from './src/modules/policeWantedSystem'
import { WEAPON_LIST } from './src/modules/weaponSystem'
import {
  SHOP_OUTLETS,
  buildBusDispatchJob,
  generateCompatibleAlertPoolForVehicle,
  getDriverLevel,
  isOfferCompatibleWithVehicle,
  loadDispatchSave,
  saveDispatchSave,
  type ActiveDispatchJob,
  type DispatchKind,
  type DispatchOffer,
  type DispatchSave,
  type ShopOutlet,
} from './jobsSystem'
import { CompanyModal } from './CompanyModal'
import {
  COMPANY_TYPES,
  DEFAULT_COMPANY_SAVE,
  ROUTES_BY_CLASS,
  appendTx,
  createCompanyRecord,
  generateContracts,
  makeId,
  makeRegNo,
  runCompanyCycle,
  type AccountKind,
  type CompanySave,
  type CompanyType,
  type EmployeeCandidate,
  type FleetCatalogItem,
  type PlayerProfile,
} from './company'
import {
  AVAILABLE_DRIVERS,
  CHAPTER_INFO,
  DEFAULT_CAREER,
  evaluateCareerProgress,
  type CareerSave,
  type HiredDriver,
} from './career'
import { soundEngine } from './audio'
import { clock, world } from './signals'
import Rain from './rain'
import { BuiltPlots } from './BuiltPlots'
import { Atmosphere, Expansion, TIMES, type Time, type Weather } from './world'
import { ZONES, ZONE_COST, zoneData } from './zones'
import { DISTRICTS, buildings, parks, plots, type Item, type Plot } from './city'
import { KARNATAKA_DISTRICTS, type KarnatakaDistrict } from './karnatakaWorld'
import {
  ControlCustomization,
  DEFAULT_CONTROL_CONFIG,
  MobileDrivingControls,
  type ControlConfig,
} from './mobileControls'
import {
  PRESET_NAMES,
  applyPresetKeepPerf,
  getAnisotropyValue,
  getLodDistance,
  loadSavedGraphics,
  saveGraphics,
  type FpsTarget,
  type GraphicsSettings,
  type PresetName,
} from './graphicsSettings'
import { updateTextureAnisotropy } from './environmentAssets'
import { GraphicsSettingsPanel } from './GraphicsSettingsPanel'
import { PerfOverlay, PerfSampler, type PerfSnapshot } from './PerfMonitor'
import { StatsDashboardModal } from './src/components/StatsDashboardModal'
import { LiveryStudioModal } from './src/components/LiveryStudioModal'
import {
  BgmiJoystick,
  loadJoystickConfig,
  saveJoystickConfig,
  type JoystickConfig,
  type MoveVecState,
} from './src/components/BgmiJoystick'
import { CombatSettingsModal } from './src/components/CombatSettingsModal'
import {
  loadCombatSettings,
  saveCombatSettings,
  type CombatSettings,
} from './src/modules/combatSettings'
import {
  DEFAULT_FREE_ROAM_PARK,
  DEFAULT_FREE_ROAM_SPAWN,
  findHospitalSpawn,
  findPoliceStationSpawn,
  findSafeParkingPos,
  findSafeSpawnPos,
  loadLastParkedVehicle,
  saveLastParkedVehicle,
  type PoliceStationSpawn,
} from './src/modules/safeSpawn'
import type { RoadPreviewState } from './src/components/CustomRoadsLayer'
import { getKarnatakaSurfaceY } from './karnatakaWorld'
import { CityBuilderCamera } from './src/components/CityBuilderCamera'
import { CityBuilderGridLayer } from './src/components/CityBuilderGridLayer'
import type { BuilderTool } from './src/components/CityBuilderPanel'
import { GameMenuHub } from './src/components/GameMenuHub'
import { BengaluruOsmWorld } from './src/components/BengaluruOsmWorld'
import { OsmTrafficAndPeds } from './src/components/OsmTrafficAndPeds'
import { TrafficDebugHud } from './src/components/TrafficDebugHud'
import { FullMapModal } from './src/components/FullMapModal'
import { LoadingScreen } from './src/components/LoadingScreen'
import { NavigationHud } from './src/components/NavigationHud'
import type { LiveNavSnapshot } from './src/modules/navigationEngine'
import { loadBengaluruOsmData } from './src/modules/bengaluruOsm'
import { osmWorld, type ActiveOsmWorld } from './src/modules/osmWorldState'
import { normalizeMenuKey, type MenuKey } from './src/modules/menuCatalog'
import { loadPlayerPrefs, savePlayerPrefs, type PlayerAudioAndCamPrefs } from './src/modules/playerPreferences'
import { clampVehicleSpeedKmh } from './src/modules/vehicleSpeedSettings'
import { loadFuelEfficiencyConfig } from './src/modules/fuelEfficiency'
import {
  debitExpense,
  depositCashToBank,
  loadBankWallet,
  receiveCashFare,
  receiveUpiFare,
  saveBankWallet,
  withdrawBankToCash,
  type BankTransaction,
  type BankWalletState,
  type PaymentMethod,
} from './src/modules/bankWallet'
import { PaymentModal, type PendingTripPayment } from './src/components/PaymentModal'
import {
  TowConfirmModal,
  TowingTransitionOverlay,
  TowTruckIcon,
} from './src/components/TowConfirmModal'
import { TOW_ANIMATION_MS, TOW_COOLDOWN_SEC } from './src/modules/vehicleRecovery'
import type { FareBreakdown } from './src/modules/fareSystem'
import {
  calculateVehicleLoanQuote,
  createActiveVehicleLoan,
  loadVehicleLoans,
  payLoanInstalment,
  payOffLoanEarly,
  saveVehicleLoans,
  summarizeLoans,
  type ActiveVehicleLoan,
} from './src/modules/vehicleLoans'
import {
  ALL_BUILDER_TILES,
  BUILDING_CATEGORIES,
  TILE_UNLOCK_COST,
  computeBuilderFinance,
  createEmptyLandState,
  createStarterTownState,
  getTileNaturalConstraint,
  isAdjacentToOwned,
  sanitizeCityBuilderState,
  tileBuildingsToLegacyBuilt,
  validateTilePlacement,
  type BuildingCategory,
  type CityBuilderSnapshot,
  type TileCoord,
} from './src/modules/cityBuilder'
import {
  loadBuilderDraftState,
  loadPublishedWorld,
  saveBuilderDraftState,
  savePublishedWorld,
  type CompletedCitySnapshot,
} from './src/modules/publishedWorld'
import type { PlayerIdentityRecord } from './src/modules/contracts'
import {
  auditCityRoads,
  createCustomRoad,
  deleteCustomRoadAt,
  distanceToCustomRoad,
  estimateRoadCost,
  getDefaultSpeedLimitKmh,
  getRoadWidthForTier,
  loadCustomRoads,
  repairCustomRoads,
  saveCustomRoads,
  snapRoadPoint,
  type CustomRoadSegment,
  type RoadAuditReport,
  type RoadDirection,
  type RoadKind,
  type RoadLaneType,
} from './src/modules/roadBuilder'
import { worldManager } from './src/modules/worldManager'
import { RESET_DISTRICT_BOUNDS, colliderRegistry } from './src/modules/worldColliders'
import { trafficBus } from './src/modules/trafficBus'
import {
  loadBuildingLiveries,
  loadVehicleLiveries,
  saveBuildingLiveries,
  saveVehicleLiveries,
  type BuildingLivery,
  type VehicleLivery,
} from './src/modules/liveries'
import {
  createEmergencyTicket,
  estimateRepairCost,
  findNearestRepairGarage,
} from './src/modules/emergencyServices'
import {
  createEmptyStats,
  createOfflineProfile,
  deleteOfflineProfile,
  exportOfflineBackup,
  getActiveOfflineProfile,
  importOfflineBackup,
  listOfflineProfiles,
  loadOfflineStats,
  recordStatsTransaction,
  saveBackupToFile,
  saveOfflineProfileSnapshot,
  saveOfflineStats,
  switchOfflineProfile,
  validateOfflineBackup,
  type OfflineBackupSummary,
  type OfflineStatsRecord,
} from './src/modules/offlineDb'

const APP_VERSION = 'v1.0.0'
const CITY_AUTO_BACKUP_KEY = 'blr-auto-backup-city-v1'
const EMPTY_CITY_KEY = 'blr-empty-city-mode-v1'
const RESET_DISTRICTS_KEY = 'blr-reset-districts-v1'

const read = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d
  } catch {
    return d
  }
}
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* no storage */
  }
}

const HOMES = ['House', 'Apartment']
const JOBS = [
  'Shop',
  'Office',
  'IT park',
  'Factory',
  'School',
  'Hospital',
  'Police station',
  'Water works',
  'Power station',
  'Metro station',
  'Mall',
]

function Btn({ on, off, onClick, children }: { on?: boolean; off?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      disabled={off}
      onClick={(e) => {
        e.currentTarget.blur()
        onClick()
      }}
      className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium transition active:scale-95 disabled:opacity-40 ${
        on ? 'bg-amber-400 text-black' : 'bg-emerald-950 text-white hover:bg-emerald-800 active:bg-emerald-600'
      }`}
    >
      {children}
    </button>
  )
}

function Aerial({ focus }: { focus: { x: number; z: number; d: number } }) {
  const c = useRef<ComponentRef<typeof MapControls>>(null)
  useEffect(() => {
    const m = c.current!
    m.target.set(focus.x, 0, focus.z)
    m.object.position.set(focus.x + focus.d * 0.6, focus.d * 0.7, focus.z + focus.d)
    m.update()
  }, [focus])
  return <MapControls ref={c} maxPolarAngle={1.34} minDistance={20} maxDistance={1800} />
}

/** Slow, smooth GTA-style panoramic camera sweep across Bengaluru skyline, Flyover, Ulsoor Lake, and Nandi Hills. */
function CinematicCamera() {
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime * 0.085
    const angle = t
    const radius = 155 + Math.sin(t * 0.7) * 35
    const height = 42 + Math.sin(t * 0.55) * 16
    camera.position.set(Math.cos(angle) * radius + 24, height, Math.sin(angle) * radius - 18)
    camera.lookAt(Math.sin(t * 0.4) * 48, 8, Math.cos(t * 0.35) * 38 - 18)
  })
  return null
}

/**
 * Real FPS pacing & auto-adaptive quality controller.
 * - 120 FPS target runs native frameloop="always" (uses up to 120Hz when supported, never forces it).
 * - 60 FPS and 30 FPS targets pace invalidate() via rAF to reduce GPU heat and battery drain.
 * - Auto-adaptive quality quietly steps down one tier if sustained frame time exceeds budget.
 */
function FrameController({
  targetFps,
  paused,
  autoQuality,
  quality,
  onStepDown,
}: {
  targetFps: FpsTarget
  paused: boolean
  autoQuality: boolean
  quality: PresetName | 'Custom'
  onStepDown: () => void
}) {
  const { invalidate } = useThree()
  const warmupRef = useRef(3.0)
  const sampleTimeRef = useRef(0)
  const sampleFramesRef = useRef(0)
  const cooldownRef = useRef(0)

  // Gentle rAF frame pacer for 30 FPS & 60 FPS targets (120 FPS runs unthrottled)
  useEffect(() => {
    if (paused || targetFps === 120) return
    const minInterval = 1000 / targetFps - 1.2
    let last = performance.now()
    let rafId = 0
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick)
      if (now - last >= minInterval) {
        last = now
        invalidate()
      }
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [targetFps, paused, invalidate])

  // Render one frame immediately whenever paused/menu changes so controls feel instant
  useEffect(() => {
    invalidate()
  }, [paused, invalidate])

  useFrame((_, raw) => {
    if (!autoQuality || paused || quality === 'Low') return
    if (raw > 0.25) return // Ignore tab switch / GC spike
    if (warmupRef.current > 0) {
      warmupRef.current -= raw
      return
    }
    if (cooldownRef.current > 0) {
      cooldownRef.current -= raw
      return
    }
    sampleTimeRef.current += raw
    sampleFramesRef.current += 1
    if (sampleTimeRef.current >= 4.0) {
      const avgFps = sampleFramesRef.current / sampleTimeRef.current
      sampleTimeRef.current = 0
      sampleFramesRef.current = 0
      const minAcceptable = targetFps === 30 ? 22 : targetFps === 60 ? 38 : 48
      if (avgFps < minAcceptable) {
        cooldownRef.current = 12.0
        onStepDown()
      }
    }
  })

  return null
}

export default function App() {
  const [street, setStreet] = useState(false)
  const [paused, setPaused] = useState(false)
  const [pauseMenu, setPauseMenu] = useState<'' | 'pause' | 'controls'>('')
  const [appHidden, setAppHidden] = useState(false)
  const [focus, setFocus] = useState({ x: 0, z: 0, d: 170 })
  const [built, setBuilt] = useState<Built>(() => read('blr-built', {}))
  const [funds, setFunds] = useState<number>(() => read('blr-funds', 5000))
  const [taxRate, setTaxRate] = useState<TaxRate>(() => {
    const t = read<string>('blr-tax', 'balanced')
    return t === 'low' || t === 'high' ? t : 'balanced'
  })
  const [challengeSave, setChallengeSave] = useState<ChallengeSave>(() => {
    const saved = read<Partial<ChallengeSave>>('blr-challenges-v1', {})
    return {
      accepted: Array.isArray(saved.accepted) ? saved.accepted : DEFAULT_CHALLENGE_SAVE.accepted,
      completed: Array.isArray(saved.completed) ? saved.completed : DEFAULT_CHALLENGE_SAVE.completed,
    }
  })
  const [gfx, setGfx] = useState<GraphicsSettings>(() => loadSavedGraphics())
  const [perfSample, setPerfSample] = useState<PerfSnapshot | null>(null)
  const [plot, setPlot] = useState<Plot | null>(null)
  const [type, setType] = useState(0)
  const [panel, setPanel] = useState('')
  const [time, setTime] = useState<Time>('Day')
  const [owned, setOwned] = useState<string[]>(() => read('blr-zones', []))
  useEffect(() => write('blr-zones', owned), [owned])
  const [cleared, setCleared] = useState<string[]>(() => read('blr-cleared', []))
  const [closed, setClosed] = useState<string[]>(() => read('blr-closed', []))
  const [target, setTarget] = useState('')
  useEffect(() => {
    write('blr-cleared', cleared)
    write('blr-closed', closed)
  }, [cleared, closed])
  world.cleared = new Set(cleared)
  world.closed = new Set(closed)

  const extra = useMemo(() => owned.flatMap((id) => zoneData(id).plots), [owned])
  const freed = useMemo(
    () =>
      cleared.flatMap((id) => {
        const [x, z] = id.split(',').map(Number)
        const park = parks.some((p) => p.p[0] === x && p.p[2] === z)
        const at = park
          ? [
              [x - 3.5, z - 3.5],
              [x + 3.5, z - 3.5],
              [x - 3.5, z + 3.5],
              [x + 3.5, z + 3.5],
            ]
          : [[x, z]]
        return at.map(([px, pz]) => ({
          id: `${px},${pz}`,
          x: px,
          z: pz,
          district: DISTRICTS.reduce((a, b) => (Math.hypot(b.x - px, b.z - pz) < Math.hypot(a.x - px, a.z - pz) ? b : a))
            .name,
        }))
      }),
    [cleared],
  )
  const all = useMemo(() => [...plots, ...extra, ...freed], [extra, freed])

  const [job, setJob] = useState<Job | null>(null)
  const [spawnAt, setSpawnAt] = useState<[number, number] | null>(null)
  const [districtFilter, setDistrictFilter] = useState<'All' | 'Bengaluru' | 'Mysuru' | 'Belagavi' | 'Kalaburagi'>('All')
  const [hud, setHud] = useState<Hud | null>(null)
  const [dispatchSave, setDispatchSave] = useState<DispatchSave>(() => loadDispatchSave())
  const [activeDispatch, setActiveDispatch] = useState<ActiveDispatchJob | null>(null)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [phoneInitialTab, setPhoneInitialTab] = useState<PhoneTab | undefined>(undefined)
  const [towModalOpen, setTowModalOpen] = useState(false)
  const [towingActive, setTowingActive] = useState(false)
  const [towCooldownLeft, setTowCooldownLeft] = useState(0)
  const [jobAlertOffer, setJobAlertOffer] = useState<DispatchOffer | null>(null)
  const [onFoot, setOnFoot] = useState(false)
  const [footSpawn, setFootSpawn] = useState<[number, number]>(() => {
    const lp = loadLastParkedVehicle()
    return lp ? [lp.x + 2.2, lp.z + 1.5] : DEFAULT_FREE_ROAM_SPAWN
  })
  const [parkedVehPos, setParkedVehPos] = useState<[number, number]>(() => {
    const lp = loadLastParkedVehicle()
    return lp ? [lp.x, lp.z] : DEFAULT_FREE_ROAM_PARK
  })
  const [parkedVehYaw, setParkedVehYaw] = useState<number>(() => {
    const lp = loadLastParkedVehicle()
    return lp ? lp.yaw : 0
  })
  const [combatSettings, setCombatSettings] = useState<CombatSettings>(() => loadCombatSettings())
  const [combatSettingsOpen, setCombatSettingsOpen] = useState(false)
  const [customLayout, setCustomLayout] = useState<CustomControlsLayout>(() => getActiveCustomLayout())
  const vpSize = useViewportSize()
  useEffect(() => subscribeCustomLayout(setCustomLayout), [])
  const [controlEditorOpen, setControlEditorOpen] = useState(false)
  const [timeSettings, setTimeSettings] = useState<TimeSettings>(() => loadTimeSettings())
  const [istClock, setIstClock] = useState<IstClockSnapshot>(() => sampleIstClock(loadTimeSettings()))
  const arrestInProgressRef = useRef(false)
  useEffect(() => {
    saveCombatSettings(combatSettings)
  }, [combatSettings])
  useEffect(() => {
    saveTimeSettings(timeSettings)
    setIstClock(sampleIstClock(timeSettings))
  }, [timeSettings])
  useEffect(() => {
    if (phoneOpen || controlEditorOpen || pauseMenu) {
      keys.current.clear()
      steerWheel.current = null
      window.dispatchEvent(new CustomEvent('playeraction', { detail: 'ACT_FIRE_UP' }))
    }
  }, [phoneOpen, controlEditorOpen, pauseMenu])
  useEffect(() => {
    const onWinBlur = () => {
      keys.current.clear()
      steerWheel.current = null
      window.dispatchEvent(new CustomEvent('playeraction', { detail: 'ACT_FIRE_UP' }))
    }
    window.addEventListener('blur', onWinBlur)
    return () => window.removeEventListener('blur', onWinBlur)
  }, [])
  const [spawnYaw, setSpawnYaw] = useState<number | null>(null)
  const [hijackedVehDef, setHijackedVehDef] = useState<VehicleDef | null>(null)
  const [activeAiVehId, setActiveAiVehId] = useState<string | null>(null)
  const [activeShop, setActiveShop] = useState<ShopOutlet | null>(null)
  const [playerHp, setPlayerHp] = useState(100)
  const [hpFlash, setHpFlash] = useState(false)
  const prevHpRef = useRef(100)
  const [wantedLevel, setWantedLevel] = useState(0)
  const [wantedSnap, setWantedSnap] = useState<WantedSnapshot | null>(null)
  const [bustedNotice, setBustedNotice] = useState<{ fine: number; stationName?: string } | null>(null)
  const [deathNotice, setDeathNotice] = useState<{ killer: string; weapon: string; hospitalName: string; bill: number } | null>(null)
  const deathInProgressRef = useRef(false)
  const [respawnSeq, setRespawnSeq] = useState(0)
  const aiCabRef = useRef<AiCabSaveState>(loadAiCabState())
  const [aiCabSnap, setAiCabSnap] = useState<AiCabSaveState>(() => ({ ...aiCabRef.current, drivers: aiCabRef.current.drivers.map((d) => ({ ...d })) }))
  const [aiCabRenderVer, setAiCabRenderVer] = useState(0)
  const [evadedNotice, setEvadedNotice] = useState(false)
  const [footHud, setFootHud] = useState<OnFootHud | null>(null)
  const currentPlayerHp = Math.max(0, Math.min(100, Math.round(onFoot ? (footHud?.hp ?? playerHp) : playerHp)))
  useEffect(() => {
    if (currentPlayerHp < prevHpRef.current) {
      setHpFlash(true)
      const t = window.setTimeout(() => setHpFlash(false), 260)
      prevHpRef.current = currentPlayerHp
      return () => window.clearTimeout(t)
    }
    prevHpRef.current = currentPlayerHp
  }, [currentPlayerHp])
  useEffect(() => {
    saveDispatchSave(dispatchSave)
  }, [dispatchSave])
  const [weather, setWeather] = useState<Weather>(() => {
    const w = read<string>('blr-weather', 'clear')
    return w === 'fog' || w === 'rain' || w === 'storm' ? w : 'clear'
  })
  const [bankWallet, setBankWallet] = useState<BankWalletState>(() =>
    loadBankWallet(read('blr-wallet', 500)),
  )
  const [wallet, setWallet] = useState<number>(() => {
    const bw = loadBankWallet(read('blr-wallet', 500))
    return bw.cashBalance + bw.bankBalance
  })
  const [pendingPayment, setPendingPayment] = useState<PendingTripPayment | null>(null)
  useEffect(() => {
    saveBankWallet(bankWallet)
    setWallet(bankWallet.cashBalance + bankWallet.bankBalance)
  }, [bankWallet])
  const [garage, setGarage] = useState<GarageSave>(() => {
    const saved = read<Partial<GarageSave>>('blr-garage-v2', {})
    const REMOVED_IDS = new Set(['hatchback', 'taxi', 'motorcycle', 'ext-90s-sedan'])
    const rawOwned = saved.owned?.length ? saved.owned : DEFAULT_GARAGE.owned
    const filteredOwned = rawOwned.filter((id) => !REMOVED_IDS.has(id))
    const ownedList = filteredOwned.length ? filteredOwned : DEFAULT_GARAGE.owned
    const withAuto2 = ownedList.includes('auto2') ? ownedList : [...ownedList, 'auto2']
    const savedSel = saved.selectedId && !REMOVED_IDS.has(saved.selectedId) ? saved.selectedId : DEFAULT_GARAGE.selectedId
    return {
      owned: withAuto2,
      selectedId: savedSel,
      states: { ...DEFAULT_GARAGE.states, ...(saved.states ?? {}) },
      jobs: { ...DEFAULT_GARAGE.jobs, ...(saved.jobs ?? {}) },
    }
  })
  const [career, setCareer] = useState<CareerSave>(() => {
    const saved = read<Partial<CareerSave>>('blr-career-v1', {})
    return {
      ...DEFAULT_CAREER,
      ...saved,
      completedGoals: saved.completedGoals ?? [],
      claimedGoals: saved.claimedGoals ?? [],
      hiredDrivers: saved.hiredDrivers ?? [],
      storyToast: undefined,
    }
  })
  const [careerOpen, setCareerOpen] = useState(false)
  const [careerInitialTab, setCareerInitialTab] = useState<'goals' | 'buy' | 'loans' | undefined>(undefined)
  const [careerInitialVehicleId, setCareerInitialVehicleId] = useState<string | undefined>(undefined)
  const [companyOpen, setCompanyOpen] = useState(false)
  const [showroomOpen, setShowroomOpen] = useState(false)
  const [fullMapOpen, setFullMapOpen] = useState(false)
  const [manualDest, setManualDest] = useState<{ name: string; pos: [number, number] } | null>(null)
  const [navSnapshot, setNavSnapshot] = useState<LiveNavSnapshot | null>(null)
  const [playerPrefs, setPlayerPrefs] = useState<PlayerAudioAndCamPrefs>(() => loadPlayerPrefs())
  useEffect(() => {
    savePlayerPrefs(playerPrefs)
    soundEngine.setSoundVolume(playerPrefs.soundVolume)
    soundEngine.setMusicVolume(playerPrefs.musicVolume)
    loadFuelEfficiencyConfig()
  }, [playerPrefs])
  const [vehicleLoans, setVehicleLoans] = useState<ActiveVehicleLoan[]>(() => loadVehicleLoans())
  const loanSummary = useMemo(() => summarizeLoans(vehicleLoans), [vehicleLoans])
  useEffect(() => {
    saveVehicleLoans(vehicleLoans)
  }, [vehicleLoans])
  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const existing = read<PlayerProfile | null>('blr-player-profile', null)
    if (existing && typeof existing.id === 'string' && typeof existing.displayName === 'string') {
      return { ...existing, isGuest: true, provider: 'local_guest' }
    }
    return {
      id: 'local-driver-default',
      playerCode: 'KA-01-DRV',
      username: 'bengaluru_driver',
      displayName: 'Bengaluru Driver',
      isGuest: true,
      provider: 'local_guest',
      registeredAt: new Date().toISOString(),
    }
  })
  const [companySave, setCompanySave] = useState<CompanySave>(() => {
    const saved = read<Partial<CompanySave>>('blr-company-v1', {})
    return {
      personalBank: typeof saved.personalBank === 'number' ? saved.personalBank : DEFAULT_COMPANY_SAVE.personalBank,
      company: saved.company ?? null,
      transactions: Array.isArray(saved.transactions) ? saved.transactions : [],
    }
  })
  const [syncStatus, setSyncStatus] = useState('Auto-saved locally on this device (IndexedDB + Local Storage)')
  const [backupNotice, setBackupNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [pendingRestore, setPendingRestore] = useState<{ jsonText: string; summary: OfflineBackupSummary } | null>(null)
  const [muted, setMuted] = useState<boolean>(() => read('blr-muted', false))
  const [controlConfig, setControlConfig] = useState<ControlConfig>(() => ({
    ...DEFAULT_CONTROL_CONFIG,
    ...read<Partial<ControlConfig>>('blr-controls', {}),
  }))
  const [menu, setMenu] = useState('main')
  const [freeVehicleId, setFreeVehicleId] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [cycle, setCycle] = useState(false)
  const [isTouchDevice, setIsTouchDevice] = useState(false)

  const keys = useRef(new Set<string>())
  const steerWheel = useRef<number | null>(null)
  const moveVecRef = useRef<MoveVecState>({ x: 0, y: 0, sprint: false })

  // ── Real-Scale Bengaluru OpenStreetMap World Loader (Zero Silent Fictional Fallback) ──
  const [osmState, setOsmState] = useState<ActiveOsmWorld | null>(null)
  const [osmProgress, setOsmProgress] = useState(5)
  const [osmStage, setOsmStage] = useState('Connecting to real Bengaluru OpenStreetMap data…')
  const [osmError, setOsmError] = useState<string | null>(null)

  const loadOsmWorld = useCallback(async (force = false) => {
    setOsmError(null)
    setOsmProgress(8)
    setOsmStage('Loading real-scale Bengaluru OpenStreetMap data…')
    try {
      const { data, index } = await loadBengaluruOsmData((pct, stage) => {
        setOsmProgress(pct)
        setOsmStage(stage)
      }, force)
      const active = osmWorld.setActive(data, index)
      setOsmState(active)
      setOsmProgress(100)
      setOsmStage('Ready')
    } catch (err) {
      setOsmError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void loadOsmWorld(false)
  }, [loadOsmWorld])

  useEffect(() => {
    if (!osmState) return
    if (activeDispatch) {
      osmWorld.activePickup = activeDispatch.stage === 'to_pickup' ? activeDispatch.pickup : null
      osmWorld.activeDropoff = activeDispatch.stage === 'to_dropoff' ? activeDispatch.dropoff : null
    } else {
      osmWorld.activePickup = null
      osmWorld.activeDropoff = null
    }
  }, [osmState, activeDispatch])

  // ── V1.0 Offline IndexedDB Statistics & Profiles ──
  const [statsOpen, setStatsOpen] = useState(false)
  const [offlineProfiles, setOfflineProfiles] = useState<PlayerIdentityRecord[]>([])
  const [activeOfflineProfile, setActiveOfflineProfile] = useState<PlayerIdentityRecord | null>(null)
  const [offlineStats, setOfflineStats] = useState<OfflineStatsRecord>(() => createEmptyStats('local', 500))
  const statsSaveTimer = useRef<number | null>(null)

  const persistStatsSoon = useCallback((next: OfflineStatsRecord, immediate = false) => {
    if (immediate) {
      if (statsSaveTimer.current) {
        window.clearTimeout(statsSaveTimer.current)
        statsSaveTimer.current = null
      }
      void saveOfflineStats(next)
      return
    }
    if (!statsSaveTimer.current) {
      statsSaveTimer.current = window.setTimeout(() => {
        statsSaveTimer.current = null
        void saveOfflineStats(next)
      }, 4500)
    }
  }, [])

  const updateOfflineStats = useCallback(
    (mutator: (s: OfflineStatsRecord) => OfflineStatsRecord, immediate = false) => {
      setOfflineStats((prev) => {
        const next = mutator(prev)
        persistStatsSoon(next, immediate)
        return next
      })
    },
    [persistStatsSoon],
  )

  useEffect(() => {
    let mounted = true
    ;(async () => {
      const prof = await getActiveOfflineProfile()
      const all = await listOfflineProfiles()
      const loaded = await loadOfflineStats(prof.playerId)
      if (!mounted) return
      setActiveOfflineProfile(prof)
      setOfflineProfiles(all)
      setOfflineStats(loaded)
    })()
    return () => {
      mounted = false
    }
  }, [])

  // ── V1.0 Road Builder & Audit State ──
  const [customRoads, setCustomRoads] = useState<CustomRoadSegment[]>(() => loadCustomRoads())
  const [roadToolMode, setRoadToolMode] = useState<'off' | 'draw' | 'delete' | 'repair'>('off')
  const [roadLaneType, setRoadLaneType] = useState<RoadLaneType>('multi')
  const [roadKind, setRoadKind] = useState<RoadKind>('straight')
  const [roadDrawStart, setRoadDrawStart] = useState<{ x: number; z: number; snapped: boolean } | null>(null)
  const [roadHoverPt, setRoadHoverPt] = useState<{ x: number; z: number; snapped: boolean } | null>(null)
  const [roadAudit, setRoadAudit] = useState<RoadAuditReport | null>(null)
  const [roadNotice, setRoadNotice] = useState<string>('')

  useEffect(() => {
    saveCustomRoads(customRoads)
  }, [customRoads])

  // ── Separate City Builder Draft (Development) & Completed Live Open World (Play) ──
  const [cbOpen] = useState(false)
  const [cbState, setCbState] = useState<CityBuilderSnapshot>(() => loadBuilderDraftState())
  const [publishedWorld] = useState<CompletedCitySnapshot>(() => loadPublishedWorld())
  const [liveCityState] = useState<CityBuilderSnapshot>(() =>
    sanitizeCityBuilderState(loadPublishedWorld().cityState),
  )
  const [cbPast, setCbPast] = useState<CityBuilderSnapshot[]>([])
  const [cbFuture, setCbFuture] = useState<CityBuilderSnapshot[]>([])
  const [cbTool, setCbTool] = useState<BuilderTool>('select')
  const [cbCategory, setCbCategory] = useState<BuildingCategory>('Residential')
  const [cbTypeIdx, setCbTypeIdx] = useState<number>(0)
  const [cbRoadLane, setCbRoadLane] = useState<RoadLaneType>('two-way')
  const [cbRoadKind, setCbRoadKind] = useState<RoadKind>('straight')
  const [cbRoadDirection, setCbRoadDirection] = useState<RoadDirection>('two-way')
  const [aiTrafficEnabled, setAiTrafficEnabled] = useState<boolean>(() => worldManager.isAiTrafficEnabled())
  const [cbRotDeg, setCbRotDeg] = useState<number>(0)
  const [cbShowGrid, setCbShowGrid] = useState<boolean>(true)
  const [cbSelectedTiles, setCbSelectedTiles] = useState<string[]>([])
  const [cbHoverTile, setCbHoverTile] = useState<TileCoord | null>(null)
  const [cbPendingTile, setCbPendingTile] = useState<TileCoord | null>(null)
  const [cbMovingTileId, setCbMovingTileId] = useState<string | null>(null)
  const [cbNotice, setCbNotice] = useState<string>('')
  const [cbCamFocus, setCbCamFocus] = useState<[number, number, number] | null>([0, 0, 0])
  const [cbCamResetTick, setCbCamResetTick] = useState(0)
  const [cbRoadDragStart, setCbRoadDragStart] = useState<{ x: number; z: number; snapped: boolean } | null>(null)
  const [cbRoadDragCurr, setCbRoadDragCurr] = useState<{ x: number; z: number; snapped: boolean } | null>(null)
  const cbNoticeTimer = useRef<number | null>(null)

  const handleToggleAiTraffic = useCallback(() => {
    setAiTrafficEnabled((prev) => {
      const next = !prev
      worldManager.setAiTrafficEnabled(next)
      return next
    })
  }, [])

  const flashCbNotice = useCallback((msg: string) => {
    setCbNotice(msg)
    if (cbNoticeTimer.current) window.clearTimeout(cbNoticeTimer.current)
    cbNoticeTimer.current = window.setTimeout(() => setCbNotice(''), 3200)
  }, [])

  useEffect(() => {
    return () => {
      if (cbNoticeTimer.current) window.clearTimeout(cbNoticeTimer.current)
    }
  }, [])

  useEffect(() => {
    saveBuilderDraftState(cbState)
  }, [cbState])

  useEffect(() => {
    savePublishedWorld(publishedWorld)
  }, [publishedWorld])

  const commitCb = useCallback((next: CityBuilderSnapshot) => {
    const clean = sanitizeCityBuilderState(next)
    setCbState((prev) => {
      setCbPast((p) => [...p.slice(-29), prev])
      setCbFuture([])
      return clean
    })
  }, [])

  const handleCbUndo = useCallback(() => {
    setCbPast((prev) => {
      if (prev.length === 0) return prev
      const previous = sanitizeCityBuilderState(prev[prev.length - 1])
      setCbState((curr) => {
        setCbFuture((f) => [curr, ...f.slice(0, 29)])
        return previous
      })
      setCbPendingTile(null)
      setCbMovingTileId(null)
      worldManager.emit('building_changed', undefined, { reason: 'undo' })
      flashCbNotice('Undid last action · colliders & nav synced.')
      return prev.slice(0, -1)
    })
  }, [flashCbNotice])

  const handleCbRedo = useCallback(() => {
    setCbFuture((prev) => {
      if (prev.length === 0) return prev
      const nextSnap = sanitizeCityBuilderState(prev[0])
      setCbState((curr) => {
        setCbPast((p) => [...p.slice(-29), curr])
        return nextSnap
      })
      setCbPendingTile(null)
      setCbMovingTileId(null)
      worldManager.emit('building_changed', undefined, { reason: 'redo' })
      flashCbNotice('Redid action · colliders & nav synced.')
      return prev.slice(1)
    })
  }, [flashCbNotice])

  const cbFinance = useMemo(() => computeBuilderFinance(cbState), [cbState])

  const cbSelectedTile = useMemo(() => {
    if (cbSelectedTiles.length === 0) return null
    const id = cbSelectedTiles[0]
    return ALL_BUILDER_TILES.find((t) => t.id === id) ?? null
  }, [cbSelectedTiles])

  const cbPlacementError = useMemo(() => {
    if (cbTool !== 'build') return null
    const targetTile = cbPendingTile ?? cbHoverTile
    if (!targetTile) return null
    return validateTilePlacement(targetTile, cbTypeIdx, cbState)
  }, [cbTool, cbPendingTile, cbHoverTile, cbTypeIdx, cbState])

  const cbRoadPreview: RoadPreviewState | null = useMemo(() => {
    if (!cbOpen || cbTool !== 'road') return null
    if (cbRoadKind === 'roundabout' && cbRoadDragCurr) {
      return {
        ax: cbRoadDragCurr.x,
        az: cbRoadDragCurr.z,
        bx: cbRoadDragCurr.x,
        bz: cbRoadDragCurr.z,
        laneType: cbRoadLane,
        kind: 'roundabout',
        snappedStart: cbRoadDragCurr.snapped,
      }
    }
    if (!cbRoadDragStart || !cbRoadDragCurr) return null
    return {
      ax: cbRoadDragStart.x,
      az: cbRoadDragStart.z,
      bx: cbRoadDragCurr.x,
      bz: cbRoadDragCurr.z,
      laneType: cbRoadLane,
      kind: cbRoadKind,
      snappedStart: cbRoadDragStart.snapped,
      snappedEnd: cbRoadDragCurr.snapped,
    }
  }, [cbOpen, cbTool, cbRoadKind, cbRoadLane, cbRoadDragStart, cbRoadDragCurr])

  const handleCbCollectTaxes = useCallback(
    (silent = false) => {
      const f = computeBuilderFinance(cbState)
      setCbState((prev) => ({ ...prev, fundsLakhs: Math.max(0, prev.fundsLakhs + f.netIncome) }))
      if (!silent) {
        soundEngine.playCashChime()
        flashCbNotice(
          f.netIncome >= 0
            ? `Collected ₹${f.taxIncome}L tax − ₹${f.expenses}L upkeep = +₹${f.netIncome}L`
            : `Paid ₹${Math.abs(f.netIncome)}L net upkeep deficit.`,
        )
      }
    },
    [cbState, flashCbNotice],
  )

  // Periodic automatic tax collection while in City Builder Starter Town mode
  useEffect(() => {
    if (!cbOpen || appHidden || !cbState.starterTownMode) return
    const id = window.setInterval(() => {
      handleCbCollectTaxes(false)
    }, 28000)
    return () => window.clearInterval(id)
  }, [cbOpen, appHidden, cbState.starterTownMode, handleCbCollectTaxes])

  const findInitialPreviewTile = useCallback(
    (typeIdx: number): TileCoord => {
      if (cbSelectedTile && !validateTilePlacement(cbSelectedTile, typeIdx, cbState)) return cbSelectedTile
      if (cbHoverTile) return cbHoverTile
      const ownedSet = new Set(cbState.ownedTileIds)
      let best: TileCoord | null = null
      let bestD = Infinity
      for (const t of ALL_BUILDER_TILES) {
        if (!ownedSet.has(t.id)) continue
        if (cbState.buildings[t.id]) continue
        if (validateTilePlacement(t, typeIdx, cbState)) continue
        const d = Math.hypot(t.x, t.z)
        if (d < bestD) {
          bestD = d
          best = t
        }
      }
      if (best) return best
      if (cbSelectedTile) return cbSelectedTile
      return ALL_BUILDER_TILES.find((t) => t.id === '0,0') ?? ALL_BUILDER_TILES[0]
    },
    [cbSelectedTile, cbHoverTile, cbState],
  )

  const handleCbSelectBuildingType = useCallback(
    (idx: number) => {
      setCbTypeIdx(idx)
      setCbTool('build')
      setCbMovingTileId(null)
      setCbPendingTile((curr) => curr ?? findInitialPreviewTile(idx))
      const name = TYPES[idx]?.name ?? 'Building'
      flashCbNotice(`Previewing ${name}. Tap any tile to move, rotate if needed, then tap ✓.`)
    },
    [findInitialPreviewTile, flashCbNotice],
  )

  const handleCbConfirmPlacement = useCallback(() => {
    if (cbTool !== 'build' || !cbPendingTile) {
      flashCbNotice('Select a tile for the building preview first.')
      return
    }
    const err = validateTilePlacement(cbPendingTile, cbTypeIdx, cbState)
    if (err) {
      flashCbNotice(err)
      return
    }
    const tile = cbPendingTile
    // Extra guard against duplicate building or stale collider at exact spot
    const overlap = colliderRegistry.findOverlappingCollider(tile.x, tile.z, 3.8, 3.8)
    if (overlap) {
      flashCbNotice(`Cannot build — location occupied by ${overlap.ownerLabel}.`)
      return
    }
    const spec = TYPES[cbTypeIdx]
    const surfaceY = Math.max(0.05, getKarnatakaSurfaceY(tile.x, tile.z))
    commitCb({
      ...cbState,
      fundsLakhs: cbState.fundsLakhs - spec.cost,
      buildings: {
        ...cbState.buildings,
        [tile.id]: {
          id: `tb_${tile.id}`,
          tileId: tile.id,
          x: tile.x,
          z: tile.z,
          y: surfaceY,
          typeIdx: cbTypeIdx,
          level: 1,
          rotDeg: cbRotDeg,
        },
      },
    })
    setCbSelectedTiles([tile.id])
    setCbPendingTile(null)
    worldManager.emit('building_changed', [tile.x - 10, tile.z - 10, tile.x + 10, tile.z + 10], { tileId: tile.id })
    soundEngine.playCashChime()
    flashCbNotice(`Constructed ${spec.name} (-₹${spec.cost}L) · Saved!`)
  }, [cbTool, cbPendingTile, cbTypeIdx, cbState, cbRotDeg, commitCb, flashCbNotice])

  const handleCbCancelPlacement = useCallback(() => {
    setCbPendingTile(null)
    setCbTool('select')
    flashCbNotice('Placement cancelled.')
  }, [flashCbNotice])

  const handleCbCategory = useCallback(
    (cat: BuildingCategory) => {
      setCbCategory(cat)
      const first = BUILDING_CATEGORIES[cat]?.[0]
      if (first) {
        const idx = TYPES.findIndex((t) => t.name === first)
        if (idx >= 0) {
          setCbTypeIdx(idx)
          if (cbTool === 'build') {
            setCbPendingTile((curr) => curr ?? findInitialPreviewTile(idx))
          }
        }
      }
    },
    [cbTool, findInitialPreviewTile],
  )

  const handleCbRotate = useCallback(() => {
    if (cbTool === 'select' && cbSelectedTile && cbState.buildings[cbSelectedTile.id]) {
      const b = cbState.buildings[cbSelectedTile.id]
      const nextRot = (b.rotDeg + 90) % 360
      commitCb({
        ...cbState,
        buildings: {
          ...cbState.buildings,
          [cbSelectedTile.id]: { ...b, rotDeg: nextRot },
        },
      })
      setCbRotDeg(nextRot)
      flashCbNotice(`Rotated building to ${nextRot}°.`)
      return
    }
    setCbRotDeg((r) => (r + 90) % 360)
  }, [cbTool, cbSelectedTile, cbState, commitCb, flashCbNotice])

  const handleCbBuyTile = useCallback(
    (tile: TileCoord) => {
      const ownedSet = new Set(cbState.ownedTileIds)
      if (ownedSet.has(tile.id)) {
        flashCbNotice('Tile is already owned.')
        return
      }
      const nat = getTileNaturalConstraint(tile.x, tile.z)
      if (nat === 'water') {
        flashCbNotice('Cannot purchase deep river/lake tiles.')
        return
      }
      if (nat === 'hill') {
        flashCbNotice('Terrain is too steep/rocky to buy as a buildable lot.')
        return
      }
      if (!isAdjacentToOwned(tile.tx, tile.tz, ownedSet)) {
        flashCbNotice('Expand outward from tiles adjacent to your town!')
        return
      }
      if (cbState.fundsLakhs < TILE_UNLOCK_COST) {
        flashCbNotice(`Need ₹${TILE_UNLOCK_COST}L to buy this tile (balance ₹${cbState.fundsLakhs}L).`)
        return
      }
      commitCb({
        ...cbState,
        fundsLakhs: cbState.fundsLakhs - TILE_UNLOCK_COST,
        ownedTileIds: [...cbState.ownedTileIds, tile.id],
      })
      soundEngine.playCashChime()
      flashCbNotice(`Unlocked tile (${tile.tx}, ${tile.tz}) for ₹${TILE_UNLOCK_COST}L!`)
    },
    [cbState, commitCb, flashCbNotice],
  )

  const handleCbBuyBlock = useCallback(() => {
    if (!cbSelectedTile) return
    const blockCost = 120
    if (cbState.fundsLakhs < blockCost) {
      flashCbNotice(`Need ₹${blockCost}L for a 3×3 expansion block.`)
      return
    }
    const ownedSet = new Set(cbState.ownedTileIds)
    const toAdd: string[] = []
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const candidate = ALL_BUILDER_TILES.find(
          (t) => t.tx === cbSelectedTile.tx + dx && t.tz === cbSelectedTile.tz + dz,
        )
        if (!candidate || ownedSet.has(candidate.id)) continue
        if (getTileNaturalConstraint(candidate.x, candidate.z)) continue
        toAdd.push(candidate.id)
      }
    }
    if (toAdd.length === 0) {
      flashCbNotice('No locked buildable tiles in this 3×3 area.')
      return
    }
    commitCb({
      ...cbState,
      fundsLakhs: cbState.fundsLakhs - blockCost,
      ownedTileIds: [...cbState.ownedTileIds, ...toAdd],
    })
    soundEngine.playCashChime()
    flashCbNotice(`Expanded town by ${toAdd.length} buildable tile(s) for ₹${blockCost}L!`)
  }, [cbSelectedTile, cbState, commitCb, flashCbNotice])

  const handleCbDemolish = useCallback(
    (tileIdToClear: string) => {
      const b = cbState.buildings[tileIdToClear]
      if (!b) return
      const spec = TYPES[b.typeIdx]
      const refund = Math.round(((spec?.cost ?? 10) * b.level) / 2)
      const nextBuildings = { ...cbState.buildings }
      delete nextBuildings[tileIdToClear]
      // Synchronously remove physics collider, interaction zone & cached livery references immediately
      colliderRegistry.removeById(b.id || `tb_${tileIdToClear}`)
      setBuildingLiveries((prev) => {
        if (!prev[tileIdToClear] && !prev[b.id] && !prev[`${b.x},${b.z}`]) return prev
        const next = { ...prev }
        delete next[tileIdToClear]
        delete next[b.id]
        delete next[`${b.x},${b.z}`]
        return next
      })
      commitCb({
        ...cbState,
        fundsLakhs: cbState.fundsLakhs + refund,
        buildings: nextBuildings,
      })
      setCbSelectedTiles((prev) => prev.filter((id) => id !== tileIdToClear))
      setCbPendingTile((curr) => (curr?.id === tileIdToClear ? null : curr))
      if (cbMovingTileId === tileIdToClear) setCbMovingTileId(null)
      worldManager.emit('building_changed', [b.x - 12, b.z - 12, b.x + 12, b.z + 12], {
        tileId: tileIdToClear,
        removed: true,
      })
      flashCbNotice(`Demolished ${spec?.name ?? 'building'} (+₹${refund}L refund) · Area & collider cleared.`)
    },
    [cbState, cbMovingTileId, commitCb, flashCbNotice],
  )

  const handleCbUpgradeSelected = useCallback(() => {
    if (!cbSelectedTile) return
    const b = cbState.buildings[cbSelectedTile.id]
    if (!b) return
    if (b.level >= 3) {
      flashCbNotice('Building is already at max level (Lv.3).')
      return
    }
    const spec = TYPES[b.typeIdx]
    const cost = Math.round((spec?.cost ?? 10) * b.level * 0.8)
    if (cbState.fundsLakhs < cost) {
      flashCbNotice(`Need ₹${cost}L to upgrade (balance ₹${cbState.fundsLakhs}L).`)
      return
    }
    commitCb({
      ...cbState,
      fundsLakhs: cbState.fundsLakhs - cost,
      buildings: {
        ...cbState.buildings,
        [cbSelectedTile.id]: { ...b, level: b.level + 1 },
      },
    })
    soundEngine.playCashChime()
    flashCbNotice(`Upgraded ${spec?.name ?? 'building'} to Lv.${b.level + 1}!`)
  }, [cbSelectedTile, cbState, commitCb, flashCbNotice])

  const handleCbTileClick = useCallback(
    (tile: TileCoord, shiftKey: boolean) => {
      // Completing a building move
      if (cbMovingTileId && cbTool === 'select') {
        if (tile.id === cbMovingTileId) {
          setCbMovingTileId(null)
          flashCbNotice('Move cancelled.')
          return
        }
        const moving = cbState.buildings[cbMovingTileId]
        if (!moving) {
          setCbMovingTileId(null)
          return
        }
        const err = validateTilePlacement(tile, moving.typeIdx, cbState, cbMovingTileId)
        if (err) {
          flashCbNotice(err)
          return
        }
        const nextB = { ...cbState.buildings }
        delete nextB[cbMovingTileId]
        // Synchronously drop old collider and seat building cleanly on target terrain elevation
        colliderRegistry.removeById(moving.id || `tb_${cbMovingTileId}`)
        const newY = Math.max(0.05, getKarnatakaSurfaceY(tile.x, tile.z))
        nextB[tile.id] = {
          ...moving,
          id: `tb_${tile.id}`,
          tileId: tile.id,
          x: tile.x,
          z: tile.z,
          y: newY,
        }
        setBuildingLiveries((prev) => {
          const oldLiv = prev[cbMovingTileId] ?? prev[moving.id]
          if (!oldLiv) return prev
          const next = { ...prev }
          delete next[cbMovingTileId]
          delete next[moving.id]
          next[tile.id] = oldLiv
          return next
        })
        commitCb({ ...cbState, buildings: nextB })
        setCbMovingTileId(null)
        setCbSelectedTiles([tile.id])
        worldManager.emit(
          'building_changed',
          [
            Math.min(moving.x, tile.x) - 12,
            Math.min(moving.z, tile.z) - 12,
            Math.max(moving.x, tile.x) + 12,
            Math.max(moving.z, tile.z) + 12,
          ],
          { fromTileId: cbMovingTileId, toTileId: tile.id },
        )
        flashCbNotice('Moved building & collider to new tile.')
        return
      }

      if (cbTool === 'select') {
        setCbSelectedTiles((prev) =>
          shiftKey ? (prev.includes(tile.id) ? prev.filter((id) => id !== tile.id) : [...prev, tile.id]) : [tile.id],
        )
        return
      }

      if (cbTool === 'build') {
        // Position the preview on the tapped tile; player confirms construction with the green Right Tick (✓)
        setCbPendingTile(tile)
        setCbSelectedTiles([tile.id])
        const err = validateTilePlacement(tile, cbTypeIdx, cbState)
        if (err) {
          flashCbNotice(err)
        } else {
          flashCbNotice(`Preview ready on (${tile.tx}, ${tile.tz}) — rotate or tap ✓ to construct.`)
        }
        return
      }

      if (cbTool === 'expand') {
        setCbSelectedTiles([tile.id])
        handleCbBuyTile(tile)
        return
      }

      if (cbTool === 'bulldoze') {
        if (cbState.buildings[tile.id]) {
          handleCbDemolish(tile.id)
          return
        }
        const del = deleteCustomRoadAt(cbState.customRoads, tile.x, tile.z, 9.5)
        if (del.deleted) {
          const d = del.deleted
          commitCb({ ...cbState, customRoads: del.roads })
          worldManager.emit(
            'road_removed',
            [Math.min(d.ax, d.bx) - 10, Math.min(d.az, d.bz) - 10, Math.max(d.ax, d.bx) + 10, Math.max(d.az, d.bz) + 10],
            { roadId: d.id },
          )
          flashCbNotice('Bulldozed road segment · AI traffic rerouted.')
        } else {
          flashCbNotice('Nothing to bulldoze on this tile.')
        }
      }
    },
    [
      cbMovingTileId,
      cbTool,
      cbState,
      cbTypeIdx,
      commitCb,
      flashCbNotice,
      handleCbBuyTile,
      handleCbDemolish,
    ],
  )

  const handleCbRoadPointerDown = useCallback(
    (rawX: number, rawZ: number) => {
      const snap = snapRoadPoint(rawX, rawZ, cbState.customRoads, !cbState.starterTownMode)
      if (cbRoadKind === 'roundabout') {
        const cost = estimateRoadCost(snap.x, snap.z, snap.x, snap.z, cbRoadLane, 'roundabout')
        if (cbState.fundsLakhs < cost) {
          flashCbNotice(`Need ₹${cost}L for a roundabout.`)
          return
        }
        const seg = createCustomRoad({
          ax: snap.x,
          az: snap.z,
          bx: snap.x,
          bz: snap.z,
          laneType: cbRoadLane,
          kind: 'roundabout',
          direction: 'one-way-ab',
        })
        if (seg) {
          commitCb({
            ...cbState,
            fundsLakhs: cbState.fundsLakhs - cost,
            customRoads: [...cbState.customRoads, seg],
          })
          worldManager.emit('road_added', [seg.ax - 16, seg.az - 16, seg.ax + 16, seg.az + 16], { roadId: seg.id })
          flashCbNotice(`Built ${cbRoadLane} roundabout (-₹${cost}L) · AI graph synced.`)
        }
        return
      }
      setCbRoadDragStart({ x: snap.x, z: snap.z, snapped: snap.snapped })
      setCbRoadDragCurr({ x: snap.x, z: snap.z, snapped: snap.snapped })
    },
    [cbState, cbRoadKind, cbRoadLane, commitCb, flashCbNotice],
  )

  const handleCbRoadPointerMove = useCallback(
    (rawX: number, rawZ: number) => {
      const snap = snapRoadPoint(rawX, rawZ, cbState.customRoads, !cbState.starterTownMode)
      setCbRoadDragCurr({ x: snap.x, z: snap.z, snapped: snap.snapped })
    },
    [cbState.customRoads, cbState.starterTownMode],
  )

  const handleCbRoadPointerUp = useCallback(
    (rawX: number, rawZ: number) => {
      if (!cbRoadDragStart) return
      const snap = snapRoadPoint(rawX, rawZ, cbState.customRoads, !cbState.starterTownMode)
      const dist = Math.hypot(snap.x - cbRoadDragStart.x, snap.z - cbRoadDragStart.z)
      setCbRoadDragStart(null)
      setCbRoadDragCurr(null)
      if (dist < 6) return
      const cost = estimateRoadCost(cbRoadDragStart.x, cbRoadDragStart.z, snap.x, snap.z, cbRoadLane, cbRoadKind)
      if (cbState.fundsLakhs < cost) {
        flashCbNotice(`Need ₹${cost}L for this road (balance ₹${cbState.fundsLakhs}L).`)
        return
      }
      const seg = createCustomRoad({
        ax: cbRoadDragStart.x,
        az: cbRoadDragStart.z,
        bx: snap.x,
        bz: snap.z,
        laneType: cbRoadLane,
        kind: cbRoadKind,
        direction: cbRoadDirection,
      })
      if (seg) {
        commitCb({
          ...cbState,
          fundsLakhs: cbState.fundsLakhs - cost,
          customRoads: [...cbState.customRoads, seg],
        })
        worldManager.emit(
          'road_added',
          [Math.min(seg.ax, seg.bx) - 10, Math.min(seg.az, seg.bz) - 10, Math.max(seg.ax, seg.bx) + 10, Math.max(seg.az, seg.bz) + 10],
          { roadId: seg.id, direction: cbRoadDirection },
        )
        soundEngine.playCashChime()
        flashCbNotice(`Built ${cbRoadKind} ${cbRoadLane} (${cbRoadDirection}) road (-₹${cost}L) · AI & GPS synced.`)
      }
    },
    [cbRoadDragStart, cbState, cbRoadLane, cbRoadKind, cbRoadDirection, commitCb, flashCbNotice],
  )

  const handleFlipNearestRoad = useCallback(() => {
    if (!cbSelectedTile) return
    let bestIdx = -1
    let bestD = 18
    for (let i = 0; i < cbState.customRoads.length; i++) {
      const r = cbState.customRoads[i]
      if (r.kind === 'roundabout') continue
      const d = distanceToCustomRoad(cbSelectedTile.x, cbSelectedTile.z, r)
      if (d < bestD) {
        bestD = d
        bestIdx = i
      }
    }
    if (bestIdx < 0) {
      flashCbNotice('Select a tile near a road to flip its direction.')
      return
    }
    const order: RoadDirection[] = ['two-way', 'one-way-ab', 'one-way-ba']
    const r = cbState.customRoads[bestIdx]
    const nextDir = order[(order.indexOf(r.direction ?? 'two-way') + 1) % order.length]
    const nextRoads = cbState.customRoads.slice()
    nextRoads[bestIdx] = { ...r, direction: nextDir }
    commitCb({ ...cbState, customRoads: nextRoads })
    worldManager.emit('road_updated', undefined, { roadId: r.id, direction: nextDir })
    flashCbNotice(`Road direction set to ${nextDir} · AI traffic updated.`)
  }, [cbSelectedTile, cbState, commitCb, flashCbNotice])

  const handleCycleNearestRoadLanes = useCallback(() => {
    if (!cbSelectedTile) return
    let bestIdx = -1
    let bestD = 18
    for (let i = 0; i < cbState.customRoads.length; i++) {
      const r = cbState.customRoads[i]
      const d = distanceToCustomRoad(cbSelectedTile.x, cbSelectedTile.z, r)
      if (d < bestD) {
        bestD = d
        bestIdx = i
      }
    }
    if (bestIdx < 0) {
      flashCbNotice('Select a tile near a road to change its lane tier.')
      return
    }
    const tiers: RoadLaneType[] = ['single', 'two-way', 'multi']
    const r = cbState.customRoads[bestIdx]
    const nextTier = tiers[(tiers.indexOf(r.laneType) + 1) % tiers.length]
    const nextRoads = cbState.customRoads.slice()
    nextRoads[bestIdx] = {
      ...r,
      laneType: nextTier,
      lanes: nextTier === 'single' ? 1 : 2,
      width: getRoadWidthForTier(nextTier),
      hasDivider: nextTier === 'multi',
      speedLimitKmh: getDefaultSpeedLimitKmh(nextTier),
    }
    commitCb({ ...cbState, customRoads: nextRoads })
    worldManager.emit('road_updated', undefined, { roadId: r.id, laneType: nextTier })
    flashCbNotice(`Updated road to ${nextTier} (${getRoadWidthForTier(nextTier)}m) · AI traffic updated.`)
  }, [cbSelectedTile, cbState, commitCb, flashCbNotice])

  // Keyboard shortcuts for City Builder (avoiding R/F tilt conflict — use T to rotate)
  useEffect(() => {
    if (!cbOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.code === 'KeyT') {
        handleCbRotate()
      } else if (e.code === 'Enter' && cbTool === 'build' && cbPendingTile) {
        e.preventDefault()
        handleCbConfirmPlacement()
      } else if (e.code === 'Escape' && cbTool === 'build') {
        e.preventDefault()
        handleCbCancelPlacement()
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault()
        handleCbUndo()
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) {
        e.preventDefault()
        handleCbRedo()
      } else if (e.code === 'Delete' || e.code === 'Backspace') {
        if (cbSelectedTile && cbState.buildings[cbSelectedTile.id]) {
          handleCbDemolish(cbSelectedTile.id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    cbOpen,
    cbTool,
    cbPendingTile,
    handleCbRotate,
    handleCbConfirmPlacement,
    handleCbCancelPlacement,
    handleCbUndo,
    handleCbRedo,
    cbSelectedTile,
    cbState.buildings,
    handleCbDemolish,
  ])

  // ── V1.0 Building & Vehicle Liveries ──
  const [buildingLiveries, setBuildingLiveries] = useState<Record<string, BuildingLivery>>(() => loadBuildingLiveries())
  const [vehicleLiveries, setVehicleLiveries] = useState<Record<string, VehicleLivery>>(() => loadVehicleLiveries())
  const [liveryTarget, setLiveryTarget] = useState<{ mode: 'vehicle' | 'building'; id: string; label: string } | null>(null)
  const [modelManagerVehicleId, setModelManagerVehicleId] = useState<string | null>(null)

  useEffect(() => {
    saveBuildingLiveries(buildingLiveries)
  }, [buildingLiveries])

  useEffect(() => {
    saveVehicleLiveries(vehicleLiveries)
  }, [vehicleLiveries])

  // ── V1.0 Full City Reset & Empty Land Mode ──
  const [emptyCityMode] = useState<boolean>(() => read(EMPTY_CITY_KEY, false))

  // Active world switches cleanly between Builder DRAFT (cbOpen=true) and Completed LIVE Open World (cbOpen=false)
  const activeWorldCityState = cbOpen ? cbState : liveCityState
  const activeStarterFlag = cbOpen ? cbState.starterTownMode : !publishedWorld.useFullCityGrid
  const activeEmptyCity = cbOpen ? (cbState.starterTownMode ? true : emptyCityMode) : !publishedWorld.useFullCityGrid

  // Roads strictly match whichever world is active (Draft vs Published Live)
  const activeCustomRoads = useMemo(() => {
    if (!cbOpen) return liveCityState.customRoads
    if (cbState.starterTownMode) return cbState.customRoads
    if (customRoads.length === 0) return cbState.customRoads
    const seen = new Set<string>()
    const merged: CustomRoadSegment[] = []
    for (const r of cbState.customRoads) {
      if (!seen.has(r.id)) {
        seen.add(r.id)
        merged.push(r)
      }
    }
    for (const r of customRoads) {
      if (!seen.has(r.id)) {
        seen.add(r.id)
        merged.push(r)
      }
    }
    return merged
  }, [cbOpen, liveCityState.customRoads, cbState.starterTownMode, cbState.customRoads, customRoads])
  const starterLegacyBuilt = useMemo(
    () => tileBuildingsToLegacyBuilt(activeWorldCityState.buildings),
    [activeWorldCityState.buildings],
  )
  const activeWorldBuilt = activeStarterFlag ? starterLegacyBuilt : built
  const activeRoadGraph = useMemo(
    () =>
      worldManager.getOrBuildGraph({
        includeBaseGrid: !activeEmptyCity,
        customRoads: activeCustomRoads,
        closedSegments: cbOpen ? closed : [],
        buildings: activeWorldCityState.buildings,
      }),
    [activeEmptyCity, activeCustomRoads, cbOpen, closed, activeWorldCityState.buildings],
  )
  const cbGraphStats = useMemo(
    () => ({
      customRoads: activeCustomRoads.length,
      traversableEdges: activeRoadGraph.traversableEdgeIndices.length,
      bridgeEdges: activeRoadGraph.bridgeEdgeCount,
      disconnectedBridges: activeRoadGraph.disconnectedBridgeCount,
      intersections: activeRoadGraph.intersectionCount,
      totalLengthM: Math.round(activeRoadGraph.totalLengthM),
    }),
    [activeCustomRoads.length, activeRoadGraph],
  )

  const [resetDistricts, setResetDistricts] = useState<string[]>(() => read(RESET_DISTRICTS_KEY, []))
  const [emsNotice, setEmsNotice] = useState<string>('')
  const towTimerRef = useRef<number | null>(null)
  const towTeleportTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (towCooldownLeft <= 0) return
    const id = window.setTimeout(() => setTowCooldownLeft((n) => Math.max(0, n - 1)), 1000)
    return () => window.clearTimeout(id)
  }, [towCooldownLeft])

  useEffect(() => {
    return () => {
      if (towTimerRef.current) window.clearTimeout(towTimerRef.current)
      if (towTeleportTimerRef.current) window.clearTimeout(towTeleportTimerRef.current)
    }
  }, [])

  // ── V1.0 BGMI Joystick Customization ──
  const [joystickCfg, setJoystickCfg] = useState<JoystickConfig>(() => loadJoystickConfig())
  useEffect(() => {
    saveJoystickConfig(joystickCfg)
  }, [joystickCfg])

  // Synchronously synchronize authoritative building/world collider registry BEFORE paint / next physics tick!
  // Eliminates ALL ghost walls, stale colliders, and invisible underground/above-ground boxes in every mode.
  const [colliderStatsCount, setColliderStatsCount] = useState(0)
  useLayoutEffect(() => {
    world.cleared = new Set(cbOpen ? cleared : [])
    world.closed = new Set(cbOpen ? closed : [])
    world.emptyCityMode = activeEmptyCity
    world.starterTownMode = activeStarterFlag
    world.resetDistricts = cbOpen ? resetDistricts : []
    const stats = colliderRegistry.syncFromWorldState({
      starterTownMode: activeStarterFlag,
      emptyCityMode: activeEmptyCity,
      resetDistricts: cbOpen ? resetDistricts : [],
      cleared: cbOpen ? cleared : [],
      ownedZones: owned,
      cbBuildings: activeWorldCityState.buildings,
      legacyBuilt: cbOpen ? built : publishedWorld.useFullCityGrid ? built : {},
    })
    setColliderStatsCount(stats.total)
  }, [cbOpen, activeStarterFlag, activeWorldCityState.buildings, activeEmptyCity, resetDistricts, cleared, owned, built, closed, publishedWorld.useFullCityGrid])

  useEffect(() => {
    write(EMPTY_CITY_KEY, emptyCityMode)
  }, [emptyCityMode])

  useEffect(() => {
    write(RESET_DISTRICTS_KEY, resetDistricts)
  }, [resetDistricts])


  const handleRoadGroundClick = useCallback(
    (rawX: number, rawZ: number) => {
      if (roadToolMode === 'delete') {
        const res = deleteCustomRoadAt(customRoads, rawX, rawZ, 10)
        if (res.deleted) {
          setCustomRoads(res.roads)
          setRoadNotice('Deleted road segment · GPS updated.')
        } else {
          setRoadNotice('Tap directly on a custom road to delete it.')
        }
        return
      }
      if (roadToolMode === 'repair') {
        const res = repairCustomRoads(customRoads, rawX, rawZ)
        if (res.repairedCount > 0) {
          setCustomRoads(res.roads)
          setRoadNotice('Repaired road segment.')
        } else {
          const all = repairCustomRoads(customRoads)
          if (all.repairedCount > 0) {
            setCustomRoads(all.roads)
            setRoadNotice(`Repaired ${all.repairedCount} road(s).`)
          } else {
            setRoadNotice('No damaged custom roads found.')
          }
        }
        return
      }
      if (roadToolMode !== 'draw') return
      const snap = snapRoadPoint(rawX, rawZ, customRoads, !emptyCityMode)
      if (roadKind === 'roundabout') {
        const seg = createCustomRoad({
          ax: snap.x,
          az: snap.z,
          bx: snap.x,
          bz: snap.z,
          laneType: roadLaneType,
          kind: 'roundabout',
        })
        if (seg) {
          setCustomRoads((prev) => [...prev, seg])
          setRoadNotice(`${roadLaneType === 'multi' ? 'Multi-lane' : 'Single-lane'} roundabout placed · GPS updated.`)
        }
        setRoadDrawStart(null)
        return
      }
      if (!roadDrawStart) {
        setRoadDrawStart({ x: snap.x, z: snap.z, snapped: snap.snapped })
        setRoadNotice(snap.snapped ? 'Start snapped to junction — click end point.' : 'Start set — click end point.')
        return
      }
      const seg = createCustomRoad({
        ax: roadDrawStart.x,
        az: roadDrawStart.z,
        bx: snap.x,
        bz: snap.z,
        laneType: roadLaneType,
        kind: roadKind,
      })
      if (seg) {
        setCustomRoads((prev) => [...prev, seg])
        setRoadNotice(`Built ${roadKind} ${roadLaneType === 'multi' ? 'multi-lane' : 'single-lane'} road · GPS updated.`)
      } else {
        setRoadNotice('Road too short — pick an end point farther away.')
      }
      setRoadDrawStart(null)
    },
    [customRoads, emptyCityMode, roadDrawStart, roadKind, roadLaneType, roadToolMode],
  )

  const handleRoadGroundHover = useCallback(
    (rawX: number, rawZ: number) => {
      if (roadToolMode !== 'draw') return
      const snap = snapRoadPoint(rawX, rawZ, customRoads, !emptyCityMode)
      setRoadHoverPt({ x: snap.x, z: snap.z, snapped: snap.snapped })
    },
    [customRoads, emptyCityMode, roadToolMode],
  )

  const roadPreview: RoadPreviewState | null = useMemo(() => {
    if (roadToolMode !== 'draw' || !roadHoverPt) return null
    if (roadKind === 'roundabout') {
      return {
        ax: roadHoverPt.x,
        az: roadHoverPt.z,
        bx: roadHoverPt.x,
        bz: roadHoverPt.z,
        laneType: roadLaneType,
        kind: 'roundabout',
        snappedStart: roadHoverPt.snapped,
      }
    }
    if (!roadDrawStart) return null
    return {
      ax: roadDrawStart.x,
      az: roadDrawStart.z,
      bx: roadHoverPt.x,
      bz: roadHoverPt.z,
      laneType: roadLaneType,
      kind: roadKind,
      snappedStart: roadDrawStart.snapped,
      snappedEnd: roadHoverPt.snapped,
    }
  }, [roadDrawStart, roadHoverPt, roadKind, roadLaneType, roadToolMode])

  useEffect(() => {
    soundEngine.setMuted(muted)
    write('blr-muted', muted)
  }, [muted])

  useEffect(() => {
    write('blr-garage-v2', garage)
  }, [garage])

  useEffect(() => {
    write('blr-career-v1', career)
  }, [career])

  useEffect(() => {
    write('blr-weather', weather)
  }, [weather])

  useEffect(() => {
    write('blr-company-v1', companySave)
  }, [companySave])

  useEffect(() => {
    if (profile) write('blr-player-profile', profile)
  }, [profile])

  // Local-only mode: all saves live on this device (IndexedDB + localStorage), zero login required.

  // Automated company operations removed (personal career & vehicle loans only)

  // Evaluate storyline chapter & goals automatically whenever progress changes
  useEffect(() => {
    const hasBike = garage.owned.some((id) => getVehicleDef(id).category === 'bike')
    const hasCar = garage.owned.some((id) => getVehicleDef(id).category === 'car')
    const bikeTrips = garage.jobs.BikeTaxi.trips
    setCareer((curr) => evaluateCareerProgress(curr, garage.owned, hasBike, hasCar, bikeTrips))
  }, [
    garage.owned,
    garage.jobs,
    career.totalTrips,
    career.totalEarned,
    career.expensesPaid,
    career.rainTrips,
    career.fastTrips,
    career.discoveredOutskirts,
    career.hiredDrivers,
    career.reputation,
  ])

  // Auto-dismiss story toast after 5 seconds
  useEffect(() => {
    if (!career.storyToast) return
    const id = setTimeout(() => setCareer((c) => (c.storyToast ? { ...c, storyToast: undefined } : c)), 5200)
    return () => clearTimeout(id)
  }, [career.storyToast])

  // Passive fleet income timer (every 15s while app is visible)
  useEffect(() => {
    if (appHidden || career.hiredDrivers.length === 0) return
    const id = setInterval(() => {
      const rate = AVAILABLE_DRIVERS.filter((d) => career.hiredDrivers.includes(d.id)).reduce(
        (sum, d) => sum + d.incomePerTick,
        0,
      )
      if (rate > 0) {
        setCareer((c) => ({ ...c, pendingFleetIncome: c.pendingFleetIncome + rate }))
      }
    }, 15000)
    return () => clearInterval(id)
  }, [appHidden, career.hiredDrivers])

  const money = useCallback((n: number) => {
    // Negative fuel/repair amounts are debited with proper ledger tags in onFuelExpense/onRepairExpense.
    if (n <= 0) return
    setBankWallet((bw) => receiveCashFare(bw, n, 'Trip Cash Payout').next)
  }, [])
  const saveAll = useCallback(() => {
    write('blr-built', built)
    write('blr-funds', funds)
    write('blr-wallet', wallet)
    write('blr-garage-v2', garage)
    write('blr-career-v1', career)
    write('blr-weather', weather)
    write('blr-muted', muted)
    saveGraphics(gfx)
    write('blr-controls', controlConfig)
    setSaved(true)
    setTimeout(() => setSaved(false), 1800)
  }, [built, funds, wallet, garage, career, weather, muted, gfx, controlConfig])

  const handleAutoStepDown = useCallback(() => {
    setGfx((curr) => {
      if (curr.preset === 'Low') return curr
      const basePreset: PresetName =
        curr.preset === 'Custom'
          ? curr.shadowResolution >= 2048
            ? 'Ultra'
            : curr.shadowResolution >= 1024
              ? 'High'
              : curr.shadowResolution >= 512
                ? 'Medium'
                : 'Low'
          : curr.preset
      const idx = PRESET_NAMES.indexOf(basePreset)
      if (idx <= 0) return curr
      return applyPresetKeepPerf(PRESET_NAMES[idx - 1], curr)
    })
  }, [])

  // Capacitor native setup (safe no-op on web/Netlify)
  useEffect(() => {
    const touch =
      Capacitor.isNativePlatform() ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      matchMedia('(pointer: coarse)').matches
    setIsTouchDevice(touch)

    if (Capacitor.isNativePlatform()) {
      ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {})
      StatusBar.hide().catch(() => {})
      SplashScreen.hide({ fadeOutDuration: 300 }).catch(() => {})
    }
  }, [])

  // Save battery & GPU when backgrounded
  useEffect(() => {
    const onVis = () => setAppHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    write('blr-wallet', wallet)
  }, [wallet])
  useEffect(() => {
    write('blr-controls', controlConfig)
  }, [controlConfig])
  useEffect(() => {
    write('blr-built', built)
    write('blr-funds', funds)
  }, [built, funds])

  useEffect(() => {
    saveGraphics(gfx)
    updateTextureAnisotropy(getAnisotropyValue(gfx.textureQuality))
  }, [gfx])

  useEffect(() => {
    if (appHidden) return
    const tick = () => {
      const snap = sampleIstClock(timeSettings)
      setIstClock(snap)
      setTime((prev) => (prev === snap.coarseLabel ? prev : snap.coarseLabel))
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [timeSettings, appHidden])

  const tiles = useMemo<Item[]>(() => all.map((p) => ({ p: [p.x, 0.22, p.z], s: [6, 0.08, 6], c: '#b5835a' })), [all])
  const lodDist = useMemo(() => getLodDistance(gfx), [gfx.viewDistance])
  const shadowsOn = gfx.shadowResolution > 0
  const simPaused = paused || appHidden || !!pauseMenu || (!!menu && menu !== 'main')

  useEffect(() => {
    write('blr-tax', taxRate)
  }, [taxRate])

  useEffect(() => {
    write('blr-challenges-v1', challengeSave)
  }, [challengeSave])

  const econ = useMemo(() => computeCityEconomy(built, owned, cleared, taxRate), [built, owned, cleared, taxRate])
  const pop = econ.population
  const happy = econ.happiness

  const challengeStatuses = useMemo(
    () =>
      CITY_CHALLENGES.map((ch) => {
        const objectives = ch.evaluate(built, econ)
        const allDone = objectives.every((o) => o.done)
        const accepted = challengeSave.accepted.includes(ch.id)
        const completed = challengeSave.completed.includes(ch.id)
        return { ch, objectives, allDone, accepted, completed }
      }),
    [built, econ, challengeSave],
  )
  const readyChallenges = useMemo(
    () => challengeStatuses.filter((s) => s.accepted && s.allDone && !s.completed).length,
    [challengeStatuses],
  )

  const handleAcceptChallenge = useCallback(
    (id: string, grant: number) => {
      setChallengeSave((s) => {
        if (s.accepted.includes(id)) return s
        return { ...s, accepted: [...s.accepted, id] }
      })
      setFunds((f) => f + grant)
      soundEngine.playCashChime()
    },
    [],
  )

  const handleClaimChallenge = useCallback(
    (id: string, rewardFunds: number, rewardWallet: number, rewardRep: number) => {
      setChallengeSave((s) => {
        if (s.completed.includes(id)) return s
        return { ...s, completed: [...s.completed, id] }
      })
      setFunds((f) => f + rewardFunds)
      setWallet((w) => w + rewardWallet)
      setCareer((c) => ({ ...c, reputation: c.reputation + rewardRep, totalEarned: c.totalEarned + rewardWallet }))
      soundEngine.playCashChime()
    },
    [],
  )

  // Live SimCity-style periodic municipal treasury tick (adds tax revenue minus building upkeep)
  useEffect(() => {
    if (simPaused || job || menu) return
    const id = setInterval(() => {
      setFunds((f) => Math.max(0, f + econ.netIncome))
    }, 12000)
    return () => clearInterval(id)
  }, [simPaused, job, menu, econ.netIncome])

  const mine = plot ? built[plot.id] : undefined
  const t = TYPES[mine?.type ?? type]
  const error = plot && !mine ? problem(plot, type, built) ?? (funds < t.cost ? 'Not enough funds.' : null) : null
  const select = useCallback(
    (p: Plot, e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      if (!street && !job && e.delta < 5) {
        setPlot(p)
        setPanel('')
      }
    },
    [street, job],
  )
  const go = (x: number, z: number, d: number) => {
    setStreet(false)
    setJob(null)
    setSpawnAt(null)
    setPauseMenu('')
    setFocus({ x, z, d })
  }
  const raze = panel === 'Bulldoze' && !job && !street ? setTarget : undefined
  const road = target.includes(':')
  const fee = road ? 10 : 20
  const confirm = () => {
    setFunds(funds - fee)
    if (road) setClosed(closed.includes(target) ? closed.filter((i) => i !== target) : [...closed, target])
    else setCleared([...cleared, target])
    setTarget('')
  }
  const activeVehicle = useMemo(
    () => getVehicleDef(job === 'Free' && freeVehicleId ? freeVehicleId : garage.selectedId),
    [job, freeVehicleId, garage.selectedId],
  )
  const activeVehicleState = useMemo(
    () => garage.states[activeVehicle.id] ?? DEFAULT_VEHICLE_STATE,
    [garage.states, activeVehicle.id],
  )

  const handleBuyVehicle = useCallback(
    (def: VehicleDef) => {
      if (bankWallet.cashBalance + bankWallet.bankBalance < def.price || garage.owned.includes(def.id)) return
      setBankWallet((bw) => {
        const res = debitExpense(bw, def.price, 'vehicle_buy', `Purchased ${def.name}`, 'bank')
        return res.ok ? res.next : bw
      })
      setGarage((g) => ({
        ...g,
        owned: [...g.owned, def.id],
        selectedId: def.id,
        states: { ...g.states, [def.id]: g.states[def.id] ?? { ...DEFAULT_VEHICLE_STATE } },
      }))
      soundEngine.playCashChime()
    },
    [bankWallet.cashBalance, bankWallet.bankBalance, garage.owned],
  )

  const handleSelectVehicle = useCallback((id: string) => {
    setGarage((g) => ({ ...g, selectedId: id }))
  }, [])

  const handleUpgradeVehicle = useCallback(
    (id: string, stat: 'engineLv' | 'handlingLv' | 'brakesLv') => {
      const curr = garage.states[id] ?? DEFAULT_VEHICLE_STATE
      const lv = curr[stat]
      const cost = UPGRADE_COST(lv)
      if (lv >= 5 || wallet < cost) return
      setBankWallet((bw) => {
        const res = debitExpense(bw, cost, 'upgrade', `Upgrade ${stat} Lv ${lv + 1}`, 'cash')
        return res.ok ? res.next : bw
      })
      setGarage((g) => {
        const latest = g.states[id] ?? DEFAULT_VEHICLE_STATE
        if (latest[stat] >= 5) return g
        return {
          ...g,
          states: { ...g.states, [id]: { ...latest, [stat]: latest[stat] + 1 } },
        }
      })
      soundEngine.playCashChime()
    },
    [garage.states, wallet],
  )

  const handlePaintVehicle = useCallback((id: string, hex: string) => {
    setGarage((g) => {
      const curr = g.states[id] ?? DEFAULT_VEHICLE_STATE
      return { ...g, states: { ...g.states, [id]: { ...curr, paint: hex } } }
    })
  }, [])

  const handleRepairVehicle = useCallback(
    (id: string) => {
      const curr = garage.states[id] ?? DEFAULT_VEHICLE_STATE
      const cost = Math.ceil(curr.damage * 2)
      if (cost <= 0 || wallet < cost) return
      setBankWallet((bw) => {
        const res = debitExpense(bw, cost, 'repair', 'Garage Repair', 'cash')
        return res.ok ? res.next : bw
      })
      setGarage((g) => ({ ...g, states: { ...g.states, [id]: { ...curr, damage: 0 } } }))
    },
    [garage.states, wallet],
  )

  const handleSetVehicleSpeed = useCallback((id: string, speedKmh: number) => {
    const clamped = clampVehicleSpeedKmh(speedKmh)
    setGarage((g) => {
      const curr = g.states[id] ?? DEFAULT_VEHICLE_STATE
      return { ...g, states: { ...g.states, [id]: { ...curr, maxSpeedKmh: clamped } } }
    })
  }, [])

  const handleResetVehicleSpeed = useCallback((id: string) => {
    setGarage((g) => {
      const curr = g.states[id] ?? DEFAULT_VEHICLE_STATE
      const next = { ...curr }
      delete next.maxSpeedKmh
      return { ...g, states: { ...g.states, [id]: next } }
    })
  }, [])

  const handleDamageChange = useCallback(
    (dmg: number) => {
      setGarage((g) => {
        const id = g.selectedId
        const curr = g.states[id] ?? DEFAULT_VEHICLE_STATE
        if (Math.round(curr.damage) === Math.round(dmg)) return g
        return { ...g, states: { ...g.states, [id]: { ...curr, damage: dmg } } }
      })
    },
    [],
  )

  const handleJobComplete = useCallback(
    (j: Exclude<Job, 'Free'>, payout: number, fastBonus: boolean) => {
      setGarage((g) => ({
        ...g,
        jobs: {
          ...g.jobs,
          [j]: { trips: g.jobs[j].trips + 1, earned: g.jobs[j].earned + payout },
        },
      }))
      const isStormy = weather === 'rain' || weather === 'storm'
      setCareer((c) => ({
        ...c,
        totalTrips: c.totalTrips + 1,
        totalEarned: c.totalEarned + payout,
        rainTrips: c.rainTrips + (isStormy ? 1 : 0),
        fastTrips: c.fastTrips + (fastBonus ? 1 : 0),
        reputation: c.reputation + (fastBonus ? 18 : 12),
      }))
    },
    [weather],
  )

  const handleExpense = useCallback((amount: number) => {
    if (amount <= 0) return
    setCareer((c) => ({ ...c, expensesPaid: c.expensesPaid + amount }))
    setDispatchSave((d) => ({ ...d, todayExpenses: d.todayExpenses + amount }))
  }, [])

  const handleDispatchComplete = useCallback(
    (rec: {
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
    }) => {
      // Open Cash vs Simulated UPI Payment Modal BEFORE resetting for next booking!
      setPendingPayment({
        kind: rec.kind,
        title: rec.title,
        customer: rec.customer,
        from: rec.from,
        to: rec.to,
        distanceM: rec.distanceM,
        fare: rec.fare,
        tip: rec.tip,
        rating: rec.rating,
        fastBonus: rec.fastBonus,
        breakdown: rec.breakdown,
        waitingSec: rec.waitingSec,
      })
    },
    [],
  )

  const handleConfirmTripPayment = useCallback(
    (method: PaymentMethod, trip: PendingTripPayment): BankTransaction => {
      const total = trip.breakdown.finalFare
      const result =
        method === 'upi'
          ? receiveUpiFare(bankWallet, total, trip.title, `${trip.customer} · ${trip.from} → ${trip.to}`)
          : receiveCashFare(bankWallet, total, trip.title, `${trip.customer} · ${trip.from} → ${trip.to}`)
      setBankWallet(result.next)

      setDispatchSave((d) => {
        const nextCount = d.ratingCount + 1
        const nextRating = Math.round(((d.rating * d.ratingCount + trip.rating) / nextCount) * 10) / 10
        return {
          ...d,
          rating: Math.max(1, Math.min(5, nextRating)),
          ratingCount: nextCount,
          totalCompleted: d.totalCompleted + 1,
          todayEarned: d.todayEarned + total,
          todayTrips: d.todayTrips + 1,
          history: [
            {
              id: `trip-${Date.now()}`,
              kind: trip.kind,
              title: `${trip.title} (${method.toUpperCase()})`,
              from: trip.from,
              to: trip.to,
              distanceM: trip.distanceM,
              fare: trip.fare,
              tip: trip.tip,
              rating: trip.rating,
              at: Date.now(),
            },
            ...d.history,
          ].slice(0, 25),
        }
      })
      if (trip.kind !== 'Delivery') {
        const key: Exclude<DispatchKind, 'Delivery'> = trip.kind
        setGarage((g) => ({
          ...g,
          jobs: {
            ...g.jobs,
            [key]: { trips: g.jobs[key].trips + 1, earned: g.jobs[key].earned + total },
          },
        }))
      }
      const isStormy = weather === 'rain' || weather === 'storm'
      setCareer((c) => ({
        ...c,
        totalTrips: c.totalTrips + 1,
        totalEarned: c.totalEarned + total,
        rainTrips: c.rainTrips + (isStormy ? 1 : 0),
        fastTrips: c.fastTrips + (trip.fastBonus ? 1 : 0),
        reputation: c.reputation + Math.round(trip.rating * 4 + (trip.fastBonus ? 8 : 0)),
      }))
      soundEngine.playCashChime()
      return result.tx
    },
    [bankWallet, weather],
  )

  const handleDepositCashToBank = useCallback(
    (amount: number): string | null => {
      const res = depositCashToBank(bankWallet, amount)
      if (!res.ok) return res.error ?? 'Deposit failed.'
      setBankWallet(res.next)
      soundEngine.playCashChime()
      return null
    },
    [bankWallet],
  )

  const handleWithdrawBankToCash = useCallback(
    (amount: number): string | null => {
      const res = withdrawBankToCash(bankWallet, amount)
      if (!res.ok) return res.error ?? 'Withdrawal failed.'
      setBankWallet(res.next)
      soundEngine.playCashChime()
      return null
    },
    [bankWallet],
  )

  const handleOutskirts = useCallback(() => {
    setCareer((c) => (c.discoveredOutskirts ? c : { ...c, discoveredOutskirts: true }))
  }, [])

  // --- Local Save & Backup Handlers (100% Offline, Zero Login Required) ---
  const handleSyncNow = useCallback(async () => {
    write('blr-company-v1', companySave)
    write('blr-player-profile', profile)
    write('blr-wallet', wallet)
    write('blr-garage-v2', garage)
    write('blr-career-v1', career)
    write('blr-controls', controlConfig)
    if (activeOfflineProfile) {
      await saveOfflineProfileSnapshot({
        profileId: activeOfflineProfile.playerId,
        wallet,
        garage,
        career: { ...career, storyToast: undefined },
        company: companySave,
        built,
        funds,
        ownedZones: owned,
        cleared,
        closed,
      })
    }
    setSyncStatus(`Saved locally · ${new Date().toLocaleTimeString()}`)
  }, [profile, activeOfflineProfile, companySave, career, garage, wallet, controlConfig, built, funds, owned, cleared, closed])

  const handleSaveBackupFile = useCallback(async () => {
    await handleSyncNow()
    const env = await exportOfflineBackup()
    const res = await saveBackupToFile(env)
    if (res.cancelled) return
    if (res.ok) {
      setBackupNotice({
        kind: 'ok',
        text: `Backup saved successfully (${res.fileName}).`,
      })
      setSyncStatus(`Backup exported · ${new Date().toLocaleTimeString()}`)
    } else {
      setBackupNotice({
        kind: 'err',
        text: res.error ?? 'Could not save backup file.',
      })
    }
  }, [handleSyncNow])

  const handleSelectRestoreFile = useCallback((jsonText: string) => {
    const check = validateOfflineBackup(jsonText)
    if (!check.ok || !check.summary) {
      setBackupNotice({
        kind: 'err',
        text: check.error ?? 'Invalid backup file. Existing progress was not changed.',
      })
      return
    }
    setBackupNotice(null)
    setPendingRestore({ jsonText, summary: check.summary })
  }, [])

  const handleConfirmRestore = useCallback(async () => {
    if (!pendingRestore) return
    const res = await importOfflineBackup(pendingRestore.jsonText)
    setPendingRestore(null)
    if (!res.ok) {
      setBackupNotice({
        kind: 'err',
        text: res.error ?? 'Restore failed. Existing progress was kept safe.',
      })
      return
    }
    setBackupNotice({
      kind: 'ok',
      text: `Backup restored (${res.restoredProfiles} profile, ${res.restoredLocalKeys} settings/save records). Reloading game…`,
    })
    setTimeout(() => {
      window.location.reload()
    }, 800)
  }, [pendingRestore])

  const handleLogout = useCallback(async () => {
    // Login screen is disabled — simply return to the main menu while keeping local saves intact
    setCompanyOpen(false)
    setCareerOpen(false)
    setShowroomOpen(false)
    setJob(null)
    setMenu('main')
  }, [])

  // --- Transport Company, Fleet, Employees, Contracts & Finance Handlers ---
  const handleCreateCompany = useCallback(
    (
      name: string,
      logoId: string,
      type: CompanyType,
      officeMode: 'rented' | 'owned',
      garageMode: 'rented' | 'owned',
    ): string | null => {
      if (name.trim().length < 3) return 'Company name must be at least 3 characters.'
      const info = COMPANY_TYPES.find((t) => t.id === type) ?? COMPANY_TYPES[0]
      const totalCost = info.setupCost + (officeMode === 'owned' ? 450 : 80) + (garageMode === 'owned' ? 500 : 90)
      if (wallet + companySave.personalBank < totalCost) return `Need ₹${totalCost} combined Cash + Personal Bank.`
      const fromBank = Math.min(companySave.personalBank, totalCost)
      const fromCash = totalCost - fromBank
      if (fromCash > 0) setWallet((w) => Math.max(0, w - fromCash))
      const cmp = createCompanyRecord(name, logoId, type, officeMode, garageMode, 400)
      setCompanySave((s) => ({
        personalBank: Math.max(0, s.personalBank - fromBank),
        company: cmp,
        transactions: appendTx(
          appendTx(s.transactions, fromBank > 0 ? 'personal_bank' : 'personal_cash', 'purchase', totalCost, `Registered ${cmp.name}`),
          'company_bank',
          'income',
          400,
          'Startup working capital grant',
        ),
      }))
      soundEngine.playCashChime()
      return null
    },
    [wallet, companySave.personalBank],
  )

  const handleBuyFleetVehicle = useCallback((item: FleetCatalogItem): string | null => {
    const cmp = companySave.company
    if (!cmp) return 'Register a company first.'
    if (cmp.vehicles.length >= cmp.garageCapacity) return 'Garage full! Upgrade your garage first.'
    if (cmp.bankBalance < item.price) return `Need ₹${item.price} in Company Bank.`
    setCompanySave((s) => {
      if (!s.company) return s
      const veh = {
        id: makeId('veh'),
        catalogId: item.id,
        name: item.name,
        vehicleClass: item.vehicleClass,
        registrationNo: makeRegNo(),
        purchasePrice: item.price,
        condition: 100,
        fuel: 100,
        maintenanceCost: item.maintenanceCost,
        assignedDriverId: null,
        assignedRoute: ROUTES_BY_CLASS[item.vehicleClass][0],
        dailyEarnings: 0,
        totalDistanceKm: 0,
        status: 'idle' as const,
      }
      return {
        ...s,
        transactions: appendTx(s.transactions, 'company_bank', 'purchase', item.price, `Bought ${item.name} (${veh.registrationNo})`),
        company: {
          ...s.company,
          bankBalance: s.company.bankBalance - item.price,
          vehicles: [...s.company.vehicles, veh],
        },
      }
    })
    soundEngine.playCashChime()
    return null
  }, [companySave.company])

  const handleSellFleetVehicle = useCallback((vehicleId: string) => {
    setCompanySave((s) => {
      if (!s.company) return s
      const v = s.company.vehicles.find((x) => x.id === vehicleId)
      if (!v) return s
      const refund = Math.round(v.purchasePrice * 0.65)
      return {
        ...s,
        transactions: appendTx(s.transactions, 'company_bank', 'sale', refund, `Sold ${v.name} (${v.registrationNo})`),
        company: {
          ...s.company,
          bankBalance: s.company.bankBalance + refund,
          vehicles: s.company.vehicles.filter((x) => x.id !== vehicleId),
          employees: s.company.employees.map((e) => (e.assignedVehicleId === vehicleId ? { ...e, assignedVehicleId: null, status: 'idle' } : e)),
        },
      }
    })
  }, [])

  const handleServiceFleetVehicle = useCallback((vehicleId: string, kind: 'fuel' | 'repair'): string | null => {
    const cmp = companySave.company
    const v = cmp?.vehicles.find((x) => x.id === vehicleId)
    if (!cmp || !v) return 'Vehicle not found.'
    const cost = kind === 'fuel' ? Math.max(0, 100 - v.fuel) : Math.max(0, (100 - v.condition) * 2)
    if (cost <= 0) return kind === 'fuel' ? 'Tank already full.' : 'Vehicle already in top condition.'
    if (cmp.bankBalance < cost) return `Need ₹${cost} in Company Bank.`
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        transactions: appendTx(s.transactions, 'company_bank', 'maintenance', cost, `${kind === 'fuel' ? 'Refuelled' : 'Repaired'} ${v.name}`),
        company: {
          ...s.company,
          bankBalance: s.company.bankBalance - cost,
          maintenanceExpenses: s.company.maintenanceExpenses + cost,
          operatingExpenses: s.company.operatingExpenses + cost,
          vehicles: s.company.vehicles.map((x) =>
            x.id === vehicleId ? { ...x, fuel: kind === 'fuel' ? 100 : x.fuel, condition: kind === 'repair' ? 100 : x.condition } : x,
          ),
        },
      }
    })
    return null
  }, [companySave.company])

  const handleAssignRoute = useCallback((vehicleId: string, route: string) => {
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        company: {
          ...s.company,
          vehicles: s.company.vehicles.map((v) => (v.id === vehicleId ? { ...v, assignedRoute: route } : v)),
        },
      }
    })
  }, [])

  const handleHireEmployee = useCallback((cand: EmployeeCandidate): string | null => {
    const cmp = companySave.company
    if (!cmp) return 'Register a company first.'
    if (cmp.bankBalance < cand.hireFee) return `Need ₹${cand.hireFee} in Company Bank.`
    setCompanySave((s) => {
      if (!s.company) return s
      const emp = {
        id: makeId('emp'),
        name: cand.name,
        role: cand.role,
        avatarColor: cand.avatarColor,
        salary: cand.salary,
        skill: cand.skill,
        experience: 0,
        rating: cand.rating,
        assignedVehicleId: null,
        status: (cand.role === 'office_manager' ? 'managing' : 'idle') as 'managing' | 'idle',
      }
      return {
        ...s,
        transactions: appendTx(s.transactions, 'company_bank', 'expense', cand.hireFee, `Hired ${cand.name} (${cand.roleLabel})`),
        company: {
          ...s.company,
          bankBalance: s.company.bankBalance - cand.hireFee,
          employees: [...s.company.employees, emp],
        },
      }
    })
    soundEngine.playCashChime()
    return null
  }, [companySave.company])

  const handleFireEmployee = useCallback((empId: string) => {
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        company: {
          ...s.company,
          employees: s.company.employees.filter((e) => e.id !== empId),
          vehicles: s.company.vehicles.map((v) => (v.assignedDriverId === empId ? { ...v, assignedDriverId: null, status: 'idle' } : v)),
        },
      }
    })
  }, [])

  const handleAssignDriver = useCallback((empId: string, vehicleId: string | null) => {
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        company: {
          ...s.company,
          employees: s.company.employees.map((e) =>
            e.id === empId
              ? { ...e, assignedVehicleId: vehicleId, status: vehicleId ? 'driving' : 'idle' }
              : vehicleId && e.assignedVehicleId === vehicleId
                ? { ...e, assignedVehicleId: null, status: 'idle' }
                : e,
          ),
          vehicles: s.company.vehicles.map((v) =>
            v.id === vehicleId
              ? { ...v, assignedDriverId: empId, status: 'active' }
              : v.assignedDriverId === empId
                ? { ...v, assignedDriverId: null, status: 'idle' }
                : v,
          ),
        },
      }
    })
  }, [])

  const handleAcceptContract = useCallback((contractId: string, vehicleId: string): string | null => {
    const cmp = companySave.company
    if (!cmp) return 'Register a company first.'
    const veh = cmp.vehicles.find((v) => v.id === vehicleId)
    if (!veh) return 'Select a valid vehicle.'
    if (!veh.assignedDriverId) return 'Assign a driver to this vehicle first in the Employees tab.'
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        company: {
          ...s.company,
          contracts: s.company.contracts.map((c) =>
            c.id === contractId ? { ...c, status: 'active', assignedVehicleId: vehicleId, remainingSec: c.durationSec } : c,
          ),
        },
      }
    })
    return null
  }, [companySave.company])

  const handleRefreshContracts = useCallback(() => {
    setCompanySave((s) => (s.company ? { ...s, company: { ...s.company, contracts: generateContracts() } } : s))
  }, [])

  const handleUpgradeGarage = useCallback((): string | null => {
    const cmp = companySave.company
    if (!cmp) return 'Register a company first.'
    if (cmp.bankBalance < 350) return 'Need ₹350 in Company Bank.'
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        transactions: appendTx(s.transactions, 'company_bank', 'purchase', 350, 'Garage expansion (+4 slots)'),
        company: {
          ...s.company,
          bankBalance: s.company.bankBalance - 350,
          garageMode: 'owned',
          garageCapacity: Math.min(60, s.company.garageCapacity + 4),
        },
      }
    })
    return null
  }, [companySave.company])

  const handleExpandOffice = useCallback((): string | null => {
    const cmp = companySave.company
    if (!cmp) return 'Register a company first.'
    if (cmp.officeTier >= 5) return 'Office already at max tier.'
    if (cmp.bankBalance < 500) return 'Need ₹500 in Company Bank.'
    setCompanySave((s) => {
      if (!s.company) return s
      return {
        ...s,
        transactions: appendTx(s.transactions, 'company_bank', 'purchase', 500, `Office upgraded to Tier ${s.company.officeTier + 1}`),
        company: {
          ...s.company,
          bankBalance: s.company.bankBalance - 500,
          officeMode: 'owned',
          officeTier: s.company.officeTier + 1,
          reputation: s.company.reputation + 15,
        },
      }
    })
    return null
  }, [companySave.company])

  const handleTransferFunds = useCallback(
    (from: AccountKind, to: AccountKind, amount: number): string | null => {
      if (from === to) return 'Source and destination accounts must differ.'
      if (!Number.isFinite(amount) || amount <= 0) return 'Enter a positive transfer amount.'
      const amt = Math.round(amount)
      const cmp = companySave.company
      if ((from === 'company_bank' || to === 'company_bank') && !cmp) return 'Establish a company first.'
      if (from === 'personal_cash' && wallet < amt) return 'Insufficient Personal Cash.'
      if (from === 'personal_bank' && companySave.personalBank < amt) return 'Insufficient Personal Bank balance.'
      if (from === 'company_bank' && (!cmp || cmp.bankBalance < amt)) return 'Insufficient Company Bank balance.'

      if (from === 'personal_cash') setWallet((w) => Math.max(0, w - amt))
      if (to === 'personal_cash') setWallet((w) => w + amt)

      setCompanySave((s) => {
        let pBank = s.personalBank
        let cNext = s.company ? { ...s.company } : null
        if (from === 'personal_bank') pBank -= amt
        if (to === 'personal_bank') pBank += amt
        if (cNext) {
          if (from === 'company_bank') cNext.bankBalance -= amt
          if (to === 'company_bank') cNext.bankBalance += amt
        }
        const t1 = appendTx(s.transactions, from, 'transfer_out', amt, `Transfer to ${to.replace('_', ' ')}`)
        const t2 = appendTx(t1, to, 'transfer_in', amt, `Transfer from ${from.replace('_', ' ')}`)
        return { personalBank: Math.max(0, pBank), company: cNext, transactions: t2 }
      })
      soundEngine.playCashChime()
      return null
    },
    [wallet, companySave.personalBank, companySave.company],
  )

  const handleClaimGoal = useCallback(
    (goalId: string, reward: number, repReward: number) => {
      if (career.claimedGoals.includes(goalId) || !career.completedGoals.includes(goalId)) return
      setWallet((w) => w + reward)
      setCareer((c) => ({
        ...c,
        claimedGoals: [...c.claimedGoals, goalId],
        reputation: c.reputation + repReward,
      }))
      soundEngine.playCashChime()
    },
    [career.claimedGoals, career.completedGoals],
  )

  const handleBuyCashVehicle = useCallback(
    (def: VehicleDef): string | null => {
      if (garage.owned.includes(def.id)) return 'You already own this vehicle.'
      if (wallet < def.price) return `Need ₹${def.price - wallet} more (or choose Loan).`
      setBankWallet((bw) => {
        const res = debitExpense(bw, def.price, 'vehicle_buy', `Bought ${def.name}`, 'bank')
        return res.ok ? res.next : bw
      })
      setGarage((g) => ({
        ...g,
        owned: [...g.owned, def.id],
        selectedId: def.id,
        states: { ...g.states, [def.id]: g.states[def.id] ?? { ...DEFAULT_VEHICLE_STATE } },
      }))
      soundEngine.playCashChime()
      return null
    },
    [wallet, garage.owned],
  )

  const handleFinanceVehicle = useCallback(
    (def: VehicleDef, downPaymentPct: number, termMonths: number): string | null => {
      if (garage.owned.includes(def.id)) return 'You already own this vehicle.'
      const quote = calculateVehicleLoanQuote(def.price, downPaymentPct, termMonths)
      if (wallet < quote.downPayment) {
        return `Need ₹${quote.downPayment - wallet} more for the ${quote.downPaymentPct}% down payment.`
      }
      setBankWallet((bw) => {
        const res = debitExpense(bw, quote.downPayment, 'loan_down', `Down Payment · ${def.name}`, 'bank')
        return res.ok ? res.next : bw
      })
      setGarage((g) => ({
        ...g,
        owned: [...g.owned, def.id],
        selectedId: def.id,
        states: { ...g.states, [def.id]: g.states[def.id] ?? { ...DEFAULT_VEHICLE_STATE } },
      }))
      if (quote.principal > 0) {
        const nextLoan = createActiveVehicleLoan(def.id, def.name, quote)
        setVehicleLoans((prev) => [nextLoan, ...prev])
      }
      soundEngine.playCashChime()
      return null
    },
    [wallet, garage.owned],
  )

  const handlePayLoanInstalment = useCallback(
    (loanId: string): string | null => {
      const target = vehicleLoans.find((l) => l.id === loanId)
      if (!target) return 'Loan not found.'
      const res = payLoanInstalment(target, wallet)
      if (!res.ok) return res.error ?? 'Payment failed.'
      setBankWallet((bw) => {
        const d = debitExpense(bw, res.paidAmount, 'loan_emi', `Loan EMI · ${target.vehicleName}`, 'bank')
        return d.ok ? d.next : bw
      })
      setVehicleLoans((prev) => prev.map((l) => (l.id === loanId ? res.nextLoan : l)))
      soundEngine.playCashChime()
      return null
    },
    [vehicleLoans, wallet],
  )

  const handlePayOffLoan = useCallback(
    (loanId: string): string | null => {
      const target = vehicleLoans.find((l) => l.id === loanId)
      if (!target) return 'Loan not found.'
      const res = payOffLoanEarly(target, wallet)
      if (!res.ok) return res.error ?? 'Settlement failed.'
      setBankWallet((bw) => {
        const d = debitExpense(bw, res.paidAmount, 'loan_payoff', `Loan Payoff · ${target.vehicleName}`, 'bank')
        return d.ok ? d.next : bw
      })
      setVehicleLoans((prev) => prev.map((l) => (l.id === loanId ? res.nextLoan : l)))
      soundEngine.playCashChime()
      return null
    },
    [vehicleLoans, wallet],
  )

  const handleHireDriver = useCallback((_driver: HiredDriver) => {}, [])

  const handleCollectFleet = useCallback(() => {}, [])

  const start = useCallback(
    (j: Job, forceVehicleId?: string, customSpawn?: [number, number] | null) => {
      if (j !== 'Free' && !forceVehicleId) {
        const meta = JOB_META.find((m) => m.id === j)!
        const currDef = getVehicleDef(garage.selectedId)
        if (currDef.category !== meta.category) {
          const matchId = garage.owned.find((id) => getVehicleDef(id).category === meta.category)
          if (!matchId) {
            setShowroomOpen(true)
            return
          }
          setGarage((g) => ({ ...g, selectedId: matchId }))
        }
      }
      if (j === 'Free') {
        setFreeVehicleId(forceVehicleId ?? null)
      } else {
        setFreeVehicleId(null)
        if (forceVehicleId) {
          setGarage((g) => ({ ...g, selectedId: forceVehicleId }))
        }
      }
      setStreet(false)
      setPlot(null)
      setHud(null)
      setPanel('')
      setMenu('')
      setPauseMenu('')
      setShowroomOpen(false)
      setPaused(false)
      setSpawnAt(
        customSpawn ?? (osmState ? [osmState.spawn.x, osmState.spawn.z] : null),
      )
      keys.current.clear()
      steerWheel.current = null
      setJob(j)
    },
    [garage.owned, garage.selectedId, osmState],
  )

  const handleAcceptOffer = useCallback(
    (offer: DispatchOffer) => {
      if (pendingPayment) return
      const curDef = getVehicleDef(freeVehicleId ?? garage.selectedId)
      if (job && !isOfferCompatibleWithVehicle(curDef, offer.kind)) {
        // Ignore mismatched stale alert if player switched to an incompatible vehicle
        setJobAlertOffer(null)
        return
      }
      const next: ActiveDispatchJob = {
        ...offer,
        acceptedAt: Date.now(),
        stage: 'to_pickup',
        timeLeftSec: offer.timeLimitSec,
        waitingSec: 0,
      }
      setActiveDispatch(next)
      setJobAlertOffer(null)
      setPhoneOpen(false)
      if (!job) {
        const prefVid =
          garage.owned.find((id) => isOfferCompatibleWithVehicle(getVehicleDef(id), offer.kind)) ??
          VEHICLE_CATALOG.find((v) => isOfferCompatibleWithVehicle(v, offer.kind))?.id ??
          'auto'
        start('Free', prefVid)
      }
      if (offer.triggersPoliceChase) {
        emitPoliceOffence('high_risk_job', offer.pickup[0], offer.pickup[1])
      }
      soundEngine.playCashChime()
    },
    [job, freeVehicleId, garage.selectedId, garage.owned, start, pendingPayment],
  )

  const handleStartBusRoute = useCallback(
    (routeIdx: number) => {
      if (pendingPayment) return
      const next = buildBusDispatchJob(routeIdx)
      setActiveDispatch(next)
      setJobAlertOffer(null)
      setPhoneOpen(false)
      const busId =
        garage.owned.find((id) => isOfferCompatibleWithVehicle(getVehicleDef(id), 'Bus')) ??
        'citybus'
      start('Free', busId, next.pickup)
      soundEngine.playCashChime()
    },
    [garage.owned, start, pendingPayment],
  )

  // KeyM or Tab shortcut toggles the in-game Smartphone while driving
  useEffect(() => {
    if (!job || menu || showroomOpen || careerOpen || companyOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' || e.code === 'Tab') {
        e.preventDefault()
        setPhoneOpen((o) => !o)
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [job, menu, showroomOpen, careerOpen, companyOpen])

  // Periodic incoming Ride / Food Delivery job notification alert while driving idle
  useEffect(() => {
    if (!job || phoneOpen || pauseMenu || activeDispatch || menu || appHidden) return
    const id = setInterval(() => {
      const lvl = getDriverLevel(dispatchSave)
      const seed = Math.floor(Date.now() / 1000)
      const curDef = getVehicleDef(freeVehicleId ?? garage.selectedId)
      const pool = generateCompatibleAlertPoolForVehicle(curDef, lvl, seed)
      if (pool.length > 0) {
        setJobAlertOffer(pool[seed % pool.length])
      } else {
        setJobAlertOffer(null)
      }
    }, 35000)
    return () => clearInterval(id)
  }, [job, phoneOpen, pauseMenu, activeDispatch, menu, appHidden, dispatchSave, freeVehicleId, garage.selectedId])

  // Optional gentle two-tone chime when a new incoming order pops up
  useEffect(() => {
    if (!jobAlertOffer || !playerPrefs.orderSoundEnabled || muted || phoneOpen || pauseMenu || menu) return
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const now = ctx.currentTime
      const vol = Math.max(0.02, Math.min(0.18, playerPrefs.soundVolume * 0.14))
      const tone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now + start)
        gain.gain.setValueAtTime(0.0001, now + start)
        gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + start)
        osc.stop(now + start + dur + 0.02)
      }
      tone(660, 0, 0.14)
      tone(880, 0.12, 0.22)
      window.setTimeout(() => { void ctx.close().catch(() => undefined) }, 480)
    } catch {
      // Ignore audio autoplay / context errors safely
    }
  }, [jobAlertOffer?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleDistrictDrive = useCallback(
    (d: KarnatakaDistrict) => {
      start('Free', undefined, [d.x, d.z + (d.id === 1 ? 10 : 0)])
    },
    [start],
  )

  const view = (v: boolean) => {
    setStreet(v)
    setJob(null)
    setFreeVehicleId(null)
    setSpawnAt(null)
    setPlot(null)
    setPanel('')
    setPauseMenu('')
    keys.current.clear()
    steerWheel.current = null
  }
  const triggerDriveKey = useCallback((code: string) => {
    dispatchEvent(new CustomEvent('drivekey', { detail: code }))
  }, [])

  const dprValue = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, gfx.renderScale)
  const hold = (code: string, label: string) => (
    <button
      aria-label={code}
      className="h-12 w-12 touch-none select-none rounded-xl bg-white/85 text-xl font-bold shadow"
      onPointerDown={(e) => {
        e.preventDefault()
        keys.current.add(code)
      }}
      onPointerUp={() => keys.current.delete(code)}
      onPointerLeave={() => keys.current.delete(code)}
      onPointerCancel={() => keys.current.delete(code)}
    >
      {label}
    </button>
  )
  const pick = (names: string[]) => (
    <div className="flex flex-wrap gap-1">
      {TYPES.map((x, i) => names.includes(x.name) && <Btn key={x.name} on={type === i} onClick={() => setType(i)}>{x.name}</Btn>)}
      <p className="w-full text-xs text-neutral-600">Then click a brown plot.</p>
    </div>
  )

  const unclaimedGoals = career.completedGoals.filter((id) => !career.claimedGoals.includes(id)).length
  const showTouchControls =
    !!profile &&
    !!job &&
    !onFoot &&
    !activeShop &&
    !menu &&
    !pauseMenu &&
    !showroomOpen &&
    !careerOpen &&
    !companyOpen &&
    !phoneOpen &&
    !towModalOpen &&
    !towingActive &&
    (isTouchDevice || controlConfig.showOnDesktop)

  const handleOpenTowModal = useCallback(() => {
    if (towCooldownLeft > 0 || towingActive) return
    keys.current.clear()
    steerWheel.current = null
    setPauseMenu('')
    setTowModalOpen(true)
  }, [towCooldownLeft, towingActive])

  const handleConfirmTow = useCallback(() => {
    setTowModalOpen(false)
    setTowingActive(true)
    keys.current.clear()
    steerWheel.current = null
    if (towTeleportTimerRef.current) window.clearTimeout(towTeleportTimerRef.current)
    if (towTimerRef.current) window.clearTimeout(towTimerRef.current)
    // Teleport safely onto the nearest unobstructed Bengaluru road mid-transition
    towTeleportTimerRef.current = window.setTimeout(() => {
      triggerDriveKey('TOW_RECOVER')
    }, Math.round(TOW_ANIMATION_MS * 0.48))
    towTimerRef.current = window.setTimeout(() => {
      setTowingActive(false)
      setTowCooldownLeft(TOW_COOLDOWN_SEC)
      setEmsNotice('Vehicle recovered safely to the nearest Bengaluru road!')
      window.setTimeout(() => setEmsNotice(''), 3200)
    }, TOW_ANIMATION_MS)
  }, [triggerDriveKey])

  const handleExitVehicle = useCallback(
    (pos: [number, number], meta?: { vehPos: [number, number]; yaw: number }) => {
      const rawVehPos: [number, number] = meta?.vehPos
        ? meta.vehPos
        : hud?.me
          ? hud.me
          : DEFAULT_FREE_ROAM_PARK
      const rawYaw = typeof meta?.yaw === 'number'
        ? meta.yaw
        : typeof hud?.heading === 'number'
          ? hud.heading
          : 0
      const safePlayer = findSafeSpawnPos(pos[0], pos[1], 0.45, activeWorldBuilt, owned)
      const vehDef = hijackedVehDef ?? activeVehicle
      const safeVeh = findSafeParkingPos(
        rawVehPos[0],
        rawVehPos[1],
        rawYaw,
        Math.max(1.0, (vehDef.width || 2.0) * 0.52),
        Math.max(1.8, (vehDef.length || 4.0) * 0.52),
        safePlayer,
      )
      setParkedVehPos(safeVeh)
      setParkedVehYaw(rawYaw)
      setFootSpawn(safePlayer)
      saveLastParkedVehicle({
        vehicleId: vehDef.id,
        x: safeVeh[0],
        z: safeVeh[1],
        yaw: rawYaw,
        label: vehDef.name,
        paintHex: hijackedVehDef ? 'stock' : activeVehicleState.paint,
        updatedAt: Date.now(),
      })
      keys.current.clear()
      steerWheel.current = null
      setOnFoot(true)
    },
    [hud?.me, hud?.heading, activeWorldBuilt, owned, hijackedVehDef, activeVehicle, activeVehicleState.paint],
  )

  const handleEnterVehicle = useCallback(() => {
    const vehDef = hijackedVehDef ?? activeVehicle
    const safeVeh = findSafeParkingPos(
      parkedVehPos[0],
      parkedVehPos[1],
      parkedVehYaw,
      Math.max(1.0, (vehDef.width || 2.0) * 0.52),
      Math.max(1.8, (vehDef.length || 4.0) * 0.52),
    )
    keys.current.clear()
    steerWheel.current = null
    setParkedVehPos(safeVeh)
    setSpawnYaw(parkedVehYaw)
    setOnFoot(false)
    if (!job) start('Free', undefined, safeVeh)
    else setSpawnAt(safeVeh)
  }, [job, parkedVehPos, parkedVehYaw, hijackedVehDef, activeVehicle, start])

  const handleEnterAiVehicle = useCallback(
    (ai: AiInteractableVehicle) => {
      // Prevent duplicate AI vehicle/driver by marking it hijacked immediately
      trafficBus.hijackedAiIds.add(ai.id)
      // Release previous hijacked AI vehicle if player switched to a different one
      if (activeAiVehId && activeAiVehId !== ai.id) {
        trafficBus.hijackedAiIds.delete(activeAiVehId)
      }
      const nextDef = resolveAiVehicleToDef(ai)
      setActiveAiVehId(ai.id)
      setHijackedVehDef(nextDef)
      setParkedVehPos([ai.x, ai.z])
      setParkedVehYaw(ai.heading)
      setSpawnYaw(ai.heading)
      saveLastParkedVehicle({
        vehicleId: nextDef.id,
        x: ai.x,
        z: ai.z,
        yaw: ai.heading,
        label: nextDef.name,
        updatedAt: Date.now(),
      })
      keys.current.clear()
      steerWheel.current = null
      setOnFoot(false)
      if (!job) start('Free', undefined, [ai.x, ai.z])
      else setSpawnAt([ai.x, ai.z])
      emitPoliceOffence(ai.isPolice ? 'hijack_police' : 'hijack_civilian', ai.x, ai.z)
    },
    [activeAiVehId, job, start],
  )

  const handleBusted = useCallback(
    (fine: number) => {
      if (arrestInProgressRef.current) return
      arrestInProgressRef.current = true
      const recovery = findPoliceStationSpawn(
        [footHud?.x ?? hud?.me?.[0] ?? 0, footHud?.z ?? hud?.me?.[1] ?? 0],
        activeWorldBuilt,
        owned,
      )
      setBustedNotice({ fine, stationName: recovery.station.name })
      const stats = loadWantedStats()
      stats.timesBusted += 1
      stats.totalFinesPaid += fine
      stats.highestStars = Math.max(stats.highestStars, wantedLevel)
      saveWantedStats(stats)
      setBankWallet((bw) => {
        const payCash = Math.min(bw.cashBalance, fine)
        const payBank = Math.max(0, fine - payCash)
        return {
          ...bw,
          cashBalance: Math.max(0, bw.cashBalance - payCash),
          bankBalance: Math.max(0, bw.bankBalance - payBank),
        }
      })
      keys.current.clear()
      steerWheel.current = null
      window.setTimeout(() => {
        const safePlayer = recovery.pos
        const safeVeh = findSafeParkingPos(
          safePlayer[0] + 4.8,
          safePlayer[1] - 2.2,
          0,
          Math.max(1.0, (activeVehicle.width || 2.0) * 0.52),
          Math.max(1.8, (activeVehicle.length || 4.0) * 0.52),
          safePlayer,
        )
        setWantedLevel(0)
        setWantedSnap(null)
        setBustedNotice(null)
        setPlayerHp(100)
        setFootSpawn(safePlayer)
        setParkedVehPos(safeVeh)
        setParkedVehYaw(0)
        setSpawnYaw(0)
        saveLastParkedVehicle({
          vehicleId: activeVehicle.id,
          x: safeVeh[0],
          z: safeVeh[1],
          yaw: 0,
          label: activeVehicle.name,
          paintHex: activeVehicleState.paint,
          updatedAt: Date.now(),
        })
        if (activeAiVehId) {
          trafficBus.hijackedAiIds.delete(activeAiVehId)
          setActiveAiVehId(null)
          setHijackedVehDef(null)
        }
        keys.current.clear()
        steerWheel.current = null
        arrestInProgressRef.current = false
      }, 3200)
    },
    [activeAiVehId, wantedLevel, activeWorldBuilt, owned, activeVehicle, activeVehicleState.paint, footHud?.x, footHud?.z, hud?.me],
  )

  const handlePlayerDeath = useCallback(
    (killer: string, weapon: string) => {
      if (deathInProgressRef.current || arrestInProgressRef.current) return
      deathInProgressRef.current = true
      const recovery = findHospitalSpawn(
        [footHud?.x ?? hud?.me?.[0] ?? 0, footHud?.z ?? hud?.me?.[1] ?? 0],
        activeWorldBuilt,
        owned,
      )
      // Reasonable hospital recovery bill (never wipes out player wallet)
      const bill = Math.min(250, Math.max(0, Math.round(bankWallet.cashBalance * 0.08)))
      setDeathNotice({ killer, weapon, hospitalName: recovery.hospital.name, bill })
      if (bill > 0) {
        setBankWallet((bw) => ({
          ...bw,
          cashBalance: Math.max(0, bw.cashBalance - bill),
        }))
      }
      keys.current.clear()
      steerWheel.current = null
      window.setTimeout(() => {
        const safePlayer = recovery.pos
        const safeVeh = findSafeParkingPos(
          safePlayer[0] + 5.2,
          safePlayer[1] - 2.4,
          0,
          Math.max(1.0, (activeVehicle.width || 2.0) * 0.52),
          Math.max(1.8, (activeVehicle.length || 4.0) * 0.52),
          safePlayer,
        )
        setWantedLevel(0)
        setWantedSnap(null)
        setDeathNotice(null)
        setPlayerHp(100)
        setFootSpawn(safePlayer)
        setParkedVehPos(safeVeh)
        setParkedVehYaw(0)
        setSpawnYaw(0)
        setOnFoot(true)
        setRespawnSeq((s) => s + 1)
        saveLastParkedVehicle({
          vehicleId: activeVehicle.id,
          x: safeVeh[0],
          z: safeVeh[1],
          yaw: 0,
          label: activeVehicle.name,
          paintHex: activeVehicleState.paint,
          updatedAt: Date.now(),
        })
        if (activeAiVehId) {
          trafficBus.hijackedAiIds.delete(activeAiVehId)
          setActiveAiVehId(null)
          setHijackedVehDef(null)
        }
        keys.current.clear()
        steerWheel.current = null
        deathInProgressRef.current = false
      }, 3000)
    },
    [activeAiVehId, activeWorldBuilt, owned, activeVehicle, activeVehicleState.paint, bankWallet.cashBalance, footHud?.x, footHud?.z, hud?.me],
  )

  const syncAiCabSnapshot = useCallback((bumpFleet = false) => {
    const cur = aiCabRef.current
    setAiCabSnap({
      ...cur,
      drivers: cur.drivers.map((d) => ({ ...d })),
    })
    if (bumpFleet) {
      saveAiCabState(cur)
      setAiCabRenderVer((v) => v + 1)
    }
  }, [])

  const handleHireAiDriver = useCallback((driverId: string) => {
    const prof = getDriverProfile(driverId)
    if (!prof) return
    const totalAvail = bankWallet.cashBalance + bankWallet.bankBalance
    if (totalAvail < prof.hireFee) {
      setEmsNotice(`Need ₹${prof.hireFee} to hire ${prof.name}.`)
      window.setTimeout(() => setEmsNotice(''), 2600)
      return
    }
    const res = hireAiDriver(aiCabRef.current, driverId)
    if (!res.ok) return
    setBankWallet((bw) => {
      const fromCash = Math.min(bw.cashBalance, prof.hireFee)
      const fromBank = Math.max(0, prof.hireFee - fromCash)
      return {
        ...bw,
        cashBalance: Math.max(0, bw.cashBalance - fromCash),
        bankBalance: Math.max(0, bw.bankBalance - fromBank),
      }
    })
    aiCabRef.current = res.state
    syncAiCabSnapshot(true)
    setEmsNotice(`Hired ${prof.name} for your cab fleet!`)
    window.setTimeout(() => setEmsNotice(''), 2600)
  }, [bankWallet.cashBalance, bankWallet.bankBalance, syncAiCabSnapshot])

  const handleAssignAiVehicle = useCallback((driverId: string, vehicleId: string | null) => {
    const res = assignAiCabVehicle(aiCabRef.current, driverId, vehicleId, owned)
    if (!res.ok) {
      if (res.reason) {
        setEmsNotice(res.reason)
        window.setTimeout(() => setEmsNotice(''), 2600)
      }
      return
    }
    aiCabRef.current = res.state
    syncAiCabSnapshot(true)
  }, [owned, syncAiCabSnapshot])

  const handleToggleAiDriverPause = useCallback((driverId: string, pausedFlag: boolean) => {
    aiCabRef.current = setAiDriverPaused(aiCabRef.current, driverId, pausedFlag)
    syncAiCabSnapshot(true)
  }, [syncAiCabSnapshot])

  const handleRemoveAiDriver = useCallback((driverId: string) => {
    aiCabRef.current = removeAiDriver(aiCabRef.current, driverId)
    syncAiCabSnapshot(true)
  }, [syncAiCabSnapshot])

  const handleReplaceAiDriver = useCallback((oldDriverId: string, newDriverId: string) => {
    const res = replaceAiDriver(aiCabRef.current, oldDriverId, newDriverId)
    if (!res.ok) return
    aiCabRef.current = res.state
    syncAiCabSnapshot(true)
  }, [syncAiCabSnapshot])

  const handleCollectAiEarnings = useCallback(() => {
    const res = collectAllAiCabEarnings(aiCabRef.current)
    aiCabRef.current = res.state
    if (res.amount > 0) {
      setBankWallet((bw) => ({
        ...bw,
        bankBalance: bw.bankBalance + res.amount,
      }))
      setEmsNotice(`Collected ₹${res.amount} from AI Cab Service!`)
      window.setTimeout(() => setEmsNotice(''), 2600)
    }
    syncAiCabSnapshot(true)
  }, [syncAiCabSnapshot])

  const handleSpawnVehicleNearPlayer = useCallback(
    (vehicleId: string) => {
      const def = getVehicleDef(vehicleId)
      handleSelectVehicle(vehicleId)
      setHijackedVehDef(null)
      setActiveAiVehId(null)
      const anchorX = onFoot ? (footHud?.x ?? footSpawn[0]) : (hud?.me?.[0] ?? parkedVehPos[0])
      const anchorZ = onFoot ? (footHud?.z ?? footSpawn[1]) : (hud?.me?.[1] ?? parkedVehPos[1])
      const yaw = onFoot ? (footHud?.yaw ?? 0) : (hud?.heading ?? 0)
      const safeVeh = findSafeParkingPos(
        anchorX + Math.sin(yaw) * 4.5,
        anchorZ + Math.cos(yaw) * 4.5,
        yaw,
        Math.max(1.0, (def.width || 2.0) * 0.52),
        Math.max(1.8, (def.length || 4.0) * 0.52),
        [anchorX, anchorZ],
      )
      setParkedVehPos(safeVeh)
      setParkedVehYaw(yaw)
      setSpawnYaw(yaw)
      saveLastParkedVehicle({
        vehicleId: def.id,
        x: safeVeh[0],
        z: safeVeh[1],
        yaw,
        label: def.name,
        paintHex: activeVehicleState.paint,
        updatedAt: Date.now(),
      })
      if (!onFoot) {
        start('Free', def.id, safeVeh)
      }
    },
    [handleSelectVehicle, onFoot, footHud?.x, footHud?.z, footHud?.yaw, footSpawn, hud?.me, hud?.heading, parkedVehPos, activeVehicleState.paint, start],
  )

  const handleStoreVehicle = useCallback(() => {
    setHijackedVehDef(null)
    setActiveAiVehId(null)
    if (!onFoot) {
      const safeP = findSafeSpawnPos(hud?.me?.[0] ?? 0, hud?.me?.[1] ?? 12, 0.55, activeWorldBuilt, owned)
      setFootSpawn(safeP)
      setOnFoot(true)
    }
    setEmsNotice(`${activeVehicle.name} stored in garage.`)
    window.setTimeout(() => setEmsNotice(''), 2600)
  }, [onFoot, hud?.me, activeWorldBuilt, owned, activeVehicle.name])

  const handleRespawnPoliceStation = useCallback(
    (station: PoliceStationSpawn) => {
      const idx = station.id === 'ps-shivajinagar-traffic' ? 1 : 0
      const rec = findPoliceStationSpawn(idx, activeWorldBuilt, owned)
      const safeVeh = findSafeParkingPos(rec.pos[0] + 4.8, rec.pos[1] - 2.0, 0, 1.15, 2.2, rec.pos)
      setWantedLevel(0)
      setWantedSnap(null)
      setPlayerHp(100)
      setFootSpawn(rec.pos)
      setParkedVehPos(safeVeh)
      setParkedVehYaw(0)
      setOnFoot(true)
      setEmsNotice(`Respawned safely at ${rec.station.name}`)
      window.setTimeout(() => setEmsNotice(''), 3000)
    },
    [activeWorldBuilt, owned],
  )

  const handleEvaded = useCallback(() => {
    setEvadedNotice(true)
    const stats = loadWantedStats()
    stats.timesEscaped += 1
    saveWantedStats(stats)
    window.setTimeout(() => setEvadedNotice(false), 3200)
  }, [])

  const handleNpcReact = useCallback((kind: 'dance' | 'fight' | 'talk', x: number, z: number) => {
    world.disturbance = { kind, x, z, until: clock.t + (kind === 'dance' ? 5.0 : 3.0) }
  }, [])

  const handleBuyShopProduct = useCallback(
    (item: ShopProduct, _shop: ShopOutlet) => {
      setWallet((w) => Math.max(0, w - item.price))
      if (item.isFood) {
        setPlayerHp((h) => Math.min(100, h + item.hpRestore))
      }
      soundEngine.playCashChime()
    },
    [],
  )

  const handleCollectShopDelivery = useCallback(() => {
    setActiveDispatch((curr) => (curr && curr.stage === 'to_pickup' ? { ...curr, stage: 'to_dropoff' } : curr))
    soundEngine.playCashChime()
  }, [])

  const triggerPlayerAction = useCallback((code: string) => {
    dispatchEvent(new CustomEvent('playeraction', { detail: code }))
  }, [])

  return (
    <div className="relative h-full w-full overflow-hidden bg-emerald-950">
      <Canvas
        key={`cv-${gfx.antialias}`}
        shadows={shadowsOn}
        dpr={dprValue}
        gl={{
          antialias: gfx.antialias,
          stencil: false,
          depth: true,
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          powerPreference: gfx.preset === 'Low' ? 'low-power' : 'high-performance',
        }}
        camera={{ fov: 55, far: gfx.viewDistance + 800 }}
        frameloop={appHidden || (simPaused && menu !== 'main') || gfx.fpsTarget !== 120 ? 'demand' : 'always'}
        style={{ touchAction: 'none' }}
      >
        <FrameController
          targetFps={gfx.fpsTarget}
          paused={appHidden || (paused && !!job) || !!pauseMenu}
          autoQuality={gfx.autoQuality}
          quality={gfx.preset}
          onStepDown={handleAutoStepDown}
        />
        {gfx.showPerfOverlay && <PerfSampler onSample={setPerfSample} />}
        {osmState ? (
          <>
            <Atmosphere
              time={time}
              istClock={istClock}
              weather={weather}
              shadows={shadowsOn}
              shadowMapSize={gfx.shadowResolution || 512}
              shadowDistance={gfx.shadowDistance}
              reflectionQuality={gfx.reflectionQuality}
              lightingQuality={gfx.lightingQuality}
              viewDistance={Math.max(gfx.viewDistance, 1650)}
              ambientOcclusion={gfx.ambientOcclusion}
            />
            <BengaluruOsmWorld index={osmState.index} graph={osmState.graph} time={time} />
            <OsmTrafficAndPeds
              graph={osmState.graph}
              enabled={aiTrafficEnabled}
              trafficDensity={gfx.trafficDensity}
              npcDensity={gfx.pedestrianDensity}
              timeOfDay={time}
            />
            <PoliceWantedLayer
              wantedStars={wantedLevel}
              onWantedStarsChange={setWantedLevel}
              onSnapshot={setWantedSnap}
              onBusted={handleBusted}
              onEvaded={handleEvaded}
              playerOnFoot={onFoot}
              paused={simPaused || phoneOpen || controlEditorOpen || !!activeShop || showroomOpen || careerOpen || companyOpen || !!bustedNotice || !!deathNotice}
            />
            <AiCabFleetLayer
              fleetStateRef={aiCabRef}
              renderVersion={aiCabRenderVer}
              paused={simPaused || phoneOpen || controlEditorOpen || !!activeShop || showroomOpen || careerOpen || companyOpen}
              onTripCompleted={(ev) => {
                saveAiCabState(aiCabRef.current)
                setEmsNotice(`${ev.driverName} completed a cab ride (+₹${ev.ownerEarned} ready)`)
                window.setTimeout(() => setEmsNotice(''), 2400)
              }}
              onSnapshotDirty={() => syncAiCabSnapshot(false)}
            />
          </>
        ) : (
          <color attach="background" args={['#09131c']} />
        )}
        {!osmState && (cbOpen || activeStarterFlag || Object.keys(activeWorldCityState.buildings).length > 0) && (
          <CityBuilderGridLayer
            state={activeWorldCityState}
            showGrid={cbOpen && cbShowGrid}
            selectedTileIds={cbOpen ? cbSelectedTiles : []}
            hoverTile={cbOpen ? cbHoverTile : null}
            pendingTile={cbOpen && cbTool === 'build' ? cbPendingTile : null}
            activeTool={cbTool}
            activeTypeIdx={cbTypeIdx}
            placementRotDeg={cbRotDeg}
            placementError={cbPlacementError}
            shadows={shadowsOn}
            onTileClick={handleCbTileClick}
            onTileHover={setCbHoverTile}
            onRoadPointerDown={handleCbRoadPointerDown}
            onRoadPointerMove={handleCbRoadPointerMove}
            onRoadPointerUp={handleCbRoadPointerUp}
          />
        )}
        {weather === 'rain' && <Rain />}
        {weather === 'storm' && <Rain storm />}
        {!osmState && !activeStarterFlag && (
          <>
            <Expansion
              cleared={cleared}
              pick={raze}
              owned={owned}
              preview={panel === 'Expand city'}
              shadows={shadowsOn}
              time={time}
              weather={weather}
              reflectionQuality={gfx.reflectionQuality}
            />
            <Many key={all.length} items={tiles} onClick={(e) => select(all[e.instanceId!], e)}>
              <boxGeometry />
              <meshStandardMaterial roughness={0.95} />
            </Many>
            <BuiltPlots
              built={built}
              allPlots={all}
              activePlot={plot}
              activeType={type}
              hasMine={!!mine}
              error={error}
              shadows={shadowsOn}
              onSelect={select}
              buildingLiveries={buildingLiveries}
            />
            {plot && (
              <mesh position={[plot.x, 0.35, plot.z]} raycast={() => null}>
                <boxGeometry args={[6.6, 0.1, 6.6]} />
                <meshBasicMaterial color="#ffd60a" wireframe />
              </mesh>
            )}
          </>
        )}
        {onFoot ? (
          <>
            <OpenWorldPlayer
              spawnPos={footSpawn}
              parkedVehiclePos={parkedVehPos}
              parkedVehicleLabel={(hijackedVehDef ?? activeVehicle).name}
              built={activeWorldBuilt}
              owned={owned}
              keys={keys}
              paused={simPaused || phoneOpen || controlEditorOpen || !!activeShop || showroomOpen || careerOpen || companyOpen || combatSettingsOpen}
              arrested={!!bustedNotice}
              combatSettings={combatSettings}
              hp={playerHp}
              onHpChange={setPlayerHp}
              wanted={wantedLevel}
              onWantedChange={setWantedLevel}
              onHud={setFootHud}
              onEnterVehicle={handleEnterVehicle}
              onEnterAiVehicle={handleEnterAiVehicle}
              onOpenShop={(shop) => setActiveShop(shop)}
              onDrownRespawn={() => handlePlayerDeath('Deep Water', 'Drowning')}
              onPlayerDeath={handlePlayerDeath}
              respawnSeq={respawnSeq}
              onNpcReact={handleNpcReact}
              moveVecRef={moveVecRef}
              onWalkDelta={(m) =>
                updateOfflineStats((s) => ({ ...s, world: { ...s.world, walkingDistanceM: s.world.walkingDistanceM + m } }))
              }
              onInteraction={() =>
                updateOfflineStats((s) => ({ ...s, world: { ...s.world, characterInteractions: s.world.characterInteractions + 1 } }), true)
              }
            />
            {/* Exact Real GLB Parked Vehicle (never swaps to a box placeholder!) */}
            <ParkedVehicleMesh
              vehicleDef={hijackedVehDef ?? activeVehicle}
              paint={hijackedVehDef ? 'stock' : activeVehicleState.paint}
              position={parkedVehPos}
              yaw={parkedVehYaw}
              showMarker={true}
            />
          </>
        ) : job ? (
          <Drive
            key={`${job}-${(hijackedVehDef ?? activeVehicle).id}-${spawnAt ? `${spawnAt[0]}_${spawnAt[1]}` : 'home'}`}
            job={job}
            spawnAt={spawnAt}
            spawnYaw={spawnYaw}
            weather={weather}
            reflectionQuality={gfx.reflectionQuality}
            ambientOcclusion={gfx.ambientOcclusion}
            physicsQuality={gfx.physicsQuality}
            cameraSensitivity={gfx.cameraSensitivity}
            cameraShake={gfx.cameraShake}
            vehicleDef={hijackedVehDef ?? activeVehicle}
            vehicleState={hijackedVehDef ? { ...DEFAULT_VEHICLE_STATE } : activeVehicleState}
            preferredCam={playerPrefs.preferredCam}
            manualDest={manualDest}
            onClearManualDest={() => setManualDest(null)}
            onNavState={setNavSnapshot}
            navVoiceEnabled={playerPrefs.navVoiceEnabled}
            navVoiceVolume={playerPrefs.navVoiceVolume}
            paused={simPaused || showroomOpen || careerOpen || companyOpen || phoneOpen || controlEditorOpen || !!activeShop || !!pendingPayment || towModalOpen || towingActive || !!bustedNotice}
            keys={keys}
            steerWheel={steerWheel}
            built={activeWorldBuilt}
            owned={owned}
            externalJob={activeDispatch}
            onDispatchProgress={setActiveDispatch}
            onDispatchComplete={handleDispatchComplete}
            onHud={setHud}
            onMoney={money}
            onExpense={handleExpense}
            onOutskirts={handleOutskirts}
            onDamageChange={handleDamageChange}
            onJobComplete={handleJobComplete}
            onExitVehicle={handleExitVehicle}
            collisionRealism={gfx.collisionRealism}
            accidentDamage={gfx.accidentDamage}
            vehicleLivery={hijackedVehDef ? undefined : vehicleLiveries[activeVehicle.id]}
            onCollisionEvent={(ev) => {
              updateOfflineStats(
                (s) => ({
                  ...s,
                  driving: {
                    ...s.driving,
                    accidentsCount: s.driving.accidentsCount + (ev.severity > 0.25 ? 1 : 0),
                    collisionsCount: s.driving.collisionsCount + 1,
                    damageCaused: Math.round(s.driving.damageCaused + ev.damageCaused),
                    damageReceived: Math.round(s.driving.damageReceived + ev.damageReceived),
                  },
                }),
                ev.isSerious,
              )
            }}
            onDriveTick={(distM, dtSec, speedKmh) => {
              updateOfflineStats((s) => ({
                ...s,
                driving: {
                  ...s.driving,
                  totalDistanceM: s.driving.totalDistanceM + distM,
                  totalDrivingSec: s.driving.totalDrivingSec + dtSec,
                  maxSpeedKmh: Math.max(s.driving.maxSpeedKmh, Math.round(speedKmh)),
                },
              }))
            }}
            onFuelExpense={(cost) => {
              setBankWallet((bw) => {
                const res = debitExpense(bw, cost, 'fuel', 'Fuel Refill', 'cash')
                return res.ok ? res.next : bw
              })
              updateOfflineStats(
                (s) => recordStatsTransaction(s, 'fuel', -Math.abs(cost), 'Fuel Refill', wallet),
                true,
              )
            }}
            onRepairExpense={(cost) => {
              setBankWallet((bw) => {
                const res = debitExpense(bw, cost, 'repair', 'Vehicle Repair', 'cash')
                return res.ok ? res.next : bw
              })
              updateOfflineStats(
                (s) => recordStatsTransaction(s, 'repair', -Math.abs(cost), 'Vehicle Repair', wallet),
                true,
              )
            }}
          />
        ) : menu === 'main' ? (
          <CinematicCamera />
        ) : cbOpen ? (
          <CityBuilderCamera
            drawingLocked={cbTool === 'road' || cbTool === 'build' || cbTool === 'bulldoze'}
            focus={cbCamFocus}
            resetTick={cbCamResetTick}
          />
        ) : street ? (
          <Walker built={activeWorldBuilt} keys={keys} owned={owned} />
        ) : (
          <Aerial focus={focus} />
        )}
      </Canvas>
      {gfx.showPerfOverlay && <PerfOverlay sample={perfSample} preset={gfx.preset} />}
      {osmState && !menu && playerPrefs.showGpsStats && (
        <TrafficDebugHud
          aiTrafficEnabled={aiTrafficEnabled}
          onEnableTraffic={() => {
            setAiTrafficEnabled(true)
            worldManager.setAiTrafficEnabled(true)
          }}
        />
      )}

      {/* Screen 1 — Real-Scale Bengaluru Loading & Error Overlay */}
      {!osmState && (
        <LoadingScreen
          progress={osmProgress}
          stage={osmStage}
          error={osmError}
          onRetry={() => void loadOsmWorld(true)}
        />
      )}

      {/* Subtle Real-Scale OpenStreetMap Attribution */}
      {osmState && !menu && (
        <div className="pointer-events-none fixed bottom-0.5 left-1/2 -translate-x-1/2 whitespace-nowrap sm:left-auto sm:translate-x-0 sm:bottom-2 sm:right-2 z-20 rounded bg-slate-950/65 px-1.5 sm:px-2 py-0 sm:py-0.5 text-[8px] sm:text-[10px] text-slate-300/85 sm:text-slate-300">
          © OpenStreetMap · OpenFreeMap · {osmState.data.stats.roads.toLocaleString()} roads · {osmState.data.stats.buildings.toLocaleString()} buildings
        </div>
      )}



      {/* Bulldoze confirmation */}
      {target && !job && (
        <div className="fixed inset-x-0 top-20 z-30 mx-auto flex w-72 flex-col gap-2 rounded-xl bg-white p-3 text-center text-sm shadow-xl">
          <p className="font-bold">{road ? (closed.includes(target) ? 'Reopen road?' : 'Close road?') : 'Bulldoze this structure?'}</p>
          <p className="text-xs text-neutral-600">Fee: ₹{fee} lakh</p>
          <div className="flex justify-center gap-2">
            <Btn off={funds < fee} onClick={confirm}>Confirm</Btn>
            <Btn onClick={() => setTarget('')}>Cancel</Btn>
          </div>
        </div>
      )}

      {/* Mobile & Touch / Gyro Driving Controls Overlay */}
      {showTouchControls && (
        <MobileDrivingControls
          keys={keys}
          steerWheel={steerWheel}
          hud={hud}
          config={controlConfig}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onConfigChange={setControlConfig}
          onPause={() => {
            keys.current.clear()
            steerWheel.current = null
            setPauseMenu('pause')
          }}
          onTrigger={triggerDriveKey}
          onOpenPhone={() => {
            keys.current.clear()
            steerWheel.current = null
            setPhoneOpen(true)
          }}
          onOpenMap={() => {
            keys.current.clear()
            steerWheel.current = null
            setFullMapOpen(true)
          }}
          onOpenJobs={() => {
            keys.current.clear()
            steerWheel.current = null
            setPhoneInitialTab('jobs')
            setPhoneOpen(true)
          }}
          onOpenSettings={() => {
            keys.current.clear()
            steerWheel.current = null
            setCombatSettingsOpen(true)
          }}
          phoneAlert={!!jobAlertOffer}
          vehicleLayout={customLayout.vehicle}
          hudLayout={customLayout.hud}
          vpSize={vpSize}
        />
      )}

      {/* Live collapsible FPP Camera Adjustment Drawer (mobile, tablet & desktop) */}
      <FppCameraLiveDrawer
        vehicleId={activeVehicle.id}
        viewMode={hud?.pax ? 'passenger' : 'driver'}
        visible={!menu && !pauseMenu && !onFoot && !showroomOpen && !phoneOpen && !careerOpen && !companyOpen && (!!hud?.fpp || !!hud?.pax)}
      />

      {/* On-Foot GTA-style Character HUD, Swimming Oxygen, Wanted Stars & Synced Action Buttons */}
      {onFoot && !menu && !pauseMenu && !phoneOpen && !activeShop && !controlEditorOpen && (() => {
        const isArmed = Boolean(footHud && footHud.weaponId !== 'unarmed')
        const activeJoystick = isArmed ? customLayout.combat.joystick : customLayout.onFoot.joystick
        const activeSprint = customLayout.onFoot.sprint
        const activeCrouch = isArmed ? customLayout.combat.crouch : customLayout.onFoot.crouch
        const activeJump = isArmed ? customLayout.combat.jump : customLayout.onFoot.jump
        const activeFight = isArmed ? customLayout.combat.fight : customLayout.onFoot.fight
        const activeInteract = customLayout.onFoot.interact
        const activeWeaponSwitch = isArmed ? customLayout.combat.weaponSwitch : customLayout.onFoot.weaponSwitch
        const activeAim = customLayout.combat.aim
        const activeFire = customLayout.combat.fire
        const activeReload = customLayout.combat.reload
        const activeJobs = customLayout.onFoot.jobs
        const activeMap = isArmed ? customLayout.combat.map : customLayout.onFoot.map
        const activeSettings = customLayout.onFoot.settings
        const activePhone = isArmed ? customLayout.combat.phone : customLayout.onFoot.phone
        const activePause = customLayout.onFoot.pause

        const jobsRes = resolveControlPlacement(activeJobs, vpSize.w, vpSize.h)
        const mapRes = resolveControlPlacement(activeMap, vpSize.w, vpSize.h)
        const settingsRes = resolveControlPlacement(activeSettings, vpSize.w, vpSize.h)
        const phoneRes = resolveControlPlacement(activePhone, vpSize.w, vpSize.h)
        const pauseRes = resolveControlPlacement(activePause, vpSize.w, vpSize.h)
        const weaponRes = resolveControlPlacement(activeWeaponSwitch, vpSize.w, vpSize.h)
        const reloadRes = resolveControlPlacement(activeReload, vpSize.w, vpSize.h)
        const aimRes = resolveControlPlacement(activeAim, vpSize.w, vpSize.h)
        const fireRes = resolveControlPlacement(activeFire, vpSize.w, vpSize.h)
        const crouchRes = resolveControlPlacement(activeCrouch, vpSize.w, vpSize.h)
        const interactRes = resolveControlPlacement(activeInteract, vpSize.w, vpSize.h)
        const jumpRes = resolveControlPlacement(activeJump, vpSize.w, vpSize.h)
        const fightRes = resolveControlPlacement(activeFight, vpSize.w, vpSize.h)

        return (
        <div className="pointer-events-none fixed inset-0 z-20 select-none">
          {/* Compact Top-Left Action / Oxygen / Water Status Badge */}
          <div className="pointer-events-none fixed left-2 top-2 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-black/55 px-2.5 py-1 text-[11px] text-white shadow">
              {footHud && footHud.oxygen < 98 && (
                <span className="font-black text-cyan-300">O₂ {footHud.oxygen}%</span>
              )}
              {footHud?.inWater && (
                <span className="rounded bg-cyan-500 px-1.5 py-0.5 text-[10px] font-black text-black">
                  🏊 {footHud.waterBody} ({footHud.waterDepth}m)
                </span>
              )}
              <span className="text-[10px] font-bold uppercase text-amber-300">{footHud?.action ?? 'idle'}</span>
            </div>
            {wantedLevel > 0 && (
              <div
                className={`rounded-xl border px-2.5 py-1 text-xs font-black shadow-lg ${
                  wantedSnap?.phase === 'escaping'
                    ? 'border-amber-300/70 bg-amber-950/90 text-amber-200 animate-pulse'
                    : 'border-rose-400/80 bg-gradient-to-r from-rose-950/95 via-black/85 to-blue-950/95 text-amber-300'
                }`}
              >
                <span className="tracking-wider">
                  {'★'.repeat(wantedLevel)}{'☆'.repeat(Math.max(0, 5 - wantedLevel))}
                </span>
                {wantedSnap?.phase === 'escaping' && (
                  <span className="ml-1.5 text-[10px] font-bold text-cyan-200">
                    ESC {Math.round(wantedSnap.escapeProgress * 100)}%
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Independently Positioned Top HUD Buttons (1:1 synced with editor) */}
          {isControlVisible(activeJobs) && (
            <button
              type="button"
              data-hud-control="jobs"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setPhoneInitialTab('jobs')
                setPhoneOpen(true)
              }}
              style={{ ...jobsRes.style, width: jobsRes.width, height: jobsRes.height }}
              className="pointer-events-auto z-30 flex items-center justify-center rounded-xl border border-amber-300/60 bg-amber-950/85 text-[10px] font-black text-amber-200 shadow-lg active:scale-95"
              title="Open Jobs"
            >
              Jobs
            </button>
          )}
          {isControlVisible(activeMap) && (
            <button
              type="button"
              data-hud-control="map"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setFullMapOpen(true)}
              style={{ ...mapRes.style, width: mapRes.width, height: mapRes.height }}
              className="pointer-events-auto z-30 flex items-center justify-center rounded-xl border border-sky-300/60 bg-sky-950/85 text-[10px] font-black text-sky-100 shadow-lg active:scale-95"
              title="Open Map"
            >
              Map
            </button>
          )}
          {isControlVisible(activeSettings) && (
            <button
              type="button"
              data-hud-control="settings"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setCombatSettingsOpen(true)}
              style={{ ...settingsRes.style, width: settingsRes.width, height: settingsRes.height }}
              className="pointer-events-auto z-30 flex items-center justify-center rounded-xl border border-white/30 bg-black/65 text-xs font-bold text-white shadow-lg active:scale-95"
              title="Combat & Camera Settings"
            >
              ⚙
            </button>
          )}
          {isControlVisible(activePhone) && (
            <button
              type="button"
              data-hud-control="phone"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPhoneOpen(true)}
              style={{ ...phoneRes.style, width: phoneRes.width, height: phoneRes.height }}
              className="pointer-events-auto z-30 flex items-center justify-center rounded-xl border border-emerald-300/60 bg-emerald-950/85 text-xs font-bold text-white shadow-lg active:scale-95"
              title="Open Phone"
            >
              📱
            </button>
          )}
          {isControlVisible(activePause) && (
            <button
              type="button"
              data-hud-control="pause"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPauseMenu('pause')}
              style={{ ...pauseRes.style, width: pauseRes.width, height: pauseRes.height }}
              className="pointer-events-auto z-30 flex items-center justify-center rounded-xl border border-white/35 bg-black/65 text-xs font-black text-white shadow-lg active:scale-95"
              title="Pause"
            >
              ❚❚
            </button>
          )}

          {footHud?.statusText && (
            <div className="pointer-events-none fixed left-1/2 top-14 -translate-x-1/2 rounded-xl bg-black/75 px-3.5 py-1.5 text-xs font-bold text-amber-300 shadow-lg">
              {footHud.statusText}
            </div>
          )}

          {/* Weapon-Specific Optics & Dynamic Crosshair (only shows optic configured for active weapon) */}
          {footHud && footHud.weaponId !== 'unarmed' && (() => {
            const optic = footHud.opticType
            const adsActive = footHud.aiming && footHud.aimBlend > 0.35
            if (adsActive && optic === 'scope_4x') {
              // Full 4× Sniper Scope Vignette (AWM)
              return (
                <div className="pointer-events-none fixed inset-0 z-[19] flex items-center justify-center">
                  <div
                    className="h-full w-full"
                    style={{
                      background:
                        'radial-gradient(circle at center, transparent 0%, transparent 25%, rgba(0,0,0,0.95) 26.5%, rgba(0,0,0,0.99) 100%)',
                    }}
                  />
                  <div className="absolute h-[52vmin] w-[52vmin] rounded-full border-2 border-white/60 shadow-[inset_0_0_24px_rgba(0,0,0,0.8)]">
                    <div className="absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-white/80" />
                    <div className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-white/80" />
                    <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
                    <div className="absolute left-1/2 top-[60%] h-[1px] w-4 -translate-x-1/2 bg-white/80" />
                    <div className="absolute left-1/2 top-[68%] h-[1px] w-6 -translate-x-1/2 bg-white/75" />
                    <div className="absolute left-1/2 top-[76%] h-[1px] w-4 -translate-x-1/2 bg-white/65" />
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                      4× SCOPE
                    </div>
                  </div>
                  {footHud.hitMarker && (
                    <div
                      className={`absolute font-black ${
                        footHud.headshotMarker
                          ? 'text-3xl text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.98)]'
                          : 'text-2xl text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.95)]'
                      }`}
                    >
                      {footHud.headshotMarker ? '✦' : '✕'}
                    </div>
                  )}
                </div>
              )
            }
            if (adsActive && optic === 'red_dot') {
              // Holographic Red-Dot Sight (M416)
              return (
                <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                  <div className="relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-emerald-200/45 bg-emerald-500/5">
                    <div className="absolute left-1/2 top-1 h-2.5 w-[1px] -translate-x-1/2 bg-rose-400/75" />
                    <div className="absolute bottom-1 left-1/2 h-2.5 w-[1px] -translate-x-1/2 bg-rose-400/75" />
                    <div className="absolute left-1 top-1/2 h-[1px] w-2.5 -translate-y-1/2 bg-rose-400/75" />
                    <div className="absolute right-1 top-1/2 h-[1px] w-2.5 -translate-y-1/2 bg-rose-400/75" />
                    <div className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.95)]" />
                    {footHud.hitMarker && (
                      <div
                        className={`absolute font-black ${
                          footHud.headshotMarker
                            ? 'text-2xl text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.95)]'
                            : 'text-xl text-rose-400'
                        }`}
                      >
                        {footHud.headshotMarker ? '✦' : '✕'}
                      </div>
                    )}
                  </div>
                </div>
              )
            }
            if (adsActive && optic === 'iron_sight') {
              // Crisp Iron-Sight Front/Rear Post Reticle (AKM)
              return (
                <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                  <div className="relative flex h-20 w-24 items-center justify-center">
                    <div className="absolute bottom-7 left-6 h-5 w-1.5 rounded-t bg-slate-900/90 border border-white/50" />
                    <div className="absolute bottom-7 right-6 h-5 w-1.5 rounded-t bg-slate-900/90 border border-white/50" />
                    <div className="absolute bottom-7 left-1/2 h-4 w-1 -translate-x-1/2 rounded-t bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.85)]" />
                    <div className="h-1 w-1 rounded-full bg-white" />
                    {footHud.hitMarker && (
                      <div
                        className={`absolute font-black ${
                          footHud.headshotMarker
                            ? 'text-2xl text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.95)]'
                            : 'text-xl text-rose-400'
                        }`}
                      >
                        {footHud.headshotMarker ? '✦' : '✕'}
                      </div>
                    )}
                  </div>
                </div>
              )
            }
            const gap = footHud.spreadPx ?? 10
            const lineCol = footHud.hitMarker
              ? footHud.headshotMarker
                ? 'bg-amber-300'
                : 'bg-rose-400'
              : footHud.aiming
                ? 'bg-emerald-300'
                : 'bg-white/95'
            return (
              <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                <div className="relative h-20 w-20 flex items-center justify-center">
                  <div className={`absolute h-2.5 w-0.5 transition-all duration-75 ${lineCol}`} style={{ transform: `translateY(${-gap}px)` }} />
                  <div className={`absolute h-2.5 w-0.5 transition-all duration-75 ${lineCol}`} style={{ transform: `translateY(${gap}px)` }} />
                  <div className={`absolute h-0.5 w-2.5 transition-all duration-75 ${lineCol}`} style={{ transform: `translateX(${-gap}px)` }} />
                  <div className={`absolute h-0.5 w-2.5 transition-all duration-75 ${lineCol}`} style={{ transform: `translateX(${gap}px)` }} />
                  <div className={`h-1.5 w-1.5 rounded-full ${footHud.aiming ? 'bg-emerald-300' : 'bg-rose-400'}`} />
                  {footHud.hitMarker && (
                    <div
                      className={`absolute inset-0 flex items-center justify-center font-black ${
                        footHud.headshotMarker
                          ? 'text-2xl text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.98)]'
                          : 'text-xl text-rose-400 drop-shadow-[0_0_6px_rgba(244,63,94,0.9)]'
                      }`}
                    >
                      {footHud.headshotMarker ? '✦' : '✕'}
                    </div>
                  )}
                  {footHud.reloading && (
                    <div className="absolute -bottom-3 w-14 overflow-hidden rounded-full bg-black/70 p-[1px]">
                      <div
                        className="h-1 rounded-full bg-amber-400 transition-all duration-75"
                        style={{ width: `${Math.round(footHud.reloadProgress * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )
          })()}

          {/* Weapon Selector Pills + Ammo Counter (1:1 synced with weaponSwitch node) */}
          {isControlVisible(activeWeaponSwitch) && (
            <div
              data-hud-control="weaponSwitch"
              className="pointer-events-auto z-30 flex flex-col gap-1"
              style={{ ...weaponRes.style, width: weaponRes.width }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-center justify-center gap-1">
                {WEAPON_LIST.map((w, idx) => {
                  const active = (footHud?.weaponId ?? 'unarmed') === w.id
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => triggerPlayerAction(`ACT_WEAPON:${w.id}`)}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-black transition ${
                        active
                          ? 'border-amber-300 bg-amber-400 text-black shadow'
                          : 'border-white/20 bg-black/65 text-white/90'
                      }`}
                    >
                      <span className="mr-0.5 opacity-60">{idx}</span>
                      {w.id === 'unarmed' ? 'FIST' : w.label}
                    </button>
                  )
                })}
              </div>
              {footHud && footHud.weaponId !== 'unarmed' && (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-black text-white">
                  <span className="text-amber-300">{footHud.weaponLabel}</span>
                  <span>
                    {footHud.reloading
                      ? `RELOAD ${Math.round(footHud.reloadProgress * 100)}%`
                      : `${footHud.mag} / ${footHud.reserve}`}
                  </span>
                  <span className="rounded bg-white/10 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-200">
                    {footHud.opticType.replace('_', ' ')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Contextual Shop / Vehicle Entry Pill (above bottom-center so it never collides with moved controls) */}
          {(footHud?.nearShop || footHud?.nearVehicle) && (
            <div
              className="pointer-events-auto fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {footHud?.nearShop && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    setActiveShop(footHud.nearShop)
                  }}
                  className="rounded-full border border-amber-200 bg-amber-400 px-3.5 py-2 text-xs font-black text-black shadow-lg active:scale-95"
                >
                  🏪 {footHud.nearShop.name.split(' ')[0]}
                </button>
              )}
              {footHud?.nearVehicle && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    triggerPlayerAction('ACT_ENTER_VEH')
                  }}
                  className={`rounded-full border px-3.5 py-2 text-xs font-black shadow-lg active:scale-95 ${
                    footHud.nearVehicle.locked
                      ? 'border-rose-300 bg-rose-950/90 text-rose-200'
                      : 'border-emerald-200 bg-emerald-400 text-black'
                  }`}
                >
                  {footHud.nearVehicle.locked
                    ? `🔒 ${footHud.nearVehicle.label}`
                    : `🚗 DRIVE`}
                </button>
              )}
            </div>
          )}

          {/* Single authoritative Fire button below is freely repositionable anywhere (left or right) via HUD Editor */}

          {/* === INDEPENDENTLY POSITIONED COMBAT & STANCE BUTTONS (1:1 synced with HUD Editor) === */}
          {isArmed && isControlVisible(activeReload) && (
            <button
              type="button"
              data-hud-control="reload"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_RELOAD')
              }}
              style={{ ...reloadRes.style, width: reloadRes.width, height: reloadRes.height }}
              className="pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 border-amber-300/80 bg-amber-950/85 text-xs font-black text-amber-200 shadow-lg active:scale-95"
              aria-label="Reload"
            >
              ↻
            </button>
          )}

          {isArmed && isControlVisible(activeAim) && (
            <button
              type="button"
              data-hud-control="aim"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_AIM_TOGGLE')
              }}
              style={{ ...aimRes.style, width: aimRes.width, height: aimRes.height }}
              className={`pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 text-[11px] font-black shadow-lg active:scale-95 ${
                footHud?.aiming
                  ? 'border-emerald-200 bg-emerald-500 text-black shadow-[0_0_16px_rgba(16,185,129,0.5)]'
                  : 'border-cyan-300/80 bg-cyan-950/85 text-cyan-100'
              }`}
              aria-label="Aim"
            >
              AIM
            </button>
          )}

          {isArmed && isControlVisible(activeFire) && (
            <button
              type="button"
              data-hud-control="fire"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_FIRE_DOWN')
              }}
              onPointerUp={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_FIRE_UP')
              }}
              onPointerLeave={() => triggerPlayerAction('ACT_FIRE_UP')}
              onPointerCancel={() => triggerPlayerAction('ACT_FIRE_UP')}
              style={{ ...fireRes.style, width: fireRes.width, height: fireRes.height }}
              className="pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 border-rose-200 bg-rose-600/92 text-xs font-black text-white shadow-[0_0_24px_rgba(244,63,94,0.6)] active:scale-95"
              aria-label="Fire"
            >
              FIRE
            </button>
          )}

          {isControlVisible(activeCrouch) && (
            <button
              type="button"
              data-hud-control="crouch"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_CROUCH')
              }}
              style={{ ...crouchRes.style, width: crouchRes.width, height: crouchRes.height }}
              className={`pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 text-[10px] font-black shadow-lg active:scale-95 ${
                footHud?.crouching
                  ? 'border-amber-200 bg-amber-400 text-black'
                  : 'border-white/45 bg-slate-900/80 text-white'
              }`}
              aria-label="Crouch"
            >
              {footHud?.crouching ? 'LOW' : 'CRCH'}
            </button>
          )}

          {isControlVisible(activeInteract) && (
            <button
              type="button"
              data-hud-control="interact"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_INTERACT')
              }}
              style={{ ...interactRes.style, width: interactRes.width, height: interactRes.height }}
              className="pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 border-sky-300/60 bg-slate-900/80 text-[11px] font-black text-white shadow-lg active:scale-95"
              aria-label="Interact"
            >
              E
            </button>
          )}

          {isControlVisible(activeJump) && (
            <button
              type="button"
              data-hud-control="jump"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_JUMP')
              }}
              style={{ ...jumpRes.style, width: jumpRes.width, height: jumpRes.height }}
              className="pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 border-sky-300/85 bg-sky-600/85 text-[11px] font-black text-white shadow-lg active:scale-95"
              aria-label="Jump"
            >
              JUMP
            </button>
          )}

          {isControlVisible(activeFight) && (
            <button
              type="button"
              data-hud-control="fight"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_FIGHT')
              }}
              style={{ ...fightRes.style, width: fightRes.width, height: fightRes.height }}
              className="pointer-events-auto z-40 flex touch-none select-none items-center justify-center rounded-full border-2 border-rose-400/70 bg-rose-950/85 text-base font-black text-rose-100 shadow-lg active:scale-95"
              aria-label="Punch"
            >
              🥊
            </button>
          )}

          {/* Compact Emote pills tucked bottom-right edge */}
          <div className="pointer-events-auto fixed bottom-2 right-2 z-30 flex items-center gap-1 opacity-75">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_DANCE')
              }}
              className="rounded-lg border border-pink-400/45 bg-pink-950/70 px-1.5 py-0.5 text-[10px] font-bold text-pink-100"
              aria-label="Dance"
            >
              🕺
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation()
                triggerPlayerAction('ACT_SIT')
              }}
              className="rounded-lg border border-white/25 bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white"
              aria-label="Sit"
            >
              🪑
            </button>
          </div>

          {/* BGMI-style Circular Virtual Joystick + Independent Sprint Button (1:1 synced) */}
          <BgmiJoystick
            moveVecRef={moveVecRef}
            config={joystickCfg}
            onJump={() => triggerPlayerAction('ACT_JUMP')}
            onInteract={() => triggerPlayerAction('ACT_INTERACT')}
            canInteract={Boolean(footHud?.nearShop || (footHud?.nearVehicle && !footHud.nearVehicle.locked))}
            opacity={activeJoystick.opacity}
            hideRightActions={true}
            placement={activeJoystick}
            sprintPlacement={activeSprint}
            vpSize={vpSize}
            interactLabel={
              footHud?.nearShop
                ? `Enter ${footHud.nearShop.name.split(' ')[0]}`
                : footHud?.nearVehicle && !footHud.nearVehicle.locked
                  ? 'Drive'
                  : 'Talk'
            }
          />
        </div>
        )
      })()}

      {combatSettingsOpen && (
        <CombatSettingsModal
          settings={combatSettings}
          onChange={setCombatSettings}
          onClose={() => setCombatSettingsOpen(false)}
          onOpenControlEditor={() => {
            setCombatSettingsOpen(false)
            setControlEditorOpen(true)
          }}
        />
      )}

      {/* 5-Star Wanted Indicator while Driving */}
      {!onFoot && job && !menu && !pauseMenu && wantedLevel > 0 && (
        <div
          className={`pointer-events-none fixed right-3 top-14 z-25 rounded-xl border px-3 py-1 text-xs font-black shadow-lg ${
            wantedSnap?.phase === 'escaping'
              ? 'border-amber-300/70 bg-amber-950/90 text-amber-200 animate-pulse'
              : 'border-rose-400/80 bg-gradient-to-r from-rose-950/95 via-black/85 to-blue-950/95 text-amber-300'
          }`}
        >
          <span className="tracking-wider">
            {'★'.repeat(wantedLevel)}{'☆'.repeat(Math.max(0, 5 - wantedLevel))}
          </span>
          {wantedSnap?.phase === 'escaping' && (
            <span className="ml-1.5 text-[10px] font-bold text-cyan-200">
              ESCAPING {Math.round(wantedSnap.escapeProgress * 100)}%
            </span>
          )}
        </div>
      )}

      {/* Brief damage-taken crimson screen-edge flash */}
      {hpFlash && !menu && !pauseMenu && (
        <div
          className="pointer-events-none fixed inset-0 z-[26] transition-opacity duration-200"
          style={{ boxShadow: 'inset 0 0 85px rgba(225, 29, 72, 0.58)' }}
        />
      )}

      {/* Permanent Player Health Bar (1:1 synced with hud.healthBar) */}
      {!menu && !pauseMenu && !phoneOpen && !controlEditorOpen && !activeShop && !showroomOpen && !careerOpen && !companyOpen && !fullMapOpen && isControlVisible(customLayout.hud.healthBar) && (() => {
        const hbRes = resolveControlPlacement(customLayout.hud.healthBar, vpSize.w, vpSize.h)
        return (
        <div
          data-hud-control="healthBar"
          className="pointer-events-none z-[23]"
          style={{ ...hbRes.style, width: hbRes.width }}
        >
          <div
            className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-lg backdrop-blur-sm transition-colors ${
              hpFlash
                ? 'border-rose-400 bg-rose-950/90'
                : currentPlayerHp <= 30
                  ? 'animate-pulse border-rose-500/90 bg-rose-950/85'
                  : 'border-white/20 bg-slate-950/75'
            }`}
            role="progressbar"
            aria-label="Player health"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={currentPlayerHp}
          >
            <span
              className={`text-[10px] font-black tracking-wide ${
                currentPlayerHp <= 30 ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              HP
            </span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/15 p-[1px]">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  currentPlayerHp > 60
                    ? 'bg-emerald-400'
                    : currentPlayerHp > 30
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                }`}
                style={{ width: `${currentPlayerHp}%` }}
              />
            </div>
            <span className="w-7 text-right font-mono text-[11px] font-black text-white">
              {currentPlayerHp}
            </span>
          </div>
        </div>
        )
      })()}

      {/* World-space Health Bars (shown ONLY over damaged NPCs / police officers) */}
      <TargetHealthBars enabled={!menu && !pauseMenu && !phoneOpen && !controlEditorOpen && !activeShop} />

      {/* Confirmed-Elimination-Only Kill Feed (1:1 synced with hud.killFeed) */}
      {!menu && !pauseMenu && !phoneOpen && !controlEditorOpen && isControlVisible(customLayout.hud.killFeed) && (() => {
        const kfRes = resolveControlPlacement(customLayout.hud.killFeed, vpSize.w, vpSize.h)
        return (
        <KillFeedHud
          enabled={combatSettings.showKillFeed}
          compact={onFoot}
          style={{ ...kfRes.style, width: kfRes.width }}
        />
        )
      })()}

      {/* Permanent Money Badge (1:1 synced with hud.moneyBadge) */}
      {!menu && !pauseMenu && !phoneOpen && !controlEditorOpen && !activeShop && !showroomOpen && !careerOpen && !companyOpen && !fullMapOpen && isControlVisible(customLayout.hud.moneyBadge) && (() => {
        const mbRes = resolveControlPlacement(customLayout.hud.moneyBadge, vpSize.w, vpSize.h)
        const totalInr = Math.round(bankWallet.cashBalance + bankWallet.bankBalance)
        return (
          <div
            data-hud-control="moneyBadge"
            className="pointer-events-none z-[23]"
            style={{ ...mbRes.style, width: mbRes.width }}
          >
            <div className="flex w-full items-center justify-between gap-1.5 rounded-xl border border-amber-400/45 bg-slate-950/80 px-2.5 py-1 shadow-lg backdrop-blur-sm">
              <span className="text-[10px] font-black text-amber-300">₹</span>
              <span className="truncate font-mono text-[11px] font-black text-emerald-300 tabular-nums">
                {totalInr.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        )
      })()}

      {/* BUSTED Overlay (Police Arrest -> Police Station Respawn ONLY) */}
      {bustedNotice && (
        <div className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/65 backdrop-blur-sm">
          <div className="text-5xl font-black tracking-[0.22em] text-rose-500 drop-shadow-[0_4px_20px_rgba(244,63,94,0.65)]">
            BUSTED
          </div>
          <div className="mt-2 rounded-xl border border-white/20 bg-black/75 px-4 py-1.5 text-sm font-bold text-amber-300">
            Arrested · Police fine paid: ₹{bustedNotice.fine}
          </div>
          <div className="mt-1.5 text-xs font-semibold text-slate-300">
            {bustedNotice.stationName
              ? `Recovering safely at ${bustedNotice.stationName}…`
              : 'Recovering safely with your vehicle…'}
          </div>
        </div>
      )}

      {/* HOSPITALIZED Overlay (Player Death -> Existing OSM Hospital Respawn ONLY) */}
      {deathNotice && !bustedNotice && (
        <div className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/78 backdrop-blur-sm">
          <div className="text-4xl sm:text-5xl font-black tracking-[0.18em] text-red-400 drop-shadow-[0_4px_20px_rgba(239,68,68,0.65)]">
            HOSPITALIZED
          </div>
          <div className="mt-2 rounded-xl border border-red-400/35 bg-black/80 px-4 py-1.5 text-sm font-bold text-white">
            Downed by {deathNotice.killer} · {deathNotice.weapon}
          </div>
          <div className="mt-1.5 text-xs font-semibold text-slate-200">
            {deathNotice.bill > 0 ? `Medical bill: ₹${deathNotice.bill} · ` : ''}
            Respawning safely outside {deathNotice.hospitalName}…
          </div>
        </div>
      )}

      {/* EVADED Banner */}
      {evadedNotice && !bustedNotice && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-xl border border-emerald-400/70 bg-emerald-950/90 px-4 py-1.5 text-sm font-black tracking-wide text-emerald-200 shadow-xl">
          POLICE EVADED
        </div>
      )}

      {/* Emergency Roadside Tow & Repair Alert (appears during breakdown or heavy crash damage) */}
      {job && !onFoot && !menu && !pauseMenu && hud && (hud.brokenDown || hud.damage >= 55) && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-25 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-rose-400/70 bg-rose-950/92 px-3 py-2 text-xs text-white shadow-xl backdrop-blur">
          <span className="font-bold text-rose-200">
            {hud.brokenDown ? 'Engine Disabled!' : `Heavy Damage (${Math.round(hud.damage)}%)`}
          </span>
          <button
            type="button"
            onClick={() => {
              const px = hud.me?.[0] ?? 0
              const pz = hud.me?.[1] ?? 0
              const nearest = findNearestRepairGarage(px, pz)
              const cost = estimateRepairCost(hud.damage, hud.engineDamage ?? 0)
              const ticket = createEmergencyTicket(
                hud.brokenDown ? 'tow' : 'repair',
                activeOfflineProfile?.playerId ?? 'local',
                [px, pz],
                hud.damage,
              )
              if (wallet >= cost) {
                setBankWallet((bw) => {
                  const res = debitExpense(bw, cost, 'repair', `Emergency ${ticket.kind}`, 'cash')
                  return res.ok ? res.next : bw
                })
              }
              triggerDriveKey('KeyR')
              updateOfflineStats(
                (s) =>
                  recordStatsTransaction(
                    s,
                    'tow_emergency',
                    -Math.min(cost, wallet),
                    `Emergency ${ticket.kind} (${nearest.garage.name})`,
                    wallet,
                  ),
                true,
              )
              setEmsNotice(`Dispatched ${nearest.garage.name} (${nearest.distanceM}m) · Repaired!`)
              window.setTimeout(() => setEmsNotice(''), 3400)
            }}
            className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-300"
          >
            Call Tow & Repair
          </button>
        </div>
      )}
      {emsNotice && (
        <div className="pointer-events-none fixed left-1/2 top-28 z-30 -translate-x-1/2 rounded-lg bg-emerald-900/95 px-3 py-1 text-[11px] font-bold text-emerald-100 shadow-lg">
          {emsNotice}
        </div>
      )}

      {/* Quick Enter Nearby Shop button while driving right next to a shop! */}
      {job && !onFoot && !phoneOpen && !pauseMenu && !activeShop && hud?.me && (() => {
        const nearShop = SHOP_OUTLETS.find((s) => Math.hypot(s.pickup[0] - hud.me[0], s.pickup[1] - hud.me[1]) < 7.5)
        if (!nearShop) return null
        return (
          <button
            type="button"
            onClick={() => setActiveShop(nearShop)}
            className="pointer-events-auto fixed bottom-[168px] sm:bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-black shadow-2xl"
          >
            🏪 Enter {nearShop.name}
          </button>
        )
      })()}

      {/* Incoming Smartphone Order Notification (compact right-side panel clear of windshield & controls) */}
      {job && jobAlertOffer && !phoneOpen && !pauseMenu && !menu && !activeDispatch && !onFoot && (
        <div
          role="region"
          aria-label="Incoming order alert"
          className="pointer-events-auto fixed right-2 top-[146px] sm:right-3 sm:top-[156px] z-30 w-[212px] sm:w-[238px] rounded-2xl border border-amber-400/75 bg-slate-950/94 p-2.5 text-xs text-white shadow-2xl"
          style={{
            marginTop: 'env(safe-area-inset-top)',
            marginRight: 'env(safe-area-inset-right)',
          }}
        >
          <div className="flex items-start gap-2">
            <span className="shrink-0 text-base leading-none mt-0.5">
              {jobAlertOffer.kind === 'Delivery' ? '🍔' : jobAlertOffer.kind === 'BikeTaxi' ? '🛵' : jobAlertOffer.kind === 'Auto' ? '🛺' : '🚕'}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-black text-amber-300 leading-tight">{jobAlertOffer.title}</div>
              <div className="truncate text-[10px] text-slate-300 mt-0.5 tabular-nums">
                {jobAlertOffer.distanceM}m · ₹{jobAlertOffer.baseFare} + ₹{jobAlertOffer.potentialTip} tip
              </div>
            </div>
            <button
              type="button"
              aria-label={playerPrefs.orderSoundEnabled ? 'Mute order alert sound' : 'Enable order alert sound'}
              title={playerPrefs.orderSoundEnabled ? 'Mute order alert sound' : 'Enable order alert sound'}
              onClick={() => setPlayerPrefs((p) => ({ ...p, orderSoundEnabled: !p.orderSoundEnabled }))}
              className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-white/20"
            >
              {playerPrefs.orderSoundEnabled ? '🔔' : '🔕'}
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => handleAcceptOffer(jobAlertOffer)}
              className="min-h-[30px] rounded-lg bg-emerald-500 px-1.5 text-[10px] font-black text-slate-950 hover:bg-emerald-400 active:scale-95 transition"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => setJobAlertOffer(null)}
              className="min-h-[30px] rounded-lg bg-rose-600/85 px-1.5 text-[10px] font-black text-white hover:bg-rose-500 active:scale-95 transition"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => setPhoneOpen(true)}
              className="min-h-[30px] rounded-lg bg-white/15 px-1.5 text-[10px] font-bold text-slate-100 hover:bg-white/25 active:scale-95 transition"
            >
              Phone
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Vehicle TOW / Recovery Button (1:1 synced with vehicle.tow) */}
      {job && !onFoot && !menu && !pauseMenu && !showroomOpen && !careerOpen && !phoneOpen && !fullMapOpen && !activeShop && !pendingPayment && !controlEditorOpen && isControlVisible(customLayout.vehicle.tow) && (() => {
        const towRes = resolveControlPlacement(customLayout.vehicle.tow, vpSize.w, vpSize.h)
        return (
        <div
          data-hud-control="tow"
          className="pointer-events-auto z-25 flex flex-col items-end gap-1"
          style={towRes.style}
        >
          <button
            type="button"
            onClick={handleOpenTowModal}
            disabled={towCooldownLeft > 0 || towingActive}
            aria-label={hud?.needsRecovery ? `Recover vehicle: ${hud.recoveryLabel}` : 'Tow and recover vehicle'}
            title={
              towCooldownLeft > 0
                ? `Tow available in ${towCooldownLeft}s`
                : hud?.needsRecovery
                  ? `${hud.recoveryLabel} — Tap to recover`
                  : 'Emergency Tow to nearest safe road'
            }
            className={`flex min-h-[36px] sm:min-h-[42px] items-center gap-1 sm:gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-black shadow-xl backdrop-blur-md transition active:scale-95 ${
              towCooldownLeft > 0
                ? 'cursor-not-allowed border-white/15 bg-slate-900/75 text-slate-400'
                : hud?.needsRecovery
                  ? hud.recoverySeverity === 'critical'
                    ? 'animate-pulse border-rose-300 bg-rose-600/95 text-white shadow-rose-500/40 hover:bg-rose-500'
                    : 'animate-pulse border-amber-300 bg-amber-400 text-slate-950 shadow-amber-400/40 hover:bg-amber-300'
                  : 'border-amber-400/55 bg-slate-950/88 text-amber-300 hover:border-amber-300 hover:bg-slate-900'
            }`}
          >
            <TowTruckIcon className="h-4 w-4 shrink-0" />
            <span>
              {towCooldownLeft > 0
                ? `TOW ${towCooldownLeft}s`
                : hud?.needsRecovery
                  ? `TOW · ${hud.recoveryTag}`
                  : 'TOW'}
            </span>
          </button>
        </div>
        )
      })()}

      {/* Clean Live GPS Turn-by-Turn Banner & Interactive Real-OSM Minimap */}
      {job && hud && !pauseMenu && !menu && !showroomOpen && !careerOpen && !phoneOpen && !fullMapOpen && (
        <NavigationHud
          nav={navSnapshot}
          playerPos={hud.me}
          playerHeading={hud.heading ?? 0}
          routePath={hud.path}
          pickupPos={
            activeDispatch && (activeDispatch.stage === 'to_pickup' || activeDispatch.stage === 'boarding')
              ? activeDispatch.pickup
              : undefined
          }
          dropoffPos={
            activeDispatch
              ? activeDispatch.dropoff
              : navSnapshot?.active
                ? navSnapshot.destinationPos
                : job !== 'Free'
                  ? hud.target
                  : undefined
          }
          targetPos={
            navSnapshot?.active
              ? navSnapshot.destinationPos
              : job !== 'Free' || activeDispatch
                ? hud.target
                : undefined
          }
          onOpenFullMap={() => setFullMapOpen(true)}
          voiceEnabled={playerPrefs.navVoiceEnabled}
          onToggleVoice={() => setPlayerPrefs((p) => ({ ...p, navVoiceEnabled: !p.navVoiceEnabled }))}
          onClearManualDest={() => setManualDest(null)}
          showStats={playerPrefs.showGpsStats}
          speedKmh={hud.speed}
        />
      )}

      {/* Full-Screen Zoomable, Draggable Bengaluru Map Modal with Destination Picker */}
      <FullMapModal
        open={fullMapOpen}
        onClose={() => setFullMapOpen(false)}
        playerPos={onFoot ? [footHud?.x ?? 0, footHud?.z ?? 0] : hud?.me}
        playerHeading={hud?.heading ?? 0}
        targetPos={
          activeDispatch
            ? activeDispatch.stage === 'to_pickup'
              ? activeDispatch.pickup
              : activeDispatch.dropoff
            : navSnapshot?.active
              ? navSnapshot.destinationPos
              : hud?.target
        }
        routePath={hud?.path}
        destinationLabel={
          activeDispatch
            ? activeDispatch.stage === 'to_pickup'
              ? 'Pickup'
              : 'Drop-off'
            : manualDest?.name
        }
        hasManualDest={!!manualDest}
        onSelectDestination={(dest) => {
          setManualDest(dest)
          if (!job) start('Free', activeVehicle.id)
        }}
        onClearDestination={() => setManualDest(null)}
      />

      {/* Career Story Toast Notification */}
      {career.storyToast && (
        <div
          className="pointer-events-auto fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-400/70 bg-emerald-950/95 px-4 py-2 text-xs font-bold text-amber-200 shadow-2xl"
          style={{ marginTop: 'env(safe-area-inset-top)' }}
        >
          <span>{career.storyToast}</span>
          <button
            type="button"
            onClick={() => setCareerOpen(true)}
            className="rounded-lg bg-amber-400 px-2 py-1 text-[10px] font-black text-black hover:bg-amber-300"
          >
            Open
          </button>
        </div>
      )}

      {/* In-Game Pause Menu (Driving Mode) */}
      {job && pauseMenu && !menu && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/95 p-4 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h2 className="text-lg font-black text-amber-400">
                  {pauseMenu === 'controls' ? 'Driving Controls' : 'Game Paused'}
                </h2>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  Cash ₹{bankWallet.cashBalance} · Bank ₹{bankWallet.bankBalance}{loanSummary.totalRemainingBalance > 0 ? ` · Loan Due ₹${loanSummary.totalRemainingBalance}` : ''} · {activeVehicle.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPauseMenu('')}
                className="min-h-[38px] rounded-lg bg-amber-400 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                Resume
              </button>
            </div>

            {pauseMenu === 'pause' ? (
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Quick Actions
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Btn onClick={() => { setPauseMenu(''); setPhoneInitialTab(undefined); setPhoneOpen(true) }}>Smartphone Jobs</Btn>
                    <Btn onClick={() => { setPauseMenu(''); setPhoneInitialTab('bank'); setPhoneOpen(true) }}>Banking &amp; UPI</Btn>
                    <Btn onClick={() => { setPauseMenu(''); setFullMapOpen(true) }}>Full Bengaluru Map</Btn>
                    <Btn onClick={() => { setPauseMenu(''); handleExitVehicle(hud?.me ? [hud.me[0] + 2.5, hud.me[1]] : [0, 12]) }}>Walk / Explore</Btn>
                    <Btn onClick={() => setCareerOpen(true)}>Career &amp; Loans{unclaimedGoals > 0 ? ` (${unclaimedGoals}!)` : ''}</Btn>
                    <Btn onClick={() => setShowroomOpen(true)}>Garage / Showroom</Btn>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Camera &amp; Vehicle
                  </div>
                  <div className={`grid gap-1.5 ${activeVehicle.id === 'auto2' ? 'grid-cols-4' : 'grid-cols-3'}`}>
                    <Btn onClick={() => { triggerDriveKey('CAM_FPP'); setPauseMenu('') }}>FPP</Btn>
                    {activeVehicle.id === 'auto2' && (
                      <Btn onClick={() => { triggerDriveKey('CAM_PAX'); setPauseMenu('') }}>Passenger</Btn>
                    )}
                    <Btn onClick={() => { triggerDriveKey('CAM_TPP'); setPauseMenu('') }}>3rd Person</Btn>
                    <Btn onClick={() => { triggerDriveKey('CAM_CINE'); setPauseMenu('') }}>Cinematic</Btn>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    <Btn onClick={() => { triggerDriveKey('KeyF'); setPauseMenu('') }}>Refuel</Btn>
                    <Btn onClick={() => { triggerDriveKey('KeyR'); setPauseMenu('') }}>Repair</Btn>
                    <Btn onClick={() => setLiveryTarget({ mode: 'vehicle', id: activeVehicle.id, label: activeVehicle.name })}>Livery</Btn>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      World &amp; Settings
                    </span>
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      className="text-xs font-semibold text-amber-300 hover:underline"
                    >
                      {muted ? 'Unmute Audio' : 'Mute Audio'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    <Btn onClick={() => setPauseMenu('controls')}>Controls &amp; Steering</Btn>
                    <Btn onClick={() => { setPauseMenu(''); view(false); setMenu('help') }}>? Help Guide</Btn>
                  </div>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {(Object.keys(TIMES) as Time[]).map((k) => (
                      <Btn key={k} on={time === k} onClick={() => setTime(k)}>
                        {k}
                      </Btn>
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['clear', 'fog', 'rain', 'storm'] as Weather[]).map((w) => (
                      <Btn key={w} on={weather === w} onClick={() => setWeather(w)}>
                        {w[0].toUpperCase() + w.slice(1)}
                      </Btn>
                    ))}
                  </div>
                  <div className="mt-2 rounded-xl border border-white/10 bg-slate-900/75 p-2.5">
                    <GraphicsSettingsPanel settings={gfx} onChange={setGfx} compact />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 pt-3">
                  <Btn onClick={handleOpenTowModal} off={towCooldownLeft > 0}>
                    {towCooldownLeft > 0 ? `Tow (${towCooldownLeft}s)` : 'Tow / Recover'}
                  </Btn>
                  <Btn onClick={saveAll}>{saved ? 'Saved!' : 'Save Game'}</Btn>
                  <Btn onClick={() => start(job)}>Restart Trip</Btn>
                  <Btn onClick={() => { view(false); setMenu('main') }}>⌂ Main Menu</Btn>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setPauseMenu('')
                    setControlEditorOpen(true)
                  }}
                  className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow hover:bg-amber-300 active:scale-[0.99]"
                >
                  Edit Controls (Move &amp; Resize Every HUD Button)
                </button>
                <ControlCustomization
                  config={controlConfig}
                  onChange={setControlConfig}
                  onReset={() => setControlConfig(DEFAULT_CONTROL_CONFIG)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Btn on onClick={() => setPauseMenu('pause')}>← Back to Pause</Btn>
                  <Btn onClick={() => setPauseMenu('')}>Resume Driving</Btn>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clean Bengaluru-Only Main Menu Hub (opens immediately — zero login required) */}
      {menu && (
        <GameMenuHub
          menu={normalizeMenuKey(menu) as MenuKey}
          onNavigate={(next) => setMenu(next)}
          onBack={() => setMenu('main')}
          profile={profile}
          appVersion={APP_VERSION}
          wallet={wallet}
          loans={vehicleLoans}
          career={career}
          unclaimedGoals={unclaimedGoals}
          garage={garage}
          activeVehicle={activeVehicle}
          gfx={gfx}
          onGfxChange={setGfx}
          time={time}
          onTimeChange={setTime}
          weather={weather}
          onWeatherChange={setWeather}
          cycle={cycle}
          onCycleChange={setCycle}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          soundVolume={playerPrefs.soundVolume}
          onSoundVolumeChange={(v) => setPlayerPrefs((p) => ({ ...p, soundVolume: v }))}
          musicVolume={playerPrefs.musicVolume}
          onMusicVolumeChange={(v) => setPlayerPrefs((p) => ({ ...p, musicVolume: v }))}
          navVoiceEnabled={playerPrefs.navVoiceEnabled}
          onToggleNavVoice={() => setPlayerPrefs((p) => ({ ...p, navVoiceEnabled: !p.navVoiceEnabled }))}
          navVoiceVolume={playerPrefs.navVoiceVolume}
          onNavVoiceVolumeChange={(v) => setPlayerPrefs((p) => ({ ...p, navVoiceVolume: v }))}
          showGpsStats={playerPrefs.showGpsStats}
          onToggleGpsStats={() => setPlayerPrefs((p) => ({ ...p, showGpsStats: !p.showGpsStats }))}
          orderSoundEnabled={playerPrefs.orderSoundEnabled}
          onToggleOrderSound={() => setPlayerPrefs((p) => ({ ...p, orderSoundEnabled: !p.orderSoundEnabled }))}
          preferredCam={playerPrefs.preferredCam}
          onPreferredCamChange={(cam) => setPlayerPrefs((p) => ({ ...p, preferredCam: cam }))}
          onSetVehicleSpeed={handleSetVehicleSpeed}
          onResetVehicleSpeed={handleResetVehicleSpeed}
          aiTrafficEnabled={aiTrafficEnabled}
          onToggleAiTraffic={handleToggleAiTraffic}
          controlConfig={controlConfig}
          onControlConfigChange={setControlConfig}
          joystickCfg={joystickCfg}
          onJoystickCfgChange={setJoystickCfg}
          onLandmarkDrive={(x, z) => {
            setMenu('')
            start('Free', activeVehicle.id, [x, z])
          }}
          onOpenFullMap={() => setFullMapOpen(true)}
          saved={saved}
          syncStatus={syncStatus}
          onSaveLocal={saveAll}
          onSyncNow={() => {
            saveAll()
            void handleSyncNow()
          }}
          onSaveBackup={() => {
            void handleSaveBackupFile()
          }}
          onSelectRestoreBackup={handleSelectRestoreFile}
          backupNotice={backupNotice}
          onDismissBackupNotice={() => setBackupNotice(null)}
          onLogout={handleLogout}
          onStartJob={start}
          onStartWalk={() => {
            setMenu('')
            handleExitVehicle([0, 12])
          }}
          onOpenShowroom={() => setShowroomOpen(true)}
          onOpenCareer={() => {
            setCareerInitialTab('goals')
            setCareerInitialVehicleId(undefined)
            setCareerOpen(true)
          }}
          onOpenPhone={() => {
            setPhoneInitialTab(undefined)
            setPhoneOpen(true)
          }}
          onOpenBanking={() => {
            setPhoneInitialTab('bank')
            setPhoneOpen(true)
          }}
          onOpenStats={() => setStatsOpen(true)}
          onOpenLivery={() =>
            setLiveryTarget({ mode: 'vehicle', id: activeVehicle.id, label: activeVehicle.name })
          }
        />
      )}

      {/* Interactive 3D Vehicle Showroom & Garage Modal */}
      {showroomOpen && (
        <ShowroomModal
          wallet={wallet}
          garage={garage}
          onClose={() => setShowroomOpen(false)}
          onBuy={handleBuyVehicle}
          onSelect={handleSelectVehicle}
          onUpgrade={handleUpgradeVehicle}
          onPaint={handlePaintVehicle}
          onRepair={handleRepairVehicle}
          onSetSpeed={handleSetVehicleSpeed}
          onResetSpeed={handleResetVehicleSpeed}
          onOpenLoans={(vehicleId) => {
            setShowroomOpen(false)
            setCareerInitialTab('buy')
            setCareerInitialVehicleId(vehicleId)
            setCareerOpen(true)
          }}
          onDriveNow={(def) => {
            const jobMap: Record<VehicleDef['category'], Job> = {
              auto: 'Auto',
              bike: 'BikeTaxi',
              car: 'CarTaxi',
              bus: 'Bus',
            }
            start(jobMap[def.category], def.id)
          }}
          onFreeRide={(def) => {
            start('Free', def.id)
          }}
          onOpenLivery={(def) => {
            setLiveryTarget({ mode: 'vehicle', id: def.id, label: def.name })
          }}
          onOpenModelManager={(def) => {
            setModelManagerVehicleId(def.id)
          }}
        />
      )}

      {/* Career Mode & Personal Vehicle Financing / Loans Modal */}
      {careerOpen && (
        <CareerModal
          wallet={wallet}
          career={career}
          ownedVehicleIds={garage.owned}
          loans={vehicleLoans}
          initialTab={careerInitialTab}
          initialVehicleId={careerInitialVehicleId}
          onClose={() => setCareerOpen(false)}
          onClaimGoal={handleClaimGoal}
          onBuyCash={handleBuyCashVehicle}
          onFinanceVehicle={handleFinanceVehicle}
          onPayLoanInstalment={handlePayLoanInstalment}
          onPayOffLoan={handlePayOffLoan}
        />
      )}

      {/* In-Game Smartphone Main Game Menu & Dispatch Suite */}
      <SmartphoneModal
        open={phoneOpen}
        onClose={() => {
          setPhoneOpen(false)
          setPhoneInitialTab(undefined)
        }}
        initialTab={phoneInitialTab}
        vehicleCategory={activeVehicle.category}
        vehicleDef={activeVehicle}
        activeJob={activeDispatch}
        dispatchSave={dispatchSave}
        wallet={wallet}
        bankWallet={bankWallet}
        playerPos={onFoot ? [footHud?.x ?? 0, footHud?.z ?? 0] : hud?.me ?? [0, 10]}
        activePath={hud?.path ?? []}
        activeTarget={activeDispatch ? (activeDispatch.stage === 'to_pickup' || activeDispatch.stage === 'boarding' ? activeDispatch.pickup : activeDispatch.dropoff) : hud?.target}
        onAcceptOffer={handleAcceptOffer}
        onStartBusRoute={handleStartBusRoute}
        onCancelJob={() => {
          setActiveDispatch(null)
          setManualDest(null)
        }}
        onDepositCash={handleDepositCashToBank}
        onWithdrawBank={handleWithdrawBankToCash}
        ownedVehicleIds={garage.owned}
        selectedVehicleId={activeVehicle.id}
        onSelectVehicle={handleSelectVehicle}
        onSpawnVehicleNearYou={handleSpawnVehicleNearPlayer}
        onStoreVehicle={handleStoreVehicle}
        onOpenShowroom={() => setShowroomOpen(true)}
        onNavigateTo={(pos, name) => {
          setManualDest({ pos, name })
          if (!job && !onFoot) start('Free', activeVehicle.id)
        }}
        onRespawnPoliceStation={handleRespawnPoliceStation}
        playerHp={footHud?.hp ?? playerHp}
        wantedLevel={wantedLevel}
        activeWeaponId={footHud?.weaponId ?? 'unarmed'}
        onSelectWeapon={(wid) => triggerPlayerAction(`ACT_WEAPON:${wid}`)}
        combatSettings={combatSettings}
        onCombatSettingsChange={setCombatSettings}
        istClock={istClock}
        timeSettings={timeSettings}
        onTimeSettingsChange={setTimeSettings}
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        onOpenControlEditor={() => setControlEditorOpen(true)}
        onOpenGraphics={() => setMenu('graphics')}
        onSaveGame={saveAll}
        savedFlag={saved}
        aiCabState={aiCabSnap}
        onHireAiDriver={handleHireAiDriver}
        onAssignAiVehicle={handleAssignAiVehicle}
        onToggleAiDriverPause={handleToggleAiDriverPause}
        onRemoveAiDriver={handleRemoveAiDriver}
        onReplaceAiDriver={handleReplaceAiDriver}
        onCollectAiEarnings={handleCollectAiEarnings}
      />

      {/* Universal Shared HUD Layout Editor (On-Foot, Combat, Vehicle, Global HUD & Layout Code) */}
      <MobileControlEditor
        open={controlEditorOpen}
        layout={customLayout}
        onSave={(next) => {
          applyCustomControlsLayout(next)
        }}
        onClose={() => setControlEditorOpen(false)}
      />

      {/* Post Drop-Off Cash vs Simulated UPI Payment Modal */}
      <PaymentModal
        trip={pendingPayment}
        upiId={bankWallet.upiId}
        cashBalance={bankWallet.cashBalance}
        bankBalance={bankWallet.bankBalance}
        onConfirmPayment={handleConfirmTripPayment}
        onDone={() => {
          setPendingPayment(null)
          setActiveDispatch(null)
          setManualDest(null)
        }}
      />

      {/* Enterable 3D Shop Interior Modal (Buy, Eat, Chat with Staff & Collect Delivery Orders) */}
      <ShopInteriorModal
        shop={activeShop}
        wallet={wallet}
        activeOrder={activeDispatch}
        onClose={() => setActiveShop(null)}
        onBuy={handleBuyShopProduct}
        onCollectDelivery={handleCollectShopDelivery}
        onTalkStaff={() => {}}
      />

      {/* Company Management UI removed (personal career & vehicle loans only) */}

      {/* Street View Walker Controls */}
      {street && !menu && (
        <>
          <p className="absolute left-1/2 top-24 z-10 w-max max-w-[90%] -translate-x-1/2 rounded bg-black/70 px-3 py-1 text-center text-xs text-white md:top-12">
            Click the city to look with the mouse. W forward, A left, S back, D right. Esc frees the mouse. On touch, drag to look.
          </p>
          <div className="absolute bottom-16 left-2 z-10 grid grid-cols-3 gap-1 md:hidden">
            <i />
            {hold('KeyW', '↑')}
            <i />
            {hold('KeyA', '←')}
            {hold('KeyS', '↓')}
            {hold('KeyD', '→')}
          </div>
        </>
      )}

      {/* Legacy City Builder Side Panel removed */}

      {/* V1.0 Offline Statistics, Achievements, Multi-Profile & JSON Backup Modal */}
      {statsOpen && (
        <StatsDashboardModal
          stats={offlineStats}
          activeProfile={activeOfflineProfile}
          profiles={offlineProfiles}
          walletBalance={wallet}
          onClose={() => setStatsOpen(false)}
          onCreateProfile={async (name) => {
            const created = await createOfflineProfile(name)
            const all = await listOfflineProfiles()
            const st = await loadOfflineStats(created.playerId)
            setActiveOfflineProfile(created)
            setOfflineProfiles(all)
            setOfflineStats(st)
          }}
          onSwitchProfile={async (playerId) => {
            const sw = await switchOfflineProfile(playerId)
            if (!sw) return
            const st = await loadOfflineStats(sw.playerId)
            setActiveOfflineProfile(sw)
            setOfflineStats(st)
          }}
          onDeleteProfile={async (playerId) => {
            await deleteOfflineProfile(playerId)
            const all = await listOfflineProfiles()
            const active = await getActiveOfflineProfile()
            const st = await loadOfflineStats(active.playerId)
            setOfflineProfiles(all)
            setActiveOfflineProfile(active)
            setOfflineStats(st)
          }}
          onExportBackup={() => {
            void handleSaveBackupFile()
          }}
          onImportBackup={async (jsonText) => {
            const check = validateOfflineBackup(jsonText)
            if (!check.ok || !check.summary) {
              return check.error ?? 'Invalid backup file. Existing progress was not changed.'
            }
            setStatsOpen(false)
            setPendingRestore({ jsonText, summary: check.summary })
            return 'Please confirm restore in the popup dialog.'
          }}
        />
      )}

      {/* Safe Restore Backup Confirmation Modal (never overwrites existing progress without confirmation) */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-slate-900 p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-black text-amber-300">Confirm Backup Restore</h3>
                <p className="mt-0.5 text-xs text-slate-300">
                  Restoring this file will overwrite your current local game progress on this device.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/40 p-3 text-xs">
              <div>
                <span className="text-slate-400">Driver</span>
                <div className="font-bold text-white truncate">{pendingRestore.summary.displayName}</div>
              </div>
              <div>
                <span className="text-slate-400">Saved Date</span>
                <div className="font-bold text-white">
                  {new Date(pendingRestore.summary.exportedAt).toLocaleDateString()}
                </div>
              </div>
              <div>
                <span className="text-slate-400">Cash Wallet</span>
                <div className="font-bold text-emerald-300">₹{pendingRestore.summary.wallet}</div>
              </div>
              <div>
                <span className="text-slate-400">Bank Balance</span>
                <div className="font-bold text-sky-300">₹{pendingRestore.summary.bankBalance}</div>
              </div>
              <div>
                <span className="text-slate-400">Vehicles Owned</span>
                <div className="font-bold text-white">{pendingRestore.summary.vehiclesOwned}</div>
              </div>
              <div>
                <span className="text-slate-400">Trips / Loans</span>
                <div className="font-bold text-white">
                  {pendingRestore.summary.totalTrips} trips · {pendingRestore.summary.activeLoans} loans
                </div>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="min-h-[42px] rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                className="min-h-[42px] rounded-xl bg-amber-400 px-5 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                Overwrite &amp; Restore
              </button>
            </div>
          </div>
        </div>
      )}

      {/* V1.0 Building & Vehicle Livery Studio Modal */}
      {liveryTarget && (
        <LiveryStudioModal
          mode={liveryTarget.mode}
          targetId={liveryTarget.id}
          targetLabel={liveryTarget.label}
          initialVehicle={liveryTarget.mode === 'vehicle' ? vehicleLiveries[liveryTarget.id] : undefined}
          initialBuilding={liveryTarget.mode === 'building' ? buildingLiveries[liveryTarget.id] : undefined}
          onSaveVehicle={(id, livery) => {
            setVehicleLiveries((prev) => ({ ...prev, [id]: livery }))
          }}
          onSaveBuilding={(id, livery) => {
            setBuildingLiveries((prev) => ({ ...prev, [id]: livery }))
          }}
          onClose={() => setLiveryTarget(null)}
        />
      )}

      {/* External GLB Vehicle Model Manager Modal */}
      {modelManagerVehicleId && (
        <VehicleModelManagerModal
          initialVehicleId={modelManagerVehicleId}
          onClose={() => setModelManagerVehicleId(null)}
        />
      )}

      {/* Tow / Vehicle Recovery Confirmation Popup & Short Transition Overlay */}
      <TowConfirmModal
        open={towModalOpen}
        vehicleName={activeVehicle.name}
        reason={hud?.recoveryReason ?? 'manual'}
        reasonLabel={hud?.recoveryLabel ?? 'Emergency tow to the nearest safe Bengaluru road'}
        onConfirm={handleConfirmTow}
        onCancel={() => setTowModalOpen(false)}
      />
      <TowingTransitionOverlay active={towingActive} vehicleName={activeVehicle.name} />
    </div>
  )
}
