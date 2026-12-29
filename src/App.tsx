import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { MapControls } from '@react-three/drei'
import Scene, { Many } from './Scene'
import Walker from './Walker'
import { TYPES, problem, type Built } from './build'
import { building } from './models'
import { DISTRICTS, buildings, plots, type Item, type Plot } from './city'

const QUALITY = { Low: { dpr: .75, cars: 21, people: 24 }, Medium: { dpr: 1, cars: 42, people: 60 }, High: { dpr: 1.5, cars: 63, people: 100 } }
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d } catch { return d } }
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* no storage */ } }
const HOMES = ['House', 'Apartment'], JOBS = ['Shop', 'Office', 'IT park', 'Factory', 'School', 'Hospital', 'Police station', 'Water works', 'Power station', 'Metro station']

function Btn({ on, off, onClick, children }: { on?: boolean; off?: boolean; onClick: () => void; children: ReactNode }) {
  return <button disabled={off} onClick={e => { e.currentTarget.blur(); onClick() }} className={`shrink-0 rounded px-3 py-2 text-sm font-medium disabled:opacity-40 ${on ? 'bg-amber-400 text-black' : 'bg-emerald-950 text-white hover:bg-emerald-800 active:bg-emerald-600'}`}>{children}</button>
}
function Aerial({ focus }: { focus: { x: number; z: number; d: number } }) {
  const c = useRef<ComponentRef<typeof MapControls>>(null)
  useEffect(() => { const m = c.current!; m.target.set(focus.x, 0, focus.z); m.object.position.set(focus.x + focus.d * .6, focus.d * .7, focus.z + focus.d); m.update() }, [focus])
  return <MapControls ref={c} maxPolarAngle={1.3} minDistance={20} maxDistance={350} />
}

