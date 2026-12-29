import { memo, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Color, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Shape, ShapeGeometry, SRGBColorSpace } from 'three'
import { createPalmTreeAsset } from './environmentAssets'
import { getHumanArchetypes, getHumanMaterial } from './humanModels'
import { SHOP_OUTLETS, type ShopOutlet } from './jobsSystem'
import { ULSOOR_LAKE } from './waterPhysics'
import { TIMES, type Time } from './world'

/**
 * Ulsoor Lake — sculpted organic lake basin on the East-North outskirts with animated shimmer,
 * stone lakeside promenade, and swaying palm shoreline!
 */
function createLakeShape(): Shape {
  const s = new Shape()
  s.moveTo(-26, -12)
  s.bezierCurveTo(-18, -28, 12, -30, 26, -16)
  s.bezierCurveTo(36, -2, 32, 22, 16, 26)
  s.bezierCurveTo(0, 32, -24, 24, -30, 8)
  s.bezierCurveTo(-34, -2, -30, -8, -26, -12)
  return s
}

/** Colorful Indian street-market stall canopy + produce baskets (zero boxy building placeholders). */
function MarketStall({
  x,
  y,
  z,
  rot,
  color,
  lit,
}: {
  x: number
  y: number
  z: number
  rot: number
  color: string
  lit: boolean
}) {
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      {/* Bamboo corner poles */}
      {[
        [-1.15, -0.75],
        [1.15, -0.75],
        [-1.15, 0.75],
        [1.15, 0.75],
      ].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.0, pz]}>
          <cylinderGeometry args={[0.04, 0.045, 2.0, 6]} />
          <meshStandardMaterial color="#6b4a30" roughness={0.9} />
        </mesh>
      ))}
      {/* Sloped canvas awning canopy */}
      <mesh position={[0, 2.08, 0]} rotation={[0.18, 0, 0]} castShadow>
        <boxGeometry args={[2.6, 0.08, 1.9]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {/* Counter & rounded fresh produce baskets (marigolds, tomatoes, mangoes) */}
      <mesh position={[0, 0.58, 0]} castShadow>
        <boxGeometry args={[2.2, 0.14, 1.2]} />
        <meshStandardMaterial color="#7a5230" roughness={0.88} />
      </mesh>
      {[-0.65, 0, 0.65].map((bx, i) => (
        <mesh key={i} position={[bx, 0.76, 0]}>
          <sphereGeometry args={[0.24, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
          <meshStandardMaterial
            color={i === 0 ? '#f59e0b' : i === 1 ? '#dc2626' : '#84cc16'}
            roughness={0.7}
          />
        </mesh>
      ))}
      {/* Warm hanging market bulb */}
      <mesh position={[0, 1.85, 0.2]}>
        <sphereGeometry args={[0.08, 6, 5]} />
        <meshStandardMaterial
          color="#fff4c4"
          emissive="#ffae33"
          emissiveIntensity={lit ? 2.6 : 0.2}
        />
      </mesh>
    </group>
  )
}

const MARKET_SPOTS: { x: number; y: number; z: number; rot: number; color: string }[] = [
  // Indiranagar vibrant street market strip
  { x: 3.5, y: 0.2, z: -15.5, rot: 0, color: '#d97706' },
  { x: 6.8, y: 0.2, z: -15.5, rot: 0, color: '#be185d' },
  { x: 10.2, y: 0.2, z: -15.5, rot: 0, color: '#047857' },
  // Jayanagar flower & fruit bazaar
  { x: -64, y: 0.2, z: 34.5, rot: Math.PI, color: '#ea580c' },
  { x: -60.5, y: 0.2, z: 34.5, rot: Math.PI, color: '#7c3aed' },
  { x: -57, y: 0.2, z: 34.5, rot: Math.PI, color: '#0284c7' },
  // Koramangala evening bazaar
  { x: 24, y: 0.2, z: 24.5, rot: 0, color: '#b45309' },
  { x: 27.6, y: 0.2, z: 24.5, rot: 0, color: '#0f766e' },
  // Kanakapura Village haat stalls
  { x: -34, y: 0.1, z: 175.5, rot: 0.4, color: '#b91c1c' },
  { x: -29.5, y: 0.1, z: 178.5, rot: -0.3, color: '#ca8a04' },
]

/** Authentic BMTC / KSRTC glass-and-steel bus shelter with bench & glowing timetable board. */
function BusShelter({ x, y, z, rot, lit }: { x: number; y: number; z: number; rot: number; lit: boolean }) {
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      {/* Twin steel rear columns */}
      {[-1.8, 1.8].map((px, i) => (
        <mesh key={i} position={[px, 1.25, -0.6]} castShadow>
          <cylinderGeometry args={[0.07, 0.08, 2.5, 8]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
        </mesh>
      ))}
      {/* Curved blue-accent shelter roof */}
      <mesh position={[0, 2.52, -0.05]} rotation={[0.08, 0, 0]} castShadow>
        <boxGeometry args={[4.4, 0.12, 1.9]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.42} metalness={0.35} />
      </mesh>
      {/* Back glass windbreak panel */}
      <mesh position={[0, 1.25, -0.62]}>
        <boxGeometry args={[3.5, 1.75, 0.06]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.42} roughness={0.12} />
      </mesh>
      {/* Waiting bench */}
      <mesh position={[0, 0.48, -0.22]} castShadow>
        <boxGeometry args={[2.8, 0.09, 0.52]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.5} metalness={0.55} />
      </mesh>
      {/* Illuminated route board */}
      <mesh position={[0, 2.28, 0.85]}>
        <boxGeometry args={[2.1, 0.28, 0.08]} />
        <meshStandardMaterial
          color="#facc15"
          emissive="#f59e0b"
          emissiveIntensity={lit ? 1.5 : 0.18}
          roughness={0.4}
        />
      </mesh>
    </group>
  )
}

const BUS_SHELTERS: { x: number; y: number; z: number; rot: number }[] = [
  { x: -12, y: 0.2, z: -2.8, rot: 0 },
  { x: 42, y: 0.2, z: 2.8, rot: Math.PI },
  { x: -62, y: 0.2, z: -42.8, rot: 0 },
  { x: 62, y: 0.2, z: 42.8, rot: Math.PI },
  { x: 132, y: 0.2, z: -18, rot: -Math.PI / 2 },
  { x: -132, y: 0.2, z: 18, rot: Math.PI / 2 },
]

/** Roadside Darshini / Chai Tea Stall with warm glowing sign & counter. */
function ChaiStall({ x, y, z, rot, lit }: { x: number; y: number; z: number; rot: number; lit: boolean }) {
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <boxGeometry args={[2.6, 1.8, 1.6]} />
        <meshStandardMaterial color="#fef3c7" roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.98, 0.15]} rotation={[0.14, 0, 0]} castShadow>
        <boxGeometry args={[3.1, 0.1, 2.2]} />
        <meshStandardMaterial color="#b45309" roughness={0.75} />
      </mesh>
      <mesh position={[0, 2.15, 0.92]}>
        <boxGeometry args={[2.3, 0.34, 0.09]} />
        <meshStandardMaterial
          color="#dc2626"
          emissive="#ef4444"
          emissiveIntensity={lit ? 1.4 : 0.1}
        />
      </mesh>
      <mesh position={[0, 1.78, 0.9]}>
        <sphereGeometry args={[0.09, 6, 5]} />
        <meshStandardMaterial color="#fff8c5" emissive="#ffbe44" emissiveIntensity={lit ? 2.5 : 0.15} />
      </mesh>
    </group>
  )
}

