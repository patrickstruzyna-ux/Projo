export {};

declare global {
  interface Window {
    projo: {
      chooseBasePath(): Promise<string | null>;
      listFolders(basePath: string): Promise<Array<{ name: string; path: string }> | { error: string }>;
      startInventory(paths: string[]): Promise<Array<{ path: string; pid?: number; error?: string }>>;
      onStatus(cb: (p: { path: string; status: "idle" | "running" | "projo_detected" | "terminating" | "done" | "error"; code?: number | null; signal?: string | null; error?: string }) => void): void;
      onLog(cb: (p: { path: string; stream: "stdout" | "stderr"; chunk: string }) => void): void;
      readProjo(path: string): Promise<
        | {
            title: string;
            percent: number;
            sections: Array<{ name: string; content: string }>;
            warnings?: string[];
          }
        | { error: string }
      >;
      openExternal(filePath: string): Promise<true | { error: string }>;
    };
  }
}