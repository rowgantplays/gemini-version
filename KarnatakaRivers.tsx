import { memo, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  Vector3,
} from 'three'
import { getKarnatakaRawHeight } from './karnatakaWorld'
import {
  ARABIAN_SEA_EDGE_X,
  KRS_RESERVOIR,
  RIVER_DEFS,
  WORLD_BRIDGES,
  type BridgeSpec,
} from './waterPhysics'
import { TIMES, type Time, type Weather } from './world'

/**
 * Custom GLSL realistic water shader:
 * - Animated layered directional waves (gentle ripples + cross-swell)
 * - Depth-tinted shallow turquoise → deep teal gradient across river width (UV.y)
 * - Shoreline foam crests near edges
 * - Fresnel sky reflection + crisp sunlit specular glints
 */
function createWaterShaderMaterial(isNight: boolean, isStorm: boolean): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new Color(isNight ? '#0f4c5c' : isStorm ? '#0e7490' : '#22b8cf') },
      uDeep: { value: new Color(isNight ? '#072233' : isStorm ? '#083344' : '#0b5d73') },
      uSky: { value: new Color(isNight ? '#1e3a5f' : isStorm ? '#64748b' : '#bae6fd') },
      uSunDir: { value: new Vector3(0.45, 0.72, 0.52).normalize() },
      uFoamStrength: { value: isStorm ? 0.82 : 0.48 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 pos = position;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        float w1 = sin(wp.x * 0.22 + uTime * 1.9) * cos(wp.z * 0.19 - uTime * 1.4) * 0.055;
        float w2 = sin((wp.x * 0.55 - wp.z * 0.42) + uTime * 2.8) * 0.025;
        pos.y += w1 + w2;
        vWave = w1 + w2;
        wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSky;
      uniform vec3 uSunDir;
      uniform float uFoamStrength;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        float edgeDist = min(vUv.y, 1.0 - vUv.y);
        float depthFrac = clamp(edgeDist * 2.6, 0.0, 1.0);
        vec3 baseCol = mix(uShallow, uDeep, depthFrac);

        // Dual animated normal perturbation for realistic shimmering ripples
        float r1 = sin(vWorldPos.x * 0.8 + uTime * 2.3 + cos(vWorldPos.z * 0.65 - uTime * 1.7));
        float r2 = cos(vWorldPos.z * 1.15 - uTime * 2.1 + sin(vWorldPos.x * 0.72 + uTime * 1.5));
        vec3 n = normalize(vec3(r1 * 0.14, 1.0, r2 * 0.14));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);
        vec3 col = mix(baseCol, uSky, fresnel * 0.68);

        // Crisp sun specular sparkle
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 68.0);
        col += vec3(1.0, 0.96, 0.86) * spec * 0.85;

        // Shoreline foam & wave crests
        float foamEdge = smoothstep(0.18, 0.015, edgeDist);
        float foamNoise = 0.55 + 0.45 * sin(vWorldPos.x * 1.6 + vWorldPos.z * 1.4 - uTime * 3.1);
        float foam = clamp((foamEdge * foamNoise * 0.85 + smoothstep(0.04, 0.075, vWave) * 0.35) * uFoamStrength, 0.0, 0.88);
        col = mix(col, vec3(0.92, 0.98, 1.0), foam);

        float alpha = mix(0.62, 0.92, depthFrac) + foam * 0.18;
        gl_FragColor = vec4(col, clamp(alpha, 0.55, 0.96));
      }
    `,
  })
}

/** Build a smooth winding ribbon BufferGeometry along a 3D CatmullRom curve. */
function buildRiverRibbon(
  points: Vector3[],
  width: number,
  segments: number,
  waterY: number,
  followTerrain = false,
): { waterGeo: BufferGeometry; bankGeo: BufferGeometry; bedGeo: BufferGeometry; curve: CatmullRomCurve3 } {
  const curve = new CatmullRomCurve3(points)
  const wPos: number[] = []
  const wUv: number[] = []
  const wIdx: number[] = []
  const bPos: number[] = []
  const bUv: number[] = []
  const bIdx: number[] = []
  const dPos: number[] = []
  const dUv: number[] = []
  const dIdx: number[] = []

  const up = new Vector3(0, 1, 0)
  const tmpTan = new Vector3()
  const tmpRight = new Vector3()

  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const pt = curve.getPoint(t)
    curve.getTangent(t, tmpTan)
    tmpTan.y = 0
    tmpTan.normalize()
    tmpRight.crossVectors(tmpTan, up).normalize()

    const h = followTerrain ? Math.max(0.24, getKarnatakaRawHeight(pt.x, pt.z) + waterY) : waterY
    const hw = width * 0.5
    const bw = hw + 3.6

    // Water strip (UV.y = 0..1 across width for depth gradient + shoreline foam)
    wPos.push(pt.x - tmpRight.x * hw, h, pt.z - tmpRight.z * hw)
    wPos.push(pt.x + tmpRight.x * hw, h, pt.z + tmpRight.z * hw)
    wUv.push(t, 0, t, 1)

    // Wet muddy/sandy embankment apron
    bPos.push(pt.x - tmpRight.x * bw, h - 0.16, pt.z - tmpRight.z * bw)
    bPos.push(pt.x + tmpRight.x * bw, h - 0.16, pt.z + tmpRight.z * bw)
    bUv.push(t, 0, t, 1)

    // Submerged riverbed bottom beneath translucent water
    dPos.push(pt.x - tmpRight.x * hw, h - 2.1, pt.z - tmpRight.z * hw)
    dPos.push(pt.x + tmpRight.x * hw, h - 2.1, pt.z + tmpRight.z * hw)
    dUv.push(t, 0, t, 1)

    if (i < segments) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      wIdx.push(a, c, b, b, c, d)
      bIdx.push(a, c, b, b, c, d)
      dIdx.push(a, c, b, b, c, d)
    }
  }

  const mkGeo = (pos: number[], uv: number[], idx: number[]) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }

  return {
    waterGeo: mkGeo(wPos, wUv, wIdx),
    bankGeo: mkGeo(bPos, bUv, bIdx),
    bedGeo: mkGeo(dPos, dUv, dIdx),
    curve,
  }
}

/** Smoothly curved bridge deck geometry with connected approach ramps matching sampleBridgeAt() 1:1. */
function buildBridgeDeckGeo(b: BridgeSpec): BufferGeometry {
  const segs = 16
  const hw = b.width * 0.5
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const edgeY = b.id === 'br-sharavathi-arch' ? b.deckY - 1.6 : b.deckY - 1.75
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const lz = (t - 0.5) * b.length
    const u = Math.abs(lz) / (b.length * 0.5)
    const rampFactor = u > 0.65 ? Math.max(0, 1 - (u - 0.65) / 0.35) : 1
    const smooth = rampFactor * rampFactor * (3 - 2 * rampFactor)
    const y = Math.max(0.12, edgeY + (b.deckY - edgeY) * smooth)
    pos.push(-hw, y, lz, hw, y, lz)
    uv.push(0, t * 4, 1, t * 4)
    if (i < segs) {
      const a = i * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function ConnectedBridge({ b, lit, shadows }: { b: BridgeSpec; lit: boolean; shadows: boolean }) {
  const deckGeo = useMemo(() => buildBridgeDeckGeo(b), [b])
  const hw = b.width * 0.5
  const pierY = b.deckY - 2.6
  return (
    <group position={[b.x, 0, b.z]} rotation={[0, b.yaw, 0]}>
      {/* Curved drivable deck slab seated flush into road approaches at both ends */}
      <mesh geometry={deckGeo} receiveShadow={shadows} castShadow={shadows}>
        <meshStandardMaterial color="#3b424c" roughness={0.86} metalness={0.05} side={DoubleSide} />
      </mesh>
      {/* Structural concrete underside girder */}
      <mesh position={[0, b.deckY - 0.55, 0]} castShadow={shadows}>
        <boxGeometry args={[b.width * 0.96, 0.72, b.length * 0.68]} />
        <meshStandardMaterial color="#64748b" roughness={0.88} />
      </mesh>
      {/* Center yellow double-lane divider markings */}
      <mesh position={[0, b.deckY + 0.04, 0]}>
        <boxGeometry args={[0.24, 0.04, b.length * 0.66]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
      {/* Edge white shoulder lines */}
      {[-hw + 0.65, hw - 0.65].map((sx) => (
        <mesh key={'l' + sx} position={[sx, b.deckY + 0.04, 0]}>
          <boxGeometry args={[0.16, 0.04, b.length * 0.66]} />
          <meshBasicMaterial color="#f1f5f9" />
        </mesh>
      ))}
      {/* Raised concrete side railings & steel safety bars */}
      {[-hw + 0.22, hw - 0.22].map((rx) => (
        <group key={'r' + rx}>
          <mesh position={[rx, b.deckY + 0.58, 0]} castShadow={shadows}>
            <boxGeometry args={[0.38, 0.95, b.length * 0.74]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.72} />
          </mesh>
          <mesh position={[rx, b.deckY + 1.15, 0]}>
            <boxGeometry args={[0.16, 0.14, b.length * 0.74]} />
            <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.62} />
          </mesh>
          {/* Bridge deck streetlamps */}
          {[-b.length * 0.28, 0, b.length * 0.28].map((lz) => (
            <group key={'lp' + lz} position={[rx, b.deckY + 1.0, lz]}>
              <mesh position={[0, 1.5, 0]}>
                <cylinderGeometry args={[0.07, 0.09, 3.0, 6]} />
                <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.6} />
              </mesh>
              <mesh position={[0, 3.1, 0]}>
                <sphereGeometry args={[0.24, 7, 6]} />
                <meshStandardMaterial
                  color={lit ? '#fef08a' : '#e2e8f0'}
                  emissive={lit ? '#f59e0b' : '#000000'}
                  emissiveIntensity={lit ? 2.6 : 0}
                />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* Twin submerged support piers anchoring deep into riverbed */}
      {[-b.length * 0.28, b.length * 0.28].map((pz) => (
        <group key={'p' + pz} position={[0, pierY, pz]}>
          <mesh position={[-hw * 0.52, -0.4, 0]} castShadow={shadows}>
            <boxGeometry args={[1.6, 6.2, 1.6]} />
            <meshStandardMaterial color="#475569" roughness={0.92} />
          </mesh>
          <mesh position={[hw * 0.52, -0.4, 0]} castShadow={shadows}>
            <boxGeometry args={[1.6, 6.2, 1.6]} />
            <meshStandardMaterial color="#475569" roughness={0.92} />
          </mesh>
        </group>
      ))}
      {/* Scenic steel suspension arch for major highway / valley bridges */}
      {b.arch &&
        [-hw + 0.22, hw - 0.22].map((rx) => (
          <mesh key={'arch' + rx} position={[rx, b.deckY + 0.1, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[b.length * 0.36, 0.34, 8, 24, Math.PI]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.36} metalness={0.65} />
          </mesh>
        ))}
    </group>
  )
}

/**
 * Three Large Winding 3D Rivers + KRS Reservoir + Dam + Arabian Sea Coast + ALL 8 Connected Bridges.
 * Uses unified control points from waterPhysics.ts so visual water & physics depth match 1:1.
 */
export const KarnatakaRivers = memo(function KarnatakaRivers({
  time,
  weather = 'clear',
  shadows = true,
}: {
  time: Time
  weather?: Weather
  shadows?: boolean
}) {
  const lit = TIMES[time].night > 0
  const isStorm = weather === 'rain' || weather === 'storm'

  const waterMat = useMemo(() => createWaterShaderMaterial(lit, isStorm), [lit, isStorm])
  const fallMatRef = useRef<MeshStandardMaterial>(null)

  useEffect(() => {
    return () => waterMat.dispose()
  }, [waterMat])

  const rivers = useMemo(() => {
    const urbanDef = RIVER_DEFS.find((r) => r.id === 'vrishabhavathi')!
    const kaveriDef = RIVER_DEFS.find((r) => r.id === 'kaveri')!
    const canalDef = RIVER_DEFS.find((r) => r.id === 'kaveri_canal')!
    const sharaDef = RIVER_DEFS.find((r) => r.id === 'sharavathi')!
    return {
      urban: buildRiverRibbon(urbanDef.points.map(([x, z]) => new Vector3(x, urbanDef.waterY, z)), urbanDef.halfWidth * 2, 64, urbanDef.waterY, false),
      kaveri: buildRiverRibbon(kaveriDef.points.map(([x, z]) => new Vector3(x, 0.2, z)), kaveriDef.halfWidth * 2, 56, 0.65, true),
      canal: buildRiverRibbon(canalDef.points.map(([x, z]) => new Vector3(x, 0.2, z)), canalDef.halfWidth * 2, 28, 0.55, true),
      shara: buildRiverRibbon(sharaDef.points.map(([x, z]) => new Vector3(x, 0, z)), sharaDef.halfWidth * 2, 52, 0.72, true),
    }
  }, [])

  useFrame(({ clock }) => {
    waterMat.uniforms.uTime.value = clock.elapsedTime
    if (fallMatRef.current) {
      fallMatRef.current.emissiveIntensity = 0.3 + Math.sin(clock.elapsedTime * 5.0) * 0.14
    }
  })

  // Deterministic granite boulders along Sharavathi mountain riverbanks
  const boulders = useMemo(() => {
    const out: { x: number; y: number; z: number; sx: number; sy: number; sz: number; r: number }[] = []
    for (let i = 0; i < 42; i++) {
      const t = (i + 0.5) / 42
      const pt = rivers.shara.curve.getPoint(t)
      const tan = rivers.shara.curve.getTangent(t)
      const side = i % 2 === 0 ? 1 : -1
      const dist = 10.5 + (i % 4) * 2.1
      const bx = pt.x - tan.z * side * dist
      const bz = pt.z + tan.x * side * dist
      const by = getKarnatakaRawHeight(bx, bz) + 0.2
      const base = 1.4 + (i % 5) * 0.55
      out.push({ x: bx, y: by, z: bz, sx: base * 1.15, sy: base * 0.68, sz: base, r: i * 0.9 })
    }
    return out
  }, [rivers.shara])

  return (
    <group>
      {/* River 1: Main Urban River (Vrishabhavathi) */}
      <mesh geometry={rivers.urban.bedGeo}>
        <meshStandardMaterial color="#1f3a44" roughness={0.98} side={DoubleSide} />
      </mesh>
      <mesh geometry={rivers.urban.bankGeo} receiveShadow={shadows}>
        <meshStandardMaterial color="#9e8f70" roughness={0.94} side={DoubleSide} />
      </mesh>
      <mesh geometry={rivers.urban.waterGeo} material={waterMat} />

      {/* Urban Riverside Promenade Lamps */}
      {[
        [140, 0.4, -72],
        [140, 0.4, 28],
        [88, 0.4, 152],
        [10, 0.4, 168],
        [-58, 0.4, 160],
      ].map(([lx, ly, lz], i) => (
        <group key={'rl' + i} position={[lx, ly, lz]}>
          <mesh position={[0, 2.2, 0]}>
            <cylinderGeometry args={[0.12, 0.16, 4.4, 7]} />
            <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.6} />
          </mesh>
          <mesh position={[0, 4.5, 0]}>
            <sphereGeometry args={[0.32, 8, 6]} />
            <meshStandardMaterial
              color={lit ? '#fef08a' : '#f1f5f9'}
              emissive={lit ? '#f59e0b' : '#000000'}
              emissiveIntensity={lit ? 2.4 : 0}
            />
          </mesh>
        </group>
      ))}

      {/* River 2: Kaveri Agricultural River + KRS Reservoir + Dam + Irrigation Canal */}
      <mesh geometry={rivers.kaveri.bedGeo}>
        <meshStandardMaterial color="#1f383d" roughness={0.98} side={DoubleSide} />
      </mesh>
      <mesh geometry={rivers.kaveri.bankGeo} receiveShadow={shadows}>
        <meshStandardMaterial color="#588157" roughness={0.95} side={DoubleSide} />
      </mesh>
      <mesh geometry={rivers.kaveri.waterGeo} material={waterMat} />
      <mesh geometry={rivers.canal.waterGeo} material={waterMat} />

      {/* Wide Agricultural Reservoir Basin */}
      <mesh position={[KRS_RESERVOIR.x, KRS_RESERVOIR.waterY, KRS_RESERVOIR.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[KRS_RESERVOIR.radius, 32]} />
        <primitive object={waterMat} attach="material" />
      </mesh>

      {/* KRS-style Concrete Gravity Dam Wall with Spillway */}
      <group position={[-175, getKarnatakaRawHeight(-175, 378) + 0.5, 378]} rotation={[0, -0.25, 0]}>
        <mesh position={[0, 4.5, 0]} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[72, 10, 8]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.85} />
        </mesh>
        <mesh position={[0, 9.7, 0]}>
          <boxGeometry args={[74, 0.7, 10]} />
          <meshStandardMaterial color="#64748b" roughness={0.78} />
        </mesh>
        {[-14, 0, 14].map((sx) => (
          <mesh key={sx} position={[sx, 4.2, 4.25]} rotation={[-0.12, 0, 0]}>
            <planeGeometry args={[5.5, 9]} />
            <meshStandardMaterial color="#bae6fd" emissive="#7dd3fc" emissiveIntensity={0.28} roughness={0.2} transparent opacity={0.82} />
          </mesh>
        ))}
      </group>

      {/* River 3: Sharavathi Scenic Forest & Mountain River + Waterfall */}
      <mesh geometry={rivers.shara.bedGeo}>
        <meshStandardMaterial color="#1e353f" roughness={0.98} side={DoubleSide} />
      </mesh>
      <mesh geometry={rivers.shara.bankGeo} receiveShadow={shadows}>
        <meshStandardMaterial color="#3a5a40" roughness={0.96} side={DoubleSide} />
      </mesh>
      <mesh geometry={rivers.shara.waterGeo} material={waterMat} />

      {/* Arabian Sea Coastline Water Surface on the Far West */}
      <mesh position={[ARABIAN_SEA_EDGE_X - 240, 0.15, -180]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[480, 2200, 16, 48]} />
        <primitive object={waterMat} attach="material" />
      </mesh>

      {/* ALL 8 Road-Connected Bridges from WORLD_BRIDGES Registry */}
      {WORLD_BRIDGES.map((b) => (
        <ConnectedBridge key={b.id} b={b} lit={lit} shadows={shadows} />
      ))}

      {/* Jog-style Scenic Waterfall Cascade in the Western Ghats */}
      <group position={[-715, getKarnatakaRawHeight(-715, -92) + 0.4, -92]} rotation={[0, 0.55, 0]}>
        <mesh position={[0, 11, -6]} castShadow={shadows}>
          <boxGeometry args={[28, 22, 11]} />
          <meshStandardMaterial color="#475569" roughness={0.95} />
        </mesh>
        <mesh position={[0, 11, -0.2]}>
          <planeGeometry args={[14, 21]} />
          <meshStandardMaterial
            ref={fallMatRef}
            color="#e0f2fe"
            emissive="#7dd3fc"
            emissiveIntensity={0.32}
            roughness={0.18}
            transparent
            opacity={0.86}
            side={DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.55, 3]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[11, 20]} />
          <meshBasicMaterial color="#e0f2fe" transparent opacity={0.55} depthWrite={false} />
        </mesh>
      </group>

      {/* Instanced Granite Boulders along Sharavathi mountain riverbanks */}
      <instancedMesh
        args={[undefined, undefined, boulders.length]}
        castShadow={shadows}
        receiveShadow={shadows}
        ref={(mesh: InstancedMesh | null) => {
          if (!mesh) return
          const tmp = new Object3D()
          boulders.forEach((b, i) => {
            tmp.position.set(b.x, b.y, b.z)
            tmp.rotation.set(b.r * 0.3, b.r, 0)
            tmp.scale.set(b.sx, b.sy, b.sz)
            tmp.updateMatrix()
            mesh.setMatrixAt(i, tmp.matrix)
          })
          mesh.instanceMatrix.needsUpdate = true
          mesh.computeBoundingSphere()
        }}
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#64748b" roughness={0.93} metalness={0.05} />
      </instancedMesh>
    </group>
  )
})
