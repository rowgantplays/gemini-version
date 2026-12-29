import { memo, useMemo } from 'react'
import { type ThreeEvent } from '@react-three/fiber'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import { useBuildingKit } from '../../kit'
import { TYPES } from '../../build'
import {
  ALL_BUILDER_TILES,
  getTileStatus,
  TILE_SIZE,
  type CityBuilderSnapshot,
  type TileCoord,
} from '../modules/cityBuilder'

const MODEL_IDX_MAP: Record<string, { idx: number; scale: number; h: number }> = {
  House: { idx: 0, scale: 6.2, h: 4.8 },
  Apartment: { idx: 2, scale: 7.4, h: 8.8 },
  Shop: { idx: 4, scale: 6.8, h: 5.2 },
  Office: { idx: 6, scale: 7.6, h: 10.6 },
  'IT park': { idx: 7, scale: 8.4, h: 13.0 },
  Factory: { idx: 5, scale: 8.2, h: 5.8 },
  School: { idx: 1, scale: 7.8, h: 5.5 },
  Hospital: { idx: 3, scale: 8.0, h: 8.2 },
  'Police station': { idx: 5, scale: 6.8, h: 5.2 },
  'Metro station': { idx: 6, scale: 8.6, h: 6.2 },
  'Power station': { idx: 5, scale: 7.4, h: 6.0 },
  Mall: { idx: 7, scale: 8.6, h: 7.8 },
}

