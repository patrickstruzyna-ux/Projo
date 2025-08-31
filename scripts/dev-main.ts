/* Dev orchestrator: start renderer dev-server, watch preload/main, launch Electron */
import * as webpack from "webpack";
import type { Compiler, Configuration, MultiCompiler } from "webpack";
/* Normalize webpack-dev-server import across ESM/CJS shapes */
import * as WebpackDevServerNS from "webpack-dev-server";
import { spawn } from "child_process";
import * as path from "path";
import * as fs from "fs";

// Ensure robust watcher behavior on constrained/virtualized FS
process.env.WATCHPACK_POLLING = process.env.WATCHPACK_POLLING || "true";
process.env.CHOKIDAR_USEPOLLING = process.env.CHOKIDAR_USEPOLLING || "1";

// Resolve constructor for webpack-dev-server across versions/shapes
const WebpackDevServerCtor: any = (WebpackDevServerNS as any).default ?? (WebpackDevServerNS as any);

function assertCompiler<T extends Compiler | MultiCompiler>(c: T | undefined | null): T {
  if (!c) throw new Error("Compiler is null");
  return c;
}

async function safeImportTsConfig<T = Configuration>(configPathTs: string): Promise<T> {
  if (fs.existsSync(configPathTs)) {
    const mod = await import(configPathTs);
    return ((mod as any).default ?? mod) as T;
  }
  throw new Error("Config not found: " + configPathTs);
}

function findFreePort(startPort: number, tries = 5): Promise<number> {
  const net = require("net");
  return new Promise((resolve) => {
    const tryPort = (p: number, left: number) => {
      const srv = net.createServer();
      srv.once("error", () => {
        srv.close();
        if (left > 0) tryPort(p + 1, left - 1);
        else resolve(startPort); // fallback to start
      });
      srv.once("listening", () => {
        const { port } = srv.address() as any;
        srv.close(() => resolve(port));
      });
      srv.listen(p, "127.0.0.1");
    };
    tryPort(startPort, tries);
  });
}

async function start() {
  // Load JS config for renderer (CommonJS)
  const rendererConfigPathJs = path.resolve(process.cwd(), "webpack.renderer.config.js");
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const rendererConfig = require(rendererConfigPathJs) as Configuration & { devServer?: any };

  // If an external webpack-dev-server was already started by "start:renderer",
  // skip starting another dev-server in this orchestrator to avoid EADDRINUSE.
  const externalDevServer = process.env.WDS_EXTERNAL === "1" || process.env.WEBPACK_DEV_SERVER === "true";
  if (externalDevServer) {
    console.log("[dev] Detected external webpack-dev-server; skipping internal dev server startup.");
  }

  // Build dev-server options (avoid relying on types at runtime)
  // Prefer configured port or 5173; if busy, we'll try a fallback below
  const preferredPort = (rendererConfig as any)?.devServer?.port ?? 5173;

  let devServerOptions: any = {
    port: preferredPort,
    host: "127.0.0.1",
    hot: true,
    historyApiFallback: true,
    static: { directory: path.resolve(process.cwd(), ".webpack/renderer") },
    ...(rendererConfig as any).devServer,
  };

  const rendererCompiler = assertCompiler(webpack(rendererConfig));

  // Track actual renderer URL to pass to Electron
  let rendererUrl = `http://localhost:${preferredPort}`;

  // If external dev-server detected, skip creating one here.
  let server: any = null;
  if (!externalDevServer) {
    // Resolve a free port to avoid EADDRINUSE loop
    const base = Number(process.env.PORT) || preferredPort;
    const freePort = await findFreePort(base, 10);
    devServerOptions.port = freePort;
    process.env.PORT = String(freePort);
    rendererUrl = `http://localhost:${freePort}`;

    const DevServer = WebpackDevServerCtor;
    server = new DevServer(devServerOptions, rendererCompiler);
    await server.start();
    console.log(`[dev] renderer dev-server at ${rendererUrl}`);
  }

  // Build main and preload with webpack in watch mode and relaunch Electron on rebuilds
  const mainConfig = await safeImportTsConfig<Configuration>(path.resolve(process.cwd(), "webpack.main.config.ts"));
  const preloadConfig = await safeImportTsConfig<Configuration>(path.resolve(process.cwd(), "webpack.preload.config.ts"));

  const mainCompiler = assertCompiler(webpack(mainConfig));
  const preloadCompiler = assertCompiler(webpack(preloadConfig));

  // Launch Electron with explicit entry to avoid require('electron') bundling quirks
  let electronProc: import("child_process").ChildProcess | null = null;
  const startElectron = () => {
    if (electronProc) return;
    const electronPath = require("electron") as string;
    // Pass the renderer URL to main process
    const env = {
      ...process.env,
      RENDERER_URL: rendererUrl,
      NODE_ENV: "development",
      ELECTRON_DISABLE_SANDBOX: process.env.ELECTRON_DISABLE_SANDBOX || "1",
    };
    const entryJs = path.resolve(process.cwd(), ".webpack/main/index.js");
    electronProc = spawn(electronPath, [entryJs], { stdio: "inherit", env });
    electronProc.on("exit", (code) => {
      console.log("[dev] Electron exited with code", code);
      electronProc = null;
    });
  };

  // Watch for changes
  mainCompiler.watch({ aggregateTimeout: 300 }, (err, stats) => {
    if (err) { console.error(err); return; }
    if (stats && stats.hasErrors()) {
      console.error(stats.toString({ colors: true }));
      return;
    }
    console.log("[dev] Main rebuilt -> relaunching Electron");
    if (electronProc) {
      try { electronProc.kill(); } catch {}
      electronProc = null;
      setTimeout(startElectron, 300);
    } else {
      startElectron();
    }
  });

  preloadCompiler.watch({ aggregateTimeout: 300 }, (err, stats) => {
    if (err) { console.error(err); return; }
    if (stats && stats.hasErrors()) {
      console.error(stats.toString({ colors: true }));
      return;
    }
    console.log("[dev] Preload rebuilt");
  });

  // Ensure renderer server exists, then boot Electron
  if (server) {
    startElectron();
  } else {
    // external server: still try to start electron
    startElectron();
  }
}

start().catch((e) => {
  console.error(e);
  process.exit(1);
});