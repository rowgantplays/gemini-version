import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Group, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { VehicleDef } from '../../catalog'
import { useVehicleKit } from '../../kit'
import { createScooterRig } from '../../vehicleModels'
import { getBakedWheelMounts, buildSpinningWheelGroup, disposeWheelGroupGeometries } from '../../wheelAssets'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import { getExternalGarageWheelMounts, useExternalGarageRig } from '../modules/externalGarageVehicles'
import { useExternalVehicleModel } from '../modules/useExternalVehicleModel'

const GLB_NAME_MAP: Record<NonNullable<VehicleDef['glbKey']>, string> = {
  auto: 'Auto Rickshaw',
  modern: 'Modern Sedan',
  city: 'City Bus',
  sleeper: 'Sleeper Bus',
}

/**
 * Renders the EXACT real GLB model of the player's parked (exited) or hijacked vehicle.
 * Permanently eliminates the placeholder `<boxGeometry>` bug when exiting a vehicle.
 * Preserves position, heading, paint tint, materials, textures, and wheel caps.
 */
export function ParkedVehicleMesh({
  vehicleDef,
  paint = 'stock',
  position,
  yaw,
  showMarker = true,
}: {
  vehicleDef: VehicleDef
  paint?: string
  position: [number, number]
  yaw: number
  showMarker?: boolean
}) {
  const glbFleet = useVehicleKit()
  const extGarage = useExternalGarageRig(vehicleDef.extGlbUrl, vehicleDef.length, vehicleDef.name)
  const extAuto2 = useExternalVehicleModel(vehicleDef.id === 'auto2' ? 'auto2' : '__none__', vehicleDef)
  const useAuto2Glb = vehicleDef.id === 'auto2' && extAuto2.status === 'ready' && !!extAuto2.rig

  const scootRig = useMemo(
    () =>
      vehicleDef.customKey === 'scooter'
        ? createScooterRig(paint === 'stock' ? vehicleDef.defaultColor : paint, '#334155', 'Parked Scooter')
        : null,
    [vehicleDef.customKey, vehicleDef.defaultColor, paint],
  )

  const activeRig = useMemo(() => {
    if (vehicleDef.extGlbUrl && extGarage.rig) return extGarage.rig
    if (vehicleDef.customKey === 'scooter' && scootRig) return scootRig
    const targetName = GLB_NAME_MAP[vehicleDef.glbKey ?? 'auto']
    return glbFleet.find((r) => r.name === targetName) ?? null
  }, [vehicleDef, extGarage.rig, glbFleet, scootRig])

  const bodyMat = useMemo(() => {
    if (!activeRig?.bodyParts[0]) return null
    const base = activeRig.bodyParts[0].mat.clone()
    if (base instanceof MeshStandardMaterial) {
      base.roughness = Math.min(base.roughness, 0.34)
      base.metalness = Math.max(base.metalness, 0.16)
      if (base instanceof MeshPhysicalMaterial) {
        base.clearcoat = 0.65
        base.clearcoatRoughness = 0.18
      }
      if ((vehicleDef.glbKey || vehicleDef.extGlbUrl) && paint !== 'stock') {
        base.color = new Color(paint).lerp(new Color('#ffffff'), 0.28)
      }
    }
    return base
  }, [activeRig, vehicleDef.glbKey, vehicleDef.extGlbUrl, paint])

  useEffect(() => {
    return () => {
      bodyMat?.dispose()
    }
  }, [bodyMat])

  const wheelMounts = useMemo(() => {
    if (!activeRig || activeRig.wheels.length > 0 || useAuto2Glb) return null
    if (vehicleDef.extGlbUrl && extGarage.rig) return getExternalGarageWheelMounts(vehicleDef)
    if (vehicleDef.glbKey) return getBakedWheelMounts(vehicleDef.glbKey)
    return null
  }, [activeRig, useAuto2Glb, vehicleDef, extGarage.rig])

  const wheelMeshes = useMemo(() => {
    if (!wheelMounts) return null
    return wheelMounts.map((bm) =>
      buildSpinningWheelGroup(bm.radius, bm.width, bm.side, vehicleDef.category, bm.flushCap),
    )
  }, [wheelMounts, vehicleDef.category])

  useEffect(() => {
    return () => {
      wheelMeshes?.forEach((wm) => disposeWheelGroupGeometries(wm))
    }
  }, [wheelMeshes])

  const markerRef = useRef<Group>(null)
  useFrame((state) => {
    if (markerRef.current) {
      markerRef.current.rotation.y = state.clock.elapsedTime * 1.8
      markerRef.current.position.y = vehicleDef.height + 0.95 + Math.sin(state.clock.elapsedTime * 3.2) * 0.14
    }
  })

  const groundY = getKarnatakaSurfaceY(position[0], position[1])

  // Do NOT fall back to a box mesh while a lazy external GLB finishes loading.
  if (!useAuto2Glb && vehicleDef.extGlbUrl && !extGarage.rig) return null
  if (!useAuto2Glb && !activeRig) return null

  return (
    <group name={`parked_vehicle_${vehicleDef.id}`} position={[position[0], groundY, position[1]]} rotation={[0, yaw, 0]}>
      {useAuto2Glb && extAuto2.rig ? (
        <primitive object={extAuto2.rig.root} />
      ) : (
        activeRig && (
          <>
            {activeRig.bodyParts.map((part, idx) => (
              <mesh
                key={`pb-${idx}`}
                geometry={part.geo}
                material={idx === 0 && bodyMat ? bodyMat : part.mat}
                castShadow
                receiveShadow
              />
            ))}
            {activeRig.wheels.map((w, idx) => (
              <mesh key={`pw-${idx}`} geometry={w.geo} material={w.mat} position={w.offset} castShadow receiveShadow />
            ))}
            {wheelMounts &&
              wheelMeshes &&
              wheelMounts.map((bm, idx) => (
                <group key={`pbm-${idx}`} position={[bm.ox, bm.oy, bm.oz]}>
                  <primitive object={wheelMeshes[idx]} />
                </group>
              ))}
          </>
        )
      )}

      {/* Subtle overhead diamond marker so player can spot their parked vehicle from down the street */}
      {showMarker && (
        <group ref={markerRef} position={[0, vehicleDef.height + 0.95, 0]} raycast={() => null}>
          <mesh>
            <octahedronGeometry args={[0.28, 0]} />
            <meshBasicMaterial color="#facc15" />
          </mesh>
        </group>
      )}
    </group>
  )
}
