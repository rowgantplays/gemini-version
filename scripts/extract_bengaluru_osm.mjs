// Extracts REAL OpenStreetMap vector tiles for Bengaluru from OpenFreeMap
// (the exact tile source referenced in namma_traffic_open_bengaluru(1).html)
// Bounding box: 12.958, 77.584, 12.992, 77.626 | Center: [77.605, 12.975]
// Output: public/data/bengaluru_osm.json (1 unit = 1 real meter, +X = East, -Z = North)

import fs from 'node:fs'
import path from 'node:path'
import { PbfReader } from 'pbf'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'

const CENTER_LNG = 77.605
const CENTER_LAT = 12.975
const BBOX = {
  minLat: 12.958,
  minLng: 77.584,
  maxLat: 12.992,
  maxLng: 77.626,
}
const PAD_M = 40 // tiny continuity margin outside bbox

const METERS_PER_DEG = 111320
const COS_LAT = Math.cos((CENTER_LAT * Math.PI) / 180)

function lngLatToWorld(lng, lat) {
  const x = (lng - CENTER_LNG) * METERS_PER_DEG * COS_LAT
  const z = -(lat - CENTER_LAT) * METERS_PER_DEG
  return [x, z]
}

const HALF_W = ((BBOX.maxLng - BBOX.minLng) * 0.5) * METERS_PER_DEG * COS_LAT
const HALF_H = ((BBOX.maxLat - BBOX.minLat) * 0.5) * METERS_PER_DEG

function inWorldBounds(x, z, pad = PAD_M) {
  return Math.abs(x) <= HALF_W + pad && Math.abs(z) <= HALF_H + pad
}

function r1(v) {
  return Math.round(v * 10) / 10
}

function lng2tileX(lng, z) {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z))
}
function lat2tileY(lat, z) {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z))
}
function tileToLngLat(px, py, extent, tx, ty, z) {
  const n = Math.pow(2, z)
  const gx = tx + px / extent
  const gy = ty + py / extent
  const lng = (gx / n) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * gy) / n))) * 180) / Math.PI
  return [lng, lat]
}

function shoelaceArea(ring) {
  let a = 0
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]
    const q = ring[(i + 1) % ring.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return Math.abs(a) * 0.5
}

const DRIVABLE_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'minor',
  'service',
])

function roadWidthForClass(cls, isLink) {
  if (isLink) return 6.5
  switch (cls) {
    case 'motorway':
    case 'trunk':
      return 14.0
    case 'primary':
      return 11.5
    case 'secondary':
      return 9.2
    case 'tertiary':
      return 7.4
    case 'minor':
      return 5.8
    case 'service':
      return 4.2
    default:
      return 6.0
  }
}

function speedLimitForClass(cls) {
  switch (cls) {
    case 'motorway':
      return 80
    case 'trunk':
      return 65
    case 'primary':
      return 50
    case 'secondary':
      return 42
    case 'tertiary':
      return 35
    case 'minor':
      return 28
    case 'service':
      return 20
    default:
      return 30
  }
}

