import { memo, useMemo } from 'react'
import { InstancedMesh, Object3D } from 'three'
import { createBanyanTreeAsset, createPalmTreeAsset } from '../../environmentAssets'
import { getHumanArchetypes, getHumanMaterial } from '../../humanModels'
import { getKarnatakaRawHeight } from '../../karnatakaWorld'

const _o = new Object3D()

interface FarmPlot {
  x: number
  z: number
  w: number
  d: number
  kind: 'paddy' | 'coconut' | 'coffee' | 'veg' | 'orchard'
  rot: number
}

/** Authentic regional Karnataka agricultural belts spanning Mandya, Mysuru, Malnad, Coastal & North Plains. */
const FARM_PLOTS: FarmPlot[] = [
  // Mandya & Mysuru — Flooded Paddy & Sugarcane Belts
  { x: -245, z: 330, w: 48, d: 34, kind: 'paddy', rot: 0.12 },
  { x: -345, z: 425, w: 54, d: 36, kind: 'paddy', rot: -0.08 },
  { x: -225, z: 515, w: 46, d: 32, kind: 'paddy', rot: 0.05 },
  { x: -395, z: 605, w: 52, d: 38, kind: 'veg', rot: 0.2 },
  // Ramanagara & Chikkaballapura — Vegetable Farms & Fruit Orchards
  { x: -95, z: 265, w: 44, d: 30, kind: 'veg', rot: -0.15 },
  { x: 240, z: -365, w: 48, d: 34, kind: 'orchard', rot: 0.1 },
  { x: 355, z: -235, w: 46, d: 30, kind: 'veg', rot: 0.05 },
  // Kolar & Tumakuru — Orchards & Coconut Groves
  { x: 390, z: -130, w: 48, d: 34, kind: 'orchard', rot: -0.12 },
  { x: -255, z: -225, w: 46, d: 36, kind: 'coconut', rot: 0.08 },
  { x: -115, z: -345, w: 44, d: 32, kind: 'veg', rot: -0.06 },
  // Hassan, Chikkamagaluru & Kodagu — Shade-Grown Coffee Plantations
  { x: -615, z: -10, w: 56, d: 42, kind: 'coffee', rot: 0.22 },
  { x: -665, z: 125, w: 52, d: 38, kind: 'coffee', rot: -0.18 },
  { x: -635, z: 395, w: 54, d: 40, kind: 'coffee', rot: 0.14 },
  { x: -795, z: 45, w: 50, d: 36, kind: 'coffee', rot: -0.1 },
  // Dakshina Kannada & Udupi — Coconut & Areca Coastal Plantations
  { x: -925, z: 135, w: 46, d: 36, kind: 'coconut', rot: 0.04 },
  { x: -915, z: -165, w: 48, d: 34, kind: 'coconut', rot: -0.06 },
  { x: -925, z: -315, w: 46, d: 34, kind: 'coconut', rot: 0.12 },
  // Shivamogga, Davanagere, Raichur & Koppal — Irrigation Paddy Belts
  { x: -585, z: -385, w: 54, d: 38, kind: 'paddy', rot: 0.1 },
  { x: -355, z: -475, w: 50, d: 34, kind: 'veg', rot: -0.12 },
  { x: 115, z: -765, w: 56, d: 40, kind: 'paddy', rot: 0.04 },
  { x: -65, z: -885, w: 52, d: 36, kind: 'paddy', rot: -0.08 },
  // North Karnataka — Sunflower / Vegetable / Orchard Plains
  { x: 355, z: -985, w: 50, d: 36, kind: 'orchard', rot: 0.15 },
  { x: -495, z: -895, w: 54, d: 38, kind: 'veg', rot: -0.1 },
  { x: -725, z: -915, w: 50, d: 34, kind: 'orchard', rot: 0.08 },
]

/** Distinctive granite boulder hills around Ramanagara, Chitradurga, Hampi & Nandi Foothills. */
const ROCK_CLUSTERS: [number, number, number][] = [
  [-125, 215, 1.4],
  [-210, 290, 1.2],
  [215, -455, 1.5],
  [-205, -595, 1.6],
  [-40, -795, 1.45],
  [125, -725, 1.3],
  [-505, -675, 1.2],
  [415, -195, 1.15],
]

