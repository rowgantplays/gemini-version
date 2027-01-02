/**
 * Real GLB AI-Driven Cab Service Fleet Renderer
 *
 * Renders every hired & assigned player cab on existing Bengaluru OSM roads
 * using real GLB vehicles (`/models/auto.glb`, `/models/auto2.glb`, `/models/taxi.glb`,
 * `/models/vehicles/*.glb`) plus real GLB seated drivers & passengers from
 * `npcCharacterLibrary.ts`. Distance-culled beyond 220m for smooth mobile FPS.
 */

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group } from 'three'
import { getVehicleDef } from '../../catalog'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import {
  getDriverProfile,
  stepAiCabFleet,
  type AiCabDriverState,
  type AiCabSaveState,
  type AiCabTripCompletedEvent,
} from '../modules/aiCabService'
import { useExternalGarageRig } from '../modules/externalGarageVehicles'
import {
  getSeatedNpcDef,
  instantiateNpcRig,
  loadNpcTemplate,
  SEATED_CIVILIAN_NPC_IDS,
  updateNpcRigSeatedPose,
  type NpcCharacterTemplate,
  type NpcRigInstance,
} from '../modules/npcCharacterLibrary'
import { osmWorld } from '../modules/osmWorldState'

function resolveCabGlbUrl(vehicleId: string): { url: string; lengthM: number; label: string; isAuto: boolean } {
  const def = getVehicleDef(vehicleId)
  if (def.extGlbUrl) {
    return { url: def.extGlbUrl, lengthM: def.length, label: def.name, isAuto: def.category === 'auto' }
  }
  if (vehicleId === 'auto2') {
    return { url: '/models/auto2.glb', lengthM: def.length, label: def.name, isAuto: true }
  }
  if (vehicleId === 'auto') {
    return { url: '/models/auto.glb', lengthM: def.length, label: def.name, isAuto: true }
  }
  return { url: '/models/taxi.glb', lengthM: def.length, label: def.name, isAuto: false }
}