const CHAI_SPOTS: { x: number; y: number; z: number; rot: number }[] = [
  { x: -16, y: 0.2, z: 16, rot: 0 },
  { x: 44, y: 0.2, z: -24, rot: Math.PI },
  { x: -46, y: 0.2, z: 62, rot: Math.PI / 2 },
  { x: 18, y: 0.2, z: -64, rot: 0 },
]

function makeShopSignTex(name: string, sub: string, bg: string, fg: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 256, 64)
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 4
  ctx.strokeRect(3, 3, 250, 58)
  ctx.fillStyle = fg
  ctx.font = 'bold 22px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(name, 128, 30)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.font = 'bold 12px system-ui, sans-serif'
  ctx.fillText(sub.toUpperCase(), 128, 49)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** Original fictional restaurant / bakery / grocery storefront with glowing sign & awning. */
function ShopStorefront({ shop, lit, shadows }: { shop: ShopOutlet; lit: boolean; shadows: boolean }) {
  const signTex = useMemo(
    () => makeShopSignTex(shop.name, shop.label, shop.brandColor, '#ffffff'),
    [shop.name, shop.label, shop.brandColor],
  )
  return (
    <group position={[shop.x, 0.055, shop.z]} rotation={[0, shop.rot, 0]}>
      {/* Main shop building shell */}
      <mesh position={[0, 1.85, 0]} castShadow={shadows} receiveShadow={shadows}>
        <boxGeometry args={[4.4, 3.7, 3.2]} />
        <meshStandardMaterial color={shop.accentColor} roughness={0.78} />
      </mesh>
      {/* Roof parapet trim in brand color */}
      <mesh position={[0, 3.82, 0]} castShadow={shadows}>
        <boxGeometry args={[4.65, 0.34, 3.45]} />
        <meshStandardMaterial color={shop.brandColor} roughness={0.48} />
      </mesh>
      {/* Angled striped entrance awning */}
      <mesh position={[0, 2.32, 1.98]} rotation={[0.24, 0, 0]} castShadow={shadows}>
        <boxGeometry args={[4.3, 0.12, 1.1]} />
        <meshStandardMaterial color={shop.brandColor} roughness={0.55} />
      </mesh>
      {/* Lit glass storefront window */}
      <mesh position={[0, 1.1, 1.62]}>
        <boxGeometry args={[3.5, 1.85, 0.08]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fde68a"
          emissiveIntensity={lit ? 1.45 : 0.18}
          roughness={0.14}
          metalness={0.25}
        />
      </mesh>
      {/* Enterable glass double-door portal */}
      <mesh position={[0, 1.05, 1.67]}>
        <boxGeometry args={[1.38, 2.08, 0.06]} />
        <meshStandardMaterial color="#0f172a" roughness={0.25} metalness={0.5} />
      </mesh>
      <mesh position={[0, 1.05, 1.71]}>
        <boxGeometry args={[1.18, 1.9, 0.04]} />
        <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={lit ? 1.8 : 0.45} transparent opacity={0.78} />
      </mesh>
      {/* Crisp fictional illuminated signboard */}
      <mesh position={[0, 3.12, 1.66]}>
        <boxGeometry args={[3.9, 0.92, 0.12]} />
        <meshStandardMaterial
          map={signTex}
          emissiveMap={signTex}
          emissive="#ffffff"
          emissiveIntensity={lit ? 1.15 : 0.25}
          roughness={0.32}
        />
      </mesh>
      {/* Pickup & Enter zone ground curb pad (matches exact road pickup coordinate) */}
      <mesh position={[0, 0.03, 2.75]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.0, 1.0]} />
        <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.22} roughness={0.85} />
      </mesh>
    </group>
  )
}

