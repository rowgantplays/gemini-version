/**
 * Modular Procedural 3D Weapon Models (Temporary Stage Until GLBs Are Provided)
 *
 * Builds recognisable, correctly scaled multi-part silhouettes for:
 * - **M416**: tactical carbine with receiver, handguard, barrel, flash hider, mag, stock & red-dot optic
 * - **AKM**: wooden stock & handguard, curved steel magazine, barrel, gas tube, slant brake & iron sights
 * - **AWM**: precision bolt-action rifle with thumbhole stock, fluted barrel, bipod & mounted 4× scope
 *
 * Kept strictly modular so setting `def.glbUrl` in `weaponSystem.ts` seamlessly
 * swaps any weapon to a real GLB mesh without rewriting combat or aiming logic.
 */

import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
} from 'three'
import type { WeaponId } from './weaponSystem'

function mat(color: string, metalness = 0.65, roughness = 0.42, emissive?: string): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive: emissive ?? '#000000',
    emissiveIntensity: emissive ? 0.85 : 0,
  })
}

function addPart(
  parent: Group,
  geo: BoxGeometry | CylinderGeometry | TorusGeometry,
  material: MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): Mesh {
  const m = new Mesh(geo, material)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  m.castShadow = true
  m.receiveShadow = false
  parent.add(m)
  return m
}

function buildM416(): Group {
  const g = new Group()
  g.name = 'proc_weapon_m416'
  const darkMetal = mat('#232931', 0.78, 0.34)
  const mattePolymer = mat('#393e46', 0.25, 0.68)
  const accent = mat('#4e5866', 0.6, 0.38)
  const dotGlass = mat('#111827', 0.9, 0.15)
  const redDot = mat('#ff3b30', 0.1, 0.2, '#ff3b30')

  // Upper & lower receiver
  addPart(g, new BoxGeometry(0.052, 0.072, 0.24), darkMetal, 0, 0.04, 0.06)
  // Top Picatinny rail
  addPart(g, new BoxGeometry(0.032, 0.014, 0.36), accent, 0, 0.082, 0.13)
  // Handguard shroud
  addPart(g, new BoxGeometry(0.046, 0.052, 0.23), mattePolymer, 0, 0.044, 0.29)
  // Barrel + flash hider (+Z forward)
  addPart(g, new CylinderGeometry(0.011, 0.012, 0.30, 10), darkMetal, 0, 0.046, 0.48, Math.PI * 0.5)
  addPart(g, new CylinderGeometry(0.015, 0.013, 0.048, 8), accent, 0, 0.046, 0.63, Math.PI * 0.5)
  // Pistol grip (origin anchored near hand_r)
  addPart(g, new BoxGeometry(0.034, 0.11, 0.042), mattePolymer, 0, -0.025, 0.0, 0.26)
  // Vertical foregrip
  addPart(g, new CylinderGeometry(0.015, 0.016, 0.088, 8), mattePolymer, 0, -0.015, 0.27)
  // Angled magazine
  addPart(g, new BoxGeometry(0.028, 0.145, 0.062), darkMetal, 0, -0.048, 0.13, 0.22)
  // Collapsible tactical stock
  addPart(g, new CylinderGeometry(0.016, 0.016, 0.20, 8), accent, 0, 0.042, -0.15, Math.PI * 0.5)
  addPart(g, new BoxGeometry(0.042, 0.115, 0.052), mattePolymer, 0, 0.015, -0.24)
  // Red-dot optic housing + lens dot
  addPart(g, new BoxGeometry(0.040, 0.040, 0.068), darkMetal, 0, 0.108, 0.07)
  addPart(g, new BoxGeometry(0.032, 0.028, 0.006), dotGlass, 0, 0.108, 0.10)
  addPart(g, new CylinderGeometry(0.004, 0.004, 0.004, 8), redDot, 0, 0.108, 0.095, Math.PI * 0.5)
  return g
}

