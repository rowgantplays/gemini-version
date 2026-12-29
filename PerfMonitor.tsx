import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { detectGpuInfo } from './graphicsSettings'

export interface PerfSnapshot {
  fps: number
  frameMs: number
  drawCalls: number
  triangles: number
  textures: number
  gpuName: string
}

/**
 * Lightweight zero-allocation performance sampler that lives inside <Canvas />
 * and publishes real renderer telemetry (FPS, ms, draw calls, triangles, GPU) at ~2 Hz.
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
      onSample({
        fps,
        frameMs,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        textures: gl.info.memory.textures,
        gpuName: gpuName.current,
      })
    }
  })

  return null
}

/** Optional compact FPS & GPU telemetry overlay chip. */
export function PerfOverlay({ sample, preset }: { sample: PerfSnapshot | null; preset: string }) {
  const fps = sample?.fps ?? 0
  const color = fps >= 50 ? 'text-emerald-300' : fps >= 28 ? 'text-amber-300' : 'text-rose-300'
  return (
    <div
      className="pointer-events-none fixed right-2 top-14 z-30 rounded-lg border border-white/20 bg-black/75 px-2.5 py-1.5 font-mono text-[10px] leading-tight text-white shadow-lg"
      style={{ marginTop: 'env(safe-area-inset-top)', marginRight: 'env(safe-area-inset-right)' }}
    >
      <div className="flex items-center gap-2 font-bold">
        <span className={color}>{fps} FPS</span>
        <span className="text-white/70">{sample?.frameMs.toFixed(1) ?? '0.0'} ms</span>
        <span className="rounded bg-emerald-900 px-1 text-[9px] text-amber-300">{preset}</span>
      </div>
      <div className="text-[9px] text-white/75">
        Calls {sample?.drawCalls ?? 0} · Tris {Math.round((sample?.triangles ?? 0) / 1000)}k · Tex {sample?.textures ?? 0}
      </div>
      <div className="max-w-[190px] truncate text-[8px] text-white/55">
        {sample?.gpuName ?? 'Detecting GPU...'}
      </div>
    </div>
  )
}
