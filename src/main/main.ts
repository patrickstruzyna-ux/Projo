import { app, BrowserWindow, dialog, ipcMain } from "electron";
import path from "path";
import fs from "fs";
import chokidar from "chokidar";
import { execa } from "execa";
// Kompatibler Typalias ohne direkten Type-Export (Execa v6/v7)
type ExecaChildProcess = ReturnType<typeof execa>;

type ProjectStatus = "idle" | "running" | "projo_detected" | "terminating" | "done" | "error";

interface ProjectInfo {
  path: string;
  name: string;
  status: ProjectStatus;
  pid?: number;
  killTimer?: NodeJS.Timeout;
  crush?: ExecaChildProcess | null;
}

const isDev = process.env.NODE_ENV !== "production";
let mainWindow: BrowserWindow | null = null;

const projects = new Map<string, ProjectInfo>();
const watchers = new Map<string, chokidar.FSWatcher>();
const inventoryQueue: string[] = [];
let isInventoryRunning = false;

/**
 * GPU stabilization:
 * - Force software rendering paths and prevent spawning a separate GPU process
 * - Disable disk cache writes (permission errors) to avoid cache-related fatals
 * Order matters: set switches before app.whenReady().
 */
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("disable-gpu");
app.commandLine.appendSwitch("in-process-gpu"); // run GPU in-process to avoid crash loop
app.commandLine.appendSwitch("use-angle", "swiftshader");
app.commandLine.appendSwitch("disable-features", "VizDisplayCompositor,UseSkiaRenderer"); // avoid viz GPU paths
app.commandLine.appendSwitch("enable-webgl", "false");
app.commandLine.appendSwitch("disable-gpu-compositing");
app.commandLine.appendSwitch("disable-gpu-program-cache");
app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
app.commandLine.appendSwitch("disable-gpu-watchdog");
// Avoid disk cache permission issues on constrained environments
app.commandLine.appendSwitch("disk-cache-dir", path.resolve(process.cwd(), "tmp", "chromium-cache"));

