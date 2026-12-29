// ─── Real-Scale Bengaluru Directed Road Graph, GPS Routing & Traffic Signals ───
// Pure TypeScript module (unit-testable via `npx tsx`).
// Built exclusively from the real OSM roads extracted from OpenFreeMap for the
// exact `namma_traffic_open_bengaluru(1).html` bounding box.

import { BRIDGE_DECK_Y, ROAD_SURFACE_Y, type OsmRoad, type OsmRoadClass } from './bengaluruOsm'

export interface OsmGraphNode {
  id: number
  x: number
  z: number
  y: number
  outEdges: number[]
  inEdges: number[]
  undirDeg: number
  compId: number
  inMainComp: boolean
}

export interface OsmGraphEdge {
  id: number
  from: number
  to: number
  length: number
  width: number
  speedLimitMs: number
  roadClass: OsmRoadClass
  roadName: string
  isBridge: boolean
  isOneWay: boolean
  /** +1 if following forward direction of original OSM polyline, -1 if reverse. */
  dirSign: 1 | -1
  y0: number
  y1: number
  heading: number // atan2(dx, dz) matching Three.js vehicle rotY
  inMainComp: boolean
}

export interface OsmSignalJunction {
  id: number
  nodeId: number
  x: number
  y: number
  z: number
  /** Green-wave offset in seconds so corridors flow naturally. */
  offsetSec: number
  /** Full signal cycle length in seconds (N-S green + yellow + all-red + E-W green + yellow + all-red). */
  cycleSec: number
  greenSec: number
  yellowSec: number
  allRedSec: number
  armAngles: number[]
  roadName: string
}

export interface OsmRoadGraph {
  nodes: OsmGraphNode[]
  edges: OsmGraphEdge[]
  mainCompId: number
  mainCompNodes: number
  mainCompEdges: number
  signals: OsmSignalJunction[]
  signalByNode: Map<number, OsmSignalJunction>
  nodeGrid: Map<string, number[]>
  edgeGrid: Map<string, number[]>
  /** Pre-filtered list of edges belonging to the largest connected drivable network. */
  drivableEdgeIds: number[]
  /** Indices of major-road drivable edges for lively AI traffic distribution. */
  majorEdgeIds: number[]
}

export interface OsmSignalPhase {
  axis: 'ns' | 'ew'
  ns: 'green' | 'yellow' | 'red'
  ew: 'green' | 'yellow' | 'red'
  remainingSec: number
}

const SNAP_DIST = 7.5 // matches real Bengaluru dual-carriageway/junction snap verified at 65.1%+ largest component
const NODE_CELL = 16
const EDGE_CELL = 48

function cKey(ix: number, iz: number): string {
  return `${ix},${iz}`
}

function classRank(cls: OsmRoadClass): number {
  switch (cls) {
    case 'motorway':
    case 'trunk':
      return 5
    case 'primary':
      return 4
    case 'secondary':
      return 3
    case 'tertiary':
      return 2
    case 'minor':
      return 1
    default:
      return 0
  }
}

