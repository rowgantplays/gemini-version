import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Sky } from '@react-three/drei'
import { useBuildingKit } from './kit'
import {
  createStreetlampGeos,
  getAsphaltNormalMap,
  getAsphaltRoughnessMap,
  getAsphaltTexture,
  getFootpathTexture,
  getWetRoadProps,
} from './environmentAssets'
import type { LightingQuality, ReflectionQuality } from './graphicsSettings'
import { ZONES, zoneData } from './zones'
import { lamps } from './city'
import { world } from './signals'
import { vehicleNight } from './vehicleModels'
import type { IstClockSnapshot } from './src/modules/istTime'

const night = { value: 0 }
function glow(test: string, light: string) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  m.onBeforeCompile = (s) => {
    s.uniforms.night = night
    s.fragmentShader =
      'uniform float night;\n' +
      s.fragmentShader
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness; float lit = ${test}; if (lit > .5) roughnessFactor = .15;`)
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += lit * night * ${light};`)
  }
  m.customProgramCacheKey = () => test
  return m
}
export const cityMat = glow('step(vColor.r*1.5, vColor.b)*step(vColor.b,.3)', 'vec3(.9,.6,.25)')
export const carMat = glow('max(step(.9,vColor.r)*step(.7,vColor.g)*step(vColor.b,.5), step(.9,vColor.r)*step(vColor.g,.02))', 'vColor.rgb*2.')

export const TIMES = {
  Morning: {
    sky: '#e8c9a8',
    fog: '#dfcab2',
    sun: '#ffd2a3',
    ground: '#665b4a',
    power: 1.85,
    amb: 0.96,
    pos: [130, 40, 48] as [number, number, number],
    night: 0,
    turbidity: 6.5,
    rayleigh: 1.45,
  },
  Day: {
    sky: '#9bc4e6',
    fog: '#b8d1e4',
    sun: '#fff4df',
    ground: '#626852',
    power: 2.45,
    amb: 1.18,
    pos: [76, 128, 46] as [number, number, number],
    night: 0,
    turbidity: 3.8,
    rayleigh: 0.95,
  },
  Evening: {
    sky: '#cc8664',
    fog: '#c48d72',
    sun: '#ff965a',
    ground: '#4f3f36',
    power: 1.55,
    amb: 0.78,
    pos: [-130, 24, 38] as [number, number, number],
    night: 0.55,
    turbidity: 8.5,
    rayleigh: 2.1,
  },
  Night: {
    sky: '#071022',
    fog: '#0b162c',
    sun: '#8ba4e8',
    ground: '#182133',
    power: 0.58,
    amb: 0.68,
    pos: [-48, 95, -62] as [number, number, number],
    night: 1,
    turbidity: 1,
    rayleigh: 0.45,
  },
}
export type Time = keyof typeof TIMES

const o = new Object3D()
const _col = new Color()
type At = [number, number, number, number, number, number] // x y z sx sy sz

