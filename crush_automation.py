import subprocess
import time
import os
import argparse
import pyautogui
import psutil
from pathlib import Path

def activate_crush_window():
    """Aktiviert das PowerShell-Fenster, das crush ausführt"""
    try:
        # Versuche das PowerShell-Fenster zu finden, das crush ausführt
        import win32gui
        import win32con
        
        def enum_windows_callback(hwnd, windows):
            if win32gui.IsWindowVisible(hwnd):
                window_title = win32gui.GetWindowText(hwnd)
                # Suche nach PowerShell oder Terminal-Fenstern
                if any(term in window_title.lower() for term in ['powershell', 'terminal', 'cmd', 'windows terminal']):
                    windows.append((hwnd, window_title))
            return True
        
        windows = []
        win32gui.EnumWindows(enum_windows_callback, windows)
        
        if windows:
            # Nimm das erste gefundene Terminal-Fenster
            hwnd, title = windows[0]
            win32gui.SetForegroundWindow(hwnd)
            print(f"Terminal-Fenster aktiviert: {title}")
            time.sleep(0.5)
            return True
        else:
            print("Kein Terminal-Fenster gefunden")
            return False
    except ImportError:
        print("win32gui nicht verfügbar, überspringe Fenster-Aktivierung")
        return False
    except Exception as e:
        print(f"Fehler beim Aktivieren des Fensters: {e}")
        return False

def wait_for_file(filename, timeout=60):
    """Wartet bis eine Datei erstellt wurde oder Timeout erreicht ist"""
    start_time = time.time()
    while time.time() - start_time < timeout:
        if os.path.exists(filename):
            print(f"Datei {filename} wurde erstellt!")
            return True
        time.sleep(0.5)
    print(f"Timeout: Datei {filename} wurde nicht erstellt")
    return False

def close_crush_console():
    """Schließt die Konsole, die crush ausführt"""
    try:
        import win32gui
        import win32con
        
        def enum_windows_callback(hwnd, windows):
            if win32gui.IsWindowVisible(hwnd):
                window_title = win32gui.GetWindowText(hwnd)
                # Suche nach dem spezifischen CRUSH_AUTOMATION Fenster
                if 'CRUSH_AUTOMATION' in window_title:
                    windows.append((hwnd, window_title))
            return True
        
        windows = []
        win32gui.EnumWindows(enum_windows_callback, windows)
        
        if windows:
            for hwnd, title in windows:
                print(f"Schließe CRUSH_AUTOMATION Fenster: {title}")
                # Sende WM_CLOSE Message zum graceful schließen
                win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
                time.sleep(0.5)
            print("CRUSH_AUTOMATION Konsole geschlossen")
            return True
        else:
            print("Kein CRUSH_AUTOMATION Fenster gefunden")
            # Versuche crush-Prozesse zu beenden
            return terminate_crush_processes()
        
    except ImportError:
        print("win32gui nicht verfügbar, versuche alternative Methode")
        return terminate_crush_processes()
    except Exception as e:
        print(f"Fehler beim Schließen der Konsole: {e}")
        return terminate_crush_processes()

def terminate_crush_processes():
    """Beendet spezifisch crush-Prozesse"""
    try:
        # Finde und beende crush-Prozesse
        for proc in psutil.process_iter(['pid', 'name', 'cmdline']):
            try:
                # Prüfe ob es ein crush-Prozess ist
                if proc.info['name'] and 'crush' in proc.info['name'].lower():
                    print(f"Beende crush-Prozess: {proc.info['name']} (PID: {proc.info['pid']})")
                    proc.terminate()
                    proc.wait(timeout=3)
                elif proc.info['cmdline']:
                    # Prüfe Kommandozeile nach crush
                    cmdline_str = ' '.join(proc.info['cmdline']).lower()
                    if 'crush' in cmdline_str and '-y' in cmdline_str:
                        print(f"Beende crush-Kommando: {proc.info['name']} (PID: {proc.info['pid']})")
                        proc.terminate()
                        proc.wait(timeout=3)
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.TimeoutExpired):
                continue
        
        print("Crush-Prozesse beendet")
        return True
        
    except Exception as e:
        print(f"Fehler beim Beenden der crush-Prozesse: {e}")
        return False

