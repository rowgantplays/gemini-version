/**
 * Configurable Fictional Weapon System (M416, AKM, AWM)
 *
 * NOTE: No M416 / AKM / AWM GLB files exist in the project workspace.
 * `glbUrl` is intentionally `null` — we NEVER invent asset filenames or draw
 * placeholder cube/box weapons. Gameplay mechanics (selection, ammo, reload,
 * aim zoom, recoil, spread, crosshair, hit marker, muzzle flash, tracer,
 * procedural Web Audio SFX, and save/load persistence) are fully active and
 * ready for real weapon GLB models to be dropped into `glbUrl`.
 */

import { Group, Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export type WeaponId = 'unarmed' | 'm416' | 'akm' | 'awm'
export type WeaponOpticType = 'none' | 'iron_sight' | 'red_dot' | 'scope_4x'

/**
 * Per-weapon anatomical attachment & IK socket configuration.
 * Coordinates are in character-rig local meters relative to the right shoulder/chest
 * forward frame (+Z forward, +Y up, -X right side, +X left side).
 */
export interface WeaponAttachmentConfig {
  /** Target skeleton bone for mounting a real weapon GLB mesh. */
  handBone: 'hand_r'
  /** Uniform scale when a real GLB mesh is attached. */
  scale: number
  /** Local grip offset relative to `hand_r` bone when mounting a GLB. */
  gripOffset: [number, number, number]
  /** Local Euler rotation [rx, ry, rz] radians relative to `hand_r` bone. */
  gripRot: [number, number, number]
  /** Right-hand trigger-grip target in rig-local meters (hip-ready). */
  hipGripLocal: [number, number, number]
  /** Left-hand foregrip target in rig-local meters (hip-ready). */
  hipForegripLocal: [number, number, number]
  /** Right-hand trigger-grip target in rig-local meters (ADS / aiming). */
  adsGripLocal: [number, number, number]
  /** Left-hand foregrip target in rig-local meters (ADS / aiming). */
  adsForegripLocal: [number, number, number]
  /** Left-hand foregrip socket in weapon-local meters (+Z barrel forward, +Y up, grip at origin). */
  foregripLocal: [number, number, number]
  /** Muzzle socket offset forward along barrel axis from pistol grip origin (meters). */
  muzzleFromGrip: [number, number, number]
  /** Visual recoil kick-back distance along -Z (meters). */
  recoilKickDist: number
  /** ADS camera shoulder offset [rightX, upY] (meters). */
  aimOffset: [number, number]
}

export interface WeaponDef {
  id: WeaponId
  label: string
  category: 'none' | 'ar' | 'sniper'
  damage: number
  /** Rounds per second. */
  fireRate: number
  magSize: number
  /** Reload duration in seconds. */
  reloadTime: number
  /** Vertical recoil kick per shot (radians). */
  recoil: number
  /** Base hip-fire spread (radians). */
  spread: number
  /** Reduced spread when aiming down sights (radians). */
  aimSpread: number
  /** Maximum raycast hit range in meters. */
  range: number
  /** Whether holding FIRE shoots continuously. */
  auto: boolean
  /** Camera FOV while aiming (ADS). */
  aimFov: number
  /** Reserve ammo cap. */
  maxReserve: number
  /** Optional real GLB path (null when asset is not present in workspace). */
  glbUrl: string | null
  /** Accent color used in weapon HUD & tracer streak. */
  accentHex: string
  /** Configured optic view shown ONLY when aiming with this weapon. */
  opticType: WeaponOpticType
  /** Anatomical two-hand grip & muzzle socket attachment config. */
  attachment: WeaponAttachmentConfig
}

const UNARMED_ATTACH: WeaponAttachmentConfig = {
  handBone: 'hand_r',
  scale: 1,
  gripOffset: [0, 0, 0],
  gripRot: [0, 0, 0],
  hipGripLocal: [-0.22, 1.0, 0.08],
  hipForegripLocal: [0.22, 1.0, 0.08],
  adsGripLocal: [-0.22, 1.0, 0.08],
  adsForegripLocal: [0.22, 1.0, 0.08],
  foregripLocal: [0, 0, 0],
  muzzleFromGrip: [0, 0, 0],
  recoilKickDist: 0,
  aimOffset: [0, 0],
}

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  unarmed: {
    id: 'unarmed',
    label: 'Unarmed',
    category: 'none',
    damage: 0,
    fireRate: 0,
    magSize: 0,
    reloadTime: 0,
    recoil: 0,
    spread: 0,
    aimSpread: 0,
    range: 0,
    auto: false,
    aimFov: 56,
    maxReserve: 0,
    glbUrl: null,
    accentHex: '#94a3b8',
    opticType: 'none',
    attachment: UNARMED_ATTACH,
  },
  m416: {
    id: 'm416',
    label: 'M416',
    category: 'ar',
    damage: 20,
    fireRate: 9.2,
    magSize: 30,
    reloadTime: 1.9,
    recoil: 0,
    spread: 0.008,
    aimSpread: 0.001,
    range: 140,
    auto: true,
    aimFov: 38,
    maxReserve: 180,
    glbUrl: null,
    accentHex: '#38bdf8',
    opticType: 'red_dot',
    attachment: {
      handBone: 'hand_r',
      scale: 1.0,
      gripOffset: [0, 0, 0],
      gripRot: [0, 0, 0],
      hipGripLocal: [-0.20, 1.21, 0.28],
      hipForegripLocal: [-0.20, 1.20, 0.55],
      adsGripLocal: [-0.15, 1.38, 0.24],
      adsForegripLocal: [-0.15, 1.37, 0.51],
      foregripLocal: [0, -0.015, 0.27],
      muzzleFromGrip: [0, 0.046, 0.65],
      recoilKickDist: 0,
      aimOffset: [0.56, 0.02],
    },
  },
  akm: {
    id: 'akm',
    label: 'AKM',
    category: 'ar',
    damage: 34,
    fireRate: 6.4,
    magSize: 30,
    reloadTime: 2.3,
    recoil: 0,
    spread: 0.01,
    aimSpread: 0.001,
    range: 130,
    auto: true,
    aimFov: 41,
    maxReserve: 150,
    glbUrl: null,
    accentHex: '#f59e0b',
    opticType: 'iron_sight',
    attachment: {
      handBone: 'hand_r',
      scale: 1.0,
      gripOffset: [0, 0, 0],
      gripRot: [0, 0, 0],
      hipGripLocal: [-0.20, 1.20, 0.27],
      hipForegripLocal: [-0.20, 1.21, 0.54],
      adsGripLocal: [-0.15, 1.38, 0.23],
      adsForegripLocal: [-0.15, 1.38, 0.50],
      foregripLocal: [0, 0.005, 0.27],
      muzzleFromGrip: [0, 0.044, 0.69],
      recoilKickDist: 0,
      aimOffset: [0.56, 0.02],
    },
  },
  awm: {
    id: 'awm',
    label: 'AWM',
    category: 'sniper',
    damage: 100,
    fireRate: 0.68,
    magSize: 5,
    reloadTime: 3.1,
    recoil: 0,
    spread: 0.015,
    aimSpread: 0,
    range: 260,
    auto: false,
    aimFov: 16,
    maxReserve: 25,
    glbUrl: null,
    accentHex: '#f43f5e',
    opticType: 'scope_4x',
    attachment: {
      handBone: 'hand_r',
      scale: 1.0,
      gripOffset: [0, 0, 0],
      gripRot: [0, 0, 0],
      hipGripLocal: [-0.20, 1.21, 0.26],
      hipForegripLocal: [-0.20, 1.22, 0.62],
      adsGripLocal: [-0.14, 1.39, 0.22],
      adsForegripLocal: [-0.14, 1.40, 0.58],
      foregripLocal: [0, 0.005, 0.36],
      muzzleFromGrip: [0, 0.056, 0.94],
      recoilKickDist: 0,
      aimOffset: [0.48, 0.05],
    },
  },
}