function createWindow() {
  // Resolve icon path only if it exists to avoid nativeImage warnings.
  const candidateIconIco = path.resolve(process.cwd(), "assets", "icons", "win", "icon.ico");
  const candidateIconPng = path.resolve(process.cwd(), "assets", "icons", "icon.png");
  let resolvedIcon: string | undefined = undefined;
  try {
    if (fs.existsSync(candidateIconIco)) resolvedIcon = candidateIconIco;
    else if (fs.existsSync(candidateIconPng)) resolvedIcon = candidateIconPng;
  } catch {}
  if (isDev) {
    console.log("[main] BrowserWindow icon resolved:", resolvedIcon ?? "(omitted)");
  }

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.resolve(__dirname, "../preload/preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      webgl: false,
      webSecurity: false,
      devTools: isDev,
      backgroundThrottling: false,
      sandbox: false,
      experimentalFeatures: false,
      v8CacheOptions: "none",
      spellcheck: false,
      // Additional GPU safety in renderer process:
      offscreen: false
    },
    show: false,
    // Only provide icon when we have a valid filesystem path. Otherwise omit to prevent warnings.
    ...(resolvedIcon ? { icon: resolvedIcon } : {}),
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    if (isDev) {
      mainWindow?.webContents.openDevTools();
    }
  });

  if (isDev) {
    const url = process.env.RENDERER_URL || "http://localhost:5173";
    const loadWithRetry = async (retries = 3) => {
      try {
        await mainWindow?.loadURL(url);
      } catch {
        if (retries > 0) {
          setTimeout(() => loadWithRetry(retries - 1), 2000);
        } else {
          await mainWindow?.loadFile(path.resolve(__dirname, "../renderer/index.html"));
        }
      }
    };
    loadWithRetry();
  } else {
    try {
      mainWindow.loadFile(path.resolve(__dirname, "../renderer/index.html"));
    } catch {
      // ignore load errors; dev/prod fallback already handled
    }
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
    for (const [, w] of watchers) w.close().catch(() => {});
    for (const [, p] of projects) {
      try {
        if (p.crush && !p.crush.killed) {
          // Best-effort graceful termination
          try {
            p.crush.kill("SIGTERM");
            // Falls SIGTERM nicht greift, nach 2s hart beenden
            setTimeout(() => {
              try {
                if (p.crush && !p.crush.killed) {
                  p.crush.kill("SIGKILL");
                }
              } catch {}
            }, 2000);
          } catch {}
        }
      } catch {}
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

function registerIpcHandlers() {
  try { ipcMain.removeHandler("explorer:chooseBasePath"); } catch {}
  try { ipcMain.removeHandler("explorer:listFolders"); } catch {}
  try { ipcMain.removeHandler("inventory:start"); } catch {}
  try { ipcMain.removeHandler("inventory:runPython"); } catch {}
  try { ipcMain.removeHandler("projo:read"); } catch {}
  try { ipcMain.removeHandler("projo:openExternal"); } catch {}

  ipcMain.handle("explorer:chooseBasePath", async () => {
    const result = await dialog.showOpenDialog({ title: "Arbeitsplatz auswählen", properties: ["openDirectory", "dontAddToRecent"] });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("explorer:listFolders", async (_e, basePath: string) => {
    try {
      const entries = await fs.promises.readdir(basePath, { withFileTypes: true });
      return entries.filter((d) => d.isDirectory()).map((d) => ({ name: d.name, path: path.join(basePath, d.name) }));
    } catch (err) {
      return { error: String(err) };
    }
  });

  // Angepasst: inventory:start fügt Projekte zur Warteschlange hinzu
  ipcMain.handle("inventory:start", async (_e, projectPaths: string[]) => {
    const results: Array<{ path: string; queued?: boolean; error?: string }> = [];

    for (const projectRoot of projectPaths) {
      try {
        // Prüfe, ob bereits ein Prozess läuft oder in der Warteschlange ist
        const existing = projects.get(projectRoot);
        if (existing?.crush && !existing.crush.killed) {
          const msg = "Prozess läuft bereits.";
          mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stderr", chunk: `[warn] ${msg}\n` });
          results.push({ path: projectRoot, error: msg });
          continue;
        }

        if (inventoryQueue.includes(projectRoot)) {
          const msg = "Projekt ist bereits in der Warteschlange.";
          mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stderr", chunk: `[warn] ${msg}\n` });
          results.push({ path: projectRoot, error: msg });
          continue;
        }

        // Füge zur Warteschlange hinzu
        inventoryQueue.push(projectRoot);
        
        mainWindow?.webContents.send("inventory:log", {
          path: projectRoot,
          stream: "stdout",
          chunk: `[info] Projekt zur Inventarisierungs-Warteschlange hinzugefügt (Position: ${inventoryQueue.length})\n`,
        });

        results.push({ path: projectRoot, queued: true });
      } catch (err: any) {
        const msg = String(err?.message || err);
        results.push({ path: projectRoot, error: msg });
        mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: "error", error: msg });
      }
    }

    // Starte die Warteschlangen-Verarbeitung
    processInventoryQueue();

    return results;
  });

  // inventory:runPython nutzt ebenfalls die Warteschlange
  ipcMain.handle("inventory:runPython", async (_e, projectPaths: string[]) => {
    const results: Array<{ path: string; queued?: boolean; error?: string }> = [];

    for (const projectRoot of projectPaths) {
      try {
        // Prüfe, ob bereits ein Prozess läuft oder in der Warteschlange ist
        const existing = projects.get(projectRoot);
        if (existing?.crush && !existing.crush.killed) {
          const msg = "Prozess läuft bereits.";
          mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stderr", chunk: `[warn] ${msg}\n` });
          results.push({ path: projectRoot, error: msg });
          continue;
        }

        if (inventoryQueue.includes(projectRoot)) {
          const msg = "Projekt ist bereits in der Warteschlange.";
          mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stderr", chunk: `[warn] ${msg}\n` });
          results.push({ path: projectRoot, error: msg });
          continue;
        }

        // Füge zur Warteschlange hinzu
        inventoryQueue.push(projectRoot);
        
        mainWindow?.webContents.send("inventory:log", {
          path: projectRoot,
          stream: "stdout",
          chunk: `[info] Projekt zur Python-Inventarisierungs-Warteschlange hinzugefügt (Position: ${inventoryQueue.length})\n`,
        });

        results.push({ path: projectRoot, queued: true });
      } catch (err: any) {
        const msg = String(err?.message || err);
        results.push({ path: projectRoot, error: msg });
        mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: "error", error: msg });
      }
    }

    // Starte die Warteschlangen-Verarbeitung
    processInventoryQueue();

    return results;
  });

  ipcMain.handle("projo:read", async (_e, projectPath: string) => {
    try {
      const filePath = path.join(projectPath, "projo.md");
      const raw = await fs.promises.readFile(filePath, { encoding: "utf8" });
      return parseProjo(raw);
    } catch (err: any) {
      const msg = err && (err as any).code === "ENOENT" ? "projo.md wurde nicht gefunden." : String(err);
      return { error: msg };
    }
  });

  ipcMain.handle("projo:openExternal", async (_e, filePath: string) => {
    try {
      const { shell } = require("electron");
      await shell.openPath(filePath);
      return true;
    } catch (err: any) {
      return { error: String(err) };
    }
  });
}

