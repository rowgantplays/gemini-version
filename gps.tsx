import { DISTRICTS, ROADS } from './city'
import { ALL_ROAD_SEGMENTS, HIGHWAY_LINKS, KARNATAKA_DISTRICTS, KARNATAKA_VILLAGES, sampleRoadCenter, type KarnatakaDistrict } from './karnatakaWorld'
import { HILL_SAMPLES, RING_RADIUS } from './worldTerrain'
import { WORLD_BRIDGES } from './waterPhysics'
import { findCustomRoadRoute, sampleCustomRoad, type CustomRoadSegment } from './src/modules/roadBuilder'
import { findRoadGraphRoute, worldManager } from './src/modules/worldManager'
import { findOsmRoute } from './src/modules/bengaluruRoadGraph'
import { WORLD_HALF_D, WORLD_HALF_W } from './src/modules/bengaluruOsm'
import { osmWorld } from './src/modules/osmWorldState'

export type P = [number, number]

const near = (v: number) => Math.max(-100, Math.min(100, Math.round(v / 20) * 20))

/** Smart real-scale Bengaluru OSM GPS route generator (exact metric Dijkstra). */
export function route([x, z]: P, [tx, tz]: P, customRoads?: CustomRoadSegment[]): P[] {
  const activeOsm = osmWorld.get()
  if (activeOsm) {
    return findOsmRoute(x, z, tx, tz, activeOsm.graph).points
  }

  const withinLocal = Math.abs(x) <= 220 && Math.abs(z) <= 220 && Math.abs(tx) <= 220 && Math.abs(tz) <= 220

  // Prefer the single authoritative shared RoadGraph (respects Starter Town, one-way, bridges, demolished roads)
  const sharedGraph = worldManager.getActiveGraph()
  if (sharedGraph && withinLocal) {
    const graphPath = findRoadGraphRoute(x, z, tx, tz, sharedGraph)
    if (graphPath && graphPath.length >= 2) return graphPath
    // In Starter Town mode (no base grid), do NOT invent phantom routes across empty land
    if (!sharedGraph.includeBaseGrid) return [[x, z], [tx, tz]]
  }

  // Fallback: prefer dynamically-constructed custom road paths when they connect/shorten the trip
  if (customRoads && customRoads.length > 0 && withinLocal) {
    const customPath = findCustomRoadRoute(x, z, tx, tz, customRoads)
    if (customPath && customPath.length >= 2) return customPath
  }

  const insideA = Math.abs(x) <= 105 && Math.abs(z) <= 105
  const insideB = Math.abs(tx) <= 105 && Math.abs(tz) <= 105

  if (insideA && insideB) {
    const row = near((z + tz) / 2)
    if (Math.abs(x - tx) < 2) return [[x, z], [tx, tz]]
    const onRow = Math.abs(z - near(z)) < 2.5
    const col = near(x)
    return onRow
      ? [[x, z], [near(tx), near(z)], [tx, tz]]
      : [[x, z], [col, z], [col, row], [tx, row], [tx, tz]]
  }

  // Long-distance Karnataka inter-district route along real connected highways & bridges
  if (Math.abs(x) > 220 || Math.abs(z) > 220 || Math.abs(tx) > 220 || Math.abs(tz) > 220) {
    const nearestDistId = (px: number, pz: number): number => {
      let best = KARNATAKA_DISTRICTS[0]
      let bd = Infinity
      for (const d of KARNATAKA_DISTRICTS) {
        const dd = Math.hypot(px - d.x, pz - d.z)
        if (dd < bd) { bd = dd; best = d }
      }
      return best.id
    }
    const startId = nearestDistId(x, z)
    const endId = nearestDistId(tx, tz)
    if (startId === endId) return [[x, z], [tx, tz]]
    // Dijkstra over HIGHWAY_LINKS
    const adj = new Map<number, { to: number; w: number }[]>()
    const byId = new Map(KARNATAKA_DISTRICTS.map((d) => [d.id, d]))
    for (const d of KARNATAKA_DISTRICTS) adj.set(d.id, [])
    for (const [a, b] of HIGHWAY_LINKS) {
      const da = byId.get(a)!, db = byId.get(b)!
      const w = Math.hypot(da.x - db.x, da.z - db.z)
      adj.get(a)!.push({ to: b, w })
      adj.get(b)!.push({ to: a, w })
    }
    const distMap = new Map<number, number>([[startId, 0]])
    const prev = new Map<number, number>()
    const unvis = new Set(KARNATAKA_DISTRICTS.map((d) => d.id))
    while (unvis.size > 0) {
      let u = -1, best = Infinity
      for (const id of unvis) {
        const dv = distMap.get(id) ?? Infinity
        if (dv < best) { best = dv; u = id }
      }
      if (u === -1 || u === endId) break
      unvis.delete(u)
      for (const e of adj.get(u) ?? []) {
        const alt = best + e.w
        if (alt < (distMap.get(e.to) ?? Infinity)) {
          distMap.set(e.to, alt)
          prev.set(e.to, u)
        }
      }
    }
    const chain: number[] = []
    let cur: number | undefined = endId
    while (cur !== undefined) {
      chain.unshift(cur)
      cur = prev.get(cur)
    }
    const pts: P[] = [[x, z]]
    for (let i = 0; i < chain.length - 1; i++) {
      const aId = chain[i], bId = chain[i + 1]
      const seg = ALL_ROAD_SEGMENTS.find((s) => {
        const da = byId.get(aId)!, db = byId.get(bId)!
        return !s.isRural && ((s.ax === da.x && s.az === da.z && s.bx === db.x && s.bz === db.z) || (s.ax === db.x && s.az === db.z && s.bx === da.x && s.bz === da.z))
      })
      if (seg) {
        const da = byId.get(aId)!
        const forward = seg.ax === da.x && seg.az === da.z
        for (let k = 1; k <= 3; k++) {
          pts.push(sampleRoadCenter(seg, forward ? k / 4 : 1 - k / 4))
        }
      }
      const nextD = byId.get(bId)!
      pts.push([nextD.x, nextD.z])
    }
    pts.push([tx, tz])
    return pts
  }

  // Ring Highway / outskirts route: snap cleanly through the nearest cardinal connector (x=0 or z=0)
  const clampR = (v: number) => Math.max(-RING_RADIUS, Math.min(RING_RADIUS, v))
  const snapRing = (px: number, pz: number): P[] => {
    if (Math.abs(px) <= 105 && Math.abs(pz) <= 105) {
      // Exit city block grid via nearest cardinal axis out to Ring Highway
      const useEw = Math.abs(px) >= Math.abs(pz)
      if (useEw) {
        const sx = (px >= 0 ? 1 : -1) * RING_RADIUS
        return [[px, pz], [px, 0], [sx, 0]]
      }
      const sz = (pz >= 0 ? 1 : -1) * RING_RADIUS
      return [[px, pz], [0, pz], [0, sz]]
    }
    // Snap onto Ring Highway perimeter
    if (Math.abs(Math.abs(px) - RING_RADIUS) < 12) return [[clampR(px), clampR(pz)]]
    if (Math.abs(Math.abs(pz) - RING_RADIUS) < 12) return [[clampR(px), clampR(pz)]]
    return [[px, pz], [clampR(px), clampR(pz)]]
  }

  const startLeg = snapRing(x, z)
  const endLeg = snapRing(tx, tz).reverse()
  const aEnd = startLeg[startLeg.length - 1]
  const bStart = endLeg[0]

  // Connect along the Ring Highway perimeter corners instead of cutting diagonally across the city
  const ringMid: P[] = []
  if (Math.abs(aEnd[0] - bStart[0]) > 4 && Math.abs(aEnd[1] - bStart[1]) > 4) {
    if (Math.abs(Math.abs(aEnd[0]) - RING_RADIUS) < 6) {
      ringMid.push([aEnd[0], bStart[1]])
    } else {
      ringMid.push([bStart[0], aEnd[1]])
    }
  }
  return [...startLeg, ...ringMid, ...endLeg]
}

