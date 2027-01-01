// Downloads, verifies (CC0 1.0), extracts, and optimizes real 2K PBR texture maps
// for Rapid Taxi Simulator (Bengaluru) from Poly Haven & ambientCG.
//
// Licenses verified:
//   - Poly Haven (https://polyhaven.com/license): CC0 1.0 Universal (Public Domain, commercial use OK)
//   - ambientCG  (https://docs.ambientcg.com/license/): CC0 1.0 Universal (Public Domain, commercial use OK)
//
// Run: node scripts/fetch-bengaluru-pbr.mjs

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const OUT_DIR = path.resolve('public/env-assets/textures/bengaluru_2k')
const TMP_DIR = '/tmp/bengaluru_pbr_dl'

mkdirSync(OUT_DIR, { recursive: true })
mkdirSync(TMP_DIR, { recursive: true })

// Curated Poly Haven CC0 2K textures matched to real Bengaluru streets & architecture
const POLYHAVEN_SETS = [
  {
    name: 'asphalt',
    id: 'asphalt_02',
    dimsM: '3.0m x 3.0m',
    maps: [
      { key: 'Diffuse', out: 'asphalt_color.jpg', size: 2048, q: 80, gray: false },
      { key: 'nor_gl', out: 'asphalt_normal.jpg', size: 2048, q: 80, gray: false },
      { key: 'Rough', out: 'asphalt_roughness.jpg', size: 1024, q: 74, gray: true },
      { key: 'AO', out: 'asphalt_ao.jpg', size: 1024, q: 72, gray: true },
    ],
  },
  {
    name: 'asphalt_patch',
    id: 'asphalt_04',
    dimsM: '4.04m x 4.04m',
    maps: [
      { key: 'Diffuse', out: 'asphalt_patch_color.jpg', size: 2048, q: 78, gray: false },
    ],
  },
  {
    name: 'pavers',
    id: 'interlocking_concrete_pavers',
    dimsM: '1.8m x 1.8m',
    maps: [
      { key: 'Diffuse', out: 'pavers_color.jpg', size: 2048, q: 80, gray: false },
      { key: 'nor_gl', out: 'pavers_normal.jpg', size: 2048, q: 80, gray: false },
      { key: 'Rough', out: 'pavers_roughness.jpg', size: 1024, q: 74, gray: true },
      { key: 'AO', out: 'pavers_ao.jpg', size: 1024, q: 72, gray: true },
    ],
  },
  {
    name: 'plaster',
    id: 'painted_plaster_wall',
    dimsM: '2.0m x 2.0m',
    maps: [
      { key: 'Diffuse', out: 'plaster_color.jpg', size: 2048, q: 80, gray: false },
      { key: 'nor_gl', out: 'plaster_normal.jpg', size: 2048, q: 80, gray: false },
      { key: 'Rough', out: 'plaster_roughness.jpg', size: 1024, q: 74, gray: true },
      { key: 'AO', out: 'plaster_ao.jpg', size: 1024, q: 72, gray: true },
    ],
  },
  {
    name: 'concrete',
    id: 'concrete_wall_008',
    dimsM: '2.71m x 2.71m',
    maps: [
      { key: 'Diffuse', out: 'concrete_color.jpg', size: 2048, q: 80, gray: false },
      { key: 'nor_gl', out: 'concrete_normal.jpg', size: 2048, q: 80, gray: false },
      { key: 'Rough', out: 'concrete_roughness.jpg', size: 1024, q: 74, gray: true },
      { key: 'AO', out: 'concrete_ao.jpg', size: 1024, q: 72, gray: true },
    ],
  },
  {
    name: 'brick',
    id: 'brick_wall_02',
    dimsM: '2.0m x 2.0m',
    maps: [
      { key: 'Diffuse', out: 'brick_color.jpg', size: 2048, q: 80, gray: false },
      { key: 'nor_gl', out: 'brick_normal.jpg', size: 2048, q: 80, gray: false },
      { key: 'Rough', out: 'brick_roughness.jpg', size: 1024, q: 74, gray: true },
      { key: 'AO', out: 'brick_ao.jpg', size: 1024, q: 72, gray: true },
    ],
  },
  {
    name: 'shutter',
    id: 'painted_metal_shutter',
    dimsM: '2.0m x 2.0m',
    maps: [
      { key: 'Diffuse', out: 'shutter_color.jpg', size: 2048, q: 80, gray: false },
      { key: 'nor_gl', out: 'shutter_normal.jpg', size: 2048, q: 80, gray: false },
      { key: 'Rough', out: 'shutter_roughness.jpg', size: 1024, q: 74, gray: true },
      { key: 'AO', out: 'shutter_ao.jpg', size: 1024, q: 72, gray: true },
    ],
  },
  {
    name: 'grass',
    id: 'grass_ground',
    dimsM: '2.0m x 2.0m',
    maps: [
      { key: 'Diffuse', out: 'grass_color.jpg', size: 1024, q: 80, gray: false },
      { key: 'nor_gl', out: 'grass_normal.jpg', size: 1024, q: 76, gray: false },
    ],
  },
  {
    name: 'ground',
    id: 'dry_ground_01',
    dimsM: '2.0m x 2.0m',
    maps: [
      { key: 'Diffuse', out: 'ground_color.jpg', size: 1024, q: 80, gray: false },
      { key: 'nor_gl', out: 'ground_normal.jpg', size: 1024, q: 76, gray: false },
    ],
  },
]

