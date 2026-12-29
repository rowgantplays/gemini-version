import splashBg from '../assets/images/rickshaw_splash_screen_1798357361976.jpg'
import appLogo from '../assets/images/rickshaw_app_icon_1798357360995.jpg'

function mapStageLabel(rawStage: string, progress: number): string {
  if (rawStage) {
    const low = rawStage.toLowerCase()
    if (low.includes('road') || low.includes('graph') || low.includes('signal')) return 'Preparing Traffic & Signals...'
    if (low.includes('vehicle') || low.includes('glb') || low.includes('asset')) return 'Loading Vehicles & Characters...'
    if (low.includes('cache') || low.includes('fetch') || low.includes('download') || low.includes('parse')) {
      return 'Loading Bengaluru Map Data...'
    }
    if (low.includes('index') || low.includes('chunk')) return 'Building Bengaluru Streets...'
    if (low.includes('ready') || progress >= 95) return 'Initialising Game...'
    return rawStage
  }
  if (progress < 35) return 'Loading Bengaluru...'
  if (progress < 65) return 'Loading Vehicles...'
  if (progress < 90) return 'Preparing Traffic...'
  return 'Initialising Game...'
}

export function LoadingScreen({
  progress,
  stage,
  error,
  onRetry,
}: {
  progress: number
  stage: string
  error: string | null
  onRetry: () => void
}) {
  const clamped = Math.max(4, Math.min(100, Math.round(progress)))
  const statusText = mapStageLabel(stage, clamped)

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col items-center justify-between overflow-hidden bg-slate-950 text-white"
      role="status"
      aria-live="polite"
      aria-label="Loading Rapid Taxi Simulator"
    >
      {/* Full-bleed Bengaluru street backdrop */}
      <img
        src={splashBg}
        alt="Bengaluru street with auto-rickshaw, taxi and motorcycle"
        className="absolute inset-0 h-full w-full object-cover opacity-55 transition-transform duration-[4000ms] ease-out scale-105"
      />
      {/* Cinematic readability gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/75" />

      {/* Top badge */}
      <div className="relative z-10 mt-8 px-4 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-slate-950/70 px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-amber-300 backdrop-blur-sm">
          Real-Scale OpenStreetMap · Bengaluru
        </span>
      </div>

      {/* Center Logo & Title */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <div className="mb-4 h-24 w-24 overflow-hidden rounded-3xl border-2 border-amber-400/70 bg-slate-900 shadow-2xl shadow-amber-500/25 sm:h-28 sm:w-28">
          <img
            src={appLogo}
            alt="Rapid Taxi Simulator Logo"
            className="h-full w-full object-cover"
          />
        </div>
        <h1 className="text-3xl font-black tracking-tight text-white drop-shadow-lg sm:text-5xl">
          Rapid <span className="text-amber-400">Taxi</span> Simulator
        </h1>
        <p className="mt-2 max-w-md text-xs font-medium text-emerald-100/90 sm:text-sm">
          MG Road · Brigade Road · Residency Road · Richmond Circle · Ulsoor Lake
        </p>
      </div>

      {/* Bottom Progress Card or Error Recovery */}
      <div className="relative z-10 mb-10 w-full max-w-lg px-6">
        {error ? (
          <div className="rounded-2xl border border-rose-500/50 bg-slate-950/90 p-5 text-center shadow-2xl backdrop-blur-md">
            <p className="text-sm font-bold text-rose-200">Unable to load Bengaluru map assets</p>
            <p className="mt-1 text-xs text-rose-300/90">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 w-full min-h-[44px] rounded-xl bg-amber-400 px-5 text-sm font-black text-slate-950 transition hover:bg-amber-300"
            >
              Retry Loading Game
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/15 bg-slate-950/80 p-4 shadow-2xl backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-semibold text-emerald-100">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" />
                {statusText}
              </span>
              <span className="font-mono text-sm font-black text-amber-300 tabular-nums">{clamped}%</span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-300 to-amber-400 transition-all duration-300 ease-out"
                style={{ width: `${clamped}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-300">
              <span>Assets cached offline for fast restarts</span>
              <span>© OpenStreetMap</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
