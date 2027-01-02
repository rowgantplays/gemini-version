import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { PMREMGenerator } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { VEHICLE_CATALOG, type VehicleDef } from '../../catalog'
import {
  MAX_RECOMMENDED_GLB_BYTES,
  RECOMMENDED_GLB_SLOTS,
  createDefaultExternalConfig,
  deleteGlbBlob,
  exportExternalModelRegistryJson,
  getCategoryDefaultCamera,
  getExternalModelConfig,
  getRecommendedSlotPreset,
  importExternalModelRegistryJson,
  loadExternalModelRegistry,
  removeExternalModelConfig,
  saveGlbBlob,
  setExternalModelConfig,
  subscribeExternalModelConfigs,
  validateGlbBuffer,
  validateModelUrl,
  type CameraRigOverride,
  type ExternalVehicleModelConfig,
  type SeatAnchorOverride,
} from '../modules/vehicleModelStore'
import { useExternalVehicleModel } from '../modules/useExternalVehicleModel'

function PreviewEnv() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
    const prev = scene.environment
    scene.environment = env.texture
    return () => {
      scene.environment = prev
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

function ModelPreviewScene({
  def,
  testSteer,
  spinWheels,
}: {
  def: VehicleDef
  testSteer: number
  spinWheels: boolean
}) {
  const ext = useExternalVehicleModel(def.id, def)
  const spinRef = useRef(0)

  useFrame((_, dt) => {
    if (!ext.rig) return
    if (spinWheels) spinRef.current += Math.min(dt, 0.05) * 3.8
    ext.rig.setWheelState(testSteer, spinRef.current)
  })

  if (ext.status !== 'ready' || !ext.rig) return null
  return <primitive object={ext.rig.root} />
}

function NumberRow({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  onChange: (val: number) => void
}) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px] text-emerald-100/85">
        <span>{label}</span>
        <span className="font-mono font-bold text-amber-300">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full accent-amber-400"
      />
    </div>
  )
}

