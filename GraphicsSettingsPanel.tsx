import {
  PRESET_NAMES,
  TRAFFIC_DENSITY_COUNTS,
  TRAFFIC_DENSITY_PRESETS,
  applyPresetKeepPerf,
  detectGpuInfo,
  getTrafficDensityPreset,
  type FpsTarget,
  type GraphicsSettings,
  type LightingQuality,
  type ReflectionQuality,
  type TextureQuality,
} from './graphicsSettings'

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.currentTarget.blur()
        onClick()
      }}
      className={`rounded-md px-2 py-1 text-[11px] font-bold transition ${
        active
          ? 'bg-amber-400 text-black shadow'
          : 'bg-white/10 text-emerald-50 hover:bg-white/20'
      }`}
    >
      {children}
    </button>
  )
}

export function GraphicsSettingsPanel({
  settings,
  onChange,
  compact = false,
}: {
  settings: GraphicsSettings
  onChange: (next: GraphicsSettings) => void
  compact?: boolean
}) {
  const gpu = detectGpuInfo()
  const patch = <K extends keyof GraphicsSettings>(key: K, value: GraphicsSettings[K]) => {
    onChange({ ...settings, [key]: value, preset: 'Custom' })
  }

  return (
    <div className={`space-y-2.5 text-left text-xs text-white ${compact ? '' : 'rounded-xl border border-white/15 bg-black/30 p-3'}`}>
      {/* Presets + GPU Auto-Detect */}
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-amber-300">
            Graphics Preset ({settings.preset})
          </span>
          <button
            type="button"
            onClick={() => onChange(applyPresetKeepPerf(gpu.recommended, settings))}
            className="rounded bg-emerald-800 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-emerald-700"
          >
            Auto: {gpu.recommended}
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {PRESET_NAMES.map((p) => (
            <Pill key={p} active={settings.preset === p} onClick={() => onChange(applyPresetKeepPerf(p, settings))}>
              {p}
            </Pill>
          ))}
        </div>
        <div className="mt-1 truncate text-[10px] text-emerald-100/70">GPU: {gpu.name}</div>
      </div>

      {/* Texture Quality & Reflections */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Texture Quality</div>
          <div className="grid grid-cols-3 gap-1">
            {(['Low', 'Medium', 'High'] as TextureQuality[]).map((q) => (
              <Pill key={q} active={settings.textureQuality === q} onClick={() => patch('textureQuality', q)}>
                {q[0]}
              </Pill>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Lighting</div>
          <div className="grid grid-cols-3 gap-1">
            {(['Basic', 'Standard', 'Enhanced'] as LightingQuality[]).map((l) => (
              <Pill key={l} active={settings.lightingQuality === l} onClick={() => patch('lightingQuality', l)}>
                {l.slice(0, 3)}
              </Pill>
            ))}
          </div>
        </div>
      </div>

      {/* Reflections (EnvMap + Mirrors + Wet Roads) */}
      <div>
        <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Reflections &amp; Mirrors</div>
        <div className="grid grid-cols-4 gap-1">
          {(['Off', 'Low', 'Medium', 'High'] as ReflectionQuality[]).map((r) => (
            <Pill key={r} active={settings.reflectionQuality === r} onClick={() => patch('reflectionQuality', r)}>
              {r}
            </Pill>
          ))}
        </div>
      </div>

      {/* Shadow Resolution & Distance */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Shadow Res</div>
          <div className="grid grid-cols-4 gap-1">
            {([0, 512, 1024, 2048] as const).map((sz) => (
              <Pill key={sz} active={settings.shadowResolution === sz} onClick={() => patch('shadowResolution', sz)}>
                {sz === 0 ? 'Off' : sz === 2048 ? '2K' : sz}
              </Pill>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Shadow Dist</div>
          <div className="grid grid-cols-4 gap-1">
            {([45, 85, 130, 185] as const).map((d) => (
              <Pill key={d} active={settings.shadowDistance === d} onClick={() => patch('shadowDistance', d)}>
                {d}
              </Pill>
            ))}
          </div>
        </div>
      </div>

      {/* View Distance & Render Scale */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase text-white/80">View Distance</div>
          <div className="grid grid-cols-4 gap-1">
            {([320, 650, 1200, 2400] as const).map((v) => (
              <Pill key={v} active={settings.viewDistance === v} onClick={() => patch('viewDistance', v)}>
                {v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}
              </Pill>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Render Scale</div>
          <div className="grid grid-cols-5 gap-0.5">
            {([0.65, 0.8, 1.0, 1.25, 1.5] as const).map((rs) => (
              <Pill key={rs} active={settings.renderScale === rs} onClick={() => patch('renderScale', rs)}>
                {Math.round(rs * 100)}
              </Pill>
            ))}
          </div>
        </div>
      </div>

      {/* FPS Limit */}
      <div>
        <div className="mb-1 text-[10px] font-bold uppercase text-white/80">FPS Limit</div>
        <div className="grid grid-cols-4 gap-1">
          {([30, 60, 120] as FpsTarget[]).map((fps) => (
            <Pill key={fps} active={settings.fpsTarget === fps} onClick={() => patch('fpsTarget', fps)}>
              {fps} FPS
            </Pill>
          ))}
          <Pill active={settings.autoQuality} onClick={() => onChange({ ...settings, autoQuality: !settings.autoQuality })}>
            Auto
          </Pill>
        </div>
      </div>

      {/* Density Sliders: Vegetation, Traffic, Pedestrians */}
      <div className="space-y-1.5">
        <label className="block">
          <div className="flex justify-between text-[10px] font-semibold">
            <span>Vegetation Density</span>
            <span className="text-amber-300">{Math.round(settings.vegetationDensity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.35}
            max={1}
            step={0.05}
            value={settings.vegetationDensity}
            onChange={(e) => patch('vegetationDensity', Number(e.target.value))}
            className="h-1.5 w-full accent-amber-400"
          />
        </label>
        <div>
          <div className="mb-1 flex justify-between text-[10px] font-semibold">
            <span>Traffic Density</span>
            <span className="text-amber-300">{getTrafficDensityPreset(settings.trafficDensity)} ({settings.trafficDensity})</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {TRAFFIC_DENSITY_PRESETS.map((tp) => {
              const cnt = TRAFFIC_DENSITY_COUNTS[tp]
              return (
                <Pill
                  key={tp}
                  active={settings.trafficDensity === cnt}
                  onClick={() => patch('trafficDensity', cnt)}
                >
                  {tp === 'Very Low' ? 'V.Low' : tp} ({cnt})
                </Pill>
              )
            })}
          </div>
        </div>
        <label className="block">
          <div className="flex justify-between text-[10px] font-semibold">
            <span>Pedestrian Density</span>
            <span className="text-amber-300">{settings.pedestrianDensity} people</span>
          </div>
          <input
            type="range"
            min={0}
            max={32}
            step={4}
            value={Math.min(32, settings.pedestrianDensity)}
            onChange={(e) => patch('pedestrianDensity', Number(e.target.value))}
            className="h-1.5 w-full accent-amber-400"
          />
        </label>
        <div className="text-[10px] text-emerald-100/65">
          Distance LOD auto-scales vehicle wheels, lights &amp; NPC animation detail for smooth Android/desktop FPS.
        </div>
      </div>

      {/* Physics Quality (Suspension sub-steps) */}
      <div>
        <div className="mb-1 text-[10px] font-bold uppercase text-white/80">Physics &amp; Suspension</div>
        <div className="grid grid-cols-4 gap-1">
          {PRESET_NAMES.map((pq) => (
            <Pill
              key={pq}
              active={settings.physicsQuality === pq}
              onClick={() => patch('physicsQuality', pq)}
            >
              {pq}
            </Pill>
          ))}
        </div>
      </div>

      {/* Camera Sensitivity & FPP Shake Intensity */}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <div className="flex justify-between text-[10px] font-semibold">
            <span>Cam Sensitivity</span>
            <span className="text-amber-300">{settings.cameraSensitivity.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.4}
            max={2.0}
            step={0.1}
            value={settings.cameraSensitivity}
            onChange={(e) => patch('cameraSensitivity', Number(e.target.value))}
            className="h-1.5 w-full accent-amber-400"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-[10px] font-semibold">
            <span>FPP Shake</span>
            <span className="text-amber-300">{Math.round(settings.cameraShake * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.cameraShake}
            onChange={(e) => patch('cameraShake', Number(e.target.value))}
            className="h-1.5 w-full accent-amber-400"
          />
        </label>
      </div>

      {/* Collision Realism & Accident Damage */}
      <div className="space-y-1.5 border-t border-white/10 pt-2">
        <div className="text-[10px] font-bold uppercase text-amber-300">Collision &amp; Accident Physics</div>
        <div className="grid grid-cols-3 gap-1">
          {(['Arcade', 'Standard', 'Realistic'] as const).map((mode) => (
            <Pill
              key={mode}
              active={settings.collisionRealism === mode}
              onClick={() => patch('collisionRealism', mode)}
            >
              {mode}
            </Pill>
          ))}
        </div>
        <label className="block">
          <div className="flex justify-between text-[10px] font-semibold">
            <span>Accident Damage</span>
            <span className="text-amber-300">{Math.round(settings.accidentDamage * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.1}
            value={settings.accidentDamage}
            onChange={(e) => patch('accidentDamage', Number(e.target.value))}
            className="h-1.5 w-full accent-amber-400"
          />
        </label>
      </div>

      {/* Toggles: Anti-aliasing, Ambient Occlusion, Perf Overlay, Collision Debug */}
      <div className="grid grid-cols-4 gap-1 pt-0.5">
        <Pill active={settings.antialias} onClick={() => patch('antialias', !settings.antialias)}>
          AA: {settings.antialias ? 'On' : 'Off'}
        </Pill>
        <Pill active={settings.ambientOcclusion} onClick={() => patch('ambientOcclusion', !settings.ambientOcclusion)}>
          AO: {settings.ambientOcclusion ? 'On' : 'Off'}
        </Pill>
        <Pill
          active={settings.showPerfOverlay}
          onClick={() => onChange({ ...settings, showPerfOverlay: !settings.showPerfOverlay })}
        >
          FPS HUD
        </Pill>
        <Pill
          active={settings.debugCollisions}
          onClick={() => onChange({ ...settings, debugCollisions: !settings.debugCollisions })}
        >
          Hitbox
        </Pill>
      </div>
    </div>
  )
}
