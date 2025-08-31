# Inventarisierungs-Warteschlangen Implementation

## Übersicht
Diese Implementation löst zwei Hauptprobleme:
1. **Automatisches Schließen der Konsole** nach Erkennung der projo.md Datei
2. **Sequenzielle Verarbeitung** von Inventarisierungsprozessen (nur einer nach dem anderen)

## Implementierte Änderungen

### 1. main.ts Änderungen

#### Neue Variablen:
- `inventoryQueue: string[]` - Warteschlange für Projektpfade
- `isInventoryRunning: boolean` - Flag für laufenden Inventarisierungsprozess

#### Neue Funktionen:
- `processInventoryQueue()` - Verwaltet die Warteschlange und startet Prozesse sequenziell
- `runSingleInventory(projectRoot: string)` - Führt Inventarisierung für ein einzelnes Projekt aus
- `watchProjoFile(projectRoot: string, info: ProjectInfo)` - Überwacht projo.md Dateierstellung
- `handleProjoDetected(projectRoot: string, info: ProjectInfo)` - Behandelt projo.md Erkennung und schließt Konsole

#### Geänderte Handler:
- `inventory:start` - Fügt Projekte zur Warteschlange hinzu statt direkter Ausführung
- `inventory:runPython` - Nutzt ebenfalls die Warteschlange

### 2. crush_automation.py Änderungen

#### Neue Funktionen:
- `close_crush_console()` - Schließt die CRUSH_AUTOMATION Konsole automatisch
- `terminate_crush_processes()` - Beendet spezifisch crush-Prozesse als Fallback

#### Erweiterte Logik:
- Automatisches Schließen der Konsole nach projo.md Erstellung
- Intelligente Prozess-Erkennung und -Beendigung
- Graceful shutdown mit Fallback-Mechanismen

### 3. requirements.txt Erweiterung
Hinzugefügte Abhängigkeiten:
- `psutil>=5.8.0` - Für Prozess-Management
- `pywin32>=227` - Für Windows-spezifische Fenster-Operationen

## Funktionsweise

### Warteschlangen-System:
1. Benutzer wählt mehrere Projekte für Inventarisierung
2. Projekte werden zur `inventoryQueue` hinzugefügt
3. `processInventoryQueue()` startet das erste Projekt
4. Nach Abschluss wird automatisch das nächste Projekt gestartet
5. Nur ein Inventarisierungsprozess läuft gleichzeitig

### Automatisches Konsolen-Schließen:
1. `watchProjoFile()` überwacht die Erstellung von projo.md
2. Bei Erkennung wird `handleProjoDetected()` aufgerufen
3. Python-Prozess wird graceful beendet (SIGTERM, dann SIGKILL)
4. `close_crush_console()` schließt die CRUSH_AUTOMATION Konsole
5. Status wird auf "done" gesetzt

## Vorteile

- **Ressourcenschonung**: Nur ein Inventarisierungsprozess gleichzeitig
- **Automatisierung**: Keine manuelle Konsolen-Schließung erforderlich
- **Robustheit**: Mehrere Fallback-Mechanismen für Konsolen-Schließung
- **Benutzerfreundlichkeit**: Klare Warteschlangen-Anzeige in der UI
- **Fehlerbehandlung**: Umfassende Fehlerbehandlung und Logging

## Installation neuer Abhängigkeiten

Für die neuen Python-Features:
```bash
pip install -r requirements.txt
```

Dies installiert:
- pyautogui (bereits vorhanden)
- psutil (neu)
- pywin32 (neu)