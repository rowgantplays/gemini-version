import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Box3, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { getHumanArchetypes, getHumanMaterial } from './humanModels'
import type { ActiveDispatchJob, ShopOutlet } from './jobsSystem'

const _interiorLoader = new GLTFLoader()
const _interiorCache = new Map<string, Promise<Group | null>>()

function getShopInteriorGlbUrl(category: ShopOutlet['category']): string {
  if (category === 'grocery' || category === 'supermarket') return '/models/interiors/convenience-store-interior.glb'
  if (category === 'biryani' || category === 'dessert') return '/models/interiors/restaurant-interior.glb'
  return '/models/interiors/fast-food-restaurant-interior.glb'
}

function loadInteriorGlb(url: string): Promise<Group | null> {
  const existing = _interiorCache.get(url)
  if (existing) return existing
  const p = _interiorLoader
    .loadAsync(url)
    .then((gltf) => {
      const root = gltf.scene
      root.updateMatrixWorld(true)
      const box = new Box3().setFromObject(root)
      const size = box.getSize(new Vector3())
      const mid = box.getCenter(new Vector3())
      const targetW = 8.4
      const scale = targetW / Math.max(0.01, size.x)
      root.traverse((o) => {
        if (o instanceof Mesh) {
          o.receiveShadow = true
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          for (const m of mats) {
            if (m instanceof MeshStandardMaterial) {
              m.side = DoubleSide
              if (m.map) m.map.anisotropy = 4
            }
          }
        }
      })
      const wrapper = new Group()
      root.position.set(-mid.x, -box.min.y, -mid.z)
      wrapper.add(root)
      wrapper.scale.setScalar(scale)
      return wrapper
    })
    .catch((err) => {
      console.warn('[ShopInterior] Failed to load interior GLB', url, err)
      return null
    })
  _interiorCache.set(url, p)
  return p
}

function LazyGlbInterior({ url }: { url: string }) {
  const [group, setGroup] = useState<Group | null>(null)
  useEffect(() => {
    let cancelled = false
    loadInteriorGlb(url).then((tpl) => {
      if (!cancelled && tpl) setGroup(tpl.clone(true))
    })
    return () => {
      cancelled = true
    }
  }, [url])
  if (!group) return null
  return <primitive object={group} position={[0, 0, -1.6]} />
}

export interface ShopProduct {
  name: string
  price: number
  hpRestore: number
  isFood: boolean
}

export function getShopProducts(shop: ShopOutlet): ShopProduct[] {
  const isFood = shop.category !== 'grocery' && shop.category !== 'supermarket'
  return shop.menu.map((name, idx) => ({
    name,
    price: (isFood ? 65 : 95) + idx * (isFood ? 28 : 45),
    hpRestore: isFood ? 25 + idx * 8 : 15,
    isFood,
  }))
}

