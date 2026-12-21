import { motion } from "motion/react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  FileCode2,
  GitCompare,
  Loader2,
  Minus,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BUILD_STAGES, type FileChange, type RunKind } from "@/lib/catalog";
import { lineDiff } from "@/lib/diff";
import { MarkdownText } from "@/lib/MarkdownText";
import type { RunView } from "@/lib/run";
import { cn } from "@/lib/utils";
import { RobotMascot, type RobotMood } from "./RobotMascot";

const KIND_LABEL: Record<RunKind, string> = {
  build: "membangun",
  chat: "menjawab",
  plan: "menyusun rencana",
};

export function StageList({ view }: { view: RunView }) {
  return (
    <ol className="mt-3">
      {BUILD_STAGES.map((s, i) => {
        const st = view.stages[s.id]?.status ?? "idle";
        return (
          <li
            key={s.id}
            className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2.5 pb-3 last:pb-0"
          >
            {i < BUILD_STAGES.length - 1 ? (
              <span
                className={cn(
                  "absolute bottom-0 left-[0.7rem] top-6 w-px",
                  st === "done" ? "bg-primary" : "bg-border",
                )}
              />
            ) : null}
            <span
              className={cn(
                "z-10 grid size-6 place-items-center rounded-full border font-mono text-[0.625rem]",
                st === "done" && "border-primary bg-primary text-primary-foreground",
                st === "active" && "border-primary bg-background text-primary",
                st === "error" && "border-destructive bg-destructive text-destructive-foreground",
                (st === "idle" || st === "skipped") && "bg-background text-muted-foreground",
              )}
            >
              {st === "done" ? (
                <Check className="size-3" />
              ) : st === "active" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : st === "error" ? (
                <X className="size-3" />
              ) : st === "skipped" ? (
                <Minus className="size-3" />
              ) : (
                i + 1
              )}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "text-xs font-semibold",
                  (st === "idle" || st === "skipped") && "text-muted-foreground",
                )}
              >
                {s.label}
              </p>
              {view.stages[s.id]?.detail ? (
                <p className="break-words text-xs text-muted-foreground">
                  {view.stages[s.id]?.detail}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const STAGE_WORD: Record<string, { active: string; done: string }> = {
  model: { active: "Memilih model AI", done: "Model AI dipilih" },
  mode: { active: "Memilih mode build", done: "Mode build dipilih" },
  analysis: { active: "Menganalisis proyek", done: "Proyek dianalisis" },
  processing: { active: "Memproses permintaan", done: "Permintaan diproses" },
  files: { active: "Menulis file", done: "File ditulis" },
  save: { active: "Menyimpan hasil", done: "Hasil disimpan" },
  check: { active: "Mengecek error", done: "Error dicek" },
  result: { active: "Menyusun hasil akhir", done: "Hasil akhir siap" },
};

/** "6 mnt 44 dtk" style duration. */
function formatElapsed(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} dtk`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} mnt ${s % 60} dtk`;
  return `${Math.floor(m / 60)} jam ${m % 60} mnt`;
}

/** Four softly pulsing dots, the "still working" mark. */
function WorkingDots() {
  return (
    <span aria-hidden className="grid size-4 shrink-0 grid-cols-2 gap-0.75 p-px">
      {[0, 1, 3, 2].map((d) => (
        <span
          key={d}
          className="size-1.5 animate-pulse rounded-full bg-primary"
          style={{ animationDelay: `${d * 180}ms` }}
        />
      ))}
    </span>
  );
}

interface StepRow {
  key: string;
  label: string;
  detail?: string | undefined;
  state: "active" | "done" | "error";
  mono?: boolean;
}

function stepRows(view: RunView, filesActive: boolean): StepRow[] {
  const rows: StepRow[] = [];
  for (const s of BUILD_STAGES) {
    const st = view.stages[s.id];
    if (!st || st.status === "skipped") continue;
    const word = STAGE_WORD[s.id] ?? { active: s.label, done: s.label };
    const state = st.status === "error" ? "error" : st.status === "active" ? "active" : "done";
    rows.push({
      key: s.id,
      label:
        state === "active" ? word.active : state === "error" ? `${word.done} — gagal` : word.done,
      detail: st.detail,
      state,
    });
    if (s.id === "files") {
      view.files.forEach((path, i) => {
        const writing = filesActive && i === view.files.length - 1;
        rows.push({
          key: `file:${path}`,
          label: writing ? `Menulis ${path}` : `Menulis ${path}`,
          state: writing ? "active" : "done",
          mono: true,
        });
      });
    }
  }
  return rows;
}

/** The AI's steps as a quiet list of rows; a row with detail opens on tap. */
export function StepList({ view, filesActive = false }: { view: RunView; filesActive?: boolean }) {
  const rows = stepRows(view, filesActive);
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card/60">
      {rows.map((r) => (
        <li key={r.key}>
          {r.detail ? (
            <details className="group">
              <summary
                className={cn(
                  "flex cursor-pointer list-none items-center gap-1.5 px-3.5 py-2.5 text-sm [&::-webkit-details-marker]:hidden",
                  rowTone(r),
                )}
              >
                <span className={cn("min-w-0 truncate", r.mono && "font-mono text-xs")}>
                  {r.label}
                </span>
                {r.state === "active" ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin" />
                ) : null}
                <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
              </summary>
              <p className="break-words px-3.5 pb-2.5 text-xs leading-relaxed text-muted-foreground">
                {r.detail}
              </p>
            </details>
          ) : (
            <p className={cn("flex items-center gap-1.5 px-3.5 py-2.5 text-sm", rowTone(r))}>
              <span className={cn("min-w-0 truncate", r.mono && "font-mono text-xs")}>
                {r.label}
              </span>
              {r.state === "active" ? <Loader2 className="size-3.5 shrink-0 animate-spin" /> : null}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function rowTone(r: StepRow) {
  return r.state === "error"
    ? "text-destructive"
    : r.state === "active"
      ? "text-foreground"
      : "text-muted-foreground";
}

/** A run in progress, shown like the AI talking: its steps, what it is writing, and a running timer. */
/** Lunexa 2.2: the four pipeline steps, [1/4] to [4/4], as they arrive. */
export function LunexaSteps({ view, live = false }: { view: RunView; live?: boolean }) {
  if (!view.lunexa?.length) return null;
  const last = Math.max(...view.lunexa.map((r) => r.step));
  return (
    <ol className="space-y-1 rounded-xl border bg-secondary/40 p-2.5 font-mono text-xs" aria-label="Langkah Lunexa 2.2">
      {view.lunexa
        .slice()
        .sort((a, b) => a.step - b.step)
        .map((r) => (
          <li key={r.step} className="flex items-start gap-2">
            {live && r.step === last && !r.detail ? (
              <WorkingDots />
            ) : (
              <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            )}
            <span className="min-w-0">
              {r.text}
              {r.detail ? <span className="block text-muted-foreground">{r.detail}</span> : null}
            </span>
          </li>
        ))}
    </ol>
  );
}

export function LiveCard({
  kind,
  view,
  text,
  chars,
  elapsed,
  restored,
}: {
  kind: RunKind;
  view: RunView;
  text: string;
  chars: number;
  elapsed: number;
  restored: boolean;
}) {
  const [raw, setRaw] = useState(false);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, raw]);
  const current = BUILD_STAGES.find((s) => view.stages[s.id]?.status === "active");
  const doing = current
    ? (STAGE_WORD[current.id]?.active ?? current.label)
    : `Sedang ${KIND_LABEL[kind]}`;
  // A chat or plan reply streams as readable text; a build streams code, which stays behind the toggle.
  const prose = kind !== "build" && text.trim().length > 0;
  // The robot shows what the AI is doing: laptop for builds, a book for plans, talking for chat.
  const mood: RobotMood =
    kind === "build"
      ? "building"
      : kind === "plan"
        ? "writing"
        : text.trim().length > 0
          ? "talking"
          : "playing";
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-3"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <RobotMascot mood={mood} size={64} />
        <p className="min-w-0 text-sm font-semibold">
          XYNN AI sedang {KIND_LABEL[kind]}
          <span className="block truncate text-xs font-normal text-muted-foreground">{doing}</span>
        </p>
      </div>
      <StepList view={view} filesActive={view.stages.files?.status === "active"} />
      <LunexaSteps view={view} live />
      {prose ? (
        <MarkdownText
          text={text}
          className="font-serif leading-relaxed [&_li]:text-[0.975rem] [&_li]:leading-relaxed [&_p]:text-[0.975rem] [&_p]:leading-relaxed"
        />
      ) : null}
      {view.logs.length ? (
        <p className="font-serif text-[0.975rem] leading-relaxed">
          {view.logs[view.logs.length - 1]}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          onClick={() => setRaw((o) => !o)}
          aria-expanded={raw}
          className="inline-flex max-w-full items-center gap-2.5 py-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <WorkingDots />
          <span className="truncate">{doing}</span>
          <span className="shrink-0 tabular-nums">{formatElapsed(elapsed)}</span>
          <ChevronDown
            className={cn("size-3.5 shrink-0 transition-transform", raw && "rotate-180")}
          />
        </button>
        {restored ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Proses ini tetap jalan saat kamu keluar. Tampilan dipulihkan dari data tersimpan.
          </p>
        ) : null}
        {raw ? (
          <pre
            ref={box}
            className="mt-2 max-h-56 min-h-16 overflow-auto whitespace-pre-wrap break-words rounded-xl border bg-secondary/60 p-3 font-mono text-[0.6875rem] leading-relaxed text-foreground"
          >
            {text || "Menunggu kiriman pertama dari model…"}
            {chars > 0 ? `\n\n— ${chars.toLocaleString("id-ID")} karakter diterima` : ""}
          </pre>
        ) : null}
      </div>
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
export function ReviewCard({
  info,
  canPreview,
  onPreview,
  onChanges,
  onSuggest,
}: {
  info: ReviewInfo;
  canPreview: boolean;
  onPreview: () => void;
  onChanges: () => void;
  onSuggest: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const added = info.changes.reduce((n, c) => n + c.added, 0);
  const removed = info.changes.reduce((n, c) => n + c.removed, 0);
  const made = info.changes.filter((c) => c.status === "new").length;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3">
        <RobotMascot mood={info.issues ? "sad" : "excited"} size={56} />
        <p className="text-sm font-semibold">
          {info.issues ? "Yah… ada yang perlu dicek" : "Yeay, selesai!"}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex max-w-full items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        {info.issues ? (
          <TriangleAlert className="size-4 shrink-0 text-destructive" />
        ) : (
          <Check className="size-4 shrink-0 text-success" />
        )}
        <span className="truncate">
          {info.issues ? "Selesai, ada yang perlu dicek" : "Selesai"}
          {info.seconds !== null ? ` · ${formatElapsed(info.seconds)}` : ""} · {made} baru,{" "}
          {info.changes.length - made} diubah · <span className="text-success">+{added}</span>{" "}
          <span className="text-destructive">−{removed}</span>
        </span>
        <ChevronDown
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="space-y-2">
          {info.view ? <StepList view={info.view} /> : null}
          {info.view ? <LunexaSteps view={info.view} /> : null}
          <p className="font-mono text-xs text-muted-foreground">
            {info.credits} kredit · {info.tokensIn.toLocaleString("id-ID")} token masuk ·{" "}
            {info.tokensOut.toLocaleString("id-ID")} token keluar
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canPreview ? (
          <Button
            size="sm"
            onClick={onPreview}
            className="bg-brand text-primary-foreground hover:opacity-90"
          >
            <Eye /> Buka Live Preview
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={onChanges}>
          <GitCompare /> Lihat perubahan
        </Button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto">
        {["Perbaiki bug yang ada", "Rapikan tampilan untuk layar HP", "Tambahkan fitur: "].map(
          (q) => (
            <button
              key={q}
              type="button"
              onClick={() => onSuggest(q)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <Sparkles className="size-3" /> {q}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

const MAX_DIFF_LINES = 600;

export function DiffView({ before, after }: { before: string; after: string }) {
  const ops = lineDiff(before, after).filter(
    (op, i, all) => op.t !== "same" || all[i - 1]?.t !== "same" || all[i + 1]?.t !== "same",
  );
  const shown = ops.slice(0, MAX_DIFF_LINES);
  return (
    <pre className="max-h-96 overflow-auto rounded-xl bg-navy p-2 font-mono text-[0.6875rem] leading-relaxed text-navy-foreground">
      {shown.map((op, i) => (
        <span
          key={i}
          className={cn(
            "block whitespace-pre-wrap break-words px-1.5",
            op.t === "add" && "bg-success/25",
            op.t === "del" && "bg-destructive/30 line-through decoration-transparent",
            op.t === "same" && "opacity-55",
          )}
        >
          {op.t === "add" ? "+ " : op.t === "del" ? "− " : "  "}
          {op.text}
        </span>
      ))}
      {ops.length > shown.length ? (
        <span className="block px-1.5 opacity-70">
          … {ops.length - shown.length} baris lain tidak ditampilkan
        </span>
      ) : null}
    </pre>
  );
}

export function ChangeList({
  changes,
  current,
}: {
  changes: (FileChange & { before?: string })[];
  current: Map<string, string>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (changes.length === 0)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Belum ada perubahan dari build. Jalankan build dulu.
      </p>
    );
  return (
    <ul className="space-y-2">
      {changes.map((c) => (
        <li key={c.path} className="rounded-2xl border bg-card">
          <button
            type="button"
            onClick={() => setOpen(open === c.path ? null : c.path)}
            aria-expanded={open === c.path}
            className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-left"
          >
            <FileCode2 className="size-4 text-muted-foreground" />
            <span className="truncate font-mono text-xs">{c.path}</span>
            <span className="flex items-center gap-2 font-mono text-xs">
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5",
                  c.status === "new"
                    ? "bg-success/15 text-success"
                    : "bg-secondary text-foreground",
                )}
              >
                {c.status === "new" ? "Created" : "Modified"}
              </span>
              <span className="text-success">+{c.added}</span>
              <span className="text-destructive">−{c.removed}</span>
            </span>
          </button>
          {open === c.path ? (
            <div className="border-t p-2">
              <DiffView before={c.before ?? ""} after={current.get(c.path) ?? ""} />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
