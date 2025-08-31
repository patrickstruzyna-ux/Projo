# Projo Inventory

Electron + React + TypeScript desktop app to inventory multiple project folders and collect a short Markdown summary (projo.md) for each project. It orchestrates a background process ("crush yolo") that generates the file, monitors its creation, and visualizes status, progress, and logs.

## Prerequisites

- Node.js 18+ and npm
- Windows 10/11 (packaging target currently: NSIS installer)
- Optional: "crush" CLI available in PATH for full E2E inventory flow
  - If not installed, the app will show an error in logs when inventory runs

## Scripts

- Development
  - `npm install` — install dependencies
  - `npm run start` — start renderer dev-server, build main/preload in watch, and launch Electron

- Build (production bundles)
  - `npm run build` — build renderer, main, and preload for production

- Package (electron-builder)
  - `npm run pack` — create unpacked dir output (no installer)
  - `npm run dist` — create distributables for current platform
  - `npm run dist:win` — build Windows NSIS installer explicitly

## Run in Development

1) Install dependencies:
   ```
   npm install
   ```

2) Start the dev environment:
   ```
   npm run start
   ```
   - This starts the webpack-dev-server for the renderer and launches Electron with hot reload for main/preload rebuilds.
   - The renderer is served on http://localhost:5173 by default.

## Build and Package

- Build production bundles:
  ```
  npm run build
  ```

- Create a Windows installer (NSIS):
  ```
  npm run dist:win
  ```
  Output artifacts are written to `dist/` (see package.json build.directories.output).

Notes:
- electron-builder config resides in package.json under the `build` key.
- Product name: "Projo Inventory"
- Target: Windows NSIS x64
- NSIS installer settings: oneClick=false, changeable installation directory, desktop/start menu shortcuts.

## End-to-End Test Guide

Goal: choose a base directory, select 2–3 project folders, run inventory, verify projo.md appears and is parsed, check status and logs.

1) Prepare a base directory:
   - Use: `C:/Users/user/Desktop/TestProjo`
   - Inside, create 2–3 subfolders representing projects, e.g.:
     - `C:/Users/user/Desktop/TestProjo/ProjectA`
     - `C:/Users/user/Desktop/TestProjo/ProjectB`
     - `C:/Users/user/Desktop/TestProjo/ProjectC`

2) If "crush" CLI is available:
   - The app will spawn `crush yolo` in each selected project folder.
   - It watches for `projo.md` creation and then gracefully terminates the process.

3) If "crush" is NOT available (simulate projo.md):
   - Start the app: `npm run start`
   - In the UI, click "Arbeitsplatz wählen…" and select `C:/Users/user/Desktop/TestProjo`.
   - Click "Fertig" to go to the inventory view, then click "Inventarisieren".
   - For simulation:
     - Manually create a `projo.md` file in one of the selected project folders (e.g., ProjectA) while the status is "Läuft".
     - Example content:
       ```
       Title: Demo Project
       Percent: 65

       ## Overview
       Kurze Übersicht.

       ## Tasks
       - Aufgabe 1
       - Aufgabe 2

       ## Risks
       - Risiko 1

       ## Next Steps
       - Schritt 1
       - Schritt 2
       ```
     - The UI should detect the file, update status ("Datei erkannt" → "Beenden…" → "Fertig"), and then parse and display sections.

4) Verify in the UI:
   - For each project card, open "Details".
   - Check warnings (if any), progress circle, and logs.
   - The sections are rendered as Markdown (HTML is escaped by default for safety).
   - Use "Neu laden" to re-parse if you update the file.
   - "Im Explorer anzeigen" opens the file location.

5) Expected statuses:
   - "Läuft": background process active
   - "Datei erkannt": projo.md detected by watcher
   - "Beenden…": termination window before marking done
   - "Fertig": complete; UI loads and displays parsed content
   - "Fehler": e.g., crush not found or timeout (if file does not appear)

## Security Notes (Markdown Rendering)

- The renderer uses `marked` with safe defaults; raw HTML input is escaped.
- Rendering uses `dangerouslySetInnerHTML` with the escaped output of marked.
- If you decide to allow raw HTML in Markdown in the future, integrate a sanitizer like DOMPurify before injecting HTML.

## Troubleshooting

- Port conflicts for renderer:
  - The dev orchestrator attempts fallback ports automatically. If you are running your own webpack-dev-server externally, the dev script respects `WEBPACK_DEV_SERVER=true` and won't start another instance.

- Missing `crush`:
  - Logs will show: "Das Tool 'crush' wurde nicht gefunden..." and status becomes "Fehler". You can still simulate by creating `projo.md` manually.

- Packaging issues:
  - Ensure assets folder exists if referenced. Icon files can be placed into `assets/` and referenced by electron-builder in package.json if desired.
  - Run `npm run dist:win` from a Windows machine.

## License

MIT