function processInventoryQueue() {
  if (isInventoryRunning || inventoryQueue.length === 0) {
    return;
  }

  const projectRoot = inventoryQueue.shift()!;
  isInventoryRunning = true;

  runSingleInventory(projectRoot).finally(() => {
    isInventoryRunning = false;
    // Verarbeite den nächsten in der Warteschlange
    setTimeout(() => processInventoryQueue(), 1000);
  });
}

async function runSingleInventory(projectRoot: string): Promise<void> {
  return new Promise((resolve, reject) => {
    (async () => {
      try {
        const info: ProjectInfo = {
        path: projectRoot,
        name: path.basename(projectRoot),
        status: "running",
        crush: null,
      };

      // Kontrollfunktion: Prüfe ob projo.md bereits existiert
      const projoPath = path.join(projectRoot, "projo.md");
      if (fs.existsSync(projoPath)) {
        try {
          // Lese existierende projo.md
          const raw = await fs.promises.readFile(projoPath, { encoding: "utf8" });
          const projoData = parseProjo(raw);
          
          // Sende Daten an die Oberfläche
          mainWindow?.webContents.send("inventory:log", {
            path: projectRoot,
            stream: "stdout",
            chunk: `[info] Existierende projo.md gefunden und importiert (${projoData.percent}% abgeschlossen)\n`,
          });
          
          // Sende projo-Daten an die Oberfläche für Anzeige
          mainWindow?.webContents.send("projo:data", {
            path: projectRoot,
            data: projoData
          });
          
          // Setze Status auf "projo_detected" und beende
          info.status = "projo_detected";
          projects.set(projectRoot, info);
          mainWindow?.webContents.send("inventory:status", { 
            path: projectRoot, 
            status: info.status,
            percent: projoData.percent 
          });
          
          resolve();
          return;
        } catch (error) {
          mainWindow?.webContents.send("inventory:log", {
            path: projectRoot,
            stream: "stderr",
            chunk: `[warn] Fehler beim Lesen der existierenden projo.md: ${error}\n`,
          });
          // Fahre mit normalem Inventarisierungsprozess fort
        }
      }

      // Globales Timeout: 2 Minuten
      setupGlobalTimeout(projectRoot, info, 120_000);

      // Starte projo.md Watcher
      await watchProjoFile(projectRoot, info);

      // Starte Python-Skript
      const bin = "python";
      const scriptPath = path.resolve(process.cwd(), "crush_automation.py");
      const args = [scriptPath, "--path", projectRoot];

      // Sichtbares Echo
      mainWindow?.webContents.send("inventory:log", {
        path: projectRoot,
        stream: "stdout",
        chunk: `[python] ${bin} ${args.map((a) => JSON.stringify(a)).join(" ")}\n`,
      });

      // Prozess starten mit execa
      const child = execa(bin, args, {
        cwd: projectRoot,
        env: { ...process.env },
        all: false,
        windowsHide: false,
      });

      info.crush = child;
      info.pid = child.pid;
      projects.set(projectRoot, info);

      // Logging Helper: ANSI entfernen
      const stripAnsi = (s: string) => s.replace(/\x1B\[[0-9;?]*[a-zA-Z]/g, "").replace(/\x1B\][^\x07]*\x07/g, "");

      child.stdout?.on("data", (buf: Buffer) => {
        const text = buf.toString("utf8");
        const cleaned = stripAnsi(text);
        console.log(`[${projectRoot}] stdout: ${cleaned}`);
        mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stdout", chunk: cleaned });
      });

      child.stderr?.on("data", (buf: Buffer) => {
        const text = buf.toString("utf8");
        const cleaned = stripAnsi(text);
        console.warn(`[${projectRoot}] stderr: ${cleaned}`);
        mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stderr", chunk: cleaned });
      });

      // Promise-basierte Abschlussbehandlung
      child
        .then(({ exitCode, signal }) => {
          console.log(`[inventory] exit for ${projectRoot}: code=${exitCode} signal=${signal}`);
          const pi = projects.get(projectRoot); if (!pi) return;
          mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stdout", chunk: `[exit] code=${exitCode} signal=${signal}\n` });
          if (exitCode === 0) {
            pi.status = "done";
            mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: pi.status });
          } else {
            pi.status = "error";
            mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: pi.status, code: exitCode, signal });
          }
          resolve();
        })
        .catch((error: any) => {
          const short = error?.shortMessage || error?.message || String(error);
          console.error(`[inventory] execa error for ${projectRoot}:`, short);
          const pi = projects.get(projectRoot) || info;
          pi.status = "error";
          projects.set(projectRoot, pi);
          mainWindow?.webContents.send("inventory:log", { path: projectRoot, stream: "stderr", chunk: `[spawn:error] ${short}\n` });
          mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: "error", error: short });
          reject(error);
        });

      // Status
      mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: info.status, pid: info.pid });

      mainWindow?.webContents.send("inventory:log", {
        path: projectRoot,
        stream: "stdout",
        chunk: `[info] Inventarisierung gestartet für ${projectRoot}\n`,
      });
 
      } catch (err: any) {
        const msg = String(err?.message || err);
        mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: "error", error: msg });
        reject(err);
      }
    })();
  });
}

