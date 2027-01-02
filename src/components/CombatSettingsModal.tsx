import React from 'react'
import {
  DEFAULT_COMBAT_SETTINGS,
  type CombatSettings,
} from '../modules/combatSettings'

interface CombatSettingsModalProps {
  settings: CombatSettings
  onChange: (next: CombatSettings) => void
  onClose: () => void
  onOpenControlEditor?: () => void
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  onChange: (v: number) => void
}) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-200">{label}</span>
        <span className="font-black text-amber-300">
          {value.toFixed(step < 0.1 ? 2 : 1)}{suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-2 w-full cursor-pointer accent-amber-400"
      />
    </label>
  )
}

export const CombatSettingsModal: React.FC<CombatSettingsModalProps> = ({
  settings,
  onChange,
  onClose,
  onOpenControlEditor,
}) => {
  const update = <K extends keyof CombatSettings>(key: K, val: CombatSettings[K]) => {
    onChange({ ...settings, [key]: val })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/20 bg-slate-950/95 p-4 text-white shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
          <div>
            <h2 className="text-base font-black tracking-wide text-amber-300">
              Combat & Camera Settings
            </h2>
            <p className="text-[11px] text-slate-400">
              Saved automatically for mobile & desktop
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-black text-white hover:bg-white/20"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3.5">
          {onOpenControlEditor && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/55 bg-gradient-to-r from-amber-500/20 via-amber-400/10 to-slate-900/70 p-3 shadow">
              <div className="min-w-0">
                <div className="text-xs font-black tracking-wide text-amber-300">
                  Edit Controls (HUD Layout)
                </div>
                <p className="mt-0.5 text-[10.5px] leading-snug text-slate-200/90">
                  Move, resize &amp; adjust transparency for On-Foot, Combat, Vehicle &amp; Global HUD buttons.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenControlEditor}
                className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 shadow hover:bg-amber-300 active:scale-95"
              >
                Edit Controls
              </button>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-3">
            <div className="text-[10px] font-black uppercase tracking-widest text-sky-300">
              Camera & Sensitivity
            </div>
            <SliderRow
              label="Camera Look Sensitivity"
              value={settings.cameraSensitivity}
              min={0.35}
              max={2.2}
              step={0.05}
              suffix="x"
              onChange={(v) => update('cameraSensitivity', v)}
            />
            <SliderRow
              label="Aim (Shoulder) Sensitivity"
              value={settings.aimSensitivity}
              min={0.25}
              max={1.8}
              step={0.05}
              suffix="x"
              onChange={(v) => update('aimSensitivity', v)}
            />
            <SliderRow
              label="ADS / Scope Sensitivity"
              value={settings.adsSensitivity}
              min={0.2}
              max={1.6}
              step={0.05}
              suffix="x"
              onChange={(v) => update('adsSensitivity', v)}
            />
            <SliderRow
              label="Follow Camera Distance"
              value={settings.cameraDistance}
              min={3.6}
              max={7.5}
              step={0.1}
              suffix="m"
              onChange={(v) => update('cameraDistance', v)}
            />
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="font-semibold text-slate-200">Over-Shoulder Offset</span>
              <button
                type="button"
                onClick={() => update('shoulderOffset', !settings.shoulderOffset)}
                className={`rounded-lg border px-3 py-1 text-[11px] font-black ${
                  settings.shoulderOffset
                    ? 'border-emerald-300 bg-emerald-500 text-black'
                    : 'border-white/20 bg-slate-900 text-slate-300'
                }`}
              >
                {settings.shoulderOffset ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-3">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              Mobile Combat HUD
            </div>
            <SliderRow
              label="Button Size"
              value={settings.buttonSize}
              min={0.75}
              max={1.35}
              step={0.05}
              suffix="x"
              onChange={(v) => update('buttonSize', v)}
            />
            <SliderRow
              label="Button Opacity"
              value={settings.buttonOpacity}
              min={0.45}
              max={1.0}
              step={0.05}
              onChange={(v) => update('buttonOpacity', v)}
            />
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="font-semibold text-slate-200">Fire Button Side</span>
              <div className="flex gap-1.5">
                {(['right', 'left'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => update('fireButtonSide', side)}
                    className={`rounded-lg border px-3 py-1 text-[11px] font-black uppercase ${
                      settings.fireButtonSide === side
                        ? 'border-amber-300 bg-amber-400 text-black'
                        : 'border-white/20 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-3">
            <div className="text-[10px] font-black uppercase tracking-widest text-rose-300">
              Aiming & Gyroscope
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">Gentle Aim Assist</span>
              <button
                type="button"
                onClick={() => update('aimAssist', !settings.aimAssist)}
                className={`rounded-lg border px-3 py-1 text-[11px] font-black ${
                  settings.aimAssist
                    ? 'border-emerald-300 bg-emerald-500 text-black'
                    : 'border-white/20 bg-slate-900 text-slate-300'
                }`}
              >
                {settings.aimAssist ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">Gyroscope Aiming (Mobile)</span>
              <button
                type="button"
                onClick={() => update('gyroEnabled', !settings.gyroEnabled)}
                className={`rounded-lg border px-3 py-1 text-[11px] font-black ${
                  settings.gyroEnabled
                    ? 'border-emerald-300 bg-emerald-500 text-black'
                    : 'border-white/20 bg-slate-900 text-slate-300'
                }`}
              >
                {settings.gyroEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {settings.gyroEnabled && (
              <SliderRow
                label="Gyroscope Sensitivity"
                value={settings.gyroSensitivity}
                min={0.2}
                max={2.5}
                step={0.05}
                suffix="x"
                onChange={(v) => update('gyroSensitivity', v)}
              />
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_COMBAT_SETTINGS })}
            className="rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-amber-400 px-5 py-2 text-xs font-black text-black shadow hover:bg-amber-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
