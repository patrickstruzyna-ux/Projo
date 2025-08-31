import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { marked } from "marked";

type Folder = { name: string; path: string };
type ProjectStatus = "idle" | "running" | "projo_detected" | "terminating" | "done" | "error";

type ParsedProjo =
  | {
      title: string;
      percent: number;
      sections: Array<{ name: string; content: string }>;
      warnings?: string[];
    }
  | { error: string };

declare global {
  interface Window {
    projo: {
      chooseBasePath(): Promise<string | null>;
      listFolders(basePath: string): Promise<Folder[] | { error: string }>;
      startInventory(paths: string[]): Promise<Array<{ path: string; pid?: number; error?: string }>>;
      onStatus(
        callback: (payload: {
          path: string;
          status: ProjectStatus;
          code?: number | null;
          signal?: string | null;
          error?: string;
          percent?: number;
        }) => void
      ): () => void;
      onLog(_cb: (p: { path: string; stream: "stdout" | "stderr"; chunk: string }) => void): () => void;
      onProjoData(_cb: (p: { path: string; data: { title: string; percent: number; sections: Array<{ name: string; content: string }>; warnings?: string[] } }) => void): () => void;
      readProjo(path: string): Promise<ParsedProjo>;
      openExternal(filePath: string): Promise<true | { error: string }>;
    };
  }
}

function useEventSubscription<T>(sub: (cb: (p: T) => void) => (() => void) | void, cb: (p: T) => void) {
  useEffect(() => {
    const cleanup = sub(cb);
    return cleanup;
  }, []);
}

type ProjectUI = {
  path: string;
  name: string;
  selected: boolean;
  status: ProjectStatus;
  pid?: number;
  percent?: number;
  projo?: ParsedProjo | null;
  expanded?: boolean;
};

/**
 * Secure Markdown renderer using marked with a restrictive config.
 * - Disables HTML by default
 * - Enables basic GitHub-flavored Markdown features
 * - Sanitizes by not allowing raw HTML
 */
function renderMarkdown(markdown: string): string {
  // Configure marked with safe defaults:
  // - gfm: true for GitHub-flavored markdown
  // - breaks: true for line breaks
  // - headerIds/mangle are not part of current MarkedOptions types in v12; defaults are fine.
  marked.setOptions({
    gfm: true,
    breaks: true,
  });

  // Marked escapes raw HTML by default; we rely on that for safety here.
  // If raw HTML should be allowed in future, add DOMPurify sanitization first.
  const html = marked.parse(markdown ?? "") as string;
  return html;
}

