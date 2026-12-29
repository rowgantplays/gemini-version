import { memo, useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { CanvasTexture, Color, DoubleSide } from 'three'
import type { Group } from 'three'
import { useBuildingKit } from './kit'
import {
  createBanyanTreeAsset,
  createPalmTreeAsset,
  getAsphaltTexture,
  getGrassTexture,
} from './environmentAssets'
import { TYPES, type Built } from './build'
import { type Plot } from './city'
import type { BuildingLivery } from './src/modules/liveries'

function makeSignTexture(text: string, bg: string, border: string): CanvasTexture | null {
  if (!text.trim() || typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.strokeStyle = border
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 46px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text.slice(0, 26), c.width / 2, c.height / 2 + 2)
  const tex = new CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

// Map each building name to one of the 8 real supplied GLB models (building_A..H.glb)
const MODEL_MAP: Record<string, { idx: number; footprint: number; baseH: number }> = {
  House: { idx: 0, footprint: 4.5, baseH: 3.8 },
  Apartment: { idx: 2, footprint: 5.0, baseH: 6.0 },
  Shop: { idx: 4, footprint: 4.9, baseH: 4.6 },
  Office: { idx: 6, footprint: 5.2, baseH: 7.4 },
  'IT park': { idx: 7, footprint: 5.6, baseH: 9.2 },
  Factory: { idx: 5, footprint: 5.5, baseH: 4.8 },
  School: { idx: 1, footprint: 5.2, baseH: 4.5 },
  Hospital: { idx: 3, footprint: 5.4, baseH: 6.4 },
  'Police station': { idx: 5, footprint: 4.8, baseH: 4.4 },
  'Metro station': { idx: 6, footprint: 5.6, baseH: 5.2 },
  'Power station': { idx: 5, footprint: 5.2, baseH: 5.0 },
  Mall: { idx: 7, footprint: 5.8, baseH: 6.2 },
}

let _cachedPalm: ReturnType<typeof createPalmTreeAsset> | null = null
let _cachedBanyan: ReturnType<typeof createBanyanTreeAsset> | null = null
const getPlotPalm = () => (_cachedPalm ??= createPalmTreeAsset())
const getPlotBanyan = () => (_cachedBanyan ??= createBanyanTreeAsset())

function WindTurbineRotor({ y, z, scale = 1 }: { y: number; z: number; scale?: number }) {
  const ref = useRef<Group>(null)
  useFrame((_, raw) => {
    if (ref.current) {
      ref.current.rotation.z -= Math.min(raw, 0.05) * 2.4
    }
  })
  return (
    <group ref={ref} position={[0, y, z]} scale={scale}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.22, 0.22, 0.45, 10]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.45} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <group key={i} rotation={[0, 0, (i * Math.PI * 2) / 3]}>
          <mesh position={[0, 1.45, 0.08]}>
            <boxGeometry args={[0.18, 2.75, 0.05]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.18} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function PlotStructure({
  x,
  z,
  typeIdx,
  level,
  shadows,
  ghostColor,
  livery,
  onClick,
}: {
  x: number
  z: number
  typeIdx: number
  level: number
  shadows: boolean
  ghostColor?: string
  livery?: BuildingLivery
  onClick?: (e: ThreeEvent<MouseEvent>) => void
}) {
  const kit = useBuildingKit()
  const asphalt = useMemo(() => getAsphaltTexture(), [])
  const grass = useMemo(() => getGrassTexture(), [])
  const palm = useMemo(() => getPlotPalm(), [])
  const banyan = useMemo(() => getPlotBanyan(), [])

  const tName = TYPES[typeIdx]?.name ?? 'House'
  const isGhost = !!ghostColor
  const raycast = isGhost ? () => null : undefined

  if (tName === 'Lane') {
    return (
      <mesh position={[x, 0.25, z]} receiveShadow={shadows && !isGhost} onClick={onClick} raycast={raycast}>
        <boxGeometry args={[5.8, 0.06, 5.8]} />
        {isGhost ? (
          <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
        ) : (
          <meshStandardMaterial map={asphalt} roughness={0.88} />
        )}
      </mesh>
    )
  }

  if (tName === 'Park') {
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.8, 0.12, 5.8]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial map={grass} roughness={0.92} />
          )}
        </mesh>
        {!isGhost && (
          <>
            <group position={[-1.4, 0.06, -1.2]} scale={0.62}>
              <mesh geometry={palm.trunkGeo} material={palm.trunkMat} castShadow={shadows} />
              <mesh geometry={palm.foliageGeo} material={palm.foliageMat} castShadow={shadows} />
            </group>
            <group position={[1.2, 0.06, 0.9]} scale={0.56} rotation={[0, 1.2, 0]}>
              <mesh geometry={banyan.trunkGeo} material={banyan.trunkMat} castShadow={shadows} />
              <mesh geometry={banyan.foliageGeo} material={banyan.foliageMat} castShadow={shadows} />
            </group>
          </>
        )}
      </group>
    )
  }

  if (tName === 'Water works') {
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        <mesh position={[-1.1, 1.25 * (1 + (level - 1) * 0.2), 0]} castShadow={shadows && !isGhost} raycast={raycast}>
          <cylinderGeometry args={[1.25, 1.28, 2.5 * (1 + (level - 1) * 0.2), 16]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#d9e7ef" roughness={0.38} metalness={0.35} />
          )}
        </mesh>
        <mesh position={[1.25, 1.0 * (1 + (level - 1) * 0.2), 0.7]} castShadow={shadows && !isGhost} raycast={raycast}>
          <cylinderGeometry args={[0.95, 0.98, 2.0 * (1 + (level - 1) * 0.2), 16]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#4caad9" roughness={0.35} metalness={0.4} />
          )}
        </mesh>
      </group>
    )
  }

  if (tName === 'Bus stop') {
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        {/* Curved steel shelter canopy */}
        <mesh position={[0, 2.2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow={shadows && !isGhost} raycast={raycast}>
          <cylinderGeometry args={[1.2, 1.2, 4.4, 12, 1, false, 0, Math.PI]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#c92a2a" roughness={0.4} metalness={0.3} />
          )}
        </mesh>
        {[-1.8, 1.8].map((px) => (
          <mesh key={px} position={[px, 1.05, -0.7]} castShadow={shadows && !isGhost} raycast={raycast}>
            <cylinderGeometry args={[0.09, 0.1, 2.1, 8]} />
            {isGhost ? (
              <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
            ) : (
              <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.7} />
            )}
          </mesh>
        ))}
      </group>
    )
  }

  if (tName === 'Power station') {
    const scaleH = 1 + (level - 1) * 0.22
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        {[-1.2, 1.2].map((ox) => (
          <mesh key={ox} position={[ox, 1.9 * scaleH, -0.5]} castShadow={shadows && !isGhost} raycast={raycast}>
            <cylinderGeometry args={[0.72, 1.12, 3.8 * scaleH, 14]} />
            {isGhost ? (
              <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
            ) : (
              <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
            )}
          </mesh>
        ))}
        <mesh position={[0, 0.85, 1.4]} castShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[3.4, 1.7, 1.6]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#f59e0b" roughness={0.45} metalness={0.35} />
          )}
        </mesh>
      </group>
    )
  }

  if (tName === 'Garbage station') {
    const scaleH = 1 + (level - 1) * 0.2
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        {/* Concrete apron */}
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.6, 0.14, 5.6]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#94a3b8" roughness={0.92} />
          )}
        </mesh>
        {/* Waste transfer shed */}
        <mesh position={[0, 1.15 * scaleH, -0.9]} castShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[4.6, 2.3 * scaleH, 2.8]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#6b705c" roughness={0.82} />
          )}
        </mesh>
        {/* Roof canopy */}
        {!isGhost && (
          <mesh position={[0, 2.38 * scaleH, -0.9]} castShadow={shadows}>
            <boxGeometry args={[5.0, 0.22, 3.2]} />
            <meshStandardMaterial color="#475569" roughness={0.6} metalness={0.4} />
          </mesh>
        )}
        {/* Color-coded dry/wet/reject sorting bins */}
        {!isGhost &&
          [
            [-1.5, '#16a34a'],
            [0, '#2563eb'],
            [1.5, '#64748b'],
          ].map(([bx, col]) => (
            <mesh key={bx as number} position={[bx as number, 0.52, 1.55]} castShadow={shadows}>
              <boxGeometry args={[1.1, 0.9, 1.25]} />
              <meshStandardMaterial color={col as string} roughness={0.55} />
            </mesh>
          ))}
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  if (tName === 'Recycling centre') {
    const scaleH = 1 + (level - 1) * 0.22
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.6, 0.14, 5.6]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#d1fae5" roughness={0.85} />
          )}
        </mesh>
        {/* Emerald recycling dome */}
        <mesh position={[0, 0.12, -0.3]} scale={[1, scaleH, 1]} castShadow={shadows && !isGhost} raycast={raycast}>
          <sphereGeometry args={[2.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#10b981" roughness={0.35} metalness={0.28} />
          )}
        </mesh>
        {/* Solar accent strip on front bay */}
        {!isGhost && (
          <mesh position={[0, 0.55, 2.0]} rotation={[-0.4, 0, 0]} castShadow={shadows}>
            <boxGeometry args={[3.4, 0.14, 1.1]} />
            <meshStandardMaterial color="#0284c7" roughness={0.2} metalness={0.7} />
          </mesh>
        )}
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  if (tName === 'Solar plant') {
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.6, 0.12, 5.6]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#e2e8f0" roughness={0.88} />
          )}
        </mesh>
        {/* 2x3 tilted photovoltaic panel arrays */}
        {[-1.55, 0, 1.55].map((px) =>
          [-1.25, 1.15].map((pz) => (
            <group key={`${px},${pz}`} position={[px, 0.65, pz]}>
              {!isGhost && (
                <mesh position={[0, -0.3, 0]}>
                  <boxGeometry args={[0.16, 0.6, 0.16]} />
                  <meshStandardMaterial color="#94a3b8" roughness={0.5} metalness={0.6} />
                </mesh>
              )}
              <mesh rotation={[-0.45, 0, 0]} castShadow={shadows && !isGhost} raycast={raycast}>
                <boxGeometry args={[1.3, 0.08, 1.85]} />
                {isGhost ? (
                  <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
                ) : (
                  <meshStandardMaterial color="#0369a1" roughness={0.18} metalness={0.78} />
                )}
              </mesh>
            </group>
          )),
        )}
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  if (tName === 'Wind farm') {
    const mastH = 6.2 + (level - 1) * 1.4
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        {/* Concrete turbine foundation pad */}
        <mesh position={[0, 0.14, 0]} receiveShadow={shadows && !isGhost} raycast={raycast}>
          <cylinderGeometry args={[1.9, 2.2, 0.28, 12]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#cbd5e1" roughness={0.9} />
          )}
        </mesh>
        {/* Tall tapered white tubular mast */}
        <mesh position={[0, mastH * 0.5, 0]} castShadow={shadows && !isGhost} raycast={raycast}>
          <cylinderGeometry args={[0.16, 0.36, mastH, 12]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#f8fafc" roughness={0.32} metalness={0.22} />
          )}
        </mesh>
        {/* Nacelle housing */}
        {!isGhost && (
          <mesh position={[0, mastH + 0.08, -0.15]} castShadow={shadows}>
            <boxGeometry args={[0.62, 0.55, 1.15]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.38} metalness={0.3} />
          </mesh>
        )}
        {/* Smoothly spinning 3-blade rotor */}
        {!isGhost && <WindTurbineRotor y={mastH + 0.08} z={0.48} scale={1 + (level - 1) * 0.12} />}
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  if (tName === 'Substation') {
    const scaleH = 1 + (level - 1) * 0.18
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        {/* Concrete pad */}
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.5, 0.16, 5.5]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#94a3b8" roughness={0.9} />
          )}
        </mesh>
        {/* Twin transformer blocks */}
        {[-1.25, 1.25].map((ox) => (
          <group key={ox} position={[ox, 0, -0.6]}>
            <mesh position={[0, 0.85 * scaleH, 0]} castShadow={shadows && !isGhost} raycast={raycast}>
              <boxGeometry args={[1.6, 1.7 * scaleH, 1.8]} />
              {isGhost ? (
                <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
              ) : (
                <meshStandardMaterial color={ox < 0 ? '#f59e0b' : '#475569'} roughness={0.48} metalness={0.42} />
              )}
            </mesh>
            {!isGhost && (
              <mesh position={[0, 2.25 * scaleH, 0]} castShadow={shadows}>
                <cylinderGeometry args={[0.08, 0.16, 1.25, 8]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.35} metalness={0.65} />
              </mesh>
            )}
          </group>
        ))}
        {/* Control kiosk & insulator bus */}
        {!isGhost && (
          <mesh position={[0, 0.75, 1.65]} castShadow={shadows}>
            <boxGeometry args={[3.4, 1.3, 1.1]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.72} />
          </mesh>
        )}
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  if (tName === 'Water treatment') {
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.6, 0.14, 5.6]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
          )}
        </mesh>
        {/* Dual circular clarifier basins */}
        {[-1.3, 1.3].map((ox) => (
          <group key={ox} position={[ox, 0, -0.7]}>
            <mesh position={[0, 0.65, 0]} castShadow={shadows && !isGhost} raycast={raycast}>
              <cylinderGeometry args={[1.22, 1.26, 1.15, 18]} />
              {isGhost ? (
                <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
              ) : (
                <meshStandardMaterial color="#e2e8f0" roughness={0.62} />
              )}
            </mesh>
            {!isGhost && (
              <mesh position={[0, 1.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[1.08, 18]} />
                <meshStandardMaterial color="#0ea5e9" roughness={0.14} metalness={0.55} />
              </mesh>
            )}
          </group>
        ))}
        {/* Filtration pump house */}
        <mesh position={[0, 0.85 + (level - 1) * 0.2, 1.7]} castShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[3.4, 1.5 + (level - 1) * 0.4, 1.3]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#0284c7" roughness={0.45} metalness={0.28} />
          )}
        </mesh>
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  if (tName === 'Sewage plant') {
    return (
      <group position={[x, 0.24, z]} onClick={onClick}>
        <mesh receiveShadow={shadows && !isGhost} raycast={raycast}>
          <boxGeometry args={[5.6, 0.14, 5.6]} />
          {isGhost ? (
            <meshBasicMaterial color={ghostColor} transparent opacity={0.45} depthWrite={false} />
          ) : (
            <meshStandardMaterial color="#94a3b8" roughness={0.92} />
          )}
        </mesh>
        {/* Dual rectangular aeration basins */}
        {[-1.3, 1.3].map((ox) => (
          <group key={ox} position={[ox, 0, 0.15]}>
            <mesh position={[0, 0.55, 0]} castShadow={shadows && !isGhost} raycast={raycast}>
              <boxGeometry args={[2.1, 0.95, 3.2]} />
              {isGhost ? (
                <meshBasicMaterial color={ghostColor} transparent opacity={0.5} depthWrite={false} />
              ) : (
                <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
              )}
            </mesh>
            {!isGhost && (
              <mesh position={[0, 1.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[1.76, 2.84]} />
                <meshStandardMaterial color="#0f766e" roughness={0.22} metalness={0.4} />
              </mesh>
            )}
          </group>
        ))}
        {/* Concrete weir/pump control wall */}
        {!isGhost && (
          <mesh position={[0, 0.95 + (level - 1) * 0.22, -2.0]} castShadow={shadows}>
            <boxGeometry args={[4.4, 1.7 + (level - 1) * 0.44, 0.9]} />
            <meshStandardMaterial color="#14b8a6" roughness={0.55} />
          </mesh>
        )}
        {!isGhost && level >= 2 && (
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.65, 3.05, 4]} />
            <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
          </mesh>
        )}
      </group>
    )
  }

  const spec = MODEL_MAP[tName] ?? MODEL_MAP.House
  const asset = kit[spec.idx % kit.length]
  const hScale = spec.baseH * (1 + (level - 1) * 0.28)
  const rotY = (Math.abs(Math.round(x * 7 + z * 13)) % 4) * (Math.PI / 2)

  const tintedMat = useMemo(() => {
    if (!livery || isGhost) return null
    const cloned = asset.mat.clone()
    if ('color' in cloned && cloned.color instanceof Color) {
      cloned.color.set(livery.wallColor)
    }
    return cloned
  }, [asset.mat, livery, isGhost])

  const signTex = useMemo(() => {
    if (!livery || !livery.signageText || isGhost) return null
    return makeSignTexture(livery.signageText, '#0f172a', livery.trimColor)
  }, [livery, isGhost])

  useEffect(() => {
    return () => {
      tintedMat?.dispose()
    }
  }, [tintedMat])

  useEffect(() => {
    return () => {
      signTex?.dispose()
    }
  }, [signTex])

  return (
    <group position={[x, 0.24, z]}>
      <mesh
        rotation={[0, rotY, 0]}
        scale={[spec.footprint, hScale, spec.footprint]}
        geometry={asset.geo}
        castShadow={shadows && !isGhost}
        receiveShadow={shadows && !isGhost}
        onClick={onClick}
        raycast={raycast}
      >
        {isGhost ? (
          <meshBasicMaterial color={ghostColor} transparent opacity={0.52} depthWrite={false} />
        ) : tintedMat ? (
          <primitive object={tintedMat} attach="material" dispose={null} />
        ) : (
          <primitive object={asset.mat} attach="material" dispose={null} />
        )}
      </mesh>
      {/* Custom Building Livery: roof cap, fascia stripe & signage billboard */}
      {!isGhost && livery && (
        <group>
          <mesh position={[0, hScale * 0.99, 0]}>
            <boxGeometry args={[spec.footprint * 0.96, 0.28, spec.footprint * 0.96]} />
            <meshStandardMaterial color={livery.roofColor} roughness={0.75} />
          </mesh>
          <mesh position={[0, Math.min(hScale * 0.72, 2.8), 0]}>
            <boxGeometry args={[spec.footprint * 1.03, 0.26, spec.footprint * 1.03]} />
            <meshStandardMaterial color={livery.stripeColor} roughness={0.55} />
          </mesh>
          {signTex && (
            <mesh position={[0, Math.min(hScale * 0.85, 3.35), spec.footprint * 0.54]}>
              <planeGeometry args={[spec.footprint * 0.84, 0.85]} />
              <meshStandardMaterial map={signTex} roughness={0.45} side={DoubleSide} />
            </mesh>
          )}
        </group>
      )}
      {/* Distinctive Red Cross roof marker on Hospitals */}
      {!isGhost && tName === 'Hospital' && (
        <group position={[0, hScale * 0.92, 0]}>
          <mesh>
            <boxGeometry args={[1.6, 0.32, 0.5]} />
            <meshBasicMaterial color="#ef4444" />
          </mesh>
          <mesh>
            <boxGeometry args={[0.5, 0.32, 1.6]} />
            <meshBasicMaterial color="#ef4444" />
          </mesh>
        </group>
      )}
      {/* Subtle upgrade glow plinth for Level 2 & Level 3 city buildings */}
      {!isGhost && level >= 2 && (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.65, 3.05, 4]} />
          <meshBasicMaterial color={level >= 3 ? '#fbbf24' : '#22d3ee'} transparent opacity={0.7} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}

