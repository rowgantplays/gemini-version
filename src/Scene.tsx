import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { Color, InstancedMesh, Object3D } from 'three'
import { DISTRICTS, ROADS, buildings, trees, parks, walks, lamps, type Item } from './city'
import { VEHICLES, PEOPLE, LEG, building } from './models'

const o = new Object3D(), col = new Color()
export function Many({ items, children, onClick }: { items: Item[]; children: ReactNode; onClick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current!
    items.forEach((it, i) => {
      o.position.set(...it.p); o.scale.set(...it.s); o.rotation.set(0, 0, 0); o.updateMatrix()
      m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.set(it.c))
    })
    m.instanceMatrix.needsUpdate = true
    m.instanceColor!.needsUpdate = true
    m.computeBoundingSphere()
  }, [items])
  return <instancedMesh ref={ref} args={[undefined, undefined, items.length]} onClick={onClick}>{children}</instancedMesh>
}

// time within the 16 s signal cycle decides which axis is green
const green = (t: number, ew: boolean) => ew ? t % 16 < 7 : t % 16 >= 8 && t % 16 < 15
function Life({ cars, people, paused }: { cars: number; people: number; paused: boolean }) {
  const v = useRef<(InstancedMesh | null)[]>([]), p = useRef<(InstancedMesh | null)[]>([]), legs = useRef<InstancedMesh>(null), lights = useRef<InstancedMesh>(null)
  const t = useRef(0)
  const agents = useMemo(() => Array.from({ length: cars + people }, (_, i) => {
    const car = i < cars, dir = i % 2 ? 1 : -1, ew = i % 4 < 2
    // traffic keeps left
    const side = car ? (ew ? -dir : dir) : (i % 8 < 4 ? 1 : -1)
    return { car, dir, ew, lane: ROADS[(i * 7) % 9 + 1] + side * (car ? 1 : 2.7), a: ((i * 37.3) % 200) - 100, speed: car ? 4 + (i % 5) : 1 + (i % 3) * .2, idle: !car && i % 6 === 0, moving: false }
  }), [cars, people])
  useFrame((_, raw) => {
    const dt = paused ? 0 : Math.min(raw, .05); t.current += dt
    let leg = 0
    agents.forEach((g, i) => {
      const along = g.a * g.dir, ahead = 20 - (((along % 20) + 20) % 20)
      const stopAt = g.car ? 3.8 : 2.6
      const red = !green(t.current, g.ew) && ahead > stopAt - .5 && ahead < stopAt + .4
      const queued = g.car && agents.some(o => o !== g && o.car && o.lane === g.lane && o.ew === g.ew && o.dir === g.dir && (o.a - g.a) * g.dir > 0 && (o.a - g.a) * g.dir < 5)
      g.moving = !!dt && !g.idle && !red && !queued
      if (g.moving) { g.a += g.dir * g.speed * dt; if (Math.abs(g.a) > 100) g.a = -100 * g.dir }
      const x = g.ew ? g.a : g.lane, z = g.ew ? g.lane : g.a, yaw = g.ew ? g.dir * Math.PI / 2 : (g.dir > 0 ? 0 : Math.PI)
      o.position.set(x, .05, z); o.rotation.set(0, yaw, 0); o.scale.setScalar(1); o.updateMatrix()
      const mesh = g.car ? v.current[i % VEHICLES.length] : p.current[(i - cars) % PEOPLE.length]
      const n = g.car ? Math.floor(i / VEHICLES.length) : Math.floor((i - cars) / PEOPLE.length)
      mesh!.setMatrixAt(n, o.matrix)
      if (!g.car) for (const s of [-1, 1]) {
        o.position.set(x + Math.cos(yaw) * s * .11, .8, z - Math.sin(yaw) * s * .11)
        o.rotation.set(g.moving ? Math.sin(t.current * 6 + i) * .5 * s : 0, yaw, 0, 'YXZ'); o.updateMatrix()
        legs.current!.setMatrixAt(leg++, o.matrix)
      }
    })
    ;[...v.current, ...p.current, legs.current].forEach(m => { if (m) m.instanceMatrix.needsUpdate = true })
    bulbsAt.forEach(([x, z, ew], i) => {
      o.position.set(x, 3, z); o.rotation.set(0, 0, 0); o.scale.setScalar(.35); o.updateMatrix()
      lights.current!.setMatrixAt(i, o.matrix); lights.current!.setColorAt(i, col.set(green(t.current, ew) ? '#22ff55' : '#ff2222'))
    })
    lights.current!.instanceMatrix.needsUpdate = true; lights.current!.instanceColor!.needsUpdate = true
  })
  const fleet = (geo: typeof VEHICLES, total: number, ref: typeof v) => geo.map((g, k) =>
    <instancedMesh key={k + '-' + total} ref={m => { ref.current[k] = m }} args={[g, undefined, Math.ceil((total - k) / geo.length)]} frustumCulled={false}><meshLambertMaterial vertexColors /></instancedMesh>)
  return <>{fleet(VEHICLES, cars, v)}{fleet(PEOPLE, people, p)}
    <instancedMesh key={'l' + people} ref={legs} args={[LEG, undefined, people * 2]} frustumCulled={false}><meshLambertMaterial vertexColors /></instancedMesh>
    <instancedMesh ref={lights} args={[undefined, undefined, bulbsAt.length]} frustumCulled={false}><sphereGeometry args={[.6, 6, 5]} /><meshBasicMaterial /></instancedMesh>
  </>
}
const bulbsAt = ROADS.slice(1, -1).flatMap(x => ROADS.slice(1, -1).flatMap(z => [[x - 2.3, z - 2.3, true], [x + 2.3, z + 2.3, false]] as [number, number, boolean][]))
const signalPosts: Item[] = bulbsAt.map(([x, z]) => ({ p: [x, 1.5, z], s: [.12, 3, .12], c: '#222222' }))
const marks: Item[] = ROADS.flatMap(v => Array.from({ length: 50 }, (_, i) => -98 + i * 4).filter(a => Math.abs(a - Math.round(a / 20) * 20) > 4).flatMap((a): Item[] => [
  { p: [a, .06, v], s: [1.6, .02, .12], c: '#ffffff' }, { p: [v, .06, a], s: [.12, .02, 1.6], c: '#ffffff' }]))

