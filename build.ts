import { buildings, type Plot } from './city'
import { world } from './signals'
import { ZONES, zoneData } from './zones'
import { colliderRegistry } from './src/modules/worldColliders'
import { WORLD_HALF_D, WORLD_HALF_W } from './src/modules/bengaluruOsm'
import { osmWorld } from './src/modules/osmWorldState'
// name, cost ₹ lakh, capacity, upkeep per year, height, colour, purpose
const rows = [
  ['House', 40, 5, 1, 2.5, '#e07a5f', 'Homes'], ['Apartment', 250, 80, 8, 9, '#f2cc8f', 'Homes'],
  ['Shop', 60, 8, 2, 2.5, '#3d85c6', 'Jobs'], ['Office', 300, 120, 12, 10, '#6c8ebf', 'Jobs'],
  ['IT park', 900, 500, 40, 14, '#48a9a6', 'Jobs'], ['Factory', 500, 200, 25, 4, '#8d8d8d', 'Jobs'],
  ['School', 200, 300, 15, 4, '#f4a261', 'Education'], ['Hospital', 600, 150, 45, 7, '#f5f5f5', 'Health'],
  ['Park', 30, 50, 1, 0.3, '#3a9d4f', 'Recreation'], ['Police station', 150, 40, 12, 3.5, '#264653', 'Safety'],
  ['Bus stop', 15, 30, 1, 1.5, '#d62828', 'Transport'], ['Metro station', 1200, 800, 60, 3, '#7b2cbf', 'Transport'],
  ['Water works', 350, 1000, 20, 3, '#4cc9f0', 'Water'], ['Power station', 450, 1000, 30, 5, '#ffb703', 'Electricity'],
  ['Lane', 10, 0, 0, 0.08, '#45474d', 'Road'],
  ['Mall', 700, 350, 35, 6, '#d96c9a', 'Jobs'],
  ['Garbage station', 120, 450, 8, 2.5, '#6b705c', 'Waste'],
  ['Recycling centre', 240, 700, 12, 3.2, '#2a9d8f', 'Waste'],
  ['Solar plant', 320, 800, 10, 1.8, '#38bdf8', 'CleanPower'],
  ['Wind farm', 420, 1100, 14, 9.5, '#e2e8f0', 'CleanPower'],
  ['Substation', 180, 650, 9, 3.0, '#f59e0b', 'PowerGrid'],
  ['Water treatment', 290, 900, 15, 2.8, '#0ea5e9', 'Water'],
  ['Sewage plant', 260, 900, 16, 2.6, '#14b8a6', 'Sewage'],
] as const
export const TYPES = rows.map(([name, cost, capacity, upkeep, h, color, purpose]) => ({ name, cost, capacity, upkeep, h, color, purpose }))
export type Built = Record<string, { type: number; level: number }>
export const height = (type: number, level: number) => TYPES[type].h * (TYPES[type].h < 1 ? 1 : 1 + (level - 1) * 0.35)

export function problem(plot: Plot, type: number, built: Built): string | null {
  if (built[plot.id]) return 'This plot is already built on.'
  if (TYPES[type].name === 'Factory' && !['Whitefield', 'Electronic City', 'East extension'].includes(plot.district))
    return 'Factories are allowed only in Whitefield and Electronic City.'
  return null
}
export function blocked(x: number, z: number, built: Built, owned: string[] = [], radius = 0.95) {
  if (osmWorld.isReady()) {
    if (Math.abs(x) > WORLD_HALF_W - 12 || Math.abs(z) > WORLD_HALF_D - 12) return true
    return osmWorld.isBlocked(x, z, radius)
  }
  const inside =
    (Math.abs(x) <= 1360 && Math.abs(z) <= 1360) ||
    (!world.starterTownMode && ZONES.some(a => owned.includes(a.id) && Math.abs(x - a.x) <= a.w / 2 + 3 && Math.abs(z - a.z) <= a.d / 2 + 3))
  if (!inside) return true
  const rCheck = Math.min(0.95, Math.max(0.25, radius * 0.45))
  // Primary path: single authoritative synchronized collider registry (zero ghost walls, exact footprints!)
  if (colliderRegistry.isSynced()) {
    return colliderRegistry.testPointBlocked(x, z, rCheck)
  }
  // Safe fallback before initial sync (still respects emptyCityMode / starterTownMode!)
  const hit = (bx: number, bz: number, w: number, d: number) => Math.abs(x - bx) < w / 2 + rCheck && Math.abs(z - bz) < d / 2 + rCheck
  const hideStatic = world.emptyCityMode || world.starterTownMode
  return (
    (!hideStatic && owned.some(id => zoneData(id).homes.some(h => !world.cleared.has(`${h.x},${h.z}`) && hit(h.x, h.z, 5, 5)))) ||
    (!hideStatic && buildings.some(b => !world.cleared.has(`${b.p[0]},${b.p[2]}`) && hit(b.p[0], b.p[2], b.s[0], b.s[2]))) ||
    Object.entries(built).some(([id, b]) => {
      const [bx, bz] = id.split(',').map(Number)
      return TYPES[b.type]?.h >= 1 && hit(bx, bz, 5.5, 5.5)
    })
  )
}