export const CityLifeEnhancements = memo(function CityLifeEnhancements({
  time,
  shadows,
}: {
  time: Time
  shadows: boolean
}) {
  const waterMatRef = useRef<MeshStandardMaterial>(null)
  const waterMeshRef = useRef<Mesh>(null)
  const lit = TIMES[time].night > 0

  const lakeGeo = useMemo(() => {
    const g = new ShapeGeometry(createLakeShape(), 28)
    g.rotateX(-Math.PI / 2)
    return g
  }, [])
  const shoreGeo = useMemo(() => {
    const g = new ShapeGeometry(createLakeShape(), 28)
    g.rotateX(-Math.PI / 2)
    g.scale(1.12, 1, 1.12)
    return g
  }, [])
  const palm = useMemo(() => createPalmTreeAsset(), [])

  const shoreColor = useMemo(() => new Color('#9e9584'), [])

  // Gentle animated lake ripples and specular shimmer
  useFrame(({ clock }) => {
    if (waterMeshRef.current) {
      waterMeshRef.current.position.y = 0.14 + Math.sin(clock.elapsedTime * 1.4) * 0.025
    }
    if (waterMatRef.current) {
      waterMatRef.current.roughness = 0.12 + Math.sin(clock.elapsedTime * 2.1) * 0.04
    }
  })

  return (
    <group>
      {/* Ulsoor Lake (synced 1:1 with ULSOOR_LAKE in waterPhysics.ts) */}
      <group position={[ULSOOR_LAKE.x, 0, ULSOOR_LAKE.z]}>
        <mesh geometry={shoreGeo} position={[0, 0.05, 0]} receiveShadow={shadows}>
          <meshStandardMaterial color={shoreColor} roughness={0.9} />
        </mesh>
        {/* Shoreline shallow turquoise rim */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.11, 0]}>
          <ringGeometry args={[22, 27.5, 32]} />
          <meshBasicMaterial color="#e0f2fe" transparent opacity={0.42} depthWrite={false} />
        </mesh>
        <mesh ref={waterMeshRef} geometry={lakeGeo} position={[0, ULSOOR_LAKE.waterY, 0]}>
          <meshStandardMaterial
            ref={waterMatRef}
            color={lit ? '#0d344f' : '#1687a7'}
            roughness={0.12}
            metalness={0.68}
            envMapIntensity={1.35}
            transparent
            opacity={0.9}
          />
        </mesh>
        {/* Palm trees lining the lake promenade */}
        {[
          [-30, -6],
          [-20, 22],
          [8, 28],
          [30, 8],
          [24, -18],
          [-8, -28],
        ].map(([px, pz], i) => (
          <group key={i} position={[px, 0.1, pz]} rotation={[0, i * 1.1, 0]} scale={0.92}>
            <mesh geometry={palm.trunkGeo} material={palm.trunkMat} castShadow={shadows} />
            <mesh geometry={palm.foliageGeo} material={palm.foliageMat} castShadow={shadows} />
          </group>
        ))}
      </group>

      {/* Vibrant Bengaluru Street Market Stalls */}
      {MARKET_SPOTS.map((m, i) => (
        <MarketStall key={i} {...m} lit={lit} />
      ))}

      {/* Authentic BMTC / KSRTC Bus Shelters + Waiting Passengers */}
      {BUS_SHELTERS.map((b, i) => (
        <group key={`bs-${i}`}>
          <BusShelter {...b} lit={lit} />
          <WaitingPassengers x={b.x} y={b.y} z={b.z} rot={b.rot} seed={i} />
        </group>
      ))}

      {/* Original Fictional Restaurants, Bakeries & Grocery Stores for QuickBite Delivery */}
      {SHOP_OUTLETS.map((shop) => (
        <ShopStorefront key={shop.id} shop={shop} lit={lit} shadows={shadows} />
      ))}

      {/* Roadside Darshini / Chai Tea Stalls */}
      {CHAI_SPOTS.map((c, i) => (
        <ChaiStall key={`cs-${i}`} {...c} lit={lit} />
      ))}

      {/* Authentic Yellow-Striped 3D Road Speed Breakers matched 1:1 to vehiclePhysics.ts */}
      <SpeedBreakers shadows={shadows} />
    </group>
  )
})

