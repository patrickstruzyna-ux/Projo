# Projo Inventory

## 1. Projektanforderungen
- Windows 10/11, Node.js 18+, npm
- Electron + React + TypeScript, webpack, electron-builder
- Optional: „crush“ CLI im PATH; zentrale Befehlsdatei: befehl.txt
- Rechte für Dateiüberwachung (chokidar) oder Fallback-Polling

## 2. Beschreibung/Funktionalität
- Desktop-App zur Inventarisierung mehrerer Projektordner
- Startet pro Projekt einen Hintergrundprozess aus befehl.txt (standardisiert zu „crush run …“)
- Beobachtet projo.md in jedem Projekt (Watcher/Polling), markiert Status und loggt Ausgaben
- Parsed projo.md (Frontmatter oder Title/Percent + ## Overview/Tasks/Risks/Next Steps)
- UI zeigt Auswahl des Arbeitsplatzes, Projektliste, Fortschritt, Logs, Details, Öffnen im Explorer

## 3. Status/Todos
- Kernflüsse vorhanden: Main IPC, Spawning, Watch/Polling, Parsing, Renderer-Shell
- Dev/Build/Dist-Skripte vorhanden; Windows NSIS konfiguriert
- Fehlerfälle behandelt: fehlende befehl.txt, crush fehlt, Timeout, Watcher-Errors
- Todos:
  - Renderer-UI finalisieren/absichern (Statusanzeige, Markdown-Renderer, Reload)
  - Robustheit: bessere Fehlermeldungen im UI, i18n-Strings konsolidieren
  - Tests (Unit für parseProjo, E2E-Simulation ohne crush)
  - CI: Lint/Typecheck/Build Workflow
  - Assets/Icon-Handling prüfen

## 4. Was noch zu tun ist
- Implement UI-Komponenten für Auswahl/Inventarisierung/Details vollständig und stylen
- Add unit tests für parseProjo und IPC-Handler; Mock für FS/Spawn
- Konfigurierbare Timeouts/Settings im Renderer (z.B. per UI/Config-Datei)
- Graceful Termination/Cancel im UI (Prozess-Abbruch optional)
- Telemetrie/Logging-Rotation und Logexport
- Dokumentation: Nutzerhandbuch, Entwickler-Setup, Known Issues

## 5. Fortschritt in Prozent
75