export const BuiltPlots = memo(function BuiltPlots({
  built,
  allPlots,
  activePlot,
  activeType,
  hasMine,
  error,
  shadows,
  onSelect,
  buildingLiveries,
}: {
  built: Built
  allPlots: Plot[]
  activePlot: Plot | null
  activeType: number
  hasMine: boolean
  error: string | null
  shadows: boolean
  onSelect: (p: Plot, e: ThreeEvent<MouseEvent>) => void
  buildingLiveries?: Record<string, BuildingLivery>
}) {
  return (
    <>
      {Object.entries(built).map(([id, b]) => {
        const [x, z] = id.split(',').map(Number)
        return (
          <PlotStructure
            key={id}
            x={x}
            z={z}
            typeIdx={b.type}
            level={b.level}
            shadows={shadows}
            livery={buildingLiveries?.[id]}
            onClick={(e) => {
              const found = allPlots.find((p) => p.id === id)
              if (found) onSelect(found, e)
            }}
          />
        )
      })}
      {activePlot && (
        <mesh position={[activePlot.x, 0.29, activePlot.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[3.1, 3.55, 4]} />
          <meshBasicMaterial color={error ? '#ef4444' : '#fde047'} transparent opacity={0.85} depthWrite={false} />
        </mesh>
      )}
      {activePlot && !hasMine && (
        <PlotStructure
          x={activePlot.x}
          z={activePlot.z}
          typeIdx={activeType}
          level={1}
          shadows={false}
          ghostColor={error ? '#e63946' : '#52ff8f'}
        />
      )}
    </>
  )
})