/** Simple detailed Indian farm tractor (chassis, engine hood, big rear tyres, exhaust & canopy). */
function FarmTractor({ x, y, z, rotY, color }: { x: number; y: number; z: number; rotY: number; color: string }) {
  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]}>
      {/* Engine hood */}
      <mesh position={[0, 0.92, 0.55]}>
        <boxGeometry args={[1.1, 0.85, 1.9]} />
        <meshStandardMaterial color={color} roughness={0.48} metalness={0.3} />
      </mesh>
      {/* Cab / canopy frame */}
      <mesh position={[0, 1.55, -0.55]}>
        <boxGeometry args={[1.25, 0.9, 1.2]} />
        <meshStandardMaterial color="#1e293b" roughness={0.7} />
      </mesh>
      <mesh position={[0, 2.08, -0.55]}>
        <boxGeometry args={[1.45, 0.1, 1.45]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      {/* Exhaust pipe */}
      <mesh position={[0.42, 1.75, 1.15]}>
        <cylinderGeometry args={[0.05, 0.06, 0.95, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} />
      </mesh>
      {/* Big rear wheels */}
      {[-0.78, 0.78].map((wx) => (
        <mesh key={wx} position={[wx, 0.68, -0.55]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.68, 0.68, 0.36, 12]} />
          <meshStandardMaterial color="#111827" roughness={0.92} />
        </mesh>
      ))}
      {/* Smaller front wheels */}
      {[-0.68, 0.68].map((wx) => (
        <mesh key={`f-${wx}`} position={[wx, 0.38, 1.25]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.38, 0.38, 0.24, 10]} />
          <meshStandardMaterial color="#111827" roughness={0.92} />
        </mesh>
      ))}
    </group>
  )
}

