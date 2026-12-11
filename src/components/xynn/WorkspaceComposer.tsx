import { Link } from "@tanstack/react-router";
import { ArrowUp, ChevronDown, FileText, Loader2, Lock, Mic, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MODELS, defaultMode, type ModeDef, type ModelDef, type RunKind } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { BounceItem } from "./Bounce";

export interface Attachment {
  name: string;
  content: string;
}

const KINDS: { id: RunKind; label: string; hint: string }[] = [
  { id: "chat", label: "Chat", hint: "Tanya jawab. File tidak diubah." },
  { id: "build", label: "Build", hint: "AI menulis dan mengubah file proyek." },
  { id: "plan", label: "Plan", hint: "AI menyusun rencana dulu. File tidak diubah." },
];
const PLACEHOLDER: Record<RunKind, string> = {
  build: "Jelaskan yang ingin dibuat atau diubah…",
  chat: "Tanya apa saja tentang proyek ini…",
  plan: "Ceritakan idenya, AI menyusun rencananya…",
};
const MAX_FILES = 2;
const MAX_CHARS = 6000;

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

/** Dictation through the browser's own speech recognition; nothing is recorded or uploaded by the app. */
function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  function toggle() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as (new () => Recognizer) | undefined;
    if (!Ctor) {
      toast.error("Browser ini belum mendukung dikte suara. Coba pakai Chrome.");
      return;
    }
    const r = new Ctor();
    r.lang = "id-ID";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let said = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res?.isFinal) said += res[0]?.transcript ?? "";
      }
      if (said.trim()) onText(said.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      setListening(false);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast.error("Izin mikrofon ditolak. Izinkan mikrofon di browser, atau buka situs ini di tab sendiri.");
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      toast.error("Mikrofon tidak bisa dinyalakan.");
    }
  }
  return { listening, toggle };
}