function buildAKM(): Group {
  const g = new Group()
  g.name = 'proc_weapon_akm'
  const steel = mat('#2a2d32', 0.84, 0.36)
  const wood = mat('#7c4522', 0.08, 0.72)
  const darkGrip = mat('#4b2914', 0.12, 0.74)

  // Stamped steel receiver + dust cover
  addPart(g, new BoxGeometry(0.048, 0.066, 0.25), steel, 0, 0.04, 0.06)
  addPart(g, new CylinderGeometry(0.022, 0.024, 0.23, 8), steel, 0, 0.072, 0.05, Math.PI * 0.5)
  // Wooden handguard
  addPart(g, new BoxGeometry(0.046, 0.056, 0.18), wood, 0, 0.042, 0.27)
  // Gas tube + barrel + slant brake
  addPart(g, new CylinderGeometry(0.011, 0.011, 0.19, 8), steel, 0, 0.076, 0.30, Math.PI * 0.5)
  addPart(g, new CylinderGeometry(0.011, 0.012, 0.36, 10), steel, 0, 0.044, 0.49, Math.PI * 0.5)
  addPart(g, new CylinderGeometry(0.014, 0.013, 0.045, 8), steel, 0, 0.044, 0.67, Math.PI * 0.5)
  // Iron sight front post & rear leaf
  addPart(g, new BoxGeometry(0.020, 0.038, 0.014), steel, 0, 0.066, 0.62)
  addPart(g, new BoxGeometry(0.024, 0.018, 0.028), steel, 0, 0.085, 0.19)
  // Wooden grip & signature curved banana magazine
  addPart(g, new BoxGeometry(0.032, 0.108, 0.040), darkGrip, 0, -0.026, -0.01, 0.24)
  addPart(g, new BoxGeometry(0.028, 0.10, 0.058), steel, 0, -0.028, 0.13, 0.22)
  addPart(g, new BoxGeometry(0.028, 0.11, 0.056), steel, 0, -0.108, 0.17, 0.52)
  // Sloped wooden AK stock
  addPart(g, new BoxGeometry(0.040, 0.068, 0.24), wood, 0, 0.024, -0.17, -0.10)
  addPart(g, new BoxGeometry(0.042, 0.098, 0.022), steel, 0, 0.010, -0.29)
  return g
}

function buildAWM(): Group {
  const g = new Group()
  g.name = 'proc_weapon_awm'
  const oliveStock = mat('#47553d', 0.15, 0.72)
  const gunmetal = mat('#1f252b', 0.85, 0.30)
  const scopeLens = mat('#0ea5e9', 0.9, 0.12)

  // Precision stock chassis
  addPart(g, new BoxGeometry(0.048, 0.068, 0.44), oliveStock, 0, 0.025, 0.14)
  addPart(g, new BoxGeometry(0.044, 0.088, 0.26), oliveStock, 0, 0.012, -0.18)
  addPart(g, new BoxGeometry(0.046, 0.112, 0.030), gunmetal, 0, 0.006, -0.31)
  // Cheek riser
  addPart(g, new BoxGeometry(0.042, 0.026, 0.13), gunmetal, 0, 0.066, -0.18)
  // Grip & compact sniper magazine
  addPart(g, new BoxGeometry(0.034, 0.112, 0.044), oliveStock, 0, -0.026, 0.0, 0.20)
  addPart(g, new BoxGeometry(0.030, 0.078, 0.072), gunmetal, 0, -0.026, 0.15)
  // Bolt handle
  addPart(g, new CylinderGeometry(0.008, 0.008, 0.048, 8), gunmetal, -0.032, 0.056, 0.02, 0, 0, Math.PI * 0.42)
  // Long heavy precision barrel + muzzle brake
  addPart(g, new CylinderGeometry(0.013, 0.016, 0.56, 12), gunmetal, 0, 0.056, 0.62, Math.PI * 0.5)
  addPart(g, new BoxGeometry(0.036, 0.028, 0.065), gunmetal, 0, 0.056, 0.91)
  // Folded front bipod legs
  addPart(g, new CylinderGeometry(0.008, 0.007, 0.18, 6), gunmetal, -0.034, -0.008, 0.40, Math.PI * 0.46)
  addPart(g, new CylinderGeometry(0.008, 0.007, 0.18, 6), gunmetal, 0.034, -0.008, 0.40, Math.PI * 0.46)
  // Elevated 4x precision sniper scope
  addPart(g, new BoxGeometry(0.024, 0.032, 0.022), gunmetal, 0, 0.078, 0.06)
  addPart(g, new BoxGeometry(0.024, 0.032, 0.022), gunmetal, 0, 0.078, 0.19)
  addPart(g, new CylinderGeometry(0.021, 0.021, 0.24, 12), gunmetal, 0, 0.106, 0.13, Math.PI * 0.5)
  addPart(g, new CylinderGeometry(0.029, 0.022, 0.085, 12), gunmetal, 0, 0.106, 0.28, Math.PI * 0.5)
  addPart(g, new CylinderGeometry(0.025, 0.025, 0.006, 12), scopeLens, 0, 0.106, 0.32, Math.PI * 0.5)
  addPart(g, new TorusGeometry(0.024, 0.004, 6, 14), gunmetal, 0, 0.106, 0.01)
  return g
}

/**
 * Builds a properly shaped modular procedural weapon mesh aligned along +Z forward.
 * Returns `null` for `unarmed`.
 */
export function buildProceduralWeaponMesh(id: WeaponId): Group | null {
  if (id === 'unarmed') return null
  const root = new Group()
  root.userData.isWeaponAttachment = true
  root.userData.isProceduralWeapon = true
  const model = id === 'm416' ? buildM416() : id === 'akm' ? buildAKM() : buildAWM()
  root.add(model)
  return root
}