/** Static waiting passengers standing naturally under bus shelters so stops feel alive. */
function WaitingPassengers({ x, y, z, rot, seed }: { x: number; y: number; z: number; rot: number; seed: number }) {
  const archs = useMemo(() => getHumanArchetypes(), [])
  const mat = useMemo(() => getHumanMaterial(), [])
  const offsets: [number, number][] = seed % 2 === 0 ? [[-0.85, 0.22], [0.7, 0.3]] : [[-0.45, 0.26], [0.95, 0.2], [0.2, 0.42]]
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      {offsets.map(([ox, oz], idx) => {
        const a = archs[(seed + idx) % 4]
        return (
          <group key={idx} position={[ox, 0, oz]} scale={a.scale}>
            <mesh geometry={a.bodyGeo} material={mat} />
            <mesh geometry={a.leftArmGeo} material={mat} position={[-0.22, 1.24, 0]} />
            <mesh geometry={a.rightArmGeo} material={mat} position={[0.22, 1.24, 0]} />
            <mesh geometry={a.leftLegGeo} material={mat} position={[-0.1, 0.72, 0]} />
            <mesh geometry={a.rightLegGeo} material={mat} position={[0.1, 0.72, 0]} />
          </group>
        )
      })}
    </group>
  )
}

const _sbObj = new Object3D()
const _sbSpots: { x: number; z: number; rotY: number }[] = (() => {
  const out: { x: number; z: number; rotY: number }[] = []
  for (let gx = -80; gx <= 80; gx += 40) {
    for (let gz = -80; gz <= 80; gz += 20) {
      if (Math.abs(gx + 13) <= 98) out.push({ x: gx + 13, z: gz, rotY: 0 })
    }
  }
  for (let gz = -80; gz <= 80; gz += 40) {
    for (let gx = -80; gx <= 80; gx += 20) {
      if (Math.abs(gz + 13) <= 98) out.push({ x: gx, z: gz + 13, rotY: Math.PI / 2 })
    }
  }
  return out
})()

function SpeedBreakers({ shadows }: { shadows: boolean }) {
  return (
    <instancedMesh
      args={[undefined, undefined, _sbSpots.length]}
      receiveShadow={shadows}
      ref={(mesh: InstancedMesh | null) => {
        if (!mesh) return
        _sbSpots.forEach((s, i) => {
          _sbObj.position.set(s.x, 0.08, s.z)
          _sbObj.rotation.set(0, s.rotY, 0)
          _sbObj.scale.set(0.85, 0.105, 2.7)
          _sbObj.updateMatrix()
          mesh.setMatrixAt(i, _sbObj.matrix)
        })
        mesh.instanceMatrix.needsUpdate = true
        mesh.computeBoundingSphere()
      }}
    >
      <sphereGeometry args={[1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
      <meshStandardMaterial color="#facc15" roughness={0.78} metalness={0.05} />
    </instancedMesh>
  )
}
