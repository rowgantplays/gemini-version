// ─── Custom Road Builder & Road Network Audit Module ────────────────────────
// Supports single-lane (4.6m) & multi-lane (9.2m) straight, curved, and
// roundabout road segments, automatic snapping to existing city grid junctions
// & custom road endpoints, delete/repair operations, dynamic GPS graph augmentation,
// and persistent storage in localStorage.

import { ROADS } from '../../city';

export type RoadLaneType = 'single' | 'two-way' | 'multi';
export type RoadKind = 'straight' | 'curved' | 'roundabout';
export type RoadDirection = 'two-way' | 'one-way-ab' | 'one-way-ba';

export interface CustomRoadSegment {
  id: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Quadratic Bezier control point for curved segments */
  cx?: number;
  cz?: number;
  /** Radius for roundabout segments */
  radius?: number;
  lanes: 1 | 2;
  laneType: RoadLaneType;
  kind: RoadKind;
  width: number;
  hasDivider: boolean;
  hasSidewalk: boolean;
  direction?: RoadDirection;
  speedLimitKmh?: number;
  isBridge?: boolean;
  damaged?: boolean;
  surface?: 'asphalt' | 'concrete';
  createdAt: number;
}

export interface RoadAuditReport {
  cityGridRoads: number;
  customRoads: number;
  singleLaneCount: number;
  multiLaneCount: number;
  roundaboutCount: number;
  damagedCount: number;
  disconnectedEndpoints: number;
  repairedCount: number;
  overlappingCount: number;
  allConnected: boolean;
}

export const CUSTOM_ROADS_STORAGE_KEY = 'blr-custom-roads-v1';
export const SINGLE_LANE_WIDTH = 4.6;
export const TWO_WAY_LANE_WIDTH = 7.6;
export const MULTI_LANE_WIDTH = 11.2;
export const SNAP_DISTANCE = 6.5;

export function getRoadWidthForTier(laneType: RoadLaneType): number {
  return laneType === 'multi' ? MULTI_LANE_WIDTH : laneType === 'two-way' ? TWO_WAY_LANE_WIDTH : SINGLE_LANE_WIDTH;
}

export function getDefaultSpeedLimitKmh(laneType: RoadLaneType): number {
  return laneType === 'multi' ? 55 : laneType === 'two-way' ? 40 : 28;
}

export function estimateRoadCost(ax: number, az: number, bx: number, bz: number, laneType: RoadLaneType, kind: RoadKind): number {
  const len = kind === 'roundabout' ? 42 : Math.max(8, Math.hypot(bx - ax, bz - az));
  const ratePer10m = laneType === 'multi' ? 5.5 : laneType === 'two-way' ? 3.5 : 2.0;
  return Math.max(2, Math.round((len / 10) * ratePer10m));
}

