# Bengaluru / Karnataka Open World Simulator — Deployment Guide

Complete instructions for running, building, and deploying both the **Web app** (Vite + React + Three.js) and the **Android APK** (Capacitor 7).

---

## 1. Prerequisites

- **Node.js**: `>= 22.12.0` (recommended LTS 22.x)
- **npm**: bundled with Node.js
- **Android APK builds only**:
  - **Android Studio** (Koala / Ladybug / Meerkat or newer)
  - **JDK 17 or 21** (Android Studio bundles JBR)
  - **Android SDK** (API 35 / Build-Tools 35.x)

> **Note:** Keep `@capacitor/cli` on `7.x` (do not upgrade to v9 on Node 22.12).

---

## 2. Quick Start (Web Development)

```bash
npm install
npm run dev
```

The dev server starts on **http://localhost:3000** (`0.0.0.0:3000`).

### Optional Supabase Cloud Sync
Player login, profiles, cloud saves, and transport company sync use Supabase Auth + RLS:

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your Supabase project values:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
   ```
3. Run the SQL schema/RLS migrations inside `supabase/` (see `SUPABASE_SETUP.md`).

Without `.env`, the simulator still runs in **Guest / Local mode** with local progress saving.

---

## 3. Production Web Build & Hosting

```bash
npm run build
```

This runs TypeScript type-checking (`tsc --noEmit`) followed by `vite build`, outputting the static production bundle to **`dist/`**.

### Preview Locally
```bash
npm run preview
```

### Deploy to Netlify
This project includes `netlify.toml`. Connect your repository in Netlify or deploy with CLI:
- **Build command:** `npm run build`
- **Publish directory:** `dist`
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Netlify **Site settings → Environment variables** if using cloud login.

### Deploy to Vercel / Static Host
- **Build command:** `npm run build`
- **Output directory:** `dist`
- Configure SPA fallback to `index.html`.

---

## 4. Build & Deploy Android APK (Capacitor 7)

All Android project files live in `android/`.

### Option A — One-command sync + Android Studio
```bash
npm install
npm run android:sync
npm run android:open
```
In Android Studio:
1. Wait for Gradle sync to finish.
2. Go to **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`.

For a **Release APK / AAB** (Play Store):
1. Go to **Build → Generate Signed Bundle / APK...**.
2. Choose **Android App Bundle** (`.aab`) or **APK**.
3. Create/select your keystore and complete signing.

### Option B — Helper Scripts
- **Linux / macOS:** `./build-apk.sh`
- **Windows:** `build-apk.bat`

### Option C — Manual Gradle CLI
```bash
npm run android:sync
cd android
./gradlew assembleDebug
```

---

## 5. Graphics Presets & Performance Tips

The simulator includes **Low / Medium / High / Ultra** graphics presets accessible in **Settings** (main menu, pause menu, and City Builder):

- **Low:** Ideal for Intel i3 + 16 GB RAM laptops and entry-level phones (reduced shadows, particles, and DPR).
- **Medium:** Balanced quality for everyday mobile devices.
- **High:** Full reflections, wet roads, clouds, and richer environment density.
- **Ultra:** Maximum shadow quality, reflections, and visual richness for Snapdragon 8 Gen-class devices and gaming PCs.

### Free Ride Mode
Every vehicle in the catalog (auto rickshaw, scooter, motorcycle, hatchback, classic taxi, executive prime, city bus, highway sleeper coach) is **free to drive in Free Ride** via:
- Main Menu → **Free Ride (All Free)**
- Driving Jobs → **Free Ride — Pick ANY Vehicle Free**
- Showroom → **Free Ride (Free)** on any vehicle
- City Builder → **Drive → Free Ride (All Free)**

Career ownership, purchases, paint, repairs, and upgrades remain preserved for Taxi, Auto, Bike Taxi, and Bus jobs.

---

## 6. Key Project Structure

- `App.tsx` — Main app shell, menus, HUD, Free Ride picker, Pause & Settings
- `Scene.tsx` — R3F 3D scene, lighting, shadows, traffic, and world integration
- `kit.ts` — PBR vehicle & building material pipeline (paint, glass, chrome, lights, rubber)
- `world.tsx` — Time-of-day lighting, layered clouds, shadows, and sky atmosphere
- `ExpandedWorld.tsx` — Ring highway, flyover, tunnel, and Nandi Hills road
- `KarnatakaWorld.tsx` — All 31 Karnataka districts, Western Ghats, Arabian Sea
- `KarnatakaRivers.tsx` — 3 winding 3D rivers (Vrishabhavathi, Kaveri, Sharavathi)
- `BuiltPlots.tsx` — SimCity-style civic/infrastructure buildings & wind turbines
- `drive.tsx` — Vehicle physics, FPP/TPP/360°/Cinematic cameras, twin headlights, road shake
- `FppCockpit.tsx` — First-person interior dashboard, animated steering/hands, mirrors
- `Showroom.tsx` — Offline procedural PBR turntable showroom with Free Ride launch
- `audio.ts` — Positional 3D vehicle engine, horn, indicator, and road audio
- `mobileControls.tsx` — Touch controls, camera cycle (`FPP`/`TPP`/`360°`/`CIN`), HUD
- `android/` — Capacitor 7 Android native project
- `supabase/` — Database schema and Row Level Security policies
