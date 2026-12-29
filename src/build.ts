import { buildings, type Plot } from './city'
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
] as const
export const TYPES = rows.map(([name, cost, capacity, upkeep, h, color, purpose]) => ({ name, cost, capacity, upkeep, h, color, purpose }))
export type Built = Record<string, { type: number; level: number }>
export const height = (type: number, level: number) => TYPES[type].h * (TYPES[type].h < 1 ? 1 : 1 + (level - 1) * 0.35)

export function problem(plot: Plot, type: number, built: Built): string | null {
  if (built[plot.id]) return 'This plot is already built on.'
  if (TYPES[type].name === 'Factory' && !['Whitefield', 'Electronic City'].includes(plot.district))
    return 'Factories are allowed only in Whitefield and Electronic City.'
  return null
}
export function blocked(x: number, z: number, built: Built) {
  const hit = (bx: number, bz: number, w: number, d: number) => Math.abs(x - bx) < w / 2 + 0.4 && Math.abs(z - bz) < d / 2 + 0.4
  return Math.abs(x) > 101 || Math.abs(z) > 101 ||
    buildings.some(b => hit(b.p[0], b.p[2], b.s[0], b.s[2])) ||
    Object.entries(built).some(([id, b]) => {
      const [bx, bz] = id.split(',').map(Number)
      return TYPES[b.type].h >= 1 && hit(bx, bz, 5.5, 5.5)
    })
}
