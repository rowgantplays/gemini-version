import React, { useMemo } from 'react';
import { CanvasTexture, DoubleSide } from 'three';
import type { VehicleDef } from '../../catalog';
import type { VehicleLivery } from '../modules/liveries';

interface VehicleLiveryOverlayProps {
  vehicleDef: VehicleDef;
  livery?: VehicleLivery;
}

function makeDecalTexture(text: string, bg: string, fg: string): CanvasTexture | null {
  if (!text.trim() || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  ctx.fillStyle = fg;
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 20), c.width / 2, c.height / 2 + 2);
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export const VehicleLiveryOverlay: React.FC<VehicleLiveryOverlayProps> = ({ vehicleDef, livery }) => {
  const dims = useMemo(() => {
    const w = vehicleDef.width
    const l = vehicleDef.length
    const h = vehicleDef.height
    switch (vehicleDef.category) {
      case 'bus':
        return { w: Math.max(2.6, w * 0.96), l: l * 0.96, ySide: h * 0.42, yTop: h * 0.94, sideH: 0.34, roofY: h * 0.98 }
      case 'car':
        return { w: w * 0.96, l: l * 0.92, ySide: h * 0.48, yTop: h * 0.92, sideH: 0.16, roofY: h * 0.99 }
      case 'auto':
        return { w: w * 0.94, l: l * 0.88, ySide: h * 0.42, yTop: h * 0.92, sideH: 0.14, roofY: h * 0.98 }
      default:
        return { w: w * 0.82, l: l * 0.82, ySide: h * 0.38, yTop: h * 0.56, sideH: 0.08, roofY: h * 0.62 }
    }
  }, [vehicleDef])

  const decalTex = useMemo(() => {
    if (!livery || !livery.decalText) return null;
    const isLight = livery.stripeColor.toLowerCase() > '#999999';
    return makeDecalTexture(livery.decalText, livery.stripeColor, isLight ? '#0f172a' : '#ffffff');
  }, [livery]);

  const roofTex = useMemo(() => {
    if (!livery || !livery.roofSign) return null;
    return makeDecalTexture(livery.decalText || livery.preset.toUpperCase(), '#facc15', '#111827');
  }, [livery]);

  if (!livery) return null;

  return (
    <group name="vehicle-livery-overlay">
      {/* Sideband / Twin / Diagonal stripe decals */}
      {(livery.stripeStyle === 'sideband' || livery.stripeStyle === 'twin') && (
        <>
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh
                position={[side * (dims.w * 0.5 + 0.016), dims.ySide, 0]}
                rotation={[0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
              >
                <planeGeometry args={[dims.l * 0.62, dims.sideH]} />
                <meshStandardMaterial color={livery.stripeColor} roughness={0.35} metalness={0.18} side={DoubleSide} />
              </mesh>
              {livery.stripeStyle === 'twin' && (
                <mesh
                  position={[side * (dims.w * 0.5 + 0.016), dims.ySide - dims.sideH * 1.15, 0]}
                  rotation={[0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
                >
                  <planeGeometry args={[dims.l * 0.58, dims.sideH * 0.5]} />
                  <meshStandardMaterial color={livery.secondaryColor} roughness={0.35} metalness={0.18} side={DoubleSide} />
                </mesh>
              )}
            </group>
          ))}
        </>
      )}

      {livery.stripeStyle === 'diagonal' && (
        <>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * (dims.w * 0.5 + 0.018), dims.ySide + 0.05, 0]}
              rotation={[0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0.42]}
            >
              <planeGeometry args={[dims.l * 0.34, dims.sideH * 1.25]} />
              <meshStandardMaterial color={livery.stripeColor} roughness={0.35} side={DoubleSide} />
            </mesh>
          ))}
        </>
      )}

      {livery.stripeStyle === 'racing' && vehicleDef.category !== 'bike' && (
        <mesh position={[0, dims.yTop + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[Math.min(0.46, dims.w * 0.24), dims.l * 0.58]} />
          <meshStandardMaterial color={livery.stripeColor} roughness={0.3} metalness={0.22} side={DoubleSide} />
        </mesh>
      )}

      {/* Side custom text decal badge */}
      {decalTex && vehicleDef.category !== 'bike' && (
        <>
          {[-1, 1].map((side) => (
            <mesh
              key={`txt-${side}`}
              position={[side * (dims.w * 0.5 + 0.022), dims.ySide + dims.sideH * 0.9, 0]}
              rotation={[0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
            >
              <planeGeometry args={[dims.l * 0.36, dims.sideH * 1.1]} />
              <meshStandardMaterial map={decalTex} roughness={0.4} side={DoubleSide} />
            </mesh>
          ))}
        </>
      )}

      {/* Roof taxi / delivery / bus sign */}
      {roofTex && vehicleDef.category !== 'bike' && (
        <group position={[0, dims.roofY, vehicleDef.category === 'bus' ? dims.l * 0.28 : 0.1]}>
          <mesh>
            <boxGeometry args={[vehicleDef.category === 'bus' ? 1.45 : 0.72, 0.24, 0.2]} />
            <meshStandardMaterial map={roofTex} emissive="#f59e0b" emissiveIntensity={0.42} roughness={0.3} />
          </mesh>
        </group>
      )}
    </group>
  );
};
