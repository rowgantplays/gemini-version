import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { Color, Group, MeshStandardMaterial, PMREMGenerator } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import {
  DEFAULT_VEHICLE_STATE,
  PAINT_OPTIONS,
  UPGRADE_COST,
  VEHICLE_CATALOG,
  getVehicleStats,
  type GarageSave,
  type VehicleCategory,
  type VehicleDef,
  type VehicleState,
} from './catalog'
import { useVehicleKit } from './kit'
import { createScooterRig } from './vehicleModels'
import {
  buildSpinningWheelGroup,
  buildStaticBrakeAssembly,
  disposeWheelGroupGeometries,
  getBakedWheelMounts,
} from './wheelAssets'
import { getVehicleLightLayout, type LightMount } from './vehicleLights'
import {
  MAX_VEHICLE_SPEED_KMH,
  MIN_VEHICLE_SPEED_KMH,
  clampVehicleSpeedKmh,
  getDefaultVehicleSpeedKmh,
  getEffectiveVehicleSpeedKmh,
} from './src/modules/vehicleSpeedSettings'
import {
  FUEL_EFFICIENCY_MULTIPLIER,
  getFullTankRangeKm,
  getMetersPerFuelPct,
} from './src/modules/fuelEfficiency'
import { useExternalVehicleModel } from './src/modules/useExternalVehicleModel'
import {
  getExternalGarageWheelMounts,
  useExternalGarageRig,
} from './src/modules/externalGarageVehicles'

const GLB_INDEX: Record<NonNullable<VehicleDef['glbKey']>, string> = {
  auto: 'Auto Rickshaw',
  modern: 'Modern Sedan',
  city: 'City Bus',
  sleeper: 'Sleeper Bus',
}

