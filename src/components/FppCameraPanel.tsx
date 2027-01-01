import { useEffect, useState } from 'react'
import {
  FPP_SLIDER_LIMITS,
  getFppVehicleKey,
  loadFppCameraSettings,
  resetFppCameraProfile,
  subscribeFppCameraSettings,
  updateFppCameraProfile,
  type FppCameraSettingsMap,
  type FppVehicleKey,
  type FppViewMode,
} from '../modules/fppCameraSettings'

function SliderRow({
  label,
  valueText,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  valueText: string
  value: number
  min: number
  max: number
  step: number
  onChange: (val: number) => void
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px] font-semibold">
        <span className="text-slate-200">{label}</span>
        <span className="tabular-nums text-amber-300">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer accent-amber-400"
      />
    </label>
  )
}

export function FppCameraSettingsPanel({
  initialVehicleId = 'auto2',
  initialViewMode = 'driver',
  compact = false,
}: {
  initialVehicleId?: string
  initialViewMode?: FppViewMode
  compact?: boolean
}) {
  const [all, setAll] = useState<FppCameraSettingsMap>(() => loadFppCameraSettings())
  const [vehKey, setVehKey] = useState<FppVehicleKey>(() => getFppVehicleKey(initialVehicleId))
  const [viewMode, setViewMode] = useState<FppViewMode>(initialViewMode)

  useEffect(() => {
    setVehKey(getFppVehicleKey(initialVehicleId))
  }, [initialVehicleId])

  useEffect(() => {
    setViewMode(initialViewMode)
  }, [initialViewMode])

  useEffect(() => {
    return subscribeFppCameraSettings((next) => setAll(next))
  }, [])

  const profile = all[vehKey][viewMode]
  const setField = (field: keyof typeof profile, val: number) => {
    updateFppCameraProfile(vehKey, viewMode, { [field]: val })
  }

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Vehicle selector (Auto 1 / Auto 2 / Other) */}
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            ['auto', 'Auto 1'],
            ['auto2', 'Auto 2'],
            ['other', 'Other'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setVehKey(k)}
            className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              vehKey === k ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-100 hover:bg-white/20'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* View selector (Driver FPP / Passenger FPP) */}
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            ['driver', 'Driver FPP'],
            ['passenger', 'Passenger FPP'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => setViewMode(m)}
            className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              viewMode === m ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-slate-100 hover:bg-white/20'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Live adjustment sliders */}
      <div className={compact ? 'grid grid-cols-2 gap-x-3 gap-y-2' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
        <SliderRow
          label="Height"
          valueText={`${profile.height >= 0 ? '+' : ''}${Math.round(profile.height * 100)} cm`}
          value={profile.height}
          min={FPP_SLIDER_LIMITS.height.min}
          max={FPP_SLIDER_LIMITS.height.max}
          step={FPP_SLIDER_LIMITS.height.step}
          onChange={(v) => setField('height', v)}
        />
        <SliderRow
          label="Fwd / Back"
          valueText={`${profile.forward >= 0 ? '+' : ''}${Math.round(profile.forward * 100)} cm`}
          value={profile.forward}
          min={FPP_SLIDER_LIMITS.forward.min}
          max={FPP_SLIDER_LIMITS.forward.max}
          step={FPP_SLIDER_LIMITS.forward.step}
          onChange={(v) => setField('forward', v)}
        />
        <SliderRow
          label="Left / Right"
          valueText={`${profile.side >= 0 ? '+' : ''}${Math.round(profile.side * 100)} cm`}
          value={profile.side}
          min={FPP_SLIDER_LIMITS.side.min}
          max={FPP_SLIDER_LIMITS.side.max}
          step={FPP_SLIDER_LIMITS.side.step}
          onChange={(v) => setField('side', v)}
        />
        <SliderRow
          label="Pitch Angle"
          valueText={`${profile.pitchDeg >= 0 ? '+' : ''}${profile.pitchDeg.toFixed(1)}°`}
          value={profile.pitchDeg}
          min={FPP_SLIDER_LIMITS.pitchDeg.min}
          max={FPP_SLIDER_LIMITS.pitchDeg.max}
          step={FPP_SLIDER_LIMITS.pitchDeg.step}
          onChange={(v) => setField('pitchDeg', v)}
        />
        <SliderRow
          label="FOV"
          valueText={`${Math.round(profile.fov)}°`}
          value={profile.fov}
          min={FPP_SLIDER_LIMITS.fov.min}
          max={FPP_SLIDER_LIMITS.fov.max}
          step={FPP_SLIDER_LIMITS.fov.step}
          onChange={(v) => setField('fov', v)}
        />
        <SliderRow
          label="Zoom"
          valueText={`${profile.zoom.toFixed(2)}×`}
          value={profile.zoom}
          min={FPP_SLIDER_LIMITS.zoom.min}
          max={FPP_SLIDER_LIMITS.zoom.max}
          step={FPP_SLIDER_LIMITS.zoom.step}
          onChange={(v) => setField('zoom', v)}
        />
      </div>

      <div className="flex items-center justify-between pt-0.5">
        <span className="text-[10px] text-slate-400">Saved locally · Live preview active</span>
        <button
          type="button"
          onClick={() => resetFppCameraProfile(vehKey, viewMode)}
          className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-white/20"
        >
          Reset to Default
        </button>
      </div>
    </div>
  )
}

/** Compact collapsible live adjuster drawer shown over the driving view in Driver/Passenger FPP. */
export function FppCameraLiveDrawer({
  vehicleId,
  viewMode,
  visible,
}: {
  vehicleId: string
  viewMode: FppViewMode
  visible: boolean
}) {
  const [open, setOpen] = useState(false)
  if (!visible) return null

  return (
    <div
      className="pointer-events-auto fixed bottom-24 left-1/2 z-40 w-[min(94vw,420px)] -translate-x-1/2 sm:bottom-5"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="rounded-t-lg border border-b-0 border-white/20 bg-slate-950/90 px-3 py-1 text-[11px] font-bold text-amber-300 shadow"
        >
          {open ? '▾ Hide FPP Cam Settings' : '▴ Adjust FPP Cam'}
        </button>
      </div>
      {open && (
        <div className="max-h-[62vh] overflow-y-auto rounded-xl border border-amber-400/35 bg-slate-950/90 p-3 text-white shadow-2xl">
          <FppCameraSettingsPanel
            initialVehicleId={vehicleId}
            initialViewMode={viewMode}
            compact
          />
        </div>
      )}
    </div>
  )
}
