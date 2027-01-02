/**
 * Resolves any AI traffic vehicle into a real VehicleDef backed by its EXACT GLB
 * (either an official bundled GLB, a catalog external GLB, or its exact kit.ts GLB URL).
 * Never returns a box/cube placeholder.
 */

import { getVehicleDef, type VehicleDef } from '../../catalog'
import type { AiInteractableVehicle } from './trafficBus'

export function resolveAiVehicleToDef(ai: AiInteractableVehicle): VehicleDef {
  // 1. Official bundled GLBs match existing garage vehicles directly!
  if (ai.officialKind === 'auto') {
    return getVehicleDef('auto')
  }
  if (ai.officialKind === 'modern') {
    return getVehicleDef('modern')
  }
  if (ai.officialKind === 'scooter') {
    return getVehicleDef('scooter')
  }

  // 2. Match known heavy/bus slots directly to real garage bus defs
  if (ai.slotKey === 'city_bus') {
    return getVehicleDef('citybus')
  }
  if (ai.isPolice) {
    return getVehicleDef('ext-police-car')
  }

  // 3. For any other AI GLB vehicle (sedan, van, coupe, mini_bus, modern_1, etc.),
  //    construct a faithful VehicleDef backed by its EXACT `glbUrl` via `extGlbUrl`!
  const isBus = ai.isBus || ai.category === 'bus'
  const isBike = ai.category === 'bike'
  const isAuto = ai.category === 'auto'
  return {
    id: `ai-veh-${ai.slotKey}`,
    name: ai.label,
    subtitle: 'Street Vehicle',
    category: ai.category,
    price: 0,
    seats: isBus ? 28 : isBike ? 1 : isAuto ? 3 : 4,
    engineKind: isBus ? 'bus' : isBike ? 'bike' : isAuto ? 'auto' : 'car',
    extGlbUrl: ai.glbUrl,
    glbKey: !ai.glbUrl ? (isBus ? 'city' : isAuto ? 'auto' : 'modern') : undefined,
    baseTop: isBus ? 18 : isBike ? 19 : isAuto ? 15 : 26,
    baseAcc: isBus ? 4.6 : isBike ? 8.2 : isAuto ? 6.4 : 8.6,
    baseTurn: isBus ? 1.5 : isBike ? 3.05 : isAuto ? 2.65 : 2.35,
    baseBrake: isBus ? 2.2 : isBike ? 2.9 : isAuto ? 2.4 : 3.05,
    length: Math.max(1.9, ai.length),
    width: Math.max(0.75, ai.width),
    height: Math.max(1.2, ai.height),
    fppHeight: isBus ? 2.45 : isBike ? 1.48 : isAuto ? 1.58 : 1.24,
    fppOffsetZ: isBus ? ai.length * 0.36 : isAuto ? 0.52 : 0.56,
    tppBack: isBus ? 17.5 : isBike ? 6.0 : isAuto ? 7.4 : 10.2,
    tppHigh: isBus ? 7.0 : isBike ? 2.8 : isAuto ? 3.6 : 4.2,
    fareMultiplier: 1.0,
    defaultColor: '#e2e8f0',
  }
}
