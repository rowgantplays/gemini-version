// ─── Authoritative Single-Source-of-Truth Building & World Collider Registry ───
// Synchronizes visual buildings, physics collision boxes, AI/NPC navigation obstacles,
// and interaction zones across City Builder, Open World driving/walking, demolish,
// undo/redo, save/load, and full city reset.
//
// Guarantees:
// - ZERO ghost colliders when a building is demolished, cleared, or hidden by Starter/Empty mode.
// - ZERO duplicate buildings or duplicate colliders at the same ID or world footprint.
// - Exact owner metadata for every active collider so CollisionDebugOverlay can label each box.

import { buildings as STATIC_CITY_BUILDINGS } from '../../city'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import { TYPES, type Built } from '../../build'
import { zoneData } from '../../zones'
import type { TileBuilding } from './cityBuilder'

export type ColliderOwnerKind = 'city_builder' | 'legacy_plot' | 'static_city' | 'zone_home'

export interface WorldCollider {
  id: string
  ownerKind: ColliderOwnerKind
  ownerLabel: string
  tileId?: string
  x: number
  y: number
  z: number
  halfW: number
  halfD: number
  height: number
  rotDeg: number
  solid: boolean
  interactionRadius: number
}

export interface ColliderSyncInput {
  starterTownMode: boolean
  emptyCityMode: boolean
  resetDistricts: string[]
  cleared: string[]
  ownedZones: string[]
  cbBuildings: Record<string, TileBuilding>
  legacyBuilt: Built
}

export interface ColliderRegistryStats {
  total: number
  solid: number
  cityBuilder: number
  legacyPlot: number
  staticCity: number
  zoneHome: number
  deduplicatedSkipped: number
  version: number
}

export const RESET_DISTRICT_BOUNDS: Record<string, [number, number, number, number]> = {
  yelahanka: [-110, 110, -110, -35],
  indiranagar: [25, 110, -55, 35],
  whitefield: [95, 180, -90, 90],
  jayanagar: [-75, 45, 25, 110],
  electronic_city: [-115, 115, 60, 180],
}

export function isPointInResetDistricts(x: number, z: number, resetDistricts: string[]): boolean {
  if (resetDistricts.length === 0) return false
  if (resetDistricts.includes('all')) return true
  for (let i = 0; i < resetDistricts.length; i++) {
    const box = RESET_DISTRICT_BOUNDS[resetDistricts[i]]
    if (box && x >= box[0] && x <= box[1] && z >= box[2] && z <= box[3]) return true
  }
  return false
}

// Compute effective axis-aligned half-extents accounting for 90°/270° rotation
function rotatedHalfExtents(halfW: number, halfD: number, rotDeg: number): [number, number] {
  const norm = ((Math.round(rotDeg / 90) * 90) % 360 + 360) % 360
  if (norm === 90 || norm === 270) return [halfD, halfW]
  return [halfW, halfD]
}

const CELL_SIZE = 16

function cellKey(cx: number, cz: number): number {
  return ((cx + 512) << 12) | (cz + 512)
}

class WorldColliderRegistry {
  private byId = new Map<string, WorldCollider>()
  private list: WorldCollider[] = []
  private buckets = new Map<number, WorldCollider[]>()
  private synced = false
  private version = 0
  private lastStats: ColliderRegistryStats = {
    total: 0,
    solid: 0,
    cityBuilder: 0,
    legacyPlot: 0,
    staticCity: 0,
    zoneHome: 0,
    deduplicatedSkipped: 0,
    version: 0,
  }

  isSynced(): boolean {
    return this.synced
  }

  getVersion(): number {
    return this.version
  }

  getStats(): ColliderRegistryStats {
    return this.lastStats
  }

  getAll(): readonly WorldCollider[] {
    return this.list
  }

  getById(id: string): WorldCollider | undefined {
    return this.byId.get(id)
  }