function ShowroomEnv() {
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

function TurntableVehicle({ def, paintHex }: { def: VehicleDef; paintHex: string }) {
  const grp = useRef<Group>(null)
  const extModel = useExternalVehicleModel(def.id, def)
  const useExtGlb = extModel.status === 'ready' && !!extModel.rig
  const extGarage = useExternalGarageRig(def.extGlbUrl, def.length, def.name)
  const glbFleet = useVehicleKit()
  const scoot = useMemo(() => createScooterRig(paintHex === 'stock' ? def.defaultColor : paintHex, '#334155', 'Scooter'), [def.defaultColor, paintHex])

  const glbRig = useMemo(() => {
    if (def.extGlbUrl) return extGarage.rig
    if (!def.glbKey) return null
    const targetName = GLB_INDEX[def.glbKey]
    return glbFleet.find((r) => r.name === targetName) ?? glbFleet[0]
  }, [def.extGlbUrl, extGarage.rig, def.glbKey, glbFleet])

  const tintedMat = useMemo(() => {
    if (!glbRig) return null
    const base = glbRig.bodyParts[0].mat.clone()
    if (base instanceof MeshStandardMaterial && paintHex !== 'stock') {
      base.color = new Color(paintHex).lerp(new Color('#ffffff'), 0.32)
    }
    return base
  }, [glbRig, paintHex])

  useFrame((_, dt) => {
    if (grp.current) grp.current.rotation.y += Math.min(dt, 0.05) * 0.45
  })

  const customRig = def.extGlbUrl ? null : def.customKey === 'scooter' ? scoot : null
  const maxDim = Math.max(def.length, def.width, def.height)
  const scale = def.extGlbUrl
    ? Math.min(1.25, 4.2 / Math.max(1.8, maxDim))
    : def.category === 'bus' ? 0.44 : def.category === 'bike' ? 1.2 : def.category === 'auto' ? 1.05 : 0.88

  const glbWheelAssemblies = useMemo(() => {
    if (!glbRig || glbRig.wheels.length === 0) return null
    return glbRig.wheels.map((w) => {
      w.geo.computeBoundingBox()
      const bb = w.geo.boundingBox
      const width = bb ? Math.max(0.14, bb.max.x - bb.min.x) : Math.max(0.15, w.radius * 0.78)
      const side: -1 | 0 | 1 = w.offset[0] > 0.04 ? 1 : w.offset[0] < -0.04 ? -1 : 0
      return {
        offset: w.offset,
        spin: buildSpinningWheelGroup(w.radius, width, side, def.category, false),
        brake: buildStaticBrakeAssembly(w.radius, width, side, def.category),
      }
    })
  }, [glbRig, def.category])

  const bakedWheelCaps = useMemo(() => {
    if (!glbRig || glbRig.wheels.length > 0) return null
    const mounts = def.extGlbUrl ? getExternalGarageWheelMounts(def) : getBakedWheelMounts(def.glbKey)
    if (!mounts) return null
    return mounts.map((bm) => ({
      offset: [bm.ox, bm.oy, bm.oz] as [number, number, number],
      obj: buildSpinningWheelGroup(bm.radius, bm.width, bm.side, def.category, bm.flushCap),
    }))
  }, [glbRig, def, def.glbKey, def.category])

  useEffect(() => {
    return () => {
      glbWheelAssemblies?.forEach((wa) => {
        disposeWheelGroupGeometries(wa.spin)
        disposeWheelGroupGeometries(wa.brake)
      })
    }
  }, [glbWheelAssemblies])

  useEffect(() => {
    return () => {
      bakedWheelCaps?.forEach((bc) => disposeWheelGroupGeometries(bc.obj))
    }
  }, [bakedWheelCaps])

  const lightLayout = useMemo(() => getVehicleLightLayout(def), [def])
  const lampMats = useMemo(
    () => ({
      bezel: new MeshStandardMaterial({ color: '#181c22', roughness: 0.45, metalness: 0.55 }),
      hl: new MeshStandardMaterial({ color: '#fff8e1', emissive: '#fff0be', emissiveIntensity: 1.4, roughness: 0.08 }),
      tail: new MeshStandardMaterial({ color: '#991b1b', emissive: '#ff1e1e', emissiveIntensity: 0.9, roughness: 0.16 }),
      rev: new MeshStandardMaterial({ color: '#dbe4ee', emissive: '#f8fafc', emissiveIntensity: 0.05, roughness: 0.18 }),
      ind: new MeshStandardMaterial({ color: '#78350f', emissive: '#ff9500', emissiveIntensity: 0.15, roughness: 0.2 }),
    }),
    [],
  )
  useEffect(() => () => {
    lampMats.bezel.dispose()
    lampMats.hl.dispose()
    lampMats.tail.dispose()
    lampMats.rev.dispose()
    lampMats.ind.dispose()
  }, [lampMats])

  const renderShowroomLamp = (key: string, m: LightMount, mat: MeshStandardMaterial, isFront: boolean) => (
    <group key={key} position={[m.x, m.y, m.z]} rotation={[m.pitch ?? 0, m.yaw ?? 0, 0]}>
      <mesh material={lampMats.bezel} position={[0, 0, isFront ? -m.d * 0.25 : m.d * 0.25]}>
        <boxGeometry args={[m.w * 1.12, m.h * 1.14, m.d]} />
      </mesh>
      <mesh material={mat} position={[0, 0, isFront ? m.d * 0.14 : -m.d * 0.14]}>
        <boxGeometry args={[m.w, m.h, m.d * 0.52]} />
      </mesh>
    </group>
  )

  const isAuto2Loading =
    (def.id === 'auto2' && (extModel.status === 'loading' || extModel.status === 'none')) ||
    (!!def.extGlbUrl && extGarage.loading && !extGarage.rig)

  return (
    <group ref={grp} scale={scale} position={[0, 0.02, 0]}>
      {useExtGlb && extModel.rig ? (
        <primitive object={extModel.rig.root} />
      ) : isAuto2Loading ? null : (
        <>
          {glbRig && tintedMat && (
            <>
              {glbRig.bodyParts.map((part, i) => (
                <mesh
                  key={i}
                  geometry={part.geo}
                  material={i === 0 ? tintedMat : part.mat}
                  castShadow
                  receiveShadow
                />
              ))}
              {glbWheelAssemblies
                ? glbWheelAssemblies.map((wa, i) => (
                    <group key={'d' + i} position={wa.offset}>
                      <primitive object={wa.brake} />
                      <primitive object={wa.spin} />
                    </group>
                  ))
                : bakedWheelCaps?.map((bc, i) => (
                    <group key={'b' + i} position={bc.offset}>
                      <primitive object={bc.obj} />
                    </group>
                  ))}
            </>
          )}
          {customRig && (
            <>
              {customRig.bodyParts.map((part, i) => (
                <mesh key={i} geometry={part.geo} material={part.mat} castShadow receiveShadow />
              ))}
              {customRig.wheels.map((w, i) => (
                <mesh key={i} geometry={w.geo} material={w.mat} position={w.offset} castShadow />
              ))}
            </>
          )}
        </>
      )}
      {!isAuto2Loading && !(useExtGlb && extModel.config?.hideBuiltInLights) && (
        <>
          {lightLayout.headlights.map((m, i) => renderShowroomLamp('sh-hl' + i, m, lampMats.hl, true))}
          {renderShowroomLamp('sh-ifl', lightLayout.frontIndicators.left, lampMats.ind, true)}
          {renderShowroomLamp('sh-ifr', lightLayout.frontIndicators.right, lampMats.ind, true)}
          {lightLayout.tailBrake.map((m, i) => renderShowroomLamp('sh-tb' + i, m, lampMats.tail, false))}
          {lightLayout.reverseLights.map((m, i) => renderShowroomLamp('sh-rv' + i, m, lampMats.rev, false))}
          {renderShowroomLamp('sh-irl', lightLayout.rearIndicators.left, lampMats.ind, false)}
          {renderShowroomLamp('sh-irr', lightLayout.rearIndicators.right, lampMats.ind, false)}
        </>
      )}
    </group>
  )
}

function StatBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-[11px] font-semibold text-emerald-100">
        <span>{label}</span>
        <span>{Math.round(pct)}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-black/45">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(100, Math.max(8, pct))}%` }} />
      </div>
    </div>
  )
}

