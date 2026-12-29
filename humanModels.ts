import {
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type HumanRole =
  | 'man'
  | 'woman'
  | 'child'
  | 'senior'
  | 'police'
  | 'shopkeeper'
  | 'worker'

export interface HumanArchetype {
  role: HumanRole
  label: string
  bodyGeo: BufferGeometry
  leftArmGeo: BufferGeometry
  rightArmGeo: BufferGeometry
  leftLegGeo: BufferGeometry
  rightLegGeo: BufferGeometry
  scale: number
  walkSpeed: number
}

function paint(raw: BufferGeometry, hex: string, shadeJitter = 0.04): BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
  }
  const pos = g.getAttribute('position')
  const count = pos.count
  const arr = new Float32Array(count * 3)
  const base = new Color(hex)
  const tmp = new Color()
  for (let i = 0; i < count; i++) {
    const j = shadeJitter ? 1 + ((((i * 19 + Math.round(pos.getY(i) * 31)) % 9) - 4) / 4) * shadeJitter : 1
    tmp.copy(base).multiplyScalar(j)
    arr[i * 3] = Math.min(1, tmp.r)
    arr[i * 3 + 1] = Math.min(1, tmp.g)
    arr[i * 3 + 2] = Math.min(1, tmp.b)
  }
  g.setAttribute('color', new Float32BufferAttribute(arr, 3))
  return g
}

function join(parts: BufferGeometry[]): BufferGeometry {
  const m = mergeGeometries(parts, false)
  if (!m) throw new Error('Failed to merge sculpted human geometry')
  m.computeBoundingBox()
  m.computeBoundingSphere()
  return m
}

let _sharedHumanMat: MeshStandardMaterial | null = null
export function getHumanMaterial(): MeshStandardMaterial {
  if (!_sharedHumanMat) {
    _sharedHumanMat = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.04,
    })
  }
  return _sharedHumanMat
}

interface Palette {
  skin: string
  top: string
  bottom: string
  hair: string
  accent?: string
  shoe?: string
  saree?: boolean
  hat?: 'police' | 'hardhat'
  vest?: string
  apron?: string
}