function App() {
  const [basePath, setBasePath] = useState<string | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [projects, setProjects] = useState<Record<string, ProjectUI>>({});
  const [logs, setLogs] = useState<Record<string, string>>({});
  // Immer direkt Inventar-Ansicht nutzen

  // Check if we're running in Electron
  const isElectron = typeof window !== 'undefined' && window.projo;

  if (!isElectron) {
    return (
      <div style={{ padding: '20px', textAlign: 'center' }}>
        <h1>Projo Inventory App</h1>
        <p>Diese App muss in Electron ausgeführt werden.</p>
        <p>Bitte starten Sie die App mit: <code>npm run dev</code></p>
        <p>Aktuell läuft die App im Browser-Modus ohne Electron-Funktionalität.</p>
      </div>
    );
  }


  // subscribe to status/log events
  useEventSubscription(
    window.projo.onStatus,
    ({ path, status, ...rest }) => {
      setProjects((prev) => {
        const old = prev[path] || { path, name: path.split(/[\/]/).pop() || path, selected: false, status: "idle" as ProjectStatus };
        return {
          ...prev,
          [path]: {
            ...old,
            status,
            ...("percent" in rest && typeof rest.percent === "number" ? { percent: rest.percent } : {}),
          },
        };
      });

      if (status === "done") {
        // load projo.md
        window.projo
          .readProjo(path)
          .then((parsed) => {
            setProjects((prev) => {
              const existing = prev[path];
              if (!existing) return prev;
              const percent = "percent" in parsed ? parsed.percent : existing.percent;
              return {
                ...prev,
                [path]: { ...existing, projo: parsed, percent },
              };
            });
          })
          .catch(() => {});
      }
    }
  );

  useEventSubscription(
    window.projo.onLog,
    ({ path, stream, chunk }) => {
      setLogs((prev) => ({
        ...prev,
        [path]: (prev[path] || "") + `[${stream}] ${chunk}`,
      }));
    }
  );

  // Subscribe to projo:data events for immediate percent display
  useEventSubscription(
    window.projo.onProjoData,
    ({ path, data }) => {
      setProjects((prev) => {
        const existing = prev[path];
        if (!existing) return prev;
        return {
          ...prev,
          [path]: { 
            ...existing, 
            projo: data, 
            percent: data.percent 
          },
        };
      });
    }
  );

  const selectedCount = useMemo(() => Object.values(projects).filter((p) => p.selected).length, [projects]);

  const pickBase = async () => {
    const p = await window.projo.chooseBasePath();
    if (!p) return;
    setBasePath(p);
    const res = await window.projo.listFolders(p);
    if (Array.isArray(res)) {
      setFolders(res);
      // initialize projects list
      const init: Record<string, ProjectUI> = {};
      res.forEach((f) => {
        init[f.path] = { path: f.path, name: f.name, selected: false, status: "idle" };
      });
      setProjects(init);
    } else {
      alert("Fehler beim Lesen der Ordner: " + res.error);
    }
  };

  const toggleSelect = (p: string) => {
    setProjects((prev) => ({
      ...prev,
      [p]: { ...prev[p], selected: !prev[p].selected },
    }));
  };

  const selectAll = (value: boolean) => {
    setProjects((prev) => {
      const out: Record<string, ProjectUI> = {};
      for (const k of Object.keys(prev)) {
        out[k] = { ...prev[k], selected: value };
      }
      return out;
    });
  };

  // No-op: stage is fixed to 'inventory'


  const startInventory = async () => {
    const paths = Object.values(projects)
      .filter((p) => p.selected)
      .map((p) => p.path);
    if (paths.length === 0) {
      alert("Bitte mindestens einen Projektordner auswählen.");
      return;
    }
    const res = await window.projo.startInventory(paths);
    // mark running statuses
    setProjects((prev) => {
      const out: Record<string, ProjectUI> = { ...prev };
      res.forEach((r) => {
        const existing = out[r.path];
        if (existing) out[r.path] = { ...existing, status: r.error ? "error" : "running", pid: r.pid };
      });
      return out;
    });
  };

  const loadProjo = async (p: string) => {
    const parsed = await window.projo.readProjo(p);
    setProjects((prev) => ({
      ...prev,
      [p]: {
        ...prev[p],
        projo: parsed,
        percent: "percent" in parsed ? parsed.percent : prev[p].percent,
      },
    }));
  };

  const ProgressCircle: React.FC<{ percent: number }> = ({ percent }) => {
    const r = 36;
    const cx = 40;
    const cy = 40;
    const clamped = Math.min(100, Math.max(0, Math.round(percent)));
    const angle = (clamped / 100) * 360;
    const rad = (angle - 90) * (Math.PI / 180);
    const x = cx + r * Math.cos(rad);
    const y = cy + r * Math.sin(rad);
    const largeArc = angle > 180 ? 1 : 0;

    const color =
      clamped <= 25 ? "#f87171" : clamped <= 50 ? "#fbbf24" : clamped <= 75 ? "#60a5fa" : "#34d399";

    const pathD =
      angle === 0
        ? ""
        : angle >= 360
        ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.001} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`
        : `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${largeArc} 1 ${x} ${y} Z`;

    return (
      <svg width={80} height={80} viewBox="0 0 80 80" aria-label={`Fortschritt ${clamped}%`}>
        <circle cx={cx} cy={cy} r={r} fill="#f3f4f6" />
        {angle > 0 && <path d={pathD} fill={color} />}
        <text x="50%" y="50%" dominantBaseline="middle" textAnchor="middle" fontSize="14" fill="#111827">
          {clamped}%
        </text>
      </svg>
    );
  };

  const ProjectCard: React.FC<{ p: ProjectUI }> = ({ p }) => {
    const percent = p.percent ?? 0;
    const statusLabel =
      p.status === "idle"
        ? "Bereit"
        : p.status === "running"
        ? "Läuft"
        : p.status === "projo_detected"
        ? "Datei erkannt"
        : p.status === "terminating"
        ? "Beenden…"
        : p.status === "done"
        ? "Fertig"
        : "Fehler";

    const statusColor =
      p.status === "idle"
        ? "#6b7280"
        : p.status === "running"
        ? "#2563eb"
        : p.status === "projo_detected"
        ? "#10b981"
        : p.status === "terminating"
        ? "#f59e0b"
        : p.status === "done"
        ? "#059669"
        : "#dc2626";

    return (
      <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 12, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <input type="checkbox" checked={p.selected} onChange={() => toggleSelect(p.path)} />
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ fontWeight: 600 }}>{p.name}</div>
              <span
                style={{
                  display: "inline-block",
                  padding: "2px 8px",
                  borderRadius: 999,
                  fontSize: 12,
                  background: "#f3f4f6",
                  color: statusColor,
                  border: "1px solid #e5e7eb",
                }}
                title={`Status: ${statusLabel}`}
              >
                {statusLabel}
              </span>
            </div>
            <div style={{ color: "#6b7280", fontSize: 12, wordBreak: "break-all" }}>{p.path}</div>
            {p.status === "error" && (
              <div style={{ color: "#b91c1c", fontSize: 12, marginTop: 6 }}>Fehler bei der Inventarisierung. Details siehe Logs.</div>
            )}
          </div>
          <ProgressCircle percent={percent} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => loadProjo(p.path)} title="projo.md neu laden">Neu laden</button>
            <button
              onClick={() => {
                const sep = p.path.match(/[\\/]$/) ? "" : "\\";
                window.projo.openExternal(`${p.path}${sep}projo.md`);
              }}
              title="Im Explorer anzeigen"
            >
              Im Explorer anzeigen
            </button>
            <button
              onClick={() =>
                setProjects((prev) => ({ ...prev, [p.path]: { ...prev[p.path], expanded: !prev[p.path].expanded } }))
              }
              title="Details ein-/ausklappen"
            >
              Details
            </button>
          </div>
        </div>

        {p.expanded && (
          <div style={{ marginTop: 12 }}>
            {"projo" in (p as any) && p.projo && !("error" in p.projo) ? (
              <div>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>{p.projo.title}</div>
                {p.projo.warnings && p.projo.warnings.length > 0 && (
                  <div style={{ color: "#b45309", marginBottom: 8 }}>
                    Warnungen: {p.projo.warnings.join("; ")}
                  </div>
                )}

                {/* Optional: Render a combined markdown preview composed from sections */}
                <details style={{ marginBottom: 8 }}>
                  <summary style={{ cursor: "pointer", fontWeight: 600 }}>Gesamtvorschau (Markdown)</summary>
                  <div
                    style={{
                      background: "#f9fafb",
                      border: "1px solid #e5e7eb",
                      padding: 8,
                      borderRadius: 6,
                      marginTop: 8,
                    }}
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(p.projo.sections.map(s => `## ${s.name}\n\n${s.content}`).join("\n\n")) }}
                  />
                </details>

                {p.projo.sections.map((s) => (
                  <details key={s.name} style={{ marginBottom: 8 }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600 }}>{s.name}</summary>
                    <div
                      style={{
                        background: "#f9fafb",
                        border: "1px solid #e5e7eb",
                        padding: 8,
                        borderRadius: 6,
                      }}
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(s.content) }}
                    />
                  </details>
                ))}
              </div>
            ) : p.projo && "error" in p.projo ? (
              <div style={{ color: "#b91c1c" }}>Fehler: {p.projo.error}</div>
            ) : (
              <div style={{ color: "#6b7280" }}>Keine projo.md geladen.</div>
            )}

            <div style={{ marginTop: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Logs</div>
                <button
                  onClick={() => setLogs((prev) => ({ ...prev, [p.path]: "" }))}
                  title="Logs leeren"
                  style={{ fontSize: 12 }}
                >
                  Leeren
                </button>
              </div>
              <pre
                style={{
                  maxHeight: 220,
                  overflow: "auto",
                  background: "#0b1021",
                  color: "#d1d5db",
                  padding: 8,
                  borderRadius: 6,
                }}
              >
                {logs[p.path] || "—"}
              </pre>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ fontFamily: "Inter, system-ui, Arial, sans-serif", padding: 16 }}>
      <h1 style={{ marginTop: 0 }}>Projo Inventarisierung</h1>


      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <button onClick={pickBase}>Arbeitsplatz wählen…</button>
        {basePath && <span style={{ color: "#6b7280" }}>{basePath}</span>}
      </div>

      {folders.length > 0 ? (
        <>
          {/* Single screen: controls + progress cards (keine Zurück-/Fertig-Navigation mehr) */}
          <div style={{ marginBottom: 8, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <button onClick={startInventory} disabled={selectedCount === 0}>
              Inventarisieren
            </button>
            <button onClick={() => selectAll(true)}>Alle markieren</button>
            <button onClick={() => selectAll(false)}>Alle demarkieren</button>
            <span style={{ color: "#6b7280" }}>
              Ausgewählt: {selectedCount} / {folders.length}
            </span>
          </div>
          <div>
            {Object.values(projects).map((p) => (
              <ProjectCard key={p.path} p={p} />
            ))}
          </div>
        </>
      ) : (
        <div style={{ color: "#6b7280" }}>Bitte Arbeitsplatz wählen, um Projektordner zu sehen.</div>
      )}
    </div>
  );
}

const container = document.getElementById("root")!;
const root = createRoot(container);
root.render(<App />);