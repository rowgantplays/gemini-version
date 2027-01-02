import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import type { SeatSlot } from '../modules/vehicleOccupants'
import {
  getLoadedNpcTemplate,
  getSeatedNpcDef,
  instantiateNpcRig,
  loadNpcTemplate,
  updateNpcRigPose,
  updateNpcRigSeatedPose,
  type NpcAnimParams,
  type NpcCharacterDef,
  type NpcRigInstance,
} from '../modules/npcCharacterLibrary'

/**
 * Shared real GLB seated driver / passenger rig for AI traffic and player vehicles.
 * Zero procedural boxes or humanModels primitives — uses cached GPU-shared GLB SkinnedMeshes.
 */
export function GlbSeatedOccupant({
  seat,
  seed,
  isPolice = false,
  isBike = false,
  steerAngle = 0,
  excludeNpcId,
  npcDefOverride,
  visible = true,
  visibleRef,
  variantIndex,
  onReady,
}: {
  seat: SeatSlot
  seed: number
  isPolice?: boolean
  isBike?: boolean
  steerAngle?: number
  excludeNpcId?: string
  npcDefOverride?: NpcCharacterDef
  visible?: boolean
  visibleRef?: { current: boolean }
  variantIndex?: number
  onReady?: (rig: NpcRigInstance | null) => void
}) {
  const def = useMemo(
    () => npcDefOverride ?? getSeatedNpcDef(seed, isPolice, excludeNpcId),
    [npcDefOverride, seed, isPolice, excludeNpcId],
  )
  const hostRef = useRef<Group>(null)
  const rigRef = useRef<NpcRigInstance | null>(null)
  const [readyTpl, setReadyTpl] = useState(() => getLoadedNpcTemplate(def.id))

  useEffect(() => {
    const cached = getLoadedNpcTemplate(def.id)
    if (cached) {
      setReadyTpl(cached)
      return
    }
    let alive = true
    loadNpcTemplate(def).then((tpl) => {
      if (alive && tpl) setReadyTpl(tpl)
    })
    return () => {
      alive = false
    }
  }, [def])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !readyTpl || readyTpl.def.id !== def.id) return
    const vIdx = variantIndex ?? Math.abs(Math.floor(seed * 7)) % 3
    const rig = instantiateNpcRig(readyTpl, vIdx)
    // Scale relative to raw template height so pelvis lands flush on seat.seatY
    const s = seat.scale * (def.baseScale > 0 ? def.baseScale : 0.9)
    rig.root.scale.setScalar(s)
    rig.root.position.set(0, -readyTpl.hipY * s, 0)
    // Apply immediate initial seated pose so frame 0 never shows T-pose or standing legs
    updateNpcRigSeatedPose(rig, {
      role: seat.role,
      isBike,
      steerAngle,
      legSpread: seat.legSpread,
      torsoLean: seat.torsoLean,
      elapsed: seed * 0.37,
      seed,
      speedMps: 0,
    })
    host.add(rig.root)
    rigRef.current = rig
    onReady?.(rig)
    return () => {
      rigRef.current = null
      onReady?.(null)
      host.remove(rig.root)
      rig.dispose()
    }
  }, [readyTpl, def, seat.scale, seat.role, seat.legSpread, seat.torsoLean, isBike, steerAngle, seed, variantIndex, onReady])

  useFrame((state) => {
    const host = hostRef.current
    const rig = rigRef.current
    if (!host) return
    const isVis = visibleRef ? visibleRef.current : visible
    host.visible = isVis
    if (!isVis || !rig) return
    // Skip expensive SkinnedMesh bone math for hidden AI cars or vehicles beyond 75m
    if (host.parent && !host.parent.visible) return
    const pWorld = host.parent?.position
    if (pWorld && state.camera) {
      const dx = pWorld.x - state.camera.position.x
      const dz = pWorld.z - state.camera.position.z
      if (dx * dx + dz * dz > 75 * 75) return
    }
    updateNpcRigSeatedPose(rig, {
      role: seat.role,
      isBike,
      steerAngle,
      legSpread: seat.legSpread,
      torsoLean: seat.torsoLean,
      elapsed: state.clock.elapsedTime,
      seed,
      speedMps: 5,
    })
  })

  return <group ref={hostRef} position={[seat.x, seat.seatY, seat.z]} visible={visible} />
}

const _tmpWalkAnim: NpcAnimParams = {
  state: 'standing',
  speed: 0,
  phase: 0,
  turnRate: 0,
  elapsed: 0,
  seed: 0,
  moveBlend: 0,
  runBlend: 0,
  talkBlend: 0,
}

/**
 * Shared real GLB passenger actor for pickup waiting (waving/idle),
 * door boarding, and drop-off exit walking in drive.tsx.
 */
export function GlbPassengerActor({
  npcDef,
  scale = 1,
  variantIndex = 0,
  groupRef,
  animRef,
}: {
  npcDef: NpcCharacterDef
  scale?: number
  variantIndex?: number
  groupRef: React.RefObject<Group | null>
  animRef: React.MutableRefObject<{ mode: 'hidden' | 'waiting' | 'walking'; phase: number; seed: number }>
}) {
  const innerRef = useRef<Group>(null)
  const rigRef = useRef<NpcRigInstance | null>(null)
  const [readyTpl, setReadyTpl] = useState(() => getLoadedNpcTemplate(npcDef.id))

  useEffect(() => {
    const cached = getLoadedNpcTemplate(npcDef.id)
    if (cached) {
      setReadyTpl(cached)
      return
    }
    let alive = true
    loadNpcTemplate(npcDef).then((tpl) => {
      if (alive && tpl) setReadyTpl(tpl)
    })
    return () => {
      alive = false
    }
  }, [npcDef])

  useEffect(() => {
    const inner = innerRef.current
    if (!inner || !readyTpl || readyTpl.def.id !== npcDef.id) return
    const rig = instantiateNpcRig(readyTpl, variantIndex)
    rig.root.scale.setScalar(scale * npcDef.baseScale)
    inner.add(rig.root)
    rigRef.current = rig
    return () => {
      rigRef.current = null
      inner.remove(rig.root)
      rig.dispose()
    }
  }, [readyTpl, npcDef, scale, variantIndex])

  useFrame((state) => {
    const rig = rigRef.current
    const grp = groupRef.current
    if (!rig || !grp || !grp.visible) return
    const a = animRef.current
    if (a.mode === 'hidden') return
    _tmpWalkAnim.elapsed = state.clock.elapsedTime
    _tmpWalkAnim.seed = a.seed
    _tmpWalkAnim.phase = a.phase
    _tmpWalkAnim.turnRate = 0
    if (a.mode === 'walking') {
      _tmpWalkAnim.state = 'walking'
      _tmpWalkAnim.speed = 1.4
      _tmpWalkAnim.moveBlend = 1
      _tmpWalkAnim.runBlend = 0
      _tmpWalkAnim.talkBlend = 0
    } else {
      _tmpWalkAnim.state = 'standing'
      _tmpWalkAnim.speed = 0
      _tmpWalkAnim.moveBlend = 0
      _tmpWalkAnim.runBlend = 0
      _tmpWalkAnim.talkBlend = 1 // friendly waiting wave/gesture at pickup curb
    }
    updateNpcRigPose(rig, _tmpWalkAnim)
  })

  return (
    <group ref={groupRef} visible={false}>
      <group ref={innerRef} />
    </group>
  )
}
