import { contextBridge, ipcRenderer } from "electron";

export type ProjectStatus = "idle" | "running" | "projo_detected" | "terminating" | "done" | "error";

export const api = {
  chooseBasePath(): Promise<string | null> {
    return ipcRenderer.invoke("explorer:chooseBasePath");
  },
  listFolders(basePath: string): Promise<Array<{ name: string; path: string }> | { error: string }> {
    return ipcRenderer.invoke("explorer:listFolders", basePath);
  },
  startInventory(paths: string[]): Promise<Array<{ path: string; pid?: number; error?: string }>> {
    return ipcRenderer.invoke("inventory:start", paths);
  },
  onStatus(_cb: (p: { path: string; status: ProjectStatus; code?: number | null; signal?: string | null; error?: string; percent?: number }) => void) {
    const handler = (_e: any, payload: any) => _cb(payload);
    ipcRenderer.on("inventory:status", handler);
    return () => ipcRenderer.removeListener("inventory:status", handler);
  },
  onLog(_cb: (p: { path: string; stream: "stdout" | "stderr"; chunk: string }) => void) {
    const handler = (_e: any, payload: any) => _cb(payload);
    ipcRenderer.on("inventory:log", handler);
    return () => ipcRenderer.removeListener("inventory:log", handler);
  },
  onProjoData(_cb: (p: { path: string; data: { title: string; percent: number; sections: Array<{ name: string; content: string }>; warnings?: string[] } }) => void) {
    const handler = (_e: any, payload: any) => _cb(payload);
    ipcRenderer.on("projo:data", handler);
    return () => ipcRenderer.removeListener("projo:data", handler);
  },
  readProjo(path: string): Promise<
    | {
        title: string;
        percent: number;
        sections: Array<{ name: string; content: string }>;
        warnings?: string[];
      }
    | { error: string }
  > {
    return ipcRenderer.invoke("projo:read", path);
  },
  openExternal(filePath: string): Promise<true | { error: string }> {
    return ipcRenderer.invoke("projo:openExternal", filePath);
  },
};

declare global {
  interface Window {
    projo: typeof api;
  }
}

contextBridge.exposeInMainWorld("projo", api);