export function WorkspaceComposer(props: {
  value: string;
  onChange: (v: string) => void;
  kind: RunKind;
  onKind: (k: RunKind) => void;
  attachments: Attachment[];
  onAttachments: (a: Attachment[]) => void;
  onSend: () => void;
  busy: boolean;
  model: ModelDef;
  mode: ModeDef | undefined;
  allowed: string[] | undefined;
  chatCost: number;
  balance: number | undefined;
  onPick: (patch: { model?: string; build_mode?: string }) => void;
}) {
  const { value, onChange, kind, model, mode, allowed } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  const mic = useDictation((said) => onChange(value ? `${value} ${said}` : said));
  const cost = kind === "build" ? (mode?.cost ?? 0) : props.chatCost;
  const locked = allowed !== undefined && !allowed.includes(model.id);
  const short = props.balance !== undefined && props.balance < cost;
  const canSend = !props.busy && !locked && !short && value.trim().length > 0;

  async function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...props.attachments];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) {
        toast.error(`Maksimal ${MAX_FILES} file per pesan.`);
        break;
      }
      if (f.type.startsWith("image/") || f.type.startsWith("video/") || f.type.startsWith("audio/")) {
        toast.error(`${f.name}: gambar, video dan audio belum bisa dibaca AI di sini. Lampirkan file teks atau kode.`);
        continue;
      }
      const text = await f.text();
      if (text.includes("\u0000")) {
        toast.error(`${f.name} bukan file teks.`);
        continue;
      }
      if (text.length > MAX_CHARS) toast.message(`${f.name} dipotong ke ${MAX_CHARS.toLocaleString("id-ID")} karakter pertama.`);
      next.push({ name: f.name.replace(/[=\n]/g, " ").slice(0, 60), content: text.slice(0, MAX_CHARS) });
    }
    props.onAttachments(next);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <form
      className="shrink-0 border-t bg-card px-3 pb-3 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) props.onSend();
      }}
    >
      <div className="mx-auto max-w-3xl">
        <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <ModelSheet model={model} mode={mode} allowed={allowed} busy={props.busy} onPick={props.onPick} />
          <p className="font-mono text-[0.6875rem] tabular-nums text-muted-foreground">{cost} kredit / kirim</p>
        </div>
        {locked ? (
          <p className="mb-1.5 flex items-center gap-1.5 rounded-xl bg-secondary px-2.5 py-1.5 text-xs">
            <Lock className="size-3.5 shrink-0" /> {model.name} hanya untuk paket {model.plan}. Ketuk nama model di atas untuk ganti.
          </p>
        ) : null}
        {short && !locked ? (
          <p className="mb-1.5 text-xs text-destructive">Kredit tidak cukup untuk {cost} kredit. <Link to="/credits" className="underline">Lihat kredit</Link></p>
        ) : null}

        <div className="rounded-2xl border bg-background p-2 shadow-float focus-within:border-primary">
          {props.attachments.length ? (
            <ul className="mb-1.5 flex flex-wrap gap-1.5">
              {props.attachments.map((a, i) => (
                <li key={`${a.name}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary py-1 pl-2.5 pr-1 text-xs">
                  <FileText className="size-3.5 shrink-0" />
                  <span className="truncate">{a.name}</span>
                  <button type="button" aria-label={`Lepas ${a.name}`} onClick={() => props.onAttachments(props.attachments.filter((_, j) => j !== i))} className="grid size-5 place-items-center rounded-full hover:bg-background"><X className="size-3" /></button>
                </li>
              ))}
            </ul>
          ) : null}
          <textarea
            aria-label="Pesan untuk AI"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canSend) props.onSend();
            }}
            rows={2}
            maxLength={8000}
            placeholder={PLACEHOLDER[kind]}
            className="block max-h-40 min-h-12 w-full resize-none bg-transparent px-1.5 py-1 text-sm outline-hidden placeholder:text-muted-foreground"
          />
          <div className="mt-1 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 pt-2">
            <div className="flex items-center gap-1">
              <input ref={fileInput} type="file" multiple hidden accept=".txt,.md,.html,.css,.js,.ts,.json,.csv,.xml,.svg,text/*" onChange={(e) => void addFiles(e.target.files)} />
              <button type="button" aria-label="Lampirkan file" onClick={() => fileInput.current?.click()} className="grid size-9 place-items-center rounded-full border text-muted-foreground hover:text-foreground"><Plus className="size-4" /></button>
              <button type="button" aria-label={mic.listening ? "Hentikan dikte" : "Dikte dengan suara"} aria-pressed={mic.listening} onClick={mic.toggle}>
                <BounceItem active={mic.listening} group="mic" className={cn("size-9", !mic.listening && "border")}><Mic className="size-4" /></BounceItem>
              </button>
            </div>
            <div className="flex justify-center" role="radiogroup" aria-label="Mode">
              <div className="inline-flex items-center rounded-full bg-secondary p-0.5">
                {KINDS.map((k) => (
                  <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} title={k.hint} onClick={() => props.onKind(k.id)}>
                    <BounceItem active={kind === k.id} group="kind" className="px-3 py-1.5 text-xs">{k.label}</BounceItem>
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" disabled={!canSend} aria-label="Kirim" className="grid size-9 place-items-center rounded-full bg-brand text-primary-foreground transition-transform active:scale-90 disabled:opacity-40">
              {props.busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            </button>
          </div>
        </div>
        <p className="mt-1 text-center text-[0.6875rem] text-muted-foreground">{KINDS.find((k) => k.id === kind)?.hint}</p>
      </div>
    </form>
  );
}

function ModelSheet({ model, mode, allowed, busy, onPick }: { model: ModelDef; mode: ModeDef | undefined; allowed: string[] | undefined; busy: boolean; onPick: (patch: { model?: string; build_mode?: string }) => void }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" disabled={busy} aria-label="Ganti model AI" className="inline-flex min-w-0 max-w-full items-center gap-1 justify-self-start rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-50">
          <span className="truncate">{model.name}{mode ? ` · ${mode.name}` : ""}</span>
          <ChevronDown className="size-3.5 shrink-0" />
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Model AI</SheetTitle>
          <SheetDescription>Model yang terkunci terbuka sesuai paket Anda.</SheetDescription>
        </SheetHeader>
        <div className="mx-auto w-full max-w-xl space-y-4 px-4 pb-6">
          <ul className="space-y-2">
            {MODELS.map((m) => {
              const open = allowed === undefined || allowed.includes(m.id);
              const active = m.id === model.id;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={!open}
                    aria-pressed={active}
                    onClick={() => onPick({ model: m.id, build_mode: defaultMode(m.id) })}
                    className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border p-3 text-left", active && "border-primary bg-secondary", !open && "opacity-60")}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{m.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{m.vendor} · {open ? m.description : `Mulai paket ${m.plan}`}</span>
                    </span>
                    {open ? <span className="font-mono text-xs text-muted-foreground">mulai {Math.min(...m.modes.map((x) => x.cost))} kredit</span> : <Lock className="size-4 text-muted-foreground" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <div>
            <p className="label-mono text-muted-foreground">Mode build · {model.name}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {model.modes.map((m) => (
                <button key={m.id} type="button" aria-pressed={m.id === mode?.id} onClick={() => onPick({ build_mode: m.id })} className={cn("rounded-2xl border p-2.5 text-left", m.id === mode?.id && "border-primary bg-secondary")}>
                  <span className="block text-sm font-semibold">{m.name} · {m.cost}</span>
                  <span className="block text-xs text-muted-foreground">{m.tagline}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