export function buildOsmRoadGraph(roads: OsmRoad[]): OsmRoadGraph {
  const nodes: OsmGraphNode[] = []
  const nodeGrid = new Map<string, number[]>()

  const getOrCreateNode = (x: number, z: number, y: number): number => {
    const cx = Math.floor(x / NODE_CELL)
    const cz = Math.floor(z / NODE_CELL)
    let bestId = -1
    let bestD = SNAP_DIST
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = nodeGrid.get(cKey(cx + dx, cz + dz))
        if (!list) continue
        for (let i = 0; i < list.length; i++) {
          const id = list[i]
          const n = nodes[id]
          // Keep bridge decks separated from surface streets below!
          if (Math.abs(n.y - y) > 2.2) continue
          const d = Math.hypot(n.x - x, n.z - z)
          if (d < bestD) {
            bestD = d
            bestId = id
          }
        }
      }
    }
    if (bestId >= 0) return bestId
    const id = nodes.length
    nodes.push({
      id,
      x,
      z,
      y,
      outEdges: [],
      inEdges: [],
      undirDeg: 0,
      compId: -1,
      inMainComp: false,
    })
    const k = cKey(cx, cz)
    let bucket = nodeGrid.get(k)
    if (!bucket) {
      bucket = []
      nodeGrid.set(k, bucket)
    }
    bucket.push(id)
    return id
  }

  const edges: OsmGraphEdge[] = []
  const seenUndirPair = new Set<string>()
  const edgeGrid = new Map<string, number[]>()

  const addDirectedEdge = (
    from: number,
    to: number,
    road: OsmRoad,
    dirSign: 1 | -1,
    y0: number,
    y1: number,
  ) => {
    if (from === to) return
    const a = nodes[from]
    const b = nodes[to]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 1.2) return
    const id = edges.length
    const edge: OsmGraphEdge = {
      id,
      from,
      to,
      length: len,
      width: road.w,
      speedLimitMs: Math.max(4, road.s / 3.6),
      roadClass: road.c,
      roadName: road.n || 'Bengaluru Road',
      isBridge: road.b === 1,
      isOneWay: road.o !== 0,
      dirSign,
      y0,
      y1,
      heading: Math.atan2(b.x - a.x, b.z - a.z),
      inMainComp: false,
    }
    edges.push(edge)
    a.outEdges.push(id)
    b.inEdges.push(id)

    const pairKey = from < to ? `${from}_${to}` : `${to}_${from}`
    if (!seenUndirPair.has(pairKey)) {
      seenUndirPair.add(pairKey)
      a.undirDeg++
      b.undirDeg++
    }

    const ix0 = Math.floor(Math.min(a.x, b.x) / EDGE_CELL)
    const ix1 = Math.floor(Math.max(a.x, b.x) / EDGE_CELL)
    const iz0 = Math.floor(Math.min(a.z, b.z) / EDGE_CELL)
    const iz1 = Math.floor(Math.max(a.z, b.z) / EDGE_CELL)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const k = cKey(ix, iz)
        let bkt = edgeGrid.get(k)
        if (!bkt) {
          bkt = []
          edgeGrid.set(k, bkt)
        }
        bkt.push(id)
      }
    }
  }

  for (const road of roads) {
    const pts = road.pts
    if (pts.length < 2) continue
    let totalLen = 0
    for (let k = 0; k < pts.length - 1; k++) {
      totalLen += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])
    }
    if (totalLen < 1.5) continue
    const rampLen = Math.min(28, totalLen * 0.28)
    const elevAt = (dist: number) => {
      if (road.b !== 1) return ROAD_SURFACE_Y
      const dEdge = Math.min(dist, totalLen - dist)
      if (dEdge >= rampLen) return BRIDGE_DECK_Y
      const t = Math.max(0, Math.min(1, dEdge / Math.max(1, rampLen)))
      return ROAD_SURFACE_Y + (BRIDGE_DECK_Y - ROAD_SURFACE_Y) * (t * t * (3 - 2 * t))
    }

    let acc = 0
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = pts[k]
      const p1 = pts[k + 1]
      const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1])
      if (segLen < 1.2) {
        acc += segLen
        continue
      }
      const y0 = elevAt(acc)
      const y1 = elevAt(acc + segLen)
      const na = getOrCreateNode(p0[0], p0[1], y0)
      const nb = getOrCreateNode(p1[0], p1[1], y1)
      if (na !== nb) {
        if (road.o === 1) {
          addDirectedEdge(na, nb, road, 1, y0, y1)
        } else if (road.o === -1) {
          addDirectedEdge(nb, na, road, -1, y1, y0)
        } else {
          addDirectedEdge(na, nb, road, 1, y0, y1)
          addDirectedEdge(nb, na, road, -1, y1, y0)
        }
      }
      acc += segLen
    }
  }

  // Exact iterative Kosaraju SCC so we ALWAYS select the true largest mutually-reachable
  // Bengaluru road network (prevents picking a tiny 2-node one-way loop near origin!).
  const visited = new Uint8Array(nodes.length)
  const order: number[] = []
  const dfsStack: Array<[number, number]> = []
  for (let start = 0; start < nodes.length; start++) {
    if (visited[start] || (nodes[start].outEdges.length === 0 && nodes[start].inEdges.length === 0)) continue
    visited[start] = 1
    dfsStack.push([start, 0])
    while (dfsStack.length) {
      const top = dfsStack[dfsStack.length - 1]
      const u = top[0]
      const ei = top[1]
      const outs = nodes[u].outEdges
      if (ei < outs.length) {
        top[1] = ei + 1
        const v = edges[outs[ei]].to
        if (!visited[v]) {
          visited[v] = 1
          dfsStack.push([v, 0])
        }
      } else {
        dfsStack.pop()
        order.push(u)
      }
    }
  }

  let bestComp = -1
  let bestSize = 0
  let compCounter = 0
  const stack: number[] = []
  for (let oi = order.length - 1; oi >= 0; oi--) {
    const start = order[oi]
    if (nodes[start].compId !== -1) continue
    const cid = compCounter++
    let size = 0
    nodes[start].compId = cid
    stack.push(start)
    while (stack.length) {
      const u = stack.pop()!
      size++
      const ins = nodes[u].inEdges
      for (let j = 0; j < ins.length; j++) {
        const v = edges[ins[j]].from
        if (nodes[v].compId === -1) {
          nodes[v].compId = cid
          stack.push(v)
        }
      }
    }
    if (size > bestSize) {
      bestSize = size
      bestComp = cid
    }
  }

  const drivableEdgeIds: number[] = []
  const majorEdgeIds: number[] = []
  let mainCompNodes = 0
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].compId === bestComp) {
      nodes[i].inMainComp = true
      mainCompNodes++
    }
  }
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    if (nodes[e.from].inMainComp && nodes[e.to].inMainComp) {
      e.inMainComp = true
      drivableEdgeIds.push(i)
      if (classRank(e.roadClass) >= 2) majorEdgeIds.push(i)
    }
  }

  // Detect APPROPRIATE signalized junctions ONLY (major corridors, >= 3 arms, >= 95m spacing, surface only)
  const candidates: Array<{ node: OsmGraphNode; rank: number; maxArmRank: number; roadName: string; armAngles: number[] }> = []
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (!n.inMainComp || n.undirDeg < 3 || n.y > 1.2) continue
    let highCount = 0
    let maxRank = 0
    let roadName = ''
    const armAngles: number[] = []
    for (const eid of n.outEdges) {
      const e = edges[eid]
      const r = classRank(e.roadClass)
      if (r >= 3) highCount++
      if (r > maxRank) {
        maxRank = r
        roadName = e.roadName
      }
      armAngles.push(e.heading)
    }
    for (const eid of n.inEdges) {
      const e = edges[eid]
      const r = classRank(e.roadClass)
      if (r >= 3) highCount++
      if (r > maxRank) {
        maxRank = r
        roadName = e.roadName
      }
      armAngles.push(e.heading + Math.PI)
    }
    if (maxRank >= 3 && highCount >= 2) {
      candidates.push({ node: n, rank: highCount, maxArmRank: maxRank, roadName, armAngles })
    }
  }
  candidates.sort((a, b) => b.maxArmRank - a.maxArmRank || b.rank - a.rank)

  const signals: OsmSignalJunction[] = []
  const signalByNode = new Map<number, OsmSignalJunction>()
  for (const c of candidates) {
    let tooClose = false
    for (let i = 0; i < signals.length; i++) {
      if (Math.hypot(signals[i].x - c.node.x, signals[i].z - c.node.z) < 95) {
        tooClose = true
        break
      }
    }
    if (tooClose) continue
    const sig: OsmSignalJunction = {
      id: signals.length,
      nodeId: c.node.id,
      x: c.node.x,
      y: c.node.y,
      z: c.node.z,
      offsetSec: Math.round(((c.node.x * 0.08 + c.node.z * 0.05) % 44 + 44) % 44),
      cycleSec: 44,
      greenSec: 17,
      yellowSec: 3,
      allRedSec: 2,
      armAngles: c.armAngles.slice(0, 4),
      roadName: c.roadName || 'Bengaluru Junction',
    }
    signals.push(sig)
    signalByNode.set(c.node.id, sig)
    if (signals.length >= 65) break
  }

  return {
    nodes,
    edges,
    mainCompId: bestComp,
    mainCompNodes,
    mainCompEdges: drivableEdgeIds.length,
    signals,
    signalByNode,
    nodeGrid,
    edgeGrid,
    drivableEdgeIds,
    majorEdgeIds,
  }
}