export function makeRoadId(): string {
  return `rd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function clampWorldCoord(v: number, limit = 148): number {
  return Math.max(-limit, Math.min(limit, v));
}

/** Collect all existing road snap targets (city grid junctions + custom endpoints). */
export function getSnapPoints(
  customRoads: CustomRoadSegment[],
  includeBaseGrid = true,
): Array<{ x: number; z: number; source: 'grid' | 'custom' | 'roundabout' }> {
  const pts: Array<{ x: number; z: number; source: 'grid' | 'custom' | 'roundabout' }> = [];
  if (includeBaseGrid) {
    for (const rx of ROADS) {
      for (const rz of ROADS) {
        pts.push({ x: rx, z: rz, source: 'grid' });
      }
    }
  }
  for (const r of customRoads) {
    if (r.kind === 'roundabout') {
      pts.push({ x: r.ax, z: r.az, source: 'roundabout' });
      const rad = r.radius ?? 9.5;
      pts.push({ x: r.ax + rad, z: r.az, source: 'roundabout' });
      pts.push({ x: r.ax - rad, z: r.az, source: 'roundabout' });
      pts.push({ x: r.ax, z: r.az + rad, source: 'roundabout' });
      pts.push({ x: r.ax, z: r.az - rad, source: 'roundabout' });
    } else {
      pts.push({ x: r.ax, z: r.az, source: 'custom' });
      pts.push({ x: r.bx, z: r.bz, source: 'custom' });
    }
  }
  return pts;
}

/** Snap a world point to the nearest junction, road endpoint, or road centerline. */
export function snapRoadPoint(
  x: number,
  z: number,
  customRoads: CustomRoadSegment[],
  includeBaseGrid = true,
  snapDist = SNAP_DISTANCE,
): { x: number; z: number; snapped: boolean; snapKind?: 'junction' | 'custom' | 'grid-line' } {
  const cx = clampWorldCoord(x);
  const cz = clampWorldCoord(z);

  let bestX = cx;
  let bestZ = cz;
  let bestD = snapDist;
  let snapKind: 'junction' | 'custom' | 'grid-line' | undefined;

  const pts = getSnapPoints(customRoads, includeBaseGrid);
  for (const p of pts) {
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d < bestD) {
      bestD = d;
      bestX = p.x;
      bestZ = p.z;
      snapKind = p.source === 'grid' ? 'junction' : 'custom';
    }
  }
  if (snapKind) {
    return { x: Number(bestX.toFixed(2)), z: Number(bestZ.toFixed(2)), snapped: true, snapKind };
  }

  // Fallback snap to nearest base city road axis line if within tolerance
  if (includeBaseGrid) {
    let bestLineD = snapDist * 0.65;
    for (const r of ROADS) {
      const dx = Math.abs(cx - r);
      if (dx < bestLineD && Math.abs(cz) <= 108) {
        bestLineD = dx;
        bestX = r;
        bestZ = cz;
        snapKind = 'grid-line';
      }
      const dz = Math.abs(cz - r);
      if (dz < bestLineD && Math.abs(cx) <= 108) {
        bestLineD = dz;
        bestX = cx;
        bestZ = r;
        snapKind = 'grid-line';
      }
    }
    if (snapKind) {
      return { x: Number(bestX.toFixed(2)), z: Number(bestZ.toFixed(2)), snapped: true, snapKind };
    }
  }

  return { x: Number(cx.toFixed(2)), z: Number(cz.toFixed(2)), snapped: false };
}

/** Create a clean, validated custom road segment (straight, curved, or roundabout). */
export function createCustomRoad(params: {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  laneType: RoadLaneType;
  kind: RoadKind;
  direction?: RoadDirection;
  speedLimitKmh?: number;
  curveAmount?: number;
  radius?: number;
  surface?: 'asphalt' | 'concrete';
}): CustomRoadSegment | null {
  const { laneType, kind } = params;
  const ax = clampWorldCoord(params.ax);
  const az = clampWorldCoord(params.az);
  const bx = clampWorldCoord(params.bx);
  const bz = clampWorldCoord(params.bz);

  const width = getRoadWidthForTier(laneType);
  const lanes: 1 | 2 = laneType === 'single' ? 1 : 2;
  const direction: RoadDirection = params.direction ?? 'two-way';
  const speedLimitKmh = params.speedLimitKmh ?? getDefaultSpeedLimitKmh(laneType);

  if (kind === 'roundabout') {
    const r = Math.max(6.5, Math.min(18, params.radius ?? (laneType === 'multi' ? 11.5 : 8.5)));
    return {
      id: makeRoadId(),
      ax,
      az,
      bx: ax,
      bz: az,
      radius: r,
      lanes,
      laneType,
      kind: 'roundabout',
      width,
      hasDivider: laneType === 'multi',
      hasSidewalk: true,
      direction: 'one-way-ab',
      speedLimitKmh: Math.min(speedLimitKmh, 30),
      damaged: false,
      surface: params.surface ?? 'asphalt',
      createdAt: Date.now(),
    };
  }

  const len = Math.hypot(bx - ax, bz - az);
  if (len < 4) return null;

  let cx: number | undefined;
  let cz: number | undefined;
  if (kind === 'curved') {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    const bend = params.curveAmount ?? Math.min(20, Math.max(7, len * 0.28));
    cx = clampWorldCoord(mx + nx * bend);
    cz = clampWorldCoord(mz + nz * bend);
  }

  return {
    id: makeRoadId(),
    ax,
    az,
    bx,
    bz,
    cx,
    cz,
    lanes,
    laneType,
    kind,
    width,
    hasDivider: laneType === 'multi',
    hasSidewalk: true,
    direction,
    speedLimitKmh,
    damaged: false,
    surface: params.surface ?? 'asphalt',
    createdAt: Date.now(),
  };
}

/** Sample polyline points along any custom road segment (for rendering, collision & GPS). */
export function sampleCustomRoad(
  seg: CustomRoadSegment,
  steps = 16,
): Array<{ x: number; z: number; tx: number; tz: number }> {
  const out: Array<{ x: number; z: number; tx: number; tz: number }> = [];
  if (seg.kind === 'roundabout') {
    const r = seg.radius ?? 9.5;
    const count = Math.max(24, steps * 2);
    for (let i = 0; i <= count; i++) {
      const a = (i / count) * Math.PI * 2;
      out.push({
        x: seg.ax + Math.cos(a) * r,
        z: seg.az + Math.sin(a) * r,
        tx: -Math.sin(a),
        tz: Math.cos(a),
      });
    }
    return out;
  }

  const isCurved = seg.kind === 'curved' && seg.cx !== undefined && seg.cz !== undefined;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (isCurved) {
      const u = 1 - t;
      const x = u * u * seg.ax + 2 * u * t * seg.cx! + t * t * seg.bx;
      const z = u * u * seg.az + 2 * u * t * seg.cz! + t * t * seg.bz;
      const dx = 2 * u * (seg.cx! - seg.ax) + 2 * t * (seg.bx - seg.cx!);
      const dz = 2 * u * (seg.cz! - seg.az) + 2 * t * (seg.bz - seg.cz!);
      const len = Math.hypot(dx, dz) || 1;
      out.push({ x, z, tx: dx / len, tz: dz / len });
    } else {
      const dx = seg.bx - seg.ax;
      const dz = seg.bz - seg.az;
      const len = Math.hypot(dx, dz) || 1;
      out.push({
        x: seg.ax + dx * t,
        z: seg.az + dz * t,
        tx: dx / len,
        tz: dz / len,
      });
    }
  }
  return out;
}

/** Distance from point (px, pz) to a custom road segment centerline. */
export function distanceToCustomRoad(px: number, pz: number, seg: CustomRoadSegment): number {
  if (seg.kind === 'roundabout') {
    const r = seg.radius ?? 9.5;
    return Math.abs(Math.hypot(px - seg.ax, pz - seg.az) - r);
  }
  const pts = sampleCustomRoad(seg, seg.kind === 'curved' ? 18 : 2);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq));
    const qx = a.x + dx * t;
    const qz = a.z + dz * t;
    const d = Math.hypot(px - qx, pz - qz);
    if (d < best) best = d;
  }
  return best;
}

/** Delete the custom road closest to (px, pz) within threshold, returning updated list. */
export function deleteCustomRoadAt(
  roads: CustomRoadSegment[],
  px: number,
  pz: number,
  maxDist = 9,
): { roads: CustomRoadSegment[]; deleted?: CustomRoadSegment } {
  let idx = -1;
  let best = maxDist;
  for (let i = 0; i < roads.length; i++) {
    const d = distanceToCustomRoad(px, pz, roads[i]);
    if (d < best) {
      best = d;
      idx = i;
    }
  }
  if (idx < 0) return { roads };
  const deleted = roads[idx];
  return { roads: roads.filter((_, i) => i !== idx), deleted };
}

/** Repair a damaged custom road closest to (px, pz), or repair all if coords omitted. */
export function repairCustomRoads(
  roads: CustomRoadSegment[],
  px?: number,
  pz?: number,
): { roads: CustomRoadSegment[]; repairedCount: number } {
  if (px === undefined || pz === undefined) {
    let repairedCount = 0;
    const next = roads.map((r) => {
      if (r.damaged) {
        repairedCount++;
        return { ...r, damaged: false };
      }
      return r;
    });
    return { roads: next, repairedCount };
  }
  let idx = -1;
  let best = 10;
  for (let i = 0; i < roads.length; i++) {
    const d = distanceToCustomRoad(px, pz, roads[i]);
    if (d < best) {
      best = d;
      idx = i;
    }
  }
  if (idx < 0 || !roads[idx].damaged) return { roads, repairedCount: 0 };
  return {
    roads: roads.map((r, i) => (i === idx ? { ...r, damaged: false } : r)),
    repairedCount: 1,
  };
}

/** Check whether a world point sits on a constructed custom road (for surface/speed grip). */
export function isOnCustomRoad(
  px: number,
  pz: number,
  roads: CustomRoadSegment[],
): { onRoad: boolean; damaged: boolean; road?: CustomRoadSegment } {
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const half = r.width * 0.5 + (r.hasSidewalk ? 0.9 : 0.2);
    if (distanceToCustomRoad(px, pz, r) <= half) {
      return { onRoad: true, damaged: !!r.damaged, road: r };
    }
  }
  return { onRoad: false, damaged: false };
}

/**
 * Audit and optionally auto-repair disconnected endpoints & damaged segments.
 * Also reports overlap estimates cleanly without mutating user roads unless repair=true.
 */
export function auditCityRoads(
  roads: CustomRoadSegment[],
  includeBaseGrid = true,
  autoRepair = false,
): { report: RoadAuditReport; repairedRoads: CustomRoadSegment[] } {
  let repairedCount = 0;
  let damagedCount = 0;
  let disconnectedEndpoints = 0;
  let overlappingCount = 0;

  const repairedRoads = roads.map((r) => ({ ...r }));

  // Check duplicates / near-overlapping segments
  for (let i = 0; i < repairedRoads.length; i++) {
    for (let j = i + 1; j < repairedRoads.length; j++) {
      const a = repairedRoads[i];
      const b = repairedRoads[j];
      const sameDir = Math.hypot(a.ax - b.ax, a.az - b.az) < 2 && Math.hypot(a.bx - b.bx, a.bz - b.bz) < 2;
      const revDir = Math.hypot(a.ax - b.bx, a.az - b.bz) < 2 && Math.hypot(a.bx - b.ax, a.bz - b.az) < 2;
      if (sameDir || revDir) overlappingCount++;
    }
  }

  for (let i = 0; i < repairedRoads.length; i++) {
    const r = repairedRoads[i];
    if (r.damaged) {
      if (autoRepair) {
        r.damaged = false;
        repairedCount++;
      } else {
        damagedCount++;
      }
    }
    if (r.kind === 'roundabout') continue;

    // Check endpoint connectivity against base grid or other custom roads
    const others = repairedRoads.filter((_, idx) => idx !== i);
    const snapA = snapRoadPoint(r.ax, r.az, others, includeBaseGrid, SNAP_DISTANCE + 2);
    const snapB = snapRoadPoint(r.bx, r.bz, others, includeBaseGrid, SNAP_DISTANCE + 2);

    if (!snapA.snapped) {
      disconnectedEndpoints++;
    } else if (autoRepair && Math.hypot(snapA.x - r.ax, snapA.z - r.az) > 0.25) {
      r.ax = snapA.x;
      r.az = snapA.z;
      repairedCount++;
    }
    if (!snapB.snapped) {
      disconnectedEndpoints++;
    } else if (autoRepair && Math.hypot(snapB.x - r.bx, snapB.z - r.bz) > 0.25) {
      r.bx = snapB.x;
      r.bz = snapB.z;
      repairedCount++;
    }
  }

  const singleLaneCount = repairedRoads.filter((r) => r.laneType === 'single').length;
  const multiLaneCount = repairedRoads.filter((r) => r.laneType === 'multi').length;
  const roundaboutCount = repairedRoads.filter((r) => r.kind === 'roundabout').length;

  return {
    report: {
      cityGridRoads: includeBaseGrid ? ROADS.length * 2 : 0,
      customRoads: repairedRoads.length,
      singleLaneCount,
      multiLaneCount,
      roundaboutCount,
      damagedCount,
      disconnectedEndpoints,
      repairedCount,
      overlappingCount,
      allConnected: disconnectedEndpoints === 0 && damagedCount === 0,
    },
    repairedRoads,
  };
}

/**
 * Dynamic GPS helper: finds a shorter or newly-connected path using custom roads
 * between start (sx, sz) and goal (gx, gz) using a lightweight Dijkstra graph.
 * Returns null if no custom road improves connectivity.
 */
export function findCustomRoadRoute(
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  customRoads: CustomRoadSegment[],
): Array<[number, number]> | null {
  if (customRoads.length === 0) return null;

  interface Node {
    x: number;
    z: number;
    edges: Array<{ to: number; w: number; via: Array<[number, number]> }>;
  }
  const nodes: Node[] = [
    { x: sx, z: sz, edges: [] },
    { x: gx, z: gz, edges: [] },
  ];

  const getNode = (x: number, z: number): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - x, nodes[i].z - z) < 3.5) return i;
    }
    nodes.push({ x, z, edges: [] });
    return nodes.length - 1;
  };

  for (const r of customRoads) {
    if (r.kind === 'roundabout') {
      const rad = r.radius ?? 9.5;
      const portals: Array<[number, number]> = [
        [r.ax + rad, r.az],
        [r.ax, r.az + rad],
        [r.ax - rad, r.az],
        [r.ax, r.az - rad],
      ];
      const ids = portals.map(([px, pz]) => getNode(px, pz));
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const arcW = rad * (Math.PI / 2);
        nodes[ids[i]].edges.push({ to: ids[j], w: arcW, via: [portals[j]] });
        nodes[ids[j]].edges.push({ to: ids[i], w: arcW, via: [portals[i]] });
      }
      continue;
    }
    const pts = sampleCustomRoad(r, r.kind === 'curved' ? 8 : 2);
    const a = getNode(r.ax, r.az);
    const b = getNode(r.bx, r.bz);
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    const fwd: Array<[number, number]> = pts.slice(1).map((p) => [p.x, p.z]);
    const rev: Array<[number, number]> = pts.slice(0, -1).reverse().map((p) => [p.x, p.z]);
    const mult = r.damaged ? 1.45 : r.lanes === 2 ? 0.88 : 1.0;
    nodes[a].edges.push({ to: b, w: len * mult, via: fwd });
    nodes[b].edges.push({ to: a, w: len * mult, via: rev });
  }

  // Link start & goal to nearby custom road nodes within reasonable reach
  const MAX_CONNECT = 36;
  for (let i = 2; i < nodes.length; i++) {
    const ds = Math.hypot(nodes[i].x - sx, nodes[i].z - sz);
    if (ds <= MAX_CONNECT) {
      nodes[0].edges.push({ to: i, w: ds * 1.18, via: [[nodes[i].x, nodes[i].z]] });
    }
    const dg = Math.hypot(nodes[i].x - gx, nodes[i].z - gz);
    if (dg <= MAX_CONNECT) {
      nodes[i].edges.push({ to: 1, w: dg * 1.18, via: [[gx, gz]] });
    }
    // Bridge nearby custom nodes so intersections & extensions auto-connect
    for (let j = i + 1; j < nodes.length; j++) {
      const dij = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
      if (dij <= 12) {
        nodes[i].edges.push({ to: j, w: dij, via: [[nodes[j].x, nodes[j].z]] });
        nodes[j].edges.push({ to: i, w: dij, via: [[nodes[i].x, nodes[i].z]] });
      }
    }
  }

  const dist = new Array(nodes.length).fill(Infinity);
  const prev = new Array<{ from: number; via: Array<[number, number]> } | null>(nodes.length).fill(null);
  const used = new Array(nodes.length).fill(false);
  dist[0] = 0;

  for (let iter = 0; iter < nodes.length; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (!used[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0 || u === 1) break;
    used[u] = true;
    for (const e of nodes[u].edges) {
      const nd = dist[u] + e.w;
      if (nd < dist[e.to]) {
        dist[e.to] = nd;
        prev[e.to] = { from: u, via: e.via };
      }
    }
  }

  if (!isFinite(dist[1])) return null;
  const directManhattan = Math.abs(gx - sx) + Math.abs(gz - sz);
  if (dist[1] > directManhattan * 1.08) return null;

  const chunks: Array<Array<[number, number]>> = [];
  let cur = 1;
  while (cur !== 0) {
    const p = prev[cur];
    if (!p) return null;
    chunks.push(p.via);
    cur = p.from;
  }
  chunks.reverse();
  const routePts: Array<[number, number]> = [[sx, sz]];
  for (const ch of chunks) {
    for (const pt of ch) routePts.push(pt);
  }
  return routePts;
}

export function loadCustomRoads(): CustomRoadSegment[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ROADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r) =>
        r &&
        typeof r.id === 'string' &&
        typeof r.ax === 'number' &&
        typeof r.az === 'number' &&
        typeof r.bx === 'number' &&
        typeof r.bz === 'number',
    );
  } catch {
    return [];
  }
}

export function saveCustomRoads(roads: CustomRoadSegment[]): void {
  try {
    localStorage.setItem(CUSTOM_ROADS_STORAGE_KEY, JSON.stringify(roads));
  } catch {
    /* ignore storage quota */
  }
}