const hillPathD = HILL_SAMPLES.filter((_, i) => i % 4 === 0)
  .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(0)} ${p.z.toFixed(0)}`)
  .join(' ')

export function MapView({
  path,
  me,
  target,
  size,
  stateMode = false,
  onSelectDistrict,
  customRoads,
  emptyCityMode = false,
}: {
  path?: P[]
  me?: P
  target?: P
  size: number
  stateMode?: boolean
  onSelectDistrict?: (d: KarnatakaDistrict) => void
  customRoads?: CustomRoadSegment[]
  emptyCityMode?: boolean
}) {
  const activeOsm = osmWorld.get()
  if (activeOsm) {
    // Minimap centered smoothly on player (900m window) when driving, full 4.56×3.78km when no active path
    const fullView = !path || size >= 220
    const cx = fullView || !me ? 0 : me[0]
    const cz = fullView || !me ? 0 : me[1]
    const halfSpan = fullView ? Math.max(WORLD_HALF_W, WORLD_HALF_D) * 1.03 : 420
    const vb = `${cx - halfSpan} ${cz - halfSpan} ${halfSpan * 2} ${halfSpan * 2}`
    const strokeUnit = fullView ? 12 : 4.2
    const majorRoads = activeOsm.data.roads.filter((r) =>
      fullView
        ? r.c === 'motorway' || r.c === 'trunk' || r.c === 'primary' || r.c === 'secondary'
        : r.c !== 'service',
    )
    const visibleWater = activeOsm.index.water.filter((w) =>
      fullView || (Math.abs(w.cx - cx) < halfSpan + 220 && Math.abs(w.cz - cz) < halfSpan + 220),
    )
    const visibleParks = activeOsm.index.parks.filter((p) =>
      p.area > (fullView ? 2500 : 400) &&
      (fullView || (Math.abs(p.cx - cx) < halfSpan + 220 && Math.abs(p.cz - cz) < halfSpan + 220)),
    )

    return (
      <svg
        viewBox={vb}
        width={size}
        height={size}
        className="max-w-full rounded-xl border border-emerald-400/35 bg-[#0f172a]"
        role="img"
        aria-label="Real-Scale Bengaluru OpenStreetMap GPS"
      >
        <rect x={cx - halfSpan} y={cz - halfSpan} width={halfSpan * 2} height={halfSpan * 2} fill="#141e27" />
        {/* Real OSM Parks & Green Cover */}
        {visibleParks.map((p, i) => (
          <polygon
            key={`pk-${i}`}
            points={p.poly.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
            fill="#1e4d33"
            opacity="0.82"
          />
        ))}
        {/* Real OSM Water Bodies */}
        {visibleWater.map((w, i) => (
          <polygon
            key={`wt-${i}`}
            points={w.poly.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
            fill="#155e75"
            opacity="0.92"
          />
        ))}
        {/* Real OSM Roads */}
        {majorRoads.map((r, i) => {
          const isMajor = r.c === 'motorway' || r.c === 'trunk' || r.c === 'primary'
          const isSec = r.c === 'secondary'
          const sw = isMajor ? strokeUnit * 1.4 : isSec ? strokeUnit * 0.95 : strokeUnit * 0.55
          return (
            <polyline
              key={`rd-${i}`}
              points={r.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
              fill="none"
              stroke={r.b === 1 ? '#eab308' : isMajor ? '#94a3b8' : isSec ? '#64748b' : '#334155'}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={isMajor ? 0.95 : 0.72}
            />
          )
        })}
        {/* Active Metric GPS Route */}
        {path && path.length > 1 && (
          <polyline
            points={path.map((p) => `${p[0]},${p[1]}`).join(' ')}
            fill="none"
            stroke="#22d3ee"
            strokeWidth={strokeUnit * 2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {/* Destination / Pickup Marker */}
        {target && (
          <g>
            <circle cx={target[0]} cy={target[1]} r={strokeUnit * 4.4} fill="#22d3ee" opacity="0.28" />
            <circle cx={target[0]} cy={target[1]} r={strokeUnit * 2.6} fill="#22d3ee" stroke="#083344" strokeWidth={strokeUnit * 0.9} />
          </g>
        )}
        {/* Player Marker */}
        {me && (
          <circle
            cx={me[0]}
            cy={me[1]}
            r={strokeUnit * 3.1}
            fill="#facc15"
            stroke="#111827"
            strokeWidth={strokeUnit * 1.0}
          />
        )}
        {/* Scale / OSM Label */}
        {fullView && (
          <text
            x={0}
            y={WORLD_HALF_D - 90}
            fill="#94a3b8"
            fontSize="135"
            fontWeight="bold"
            textAnchor="middle"
          >
            MG Road · Real-Scale Bengaluru (OSM)
          </text>
        )}
      </svg>
    )
  }

  const inOuterState =
    stateMode ||
    (me && (Math.abs(me[0]) > 235 || Math.abs(me[1]) > 235)) ||
    (target && (Math.abs(target[0]) > 235 || Math.abs(target[1]) > 235)) ||
    !path

  if (inOuterState) {
    return (
      <svg
        viewBox="-1220 -1320 2060 2320"
        width={size}
        height={size}
        className="max-w-full rounded-xl border border-amber-400/30 bg-[#0b2f28]"
        role="img"
        aria-label="Complete Karnataka 31 Districts Map"
      >
        {/* Arabian Sea Western Coast */}
        <rect x="-1220" y="-1320" width="210" height="2320" fill="#0c4a6e" />
        <text x="-1125" y="-180" fill="#bae6fd" fontSize="58" fontWeight="bold" textAnchor="middle" transform="rotate(-90 -1125 -180)">
          ARABIAN SEA
        </text>

        {/* Western Ghats Forest Belt */}
        <path d="M-860 -980 Q-760 -420 -820 120 Q-760 460 -620 740" fill="none" stroke="#14532d" strokeWidth="140" strokeLinecap="round" opacity="0.65" />

        {/* Rural Village Roads */}
        {ALL_ROAD_SEGMENTS.filter((s) => s.isRural).map((s, i) => (
          <line key={`r-${i}`} x1={s.ax} y1={s.az} x2={s.bx} y2={s.bz} stroke="#a89f91" strokeWidth="6" strokeDasharray="10 8" opacity="0.7" />
        ))}

        {/* Inter-District National & State Highways */}
        {ALL_ROAD_SEGMENTS.filter((s) => !s.isRural).map((s, i) => (
          <line key={`h-${i}`} x1={s.ax} y1={s.az} x2={s.bx} y2={s.bz} stroke="#cbd5e1" strokeWidth="14" strokeLinecap="round" opacity="0.9" />
        ))}

        {/* Small Rural Villages */}
        {KARNATAKA_VILLAGES.map((v) => (
          <circle key={v.name} cx={v.x} cy={v.z} r="10" fill="#d6d3d1" opacity="0.75" />
        ))}

        {/* Active GPS Route Line */}
        {path && path.length > 1 && (
          <polyline points={path.map((p) => `${p[0]},${p[1]}`).join(' ')} fill="none" stroke="#22d3ee" strokeWidth="22" strokeLinecap="round" />
        )}

        {/* All 31 Unique Official Karnataka Districts */}
        {KARNATAKA_DISTRICTS.map((d) => {
          const isHub = d.id === 1
          return (
            <g
              key={d.id}
              style={{ cursor: onSelectDistrict ? 'pointer' : 'default' }}
              onClick={() => onSelectDistrict?.(d)}
            >
              <circle
                cx={d.x}
                cy={d.z}
                r={isHub ? 48 : 26}
                fill={d.color}
                stroke="#022c22"
                strokeWidth="8"
              />
              {!path && (
                <text
                  x={d.x}
                  y={d.z - (isHub ? 58 : 34)}
                  fill="#ffffff"
                  fontSize={isHub ? 46 : 30}
                  fontWeight="bold"
                  textAnchor="middle"
                  style={{ paintOrder: 'stroke', stroke: '#022c22', strokeWidth: 8 }}
                >
                  {d.name.replace(' Urban', '')}
                </text>
              )}
            </g>
          )
        })}

        {target && <circle cx={target[0]} cy={target[1]} r="42" fill="#22d3ee" stroke="#000" strokeWidth="8" />}
        {me && <circle cx={me[0]} cy={me[1]} r="44" fill="#facc15" stroke="#000" strokeWidth="10" />}
      </svg>
    )
  }

  const expanded =
    (me && (Math.abs(me[0]) > 102 || Math.abs(me[1]) > 102)) ||
    (target && (Math.abs(target[0]) > 102 || Math.abs(target[1]) > 102))
  const vb = expanded ? '-235 -235 470 470' : '-145 -145 290 290'
  const scaleW = expanded ? 2.2 : 1.4

  return (
    <svg
      viewBox={vb}
      width={size}
      height={size}
      className="max-w-full rounded-lg bg-emerald-950"
      role="img"
      aria-label="Bengaluru city minimap"
    >
      <ellipse cx="88" cy="-205" rx="82" ry="42" fill="#1b4332" opacity="0.85" />
      <ellipse cx="-85" cy="-195" rx="68" ry="34" fill="#1b4332" opacity="0.7" />
      <rect
        x={-RING_RADIUS}
        y={-RING_RADIUS}
        width={RING_RADIUS * 2}
        height={RING_RADIUS * 2}
        fill="none"
        stroke="#94a3b8"
        strokeWidth={scaleW * 2.2}
      />
      <path d={`M0 ${-RING_RADIUS}V-100M0 100V${RING_RADIUS}M${-RING_RADIUS} 0H-100M100 0H${RING_RADIUS}`} stroke="#94a3b8" strokeWidth={scaleW * 2} />
      <path d={hillPathD} fill="none" stroke="#d6d3d1" strokeWidth={scaleW * 1.8} />
      <line x1="14" y1={RING_RADIUS} x2="86" y2={RING_RADIUS} stroke="#f59e0b" strokeWidth={scaleW * 2.6} />
      <line x1="73" y1={-RING_RADIUS} x2="111" y2={-RING_RADIUS} stroke="#38bdf8" strokeWidth={scaleW * 2.6} />
      {!emptyCityMode && ROADS.map((r) => (
        <path key={r} d={`M${r} -100V100M-100 ${r}H100`} stroke="#64748b" strokeWidth={scaleW} />
      ))}
      {/* Player-built custom roads & roundabouts */}
      {customRoads?.map((cr) => {
        if (cr.kind === 'roundabout') {
          return (
            <circle
              key={cr.id}
              cx={cr.ax}
              cy={cr.az}
              r={cr.radius ?? 9.5}
              fill="none"
              stroke={cr.damaged ? '#f97316' : cr.lanes === 2 ? '#facc15' : '#38bdf8'}
              strokeWidth={scaleW * (cr.lanes === 2 ? 2.2 : 1.4)}
            />
          )
        }
        const pts = sampleCustomRoad(cr, cr.kind === 'curved' ? 10 : 2)
        return (
          <polyline
            key={cr.id}
            points={pts.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ')}
            fill="none"
            stroke={cr.damaged ? '#f97316' : cr.lanes === 2 ? '#e2e8f0' : '#94a3b8'}
            strokeWidth={scaleW * (cr.lanes === 2 ? 2.2 : 1.35)}
            strokeLinecap="round"
          />
        )
      })}
      {/* Highlight connected river bridges */}
      {WORLD_BRIDGES.filter((b) => Math.abs(b.x) < 200 && Math.abs(b.z) < 200).map((b) => (
        <circle key={b.id} cx={b.x} cy={b.z} r={scaleW * 2.2} fill="#fbbf24" opacity="0.85" />
      ))}
      {path && path.length > 1 && (
        <polyline points={path.map((p) => `${p[0]},${p[1]}`).join(' ')} fill="none" stroke="#22d3ee" strokeWidth={scaleW * 3.2} />
      )}
      {target && <circle cx={target[0]} cy={target[1]} r={scaleW * 4} fill="#22d3ee" />}
      {me && <circle cx={me[0]} cy={me[1]} r={scaleW * 4.2} fill="#facc15" stroke="#000" strokeWidth={scaleW * 0.9} />}
      {!path && DISTRICTS.map((d) => (
        <text key={d.name} x={d.x} y={d.z} fill="#ffffff" fontSize="13" fontWeight="bold" textAnchor="middle">
          {d.name}
        </text>
      ))}
    </svg>
  )
}
