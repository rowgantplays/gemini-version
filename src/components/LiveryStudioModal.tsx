import React, { useState } from 'react';
import {
  BUILDING_STYLE_PRESETS,
  type BuildingLivery,
  type BuildingStylePreset,
  LIVERY_SWATCHES,
  VEHICLE_LIVERY_PRESETS,
  type VehicleLivery,
  type VehicleLiveryPreset,
  type VehicleStripeStyle,
  sanitizeBuildingLivery,
  sanitizeVehicleLivery,
} from '../modules/liveries';

interface LiveryStudioModalProps {
  mode: 'vehicle' | 'building';
  targetId: string;
  targetLabel: string;
  initialVehicle?: VehicleLivery;
  initialBuilding?: BuildingLivery;
  onSaveVehicle?: (id: string, livery: VehicleLivery) => void;
  onSaveBuilding?: (id: string, livery: BuildingLivery) => void;
  onClose: () => void;
}

const STRIPE_OPTIONS: Array<{ id: VehicleStripeStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'racing', label: 'Racing' },
  { id: 'twin', label: 'Twin Line' },
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'sideband', label: 'Side Band' },
];

export const LiveryStudioModal: React.FC<LiveryStudioModalProps> = ({
  mode,
  targetId,
  targetLabel,
  initialVehicle,
  initialBuilding,
  onSaveVehicle,
  onSaveBuilding,
  onClose,
}) => {
  const [veh, setVeh] = useState<VehicleLivery>(() => sanitizeVehicleLivery(initialVehicle));
  const [bld, setBld] = useState<BuildingLivery>(() => sanitizeBuildingLivery(initialBuilding));

  const swatchRow = (label: string, value: string, onPick: (hex: string) => void) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-300">
        <span>{label}</span>
        <span className="font-mono text-amber-300">{value}</span>
      </div>
      <div className="grid grid-cols-9 gap-1.5">
        {LIVERY_SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onPick(hex)}
            className={`h-6 w-full rounded border transition-transform ${
              value.toLowerCase() === hex.toLowerCase()
                ? 'scale-110 border-white ring-2 ring-amber-400'
                : 'border-white/20 hover:scale-105'
            }`}
            style={{ backgroundColor: hex }}
            aria-label={`${label} ${hex}`}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-slate-950 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-amber-500/20 to-slate-900 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold tracking-wide text-amber-300">
              {mode === 'vehicle' ? 'Vehicle Livery Studio' : 'Building Livery & Signage'}
            </h2>
            <p className="text-xs text-slate-300">{targetLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/15"
          >
            Close
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {mode === 'vehicle' ? (
            <>
              {/* Live visual preview swatch */}
              <div className="relative flex h-24 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-slate-900">
                <div className="relative h-14 w-56 overflow-hidden rounded-lg border border-black/40 shadow-lg" style={{ backgroundColor: veh.primaryColor }}>
                  <div className="absolute bottom-0 left-0 right-0 h-5" style={{ backgroundColor: veh.secondaryColor }} />
                  {veh.stripeStyle === 'racing' && (
                    <div className="absolute inset-y-0 left-1/2 w-5 -translate-x-1/2" style={{ backgroundColor: veh.stripeColor }} />
                  )}
                  {veh.stripeStyle === 'twin' && (
                    <>
                      <div className="absolute left-0 right-0 top-3 h-1.5" style={{ backgroundColor: veh.stripeColor }} />
                      <div className="absolute left-0 right-0 top-6 h-1.5" style={{ backgroundColor: veh.stripeColor }} />
                    </>
                  )}
                  {veh.stripeStyle === 'sideband' && (
                    <div className="absolute left-0 right-0 top-1/2 h-3 -translate-y-1/2" style={{ backgroundColor: veh.stripeColor }} />
                  )}
                  {veh.stripeStyle === 'diagonal' && (
                    <div
                      className="absolute -inset-y-4 left-12 w-8 rotate-25"
                      style={{ backgroundColor: veh.stripeColor }}
                    />
                  )}
                  {veh.decalText && (
                    <span className="absolute inset-x-0 top-2 text-center text-[11px] font-black tracking-widest text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                      {veh.decalText}
                    </span>
                  )}
                </div>
                {veh.roofSign && (
                  <span className="absolute top-2 rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
                    {veh.decalText || veh.preset.toUpperCase()}
                  </span>
                )}
              </div>

              {/* Presets */}
              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-slate-300">Livery Preset</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {(Object.keys(VEHICLE_LIVERY_PRESETS) as VehicleLiveryPreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setVeh({ ...VEHICLE_LIVERY_PRESETS[p], updatedAt: Date.now() })}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize transition ${
                        veh.preset === p
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {swatchRow('Primary Paint', veh.primaryColor, (c) => setVeh({ ...veh, primaryColor: c, preset: 'custom' }))}
              {swatchRow('Lower / Two-Tone', veh.secondaryColor, (c) => setVeh({ ...veh, secondaryColor: c, preset: 'custom' }))}
              {swatchRow('Stripe / Accent', veh.stripeColor, (c) => setVeh({ ...veh, stripeColor: c, preset: 'custom' }))}

              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-slate-300">Stripe / Decal Style</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {STRIPE_OPTIONS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setVeh({ ...veh, stripeStyle: s.id, preset: 'custom' })}
                      className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                        veh.stripeStyle === s.id
                          ? 'border-sky-400 bg-sky-400/20 text-sky-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="col-span-2 space-y-1">
                  <span className="text-[11px] uppercase tracking-wider text-slate-300">Side Decal / Name</span>
                  <input
                    type="text"
                    maxLength={20}
                    value={veh.decalText}
                    onChange={(e) => setVeh({ ...veh, decalText: e.target.value.toUpperCase() })}
                    placeholder="e.g. BLR EXPRESS"
                    className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-amber-400"
                  />
                </label>
                <label className="flex flex-col items-start justify-end gap-1 pb-1">
                  <span className="text-[11px] uppercase tracking-wider text-slate-300">Roof Sign</span>
                  <button
                    type="button"
                    onClick={() => setVeh({ ...veh, roofSign: !veh.roofSign })}
                    className={`w-full rounded-lg border px-3 py-1.5 text-xs font-bold ${
                      veh.roofSign
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-white/15 bg-white/5 text-slate-400'
                    }`}
                  >
                    {veh.roofSign ? 'ON' : 'OFF'}
                  </button>
                </label>
              </div>
            </>
          ) : (
            <>
              {/* Live building preview */}
              <div className="relative flex h-24 items-end justify-center overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-sky-900/50 to-slate-900 pt-3">
                <div className="relative flex h-20 w-44 flex-col items-center justify-end rounded-t-md border border-black/40 shadow-lg" style={{ backgroundColor: bld.wallColor }}>
                  <div className="absolute -top-2 inset-x-0 h-3 rounded-t-md" style={{ backgroundColor: bld.roofColor }} />
                  <div className="absolute top-2 inset-x-0 h-2" style={{ backgroundColor: bld.stripeColor }} />
                  {bld.signageText && (
                    <div
                      className="mb-1.5 max-w-[90%] truncate rounded px-2 py-0.5 text-[10px] font-black tracking-wide text-white shadow"
                      style={{ backgroundColor: bld.trimColor === '#f3e5cc' ? '#7c2d12' : '#0f172a', border: `1px solid ${bld.trimColor}` }}
                    >
                      {bld.signageText}
                    </div>
                  )}
                  <div className="mb-2 flex gap-2">
                    <div className="h-5 w-6 rounded-sm border border-black/30" style={{ backgroundColor: bld.windowTint }} />
                    <div className="h-5 w-6 rounded-sm border border-black/30" style={{ backgroundColor: bld.windowTint }} />
                    <div className="h-5 w-6 rounded-sm border border-black/30" style={{ backgroundColor: bld.windowTint }} />
                  </div>
                </div>
              </div>

              {/* Building style presets */}
              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-slate-300">Building Style Preset</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(BUILDING_STYLE_PRESETS) as BuildingStylePreset[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setBld({ ...BUILDING_STYLE_PRESETS[s], signageText: bld.signageText, updatedAt: Date.now() })}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize transition ${
                        bld.style === s
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {swatchRow('Exterior Wall Color', bld.wallColor, (c) => setBld({ ...bld, wallColor: c }))}
              {swatchRow('Roof Color', bld.roofColor, (c) => setBld({ ...bld, roofColor: c }))}
              {swatchRow('Decorative Fascia Stripe', bld.stripeColor, (c) => setBld({ ...bld, stripeColor: c }))}
              {swatchRow('Window / Door Tint', bld.windowTint, (c) => setBld({ ...bld, windowTint: c }))}

              <label className="block space-y-1">
                <span className="text-[11px] uppercase tracking-wider text-slate-300">Signage / Shop / Company Name</span>
                <input
                  type="text"
                  maxLength={26}
                  value={bld.signageText}
                  onChange={(e) => setBld({ ...bld, signageText: e.target.value })}
                  placeholder="e.g. Kaveri Coffee House"
                  className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-amber-400"
                />
              </label>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-slate-900/90 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === 'vehicle' && onSaveVehicle) {
                onSaveVehicle(targetId, { ...veh, updatedAt: Date.now() });
              } else if (mode === 'building' && onSaveBuilding) {
                onSaveBuilding(targetId, { ...bld, updatedAt: Date.now() });
              }
              onClose();
            }}
            className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 shadow hover:bg-amber-300"
          >
            Save Livery
          </button>
        </div>
      </div>
    </div>
  );
};