export function ShowroomModal({
  wallet,
  garage,
  onClose,
  onBuy,
  onSelect,
  onUpgrade,
  onPaint,
  onRepair,
  onDriveNow,
  onFreeRide,
  onOpenLivery,
  onOpenModelManager,
  onSetSpeed,
  onResetSpeed,
  onOpenLoans,
}: {
  wallet: number
  garage: GarageSave
  onClose: () => void
  onBuy: (def: VehicleDef) => void
  onSelect: (id: string) => void
  onUpgrade: (id: string, stat: 'engineLv' | 'handlingLv' | 'brakesLv') => void
  onPaint: (id: string, hex: string) => void
  onRepair: (id: string) => void
  onDriveNow: (def: VehicleDef) => void
  onFreeRide?: (def: VehicleDef) => void
  onOpenLivery?: (def: VehicleDef) => void
  onOpenModelManager?: (def: VehicleDef) => void
  onSetSpeed?: (vehicleId: string, speedKmh: number) => void
  onResetSpeed?: (vehicleId: string) => void
  onOpenLoans?: (vehicleId: string) => void
}) {
  const [filter, setFilter] = useState<'all' | VehicleCategory>('all')
  const [previewId, setPreviewId] = useState<string>(garage.selectedId)

  const filtered = useMemo(
    () => (filter === 'all' ? VEHICLE_CATALOG : VEHICLE_CATALOG.filter((v) => v.category === filter)),
    [filter],
  )
  const def = VEHICLE_CATALOG.find((v) => v.id === previewId) ?? VEHICLE_CATALOG[0]
  const owned = garage.owned.includes(def.id)
  const isSelected = garage.selectedId === def.id
  const state: VehicleState = garage.states[def.id] ?? DEFAULT_VEHICLE_STATE
  const stats = getVehicleStats(def, state)
  const defaultSpeedKmh = getDefaultVehicleSpeedKmh(def, state.engineLv)
  const effectiveSpeedKmh = getEffectiveVehicleSpeedKmh(def, state)
  const repairCost = Math.ceil(state.damage * 2)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 text-white">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-emerald-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-xl font-black text-amber-400">Showroom & Garage</h2>
            <p className="text-xs text-emerald-100/80">Browse, purchase, paint, upgrade & maintain your fleet</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-black/45 px-3 py-1.5 text-sm font-bold text-amber-300">
              Wallet ₹{wallet}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-bold hover:bg-white/20"
            >
              Close
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
          {/* Left list */}
          <div className="border-b border-white/10 p-3 md:col-span-4 md:border-b-0 md:border-r">
            <div className="mb-2 flex flex-wrap gap-1">
              {(['all', 'auto', 'bike', 'car', 'bus'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold uppercase ${
                    filter === cat ? 'bg-amber-400 text-black' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              {filtered.map((v) => {
                const vOwned = garage.owned.includes(v.id)
                const active = v.id === previewId
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setPreviewId(v.id)}
                    className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-amber-400 bg-emerald-900/90'
                        : 'border-white/10 bg-black/25 hover:bg-black/40'
                    }`}
                  >
                    <div>
                      <div className="font-bold">{v.name}</div>
                      <div className="text-[11px] text-emerald-100/75">{v.subtitle}</div>
                    </div>
                    <div className="text-right">
                      {vOwned ? (
                        <span className="rounded bg-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                          {garage.selectedId === v.id ? 'Active' : 'Owned'}
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-xs font-black text-amber-300">₹{v.price}</span>
                          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">Free Ride</span>
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Right 3D turntable & specs */}
          <div className="flex flex-col p-3 md:col-span-8">
            <div className="relative h-56 w-full overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-slate-800 to-emerald-950 md:h-64">
              <Canvas shadows dpr={[1, 1.5]} camera={{ position: [4.2, 2.5, 4.6], fov: 40 }}>
                <ambientLight intensity={0.75} />
                <directionalLight position={[5, 8, 5]} intensity={1.8} castShadow />
                <directionalLight position={[-4, 4, -4]} intensity={0.65} color="#b7d8ff" />
                <ShowroomEnv />
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
                  <circleGeometry args={[3.4, 36]} />
                  <meshStandardMaterial color="#1f2937" roughness={0.28} metalness={0.55} />
                </mesh>
                <Suspense fallback={null}>
                  <TurntableVehicle def={def} paintHex={state.paint} />
                </Suspense>
                <ContactShadows position={[0, 0.01, 0]} opacity={0.55} scale={9} blur={1.6} />
                <OrbitControls enablePan={false} minDistance={2.8} maxDistance={9} maxPolarAngle={Math.PI * 0.48} />
              </Canvas>
              <div className="pointer-events-none absolute left-3 top-2">
                <h3 className="text-lg font-black text-white drop-shadow">{def.name}</h3>
                <p className="text-xs text-amber-300">
                  {def.category.toUpperCase()} · {def.seats} Seats · Fare ×{def.fareMultiplier.toFixed(2)}
                </p>
              </div>
              {onOpenModelManager && (
                <button
                  type="button"
                  onClick={() => onOpenModelManager(def)}
                  className="absolute right-2.5 top-2.5 rounded-lg border border-amber-300/60 bg-black/70 px-2.5 py-1 text-[11px] font-black text-amber-300 backdrop-blur hover:bg-amber-400 hover:text-black"
                >
                  3D Model (.GLB)
                </button>
              )}
            </div>

            {/* Specs */}
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <StatBar label={`Top Speed (${Math.round(stats.top * 3.6)} km/h)`} pct={(stats.top / 35) * 100} color="bg-amber-400" />
              <StatBar label={`Acceleration`} pct={(stats.acc / 14) * 100} color="bg-emerald-400" />
              <StatBar label={`Handling`} pct={(stats.turn / 4.2) * 100} color="bg-sky-400" />
              <StatBar label={`Brakes`} pct={(stats.brake / 5.2) * 100} color="bg-rose-400" />
            </div>

            {/* Fuel Efficiency & Range (5× Multiplier) */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-black/30 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                  {FUEL_EFFICIENCY_MULTIPLIER}× FUEL EFFICIENCY
                </span>
                <span className="text-emerald-100/90">
                  Mileage: <b className="text-white">{getMetersPerFuelPct(def.category).toFixed(1)} m / 1%</b>
                </span>
              </div>
              <div className="text-emerald-100/90">
                Full Tank Range: <b className="text-amber-300">{getFullTankRangeKm(def.category).toFixed(1)} km</b>
                <span className="ml-1.5 text-[10px] text-emerald-200/70">
                  (was {getFullTankRangeKm(def.category, 1).toFixed(1)} km)
                </span>
              </div>
            </div>

            {/* Actions / Upgrades */}
            {owned ? (
              <div className="mt-3 space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['engineLv', 'Engine'],
                      ['handlingLv', 'Handling'],
                      ['brakesLv', 'Brakes'],
                    ] as const
                  ).map(([key, label]) => {
                    const lv = state[key]
                    const cost = UPGRADE_COST(lv)
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={lv >= 5 || wallet < cost}
                        onClick={() => onUpgrade(def.id, key)}
                        className="rounded-xl border border-white/15 bg-black/30 p-2 text-left transition hover:bg-black/45 disabled:opacity-45"
                      >
                        <div className="text-xs font-bold text-amber-300">
                          {label} Lv {lv}/5
                        </div>
                        <div className="text-[11px] text-emerald-100/80">
                          {lv >= 5 ? 'Maxed' : `Upgrade ₹${cost}`}
                        </div>
                      </button>
                    )
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/30 px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="mr-1 text-xs font-bold text-emerald-100">Paint:</span>
                    {PAINT_OPTIONS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        title={p.label}
                        onClick={() => onPaint(def.id, p.id === 'stock' ? 'stock' : p.hex)}
                        className={`h-6 w-6 rounded-full border-2 ${
                          (p.id === 'stock' && state.paint === 'stock') || state.paint === p.hex
                            ? 'border-amber-400 scale-110'
                            : 'border-white/40'
                        }`}
                        style={{ backgroundColor: p.id === 'stock' ? def.defaultColor : p.hex }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onOpenLivery && (
                      <button
                        type="button"
                        onClick={() => onOpenLivery(def)}
                        className="rounded-lg bg-sky-600/85 px-3 py-1 text-xs font-bold hover:bg-sky-500"
                      >
                        Livery & Decals
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={state.damage <= 0 || wallet < repairCost}
                      onClick={() => onRepair(def.id)}
                      className="rounded-lg bg-rose-700/80 px-3 py-1 text-xs font-bold hover:bg-rose-600 disabled:opacity-40"
                    >
                      {state.damage > 0 ? `Repair ${Math.round(state.damage)}% (₹${repairCost})` : 'Condition 100%'}
                    </button>
                  </div>
                </div>

                {onSetSpeed && (
                  <div className="rounded-xl border border-amber-400/25 bg-black/30 px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-amber-300">
                          Max Speed Cap: {effectiveSpeedKmh} km/h
                        </div>
                        <div className="text-[10px] text-emerald-100/70">
                          Factory default: {defaultSpeedKmh} km/h · Applied live in driving physics
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSetSpeed(def.id, clampVehicleSpeedKmh(effectiveSpeedKmh - 5))}
                          className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
                        >
                          −5
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetSpeed(def.id, clampVehicleSpeedKmh(effectiveSpeedKmh + 5))}
                          className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
                        >
                          +5
                        </button>
                        {onResetSpeed && (
                          <button
                            type="button"
                            onClick={() => onResetSpeed(def.id)}
                            disabled={state.maxSpeedKmh === undefined}
                            className="rounded-lg bg-emerald-700/70 px-2.5 py-1 text-[11px] font-bold hover:bg-emerald-600 disabled:opacity-40"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={MIN_VEHICLE_SPEED_KMH}
                      max={MAX_VEHICLE_SPEED_KMH}
                      step={1}
                      value={effectiveSpeedKmh}
                      onChange={(e) => onSetSpeed(def.id, clampVehicleSpeedKmh(Number(e.target.value)))}
                      className="mt-2 h-2 w-full accent-amber-400"
                    />
                    <div className="mt-0.5 flex justify-between text-[10px] text-emerald-100/60">
                      <span>{MIN_VEHICLE_SPEED_KMH} km/h</span>
                      <span>{MAX_VEHICLE_SPEED_KMH} km/h</span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(def.id)}
                    className={`rounded-xl py-2.5 text-sm font-bold ${
                      isSelected ? 'bg-emerald-700 text-white' : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {isSelected ? 'Selected in Garage' : 'Select Vehicle'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(def.id)
                      onDriveNow(def)
                    }}
                    className="rounded-xl bg-amber-400 py-2.5 text-sm font-black text-black hover:bg-amber-300"
                  >
                    Drive Now
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/35 p-3">
                <div>
                  <div className="text-lg font-black text-amber-300">Career Price: ₹{def.price}</div>
                  <div className="text-xs text-emerald-100/80">
                    {wallet >= def.price
                      ? 'Pay cash, finance with a monthly EMI loan, or test in Free Ride!'
                      : `Finance with Loan (EMI), test in Free Ride, or earn ₹${def.price - wallet} more.`}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {onFreeRide && (
                    <button
                      type="button"
                      onClick={() => onFreeRide(def)}
                      className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-black text-black hover:bg-cyan-300"
                    >
                      Free Ride (Free)
                    </button>
                  )}
                  {onOpenLoans && (
                    <button
                      type="button"
                      onClick={() => onOpenLoans(def.id)}
                      className="rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2.5 text-sm font-black text-amber-200 hover:bg-amber-500/35"
                    >
                      Buy with Loan (EMI)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={wallet < def.price}
                    onClick={() => onBuy(def)}
                    className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-black hover:bg-amber-300 disabled:opacity-40"
                  >
                    Buy Cash
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