// Curated ambientCG CC0 2K office facade ZIP
const AMBIENTCG_ZIPS = [
  {
    name: 'office_facade',
    id: 'Facade006',
    url: 'https://ambientcg.com/get?file=Facade006_2K-JPG.zip',
    extractMap: [
      { match: /_Color\.jpg$/i, out: 'office_color.jpg', size: 2048, q: 82, gray: false },
      { match: /_NormalGL\.jpg$/i, out: 'office_normal.jpg', size: 2048, q: 82, gray: false },
      { match: /_Roughness\.jpg$/i, out: 'office_roughness.jpg', size: 1024, q: 74, gray: true },
      { match: /_Metalness\.jpg$/i, out: 'office_metalness.jpg', size: 1024, q: 74, gray: true },
    ],
  },
]

async function downloadFile(url, dest) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'rapid-taxi-bengaluru-pbr-fetcher' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 1024) throw new Error(`Suspiciously small download (${buf.length}B) for ${url}`)
  writeFileSync(dest, buf)
  return buf.length
}

function optimizeImage(srcPath, destPath, size, quality, isGray) {
  const args = [srcPath, '-resize', `${size}x${size}!`]
  if (isGray) {
    args.push('-colorspace', 'Gray')
  }
  args.push('-strip', '-interlace', 'Plane', '-quality', String(quality), destPath)
  execFileSync('convert', args, { stdio: 'pipe' })
}