export default function App() {
  const [street, setStreet] = useState(false), [paused, setPaused] = useState(false)
  const [focus, setFocus] = useState({ x: 0, z: 0, d: 170 })
  const [built, setBuilt] = useState<Built>(() => read('blr-built', {}))
  const [funds, setFunds] = useState<number>(() => read('blr-funds', 5000))
  const [quality, setQuality] = useState<keyof typeof QUALITY>(() => read('blr-quality', 'Low'))
  const [plot, setPlot] = useState<Plot | null>(null), [type, setType] = useState(0), [panel, setPanel] = useState('')
  const keys = useRef(new Set<string>())
  useEffect(() => { write('blr-built', built); write('blr-funds', funds); write('blr-quality', quality) }, [built, funds, quality])
  const tiles = useMemo<Item[]>(() => plots.map(p => ({ p: [p.x, .22, p.z], s: [6, .08, 6], c: '#b5835a' })), [])
  const q = QUALITY[quality]

  const s = { homes: buildings.length * 12, jobs: buildings.length * 6, School: 1500, Hospital: 800, Transport: 1200, Recreation: 900, upkeep: 0, n: buildings.length }
  for (const b of Object.values(built)) {
    const t = TYPES[b.type], cap = t.capacity * b.level
    s.upkeep += t.upkeep * b.level
    if (t.name !== 'Lane') s.n++
    if (HOMES.includes(t.name)) s.homes += cap
    if (JOBS.includes(t.name)) s.jobs += t.name === 'School' || t.name === 'Hospital' ? Math.round(cap / 5) : cap
    if (t.name === 'School' || t.name === 'Hospital') s[t.name] += cap
    if (t.purpose === 'Transport') s.Transport += cap
    if (t.name === 'Park') s.Recreation += cap * 4
  }
  const pop = s.homes, pct = (a: number) => Math.min(100, Math.round(a / pop * 100))
  const needs = { Housing: 100, Employment: pct(s.jobs / .55), Education: pct(s.School / .2), Healthcare: pct(s.Hospital / .1), Transport: pct(s.Transport / .25), Recreation: pct(s.Recreation / .2) }
  const happy = Math.round(Object.values(needs).reduce((a, b) => a + b) / 6)

  const mine = plot ? built[plot.id] : undefined, t = TYPES[mine?.type ?? type]
  const error = plot && !mine ? problem(plot, type, built) ?? (funds < t.cost ? 'Not enough funds.' : null) : null
  const select = (p: Plot, e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (!street && e.delta < 5) { setPlot(p); setPanel('') } }
  const go = (x: number, z: number, d: number) => { setStreet(false); setFocus({ x, z, d }) }
  const view = (v: boolean) => { setStreet(v); setPlot(null); setPanel('') }
  const geos = useMemo(() => new Map<string, ReturnType<typeof building>>(), [])
  const geo = (ty: number, level: number) => {
    const k = ty + '-' + level
    if (!geos.has(k)) geos.set(k, building(TYPES[ty].name, Math.max(1, Math.round(TYPES[ty].h / 1.2) + level - 1), TYPES[ty].color))
    return geos.get(k)!
  }
  const hold = (code: string, label: string) => <button aria-label={code} className="h-12 w-12 touch-none select-none rounded bg-white/90 text-xl" onPointerDown={() => keys.current.add(code)} onPointerUp={() => keys.current.delete(code)} onPointerLeave={() => keys.current.delete(code)} onPointerCancel={() => keys.current.delete(code)}>{label}</button>
  const pick = (names: string[]) => <div className="flex flex-wrap gap-1">{TYPES.map((x, i) => names.includes(x.name) && <Btn key={x.name} on={type === i} onClick={() => setType(i)}>{x.name}</Btn>)}<p className="w-full">Then click a brown plot.</p></div>

  return <div className="relative h-full overflow-hidden">
    <Canvas dpr={q.dpr} camera={{ fov: 55, far: 900 }} style={{ touchAction: 'none' }}>
      <Scene paused={paused} cars={q.cars} people={q.people} />
      <Many items={tiles} onClick={e => select(plots[e.instanceId!], e)}><boxGeometry /><meshLambertMaterial /></Many>
      {Object.entries(built).map(([id, b]) => { const [x, z] = id.split(',').map(Number); return <mesh key={id} position={[x, .26, z]} geometry={geo(b.type, b.level)} onClick={e => select(plots.find(p => p.id === id)!, e)}><meshLambertMaterial vertexColors /></mesh> })}
      {plot && !mine && <mesh position={[plot.x, .3, plot.z]} geometry={geo(type, 1)} raycast={() => null}><meshBasicMaterial color={error ? '#e63946' : '#52ff8f'} transparent opacity={.5} depthWrite={false} /></mesh>}
      {plot && <mesh position={[plot.x, .35, plot.z]} raycast={() => null}><boxGeometry args={[6.6, .1, 6.6]} /><meshBasicMaterial color="#ffd60a" wireframe /></mesh>}
      {street ? <Walker built={built} keys={keys} /> : <Aerial focus={focus} />}
    </Canvas>
    <nav className="absolute left-2 right-2 top-2 z-10 flex gap-1 overflow-x-auto md:right-auto md:w-40 md:flex-col">
      <Btn on={!street} onClick={() => view(false)}>Aerial view</Btn>
      <Btn on={street} onClick={() => view(true)}>Street view</Btn>
      <Btn onClick={() => go(0, 0, 170)}>Whole city</Btn>
      {DISTRICTS.map(d => <Btn key={d.name} onClick={() => go(d.x, d.z, 55)}>{d.name}</Btn>)}
    </nav>
    <div className="absolute left-2 top-14 z-10 rounded bg-white/90 px-3 py-1 text-xs md:left-auto md:right-2 md:top-2">Population {pop} | Buildings {s.n} | Funds ₹{funds} lakh | Jobs {s.jobs} | Happiness {happy}%</div>
    {street && <>
      <p className="absolute left-1/2 top-24 z-10 w-max max-w-[90%] -translate-x-1/2 rounded bg-black/70 px-3 py-1 text-center text-xs text-white md:top-12">Click the city to look with the mouse. W forward, A left, S back, D right. Esc frees the mouse. On touch, drag to look.</p>
      <div className="absolute bottom-16 left-2 z-10 grid grid-cols-3 gap-1 md:hidden"><i />{hold('KeyW', '↑')}<i />{hold('KeyA', '←')}{hold('KeyS', '↓')}{hold('KeyD', '→')}</div>
    </>}
    <nav className="absolute bottom-2 left-2 right-2 z-10 flex justify-center-safe gap-1 overflow-x-auto">
      {['Build', 'Roads', 'Transport', 'Residents', 'Economy', 'Settings'].map(n => <Btn key={n} on={panel === n} onClick={() => { setPanel(panel === n ? '' : n); setPlot(null) }}>{n}</Btn>)}
    </nav>
    {(panel || plot) && <aside className="absolute bottom-16 right-2 z-20 max-h-[55%] w-72 overflow-y-auto rounded-lg bg-white p-3 text-sm shadow-lg">
      <h2 className="mb-2 font-bold">{plot ? `Plot in ${plot.district}` : panel}</h2>
      {plot ? <>
        {!mine && <select aria-label="Building type" className="mb-2 w-full rounded border p-1" value={type} onChange={e => setType(Number(e.target.value))}>{TYPES.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}</select>}
        <p>{t.name}{mine && `, level ${mine.level}`}. Cost ₹{t.cost} lakh. Residents {HOMES.includes(t.name) ? t.capacity * (mine?.level ?? 1) : 0}. Jobs {JOBS.includes(t.name) ? Math.round(t.capacity * (mine?.level ?? 1) / (['School', 'Hospital'].includes(t.name) ? 5 : 1)) : 0}. Upkeep ₹{t.upkeep * (mine?.level ?? 1)} lakh a year.</p>
        {error && <p className="text-red-700">{error}</p>}
        <div className="mt-2 flex gap-1">
          {mine ? <>
            <Btn off={mine.level >= 3 || t.h < 1 || funds < t.cost} onClick={() => { setFunds(funds - t.cost); setBuilt({ ...built, [plot.id]: { ...mine, level: mine.level + 1 } }) }}>Upgrade</Btn>
            <Btn onClick={() => { const n = { ...built }; delete n[plot.id]; setBuilt(n); setFunds(funds + Math.round(t.cost * mine.level / 2)) }}>Demolish</Btn>
          </> : <Btn off={!!error} onClick={() => { setFunds(funds - t.cost); setBuilt({ ...built, [plot.id]: { type, level: 1 } }) }}>Build</Btn>}
          <Btn onClick={() => setPlot(null)}>{mine ? 'Close' : 'Cancel'}</Btn>
        </div>
      </> : <>
        {panel === 'Build' && pick(TYPES.map(x => x.name).filter(n => n !== 'Lane'))}
        {panel === 'Roads' && pick(['Lane'])}
        {panel === 'Transport' && <>{pick(['Bus stop', 'Metro station'])}<p>{q.cars} vehicles on the road. Capacity {s.Transport}.</p></>}
        {panel === 'Residents' && Object.entries(needs).map(([k, v]) => <p key={k}>{k}: {v}%</p>)}
        {panel === 'Economy' && <p>Funds ₹{funds} lakh. Upkeep of your buildings ₹{s.upkeep} lakh a year. Demolishing refunds half. Yearly income and upkeep charges are not active yet.</p>}
        {panel === 'Settings' && <div className="flex flex-wrap gap-1">
          {(Object.keys(QUALITY) as (keyof typeof QUALITY)[]).map(k => <Btn key={k} on={quality === k} onClick={() => setQuality(k)}>{k}</Btn>)}
          <Btn on={paused} onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</Btn>
          <Btn onClick={() => go(0, 0, 170)}>Reset camera</Btn>
        </div>}
        <div className="mt-2"><Btn onClick={() => setPanel('')}>Close panel</Btn></div>
      </>}
    </aside>}
  </div>
}
