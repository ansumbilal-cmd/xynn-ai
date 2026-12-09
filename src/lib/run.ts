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
