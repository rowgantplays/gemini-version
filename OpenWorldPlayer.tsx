import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Color, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { blocked, type Built } from './build'
import { SHOP_OUTLETS, type ShopOutlet } from './jobsSystem'
import { getKarnatakaSurfaceY } from './karnatakaWorld'
import { sampleWater } from './waterPhysics'
import { WaterSplashFX, type SplashState } from './WaterSplashFX'
import {
  attachWeaponObjectToRig,
  getLoadedMainCharacterTemplate,
  getWeaponMuzzleWorldPos,
  instantiateMainCharacterRig,
  loadMainCharacterTemplate,
  updateMainCharacterOnFootPose,
  type MainCharacterRig,
} from './src/modules/mainCharacterRig'
import { soundEngine } from './audio'
import { world } from './signals'
import type { MoveVecState } from './src/components/BgmiJoystick'
import {
  queueHitFx,
  removeHealthBar,
  trafficBus,
  type AiInteractableVehicle,
  type PoliceHitTarget,
} from './src/modules/trafficBus'
import { emitElimination } from './src/modules/killFeed'
import { osmWorld } from './src/modules/osmWorldState'
import { emitPoliceOffence } from './src/modules/policeWantedSystem'
import {
  DEFAULT_COMBAT_SETTINGS,
  type CombatSettings,
} from './src/modules/combatSettings'
import { resolveUnstuckPosition } from './src/modules/safeSpawn'
import {
  getWeaponDef,
  hasBundledWeaponGlb,
  loadWeaponGlbAttachment,
  loadWeaponSave,
  saveWeaponSave,
  type WeaponId,
  type WeaponOpticType,
  type WeaponSaveState,
} from './src/modules/weaponSystem'
import { buildProceduralWeaponMesh } from './src/modules/proceduralWeapons'
import { getStableNpcName, getStableOfficerName } from './src/modules/npcNames'

export type PlayerAction = 'idle' | 'walk' | 'run' | 'jump' | 'swim' | 'dance' | 'fight' | 'talk' | 'sit' | 'crouch'
export type DanceStyle = 'bhangra' | 'house' | 'classical'

export interface NearVehicleInfo {
  source: 'parked' | 'ai'
  id: string
  label: string
  dist: number
  locked: boolean
  ai?: AiInteractableVehicle
}

export interface OnFootHud {
  x: number
  y: number
  z: number
  yaw: number
  action: PlayerAction
  danceStyle: DanceStyle
  hp: number
  oxygen: number
  wanted: number
  inWater: boolean
  waterDepth: number
  waterBody: string
  nearShop: ShopOutlet | null
  nearVehicleDist: number
  nearVehicle: NearVehicleInfo | null
  nearNpc: boolean
  nearNpcName: string
  statusText: string
  weaponId: WeaponId
  weaponLabel: string
  weaponHasGlb: boolean
  weaponHasProceduralMesh: boolean
  opticType: WeaponOpticType
  mag: number
  reserve: number
  reloading: boolean
  reloadProgress: number
  aiming: boolean
  aimBlend: number
  crouching: boolean
  hitMarker: boolean
  headshotMarker: boolean
  spreadPx: number
  pointerLocked: boolean
}

const HUMAN_COLLISION_RADIUS = 0.38
const _camPos = new Vector3()
const _look = new Vector3()
const _lookTarget = new Vector3()
const _rayOrig = new Vector3()
const _rayDir = new Vector3()
const _muzzleWorld = new Vector3()
const _targetWorld = new Vector3()
const _tracerMid = new Vector3()
const _tracerDir = new Vector3()
const _tracerQ = new Quaternion()
const _upAxis = new Vector3(0, 1, 0)
const _projVec = new Vector3()
const _colBlood = new Color('#dc2626')
const _colHeadGold = new Color('#fbbf24')
const _colHeadRed = new Color('#ef4444')
const _colFist = new Color('#fde68a')
const _colSpark = new Color('#fb923c')

interface FxParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  size: number
  colorHex: number
}
const FX_POOL_SIZE = 16

const NPC_CHAT_LINES = [
  'Namaskara! Traffic on MG Road is wild today.',
  'Try CrispCo Chicken or Namma Tiffin near Jayanagar!',
  'Watch out — Vrishabhavathi river is deep off the bridge!',
  'Great moves! Bengaluru street dance vibes.',
  'Hey! Keep driving safe around pedestrians.',
]