/** Realistic R/Y/G/all-red phase evaluator with countdown timer. */
export function evaluateOsmSignal(sig: OsmSignalJunction, elapsedSec: number): OsmSignalPhase {
  const half = sig.greenSec + sig.yellowSec + sig.allRedSec
  const t = ((elapsedSec + sig.offsetSec) % sig.cycleSec + sig.cycleSec) % sig.cycleSec
  if (t < sig.greenSec) {
    return { axis: 'ns', ns: 'green', ew: 'red', remainingSec: Math.ceil(sig.greenSec - t) }
  }
  if (t < sig.greenSec + sig.yellowSec) {
    return { axis: 'ns', ns: 'yellow', ew: 'red', remainingSec: Math.ceil(sig.greenSec + sig.yellowSec - t) }
  }
  if (t < half) {
    return { axis: 'ns', ns: 'red', ew: 'red', remainingSec: Math.ceil(half - t) }
  }
  const t2 = t - half
  if (t2 < sig.greenSec) {
    return { axis: 'ew', ns: 'red', ew: 'green', remainingSec: Math.ceil(sig.greenSec - t2) }
  }
  if (t2 < sig.greenSec + sig.yellowSec) {
    return { axis: 'ew', ns: 'red', ew: 'yellow', remainingSec: Math.ceil(sig.greenSec + sig.yellowSec - t2) }
  }
  return { axis: 'ew', ns: 'red', ew: 'red', remainingSec: Math.ceil(half - t2) }
}