/** Live 3D interior scene rendered inside the shop modal with staff, customers, shelves & warm lighting. */
function InteriorScene({ shop }: { shop: ShopOutlet }) {
  const glbUrl = useMemo(() => getShopInteriorGlbUrl(shop.category), [shop.category])
  const arches = useMemo(() => getHumanArchetypes(), [])
  const mat = useMemo(() => getHumanMaterial(), [])
  const keeper = arches.find((a) => a.role === 'shopkeeper') ?? arches[0]
  const custA = arches[0]
  const custB = arches[1]
  const keeperRef = useRef<Group>(null)
  const rArmRef = useRef<Group>(null)
  const custRef = useRef<Group>(null)
  const [glbReady, setGlbReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadInteriorGlb(glbUrl).then((res) => {
      if (!cancelled && res) setGlbReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [glbUrl])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (keeperRef.current) keeperRef.current.position.y = Math.sin(t * 2.2) * 0.02
    if (rArmRef.current) rArmRef.current.rotation.x = -0.6 + Math.sin(t * 3.1) * 0.35
    if (custRef.current) custRef.current.rotation.y = 0.65 + Math.sin(t * 0.8) * 0.25
  })

  return (
    <>
      <color attach="background" args={['#1e1b18']} />
      <ambientLight intensity={0.9} />
      <pointLight position={[0, 3.3, 0.8]} intensity={18} color="#fff1d0" distance={14} />
      <pointLight position={[-2.6, 2.8, -1]} intensity={8} color={shop.brandColor} distance={9} />
      <pointLight position={[2.6, 2.8, -1]} intensity={8} color="#ffe8c2" distance={9} />

      {glbReady ? (
        <LazyGlbInterior url={glbUrl} />
      ) : (
        <>
          {/* Warm tiled floor */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
            <planeGeometry args={[10, 8]} />
            <meshStandardMaterial color="#e7dfd3" roughness={0.42} />
          </mesh>
          {/* Back wall & side walls */}
          <mesh position={[0, 2, -3.5]}>
            <boxGeometry args={[10, 4, 0.3]} />
            <meshStandardMaterial color={shop.accentColor} roughness={0.85} />
          </mesh>
          <mesh position={[0, 3.35, -3.3]}>
            <boxGeometry args={[6.2, 0.75, 0.14]} />
            <meshStandardMaterial color={shop.brandColor} emissive={shop.brandColor} emissiveIntensity={0.45} />
          </mesh>
          <mesh position={[-4.8, 2, 0]}>
            <boxGeometry args={[0.3, 4, 8]} />
            <meshStandardMaterial color="#d6cfc4" roughness={0.85} />
          </mesh>
          <mesh position={[4.8, 2, 0]}>
            <boxGeometry args={[0.3, 4, 8]} />
            <meshStandardMaterial color="#d6cfc4" roughness={0.85} />
          </mesh>

          {/* Branded service counter & glass display case */}
          <mesh position={[0, 0.52, -0.7]}>
            <boxGeometry args={[4.8, 1.04, 1.0]} />
            <meshStandardMaterial color="#4a3728" roughness={0.62} />
          </mesh>
          <mesh position={[0, 1.08, -0.7]}>
            <boxGeometry args={[5.0, 0.12, 1.18]} />
            <meshStandardMaterial color={shop.brandColor} roughness={0.35} />
          </mesh>
          <mesh position={[-1.1, 1.38, -0.7]}>
            <boxGeometry args={[1.6, 0.5, 0.65]} />
            <meshStandardMaterial color="#bae6fd" transparent opacity={0.45} roughness={0.1} metalness={0.2} />
          </mesh>
          {/* Cash register */}
          <mesh position={[1.25, 1.28, -0.68]}>
            <boxGeometry args={[0.52, 0.34, 0.42]} />
            <meshStandardMaterial color="#1f2937" roughness={0.4} metalness={0.5} />
          </mesh>

          {/* Display shelves on left and back */}
          {[-2.4, 2.4].map((sx) => (
            <group key={sx} position={[sx, 0, -2.8]}>
              <mesh position={[0, 1.1, 0]}>
                <boxGeometry args={[1.9, 2.2, 0.45]} />
                <meshStandardMaterial color="#6b4f3a" roughness={0.78} />
              </mesh>
              {[0.6, 1.15, 1.7].map((sy, idx) => (
                <mesh key={sy} position={[0, sy, 0.25]}>
                  <boxGeometry args={[1.6, 0.22, 0.24]} />
                  <meshStandardMaterial color={idx % 2 === 0 ? shop.brandColor : '#fbbf24'} roughness={0.48} />
                </mesh>
              ))}
            </group>
          ))}

          {/* Pendant ceiling lamps */}
          {[-1.8, 0, 1.8].map((lx) => (
            <group key={lx} position={[lx, 3.2, -0.5]}>
              <mesh position={[0, 0.3, 0]}>
                <cylinderGeometry args={[0.02, 0.02, 0.6, 6]} />
                <meshStandardMaterial color="#111827" />
              </mesh>
              <mesh>
                <coneGeometry args={[0.26, 0.24, 10]} />
                <meshStandardMaterial color="#fef3c7" emissive="#f59e0b" emissiveIntensity={1.6} />
              </mesh>
            </group>
          ))}
        </>
      )}

      {/* Animated Shopkeeper behind counter */}
      <group ref={keeperRef} position={[0.1, 0, -1.55]} scale={keeper.scale}>
        <mesh geometry={keeper.bodyGeo} material={mat} />
        <mesh geometry={keeper.leftArmGeo} material={mat} position={[-0.22, 1.24, 0]} />
        <group ref={rArmRef} position={[0.22, 1.24, 0]}>
          <mesh geometry={keeper.rightArmGeo} material={mat} />
        </group>
        <mesh geometry={keeper.leftLegGeo} material={mat} position={[-0.1, 0.72, 0]} />
        <mesh geometry={keeper.rightLegGeo} material={mat} position={[0.1, 0.72, 0]} />
      </group>

      {/* Browsing Customers inside */}
      <group ref={custRef} position={[-2.2, 0, 0.9]} scale={custA.scale}>
        <mesh geometry={custA.bodyGeo} material={mat} />
        <mesh geometry={custA.leftArmGeo} material={mat} position={[-0.22, 1.24, 0]} />
        <mesh geometry={custA.rightArmGeo} material={mat} position={[0.22, 1.24, 0]} />
        <mesh geometry={custA.leftLegGeo} material={mat} position={[-0.1, 0.72, 0]} />
        <mesh geometry={custA.rightLegGeo} material={mat} position={[0.1, 0.72, 0]} />
      </group>
      <group position={[2.25, 0, 0.55]} rotation={[0, -0.85, 0]} scale={custB.scale}>
        <mesh geometry={custB.bodyGeo} material={mat} />
        <mesh geometry={custB.leftArmGeo} material={mat} position={[-0.22, 1.24, 0]} />
        <mesh geometry={custB.rightArmGeo} material={mat} position={[0.22, 1.24, 0]} />
        <mesh geometry={custB.leftLegGeo} material={mat} position={[-0.1, 0.72, 0]} />
        <mesh geometry={custB.rightLegGeo} material={mat} position={[0.1, 0.72, 0]} />
      </group>
    </>
  )
}

export function ShopInteriorModal({
  shop,
  wallet,
  activeOrder,
  onClose,
  onBuy,
  onCollectDelivery,
  onTalkStaff,
}: {
  shop: ShopOutlet | null
  wallet: number
  activeOrder: ActiveDispatchJob | null
  onClose: () => void
  onBuy: (item: ShopProduct, shop: ShopOutlet) => void
  onCollectDelivery: () => void
  onTalkStaff: (msg: string) => void
}) {
  const [feedback, setFeedback] = useState('')
  const products = useMemo(() => (shop ? getShopProducts(shop) : []), [shop])

  if (!shop) return null

  const hasMatchingOrder =
    !!activeOrder &&
    activeOrder.kind === 'Delivery' &&
    activeOrder.stage === 'to_pickup' &&
    Math.hypot(activeOrder.pickup[0] - shop.pickup[0], activeOrder.pickup[1] - shop.pickup[1]) < 6

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-stone-950 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Shop Header */}
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ backgroundColor: shop.brandColor }}
        >
          <div>
            <h2 className="text-lg font-black">{shop.name}</h2>
            <p className="text-[11px] font-semibold text-white/90">
              {shop.label} · {shop.area} · Open Interior
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-black/35 px-2.5 py-1 text-xs font-bold">₹{wallet}</span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-black/40 px-3 py-1 text-xs font-bold hover:bg-black/60"
            >
              Exit Shop
            </button>
          </div>
        </div>

        {/* Live 3D Interior View */}
        <div className="relative h-52 w-full bg-black sm:h-60">
          <Canvas camera={{ position: [0, 1.8, 3.6], fov: 56 }}>
            <InteriorScene shop={shop} />
          </Canvas>
          <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-black/60 px-2.5 py-1 text-[10px] font-semibold text-amber-200">
            Staff: &ldquo;Welcome to {shop.name}! Fresh orders ready.&rdquo;
          </div>
        </div>

        {/* Active Delivery Pickup Action */}
        {hasMatchingOrder && (
          <div className="flex items-center justify-between border-b border-amber-400/30 bg-emerald-950 px-4 py-2.5 text-xs">
            <div>
              <div className="font-black text-amber-300">Ready Delivery Order · {activeOrder.customer}</div>
              <div className="text-[11px] text-emerald-100/80">
                {activeOrder.items?.join(', ')} → {activeOrder.dropoffName}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onCollectDelivery()
                setFeedback(`Order packed! Deliver to ${activeOrder.dropoffName}.`)
              }}
              className="shrink-0 rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-black hover:bg-amber-300"
            >
              Collect Order
            </button>
          </div>
        )}

        {/* Menu / Product Catalog */}
        <div className="space-y-2 overflow-y-auto p-4">
          {feedback && (
            <div className="rounded-lg bg-emerald-900/70 px-3 py-1.5 text-xs font-bold text-emerald-200">
              {feedback}
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {products.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2"
              >
                <div>
                  <div className="text-sm font-bold text-white">{item.name}</div>
                  <div className="text-[11px] text-amber-300">
                    ₹{item.price} · {item.isFood ? `Eat (+${item.hpRestore} HP)` : 'Grocery Bag'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={wallet < item.price}
                  onClick={() => {
                    onBuy(item, shop)
                    setFeedback(
                      item.isFood
                        ? `Bought & ate ${item.name}! (+${item.hpRestore} HP)`
                        : `Purchased ${item.name}!`,
                    )
                  }}
                  className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-black hover:bg-emerald-400 disabled:bg-white/15 disabled:text-white/40"
                >
                  Buy
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                const lines = [
                  `Namaskara! Busy day in ${shop.area}.`,
                  `Our ${shop.menu[0]} is the bestseller today!`,
                  `Tip: Rainy evenings bring huge QuickBite bonuses.`,
                ]
                const msg = lines[Math.floor(Math.random() * lines.length)]
                setFeedback(`Shopkeeper: "${msg}"`)
                onTalkStaff(msg)
              }}
              className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/25"
            >
              Chat with Shopkeeper
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20"
            >
              Step Outside
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
