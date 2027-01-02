import { useMemo } from 'react'
import {
  formatDistance,
  type LiveNavSnapshot,
  type NavManeuver,
} from '../modules/navigationEngine'
import { osmWorld } from '../modules/osmWorldState'
import { BENGALURU_HOSPITALS, BENGALURU_POLICE_STATIONS } from '../modules/safeSpawn'
import {
  getActiveCustomLayout,
  isControlVisible,
  resolveControlPlacement,
  subscribeCustomLayout,
  useViewportSize,
  type ControlNodePlacement,
} from '../modules/customControlsLayout'
import { useEffect, useState } from 'react'

function TurnArrowSvg({
  maneuver,
  className = 'h-12 w-12',
  color = '#facc15',
}: {
  maneuver: NavManeuver
  className?: string
  color?: string
}) {
  if (maneuver === 'arrive') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path d="M16 10v44" stroke={color} strokeWidth="6" strokeLinecap="round" />
        <rect x="20" y="12" width="32" height="22" rx="2" fill="#f8fafc" stroke={color} strokeWidth="2.5" />
        <rect x="20" y="12" width="8" height="7.3" fill="#0f172a" />
        <rect x="36" y="12" width="8" height="7.3" fill="#0f172a" />
        <rect x="28" y="19.3" width="8" height="7.3" fill="#0f172a" />
        <rect x="44" y="19.3" width="8" height="7.3" fill="#0f172a" />
        <rect x="20" y="26.6" width="8" height="7.4" fill="#0f172a" />
        <rect x="36" y="26.6" width="8" height="7.4" fill="#0f172a" />
      </svg>
    )
  }

  if (maneuver === 'left') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M42 54V28a8 8 0 0 0-8-8H18"
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points="8,20 26,8 26,32" fill={color} />
      </svg>
    )
  }

  if (maneuver === 'right') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M22 54V28a8 8 0 0 1 8-8h16"
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points="56,20 38,8 38,32" fill={color} />
      </svg>
    )
  }

  if (maneuver === 'slight-left') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M40 54V34L22 16"
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points="12,8 31,12 16,27" fill={color} />
      </svg>
    )
  }

  if (maneuver === 'slight-right') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M24 54V34l18-18"
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon points="52,8 48,27 33,12" fill={color} />
      </svg>
    )
  }

  if (maneuver === 'u-turn') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path
          d="M44 52V24a12 12 0 0 0-24 0v14"
          fill="none"
          stroke={color}
          strokeWidth="8.5"
          strokeLinecap="round"
        />
        <polygon points="20,52 9,34 31,34" fill={color} />
      </svg>
    )
  }

  // Continue straight
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M32 54V22" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" />
      <polygon points="32,7 17,27 47,27" fill={color} />
    </svg>
  )
}

/**
 * Clean Circular Real-OSM Bengaluru Mini-Map.
 * Displays connected roads, parks, water, GPS route line, pickup marker (green),
 * drop-off destination marker (cyan), and rotating player directional arrow.
 */
