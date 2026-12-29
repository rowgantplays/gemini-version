@echo off
echo === Building Bengaluru Rickshaw Simulator Android APK ===
call npm install
if errorlevel 1 exit /b 1
call npm run android:sync
if errorlevel 1 exit /b 1
cd android
call gradlew.bat assembleRelease
if errorlevel 1 exit /b 1
echo.
echo DONE! Installable APK saved to:
echo   android\app\build\outputs\apk\release\app-release.apk
pause
