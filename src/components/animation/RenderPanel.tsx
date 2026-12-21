import { Download, Film, Square, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Progress } from "@/lib/render/mp4";
import { LottieSpinner } from "./LottieSpinner";

export interface ResultInfo {
  url: string;
  kind: "mp4" | "webm";
  seconds: number;
  width: number;
  height: number;
  bytes: number;
  note: string | null;
}

export function formatTime(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
function formatBytes(b: number) {
  return b > 1e6
    ? `${(b / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`
    : `${Math.round(b / 1e3)} KB`;
}
const STAGE: Record<Progress["stage"], string> = {
  audio: "Menyiapkan audio…",
  video: "Merender frame",
  mux: "Menyatukan MP4…",
};

export function RenderPanel({
  busy,
  progress,
  label,
  onRender,
  onCancel,
  unsupported,
  onWebm,
  result,
  error,
  autoReview,
  onAutoReview,
}: {
  busy: boolean;
  progress: Progress | null;
  label: string | null;
  onRender: () => void;
  onCancel: () => void;
  unsupported: string | null;
  onWebm: () => void;
  result: ResultInfo | null;
  error: string | null;
  autoReview: boolean;
  onAutoReview: (v: boolean) => void;
}) {
  const pct = progress && progress.total ? Math.round((progress.frame / progress.total) * 100) : 0;
  return (
    <section className="rounded-2xl border bg-card p-4">
      <h2 className="font-display text-base font-bold">Render MP4</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Frame demi frame, 1080×1920, H.264. Bukan perekaman layar.
      </p>

      {unsupported ? (
        <div className="mt-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p>{unsupported}</p>
          <Button className="mt-2 min-h-11" variant="outline" onClick={onWebm} disabled={busy}>
            <Video /> Rekam WebM (MediaRecorder)
          </Button>
        </div>
      ) : null}

      {busy ? (
        <div className="mt-3" aria-live="polite">
          <div className="flex items-center gap-2 text-sm">
            <LottieSpinner className="size-7 shrink-0" />
            <span className="min-w-0 flex-1 truncate">
              {label ?? (progress ? STAGE[progress.stage] : "Menyiapkan…")}
            </span>
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {pct}%
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-brand transition-[width]"
              style={{ width: `${pct}%` }}
            />
          </div>
          {progress?.stage === "video" ? (
            <p className="mt-1.5 font-mono text-xs text-muted-foreground">
              frame {progress.frame}/{progress.total}
              {progress.eta !== null ? ` · sisa ±${formatTime(progress.eta)}` : ""}
            </p>
          ) : null}
          <Button className="mt-3 min-h-11" variant="outline" onClick={onCancel}>
            <Square /> Batal
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <Button
            className="min-h-11 w-full bg-brand text-primary-foreground hover:opacity-90 sm:w-auto"
            onClick={onRender}
            disabled={unsupported !== null}
          >
            <Film /> Render MP4
          </Button>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={autoReview}
              onChange={(e) => onAutoReview(e.target.checked)}
            />
            Review AI otomatis setelah render (1 kredit per sheet)
          </label>
        </div>
      )}

      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

      {result && !busy ? (
        <div className="mt-4 rounded-xl border bg-secondary/40 p-3">
          <p className="text-sm font-semibold">
            {result.kind === "mp4" ? "Hasil render MP4" : "Hasil rekaman WebM"}
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            {formatTime(result.seconds)} · {result.width}×{result.height} ·{" "}
            {formatBytes(result.bytes)}
          </p>
          {result.note ? <p className="mt-1 text-xs text-muted-foreground">{result.note}</p> : null}
          <Button asChild className="mt-2 min-h-11">
            <a href={result.url} download={`animasi-xynn.${result.kind}`}>
              <Download /> Unduh
            </a>
          </Button>
        </div>
      ) : null}
    </section>
  );
}
