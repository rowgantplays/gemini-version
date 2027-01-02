import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import {
  HTML_PICKUP_COORDS,
  WORLD_HALF_D,
  WORLD_HALF_W,
  lngLatToWorld,
} from '../modules/bengaluruOsm'
import { osmWorld } from '../modules/osmWorldState'
import { snapToOsmRoad } from '../modules/bengaluruRoadGraph'
import { BENGALURU_HOSPITALS, BENGALURU_POLICE_STATIONS } from '../modules/safeSpawn'

export type MapPoint = [number, number]

const MIN_ZOOM = 1
const MAX_ZOOM = 6

export function FullMapModal({
  open,
  onClose,
  playerPos,
  playerHeading = 0,
  targetPos,
  routePath,
  destinationLabel,
  hasManualDest = false,
  onSelectDestination,
  onClearDestination,
}: {
  open: boolean
  onClose: () => void
  playerPos?: MapPoint
  playerHeading?: number
  targetPos?: MapPoint
  routePath?: MapPoint[]
  destinationLabel?: string
  hasManualDest?: boolean
  onSelectDestination?: (dest: { name: string; pos: MapPoint }) => void
  onClearDestination?: () => void
}) {
  const activeOsm = osmWorld.get()
  const baseHalfSpan = Math.max(WORLD_HALF_W, WORLD_HALF_D) * 1.04

  const [zoom, setZoom] = useState(1.4)
  const [center, setCenter] = useState<MapPoint>(() => [playerPos?.[0] ?? 0, playerPos?.[1] ?? 0])
  const [showMinor, setShowMinor] = useState(true)
  const [pickedDest, setPickedDest] = useState<{ name: string; pos: MapPoint } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    active: boolean
    pointerId: number
    startX: number
    startY: number
    lastX: number
    lastY: number
    moved: number
  } | null>(null)
  const pinchRef = useRef<{ pointers: Map<number, { x: number; y: number }>; startDist: number; startZoom: number }>({
    pointers: new Map(),
    startDist: 0,
    startZoom: 1,
  })

  // Recenter smoothly on player when opening modal
  useEffect(() => {
    if (!open) return
    if (playerPos) {
      setCenter([playerPos[0], playerPos[1]])
    } else {
      setCenter([0, 0])
    }
    setZoom(playerPos ? 1.8 : 1.0)
  }, [open])

  // Escape closes map
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const landmarks = useMemo(
    () =>
      HTML_PICKUP_COORDS.map((p) => {
        const [x, z] = lngLatToWorld(p.lngLat[0], p.lngLat[1])
        return { name: p.name, x, z }
      }),
    [],
  )

  const clampCenter = (cx: number, cz: number): MapPoint => [
    Math.max(-WORLD_HALF_W * 1.15, Math.min(WORLD_HALF_W * 1.15, cx)),
    Math.max(-WORLD_HALF_D * 1.15, Math.min(WORLD_HALF_D * 1.15, cz)),
  ]

  const halfSpan = baseHalfSpan / zoom
  const viewBox = `${center[0] - halfSpan} ${center[1] - halfSpan} ${halfSpan * 2} ${halfSpan * 2}`
  const strokeUnit = Math.max(2.2, halfSpan / 220)

  const visibleRoads = useMemo(() => {
    if (!activeOsm) return []
    const margin = halfSpan * 1.18
    return activeOsm.data.roads.filter((r) => {
      if (!showMinor && (r.c === 'minor' || r.c === 'service')) return false
      if (zoom < 1.5 && r.c === 'service') return false
      if (zoom < 1.15 && r.c === 'minor') return false
      const p0 = r.pts[0]
      const pN = r.pts[r.pts.length - 1]
      const minX = Math.min(p0[0], pN[0])
      const maxX = Math.max(p0[0], pN[0])
      const minZ = Math.min(p0[1], pN[1])
      const maxZ = Math.max(p0[1], pN[1])
      return (
        maxX >= center[0] - margin &&
        minX <= center[0] + margin &&
        maxZ >= center[1] - margin &&
        minZ <= center[1] + margin
      )
    })
  }, [activeOsm, center, halfSpan, showMinor, zoom])

  const visibleParks = useMemo(() => {
    if (!activeOsm) return []
    const minArea = zoom < 1.5 ? 1800 : 350
    const margin = halfSpan * 1.25
    return activeOsm.index.parks.filter(
      (p) =>
        p.area >= minArea &&
        Math.abs(p.cx - center[0]) < margin &&
        Math.abs(p.cz - center[1]) < margin,
    )
  }, [activeOsm, center, halfSpan, zoom])

  const visibleWater = useMemo(() => {
    if (!activeOsm) return []
    const margin = halfSpan * 1.35
    return activeOsm.index.water.filter(
      (w) => Math.abs(w.cx - center[0]) < margin && Math.abs(w.cz - center[1]) < margin,
    )
  }, [activeOsm, center, halfSpan])

  if (!open) return null

  const applyZoomDelta = (factor: number) => {
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((z * factor).toFixed(3)))))
  }

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    applyZoomDelta(e.deltaY < 0 ? 1.18 : 1 / 1.18)
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinchRef.current.pointers.size === 2) {
      const pts = Array.from(pinchRef.current.pointers.values())
      pinchRef.current.startDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      pinchRef.current.startZoom = zoom
      dragRef.current = null
      return
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: 0,
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pinchRef.current.pointers.has(e.pointerId)) {
      pinchRef.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    if (pinchRef.current.pointers.size === 2) {
      const pts = Array.from(pinchRef.current.pointers.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      if (pinchRef.current.startDist > 12) {
        const nextZoom = (pinchRef.current.startZoom * dist) / pinchRef.current.startDist
        setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom)))
      }
      return
    }
    const drag = dragRef.current
    if (!drag || !drag.active || drag.pointerId !== e.pointerId) return
    const rect = containerRef.current?.getBoundingClientRect()
    const dim = rect ? Math.min(rect.width, rect.height) : 600
    const worldPerPx = (halfSpan * 2) / Math.max(120, dim)
    const stepX = e.clientX - drag.lastX
    const stepY = e.clientY - drag.lastY
    drag.moved += Math.hypot(stepX, stepY)
    drag.lastX = e.clientX
    drag.lastY = e.clientY
    setCenter(([cx, cz]) => clampCenter(cx - stepX * worldPerPx, cz - stepY * worldPerPx))
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    pinchRef.current.pointers.delete(e.pointerId)
    if (drag?.pointerId === e.pointerId) {
      // Short click/tap without panning selects a real road destination on the map
      if (onSelectDestination && drag.moved < 8 && activeOsm) {
        const rect = containerRef.current?.getBoundingClientRect()
        if (rect && rect.width > 10 && rect.height > 10) {
          const minDim = Math.min(rect.width, rect.height)
          const ox = rect.left + (rect.width - minDim) * 0.5
          const oy = rect.top + (rect.height - minDim) * 0.5
          const nx = (e.clientX - ox) / minDim
          const ny = (e.clientY - oy) / minDim
          const wx = center[0] - halfSpan + nx * halfSpan * 2
          const wz = center[1] - halfSpan + ny * halfSpan * 2
          // Check if tapped near a landmark first
          const nearLm = landmarks.find((lm) => Math.hypot(lm.x - wx, lm.z - wz) < Math.max(60, halfSpan * 0.08))
          if (nearLm) {
            setPickedDest({ name: nearLm.name.split('/')[0].trim(), pos: [nearLm.x, nearLm.z] })
          } else {
            const snap = snapToOsmRoad(wx, wz, activeOsm.graph, false)
            setPickedDest({
              name: snap.roadName || 'Selected Location',
              pos: [snap.x, snap.z],
            })
          }
        }
      }
      dragRef.current = null
    }
  }

  const distToTarget =
    playerPos && targetPos ? Math.round(Math.hypot(targetPos[0] - playerPos[0], targetPos[1] - playerPos[1])) : null

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-slate-950/95 text-white backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Full-Screen Bengaluru Map"
    >
      {/* Top Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-emerald-400/25 bg-slate-900/95 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-black text-amber-400 sm:text-base">
            Bengaluru Live Map
          </h2>
          <p className="truncate text-[11px] text-slate-300">
            Tap any road or landmark to navigate · Drag to pan · Scroll / pinch to zoom
            {distToTarget !== null ? ` · Target ${distToTarget}m away` : ''}
            {destinationLabel ? ` (${destinationLabel})` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMinor((v) => !v)}
            className={`min-h-[38px] rounded-lg px-2.5 text-[11px] font-bold transition ${
              showMinor ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40' : 'bg-white/10 text-slate-200'
            }`}
          >
            {showMinor ? 'All Streets' : 'Main Roads'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-lg bg-amber-400 px-3.5 text-xs font-black text-slate-950 hover:bg-amber-300"
          >
            Close Map ✕
          </button>
        </div>
      </div>

      {/* Interactive SVG Map Viewport */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-hidden bg-[#0f172a] active:cursor-grabbing"
      >
        <svg viewBox={viewBox} className="h-full w-full" preserveAspectRatio="xMidYMid meet">
          <rect
            x={-WORLD_HALF_W * 1.4}
            y={-WORLD_HALF_D * 1.4}
            width={WORLD_HALF_W * 2.8}
            height={WORLD_HALF_D * 2.8}
            fill="#141e27"
          />

          {/* City boundary frame */}
          <rect
            x={-WORLD_HALF_W}
            y={-WORLD_HALF_D}
            width={WORLD_HALF_W * 2}
            height={WORLD_HALF_D * 2}
            fill="none"
            stroke="#334155"
            strokeWidth={strokeUnit * 1.2}
            strokeDasharray={`${strokeUnit * 6} ${strokeUnit * 4}`}
          />

          {/* Parks */}
          {visibleParks.map((p, i) => (
            <polygon
              key={`pk-${i}`}
              points={p.poly.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
              fill="#1e4d33"
              opacity="0.86"
            />
          ))}

          {/* Water bodies */}
          {visibleWater.map((w, i) => (
            <polygon
              key={`wt-${i}`}
              points={w.poly.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
              fill="#155e75"
              opacity="0.94"
            />
          ))}

          {/* Roads */}
          {visibleRoads.map((r, i) => {
            const isMajor = r.c === 'motorway' || r.c === 'trunk' || r.c === 'primary'
            const isSec = r.c === 'secondary' || r.c === 'tertiary'
            const sw = isMajor ? strokeUnit * 1.5 : isSec ? strokeUnit * 0.95 : strokeUnit * 0.5
            return (
              <polyline
                key={`rd-${i}`}
                points={r.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
                fill="none"
                stroke={r.b === 1 ? '#eab308' : isMajor ? '#cbd5e1' : isSec ? '#64748b' : '#334155'}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={isMajor ? 0.96 : isSec ? 0.85 : 0.65}
              />
            )
          })}

          {/* Pickup Landmarks */}
          {landmarks.map((lm) => (
            <g key={lm.name}>
              <circle
                cx={lm.x}
                cy={lm.z}
                r={strokeUnit * 1.9}
                fill="#10b981"
                stroke="#022c22"
                strokeWidth={strokeUnit * 0.6}
              />
              <text
                x={lm.x}
                y={lm.z - strokeUnit * 3.1}
                fill="#d1fae5"
                fontSize={strokeUnit * 5.2}
                fontWeight="bold"
                textAnchor="middle"
                style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: strokeUnit * 1.4 }}
              >
                {lm.name.split('/')[0].trim()}
              </text>
            </g>
          ))}

          {/* Authentic OSM Police Stations (blue P) */}
          {BENGALURU_POLICE_STATIONS.map((ps) => (
            <g key={ps.id} transform={`translate(${ps.x}, ${ps.z})`}>
              <circle cx={0} cy={0} r={strokeUnit * 3.3} fill="#1d4ed8" stroke="#eff6ff" strokeWidth={strokeUnit * 0.8} />
              <text x={0} y={strokeUnit * 1.6} fill="#ffffff" fontSize={strokeUnit * 4.4} fontWeight="900" textAnchor="middle">
                P
              </text>
              <text
                x={0}
                y={strokeUnit * 7.2}
                fill="#93c5fd"
                fontSize={strokeUnit * 4.2}
                fontWeight="bold"
                textAnchor="middle"
                style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: strokeUnit * 1.2 }}
              >
                {ps.name}
              </text>
            </g>
          ))}

          {/* Authentic OSM Hospitals (red H) */}
          {BENGALURU_HOSPITALS.map((h) => (
            <g key={h.id} transform={`translate(${h.x}, ${h.z})`}>
              <circle cx={0} cy={0} r={strokeUnit * 3.5} fill="#dc2626" stroke="#fef2f2" strokeWidth={strokeUnit * 0.8} />
              <text x={0} y={strokeUnit * 1.6} fill="#ffffff" fontSize={strokeUnit * 4.5} fontWeight="900" textAnchor="middle">
                H
              </text>
              <text
                x={0}
                y={strokeUnit * 7.4}
                fill="#fca5a5"
                fontSize={strokeUnit * 4.2}
                fontWeight="bold"
                textAnchor="middle"
                style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: strokeUnit * 1.2 }}
              >
                {h.name}
              </text>
            </g>
          ))}

          {/* Active GPS route (vivid royal + sky blue matching 3D ribbon) */}
          {routePath && routePath.length > 1 && (
            <>
              <polyline
                points={routePath.map((p) => `${p[0]},${p[1]}`).join(' ')}
                fill="none"
                stroke="#1d4ed8"
                strokeWidth={strokeUnit * 3.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={routePath.map((p) => `${p[0]},${p[1]}`).join(' ')}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={strokeUnit * 1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Destination Marker */}
          {targetPos && (
            <g>
              <circle cx={targetPos[0]} cy={targetPos[1]} r={strokeUnit * 4.8} fill="#22c55e" opacity="0.28" />
              <circle
                cx={targetPos[0]}
                cy={targetPos[1]}
                r={strokeUnit * 2.6}
                fill="#22c55e"
                stroke="#052e16"
                strokeWidth={strokeUnit * 0.8}
              />
            </g>
          )}

          {/* Picked Candidate Destination Pin */}
          {pickedDest && (
            <g>
              <circle cx={pickedDest.pos[0]} cy={pickedDest.pos[1]} r={strokeUnit * 5.6} fill="#facc15" opacity="0.28" />
              <circle
                cx={pickedDest.pos[0]}
                cy={pickedDest.pos[1]}
                r={strokeUnit * 2.8}
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth={strokeUnit * 0.9}
              />
            </g>
          )}

          {/* Player Position & Directional Arrow (yaw: 0 = +Z South, +PI/2 = +X East) */}
          {playerPos && (
            <g transform={`translate(${playerPos[0]}, ${playerPos[1]}) rotate(${(-playerHeading * 180) / Math.PI})`}>
              <circle cx={0} cy={0} r={strokeUnit * 5.8} fill="#facc15" opacity="0.2" />
              <polygon
                points={`0,${strokeUnit * 5.2} ${-strokeUnit * 3.1},${-strokeUnit * 3.2} 0,${-strokeUnit * 1.4} ${strokeUnit * 3.1},${-strokeUnit * 3.2}`}
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth={strokeUnit * 0.9}
                strokeLinejoin="round"
              />
            </g>
          )}
        </svg>

        {/* Bottom-right Zoom & Recenter Controls */}
        <div className="pointer-events-auto absolute bottom-4 right-4 flex flex-col gap-2">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => applyZoomDelta(1.35)}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-slate-900/90 text-lg font-black text-white shadow-lg hover:bg-slate-800"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => applyZoomDelta(1 / 1.35)}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-slate-900/90 text-lg font-black text-white shadow-lg hover:bg-slate-800"
          >
            −
          </button>
          <button
            type="button"
            aria-label="Recenter on player"
            onClick={() => {
              setCenter(playerPos ? [playerPos[0], playerPos[1]] : [0, 0])
              setZoom(playerPos ? 2.2 : 1.0)
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/50 bg-slate-900/90 text-xs font-black text-amber-300 shadow-lg hover:bg-slate-800"
            title="Center on Player"
          >
            ⌖
          </button>
          <button
            type="button"
            aria-label="Fit entire Bengaluru"
            onClick={() => {
              setCenter([0, 0])
              setZoom(1.0)
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-slate-900/90 text-[10px] font-bold text-slate-200 shadow-lg hover:bg-slate-800"
            title="Full City"
          >
            ALL
          </button>
        </div>

        {/* Bottom-center Destination Confirmation Bar */}
        {pickedDest && onSelectDestination && (
          <div className="pointer-events-auto absolute bottom-16 left-1/2 flex w-[min(92vw,420px)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-amber-400/60 bg-slate-950/95 px-4 py-3 shadow-2xl">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Selected Destination</div>
              <div className="truncate text-sm font-black text-white">{pickedDest.name}</div>
              {playerPos && (
                <div className="text-[11px] text-slate-300">
                  ~{Math.round(Math.hypot(pickedDest.pos[0] - playerPos[0], pickedDest.pos[1] - playerPos[1]))} m straight line
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setPickedDest(null)}
                className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectDestination(pickedDest)
                  setPickedDest(null)
                  onClose()
                }}
                className="rounded-xl bg-blue-500 px-3.5 py-2 text-xs font-black text-white hover:bg-blue-400"
              >
                Navigate →
              </button>
            </div>
          </div>
        )}

        {/* Bottom-left Legend */}
        <div className="pointer-events-auto absolute bottom-4 left-4 flex flex-wrap items-center gap-3 rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-[11px] text-slate-200 shadow-lg">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> You
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> GPS Route
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Destination
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <span className="h-1 w-4 rounded bg-yellow-400" /> Flyover
          </span>
          {hasManualDest && onClearDestination && (
            <button
              type="button"
              onClick={onClearDestination}
              className="rounded-lg bg-rose-500/80 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500"
            >
              Clear Route
            </button>
          )}
          <span className="font-mono text-slate-400">{zoom.toFixed(1)}×</span>
        </div>
      </div>
    </div>
  )
}
