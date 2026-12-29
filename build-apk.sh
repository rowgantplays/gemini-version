#!/usr/bin/env bash
set -euo pipefail
echo "=== Building Bengaluru Rickshaw Simulator Android APK ==="
npm install
npm run android:sync
cd android
chmod +x gradlew
./gradlew assembleRelease
echo ""
echo "DONE! Installable APK saved to:"
echo "  android/app/build/outputs/apk/release/app-release.apk"