export function OpenWorldPlayer({
  spawnPos,
  parkedVehiclePos,
  parkedVehicleLabel = 'Your Vehicle',
  built,
  owned,
  keys,
  paused = false,
  arrested = false,
  combatSettings = DEFAULT_COMBAT_SETTINGS,
  hp,
  onHpChange,
  wanted,
  onWantedChange,
  onHud,
  onEnterVehicle,
  onEnterAiVehicle,
  onOpenShop,
  onDrownRespawn,
  onPlayerDeath,
  respawnSeq = 0,
  onNpcReact,
  onWalkDelta,
  onInteraction,
  moveVecRef,
}: {
  spawnPos: [number, number]
  parkedVehiclePos: [number, number]
  parkedVehicleLabel?: string
  built: Built
  owned: string[]
  keys: MutableRefObject<Set<string>>
  paused?: boolean
  arrested?: boolean
  combatSettings?: CombatSettings
  hp: number
  onHpChange: (hp: number) => void
  wanted: number
  onWantedChange: (w: number) => void
  onHud: (h: OnFootHud) => void
  onEnterVehicle: () => void
  onEnterAiVehicle?: (ai: AiInteractableVehicle) => void
  onOpenShop: (shop: ShopOutlet) => void
  onDrownRespawn: () => void
  onPlayerDeath?: (killerName: string, weaponLabel: string) => void
  respawnSeq?: number
  onNpcReact?: (kind: 'dance' | 'fight' | 'talk', x: number, z: number) => void
  onWalkDelta?: (meters: number) => void
  onInteraction?: () => void
  moveVecRef?: MutableRefObject<MoveVecState>
}) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const bodyRef = useRef<Group>(null)
  const mainRigRef = useRef<MainCharacterRig | null>(null)
  const flashLightRef = useRef<{ intensity: number; position: Vector3 } | null>(null)
  const tracerMeshRef = useRef<Mesh | null>(null)
  const impactMeshRef = useRef<Mesh | null>(null)
  const fxMeshRefs = useRef<Array<Mesh | null>>([])
  const fxPoolRef = useRef<FxParticle[]>(
    Array.from({ length: FX_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.25,
      size: 0.08,
      colorHex: 0xdc2626,
    })),
  )
  const fxCursorRef = useRef(0)
  const [charReady, setCharReady] = useState(() => !!getLoadedMainCharacterTemplate())
  const combatRef = useRef<CombatSettings>(combatSettings)
  combatRef.current = combatSettings

  useEffect(() => {
    if (charReady) return
    let cancelled = false
    loadMainCharacterTemplate().then((tpl) => {
      if (!cancelled && tpl) setCharReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [charReady])

  useEffect(() => {
    const host = bodyRef.current
    const tpl = getLoadedMainCharacterTemplate()
    if (!host || !tpl || !charReady) return
    const rig = instantiateMainCharacterRig(tpl)
    rig.root.scale.setScalar(0.94) // realistic ~1.73 m Indian adult
    host.add(rig.root)
    mainRigRef.current = rig
    return () => {
      mainRigRef.current = null
      host.remove(rig.root)
      rig.dispose()
    }
  }, [charReady])

  const splashRef = useRef<SplashState>({ active: false, x: 0, y: 0, z: 0, intensity: 0, speed: 0 })
  const weaponSaveRef = useRef<WeaponSaveState>(loadWeaponSave())
  const enteringLockRef = useRef(false)
  const prevGyroRef = useRef<{ beta: number | null; gamma: number | null }>({ beta: null, gamma: null })

  const st = useRef({
    x: spawnPos[0],
    z: spawnPos[1],
    y: getKarnatakaSurfaceY(spawnPos[0], spawnPos[1]),
    vy: 0,
    yaw: 0,
    camYaw: Math.PI,
    camPitch: 0.22,
    dragging: false,
    lastX: 0,
    lastY: 0,
    pointerId: -1,
    pointerLocked: false,
    grounded: true,
    wasGrounded: true,
    landCompress: 0,
    crouchActive: false,
    action: 'idle' as PlayerAction,
    danceStyle: 'bhangra' as DanceStyle,
    danceActive: false,
    sitActive: false,
    fightTimer: 0,
    fightCombo: 0,
    talkTimer: 0,
    oxygen: 100,
    hpLocal: hp,
    wantedLocal: wanted,
    animT: 0,
    stridePhase: 0,
    vx: 0,
    vz: 0,
    turnLean: 0,
    lastAccidentSeen: 0,
    stuckCheckTimer: 0,
    // Weapon runtime state
    weaponId: weaponSaveRef.current.selectedId as WeaponId,
    aiming: false,
    aimBlend: 0,
    firing: false,
    fireCooldown: 0,
    reloading: false,
    reloadTimer: 0,
    switchTimer: 0,
    recoilKick: 0,
    spreadBloom: 0,
    hitMarkerTimer: 0,
    headshotMarker: false,
    muzzleFlashTimer: 0,
    tracerTimer: 0,
    impactTimer: 0,
    lastAttackerName: 'Unknown',
    lastAttackerWeapon: 'Weapon',
    hitReactTimer: 0,
    isDead: false,
    deathTimer: 0,
    deathReported: false,
    tick: 0,
    statusText: '',
    statusTimer: 0,
  })

  // Attach real GLB if configured, otherwise modular procedural 3D weapon mesh onto hand_r
  const syncWeaponAttachment = (wid: WeaponId) => {
    const rig = mainRigRef.current
    if (!rig) return
    if (wid === 'unarmed') {
      attachWeaponObjectToRig(rig, null)
      return
    }
    const def = getWeaponDef(wid)
    if (def.glbUrl) {
      void loadWeaponGlbAttachment(def).then((obj) => {
        if (mainRigRef.current === rig && st.current.weaponId === wid) {
          attachWeaponObjectToRig(rig, obj ?? buildProceduralWeaponMesh(wid))
        }
      })
      return
    }
    const proc = buildProceduralWeaponMesh(wid)
    if (proc) {
      proc.scale.setScalar(def.attachment.scale)
      proc.position.set(0, 0, 0)
      proc.rotation.set(0, 0, 0)
      attachWeaponObjectToRig(rig, proc)
    }
  }

  useEffect(() => {
    if (mainRigRef.current) syncWeaponAttachment(st.current.weaponId)
  }, [charReady])

  useEffect(() => {
    st.current.hpLocal = hp
    trafficBus.playerHp = hp
  }, [hp])

  useEffect(() => {
    st.current.wantedLocal = wanted
  }, [wanted])

  // Clean hospital respawn reset triggered by App after safe respawn location is selected
  useEffect(() => {
    if (respawnSeq <= 0) return
    const g = st.current
    g.isDead = false
    g.deathTimer = 0
    g.deathReported = false
    g.hitReactTimer = 0
    g.hpLocal = 100
    g.oxygen = 100
    g.firing = false
    g.aiming = false
    g.vx = 0
    g.vz = 0
    g.vy = 0
    g.crouchActive = false
    trafficBus.playerDead = false
    trafficBus.playerHp = 100
    trafficBus.pendingPlayerDamage.length = 0
    trafficBus.playerSpawnShieldUntil = Date.now() + 2800
    onHpChange(100)
  }, [respawnSeq])

  useEffect(() => {
    const safe = resolveUnstuckPosition(spawnPos[0], spawnPos[1], built, owned, HUMAN_COLLISION_RADIUS)
    const sx = safe ? safe[0] : spawnPos[0]
    const sz = safe ? safe[1] : spawnPos[1]
    st.current.x = sx
    st.current.z = sz
    st.current.y = getKarnatakaSurfaceY(sx, sz)
    st.current.vx = 0
    st.current.vz = 0
    st.current.vy = 0
    st.current.grounded = true
    st.current.crouchActive = false
    st.current.firing = false
    enteringLockRef.current = false
  }, [spawnPos[0], spawnPos[1]])

  // Optional mobile gyroscope aiming
  useEffect(() => {
    if (!combatSettings.gyroEnabled || typeof window === 'undefined') return
    prevGyroRef.current = { beta: null, gamma: null }
    const onOrient = (e: DeviceOrientationEvent) => {
      if (paused || arrested || st.current.weaponId === 'unarmed') return
      if (e.beta == null || e.gamma == null) return
      const prev = prevGyroRef.current
      if (prev.beta != null && prev.gamma != null) {
        const dBeta = e.beta - prev.beta
        const dGamma = e.gamma - prev.gamma
        const gs = 0.0045 * combatRef.current.gyroSensitivity * (st.current.aiming ? 0.65 : 1)
        if (Math.abs(dGamma) < 25 && Math.abs(dBeta) < 25) {
          st.current.camYaw -= dGamma * gs
          st.current.camPitch = Math.max(-0.28, Math.min(1.05, st.current.camPitch - dBeta * gs * 0.8))
        }
      }
      prev.beta = e.beta
      prev.gamma = e.gamma
    }
    window.addEventListener('deviceorientation', onOrient)
    return () => window.removeEventListener('deviceorientation', onOrient)
  }, [combatSettings.gyroEnabled, paused, arrested])

  const findNearestVehicle = (gx: number, gz: number): NearVehicleInfo | null => {
    let best: NearVehicleInfo | null = null
    const pDist = Math.hypot(parkedVehiclePos[0] - gx, parkedVehiclePos[1] - gz)
    if (pDist < 6.4) {
      best = {
        source: 'parked',
        id: 'player_parked',
        label: parkedVehicleLabel,
        dist: pDist,
        locked: false,
      }
    }
    const list = trafficBus.nearbyInteractables
    for (let i = 0; i < list.length; i++) {
      const ai = list[i]
      if (trafficBus.hijackedAiIds.has(ai.id)) continue
      const d = Math.hypot(ai.x - gx, ai.z - gz)
      const enterRange = Math.max(4.6, ai.length * 0.52 + 2.2)
      if (d < enterRange && (!best || d < best.dist)) {
        best = {
          source: 'ai',
          id: ai.id,
          label: ai.label,
          dist: d,
          locked: ai.locked,
          ai,
        }
      }
    }
    return best
  }

  /** Step-march ray against building collision so bullets never pass through walls. */
  const raycastBuildingDist = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): number => {
    const step = 1.15
    for (let d = 1.0; d <= maxDist; d += step) {
      const px = ox + dx * d
      const py = oy + dy * d
      const pz = oz + dz * d
      // Ground impact check
      const groundY = getKarnatakaSurfaceY(px, pz)
      if (py <= groundY + 0.04) return d
      // Building wall check (below typical low-rise/mid-rise height)
      if (py < 36 && blocked(px, pz, built, owned, 0.22)) {
        return d
      }
    }
    return maxDist
  }

  const performShot = () => {
    const g = st.current
    if (paused || arrested) return
    if (g.weaponId === 'unarmed' || g.reloading || g.switchTimer > 0 || g.fireCooldown > 0 || g.action === 'swim') return
    const def = getWeaponDef(g.weaponId)
    const slot = weaponSaveRef.current.ammo[g.weaponId]
    if (!slot || slot.mag <= 0) {
      soundEngine.playEmptyClick()
      if (slot && slot.reserve > 0) startReload()
      g.fireCooldown = 0.25
      return
    }

    slot.mag -= 1
    saveWeaponSave(weaponSaveRef.current)
    g.fireCooldown = 1 / Math.max(0.2, def.fireRate)
    // Zero recoil & zero camera kick — weapon stays rock steady while shooting
    g.recoilKick = 0
    g.spreadBloom = 0
    g.muzzleFlashTimer = 0.055
    soundEngine.playGunshot(g.weaponId)

    // Align character facing with camera aim direction on shot
    g.yaw = g.camYaw

    // 1. Center-screen camera raycast -> target point
    camera.getWorldPosition(_rayOrig)
    camera.getWorldDirection(_rayDir)

    const spread = g.aiming ? def.aimSpread : def.spread
    if (spread > 0) {
      _rayDir.x += (Math.random() - 0.5) * spread * 2
      _rayDir.y += (Math.random() - 0.5) * spread * 2
      _rayDir.z += (Math.random() - 0.5) * spread * 2
      _rayDir.normalize()
    }

    let hitDist = raycastBuildingDist(_rayOrig.x, _rayOrig.y, _rayOrig.z, _rayDir.x, _rayDir.y, _rayDir.z, def.range)
    let hitType: 'none' | 'wall' | 'police' | 'npc' | 'vehicle' = hitDist < def.range ? 'wall' : 'none'
    let hitTarget: PoliceHitTarget | null = null
    let hitHeadshot = false

    // Helper for vertical-cylinder hit check across police officers AND civilian NPCs
    const assistPad = combatRef.current.aimAssist ? 0.24 : 0
    const scanHumanTargets = (
      targets: PoliceHitTarget[],
      kindLabel: 'police' | 'npc',
      currMaxDist: number,
    ): { dist: number; kind: 'police' | 'npc'; target: PoliceHitTarget; headshot: boolean } | null => {
      let best: { dist: number; kind: 'police' | 'npc'; target: PoliceHitTarget; headshot: boolean } | null = null
      let limit = currMaxDist
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i]
        const rBase = Math.max(t.radius, 0.42) + assistPad
        const tMidY = t.y + t.height * 0.5
        const ox = t.x - _rayOrig.x
        const oy = tMidY - _rayOrig.y
        const oz = t.z - _rayOrig.z
        const proj = ox * _rayDir.x + oy * _rayDir.y + oz * _rayDir.z
        if (proj < 0.8 || proj > limit) continue
        const px = _rayOrig.x + _rayDir.x * proj
        const py = _rayOrig.y + _rayDir.y * proj
        const pz = _rayOrig.z + _rayDir.z * proj
        const horizSq = (px - t.x) ** 2 + (pz - t.z) ** 2
        if (py >= t.y - 0.08 && py <= t.y + t.height + 0.22 && horizSq <= rBase * rBase) {
          limit = proj
          best = { dist: proj, kind: kindLabel, target: t, headshot: py >= t.y + t.height * 0.78 }
        }
      }
      return best
    }

    const pHit = scanHumanTargets(trafficBus.policeTargets, 'police', hitDist)
    if (pHit) {
      hitDist = pHit.dist
      hitType = pHit.kind
      hitTarget = pHit.target
      hitHeadshot = pHit.headshot
    }
    const nHit = scanHumanTargets(trafficBus.npcTargets, 'npc', hitDist)
    if (nHit) {
      hitDist = nHit.dist
      hitType = nHit.kind
      hitTarget = nHit.target
      hitHeadshot = nHit.headshot
    }

    // Check nearby AI vehicles
    const bodies = trafficBus.aiBodies
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]
      const cy = b.y + b.height * 0.5
      const ox = b.x - _rayOrig.x
      const oy = cy - _rayOrig.y
      const oz = b.z - _rayOrig.z
      const proj = ox * _rayDir.x + oy * _rayDir.y + oz * _rayDir.z
      if (proj < 1.5 || proj > hitDist) continue
      const px = _rayOrig.x + _rayDir.x * proj
      const py = _rayOrig.y + _rayDir.y * proj
      const pz = _rayOrig.z + _rayDir.z * proj
      const r = Math.max(b.halfWidth, b.halfLength * 0.65)
      if ((px - b.x) ** 2 + (pz - b.z) ** 2 <= r * r && Math.abs(py - cy) <= b.height * 0.65) {
        hitDist = proj
        hitType = 'vehicle'
        hitTarget = null
        hitHeadshot = false
      }
    }

    // Target world point from camera ray
    _targetWorld.set(
      _rayOrig.x + _rayDir.x * hitDist,
      _rayOrig.y + _rayDir.y * hitDist,
      _rayOrig.z + _rayDir.z * hitDist,
    )

    // 2. Exact weapon muzzle socket -> target obstruction check (bullets don't pierce walls)
    const rig = mainRigRef.current
    if (rig) {
      getWeaponMuzzleWorldPos(rig, def, _muzzleWorld)
    } else {
      _muzzleWorld.set(g.x, g.y + (g.crouchActive ? 1.05 : 1.38), g.z)
    }

    _tracerDir.subVectors(_targetWorld, _muzzleWorld)
    const muzzleDist = _tracerDir.length()
    if (muzzleDist > 0.25) {
      _tracerDir.divideScalar(muzzleDist)
      const wallBetween = raycastBuildingDist(
        _muzzleWorld.x,
        _muzzleWorld.y,
        _muzzleWorld.z,
        _tracerDir.x,
        _tracerDir.y,
        _tracerDir.z,
        muzzleDist,
      )
      if (wallBetween < muzzleDist - 0.45) {
        _targetWorld.copy(_muzzleWorld).addScaledVector(_tracerDir, wallBetween)
        hitType = 'wall'
        hitTarget = null
        hitHeadshot = false
      }
    }

    // Apply SINGLE damage event and emit hit FX strictly on confirmed contact
    const finalHitType: 'none' | 'wall' | 'police' | 'npc' | 'vehicle' = hitType
    const resolvedTarget = hitTarget as PoliceHitTarget | null
    if ((finalHitType === 'police' || finalHitType === 'npc') && resolvedTarget) {
      const res = resolvedTarget.onHit?.(def.damage, {
        headshot: hitHeadshot,
        isMelee: false,
        hitPos: [_targetWorld.x, _targetWorld.y, _targetWorld.z],
        attackerName: 'Player',
        weaponLabel: def.label,
      })
      if (!res || res.dealt > 0) {
        g.hitMarkerTimer = hitHeadshot ? 0.24 : 0.16
        g.headshotMarker = hitHeadshot
        soundEngine.playHitMarker()
        queueHitFx(_targetWorld.x, _targetWorld.y, _targetWorld.z, hitHeadshot ? 'headshot' : 'blood')
      }
    } else if (finalHitType === 'vehicle') {
      g.hitMarkerTimer = 0.13
      g.headshotMarker = false
      soundEngine.playHitMarker()
      queueHitFx(_targetWorld.x, _targetWorld.y, _targetWorld.z, 'spark')
    } else if (finalHitType === 'wall') {
      queueHitFx(_targetWorld.x, _targetWorld.y, _targetWorld.z, 'spark')
    }

    // Update muzzle flash light at exact socket
    if (flashLightRef.current && bodyRef.current) {
      bodyRef.current.worldToLocal(flashLightRef.current.position.copy(_muzzleWorld))
    }

    // Position tracer streak from muzzle socket to impact point
    const tm = tracerMeshRef.current
    if (tm) {
      _tracerMid.addVectors(_muzzleWorld, _targetWorld).multiplyScalar(0.5)
      _tracerDir.subVectors(_targetWorld, _muzzleWorld)
      const len = Math.max(0.4, Math.min(95, _tracerDir.length()))
      _tracerDir.normalize()
      _tracerQ.setFromUnitVectors(_upAxis, _tracerDir)
      tm.position.copy(_tracerMid)
      tm.quaternion.copy(_tracerQ)
      tm.scale.set(1, len, 1)
      tm.visible = true
      g.tracerTimer = 0.048
    }

    // Transient impact flash only on actual surface/target hit (never on miss)
    const im = impactMeshRef.current
    if (im && finalHitType !== 'none') {
      im.position.copy(_targetWorld)
      im.scale.setScalar(hitHeadshot ? 0.24 : finalHitType === 'wall' ? 0.13 : 0.18)
      const mat = im.material as MeshBasicMaterial
      if (finalHitType === 'police' || finalHitType === 'npc') {
        mat.color.copy(hitHeadshot ? _colHeadGold : _colBlood)
      } else {
        mat.color.copy(_colSpark)
      }
      im.visible = true
      g.impactTimer = 0.085
    }

    emitPoliceOffence('gunshot', g.x, g.z)
    if (slot.mag === 0 && slot.reserve > 0) startReload()
  }

  const startReload = () => {
    const g = st.current
    if (g.weaponId === 'unarmed' || g.reloading || paused || arrested) return
    const def = getWeaponDef(g.weaponId)
    const slot = weaponSaveRef.current.ammo[g.weaponId]
    if (!slot || slot.mag >= def.magSize || slot.reserve <= 0) return
    g.reloading = true
    g.reloadTimer = def.reloadTime
    g.firing = false
    soundEngine.playReload()
    g.statusText = `Reloading ${def.label}...`
    g.statusTimer = def.reloadTime
  }

  // Pointer orbit look + desktop pointer lock + LMB fire / RMB aim
  useEffect(() => {
    const el = gl.domElement
    const getLookSens = () => {
      const cfg = combatRef.current
      const wDef = getWeaponDef(st.current.weaponId)
      if (st.current.aiming) {
        return 0.0052 * cfg.cameraSensitivity * (wDef.category === 'sniper' ? cfg.adsSensitivity : cfg.aimSensitivity)
      }
      return 0.0062 * cfg.cameraSensitivity
    }
    const onDown = (e: PointerEvent) => {
      if (paused || arrested) return
      if (e.pointerType === 'mouse' && e.button === 2) {
        if (st.current.weaponId !== 'unarmed') st.current.aiming = true
        return
      }
      if (e.pointerType === 'mouse' && e.button === 0 && st.current.weaponId !== 'unarmed') {
        st.current.firing = true
        performShot()
        if (document.pointerLockElement !== el && el.requestPointerLock) {
          try {
            el.requestPointerLock()
          } catch {
            // iframe may restrict pointer lock — drag fallback works seamlessly
          }
        }
        return
      }
      if (st.current.dragging) return
      st.current.dragging = true
      st.current.pointerId = e.pointerId
      st.current.lastX = e.clientX
      st.current.lastY = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (paused || arrested) return
      const sens = getLookSens()
      if (document.pointerLockElement === el) {
        st.current.camYaw -= e.movementX * sens
        st.current.camPitch = Math.max(-0.28, Math.min(1.05, st.current.camPitch + e.movementY * (sens * 0.78)))
        return
      }
      if (!st.current.dragging || e.pointerId !== st.current.pointerId) return
      const dx = e.clientX - st.current.lastX
      const dy = e.clientY - st.current.lastY
      st.current.lastX = e.clientX
      st.current.lastY = e.clientY
      st.current.camYaw -= dx * sens
      st.current.camPitch = Math.max(-0.28, Math.min(1.05, st.current.camPitch + dy * (sens * 0.78)))
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 2) {
        st.current.aiming = false
      }
      if (e.pointerType === 'mouse' && e.button === 0) {
        st.current.firing = false
      }
      if (e.pointerId === st.current.pointerId) {
        st.current.dragging = false
        st.current.pointerId = -1
      }
    }
    const onBlur = () => {
      st.current.firing = false
      st.current.aiming = false
      st.current.dragging = false
      st.current.pointerId = -1
    }
    const onVis = () => {
      if (document.hidden) onBlur()
    }
    const onLockChange = () => {
      st.current.pointerLocked = document.pointerLockElement === el
    }
    const onCtx = (e: MouseEvent) => {
      if (st.current.weaponId !== 'unarmed') e.preventDefault()
    }
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('contextmenu', onCtx)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVis)
    document.addEventListener('pointerlockchange', onLockChange)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('contextmenu', onCtx)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVis)
      document.removeEventListener('pointerlockchange', onLockChange)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, camera, paused, arrested])

  // Keyboard & HUD custom action triggers
  useEffect(() => {
    const enterNearest = () => {
      if (enteringLockRef.current || arrested) return
      const g = st.current
      const near = findNearestVehicle(g.x, g.z)
      if (!near) {
        g.statusText = 'Move closer to a vehicle to enter'
        g.statusTimer = 2.0
        return
      }
      if (near.locked) {
        g.statusText = `${near.label} is locked!`
        g.statusTimer = 2.2
        return
      }
      enteringLockRef.current = true
      if (document.pointerLockElement) document.exitPointerLock?.()
      if (near.source === 'ai' && near.ai && onEnterAiVehicle) {
        onEnterAiVehicle(near.ai)
      } else {
        onEnterVehicle()
      }
    }

    const selectWeapon = (id: WeaponId) => {
      const g = st.current
      if (g.weaponId === id) return
      g.weaponId = id
      g.reloading = false
      g.reloadTimer = 0
      g.switchTimer = 0.28
      g.firing = false
      if (id === 'unarmed') {
        g.aiming = false
        if (document.pointerLockElement) document.exitPointerLock?.()
      }
      weaponSaveRef.current.selectedId = id
      saveWeaponSave(weaponSaveRef.current)
      syncWeaponAttachment(id)
      const def = getWeaponDef(id)
      g.statusText =
        id === 'unarmed'
          ? 'Holstered weapon'
          : `Equipped ${def.label}${def.opticType === 'scope_4x' ? ' (4× Scope)' : def.opticType === 'red_dot' ? ' (Red-Dot)' : def.opticType === 'iron_sight' ? ' (Iron Sight)' : ''}`
      g.statusTimer = 1.9
    }

    const triggerAction = (code: string) => {
      if (paused || arrested) return
      const g = st.current
      if (code === 'ACT_JUMP' || code === 'Space') {
        if (g.grounded && g.action !== 'swim') {
          g.vy = 6.2
          g.grounded = false
          g.crouchActive = false
          g.danceActive = false
          g.sitActive = false
        }
      }
      if (code === 'ACT_CROUCH' || code === 'KeyC') {
        if (g.action !== 'swim') {
          g.crouchActive = !g.crouchActive
          g.sitActive = false
          g.danceActive = false
        }
      }
      if (code === 'Digit0') selectWeapon('unarmed')
      if (code === 'Digit1') selectWeapon('m416')
      if (code === 'Digit2') selectWeapon('akm')
      if (code === 'Digit3') selectWeapon('awm')
      if (code.startsWith('ACT_WEAPON:')) {
        const wid = code.split(':')[1] as WeaponId
        if (wid === 'unarmed' || wid === 'm416' || wid === 'akm' || wid === 'awm') selectWeapon(wid)
      }
      if (code === 'ACT_RELOAD' || code === 'KeyR') startReload()
      if (code === 'ACT_AIM_TOGGLE') {
        if (g.weaponId !== 'unarmed') g.aiming = !g.aiming
      }
      if (code === 'ACT_FIRE_DOWN') {
        if (g.weaponId !== 'unarmed') {
          g.firing = true
          performShot()
        }
      }
      if (code === 'ACT_FIRE_UP') {
        g.firing = false
      }
      if (code === 'ACT_DANCE' || code === 'KeyG') {
        if (g.action === 'swim') return
        if (!g.danceActive) {
          g.danceActive = true
          g.sitActive = false
          g.crouchActive = false
          g.statusText = `Dancing (${g.danceStyle.toUpperCase()}) · tap again to switch style`
        } else {
          const order: DanceStyle[] = ['bhangra', 'house', 'classical']
          const idx = order.indexOf(g.danceStyle)
          if (idx < order.length - 1) {
            g.danceStyle = order[idx + 1]
            g.statusText = `Dance: ${g.danceStyle.toUpperCase()}`
          } else {
            g.danceActive = false
            g.statusText = 'Stopped dancing'
          }
        }
        g.statusTimer = 2.6
        if (g.danceActive) onNpcReact?.('dance', g.x, g.z)
      }
      if (code === 'ACT_FIGHT' || code === 'KeyJ') {
        if (g.action === 'swim') return
        g.danceActive = false
        g.sitActive = false
        g.crouchActive = false
        g.fightTimer = 0.42
        g.fightCombo = (g.fightCombo + 1) % 3
        const labels = ['Left Jab!', 'Right Hook!', 'Spin Kick!']
        g.statusText = labels[g.fightCombo]
        g.statusTimer = 1.4

        // Check melee hit strictly within reach & front cone — zero FX when swinging at air!
        const fx = Math.sin(g.yaw)
        const fz = Math.cos(g.yaw)
        let bestTarget: PoliceHitTarget | null = null
        let bestDist = 2.75
        const scanMelee = (arr: PoliceHitTarget[]) => {
          for (let i = 0; i < arr.length; i++) {
            const t = arr[i]
            const dx = t.x - g.x
            const dz = t.z - g.z
            const d = Math.hypot(dx, dz)
            if (d > bestDist || d < 0.01) continue
            const dot = (dx / d) * fx + (dz / d) * fz
            if (dot >= 0.12 || d < 1.35) {
              bestDist = d
              bestTarget = t
            }
          }
        }
        scanMelee(trafficBus.npcTargets)
        scanMelee(trafficBus.policeTargets)

        if (bestTarget) {
          const hitT = bestTarget as PoliceHitTarget
          const hx = hitT.x
          const hy = hitT.y + hitT.height * 0.68
          const hz = hitT.z
          const res = hitT.onHit?.(20, {
            headshot: false,
            isMelee: true,
            hitPos: [hx, hy, hz],
            attackerName: 'Player',
            weaponLabel: 'Fist',
          })
          if (!res || res.dealt > 0) {
            g.hitMarkerTimer = 0.18
            g.headshotMarker = false
            soundEngine.playHitMarker()
            queueHitFx(hx, hy, hz, 'fist')
          }
        }

        emitPoliceOffence('fight', g.x, g.z)
        onNpcReact?.('fight', g.x, g.z)
      }
      if (code === 'ACT_SIT' || code === 'KeyB') {
        if (g.action === 'swim') return
        g.sitActive = !g.sitActive
        g.crouchActive = false
        g.danceActive = false
        g.statusText = g.sitActive ? 'Sitting & resting (+HP slowly)' : 'Standing up'
        g.statusTimer = 2.0
      }
      if (code === 'ACT_INTERACT' || code === 'KeyE') {
        const nearShop = SHOP_OUTLETS.find((s) => Math.hypot(s.pickup[0] - g.x, s.pickup[1] - g.z) < 6.5 || Math.hypot(s.x - g.x, s.z - g.z) < 6.2)
        if (nearShop) {
          if (document.pointerLockElement) document.exitPointerLock?.()
          onOpenShop(nearShop)
          return
        }
        const nearVeh = findNearestVehicle(g.x, g.z)
        if (nearVeh && !nearVeh.locked) {
          enterNearest()
          return
        }
        g.talkTimer = 1.6
        g.danceActive = false
        let speaker = ''
        let bestD = 6.0
        for (let i = 0; i < trafficBus.policeTargets.length; i++) {
          const t = trafficBus.policeTargets[i]
          if (t.kind !== 'officer') continue
          const d = Math.hypot(t.x - g.x, t.z - g.z)
          if (d < bestD) {
            bestD = d
            speaker = t.displayName || getStableOfficerName(t.id)
          }
        }
        for (let i = 0; i < trafficBus.npcTargets.length; i++) {
          const t = trafficBus.npcTargets[i]
          const d = Math.hypot(t.x - g.x, t.z - g.z)
          if (d < bestD) {
            bestD = d
            speaker = t.displayName || getStableNpcName(t.id)
          }
        }
        const line = NPC_CHAT_LINES[Math.floor(Math.random() * NPC_CHAT_LINES.length)]
        g.statusText = speaker ? `${speaker}: ${line}` : line
        g.statusTimer = 3.2
        onInteraction?.()
        onNpcReact?.('talk', g.x, g.z)
      }
      if (code === 'ACT_ENTER_VEH' || code === 'KeyU' || code === 'KeyF' || code === 'Enter') {
        enterNearest()
      }
    }

    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') e.preventDefault()
      keys.current.add(e.code)
      if (!e.repeat) triggerAction(e.code)
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const tap = (e: Event) => triggerAction((e as CustomEvent<string>).detail)
    addEventListener('keydown', down)
    addEventListener('keyup', up)
    addEventListener('playeraction', tap)
    return () => {
      removeEventListener('keydown', down)
      removeEventListener('keyup', up)
      removeEventListener('playeraction', tap)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, paused, arrested, parkedVehiclePos, parkedVehicleLabel, onEnterVehicle, onEnterAiVehicle, onOpenShop, onWantedChange, onNpcReact])

  useFrame((_, raw) => {
    if (paused) return
    const dt = Math.min(raw, 0.05)
    const g = st.current
    const cfg = combatRef.current
    g.animT += dt

    if (g.statusTimer > 0) {
      g.statusTimer -= dt
      if (g.statusTimer <= 0) g.statusText = ''
    }
    if (g.fightTimer > 0) g.fightTimer = Math.max(0, g.fightTimer - dt)
    if (g.talkTimer > 0) g.talkTimer = Math.max(0, g.talkTimer - dt)
    if (g.fireCooldown > 0) g.fireCooldown = Math.max(0, g.fireCooldown - dt)
    if (g.hitMarkerTimer > 0) {
      g.hitMarkerTimer = Math.max(0, g.hitMarkerTimer - dt)
      if (g.hitMarkerTimer <= 0) g.headshotMarker = false
    }
    if (g.switchTimer > 0) g.switchTimer = Math.max(0, g.switchTimer - dt)
    g.recoilKick = 0
    g.spreadBloom = 0
    if (g.landCompress > 0) g.landCompress = Math.max(0, g.landCompress - dt * 4.5)

    if (g.hitReactTimer > 0) g.hitReactTimer = Math.max(0, g.hitReactTimer - dt)
    if (g.isDead) {
      g.deathTimer += dt
      g.firing = false
      g.aiming = false
      g.vx = 0
      g.vz = 0
      trafficBus.playerDead = true
      trafficBus.playerHp = 0
    } else {
      trafficBus.playerDead = false
      trafficBus.playerHp = g.hpLocal
    }

    // Drain incoming player damage from attacking NPCs / police officers
    if (trafficBus.pendingPlayerDamage.length > 0) {
      const dmgQueue = trafficBus.pendingPlayerDamage.splice(0, trafficBus.pendingPlayerDamage.length)
      const shielded = Date.now() < trafficBus.playerSpawnShieldUntil
      if (!arrested && !g.isDead && !shielded) {
        let hpChanged = false
        for (let i = 0; i < dmgQueue.length; i++) {
          const ev = dmgQueue[i]
          if (ev.damage <= 0) continue
          g.hpLocal = Math.max(0, g.hpLocal - ev.damage)
          g.lastAttackerName = ev.attackerName || 'Hostile'
          g.lastAttackerWeapon = ev.weaponLabel || 'Attack'
          g.hitReactTimer = 0.28
          hpChanged = true
        }
        if (hpChanged) {
          trafficBus.playerHp = g.hpLocal
          onHpChange(Math.round(g.hpLocal))
          if (g.hpLocal <= 0 && !g.deathReported) {
            g.deathReported = true
            g.isDead = true
            g.deathTimer = 0
            g.firing = false
            g.aiming = false
            g.vx = 0
            g.vz = 0
            trafficBus.playerDead = true
            emitElimination(
              g.lastAttackerName,
              'Player',
              g.lastAttackerWeapon,
              `player_death_${Math.floor(Date.now() / 1500)}`,
            )
            g.statusText = `Downed by ${g.lastAttackerName}`
            g.statusTimer = 3.0
            if (onPlayerDeath) {
              onPlayerDeath(g.lastAttackerName, g.lastAttackerWeapon)
            } else {
              onDrownRespawn()
            }
          }
        }
      }
    }

    // Spawn pooled 3D hit-FX bursts strictly from confirmed hit events
    if (trafficBus.pendingHitFx.length > 0) {
      const events = trafficBus.pendingHitFx.splice(0, trafficBus.pendingHitFx.length)
      const pool = fxPoolRef.current
      for (let eIdx = 0; eIdx < events.length; eIdx++) {
        const ev = events[eIdx]
        const count = ev.kind === 'headshot' ? 6 : ev.kind === 'blood' ? 5 : ev.kind === 'fist' ? 4 : 3
        for (let k = 0; k < count; k++) {
          const p = pool[fxCursorRef.current % FX_POOL_SIZE]
          fxCursorRef.current = (fxCursorRef.current + 1) % FX_POOL_SIZE
          const ang = Math.random() * Math.PI * 2
          const spd = ev.kind === 'headshot' ? 2.4 + Math.random() * 2.4 : 1.4 + Math.random() * 1.9
          p.active = true
          p.x = ev.x + (Math.random() - 0.5) * 0.12
          p.y = ev.y + (Math.random() - 0.5) * 0.12
          p.z = ev.z + (Math.random() - 0.5) * 0.12
          p.vx = Math.cos(ang) * spd
          p.vy = (ev.kind === 'headshot' ? 1.8 : 1.1) + Math.random() * 1.6
          p.vz = Math.sin(ang) * spd
          p.maxLife = ev.kind === 'headshot' ? 0.34 : 0.24
          p.life = p.maxLife
          p.size = ev.kind === 'headshot' ? 0.085 : ev.kind === 'blood' ? 0.07 : 0.055
          p.colorHex =
            ev.kind === 'headshot'
              ? k % 2 === 0
                ? _colHeadGold.getHex()
                : _colHeadRed.getHex()
              : ev.kind === 'blood'
                ? _colBlood.getHex()
                : ev.kind === 'fist'
                  ? _colFist.getHex()
                  : _colSpark.getHex()
        }
      }
    }

    // Animate pooled hit-FX spheres (zero allocations)
    {
      const pool = fxPoolRef.current
      for (let i = 0; i < FX_POOL_SIZE; i++) {
        const p = pool[i]
        const mesh = fxMeshRefs.current[i]
        if (!p.active) {
          if (mesh && mesh.visible) mesh.visible = false
          continue
        }
        p.life -= dt
        if (p.life <= 0) {
          p.active = false
          if (mesh) mesh.visible = false
          continue
        }
        p.vy -= 9.5 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        if (mesh) {
          const frac = Math.max(0.05, p.life / p.maxLife)
          mesh.visible = true
          mesh.position.set(p.x, p.y, p.z)
          mesh.scale.setScalar(p.size * (0.45 + frac * 0.85))
          const mat = mesh.material as MeshBasicMaterial
          mat.color.setHex(p.colorHex)
          mat.opacity = frac * 0.92
        }
      }
    }

    if (g.muzzleFlashTimer > 0) {
      g.muzzleFlashTimer = Math.max(0, g.muzzleFlashTimer - dt)
      if (flashLightRef.current) flashLightRef.current.intensity = g.muzzleFlashTimer > 0 ? 18 : 0
    } else if (flashLightRef.current && flashLightRef.current.intensity !== 0) {
      flashLightRef.current.intensity = 0
    }
    if (g.tracerTimer > 0) {
      g.tracerTimer = Math.max(0, g.tracerTimer - dt)
      if (g.tracerTimer <= 0 && tracerMeshRef.current) tracerMeshRef.current.visible = false
    }
    if (g.impactTimer > 0) {
      g.impactTimer = Math.max(0, g.impactTimer - dt)
      if (g.impactTimer <= 0 && impactMeshRef.current) impactMeshRef.current.visible = false
    }

    // Freeze controls cleanly during police arrest recovery or player death collapse
    const controlsLocked = arrested || g.isDead
    if (controlsLocked) {
      g.firing = false
      g.vx = 0
      g.vz = 0
    }

    // Reload completion
    if (g.reloading && !controlsLocked) {
      g.reloadTimer -= dt
      if (g.reloadTimer <= 0) {
        g.reloading = false
        g.reloadTimer = 0
        if (g.weaponId !== 'unarmed') {
          const def = getWeaponDef(g.weaponId)
          const slot = weaponSaveRef.current.ammo[g.weaponId]
          if (slot) {
            const take = Math.min(def.magSize - slot.mag, slot.reserve)
            slot.mag += take
            slot.reserve -= take
            saveWeaponSave(weaponSaveRef.current)
          }
        }
      }
    }

    // Full-auto sustained fire for M416 / AKM
    if (!controlsLocked && g.firing && g.weaponId !== 'unarmed' && !g.reloading && g.switchTimer <= 0 && g.fireCooldown <= 0) {
      if (getWeaponDef(g.weaponId).auto) performShot()
    }

    // Input movement relative to camera yaw (keyboard + BGMI virtual joystick preserved 100%)
    const k = keys.current
    const kbFwd = controlsLocked ? 0 : Number(k.has('KeyW')) - Number(k.has('KeyS'))
    const kbStrafe = controlsLocked ? 0 : Number(k.has('KeyD')) - Number(k.has('KeyA'))
    const joy = controlsLocked ? undefined : moveVecRef?.current
    const joyMag = joy ? Math.hypot(joy.x, joy.y) : 0
    const fwd = joy && joyMag > 0.08 ? joy.y : kbFwd
    const strafe = joy && joyMag > 0.08 ? joy.x : kbStrafe
    const inputMag = Math.min(1, Math.hypot(fwd, strafe))
    const sprint = !controlsLocked && (k.has('ShiftLeft') || k.has('ShiftRight') || Boolean(joy?.sprint)) && !g.aiming && !g.crouchActive
    const moving = inputMag > 0.08

    const water = sampleWater(g.x, g.z)
    const swimming = water.inWater && !water.isOnBridge && water.depth > 0.55

    if (trafficBus.recentAccidentAt > g.lastAccidentSeen) {
      g.lastAccidentSeen = trafficBus.recentAccidentAt
      if (Math.hypot(trafficBus.recentAccidentPos[0] - g.x, trafficBus.recentAccidentPos[1] - g.z) < 28) {
        g.statusText = 'Whoa! Vehicle accident nearby!'
        g.statusTimer = 2.6
      }
    }

    const maxSpeed = swimming
      ? (sprint ? 5.2 : 3.6)
      : g.crouchActive
        ? (g.aiming ? 2.2 : 2.9)
        : g.aiming
          ? 3.1
          : sprint
            ? 8.9
            : inputMag > 0.85
              ? 7.2
              : inputMag > 0.5
                ? 5.0
                : 2.8
    const targetSpeed = moving ? maxSpeed * Math.max(0.35, inputMag) : 0

    let targetVx = 0
    let targetVz = 0
    if (moving) {
      g.danceActive = false
      g.sitActive = false
      const nx = fwd / (Math.hypot(fwd, strafe) || 1)
      const ny = strafe / (Math.hypot(fwd, strafe) || 1)
      const mx = Math.sin(g.camYaw) * nx - Math.cos(g.camYaw) * ny
      const mz = Math.cos(g.camYaw) * nx + Math.sin(g.camYaw) * ny
      targetVx = mx * targetSpeed
      targetVz = mz * targetSpeed

      const desiredYaw = g.weaponId !== 'unarmed' || g.aiming ? g.camYaw : Math.atan2(mx, mz)
      let diff = desiredYaw - g.yaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      g.yaw += diff * Math.min(1, dt * 13)
      g.turnLean += (Math.max(-0.18, Math.min(0.18, diff * 0.25)) - g.turnLean) * Math.min(1, dt * 10)
    } else {
      if (g.aiming || g.weaponId !== 'unarmed') {
        let diff = g.camYaw - g.yaw
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        g.yaw += diff * Math.min(1, dt * 14)
      }
      g.turnLean *= Math.max(0, 1 - dt * 10)
    }

    const accel = moving ? 12.0 : 14.0
    g.vx += (targetVx - g.vx) * Math.min(1, dt * accel)
    g.vz += (targetVz - g.vz) * Math.min(1, dt * accel)
    const groundSpeed = Math.hypot(g.vx, g.vz)

    if (groundSpeed > 0.04) {
      const dx = g.vx * dt
      const dz = g.vz * dt
      const oldX = g.x
      const oldZ = g.z
      // Smooth wall sliding with realistic human radius (0.38m)
      if (!blocked(g.x + dx, g.z, built, owned, HUMAN_COLLISION_RADIUS)) {
        g.x += dx
      } else {
        g.vx *= 0.12
      }
      if (!blocked(g.x, g.z + dz, built, owned, HUMAN_COLLISION_RADIUS)) {
        g.z += dz
      } else {
        g.vz *= 0.12
      }

      // Soft separation against nearby AI vehicles & player's parked vehicle
      const bodies = trafficBus.aiBodies
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]
        const dxV = g.x - b.x
        const dzV = g.z - b.z
        const minD = Math.max(b.halfWidth, b.halfLength * 0.55) + HUMAN_COLLISION_RADIUS
        const dSq = dxV * dxV + dzV * dzV
        if (dSq > 0.001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq)
          const push = (minD - d) * 0.65
          const nx = g.x + (dxV / d) * push
          const nz = g.z + (dzV / d) * push
          if (!blocked(nx, nz, built, owned, HUMAN_COLLISION_RADIUS)) {
            g.x = nx
            g.z = nz
          }
        }
      }

      const stepDist = Math.hypot(g.x - oldX, g.z - oldZ)
      if (stepDist > 0.001) {
        onWalkDelta?.(stepDist)
        g.stridePhase += stepDist * (groundSpeed > 6 ? 1.75 : g.crouchActive ? 2.85 : 2.35)
      }
    }

    // Periodic stuck recovery (if player somehow gets pushed inside a building)
    g.stuckCheckTimer += dt
    if (g.stuckCheckTimer > 0.6) {
      g.stuckCheckTimer = 0
      const unstuck = resolveUnstuckPosition(g.x, g.z, built, owned, HUMAN_COLLISION_RADIUS)
      if (unstuck) {
        g.x = unstuck[0]
        g.z = unstuck[1]
        g.vx = 0
        g.vz = 0
      }
    }

    if (swimming) {
      const targetY = water.waterY - 0.55 + Math.sin(g.animT * 3.4) * 0.08
      g.y += (targetY - g.y) * Math.min(1, dt * 7)
      g.vy = 0
      g.grounded = false
      g.crouchActive = false
      g.action = 'swim'
      splashRef.current = {
        active: true,
        x: g.x,
        y: water.waterY,
        z: g.z,
        intensity: moving ? 0.65 : 0.25,
        speed: moving ? groundSpeed : 0.5,
      }
      if (water.depth > 1.8) {
        g.oxygen = Math.max(0, g.oxygen - dt * 4.5)
        if (g.oxygen <= 0) {
          g.hpLocal = Math.max(0, g.hpLocal - dt * 12)
          onHpChange(Math.round(g.hpLocal))
          g.statusText = 'Out of breath! Swim to shore!'
          g.statusTimer = 1.0
          if (g.hpLocal <= 0 && !g.deathReported) {
            g.deathReported = true
            g.isDead = true
            g.deathTimer = 0
            g.oxygen = 100
            trafficBus.playerDead = true
            trafficBus.playerHp = 0
            if (onPlayerDeath) {
              onPlayerDeath('Deep Water', 'Drowning')
            } else {
              g.hpLocal = 100
              onHpChange(100)
              onDrownRespawn()
            }
          }
        }
      } else {
        g.oxygen = Math.min(100, g.oxygen + dt * 16)
      }
    } else {
      const groundY = getKarnatakaSurfaceY(g.x, g.z)
      if (water.inWater && !water.isOnBridge) {
        splashRef.current = {
          active: moving,
          x: g.x,
          y: water.waterY,
          z: g.z,
          intensity: moving ? 0.3 : 0,
          speed: groundSpeed,
        }
      } else {
        splashRef.current.active = false
      }
      g.oxygen = Math.min(100, g.oxygen + dt * 28)
      if (g.sitActive && g.hpLocal < 100) g.hpLocal = Math.min(100, g.hpLocal + dt * 3.5)

      g.wasGrounded = g.grounded
      g.vy -= 16.5 * dt
      g.y += g.vy * dt
      if (g.y <= groundY) {
        if (!g.wasGrounded && g.vy < -3.2) {
          g.landCompress = Math.min(1, Math.abs(g.vy) / 10)
        }
        g.y = groundY
        g.vy = 0
        g.grounded = true
      }

      if (g.fightTimer > 0) g.action = 'fight'
      else if (g.danceActive) g.action = 'dance'
      else if (g.sitActive) g.action = 'sit'
      else if (!g.grounded) g.action = 'jump'
      else if (g.talkTimer > 0) g.action = 'talk'
      else if (moving) g.action = sprint ? 'run' : 'walk'
      else g.action = g.crouchActive ? 'crouch' : 'idle'
    }

    world.player = [g.x, g.z]
    if (osmWorld.isReady()) {
      osmWorld.playerX = g.x
      osmWorld.playerY = g.y
      osmWorld.playerZ = g.z
    }

    if (bodyRef.current) {
      if (g.isDead) {
        // Smooth fall-to-ground collapse animation (pitch backward ~86° & settle onto asphalt)
        const fallT = Math.min(1, g.deathTimer / 0.85)
        const ease = 1 - Math.pow(1 - fallT, 3)
        bodyRef.current.position.set(g.x, g.y + 0.12 * ease, g.z)
        bodyRef.current.rotation.set(-ease * (Math.PI * 0.48), g.yaw, ease * 0.14)
      } else {
        // Brief visible backward hit flinch when struck by police baton or NPC
        const flinchPitch = g.hitReactTimer > 0 ? -Math.sin((g.hitReactTimer / 0.28) * Math.PI) * 0.22 : 0
        bodyRef.current.position.set(g.x, g.y, g.z)
        bodyRef.current.rotation.set(flinchPitch, g.yaw, 0)
      }
    }
    const wDef = getWeaponDef(g.weaponId)
    const rig = mainRigRef.current

    // Smooth Free Fire / BGMI-style 3rd-person, over-shoulder, red-dot/iron & 4x sniper scope camera
    const isArmed = g.weaponId !== 'unarmed'
    const targetAimBlend = isArmed && g.aiming && !arrested ? 1 : 0
    g.aimBlend += (targetAimBlend - g.aimBlend) * Math.min(1, dt * 11.5)
    const ab = g.aimBlend
    const isScope4x = isArmed && wDef.opticType === 'scope_4x' && ab > 0.62

    // Hide character body only inside full 4x scope lens so sight is crystal clear
    if (bodyRef.current) {
      bodyRef.current.visible = !isScope4x
    }

    const baseFov = 56
    const targetFov = isArmed ? baseFov + (wDef.aimFov - baseFov) * ab : baseFov
    if (camera instanceof PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.15) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12)
      camera.updateProjectionMatrix()
    }

    const hipDist = isArmed ? Math.min(cfg.cameraDistance, 4.4) : cfg.cameraDistance
    const adsDist = wDef.opticType === 'scope_4x' ? 0.42 : 2.35
    const baseDist = hipDist + (adsDist - hipDist) * ab

    const hipShoulder = cfg.shoulderOffset ? (isArmed ? 0.56 : 0.34) : 0
    const adsShoulder = wDef.opticType === 'scope_4x' ? 0.0 : wDef.attachment.aimOffset[0]
    const shoulderRight = hipShoulder + (adsShoulder - hipShoulder) * ab
    const sx = -Math.cos(g.camYaw) * shoulderRight
    const sz = Math.sin(g.camYaw) * shoulderRight
    const crouchEyeDrop = g.crouchActive ? -0.34 : 0
    const anchorY = g.y + (1.72 + (1.56 - 1.72) * ab) + crouchEyeDrop

    let desiredX = g.x + sx - Math.sin(g.camYaw) * Math.cos(g.camPitch) * baseDist
    let desiredY = Math.max(g.y + 0.85, anchorY + Math.sin(g.camPitch) * baseDist)
    let desiredZ = g.z + sz - Math.cos(g.camYaw) * Math.cos(g.camPitch) * baseDist

    // Camera wall collision pull-in so the camera never clips inside buildings
    if (!isScope4x) {
      const camVecX = desiredX - g.x
      const camVecZ = desiredZ - g.z
      const camHoriz = Math.hypot(camVecX, camVecZ)
      if (camHoriz > 0.5) {
        const steps = 6
        for (let i = 1; i <= steps; i++) {
          const frac = i / steps
          const tx = g.x + camVecX * frac
          const tz = g.z + camVecZ * frac
          if (blocked(tx, tz, built, owned, 0.32)) {
            const safeFrac = Math.max(0.24, (i - 0.8) / steps)
            desiredX = g.x + camVecX * safeFrac
            desiredZ = g.z + camVecZ * safeFrac
            desiredY = anchorY + Math.sin(g.camPitch) * (baseDist * safeFrac)
            break
          }
        }
      }
    }

    const camAlpha = dt > 0 ? 1 - Math.exp(-(12.5 + ab * 5) * dt) : 1
    _camPos.set(desiredX, desiredY, desiredZ)
    camera.up.set(0, 1, 0)
    camera.position.lerp(_camPos, camAlpha)

    if (wDef.opticType === 'scope_4x' && ab > 0.55) {
      // Pure forward sightline aligned straight down the scope center
      _lookTarget.set(
        g.x + Math.sin(g.camYaw) * 40,
        anchorY - Math.sin(g.camPitch) * 40,
        g.z + Math.cos(g.camYaw) * 40,
      )
    } else {
      _lookTarget.set(
        g.x + sx * 0.65,
        g.y + (1.38 + (1.50 - 1.38) * ab) + crouchEyeDrop + wDef.attachment.aimOffset[1] * ab,
        g.z + sz * 0.65,
      )
    }
    if (_look.lengthSq() < 1e-6) _look.copy(_lookTarget)
    else _look.lerp(_lookTarget, dt > 0 ? 1 - Math.exp(-16 * dt) : 1)
    camera.lookAt(_look)
    camera.updateMatrixWorld(true)

    // Update character rig & weapon barrel AFTER camera update so the barrel aligns 1:1 with live crosshair!
    if (rig) {
      let yawDiff = g.camYaw - g.yaw
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2

      camera.getWorldPosition(_rayOrig)
      camera.getWorldDirection(_rayDir)
      const aimDist = isArmed ? 38 : 20
      _targetWorld.copy(_rayOrig).addScaledVector(_rayDir, aimDist)

      updateMainCharacterOnFootPose(rig, {
        action: g.action === 'crouch' ? 'idle' : g.action,
        danceStyle: g.danceStyle,
        fightCombo: g.fightCombo,
        fightProgress: g.fightTimer > 0 ? 1 - g.fightTimer / 0.42 : 0,
        groundSpeed,
        stridePhase: g.stridePhase,
        turnLean: g.turnLean,
        elapsed: g.animT,
        dt,
        weaponEquipped: isArmed,
        weaponDef: wDef,
        aiming: g.aiming,
        recoilKick: 0,
        crouch: g.crouchActive,
        landCompress: g.landCompress,
        aimPitch: g.camPitch,
        aimYawOffset: isArmed ? yawDiff : 0,
        aimTargetWorld: isArmed ? [_targetWorld.x, _targetWorld.y, _targetWorld.z] : undefined,
        aimWorldDir: isArmed ? [_rayDir.x, _rayDir.y, _rayDir.z] : undefined,
        reloading: g.reloading,
        reloadProgress: g.reloading ? 1 - g.reloadTimer / Math.max(0.1, wDef.reloadTime) : 0,
        switching: g.switchTimer > 0,
        switchProgress: g.switchTimer > 0 ? 1 - g.switchTimer / 0.28 : 0,
      })
    }

    // Project active damaged NPC / police health bars to screen space (hide if >45m, dead, or >6.5s idle)
    const bars = trafficBus.activeHealthBars
    if (bars.length > 0) {
      const nowMs = Date.now()
      const rect = gl.domElement.getBoundingClientRect()
      const toRemove: string[] = []
      const findLiveTarget = (id: string): PoliceHitTarget | undefined => {
        for (let i = 0; i < trafficBus.policeTargets.length; i++) {
          if (trafficBus.policeTargets[i].id === id) return trafficBus.policeTargets[i]
        }
        for (let i = 0; i < trafficBus.npcTargets.length; i++) {
          if (trafficBus.npcTargets[i].id === id) return trafficBus.npcTargets[i]
        }
        return undefined
      }
      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i]
        const live = findLiveTarget(bar.id)
        if (!live || live.hp <= 0 || bar.hp <= 0 || nowMs - bar.lastHitAt > 6500) {
          toRemove.push(bar.id)
          continue
        }
        const dist = Math.hypot(live.x - g.x, live.z - g.z)
        if (dist > 45) {
          toRemove.push(bar.id)
          continue
        }
        bar.hp = live.hp
        bar.dist = dist
        _projVec.set(live.x, live.y + live.height + 0.38, live.z).project(camera)
        if (_projVec.z < -1 || _projVec.z > 1) {
          bar.screenX = -9999
          bar.screenY = -9999
        } else {
          bar.screenX = rect.left + (_projVec.x * 0.5 + 0.5) * rect.width
          bar.screenY = rect.top + (-_projVec.y * 0.5 + 0.5) * rect.height
        }
      }
      for (let i = 0; i < toRemove.length; i++) removeHealthBar(toRemove[i])
    }

    if ((g.tick += dt) > 0.08) {
      g.tick = 0
      const nearShop =
        SHOP_OUTLETS.find((s) => Math.hypot(s.pickup[0] - g.x, s.pickup[1] - g.z) < 6.5 || Math.hypot(s.x - g.x, s.z - g.z) < 6.2) ?? null
      const nearVehicle = findNearestVehicle(g.x, g.z)
      const pDist = Math.hypot(parkedVehiclePos[0] - g.x, parkedVehiclePos[1] - g.z)

      // Never broadcast random ambient NPC names to the top/middle of the screen.
      // Names stay available internally for kill feed & explicit interaction/damage bars.
      const nearNpcName = ''
      const nearNpc = false
      const ammoSlot = g.weaponId !== 'unarmed' ? weaponSaveRef.current.ammo[g.weaponId] : null
      const spreadPx = Math.round(
        (g.aiming ? 5 : 11) + g.spreadBloom * 14 + (groundSpeed > 1.0 ? 5 : 0) - (g.crouchActive ? 3 : 0),
      )
      onHud({
        x: g.x,
        y: g.y,
        z: g.z,
        yaw: g.yaw,
        action: g.action,
        danceStyle: g.danceStyle,
        hp: Math.round(g.hpLocal),
        oxygen: Math.round(g.oxygen),
        wanted: g.wantedLocal,
        inWater: water.inWater,
        waterDepth: Math.round(water.depth * 10) / 10,
        waterBody: water.bodyName,
        nearShop,
        nearVehicleDist: Math.round((nearVehicle?.dist ?? pDist) * 10) / 10,
        nearVehicle,
        nearNpc,
        nearNpcName,
        statusText: g.statusText,
        weaponId: g.weaponId,
        weaponLabel: wDef.label,
        weaponHasGlb: hasBundledWeaponGlb(g.weaponId),
        weaponHasProceduralMesh: g.weaponId !== 'unarmed' && !wDef.glbUrl,
        opticType: wDef.opticType,
        mag: ammoSlot?.mag ?? 0,
        reserve: ammoSlot?.reserve ?? 0,
        reloading: g.reloading,
        reloadProgress: g.reloading ? Math.max(0, Math.min(1, 1 - g.reloadTimer / Math.max(0.1, wDef.reloadTime))) : 0,
        aiming: g.aiming,
        aimBlend: ab,
        crouching: g.crouchActive,
        hitMarker: g.hitMarkerTimer > 0,
        headshotMarker: g.hitMarkerTimer > 0 && g.headshotMarker,
        spreadPx: Math.max(4, Math.min(28, spreadPx)),
        pointerLocked: g.pointerLocked,
      })
    }
  })

  return (
    <>
      <group ref={bodyRef}>
        <pointLight
          ref={(l) => {
            flashLightRef.current = l
          }}
          position={[0.15, 1.38, 0.78]}
          color="#ffe08a"
          intensity={0}
          distance={10}
        />
      </group>
      {/* Transient bullet tracer streak from muzzle socket to impact point (no box weapon mesh!) */}
      <mesh ref={tracerMeshRef} visible={false} raycast={() => null}>
        <cylinderGeometry args={[0.011, 0.011, 1, 4]} />
        <meshBasicMaterial color="#fde68a" transparent opacity={0.88} />
      </mesh>
      {/* Transient impact spark/blood flash */}
      <mesh ref={impactMeshRef} visible={false} raycast={() => null}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial color="#fb923c" transparent opacity={0.9} />
      </mesh>
      {/* Pooled mobile-friendly hit-FX burst particles (blood / headshot / fist / spark) */}
      {Array.from({ length: FX_POOL_SIZE }, (_, idx) => (
        <mesh
          key={`fxp_${idx}`}
          ref={(el) => {
            fxMeshRefs.current[idx] = el
          }}
          visible={false}
          raycast={() => null}
        >
          <sphereGeometry args={[1, 5, 5]} />
          <meshBasicMaterial color="#dc2626" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      ))}
      <WaterSplashFX stateRef={splashRef} />
    </>
  )
}