export const WEAPON_LIST: WeaponDef[] = [
  WEAPON_DEFS.unarmed,
  WEAPON_DEFS.m416,
  WEAPON_DEFS.akm,
  WEAPON_DEFS.awm,
]

const _weaponGlbCache = new Map<string, Group>()
const _weaponLoader = new GLTFLoader()

/**
 * Loads & caches a real weapon GLB model when `def.glbUrl` is provided.
 * Returns `null` when no weapon GLB exists in the project — never spawns
 * placeholder cubes/boxes.
 */
export async function loadWeaponGlbAttachment(def: WeaponDef): Promise<Object3D | null> {
  if (!def.glbUrl || def.id === 'unarmed') return null
  const cached = _weaponGlbCache.get(def.glbUrl)
  if (cached) return cached.clone(true)
  try {
    const gltf = await _weaponLoader.loadAsync(def.glbUrl)
    const root = gltf.scene
    root.scale.setScalar(def.attachment.scale)
    root.position.set(...def.attachment.gripOffset)
    root.rotation.set(...def.attachment.gripRot)
    root.traverse((o) => {
      o.castShadow = true
      o.receiveShadow = false
    })
    _weaponGlbCache.set(def.glbUrl, root)
    return root.clone(true)
  } catch {
    return null
  }
}