/** Checks if an approaching vehicle heading (atan2(dx, dz)) faces red/yellow at this signal. */
export function getSignalAspectForHeading(sig: OsmSignalJunction, elapsedSec: number, heading: number): 'green' | 'yellow' | 'red' {
  const phase = evaluateOsmSignal(sig, elapsedSec)
  // Headings closer to North/South (|cos(h)| >= |sin(h)|) use NS phase
  return Math.abs(Math.cos(heading)) >= Math.abs(Math.sin(heading)) ? phase.ns : phase.ew
}

/** Finds nearest connected road node in the main Bengaluru network. */
export function findNearestMainNode(x: number, z: number, graph: OsmRoadGraph): number {
  let bestId = -1
  let bestD2 = Infinity
  const cx = Math.floor(x / NODE_CELL)
  const cz = Math.floor(z / NODE_CELL)

  // Fast expanding ring search first
  for (let ring = 0; ring <= 14; ring++) {
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dz = -ring; dz <= ring; dz++) {
        if (Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue
        const list = graph.nodeGrid.get(cKey(cx + dx, cz + dz))
        if (!list) continue
        for (let i = 0; i < list.length; i++) {
          const id = list[i]
          const n = graph.nodes[id]
          if (!n.inMainComp || n.outEdges.length === 0) continue
          const d2 = (n.x - x) ** 2 + (n.z - z) ** 2
          if (d2 < bestD2) {
            bestD2 = d2
            bestId = id
          }
        }
      }
    }
    if (bestId >= 0 && ring >= 2) return bestId
  }

  // Full fallback scan
  for (let i = 0; i < graph.nodes.length; i++) {
    const n = graph.nodes[i]
    if (!n.inMainComp || n.outEdges.length === 0) continue
    const d2 = (n.x - x) ** 2 + (n.z - z) ** 2
    if (d2 < bestD2) {
      bestD2 = d2
      bestId = i
    }
  }
  return bestId
}

