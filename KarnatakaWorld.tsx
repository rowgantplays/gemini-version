import { memo, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  InstancedMesh,
  Mesh,
  MeshPhysicalMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  SpriteMaterial,
} from 'three'
import { useBuildingKit, useKit, RUIN } from './kit'
import {
  createBanyanTreeAsset,
  createHighwayLampGeos,
  createMilestoneGeo,
  createPalmTreeAsset,
  getAsphaltNormalMap,
  getAsphaltRoughnessMap,
  getHighwayTexture,
  getRuralRoadTexture,
  getSixLaneHighwayTexture,
  getTerrainDetailTexture,
  getWetRoadProps,
} from './environmentAssets'
import type { ReflectionQuality } from './graphicsSettings'
import {
  KARNATAKA_DISTRICTS,
  KARNATAKA_VILLAGES,
  buildHighwayProps,
  createSixLaneMedianGeo,
  createTieredRoadsGeo,
  getKarnatakaRawHeight,
} from './karnatakaWorld'
import { BusStationsLayer } from './src/components/BusStationsLayer'
import { KarnatakaFarmsLayer } from './src/components/KarnatakaFarmsLayer'
import { TIMES, type Time, type Weather } from './world'

const _o = new Object3D()

function createStateTerrainGeo(): BufferGeometry {
  // Expanded 5400×5400 terrain reaches far beyond horizon fog so zero white/empty void ever appears
  const geo = new PlaneGeometry(5400, 5400, 128, 128)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const maxAbs = Math.max(Math.abs(x), Math.abs(z))
    const rawH = getKarnatakaRawHeight(x, z)
    // Gentle rising scenic hills framing the far outer horizon (> 1280m) so every direction feels lush & natural
    const rimDist = Math.max(0, Math.hypot(x, z + 350) - 1280)
    const rimHills =
      x < -1120
        ? 0
        : Math.min(82, rimDist * 0.085) * (0.65 + 0.35 * Math.sin(x * 0.0055) * Math.cos(z * 0.006))
    const totalH = rawH + Math.max(0, rimHills)
    // Lower smoothly beneath the existing Bengaluru Urban core (±230) so zero Z-fighting occurs
    const y = maxAbs < 238 ? -1.4 : maxAbs < 268 ? -1.4 + (totalH + 1.4) * ((maxAbs - 238) / 30) : totalH
    pos.setY(i, y)

    let r = 0.36
    let g = 0.54
    let b = 0.25

    if (x < -1055) {
      // Arabian Sea sandy beach -> deep coastal transition
      r = 0.72
      g = 0.65
      b = 0.46
    } else if (x < -900) {
      // Lush Konkan/Karavali Coastal Greens
      r = 0.19
      g = 0.48
      b = 0.22
    } else if (x < -640 && z > -600) {
      // Western Ghats & Malnad deep emerald coffee forests
      r = 0.14
      g = 0.40
      b = 0.18
    } else if (z < -720) {
      // North Karnataka / Kalyana Karnataka warm agricultural plains
      r = 0.50
      g = 0.52
      b = 0.28
    } else {
      // Central Deccan lush green agricultural grasslands
      r = 0.34
      g = 0.52
      b = 0.24
    }

    // Rocky granite outcrops on higher hills & ridges
    if (totalH > 14) {
      const mt = Math.min(1, (totalH - 14) / 28)
      r = r * (1 - mt) + 0.40 * mt
      g = g * (1 - mt) + 0.42 * mt
      b = b * (1 - mt) + 0.34 * mt
    }
    colors[i * 3] = r
    colors[i * 3 + 1] = g
    colors[i * 3 + 2] = b
  }

  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

