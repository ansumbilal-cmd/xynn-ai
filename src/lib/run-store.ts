import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { BuildEvent, RunKind } from "./catalog";

/**
 * AI runs live here, outside any screen, so leaving the workspace and coming back
 * does not cut the connection or lose what was already received.
 */
export interface LiveRun {
  projectId: string;
  kind: RunKind;
  prompt: string;
  startedAt: number;
  /** How many messages the thread had when the run started. */
  baseCount: number;
  events: BuildEvent[];
  text: string;
  chars: number;
}

const TAIL = 6000;
const runs = new Map<string, LiveRun>();
const listeners = new Set<() => void>();
let pending: ReturnType<typeof setTimeout> | null = null;

function notify() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    for (const l of listeners) l();
  }, 80);
}

function patch(projectId: string, fn: (run: LiveRun) => LiveRun) {
  const run = runs.get(projectId);
  if (!run) return;
  runs.set(projectId, fn(run));
  notify();
}

export function useRun(projectId: string): LiveRun | undefined {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => runs.get(projectId),
    () => undefined,
  );
}

export function anyRunActive(): boolean {
  return runs.size > 0;
}

function apply(projectId: string, ev: BuildEvent) {
  if (ev.type === "delta") {
    patch(projectId, (r) => ({ ...r, text: (r.text + ev.text).slice(-TAIL), chars: r.chars + ev.text.length }));
  } else if (ev.type === "progress" || ev.type === "balance") {
    /* shown from the saved data once the run ends */
  } else {
    if (ev.type === "error") toast.error(ev.message + (ev.refunded ? " Kredit dikembalikan." : ""));
    patch(projectId, (r) => ({ ...r, events: [...r.events, ev] }));
  }
}

/** Starts a run. Returns false when one is already going (the server allows one at a time). */
export function startRun(input: { projectId: string; prompt: string; kind: RunKind; images: string[]; baseCount: number; queryClient: QueryClient }): boolean {
  if (runs.size > 0) return false;
  const { projectId, queryClient } = input;
  runs.set(projectId, { projectId, kind: input.kind, prompt: input.prompt, startedAt: Date.now(), baseCount: input.baseCount, events: [], text: "", chars: 0 });
  notify();

  void (async () => {
    try {
      const { data: session } = await supabase.auth.getSession();
      const res = await fetch("/api/build", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.session?.access_token ?? ""}` },
        body: JSON.stringify({ projectId, prompt: input.prompt, kind: input.kind, images: input.images }),
      });
      if (!res.ok || !res.body) throw new Error("request");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) if (line) apply(projectId, JSON.parse(line) as BuildEvent);
      }
    } catch {
      toast.error("Sambungan ke server terputus. Proses yang tidak selesai akan dikembalikan kreditnya.");
    } finally {
      const keys = [["files", projectId], ["project", projectId], ["messages", projectId], ["pbuilds", projectId], ["credits"], ["builds"], ["transactions"], ["projects"]];
      await Promise.allSettled(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      runs.delete(projectId);
      notify();
    }
  })();
  return true;
}