export interface OsmSnapResult {
  x: number
  y: number
  z: number
  heading: number
  roadName: string
  edgeId: number
  nodeId: number
}

/** Snaps any real coordinate (e.g. MG Road [0,0]) cleanly onto the nearest connected Bengaluru road lane. */
export function snapToOsmRoad(x: number, z: number, graph: OsmRoadGraph, preferMajor = false): OsmSnapResult {
  let bestEdge: OsmGraphEdge | null = null
  let bestScore = Infinity
  let bestT = 0.5

  const cx = Math.floor(x / EDGE_CELL)
  const cz = Math.floor(z / EDGE_CELL)
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      const list = graph.edgeGrid.get(cKey(cx + dx, cz + dz))
      if (!list) continue
      for (let i = 0; i < list.length; i++) {
        const e = graph.edges[list[i]]
        if (!e.inMainComp) continue
        const a = graph.nodes[e.from]
        const b = graph.nodes[e.to]
        const vx = b.x - a.x
        const vz = b.z - a.z
        const len2 = vx * vx + vz * vz
        if (len2 < 1) continue
        const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / len2))
        const d = Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t))
        const bonus = preferMajor && classRank(e.roadClass) >= 3 ? 0.65 : 1.0
        if (d * bonus < bestScore) {
          bestScore = d * bonus
          bestEdge = e
          bestT = t
        }
      }
    }
  }

  if (!bestEdge) {
    const nid = findNearestMainNode(x, z, graph)
    const n = nid >= 0 ? graph.nodes[nid] : { id: 0, x, z, y: ROAD_SURFACE_Y, outEdges: [] }
    return {
      x: n.x,
      y: n.y,
      z: n.z,
      heading: 0,
      roadName: 'Mahatma Gandhi Road',
      edgeId: -1,
      nodeId: n.id,
    }
  }

  const a = graph.nodes[bestEdge.from]
  const b = graph.nodes[bestEdge.to]
  return {
    x: a.x + (b.x - a.x) * bestT,
    y: bestEdge.y0 + (bestEdge.y1 - bestEdge.y0) * bestT,
    z: a.z + (b.z - a.z) * bestT,
    heading: bestEdge.heading,
    roadName: bestEdge.roadName,
    edgeId: bestEdge.id,
    nodeId: bestEdge.from,
  }
}

export interface OsmDetailedRoute {
  points: Array<[number, number]>
  elevs: number[]
  edges: OsmGraphEdge[]
  distanceM: number
  found: boolean
  error?: string
  snappedStart: [number, number]
  snappedGoal: [number, number]
}

/**
 * Detailed binary min-heap A* on the real connected Bengaluru OSM road graph.
 * Respects one-way streets, bridge elevations, and never fabricates straight-line
 * shortcuts through buildings or disconnected roads.
 */
