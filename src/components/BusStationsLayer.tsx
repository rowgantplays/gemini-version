import { memo, useEffect, useMemo } from 'react'
import { CanvasTexture, SpriteMaterial, SRGBColorSpace } from 'three'
import { CITY_BUS_STATIONS, type CityBusStation } from '../../jobsSystem'
import { getKarnatakaRawHeight } from '../../karnatakaWorld'

function makeStationSignTexture(station: CityBusStation): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!

  // Classic KSRTC / Bengaluru Central teal-emerald header with gold accent
  ctx.fillStyle = '#064e3b'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#facc15'
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8)

  ctx.fillStyle = '#facc15'
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`MAIN BUS STATION · ${station.platforms} PLATFORMS · ${station.parkingSlots} BAYS`, 256, 36)

  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif'
  ctx.fillText(station.name.slice(0, 28), 256, 80)

  ctx.fillStyle = '#a7f3d0'
  ctx.font = 'bold 18px system-ui, -apple-system, sans-serif'
  ctx.fillText(`Routes: ${station.routeCodes.slice(0, 4).join('  ·  ')}`, 256, 110)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function BusStationTerminal({
  station,
  shadows,
  lit,
}: {
  station: CityBusStation
  shadows: boolean
  lit: boolean
}) {
  const signTex = useMemo(() => makeStationSignTexture(station), [station])
  const spriteMat = useMemo(
    () => new SpriteMaterial({ map: signTex, transparent: true, depthWrite: false }),
    [signTex],
  )

  useEffect(() => {
    return () => {
      signTex.dispose()
      spriteMat.dispose()
    }
  }, [signTex, spriteMat])

  const isBlr = station.cityId === 1
  // Position terminal building neatly beside the road junction so buses pull straight in without colliding
  const ox = isBlr ? station.at[0] - 8.5 : station.at[0] + 18
  const oz = isBlr ? station.at[1] - 8.5 : station.at[1] + 16
  const baseY = isBlr ? 0.08 : getKarnatakaRawHeight(ox, oz) + 0.14
  const platCount = Math.min(4, station.platforms)
  const canopyW = isBlr ? 11.5 : 16 + platCount * 2.6
  const canopyD = isBlr ? 8.5 : 11.5

  return (
    <group position={[ox, baseY, oz]}>
      {/* Paved station apron & bus parking bays */}
      <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
        <boxGeometry args={[canopyW + 6, 0.18, canopyD + 7]} />
        <meshStandardMaterial color="#334155" roughness={0.92} />
      </mesh>

      {/* Painted yellow bus bay lines */}
      {Array.from({ length: platCount }).map((_, i) => {
        const bx = -((platCount - 1) * 3.4) / 2 + i * 3.4
        return (
          <group key={i} position={[bx, 0.18, canopyD * 0.42]}>
            <mesh>
              <boxGeometry args={[0.14, 0.02, 5.2]} />
              <meshStandardMaterial color="#facc15" roughness={0.7} />
            </mesh>
            {/* Platform bay curb island */}
            <mesh position={[1.45, 0.16, -2.4]} receiveShadow={shadows}>
              <boxGeometry args={[2.1, 0.32, 3.6]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
            </mesh>
            {/* Passenger waiting bench */}
            <mesh position={[1.45, 0.46, -2.4]}>
              <boxGeometry args={[1.3, 0.24, 0.55]} />
              <meshStandardMaterial color="#0f766e" roughness={0.6} />
            </mesh>
          </group>
        )
      })}

      {/* Steel structural columns */}
      {[-canopyW * 0.42, 0, canopyW * 0.42].map((px) =>
        [-canopyD * 0.36, canopyD * 0.36].map((pz) => (
          <mesh key={`${px}-${pz}`} position={[px, 2.9, pz]} castShadow={shadows}>
            <cylinderGeometry args={[0.24, 0.3, 5.8, 8]} />
            <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.6} />
          </mesh>
        )),
      )}

      {/* Main terminal concourse building (ticket counters, waiting hall & restrooms) */}
      <mesh position={[0, 2.1, -canopyD * 0.32]} castShadow={shadows} receiveShadow={shadows}>
        <boxGeometry args={[canopyW * 0.88, 4.0, canopyD * 0.36]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.78} />
      </mesh>
      {/* Tinted glass concourse windows */}
      <mesh position={[0, 2.2, -canopyD * 0.135]}>
        <boxGeometry args={[canopyW * 0.72, 2.1, 0.08]} />
        <meshStandardMaterial color="#0ea5e9" roughness={0.14} metalness={0.45} />
      </mesh>

      {/* Curved emerald-and-gold terminal roof canopy */}
      <mesh position={[0, 5.9, 0]} castShadow={shadows}>
        <boxGeometry args={[canopyW + 1.8, 0.55, canopyD + 1.2]} />
        <meshStandardMaterial color="#065f46" roughness={0.5} metalness={0.28} />
      </mesh>
      <mesh position={[0, 6.24, 0]}>
        <boxGeometry args={[canopyW + 2.1, 0.16, canopyD + 1.5]} />
        <meshStandardMaterial color="#facc15" roughness={0.42} metalness={0.35} />
      </mesh>

      {/* Front illuminated fascia destination signboard */}
      <mesh position={[0, 5.65, canopyD * 0.5 + 0.62]}>
        <planeGeometry args={[Math.min(11, canopyW * 0.78), 2.2]} />
        <meshStandardMaterial
          map={signTex}
          emissive={lit ? '#10b981' : '#000000'}
          emissiveIntensity={lit ? 0.5 : 0}
          roughness={0.4}
        />
      </mesh>

      {/* Elevated route-info lighting beacon */}
      {lit && (
        <pointLight position={[0, 5.1, canopyD * 0.18]} color="#fef3c7" intensity={28} distance={26} />
      )}

      {/* High-visibility floating station marker for intercity navigation */}
      <sprite position={[0, 11.2, 0]} scale={[18, 4.5, 1]} material={spriteMat} />
    </group>
  )
}

/**
 * Renders EXACTLY ONE main multi-platform bus station per Karnataka city (31 total),
 * connected directly to each city's highway / road junction.
 */
export const BusStationsLayer = memo(function BusStationsLayer({
  shadows,
  lit,
}: {
  shadows: boolean
  lit: boolean
}) {
  return (
    <group name="main-bus-stations-layer">
      {CITY_BUS_STATIONS.map((station) => (
        <BusStationTerminal key={station.cityId} station={station} shadows={shadows} lit={lit} />
      ))}
    </group>
  )
})