async function run() {
  console.log('Fetching OpenFreeMap TileJSON...')
  const tjRes = await fetch('https://tiles.openfreemap.org/planet')
  if (!tjRes.ok) throw new Error('OpenFreeMap TileJSON failed: ' + tjRes.status)
  const tj = await tjRes.json()
  const tpl = tj.tiles[0]
  const z = Math.min(14, tj.maxzoom || 14)

  const x0 = lng2tileX(BBOX.minLng, z)
  const x1 = lng2tileX(BBOX.maxLng, z)
  const y0 = lat2tileY(BBOX.maxLat, z)
  const y1 = lat2tileY(BBOX.minLat, z)
  console.log(`Zoom ${z} tiles: x=${x0}..${x1}, y=${y0}..${y1} (${(x1 - x0 + 1) * (y1 - y0 + 1)} tiles)`)
  console.log(`World dimensions: ${(HALF_W * 2).toFixed(1)}m E-W × ${(HALF_H * 2).toFixed(1)}m N-S`)

  const rawRoads = []
  const roadNames = []
  const rawBuildings = []
  const seenBldgKeys = new Set()
  const rawParks = []
  const seenParkKeys = new Set()
  const rawWater = []
  const seenWaterKeys = new Set()
  const rawPois = []
  const seenPoiKeys = new Set()

  const tilePromises = []
  for (let tx = x0; tx <= x1; tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      const url = tpl.replace('{z}', z).replace('{x}', tx).replace('{y}', ty)
      tilePromises.push(
        fetch(url)
          .then(async (r) => {
            if (!r.ok) throw new Error(`Tile ${z}/${tx}/${ty} HTTP ${r.status}`)
            const buf = new Uint8Array(await r.arrayBuffer())
            return { tx, ty, buf }
          }),
      )
    }
  }
  const tiles = await Promise.all(tilePromises)

  for (const { tx, ty, buf } of tiles) {
    const vt = new VectorTile(new PbfReader(buf))

    // 1. Transportation (real OSM roads, flyovers/bridges, oneways)
    const trans = vt.layers.transportation
    if (trans) {
      for (let i = 0; i < trans.length; i++) {
        const f = trans.feature(i)
        if (f.type !== 2) continue // LineString only
        const p = f.properties
        const cls = String(p.class || '')
        if (!DRIVABLE_CLASSES.has(cls)) continue
        // Skip underground tunnels for surface graph (keep bridges/flyovers!)
        if (p.brunnel === 'tunnel') continue
        // Skip tiny private parking aisles to keep road network clean and crisp
        if (cls === 'service' && (p.service === 'parking_aisle' || p.service === 'driveway')) continue
        const isLink = Number(p.ramp) === 1
        const isBridge = p.brunnel === 'bridge' || Number(p.layer || 0) >= 1
        const oneway = Number(p.oneway || 0) // 1 = forward, -1 = reverse, 0 = two-way
        const geoms = f.loadGeometry()
        for (const line of geoms) {
          if (line.length < 2) continue
          const pts = []
          let anyIn = false
          for (const gp of line) {
            const [lng, lat] = tileToLngLat(gp.x, gp.y, f.extent, tx, ty, z)
            const [wx, wz] = lngLatToWorld(lng, lat)
            if (inWorldBounds(wx, wz, 25)) anyIn = true
            pts.push([r1(wx), r1(wz)])
          }
          if (!anyIn) continue
          // Clip polyline to world bounds + small buffer by dropping far segments
          let seg = []
          const flush = () => {
            if (seg.length >= 2) {
              // Deduplicate consecutive identical points
              const clean = [seg[0]]
              for (let k = 1; k < seg.length; k++) {
                if (Math.hypot(seg[k][0] - clean[clean.length - 1][0], seg[k][1] - clean[clean.length - 1][1]) >= 1.2) {
                  clean.push(seg[k])
                }
              }
              if (clean.length >= 2) {
                rawRoads.push({
                  c: cls,
                  w: roadWidthForClass(cls, isLink),
                  s: speedLimitForClass(cls),
                  o: oneway,
                  b: isBridge ? 1 : 0,
                  l: Number(p.layer || 0),
                  pts: clean,
                })
              }
            }
            seg = []
          }
          for (const pt of pts) {
            if (inWorldBounds(pt[0], pt[1], 18)) {
              seg.push(pt)
            } else {
              if (seg.length > 0) {
                // Clamp edge point inside margin for clean ending
                const cx = Math.max(-(HALF_W + 18), Math.min(HALF_W + 18, pt[0]))
                const cz = Math.max(-(HALF_H + 18), Math.min(HALF_H + 18, pt[1]))
                seg.push([r1(cx), r1(cz)])
                flush()
              }
            }
          }
          flush()
        }
      }
    }

    // 2. Transportation names (real Bengaluru road names)
    const tnames = vt.layers.transportation_name
    if (tnames) {
      for (let i = 0; i < tnames.length; i++) {
        const f = tnames.feature(i)
        const name = String(f.properties['name:en'] || f.properties.name || '').trim()
        if (!name || name.length < 3) continue
        const cls = String(f.properties.class || '')
        if (!DRIVABLE_CLASSES.has(cls)) continue
        const geoms = f.loadGeometry()
        for (const line of geoms) {
          if (line.length === 0) continue
          const mid = line[Math.floor(line.length / 2)]
          const [lng, lat] = tileToLngLat(mid.x, mid.y, f.extent, tx, ty, z)
          const [wx, wz] = lngLatToWorld(lng, lat)
          if (inWorldBounds(wx, wz, 0)) {
            roadNames.push({ x: r1(wx), z: r1(wz), name, cls })
          }
        }
      }
    }

    // 3. Buildings — OpenFreeMap groups buildings into MultiPolygons by height!
    // Use classifyRings() so EVERY individual real Bengaluru building footprint is extracted!
    const bldgs = vt.layers.building
    if (bldgs) {
      for (let i = 0; i < bldgs.length; i++) {
        const f = bldgs.feature(i)
        if (f.type !== 3) continue
        const p = f.properties
        if (p.hide_3d === true) continue
        const rawH = Number(p.render_height || 0)
        const minH = Number(p.render_min_height || 0)
        const colour = p.colour ? String(p.colour) : ''
        const polygons = classifyRings(f.loadGeometry())
        for (const poly of polygons) {
          if (!poly.length) continue
          const ring = poly[0]
          if (ring.length < 4) continue
          const pts = []
          let cx = 0
          let cz = 0
          for (let k = 0; k < ring.length - 1; k++) {
            const [lng, lat] = tileToLngLat(ring[k].x, ring[k].y, f.extent, tx, ty, z)
            const [wx, wz] = lngLatToWorld(lng, lat)
            pts.push([r1(wx), r1(wz)])
            cx += wx
            cz += wz
          }
          if (pts.length < 3) continue
          cx /= pts.length
          cz /= pts.length
          if (!inWorldBounds(cx, cz, 0)) continue
          const area = shoelaceArea(pts)
          if (area < 24) continue // skip sub-24m² sheds/noise
          const dedupKey = `${Math.round(cx / 3)},${Math.round(cz / 3)}`
          if (seenBldgKeys.has(dedupKey)) continue
          seenBldgKeys.add(dedupKey)
          let h = rawH >= 4 ? Math.min(180, rawH) : 7 + (Math.abs(Math.round(cx * 3 + cz * 7)) % 5) * 3.0
          if (area > 450 && h < 14) h = 14 + (Math.abs(Math.round(cx + cz)) % 4) * 4.0
          if (area > 1200 && h < 20) h = 22 + (Math.abs(Math.round(cx * 2 - cz)) % 5) * 5.0
          if (h < minH + 3) h = Math.max(h, minH + 4)
          // Compute dominant edge orientation + OBB width/depth for fast instancing & collision
          let maxEdgeLen = 0
          let ang = 0
          for (let k = 0; k < pts.length; k++) {
            const a = pts[k]
            const b = pts[(k + 1) % pts.length]
            const el = Math.hypot(b[0] - a[0], b[1] - a[1])
            if (el > maxEdgeLen) {
              maxEdgeLen = el
              ang = Math.atan2(b[1] - a[1], b[0] - a[0])
            }
          }
          const cosA = Math.cos(-ang)
          const sinA = Math.sin(-ang)
          let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity
          for (const [px, pz] of pts) {
            const dx = px - cx
            const dz = pz - cz
            const u = dx * cosA - dz * sinA
            const v = dx * sinA + dz * cosA
            if (u < uMin) uMin = u
            if (u > uMax) uMax = u
            if (v < vMin) vMin = v
            if (v > vMax) vMax = v
          }
          const bw = Math.max(4, Math.min(180, uMax - uMin))
          const bd = Math.max(4, Math.min(180, vMax - vMin))
          rawBuildings.push([
            r1(cx),
            r1(cz),
            r1(bw),
            r1(bd),
            Math.round(ang * 100) / 100,
            r1(h),
            r1(minH),
            colour || '',
          ])
        }
      }
    }

    // 4. Parks & Landcover grass/wood/park polygons
    for (const layerName of ['park', 'landcover', 'landuse']) {
      const lyr = vt.layers[layerName]
      if (!lyr) continue
      for (let i = 0; i < lyr.length; i++) {
        const f = lyr.feature(i)
        if (f.type !== 3) continue
        const cls = String(f.properties.class || '')
        const isGreen =
          layerName === 'park' ||
          cls === 'grass' ||
          cls === 'wood' ||
          cls === 'park' ||
          cls === 'cemetery' ||
          cls === 'stadium' ||
          cls === 'pitch'
        if (!isGreen) continue
        const name = String(f.properties['name:en'] || f.properties.name || '')
        const polygons = classifyRings(f.loadGeometry())
        for (const poly of polygons) {
          if (!poly.length) continue
          const ring = poly[0]
          if (ring.length < 4) continue
          const pts = []
          let cx = 0, cz = 0
          for (let k = 0; k < ring.length - 1; k++) {
            const [lng, lat] = tileToLngLat(ring[k].x, ring[k].y, f.extent, tx, ty, z)
            const [wx, wz] = lngLatToWorld(lng, lat)
            pts.push([r1(wx), r1(wz)])
            cx += wx
            cz += wz
          }
          if (pts.length < 3) continue
          cx /= pts.length
          cz /= pts.length
          if (!inWorldBounds(cx, cz, 40)) continue
          const area = shoelaceArea(pts)
          if (area < 140) continue
          const key = `${Math.round(cx / 18)},${Math.round(cz / 18)},${Math.round(area / 400)}`
          if (seenParkKeys.has(key)) continue
          seenParkKeys.add(key)
          rawParks.push({ cls: cls || 'park', name, pts })
        }
      }
    }

    // 5. Real Water bodies (Ulsoor Lake, pools, ponds)
    const waterLyr = vt.layers.water
    if (waterLyr) {
      for (let i = 0; i < waterLyr.length; i++) {
        const f = waterLyr.feature(i)
        if (f.type !== 3) continue
        const cls = String(f.properties.class || 'lake')
        const polygons = classifyRings(f.loadGeometry())
        for (const poly of polygons) {
          if (!poly.length) continue
          const ring = poly[0]
          if (ring.length < 4) continue
          const pts = []
          let cx = 0, cz = 0
          for (let k = 0; k < ring.length - 1; k++) {
            const [lng, lat] = tileToLngLat(ring[k].x, ring[k].y, f.extent, tx, ty, z)
            const [wx, wz] = lngLatToWorld(lng, lat)
            pts.push([r1(wx), r1(wz)])
            cx += wx
            cz += wz
          }
          if (pts.length < 3) continue
          cx /= pts.length
          cz /= pts.length
          if (!inWorldBounds(cx, cz, 80)) continue
          const area = shoelaceArea(pts)
          if (area < 100) continue
          const key = `${Math.round(cx / 25)},${Math.round(cz / 25)},${Math.round(area / 500)}`
          if (seenWaterKeys.has(key)) continue
          seenWaterKeys.add(key)
          rawWater.push({ cls, pts })
        }
      }
    }

    // 6. Real POIs (restaurants, hospitals, colleges, fuel stations, shops, transit)
    const poiLyr = vt.layers.poi
    if (poiLyr) {
      for (let i = 0; i < poiLyr.length; i++) {
        const f = poiLyr.feature(i)
        if (f.type !== 1) continue
        const p = f.properties
        const name = String(p['name:en'] || p.name || '').trim()
        const cls = String(p.class || '')
        const sub = String(p.subclass || '')
        if (!name || name.length < 2) continue
        const interesting =
          /restaurant|cafe|fast_food|bakery|shop|grocery|mall|supermarket|hospital|clinic|pharmacy|fuel|college|university|school|bus|rail|metro|station|park|bank|hotel|atm|place_of_worship|police/.test(
            `${cls} ${sub}`,
          )
        if (!interesting) continue
        const geoms = f.loadGeometry()
        if (!geoms.length || !geoms[0].length) continue
        const pt = geoms[0][0]
        const [lng, lat] = tileToLngLat(pt.x, pt.y, f.extent, tx, ty, z)
        const [wx, wz] = lngLatToWorld(lng, lat)
        if (!inWorldBounds(wx, wz, -20)) continue
        const key = `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Math.round(wx / 120)}_${Math.round(wz / 120)}`
        if (seenPoiKeys.has(key)) continue
        seenPoiKeys.add(key)
        rawPois.push({
          x: r1(wx),
          z: r1(wz),
          name,
          cls: cls || sub,
          sub,
        })
      }
    }
  }

  // Deduplicate road segments generated along tile overlaps
  const dedupRoads = []
  const seenRoadSigs = new Set()
  for (const r of rawRoads) {
    const a = r.pts[0]
    const b = r.pts[r.pts.length - 1]
    const s1 = `${Math.round(a[0] / 3)},${Math.round(a[1] / 3)}_${Math.round(b[0] / 3)},${Math.round(b[1] / 3)}_${r.pts.length}_${r.c}`
    const s2 = `${Math.round(b[0] / 3)},${Math.round(b[1] / 3)}_${Math.round(a[0] / 3)},${Math.round(a[1] / 3)}_${r.pts.length}_${r.c}`
    if (seenRoadSigs.has(s1) || seenRoadSigs.has(s2)) continue
    seenRoadSigs.add(s1)
    // Attach nearest road name within 35m if available
    const mid = r.pts[Math.floor(r.pts.length / 2)]
    let bestName = ''
    let bestD = 42
    for (const rn of roadNames) {
      if (rn.cls !== r.c && !(rn.cls === 'primary' && r.c === 'trunk')) continue
      const d = Math.hypot(rn.x - mid[0], rn.z - mid[1])
      if (d < bestD) {
        bestD = d
        bestName = rn.name
      }
    }
    dedupRoads.push(bestName ? { ...r, n: bestName } : r)
  }

  // Build exact connectivity stats on extracted roads (snap tolerance 3.5m)
  const nodes = []
  const nodeMap = new Map()
  const CELL = 4
  function getNode(x, z) {
    const cx = Math.floor(x / CELL)
    const cz = Math.floor(z / CELL)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = nodeMap.get(`${cx + dx},${cz + dz}`)
        if (!list) continue
        for (const id of list) {
          if (Math.hypot(nodes[id].x - x, nodes[id].z - z) <= 3.5) return id
        }
      }
    }
    const id = nodes.length
    nodes.push({ id, x, z, adj: new Set() })
    const key = `${cx},${cz}`
    if (!nodeMap.has(key)) nodeMap.set(key, [])
    nodeMap.get(key).push(id)
    return id
  }

  let totalRoadLenM = 0
  let bridgeCount = 0
  let onewayCount = 0
  for (const r of dedupRoads) {
    if (r.b) bridgeCount++
    if (r.o !== 0) onewayCount++
    for (let k = 0; k < r.pts.length - 1; k++) {
      const a = r.pts[k]
      const b = r.pts[k + 1]
      totalRoadLenM += Math.hypot(b[0] - a[0], b[1] - a[1])
      const na = getNode(a[0], a[1])
      const nb = getNode(b[0], b[1])
      if (na !== nb) {
        nodes[na].adj.add(nb)
        nodes[nb].adj.add(na)
      }
    }
  }
  const intersections = nodes.filter((n) => n.adj.size >= 3).length
  // Largest connected component check
  const seenComp = new Uint8Array(nodes.length)
  let largestComp = 0
  for (let i = 0; i < nodes.length; i++) {
    if (seenComp[i] || nodes[i].adj.size === 0) continue
    let size = 0
    const q = [i]
    seenComp[i] = 1
    while (q.length) {
      const u = q.pop()
      size++
      for (const v of nodes[u].adj) {
        if (!seenComp[v]) { seenComp[v] = 1; q.push(v) }
      }
    }
    if (size > largestComp) largestComp = size
  }
  const activeNodes = nodes.filter((n) => n.adj.size > 0).length
  const connectedPct = activeNodes ? Math.round((largestComp / activeNodes) * 1000) / 10 : 0
  const majorNames = Array.from(new Set(dedupRoads.filter((r) => r.n && (r.c === 'primary' || r.c === 'secondary' || r.c === 'trunk')).map((r) => r.n))).slice(0, 20)

  const outDir = path.resolve('public/data')
  fs.mkdirSync(outDir, { recursive: true })
  const payload = {
    source: 'OpenFreeMap / OpenStreetMap (exact namma_traffic_open_bengaluru(1).html bbox)',
    tileVersion: tj.tiles[0],
    extractedAt: new Date().toISOString(),
    center: [CENTER_LNG, CENTER_LAT],
    bbox: BBOX,
    worldWidthM: Math.round(HALF_W * 2),
    worldDepthM: Math.round(HALF_H * 2),
    stats: {
      roads: dedupRoads.length,
      totalRoadKm: Math.round((totalRoadLenM / 1000) * 100) / 100,
      bridges: bridgeCount,
      onewayRoads: onewayCount,
      intersections,
      connectedPct,
      buildings: rawBuildings.length,
      parks: rawParks.length,
      waterBodies: rawWater.length,
      pois: rawPois.length,
      sampleMajorRoads: majorNames,
    },
    roads: dedupRoads,
    buildings: rawBuildings,
    parks: rawParks,
    water: rawWater,
    pois: rawPois,
  }
  const outPath = path.join(outDir, 'bengaluru_osm.json')
  fs.writeFileSync(outPath, JSON.stringify(payload))
  const sizeMB = (fs.statSync(outPath).size / 1048576).toFixed(2)
  console.log('\n=== REAL BENGALURU OSM EXTRACTION REPORT ===')
  console.log('Output:', outPath, `(${sizeMB} MB raw)`)
  console.log(JSON.stringify(payload.stats, null, 2))
  console.log('Sample POIs:', rawPois.slice(0, 12).map((p) => `${p.name} (${p.cls}/${p.sub})`).join(' | '))
}

run().catch((e) => {
  console.error('EXTRACTION FAILED:', e)
  process.exit(1)
})
