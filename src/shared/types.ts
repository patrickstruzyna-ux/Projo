export type ProjectStatus = "idle" | "running" | "projo_detected" | "terminating" | "done" | "error";

export type ParsedSection = { name: string; content: string };

export type ParsedProjo =
  | {
      title: string;
      percent: number;
      sections: ParsedSection[];
      warnings?: string[];
    }
  | { error: string };