function OsmMiniMap({
  playerPos,
  playerHeading,
  routePath,
  pickupPos,
  dropoffPos,
  targetPos,
  size = 104,
}: {
  playerPos: [number, number]
  playerHeading: number
  routePath?: Array<[number, number]>
  pickupPos?: [number, number]
  dropoffPos?: [number, number]
  targetPos?: [number, number]
  size?: number
}) {
  const activeOsm = osmWorld.get()
  const radiusM = 280
  const [px, pz] = playerPos

  // Quantize query cell so memoization avoids re-filtering every frame
  const qx = Math.round(px / 25) * 25
  const qz = Math.round(pz / 25) * 25

  const localRoads = useMemo(() => {
    if (!activeOsm) return []
    const margin = radiusM + 90
    return activeOsm.data.roads.filter((r) => {
      if (r.c === 'service') return false
      const p0 = r.pts[0]
      const pN = r.pts[r.pts.length - 1]
      const minX = Math.min(p0[0], pN[0])
      const maxX = Math.max(p0[0], pN[0])
      const minZ = Math.min(p0[1], pN[1])
      const maxZ = Math.max(p0[1], pN[1])
      return (
        maxX >= qx - margin &&
        minX <= qx + margin &&
        maxZ >= qz - margin &&
        minZ <= qz + margin
      )
    })
  }, [activeOsm, qx, qz])

  const localParks = useMemo(() => {
    if (!activeOsm) return []
    const margin = radiusM + 120
    return activeOsm.index.parks.filter(
      (p) => Math.abs(p.cx - qx) < margin && Math.abs(p.cz - qz) < margin,
    )
  }, [activeOsm, qx, qz])

  const localWater = useMemo(() => {
    if (!activeOsm) return []
    const margin = radiusM + 180
    return activeOsm.index.water.filter(
      (w) => Math.abs(w.cx - qx) < margin && Math.abs(w.cz - qz) < margin,
    )
  }, [activeOsm, qx, qz])

  const viewBox = `${px - radiusM} ${pz - radiusM} ${radiusM * 2} ${radiusM * 2}`
  const swBase = radiusM / 55

  const effectiveDropoff = dropoffPos ?? targetPos

  return (
    <div
      className="relative overflow-hidden rounded-full border-[3px] border-white/85 bg-[#1e293b] shadow-2xl"
      style={{ width: size, height: size }}
    >
      <svg viewBox={viewBox} className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        <rect x={px - radiusM * 1.2} y={pz - radiusM * 1.2} width={radiusM * 2.4} height={radiusM * 2.4} fill="#1f2937" />
        {localParks.map((p, i) => (
          <polygon
            key={`mpk-${i}`}
            points={p.poly.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
            fill="#1f5f3a"
            opacity="0.88"
          />
        ))}
        {localWater.map((w, i) => (
          <polygon
            key={`mwt-${i}`}
            points={w.poly.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
            fill="#0e7490"
            opacity="0.95"
          />
        ))}
        {localRoads.map((r, i) => {
          const isMajor = r.c === 'motorway' || r.c === 'trunk' || r.c === 'primary'
          const isSec = r.c === 'secondary' || r.c === 'tertiary'
          return (
            <polyline
              key={`mrd-${i}`}
              points={r.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
              fill="none"
              stroke={isMajor ? '#cbd5e1' : isSec ? '#94a3b8' : '#475569'}
              strokeWidth={isMajor ? swBase * 1.7 : isSec ? swBase * 1.15 : swBase * 0.72}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )
        })}

        {/* Active blue GPS route polyline */}
        {routePath && routePath.length > 1 && (
          <>
            <polyline
              points={routePath.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth={swBase * 3.1}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={routePath.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={swBase * 1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Pickup location marker (emerald green) */}
        {pickupPos && (
          <g transform={`translate(${pickupPos[0]}, ${pickupPos[1]})`}>
            <circle cx={0} cy={0} r={swBase * 2.8} fill="#22c55e" stroke="#052e16" strokeWidth={swBase * 0.85} />
            <circle cx={0} cy={0} r={swBase * 1.0} fill="#f0fdf4" />
          </g>
        )}

        {/* Drop-off destination marker (cyan/amber) */}
        {effectiveDropoff && (
          <g transform={`translate(${effectiveDropoff[0]}, ${effectiveDropoff[1]})`}>
            <circle cx={0} cy={0} r={swBase * 2.6} fill="#06b6d4" stroke="#083344" strokeWidth={swBase * 0.85} />
            <circle cx={0} cy={0} r={swBase * 0.95} fill="#ecfeff" />
          </g>
        )}

        {/* Authentic OSM Police Station markers (blue shield P) */}
        {BENGALURU_POLICE_STATIONS.map((ps) => {
          if (Math.hypot(ps.x - px, ps.z - pz) > radiusM * 1.1) return null
          return (
            <g key={ps.id} transform={`translate(${ps.x}, ${ps.z})`}>
              <circle cx={0} cy={0} r={swBase * 3.1} fill="#1d4ed8" stroke="#eff6ff" strokeWidth={swBase * 0.75} />
              <text
                x={0}
                y={swBase * 1.4}
                textAnchor="middle"
                fill="#ffffff"
                fontSize={swBase * 4.2}
                fontWeight="900"
              >
                P
              </text>
            </g>
          )
        })}

        {/* Authentic OSM Hospital markers (red cross H) */}
        {BENGALURU_HOSPITALS.map((h) => {
          if (Math.hypot(h.x - px, h.z - pz) > radiusM * 1.1) return null
          return (
            <g key={h.id} transform={`translate(${h.x}, ${h.z})`}>
              <circle cx={0} cy={0} r={swBase * 3.2} fill="#dc2626" stroke="#fef2f2" strokeWidth={swBase * 0.75} />
              <text
                x={0}
                y={swBase * 1.4}
                textAnchor="middle"
                fill="#ffffff"
                fontSize={swBase * 4.2}
                fontWeight="900"
              >
                H
              </text>
            </g>
          )
        })}

        {/* Rotating blue player directional arrow */}
        <g transform={`translate(${px}, ${pz}) rotate(${(-playerHeading * 180) / Math.PI})`}>
          <polygon
            points={`0,${swBase * 5.2} ${-swBase * 3.2},${-swBase * 3.4} 0,${-swBase * 1.4} ${swBase * 3.2},${-swBase * 3.4}`}
            fill="#38bdf8"
            stroke="#0f172a"
            strokeWidth={swBase * 0.85}
            strokeLinejoin="round"
          />
        </g>
      </svg>

      {/* North compass indicator */}
      <span className="pointer-events-none absolute left-1/2 top-0.5 -translate-x-1/2 rounded-full bg-slate-950/90 px-1.5 text-[9px] font-black leading-tight text-white">
        N
      </span>
    </div>
  )
}

export function NavigationHud({
  nav,
  playerPos,
  playerHeading,
  routePath,
  pickupPos,
  dropoffPos,
  targetPos,
  onOpenFullMap,
  voiceEnabled,
  onToggleVoice,
  onClearManualDest,
  showStats = false,
  speedKmh,
}: {
  nav: LiveNavSnapshot | null
  playerPos: [number, number]
  playerHeading: number
  routePath?: Array<[number, number]>
  pickupPos?: [number, number]
  dropoffPos?: [number, number]
  targetPos?: [number, number]
  onOpenFullMap: () => void
  voiceEnabled: boolean
  onToggleVoice: () => void
  onClearManualDest?: () => void
  showStats?: boolean
  speedKmh?: number
}) {
  const hasActiveNav = Boolean(nav && nav.active)
  const hasError = Boolean(nav && nav.error && !nav.active)
  const etaMin =
    nav && nav.etaSeconds > 0
      ? nav.etaSeconds < 60
        ? '<1 min'
        : `${Math.ceil(nav.etaSeconds / 60)} min`
      : null

  const [minimapNode, setMinimapNode] = useState<ControlNodePlacement>(() => getActiveCustomLayout().hud.minimap)
  const vp = useViewportSize()
  useEffect(() => subscribeCustomLayout((layout) => setMinimapNode(layout.hud.minimap)), [])
  const mapSize = vp.w < 640 ? 88 : 104
  const mapPlacement = resolveControlPlacement(minimapNode, vp.w, vp.h, {
    baseW: mapSize,
    baseH: mapSize,
    positioning: 'fixed',
  })

  return (
    <>
      {/* 1. Clean Interactive Real-OSM Circular Minimap (synced with HUD Editor) */}
      {isControlVisible(minimapNode) && (
        <div
          className="z-20"
          style={mapPlacement.style}
        >
          <button
            type="button"
            onClick={onOpenFullMap}
            aria-label="Open full Bengaluru map"
            title="Open full map"
            className="block rounded-full focus:outline-none active:scale-95 transition-transform"
          >
            <OsmMiniMap
              playerPos={playerPos}
              playerHeading={playerHeading}
              routePath={routePath}
              pickupPos={pickupPos}
              dropoffPos={dropoffPos}
              targetPos={targetPos}
              size={mapSize}
            />
          </button>
        </div>
      )}

      {/* 2. Compact Top-Center Turn-by-Turn Instruction Banner (clear of forward driving view) */}
      {(hasActiveNav || hasError) && nav && (
        <div
          className="pointer-events-auto fixed left-[90px] right-[92px] top-[98px] sm:left-1/2 sm:right-auto sm:top-[58px] z-20 sm:w-[min(320px,calc(100vw-160px))] sm:min-w-[196px] sm:-translate-x-1/2"
          style={{ marginTop: 'env(safe-area-inset-top)' }}
        >
          {hasError ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/60 bg-slate-950/92 px-3 py-1.5 text-white shadow-2xl">
              <div className="min-w-0">
                <div className="text-[11px] font-black text-amber-300">Route Unavailable</div>
                <div className="truncate text-[10px] text-slate-200">{nav.error}</div>
              </div>
              {nav.isManual && onClearManualDest && (
                <button
                  type="button"
                  onClick={onClearManualDest}
                  className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[10px] font-bold hover:bg-white/25"
                >
                  Clear
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col rounded-2xl border border-white/15 bg-slate-950/92 text-white shadow-2xl">
              <div className="flex items-center gap-2 px-2.5 py-1.5 sm:gap-2.5 sm:px-3 sm:py-2">
                <div className="shrink-0">
                  <TurnArrowSvg
                    maneuver={nav.maneuver}
                    className="h-8 w-8 sm:h-9 sm:w-9"
                    color={nav.maneuver === 'arrive' ? '#4ade80' : '#facc15'}
                  />
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-black text-white sm:text-sm">
                      {nav.instruction}
                    </span>
                    {nav.recalculating && (
                      <span className="shrink-0 rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black uppercase text-slate-950">
                        Rerouting
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black tracking-tight text-amber-400 tabular-nums sm:text-xl">
                      {nav.arrived ? 'Arrived' : formatDistance(nav.distToNextTurnM)}
                    </span>
                    {nav.roadName && (
                      <span className="truncate text-[10px] font-medium text-slate-300">
                        {nav.roadName}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleVoice}
                  title={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
                  aria-label={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs transition ${
                    voiceEnabled
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200 hover:bg-sky-500/35'
                      : 'border-white/15 bg-white/10 text-slate-400 hover:bg-white/20'
                  }`}
                >
                  {voiceEnabled ? '🔊' : '🔇'}
                </button>
                {nav.isManual && onClearManualDest && (
                  <button
                    type="button"
                    onClick={onClearManualDest}
                    aria-label="Clear destination"
                    title="Clear route"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-xs font-bold text-slate-200 hover:bg-rose-500/70"
                  >
                    ✕
                  </button>
                )}
              </div>
              {showStats && (
                <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-1 text-[10px] font-semibold text-slate-300 tabular-nums">
                  <span>Trip: <b className="text-emerald-300">{formatDistance(nav.remainingDistanceM)}</b></span>
                  {etaMin && <span>ETA: <b className="text-sky-300">{etaMin}</b></span>}
                  {typeof speedKmh === 'number' && <span>Speed: <b className="text-amber-300">{Math.round(speedKmh)} km/h</b></span>}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
