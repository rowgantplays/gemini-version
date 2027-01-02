import React, { useEffect, useRef, useState } from 'react';
import {
  type ControlNodePlacement,
  isControlVisible,
  resolveControlPlacement,
} from '../modules/customControlsLayout';

export interface JoystickConfig {
  size: number;       // diameter px (96..170)
  offsetX: number;    // left margin px (12..100)
  offsetY: number;    // bottom margin px (12..100)
  sensitivity: number; // 0.6..1.5
}

export const JOYSTICK_CONFIG_KEY = 'blr-joystick-cfg-v1';

export const DEFAULT_JOYSTICK_CONFIG: JoystickConfig = {
  size: 128,
  offsetX: 22,
  offsetY: 24,
  sensitivity: 1.0,
};

export function loadJoystickConfig(): JoystickConfig {
  try {
    const raw = localStorage.getItem(JOYSTICK_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_JOYSTICK_CONFIG };
    const p = JSON.parse(raw);
    return {
      size: Math.max(96, Math.min(170, Number(p.size) || DEFAULT_JOYSTICK_CONFIG.size)),
      offsetX: Math.max(12, Math.min(100, Number(p.offsetX) || DEFAULT_JOYSTICK_CONFIG.offsetX)),
      offsetY: Math.max(12, Math.min(100, Number(p.offsetY) || DEFAULT_JOYSTICK_CONFIG.offsetY)),
      sensitivity: Math.max(0.6, Math.min(1.5, Number(p.sensitivity) || DEFAULT_JOYSTICK_CONFIG.sensitivity)),
    };
  } catch {
    return { ...DEFAULT_JOYSTICK_CONFIG };
  }
}

