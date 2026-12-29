/**
 * Unified Multiplayer-Ready RP Module Exports.
 * Cleanly separates local single-player game systems into independent domains:
 *   1. Player profiles & identity
 *   2. Character movement & animation sync
 *   3. Vehicle physics, OBB/CCD collisions & ownership
 *   4. Traffic & pedestrian AI bus
 *   5. Economy & anti-cheat validated transactions
 *   6. Jobs, missions, businesses & organizations
 *   7. Inventory & properties
 *   8. Police, hospital & emergency services
 *   9. Offline IndexedDB statistics & achievements
 *  10. Communication, chat & notifications
 */

export * from './contracts'
export * from './collisionPhysics'
export * from './trafficBus'
export * from './offlineDb'
export * from './emergencyServices'
