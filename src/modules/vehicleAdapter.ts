// ─── Non-Destructive GLB Vehicle Registry & Future Upgrade Adapter ───
// Decouples driving physics, seating, lights, and job gameplay from raw GLB files.
// Future high-detail GLB models can be registered per VehicleDef.id here without
// rewriting drive.tsx, OsmTrafficAndPeds.tsx, or vehiclePhysics.ts!

import type { VehicleDef } from '../../catalog'

export interface GlbVehicleModelProfile {
  /** Logical vehicle catalog id (e.g. 'auto', 'hatchback', 'taxi', 'citybus'). */
  vehicleId: string
  /** Target real-world length in meters (ground truth for uniform scaling). */
  targetLengthM: number
  /** Wheelbase override when swapping in a custom GLB (optional). */
  wheelbaseM?: number
  /** Track width override when swapping in a custom GLB (optional). */
  trackWidthM?: number
  /** Forward axis convention of the source GLB ('+z' | '-z' | '+x' | '-x'). */
  forwardAxis: '+z' | '-z' | '+x' | '-x'
  /** Optional rider attachment anchor overrides in vehicle-local meters. */
  driverAnchor?: [number, number, number]
  passengerAnchors?: Array<[number, number, number]>
  /** Never mutate source GLB hierarchy, skeletons, or animations when true. */
  preserveHierarchy: boolean
  /** Current quality tier label for future asset swaps. */
  assetTier: 'standard' | 'hd'
}

export const GLB_VEHICLE_REGISTRY: Record<string, GlbVehicleModelProfile> = {
  auto: {
    vehicleId: 'auto',
    targetLengthM: 2.75,
    forwardAxis: '+z',
    driverAnchor: [0, 0.62, 0.34],
    passengerAnchors: [
      [0.36, 0.63, -0.42],
      [-0.36, 0.63, -0.42],
      [0, 0.63, -0.48],
    ],
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  scooter: {
    vehicleId: 'scooter',
    targetLengthM: 2.02,
    forwardAxis: '+z',
    driverAnchor: [0, 0.76, -0.22],
    passengerAnchors: [[0, 0.81, -0.58]],
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  motorcycle: {
    vehicleId: 'motorcycle',
    targetLengthM: 2.18,
    forwardAxis: '+z',
    driverAnchor: [0, 0.78, -0.22],
    passengerAnchors: [[0, 0.87, -0.58]],
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  hatchback: {
    vehicleId: 'hatchback',
    targetLengthM: 4.0,
    forwardAxis: '+z',
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  taxi: {
    vehicleId: 'taxi',
    targetLengthM: 4.45,
    forwardAxis: '+z',
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  modern: {
    vehicleId: 'modern',
    targetLengthM: 4.7,
    forwardAxis: '+z',
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  citybus: {
    vehicleId: 'citybus',
    targetLengthM: 10.2,
    forwardAxis: '+z',
    preserveHierarchy: true,
    assetTier: 'standard',
  },
  sleeper: {
    vehicleId: 'sleeper',
    targetLengthM: 11.2,
    forwardAxis: '+z',
    preserveHierarchy: true,
    assetTier: 'standard',
  },
}

/** Resolves a safe non-destructive model profile for any catalog vehicle. */
export function resolveGlbModelProfile(def: VehicleDef): GlbVehicleModelProfile {
  return (
    GLB_VEHICLE_REGISTRY[def.id] ?? {
      vehicleId: def.id,
      targetLengthM: def.length,
      forwardAxis: '+z',
      preserveHierarchy: true,
      assetTier: 'standard',
    }
  )
}
