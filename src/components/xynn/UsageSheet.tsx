import { Link } from "@tanstack/react-router";
import { Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { getMode, getModel } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { timeAgo } from "./data";

export interface UsageRun {
  id: string;
  kind: string;
  status: string;
  model: string;
  model_slug: string | null;
  build_mode: string;
  prompt: string;
  credits_charged: number;
  input_tokens: number;
  output_tokens: number;
  started_at: string;
}

const KIND: Record<string, string> = { build: "Build", chat: "Chat", plan: "Plan" };
const STATUS: Record<string, string> = { running: "Berjalan", done: "Selesai", done_with_issues: "Selesai, perlu dicek", needs_input: "AI bertanya", failed: "Gagal, kredit dikembalikan" };

/** Balance button that opens what was actually spent in this project: one row per AI run, from the database. */
export function UsageSheet({ balance, plan, runs }: { balance: number | undefined; plan: string | undefined; runs: UsageRun[] }) {
  const credits = runs.reduce((n, r) => n + r.credits_charged, 0);
  const tin = runs.reduce((n, r) => n + r.input_tokens, 0);
  const tout = runs.reduce((n, r) => n + r.output_tokens, 0);
  const fmt = (n: number) => n.toLocaleString("id-ID");
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" aria-label="Lihat pemakaian kredit" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 font-mono text-xs tabular-nums">
          <Coins className="size-3.5 text-primary" /> {balance === undefined ? "…" : fmt(balance)}
        </button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Pemakaian kredit</SheetTitle>
          <SheetDescription>Saldo Anda dan apa saja yang dipakai di proyek ini.</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6">
          <div className="rounded-2xl bg-navy p-4 text-navy-foreground">
            <p className="label-mono opacity-70">Saldo sekarang{plan ? ` · paket ${plan}` : ""}</p>
            <p className="font-display text-4xl font-extrabold tabular-nums">{balance === undefined ? "…" : fmt(balance)}</p>
            <Button asChild size="sm" variant="secondary" className="mt-2"><Link to="/credits">Riwayat & paket</Link></Button>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[["Kredit dipakai", credits], ["Token masuk", tin], ["Token keluar", tout]].map(([label, value]) => (
              <div key={label} className="rounded-xl border p-2">
                <dd className="font-mono text-base font-semibold tabular-nums">{fmt(Number(value))}</dd>
                <dt className="text-[0.6875rem] text-muted-foreground">{label}</dt>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">Token adalah jumlah teks yang benar-benar dikirim ke dan diterima dari model, dicatat server untuk setiap proses.</p>
          <ul className="space-y-2">
            {runs.length === 0 ? <li className="text-sm text-muted-foreground">Belum ada pemakaian di proyek ini.</li> : null}
            {runs.map((r) => (
              <li key={r.id} className="rounded-xl border p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2">
                  <p className="truncate text-sm font-semibold">{KIND[r.kind] ?? r.kind} · {getModel(r.model)?.name ?? r.model}{r.kind === "build" ? ` · ${getMode(r.model, r.build_mode)?.name ?? r.build_mode}` : ""}</p>
                  <p className={cn("font-mono text-sm tabular-nums", r.credits_charged > 0 ? "text-foreground" : "text-muted-foreground")}>{r.credits_charged > 0 ? `−${r.credits_charged}` : "0"}</p>
                </div>
                <p className="truncate text-xs text-muted-foreground">{r.prompt}</p>
                <p className="mt-1 font-mono text-[0.6875rem] text-muted-foreground">
                  {r.model_slug ?? "—"} · {fmt(r.input_tokens)} masuk · {fmt(r.output_tokens)} keluar
                </p>
                <p className="text-[0.6875rem] text-muted-foreground">{STATUS[r.status] ?? r.status} · {timeAgo(r.started_at)}</p>
              </li>
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
