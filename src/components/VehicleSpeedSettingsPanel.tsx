import {
  DEFAULT_VEHICLE_STATE,
  VEHICLE_CATALOG,
  type GarageSave,
  type VehicleDef,
} from '../../catalog'
import {
  MAX_VEHICLE_SPEED_KMH,
  MIN_VEHICLE_SPEED_KMH,
  getDefaultVehicleSpeedKmh,
  getEffectiveVehicleSpeedKmh,
  stepVehicleSpeedKmh,
} from '../modules/vehicleSpeedSettings'

export function VehicleSpeedSettingsPanel({
  garage,
  onSetSpeed,
  onResetSpeed,
}: {
  garage: GarageSave
  onSetSpeed: (vehicleId: string, speedKmh: number) => void
  onResetSpeed: (vehicleId: string) => void
}) {
  const ownedDefs: VehicleDef[] = VEHICLE_CATALOG.filter((v) => garage.owned.includes(v.id))
  const list = ownedDefs.length > 0 ? ownedDefs : [VEHICLE_CATALOG[0]]

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-300">
        Customize the maximum speed limit (20–350 km/h) individually for every owned vehicle. Your choice is saved and enforced in real driving physics.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {list.map((def) => {
          const st = garage.states[def.id] ?? DEFAULT_VEHICLE_STATE
          const defaultKmh = getDefaultVehicleSpeedKmh(def, st.engineLv)
          const currentKmh = getEffectiveVehicleSpeedKmh(def, st)
          const isCustom = typeof st.maxSpeedKmh === 'number' && currentKmh !== defaultKmh

          return (
            <div
              key={def.id}
              className="rounded-xl border border-white/10 bg-slate-900/75 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-9 w-9 shrink-0 rounded-lg border border-white/20"
                    style={{ backgroundColor: def.defaultColor }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">{def.name}</div>
                    <div className="text-[11px] text-slate-400">
                      Default: <strong className="text-slate-200">{defaultKmh} km/h</strong>
                      {isCustom ? ' · Custom' : ''}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-mono text-lg font-black text-amber-300 tabular-nums">
                    {currentKmh}
                  </span>
                  <span className="ml-1 text-[10px] font-bold text-slate-300">km/h</span>
                </div>
              </div>

              <div>
                <input
                  type="range"
                  min={MIN_VEHICLE_SPEED_KMH}
                  max={MAX_VEHICLE_SPEED_KMH}
                  step={1}
                  aria-label={`${def.name} max speed in km/h`}
                  value={currentKmh}
                  onChange={(e) => onSetSpeed(def.id, Number(e.target.value))}
                  className="h-2.5 w-full accent-amber-400 cursor-pointer"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400 tabular-nums">
                  <span>{MIN_VEHICLE_SPEED_KMH} km/h</span>
                  <span>{MAX_VEHICLE_SPEED_KMH} km/h</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSetSpeed(def.id, stepVehicleSpeedKmh(currentKmh, -10))}
                    className="min-h-[34px] rounded-lg bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    −10
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetSpeed(def.id, stepVehicleSpeedKmh(currentKmh, -1))}
                    className="min-h-[34px] rounded-lg bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetSpeed(def.id, stepVehicleSpeedKmh(currentKmh, 1))}
                    className="min-h-[34px] rounded-lg bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetSpeed(def.id, stepVehicleSpeedKmh(currentKmh, 10))}
                    className="min-h-[34px] rounded-lg bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    +10
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onResetSpeed(def.id)}
                  className="min-h-[34px] rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                >
                  Reset Default
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
