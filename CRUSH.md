# CRUSH

Project: Electron + React + TypeScript app (webpack, electron-builder).

Build/dev/package
- Install: npm install
- Dev (renderer + main): npm run dev
- Start (prod build then run): npm run start
- Build (renderer, preload, main): npm run build
- Clean: npm run clean
- Package (dir): npm run pack
- Dist (all): npm run dist
- Dist (Windows NSIS): npm run dist:win

Lint/format/typecheck/tests
- Lint: npm run lint (eslint on src)
- Format: npm run format (prettier write)
- Typecheck: npx tsc -p tsconfig.json --noEmit
- Tests: none configured. To add, use vitest or jest; single-test example (vitest): npx vitest run src/path/to/file.test.ts

Run a single renderer rebuild
- Only renderer (dev): npm run dev:renderer
- Only main (dev): npm run dev:main
- Only main/preload/renderer (prod builds): npm run build:main | build:preload | build:renderer

Code style
- Imports: absolute/relative as present; keep TypeScript paths per tsconfig if added. Group: built-ins, libs, local; no unused imports.
- Formatting: Prettier defaults (semi, quotes by file); run npm run format before commits.
- Types: strict TypeScript; prefer explicit types for public APIs; use union types and literals for enums; avoid any.
- Naming: camelCase for vars/functions, PascalCase for React components/types, UPPER_SNAKE_CASE for consts.
- React: functional components with hooks; keep state minimal; memoize derived values; avoid inline any.
- Error handling: never swallow; propagate or show user-friendly messages; in main process, log and surface via UI events.
- Security: do not enable raw HTML in Markdown without sanitization; no secrets in logs; use IPC-safe preload API only.
- Electron: main/preload isolated; expose minimal, typed APIs via contextBridge; avoid remote.

Other
- Webpack configs: *.ts for main/preload, *.ts/js for renderer; output goes to .webpack/* consumed by electron.
- No Cursor/Copilot rules detected. If added (.cursor/rules, .cursorrules, .github/copilot-instructions.md), mirror key rules here.
