# Crush Automation Script

Dieses Python-Script automatisiert die Ausführung von Crush-Befehlen und wartet auf die Erstellung spezifischer Dateien.

## Funktionalität

Das Script führt folgende Schritte automatisch aus:
1. Führt `crush -y` in der Kommandozeile aus
2. Wartet 2 Sekunden und drückt 'n'
3. Wartet kurz (2 Sekunden)
4. Gibt automatisch den Analysebefehl ein:
   ```
   Analysiere dieses Projekt und erstelle eine projo.md Datei mit: 1. Projektanforderungen 2. Beschreibung/Funktionalität 3. Status/Todos 4. Was noch zu tun ist 5. Fortschritt in Prozent (0-100)
   ```
5. Bestätigt mit Enter
6. Wartet bis die Datei `projo.md` erstellt wurde
7. Beendet das Script

## Installation

1. Stelle sicher, dass Python installiert ist
2. Installiere die benötigten Abhängigkeiten:
   ```bash
   pip install -r requirements.txt
   ```

## Verwendung

1. Öffne ein Terminal im Projektverzeichnis
2.1. Führe das Script aus. Du kannst optional einen Pfad angeben und den Debug-Modus aktivieren:
   ```bash
   # Mit Pfadangabe und Debug-Modus
   python crush_automation.py --path "C:\Dein\Projekt\Pfad" -d
   
   # Nur Debug-Modus im aktuellen Verzeichnis
   python crush_automation.py -d
   
   # Ohne Debug-Modus (Standard)
   python crush_automation.py --path "C:\Dein\Projekt\Pfad"
   python crush_automation.py
   ```

## Wichtige Hinweise

- Das Script verwendet `pyautogui` für Tastatureingaben
- Stelle sicher, dass das Terminal-Fenster aktiv ist, wenn das Script läuft
- Das Script hat eine Failsafe-Funktion: Bewege die Maus in die obere linke Ecke, um es zu stoppen
- Timeouts sind eingebaut: 60 Sekunden für projo.md
- **Debug-Modus (-d)**: Zeigt die Konsolenausgabe von `crush -y` in Echtzeit an, hilfreich zur Fehlerdiagnose

## Fehlerbehebung

- Falls `pyautogui` nicht installiert ist, führe aus: `pip install pyautogui`
- Stelle sicher, dass `crush` in deinem PATH verfügbar ist
- Das Script muss im gleichen Verzeichnis ausgeführt werden, wo die Dateien erstellt werden sollen