function City() {
  const groups = useMemo(() => {
    const m = new Map<string, typeof buildings>()
    for (const b of buildings) {
      const d = DISTRICTS.reduce((a, c) => Math.hypot(c.x - b.p[0], c.z - b.p[2]) < Math.hypot(a.x - b.p[0], a.z - b.p[2]) ? c : a).name
      const kind = d === 'Whitefield' || d === 'Electronic City' ? 'glass' : d === 'Yelahanka' ? 'House' : 'home'
      const key = `${kind}|${Math.max(1, Math.round(b.s[1] / 1.2))}|${b.c}`
      m.set(key, [...(m.get(key) ?? []), b])
    }
    return [...m].map(([key, list]) => { const [k, f, c] = key.split('|'); return { key, list, geo: building(k, Number(f), c) } })
  }, [])
  return <>{groups.map(g => <instancedMesh key={g.key} args={[g.geo, undefined, g.list.length]} ref={m => {
    if (!m) return
    g.list.forEach((b, i) => { o.position.set(b.p[0], .2, b.p[2]); o.rotation.set(0, 0, 0); o.scale.set(b.s[0] / 5, 1, b.s[2] / 5); o.updateMatrix(); m.setMatrixAt(i, o.matrix) })
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere()
  }}><meshLambertMaterial vertexColors /></instancedMesh>)}</>
}
const roads: Item[] = ROADS.flatMap((v): Item[] => [
  { p: [0, 0.02, v], s: [204, 0.04, 4], c: '#45474d' },
  { p: [v, 0.03, 0], s: [4, 0.04, 204], c: '#45474d' },
])
const part = (y: number, s: [number, number, number], c: string, from = trees): Item[] =>
  from.map(([x, , z]) => ({ p: [x, y, z], s, c }))
const trunks = part(0.7, [0.3, 1.4, 0.3], '#6b4a32'), crowns = part(2.2, [1.2, 2, 1.2], '#3f7d3c')
const poles = part(1.6, [0.12, 3.2, 0.12], '#2f3338', lamps), bulbs = part(3.3, [0.5, 0.25, 0.5], '#ffd27a', lamps)
const box = <><boxGeometry /><meshLambertMaterial /></>

export default function Scene({ paused, cars, people }: { paused: boolean; cars: number; people: number }) {
  return <>
    <color attach="background" args={['#bfd9e8']} />
    <hemisphereLight args={['#eaf4ff', '#6a5a45', 1.6]} />
    <directionalLight position={[60, 100, 30]} intensity={1.4} />
    <mesh rotation-x={-Math.PI / 2}><planeGeometry args={[260, 260]} /><meshLambertMaterial color="#9c8a62" /></mesh>
    {[roads, walks, parks, trunks, poles, signalPosts, marks].map((items, i) => <Many key={i} items={items}>{box}</Many>)}
    <Many items={crowns}><coneGeometry args={[1, 1, 6]} /><meshLambertMaterial /></Many>
    <Many items={bulbs}><boxGeometry /><meshBasicMaterial /></Many>
    <City />
    <Life cars={cars} people={people} paused={paused} />
    {DISTRICTS.map(d => <Html key={d.name} position={[d.x, 22, d.z]} center zIndexRange={[5, 0]}>
      <div className="pointer-events-none whitespace-nowrap rounded bg-emerald-950/85 px-2 py-1 text-xs font-semibold text-white">{d.name}</div>
    </Html>)}
  </>
}
