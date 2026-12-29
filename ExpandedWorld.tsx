import { memo, useMemo } from 'react'
import { CylinderGeometry, ExtrudeGeometry, Object3D, Shape, Vector3 } from 'three'
import { useBuildingKit } from './kit'
import {
  createBanyanTreeAsset,
  createPalmTreeAsset,
  getAsphaltNormalMap,
  getAsphaltRoughnessMap,
  getAsphaltTexture,
  getWetRoadProps,
} from './environmentAssets'
import type { ReflectionQuality } from './graphicsSettings'
import {
  BUS_ROUTE_STOPS,
  HILL_SAMPLES,
  OUTSKIRT_LANDMARKS,
  RING_RADIUS,
  RING_WIDTH,
  createExpandedTerrainGeo,
  createRibbonRoadGeo,
  getFlyoverDeckPoints,
  getFlyoverHeight,
  getNaturalTerrainHeight,
} from './worldTerrain'
import { TIMES, type Time, type Weather } from './world'

const _obj = new Object3D()

function createTunnelArchGeo(): ExtrudeGeometry {
  const shape = new Shape()
  // Outer hill-rock shell arch
  shape.absarc(0, 0, 7.2, 0, Math.PI, false)
  shape.lineTo(7.2, -0.5)
  shape.lineTo(4.6, -0.5)
  shape.lineTo(4.6, 0)
  shape.absarc(0, 0, 4.6, 0, Math.PI, true)
  shape.lineTo(-4.6, -0.5)
  shape.lineTo(-7.2, -0.5)
  shape.closePath()

  const g = new ExtrudeGeometry(shape, {
    depth: 38,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.3,
    bevelSegments: 2,
    curveSegments: 16,
  })
  g.translate(0, 0, -19)
  // Rotate so tunnel runs along X-axis (East-West on North Ring Highway)
  g.rotateY(Math.PI / 2)
  g.computeVertexNormals()
  return g
}

