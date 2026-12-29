/**
 * Zero-GC Wireframe Collision Box, Owner Identification & Impact Force Debug Overlay.
 * Displays:
 * - Player & AI vehicle OBB hitboxes (cyan = player, green = AI, amber = impact, red = stalled)
 * - City Builder building colliders (magenta) & non-solid park bounds (teal dashed/thin)
 * - Legacy built plot colliders (orange)
 * - Static Bengaluru city building colliders (sky blue, distance-culled around camera)
 * - Owned zone home colliders (lime)
 * - Owner ID / name label sprites floating above nearest colliders so you can verify exactly
 *   which object owns every collision box (and confirm demolished/reset spots are empty).
 */

import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CanvasTexture, Color, InstancedMesh, Object3D, SRGBColorSpace, SpriteMaterial } from 'three'
import { trafficBus } from '../modules/trafficBus'
import { colliderRegistry, type ColliderOwnerKind } from '../modules/worldColliders'

const MAX_VEHICLE_BOXES = 72
const MAX_WORLD_BOXES = 280
const MAX_INTERACT_RINGS = 64
const MAX_CONTACTS = 16
const MAX_LABELS = 28

const _obj = new Object3D()
const _col = new Color()

const OWNER_COLOR_HEX: Record<ColliderOwnerKind, string> = {
  city_builder: '#e879f9',
  legacy_plot: '#fb923c',
  static_city: '#38bdf8',
  zone_home: '#a3e635',
}

const OWNER_PREFIX: Record<ColliderOwnerKind, string> = {
  city_builder: 'CB',
  legacy_plot: 'PLOT',
  static_city: 'CITY',
  zone_home: 'ZONE',
}

interface LabelEntry {
  key: string
  text: string
  sub: string
  color: string
  x: number
  y: number
  z: number
}

function makeOwnerLabelTexture(text: string, sub: string, borderColor: string): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 72
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'rgba(2, 6, 23, 0.88)'
  ctx.fillRect(2, 2, c.width - 4, c.height - 4)
  ctx.strokeStyle = borderColor
  ctx.lineWidth = 4
  ctx.strokeRect(2, 2, c.width - 4, c.height - 4)
  ctx.fillStyle = borderColor
  ctx.font = 'bold 21px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text.slice(0, 26), c.width / 2, 25)
  ctx.fillStyle = '#e2e8f0'
  ctx.font = '600 17px monospace'
  ctx.fillText(sub.slice(0, 30), c.width / 2, 51)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