export function hasBundledWeaponGlb(id: WeaponId): boolean {
  return Boolean(WEAPON_DEFS[id]?.glbUrl)
}

export interface WeaponAmmoState {
  mag: number
  reserve: number
}

export interface WeaponSaveState {
  selectedId: WeaponId
  ammo: Record<Exclude<WeaponId, 'unarmed'>, WeaponAmmoState>
}

const WEAPON_STORAGE_KEY = 'rts_weapons_v1'

export function getDefaultWeaponSave(): WeaponSaveState {
  return {
    selectedId: 'unarmed',
    ammo: {
      m416: { mag: WEAPON_DEFS.m416.magSize, reserve: 120 },
      akm: { mag: WEAPON_DEFS.akm.magSize, reserve: 90 },
      awm: { mag: WEAPON_DEFS.awm.magSize, reserve: 20 },
    },
  }
}

export function loadWeaponSave(): WeaponSaveState {
  const def = getDefaultWeaponSave()
  try {
    if (typeof localStorage === 'undefined') return def
    const raw = localStorage.getItem(WEAPON_STORAGE_KEY)
    if (!raw) return def
    const p = JSON.parse(raw) as Partial<WeaponSaveState>
    const sel = p.selectedId && p.selectedId in WEAPON_DEFS ? p.selectedId : 'unarmed'
    return {
      selectedId: sel,
      ammo: {
        m416: {
          mag: Math.max(0, Math.min(WEAPON_DEFS.m416.magSize, Number(p.ammo?.m416?.mag ?? def.ammo.m416.mag))),
          reserve: Math.max(0, Math.min(WEAPON_DEFS.m416.maxReserve, Number(p.ammo?.m416?.reserve ?? def.ammo.m416.reserve))),
        },
        akm: {
          mag: Math.max(0, Math.min(WEAPON_DEFS.akm.magSize, Number(p.ammo?.akm?.mag ?? def.ammo.akm.mag))),
          reserve: Math.max(0, Math.min(WEAPON_DEFS.akm.maxReserve, Number(p.ammo?.akm?.reserve ?? def.ammo.akm.reserve))),
        },
        awm: {
          mag: Math.max(0, Math.min(WEAPON_DEFS.awm.magSize, Number(p.ammo?.awm?.mag ?? def.ammo.awm.mag))),
          reserve: Math.max(0, Math.min(WEAPON_DEFS.awm.maxReserve, Number(p.ammo?.awm?.reserve ?? def.ammo.awm.reserve))),
        },
      },
    }
  } catch {
    return def
  }
}

export function saveWeaponSave(state: WeaponSaveState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WEAPON_STORAGE_KEY, JSON.stringify(state))
    }
  } catch {
    // ignore private-mode / quota errors
  }
}

export function getWeaponDef(id: WeaponId): WeaponDef {
  return WEAPON_DEFS[id] ?? WEAPON_DEFS.unarmed
}

export function refillAllWeapons(state: WeaponSaveState): WeaponSaveState {
  return {
    selectedId: state.selectedId,
    ammo: {
      m416: { mag: WEAPON_DEFS.m416.magSize, reserve: WEAPON_DEFS.m416.maxReserve },
      akm: { mag: WEAPON_DEFS.akm.magSize, reserve: WEAPON_DEFS.akm.maxReserve },
      awm: { mag: WEAPON_DEFS.awm.magSize, reserve: WEAPON_DEFS.awm.maxReserve },
    },
  }
}
