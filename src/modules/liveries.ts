// ─── Building & Vehicle Livery Customization System ──────────────────────────
// Pure procedural styling + CanvasTexture signage/decal data, persisted in
// localStorage per plot ID (buildings) and per vehicle ID (vehicles).

export type BuildingStylePreset = 'classic' | 'modern' | 'heritage' | 'commercial';
export type VehicleLiveryPreset = 'private' | 'taxi' | 'delivery' | 'bus' | 'custom';
export type VehicleStripeStyle = 'none' | 'racing' | 'twin' | 'diagonal' | 'sideband';

export interface BuildingLivery {
  style: BuildingStylePreset;
  wallColor: string;
  roofColor: string;
  trimColor: string;
  stripeColor: string;
  windowTint: string;
  signageText: string;
  updatedAt: number;
}

export interface VehicleLivery {
  preset: VehicleLiveryPreset;
  primaryColor: string;
  secondaryColor: string;
  stripeStyle: VehicleStripeStyle;
  stripeColor: string;
  decalText: string;
  roofSign: boolean;
  updatedAt: number;
}

export const BUILDING_LIVERIES_KEY = 'blr-building-liveries-v1';
export const VEHICLE_LIVERIES_KEY = 'blr-vehicle-liveries-v1';

export const BUILDING_STYLE_PRESETS: Record<BuildingStylePreset, Omit<BuildingLivery, 'signageText' | 'updatedAt'>> = {
  classic: {
    style: 'classic',
    wallColor: '#e8dcc8',
    roofColor: '#8d4d32',
    trimColor: '#c9a97a',
    stripeColor: '#a63a2b',
    windowTint: '#3a556a',
  },
  modern: {
    style: 'modern',
    wallColor: '#dce3ea',
    roofColor: '#26323f',
    trimColor: '#38bdf8',
    stripeColor: '#0284c7',
    windowTint: '#163854',
  },
  heritage: {
    style: 'heritage',
    wallColor: '#d9a489',
    roofColor: '#692a24',
    trimColor: '#f3e5cc',
    stripeColor: '#eab308',
    windowTint: '#2b3f4f',
  },
  commercial: {
    style: 'commercial',
    wallColor: '#f1f5f9',
    roofColor: '#1e293b',
    trimColor: '#f59e0b',
    stripeColor: '#ef4444',
    windowTint: '#0f2d46',
  },
};

export const VEHICLE_LIVERY_PRESETS: Record<VehicleLiveryPreset, Omit<VehicleLivery, 'updatedAt'>> = {
  private: {
    preset: 'private',
    primaryColor: '#1d4ed8',
    secondaryColor: '#e2e8f0',
    stripeStyle: 'none',
    stripeColor: '#ffffff',
    decalText: '',
    roofSign: false,
  },
  taxi: {
    preset: 'taxi',
    primaryColor: '#facc15',
    secondaryColor: '#111827',
    stripeStyle: 'sideband',
    stripeColor: '#111827',
    decalText: 'CITY TAXI',
    roofSign: true,
  },
  delivery: {
    preset: 'delivery',
    primaryColor: '#f97316',
    secondaryColor: '#ffffff',
    stripeStyle: 'diagonal',
    stripeColor: '#1e293b',
    decalText: 'FAST CARGO',
    roofSign: true,
  },
  bus: {
    preset: 'bus',
    primaryColor: '#dc2626',
    secondaryColor: '#fef08a',
    stripeStyle: 'twin',
    stripeColor: '#fef08a',
    decalText: 'STATE EXPRESS',
    roofSign: true,
  },
  custom: {
    preset: 'custom',
    primaryColor: '#10b981',
    secondaryColor: '#0f172a',
    stripeStyle: 'racing',
    stripeColor: '#f8fafc',
    decalText: 'BLR CUSTOM',
    roofSign: false,
  },
};

export const LIVERY_SWATCHES = [
  '#facc15', '#f97316', '#dc2626', '#10b981', '#0284c7', '#1d4ed8',
  '#7c3aed', '#e11d48', '#111827', '#334155', '#e2e8f0', '#f8fafc',
  '#e8dcc8', '#d9a489', '#8d4d32', '#692a24', '#0f766e', '#ca8a04',
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && HEX_RE.test(val) ? val : fallback;
}

export function sanitizeBuildingLivery(raw: Partial<BuildingLivery> | undefined): BuildingLivery {
  const style: BuildingStylePreset =
    raw?.style && raw.style in BUILDING_STYLE_PRESETS ? raw.style : 'classic';
  const base = BUILDING_STYLE_PRESETS[style];
  return {
    style,
    wallColor: safeHex(raw?.wallColor, base.wallColor),
    roofColor: safeHex(raw?.roofColor, base.roofColor),
    trimColor: safeHex(raw?.trimColor, base.trimColor),
    stripeColor: safeHex(raw?.stripeColor, base.stripeColor),
    windowTint: safeHex(raw?.windowTint, base.windowTint),
    signageText: typeof raw?.signageText === 'string' ? raw.signageText.trim().slice(0, 26) : '',
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

export function sanitizeVehicleLivery(raw: Partial<VehicleLivery> | undefined): VehicleLivery {
  const preset: VehicleLiveryPreset =
    raw?.preset && raw.preset in VEHICLE_LIVERY_PRESETS ? raw.preset : 'private';
  const base = VEHICLE_LIVERY_PRESETS[preset];
  const validStripes: VehicleStripeStyle[] = ['none', 'racing', 'twin', 'diagonal', 'sideband'];
  const stripeStyle = raw?.stripeStyle && validStripes.includes(raw.stripeStyle) ? raw.stripeStyle : base.stripeStyle;
  return {
    preset,
    primaryColor: safeHex(raw?.primaryColor, base.primaryColor),
    secondaryColor: safeHex(raw?.secondaryColor, base.secondaryColor),
    stripeStyle,
    stripeColor: safeHex(raw?.stripeColor, base.stripeColor),
    decalText: typeof raw?.decalText === 'string' ? raw.decalText.trim().slice(0, 20) : base.decalText,
    roofSign: typeof raw?.roofSign === 'boolean' ? raw.roofSign : base.roofSign,
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

export function loadBuildingLiveries(): Record<string, BuildingLivery> {
  try {
    const raw = localStorage.getItem(BUILDING_LIVERIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<BuildingLivery>>;
    const out: Record<string, BuildingLivery> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object') out[k] = sanitizeBuildingLivery(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function saveBuildingLiveries(map: Record<string, BuildingLivery>): void {
  try {
    localStorage.setItem(BUILDING_LIVERIES_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function loadVehicleLiveries(): Record<string, VehicleLivery> {
  try {
    const raw = localStorage.getItem(VEHICLE_LIVERIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<VehicleLivery>>;
    const out: Record<string, VehicleLivery> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object') out[k] = sanitizeVehicleLivery(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function saveVehicleLiveries(map: Record<string, VehicleLivery>): void {
  try {
    localStorage.setItem(VEHICLE_LIVERIES_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}