export function CollisionDebugOverlay({ enabled }: { enabled: boolean }) {
  const { camera } = useThree()
  const vehMeshRef = useRef<InstancedMesh>(null)
  const worldMeshRef = useRef<InstancedMesh>(null)
  const interactRef = useRef<InstancedMesh>(null)
  const contactMeshRef = useRef<InstancedMesh>(null)
  const labelGroupRef = useRef<LabelEntry[]>([])
  const spriteRefs = useRef<(SpriteMaterial | null)[]>([])
  const labelSprites = useRef<{ tex: CanvasTexture; mat: SpriteMaterial; sig: string }[]>([])

  const greenCol = useMemo(() => new Color('#22c55e'), [])
  const cyanCol = useMemo(() => new Color('#22d3ee'), [])
  const redCol = useMemo(() => new Color('#ef4444'), [])
  const amberCol = useMemo(() => new Color('#facc15'), [])
  const cbCol = useMemo(() => new Color(OWNER_COLOR_HEX.city_builder), [])
  const cbNonSolidCol = useMemo(() => new Color('#2dd4bf'), [])
  const plotCol = useMemo(() => new Color(OWNER_COLOR_HEX.legacy_plot), [])
  const staticCol = useMemo(() => new Color(OWNER_COLOR_HEX.static_city), [])
  const zoneCol = useMemo(() => new Color(OWNER_COLOR_HEX.zone_home), [])

  // Pre-allocate pooled sprite objects so we NEVER trigger React re-renders per frame or leak GPU textures
  const pooledSlots = useMemo(() => Array.from({ length: MAX_LABELS }, (_, i) => i), [])
  const spriteNodeRefs = useRef<(Object3D | null)[]>([])

  useEffect(() => {
    return () => {
      for (const s of labelSprites.current) {
        if (s) {
          s.tex.dispose()
          s.mat.dispose()
        }
      }
      labelSprites.current = []
    }
  }, [])

  // Clear pooled textures whenever overlay is turned OFF
  useEffect(() => {
    if (!enabled) {
      for (const s of labelSprites.current) {
        if (s) {
          s.tex.dispose()
          s.mat.dispose()
        }
      }
      labelSprites.current = []
      labelGroupRef.current = []
    }
  }, [enabled])

  useFrame(({ clock }) => {
    if (!enabled) return
    const camX = camera.position.x
    const camZ = camera.position.z

    // 1. Vehicle OBB Hitboxes
    const vm = vehMeshRef.current
    if (vm) {
      let count = 0
      const place = (x: number, y: number, z: number, yaw: number, hw: number, h: number, hl: number, c: Color) => {
        if (count >= MAX_VEHICLE_BOXES) return
        _obj.position.set(x, y + h * 0.5, z)
        _obj.rotation.set(0, yaw, 0)
        _obj.scale.set(hw * 2, h, hl * 2)
        _obj.updateMatrix()
        vm.setMatrixAt(count, _obj.matrix)
        vm.setColorAt(count, _col.copy(c))
        count++
      }

      const p = trafficBus.playerBody
      if (p) {
        place(p.x, p.y, p.z, p.yaw, p.halfWidth, p.height, p.halfLength, p.stalled ? redCol : cyanCol)
      }
      const list = trafficBus.aiBodies
      for (let i = 0; i < list.length && count < MAX_VEHICLE_BOXES; i++) {
        const b = list[i]
        const c = b.stalled ? redCol : (b.impactTimer ?? 0) > 0 ? amberCol : greenCol
        place(b.x, b.y, b.z, b.yaw, b.halfWidth, b.height, b.halfLength, c)
      }
      vm.count = count
      vm.instanceMatrix.needsUpdate = true
      if (vm.instanceColor) vm.instanceColor.needsUpdate = true
    }

    // 2. World / Building Colliders & Interaction Zones from authoritative colliderRegistry
    const wm = worldMeshRef.current
    const im = interactRef.current
    const candidates: { dist: number; entry: LabelEntry }[] = []

    if (wm) {
      const colliders = colliderRegistry.getAll()
      let wCount = 0
      let iCount = 0
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i]
        const dist = Math.hypot(c.x - camX, c.z - camZ)
        // Prioritize City Builder & legacy plots; cull far static boxes beyond 160m for smooth FPS
        if (c.ownerKind === 'static_city' && dist > 160) continue
        if (wCount < MAX_WORLD_BOXES) {
          _obj.position.set(c.x, c.y + c.height * 0.5, c.z)
          _obj.rotation.set(0, 0, 0)
          _obj.scale.set(c.halfW * 2, Math.max(0.25, c.height), c.halfD * 2)
          _obj.updateMatrix()
          wm.setMatrixAt(wCount, _obj.matrix)
          const col =
            c.ownerKind === 'city_builder'
              ? c.solid
                ? cbCol
                : cbNonSolidCol
              : c.ownerKind === 'legacy_plot'
                ? plotCol
                : c.ownerKind === 'zone_home'
                  ? zoneCol
                  : staticCol
          wm.setColorAt(wCount, _col.copy(col))
          wCount++
        }
        if (im && c.interactionRadius > 0 && iCount < MAX_INTERACT_RINGS && dist < 140) {
          _obj.position.set(c.x, c.y + 0.16, c.z)
          _obj.rotation.set(-Math.PI / 2, 0, 0)
          _obj.scale.set(c.interactionRadius, c.interactionRadius, 1)
          _obj.updateMatrix()
          im.setMatrixAt(iCount, _obj.matrix)
          iCount++
        }
        if (dist < (c.ownerKind === 'city_builder' ? 145 : 75)) {
          const priorityBias = c.ownerKind === 'city_builder' ? 0 : c.ownerKind === 'legacy_plot' ? 8 : 30
          candidates.push({
            dist: dist + priorityBias,
            entry: {
              key: c.id,
              text: `${OWNER_PREFIX[c.ownerKind]} · ${c.id}`,
              sub: c.solid ? `${c.ownerLabel}` : `[NON-SOLID] ${c.ownerLabel}`,
              color: c.solid ? OWNER_COLOR_HEX[c.ownerKind] : '#2dd4bf',
              x: c.x,
              y: c.y + Math.max(2.2, c.height) + 1.15,
              z: c.z,
            },
          })
        }
      }
      wm.count = wCount
      wm.instanceMatrix.needsUpdate = true
      if (wm.instanceColor) wm.instanceColor.needsUpdate = true

      if (im) {
        im.count = iCount
        im.instanceMatrix.needsUpdate = true
      }
    }

    // Also include nearest player vehicle in owner labels
    const pBody = trafficBus.playerBody
    if (pBody) {
      candidates.push({
        dist: Math.hypot(pBody.x - camX, pBody.z - camZ),
        entry: {
          key: pBody.id,
          text: `PLAYER · ${pBody.id}`,
          sub: `${(pBody.halfWidth * 2).toFixed(1)}×${(pBody.halfLength * 2).toFixed(1)}m`,
          color: '#22d3ee',
          x: pBody.x,
          y: pBody.y + pBody.height + 1.25,
          z: pBody.z,
        },
      })
    }

    // Update pooled owner label sprites directly without re-rendering React
    candidates.sort((a, b) => a.dist - b.dist)
    for (let slot = 0; slot < MAX_LABELS; slot++) {
      const node = spriteNodeRefs.current[slot]
      if (!node) continue
      const picked = candidates[slot]?.entry
      if (!picked) {
        node.visible = false
        continue
      }
      node.visible = true
      node.position.set(picked.x, picked.y, picked.z)
      const sig = `${picked.key}|${picked.sub}|${picked.color}`
      const cur = labelSprites.current[slot]
      if (!cur || cur.sig !== sig) {
        cur?.tex.dispose()
        cur?.mat.dispose()
        const tex = makeOwnerLabelTexture(picked.text, picked.sub, picked.color)
        const mat = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
        labelSprites.current[slot] = { tex, mat, sig }
        spriteRefs.current[slot] = mat
        // Assign new material directly to underlying THREE.Sprite
        const threeSprite = node as unknown as { material: SpriteMaterial }
        threeSprite.material = mat
      }
    }

    // 3. Recent Vehicle Impact Contacts
    const cm = contactMeshRef.current
    if (cm) {
      const now = clock.elapsedTime
      let cCount = 0
      const contacts = trafficBus.debugContacts
      for (let i = 0; i < contacts.length && cCount < MAX_CONTACTS; i++) {
        const ct = contacts[i]
        if (now > ct.until) continue
        _obj.position.set(ct.x, ct.y + 0.9, ct.z)
        _obj.rotation.set(0, 0, 0)
        _obj.scale.setScalar(0.32 + Math.min(0.65, ct.force / 60000))
        _obj.updateMatrix()
        cm.setMatrixAt(cCount, _obj.matrix)
        cCount++
      }
      cm.count = cCount
      cm.instanceMatrix.needsUpdate = true
    }
  })

  if (!enabled) return null

  return (
    <group name="collision-debug-overlay">
      <instancedMesh ref={vehMeshRef} args={[undefined, undefined, MAX_VEHICLE_BOXES]} frustumCulled={false} renderOrder={10}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial wireframe transparent opacity={0.9} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={worldMeshRef} args={[undefined, undefined, MAX_WORLD_BOXES]} frustumCulled={false} renderOrder={9}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial wireframe transparent opacity={0.85} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={interactRef} args={[undefined, undefined, MAX_INTERACT_RINGS]} frustumCulled={false} renderOrder={8}>
        <ringGeometry args={[0.92, 1.0, 24]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.65} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={contactMeshRef} args={[undefined, undefined, MAX_CONTACTS]} frustumCulled={false} renderOrder={11}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#fb7185" depthTest={false} />
      </instancedMesh>
      {pooledSlots.map((slot) => (
        <sprite
          key={slot}
          ref={(el) => {
            spriteNodeRefs.current[slot] = el
          }}
          visible={false}
          scale={[8.2, 1.85, 1]}
          renderOrder={14}
        >
          <spriteMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
}
