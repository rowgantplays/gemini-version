import React, { useMemo } from 'react';
import * as THREE from 'three';
import { getKarnatakaSurfaceY } from '../../karnatakaWorld';
import { sampleWater } from '../../waterPhysics';
import { type CustomRoadSegment, getRoadWidthForTier, type RoadLaneType, sampleCustomRoad } from '../modules/roadBuilder';

export interface RoadPreviewState {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  laneType: RoadLaneType;
  kind: 'straight' | 'curved' | 'roundabout';
  snappedStart?: boolean;
  snappedEnd?: boolean;
}

interface CustomRoadsLayerProps {
  roads: CustomRoadSegment[];
  preview?: RoadPreviewState | null;
}

function getRoadDeckY(x: number, z: number): { y: number; isBridge: boolean } {
  const groundY = Math.max(0.05, getKarnatakaSurfaceY(x, z));
  const w = sampleWater(x, z);
  if (w.inWater && w.depth > 0.08) {
    return { y: Math.max(groundY, w.waterY + 1.15), isBridge: true };
  }
  return { y: groundY + 0.045, isBridge: false };
}

function RoadMesh({ seg }: { seg: CustomRoadSegment }) {
  const geoData = useMemo(() => {
    const pts = sampleCustomRoad(seg, seg.kind === 'roundabout' ? 32 : seg.kind === 'curved' ? 20 : 10);
    const halfW = seg.width * 0.5;
    const curbW = seg.hasSidewalk ? 0.85 : 0;

    const roadVerts: number[] = [];
    const roadUvs: number[] = [];
    const roadIdx: number[] = [];

    const curbLVerts: number[] = [];
    const curbRVerts: number[] = [];
    const curbIdx: number[] = [];

    const divVerts: number[] = [];
    const divIdx: number[] = [];

    const dashVerts: number[] = [];
    const dashIdx: number[] = [];

    const bridgePiers: Array<[number, number, number]> = [];
    let accLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) {
        accLen += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      }
      const nx = -p.tz;
      const nz = p.tx;
      const { y, isBridge } = getRoadDeckY(p.x, p.z);

      if (isBridge && i % 2 === 1) {
        bridgePiers.push([p.x, y, p.z]);
      }

      // Asphalt surface hugging true terrain elevation (or lifted bridge deck over rivers!)
      roadVerts.push(p.x + nx * halfW, y, p.z + nz * halfW);
      roadVerts.push(p.x - nx * halfW, y, p.z - nz * halfW);
      roadUvs.push(0, accLen * 0.16, 1, accLen * 0.16);

      // Sidewalk curbs / raised bridge parapets
      if (curbW > 0) {
        const cy = y + (isBridge ? 0.52 : 0.08);
        curbLVerts.push(p.x + nx * halfW, cy, p.z + nz * halfW);
        curbLVerts.push(p.x + nx * (halfW + curbW), cy, p.z + nz * (halfW + curbW));
        curbRVerts.push(p.x - nx * halfW, cy, p.z - nz * halfW);
        curbRVerts.push(p.x - nx * (halfW + curbW), cy, p.z - nz * (halfW + curbW));
      }

      // Yellow center divider for multi-lane divided roads
      if (seg.hasDivider) {
        const dy = y + 0.095;
        divVerts.push(p.x + nx * 0.22, dy, p.z + nz * 0.22);
        divVerts.push(p.x - nx * 0.22, dy, p.z - nz * 0.22);
      }

      if (i < pts.length - 1) {
        const b = i * 2;
        roadIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        if (curbW > 0) curbIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        if (seg.hasDivider) divIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);

        // Dashed white lane markings aligned to terrain elevation
        const p2 = pts[i + 1];
        const segLen = Math.hypot(p2.x - p.x, p2.z - p.z);
        if (i % 2 === 0 && segLen > 0.6) {
          const y2 = getRoadDeckY(p2.x, p2.z).y;
          const offsets = seg.lanes === 2 && seg.hasDivider ? [-halfW * 0.5, halfW * 0.5] : [0];
          for (const off of offsets) {
            const db = dashVerts.length / 3;
            const my = y + 0.024;
            const my2 = y2 + 0.024;
            const mw = 0.09;
            const mx1 = p.x + nx * off;
            const mz1 = p.z + nz * off;
            const mx2 = p2.x + nx * off;
            const mz2 = p2.z + nz * off;
            dashVerts.push(mx1 + nx * mw, my, mz1 + nz * mw);
            dashVerts.push(mx1 - nx * mw, my, mz1 - nz * mw);
            dashVerts.push(mx2 + nx * mw, my2, mz2 + nz * mw);
            dashVerts.push(mx2 - nx * mw, my2, mz2 - nz * mw);
            dashIdx.push(db, db + 2, db + 1, db + 1, db + 2, db + 3);
          }
        }
      }
    }

    const mk = (verts: number[], idx: number[], uvs?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };

    return {
      road: mk(roadVerts, roadIdx, roadUvs),
      curbL: curbW > 0 ? mk(curbLVerts, curbIdx) : null,
      curbR: curbW > 0 ? mk(curbRVerts, curbIdx) : null,
      divider: seg.hasDivider ? mk(divVerts, divIdx) : null,
      dashes: dashVerts.length > 0 ? mk(dashVerts, dashIdx) : null,
      bridgePiers,
    };
  }, [seg]);

  const asphaltColor = seg.damaged
    ? '#534c46'
    : seg.surface === 'concrete'
      ? '#7c848e'
      : '#2d3138';

  const midY = getRoadDeckY((seg.ax + seg.bx) * 0.5, (seg.az + seg.bz) * 0.5).y;

  return (
    <group name={`custom-road-${seg.id}`}>
      <mesh geometry={geoData.road} receiveShadow>
        <meshStandardMaterial color={asphaltColor} roughness={seg.damaged ? 0.96 : 0.88} metalness={0.04} />
      </mesh>
      {geoData.curbL && (
        <mesh geometry={geoData.curbL} receiveShadow>
          <meshStandardMaterial color={seg.damaged ? '#9b8d7f' : '#cbd5e1'} roughness={0.85} />
        </mesh>
      )}
      {geoData.curbR && (
        <mesh geometry={geoData.curbR} receiveShadow>
          <meshStandardMaterial color={seg.damaged ? '#9b8d7f' : '#cbd5e1'} roughness={0.85} />
        </mesh>
      )}
      {geoData.divider && (
        <mesh geometry={geoData.divider} receiveShadow>
          <meshStandardMaterial color={seg.damaged ? '#a8842d' : '#f5b82e'} roughness={0.72} />
        </mesh>
      )}
      {geoData.dashes && (
        <mesh geometry={geoData.dashes}>
          <meshStandardMaterial color={seg.damaged ? '#c2b9ae' : '#f8fafc'} roughness={0.65} />
        </mesh>
      )}
      {/* Automatic Bridge Piers when road crosses a river or lake */}
      {geoData.bridgePiers.map(([px, py, pz], idx) => (
        <mesh key={idx} position={[px, py * 0.5 - 1.2, pz]} castShadow>
          <cylinderGeometry args={[0.55, 0.72, py + 2.4, 8]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.88} />
        </mesh>
      ))}
      {/* Center green island for roundabouts */}
      {seg.kind === 'roundabout' && (
        <group position={[seg.ax, getRoadDeckY(seg.ax, seg.az).y, seg.az]}>
          <mesh position={[0, 0.14, 0]} receiveShadow>
            <cylinderGeometry args={[Math.max(2.5, (seg.radius ?? 9.5) - seg.width * 0.5 - 0.5), Math.max(2.8, (seg.radius ?? 9.5) - seg.width * 0.5), 0.28, 24]} />
            <meshStandardMaterial color="#3f7d3a" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.34, 0]} castShadow>
            <cylinderGeometry args={[1.1, 1.35, 0.35, 16]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
          </mesh>
          <mesh position={[0, 1.15, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.2, 1.6, 8]} />
            <meshStandardMaterial color="#475569" metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh position={[0, 2.0, 0]}>
            <sphereGeometry args={[0.38, 12, 10]} />
            <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.45} />
          </mesh>
        </group>
      )}
      {/* Hazard cone markers on damaged road segments */}
      {seg.damaged && (
        <group position={[(seg.ax + seg.bx) * 0.5, midY + 0.04, (seg.az + seg.bz) * 0.5]}>
          <mesh position={[0, 0.38, 0]} castShadow>
            <coneGeometry args={[0.28, 0.76, 8]} />
            <meshStandardMaterial color="#f97316" roughness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export const CustomRoadsLayer: React.FC<CustomRoadsLayerProps> = ({ roads, preview }) => {
  const previewGeo = useMemo(() => {
    if (!preview) return null;
    if (preview.kind === 'roundabout') {
      const r = preview.laneType === 'multi' ? 11.5 : 8.5;
      return { type: 'roundabout' as const, r, bridge: false };
    }
    const len = Math.hypot(preview.bx - preview.ax, preview.bz - preview.az);
    if (len < 1) return null;
    const mx = (preview.ax + preview.bx) * 0.5;
    const mz = (preview.az + preview.bz) * 0.5;
    const ang = -Math.atan2(preview.bz - preview.az, preview.bx - preview.ax);
    const w = getRoadWidthForTier(preview.laneType);
    let bridge = false;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const sx = preview.ax + (preview.bx - preview.ax) * t;
      const sz = preview.az + (preview.bz - preview.az) * t;
      const sw = sampleWater(sx, sz);
      if (sw.inWater && sw.depth > 0.08) {
        bridge = true;
        break;
      }
    }
    return { type: 'line' as const, mx, mz, len, ang, w, bridge };
  }, [preview]);

  return (
    <group name="custom-roads-layer">
      {roads.map((seg) => (
        <RoadMesh key={seg.id} seg={seg} />
      ))}
      {preview && previewGeo && (
        <group>
          <mesh position={[preview.ax, getRoadDeckY(preview.ax, preview.az).y + 0.28, preview.az]}>
            <cylinderGeometry args={[1.1, 1.1, 0.4, 16]} />
            <meshBasicMaterial color={preview.snappedStart ? '#22c55e' : '#38bdf8'} transparent opacity={0.85} />
          </mesh>
          {previewGeo.type === 'roundabout' ? (
            <mesh position={[preview.ax, getRoadDeckY(preview.ax, preview.az).y + 0.16, preview.az]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[previewGeo.r - 2.4, previewGeo.r + 2.4, 32]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.42} side={THREE.DoubleSide} />
            </mesh>
          ) : (
            <mesh position={[previewGeo.mx, getRoadDeckY(previewGeo.mx, previewGeo.mz).y + 0.22, previewGeo.mz]} rotation={[-Math.PI / 2, 0, previewGeo.ang]}>
              <planeGeometry args={[previewGeo.len, previewGeo.w]} />
              <meshBasicMaterial
                color={previewGeo.bridge ? '#06b6d4' : preview.kind === 'curved' ? '#a78bfa' : '#38bdf8'}
                transparent
                opacity={0.5}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
          <mesh position={[preview.bx, getRoadDeckY(preview.bx, preview.bz).y + 0.28, preview.bz]}>
            <cylinderGeometry args={[1.0, 1.0, 0.4, 16]} />
            <meshBasicMaterial color={preview.snappedEnd ? '#22c55e' : '#facc15'} transparent opacity={0.85} />
          </mesh>
        </group>
      )}
    </group>
  );
};
