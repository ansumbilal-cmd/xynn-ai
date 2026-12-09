import { motion } from "motion/react";
import { Check, ChevronDown, Eye, FileCode2, GitCompare, Loader2, Minus, Sparkles, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BUILD_STAGES, type FileChange, type RunKind } from "@/lib/catalog";
import { lineDiff } from "@/lib/diff";
import type { RunView } from "@/lib/run";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<RunKind, string> = { build: "membangun", chat: "menjawab", plan: "menyusun rencana" };

export function StageList({ view }: { view: RunView }) {
  return (
    <ol className="mt-3">
      {BUILD_STAGES.map((s, i) => {
        const st = view.stages[s.id]?.status ?? "idle";
        return (
          <li key={s.id} className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2.5 pb-3 last:pb-0">
            {i < BUILD_STAGES.length - 1 ? <span className={cn("absolute bottom-0 left-[0.7rem] top-6 w-px", st === "done" ? "bg-primary" : "bg-border")} /> : null}
            <span
              className={cn(
                "z-10 grid size-6 place-items-center rounded-full border font-mono text-[0.625rem]",
                st === "done" && "border-primary bg-primary text-primary-foreground",
                st === "active" && "border-primary bg-background text-primary",
                st === "error" && "border-destructive bg-destructive text-destructive-foreground",
                (st === "idle" || st === "skipped") && "bg-background text-muted-foreground",
              )}
            >
              {st === "done" ? <Check className="size-3" /> : st === "active" ? <Loader2 className="size-3 animate-spin" /> : st === "error" ? <X className="size-3" /> : st === "skipped" ? <Minus className="size-3" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cn("text-xs font-semibold", (st === "idle" || st === "skipped") && "text-muted-foreground")}>{s.label}</p>
              {view.stages[s.id]?.detail ? <p className="break-words text-xs text-muted-foreground">{view.stages[s.id]?.detail}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Switch<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; label: string }) {
  return (
    <div className="inline-flex rounded-full border bg-background p-0.5" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)} className={cn("rounded-full px-3 py-1 text-xs font-medium", value === o.id ? "bg-navy text-navy-foreground" : "text-muted-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A run in progress: what the AI is sending right now, the files it has started, and the real stages. */
export function LiveCard({ kind, view, text, chars, elapsed, restored }: { kind: RunKind; view: RunView; text: string; chars: number; elapsed: number; restored: boolean }) {
  const [tab, setTab] = useState<"stream" | "changes">("stream");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, tab]);
  const done = BUILD_STAGES.filter((s) => view.stages[s.id]?.status === "done" || view.stages[s.id]?.status === "skipped").length;
  const current = BUILD_STAGES.find((s) => view.stages[s.id]?.status === "active");
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border bg-card p-3.5 shadow-float" aria-live="polite">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
          <span className="truncate">XYNN AI sedang {KIND_LABEL[kind]}</span>
        </p>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{elapsed} dtk</span>
      </div>
      {restored ? <p className="mt-1 text-xs text-muted-foreground">Proses ini tetap berjalan saat Anda keluar. Tampilan dipulihkan dari data tersimpan.</p> : null}
      <div className="relative mt-2.5 h-1 overflow-hidden rounded-full bg-secondary">
        <motion.div className="h-full rounded-full bg-brand" animate={{ width: `${(done / BUILD_STAGES.length) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
        <span className="scan-bar absolute inset-y-0 w-1/3 bg-linear-to-r from-transparent via-background/70 to-transparent" />
      </div>
      <p className="mt-1.5 truncate text-xs text-muted-foreground">
        {done}/{BUILD_STAGES.length} tahap{current ? ` · ${current.label}` : ""}{chars > 0 ? ` · ${chars.toLocaleString("id-ID")} karakter diterima` : ""}
      </p>

      {kind === "build" ? (
        <div className="mt-3">
          <Switch label="Tampilan proses" value={tab} onChange={setTab} options={[{ id: "stream", label: "Transmisi" }, { id: "changes", label: `Changes${view.files.length ? ` · ${view.files.length}` : ""}` }]} />
        </div>
      ) : null}

      {tab === "stream" || kind !== "build" ? (
        <pre ref={box} className="mt-2 max-h-56 min-h-16 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-navy p-3 font-mono text-[0.6875rem] leading-relaxed text-navy-foreground">
          {text || "Menunggu kiriman pertama dari model…"}
          <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-navy-foreground align-middle" />
        </pre>
      ) : (
        <ul className="mt-2 space-y-1">
          {view.files.length === 0 ? <li className="text-xs text-muted-foreground">Belum ada file yang ditulis.</li> : null}
          {view.files.map((path, i) => {
            const writing = i === view.files.length - 1 && view.stages.files?.status === "active";
            return (
              <li key={path} className="flex items-center gap-2 rounded-lg bg-secondary px-2.5 py-1.5 font-mono text-xs">
                {writing ? <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" /> : <Check className="size-3.5 shrink-0 text-success" />}
                <span className="min-w-0 flex-1 truncate">{path}</span>
                <span className="shrink-0 text-muted-foreground">{writing ? "ditulis" : "diterima"}</span>
              </li>
            );
          })}
        </ul>
      )}

      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">
        Lihat proses pengerjaan <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open ? <StageList view={view} /> : null}
      {view.logs.length ? <p className="mt-2 text-xs text-muted-foreground">{view.logs[view.logs.length - 1]}</p> : null}
    </motion.div>
  );
}

export interface ReviewInfo {
  changes: FileChange[];
  issues: boolean;
  seconds: number | null;
  credits: number;
  tokensIn: number;
  tokensOut: number;
  view: RunView | null;
}

/** Shown under the AI's message once a build is saved: what changed, and where to look. */
export function ReviewCard({ info, canPreview, onPreview, onChanges, onSuggest }: { info: ReviewInfo; canPreview: boolean; onPreview: () => void; onChanges: () => void; onSuggest: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const added = info.changes.reduce((n, c) => n + c.added, 0);
  const removed = info.changes.reduce((n, c) => n + c.removed, 0);
  const made = info.changes.filter((c) => c.status === "new").length;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border bg-card p-3.5 shadow-float">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span className={cn("grid size-6 place-items-center rounded-full text-primary-foreground", info.issues ? "bg-destructive" : "bg-success")}>
          {info.issues ? <TriangleAlert className="size-3.5" /> : <Check className="size-3.5" />}
        </span>
        {info.issues ? "Selesai, ada yang perlu dicek" : "Selesai — siap direview"}
      </p>
      <p className="mt-1.5 font-mono text-xs text-muted-foreground">
        {made} file baru · {info.changes.length - made} diubah · <span className="text-success">+{added}</span> <span className="text-destructive">−{removed}</span>
        {info.seconds !== null ? ` · ${info.seconds} dtk` : ""}
      </p>
      <p className="font-mono text-xs text-muted-foreground">
        {info.credits} kredit · {info.tokensIn.toLocaleString("id-ID")} token masuk · {info.tokensOut.toLocaleString("id-ID")} token keluar
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canPreview ? <Button size="sm" onClick={onPreview} className="bg-brand text-primary-foreground hover:opacity-90"><Eye /> Buka Live Preview</Button> : null}
        <Button size="sm" variant="outline" onClick={onChanges}><GitCompare /> Lihat perubahan</Button>
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto">
        {["Perbaiki bug yang ada", "Rapikan tampilan untuk layar HP", "Tambahkan fitur: "].map((q) => (
          <button key={q} type="button" onClick={() => onSuggest(q)} className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">
            <Sparkles className="size-3" /> {q}
          </button>
        ))}
      </div>
      {info.view ? (
        <>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">
            Lihat proses pengerjaan <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
          </button>
          {open ? <StageList view={info.view} /> : null}
        </>
      ) : null}
    </motion.div>
  );
}

const MAX_DIFF_LINES = 600;

export function DiffView({ before, after }: { before: string; after: string }) {
  const ops = lineDiff(before, after).filter((op, i, all) => op.t !== "same" || all[i - 1]?.t !== "same" || all[i + 1]?.t !== "same");
  const shown = ops.slice(0, MAX_DIFF_LINES);
  return (
    <pre className="max-h-96 overflow-auto rounded-xl bg-navy p-2 font-mono text-[0.6875rem] leading-relaxed text-navy-foreground">
      {shown.map((op, i) => (
        <span key={i} className={cn("block whitespace-pre-wrap break-words px-1.5", op.t === "add" && "bg-success/25", op.t === "del" && "bg-destructive/30 line-through decoration-transparent", op.t === "same" && "opacity-55")}>
          {op.t === "add" ? "+ " : op.t === "del" ? "− " : "  "}{op.text}
        </span>
      ))}
      {ops.length > shown.length ? <span className="block px-1.5 opacity-70">… {ops.length - shown.length} baris lain tidak ditampilkan</span> : null}
    </pre>
  );
}

export function ChangeList({ changes, current }: { changes: (FileChange & { before?: string })[]; current: Map<string, string> }) {
  const [open, setOpen] = useState<string | null>(null);
  if (changes.length === 0) return <p className="p-6 text-sm text-muted-foreground">Belum ada perubahan dari build. Jalankan build dulu.</p>;
  return (
    <ul className="space-y-2">
      {changes.map((c) => (
        <li key={c.path} className="rounded-2xl border bg-card">
          <button type="button" onClick={() => setOpen(open === c.path ? null : c.path)} aria-expanded={open === c.path} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-left">
            <FileCode2 className="size-4 text-muted-foreground" />
            <span className="truncate font-mono text-xs">{c.path}</span>
            <span className="flex items-center gap-2 font-mono text-xs">
              <span className={cn("rounded-full px-1.5 py-0.5", c.status === "new" ? "bg-success/15 text-success" : "bg-secondary text-foreground")}>{c.status === "new" ? "Created" : "Modified"}</span>
              <span className="text-success">+{c.added}</span>
              <span className="text-destructive">−{c.removed}</span>
            </span>
          </button>
          {open === c.path ? <div className="border-t p-2"><DiffView before={c.before ?? ""} after={current.get(c.path) ?? ""} /></div> : null}
        </li>
      ))}
    </ul>
  );
}
