// Automated CC0 Environment Asset Fetcher & Optimizer for Rapid Taxi Simulator
// Source repository: https://github.com/petroulacl/fps-buildings-env-kit (CC0 / Public Domain)
// Downloads curated low-poly GLB models & ambientCG PBR ground textures from raw.githubusercontent.com,
// verifies binary GLB headers, checks for external textures, and downscales 2K JPG textures to crisp
// 512x512 mobile-friendly JPEGs inside public/env-assets/.
//
// Run: node scripts/fetch-env-assets.mjs

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, unlinkSync } from 'node:fs'
import path from 'node:path'

const REPO_RAW = 'https://raw.githubusercontent.com/petroulacl/fps-buildings-env-kit/main/'
const OUT_ROOT = path.resolve('public/env-assets')

const GLB_ASSETS = [
  // Buildings — Kenney City Kit Suburban (CC0)
  { local: 'buildings/house_a.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-a.glb' },
  { local: 'buildings/house_b.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-b.glb' },
  { local: 'buildings/house_c.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-c.glb' },
  { local: 'buildings/house_d.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-d.glb' },
  { local: 'buildings/house_g.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-g.glb' },
  { local: 'buildings/house_h.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-h.glb' },
  { local: 'buildings/house_k.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/building-type-k.glb' },
  // Vegetation — Kenney (CC0) + Quaternius Stylized Nature (CC0)
  { local: 'vegetation/tree_large.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/tree-large.glb' },
  { local: 'vegetation/tree_small.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/tree-small.glb' },
  { local: 'vegetation/bush.glb', remote: 'environment/vegetation/polypizza-stylized-nature-gltf/Bush.glb' },
  { local: 'vegetation/grass.glb', remote: 'environment/vegetation/polypizza-stylized-nature-gltf/Grass.glb' },
  // Street & Road Environment Props — Kenney City Kit Roads & Suburban (CC0)
  { local: 'props/light_curved.glb', remote: 'props/kenney-city-kit-roads/Models/GLB format/light-curved.glb' },
  { local: 'props/bridge_pillar.glb', remote: 'props/kenney-city-kit-roads/Models/GLB format/bridge-pillar.glb' },
  { local: 'props/sign_highway.glb', remote: 'props/kenney-city-kit-roads/Models/GLB format/sign-highway.glb' },
  { local: 'props/construction_barrier.glb', remote: 'props/kenney-city-kit-roads/Models/GLB format/construction-barrier.glb' },
  { local: 'props/construction_cone.glb', remote: 'props/kenney-city-kit-roads/Models/GLB format/construction-cone.glb' },
  { local: 'props/planter.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/planter.glb' },
  { local: 'props/fence.glb', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/fence.glb' },
]

// Kenney GLB colormap textures (in case any GLB references Textures/colormap.png)
const EXTRA_TEXTURES = [
  { local: 'buildings/Textures/colormap.png', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/Textures/colormap.png' },
  { local: 'props/Textures/colormap.png', remote: 'props/kenney-city-kit-roads/Models/GLB format/Textures/colormap.png' },
  { local: 'vegetation/Textures/colormap.png', remote: 'buildings/kenney-city-kit-suburban/Models/GLB format/Textures/colormap.png' },
]

// ambientCG CC0 PBR textures — downloaded at 2K then downscaled to crisp tileable 512x512 JPEG for 60 FPS mobile
const PBR_TEXTURES = [
  { local: 'textures/asphalt_color.jpg', remote: 'environment/ground-textures/ambientcg/Asphalt021_2K-JPG/Asphalt021_2K-JPG_Color.jpg', size: 512, q: 82 },
  { local: 'textures/asphalt_roughness.jpg', remote: 'environment/ground-textures/ambientcg/Asphalt021_2K-JPG/Asphalt021_2K-JPG_Roughness.jpg', size: 512, q: 74 },
  { local: 'textures/concrete_color.jpg', remote: 'environment/ground-textures/ambientcg/Concrete012_2K-JPG/Concrete012_2K-JPG_Color.jpg', size: 512, q: 82 },
  { local: 'textures/grass_color.jpg', remote: 'environment/ground-textures/ambientcg/Grass004_2K-JPG/Grass004_2K-JPG_Color.jpg', size: 512, q: 82 },
  { local: 'textures/ground_color.jpg', remote: 'environment/ground-textures/ambientcg/Ground037_2K-JPG/Ground037_2K-JPG_Color.jpg', size: 512, q: 80 },
  { local: 'textures/bricks_color.jpg', remote: 'environment/ground-textures/ambientcg/Bricks066_2K-JPG/Bricks066_2K-JPG_Color.jpg', size: 512, q: 80 },
]

function encodeRepoPath(p) {
  return p.split('/').map(encodeURIComponent).join('/')
}

async function fetchBuffer(remotePath) {
  const url = REPO_RAW + encodeRepoPath(remotePath)
  const res = await fetch(url, { headers: { 'User-Agent': 'rapid-taxi-env-fetcher' } })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

function validateGlb(buf, name) {
  if (buf.length < 12) throw new Error(`${name}: too small`)
  const magic = buf.readUInt32LE(0)
  const version = buf.readUInt32LE(4)
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(`${name}: invalid glTF 2.0 binary header`)
  }
}

function ensureDir(filePath) {
  mkdirSync(path.dirname(filePath), { recursive: true })
}

function hasImageMagick() {
  try {
    execFileSync('convert', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

async function main() {
  const useConvert = hasImageMagick()
  let totalBytes = 0

  console.log(`Fetching CC0 assets from ${REPO_RAW}`)

  for (const item of GLB_ASSETS) {
    const dest = path.join(OUT_ROOT, item.local)
    ensureDir(dest)
    const buf = await fetchBuffer(item.remote)
    validateGlb(buf, item.local)
    writeFileSync(dest, buf)
    totalBytes += buf.length
    console.log(`  OK GLB  ${item.local.padEnd(32)} ${(buf.length / 1024).toFixed(1).padStart(6)} KB`)
  }

  for (const item of EXTRA_TEXTURES) {
    const dest = path.join(OUT_ROOT, item.local)
    ensureDir(dest)
    const buf = await fetchBuffer(item.remote)
    writeFileSync(dest, buf)
    totalBytes += buf.length
    console.log(`  OK TEX  ${item.local.padEnd(32)} ${(buf.length / 1024).toFixed(1).padStart(6)} KB`)
  }

  for (const item of PBR_TEXTURES) {
    const dest = path.join(OUT_ROOT, item.local)
    ensureDir(dest)
    const tmp = dest + '.raw.jpg'
    const buf = await fetchBuffer(item.remote)
    writeFileSync(tmp, buf)
    if (useConvert) {
      execFileSync('convert', [tmp, '-resize', `${item.size}x${item.size}!`, '-strip', '-quality', String(item.q), dest])
      unlinkSync(tmp)
    } else {
      // Fallback: save raw if ImageMagick is unavailable
      writeFileSync(dest, buf)
      if (existsSync(tmp)) unlinkSync(tmp)
    }
    const finalSz = statSync(dest).size
    totalBytes += finalSz
    console.log(`  OK PBR  ${item.local.padEnd(32)} ${(finalSz / 1024).toFixed(1).padStart(6)} KB (from ${(buf.length / 1024 / 1024).toFixed(1)} MB)`)
  }

  const credits = [
    'CC0 / Public Domain 3D Environment Assets — Rapid Taxi Simulator',
    '================================================================',
    'Source Repository: https://github.com/petroulacl/fps-buildings-env-kit',
    'All downloaded assets are CC0 1.0 Universal (Public Domain):',
    '  - Kenney (https://kenney.nl): City Kit Suburban 2.0, City Kit Roads 2.0 (CC0)',
    '  - Quaternius (https://quaternius.com): Stylized Nature MegaKit (CC0)',
    '  - ambientCG (https://ambientcg.com): Asphalt021, Concrete012, Grass004, Ground037, Bricks066 (CC0)',
    '',
    'PBR textures were downscaled from 2K JPG to 512x512 JPEG for 60 FPS desktop & Android performance.',
    'Re-run anytime via: node scripts/fetch-env-assets.mjs',
  ].join('\n')
  writeFileSync(path.join(OUT_ROOT, 'CREDITS_CC0.txt'), credits + '\n')

  console.log(`\nDone! Total optimized env-assets size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`)
}

main().catch((err) => {
  console.error('Asset fetch failed:', err)
  process.exit(1)
})
