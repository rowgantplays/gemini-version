/**
 * Real GLB Police NPCs, Patrol/Pursuit Vehicles & 5-Star Wanted AI Layer
 *
 * Uses strictly real GLB assets installed in `/public/models/`:
 * - `/models/npcs/indian-police-officer.glb`
 * - `/models/npcs/indian-female-police-officer.glb`
 * - `/models/vehicles/indian-police-car.glb`
 * - `/models/vehicles/police-motorcycle.glb`
 *
 * Runs inside the existing single R3F `<Canvas>` & animation loop with
 * distance-based culling so Android FPS stays smooth.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { getVehicleDef } from '../../catalog'
import { getKarnatakaSurfaceY } from '../../karnatakaWorld'
import { buildSpinningWheelGroup, disposeWheelGroupGeometries } from '../../wheelAssets'
import { soundEngine } from '../../audio'
import {
  getExternalGarageWheelMounts,
  useExternalGarageRig,
} from '../modules/externalGarageVehicles'
import {
  instantiateNpcRig,
  loadNpcTemplate,
  NPC_BONE_R_ARM,
  NPC_CHARACTER_DEFS,
  updateNpcRigPose,
  type NpcAnimParams,
  type NpcCharacterTemplate,
  type NpcRigInstance,
} from '../modules/npcCharacterLibrary'
import {
  emitPoliceOffence,
  getPoliceResponseConfig,
  OFFENCE_CONFIG,
  POLICE_ASSET_URLS,
  POLICE_NPC_IDS,
  policeRuntime,
  subscribePoliceOffences,
  type WantedPhase,
  type WantedSnapshot,
} from '../modules/policeWantedSystem'
import {
  queueHitFx,
  queuePlayerDamage,
  removeHealthBar,
  trafficBus,
  upsertHealthBar,
  type PoliceHitTarget,
} from '../modules/trafficBus'
import { osmWorld } from '../modules/osmWorldState'
import { emitElimination, emitKillFeedEvent } from '../modules/killFeed'
import { getStableOfficerName } from '../modules/npcNames'

interface PoliceVehicleEntity {
  id: string
  isBike: boolean
  active: boolean
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  steerAngle: number
  wheelSpin: number
  hp: number
  stoppedNearPlayerSec: number
  dismounted: boolean
}

interface PoliceOfficerEntity {
  id: string
  templateIdx: 0 | 1
  active: boolean
  isTrafficPost: boolean
  homeX: number
  homeZ: number
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  phase: number
  hp: number
  respawnTimer: number
  lastHitAt: number
  hitFlashTimer: number
  attackCooldown: number
  /** 0..1 active baton swing animation progress; 0 when idle. */
  swingProgress: number
  swingActive: boolean
  swingHitApplied: boolean
  /** Aim telegraph timer before 4★+ firearm discharges. */
  aimTimer: number
  /** Recoil kick & muzzle flash timer (4★+ only). */
  shootKick: number
  muzzleFlashTimer: number
}

interface OfficerWeaponRefs {
  baton: Group
  gun: Group
  flash: Mesh
}

const MAX_POLICE_VEHICLES = 5
const MAX_POLICE_OFFICERS = 6

const _polTmpStart = new Vector3()
const _polTmpEnd = new Vector3()
const _polTmpMid = new Vector3()
const _polTmpDir = new Vector3()
const _polTmpQuat = new Quaternion()
const _polUp = new Vector3(0, 1, 0)

function createPoliceBatonMesh(): Group {
  const g = new Group()
  // Authentic Indian police lathi: warm hardwood shaft + dark rubber grip + brass end cap
  const shaft = new Mesh(
    new CylinderGeometry(0.022, 0.027, 0.68, 8),
    new MeshStandardMaterial({ color: 0x6b4423, roughness: 0.65, metalness: 0.08 }),
  )
  shaft.position.set(0, -0.34, 0.24)
  shaft.rotation.x = Math.PI * 0.42
  g.add(shaft)
  const grip = new Mesh(
    new CylinderGeometry(0.028, 0.03, 0.16, 8),
    new MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.88, metalness: 0.05 }),
  )
  grip.position.set(0, -0.18, 0.04)
  grip.rotation.x = Math.PI * 0.42
  g.add(grip)
  const cap = new Mesh(
    new CylinderGeometry(0.029, 0.029, 0.03, 8),
    new MeshStandardMaterial({ color: 0xd4a03a, roughness: 0.35, metalness: 0.72 }),
  )
  cap.position.set(0, -0.51, 0.45)
  cap.rotation.x = Math.PI * 0.42
  g.add(cap)
  return g
}

