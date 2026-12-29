// Add playable vehicles here in later phases
export const VEHICLE_PHASES = [
  { id: 'auto', phase: 1, playable: true }, { id: 'taxi', phase: 2, playable: false }, { id: 'bus', phase: 3, playable: false },
  { id: 'truck', phase: 4, playable: false }, { id: 'ship', phase: 5, playable: false }, { id: 'flight', phase: 6, playable: false },
]
export type Tuning = { top: number; acc: number; turn: number }
export const DEFAULT_TUNING: Tuning = { top: 14, acc: 6, turn: 2.4 }
