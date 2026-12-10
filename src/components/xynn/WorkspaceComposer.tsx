import { useAccess, useCredits } from "@/components/xynn/data";
import { WorkspaceComposer, type Attachment } from "@/components/xynn/WorkspaceComposer";
import { chatCost, type RunKind } from "@/lib/catalog";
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

const access = useAccess();
const [kind, setKind] = useState<RunKind>("build");
const [attachments, setAttachments] = useState<Attachment[]>([]);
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
    {model ? (
  <WorkspaceComposer
    value={prompt}
    onChange={setPrompt}
    kind={kind}
    onKind={setKind}
    attachments={attachments}
    onAttachments={setAttachments}
    onSend={() => void runBuild(prompt)}
    busy={building}
    model={model}
    mode={mode}
    allowed={access.data?.models}
    chatCost={chatCost(model.id)}
    balance={credits.data?.balance}
    onPick={(patch) => void updateProject(patch)}
  />
 ) : null}    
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
