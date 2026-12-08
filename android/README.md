# Care Compass — Native Android App

Native Jetpack Compose + MapLibre GL Android app for **Care Compass** (Agents for Impact 2026, Challenge 5).

## Features
- **Interactive Choropleth Map (MapLibre Native)**: Renders all 347 Bronx and 326 Fulton County census tracts natively over Public Domain USGS Topo (or OpenStreetMap) tiles — zero API key required.
- **6 Resolution-Aware Metrics**: Uninsured (18–64), Lack Reliable Transport, Mobility Difficulty, Bronx ADA Subway Gap, Safety-Net Clinic Distance, and the 12 km PM2.5 Grid Resolution Trap (with warning banner).
- **Interactive Map Layers & Tract Inspector**: Toggle Bronx ADA vs. stairs-only MTA subways and federal care sites (FQHCs / HRSA / Hospitals). Tap any tract to inspect metrics, manually assign Day 1–4 stops, or re-run the 3-agent planner around that area.
- **Full Care Compass Workflow**: Dedicated **Schedule**, **Equity Audit** (isolated demographic parity bars + resolution caveats), **Bilingual Flyers (EN/ES)** with native Copy & Share Sheet, and **3-Agent Streaming Chat** with native Android voice input.
- **Live Backend + Offline Fallback**: Works standalone anywhere on your Pixel using bundled BigQuery snapshots (`assets/bronx_snapshot.json`, `assets/fulton_snapshot.json`), or connects live to `/api/map-data` and `/api/chat/stream` over USB (`adb reverse`) or Cloud Run.

## Build & Install on Pixel

1. Connect your Pixel via USB with **USB debugging** enabled (Developer Options).
2. Build the debug APK:
   ```powershell
   cd android
   .\gradlew.bat assembleDebug
   ```
3. Install & launch on your Pixel:
   ```powershell
   android run --apks=app\build\outputs\apk\debug\app-debug.apk
   ```
   (or with `adb`: `adb install -r app\build\outputs\apk\debug\app-debug.apk`)
4. The app defaults to the live Cloud Run backend (`https://ui-r3e6hsawkq-ue.a.run.app`) so it works untethered over Wi-Fi or 5G. Optional — to point your Pixel at a local Next.js server over USB instead:
   ```powershell
   adb reverse tcp:3000 tcp:3000
   ```
   Then tap the gear icon (top-right on Map) and choose **Pixel USB (127.0.0.1:3000)**.