export const ExpandedWorld = memo(function ExpandedWorld({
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
  const asphalt = useMemo(() => getAsphaltTexture(), [])
  const asphaltNormal = useMemo(() => getAsphaltNormalMap(), [])
  const asphaltRough = useMemo(() => getAsphaltRoughnessMap(), [])
  const wetProps = useMemo(() => getWetRoadProps(weather, reflectionQuality, 0.86), [weather, reflectionQuality])
  const villageWet = useMemo(() => getWetRoadProps(weather, reflectionQuality, 0.9), [weather, reflectionQuality])
  const terrainGeo = useMemo(() => createExpandedTerrainGeo(), [])
  const hillRoadGeo = useMemo(() => createRibbonRoadGeo(HILL_SAMPLES, 6.2), [])
  const flyoverPts = useMemo(() => getFlyoverDeckPoints(), [])
  const flyoverDeckGeo = useMemo(() => createRibbonRoadGeo(flyoverPts, 7.2), [flyoverPts])
  const tunnelGeo = useMemo(() => createTunnelArchGeo(), [])
  const palm = useMemo(() => createPalmTreeAsset(), [])
  const banyan = useMemo(() => createBanyanTreeAsset(), [])
  const pierGeo = useMemo(() => new CylinderGeometry(0.65, 0.85, 1, 10), [])
  const lit = TIMES[time].night > 0

  // Deterministic outskirts & hillside palms/banyans
  const grove = useMemo(() => {
    const out: { x: number; y: number; z: number; s: number; r: number; isPalm: boolean }[] = []
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + 0.04
      const rad = 152 + (i % 5) * 16
      const x = Math.cos(ang) * rad
      const z = Math.sin(ang) * rad
      const y = getNaturalTerrainHeight(x, z)
      // Avoid blocking winding hill road or village center
      if (Math.hypot(x + 32, z - 178) < 16) continue
      out.push({
        x,
        y: Math.max(0, y),
        z,
        s: 0.9 + (i % 4) * 0.2,
        r: (i * 1.7) % (Math.PI * 2),
        isPalm: i % 2 === 0,
      })
    }
    return out
  }, [])

  // Flyover concrete support piers
  const piers = useMemo(() => {
    const arr: { x: number; h: number }[] = []
    for (let x = 26; x <= 74; x += 12) {
      arr.push({ x, h: getFlyoverHeight(x, RING_RADIUS) })
    }
    return arr
  }, [])

  // Hill road side guardrails / reflector posts
  const hillPosts = useMemo(() => {
    const pts: Vector3[] = []
    for (let i = 4; i < HILL_SAMPLES.length - 2; i += 6) {
      pts.push(HILL_SAMPLES[i])
    }
    return pts
  }, [])

  return (
    <group>
      {/* Expanded Deccan Hills & Rolling Outskirts Terrain */}
      <mesh geometry={terrainGeo} receiveShadow={shadows}>
        <meshStandardMaterial vertexColors roughness={0.95} metalness={0.02} />
      </mesh>

      {/* Outer Ring Highway Loop (±136m) */}
      <group>
        {/* North Ring */}
        <mesh position={[0, 0.08, -RING_RADIUS]} receiveShadow={shadows}>
          <boxGeometry args={[RING_RADIUS * 2 + RING_WIDTH, 0.09, RING_WIDTH]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        {/* South Ring (west & east flat approaches to flyover) */}
        <mesh position={[-62, 0.08, RING_RADIUS]} receiveShadow={shadows}>
          <boxGeometry args={[152, 0.09, RING_WIDTH]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        <mesh position={[113, 0.08, RING_RADIUS]} receiveShadow={shadows}>
          <boxGeometry args={[54, 0.09, RING_WIDTH]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        {/* West & East Ring */}
        <mesh position={[-RING_RADIUS, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[RING_WIDTH, 0.09, RING_RADIUS * 2 + RING_WIDTH]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        <mesh position={[RING_RADIUS, 0.08, 0]} receiveShadow={shadows}>
          <boxGeometry args={[RING_WIDTH, 0.09, RING_RADIUS * 2 + RING_WIDTH]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>

        {/* 4 Highway Connector Avenues joining Inner City (±100) to Ring Highway (±136) */}
        <mesh position={[0, 0.075, -118]} receiveShadow={shadows}>
          <boxGeometry args={[6.5, 0.09, 36]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        <mesh position={[0, 0.075, 118]} receiveShadow={shadows}>
          <boxGeometry args={[6.5, 0.09, 36]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        <mesh position={[-118, 0.075, 0]} receiveShadow={shadows}>
          <boxGeometry args={[36, 0.09, 6.5]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        <mesh position={[118, 0.075, 0]} receiveShadow={shadows}>
          <boxGeometry args={[36, 0.09, 6.5]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>

        {/* South Village Access Lane */}
        <mesh position={[-32, 0.075, 158]} receiveShadow={shadows}>
          <boxGeometry args={[5.5, 0.08, 44]} />
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={villageWet.roughness} metalness={villageWet.metalness} envMapIntensity={villageWet.envMapIntensity} />
        </mesh>
      </group>

      {/* Elevated South-East Flyover Bridge with piers and concrete parapets */}
      <group>
        <mesh geometry={flyoverDeckGeo} receiveShadow={shadows} castShadow={shadows}>
          <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={wetProps.roughness} metalness={wetProps.metalness} envMapIntensity={wetProps.envMapIntensity} />
        </mesh>
        {/* Under-deck concrete slab & guardrails */}
        {flyoverPts.slice(0, -1).map((p, i) => {
          const next = flyoverPts[i + 1]
          const mx = (p.x + next.x) * 0.5
          const my = (p.y + next.y) * 0.5
          const len = p.distanceTo(next)
          const slope = Math.atan2(next.y - p.y, next.x - p.x)
          return (
            <group key={i} position={[mx, my, RING_RADIUS]} rotation={[0, 0, slope]}>
              <mesh position={[0, -0.35, 0]} castShadow={shadows}>
                <boxGeometry args={[len + 0.15, 0.65, 7.6]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
              </mesh>
              <mesh position={[0, 0.48, 3.65]}>
                <boxGeometry args={[len + 0.15, 0.82, 0.35]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.48, -3.65]}>
                <boxGeometry args={[len + 0.15, 0.82, 0.35]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.8} />
              </mesh>
            </group>
          )
        })}
        {/* Bridge piers */}
        {piers.map((pr) => (
          <mesh
            key={pr.x}
            geometry={pierGeo}
            position={[pr.x, pr.h * 0.5, RING_RADIUS]}
            scale={[1, Math.max(0.8, pr.h), 1]}
            castShadow={shadows}
          >
            <meshStandardMaterial color="#94a3b8" roughness={0.9} />
          </mesh>
        ))}
      </group>

      {/* Mountain Rock Tunnel along North-East Ring Highway */}
      <group position={[92, 0.1, -RING_RADIUS]}>
        <mesh geometry={tunnelGeo} castShadow={shadows} receiveShadow={shadows}>
          <meshStandardMaterial color="#64748b" roughness={0.92} metalness={0.05} />
        </mesh>
        {/* Sleek linear sodium-vapor ceiling light strips */}
        {[-12, 0, 12].map((ox) => (
          <mesh key={ox} position={[ox, 4.35, 0]}>
            <boxGeometry args={[4.2, 0.14, 0.36]} />
            <meshStandardMaterial
              color="#fff4d1"
              emissive="#ffb84d"
              emissiveIntensity={lit ? 2.8 : 1.5}
              roughness={0.2}
            />
          </mesh>
        ))}
      </group>

      {/* Winding Nandi Hills Road */}
      <mesh geometry={hillRoadGeo} receiveShadow={shadows}>
        <meshStandardMaterial map={asphalt} normalMap={asphaltNormal} roughnessMap={asphaltRough} roughness={villageWet.roughness} metalness={villageWet.metalness} envMapIntensity={villageWet.envMapIntensity} />
      </mesh>
      {/* Reflector safety bollards along winding mountain road */}
      {hillPosts.map((p, i) => (
        <mesh key={i} position={[p.x, p.y + 0.5, p.z]}>
          <cylinderGeometry args={[0.12, 0.14, 0.9, 6]} />
          <meshStandardMaterial color="#fbbf24" emissive={lit ? '#f59e0b' : '#000000'} emissiveIntensity={lit ? 0.9 : 0} />
        </mesh>
      ))}

      {/* Nandi Hills Viewpoint Deck */}
      <mesh position={[72, 23.1, -222]} receiveShadow={shadows}>
        <cylinderGeometry args={[9.5, 10.5, 0.4, 24]} />
        <meshStandardMaterial color="#d6d3d1" roughness={0.86} />
      </mesh>

      {/* Real GLB Outskirt Buildings: South Village, East Tech Park, West Commercial Belt */}
      {OUTSKIRT_LANDMARKS.map((lm, i) => {
        const asset = kit[lm.modelIdx % kit.length]
        const yBase = getNaturalTerrainHeight(lm.x, lm.z)
        return (
          <mesh
            key={i}
            position={[lm.x, yBase, lm.z]}
            rotation={[0, lm.rot, 0]}
            scale={[lm.scale, lm.hScale, lm.scale]}
            geometry={asset.geo}
            castShadow={shadows}
            receiveShadow={shadows}
          >
            <primitive object={asset.mat} attach="material" dispose={null} />
          </mesh>
        )
      })}

      {/* Bus Station Shelter Markers along Ring & City Bus Route */}
      {BUS_ROUTE_STOPS.map(([bx, bz, name]) => (
        <group key={name} position={[bx + (Math.abs(bx) > 100 ? 4.8 : 0), 0.12, bz + (Math.abs(bz) > 100 ? 4.8 : 0)]}>
          <mesh position={[0, 1.35, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 2.7, 8]} />
            <meshStandardMaterial color="#0284c7" roughness={0.4} metalness={0.5} />
          </mesh>
          <mesh position={[0, 2.75, 0]}>
            <cylinderGeometry args={[0.6, 0.6, 0.12, 12]} />
            <meshStandardMaterial color="#facc15" emissive={lit ? '#f59e0b' : '#000000'} emissiveIntensity={lit ? 1.2 : 0.1} />
          </mesh>
        </group>
      ))}

      {/* Outskirts & Hillside Palm + Banyan Groves */}
      <instancedMesh
        args={[palm.lodGeo, palm.foliageMat, grove.filter((g) => g.isPalm).length]}
        ref={(mesh) => {
          if (!mesh) return
          let k = 0
          for (const g of grove) {
            if (!g.isPalm) continue
            _obj.position.set(g.x, g.y, g.z)
            _obj.rotation.set(0, g.r, 0)
            _obj.scale.setScalar(g.s)
            _obj.updateMatrix()
            mesh.setMatrixAt(k++, _obj.matrix)
          }
          mesh.instanceMatrix.needsUpdate = true
          mesh.computeBoundingSphere()
        }}
      />
      <instancedMesh
        args={[banyan.lodGeo, banyan.foliageMat, grove.filter((g) => !g.isPalm).length]}
        ref={(mesh) => {
          if (!mesh) return
          let k = 0
          for (const g of grove) {
            if (g.isPalm) continue
            _obj.position.set(g.x, g.y, g.z)
            _obj.rotation.set(0, g.r, 0)
            _obj.scale.setScalar(g.s)
            _obj.updateMatrix()
            mesh.setMatrixAt(k++, _obj.matrix)
          }
          mesh.instanceMatrix.needsUpdate = true
          mesh.computeBoundingSphere()
        }}
      />
    </group>
  )
})