function createPoliceFirearmMesh(): { group: Group; flash: Mesh } {
  const group = new Group()
  const metal = new MeshStandardMaterial({ color: 0x20242a, roughness: 0.42, metalness: 0.68 })
  const stock = new MeshStandardMaterial({ color: 0x2e3138, roughness: 0.65, metalness: 0.22 })
  const body = new Mesh(new BoxGeometry(0.055, 0.085, 0.36), metal)
  body.position.set(0, -0.18, 0.18)
  group.add(body)
  const barrel = new Mesh(new CylinderGeometry(0.014, 0.016, 0.22, 6), metal)
  barrel.rotation.x = Math.PI * 0.5
  barrel.position.set(0, -0.16, 0.42)
  group.add(barrel)
  const grip = new Mesh(new BoxGeometry(0.045, 0.13, 0.065), stock)
  grip.position.set(0, -0.25, 0.04)
  grip.rotation.x = 0.25
  group.add(grip)
  const flash = new Mesh(
    new SphereGeometry(0.09, 6, 6),
    new MeshBasicMaterial({ color: 0xffd56a, transparent: true, opacity: 0.92 }),
  )
  flash.position.set(0, -0.16, 0.55)
  flash.visible = false
  group.add(flash)
  group.visible = false
  return { group, flash }
}

const _animTmp: NpcAnimParams = {
  state: 'standing',
  speed: 0,
  phase: 0,
  turnRate: 0,
  elapsed: 0,
  seed: 1,
  moveBlend: 0,
  runBlend: 0,
  talkBlend: 0,
}

function wrapAngle(a: number): number {
  let r = a
  while (r > Math.PI) r -= Math.PI * 2
  while (r < -Math.PI) r += Math.PI * 2
  return r
}

function spawnAroundPlayer(px: number, pz: number, minR: number, maxR: number, seed: number): [number, number] {
  const angle = seed * 1.618 * Math.PI * 2 + Math.random() * 0.9
  const dist = minR + Math.random() * (maxR - minR)
  return [px + Math.sin(angle) * dist, pz + Math.cos(angle) * dist]
}