function place(list: At[], tint = false) {
  return (m: InstancedMesh | null) => {
    if (!m) return
    for (let i = 0; i < list.length; i++) {
      const [x, y, z, sx, sy, sz] = list[i]
      o.position.set(x, y, z)
      o.rotation.set(0, 0, 0)
      o.scale.set(sx, sy, sz)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      if (tint) m.setColorAt(i, _col.setScalar(0.84 + ((i * 37) % 17) / 100))
    }
    m.instanceMatrix.needsUpdate = true
    if (tint && m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }
}

// 24 layered 4-puff cumulus cloud clusters (96 shaded spheres drifting gently overhead)
const clouds: At[] = Array.from({ length: 24 }, (_, i) => {
  const cx = (i % 6) * 86 - 215 + ((i * 19) % 34)
  const cy = 94 + (i % 4) * 6.5
  const cz = Math.floor(i / 6) * 90 - 155 + ((i * 29) % 30)
  const base = 9.5 + (i % 5) * 2.2
  return [
    [cx, cy, cz, base, 3.6, base * 0.68],
    [cx - base * 0.58, cy - 0.8, cz + base * 0.16, base * 0.72, 2.8, base * 0.56],
    [cx + base * 0.62, cy - 0.5, cz - base * 0.12, base * 0.78, 3.0, base * 0.58],
    [cx + base * 0.08, cy + 1.9, cz + base * 0.06, base * 0.58, 3.1, base * 0.52],
  ] as At[]
}).flat()

export type Weather = 'clear' | 'fog' | 'rain' | 'storm'

export function Atmosphere({
  time,
  istClock,
  weather = 'clear',
  shadows,
  shadowMapSize = 1024,
  shadowDistance = 98,
  reflectionQuality = 'Medium',
  lightingQuality = 'Standard',
  viewDistance = 1200,
  ambientOcclusion = true,
}: {
  time: Time
  istClock?: IstClockSnapshot
  weather?: Weather
  shadows: boolean
  shadowMapSize?: number
  shadowDistance?: number
  reflectionQuality?: ReflectionQuality
  lightingQuality?: LightingQuality
  viewDistance?: number
  ambientOcclusion?: boolean
}) {
  const t = TIMES[time]
  const nightLevel = istClock ? istClock.nightFactor : t.night
  const activePos = istClock ? istClock.celestialPos : t.pos
  const activeSky = istClock ? istClock.skyHex : t.sky
  const activeFog = istClock ? istClock.fogHex : t.fog
  const activeSun = istClock ? istClock.sunHex : t.sun
  const activeGround = istClock ? istClock.groundHex : t.ground
  const activePower = istClock ? istClock.sunPower : t.power
  const activeAmb = istClock ? istClock.ambPower : t.amb
  const dark = nightLevel >= 0.88
  const overcast = weather === 'rain' || weather === 'storm'
  const envEnabled = reflectionQuality !== 'Off'
  const skyColor =
    weather === 'storm'
      ? dark
        ? '#070e1d'
        : '#3d4c5c'
      : weather === 'rain'
        ? dark
          ? '#091426'
          : '#6a7f91'
        : weather === 'fog'
          ? dark
            ? '#162033'
            : '#cbd5dc'
          : activeSky
  const fogColor = weather === 'fog' ? (dark ? '#1e293b' : '#b7c7cf') : overcast ? skyColor : activeFog
  const baseFogFar = Math.max(420, viewDistance + 600)
  const fogNear =
    weather === 'fog'
      ? Math.min(75, baseFogFar * 0.22)
      : weather === 'storm'
        ? Math.min(180, baseFogFar * 0.26)
        : weather === 'rain'
          ? Math.min(260, baseFogFar * 0.28)
          : baseFogFar * 0.34
  const fogFar =
    weather === 'fog'
      ? Math.min(480, baseFogFar)
      : weather === 'storm'
        ? Math.min(920, baseFogFar)
        : weather === 'rain'
          ? Math.min(1250, baseFogFar)
          : Math.max(1850, baseFogFar)
  const sunPower =
    (weather === 'storm'
      ? activePower * 0.42
      : weather === 'rain'
        ? activePower * 0.64
        : weather === 'fog'
          ? activePower * 0.72
          : activePower) * (lightingQuality === 'Enhanced' ? 1.08 : lightingQuality === 'Basic' ? 0.92 : 1.0)
  const ambPower = (overcast ? activeAmb * 0.85 : activeAmb) * (ambientOcclusion ? 0.92 : 1.08)
  const shadowHalf = Math.max(40, shadowDistance)

  const { gl, scene } = useThree()
  const sunRef = useRef<DirectionalLight>(null)
  const cloudsRef = useRef<InstancedMesh>(null)
  const lastSnap = useRef<[number, number]>([99999, 99999])

  useEffect(() => {
    if (!envEnabled) {
      scene.environment = null
      return
    }
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
    const prev = scene.environment
    scene.environment = env.texture
    return () => {
      scene.environment = prev
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene, envEnabled])

  useEffect(() => {
    night.value = overcast && !dark ? Math.max(nightLevel, 0.35) : nightLevel
    vehicleNight.value = overcast && !dark ? Math.max(nightLevel, 0.45) : nightLevel
  }, [nightLevel, overcast, dark])

  // Follow player across all 31 Karnataka districts with texel-snapped shadow frustum + gently drifting clouds
  useFrame(({ clock }) => {
    if (cloudsRef.current && !dark) {
      cloudsRef.current.position.x = Math.sin(clock.elapsedTime * 0.012) * 32
    }
    const sun = sunRef.current
    if (!sun || !shadows || shadowMapSize <= 0) return
    const texel = (shadowHalf * 2) / shadowMapSize
    const sx = Math.round(world.player[0] / texel) * texel
    const sz = Math.round(world.player[1] / texel) * texel
    if (sx === lastSnap.current[0] && sz === lastSnap.current[1]) return
    lastSnap.current[0] = sx
    lastSnap.current[1] = sz
    sun.target.position.set(sx, 0, sz)
    sun.position.set(sx + activePos[0] * 0.85, activePos[1], sz + activePos[2] * 0.85)
    sun.target.updateMatrixWorld()
  })

  return (
    <>
      <color attach="background" args={[skyColor]} />
      <fog attach="fog" args={[fogColor, fogNear, fogFar]} />
      {!dark && !overcast && weather !== 'fog' && (
        <Sky
          distance={Math.max(2800, viewDistance + 1200)}
          sunPosition={activePos}
          turbidity={t.turbidity + nightLevel * 2.5}
          rayleigh={Math.max(0.35, t.rayleigh * (1 - nightLevel * 0.45))}
          mieCoefficient={0.005}
          mieDirectionalG={0.78}
        />
      )}
      <hemisphereLight args={[skyColor, ambientOcclusion ? new Color(activeGround).multiplyScalar(0.72) : activeGround, ambPower]} />
      <directionalLight
        ref={sunRef}
        key={`${shadows}-${shadowMapSize}-${shadowHalf}`}
        position={activePos}
        color={overcast ? '#cbd5e1' : activeSun}
        intensity={sunPower}
        castShadow={shadows && shadowMapSize > 0}
        shadow-mapSize={[Math.max(256, shadowMapSize), Math.max(256, shadowMapSize)]}
        shadow-camera-left={-shadowHalf}
        shadow-camera-right={shadowHalf}
        shadow-camera-top={shadowHalf}
        shadow-camera-bottom={-shadowHalf}
        shadow-camera-near={10}
        shadow-camera-far={Math.max(360, shadowHalf * 3.2)}
        shadow-bias={-0.0004}
        shadow-normalBias={0.032}
        shadow-radius={3.5}
      />
      {lightingQuality === 'Enhanced' && (
        <directionalLight
          position={[-activePos[0] * 0.7, 55, -activePos[2] * 0.7]}
          color={dark ? '#4f6eb8' : '#b8d8ff'}
          intensity={dark ? 0.25 : overcast ? 0.22 : 0.34}
        />
      )}
      {!dark && (
        <instancedMesh
          args={[undefined, undefined, clouds.length]}
          ref={(m) => {
            cloudsRef.current = m
            place(clouds, true)(m)
          }}
        >
          <sphereGeometry args={[1, 10, 7]} />
          <meshStandardMaterial
            color={overcast ? '#667584' : nightLevel > 0.25 ? '#f5c7a9' : time === 'Morning' ? '#f5e6d5' : '#f2f6fa'}
            roughness={0.98}
            metalness={0}
            transparent
            opacity={overcast ? 0.78 : Math.max(0.28, (time === 'Day' ? 0.62 : 0.46) * (1 - nightLevel * 0.35))}
            fog={false}
            depthWrite={false}
          />
        </instancedMesh>
      )}
      {nightLevel > 0.08 && (
        <instancedMesh
          args={[undefined, undefined, lamps.length]}
          ref={place(lamps.map(([x, , z]) => [x, 0.27, z, 1, 1, 1]))}
        >
          <cylinderGeometry args={[2.9, 2.9, 0.02, 12]} />
          <meshBasicMaterial
            color="#ffba5a"
            transparent
            opacity={0.26 * nightLevel}
            blending={AdditiveBlending}
            depthWrite={false}
          />
        </instancedMesh>
      )}
    </>
  )
}

function Zone({
  id,
  cleared,
  pick,
  shadows,
  time,
  weather = 'clear',
  reflectionQuality = 'Medium',
}: {
  id: string
  cleared: string[]
  pick?: (id: string) => void
  shadows: boolean
  time: Time
  weather?: Weather
  reflectionQuality?: ReflectionQuality
}) {
  const d = useMemo(() => zoneData(id), [id])
  const kit = useBuildingKit()
  const asphalt = useMemo(() => getAsphaltTexture(), [])
  const asphaltNormal = useMemo(() => getAsphaltNormalMap(), [])
  const asphaltRough = useMemo(() => getAsphaltRoughnessMap(), [])
  const footpath = useMemo(() => getFootpathTexture(), [])
  const lampGeos = useMemo(() => createStreetlampGeos(), [])
  const wetProps = useMemo(() => getWetRoadProps(weather, reflectionQuality, 0.9), [weather, reflectionQuality])
  const lit = TIMES[time].night > 0

  const lampMats = useMemo(
    () =>
      d.walks.map((w) => [w[0] - 7.5, 0.2, w[2] - 7.5] as [number, number, number]),
    [d.walks],
  )

  return (
    <>
      <instancedMesh args={[undefined, undefined, d.roads.length]} ref={place(d.roads)} receiveShadow={shadows}>
        <boxGeometry />
        <meshStandardMaterial
          map={asphalt}
          normalMap={asphaltNormal}
          roughnessMap={asphaltRough}
          roughness={wetProps.roughness}
          metalness={wetProps.metalness}
          envMapIntensity={wetProps.envMapIntensity}
        />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, d.walks.length]} ref={place(d.walks)} receiveShadow={shadows}>
        <boxGeometry />
        <meshStandardMaterial map={footpath} roughness={0.86} metalness={0.02} />
      </instancedMesh>
      <instancedMesh
        args={[lampGeos.poleGeo, undefined, lampMats.length]}
        ref={(m) => {
          if (!m) return
          for (let i = 0; i < lampMats.length; i++) {
            const [lx, ly, lz] = lampMats[i]
            o.position.set(lx, ly, lz)
            o.rotation.set(0, Math.PI * 0.75, 0)
            o.scale.setScalar(1)
            o.updateMatrix()
            m.setMatrixAt(i, o.matrix)
          }
          m.instanceMatrix.needsUpdate = true
          m.computeBoundingSphere()
        }}
      >
        <meshStandardMaterial vertexColors roughness={0.45} metalness={0.55} />
      </instancedMesh>
      <instancedMesh
        args={[lampGeos.bulbGeo, undefined, lampMats.length]}
        ref={(m) => {
          if (!m) return
          for (let i = 0; i < lampMats.length; i++) {
            const [lx, ly, lz] = lampMats[i]
            o.position.set(lx, ly, lz)
            o.rotation.set(0, Math.PI * 0.75, 0)
            o.scale.setScalar(1)
            o.updateMatrix()
            m.setMatrixAt(i, o.matrix)
          }
          m.instanceMatrix.needsUpdate = true
          m.computeBoundingSphere()
        }}
      >
        <meshStandardMaterial
          color={lit ? '#ffdfa0' : '#f1ede0'}
          emissive={lit ? '#ffb444' : '#000000'}
          emissiveIntensity={lit ? 2.2 : 0}
          roughness={0.25}
        />
      </instancedMesh>

      {/* Real GLB buildings (building_A..H.glb) replacing all primitive cube buildings */}
      {kit.map((asset, modelIdx) => {
        const list = d.homes.filter(
          (h, idx) => (h.k + idx) % kit.length === modelIdx && !cleared.includes(`${h.x},${h.z}`),
        )
        if (!list.length) return null
        return (
          <instancedMesh
            key={`${id}-${modelIdx}-${list.length}-${shadows}`}
            args={[asset.geo, asset.mat, list.length]}
            castShadow={shadows}
            receiveShadow={shadows}
            onClick={(e) => {
              if (pick && e.delta < 5) {
                e.stopPropagation()
                const h = list[e.instanceId!]
                pick(`${h.x},${h.z}`)
              }
            }}
            ref={(m) => {
              if (!m) return
              for (let i = 0; i < list.length; i++) {
                const h = list[i]
                const hash = Math.abs(Math.round(h.x * 13 + h.z * 7))
                const footprint = 4.6 + (hash % 4) * 0.35
                const heightScale = footprint * (0.85 + (hash % 5) * 0.14)
                const rot = (hash % 4) * (Math.PI / 2)
                o.position.set(h.x, 0.2, h.z)
                o.rotation.set(0, rot, 0)
                o.scale.set(footprint, heightScale, footprint)
                o.updateMatrix()
                m.setMatrixAt(i, o.matrix)
              }
              m.instanceMatrix.needsUpdate = true
              m.computeBoundingSphere()
            }}
          />
        )
      })}
    </>
  )
}

export function Expansion({
  owned,
  preview,
  cleared,
  pick,
  shadows = true,
  time = 'Day',
  weather = 'clear',
  reflectionQuality = 'Medium',
}: {
  cleared: string[]
  pick?: (id: string) => void
  owned: string[]
  preview: boolean
  shadows?: boolean
  time?: Time
  weather?: Weather
  reflectionQuality?: ReflectionQuality
}) {
  return (
    <>
      {ZONES.map((z) =>
        owned.includes(z.id) ? (
          <Zone
            key={z.id}
            id={z.id}
            cleared={cleared}
            pick={pick}
            shadows={shadows}
            time={time}
            weather={weather}
            reflectionQuality={reflectionQuality}
          />
        ) : (
          preview && (
            <mesh key={z.id} position={[z.x, 0.5, z.z]}>
              <boxGeometry args={[z.w, 0.6, z.d]} />
              <meshBasicMaterial color="#ffd60a" transparent opacity={0.3} depthWrite={false} />
            </mesh>
          )
        ),
      )}
    </>
  )
}