export const KarnatakaFarmsLayer = memo(function KarnatakaFarmsLayer({ shadows }: { shadows: boolean }) {
  const palm = useMemo(() => createPalmTreeAsset(), [])
  const banyan = useMemo(() => createBanyanTreeAsset(), [])
  const archs = useMemo(() => getHumanArchetypes(), [])
  const humanMat = useMemo(() => getHumanMaterial(), [])

  const { palmPositions, banyanPositions, rockPositions } = useMemo(() => {
    const palms: { x: number; y: number; z: number; s: number; r: number }[] = []
    const banyans: { x: number; y: number; z: number; s: number; r: number }[] = []
    const rocks: { x: number; y: number; z: number; sx: number; sy: number; sz: number; r: number }[] = []

    for (let fi = 0; fi < FARM_PLOTS.length; fi++) {
      const f = FARM_PLOTS[fi]
      if (f.kind === 'coconut') {
        for (let gx = -16; gx <= 16; gx += 10.5) {
          for (let gz = -11; gz <= 11; gz += 11) {
            const wx = f.x + gx * Math.cos(f.rot) - gz * Math.sin(f.rot)
            const wz = f.z + gx * Math.sin(f.rot) + gz * Math.cos(f.rot)
            palms.push({ x: wx, y: getKarnatakaRawHeight(wx, wz), z: wz, s: 1.05 + ((gx + gz) % 3) * 0.12, r: gx + fi })
          }
        }
      } else if (f.kind === 'coffee') {
        // Shade-grown coffee canopy trees
        for (let k = 0; k < 6; k++) {
          const lx = -18 + (k % 3) * 18
          const lz = k < 3 ? -10 : 10
          const wx = f.x + lx * Math.cos(f.rot) - lz * Math.sin(f.rot)
          const wz = f.z + lx * Math.sin(f.rot) + lz * Math.cos(f.rot)
          banyans.push({ x: wx, y: getKarnatakaRawHeight(wx, wz), z: wz, s: 1.25, r: fi + k })
        }
      } else if (f.kind === 'orchard') {
        for (let gx = -15; gx <= 15; gx += 10) {
          for (let gz = -9; gz <= 9; gz += 9) {
            const wx = f.x + gx * Math.cos(f.rot) - gz * Math.sin(f.rot)
            const wz = f.z + gx * Math.sin(f.rot) + gz * Math.cos(f.rot)
            banyans.push({ x: wx, y: getKarnatakaRawHeight(wx, wz), z: wz, s: 0.72, r: gx * gz + fi })
          }
        }
      }
    }

    for (const [cx, cz, scale] of ROCK_CLUSTERS) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + scale
        const rad = 4 + (i % 3) * 6.5
        const rx = cx + Math.cos(a) * rad
        const rz = cz + Math.sin(a) * rad
        rocks.push({
          x: rx,
          y: getKarnatakaRawHeight(rx, rz) + 1.8 * scale,
          z: rz,
          sx: (5.5 + (i % 3) * 2.5) * scale,
          sy: (3.8 + (i % 2) * 3.4) * scale,
          sz: (4.8 + ((i + 1) % 3) * 2.2) * scale,
          r: a,
        })
      }
    }

    return { palmPositions: palms, banyanPositions: banyans, rockPositions: rocks }
  }, [])

  const bindTree = (list: { x: number; y: number; z: number; s: number; r: number }[]) => (mesh: InstancedMesh | null) => {
    if (!mesh) return
    list.forEach((p, i) => {
      _o.position.set(p.x, p.y, p.z)
      _o.rotation.set(0, p.r, 0)
      _o.scale.setScalar(p.s)
      _o.updateMatrix()
      mesh.setMatrixAt(i, _o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }

  return (
    <group>
      {FARM_PLOTS.map((f, idx) => {
        const y = getKarnatakaRawHeight(f.x, f.z) + 0.14
        const baseColor =
          f.kind === 'paddy'
            ? '#3f7c2b'
            : f.kind === 'coconut'
              ? '#4c752c'
              : f.kind === 'coffee'
                ? '#204a26'
                : f.kind === 'orchard'
                  ? '#5c7c29'
                  : '#627c34'
        const furrowColor = f.kind === 'paddy' ? '#1c86a8' : f.kind === 'coffee' ? '#143318' : '#7a5c36'
        const hasFarmhouse = idx % 2 === 0
        const hasTractor = idx % 3 === 0
        const hasWell = idx % 3 === 1
        const workerArch = archs[idx % 4]

        return (
          <group key={idx} position={[f.x, y, f.z]} rotation={[0, f.rot, 0]}>
            {/* Earth Bund / Field Border */}
            <mesh receiveShadow={shadows}>
              <boxGeometry args={[f.w + 2.4, 0.24, f.d + 2.4]} />
              <meshStandardMaterial color="#78613d" roughness={0.96} />
            </mesh>
            {/* Main Crop Bed */}
            <mesh position={[0, 0.16, 0]} receiveShadow={shadows}>
              <boxGeometry args={[f.w, 0.14, f.d]} />
              <meshStandardMaterial color={baseColor} roughness={f.kind === 'paddy' ? 0.45 : 0.94} />
            </mesh>
            {/* Crop Furrows / Flooded Paddy Water Channels */}
            {[-0.36, -0.18, 0, 0.18, 0.36].map((frac) => (
              <mesh key={frac} position={[0, 0.25, f.d * frac]}>
                <boxGeometry args={[f.w - 3, 0.08, f.kind === 'paddy' ? 2.4 : 1.1]} />
                <meshStandardMaterial
                  color={furrowColor}
                  roughness={f.kind === 'paddy' ? 0.18 : 0.95}
                  metalness={f.kind === 'paddy' ? 0.42 : 0.0}
                />
              </mesh>
            ))}

            {/* Irrigation Canal running beside Paddy / Vegetable Farms */}
            {(f.kind === 'paddy' || f.kind === 'veg') && (
              <group position={[0, 0.18, f.d / 2 + 2.8]}>
                <mesh>
                  <boxGeometry args={[f.w + 4, 0.18, 2.8]} />
                  <meshStandardMaterial color="#1584a8" roughness={0.14} metalness={0.55} />
                </mesh>
              </group>
            )}

            {/* Traditional Karnataka Whitewashed Terracotta Farmhouse */}
            {hasFarmhouse && (
              <group position={[f.w / 2 - 5.5, 0.2, -f.d / 2 + 5.2]}>
                <mesh position={[0, 1.5, 0]} castShadow={shadows}>
                  <boxGeometry args={[6.4, 3.0, 5.2]} />
                  <meshStandardMaterial color="#f5f0e1" roughness={0.88} />
                </mesh>
                <mesh position={[0, 3.55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow={shadows}>
                  <coneGeometry args={[5.4, 1.85, 4]} />
                  <meshStandardMaterial color="#a84323" roughness={0.78} />
                </mesh>
              </group>
            )}

            {/* Circular Stone Open Irrigation Well */}
            {hasWell && (
              <group position={[-f.w / 2 + 5.2, 0.3, -f.d / 2 + 5.0]}>
                <mesh>
                  <cylinderGeometry args={[2.1, 2.2, 0.9, 14]} />
                  <meshStandardMaterial color="#78716c" roughness={0.94} />
                </mesh>
                <mesh position={[0, 0.38, 0]}>
                  <cylinderGeometry args={[1.65, 1.65, 0.2, 14]} />
                  <meshStandardMaterial color="#0d6e8f" roughness={0.14} metalness={0.55} />
                </mesh>
              </group>
            )}

            {/* Farm Tractor parked beside field edge */}
            {hasTractor && (
              <FarmTractor
                x={-f.w / 2 + 5.5}
                y={0.22}
                z={f.d / 2 - 3.6}
                rotY={idx % 2 === 0 ? 0.5 : -0.8}
                color={idx % 6 === 0 ? '#dc2626' : '#15803d'}
              />
            )}

            {/* Farm Workers tending crops (real articulated human archetypes) */}
            <group position={[4, 0.25, 4]} scale={workerArch.scale}>
              <mesh geometry={workerArch.bodyGeo} material={humanMat} />
              <mesh geometry={workerArch.leftArmGeo} material={humanMat} position={[-0.22, 1.24, 0]} />
              <mesh geometry={workerArch.rightArmGeo} material={humanMat} position={[0.22, 1.24, 0]} />
              <mesh geometry={workerArch.leftLegGeo} material={humanMat} position={[-0.1, 0.72, 0]} />
              <mesh geometry={workerArch.rightLegGeo} material={humanMat} position={[0.1, 0.72, 0]} />
            </group>
          </group>
        )
      })}

      {/* Coconut & Areca Plantation Palms */}
      {palmPositions.length > 0 && (
        <instancedMesh args={[palm.lodGeo, palm.foliageMat, palmPositions.length]} ref={bindTree(palmPositions)} />
      )}
      {/* Coffee Shade & Orchard Canopy Trees */}
      {banyanPositions.length > 0 && (
        <instancedMesh args={[banyan.lodGeo, banyan.foliageMat, banyanPositions.length]} ref={bindTree(banyanPositions)} />
      )}

      {/* Karnataka Granite Rocky Hill Outcrops (Ramanagara, Chitradurga, Hampi, Nandi Hills) */}
      {rockPositions.length > 0 && (
        <instancedMesh
          args={[undefined, undefined, rockPositions.length]}
          ref={(mesh: InstancedMesh | null) => {
            if (!mesh) return
            rockPositions.forEach((p, i) => {
              _o.position.set(p.x, p.y, p.z)
              _o.rotation.set(0.15 * (i % 3), p.r, 0.1)
              _o.scale.set(p.sx, p.sy, p.sz)
              _o.updateMatrix()
              mesh.setMatrixAt(i, _o.matrix)
            })
            mesh.instanceMatrix.needsUpdate = true
            mesh.computeBoundingSphere()
          }}
        >
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#78716c" roughness={0.94} metalness={0.04} />
        </instancedMesh>
      )}
    </group>
  )
})