export function PoliceWantedLayer({
  wantedStars,
  onWantedStarsChange,
  onSnapshot,
  onBusted,
  onEvaded,
  playerOnFoot,
  paused = false,
}: {
  wantedStars: number
  onWantedStarsChange: (next: number) => void
  onSnapshot?: (snap: WantedSnapshot) => void
  onBusted?: (fine: number) => void
  onEvaded?: () => void
  playerOnFoot: boolean
  paused?: boolean
}) {
  const carDef = useMemo(() => getVehicleDef('ext-police-car'), [])
  const bikeDef = useMemo(() => getVehicleDef('ext-police-bike'), [])
  const carRig = useExternalGarageRig(POLICE_ASSET_URLS.policeCar, carDef.length, carDef.name)
  const bikeRig = useExternalGarageRig(POLICE_ASSET_URLS.policeBike, bikeDef.length, bikeDef.name)

  const carWheelMounts = useMemo(() => getExternalGarageWheelMounts(carDef) ?? [], [carDef])
  const bikeWheelMounts = useMemo(() => getExternalGarageWheelMounts(bikeDef) ?? [], [bikeDef])

  const [officerTpls, setOfficerTpls] = useState<[NpcCharacterTemplate | null, NpcCharacterTemplate | null]>([null, null])

  useEffect(() => {
    let cancelled = false
    const maleDef = NPC_CHARACTER_DEFS.find((d) => d.id === POLICE_NPC_IDS[0])
    const femaleDef = NPC_CHARACTER_DEFS.find((d) => d.id === POLICE_NPC_IDS[1])
    Promise.all([
      maleDef ? loadNpcTemplate(maleDef) : Promise.resolve(null),
      femaleDef ? loadNpcTemplate(femaleDef) : Promise.resolve(null),
    ]).then(([m, f]) => {
      if (!cancelled) setOfficerTpls([m, f])
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Build shared wheel meshes once per vehicle slot
  const vehicleWheelMeshes = useMemo(() => {
    return Array.from({ length: MAX_POLICE_VEHICLES }, (_, i) => {
      const isBike = i % 2 === 1 && i <= 3
      const mounts = isBike ? bikeWheelMounts : carWheelMounts
      const cat = isBike ? 'bike' : 'car'
      return mounts.map((bm) => buildSpinningWheelGroup(bm.radius, bm.width, bm.side, cat, bm.flushCap))
    })
  }, [bikeWheelMounts, carWheelMounts])

  useEffect(() => {
    return () => {
      vehicleWheelMeshes.forEach((arr) => arr.forEach((g) => disposeWheelGroupGeometries(g)))
    }
  }, [vehicleWheelMeshes])

  const vehRefs = useRef<(Group | null)[]>([])
  const vehSteerRefs = useRef<Array<(Group | null)[]>>([])
  const vehSpinRefs = useRef<Array<(Group | null)[]>>([])
  const vehRedMatRefs = useRef<(MeshBasicMaterial | null)[]>([])
  const vehBlueMatRefs = useRef<(MeshBasicMaterial | null)[]>([])
  const officerHostsRef = useRef<(Group | null)[]>([])
  const officerRigsRef = useRef<(NpcRigInstance | null)[]>([])
  const officerWeaponsRef = useRef<(OfficerWeaponRefs | null)[]>([])
  const polTracerRefs = useRef<(Mesh | null)[]>([])
  const polTracerTimersRef = useRef<number[]>(Array.from({ length: MAX_POLICE_OFFICERS }, () => 0))

  // Instantiate real GLB officer skeletons + attach baton & 4★+ firearm meshes to right arm bone
  useEffect(() => {
    if (!officerTpls[0] && !officerTpls[1]) return
    const next: (NpcRigInstance | null)[] = []
    const weapons: (OfficerWeaponRefs | null)[] = []
    for (let i = 0; i < MAX_POLICE_OFFICERS; i++) {
      const tpl = officerTpls[i % 2] ?? officerTpls[0] ?? officerTpls[1]
      const host = officerHostsRef.current[i]
      if (!tpl || !host) {
        next.push(null)
        weapons.push(null)
        continue
      }
      const inst = instantiateNpcRig(tpl, i % 3)
      const rArm = inst.bones[NPC_BONE_R_ARM]
      if (rArm) {
        const baton = createPoliceBatonMesh()
        const { group: gun, flash } = createPoliceFirearmMesh()
        baton.position.set(0.02, -0.34, 0.04)
        gun.position.set(0.02, -0.34, 0.06)
        rArm.add(baton)
        rArm.add(gun)
        weapons.push({ baton, gun, flash })
      } else {
        weapons.push(null)
      }
      host.add(inst.root)
      next.push(inst)
    }
    officerRigsRef.current = next
    officerWeaponsRef.current = weapons
    return () => {
      next.forEach((rig, i) => {
        if (rig) {
          officerHostsRef.current[i]?.remove(rig.root)
          rig.dispose()
        }
      })
      officerRigsRef.current = []
      officerWeaponsRef.current = []
    }
  }, [officerTpls])

  const vehiclesRef = useRef<PoliceVehicleEntity[]>(
    Array.from({ length: MAX_POLICE_VEHICLES }, (_, i) => ({
      id: `pol_veh_${i}`,
      isBike: i % 2 === 1 && i <= 3,
      active: false,
      x: 0,
      y: 0,
      z: -900,
      yaw: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      hp: 160,
      stoppedNearPlayerSec: 0,
      dismounted: false,
    })),
  )

  const officersRef = useRef<PoliceOfficerEntity[]>(
    Array.from({ length: MAX_POLICE_OFFICERS }, (_, i) => ({
      id: `pol_off_${i}`,
      templateIdx: (i % 2) as 0 | 1,
      active: i < 2, // 2 standing traffic/patrol police present even at 0★
      isTrafficPost: i < 2,
      homeX: i === 0 ? 18 : -16,
      homeZ: i === 0 ? 14 : -12,
      x: i === 0 ? 18 : -16,
      y: getKarnatakaSurfaceY(i === 0 ? 18 : -16, i === 0 ? 14 : -12),
      z: i === 0 ? 14 : -12,
      yaw: i === 0 ? Math.PI * 0.5 : 0,
      speed: 0,
      phase: i * 1.4,
      hp: 100,
      respawnTimer: 0,
      lastHitAt: 0,
      hitFlashTimer: 0,
      attackCooldown: 1.5,
      swingProgress: 0,
      swingActive: false,
      swingHitApplied: false,
      aimTimer: 0,
      shootKick: 0,
      muzzleFlashTimer: 0,
    })),
  )

  const stateRef = useRef({
    stars: wantedStars,
    phase: 'clear' as WantedPhase,
    seenByPolice: false,
    escapeTimer: 0,
    bustedTimer: 0,
    evadedBannerTimer: 0,
    lastOffence: '',
    emitTick: 0,
    elapsed: 0,
    lastSirenAt: 0,
    pendingReport: null as null | { timer: number; stars: number; label: string },
  })

  useEffect(() => {
    const prev = stateRef.current.stars
    stateRef.current.stars = wantedStars
    if (wantedStars > prev) {
      stateRef.current.escapeTimer = 0
      stateRef.current.phase = 'pursuit'
      soundEngine.playPoliceAlertChirp()
    } else if (wantedStars === 0 && prev > 0) {
      stateRef.current.phase = stateRef.current.evadedBannerTimer > 0 ? 'evaded' : 'clear'
      stateRef.current.escapeTimer = 0
      stateRef.current.bustedTimer = 0
      vehiclesRef.current.forEach((v) => {
        v.active = false
        v.dismounted = false
        v.stoppedNearPlayerSec = 0
        v.hp = 160
      })
      officersRef.current.forEach((o) => {
        if (!o.isTrafficPost) o.active = false
        o.hp = 100
        o.lastHitAt = 0
        o.hitFlashTimer = 0
        o.swingActive = false
        o.swingProgress = 0
        o.swingHitApplied = false
        o.aimTimer = 0
        o.shootKick = 0
        o.muzzleFlashTimer = 0
        removeHealthBar(o.id)
      })
    }
  }, [wantedStars])

  // Subscribe to witnessed offences anywhere in the game (weapon fire, fight, hijack, ramming)
  const starsCbRef = useRef(onWantedStarsChange)
  starsCbRef.current = onWantedStarsChange
  const bustedCbRef = useRef(onBusted)
  bustedCbRef.current = onBusted
  const evadedCbRef = useRef(onEvaded)
  evadedCbRef.current = onEvaded
  const snapCbRef = useRef(onSnapshot)
  snapCbRef.current = onSnapshot

  useEffect(() => {
    return subscribePoliceOffences((ev) => {
      const s = stateRef.current
      if (s.phase === 'busted') return
      const cfg = OFFENCE_CONFIG[ev.kind]
      const targetStars = Math.min(5, Math.max(cfg.minStars, s.stars + cfg.deltaStars))
      // Direct assault on officer or already in active pursuit escalates immediately;
      // otherwise wait a realistic witness/dispatch report delay so police never feel unfair.
      const immediate = ev.kind === 'hit_police' || (s.stars > 0 && s.seenByPolice)
      if (immediate) {
        s.lastOffence = cfg.label
        s.escapeTimer = 0
        s.phase = 'pursuit'
        s.seenByPolice = true
        if (targetStars !== s.stars) {
          s.stars = targetStars
          starsCbRef.current(targetStars)
        }
        soundEngine.playPoliceAlertChirp()
      } else {
        s.pendingReport = {
          timer: cfg.witnessDelaySec,
          stars: targetStars,
          label: cfg.label,
        }
      }
    })
  }, [])

  const targetBufRef = useRef<PoliceHitTarget[]>([])

  useFrame((_, raw) => {
    if (paused) return
    const dt = Math.min(raw, 0.05)
    const st = stateRef.current
    st.elapsed += dt

    if (st.pendingReport) {
      st.pendingReport.timer -= dt
      if (st.pendingReport.timer <= 0) {
        const rep = st.pendingReport
        st.pendingReport = null
        st.lastOffence = rep.label
        st.escapeTimer = 0
        st.phase = 'pursuit'
        if (rep.stars > st.stars) {
          st.stars = rep.stars
          starsCbRef.current(rep.stars)
          emitKillFeedEvent({
            kind: 'chase',
            actor: 'Dispatch',
            target: `${rep.stars}★`,
            detail: rep.label,
          })
        }
        soundEngine.playPoliceAlertChirp()
      }
    }

    if (st.evadedBannerTimer > 0) {
      st.evadedBannerTimer = Math.max(0, st.evadedBannerTimer - dt)
      if (st.evadedBannerTimer <= 0 && st.stars === 0) st.phase = 'clear'
    }

    const px = osmWorld.playerX
    const pz = osmWorld.playerZ
    const py = osmWorld.playerY
    const pSpeed = trafficBus.playerBody ? Math.hypot(trafficBus.playerBody.vx, trafficBus.playerBody.vz) : 0
    const respCfg = getPoliceResponseConfig(st.stars)

    // Activate / spawn police patrol vehicles sensibly 48–82m from player (never right beside player!)
    let activeVehCount = 0
    let seenNow = false
    let nearestThreatDist = Infinity
    const targets = targetBufRef.current
    targets.length = 0

    for (let i = 0; i < MAX_POLICE_VEHICLES; i++) {
      const v = vehiclesRef.current[i]
      const shouldBeActive = st.stars > 0 && i < respCfg.targetVehicles && v.hp > 0
      if (shouldBeActive && !v.active) {
        // Spawn well away (64–108m) so police never pop in unfairly right beside the player
        const [sx, sz] = spawnAroundPlayer(px, pz, 64, 108, i + st.stars * 0.7)
        v.x = sx
        v.z = sz
        v.y = getKarnatakaSurfaceY(sx, sz)
        v.yaw = Math.atan2(px - sx, pz - sz)
        v.speed = 6
        v.hp = 160
        v.dismounted = false
        v.stoppedNearPlayerSec = 0
        v.active = true
      } else if (!shouldBeActive && v.active) {
        v.active = false
      }

      const grp = vehRefs.current[i]
      if (!v.active) {
        if (grp) grp.visible = false
        continue
      }
      activeVehCount++

      const dx = px - v.x
      const dz = pz - v.z
      const dist = Math.hypot(dx, dz)
      if (dist < nearestThreatDist) nearestThreatDist = dist
      if (dist < respCfg.detectionRadiusM) seenNow = true

      // Reposition far-behind police units cleanly (> 145m) so pursuit stays exciting
      if (dist > 145 && st.stars >= 2) {
        const [rx, rz] = spawnAroundPlayer(px, pz, 58, 92, i + st.elapsed * 0.13)
        v.x = rx
        v.z = rz
        v.y = getKarnatakaSurfaceY(rx, rz)
        v.yaw = Math.atan2(px - rx, pz - rz)
      }

      // Smooth pursuit steering + stopping near player
      const desiredYaw = Math.atan2(dx, dz)
      const yawDiff = wrapAngle(desiredYaw - v.yaw)
      const maxTurn = v.isBike ? 2.6 : 1.9
      const turn = Math.max(-maxTurn, Math.min(maxTurn, yawDiff * 2.2))
      v.steerAngle += (Math.max(-0.36, Math.min(0.36, yawDiff * 0.9)) - v.steerAngle) * Math.min(1, dt * 8)

      const stopDist = playerOnFoot ? 8.5 : 6.0
      const targetSpd = dist > stopDist ? Math.min(respCfg.chaseSpeedMs, 5 + dist * 0.28) : 0
      v.speed += (targetSpd - v.speed) * Math.min(1, dt * 2.8)
      if (v.speed > 0.4) {
        v.yaw = wrapAngle(v.yaw + turn * dt * Math.min(1, v.speed / 6))
        v.x += Math.sin(v.yaw) * v.speed * dt
        v.z += Math.cos(v.yaw) * v.speed * dt
        v.y = getKarnatakaSurfaceY(v.x, v.z)
        const wheelR = v.isBike ? 0.32 : 0.38
        v.wheelSpin += (v.speed * dt) / wheelR
      }

      if (dist < 16 && v.speed < 2.2) {
        v.stoppedNearPlayerSec += dt
        if (playerOnFoot && v.stoppedNearPlayerSec > 1.0) v.dismounted = true
      } else {
        v.stoppedNearPlayerSec = 0
      }

      if (grp) {
        grp.visible = dist < 240
        grp.position.set(v.x, v.y, v.z)
        grp.rotation.set(0, v.yaw, 0)
      }

      // Rotate & steer wheels smoothly
      const steers = vehSteerRefs.current[i]
      const spins = vehSpinRefs.current[i]
      const mounts = v.isBike ? bikeWheelMounts : carWheelMounts
      if (steers && spins) {
        for (let wi = 0; wi < mounts.length; wi++) {
          const sGrp = steers[wi]
          const rGrp = spins[wi]
          if (sGrp) sGrp.rotation.y = mounts[wi].isFront ? v.steerAngle : 0
          if (rGrp) rGrp.rotation.x = v.wheelSpin
        }
      }

      // Flash alternating red/blue roof beacons
      const flash = Math.floor(st.elapsed * 7.5 + i) % 2 === 0
      const redMat = vehRedMatRefs.current[i]
      const blueMat = vehBlueMatRefs.current[i]
      if (redMat) redMat.color.setHex(flash ? 0xff1f3d : 0x450a0a)
      if (blueMat) blueMat.color.setHex(!flash ? 0x2563eb : 0x0f172a)

      targets.push({
        id: v.id,
        kind: 'vehicle',
        x: v.x,
        y: v.y,
        z: v.z,
        radius: v.isBike ? 1.0 : 1.65,
        height: v.isBike ? 1.6 : 2.15,
        hp: v.hp,
        onHit: (dmg) => {
          v.hp = Math.max(0, v.hp - dmg)
          emitPoliceOffence('hit_police', v.x, v.z)
          if (v.hp <= 0) {
            v.active = false
            v.hp = 160
          }
        },
      })
    }

    // Update real GLB police officers (standing traffic posts + pursuing officers)
    let activeOffCount = 0
    for (let i = 0; i < MAX_POLICE_OFFICERS; i++) {
      const o = officersRef.current[i]
      if (o.respawnTimer > 0) {
        o.respawnTimer -= dt
        if (o.respawnTimer <= 0) {
          o.hp = 100
          o.active = o.isTrafficPost || st.stars > 0
        }
      }

      const shouldPursue = st.stars > 0 && i < Math.max(2, respCfg.targetFootOfficers) && o.respawnTimer <= 0
      if (shouldPursue && !o.active) {
        // Spawn near a stopped police cruiser if dismounted, else 32–52m away
        const cruiser = vehiclesRef.current.find((v) => v.active && v.dismounted)
        if (cruiser) {
          o.x = cruiser.x + Math.cos(cruiser.yaw) * 2.2
          o.z = cruiser.z - Math.sin(cruiser.yaw) * 2.2
        } else {
          // Foot officers approach from 42–66m away instead of spawning beside the player
          const [sx, sz] = spawnAroundPlayer(px, pz, 42, 66, i * 1.7 + st.stars)
          o.x = sx
          o.z = sz
        }
        o.y = getKarnatakaSurfaceY(o.x, o.z)
        o.active = true
      } else if (!o.isTrafficPost && st.stars === 0 && o.active) {
        o.active = false
      }

      const host = officerHostsRef.current[i]
      const rig = officerRigsRef.current[i]
      if (!o.active || o.respawnTimer > 0) {
        if (host) host.visible = false
        continue
      }
      activeOffCount++

      const dx = px - o.x
      const dz = pz - o.z
      const dist = Math.hypot(dx, dz)

      if (st.stars > 0) {
        if (dist < nearestThreatDist) nearestThreatDist = dist
        if (dist < Math.min(48, respCfg.detectionRadiusM)) seenNow = true
        if (dist > 3.2 && dist < 85) {
          const desiredYaw = Math.atan2(dx, dz)
          o.yaw = wrapAngle(o.yaw + wrapAngle(desiredYaw - o.yaw) * Math.min(1, dt * 8))
          const chaseSpd = st.stars >= 3 ? 5.2 : 3.9
          o.speed += (chaseSpd - o.speed) * Math.min(1, dt * 7)
          o.x += Math.sin(o.yaw) * o.speed * dt
          o.z += Math.cos(o.yaw) * o.speed * dt
          o.y = getKarnatakaSurfaceY(o.x, o.z)
        } else {
          o.speed *= Math.max(0, 1 - dt * 10)
          o.yaw = wrapAngle(Math.atan2(dx, dz))
        }
      } else {
        // Calm standing traffic police post facing player/junction
        o.speed *= Math.max(0, 1 - dt * 8)
        if (o.isTrafficPost && dist < 18) {
          o.yaw = wrapAngle(o.yaw + wrapAngle(Math.atan2(dx, dz) - o.yaw) * Math.min(1, dt * 2.5))
        }
      }

      if (o.hitFlashTimer > 0) o.hitFlashTimer = Math.max(0, o.hitFlashTimer - dt)
      if (o.attackCooldown > 0) o.attackCooldown = Math.max(0, o.attackCooldown - dt)
      if (o.shootKick > 0) o.shootKick = Math.max(0, o.shootKick - dt * 5.2)
      if (o.muzzleFlashTimer > 0) o.muzzleFlashTimer = Math.max(0, o.muzzleFlashTimer - dt)

      // Decay visible police tracer beam
      if (polTracerTimersRef.current[i] > 0) {
        polTracerTimersRef.current[i] = Math.max(0, polTracerTimersRef.current[i] - dt)
        const tr = polTracerRefs.current[i]
        if (tr && polTracerTimersRef.current[i] <= 0) tr.visible = false
      }

      const officerName = getStableOfficerName(o.id)
      const canUseFirearm = respCfg.weaponMode === 'firearm' // Strictly 4★–5★ only!
      const isHostile = o.hp > 0 && (st.stars >= 1 || o.lastHitAt > 0) && !trafficBus.playerDead && Date.now() >= trafficBus.playerSpawnShieldUntil
      const wantGunOut = isHostile && canUseFirearm && dist > 3.1 && dist < 44
      const wRef = officerWeaponsRef.current[i]
      if (wRef) {
        wRef.baton.visible = !wantGunOut
        wRef.gun.visible = wantGunOut
        wRef.flash.visible = wantGunOut && o.muzzleFlashTimer > 0
      }

      // Advance visible baton/lathi swing animation (0..1 over ~0.58s)
      if (o.swingActive) {
        o.swingProgress += dt / 0.58
        // Deal damage at exact visible impact frame (~0.48) when still in reach!
        if (!o.swingHitApplied && o.swingProgress >= 0.48) {
          o.swingHitApplied = true
          if (isHostile && playerOnFoot && dist < 3.15 && o.hp > 0) {
            const batonDmg = Math.max(8, respCfg.batonDamage || 10)
            queueHitFx(px, py + 1.15, pz, 'fist')
            soundEngine.playPoliceAlertChirp()
            queuePlayerDamage({
              damage: batonDmg,
              attackerName: officerName,
              attackerKind: 'officer',
              weaponLabel: 'Police Lathi',
            })
          }
        }
        if (o.swingProgress >= 1) {
          o.swingActive = false
          o.swingProgress = 0
          o.swingHitApplied = false
        }
      }

      // Trigger baton swing (ALL stars at close range; 0–3★ ALWAYS baton ONLY)
      if (isHostile && playerOnFoot && dist < 2.85 && !o.swingActive && o.attackCooldown <= 0) {
        o.swingActive = true
        o.swingProgress = 0
        o.swingHitApplied = false
        o.aimTimer = 0
        o.attackCooldown = 1.25
      } else if (isHostile && canUseFirearm && playerOnFoot && dist >= 3.15 && dist < 38) {
        // 4★–5★ ONLY: Telegraph aim visibly before shooting with muzzle flash & glowing tracer
        o.aimTimer += dt
        if (o.aimTimer >= 0.42 && o.attackCooldown <= 0) {
          o.attackCooldown = st.stars >= 5 ? 1.35 : 1.75
          o.shootKick = 1.0
          o.muzzleFlashTimer = 0.085
          // Render visible bullet tracer beam from officer hand/barrel toward player
          const tr = polTracerRefs.current[i]
          if (tr) {
            _polTmpStart.set(o.x + Math.sin(o.yaw) * 0.65, o.y + 1.34, o.z + Math.cos(o.yaw) * 0.65)
            const spread = (Math.random() - 0.5) * 0.42
            _polTmpEnd.set(px + spread, py + 1.18 + (Math.random() - 0.5) * 0.25, pz + spread)
            _polTmpMid.copy(_polTmpStart).add(_polTmpEnd).multiplyScalar(0.5)
            _polTmpDir.copy(_polTmpEnd).sub(_polTmpStart)
            const len = Math.max(0.2, _polTmpDir.length())
            _polTmpDir.multiplyScalar(1 / len)
            _polTmpQuat.setFromUnitVectors(_polUp, _polTmpDir)
            tr.position.copy(_polTmpMid)
            tr.quaternion.copy(_polTmpQuat)
            tr.scale.set(1, len, 1)
            tr.visible = true
            polTracerTimersRef.current[i] = 0.09
          }
          // Fair hit accuracy based on distance
          if (Math.random() < (dist < 20 ? 0.72 : 0.48)) {
            queueHitFx(px, py + 1.18, pz, 'blood')
            queuePlayerDamage({
              damage: Math.max(10, respCfg.firearmDamage || 13),
              attackerName: officerName,
              attackerKind: 'officer',
              weaponLabel: st.stars >= 5 ? 'Police Rifle' : 'Service Pistol',
            })
          }
        }
      } else {
        o.aimTimer = Math.max(0, o.aimTimer - dt * 2)
      }

      const vis = dist < 160
      if (host) {
        host.visible = vis
        // Subtle backward knockback/tilt reaction when hit
        const flinch = o.hitFlashTimer > 0 ? Math.sin(o.hitFlashTimer * 28) * 0.14 : 0
        host.position.set(o.x, o.y, o.z)
        host.rotation.y = o.yaw
        host.rotation.x = flinch
      }
      if (rig && vis) {
        const moving = o.speed > 0.25
        o.phase += (moving ? o.speed * 3.8 : 1.0) * dt
        _animTmp.state = moving ? (o.speed > 4.2 ? 'running' : 'walking') : 'standing'
        _animTmp.speed = o.speed
        _animTmp.phase = o.phase
        _animTmp.turnRate = 0
        _animTmp.elapsed = st.elapsed
        _animTmp.seed = i * 2.1 + 0.5
        _animTmp.moveBlend = moving ? 1 : 0
        _animTmp.runBlend = o.speed > 4.2 ? 1 : 0
        _animTmp.talkBlend = !moving && o.isTrafficPost ? 0.35 : 0
        _animTmp.meleeSwing = o.swingActive ? o.swingProgress : 0
        _animTmp.aimGun = wantGunOut
        _animTmp.shootKick = o.shootKick
        updateNpcRigPose(rig, _animTmp)
      }

      targets.push({
        id: o.id,
        kind: 'officer',
        displayName: officerName,
        x: o.x,
        y: o.y,
        z: o.z,
        radius: 0.55,
        height: 1.78,
        hp: o.hp,
        maxHp: 100,
        onHit: (dmg, meta) => {
          const wasAlive = o.hp > 0
          if (!wasAlive) return { dealt: 0, hpAfter: 0, killed: false, headshot: false }
          const applied = Math.max(0, Math.min(o.hp, Math.round(dmg)))
          o.hp = Math.max(0, o.hp - dmg)
          o.lastHitAt = Date.now()
          o.hitFlashTimer = 0.26
          emitPoliceOffence('hit_police', o.x, o.z)
          if (o.hp <= 0) {
            o.active = false
            o.respawnTimer = 20
            removeHealthBar(o.id)
            emitElimination(
              meta?.attackerName ?? 'Player',
              officerName,
              meta?.headshot ? 'Headshot' : meta?.weaponLabel ?? '',
              `elim:${o.id}:${Math.floor(o.lastHitAt / 1000)}`,
            )
            return { dealt: applied, hpAfter: 0, killed: true, headshot: Boolean(meta?.headshot) }
          }
          upsertHealthBar({
            id: o.id,
            name: officerName,
            kind: 'officer',
            hp: o.hp,
            maxHp: 100,
            screenX: 0,
            screenY: 0,
            dist,
            lastHitAt: o.lastHitAt,
          })
          return { dealt: applied, hpAfter: o.hp, killed: false, headshot: Boolean(meta?.headshot) }
        },
      })
    }

    trafficBus.policeTargets = targets

    // Fair wanted escalation / escape / weakened-player arrest state machine
    if (st.stars > 0 && st.phase !== 'busted' && !trafficBus.playerDead) {
      st.seenByPolice = seenNow
      // Arrest requires: close-range contact + low speed + player weakened by batons/combat (HP <= threshold).
      // Full-HP players are NEVER instant-arrested!
      const bustRadius = playerOnFoot ? respCfg.bustRadiusFootM : respCfg.bustRadiusVehM
      const weakenedEnough = !playerOnFoot || trafficBus.playerHp <= respCfg.arrestMaxPlayerHp
      const canBust =
        !respCfg.investigateOnly &&
        weakenedEnough &&
        Date.now() >= trafficBus.playerSpawnShieldUntil &&
        nearestThreatDist < bustRadius &&
        (playerOnFoot ? pSpeed < 2.2 : pSpeed < 1.8) &&
        py < 4
      if (canBust) {
        st.bustedTimer += dt
        if (st.bustedTimer >= respCfg.bustDurationSec) {
          const fine = respCfg.bustedFine
          st.phase = 'busted'
          st.bustedTimer = 0
          policeRuntime.lastFine = fine
          emitKillFeedEvent({
            kind: 'arrest',
            actor: 'Bengaluru Police',
            target: 'You',
            detail: `Arrested · ₹${fine} fine`,
          })
          bustedCbRef.current?.(fine)
        }
      } else {
        st.bustedTimer = Math.max(0, st.bustedTimer - dt * 1.8)
      }

      // Wanted level decays cleanly after escaping police detection
      if (!seenNow) {
        st.phase = 'escaping'
        st.escapeTimer += dt
        if (st.escapeTimer >= respCfg.escapeDurationSec) {
          st.escapeTimer = 0
          const next = Math.max(0, st.stars - 1)
          st.stars = next
          starsCbRef.current(next)
          if (next === 0) {
            st.phase = 'evaded'
            st.evadedBannerTimer = 4.0
            emitKillFeedEvent({
              kind: 'escape',
              actor: 'You',
              detail: 'Evaded Police Pursuit',
            })
            evadedCbRef.current?.()
          }
        }
      } else {
        st.phase = 'pursuit'
        st.escapeTimer = Math.max(0, st.escapeTimer - dt * 2)
        if (st.stars >= 2 && st.elapsed - st.lastSirenAt > 2.8 && nearestThreatDist < 55) {
          st.lastSirenAt = st.elapsed
          soundEngine.playPoliceAlertChirp()
        }
      }
    }

    // Update shared runtime snapshot & emit throttled React HUD updates (~5Hz)
    policeRuntime.stars = st.stars
    policeRuntime.phase = st.phase
    policeRuntime.seenByPolice = st.seenByPolice
    policeRuntime.escapeProgress =
      st.stars > 0 ? Math.min(1, st.escapeTimer / Math.max(1, respCfg.escapeDurationSec)) : 0
    policeRuntime.bustedProgress = Math.min(1, st.bustedTimer / Math.max(0.5, respCfg.bustDurationSec))
    policeRuntime.activeUnits = activeVehCount
    policeRuntime.activeOfficers = activeOffCount
    policeRuntime.lastOffence = st.lastOffence

    st.emitTick += dt
    if (st.emitTick >= 0.2) {
      st.emitTick = 0
      snapCbRef.current?.({ ...policeRuntime })
    }
  })

  return (
    <group name="indian_police_layer">
      {/* Real GLB Police Officers (male & female Indian police) */}
      {Array.from({ length: MAX_POLICE_OFFICERS }, (_, i) => (
        <group
          key={`pol-off-${i}`}
          ref={(el) => {
            officerHostsRef.current[i] = el
          }}
        />
      ))}

      {/* Visible 4★–5★ Police Bullet Tracers */}
      {Array.from({ length: MAX_POLICE_OFFICERS }, (_, i) => (
        <mesh
          key={`pol-tr-${i}`}
          ref={(el) => {
            polTracerRefs.current[i] = el
          }}
          visible={false}
          raycast={() => null}
        >
          <cylinderGeometry args={[0.012, 0.012, 1, 4]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.92} />
        </mesh>
      ))}

      {/* Real GLB Police Cruisers & Motorcycles with flashing red/blue lightbars */}
      {Array.from({ length: MAX_POLICE_VEHICLES }, (_, i) => {
        const isBike = i % 2 === 1 && i <= 3
        const rig = isBike ? bikeRig.rig : carRig.rig
        const mounts = isBike ? bikeWheelMounts : carWheelMounts
        const wheels = vehicleWheelMeshes[i]
        const barY = isBike ? 1.56 : 2.18
        if (!rig) return null
        return (
          <group
            key={`pol-veh-${i}`}
            visible={false}
            ref={(el) => {
              vehRefs.current[i] = el
            }}
          >
            {rig.bodyParts.map((part, pi) => (
              <mesh key={`pvb-${pi}`} geometry={part.geo} material={part.mat} castShadow receiveShadow />
            ))}
            {mounts.map((bm, wi) => (
              <group key={`pvw-${wi}`} position={[bm.ox, bm.oy, bm.oz]}>
                <group
                  ref={(el) => {
                    if (!vehSteerRefs.current[i]) vehSteerRefs.current[i] = []
                    vehSteerRefs.current[i][wi] = el
                  }}
                >
                  <group
                    ref={(el) => {
                      if (!vehSpinRefs.current[i]) vehSpinRefs.current[i] = []
                      vehSpinRefs.current[i][wi] = el
                    }}
                  >
                    <primitive object={wheels[wi]} />
                  </group>
                </group>
              </group>
            ))}
            {/* Dual red/blue emergency roof beacon */}
            <group position={[0, barY, isBike ? -0.45 : 0.1]}>
              <mesh position={[-0.22, 0, 0]}>
                <sphereGeometry args={[isBike ? 0.08 : 0.12, 8, 8]} />
                <meshBasicMaterial
                  ref={(m) => {
                    vehRedMatRefs.current[i] = m
                  }}
                  color="#ff1f3d"
                />
              </mesh>
              <mesh position={[0.22, 0, 0]}>
                <sphereGeometry args={[isBike ? 0.08 : 0.12, 8, 8]} />
                <meshBasicMaterial
                  ref={(m) => {
                    vehBlueMatRefs.current[i] = m
                  }}
                  color="#2563eb"
                />
              </mesh>
            </group>
          </group>
        )
      })}
    </group>
  )
}