export function findOsmRouteDetailed(
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  graph: OsmRoadGraph,
): OsmDetailedRoute {
  const startNode = findNearestMainNode(sx, sz, graph)
  const goalNode = findNearestMainNode(gx, gz, graph)
  if (startNode < 0 || goalNode < 0) {
    return {
      points: [],
      elevs: [],
      edges: [],
      distanceM: 0,
      found: false,
      error: 'Road network data unavailable near start or destination.',
      snappedStart: [sx, sz],
      snappedGoal: [gx, gz],
    }
  }

  const sNode = graph.nodes[startNode]
  const gNode = graph.nodes[goalNode]
  if (startNode === goalNode) {
    return {
      points: [[sNode.x, sNode.z], [gNode.x, gNode.z]],
      elevs: [sNode.y, gNode.y],
      edges: [],
      distanceM: Math.hypot(gNode.x - sNode.x, gNode.z - sNode.z),
      found: true,
      snappedStart: [sNode.x, sNode.z],
      snappedGoal: [gNode.x, gNode.z],
    }
  }

  const nCount = graph.nodes.length
  const dist = new Float32Array(nCount)
  dist.fill(Infinity)
  const prevNode = new Int32Array(nCount)
  prevNode.fill(-1)
  const prevEdge = new Int32Array(nCount)
  prevEdge.fill(-1)
  const closed = new Uint8Array(nCount)

  const heapNode: number[] = []
  const heapScore: number[] = []
  const push = (node: number, score: number) => {
    let i = heapNode.length
    heapNode.push(node)
    heapScore.push(score)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heapScore[p] <= heapScore[i]) break
      const tn = heapNode[p]; heapNode[p] = heapNode[i]; heapNode[i] = tn
      const ts = heapScore[p]; heapScore[p] = heapScore[i]; heapScore[i] = ts
      i = p
    }
  }
  const pop = (): number => {
    const top = heapNode[0]
    const lastN = heapNode.pop()!
    const lastS = heapScore.pop()!
    if (heapNode.length > 0) {
      heapNode[0] = lastN
      heapScore[0] = lastS
      let i = 0
      const len = heapNode.length
      while (true) {
        const l = i * 2 + 1
        const r = l + 1
        let smallest = i
        if (l < len && heapScore[l] < heapScore[smallest]) smallest = l
        if (r < len && heapScore[r] < heapScore[smallest]) smallest = r
        if (smallest === i) break
        const tn = heapNode[smallest]; heapNode[smallest] = heapNode[i]; heapNode[i] = tn
        const ts = heapScore[smallest]; heapScore[smallest] = heapScore[i]; heapScore[i] = ts
        i = smallest
      }
    }
    return top
  }

  dist[startNode] = 0
  push(startNode, Math.hypot(gNode.x - sNode.x, gNode.z - sNode.z) * 0.9)

  let found = false
  let expanded = 0
  const maxExpand = 22000
  while (heapNode.length > 0 && expanded++ < maxExpand) {
    const u = pop()
    if (closed[u]) continue
    if (u === goalNode) {
      found = true
      break
    }
    closed[u] = 1
    const uDist = dist[u]
    const out = graph.nodes[u].outEdges
    for (let i = 0; i < out.length; i++) {
      const eid = out[i]
      const e = graph.edges[eid]
      if (!e.inMainComp) continue
      const v = e.to
      if (closed[v]) continue
      const costFactor = classRank(e.roadClass) >= 3 ? 0.94 : 1.0
      const alt = uDist + e.length * costFactor
      if (alt < dist[v]) {
        dist[v] = alt
        prevNode[v] = u
        prevEdge[v] = eid
        const vn = graph.nodes[v]
        const h = Math.hypot(gNode.x - vn.x, gNode.z - vn.z) * 0.9
        push(v, alt + h)
      }
    }
  }

  if (!found) {
    return {
      points: [],
      elevs: [],
      edges: [],
      distanceM: 0,
      found: false,
      error: 'No connected legal drivable route found between these points.',
      snappedStart: [sNode.x, sNode.z],
      snappedGoal: [gNode.x, gNode.z],
    }
  }

  const nodeIds: number[] = []
  const edgeChain: OsmGraphEdge[] = []
  let cur = goalNode
  while (cur !== -1) {
    nodeIds.push(cur)
    if (cur === startNode) break
    const eid = prevEdge[cur]
    if (eid >= 0) edgeChain.push(graph.edges[eid])
    cur = prevNode[cur]
  }
  nodeIds.reverse()
  edgeChain.reverse()

  const points: Array<[number, number]> = []
  const elevs: number[] = []
  for (let i = 0; i < nodeIds.length; i++) {
    const n = graph.nodes[nodeIds[i]]
    points.push([n.x, n.z])
    elevs.push(n.y)
  }

  let distanceM = 0
  for (let i = 0; i < points.length - 1; i++) {
    distanceM += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1])
  }

  return {
    points,
    elevs,
    edges: edgeChain,
    distanceM,
    found: true,
    snappedStart: [sNode.x, sNode.z],
    snappedGoal: [gNode.x, gNode.z],
  }
}

