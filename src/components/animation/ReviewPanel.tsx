import { AlertTriangle, CheckCircle2, Loader2, ScanEye, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ContactSheet } from "@/lib/review/contactSheet";
import type { ReviewIssue, SheetReview } from "@/lib/review/prompts";
import { cn } from "@/lib/utils";

export type SheetStatus = "waiting" | "checking" | "ok" | "issues" | "error";

export interface FixRound {
  round: number;
  issues: number;
}

export function ReviewPanel({
  sheets,
  status,
  reviews,
  busy,
  onReview,
  onFix,
  rounds,
  maxRounds,
  bestRound,
  note,
}: {
  sheets: ContactSheet[];
  status: Map<number, SheetStatus>;
  reviews: Map<number, SheetReview>;
  busy: boolean;
  onReview: () => void;
  onFix: () => void;
  rounds: FixRound[];
  maxRounds: number;
  bestRound: number | null;
  note: string | null;
}) {
  const issues: ReviewIssue[] = [...reviews.values()]
    .flatMap((r) => r.issues)
    .sort((a, b) => a.t - b.t);
  const bySecond = new Map<number, ReviewIssue[]>();
  for (const i of issues) bySecond.set(i.t, [...(bySecond.get(i.t) ?? []), i]);
  const reviewed = reviews.size > 0;
  const left = maxRounds - rounds.length;
  return (
    <section className="rounded-2xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold">Review AI</h2>
        <span className="text-xs text-muted-foreground">Gemini vision · contact sheet</span>
      </div>
      {sheets.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Render MP4 dulu. Contact sheet (1 frame per detik, 12 per sheet) dibuat dari hasil render.
        </p>
      ) : (
        <>
          <ul
            className="-mx-1 mt-3 flex snap-x gap-3 overflow-x-auto px-1 pb-2"
            aria-label="Contact sheet"
          >
            {sheets.map((s) => {
              const st = status.get(s.index) ?? "waiting";
              return (
                <li key={s.index} className="w-40 shrink-0 snap-start">
                  <a
                    href={s.dataUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block overflow-hidden rounded-lg border"
                  >
                    <img
                      src={s.dataUrl}
                      alt={`Sheet ${s.index}, detik ${s.seconds[0]}–${s.seconds[s.seconds.length - 1]}`}
                      className="aspect-[3/4] w-full object-cover"
                    />
                  </a>
                  <p className="mt-1 flex items-center gap-1 text-xs">
                    <SheetIcon status={st} />
                    <span className="font-semibold">Sheet {s.index}</span>
                    <span className="text-muted-foreground">
                      · t={s.seconds[0]}–{s.seconds[s.seconds.length - 1]}s
                    </span>
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button className="min-h-11" variant="outline" onClick={onReview} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <ScanEye />}{" "}
              {reviewed ? "Review ulang" : `Kirim ke Review AI (${sheets.length} kredit)`}
            </Button>
            {reviewed && issues.length > 0 ? (
              <Button
                className="min-h-11 bg-brand text-primary-foreground hover:opacity-90"
                onClick={onFix}
                disabled={busy || left <= 0}
              >
                <Sparkles /> Perbaiki otomatis{" "}
                {left > 0 ? `(${left} putaran tersisa)` : "(batas tercapai)"}
              </Button>
            ) : null}
          </div>
        </>
      )}

      {note ? <p className="mt-3 text-sm">{note}</p> : null}

      {rounds.length ? (
        <ol className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {rounds.map((r) => (
            <li
              key={r.round}
              className={cn(
                "rounded-full border px-2.5 py-1",
                bestRound === r.round && "border-primary text-primary",
              )}
            >
              {r.round === 0 ? "Awal" : `Putaran ${r.round}`}: {r.issues} masalah
              {bestRound === r.round ? " · terbaik" : ""}
            </li>
          ))}
        </ol>
      ) : null}

      {reviewed ? (
        issues.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-success">
            <CheckCircle2 className="size-4" /> Semua sheet lolos QA.
          </p>
        ) : (
          <ul className="mt-3 divide-y rounded-xl border">
            {[...bySecond.entries()].map(([t, list]) => (
              <li
                key={t}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2 px-3 py-2.5 text-sm"
              >
                <span className="font-mono text-xs font-semibold text-destructive">t={t}s</span>
                <div className="space-y-1.5">
                  {list.map((i, k) => (
                    <div key={k}>
                      <p>{i.masalah}</p>
                      {i.saran_perbaikan ? (
                        <p className="text-xs text-muted-foreground">Saran: {i.saran_perbaikan}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </section>
  );
}

function SheetIcon({ status }: { status: SheetStatus }) {
  if (status === "checking") return <Loader2 className="size-3.5 animate-spin text-primary" />;
  if (status === "ok") return <CheckCircle2 className="size-3.5 text-success" />;
  if (status === "issues" || status === "error")
    return <AlertTriangle className="size-3.5 text-destructive" />;
  return <span className="size-3.5 rounded-full border" />;
}
