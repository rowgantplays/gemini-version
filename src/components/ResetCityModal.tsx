import React, { useState } from 'react';

export interface ResetDistrictOption {
  id: string;
  label: string;
  desc: string;
}

export const RESET_DISTRICT_OPTIONS: ResetDistrictOption[] = [
  { id: 'yelahanka', label: 'Yelahanka (North)', desc: 'Outer north zone & northern plots' },
  { id: 'indiranagar', label: 'Indiranagar (East)', desc: 'Central-east commercial corridor' },
  { id: 'whitefield', label: 'Whitefield (Far East)', desc: 'East tech park & industrial plots' },
  { id: 'jayanagar', label: 'Jayanagar (South)', desc: 'South residential & market blocks' },
  { id: 'electronic_city', label: 'Electronic City (SW)', desc: 'South-west hub & outskirts' },
];

interface ResetCityModalProps {
  emptyCityMode: boolean;
  resetDistricts: string[];
  hasBackup: boolean;
  backupTimestamp: number | null;
  onResetAll: () => void;
  onResetDistrict: (districtId: string) => void;
  onRestoreBackup: () => void;
  onRestoreDefaultCity: () => void;
  onClose: () => void;
}

export const ResetCityModal: React.FC<ResetCityModalProps> = ({
  emptyCityMode,
  resetDistricts,
  hasBackup,
  backupTimestamp,
  onResetAll,
  onResetDistrict,
  onRestoreBackup,
  onRestoreDefaultCity,
  onClose,
}) => {
  const [scope, setScope] = useState<'all' | 'district'>('all');
  const [districtId, setDistrictId] = useState<string>('indiranagar');
  const [confirmText, setConfirmText] = useState('');

  const canResetAll = confirmText.trim().toUpperCase() === 'RESET';

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-500/40 bg-slate-950 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-rose-950/50 px-5 py-3.5">
          <div>
            <h2 className="text-base font-black tracking-wide text-rose-300">Reset City & Empty Land Mode</h2>
            <p className="text-[11px] text-slate-300">Clear built structures & rebuild freely from scratch</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold hover:bg-white/15"
          >
            Close
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200">
            <strong>Safe Auto-Backup:</strong> Before clearing, a backup snapshot of your current city is saved automatically. Your player profile, IndexedDB statistics, wallet, garage, liveries, and settings are always preserved.
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                scope === 'all'
                  ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <div>Entire City</div>
              <div className="mt-0.5 text-[10px] font-normal text-slate-400">Empty buildable land mode</div>
            </button>
            <button
              type="button"
              onClick={() => setScope('district')}
              className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                scope === 'district'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <div>Single District</div>
              <div className="mt-0.5 text-[10px] font-normal text-slate-400">Clear one selected area</div>
            </button>
          </div>

          {scope === 'all' ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-300">
                Clears all city buildings, internal roads, trees, parks, and constructed objects into open buildable land. Terrain, river channels, world boundaries, and outer highway connectors remain intact.
              </p>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                  Type RESET to confirm
                </span>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="RESET"
                  className="w-full rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-2 text-xs font-bold tracking-widest text-white outline-none focus:border-rose-400"
                />
              </label>
              <button
                type="button"
                disabled={!canResetAll}
                onClick={() => {
                  onResetAll();
                  onClose();
                }}
                className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black tracking-wide text-white shadow transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                RESET CITY TO EMPTY LAND
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="space-y-1.5">
                {RESET_DISTRICT_OPTIONS.map((d) => {
                  const alreadyCleared = resetDistricts.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDistrictId(d.id)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                        districtId === d.id
                          ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div>
                        <div className="font-bold">{d.label}</div>
                        <div className="text-[10px] text-slate-400">{d.desc}</div>
                      </div>
                      {alreadyCleared && (
                        <span className="rounded bg-amber-500/30 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          Cleared
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  onResetDistrict(districtId);
                  onClose();
                }}
                className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow hover:bg-amber-400"
              >
                Clear Selected District
              </button>
            </div>
          )}

          {/* Restore Options */}
          {(hasBackup || emptyCityMode || resetDistricts.length > 0) && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
              {hasBackup && (
                <button
                  type="button"
                  onClick={() => {
                    onRestoreBackup();
                    onClose();
                  }}
                  className="w-full rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                >
                  Restore Last Auto-Backup
                  {backupTimestamp ? ` (${new Date(backupTimestamp).toLocaleTimeString()})` : ''}
                </button>
              )}
              {(emptyCityMode || resetDistricts.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    onRestoreDefaultCity();
                    onClose();
                  }}
                  className="w-full rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                >
                  Restore Default Karnataka City
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