function DistrictBillboardLabels() {
  const sprites = useMemo(() => {
    return KARNATAKA_DISTRICTS.slice(1).map((d) => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 68
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'rgba(2, 44, 34, 0.88)'
      ctx.beginPath()
      ctx.roundRect(6, 6, 244, 56, 14)
      ctx.fill()
      ctx.strokeStyle = d.color
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 21px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(d.name, 128, 28)
      ctx.fillStyle = '#fde68a'
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif'
      ctx.fillText(`${d.hq} · ${d.code}`, 128, 49)
      const tex = new CanvasTexture(canvas)
      tex.colorSpace = SRGBColorSpace
      const mat = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
      const baseH = getKarnatakaRawHeight(d.x, d.z)
      return { id: d.id, pos: [d.x, baseH + 34, d.z] as [number, number, number], mat, tex }
    })
  }, [])

  useEffect(() => {
    return () => {
      for (const s of sprites) {
        s.tex.dispose()
        s.mat.dispose()
      }
    }
  }, [sprites])

  return (
    <>
      {sprites.map((s) => (
        <sprite key={s.id} position={s.pos} scale={[44, 11.5, 1]} material={s.mat} renderOrder={4} />
      ))}
    </>
  )
}

interface Placement {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
  rot: number
}

export const KarnatakaWorld = memo(function KarnatakaWorld({
  shadows,
  time,
  weather = 'clear',
  reflectionQuality = 'Medium',
}: {
  shadows: boolean
  time: Time
  weather?: Weather
  reflectionQuality?: ReflectionQuality
}) {
  const kit = useBuildingKit()
  const ruin = useKit(RUIN, 1, 'x')[0]
  const highwayTex = useMemo(() => getHighwayTexture(), [])
  const highway6Tex = useMemo(() => getSixLaneHighwayTexture(), [])
  const terrainTex = useMemo(() => getTerrainDetailTexture(), [])
  const highwayNormal = useMemo(() => getAsphaltNormalMap(), [])
  const highwayRough = useMemo(() => getAsphaltRoughnessMap(), [])
  const ruralTex = useMemo(() => getRuralRoadTexture(), [])
  const hwyWet = useMemo(() => getWetRoadProps(weather, reflectionQuality, 0.86), [weather, reflectionQuality])
  const ruralWet = useMemo(() => getWetRoadProps(weather, reflectionQuality, 0.96), [weather, reflectionQuality])
  const terrainGeo = useMemo(() => createStateTerrainGeo(), [])
  const highway6Geo = useMemo(() => createTieredRoadsGeo('6lane'), [])
  const highway6MedianGeo = useMemo(() => createSixLaneMedianGeo(), [])
  const highway4Geo = useMemo(() => createTieredRoadsGeo('4lane'), [])
  const ruralGeo = useMemo(() => createTieredRoadsGeo('2lane'), [])
  const hwyProps = useMemo(() => buildHighwayProps(), [])
  const hwyLampGeos = useMemo(() => createHighwayLampGeos(), [])
  const milestoneGeo = useMemo(() => createMilestoneGeo(), [])
  const palm = useMemo(() => createPalmTreeAsset(), [])
  const banyan = useMemo(() => createBanyanTreeAsset(), [])
  const seaMatRef = useRef<MeshPhysicalMaterial>(null)
  const seaMeshRef = useRef<Mesh>(null)
  const lit = TIMES[time].night > 0

  // Gentle animated Arabian Sea shimmer along the western coastline
  useFrame(({ clock }) => {
    if (seaMeshRef.current) {
      seaMeshRef.current.position.y = -0.08 + Math.sin(clock.elapsedTime * 1.1) * 0.05
    }
    if (seaMatRef.current) {
      seaMatRef.current.roughness = 0.14 + Math.sin(clock.elapsedTime * 1.7) * 0.04
    }
  })

  // Distribute real GLB buildings across all 30 outer District HQ towns + 24 Rural Villages
  const { bldgBuckets, heritageList, palmList, banyanList, plazaList } = useMemo(() => {
    const buckets: Placement[][] = kit.map(() => [])
    const heritage: Placement[] = []
    const palms: Placement[] = []
    const banyans: Placement[] = []
    const plazas: { x: number; y: number; z: number; r: number; c: string }[] = []

    // District Headquarters Towns
    for (let di = 1; di < KARNATAKA_DISTRICTS.length; di++) {
      const d = KARNATAKA_DISTRICTS[di]
      const baseH = getKarnatakaRawHeight(d.x, d.z)
      plazas.push({ x: d.x, y: baseH + 0.12, z: d.z, r: d.radius * 0.48, c: d.color })

      const count = 20 + (d.id % 5) * 4
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2 + (d.id * 0.37)
        const rad = 22 + (k % 5) * 10.5
        const bx = d.x + Math.cos(ang) * rad
        const bz = d.z + Math.sin(ang) * rad
        const by = getKarnatakaRawHeight(bx, bz)
        const foot = 5.4 + ((d.id + k) % 3) * 1.4
        const hScale = foot * (d.biome === 'metro' ? 1.55 : 0.95 + ((k * 3) % 4) * 0.22)

        if (d.hasHeritage && k === 0) {
          heritage.push({ x: bx, y: by, z: bz, sx: 7.4, sy: 7.2, sz: 7.4, rot: ang })
        } else {
          const mIdx = (d.id * 3 + k) % kit.length
          buckets[mIdx].push({ x: bx, y: by, z: bz, sx: foot, sy: hScale, sz: foot, rot: Math.round(ang / 1.57) * 1.57 })
        }
      }

      // Lush surrounding forests & regional trees (Palms on Coast, dense Ghats/Malnad canopy, Banyans inland)
      const treeCount = d.biome === 'ghats' || d.biome === 'malnad' ? 28 : d.biome === 'coastal' ? 22 : 16
      for (let t = 0; t < treeCount; t++) {
        const ang = (t / treeCount) * Math.PI * 2 + d.id * 0.21
        const rad = d.radius * (0.68 + (t % 4) * 0.16)
        const tx = d.x + Math.cos(ang) * rad
        const tz = d.z + Math.sin(ang) * rad
        const ty = getKarnatakaRawHeight(tx, tz)
        if (ty < -0.2) continue
        const p: Placement = { x: tx, y: ty, z: tz, sx: 1.15 + (t % 3) * 0.25, sy: 1.15 + (t % 3) * 0.25, sz: 1.15 + (t % 3) * 0.25, rot: ang }
        if (d.biome === 'coastal' || (t % 3 === 0 && d.biome !== 'ghats')) palms.push(p)
        else banyans.push(p)
      }
    }

    // 24 Small Rural Villages
    for (let vi = 0; vi < KARNATAKA_VILLAGES.length; vi++) {
      const v = KARNATAKA_VILLAGES[vi]
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + 0.5
        const bx = v.x + Math.cos(ang) * 10
        const bz = v.z + Math.sin(ang) * 10
        const by = getKarnatakaRawHeight(bx, bz)
        const mIdx = (vi + k) % 4
        buckets[mIdx].push({ x: bx, y: by, z: bz, sx: 3.9, sy: 3.1 + (k % 2) * 0.8, sz: 3.9, rot: ang })
      }
      const ty = getKarnatakaRawHeight(v.x - 14, v.z + 8)
      banyans.push({ x: v.x - 14, y: ty, z: v.z + 8, sx: 1.2, sy: 1.2, sz: 1.2, rot: vi })
    }

    return {
      bldgBuckets: buckets,
      heritageList: heritage,
      palmList: palms,
      banyanList: banyans,
      plazaList: plazas,
    }
  }, [kit])

  const bindInstanced = (list: Placement[]) => (mesh: InstancedMesh | null) => {
    if (!mesh) return
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      _o.position.set(p.x, p.y, p.z)
      _o.rotation.set(0, p.rot, 0)
      _o.scale.set(p.sx, p.sy, p.sz)
      _o.updateMatrix()
      mesh.setMatrixAt(i, _o.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }

  return (
    <group>
      {/* Massive 5400×5400 Karnataka Terrain with agricultural fields, forests, grasslands & rocky hills */}
      <mesh geometry={terrainGeo} receiveShadow={shadows}>
        <meshStandardMaterial map={terrainTex} vertexColors roughness={0.95} metalness={0.02} />
      </mesh>

      {/* Arabian Sea along Karnataka Western Coast (Dakshina Kannada, Udupi, Uttara Kannada) */}
      <mesh ref={seaMeshRef} position={[-1780, -0.08, -220]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1480, 5400]} />
        <meshPhysicalMaterial
          ref={seaMatRef}
          color={lit ? '#0a2038' : '#0f6a8c'}
          roughness={0.14}
          metalness={0.42}
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          reflectivity={0.95}
          envMapIntensity={1.45}
        />
      </mesh>

      {/* 6-Lane National Expressways (22.4m wide, dual 3-lane carriageways + raised concrete median) */}
      <mesh geometry={highway6Geo} receiveShadow={shadows}>
        <meshStandardMaterial
          map={highway6Tex}
          normalMap={highwayNormal}
          roughnessMap={highwayRough}
          roughness={hwyWet.roughness}
          metalness={hwyWet.metalness}
          envMapIntensity={hwyWet.envMapIntensity}
        />
      </mesh>
      <mesh geometry={highway6MedianGeo} receiveShadow={shadows}>
        <meshStandardMaterial color="#94a3b8" roughness={0.86} metalness={0.05} />
      </mesh>

      {/* 4-Lane Inter-District State & Ghat Highways (14.8m wide) */}
      <mesh geometry={highway4Geo} receiveShadow={shadows}>
        <meshStandardMaterial
          map={highwayTex}
          normalMap={highwayNormal}
          roughnessMap={highwayRough}
          roughness={hwyWet.roughness}
          metalness={hwyWet.metalness}
          envMapIntensity={hwyWet.envMapIntensity}
        />
      </mesh>

      {/* 2-Lane Rural Village Connector Roads (7.6m wide, laterite mud shoulders & gravel) */}
      <mesh geometry={ruralGeo} receiveShadow={shadows}>
        <meshStandardMaterial
          map={ruralTex}
          roughness={Math.max(0.45, ruralWet.roughness)}
          metalness={ruralWet.metalness * 0.4}
          envMapIntensity={ruralWet.envMapIntensity * 0.65}
        />
      </mesh>

      {/* Highway Double-Arm Median Streetlights (auto-lit at Evening/Night) */}
      {hwyProps.lamps.length > 0 && (
        <>
          <instancedMesh
            args={[hwyLampGeos.poleGeo, undefined, hwyProps.lamps.length]}
            ref={(mesh) => {
              if (!mesh) return
              hwyProps.lamps.forEach((p, i) => {
                _o.position.set(p.x, p.y, p.z)
                _o.rotation.set(0, p.rotY, 0)
                _o.scale.setScalar(1)
                _o.updateMatrix()
                mesh.setMatrixAt(i, _o.matrix)
              })
              mesh.instanceMatrix.needsUpdate = true
              mesh.computeBoundingSphere()
            }}
          >
            <meshStandardMaterial vertexColors roughness={0.45} metalness={0.55} />
          </instancedMesh>
          <instancedMesh
            args={[hwyLampGeos.bulbGeo, undefined, hwyProps.lamps.length]}
            ref={(mesh) => {
              if (!mesh) return
              hwyProps.lamps.forEach((p, i) => {
                _o.position.set(p.x, p.y, p.z)
                _o.rotation.set(0, p.rotY, 0)
                _o.scale.setScalar(1)
                _o.updateMatrix()
                mesh.setMatrixAt(i, _o.matrix)
              })
              mesh.instanceMatrix.needsUpdate = true
              mesh.computeBoundingSphere()
            }}
          >
            <meshStandardMaterial
              color={lit ? '#ffdf9a' : '#e2e8f0'}
              emissive={lit ? '#ffb43b' : '#000000'}
              emissiveIntensity={lit ? 2.6 : 0}
              roughness={0.2}
            />
          </instancedMesh>
        </>
      )}

      {/* Karnataka Yellow-White Highway Milestone Stones */}
      {hwyProps.milestones.length > 0 && (
        <instancedMesh
          args={[milestoneGeo, undefined, hwyProps.milestones.length]}
          ref={(mesh) => {
            if (!mesh) return
            hwyProps.milestones.forEach((p, i) => {
              _o.position.set(p.x, p.y, p.z)
              _o.rotation.set(0, p.rotY, 0)
              _o.scale.setScalar(1.3)
              _o.updateMatrix()
              mesh.setMatrixAt(i, _o.matrix)
            })
            mesh.instanceMatrix.needsUpdate = true
            mesh.computeBoundingSphere()
          }}
        >
          <meshStandardMaterial vertexColors roughness={0.82} />
        </instancedMesh>
      )}

      {/* Western Ghats Hairpin Retaining Guardrails */}
      {hwyProps.guardrails.length > 0 && (
        <instancedMesh
          args={[undefined, undefined, hwyProps.guardrails.length]}
          ref={(mesh) => {
            if (!mesh) return
            hwyProps.guardrails.forEach((p, i) => {
              _o.position.set(p.x, p.y, p.z)
              _o.rotation.set(0, p.rotY, 0)
              _o.scale.set(0.42, 0.9, 6.2)
              _o.updateMatrix()
              mesh.setMatrixAt(i, _o.matrix)
            })
            mesh.instanceMatrix.needsUpdate = true
            mesh.computeBoundingSphere()
          }}
        >
          <boxGeometry />
          <meshStandardMaterial color="#b8c4d0" roughness={0.38} metalness={0.72} envMapIntensity={1.1} />
        </instancedMesh>
      )}

      {/* Western Ghats Valley Bridge Piers */}
      {hwyProps.bridgePiers.length > 0 && (
        <instancedMesh
          args={[undefined, undefined, hwyProps.bridgePiers.length]}
          ref={(mesh) => {
            if (!mesh) return
            hwyProps.bridgePiers.forEach((p, i) => {
              _o.position.set(p.x, p.y, p.z)
              _o.rotation.set(0, p.rotY, 0)
              _o.scale.set(1.8, 7.6, 1.8)
              _o.updateMatrix()
              mesh.setMatrixAt(i, _o.matrix)
            })
            mesh.instanceMatrix.needsUpdate = true
            mesh.computeBoundingSphere()
          }}
        >
          <cylinderGeometry args={[1, 1.15, 1, 8]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.88} />
        </instancedMesh>
      )}

      {/* District HQ Civic Plazas & Welcome Ring */}
      {plazaList.map((pl, idx) => (
        <mesh key={idx} position={[pl.x, pl.y, pl.z]} receiveShadow={shadows}>
          <cylinderGeometry args={[pl.r, pl.r + 2, 0.2, 20]} />
          <meshStandardMaterial color={new Color(pl.c).lerp(new Color('#334155'), 0.68)} roughness={0.88} />
        </mesh>
      ))}

      {/* Instanced GLB District & Village Buildings (Zero cube placeholders) */}
      {kit.map((asset, mIdx) => {
        const list = bldgBuckets[mIdx]
        if (!list.length) return null
        return (
          <instancedMesh
            key={`ka-bldg-${mIdx}-${list.length}`}
            args={[asset.geo, asset.mat, list.length]}
            ref={bindInstanced(list)}
            castShadow={false}
            receiveShadow={shadows}
          />
        )
      })}

      {/* Heritage Structures (Hampi, Mysuru, Vijayapura, Bidar, Chitradurga, Belagavi, etc.) */}
      {heritageList.length > 0 && (
        <instancedMesh
          args={[ruin.geo, ruin.mat, heritageList.length]}
          ref={bindInstanced(heritageList)}
        />
      )}

      {/* Regional Instanced Palm & Banyan Trees */}
      {palmList.length > 0 && (
        <instancedMesh args={[palm.lodGeo, palm.foliageMat, palmList.length]} ref={bindInstanced(palmList)} />
      )}
      {banyanList.length > 0 && (
        <instancedMesh args={[banyan.lodGeo, banyan.foliageMat, banyanList.length]} ref={bindInstanced(banyanList)} />
      )}

      {/* EXACTLY ONE Main Multi-Platform Bus Station per Karnataka City (31 total) */}
      <BusStationsLayer shadows={shadows} lit={lit} />

      {/* Large Regional Farms, Paddy Fields, Plantations, Canals, Wells, Tractors & Rocky Hills */}
      <KarnatakaFarmsLayer shadows={shadows} />

      {/* Crisp 3D Nameplates over all 30 outer District HQ Towns */}
      <DistrictBillboardLabels />
    </group>
  )
})
