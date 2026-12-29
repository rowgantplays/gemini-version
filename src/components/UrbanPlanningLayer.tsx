import { memo, useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { MAIN_ARTERIALS } from '../../signals'
import { TIMES, type Time } from '../../world'

function makeZoneSign(title: string, sub: string, bg: string, border: string): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 112
  const ctx = c.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 112)
  ctx.strokeStyle = border
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, 504, 104)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(title, 256, 52)
  ctx.fillStyle = border
  ctx.font = 'bold 19px system-ui, -apple-system, sans-serif'
  ctx.fillText(sub, 256, 86)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function ZoneSignboard({
  x,
  y,
  z,
  rotY = 0,
  title,
  sub,
  bg,
  border,
  lit,
}: {
  x: number
  y: number
  z: number
  rotY?: number
  title: string
  sub: string
  bg: string
  border: string
  lit: boolean
}) {
  const tex = useMemo(() => makeZoneSign(title, sub, bg, border), [title, sub, bg, border])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[10.5, 2.3, 0.28]} />
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={lit ? 0.8 : 0.16} roughness={0.35} />
      </mesh>
    </group>
  )
}

/** Elevated concrete Bengaluru-style flyover with sloped ramps, guardrails, median & streetlamps. */
function ElevatedFlyover({
  x,
  z,
  rotY = 0,
  lit,
  shadows,
}: {
  x: number
  z: number
  rotY?: number
  lit: boolean
  shadows: boolean
}) {
  const deckH = 6.2
  const spanLen = 46
  const rampLen = 28
  const width = 10.6
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      {/* Main elevated deck (6.2m clearance so 4.4m sleeper buses pass underneath cleanly) */}
      <mesh position={[0, deckH, 0]} castShadow={shadows} receiveShadow={shadows}>
        <boxGeometry args={[width, 0.85, spanLen]} />
        <meshStandardMaterial color="#334155" roughness={0.86} />
      </mesh>
      {/* Asphalt road deck surface */}
      <mesh position={[0, deckH + 0.44, 0]} receiveShadow={shadows}>
        <boxGeometry args={[width - 0.6, 0.08, spanLen]} />
        <meshStandardMaterial color="#1f2937" roughness={0.82} />
      </mesh>
      {/* Center concrete median barrier */}
      <mesh position={[0, deckH + 0.72, 0]}>
        <boxGeometry args={[0.42, 0.52, spanLen]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
      </mesh>
      {/* Outer steel safety parapets */}
      {[-width / 2 + 0.22, width / 2 - 0.22].map((px) => (
        <mesh key={px} position={[px, deckH + 0.88, 0]} castShadow={shadows}>
          <boxGeometry args={[0.38, 0.88, spanLen]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.55} metalness={0.35} />
        </mesh>
      ))}
      {/* Twin Approach Ramps */}
      {[-1, 1].map((side) => {
        const slope = Math.atan2(deckH, rampLen)
        return (
          <group
            key={side}
            position={[0, deckH / 2, side * (spanLen / 2 + rampLen / 2 - 0.4)]}
            rotation={[side * slope, 0, 0]}
          >
            <mesh castShadow={shadows} receiveShadow={shadows}>
              <boxGeometry args={[width, 0.75, rampLen + 1.0]} />
              <meshStandardMaterial color="#334155" roughness={0.88} />
            </mesh>
            {[-width / 2 + 0.2, width / 2 - 0.2].map((px) => (
              <mesh key={px} position={[px, 0.7, 0]}>
                <boxGeometry args={[0.34, 0.78, rampLen + 1.0]} />
                <meshStandardMaterial color="#94a3b8" roughness={0.55} />
              </mesh>
            ))}
          </group>
        )
      })}
      {/* Heavy reinforced cylindrical concrete piers outside ground carriageway */}
      {[-18, -9, 9, 18].map((pz) => (
        <group key={pz} position={[0, deckH / 2, pz]}>
          <mesh castShadow={shadows} receiveShadow={shadows}>
            <cylinderGeometry args={[0.85, 1.05, deckH, 10]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.88} />
          </mesh>
          <mesh position={[0, deckH / 2 - 0.42, 0]}>
            <boxGeometry args={[width - 1.2, 0.7, 1.5]} />
            <meshStandardMaterial color="#64748b" roughness={0.85} />
          </mesh>
        </group>
      ))}
      {/* Flyover Overhead Lamps */}
      {[-14, 0, 14].map((pz) => (
        <group key={`fl-${pz}`} position={[0, deckH + 0.9, pz]}>
          <mesh position={[0, 1.8, 0]}>
            <cylinderGeometry args={[0.08, 0.1, 3.6, 6]} />
            <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[-1.4, 3.6, 0]}>
            <boxGeometry args={[0.6, 0.14, 0.28]} />
            <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={lit ? 2.5 : 0.1} />
          </mesh>
          <mesh position={[1.4, 3.6, 0]}>
            <boxGeometry args={[0.6, 0.14, 0.28]} />
            <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={lit ? 2.5 : 0.1} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/**
 * Raised median divider strips along the 3 main divided arterial dual carriageways (-60, 0, 60).
 * Stops well before every junction center so vehicles turn & cross cleanly.
 */
function ArterialMedians({ shadows }: { shadows: boolean }) {
  const segments = useMemo(() => {
    const out: { p: [number, number, number]; s: [number, number, number] }[] = []
    for (const v of MAIN_ARTERIALS) {
      for (let a = -90; a <= 90; a += 20) {
        // E-W median curb between intersections
        out.push({ p: [a, 0.12, v], s: [8.8, 0.22, 0.36] })
        // N-S median curb between intersections
        out.push({ p: [v, 0.12, a], s: [0.36, 0.22, 8.8] })
      }
    }
    return out
  }, [])

  return (
    <group>
      {segments.map((m, i) => (
        <mesh key={i} position={m.p} receiveShadow={shadows}>
          <boxGeometry args={m.s} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.86} />
        </mesh>
      ))}
    </group>
  )
}

export const UrbanPlanningLayer = memo(function UrbanPlanningLayer({
  time,
  shadows,
}: {
  time: Time
  shadows: boolean
}) {
  const lit = TIMES[time].night > 0

  return (
    <group>
      {/* Main Arterial Divided Road Medians (-60, 0, 60) */}
      <ArterialMedians shadows={shadows} />

      {/* 2 Elevated Bengaluru-style Flyovers (East Ring & North Arterial corridors) */}
      <ElevatedFlyover x={100} z={0} rotY={0} lit={lit} shadows={shadows} />
      <ElevatedFlyover x={0} z={-100} rotY={Math.PI / 2} lit={lit} shadows={shadows} />

      {/* ZONE 1: TRANSPORT — City Central Railway Station (North-West perimeter, road-connected) */}
      <group position={[-118, 0, -56]}>
        <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[28, 0.16, 46]} />
          <meshStandardMaterial color="#475569" roughness={0.92} />
        </mesh>
        {/* Twin steel rail tracks */}
        {[-7, -1].map((tx) => (
          <group key={tx} position={[tx, 0.19, 0]}>
            <mesh position={[-0.7, 0, 0]}>
              <boxGeometry args={[0.14, 0.1, 44]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.35} />
            </mesh>
            <mesh position={[0.7, 0, 0]}>
              <boxGeometry args={[0.14, 0.1, 44]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.35} />
            </mesh>
          </group>
        ))}
        {/* Sleek Indian Express passenger train coaches parked at Platform 1 */}
        {[-12, 0, 12].map((cz, i) => (
          <group key={cz} position={[-7, 1.85, cz]}>
            <mesh castShadow={shadows}>
              <boxGeometry args={[2.8, 3.1, 10.6]} />
              <meshStandardMaterial color={i === 0 ? '#1d4ed8' : '#0369a1'} roughness={0.38} metalness={0.35} />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <boxGeometry args={[2.86, 0.55, 10.6]} />
              <meshStandardMaterial color="#facc15" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.6, 0]}>
              <boxGeometry args={[2.88, 0.65, 8.8]} />
              <meshStandardMaterial color="#bae6fd" emissive="#fef3c7" emissiveIntensity={lit ? 1.2 : 0.08} roughness={0.12} />
            </mesh>
          </group>
        ))}
        {/* Station Platform & Canopy */}
        <mesh position={[4.8, 0.55, 0]} receiveShadow={shadows}>
          <boxGeometry args={[6.4, 0.9, 36]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
        </mesh>
        <mesh position={[4.8, 4.4, 0]} castShadow={shadows}>
          <boxGeometry args={[7.2, 0.28, 34]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.5} />
        </mesh>
        {/* Main Concourse Building facing city road */}
        <mesh position={[10.5, 3.6, 0]} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[5.5, 7.2, 22]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.78} />
        </mesh>
        <mesh position={[10.5, 7.45, 0]}>
          <boxGeometry args={[6.0, 0.55, 22.8]} />
          <meshStandardMaterial color="#991b1b" roughness={0.55} />
        </mesh>
        <ZoneSignboard
          x={13.5}
          y={6.2}
          z={0}
          rotY={Math.PI / 2}
          title="CITY RAILWAY STATION"
          sub="PLATFORMS 1–2 · PARKING & AUTO STAND"
          bg="#1e3a8a"
          border="#facc15"
          lit={lit}
        />
      </group>

      {/* ZONE 2: HEALTHCARE — Multi-Storey Hospital, Emergency Bay & Pharmacy (South-West edge) */}
      <group position={[-118, 0, 56]}>
        <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[28, 0.16, 36]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.88} />
        </mesh>
        {/* Main Hospital Tower */}
        <mesh position={[-3, 6.2, 0]} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[14, 12.4, 22]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.62} />
        </mesh>
        {/* Blue Hospital glass band windows */}
        {[2.8, 6.0, 9.2].map((wy) => (
          <mesh key={wy} position={[4.08, wy, 0]}>
            <boxGeometry args={[0.16, 1.5, 19]} />
            <meshStandardMaterial color="#7dd3fc" emissive="#bae6fd" emissiveIntensity={lit ? 0.8 : 0.08} roughness={0.14} metalness={0.4} />
          </mesh>
        ))}
        {/* Bold Red Cross Emblem */}
        <group position={[4.18, 10.6, 0]}>
          <mesh><boxGeometry args={[0.2, 2.8, 0.9]} /><meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={lit ? 1.5 : 0.2} /></mesh>
          <mesh><boxGeometry args={[0.2, 0.9, 2.8]} /><meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={lit ? 1.5 : 0.2} /></mesh>
        </group>
        {/* Emergency Bay Canopy & Ambulance Pad */}
        <mesh position={[6.5, 3.2, -5]} castShadow={shadows}>
          <boxGeometry args={[5.5, 0.28, 8.5]} />
          <meshStandardMaterial color="#dc2626" roughness={0.45} />
        </mesh>
        {/* Adjacent Pharmacy & Clinic */}
        <mesh position={[5.2, 2.2, 11]} castShadow={shadows}>
          <boxGeometry args={[7.5, 4.4, 8]} />
          <meshStandardMaterial color="#ecfdf5" roughness={0.72} />
        </mesh>
        <ZoneSignboard
          x={4.4}
          y={12.8}
          z={0}
          rotY={Math.PI / 2}
          title="CITY GENERAL HOSPITAL"
          sub="24×7 EMERGENCY · CLINIC & PHARMACY"
          bg="#0f172a"
          border="#ef4444"
          lit={lit}
        />
      </group>

      {/* ZONE 3: EDUCATION — University / School Campus & Green Playground (North-East perimeter) */}
      <group position={[122, 0, -58]}>
        <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[34, 0.16, 44]} />
          <meshStandardMaterial color="#d6d3d1" roughness={0.92} />
        </mesh>
        {/* Main Academic Building */}
        <mesh position={[5, 4.6, -10]} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[18, 9.2, 12]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.76} />
        </mesh>
        <mesh position={[5, 9.5, -10]}>
          <boxGeometry args={[18.8, 0.65, 12.8]} />
          <meshStandardMaterial color="#9a3412" roughness={0.6} />
        </mesh>
        {/* Central Clock Tower */}
        <mesh position={[5, 11.4, -4.6]} castShadow={shadows}>
          <boxGeometry args={[4.4, 5.2, 3.6]} />
          <meshStandardMaterial color="#fde68a" roughness={0.7} />
        </mesh>
        {/* Green Sports Playground */}
        <mesh position={[2, 0.14, 10]} receiveShadow={shadows}>
          <boxGeometry args={[26, 0.1, 18]} />
          <meshStandardMaterial color="#4d7c0f" roughness={0.94} />
        </mesh>
        <ZoneSignboard
          x={-4.5}
          y={7.4}
          z={-10}
          rotY={-Math.PI / 2}
          title="KARNATAKA UNIVERSITY"
          sub="SCHOOL · COLLEGE · PLAYGROUND"
          bg="#14532d"
          border="#fde047"
          lit={lit}
        />
      </group>

      {/* ZONE 4: RECREATION — Cricket Stadium / Sports Ground with Floodlights (South-East perimeter) */}
      <group position={[126, 0, 62]}>
        {/* Outer Concrete Apron */}
        <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
          <cylinderGeometry args={[26, 26.5, 0.18, 32]} />
          <meshStandardMaterial color="#475569" roughness={0.9} />
        </mesh>
        {/* Lush Cricket Turf Field */}
        <mesh position={[0, 0.18, 0]} receiveShadow={shadows}>
          <cylinderGeometry args={[20.5, 20.5, 0.12, 32]} />
          <meshStandardMaterial color="#15803d" roughness={0.92} />
        </mesh>
        {/* Center Cricket Pitch Strip */}
        <mesh position={[0, 0.25, 0]} receiveShadow={shadows}>
          <boxGeometry args={[2.6, 0.06, 9.8]} />
          <meshStandardMaterial color="#d6b47c" roughness={0.95} />
        </mesh>
        {/* Tiered Spectator Bowl */}
        <mesh position={[0, 2.2, 0]} receiveShadow={shadows}>
          <torusGeometry args={[22.5, 2.4, 8, 32]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.72} />
        </mesh>
        {/* 4 Stadium Floodlight Towers */}
        {[
          [-21, -21],
          [21, -21],
          [-21, 21],
          [21, 21],
        ].map(([fx, fz], i) => (
          <group key={i} position={[fx, 0, fz]}>
            <mesh position={[0, 9.5, 0]} castShadow={shadows}>
              <cylinderGeometry args={[0.32, 0.55, 19, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.45} />
            </mesh>
            <mesh position={[0, 19.2, 0]} rotation={[0.38, Math.atan2(-fx, -fz), 0]}>
              <boxGeometry args={[4.4, 1.8, 0.6]} />
              <meshStandardMaterial color="#ffffff" emissive="#fef9c3" emissiveIntensity={lit ? 3.5 : 0.35} />
            </mesh>
          </group>
        ))}
        <ZoneSignboard
          x={-26}
          y={6.2}
          z={0}
          rotY={-Math.PI / 2}
          title="CHINNASWAMY ARENA"
          sub="SPORTS GROUND · STADIUM PARKING"
          bg="#1e3a8a"
          border="#38bdf8"
          lit={lit}
        />
      </group>

      {/* ZONE 5: INDUSTRIAL — Factories, Warehouses & Logistics Hub (South perimeter) */}
      <group position={[-42, 0, 122]}>
        <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[52, 0.16, 26]} />
          <meshStandardMaterial color="#334155" roughness={0.94} />
        </mesh>
        {[-15, 2, 17].map((fx, i) => (
          <group key={fx} position={[fx, 0, -2]}>
            <mesh position={[0, 3.8, 0]} castShadow={shadows} receiveShadow={shadows}>
              <boxGeometry args={[12.5, 7.6, 14]} />
              <meshStandardMaterial color={i === 1 ? '#64748b' : '#475569'} roughness={0.78} metalness={0.25} />
            </mesh>
            {/* Sawtooth / sloped industrial roof */}
            <mesh position={[0, 8.0, 0]}>
              <boxGeometry args={[13.0, 0.8, 14.5]} />
              <meshStandardMaterial color={i === 0 ? '#b45309' : '#0369a1'} roughness={0.55} />
            </mesh>
            {/* Loading dock shutter */}
            <mesh position={[0, 1.9, -7.08]}>
              <boxGeometry args={[4.4, 3.6, 0.18]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.6} metalness={0.4} />
            </mesh>
          </group>
        ))}
        {/* Tall smokestack chimney */}
        <mesh position={[-22, 11, 5]} castShadow={shadows}>
          <cylinderGeometry args={[0.9, 1.5, 22, 12]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.82} />
        </mesh>
        <ZoneSignboard
          x={0}
          y={8.4}
          z={-12.5}
          rotY={Math.PI}
          title="PEENYA LOGISTICS PARK"
          sub="FACTORIES · WAREHOUSES · FREIGHT BAYS"
          bg="#1f2937"
          border="#f59e0b"
          lit={lit}
        />
      </group>

      {/* ZONE 6: COMMERCIAL — Tech Mall & Dining Plaza (East perimeter north of flyover) */}
      <group position={[62, 0, 120]}>
        <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[42, 0.16, 24]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
        </mesh>
        {/* Flagship Shopping Mall */}
        <mesh position={[-6, 6.4, 0]} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[20, 12.8, 15]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.42} metalness={0.2} />
        </mesh>
        <mesh position={[-6, 6.6, -7.58]}>
          <boxGeometry args={[16, 9.5, 0.2]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={lit ? 0.9 : 0.1} roughness={0.1} metalness={0.65} />
        </mesh>
        {/* Adjacent Glass Corporate Tech Tower */}
        <mesh position={[12, 11.5, 0]} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[11, 23, 12]} />
          <meshStandardMaterial color="#0f172a" roughness={0.2} metalness={0.78} />
        </mesh>
        <ZoneSignboard
          x={-6}
          y={11.8}
          z={-7.8}
          rotY={Math.PI}
          title="ORION COMMERCIAL PLAZA"
          sub="MALL · OFFICES · RESTAURANTS · PARKING"
          bg="#0f172a"
          border="#22d3ee"
          lit={lit}
        />
      </group>
    </group>
  )
})