function AiCabUnit({
  driver,
  driverStateRef,
  civilianTpls,
  elapsedRef,
}: {
  driver: AiCabDriverState
  driverStateRef: MutableRefObject<AiCabSaveState>
  civilianTpls: Array<NpcCharacterTemplate | null>
  elapsedRef: MutableRefObject<number>
}) {
  const vehicleId = driver.assignedVehicleId!
  const spec = useMemo(() => resolveCabGlbUrl(vehicleId), [vehicleId])
  const { rig } = useExternalGarageRig(spec.url, spec.lengthM, spec.label)
  const rootRef = useRef<Group>(null)
  const drvHostRef = useRef<Group>(null)
  const paxHostRef = useRef<Group>(null)
  const drvRigRef = useRef<NpcRigInstance | null>(null)
  const paxRigRef = useRef<NpcRigInstance | null>(null)
  const profile = useMemo(() => getDriverProfile(driver.driverId), [driver.driverId])

  useEffect(() => {
    const drvHost = drvHostRef.current
    const paxHost = paxHostRef.current
    if (!drvHost || !paxHost || !civilianTpls.some(Boolean)) return

    const drvSeed = profile?.npcModelSeed ?? 0
    const drvDef = getSeatedNpcDef(drvSeed, false)
    const paxDef = getSeatedNpcDef(drvSeed + 1, false, drvDef.id)
    const drvTpl = civilianTpls.find((t) => t?.def.id === drvDef.id) ?? civilianTpls.find(Boolean) ?? null
    const paxTpl = civilianTpls.find((t) => t?.def.id === paxDef.id) ?? civilianTpls.find(Boolean) ?? null

    const dInst = drvTpl ? instantiateNpcRig(drvTpl, drvSeed % 3) : null
    const pInst = paxTpl ? instantiateNpcRig(paxTpl, (drvSeed + 1) % 3) : null
    if (dInst) {
      dInst.root.scale.setScalar(0.84)
      drvHost.add(dInst.root)
      drvRigRef.current = dInst
    }
    if (pInst) {
      pInst.root.scale.setScalar(0.84)
      paxHost.add(pInst.root)
      paxRigRef.current = pInst
    }
    return () => {
      if (dInst) {
        drvHost.remove(dInst.root)
        dInst.dispose()
      }
      if (pInst) {
        paxHost.remove(pInst.root)
        pInst.dispose()
      }
      drvRigRef.current = null
      paxRigRef.current = null
    }
  }, [civilianTpls, profile])

  // Realistic cabin seat offsets for autos vs cars
  const drvOffset: [number, number, number] = spec.isAuto ? [0, 0.24, 0.34] : [-0.36, 0.14, 0.18]
  const paxOffset: [number, number, number] = spec.isAuto ? [0, 0.24, -0.52] : [0.36, 0.14, -0.56]

  useFrame(() => {
    const live = driverStateRef.current.drivers.find((d) => d.driverId === driver.driverId)
    const grp = rootRef.current
    if (!live || !grp) return

    const dist = Math.hypot(live.x - osmWorld.playerX, live.z - osmWorld.playerZ)
    const visible = dist < 220
    grp.visible = visible
    if (!visible) return

    const y = getKarnatakaSurfaceY(live.x, live.z)
    grp.position.set(live.x, y, live.z)
    grp.rotation.set(0, live.yaw, 0)

    const elapsed = elapsedRef.current
    if (drvRigRef.current) {
      updateNpcRigSeatedPose(drvRigRef.current, {
        role: 'driver',
        isBike: false,
        steerAngle: 0,
        legSpread: 0.14,
        torsoLean: 0.04,
        elapsed,
        seed: (profile?.npcModelSeed ?? 1) + 0.3,
        speedMps: live.speed,
      })
    }
    const showPax = live.status === 'to_dropoff' || live.status === 'onboarding'
    if (paxHostRef.current) paxHostRef.current.visible = showPax
    if (paxRigRef.current && showPax) {
      updateNpcRigSeatedPose(paxRigRef.current, {
        role: 'passenger',
        isBike: false,
        steerAngle: 0,
        legSpread: 0.11,
        torsoLean: 0.0,
        elapsed,
        seed: (profile?.npcModelSeed ?? 1) + 2.1,
        speedMps: live.speed,
      })
    }
  })

  if (!rig) return null
  return (
    <group ref={rootRef} name={`ai_cab_${driver.driverId}`}>
      {rig.bodyParts.map((part, i) => (
        <mesh key={`acb-${i}`} geometry={part.geo} material={part.mat} castShadow receiveShadow />
      ))}
      <group ref={drvHostRef} position={drvOffset} />
      <group ref={paxHostRef} position={paxOffset} visible={false} />
      {/* Subtle amber taxi roof beacon indicating active hired cab */}
      <mesh position={[0, spec.isAuto ? 1.98 : 1.56, 0.05]}>
        <boxGeometry args={[0.38, 0.11, 0.16]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
    </group>
  )
}

export function AiCabFleetLayer({
  fleetStateRef,
  renderVersion,
  paused = false,
  onTripCompleted,
  onSnapshotDirty,
}: {
  fleetStateRef: MutableRefObject<AiCabSaveState>
  renderVersion: number
  paused?: boolean
  onTripCompleted?: (ev: AiCabTripCompletedEvent) => void
  onSnapshotDirty?: () => void
}) {
  const [civilianTpls, setCivilianTpls] = useState<Array<NpcCharacterTemplate | null>>([])
  const elapsedRef = useRef(0)
  const syncTimerRef = useRef(0)
  const cbRef = useRef(onTripCompleted)
  cbRef.current = onTripCompleted
  const dirtyCbRef = useRef(onSnapshotDirty)
  dirtyCbRef.current = onSnapshotDirty

  useEffect(() => {
    let cancelled = false
    Promise.all(
      SEATED_CIVILIAN_NPC_IDS.map((id) => {
        const def = getSeatedNpcDef(SEATED_CIVILIAN_NPC_IDS.indexOf(id), false)
        return loadNpcTemplate(def)
      }),
    ).then((list) => {
      if (!cancelled) setCivilianTpls(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useFrame((_, raw) => {
    if (paused) return
    const dt = Math.min(raw, 0.05)
    elapsedRef.current += dt
    const dirty = stepAiCabFleet(fleetStateRef.current, dt, elapsedRef.current, (ev) => {
      cbRef.current?.(ev)
    })
    syncTimerRef.current += dt
    if (dirty || syncTimerRef.current > 1.5) {
      syncTimerRef.current = 0
      dirtyCbRef.current?.()
    }
  })

  // Render strictly unique hired drivers with assigned vehicles (zero duplicates!)
  const activeDrivers = useMemo(() => {
    const seen = new Set<string>()
    const seenVeh = new Set<string>()
    return fleetStateRef.current.drivers.filter((d) => {
      if (!d.assignedVehicleId || d.paused) return false
      if (seen.has(d.driverId) || seenVeh.has(d.assignedVehicleId)) return false
      seen.add(d.driverId)
      seenVeh.add(d.assignedVehicleId)
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderVersion])

  return (
    <group name="ai_cab_fleet_layer">
      {activeDrivers.map((d) => (
        <AiCabUnit
          key={`${d.driverId}-${d.assignedVehicleId}`}
          driver={d}
          driverStateRef={fleetStateRef}
          civilianTpls={civilianTpls}
          elapsedRef={elapsedRef}
        />
      ))}
    </group>
  )
}