def main():
    parser = argparse.ArgumentParser(description="Automatisiert Crush-Befehle und Dateierstellung.")
    parser.add_argument('--path', type=str, help='Optionaler Pfad, in dem die Befehle ausgeführt werden sollen.')
    parser.add_argument('-d', '--debug', action='store_true', help='Aktiviert Debug-Modus zur Anzeige der Konsolenausgabe.')
    args = parser.parse_args()

    print("Starte Crush Automation...")
    
    # Bestimme das Arbeitsverzeichnis
    if args.path:
        target_dir = Path(args.path).resolve()
        if not target_dir.is_dir():
            print(f"Fehler: Der angegebene Pfad ist kein gültiges Verzeichnis: {args.path}")
            return
        os.chdir(target_dir) # Wechselt das Arbeitsverzeichnis
        print(f"Arbeitsverzeichnis gewechselt zu: {target_dir}")
    else:
        target_dir = Path(os.getcwd()).resolve()
        print(f"Arbeitsverzeichnis: {target_dir}")

    crush_md_path = target_dir / "CRUSH.md"
    projo_md_path = target_dir / "projo.md"
    
    try:
        # 1. Öffne IMMER ein neues CMD-Fenster, wechsle in den Projektpfad und führe 'crush -y' aus
        print("Starte neues CMD-Fenster und führe 'crush -y' aus...")

        # Windows-spezifischer Befehl:
        # - startet eine neue cmd.exe Instanz
        # - mit Titel zur leichteren Identifikation
        # - wechselt in das Zielverzeichnis
        # - führt crush -y aus
        # Hinweise:
        # * /k lässt das Fenster offen, damit pyautogui weiter interagieren kann
        # * /c würde das Fenster nach Abschluss schließen (nicht gewünscht)
        cmd = (
            f'start "CRUSH_AUTOMATION" cmd /k "cd /d {str(target_dir)} & crush -y"'
        )

        if args.debug:
            print("\n=== DEBUG: Starte neues CMD mit ===")
            print(cmd)
            process = subprocess.Popen(
                cmd,
                shell=True
            )
        else:
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                shell=True
            )
        
        # 2. Warte 2 Sekunden und zeige Debug-Info falls aktiviert
        if args.debug:
            print("DEBUG: Warte 2 Sekunden...")
            start_time = time.time()
            
            while time.time() - start_time < 2:
                if process.poll() is not None:  # Prozess ist beendet
                    print(f"DEBUG: Prozess beendet mit Exit-Code: {process.returncode}")
                    break
                time.sleep(0.2)
            
            if process.poll() is None:
                print("DEBUG: Prozess läuft noch")
            print("=== Ende Debug-Info ===")
        else:
            time.sleep(2)
        
        # 4. Aktiviere das neue CMD/Terminal-Fenster
        if args.debug:
            print("Aktiviere Terminal-Fenster...")
        activate_crush_window()
        
        # 5. Drücke 'n'
        print("Drücke 'n'...")
        pyautogui.press('n')
        pyautogui.press('backspace')
        # 6. Warte bis crush in "Thinking..." Modus wechselt
        print("Warte bis crush bereit ist für Eingaben...")
        time.sleep(3)  # Warte länger bis crush in Thinking-Modus ist
        
        # 7. Aktiviere das crush-Fenster erneut vor der Eingabe
        activate_crush_window()
        time.sleep(5)
        print("Gebe Analysebefehl ein...")
        
        # 8. Gib den Analysebefehl ein
        print("8. Gib den Analysebefehl ein")
        analysis_command = "Analysiere dieses Projekt und erstelle eine projo.md Datei mit: 1. Projektanforderungen 2. Beschreibung/Funktionalitaet 3. Status/Todos 4. Was noch zu tun ist 5. Fortschritt in Prozent (0-100) Wichtig- Erstelle alle Punkte mit möglichst vielen Details"
        
        # Der Analysebefehl muss in die crush-Eingabezeile eingegeben werden
        # Langsamer tippen mit interval zwischen den Zeichen
        pyautogui.typewrite(analysis_command, interval=0.05)
        
        # Warte bis der komplette Text eingegeben wurde
        time.sleep(2.0)
        
        # 9. Drücke Enter
        print("9. Drücke Enter")
        pyautogui.press('enter')
        
        # 10. Warte bis projo.md erstellt wurde
        print("Warte auf projo.md...")
        if not wait_for_file(projo_md_path, timeout=160):
            print("Fehler: projo.md wurde nicht erstellt")
            return
        
        print("projo.md wurde erfolgreich erstellt!")
        
        # 11. Schließe die Konsole automatisch
        print("Schließe Konsole...")
        close_crush_console()
        
        print("Automation erfolgreich abgeschlossen!")
        
    except Exception as e:
        print(f"Fehler aufgetreten: {e}")
    
    finally:
        # Prozess beenden falls noch aktiv
        try:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=5)
        except:
            pass

if __name__ == "__main__":
    # Überprüfe ob pyautogui installiert ist
    try:
        import pyautogui
        # Sicherheitseinstellung für pyautogui
        pyautogui.FAILSAFE = True
        pyautogui.PAUSE = 0.1
    except ImportError:
        print("Fehler: pyautogui ist nicht installiert.")
        print("Installiere es mit: pip install pyautogui")
        exit(1)
    
    main()