async function watchProjoFile(projectRoot: string, info: ProjectInfo) {
  const projoPath = path.join(projectRoot, "projo.md");
  
  // Prüfe zuerst, ob die Datei bereits existiert
  if (fs.existsSync(projoPath)) {
    await handleProjoDetected(projectRoot, info);
    return;
  }

  try {
    const watcher = chokidar.watch(projoPath, {
      persistent: true,
      ignoreInitial: false,
      awaitWriteFinish: {
        stabilityThreshold: 1000,
        pollInterval: 100
      }
    });

    watcher.on('add', async () => {
      console.log(`[${projectRoot}] projo.md wurde erstellt`);
      await handleProjoDetected(projectRoot, info);
      watcher.close();
      watchers.delete(projectRoot);
    });

    watcher.on('error', (error) => {
      console.error(`[${projectRoot}] Watcher error:`, error);
      watcher.close();
      watchers.delete(projectRoot);
    });

    watchers.set(projectRoot, watcher);
  } catch (error) {
    console.error(`[${projectRoot}] Failed to setup watcher:`, error);
  }
}

async function handleProjoDetected(projectRoot: string, info: ProjectInfo) {
  console.log(`[${projectRoot}] projo.md erkannt - schließe Konsole`);
  
  // Lese und parse die projo.md Datei
  try {
    const projoPath = path.join(projectRoot, "projo.md");
    const raw = await fs.promises.readFile(projoPath, { encoding: "utf8" });
    const projoData = parseProjo(raw);
    
    // Sende projo-Daten an die Oberfläche für Anzeige
    mainWindow?.webContents.send("projo:data", {
      path: projectRoot,
      data: projoData
    });
    
    info.status = "projo_detected";
    mainWindow?.webContents.send("inventory:status", { 
      path: projectRoot, 
      status: info.status,
      percent: projoData.percent 
    });
    mainWindow?.webContents.send("inventory:log", { 
      path: projectRoot, 
      stream: "stdout", 
      chunk: `[info] projo.md erkannt und importiert (${projoData.percent}% abgeschlossen) - schließe Konsole\n` 
    });
  } catch (error) {
    info.status = "projo_detected";
    mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: info.status });
    mainWindow?.webContents.send("inventory:log", { 
      path: projectRoot, 
      stream: "stderr", 
      chunk: `[warn] Fehler beim Lesen der projo.md: ${error}\n` 
    });
  }

  // Schließe die Konsole durch Beenden des Python-Prozesses
  if (info.crush && !info.crush.killed) {
    try {
      // Versuche zuerst graceful termination
      info.crush.kill('SIGTERM');
      
      // Falls das nicht funktioniert, force kill nach 3 Sekunden
      setTimeout(() => {
        if (info.crush && !info.crush.killed) {
          info.crush.kill('SIGKILL');
        }
      }, 3000);
      
    } catch (error) {
      console.error(`[${projectRoot}] Fehler beim Schließen der Konsole:`, error);
    }
  }

  // Markiere als abgeschlossen nach kurzer Verzögerung
  setTimeout(() => {
    info.status = "done";
    mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: info.status });
    mainWindow?.webContents.send("inventory:log", { 
      path: projectRoot, 
      stream: "stdout", 
      chunk: "[info] Inventarisierung abgeschlossen\n" 
    });
  }, 2000);
}

function setupGlobalTimeout(projectRoot: string, info: ProjectInfo, timeoutMs: number) {
  // Global Timeout: Prozess nicht abbrechen; nur Fehlerstatus wenn projo.md nicht kam
  const existing = projects.get(projectRoot);
  if (!existing) { projects.set(projectRoot, info); }
  const timer = setTimeout(() => {
    const pi = projects.get(projectRoot); if (!pi) return;
    if (pi.status !== "projo_detected" && pi.status !== "done") {
      pi.status = "error";
      mainWindow?.webContents.send("inventory:status", { path: projectRoot, status: "error", error: "Timeout: projo.md wurde nicht erstellt." });
      const w = watchers.get(projectRoot); if (w) { w.close().catch(() => {}); watchers.delete(projectRoot); }
    }
  }, timeoutMs);
  (info as any).__globalTimeout = timer as NodeJS.Timeout;
}