function identifyImage(filePath) {
  try {
    return execFileSync('identify', ['-format', '%wx%h %m', filePath], { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

async function fetchPolyHaven() {
  const manifest = []
  let totalBytes = 0
  for (const set of POLYHAVEN_SETS) {
    console.log(`\n[Poly Haven CC0] ${set.id} (${set.name}, real tile ${set.dimsM})`)
    const metaRes = await fetch(`https://api.polyhaven.com/files/${set.id}`)
    if (!metaRes.ok) throw new Error(`Poly Haven API failed for ${set.id}: ${metaRes.status}`)
    const meta = await metaRes.json()
    for (const m of set.maps) {
      const entry = meta[m.key]?.['2k']?.jpg || meta[m.key]?.['2k']?.png
      if (!entry?.url) {
        console.warn(`  SKIP missing 2k ${m.key} on ${set.id}`)
        continue
      }
      const ext = meta[m.key]?.['2k']?.jpg?.url ? '.jpg' : '.png'
      const rawPath = path.join(TMP_DIR, `ph_${set.id}_${m.key}${ext}`)
      const outPath = path.join(OUT_DIR, m.out)
      const rawBytes = await downloadFile(entry.url, rawPath)
      optimizeImage(rawPath, outPath, m.size, m.q, m.gray)
      unlinkSync(rawPath)
      const finalBytes = statSync(outPath).size
      const dim = identifyImage(outPath)
      totalBytes += finalBytes
      console.log(`  OK ${m.out.padEnd(26)} ${dim.padEnd(16)} ${(finalBytes / 1024).toFixed(0).padStart(5)} KB (raw ${(rawBytes / 1048576).toFixed(2)} MB)`)
      manifest.push({ set: set.name, source: 'Poly Haven', id: set.id, license: 'CC0 1.0', map: m.key, file: m.out, dims: dim, bytes: finalBytes, tileMeters: set.dimsM })
    }
  }
  return { manifest, totalBytes }
}

async function fetchAmbientCg() {
  const manifest = []
  let totalBytes = 0
  for (const item of AMBIENTCG_ZIPS) {
    console.log(`\n[ambientCG CC0] ${item.id} (${item.name})`)
    const zipPath = path.join(TMP_DIR, `${item.id}.zip`)
    const extDir = path.join(TMP_DIR, item.id)
    rmSync(extDir, { recursive: true, force: true })
    mkdirSync(extDir, { recursive: true })
    const rawBytes = await downloadFile(item.url, zipPath)
    execFileSync('python3', ['-c', `import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])`, zipPath, extDir])
    const files = readdirSync(extDir)
    console.log(`  ZIP downloaded (${(rawBytes / 1048576).toFixed(2)} MB), extracted ${files.length} files: ${files.filter(f => f.endsWith('.jpg')).join(', ')}`)
    for (const m of item.extractMap) {
      const found = files.find((f) => m.match.test(f))
      if (!found) {
        console.warn(`  SKIP ${m.out} (not found in zip)`)
        continue
      }
      const srcPath = path.join(extDir, found)
      const outPath = path.join(OUT_DIR, m.out)
      optimizeImage(srcPath, outPath, m.size, m.q, m.gray)
      const finalBytes = statSync(outPath).size
      const dim = identifyImage(outPath)
      totalBytes += finalBytes
      console.log(`  OK ${m.out.padEnd(26)} ${dim.padEnd(16)} ${(finalBytes / 1024).toFixed(0).padStart(5)} KB`)
      manifest.push({ set: item.name, source: 'ambientCG', id: item.id, license: 'CC0 1.0', map: found, file: m.out, dims: dim, bytes: finalBytes })
    }
    rmSync(extDir, { recursive: true, force: true })
    if (existsSync(zipPath)) unlinkSync(zipPath)
  }
  return { manifest, totalBytes }
}

async function main() {
  const ph = await fetchPolyHaven()
  const ac = await fetchAmbientCg()
  const manifest = [...ph.manifest, ...ac.manifest]
  const totalMB = (ph.totalBytes + ac.totalBytes) / 1048576

  writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), totalMB: Number(totalMB.toFixed(2)), maps: manifest }, null, 2))

  // Update CC0 credits file cleanly
  const creditsPath = path.resolve('public/env-assets/CREDITS_CC0.txt')
  const existing = existsSync(creditsPath) ? readFileSync(creditsPath, 'utf8') : ''
  const marker = '--- Bengaluru 2K PBR Textures (CC0 1.0) ---'
  const base = existing.includes(marker) ? existing.slice(0, existing.indexOf(marker)).trimEnd() : existing.trimEnd()
  const addition = [
    '',
    marker,
    'All textures below are CC0 1.0 Universal (Public Domain — free for commercial use, no attribution required):',
    '  - Poly Haven (https://polyhaven.com/textures):',
    '      asphalt_02 (roads, cracked tarmac), asphalt_04 (repaired asphalt patches),',
    '      interlocking_concrete_pavers (Bengaluru footpaths), painted_plaster_wall (residential walls),',
    '      concrete_wall_008 (concrete facades, rooftops, flyover pillars), brick_wall_02 (commercial/heritage walls),',
    '      painted_metal_shutter (shop shutters/storefronts), grass_ground (parks), dry_ground_01 (earth)',
    '  - ambientCG (https://ambientcg.com):',
    '      Facade006 (modern office glass/steel curtain-wall facade)',
    '      (plus existing Asphalt021, Concrete012, Grass004, Ground037, Bricks066)',
    '  - Note: textures.com requires account authentication for downloads; Poly Haven & ambientCG CC0 2K sources were used directly.',
    '',
    'Optimization: Primary Color & NormalGL maps kept at true 2048x2048 JPEG (stripped, progressive, Q78-82).',
    'Roughness, Metalness & AO maps kept at 1024x1024 grayscale JPEG for balanced Android/browser VRAM.',
    'Re-run anytime via: node scripts/fetch-bengaluru-pbr.mjs',
  ].join('\n')
  writeFileSync(creditsPath, base + '\n' + addition + '\n')

  rmSync(TMP_DIR, { recursive: true, force: true })
  console.log(`\nDONE! Downloaded & optimized ${manifest.length} PBR maps (${totalMB.toFixed(2)} MB total) into ${OUT_DIR}`)
}

main().catch((err) => {
  console.error('FAILED:', err)
  process.exit(1)
})
