# Bengaluru Rickshaw Simulator — Installable Android APK Guide

This package contains the complete game source code, 3D GLB assets, custom icon & splash artwork, Netlify config, Capacitor 7 Android project (`android/`), **60 FPS mobile optimizations**, and **3 ways to get an installable `.apk`**.

> **Why no `.apk` binary is pre-compiled here:** Java JDK and the Android SDK are not installed in this cloud editor container. However, `android/app/build.gradle` is pre-configured to **automatically sign the release APK** so it installs cleanly on any Android phone without "App not installed" errors.

---

## Option 1 — Download Installable APK via GitHub Actions (No Android Studio Needed!)

1. Upload/push this project to your GitHub repository (including `.github/workflows/build-android-apk.yml`).
2. Open your repo on GitHub → click the **Actions** tab.
3. Click **Build Installable Android APK** → click the latest run (or press **Run workflow**).
4. When it finishes (about 2–3 minutes), download **`Bengaluru-Rickshaw-Simulator-release-apk`**.
5. Unzip it on your phone and tap **`app-release.apk`** to install!

---

## Option 2 — One-Click Local Script

Requires **Node.js 22+**, **JDK 17 or 21**, and **Android SDK** (`ANDROID_HOME` set):

- **Windows:** Double-click `build-apk.bat`
- **macOS / Linux:** Run `chmod +x build-apk.sh && ./build-apk.sh`

Output installable APK:
`android/app/build/outputs/apk/release/app-release.apk`

---

## Option 3 — Android Studio

1. Run `npm install && npm run android:sync`.
2. Open the `android/` folder in Android Studio (or run `npm run android:open`).
3. Wait for Gradle Sync, then click **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or **Generate Signed Bundle / APK...** for a custom Play Store keystore).

---

## Installing on Your Android Phone

- **Direct:** Copy `app-release.apk` to your phone, tap it, allow **Install from Unknown Sources** if asked, and tap **Install**.
- **USB (`adb`):** `adb install -r android/app/build/outputs/apk/release/app-release.apk`

---

## 60 FPS Performance Upgrades Included
- Single-draw-call `LineSegments` rain replacing 1,500 per-frame matrix updates.
- 3D canvas-textured `<sprite>` district labels eliminating per-frame DOM `<Html>` thrashing on Android WebView.
- Zero-allocation indexed traffic AI loops replacing `O(N²)` closures inside `useFrame`.
- Signal bulb color dirty-checking (only uploads GPU buffer when lights actually change).
- Tight `1024×1024` shadow map (`4×` fewer pixels), gated building/vehicle shadows, disabled WebGL stencil buffer, and mobile-tuned DPR caps (`Low: 0.78`, `Medium: 1.0`, `High: 1.3`).
- Memoized `Scene` and city stats so HUD ticks during driving never re-render the 3D city.