function buildArchetype(role: HumanRole, label: string, p: Palette, scale: number, walkSpeed: number): HumanArchetype {
  const bodyParts: BufferGeometry[] = []

  // Sculpted tapered torso / kurta / saree drape (zero box shapes!)
  if (p.saree) {
    const skirtProfile = [
      new Vector2(0.02, 0.08),
      new Vector2(0.24, 0.1),
      new Vector2(0.22, 0.45),
      new Vector2(0.17, 0.78),
      new Vector2(0.14, 0.88),
    ]
    const skirt = new LatheGeometry(skirtProfile, 10)
    bodyParts.push(paint(skirt, p.top, 0.06))
    const blouse = new CapsuleGeometry(0.155, 0.24, 5, 10)
    blouse.scale(1.12, 1, 0.78)
    blouse.translate(0, 1.07, 0)
    bodyParts.push(paint(blouse, p.accent ?? p.bottom, 0.04))
    // Draped saree pallu across chest/shoulder
    const pallu = new CapsuleGeometry(0.065, 0.42, 4, 8)
    pallu.rotateZ(0.62)
    pallu.rotateX(0.12)
    pallu.translate(0.02, 1.08, 0.11)
    bodyParts.push(paint(pallu, p.accent ?? '#fbbf24', 0.05))
  } else {
    const torsoProfile = [
      new Vector2(0.01, 0.74),
      new Vector2(0.175, 0.76),
      new Vector2(0.19, 0.96),
      new Vector2(0.215, 1.18),
      new Vector2(0.175, 1.3),
      new Vector2(0.085, 1.34),
    ]
    const torso = new LatheGeometry(torsoProfile, 10)
    torso.scale(1.04, 1, 0.74)
    bodyParts.push(paint(torso, p.top, 0.05))

    // Pelvis / belt transition
    const hips = new SphereGeometry(0.175, 9, 6)
    hips.scale(1.05, 0.62, 0.78)
    hips.translate(0, 0.78, 0)
    bodyParts.push(paint(hips, p.bottom, 0.04))

    // Reflective safety vest (construction worker) or apron (shopkeeper)
    if (p.vest) {
      const vest = new CylinderGeometry(0.205, 0.195, 0.44, 10)
      vest.scale(1.06, 1, 0.78)
      vest.translate(0, 1.05, 0)
      bodyParts.push(paint(vest, p.vest, 0.04))
      // High-vis silver bands
      for (const y of [0.94, 1.1]) {
        const stripe = new CylinderGeometry(0.21, 0.21, 0.045, 10)
        stripe.scale(1.07, 1, 0.8)
        stripe.translate(0, y, 0)
        bodyParts.push(paint(stripe, '#e5e7eb', 0.02))
      }
    }
    if (p.apron) {
      const apron = new CylinderGeometry(0.17, 0.21, 0.56, 10, 1, false, -0.9, 1.8)
      apron.scale(1.02, 1, 0.85)
      apron.translate(0, 0.78, 0.03)
      bodyParts.push(paint(apron, p.apron, 0.04))
    }
    if (role === 'police') {
      const belt = new CylinderGeometry(0.19, 0.19, 0.055, 10)
      belt.scale(1.06, 1, 0.78)
      belt.translate(0, 0.83, 0)
      bodyParts.push(paint(belt, '#3b2414', 0.02))
    }
  }

  // Crisp clothing collar / saree border trim
  if (p.saree) {
    const border = new CylinderGeometry(0.244, 0.248, 0.055, 10)
    border.translate(0, 0.11, 0)
    bodyParts.push(paint(border, p.accent ?? '#facc15', 0.03))
    const waistTrim = new CylinderGeometry(0.16, 0.165, 0.038, 10)
    waistTrim.translate(0, 0.87, 0)
    bodyParts.push(paint(waistTrim, p.accent ?? '#facc15', 0.02))
  } else if (role === 'man' || role === 'shopkeeper' || role === 'senior') {
    const collar = new CylinderGeometry(0.088, 0.105, 0.045, 10)
    collar.scale(1.06, 1, 0.82)
    collar.translate(0, 1.325, 0.005)
    bodyParts.push(paint(collar, p.accent ?? '#f8fafc', 0.02))
    const placket = new CylinderGeometry(0.015, 0.015, 0.22, 6)
    placket.translate(0, 1.2, 0.148)
    bodyParts.push(paint(placket, p.accent ?? '#e2e8f0', 0.02))
  } else if (role === 'child') {
    const collar = new CylinderGeometry(0.084, 0.102, 0.04, 10)
    collar.translate(0, 1.325, 0)
    bodyParts.push(paint(collar, '#ffffff', 0.02))
    if (label.includes('School')) {
      const tie = new ConeGeometry(0.025, 0.22, 4)
      tie.rotateX(Math.PI)
      tie.scale(1.0, 1.0, 0.3)
      tie.translate(0, 1.19, 0.148)
      bodyParts.push(paint(tie, '#dc2626', 0.02))
    }
  }

  // Sculpted neck with natural taper
  const neck = new CylinderGeometry(0.06, 0.072, 0.15, 10)
  neck.translate(0, 1.375, 0)
  bodyParts.push(paint(neck, p.skin, 0.02))

  // Sculpted head + jawline contour
  const head = new SphereGeometry(0.146, 14, 11)
  head.scale(0.93, 1.09, 0.97)
  head.translate(0, 1.545, 0.01)
  bodyParts.push(paint(head, p.skin, 0.025))

  const jaw = new SphereGeometry(0.112, 10, 8)
  jaw.scale(0.88, 0.85, 0.95)
  jaw.translate(0, 1.47, 0.032)
  bodyParts.push(paint(jaw, p.skin, 0.02))

  // Subtle sculpted cheeks
  for (const cx of [-0.065, 0.065]) {
    const cheek = new SphereGeometry(0.04, 7, 6)
    cheek.scale(1.05, 0.72, 0.75)
    cheek.translate(cx, 1.525, 0.11)
    bodyParts.push(paint(cheek, p.skin, 0.015))
  }

  // Sculpted ears
  for (const ex of [-0.14, 0.14]) {
    const ear = new SphereGeometry(0.028, 7, 6)
    ear.scale(0.52, 1.05, 0.74)
    ear.translate(ex, 1.545, -0.002)
    bodyParts.push(paint(ear, p.skin, 0.02))
  }

  // Refined nose bridge + rounded tip
  const noseBridge = new CylinderGeometry(0.012, 0.019, 0.046, 7)
  noseBridge.rotateX(0.28)
  noseBridge.translate(0, 1.552, 0.143)
  bodyParts.push(paint(noseBridge, p.skin, 0.02))
  const noseTip = new SphereGeometry(0.02, 8, 6)
  noseTip.scale(1.02, 0.82, 1.0)
  noseTip.translate(0, 1.528, 0.156)
  bodyParts.push(paint(noseTip, p.skin, 0.02))

  // Multi-layered realistic eyes (white sclera + brown/hazel iris + black pupil + arched eyebrows)
  const irisColor = role === 'senior' ? '#4a3525' : '#2d1c12'
  for (const side of [-1, 1] as const) {
    const ex = side * 0.047
    const sclera = new SphereGeometry(0.019, 8, 6)
    sclera.scale(1.18, 0.78, 0.65)
    sclera.translate(ex, 1.568, 0.128)
    bodyParts.push(paint(sclera, '#f8fafc', 0))

    const iris = new SphereGeometry(0.0115, 8, 6)
    iris.scale(1.0, 0.96, 0.55)
    iris.translate(ex, 1.568, 0.138)
    bodyParts.push(paint(iris, irisColor, 0))

    const pupil = new SphereGeometry(0.006, 6, 5)
    pupil.translate(ex, 1.568, 0.1425)
    bodyParts.push(paint(pupil, '#09090b', 0))

    // Natural eye glint highlight
    const glint = new SphereGeometry(0.0028, 5, 4)
    glint.translate(ex + 0.004, 1.573, 0.145)
    bodyParts.push(paint(glint, '#ffffff', 0))

    // Curved arched eyebrow (inner + outer segment)
    const browIn = new CylinderGeometry(0.007, 0.0065, 0.028, 5)
    browIn.rotateZ(Math.PI / 2 - side * 0.12)
    browIn.translate(ex - side * 0.011, 1.594, 0.133)
    bodyParts.push(paint(browIn, p.hair, 0))
    const browOut = new CylinderGeometry(0.005, 0.0065, 0.026, 5)
    browOut.rotateZ(Math.PI / 2 + side * 0.22)
    browOut.translate(ex + side * 0.013, 1.591, 0.128)
    bodyParts.push(paint(browOut, p.hair, 0))
  }

  // Sculpted upper & lower lips + mustache / bindi / light beard variety
  const lipColor = p.saree ? '#a63e46' : '#82463a'
  const upperLip = new CylinderGeometry(0.006, 0.0065, 0.044, 6)
  upperLip.rotateZ(Math.PI / 2)
  upperLip.scale(1.0, 0.85, 0.8)
  upperLip.translate(0, 1.494, 0.135)
  bodyParts.push(paint(upperLip, lipColor, 0))
  const lowerLip = new CylinderGeometry(0.007, 0.007, 0.04, 6)
  lowerLip.rotateZ(Math.PI / 2)
  lowerLip.scale(1.0, 0.9, 0.85)
  lowerLip.translate(0, 1.484, 0.133)
  bodyParts.push(paint(lowerLip, lipColor, 0))

  if (p.saree) {
    const bindi = new SphereGeometry(0.0085, 7, 5)
    bindi.scale(1, 1, 0.5)
    bindi.translate(0, 1.608, 0.142)
    bodyParts.push(paint(bindi, '#dc2626', 0))
    // Subtle gold ear studs
    for (const ex of [-0.143, 0.143]) {
      const stud = new SphereGeometry(0.009, 6, 5)
      stud.translate(ex, 1.524, 0.008)
      bodyParts.push(paint(stud, '#facc15', 0))
    }
  } else if (role === 'man' || role === 'police' || role === 'senior' || role === 'shopkeeper') {
    const stache = new CylinderGeometry(0.0095, 0.011, 0.064, 6)
    stache.rotateZ(Math.PI / 2)
    stache.scale(1.0, 0.82, 0.9)
    stache.translate(0, 1.509, 0.142)
    bodyParts.push(paint(stache, p.hair, 0))
    if (role === 'man' && label.includes('Kurta')) {
      // Neatly trimmed short beard along jawline
      const beard = new SphereGeometry(0.095, 9, 6, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52)
      beard.scale(0.95, 0.72, 0.95)
      beard.translate(0, 1.462, 0.048)
      bodyParts.push(paint(beard, p.hair, 0.03))
    }
  }

  // Varied hairstyles / bun / ponytail / police cap / safety hard hat
  if (p.hat === 'police') {
    const capBase = new CylinderGeometry(0.148, 0.142, 0.075, 14)
    capBase.translate(0, 1.655, 0.01)
    bodyParts.push(paint(capBase, '#b0915c', 0.03))
    const crown = new CylinderGeometry(0.168, 0.148, 0.056, 14)
    crown.translate(0, 1.71, 0.01)
    bodyParts.push(paint(crown, '#b0915c', 0.03))
    const badge = new CylinderGeometry(0.022, 0.022, 0.01, 8)
    badge.rotateX(Math.PI / 2)
    badge.translate(0, 1.68, 0.155)
    bodyParts.push(paint(badge, '#facc15', 0.02))
    const visor = new CylinderGeometry(0.15, 0.15, 0.02, 12, 1, false, -0.9, 1.8)
    visor.translate(0, 1.63, 0.05)
    bodyParts.push(paint(visor, '#1e293b', 0.02))
  } else if (p.hat === 'hardhat') {
    const dome = new SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)
    dome.translate(0, 1.585, 0.01)
    bodyParts.push(paint(dome, '#facc15', 0.03))
    const brim = new CylinderGeometry(0.192, 0.192, 0.025, 14)
    brim.translate(0, 1.59, 0.02)
    bodyParts.push(paint(brim, '#eab308', 0.02))
  } else {
    const hair = new SphereGeometry(0.151, 13, 9, 0, Math.PI * 2, 0, Math.PI * 0.6)
    hair.scale(0.96, 1.03, 1.01)
    hair.translate(0, 1.58, -0.016)
    bodyParts.push(paint(hair, p.hair, 0.04))
    // Side hair fullness / fade volume
    const backHair = new SphereGeometry(0.132, 10, 7)
    backHair.scale(0.94, 0.92, 0.85)
    backHair.translate(0, 1.545, -0.068)
    bodyParts.push(paint(backHair, p.hair, 0.03))
    if (p.saree) {
      // Hair bun + jasmine gajra floral ring accent for South Indian touch
      const bun = new SphereGeometry(0.074, 10, 7)
      bun.translate(0, 1.545, -0.16)
      bodyParts.push(paint(bun, p.hair, 0.03))
      const gajra = new CylinderGeometry(0.056, 0.056, 0.02, 10)
      gajra.rotateX(Math.PI / 2)
      gajra.translate(0, 1.55, -0.125)
      bodyParts.push(paint(gajra, '#fef3c7', 0.02))
    } else if (role === 'man' || role === 'child') {
      // Sculpted top quiff / side-part volume
      const topWave = new CapsuleGeometry(0.055, 0.1, 4, 8)
      topWave.rotateZ(Math.PI / 2 - 0.12)
      topWave.scale(1.0, 0.58, 0.9)
      topWave.translate(0.012, 1.695, 0.045)
      bodyParts.push(paint(topWave, p.hair, 0.03))
    }
  }

  // Articulated arms (pivot at shoulder = y: 0 in arm local space)
  const makeArm = (side: -1 | 1) => {
    const parts: BufferGeometry[] = []
    const sleeve = new CapsuleGeometry(0.055, 0.18, 4, 7)
    sleeve.translate(0, -0.12, 0)
    parts.push(paint(sleeve, p.top, 0.04))
    const forearm = new CapsuleGeometry(0.046, 0.2, 4, 7)
    forearm.translate(0, -0.34, 0.01)
    parts.push(paint(forearm, p.skin, 0.03))
    const hand = new SphereGeometry(0.048, 6, 5)
    hand.translate(0, -0.48, 0.02)
    parts.push(paint(hand, p.skin, 0.02))
    const g = join(parts)
    g.translate(side * 0.01, 0, 0)
    return g
  }

  // Articulated legs (pivot at hip = y: 0 in leg local space)
  const makeLeg = () => {
    const parts: BufferGeometry[] = []
    if (!p.saree) {
      const upper = new CapsuleGeometry(0.072, 0.26, 4, 7)
      upper.translate(0, -0.19, 0)
      parts.push(paint(upper, p.bottom, 0.04))
      const lower = new CapsuleGeometry(0.06, 0.24, 4, 7)
      lower.translate(0, -0.48, 0)
      parts.push(paint(lower, p.bottom, 0.04))
    } else {
      const ankle = new CylinderGeometry(0.052, 0.046, 0.18, 6)
      ankle.translate(0, -0.58, 0)
      parts.push(paint(ankle, p.skin, 0.02))
    }
    const shoe = new ConeGeometry(0.078, 0.18, 7)
    shoe.rotateX(Math.PI / 2)
    shoe.scale(0.85, 0.55, 1)
    shoe.translate(0, -0.68, 0.06)
    parts.push(paint(shoe, p.shoe ?? '#27201b', 0.02))
    return join(parts)
  }

  return {
    role,
    label,
    bodyGeo: join(bodyParts),
    leftArmGeo: makeArm(-1),
    rightArmGeo: makeArm(1),
    leftLegGeo: makeLeg(),
    rightLegGeo: makeLeg(),
    scale,
    walkSpeed,
  }
}