export function saveJoystickConfig(cfg: JoystickConfig): void {
  try {
    localStorage.setItem(JOYSTICK_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

export interface MoveVecState {
  x: number;      // -1..1 (right positive)
  y: number;      // -1..1 (forward positive)
  sprint: boolean;
}

interface BgmiJoystickProps {
  moveVecRef: React.MutableRefObject<MoveVecState>;
  config: JoystickConfig;
  onJump: () => void;
  onInteract: () => void;
  canInteract?: boolean;
  interactLabel?: string;
  opacity?: number;
  hideRightActions?: boolean;
  placement?: ControlNodePlacement;
  sprintPlacement?: ControlNodePlacement;
  vpSize?: { w: number; h: number };
}

/**
 * BGMI-style circular virtual joystick with smooth 360-degree camera-relative
 * vector output, walk/jog/run deflection rings, sprint lock, jump & interact.
 */
export const BgmiJoystick: React.FC<BgmiJoystickProps> = ({
  moveVecRef,
  config,
  onJump,
  onInteract,
  canInteract,
  interactLabel,
  opacity = 1,
  hideRightActions = false,
  placement,
  sprintPlacement,
  vpSize,
}) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const [speedBand, setSpeedBand] = useState<'idle' | 'walk' | 'jog' | 'run'>('idle');
  const [sprintLock, setSprintLock] = useState(false);
  const sprintLockRef = useRef(false);

  const effW = vpSize?.w ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const effH = vpSize?.h ?? (typeof window !== 'undefined' ? window.innerHeight : 720);
  const resolvedJoy = placement ? resolveControlPlacement(placement, effW, effH) : null;
  const resolvedSprint = sprintPlacement ? resolveControlPlacement(sprintPlacement, effW, effH) : null;
  const showJoy = isControlVisible(placement);
  const showSprint = isControlVisible(sprintPlacement);

  // Actual rendered diameter (base * scale) used for thumbstick travel radius
  const visualDiameter = resolvedJoy ? resolvedJoy.width * resolvedJoy.scale : config.size;
  const baseDiameter = resolvedJoy ? resolvedJoy.width : config.size;
  const radius = baseDiameter * 0.5;
  const maxTravel = radius * 0.68;

  const setKnob = (dx: number, dy: number, activeSprint: boolean) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    const rawMag = Math.hypot(dx, dy) / maxTravel;
    const scaled = Math.min(1, rawMag * config.sensitivity);
    const nx = rawMag > 0.04 ? (dx / (Math.hypot(dx, dy) || 1)) * scaled : 0;
    const ny = rawMag > 0.04 ? (-dy / (Math.hypot(dx, dy) || 1)) * scaled : 0;

    moveVecRef.current.x = nx;
    moveVecRef.current.y = ny;
    moveVecRef.current.sprint = activeSprint || (ny > 0.88 && Math.abs(nx) < 0.45);

    const nextBand = scaled < 0.12 ? 'idle' : moveVecRef.current.sprint ? 'run' : scaled < 0.52 ? 'walk' : scaled < 0.85 ? 'jog' : 'run';
    setSpeedBand((prev) => (prev === nextBand ? prev : nextBand));
  };

  const resetStick = () => {
    activePointerId.current = null;
    if (sprintLockRef.current) {
      setKnob(0, -maxTravel, true);
    } else {
      setKnob(0, 0, false);
    }
  };

  useEffect(() => {
    return () => {
      moveVecRef.current.x = 0;
      moveVecRef.current.y = 0;
      moveVecRef.current.sprint = false;
    };
  }, [moveVecRef]);

  const handlePointer = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const effScale = rect.width > 0 ? baseDiameter / rect.width : 1;
    let dx = (clientX - cx) * effScale;
    let dy = (clientY - cy) * effScale;
    const d = Math.hypot(dx, dy);
    if (d > maxTravel) {
      dx = (dx / d) * maxTravel;
      dy = (dy / d) * maxTravel;
    }
    const autoSprint = dy < -maxTravel * 0.85 && Math.abs(dx) < maxTravel * 0.42;
    if (autoSprint !== false && sprintLockRef.current && dy > maxTravel * 0.25) {
      sprintLockRef.current = false;
      setSprintLock(false);
    }
    setKnob(dx, dy, sprintLockRef.current || autoSprint);
  };

  const bandColor =
    speedBand === 'run'
      ? 'border-amber-400/80 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
      : speedBand === 'jog'
        ? 'border-sky-400/70'
        : speedBand === 'walk'
          ? 'border-emerald-400/65'
          : 'border-white/30';

  const joyWrapperStyle: React.CSSProperties = resolvedJoy
    ? resolvedJoy.style
    : { position: 'fixed', left: config.offsetX, bottom: config.offsetY, opacity };

  const sprintButtonEl = (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => {
        const next = !sprintLockRef.current;
        sprintLockRef.current = next;
        setSprintLock(next);
        if (next) setKnob(0, -maxTravel, true);
        else setKnob(0, 0, false);
      }}
      aria-label="Toggle Sprint Lock"
      style={
        resolvedSprint
          ? {
              ...resolvedSprint.style,
              width: resolvedSprint.width,
              height: resolvedSprint.height,
            }
          : undefined
      }
      className={`pointer-events-auto flex items-center justify-center rounded-full border text-[9px] font-black uppercase tracking-wider shadow-lg transition ${
        resolvedSprint ? 'z-40 select-none touch-none px-1.5' : 'px-2 py-0.5'
      } ${
        sprintLock
          ? 'border-amber-400 bg-amber-400 text-slate-950'
          : 'border-white/30 bg-slate-950/70 text-white'
      }`}
    >
      {sprintLock ? 'Sprint ON' : 'Sprint'}
    </button>
  );

  return (
    <>
      {/* Virtual Joystick — synced directly with central HUD layout */}
      {showJoy && (
        <div
          className="pointer-events-auto z-40 select-none touch-none"
          style={joyWrapperStyle}
          data-hud-control="joystick"
          data-visual-size={Math.round(visualDiameter)}
        >
          <div
            ref={baseRef}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              activePointerId.current = e.pointerId;
              handlePointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (activePointerId.current === e.pointerId) {
                handlePointer(e.clientX, e.clientY);
              }
            }}
            onPointerUp={(e) => {
              if (activePointerId.current === e.pointerId) {
                e.currentTarget.releasePointerCapture(e.pointerId);
                resetStick();
              }
            }}
            onPointerCancel={() => resetStick()}
            className={`relative flex items-center justify-center rounded-full border-2 bg-slate-950/40 backdrop-blur-[2px] transition-colors ${bandColor}`}
            style={{ width: baseDiameter, height: baseDiameter }}
          >
            {/* Walk/Jog inner ring guide */}
            <div className="pointer-events-none absolute h-[52%] w-[52%] rounded-full border border-dashed border-white/25" />
            {/* Cardinal arrows */}
            <span className="pointer-events-none absolute top-1.5 text-[10px] text-white/50">▲</span>
            <span className="pointer-events-none absolute bottom-1.5 text-[10px] text-white/40">▼</span>
            <span className="pointer-events-none absolute left-2 text-[10px] text-white/40">◀</span>
            <span className="pointer-events-none absolute right-2 text-[10px] text-white/40">▶</span>

            {/* Thumbstick knob */}
            <div
              ref={knobRef}
              className="pointer-events-none h-11 w-11 rounded-full border-2 border-white/80 bg-gradient-to-br from-white/55 to-slate-300/30 shadow-lg transition-none"
            />
          </div>

          {!resolvedSprint && (
            <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
              <span className="rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-200">
                {speedBand}
              </span>
              {showSprint && sprintButtonEl}
            </div>
          )}
        </div>
      )}

      {/* Independently placed Sprint Lock button synced with onFoot.sprint */}
      {resolvedSprint && showSprint && sprintButtonEl}

      {/* Right Action Buttons (Jump + Interact) */}
      {!hideRightActions && (
        <div
          className="pointer-events-auto fixed z-40 flex flex-col items-end gap-2.5 select-none touch-none"
          style={{ right: 20, bottom: config.offsetY + 6, opacity }}
        >
          {canInteract && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onInteract();
              }}
              className="flex h-12 items-center gap-1.5 rounded-full border-2 border-amber-400 bg-amber-500/90 px-4 text-xs font-black text-slate-950 shadow-lg active:scale-95"
            >
              <span>{interactLabel || 'Interact'}</span>
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onInteract();
              }}
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/40 bg-slate-900/65 text-[11px] font-black text-white shadow-lg active:scale-95"
              aria-label="Interact"
            >
              E
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onJump();
              }}
              className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-sky-300/70 bg-sky-600/75 text-xs font-black text-white shadow-lg active:scale-95"
              aria-label="Jump"
            >
              JUMP
            </button>
          </div>
        </div>
      )}
    </>
  );
};