export const CityBuilderGridLayer = memo(function CityBuilderGridLayer({
  state,
  showGrid,
  selectedTileIds,
  hoverTile,
  activeTool,
  activeTypeIdx,
  placementRotDeg,
  placementError,
  pendingTile = null,
  shadows,
  onTileClick,
  onTileHover,
  onRoadPointerDown,
  onRoadPointerMove,
  onRoadPointerUp,
}: {
  state: CityBuilderSnapshot
  showGrid: boolean
  selectedTileIds: string[]
  hoverTile: TileCoord | null
  activeTool: 'select' | 'build' | 'road' | 'expand' | 'bulldoze'
  activeTypeIdx: number
  placementRotDeg: number
  placementError: string | null
  pendingTile?: TileCoord | null
  shadows: boolean
  onTileClick: (tile: TileCoord, shiftKey: boolean) => void
  onTileHover: (tile: TileCoord | null) => void
  onRoadPointerDown?: (x: number, z: number) => void
  onRoadPointerMove?: (x: number, z: number) => void
  onRoadPointerUp?: (x: number, z: number) => void
}) {
  const kit = useBuildingKit()
  const ownedSet = useMemo(() => new Set(state.ownedTileIds), [state.ownedTileIds])
  const selectedSet = useMemo(() => new Set(selectedTileIds), [selectedTileIds])

  const tileRenderData = useMemo(() => {
    return ALL_BUILDER_TILES.map((tile) => {
      const status = getTileStatus(tile, ownedSet, state.buildings)
      const y = Math.max(0.05, getKarnatakaSurfaceY(tile.x, tile.z)) + 0.055
      const fill = selectedSet.has(tile.id)
        ? '#facc15'
        : status === 'owned'
          ? '#22c55e'
          : status === 'occupied'
            ? '#6366f1'
            : status === 'water'
              ? '#06b6d4'
              : status === 'hill'
                ? '#b45309'
                : '#64748b'
      const opacity = selectedSet.has(tile.id)
        ? 0.42
        : status === 'owned'
          ? 0.16
          : status === 'occupied'
            ? 0.12
            : status === 'water'
              ? 0.22
              : status === 'hill'
                ? 0.2
                : 0.07
      return { tile, status, y, fill, opacity }
    })
  }, [ownedSet, selectedSet, state.buildings])

  const activeName = TYPES[activeTypeIdx]?.name ?? 'House'
  const ghostSpec = MODEL_IDX_MAP[activeName] ?? MODEL_IDX_MAP.House
  const ghostAsset = kit[ghostSpec.idx % kit.length]
  const previewTile = pendingTile ?? hoverTile
  const ghostY = previewTile ? Math.max(0.05, getKarnatakaSurfaceY(previewTile.x, previewTile.z)) : 0

  return (
    <group name="city-builder-grid-layer">
      {/* Ground click/drag plane strictly active during Road Draw mode for smooth click-and-drag */}
      {activeTool === 'road' && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.22, 0]}
          onPointerDown={(e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            e.stopPropagation()
            onRoadPointerDown?.(e.point.x, e.point.z)
          }}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            onRoadPointerMove?.(e.point.x, e.point.z)
          }}
          onPointerUp={(e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            onRoadPointerUp?.(e.point.x, e.point.z)
          }}
        >
          <planeGeometry args={[320, 320]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Editable Tile Grid Overlay (visible in building mode) */}
      {showGrid &&
        tileRenderData.map(({ tile, y, fill, opacity }) => {
          const isHovered = hoverTile?.id === tile.id
          return (
            <group key={tile.id} position={[tile.x, y, tile.z]}>
              <mesh
                rotation={[-Math.PI / 2, 0, 0]}
                onPointerOver={(e) => {
                  if (activeTool === 'road') return
                  e.stopPropagation()
                  onTileHover(tile)
                }}
                onClick={(e) => {
                  if (activeTool === 'road' || e.delta > 6) return
                  e.stopPropagation()
                  onTileClick(tile, e.shiftKey)
                }}
              >
                <planeGeometry args={[TILE_SIZE - 0.55, TILE_SIZE - 0.55]} />
                <meshBasicMaterial
                  color={isHovered ? '#fde047' : fill}
                  transparent
                  opacity={isHovered ? 0.42 : opacity}
                  depthWrite={false}
                />
              </mesh>
              {/* Subtle Tile Border Frame */}
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} raycast={() => null}>
                <ringGeometry args={[TILE_SIZE * 0.48, TILE_SIZE * 0.5, 4]} />
                <meshBasicMaterial
                  color={isHovered ? '#fef08a' : fill}
                  transparent
                  opacity={isHovered ? 0.9 : 0.28}
                  depthWrite={false}
                />
              </mesh>
            </group>
          )
        })}

      {/* Placed Starter / Tile-Based Buildings (seated cleanly on exact terrain elevation!) */}
      {Object.values(state.buildings).map((b) => {
        const tName = TYPES[b.typeIdx]?.name ?? 'House'
        const rotY = (b.rotDeg * Math.PI) / 180
        const by = Math.max(0.05, getKarnatakaSurfaceY(b.x, b.z))
        const isSelected = selectedSet.has(b.tileId)

        if (tName === 'Park') {
          return (
            <group key={b.id} name={b.id} position={[b.x, by, b.z]} rotation={[0, rotY, 0]}>
              <mesh position={[0, 0.1, 0]} receiveShadow={shadows}>
                <boxGeometry args={[8.0, 0.2, 8.0]} />
                <meshStandardMaterial color="#3a9d4f" roughness={0.94} />
              </mesh>
              {[-2.1, 2.1].map((ox, i) => (
                <group key={ox} position={[ox, 0.2, i === 0 ? -1.8 : 1.9]}>
                  <mesh position={[0, 1.4, 0]} castShadow={shadows}>
                    <cylinderGeometry args={[0.25, 0.35, 2.8, 7]} />
                    <meshStandardMaterial color="#6b4423" roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 3.2, 0]} castShadow={shadows}>
                    <dodecahedronGeometry args={[1.65, 1]} />
                    <meshStandardMaterial color="#2e7d32" roughness={0.85} />
                  </mesh>
                </group>
              ))}
              {isSelected && (
                <mesh position={[0, 0.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[TILE_SIZE * 0.44, TILE_SIZE * 0.49, 4]} />
                  <meshBasicMaterial color="#facc15" />
                </mesh>
              )}
            </group>
          )
        }

        if (tName === 'Solar plant') {
          return (
            <group key={b.id} name={b.id} position={[b.x, by, b.z]} rotation={[0, rotY, 0]}>
              <mesh position={[0, 0.1, 0]} receiveShadow={shadows}>
                <boxGeometry args={[8.0, 0.18, 8.0]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.9} />
              </mesh>
              {[-2.4, 0, 2.4].map((ox) =>
                [-1.9, 1.9].map((oz) => (
                  <mesh key={`${ox},${oz}`} position={[ox, 1.0, oz]} rotation={[-0.4, 0, 0]} castShadow={shadows}>
                    <boxGeometry args={[1.9, 0.14, 2.8]} />
                    <meshStandardMaterial color="#0369a1" metalness={0.78} roughness={0.2} />
                  </mesh>
                )),
              )}
              {isSelected && (
                <mesh position={[0, 0.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[TILE_SIZE * 0.44, TILE_SIZE * 0.49, 4]} />
                  <meshBasicMaterial color="#facc15" />
                </mesh>
              )}
            </group>
          )
        }

        const spec = MODEL_IDX_MAP[tName] ?? MODEL_IDX_MAP.House
        const asset = kit[spec.idx % kit.length]
        const hScale = spec.h * (1 + (b.level - 1) * 0.26)
        const baseScale = Math.min(spec.scale, 6.8)
        return (
          <group key={b.id} name={b.id} position={[b.x, by, b.z]}>
            <mesh position={[0, 0.08, 0]} receiveShadow={shadows}>
              <boxGeometry args={[8.0, 0.16, 8.0]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.92} />
            </mesh>
            <mesh
              position={[0, 0.16, 0]}
              rotation={[0, rotY, 0]}
              scale={[baseScale, hScale, baseScale]}
              geometry={asset.geo}
              castShadow={shadows}
              receiveShadow={shadows}
            >
              <primitive object={asset.mat} attach="material" dispose={null} />
            </mesh>
            {isSelected && (
              <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[TILE_SIZE * 0.44, TILE_SIZE * 0.5, 4]} />
                <meshBasicMaterial color="#facc15" />
              </mesh>
            )}
          </group>
        )
      })}

      {/* Live Placement Ghost Preview (locked on pendingTile so moving cursor to tap ✓ never shifts it!) */}
      {showGrid && activeTool === 'build' && previewTile && (
        <group position={[previewTile.x, ghostY + 0.12, previewTile.z]}>
          {/* Clear footprint pad & bright border ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} raycast={() => null}>
            <planeGeometry args={[8.8, 8.8]} />
            <meshBasicMaterial
              color={placementError ? '#ef4444' : '#22c55e'}
              transparent
              opacity={0.32}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} raycast={() => null}>
            <ringGeometry args={[TILE_SIZE * 0.43, TILE_SIZE * 0.495, 4]} />
            <meshBasicMaterial
              color={placementError ? '#f87171' : '#4ade80'}
              transparent
              opacity={0.95}
              depthWrite={false}
            />
          </mesh>
          <group rotation={[0, (placementRotDeg * Math.PI) / 180, 0]}>
            {activeName === 'Park' || activeName === 'Solar plant' ? (
              <mesh position={[0, 0.5, 0]} raycast={() => null}>
                <boxGeometry args={[8.0, 1.0, 8.0]} />
                <meshBasicMaterial
                  color={placementError ? '#ef4444' : '#22c55e'}
                  transparent
                  opacity={0.56}
                  depthWrite={false}
                />
              </mesh>
            ) : (
              <mesh
                scale={[Math.min(ghostSpec.scale, 6.8), ghostSpec.h, Math.min(ghostSpec.scale, 6.8)]}
                geometry={ghostAsset.geo}
                raycast={() => null}
              >
                <meshBasicMaterial
                  color={placementError ? '#ef4444' : '#22c55e'}
                  transparent
                  opacity={0.62}
                  depthWrite={false}
                />
              </mesh>
            )}
            {/* Subtle front-facing arrow indicating building orientation */}
            <mesh position={[0, 0.14, 5.1]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
              <coneGeometry args={[0.7, 1.4, 3]} />
              <meshBasicMaterial color={placementError ? '#fca5a5' : '#bbf7d0'} />
            </mesh>
          </group>
        </group>
      )}
    </group>
  )
})