export function VehicleModelManagerModal({
  initialVehicleId,
  onClose,
}: {
  initialVehicleId: string
  onClose: () => void
}) {
  const [selectedId, setSelectedId] = useState<string>(initialVehicleId || 'modern')
  const [registrySnapshot, setRegistrySnapshot] = useState(() => loadExternalModelRegistry())
  const [urlInput, setUrlInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null)
  const [showSeats, setShowSeats] = useState(false)
  const [showCamera, setShowCamera] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [testSteer, setTestSteer] = useState(0)
  const [spinWheels, setSpinWheels] = useState(true)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const importJsonRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const sync = () => setRegistrySnapshot(loadExternalModelRegistry())
    sync()
    return subscribeExternalModelConfigs(sync)
  }, [])

  const vehicleDef = useMemo(
    () => VEHICLE_CATALOG.find((v) => v.id === selectedId) ?? VEHICLE_CATALOG[0],
    [selectedId],
  )
  const preset = useMemo(() => getRecommendedSlotPreset(vehicleDef.id), [vehicleDef.id])
  const config: ExternalVehicleModelConfig | null = registrySnapshot.configs[vehicleDef.id] ?? null
  const extPreview = useExternalVehicleModel(vehicleDef.id, vehicleDef)

  useEffect(() => {
    if (config?.sourceKind === 'url') {
      setUrlInput(config.sourceRef)
    } else {
      setUrlInput(preset?.defaultUrlPath ?? `/models/${vehicleDef.id}.glb`)
    }
    setNotice(null)
  }, [vehicleDef.id, config?.sourceKind, config?.sourceRef, preset?.defaultUrlPath])

  const orderedVehicles = useMemo(() => {
    const presetOrder = new Map(RECOMMENDED_GLB_SLOTS.map((p, i) => [p.vehicleId, i]))
    return [...VEHICLE_CATALOG].sort((a, b) => {
      const ia = presetOrder.get(a.id) ?? 99
      const ib = presetOrder.get(b.id) ?? 99
      return ia - ib
    })
  }, [])

  const updateCfg = (patch: Partial<ExternalVehicleModelConfig>) => {
    if (!config) return
    setExternalModelConfig({ ...config, ...patch })
  }

  const handleImportFile = async (file: File) => {
    setBusy(true)
    setNotice(null)
    try {
      const buffer = await file.arrayBuffer()
      const check = validateGlbBuffer(buffer)
      if (!check.ok) {
        setNotice({ kind: 'err', text: check.error || 'Invalid GLB file.' })
        return
      }
      const blobKey = `veh-${vehicleDef.id}`
      const saved = await saveGlbBlob(blobKey, buffer)
      if (!saved) {
        setNotice({ kind: 'err', text: 'Browser offline storage is full or unavailable.' })
        return
      }
      const nextCfg = createDefaultExternalConfig(vehicleDef, 'idb', blobKey, {
        label: preset?.suggestedModelName ?? vehicleDef.name,
        fileName: file.name,
        fileSizeBytes: buffer.byteLength,
        // Trigger automatic orientation, wheel-grounding, and category-specific scale fitting on newly imported GLB
        targetLengthM: preset?.defaultLengthM ?? vehicleDef.length,
        scaleMultiplier: 1.0,
        yawOffsetDeg: 0,
        offsetX: 0,
        offsetY: 0,
        offsetZ: 0,
        autoAligned: false,
        hideBuiltInLights: config?.hideBuiltInLights ?? false,
        cameraOverride: config?.cameraOverride,
      })
      setExternalModelConfig(nextCfg)
      if (buffer.byteLength > MAX_RECOMMENDED_GLB_BYTES) {
        setNotice({
          kind: 'warn',
          text: `Imported ${file.name} (${(buffer.byteLength / (1024 * 1024)).toFixed(1)} MB). Auto-fit enabled. Large GLBs may reduce Android FPS — consider compressing under 25 MB.`,
        })
      } else {
        setNotice({
          kind: 'ok',
          text: `Imported ${file.name} (${(buffer.byteLength / 1024).toFixed(0)} KB). Auto-fit orientation & ground alignment enabled.`,
        })
      }
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to read selected .glb file.',
      })
    } finally {
      setBusy(false)
    }
  }

  const handleAssignUrl = () => {
    const check = validateModelUrl(urlInput)
    if (!check.ok) {
      setNotice({ kind: 'err', text: check.error || 'Invalid URL.' })
      return
    }
    const nextCfg = createDefaultExternalConfig(vehicleDef, 'url', check.url, {
      label: preset?.suggestedModelName ?? vehicleDef.name,
      targetLengthM: preset?.defaultLengthM ?? vehicleDef.length,
      scaleMultiplier: 1.0,
      yawOffsetDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      autoAligned: false,
      hideBuiltInLights: config?.hideBuiltInLights ?? false,
      cameraOverride: config?.cameraOverride,
    })
    setExternalModelConfig(nextCfg)
    setNotice({ kind: 'ok', text: `Assigned ${check.url}. Loading and auto-fitting model…` })
  }

  const handleAutoFit = () => {
    if (!config || !extPreview.rig) return
    const fitted = extPreview.rig.autoFitConfig(config)
    setExternalModelConfig(fitted)
    setNotice({
      kind: 'ok',
      text: `Auto-fitted ${vehicleDef.name}: yaw ${fitted.yawOffsetDeg}° (${extPreview.rig.detectedYawReason}), grounded by ${extPreview.rig.stats.groundSource}, length ${fitted.targetLengthM.toFixed(2)}m.`,
    })
  }

  const handleResetToBuiltIn = async () => {
    const existing = getExternalModelConfig(vehicleDef.id)
    if (existing?.sourceKind === 'idb') {
      await deleteGlbBlob(existing.sourceRef)
    }
    removeExternalModelConfig(vehicleDef.id)
    setNotice({ kind: 'ok', text: `Reverted ${vehicleDef.name} to built-in model.` })
  }

  const handleExportJson = () => {
    const text = exportExternalModelRegistryJson()
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'rapid-taxi-glb-config.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    setNotice({ kind: 'ok', text: 'Exported vehicle GLB configuration JSON.' })
  }

  const handleImportJsonFile = async (file: File) => {
    const text = await file.text()
    const res = importExternalModelRegistryJson(text)
    if (res.ok) {
      setNotice({ kind: 'ok', text: `Imported ${res.count} vehicle model configuration(s).` })
    } else {
      setNotice({ kind: 'err', text: res.error || 'Failed to import JSON config.' })
    }
  }

  const isScooter = vehicleDef.customKey === 'scooter'
  const activeCam: CameraRigOverride = config?.cameraOverride ?? {
    tppBack: vehicleDef.tppBack,
    tppHigh: vehicleDef.tppHigh,
    fppHeight: vehicleDef.fppHeight,
    fppOffsetZ: vehicleDef.fppOffsetZ,
  }
  const driverSeat: SeatAnchorOverride = config?.driverSeatOverride ?? {
    x: vehicleDef.category === 'auto' || vehicleDef.category === 'bike' ? 0 : -vehicleDef.width * 0.22,
    y: vehicleDef.category === 'bus' ? 1.15 : vehicleDef.category === 'bike' ? 0.62 : 0.48,
    z: vehicleDef.category === 'bus' ? vehicleDef.length * 0.36 : 0.1,
    scale: 0.9,
  }
  const paxSeat: SeatAnchorOverride = config?.passengerSeatOverride ?? {
    x: vehicleDef.category === 'auto' || vehicleDef.category === 'bike' ? 0 : vehicleDef.width * 0.2,
    y: vehicleDef.category === 'bike' ? 0.66 : 0.48,
    z: vehicleDef.category === 'bike' ? -0.45 : -0.55,
    scale: 0.9,
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-2.5 text-white sm:p-4">
      <div className="flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-emerald-950 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-lg font-black text-amber-400 sm:text-xl">External GLB Vehicle Models</h2>
            <p className="text-[11px] text-emerald-100/80">
              Replace vehicle visuals with custom .glb files while keeping all physics, speed limits & controls unchanged.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold hover:bg-white/20"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importJsonRef.current?.click()}
              className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold hover:bg-white/20"
            >
              Import JSON
            </button>
            <input
              ref={importJsonRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleImportJsonFile(f)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-black hover:bg-amber-300"
            >
              Done
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
          {/* Vehicle Slot List */}
          <div className="border-b border-white/10 p-3 md:col-span-4 md:border-b-0 md:border-r">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-emerald-200/75">
              Vehicle Slots
            </div>
            <div className="space-y-1.5">
              {orderedVehicles.map((v) => {
                const slot = getRecommendedSlotPreset(v.id)
                const cfg = registrySnapshot.configs[v.id]
                const active = v.id === selectedId
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-amber-400 bg-emerald-900/95'
                        : 'border-white/10 bg-black/25 hover:bg-black/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">
                        {slot?.suggestedModelName ?? v.name}
                      </div>
                      <div className="truncate text-[10px] text-emerald-100/70">
                        {slot?.categoryLabel ?? v.category.toUpperCase()} · Slot: {v.id}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                        cfg?.enabled
                          ? 'bg-emerald-500/30 text-emerald-200'
                          : cfg
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-white/10 text-white/60'
                      }`}
                    >
                      {cfg?.enabled ? 'GLB' : cfg ? 'Off' : 'Stock'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Right Panel: Preview + Importer + Alignment */}
          <div className="space-y-3 p-3 md:col-span-8">
            {/* Live 3D Alignment Preview */}
            <div className="relative h-52 w-full overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-slate-800 to-slate-950">
              <Canvas shadows dpr={[1, 1.5]} camera={{ position: [4.8, 2.3, 5.2], fov: 38 }}>
                <ambientLight intensity={0.8} />
                <directionalLight position={[5, 8, 5]} intensity={1.7} castShadow />
                <directionalLight position={[-5, 3, -4]} intensity={0.6} color="#9fd0ff" />
                <PreviewEnv />
                <gridHelper args={[14, 14, '#475569', '#1e293b']} position={[0, 0, 0]} />
                {/* +Z Forward indicator bar on ground */}
                <mesh position={[0, 0.015, 2.8]}>
                  <boxGeometry args={[0.14, 0.03, 1.2]} />
                  <meshStandardMaterial color="#f59e0b" />
                </mesh>
                <Suspense fallback={null}>
                  <ModelPreviewScene def={vehicleDef} testSteer={testSteer} spinWheels={spinWheels} />
                </Suspense>
                <OrbitControls enablePan={false} minDistance={2.2} maxDistance={18} maxPolarAngle={Math.PI * 0.49} />
              </Canvas>
              <div className="pointer-events-none absolute left-2.5 top-2 rounded-lg bg-black/55 px-2.5 py-1 text-[10px] font-bold text-amber-300">
                Amber bar = Front (+Z) · Ground Y = 0
              </div>
              {extPreview.status === 'none' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="rounded-xl border border-white/15 bg-black/65 px-3 py-1.5 text-xs font-bold text-emerald-100">
                    Using Built-in {vehicleDef.name} (no custom GLB loaded)
                  </span>
                </div>
              )}
              {extPreview.status === 'loading' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
                  <span className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-black">
                    Loading GLB model…
                  </span>
                </div>
              )}
              {extPreview.status === 'ready' && (
                <div className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded-lg bg-black/65 px-2 py-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setSpinWheels((v) => !v)}
                    className={`rounded px-1.5 py-0.5 font-bold ${spinWheels ? 'bg-emerald-500 text-black' : 'bg-white/15 text-white'}`}
                  >
                    {spinWheels ? 'Spin: On' : 'Spin: Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestSteer((s) => (s === 0 ? 0.38 : s > 0 ? -0.38 : 0))}
                    className="rounded bg-white/15 px-1.5 py-0.5 font-bold text-white hover:bg-white/25"
                  >
                    Steer: {testSteer === 0 ? '0°' : testSteer > 0 ? '+22°' : '-22°'}
                  </button>
                </div>
              )}
            </div>

            {extPreview.status === 'error' && extPreview.error && (
              <div className="rounded-xl border border-rose-400/50 bg-rose-950/70 px-3 py-2 text-xs text-rose-100">
                <b>Fallback Active:</b> {extPreview.error} Showing built-in vehicle instead so gameplay stays uninterrupted.
              </div>
            )}

            {notice && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  notice.kind === 'ok'
                    ? 'border-emerald-400/40 bg-emerald-900/60 text-emerald-100'
                    : notice.kind === 'warn'
                      ? 'border-amber-400/50 bg-amber-900/50 text-amber-100'
                      : 'border-rose-400/50 bg-rose-950/70 text-rose-100'
                }`}
              >
                {notice.text}
              </div>
            )}

            {/* Import / URL Source */}
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                const file = e.dataTransfer.files?.[0]
                if (file) void handleImportFile(file)
              }}
              className={`space-y-2.5 rounded-xl border p-3 transition ${
                dragOver ? 'border-amber-400 bg-amber-500/15' : 'border-white/15 bg-black/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-amber-300">
                    {preset?.suggestedModelName ?? vehicleDef.name}
                  </div>
                  <div className="text-[10px] text-emerald-100/70">
                    {preset?.notes ?? `Physics slot: ${vehicleDef.id} (${vehicleDef.category})`}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-black hover:bg-amber-300 disabled:opacity-50"
                  >
                    {busy ? 'Importing…' : 'Import .GLB File'}
                  </button>
                  {config && (
                    <button
                      type="button"
                      onClick={() => void handleResetToBuiltIn()}
                      className="rounded-lg bg-rose-700/80 px-2.5 py-1.5 text-xs font-bold hover:bg-rose-600"
                    >
                      Reset to Built-in
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,model/gltf-binary"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void handleImportFile(file)
                    e.target.value = ''
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5 sm:flex-row">
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="/models/swift_dzire_taxi.glb or https://..."
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/45 px-2.5 py-1.5 font-mono text-xs text-white placeholder:text-white/35"
                />
                <button
                  type="button"
                  onClick={handleAssignUrl}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold hover:bg-sky-500"
                >
                  Load URL / Path
                </button>
              </div>
              <div className="text-[10px] text-emerald-100/60">
                Drag & drop a binary .glb here (saved offline in browser storage), or put files in <span className="font-mono text-emerald-200">public/models/</span> and load by path.
              </div>
            </div>

            {/* Active Config Controls & Diagnostics */}
            {config && (
              <>
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/15 bg-black/30 p-3 sm:grid-cols-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={config.enabled}
                        onChange={(e) => updateCfg({ enabled: e.target.checked })}
                        className="h-4 w-4 accent-amber-400"
                      />
                      Enable External GLB Model
                    </label>
                    <label className="flex items-center gap-2 text-xs text-emerald-100/85">
                      <input
                        type="checkbox"
                        checked={config.hideBuiltInLights}
                        onChange={(e) => updateCfg({ hideBuiltInLights: e.target.checked })}
                        className="h-4 w-4 accent-amber-400"
                      />
                      Hide Built-in Lamp Boxes
                    </label>
                  </div>

                  {/* Quick Rotation & Auto-Fit Controls */}
                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-emerald-100/85">
                        Facing Direction (Yaw)
                        {extPreview.rig && (
                          <span className="ml-1.5 text-[10px] text-amber-300/90">
                            · Auto: {extPreview.rig.detectedYawDeg}°
                          </span>
                        )}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {extPreview.rig && (
                          <button
                            type="button"
                            onClick={handleAutoFit}
                            className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-black hover:bg-emerald-400"
                          >
                            Auto-Fit Orientation & Scale
                          </button>
                        )}
                        {[
                          { label: '0° (+Z)', deg: 0 },
                          { label: '90°', deg: 90 },
                          { label: '180° (-Z)', deg: 180 },
                          { label: '-90°', deg: -90 },
                        ].map((b) => {
                          const shownYaw =
                            config.autoAligned === false && extPreview.rig
                              ? extPreview.rig.detectedYawDeg
                              : config.yawOffsetDeg
                          return (
                            <button
                              key={b.deg}
                              type="button"
                              onClick={() => updateCfg({ yawOffsetDeg: b.deg, autoAligned: true })}
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                Math.abs(shownYaw - b.deg) < 0.5
                                  ? 'bg-amber-400 text-black'
                                  : 'bg-white/10 text-white hover:bg-white/20'
                              }`}
                            >
                              {b.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={
                        config.autoAligned === false && extPreview.rig
                          ? extPreview.rig.detectedYawDeg
                          : config.yawOffsetDeg
                      }
                      onChange={(e) => updateCfg({ yawOffsetDeg: Number(e.target.value), autoAligned: true })}
                      className="h-1.5 w-full accent-amber-400"
                    />
                  </div>

                  <NumberRow
                    label="Target Length"
                    value={config.targetLengthM}
                    min={1.2}
                    max={14}
                    step={0.05}
                    suffix=" m"
                    onChange={(targetLengthM) => updateCfg({ targetLengthM })}
                  />
                  <NumberRow
                    label="Scale Multiplier"
                    value={config.scaleMultiplier}
                    min={0.5}
                    max={1.8}
                    step={0.02}
                    suffix="×"
                    onChange={(scaleMultiplier) => updateCfg({ scaleMultiplier })}
                  />
                  <NumberRow
                    label="Offset X (Left/Right)"
                    value={config.offsetX}
                    min={-1.5}
                    max={1.5}
                    step={0.02}
                    suffix=" m"
                    onChange={(offsetX) => updateCfg({ offsetX })}
                  />
                  <NumberRow
                    label="Offset Y (Ground)"
                    value={config.offsetY}
                    min={-0.6}
                    max={0.8}
                    step={0.01}
                    suffix=" m"
                    onChange={(offsetY) => updateCfg({ offsetY })}
                  />
                  <div className="sm:col-span-2">
                    <NumberRow
                      label="Offset Z (Front/Rear)"
                      value={config.offsetZ}
                      min={-2}
                      max={2}
                      step={0.02}
                      suffix=" m"
                      onChange={(offsetZ) => updateCfg({ offsetZ })}
                    />
                  </div>
                </div>

                {/* Diagnostics */}
                {extPreview.rig && (
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-emerald-400/25 bg-black/35 p-2.5 text-[11px] sm:grid-cols-4">
                    <div>
                      <div className="text-[10px] text-emerald-200/70">Triangles</div>
                      <div className="font-mono font-bold text-white">
                        {extPreview.rig.stats.triangles.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-200/70">Wheels Rigged</div>
                      <div className="font-mono font-bold text-amber-300">
                        {extPreview.rig.stats.wheelsFound} ({extPreview.rig.stats.frontWheelsFound} steer)
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-200/70">Meshes / Textures</div>
                      <div className="font-mono font-bold text-white">
                        {extPreview.rig.stats.meshes} / {extPreview.rig.stats.textures}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-200/70">Size / Dims (W×H×L)</div>
                      <div className="font-mono font-bold text-white">
                        {extPreview.rig.stats.dimensionsM[0]}×{extPreview.rig.stats.dimensionsM[1]}×{extPreview.rig.stats.dimensionsM[2]}m
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-1.5 text-[10px] text-emerald-100/80">
                      <span>
                        Profile: <b className="text-amber-300 uppercase">{extPreview.rig.stats.fitArchetype}</b> · Auto Yaw:{' '}
                        <b className="text-white">{extPreview.rig.detectedYawDeg}°</b> ({extPreview.rig.detectedYawReason})
                      </span>
                      <span>
                        Ground: <b className="text-emerald-300 uppercase">{extPreview.rig.stats.groundSource}</b> · Repaired:{' '}
                        <b className="text-white">{extPreview.rig.stats.materialsFixed}</b> mat/mesh
                      </span>
                    </div>
                  </div>
                )}

                {/* Collapsible Camera Overrides */}
                <div className="rounded-xl border border-white/15 bg-black/25">
                  <button
                    type="button"
                    onClick={() => setShowCamera((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-amber-300"
                  >
                    <span>Camera Positions (TPP / FPP) {config.cameraOverride ? '· Custom' : '· Default'}</span>
                    <span>{showCamera ? '▾' : '▸'}</span>
                  </button>
                  {showCamera && (
                    <div className="space-y-2.5 border-t border-white/10 p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ['Car', 'car', false],
                            ['Scooter', 'bike', true],
                            ['Bike', 'bike', false],
                            ['Auto', 'auto', false],
                            ['Bus', 'bus', false],
                          ] as const
                        ).map(([lbl, cat, sc]) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              updateCfg({ cameraOverride: getCategoryDefaultCamera(cat, sc) })
                            }
                            className="rounded bg-white/10 px-2 py-1 text-[10px] font-bold hover:bg-white/20"
                          >
                            {lbl} Preset
                          </button>
                        ))}
                        {config.cameraOverride && (
                          <button
                            type="button"
                            onClick={() => updateCfg({ cameraOverride: undefined })}
                            className="rounded bg-rose-700/70 px-2 py-1 text-[10px] font-bold hover:bg-rose-600"
                          >
                            Reset Default
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updateCfg({ cameraOverride: getCategoryDefaultCamera(vehicleDef.category, isScooter) })
                          }
                          className="rounded bg-emerald-700/70 px-2 py-1 text-[10px] font-bold hover:bg-emerald-600"
                        >
                          Match Vehicle
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <NumberRow
                          label="Chase Back Distance"
                          value={activeCam.tppBack}
                          min={3.5}
                          max={28}
                          step={0.2}
                          suffix=" m"
                          onChange={(tppBack) => updateCfg({ cameraOverride: { ...activeCam, tppBack } })}
                        />
                        <NumberRow
                          label="Chase Height"
                          value={activeCam.tppHigh}
                          min={1.6}
                          max={12}
                          step={0.1}
                          suffix=" m"
                          onChange={(tppHigh) => updateCfg({ cameraOverride: { ...activeCam, tppHigh } })}
                        />
                        <NumberRow
                          label="Cockpit Eye Height"
                          value={activeCam.fppHeight}
                          min={0.9}
                          max={3.6}
                          step={0.04}
                          suffix=" m"
                          onChange={(fppHeight) => updateCfg({ cameraOverride: { ...activeCam, fppHeight } })}
                        />
                        <NumberRow
                          label="Cockpit Forward Z"
                          value={activeCam.fppOffsetZ}
                          min={-1.5}
                          max={5.5}
                          step={0.05}
                          suffix=" m"
                          onChange={(fppOffsetZ) => updateCfg({ cameraOverride: { ...activeCam, fppOffsetZ } })}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Collapsible Driver / Passenger Seating Overrides */}
                <div className="rounded-xl border border-white/15 bg-black/25">
                  <button
                    type="button"
                    onClick={() => setShowSeats((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold text-amber-300"
                  >
                    <span>
                      Driver & Passenger Seating{' '}
                      {config.driverSeatOverride || config.passengerSeatOverride ? '· Custom' : '· Default'}
                    </span>
                    <span>{showSeats ? '▾' : '▸'}</span>
                  </button>
                  {showSeats && (
                    <div className="grid grid-cols-1 gap-3 border-t border-white/10 p-3 sm:grid-cols-2">
                      {extPreview.rig && (
                        <div className="sm:col-span-2 flex items-center justify-between gap-2">
                          <span className="text-[10px] text-emerald-100/75">
                            Snap driver & passenger anchors to fitted {vehicleDef.name} dimensions.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!extPreview.rig) return
                              updateCfg({
                                driverSeatOverride: extPreview.rig.suggestedDriverSeat,
                                passengerSeatOverride: extPreview.rig.suggestedPassengerSeat,
                              })
                              setNotice({ kind: 'ok', text: `Auto-fitted driver & passenger seats for ${vehicleDef.name}.` })
                            }}
                            className="shrink-0 rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold hover:bg-emerald-500"
                          >
                            Auto-Fit Seats
                          </button>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200">
                          <span>Driver Seat</span>
                          {config.driverSeatOverride && (
                            <button
                              type="button"
                              onClick={() => updateCfg({ driverSeatOverride: undefined })}
                              className="text-[10px] text-rose-300 hover:underline"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <NumberRow label="X" value={driverSeat.x} min={-1.2} max={1.2} step={0.02} suffix="m" onChange={(x) => updateCfg({ driverSeatOverride: { ...driverSeat, x } })} />
                        <NumberRow label="Y" value={driverSeat.y} min={0.1} max={2.4} step={0.02} suffix="m" onChange={(y) => updateCfg({ driverSeatOverride: { ...driverSeat, y } })} />
                        <NumberRow label="Z" value={driverSeat.z} min={-3} max={5} step={0.04} suffix="m" onChange={(z) => updateCfg({ driverSeatOverride: { ...driverSeat, z } })} />
                        <NumberRow label="Scale" value={driverSeat.scale} min={0.5} max={1.3} step={0.02} suffix="×" onChange={(scale) => updateCfg({ driverSeatOverride: { ...driverSeat, scale } })} />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200">
                          <span>Passenger Seat</span>
                          {config.passengerSeatOverride && (
                            <button
                              type="button"
                              onClick={() => updateCfg({ passengerSeatOverride: undefined })}
                              className="text-[10px] text-rose-300 hover:underline"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <NumberRow label="X" value={paxSeat.x} min={-1.2} max={1.2} step={0.02} suffix="m" onChange={(x) => updateCfg({ passengerSeatOverride: { ...paxSeat, x } })} />
                        <NumberRow label="Y" value={paxSeat.y} min={0.1} max={2.4} step={0.02} suffix="m" onChange={(y) => updateCfg({ passengerSeatOverride: { ...paxSeat, y } })} />
                        <NumberRow label="Z" value={paxSeat.z} min={-4} max={4} step={0.04} suffix="m" onChange={(z) => updateCfg({ passengerSeatOverride: { ...paxSeat, z } })} />
                        <NumberRow label="Scale" value={paxSeat.scale} min={0.5} max={1.3} step={0.02} suffix="×" onChange={(scale) => updateCfg({ passengerSeatOverride: { ...paxSeat, scale } })} />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