let _archetypes: HumanArchetype[] | null = null

export function getHumanArchetypes(): HumanArchetype[] {
  if (_archetypes) return _archetypes
  _archetypes = [
    // Indian Men (4 distinct styles & skin tones)
    buildArchetype(
      'man',
      'Indian Man (White Kurta)',
      { skin: '#a66a46', top: '#e2e8f0', bottom: '#334155', hair: '#18120e', shoe: '#3b2416' },
      1.02,
      1.35,
    ),
    buildArchetype(
      'man',
      'Indian Man (Blue Shirt)',
      { skin: '#9a5f3e', top: '#2563eb', bottom: '#1e293b', hair: '#17110d', shoe: '#1f2937' },
      1.0,
      1.45,
    ),
    buildArchetype(
      'man',
      'Indian Man (Maroon Casual)',
      { skin: '#b57b57', top: '#9f1239', bottom: '#374151', hair: '#1c1510', shoe: '#27201b' },
      0.99,
      1.38,
    ),
    buildArchetype(
      'man',
      'Indian Man (Olive Polo)',
      { skin: '#8d5536', top: '#4d7c0f', bottom: '#292524', hair: '#120e0b', shoe: '#18181b' },
      1.03,
      1.42,
    ),
    // Indian Women (4 vibrant sarees & dupattas)
    buildArchetype(
      'woman',
      'Indian Woman (Magenta Saree)',
      { skin: '#ad724e', top: '#be185d', bottom: '#831843', accent: '#facc15', hair: '#140f0c', saree: true, shoe: '#451a03' },
      0.94,
      1.25,
    ),
    buildArchetype(
      'woman',
      'Indian Woman (Teal Saree)',
      { skin: '#b57b57', top: '#0f766e', bottom: '#115e59', accent: '#f97316', hair: '#17110d', saree: true, shoe: '#3b1f0d' },
      0.95,
      1.28,
    ),
    buildArchetype(
      'woman',
      'Indian Woman (Mysore Silk Saree)',
      { skin: '#a36844', top: '#ca8a04', bottom: '#854d0e', accent: '#15803d', hair: '#140f0c', saree: true, shoe: '#3f2305' },
      0.93,
      1.22,
    ),
    buildArchetype(
      'woman',
      'Indian Woman (Indigo Saree)',
      { skin: '#9a5f3e', top: '#4338ca', bottom: '#312e81', accent: '#fbbf24', hair: '#17110d', saree: true, shoe: '#1e1b4b' },
      0.96,
      1.3,
    ),
    // Children (2 distinct youth styles)
    buildArchetype(
      'child',
      'Child (Boy)',
      { skin: '#b87d56', top: '#f59e0b', bottom: '#1d4ed8', hair: '#1b1410', shoe: '#f8fafc' },
      0.66,
      1.65,
    ),
    buildArchetype(
      'child',
      'Child (School Uniform)',
      { skin: '#ad724e', top: '#e0f2fe', bottom: '#1e3a8a', hair: '#17110d', shoe: '#111827' },
      0.64,
      1.58,
    ),
    // Senior Citizens (man & woman)
    buildArchetype(
      'senior',
      'Senior Citizen (Gentleman)',
      { skin: '#9c6848', top: '#f1ebe0', bottom: '#cbd5e1', hair: '#e5e7eb', shoe: '#44403c' },
      0.94,
      0.85,
    ),
    buildArchetype(
      'senior',
      'Senior Citizen (Elder Woman)',
      { skin: '#a67252', top: '#9a3412', bottom: '#7c2d12', accent: '#fed7aa', hair: '#d1d5db', saree: true, shoe: '#3b2416' },
      0.9,
      0.8,
    ),
    // Bengaluru Traffic Police (iconic khaki + peaked cap + high-vis vest)
    buildArchetype(
      'police',
      'Traffic Police',
      { skin: '#965d3d', top: '#d6ccb4', bottom: '#8a7a56', vest: '#eab308', hair: '#18120e', hat: 'police', shoe: '#111827' },
      1.04,
      1.0,
    ),
    // Shopkeeper (apron)
    buildArchetype(
      'shopkeeper',
      'Shopkeeper',
      { skin: '#a36844', top: '#047857', bottom: '#374151', apron: '#fef3c7', hair: '#1a130e', shoe: '#27201b' },
      0.98,
      0.9,
    ),
    // Construction / Roadside Worker (yellow hard hat + orange reflective vest)
    buildArchetype(
      'worker',
      'Roadside Worker',
      { skin: '#8d5536', top: '#334155', bottom: '#1f2937', vest: '#f97316', hat: 'hardhat', hair: '#16110e', shoe: '#292524' },
      1.01,
      1.1,
    ),
  ]
  return _archetypes
}

export function getArchetypeByRole(role: HumanRole): HumanArchetype {
  const list = getHumanArchetypes()
  return list.find((a) => a.role === role) ?? list[0]
}