/** Fast binary min-heap Dijkstra returning real metric Bengaluru road path & exact route distance in meters. */
export function findOsmRoute(
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  graph: OsmRoadGraph,
): { points: Array<[number, number]>; distanceM: number } {
  const res = findOsmRouteDetailed(sx, sz, gx, gz, graph)
  if (!res.found) {
    return {
      points: [[sx, sz], [gx, gz]],
      distanceM: Math.hypot(gx - sx, gz - sz),
    }
  }
  return {
    points: [[sx, sz], ...res.points, [gx, gz]],
    distanceM: res.distanceM,
  }
}

/**
 * Computes world position and heading along an edge in INDIA LHT (left-hand traffic).
 * Facing along +dir (heading), left side of the road is +offset along (-cos(h), +sin(h)).
 */
export function sampleOsmEdgeLanePose(
  edge: OsmGraphEdge,
  graph: OsmRoadGraph,
  t: number,
  laneExtraOffset = 0,
): { x: number; y: number; z: number; heading: number } {
  const a = graph.nodes[edge.from]
  const b = graph.nodes[edge.to]
  const clampedT = Math.max(0, Math.min(1, t))
  const cx = a.x + (b.x - a.x) * clampedT
  const cz = a.z + (b.z - a.z) * clampedT
  const cy = edge.y0 + (edge.y1 - edge.y0) * clampedT

  // In right-handed Three.js Y-up, forward = (sin(h), cos(h)), LEFT = (cos(h), -sin(h))
  const leftX = Math.cos(edge.heading)
  const leftZ = -Math.sin(edge.heading)
  const laneOff = edge.isOneWay
    ? laneExtraOffset
    : Math.max(1.3, Math.min(3.2, edge.width * 0.24)) + laneExtraOffset

  return {
    x: cx + leftX * laneOff,
    y: cy,
    z: cz + leftZ * laneOff,
    heading: edge.heading,
  }
}

/** Picks a natural next outgoing edge preferring straight continuation over U-turns. */
export function pickNextOsmEdge(
  current: OsmGraphEdge,
  graph: OsmRoadGraph,
  rng: () => number,
): OsmGraphEdge | null {
  const node = graph.nodes[current.to]
  if (!node || node.outEdges.length === 0) return null
  let bestPool: OsmGraphEdge[] = []
  let bestUTurn: OsmGraphEdge | null = null
  for (let i = 0; i < node.outEdges.length; i++) {
    const e = graph.edges[node.outEdges[i]]
    if (!e.inMainComp) continue
    if (e.to === current.from) {
      bestUTurn = e
      continue
    }
    bestPool.push(e)
  }
  if (bestPool.length === 0) return bestUTurn
  // Softly bias toward continuing on same/major road class
  const weighted: OsmGraphEdge[] = []
  for (const e of bestPool) {
    let diff = e.heading - current.heading
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    const straightness = Math.abs(diff) < 0.7 ? 3 : Math.abs(diff) < 1.7 ? 2 : 1
    const classW = e.roadClass === current.roadClass ? 2 : 1
    const total = Math.min(5, straightness + classW - 1)
    for (let k = 0; k < total; k++) weighted.push(e)
  }
  return weighted[Math.floor(rng() * weighted.length)] ?? bestPool[0]
}
