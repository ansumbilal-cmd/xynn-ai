import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { BuildEvent, RunKind } from "./catalog";
import { clearSheet, setSheet } from "./sheet-store";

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

export interface FailedRun {
  projectId: string;
  prompt: string;
  kind: RunKind;
  images: string[];
  error: string;
  failedAt: number;
}

const TAIL = 6000;
const runs = new Map<string, LiveRun>();
const failedRuns = new Map<string, FailedRun>();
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

export function useFailedRun(projectId: string): FailedRun | undefined {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => failedRuns.get(projectId),
    () => undefined,
  );
}

export function clearFailedRun(projectId: string) {
  failedRuns.delete(projectId);
  notify();
}

export function anyRunActive(): boolean {
  return runs.size > 0;
}

function apply(projectId: string, ev: BuildEvent) {
  if (ev.type === "delta") {
    patch(projectId, (r) => ({
      ...r,
      text: (r.text + ev.text).slice(-TAIL),
      chars: r.chars + ev.text.length,
    }));
  } else if (ev.type === "sheet") {
    // Lunexa test render: its files are large and only needed for the card, so they skip the event list.
    setSheet(projectId, { name: ev.name, files: ev.files });
  } else if (ev.type === "progress" || ev.type === "balance") {
    /* shown from the saved data once the run ends */
  } else {
    if (ev.type === "error") toast.error(ev.message + (ev.refunded ? " Kredit dikembalikan." : ""));
    patch(projectId, (r) => ({ ...r, events: [...r.events, ev] }));
  }
}

/** Starts a run. Returns false when one is already going (the server allows one at a time). */
export function startRun(input: {
  projectId: string;
  prompt: string;
  kind: RunKind;
  images: string[];
  baseCount: number;
  queryClient: QueryClient;
}): boolean {
  if (runs.size > 0) return false;
  const { projectId, queryClient } = input;
  failedRuns.delete(projectId);
  clearSheet(projectId);
  runs.set(projectId, {
    projectId,
    kind: input.kind,
    prompt: input.prompt,
    startedAt: Date.now(),
    baseCount: input.baseCount,
    events: [],
    text: "",
    chars: 0,
  });
  notify();

  void (async () => {
    try {
      const { data: session } = await supabase.auth.getSession();
      const res = await fetch("/api/build", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${session.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          projectId,
          prompt: input.prompt,
          kind: input.kind,
          images: input.images,
        }),
      });
      if (!res.ok || !res.body) {
        const body = await res.text().catch(() => "");
        let reason = body.slice(0, 160);
        try {
          reason = (JSON.parse(body) as { error?: string }).error ?? reason;
        } catch {
          /* not JSON */
        }
        throw new Error(
          res.status === 401
            ? "Sesi login sudah habis. Keluar lalu masuk lagi."
            : `Server menjawab ${res.status}${reason ? `: ${reason}` : ""}.`,
        );
      }
      let ended = false;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          let ev: BuildEvent;
          try {
            ev = JSON.parse(line) as BuildEvent;
          } catch {
            console.warn("[run] unreadable line", line.slice(0, 200));
            continue;
          }
          if (ev.type === "done" || ev.type === "error") ended = true;
          apply(projectId, ev);
        }
      }
      if (!ended) throw new Error("CUT");
    } catch (error) {
      console.error("[run] failed", error);
      const real =
        error instanceof Error && error.message !== "CUT" && !(error instanceof TypeError);
      const msg = real
        ? (error as Error).message
        : "Sambungan ke server terputus. Proses yang tidak selesai akan dikembalikan kreditnya.";
      toast.error(msg);
      // Simpan prompt yang gagal agar bisa dicoba ulang langsung tanpa ketik ulang
      failedRuns.set(projectId, {
        projectId,
        prompt: input.prompt,
        kind: input.kind,
        images: input.images,
        error: msg,
        failedAt: Date.now(),
      });
    } finally {
      const keys = [
        ["files", projectId],
        ["project", projectId],
        ["messages", projectId],
        ["pbuilds", projectId],
        ["credits"],
        ["builds"],
        ["transactions"],
        ["projects"],
        ["model-state"],
      ];
      await Promise.allSettled(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      runs.delete(projectId);
      notify();
    }
  })();
  return true;
}