  private insertIntoGrid(c: WorldCollider): void {
    const minCx = Math.floor((c.x - c.halfW - 1) / CELL_SIZE)
    const maxCx = Math.floor((c.x + c.halfW + 1) / CELL_SIZE)
    const minCz = Math.floor((c.z - c.halfD - 1) / CELL_SIZE)
    const maxCz = Math.floor((c.z + c.halfD + 1) / CELL_SIZE)
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = cellKey(cx, cz)
        let arr = this.buckets.get(k)
        if (!arr) {
          arr = []
          this.buckets.set(k, arr)
        }
        arr.push(c)
      }
    }
  }

  private removeFromGrid(c: WorldCollider): void {
    const minCx = Math.floor((c.x - c.halfW - 1) / CELL_SIZE)
    const maxCx = Math.floor((c.x + c.halfW + 1) / CELL_SIZE)
    const minCz = Math.floor((c.z - c.halfD - 1) / CELL_SIZE)
    const maxCz = Math.floor((c.z + c.halfD + 1) / CELL_SIZE)
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const arr = this.buckets.get(cellKey(cx, cz))
        if (!arr) continue
        const idx = arr.indexOf(c)
        if (idx >= 0) arr.splice(idx, 1)
      }
    }
  }

  clearAll(): void {
    this.byId.clear()
    this.list.length = 0
    this.buckets.clear()
    this.synced = true
    this.version++
    this.lastStats = {
      total: 0,
      solid: 0,
      cityBuilder: 0,
      legacyPlot: 0,
      staticCity: 0,
      zoneHome: 0,
      deduplicatedSkipped: 0,
      version: this.version,
    }
  }

  /** Immediately remove one collider by ID (called synchronously on demolish before React finishes batching). */
  removeById(id: string): boolean {
    const existing = this.byId.get(id)
    if (!existing) return false
    this.byId.delete(id)
    this.removeFromGrid(existing)
    const idx = this.list.indexOf(existing)
    if (idx >= 0) this.list.splice(idx, 1)
    this.version++
    this.lastStats = {
      ...this.lastStats,
      total: this.list.length,
      solid: Math.max(0, this.lastStats.solid - (existing.solid ? 1 : 0)),
      cityBuilder: Math.max(0, this.lastStats.cityBuilder - (existing.ownerKind === 'city_builder' ? 1 : 0)),
      legacyPlot: Math.max(0, this.lastStats.legacyPlot - (existing.ownerKind === 'legacy_plot' ? 1 : 0)),
      staticCity: Math.max(0, this.lastStats.staticCity - (existing.ownerKind === 'static_city' ? 1 : 0)),
      zoneHome: Math.max(0, this.lastStats.zoneHome - (existing.ownerKind === 'zone_home' ? 1 : 0)),
      version: this.version,
    }
    return true
  }

  /** Atomically rebuild all world colliders so physics, visuals, and navigation are 100% identical. */
  syncFromWorldState(input: ColliderSyncInput): ColliderRegistryStats {
    this.byId.clear()
    this.list.length = 0
    this.buckets.clear()

    const clearedSet = new Set(input.cleared)
    const seenCoords = new Set<string>()
    let cbCount = 0
    let legacyCount = 0
    let staticCount = 0
    let zoneCount = 0
    let solidCount = 0
    let dedupSkipped = 0

    const register = (c: WorldCollider): boolean => {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z) || !Number.isFinite(c.y)) return false
      if (this.byId.has(c.id)) {
        dedupSkipped++
        return false
      }
      // Prevent duplicate colliders occupying the exact same world center
      const coordKey = `${Math.round(c.x * 2)}:${Math.round(c.z * 2)}`
      if (seenCoords.has(coordKey)) {
        dedupSkipped++
        return false
      }
      seenCoords.add(coordKey)
      this.byId.set(c.id, c)
      this.list.push(c)
      this.insertIntoGrid(c)
      if (c.solid) solidCount++
      if (c.ownerKind === 'city_builder') cbCount++
      else if (c.ownerKind === 'legacy_plot') legacyCount++
      else if (c.ownerKind === 'static_city') staticCount++
      else if (c.ownerKind === 'zone_home') zoneCount++
      return true
    }

    // 1. City Builder tile buildings — ALWAYS visible & solid in BOTH Starter Town AND Full City View
    for (const b of Object.values(input.cbBuildings)) {
      const spec = TYPES[b.typeIdx]
      if (!spec) continue
      const y = Math.max(0.05, getKarnatakaSurfaceY(b.x, b.z))
      // Match rendered pad sizes inside CityBuilderGridLayer.tsx:
      // Solid buildings occupy an 8.0 x 8.0 pad; Parks are walkable/open ground (non-blocking) with no wall box.
      const isNonSolid = spec.name === 'Park' || spec.name === 'Lane' || spec.h < 1
      const [halfW, halfD] = rotatedHalfExtents(isNonSolid ? 4.0 : 3.9, isNonSolid ? 4.0 : 3.9, b.rotDeg)
      const h =
        spec.name === 'Park'
          ? 0.35
          : spec.name === 'Solar plant'
            ? 2.2
            : Math.max(2.4, spec.h * (1 + (b.level - 1) * 0.26))
      const id = b.id || `tb_${b.tileId}`
      register({
        id,
        ownerKind: 'city_builder',
        ownerLabel: `${spec.name} Lv.${b.level} (${b.tileId})`,
        tileId: b.tileId,
        x: b.x,
        y,
        z: b.z,
        halfW,
        halfD,
        height: h,
        rotDeg: b.rotDeg,
        solid: !isNonSolid,
        interactionRadius: spec.name === 'Shop' || spec.name === 'Mall' || spec.name === 'Hospital' || spec.name === 'School' ? 6.5 : 5.2,
      })
    }

    const showFullCity = !input.starterTownMode && !input.emptyCityMode

    // 2. Legacy plot buildings — ONLY mounted when !starterTownMode (matches App.tsx <BuiltPlots />)
    if (!input.starterTownMode) {
      for (const [plotKey, b] of Object.entries(input.legacyBuilt)) {
        const [bx, bz] = plotKey.split(',').map(Number)
        if (!Number.isFinite(bx) || !Number.isFinite(bz)) continue
        const spec = TYPES[b.type]
        if (!spec) continue
        const isNonSolid = spec.name === 'Park' || spec.name === 'Lane' || spec.h < 1
        const y = Math.max(0.05, getKarnatakaSurfaceY(bx, bz))
        register({
          id: `plot_${plotKey}`,
          ownerKind: 'legacy_plot',
          ownerLabel: `${spec.name} Lv.${b.level} (plot ${plotKey})`,
          x: bx,
          y,
          z: bz,
          halfW: 2.75,
          halfD: 2.75,
          height: Math.max(1.2, spec.h * (1 + (b.level - 1) * 0.35)),
          rotDeg: 0,
          solid: !isNonSolid,
          interactionRadius: 4.5,
        })
      }
    }

    // 3. Static Bengaluru city buildings — ONLY mounted when !starterTownMode && !emptyCityMode
    //    AND not cleared AND not inside a reset district!
    if (showFullCity) {
      for (let i = 0; i < STATIC_CITY_BUILDINGS.length; i++) {
        const b = STATIC_CITY_BUILDINGS[i]
        const bx = b.p[0]
        const bz = b.p[2]
        const coordKey = `${bx},${bz}`
        if (clearedSet.has(coordKey)) continue
        if (isPointInResetDistricts(bx, bz, input.resetDistricts)) continue
        register({
          id: `static_${bx}_${bz}`,
          ownerKind: 'static_city',
          ownerLabel: `City Bldg (${bx}, ${bz})`,
          x: bx,
          y: Math.max(0.05, b.p[1] - b.s[1] * 0.5),
          z: bz,
          halfW: b.s[0] * 0.5,
          halfD: b.s[2] * 0.5,
          height: b.s[1],
          rotDeg: 0,
          solid: true,
          interactionRadius: 0,
        })
      }
    }

    // 4. Owned zone homes — ONLY mounted when !starterTownMode (matches App.tsx <Expansion />)
    if (!input.starterTownMode) {
      for (const zId of input.ownedZones) {
        const zd = zoneData(zId)
        for (const h of zd.homes) {
          const coordKey = `${h.x},${h.z}`
          if (clearedSet.has(coordKey)) continue
          if (isPointInResetDistricts(h.x, h.z, input.resetDistricts)) continue
          register({
            id: `zone_${zId}_${h.x}_${h.z}`,
            ownerKind: 'zone_home',
            ownerLabel: `Zone Home (${zId})`,
            x: h.x,
            y: Math.max(0.05, getKarnatakaSurfaceY(h.x, h.z)),
            z: h.z,
            halfW: 2.5,
            halfD: 2.5,
            height: 4.5,
            rotDeg: 0,
            solid: true,
            interactionRadius: 0,
          })
        }
      }
    }

    this.synced = true
    this.version++
    this.lastStats = {
      total: this.list.length,
      solid: solidCount,
      cityBuilder: cbCount,
      legacyPlot: legacyCount,
      staticCity: staticCount,
      zoneHome: zoneCount,
      deduplicatedSkipped: dedupSkipped,
      version: this.version,
    }
    return this.lastStats
  }

  /** Fast O(1) spatial hash check: is world point (x, z) inside any SOLID collider (expanded by pad)? */
  testPointBlocked(x: number, z: number, pad = 0.4): boolean {
    const cx = Math.floor(x / CELL_SIZE)
    const cz = Math.floor(z / CELL_SIZE)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.buckets.get(cellKey(cx + dx, cz + dz))
        if (!arr) continue
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i]
          if (!c.solid) continue
          if (Math.abs(x - c.x) < c.halfW + pad && Math.abs(z - c.z) < c.halfD + pad) {
            return true
          }
        }
      }
    }
    return false
  }

  /** Returns the owning solid collider blocking (x, z), or null if genuinely free. */
  findColliderAt(x: number, z: number, pad = 0.4, ignoreId?: string): WorldCollider | null {
    const cx = Math.floor(x / CELL_SIZE)
    const cz = Math.floor(z / CELL_SIZE)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.buckets.get(cellKey(cx + dx, cz + dz))
        if (!arr) continue
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i]
          if (!c.solid) continue
          if (ignoreId && c.id === ignoreId) continue
          if (Math.abs(x - c.x) < c.halfW + pad && Math.abs(z - c.z) < c.halfD + pad) {
            return c
          }
        }
      }
    }
    return null
  }

  /** Verify a rectangular build footprint is genuinely free of ANY existing collider before constructing. */
  findOverlappingCollider(
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    ignoreId?: string,
    ignoreTileId?: string,
  ): WorldCollider | null {
    const minCx = Math.floor((x - halfW - 1) / CELL_SIZE)
    const maxCx = Math.floor((x + halfW + 1) / CELL_SIZE)
    const minCz = Math.floor((z - halfD - 1) / CELL_SIZE)
    const maxCz = Math.floor((z + halfD + 1) / CELL_SIZE)
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const arr = this.buckets.get(cellKey(cx, cz))
        if (!arr) continue
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i]
          if (ignoreId && c.id === ignoreId) continue
          if (ignoreTileId && c.tileId === ignoreTileId) continue
          if (Math.abs(x - c.x) < halfW + c.halfW && Math.abs(z - c.z) < halfD + c.halfD) {
            return c
          }
        }
      }
    }
    return null
  }
}

export const colliderRegistry = new WorldColliderRegistry()
