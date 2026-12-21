// Lunexa "Check test render: sheet.1": draws the files the build had written so far in a small preview,
// captures the first frames (t=0s, t=1s) and shows them, so the look can be checked before the full video.
import { Clapperboard, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SHEET_TIMES } from "@/lib/lunexa";
import { answerNarration } from "@/lib/narration-bridge";
import { buildPreviewDoc } from "@/lib/preview";
import type { TestSheet } from "@/lib/sheet-store";

interface Frame {
  t: number;
  dataUrl: string;
  width: number;
  height: number;
}

export function TestRenderCard({
  sheet,
  userId,
  projectId,
  onOpenPreview,
}: {
  sheet: TestSheet;
  userId: string | null;
  projectId: string;
  onOpenPreview?: () => void;
}) {
  const doc = useMemo(() => buildPreviewDoc(sheet.files), [sheet]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [error, setError] = useState<string | null>(
    doc ? null : "Belum ada index.html untuk dirender.",
  );

  useEffect(() => {
    if (!doc) return;
    setFrames(null);
    setError(null);
    let asked = false;
    const onMessage = (e: MessageEvent) => {
      const win = frame.current?.contentWindow;
      if (!win || e.source !== win) return;
      const d = e.data as { source?: string; type?: string; frames?: Frame[] };
      if (d?.source !== "xynn-preview") return;
      if (d.type === "narration-request") void answerNarration(win, userId, projectId);
      if (d.type === "snapshot") {
        const got = d.frames ?? [];
        if (got.length) setFrames(got);
        else setError("Tidak ada canvas yang tergambar di frame awal.");
      }
    };
    window.addEventListener("message", onMessage);
    const ask = () => {
      if (asked) return;
      asked = true;
      frame.current?.contentWindow?.postMessage(
        { type: "xynn-snapshot", times: [...SHEET_TIMES] },
        "*",
      );
    };
    const el = frame.current;
    el?.addEventListener("load", ask);
    const late = setTimeout(ask, 2500);
    const giveUp = setTimeout(
      () => setError((e) => e ?? "Test render tidak menjawab dalam 15 detik."),
      15000,
    );
    return () => {
      window.removeEventListener("message", onMessage);
      el?.removeEventListener("load", ask);
      clearTimeout(giveUp);
      clearTimeout(late);
    };
  }, [doc, userId, projectId]);

  return (
    <div className="rounded-2xl border bg-card p-3 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Clapperboard className="size-4 text-primary" />
        Check test render: {sheet.name}
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Frame awal (t=0s dan t=1s) dari file yang sudah ditulis, sebelum video utuh selesai. Cek
        tampilan karakter dan pencahayaan.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {frames
          ? frames.map((f) => (
              <figure key={f.t} className="overflow-hidden rounded-xl border bg-black">
                <img
                  src={f.dataUrl}
                  alt={`Test render ${sheet.name}, t=${f.t}s`}
                  width={f.width}
                  height={f.height}
                  className="mx-auto max-h-64 w-auto object-contain"
                />
                <figcaption className="label-mono bg-secondary px-2 py-0.5 text-[0.6875rem]">
                  t={f.t}s
                </figcaption>
              </figure>
            ))
          : SHEET_TIMES.map((t) => (
              <div
                key={t}
                className="grid aspect-[9/16] max-h-64 place-items-center rounded-xl border bg-secondary/50 text-xs text-muted-foreground"
              >
                {error ? (
                  <span className="flex items-center gap-1 px-2 text-center">
                    <TriangleAlert className="size-3.5 shrink-0" />
                    {t === 0 ? error : ""}
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <Loader2 className="size-3.5 animate-spin" />
                    t={t}s
                  </span>
                )}
              </div>
            ))}
      </div>
      {onOpenPreview ? (
        <button
          type="button"
          onClick={onOpenPreview}
          className="mt-2 text-xs text-primary hover:underline"
        >
          Buka preview
        </button>
      ) : null}
      {doc && !frames && !error ? (
        // Rendered in view but invisible: browsers pause animation frames in off-screen frames.
        <iframe
          ref={frame}
          title={`Test render ${sheet.name}`}
          sandbox="allow-scripts"
          srcDoc={doc}
          aria-hidden
          tabIndex={-1}
          className="pointer-events-none fixed bottom-0 right-0 -z-10 h-[640px] w-[360px] border-0 opacity-[0.01]"
        />
      ) : null}
    </div>
  );
}