/* Hinweis: watchProjoFile wurde entfernt, da der aktuelle Inventory-Flow kein projo.md mehr erwartet.
   Falls zukünftig wieder benötigt, kann der frühere Watch-Mechanismus aus der Versionshistorie übernommen werden. */

/* Hinweis: handleProjoDetected entfernt, da kein projo.md-gestützter Flow mehr vorhanden ist. */

/* Hinweis: finishProject entfernt, da im aktuellen Flow nicht mehr genutzt. */

function parseProjo(raw: string): { title: string; percent: number; sections: Array<{ name: string; content: string }>; warnings?: string[] } {
  const warnings: string[] = [];
  let text = raw;

  // Hilfsfunktion: Prozentwert aus beliebigem String extrahieren (0-100)
  const extractPercent = (s: string): number | undefined => {
    // Akzeptiere "percent|proz(e)nt|fortschritt" mit optionalem ":" und optionalem "%" danach
    const m =
      s.match(/^\s*(?:percent|prozent|proz|fortschritt)\s*:\s*([0-9]{1,3})\s*%?\s*$/im) ||
      s.match(/([0-9]{1,3})\s*%\s*(?:done|abgeschlossen|fertig)/i);
    if (!m) return undefined;
    const val = parseInt(m[1], 10);
    if (!Number.isFinite(val)) return undefined;
    return Math.max(0, Math.min(100, val));
  };

  if (text.startsWith("---")) {
    const end = text.indexOf("\n---", 3);
    if (end !== -1) {
      const yaml = text.slice(3, end).trim();
      const rest = text.slice(end + 4);
      try {
        const titleMatch =
          yaml.match(/^\s*title\s*:\s*(.+)\s*$/im) ||
          yaml.match(/^\s*titel\s*:\s*(.+)\s*$/im);
        const percentFromYaml = extractPercent(yaml);
        const title = titleMatch ? titleMatch[1].trim() : "";
        let percent = percentFromYaml ?? 0;
        const sections = extractSections(rest);
        return { title, percent, sections, warnings: warnings.length ? warnings : undefined };
      } catch {
        warnings.push("YAML-Frontmatter konnte nicht geparst werden.");
      }
    }
  }

  let title = "";
  let percent: number | undefined;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!title) {
      const t = line.match(/^\s*(?:Title|Titel)\s*:\s*(.+)\s*$/i);
      if (t) title = t[1].trim();
    }
    if (percent === undefined) {
      const p = extractPercent(line);
      if (p !== undefined) percent = p;
    }
    if (/^\s*##\s+/.test(line)) break;
  }

  if (percent === undefined) percent = 0;
  if (percent < 0 || percent > 100) {
    warnings.push("Percent außerhalb 0-100; auf Bereich geklemmt.");
    percent = Math.max(0, Math.min(100, percent));
  }

  const sections = extractSections(text);
  return { title, percent, sections, warnings: warnings.length ? warnings : undefined };
}

function extractSections(text: string): Array<{ name: string; content: string }> {
  const secNames = ["Overview", "Tasks", "Risks", "Next Steps"];
  const lines = text.split(/\r?\n/);
  const indices: Array<{ name: string; line: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*##\s*(.+?)\s*$/); if (m) {
      const nameRaw = m[1].trim(); const std = secNames.find((s) => s.toLowerCase() === nameRaw.toLowerCase()); if (std) indices.push({ name: std, line: i });
    }
  }
  if (indices.length === 0) { const content = lines.join("\n").trim(); return content ? [{ name: "Details", content }] : []; }
  indices.sort((a, b) => a.line - b.line);
  const sections: Array<{ name: string; content: string }> = [];
  for (let i = 0; i < indices.length; i++) {
    const start = indices[i].line + 1; const end = i + 1 < indices.length ? indices[i + 1].line : lines.length;
    const content = lines.slice(start, end).join("\n").trim(); sections.push({ name: indices[i].name, content });
  }
  return sections;
}

/**
 * Fallback-Polling falls Filesystem-Watcher fehlschlägt (z.B. UNKNOWN: unknown error, watch)
 */
/* Hinweis: startPollingProjo entfernt, da kein projo.md Watch/Polling mehr genutzt wird.
   Bei Bedarf aus der Historie wiederherstellen. */

registerIpcHandlers();
