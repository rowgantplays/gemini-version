import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { detectGpuInfo } from './graphicsSettings'
import { osmWorld } from './src/modules/osmWorldState'
import { trafficBus } from './src/modules/trafficBus'

export interface PerfSnapshot {
  fps: number
  frameMs: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  physicsBodies: number
  heapMb: number | null
  gpuName: string
}

/**
 * Lightweight zero-allocation performance sampler that lives inside <Canvas />
 * and publishes real renderer telemetry (FPS, ms, draw calls, triangles, memory, physics) at ~2 Hz.
 */
export function PerfSampler({ onSample }: { onSample: (s: PerfSnapshot) => void }) {
  const { gl } = useThree()
  const accTime = useRef(0)
  const frames = useRef(0)
  const gpuName = useRef('')

  useEffect(() => {
    gpuName.current = detectGpuInfo().name
  }, [])

  useFrame((_, raw) => {
    if (raw > 0.5) return
    accTime.current += raw
    frames.current += 1
    if (accTime.current >= 0.5) {
      const fps = Math.round(frames.current / accTime.current)
      const frameMs = Math.round((accTime.current / frames.current) * 100) / 10
      accTime.current = 0
      frames.current = 0
      const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
      const heapMb = perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null
      onSample({
        fps,
        frameMs,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        physicsBodies: trafficBus.aiBodies.length + (trafficBus.playerBody ? 1 : 0),
        heapMb,
        gpuName: gpuName.current,
      })
    }
  })

  return null
}

/** Compact live performance & bottleneck diagnostics overlay chip. */
export function PerfOverlay({ sample, preset }: { sample: PerfSnapshot | null; preset: string }) {
  const fps = sample?.fps ?? 0
  const color = fps >= 50 ? 'text-emerald-300' : fps >= 28 ? 'text-amber-300' : 'text-rose-300'
  const ts = osmWorld.trafficStats
  return (
    <div
      className="pointer-events-none fixed right-2 top-[170px] sm:top-36 z-30 max-w-[164px] sm:max-w-none rounded-lg border border-white/20 bg-black/80 px-1.5 sm:px-2.5 py-1 sm:py-1.5 font-mono text-[8.5px] sm:text-[10px] leading-tight text-white shadow-lg"
      style={{ marginTop: 'env(safe-area-inset-top)', marginRight: 'env(safe-area-inset-right)' }}
    >
      <div className="flex items-center gap-1.5 sm:gap-2 font-bold">
        <span className={color}>{fps} FPS</span>
        <span className="text-white/80">{sample?.frameMs.toFixed(1) ?? '0.0'} ms</span>
        <span className="hidden sm:inline rounded bg-emerald-900 px-1 text-[9px] text-amber-300">{preset}</span>
      </div>
      <div className="text-[8px] sm:text-[9px] text-white/80">
        Calls {sample?.drawCalls ?? 0} · Tris {Math.round((sample?.triangles ?? 0) / 1000)}k · Phys {sample?.physicsBodies ?? 0}
      </div>
      <div className="text-[8px] sm:text-[9px] text-sky-300/90">
        Mem {sample?.heapMb != null ? `${sample.heapMb}MB` : 'N/A'} · Geo {sample?.geometries ?? 0} · Tex {sample?.textures ?? 0}
      </div>
      <div className="text-[8px] sm:text-[9px] text-emerald-300/95">
        AI {ts.activeCount}/{ts.targetCount} · Peds {ts.pedCount} · Prk {ts.parkedCount}
      </div>
      {ts.lastError && <div className="max-w-[152px] sm:max-w-[220px] truncate text-[8px] text-rose-300">{ts.lastError}</div>}
      <div className="hidden sm:block max-w-[200px] truncate text-[8px] text-white/55">
        {sample?.gpuName ?? 'Detecting GPU...'}
      </div>
    </div>
  )
}
