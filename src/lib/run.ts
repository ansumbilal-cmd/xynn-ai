import type { BuildEvent, StageId } from "./catalog";

export type StageState = { status: "active" | "done" | "error" | "skipped"; detail?: string };

export interface RunView {
  stages: Partial<Record<StageId, StageState>>;
  files: string[];
  logs: string[];
}

/** Fold the events of one run, live or read back from its saved row, into what the screen shows. */
export function reduceEvents(events: BuildEvent[]): RunView {
  const view: RunView = { stages: {}, files: [], logs: [] };
  for (const e of events) {
    if (e.type === "stage") view.stages[e.id] = { status: e.status, ...(e.detail ? { detail: e.detail } : {}) };
    else if (e.type === "file" && !view.files.includes(e.path)) view.files.push(e.path);
    else if (e.type === "log") view.logs.push(e.text);
  }
  return view;
}

const ATTACH_RE = /\n\n=== LAMPIRAN: ([^\n=]+) ===\n[\s\S]*?(?=\n\n=== LAMPIRAN: |$)/g;

/** Attached text files travel inside the message; the thread shows them as chips, not as a wall of text. */
export function withAttachments(text: string, files: { name: string; content: string }[]): string {
  return text + files.map((f) => `\n\n=== LAMPIRAN: ${f.name} ===\n${f.content}`).join("");
}

export function splitAttachments(content: string): { text: string; names: string[] } {
  const names: string[] = [];
  const text = content.replace(ATTACH_RE, (_m, name: string) => {
    names.push(name.trim());
    return "";
  });
  return { text: text.trim(), names };
}
