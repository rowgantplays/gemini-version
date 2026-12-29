export type V3 = [number, number, number]
export type Item = { p: V3; s: V3; c: string }
export const DISTRICTS = [
  { name: 'Yelahanka', x: -20, z: -70, h: [2, 5], colors: ['#e8c9a0', '#d99a7a', '#f1e3c6'] },
  { name: 'Indiranagar', x: 10, z: -10, h: [3, 8], colors: ['#e7b0a1', '#f2d38a', '#a9c6c2'] },
  { name: 'Whitefield', x: 70, z: -20, h: [6, 18], colors: ['#9fc3d9', '#d5dde5', '#7f9fbd'] },
  { name: 'Jayanagar', x: -60, z: 40, h: [2, 5], colors: ['#f0d9b5', '#c9d8a6', '#e2a98f'] },
  { name: 'Electronic City', x: 40, z: 70, h: [5, 14], colors: ['#c4ccd6', '#8fb3b0', '#e4e4de'] },
]
// seeded, so every player sees the same city
let seed = 2027
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
export type Plot = { id: string; x: number; z: number; district: string }
export const plots: Plot[] = []
export const ROADS = Array.from({ length: 11 }, (_, i) => -100 + i * 20)
export const buildings: Item[] = [], trees: V3[] = [], parks: Item[] = [], walks: Item[] = [], lamps: V3[] = []
for (let x = -90; x <= 90; x += 20)
  for (let z = -90; z <= 90; z += 20) {
    const d = DISTRICTS.reduce((a, b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)
    const park = Math.hypot(d.x - x, d.z - z) < 11 || rnd() < 0.08
    walks.push({ p: [x, 0.1, z], s: [16, 0.2, 16], c: '#c9c2b4' })
    lamps.push([x - 7.6, 0, z - 7.6], [x + 7.6, 0, z + 7.6])
    if (park) {
      parks.push({ p: [x, 0.25, z], s: [13, 0.1, 13], c: '#5f9e4f' })
      for (let i = 0; i < 14; i++) trees.push([x + rnd() * 11 - 5.5, 0, z + rnd() * 11 - 5.5])
      continue
    }
    for (const dx of [-3.5, 3.5])
      for (const dz of [-3.5, 3.5]) {
        if (rnd() < 0.35) { plots.push({ id: `${x + dx},${z + dz}`, x: x + dx, z: z + dz, district: d.name }); continue }
        const h = d.h[0] + rnd() * (d.h[1] - d.h[0])
        buildings.push({ p: [x + dx, 0.2 + h / 2, z + dz], s: [4 + rnd() * 2, h, 4 + rnd() * 2], c: d.colors[Math.floor(rnd() * 3)] })
      }
    trees.push([x, 0, z - 6.8], [x, 0, z + 6.8])
  }
