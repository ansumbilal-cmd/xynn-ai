// Lunexa test render "sheet.1": the files the build had written when the first frames could be drawn.
// Kept per project for this browser session (not saved): the card stays in the chat after the run ends.
import { useSyncExternalStore } from "react";

export interface TestSheet {
  name: string;
  files: { path: string; content: string }[];
  at: number;
}

const sheets = new Map<string, TestSheet>();
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

export function setSheet(projectId: string, sheet: Omit<TestSheet, "at">) {
  sheets.set(projectId, { ...sheet, at: Date.now() });
  notify();
}
export function clearSheet(projectId: string) {
  if (sheets.delete(projectId)) notify();
}
export function useSheet(projectId: string): TestSheet | undefined {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => sheets.get(projectId),
    () => undefined,
  );
}
