import { TYPES } from '../../build'
import {
  BUILDING_CATEGORIES,
  TILE_UNLOCK_COST,
  type BuildingCategory,
  type CityBuilderFinance,
  type CityBuilderSnapshot,
  type TileCoord,
} from '../modules/cityBuilder'
import type { RoadDirection, RoadKind, RoadLaneType } from '../modules/roadBuilder'

export type BuilderTool = 'select' | 'build' | 'road' | 'expand' | 'bulldoze'

export interface RoadGraphStats {
  customRoads: number
  traversableEdges: number
  bridgeEdges: number
  disconnectedBridges: number
  intersections: number
  totalLengthM: number
}

export function CityBuilderPanel({
  state,
  finance,
  tool,
  onTool,
  category,
  onCategory,
  activeTypeIdx,
  onActiveTypeIdx,
  roadLaneType,
  onRoadLaneType,
  roadKind,
  onRoadKind,
  roadDirection,
  onRoadDirection,
  aiTrafficEnabled,
  onToggleAiTraffic,
  graphStats,
  onDriveWorld,
  onFlipNearestRoad,
  onCycleNearestRoadLanes,
  placementRotDeg,
  onRotate,
  pendingTile,
  placementError,
  onConfirmPlacement,
  onCancelPlacement,
  showGrid,
  onToggleGrid,
  selectedTile,
  selectedCount,
  movingBuilding,
  onStartMove,
  onUpgradeSelected,
  onDemolishSelected,
  onBuySelectedTile,
  onBuyBlock,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onToggleMode,
  onResetStarter,
  onCollectTaxes,
  onCenterCamera,
  debugCollisions = false,
  colliderCount = 0,
  onToggleDebugCollisions,
  notice,
  onExitBuilder,
  publishedVersion = 1,
  hasUnpublishedChanges = false,
  onOpenPublish,
  onOpenResetLive,
}: {
  state: CityBuilderSnapshot
  finance: CityBuilderFinance
  tool: BuilderTool
  onTool: (t: BuilderTool) => void
  category: BuildingCategory
  onCategory: (c: BuildingCategory) => void
  activeTypeIdx: number
  onActiveTypeIdx: (idx: number) => void
  roadLaneType: RoadLaneType
  onRoadLaneType: (t: RoadLaneType) => void
  roadKind: RoadKind
  onRoadKind: (k: RoadKind) => void
  roadDirection: RoadDirection
  onRoadDirection: (d: RoadDirection) => void
  aiTrafficEnabled: boolean
  onToggleAiTraffic: () => void
  graphStats: RoadGraphStats
  onDriveWorld: () => void
  onFlipNearestRoad: () => void
  onCycleNearestRoadLanes: () => void
  placementRotDeg: number
  onRotate: () => void
  pendingTile: TileCoord | null
  placementError: string | null
  onConfirmPlacement: () => void
  onCancelPlacement: () => void
  showGrid: boolean
  onToggleGrid: () => void
  selectedTile: TileCoord | null
  selectedCount: number
  movingBuilding: boolean
  onStartMove: () => void
  onUpgradeSelected: () => void
  onDemolishSelected: () => void
  onBuySelectedTile: () => void
  onBuyBlock: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onToggleMode: () => void
  onResetStarter: () => void
  onCollectTaxes: () => void
  onCenterCamera: () => void
  debugCollisions?: boolean
  colliderCount?: number
  onToggleDebugCollisions?: () => void
  notice: string
  onExitBuilder: () => void
  publishedVersion?: number
  hasUnpublishedChanges?: boolean
  onOpenPublish?: () => void
  onOpenResetLive?: () => void
}) {
  const selectedBldg = selectedTile ? state.buildings[selectedTile.id] : undefined
  const selectedBldgType = selectedBldg ? TYPES[selectedBldg.typeIdx] : undefined
  const pendingType = TYPES[activeTypeIdx]
  const isOwned = selectedTile ? state.ownedTileIds.includes(selectedTile.id) : false
  const catNames = BUILDING_CATEGORIES[category] ?? []

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2 sm:p-3">
      {/* Top Economy & Mode Header */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/35 bg-slate-950/90 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            onClick={onExitBuilder}
            className="rounded-lg bg-white/10 px-2.5 py-1 font-bold hover:bg-white/20"
          >
            ← Back
          </button>
          <div className="flex items-center gap-1.5 font-extrabold tracking-tight text-amber-300">
            CITY BUILDER
            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-black text-amber-200 border border-amber-400/40">
              DEV DRAFT
            </span>
          </div>
          <button
            onClick={onToggleMode}
            className={`rounded-lg border px-2.5 py-1 font-bold transition ${
              state.starterTownMode
                ? 'border-emerald-400/60 bg-emerald-600/30 text-emerald-200'
                : 'border-sky-400/60 bg-sky-600/30 text-sky-200'
            }`}
          >
            {state.starterTownMode ? 'Starter Town (Empty Land)' : 'Full City View'}
          </button>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white/5 px-2.5 py-1 font-semibold">
            <span className="text-amber-300">₹{finance.balance}L</span>
            <span className="text-emerald-400" title={`Res ₹${finance.residentialTax}L · Com ₹${finance.commercialTax}L · Ind ₹${finance.industrialTax}L`}>
              +₹{finance.taxIncome}L tax
            </span>
            <span className="text-rose-400">-₹{finance.expenses}L upkeep</span>
            <span className={finance.netIncome >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
              ({finance.netIncome >= 0 ? '+' : ''}₹{finance.netIncome}L)
            </span>
            <span className="text-slate-300">
              Land: <b>{finance.ownedCount}</b>/{finance.totalBuildable}
            </span>
            <span className="hidden text-slate-300 md:inline">
              Pop {finance.population} · Jobs {finance.jobs}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={onToggleAiTraffic}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-extrabold transition ${
              aiTrafficEnabled
                ? 'border-emerald-400 bg-emerald-500/90 text-slate-950 shadow-sm shadow-emerald-500/40'
                : 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
            }`}
            title="Pause or resume AI traffic while building (persists across modes)"
          >
            <span className={`inline-block h-2 w-2 rounded-full ${aiTrafficEnabled ? 'bg-slate-950' : 'bg-amber-300'}`} />
            {aiTrafficEnabled ? 'AI TRAFFIC: ON' : 'AI TRAFFIC: OFF'}
          </button>
          <span
            className="hidden rounded-lg bg-white/5 px-2 py-1 text-[10px] font-semibold text-sky-200 lg:inline"
            title="Live shared road graph synchronized with Open World & GPS"
          >
            {graphStats.customRoads} roads · {graphStats.intersections} jn
            {graphStats.bridgeEdges > 0 ? ` · ${graphStats.bridgeEdges} br` : ''}
            {graphStats.disconnectedBridges > 0 ? ` (${graphStats.disconnectedBridges} unlinked!)` : ''}
          </span>
          {onOpenPublish && (
            <button
              onClick={onOpenPublish}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-extrabold transition ${
                hasUnpublishedChanges
                  ? 'border-emerald-300 bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/40 hover:bg-emerald-400'
                  : 'border-emerald-400/50 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70'
              }`}
              title={`Preview changes and publish Builder Draft into Completed Live Open World (currently v${publishedVersion})`}
            >
              {hasUnpublishedChanges && (
                <span className="inline-block h-2 w-2 rounded-full bg-amber-300" />
              )}
              Sync / Publish{hasUnpublishedChanges ? ' *' : ''}
            </button>
          )}
          <button
            onClick={onDriveWorld}
            className="rounded-lg bg-sky-500 px-2.5 py-1 font-extrabold text-slate-950 hover:bg-sky-400"
            title={`Play the separate Completed Live Open World (v${publishedVersion}) — draft changes stay safely in Builder`}
          >
            Drive Live (v{publishedVersion})
          </button>
          {onOpenResetLive && (
            <button
              onClick={onOpenResetLive}
              className="rounded-lg border border-sky-400/40 bg-sky-950/50 px-2 py-1 font-bold text-sky-200 hover:bg-sky-900/70"
              title="Reset Open World back to the latest published Completed City"
            >
              Reset Live
            </button>
          )}
          <button
            onClick={onCollectTaxes}
            className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold hover:bg-emerald-500"
          >
            Collect Tax
          </button>
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="rounded-lg bg-white/10 px-2 py-1 font-bold hover:bg-white/20 disabled:opacity-35"
          >
            Undo
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="rounded-lg bg-white/10 px-2 py-1 font-bold hover:bg-white/20 disabled:opacity-35"
          >
            Redo
          </button>
          <button
            onClick={onToggleGrid}
            className={`rounded-lg px-2 py-1 font-bold ${showGrid ? 'bg-amber-500/80 text-slate-950' : 'bg-white/10'}`}
          >
            Grid
          </button>
          {onToggleDebugCollisions && (
            <button
              onClick={onToggleDebugCollisions}
              className={`rounded-lg border px-2 py-1 font-bold transition ${
                debugCollisions
                  ? 'border-fuchsia-300 bg-fuchsia-500/90 text-slate-950'
                  : 'border-white/15 bg-white/10 text-white hover:bg-white/20'
              }`}
              title="Show wireframe collision boxes and owner IDs for every building and vehicle"
            >
              {debugCollisions ? `Hitboxes: ${colliderCount}` : 'Hitboxes'}
            </button>
          )}
          <button
            onClick={onCenterCamera}
            className="rounded-lg bg-white/10 px-2 py-1 font-bold hover:bg-white/20"
            title="Recenter Camera"
          >
            Center
          </button>
          <button
            onClick={onResetStarter}
            className="rounded-lg bg-rose-600/80 px-2 py-1 font-bold hover:bg-rose-500"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Center Status Toast */}
      {notice && (
        <div className="mx-auto mt-2 rounded-xl border border-amber-400/50 bg-slate-950/90 px-4 py-1.5 text-xs font-bold text-amber-200 shadow-lg">
          {notice}
        </div>
      )}

      {/* Floating Placement Confirmation Bar: Rotate, Green Right Tick (✓), Cancel (✕) */}
      {tool === 'build' && pendingTile && pendingType && (
        <div className="pointer-events-auto mx-auto mb-2 flex w-full max-w-xl items-center justify-between gap-2.5 rounded-2xl border border-white/20 bg-slate-950/94 px-3 py-2 text-white shadow-2xl">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 text-xs font-extrabold sm:text-sm">
              <span className="truncate text-amber-300">{pendingType.name}</span>
              <span className="text-slate-300">₹{pendingType.cost}L</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                {placementRotDeg}°
              </span>
              <span className="text-[10px] font-semibold text-slate-400">
                ({pendingTile.tx}, {pendingTile.tz})
              </span>
            </div>
            <div className={`truncate text-[11px] font-semibold ${placementError ? 'text-rose-400' : 'text-emerald-400'}`}>
              {placementError ? placementError : 'Valid spot — tap ✓ to construct'}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRotate}
              aria-label="Rotate building 90 degrees"
              title="Rotate 90° (T)"
              className="flex h-11 min-w-[44px] items-center justify-center rounded-xl border border-white/20 bg-white/10 px-2.5 text-sm font-bold text-white transition hover:bg-white/20 active:scale-95"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={onCancelPlacement}
              aria-label="Cancel placement"
              title="Cancel placement (Esc)"
              className="flex h-11 min-w-[46px] items-center justify-center rounded-xl border border-rose-400/50 bg-rose-600/90 px-3 text-lg font-black text-white shadow-md transition hover:bg-rose-500 active:scale-95"
            >
              ✕
            </button>
            <button
              type="button"
              onClick={onConfirmPlacement}
              aria-label="Confirm and construct building"
              aria-disabled={!!placementError}
              title={placementError ? `Cannot construct: ${placementError}` : 'Confirm and construct (Enter)'}
              className={`flex h-12 min-w-[58px] items-center justify-center rounded-xl border px-3.5 text-xl font-black shadow-lg transition active:scale-95 ${
                placementError
                  ? 'border-emerald-300/30 bg-emerald-800/60 text-emerald-100/70 hover:bg-emerald-800/80'
                  : 'border-emerald-300 bg-emerald-500 text-slate-950 shadow-emerald-500/40 hover:bg-emerald-400'
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 13l4.5 4.5L19 7" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Dock: Tool Ribbon + Category Menu + Contextual Inspector */}
      <div className="pointer-events-auto flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl space-y-2 rounded-2xl border border-white/15 bg-slate-950/90 p-2.5 text-xs text-white shadow-2xl">
          {/* Primary Tool Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['select', 'Select / Move'],
              ['build', 'Structures'],
              ['road', 'Draw Roads'],
              ['expand', 'Buy Land'],
              ['bulldoze', 'Bulldoze'],
            ] as [BuilderTool, string][]).map(([id, label]) => (
              <button
                key={id}
                onClick={() => onTool(id)}
                className={`rounded-lg px-3 py-1.5 font-bold transition ${
                  tool === id
                    ? id === 'bulldoze'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-400 text-slate-950'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              onClick={onRotate}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 font-bold hover:bg-white/20"
            >
              Rotate {placementRotDeg}°
            </button>
          </div>

          {/* Building Category Picker */}
          {tool === 'build' && (
            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex flex-wrap gap-1">
                {(Object.keys(BUILDING_CATEGORIES) as BuildingCategory[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => onCategory(c)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                      category === c ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto pr-1">
                {catNames.map((name) => {
                  const idx = TYPES.findIndex((t) => t.name === name)
                  if (idx < 0) return null
                  const t = TYPES[idx]
                  const active = activeTypeIdx === idx
                  const affordable = state.fundsLakhs >= t.cost
                  return (
                    <button
                      key={name}
                      onClick={() => onActiveTypeIdx(idx)}
                      className={`rounded-lg border px-2.5 py-1 text-left text-[11px] transition ${
                        active
                          ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                          : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/15'
                      } ${affordable ? '' : 'opacity-50'}`}
                    >
                      <div className="font-bold">{t.name}</div>
                      <div className="text-[10px] text-amber-300">₹{t.cost}L · upk ₹{t.upkeep}L</div>
                    </button>
                  )
                })}
              </div>
              <div className="text-[10px] text-emerald-200">
                Tap a building, tap any tile to move the preview, rotate if needed, then tap the green ✓ to construct.
              </div>
            </div>
          )}

          {/* Dedicated Road Drawing Controls */}
          {tool === 'road' && (
            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  ['single', 'Single-Lane (4.6m · ₹2L/10m)'],
                  ['two-way', 'Two-Way (7.6m · ₹3.5L/10m)'],
                  ['multi', 'Multi-Lane (11.2m · ₹5.5L/10m)'],
                ] as [RoadLaneType, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onRoadLaneType(id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      roadLaneType === id ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  ['straight', 'Straight'],
                  ['curved', 'Curved'],
                  ['roundabout', 'Roundabout'],
                ] as [RoadKind, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onRoadKind(id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      roadKind === id ? 'bg-indigo-400 text-slate-950' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {roadKind !== 'roundabout' && (
                  <div className="flex items-center gap-1 border-l border-white/15 pl-1.5">
                    {([
                      ['two-way', 'Two-Way'],
                      ['one-way-ab', '1-Way →'],
                      ['one-way-ba', '1-Way ←'],
                    ] as [RoadDirection, string][]).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => onRoadDirection(id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                          roadDirection === id ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <span className="text-[10px] text-sky-200">
                  Left-drag to draw · AI updates live · bridges auto-span rivers!
                </span>
              </div>
            </div>
          )}

          {/* Land Expansion Info */}
          {tool === 'expand' && (
            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2 text-[11px] text-emerald-200">
              <span>Click any locked adjacent tile to buy (<b>₹{TILE_UNLOCK_COST}L</b>)</span>
              {selectedTile && !isOwned && (
                <>
                  <button onClick={onBuySelectedTile} className="rounded bg-emerald-500 px-2.5 py-1 font-bold text-slate-950">
                    Buy Tile (₹{TILE_UNLOCK_COST}L)
                  </button>
                  <button onClick={onBuyBlock} className="rounded bg-amber-400 px-2.5 py-1 font-bold text-slate-950">
                    Buy 3×3 Block (₹120L)
                  </button>
                </>
              )}
            </div>
          )}

          {/* Compact Keyboard / Touch Camera Guide */}
          <div className="text-[10px] text-slate-400">
            WASD/Arrows: Pan · Q/E: Rotate Cam · R/F: Tilt · T: Rotate Bldg · Enter: ✓ Confirm · Esc: ✕ Cancel · Ctrl+Z/Y: Undo/Redo · Scroll/Pinch: Zoom
          </div>
        </div>

        {/* Selected Tile / Building Inspector */}
        {selectedTile && (
          <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-slate-950/92 p-3 text-xs text-white shadow-2xl backdrop-blur-md">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-bold text-amber-300">
                Tile ({selectedTile.tx}, {selectedTile.tz})
                {selectedCount > 1 ? ` · ${selectedCount} selected` : ''}
              </span>
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${isOwned ? 'bg-emerald-500/25 text-emerald-300' : 'bg-slate-600/40 text-slate-200'}`}>
                {isOwned ? 'OWNED' : 'LOCKED'}
              </span>
            </div>
            {selectedBldg && selectedBldgType ? (
              <div className="space-y-2">
                <div className="text-sm font-extrabold">
                  {selectedBldgType.name} <span className="text-amber-300">Lv.{selectedBldg.level}</span>
                </div>
                <div className="text-[11px] text-slate-300">
                  Cap: {selectedBldgType.capacity * selectedBldg.level} · Upkeep: ₹{Math.round(selectedBldgType.upkeep * selectedBldg.level * 0.45)}L · Rot: {selectedBldg.rotDeg}°
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={onUpgradeSelected}
                    className="rounded-lg bg-emerald-600 px-2 py-1.5 font-bold hover:bg-emerald-500"
                  >
                    Upgrade ₹{Math.round(selectedBldgType.cost * selectedBldg.level * 0.8)}L
                  </button>
                  <button
                    onClick={onStartMove}
                    className={`rounded-lg px-2 py-1.5 font-bold ${movingBuilding ? 'bg-amber-400 text-slate-950' : 'bg-sky-600 hover:bg-sky-500'}`}
                  >
                    {movingBuilding ? 'Click New Tile' : 'Move'}
                  </button>
                  <button
                    onClick={onRotate}
                    className="rounded-lg bg-white/10 px-2 py-1.5 font-bold hover:bg-white/20"
                  >
                    Rotate 90°
                  </button>
                  <button
                    onClick={onDemolishSelected}
                    className="rounded-lg bg-rose-600/90 px-2 py-1.5 font-bold hover:bg-rose-500"
                  >
                    Demolish (+₹{Math.round((selectedBldgType.cost * selectedBldg.level) / 2)}L)
                  </button>
                </div>
              </div>
            ) : !isOwned ? (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-300">Expand your town using collected tax revenue.</div>
                <div className="flex gap-1.5">
                  <button onClick={onBuySelectedTile} className="flex-1 rounded-lg bg-emerald-600 py-1.5 font-bold hover:bg-emerald-500">
                    Buy ₹{TILE_UNLOCK_COST}L
                  </button>
                  <button onClick={onBuyBlock} className="flex-1 rounded-lg bg-amber-400 py-1.5 font-bold text-slate-950 hover:bg-amber-300">
                    3×3 ₹120L
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-[11px] text-slate-300">
                <div>Empty buildable tile. Select <b>Build</b> to place a structure or <b>Draw Roads</b> to connect it.</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={onFlipNearestRoad}
                    className="rounded-lg bg-indigo-600/85 px-2 py-1.5 font-bold text-white hover:bg-indigo-500"
                    title="Cycle direction (Two-Way / One-Way) of nearest road to this tile"
                  >
                    Flip Road Dir
                  </button>
                  <button
                    onClick={onCycleNearestRoadLanes}
                    className="rounded-lg bg-sky-600/85 px-2 py-1.5 font-bold text-white hover:bg-sky-500"
                    title="Cycle lane tier (Single / Two-Way / Multi-Lane) of nearest road"
                  >
                    Cycle Lanes
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
