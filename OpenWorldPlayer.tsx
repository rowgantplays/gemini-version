import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { blocked, type Built } from './build'
import { getHumanArchetypes, getHumanMaterial } from './humanModels'
import { SHOP_OUTLETS, type ShopOutlet } from './jobsSystem'
import { getKarnatakaSurfaceY } from './karnatakaWorld'
import { sampleWater } from './waterPhysics'
import { WaterSplashFX, type SplashState } from './WaterSplashFX'
import { soundEngine } from './audio'
import { world } from './signals'
import type { MoveVecState } from './src/components/BgmiJoystick'
import { trafficBus } from './src/modules/trafficBus'
import { osmWorld } from './src/modules/osmWorldState'

export type PlayerAction = 'idle' | 'walk' | 'run' | 'jump' | 'swim' | 'dance' | 'fight' | 'talk' | 'sit'
export type DanceStyle = 'bhangra' | 'house' | 'classical'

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
  nearNpc: boolean
  statusText: string
}

const _camPos = new Vector3()
const _look = new Vector3()
const _lookTarget = new Vector3()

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
  built,
  owned,
  keys,
  paused = false,
  hp,
  onHpChange,
  wanted,
  onWantedChange,
  onHud,
  onEnterVehicle,
  onOpenShop,
  onDrownRespawn,
  onNpcReact,
  onWalkDelta,
  onInteraction,
  moveVecRef,
}: {
  spawnPos: [number, number]
  parkedVehiclePos: [number, number]
  built: Built
  owned: string[]
  keys: MutableRefObject<Set<string>>
  paused?: boolean
  hp: number
  onHpChange: (hp: number) => void
  wanted: number
  onWantedChange: (w: number) => void
  onHud: (h: OnFootHud) => void
  onEnterVehicle: () => void
  onOpenShop: (shop: ShopOutlet) => void
  onDrownRespawn: () => void
  onNpcReact?: (kind: 'dance' | 'fight' | 'talk', x: number, z: number) => void
  onWalkDelta?: (meters: number) => void
  onInteraction?: () => void
  moveVecRef?: MutableRefObject<MoveVecState>
}) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const arch = useMemo(() => getHumanArchetypes()[0], [])
  const mat = useMemo(() => getHumanMaterial(), [])

  const bodyRef = useRef<Group>(null)
  const lArmRef = useRef<Mesh>(null)
  const rArmRef = useRef<Mesh>(null)
  const lLegRef = useRef<Mesh>(null)
  const rLegRef = useRef<Mesh>(null)

  const splashRef = useRef<SplashState>({ active: false, x: 0, y: 0, z: 0, intensity: 0, speed: 0 })

  const st = useRef({
    x: spawnPos[0],
    z: spawnPos[1],
    y: getKarnatakaSurfaceY(spawnPos[0], spawnPos[1]),
    vy: 0,
    yaw: 0,
    camYaw: Math.PI,
    camPitch: 0.25,
    dragging: false,
    lastX: 0,
    lastY: 0,
    pointerId: -1,
    grounded: true,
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
    wantedDecayTimer: 0,
    animT: 0,
    stridePhase: 0,
    vx: 0,
    vz: 0,
    turnLean: 0,
    lastAccidentSeen: 0,
    poseLArm: 0,
    poseRArm: 0,
    poseLLeg: 0,
    poseRLeg: 0,
    posePitch: 0,
    poseRoll: 0,
    poseBob: 0,
    tick: 0,
    statusText: '',
    statusTimer: 0,
  })

  useEffect(() => {
    st.current.hpLocal = hp
  }, [hp])

  useEffect(() => {
    st.current.wantedLocal = wanted
  }, [wanted])

  useEffect(() => {
    st.current.x = spawnPos[0]
    st.current.z = spawnPos[1]
    st.current.y = getKarnatakaSurfaceY(spawnPos[0], spawnPos[1])
  }, [spawnPos[0], spawnPos[1]])

  // Pointer orbit look for smooth GTA-style 360° camera around the character
  useEffect(() => {
    const el = gl.domElement
    const onDown = (e: PointerEvent) => {
      if (st.current.dragging) return
      st.current.dragging = true
      st.current.pointerId = e.pointerId
      st.current.lastX = e.clientX
      st.current.lastY = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!st.current.dragging || e.pointerId !== st.current.pointerId) return
      const dx = e.clientX - st.current.lastX
      const dy = e.clientY - st.current.lastY
      st.current.lastX = e.clientX
      st.current.lastY = e.clientY
      st.current.camYaw -= dx * 0.007
      st.current.camPitch = Math.max(0.08, Math.min(1.0, st.current.camPitch + dy * 0.005))
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === st.current.pointerId) {
        st.current.dragging = false
        st.current.pointerId = -1
      }
    }
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [gl])

  // Keyboard & HUD custom action triggers
  useEffect(() => {
    const triggerAction = (code: string) => {
      const g = st.current
      if (code === 'ACT_JUMP' || code === 'Space') {
        if (g.grounded && g.action !== 'swim') {
          g.vy = 6.2
          g.grounded = false
          g.danceActive = false
          g.sitActive = false
        }
      }
      if (code === 'ACT_DANCE' || code === 'KeyG') {
        if (g.action === 'swim') return
        if (!g.danceActive) {
          g.danceActive = true
          g.sitActive = false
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
        g.fightTimer = 0.42
        g.fightCombo = (g.fightCombo + 1) % 3
        const labels = ['Left Jab!', 'Right Hook!', 'Spin Kick!']
        g.statusText = labels[g.fightCombo]
        g.statusTimer = 1.4
        soundEngine.playHorn('auto', 0, 0)
        // Check if near pedestrian area — disturb/fight raises optional Wanted heat
        const roadGridDist = Math.min(
          Math.abs(g.x - Math.round(g.x / 20) * 20),
          Math.abs(g.z - Math.round(g.z / 20) * 20),
        )
        if (roadGridDist < 4.5 && Math.abs(g.x) < 105 && Math.abs(g.z) < 105) {
          g.wantedLocal = Math.min(3, g.wantedLocal + 1)
          g.wantedDecayTimer = 24
          onWantedChange(g.wantedLocal)
          g.statusText = `${labels[g.fightCombo]} · Police Alert ★${g.wantedLocal}`
        }
        onNpcReact?.('fight', g.x, g.z)
      }
      if (code === 'ACT_SIT' || code === 'KeyB') {
        if (g.action === 'swim') return
        g.sitActive = !g.sitActive
        g.danceActive = false
        g.statusText = g.sitActive ? 'Sitting & resting (+HP slowly)' : 'Standing up'
        g.statusTimer = 2.0
      }
      if (code === 'ACT_INTERACT' || code === 'KeyE') {
        // Priority 1: Enter nearby shop interior
        const nearShop = SHOP_OUTLETS.find((s) => Math.hypot(s.pickup[0] - g.x, s.pickup[1] - g.z) < 6.5 || Math.hypot(s.x - g.x, s.z - g.z) < 6.2)
        if (nearShop) {
          onOpenShop(nearShop)
          return
        }
        // Priority 2: Re-enter parked vehicle
        const vDist = Math.hypot(parkedVehiclePos[0] - g.x, parkedVehiclePos[1] - g.z)
        if (vDist < 5.5) {
          onEnterVehicle()
          return
        }
        // Priority 3: Friendly talk / social interaction with nearby pedestrians
        g.talkTimer = 1.6
        g.danceActive = false
        g.statusText = NPC_CHAT_LINES[Math.floor(Math.random() * NPC_CHAT_LINES.length)]
        g.statusTimer = 3.2
        onInteraction?.()
        onNpcReact?.('talk', g.x, g.z)
      }
      if (code === 'ACT_ENTER_VEH' || code === 'KeyU' || code === 'Enter') {
        const vDist = Math.hypot(parkedVehiclePos[0] - g.x, parkedVehiclePos[1] - g.z)
        if (vDist < 6.5) {
          onEnterVehicle()
        } else {
          g.statusText = 'Move closer to your vehicle to enter'
          g.statusTimer = 2.0
        }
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
  }, [keys, parkedVehiclePos, onEnterVehicle, onOpenShop, onWantedChange, onNpcReact])

  useFrame((_, raw) => {
    if (paused) return
    const dt = Math.min(raw, 0.05)
    const g = st.current
    g.animT += dt

    if (g.statusTimer > 0) {
      g.statusTimer -= dt
      if (g.statusTimer <= 0) g.statusText = ''
    }
    if (g.fightTimer > 0) g.fightTimer = Math.max(0, g.fightTimer - dt)
    if (g.talkTimer > 0) g.talkTimer = Math.max(0, g.talkTimer - dt)

    // Decay Wanted level gently over time when staying out of trouble
    if (g.wantedLocal > 0) {
      g.wantedDecayTimer -= dt
      if (g.wantedDecayTimer <= 0) {
        g.wantedLocal = Math.max(0, g.wantedLocal - 1)
        g.wantedDecayTimer = 20
        onWantedChange(g.wantedLocal)
      }
    }

    // Input movement relative to camera yaw (keyboard + BGMI virtual joystick)
    const k = keys.current
    const kbFwd = Number(k.has('KeyW')) - Number(k.has('KeyS'))
    const kbStrafe = Number(k.has('KeyD')) - Number(k.has('KeyA'))
    const joy = moveVecRef?.current
    const joyMag = joy ? Math.hypot(joy.x, joy.y) : 0
    const fwd = joy && joyMag > 0.08 ? joy.y : kbFwd
    const strafe = joy && joyMag > 0.08 ? joy.x : kbStrafe
    const inputMag = Math.min(1, Math.hypot(fwd, strafe))
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || Boolean(joy?.sprint)
    const moving = inputMag > 0.08

    // Check water depth & bridge clearance
    const water = sampleWater(g.x, g.z)
    const swimming = water.inWater && !water.isOnBridge && water.depth > 0.55

    // Natural accident reaction when a crash happens near player
    if (trafficBus.recentAccidentAt > g.lastAccidentSeen) {
      g.lastAccidentSeen = trafficBus.recentAccidentAt
      if (Math.hypot(trafficBus.recentAccidentPos[0] - g.x, trafficBus.recentAccidentPos[1] - g.z) < 28) {
        g.statusText = 'Whoa! Vehicle accident nearby!'
        g.statusTimer = 2.6
      }
    }

    // Smooth analog walk/jog/run velocity ramp + zero-slide ground speed
    const maxSpeed = swimming
      ? (sprint ? 5.2 : 3.6)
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

      const moveAngle = Math.atan2(mx, mz)
      let diff = moveAngle - g.yaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      g.yaw += diff * Math.min(1, dt * 10.5)
      g.turnLean += (Math.max(-0.18, Math.min(0.18, diff * 0.25)) - g.turnLean) * Math.min(1, dt * 10)
    } else {
      g.turnLean *= Math.max(0, 1 - dt * 10)
    }

    const accel = moving ? 11.5 : 13.5
    g.vx += (targetVx - g.vx) * Math.min(1, dt * accel)
    g.vz += (targetVz - g.vz) * Math.min(1, dt * accel)
    const groundSpeed = Math.hypot(g.vx, g.vz)

    if (groundSpeed > 0.04) {
      const dx = g.vx * dt
      const dz = g.vz * dt
      const oldX = g.x
      const oldZ = g.z
      if (!blocked(g.x + dx, g.z, built, owned)) g.x += dx
      else g.vx *= 0.2
      if (!blocked(g.x, g.z + dz, built, owned)) g.z += dz
      else g.vz *= 0.2
      const stepDist = Math.hypot(g.x - oldX, g.z - oldZ)
      if (stepDist > 0.001) {
        onWalkDelta?.(stepDist)
        // Advance stride phase directly from real distance moved -> zero foot sliding!
        g.stridePhase += stepDist * (groundSpeed > 6 ? 1.75 : 2.35)
      }
    }
    const speed = groundSpeed

    // Gravity, ground clamping, swimming buoyancy & drowning oxygen
    if (swimming) {
      const targetY = water.waterY - 0.55 + Math.sin(g.animT * 3.4) * 0.08
      g.y += (targetY - g.y) * Math.min(1, dt * 7)
      g.vy = 0
      g.grounded = false
      g.action = 'swim'

      // Splash ripples while swimming or wading
      splashRef.current = {
        active: true,
        x: g.x,
        y: water.waterY,
        z: g.z,
        intensity: moving ? 0.65 : 0.25,
        speed: moving ? speed : 0.5,
      }

      // Diving / prolonged deep-water fatigue drains oxygen slowly in deep water (>1.8m)
      if (water.depth > 1.8) {
        g.oxygen = Math.max(0, g.oxygen - dt * 4.5)
        if (g.oxygen <= 0) {
          g.hpLocal = Math.max(0, g.hpLocal - dt * 12)
          onHpChange(Math.round(g.hpLocal))
          g.statusText = 'Out of breath! Swim to shore!'
          g.statusTimer = 1.0
          if (g.hpLocal <= 0) {
            g.oxygen = 100
            g.hpLocal = 100
            onHpChange(100)
            onDrownRespawn()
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
          speed,
        }
      } else {
        splashRef.current.active = false
      }
      g.oxygen = Math.min(100, g.oxygen + dt * 28)

      if (g.sitActive && g.hpLocal < 100) {
        g.hpLocal = Math.min(100, g.hpLocal + dt * 3.5)
      }

      g.vy -= 16.5 * dt
      g.y += g.vy * dt
      if (g.y <= groundY) {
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
      else g.action = 'idle'
    }

    world.player = [g.x, g.z]
    if (osmWorld.isReady()) {
      osmWorld.playerX = g.x
      osmWorld.playerY = g.y
      osmWorld.playerZ = g.z
    }

    // Drive articulated limb animations
    const t = g.animT
    let bodyPitch = 0
    let bodyRoll = 0
    let bobY = 0
    let lArm = 0
    let rArm = 0
    let lLeg = 0
    let rLeg = 0

    if (g.action === 'walk' || g.action === 'run') {
      const speedNorm = Math.min(1, groundSpeed / 8.5)
      const amp = 0.28 + speedNorm * 0.62
      const s = Math.sin(g.stridePhase) * amp
      lArm = s * 0.92
      rArm = -s * 0.92
      lLeg = -s
      rLeg = s
      bodyPitch = 0.03 + speedNorm * 0.14
      bodyRoll = g.turnLean + Math.sin(g.stridePhase) * (0.02 + speedNorm * 0.025)
      bobY = Math.abs(Math.sin(g.stridePhase)) * (0.022 + speedNorm * 0.05)
    } else if (g.action === 'swim') {
      bodyPitch = 1.38
      lArm = -1.6 + Math.sin(t * 7) * 1.15
      rArm = -1.6 - Math.sin(t * 7) * 1.15
      lLeg = Math.sin(t * 11) * 0.45
      rLeg = -Math.sin(t * 11) * 0.45
      bobY = 0.25
    } else if (g.action === 'dance') {
      if (g.danceStyle === 'bhangra') {
        bobY = Math.abs(Math.sin(t * 9.5)) * 0.16
        lArm = -2.4 + Math.sin(t * 9.5) * 0.45
        rArm = -2.4 - Math.sin(t * 9.5) * 0.45
        lLeg = Math.sin(t * 4.75) * 0.55
        rLeg = -Math.sin(t * 4.75) * 0.55
        bodyRoll = Math.sin(t * 4.75) * 0.14
      } else if (g.danceStyle === 'house') {
        bobY = Math.abs(Math.sin(t * 11)) * 0.09
        lArm = -0.8 + Math.sin(t * 11) * 0.8
        rArm = -0.8 + Math.cos(t * 11) * 0.8
        lLeg = Math.sin(t * 11) * 0.35
        rLeg = -Math.sin(t * 11) * 0.35
        bodyRoll = Math.sin(t * 5.5) * 0.18
      } else {
        // Classical graceful wave groove
        bobY = Math.sin(t * 5) * 0.05
        lArm = -1.9 + Math.sin(t * 3.8) * 0.65
        rArm = -1.2 + Math.cos(t * 3.8) * 0.65
        lLeg = 0.18
        rLeg = -0.18
        bodyRoll = Math.sin(t * 3.8) * 0.09
      }
    } else if (g.action === 'fight') {
      const p = 1 - g.fightTimer / 0.42
      const snap = Math.sin(p * Math.PI)
      if (g.fightCombo === 0) {
        lArm = -1.55 * snap - 0.5
        rArm = -0.65
        bodyPitch = 0.12 * snap
      } else if (g.fightCombo === 1) {
        rArm = -1.75 * snap - 0.5
        lArm = -0.6
        bodyRoll = -0.18 * snap
      } else {
        rLeg = -1.55 * snap
        lArm = -0.9 * snap
        rArm = 0.6 * snap
        bodyPitch = -0.2 * snap
      }
    } else if (g.action === 'sit') {
      bobY = -0.46
      lLeg = -1.45
      rLeg = -1.45
      lArm = -0.4
      rArm = -0.4
    } else if (g.action === 'talk') {
      rArm = -0.8 + Math.sin(t * 5.5) * 0.45
      lArm = -0.35 + Math.cos(t * 4.2) * 0.2
    } else if (g.action === 'jump') {
      lArm = -0.95
      rArm = -0.95
      lLeg = 0.35
      rLeg = -0.35
    }

    // Smoothly blend limb poses between transitions (no snapping!)
    const blend = Math.min(1, dt * 14)
    g.poseLArm += (lArm - g.poseLArm) * blend
    g.poseRArm += (rArm - g.poseRArm) * blend
    g.poseLLeg += (lLeg - g.poseLLeg) * blend
    g.poseRLeg += (rLeg - g.poseRLeg) * blend
    g.posePitch += (bodyPitch - g.posePitch) * blend
    g.poseRoll += (bodyRoll - g.poseRoll) * blend
    g.poseBob += (bobY - g.poseBob) * blend

    if (bodyRef.current) {
      bodyRef.current.position.set(g.x, g.y + g.poseBob, g.z)
      bodyRef.current.rotation.set(g.posePitch, g.yaw, g.poseRoll, 'YXZ')
    }
    if (lArmRef.current) lArmRef.current.rotation.x = g.poseLArm
    if (rArmRef.current) rArmRef.current.rotation.x = g.poseRArm
    if (lLegRef.current) lLegRef.current.rotation.x = g.poseLLeg
    if (rLegRef.current) rLegRef.current.rotation.x = g.poseRLeg

    // Smooth GTA-style 3rd-person chase camera behind player
    if (camera instanceof PerspectiveCamera && Math.abs(camera.fov - 56) > 0.2) {
      camera.fov = 56
      camera.updateProjectionMatrix()
    }
    const dist = 5.4
    const camX = g.x - Math.sin(g.camYaw) * Math.cos(g.camPitch) * dist
    const camY = Math.max(g.y + 1.0, g.y + 1.8 + Math.sin(g.camPitch) * dist)
    const camZ = g.z - Math.cos(g.camYaw) * Math.cos(g.camPitch) * dist
    const camAlpha = dt > 0 ? 1 - Math.exp(-8.5 * dt) : 1
    _camPos.set(camX, camY, camZ)
    camera.up.set(0, 1, 0)
    camera.position.lerp(_camPos, camAlpha)
    _lookTarget.set(g.x, g.y + 1.35, g.z)
    if (_look.lengthSq() < 1e-6) _look.copy(_lookTarget)
    else _look.lerp(_lookTarget, dt > 0 ? 1 - Math.exp(-12 * dt) : 1)
    camera.lookAt(_look)

    if ((g.tick += dt) > 0.14) {
      g.tick = 0
      const nearShop =
        SHOP_OUTLETS.find((s) => Math.hypot(s.pickup[0] - g.x, s.pickup[1] - g.z) < 6.5 || Math.hypot(s.x - g.x, s.z - g.z) < 6.2) ?? null
      const vDist = Math.hypot(parkedVehiclePos[0] - g.x, parkedVehiclePos[1] - g.z)
      const nearNpc = !water.inWater && Math.abs(g.x) < 105 && Math.abs(g.z) < 105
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
        nearVehicleDist: Math.round(vDist * 10) / 10,
        nearNpc,
        statusText: g.statusText,
      })
    }
  })

  return (
    <>
      <group ref={bodyRef} scale={arch.scale}>
        <mesh geometry={arch.bodyGeo} material={mat} castShadow />
        <mesh ref={lArmRef} geometry={arch.leftArmGeo} material={mat} position={[-0.22, 1.24, 0]} castShadow />
        <mesh ref={rArmRef} geometry={arch.rightArmGeo} material={mat} position={[0.22, 1.24, 0]} castShadow />
        <mesh ref={lLegRef} geometry={arch.leftLegGeo} material={mat} position={[-0.1, 0.72, 0]} castShadow />
        <mesh ref={rLegRef} geometry={arch.rightLegGeo} material={mat} position={[0.1, 0.72, 0]} castShadow />
      </group>
      <WaterSplashFX stateRef={splashRef} />
    </>
  )
}
