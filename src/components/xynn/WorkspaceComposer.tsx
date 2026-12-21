import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowUp,
  AudioLines,
  ChevronDown,
  FileText,
  Loader2,
  Lock,
  Mic,
  Plus,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { MODELS, defaultMode, type ModeDef, type ModelDef, type RunKind } from "@/lib/catalog";
import { GeminiVersionSheet } from "./GeminiVersionSheet";
import { listPlugins } from "@/lib/plugins.functions";
import { audioAttachment, isAudioFile } from "@/lib/audio-attachment";
import { narrationText, type NarrationSegment } from "@/lib/lunexa";
import { sliceAudioBySilence } from "@/lib/story/audio-slicer";
import { creditPercent, filterCommands, slashQuery, type SlashCommand } from "@/lib/run";
import { cn } from "@/lib/utils";
import { BounceItem } from "./Bounce";
import { MemoryPanel } from "./MemoryPanel";

export interface Attachment {
  name: string;
  content: string;
  /** Set for a photo: a JPEG data URL the AI looks at. */
  image?: string;
  /** Set for an audio file: its length in seconds (the AI gets its name and length, not the sound). */
  audio?: number;
  /** Set for an audio file the browser could slice at its pauses: kept on this device for the preview. */
  narration?: { blob: Blob; type: string; segments: NarrationSegment[] };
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
const MAX_FILES = 4;
const MAX_IMAGES = 3;
const MAX_CHARS = 6000;

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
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
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as
      (new () => Recognizer) | undefined;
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
      if (e.error === "not-allowed" || e.error === "service-not-allowed")
        toast.error(
          "Izin mikrofon ditolak. Izinkan mikrofon di browser, atau buka situs ini di tab sendiri.",
        );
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

/** Photos are shrunk in the browser so they stay small enough to send along with the message. */
async function toJpeg(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function WorkspaceComposer(props: {
  /** For /mem and /mem-clear (the project's long-term memory). */
  projectId: string;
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
  quota: number | undefined;
  onTab: (tab: "preview" | "changes" | "code") => void;
  onPick: (patch: { model?: string; build_mode?: string }) => void;
  /** Active Gemini version label ("Gemini 3.5 Flash", "AI Otomatis → Gemini 4 Hydrogen"). */
  geminiVersion?: string | undefined;
  geminiLocked?: boolean | undefined;
  /** Build price for the active model version, resolved like the server does. */
  buildCost?: number | undefined;
  /** Price of each build mode for the active version. */
  costOf?: ((modeId: string, fallback: number) => number) | undefined;
  /** The typed text is a model command ("Ganti ke Hydrogen 4"): free, and allowed while a build runs. */
  isCommand?: boolean | undefined;
}) {
  const { value, onChange, kind, model, mode, allowed } = props;
  const [versionsOpen, setVersionsOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pick, setPick] = useState(0);
  /** /mem shows the memory list; /mem-clear opens it on the reset question. */
  const [memory, setMemory] = useState<null | "list" | "clear">(null);
  const mic = useDictation((said) => onChange(value ? `${value} ${said}` : said));
  const command = props.isCommand === true;
  const cost = command
    ? 0
    : kind === "build"
      ? (props.buildCost ?? mode?.cost ?? 0)
      : props.chatCost;
  const locked = allowed !== undefined && !allowed.includes(model.id);
  const short = props.balance !== undefined && props.balance < cost;
  const canSend = command
    ? value.trim().length > 0
    : !props.busy && !locked && !short && value.trim().length > 0;
  const percent = creditPercent(props.balance, Math.max(props.quota ?? 0, 100));
  const listPluginsFn = useServerFn(listPlugins);
  const { data: installedPlugins } = useQuery({
    queryKey: ["plugins"],
    queryFn: () => listPluginsFn(),
    staleTime: 60_000,
  });
  // Skills switched on in Plugin Hub; picking one puts "/<skill> " in the box and the server applies that skill.
  const pluginCommands = useMemo<SlashCommand[]>(() => {
    if (!installedPlugins) return [];
    const seen = new Set<string>();
    return installedPlugins
      .filter((p) => p.enabled && p.status === "installed")
      .flatMap((p) =>
        p.skills
          .filter((s) => s.enabled)
          .map((s) => ({
            id: s.id,
            label: s.name || `/${s.id}`,
            hint: p.name,
            badge: "SKILL",
            insert: `/${s.id} `,
          })),
      )
      .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  }, [installedPlugins]);

  const query = slashQuery(value);
  const commands = query === null ? [] : filterCommands(query, pluginCommands);
  const chosen = commands[Math.min(pick, commands.length - 1)];

  function runCommand(c: SlashCommand) {
    setPick(0);
    if (c.insert !== undefined) {
      onChange(c.insert);
      return;
    }
    const id = c.id;
    onChange("");
    if (id === "build" || id === "chat" || id === "plan") props.onKind(id);
    else if (id === "file") fileInput.current?.click();
    else if (id === "mic") mic.toggle();
    else if (id === "preview" || id === "changes") props.onTab(id);
    else if (id === "kode") props.onTab("code");
    else if (id === "mem") setMemory("list");
    else if (id === "mem-clear") setMemory("clear");
    else if (id === "perbaiki") {
      props.onKind("build");
      onChange("Perbaiki masalah ini: ");
    } else if (id === "jelaskan") {
      props.onKind("chat");
      onChange("Jelaskan cara kerja proyek ini dan apa saja isinya.");
    }
  }

  async function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...props.attachments];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) {
        toast.error(`Maksimal ${MAX_FILES} lampiran per pesan.`);
        break;
      }
      const name = f.name.replace(/[=\n]/g, " ").slice(0, 60);
      if (f.type.startsWith("image/")) {
        if (next.filter((a) => a.image).length >= MAX_IMAGES) {
          toast.error(`Maksimal ${MAX_IMAGES} foto per pesan.`);
          continue;
        }
        try {
          next.push({ name, content: "", image: await toJpeg(f) });
        } catch {
          toast.error(
            `${f.name}: foto ini tidak bisa dibuka di browser. Coba format JPG atau PNG.`,
          );
        }
        continue;
      }
      if (isAudioFile(f)) {
        const att: Attachment = await audioAttachment(f, name);
        // Lunexa: cut the narration at pauses >= 500 ms here in the browser; the AI gets the slice times as text.
        try {
          const parts = await sliceAudioBySilence(f, { minSilenceMs: 500 });
          const segments: NarrationSegment[] = parts.map((p) => ({
            index: p.index,
            start: p.startTime,
            end: p.endTime,
            duration: p.duration,
          }));
          const total = parts.length ? parts[parts.length - 1]!.endTime : att.audio ?? 0;
          att.content += `\n${narrationText(name, att.audio || total, segments)}`;
          att.narration = { blob: f, type: f.type || "audio/mpeg", segments };
          toast.success(`${name}: dipotong jadi ${segments.length} bagian di jeda hening.`);
        } catch (e) {
          toast.message(
            `${name}: audio tidak bisa dipotong otomatis (${e instanceof Error ? e.message : "gagal dibaca"}). Narasi memakai suara browser.`,
          );
        }
        next.push(att);
        continue;
      }
      if (f.type.startsWith("video/")) {
        toast.error(`${f.name}: video belum bisa dibaca AI di sini.`);
        continue;
      }
      const text = await f.text();
      if (text.includes("\u0000")) {
        toast.error(
          `${f.name}: jenis file ini belum bisa dibaca AI. Yang bisa: foto dan file berisi teks atau kode.`,
        );
        continue;
      }
      if (text.length > MAX_CHARS)
        toast.message(
          `${f.name} dipotong ke ${MAX_CHARS.toLocaleString("id-ID")} karakter pertama.`,
        );
      next.push({ name, content: text.slice(0, MAX_CHARS) });
    }
    props.onAttachments(next);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <form
      className="shrink-0 border-t bg-card px-3 pb-3 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen) runCommand(chosen);
        else if (canSend) props.onSend();
      }}
    >
      <div className="mx-auto max-w-3xl">
        <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <ModelSheet
            model={model}
            mode={mode}
            allowed={allowed}
            onPick={props.onPick}
            geminiVersion={props.geminiVersion}
            geminiLocked={props.geminiLocked}
            costOf={props.costOf}
            onOpenVersions={() => setVersionsOpen(true)}
          />
          <p className="font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
            {command ? "Perintah model · gratis" : `${cost} kredit / kirim`}
          </p>
          <GeminiVersionSheet
            open={versionsOpen}
            onOpenChange={setVersionsOpen}
            mode={mode?.id ?? "standard"}
          />
        </div>
        {percent !== null ? (
          <div
            className="mb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
            role="meter"
            aria-label="Sisa kredit"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className={cn(
                  "h-full rounded-full transition-[width]",
                  percent <= 20 ? "bg-destructive" : "bg-brand",
                )}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
              Sisa {percent}% ({props.balance ?? 0} kredit)
            </p>
          </div>
        ) : null}
        {locked ? (
          <p className="mb-1.5 flex items-center gap-1.5 rounded-xl bg-secondary px-2.5 py-1.5 text-xs">
            <Lock className="size-3.5 shrink-0" /> {model.name} hanya untuk paket {model.plan}.
            Ketuk nama model di atas untuk ganti.
          </p>
        ) : null}
        {short && !locked ? (
          <p className="mb-1.5 text-xs text-destructive">
            {percent === 0
              ? "Kredit sudah 0%, jadi belum bisa kirim lagi."
              : `Kredit tidak cukup untuk ${cost} kredit.`}{" "}
            <Link to="/credits" className="underline">
              Lihat kredit
            </Link>
          </p>
        ) : null}

        <div className="rounded-2xl border bg-background p-2 shadow-float focus-within:border-primary">
          {memory ? (
            <MemoryPanel
              key={`${props.projectId}-${memory}`}
              projectId={props.projectId}
              confirmClear={memory === "clear"}
              onClose={() => setMemory(null)}
            />
          ) : null}
          {commands.length ? (
            <ul
              role="listbox"
              aria-label="Perintah"
              className="mb-1.5 max-h-52 overflow-y-auto rounded-xl border bg-card p-1"
            >
              {commands.map((c) => (
                <li key={c.id} role="option" aria-selected={c.id === chosen?.id}>
                  <button
                    type="button"
                    onClick={() => runCommand(c)}
                    className={cn(
                      "grid w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-2 rounded-lg px-2 py-1.5 text-left",
                      c.id === chosen?.id && "bg-secondary",
                    )}
                  >
                    <span className="font-mono text-xs text-primary">/{c.id}</span>
                    <span className="min-w-0 truncate text-xs">
                      {c.badge ? (
                        <span className="mr-1 rounded-full bg-primary/15 px-1.5 py-px align-middle font-mono text-[9px] font-semibold text-primary">
                          {c.badge}
                        </span>
                      ) : null}
                      <span className="font-medium">{c.label}</span>{" "}
                      <span className="text-muted-foreground">· {c.hint}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : query !== null ? (
            <p className="mb-1.5 px-1.5 text-xs text-muted-foreground">
              Tidak ada perintah yang cocok dengan “{value}”.
            </p>
          ) : null}
          {props.attachments.length ? (
            <ul className="mb-1.5 flex flex-wrap gap-1.5">
              {props.attachments.map((a, i) => (
                <li
                  key={`${a.name}-${i}`}
                  className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary py-1 pl-1.5 pr-1 text-xs"
                >
                  {a.image ? (
                    <img
                      src={a.image}
                      alt=""
                      className="size-6 shrink-0 rounded-full object-cover"
                    />
                  ) : a.audio !== undefined ? (
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                      <AudioLines className="size-3.5" />
                    </span>
                  ) : (
                    <FileText className="ml-1 size-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {a.audio !== undefined ? `🎵 Audio: ${a.name}` : a.name}
                  </span>
                  {a.audio ? (
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {a.audio} detik
                    </span>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Lepas ${a.name}`}
                    onClick={() => props.onAttachments(props.attachments.filter((_, j) => j !== i))}
                    className="grid size-5 place-items-center rounded-full hover:bg-background"
                  >
                    <X className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <textarea
            aria-label="Pesan untuk AI"
            value={value}
            onChange={(e) => {
              setPick(0);
              onChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (commands.length) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setPick(
                    (n) =>
                      (Math.min(n, commands.length - 1) +
                        (e.key === "ArrowDown" ? 1 : commands.length - 1)) %
                      commands.length,
                  );
                } else if (e.key === "Enter" && chosen) {
                  e.preventDefault();
                  runCommand(chosen);
                } else if (e.key === "Escape") onChange("");
                return;
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canSend) props.onSend();
            }}
            rows={2}
            maxLength={8000}
            placeholder={`${PLACEHOLDER[kind]} Ketik / untuk perintah.`}
            className="block max-h-40 min-h-12 w-full resize-none bg-transparent px-1.5 py-1 text-sm outline-hidden placeholder:text-muted-foreground"
          />
          <div className="mt-1 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 pt-2">
            <div className="flex items-center gap-1">
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => void addFiles(e.target.files)}
              />
              <button
                type="button"
                aria-label="Lampirkan file atau foto"
                onClick={() => fileInput.current?.click()}
                className="grid size-9 place-items-center rounded-full border text-muted-foreground hover:text-foreground"
              >
                <Plus className="size-4" />
              </button>
              <button
                type="button"
                aria-label={mic.listening ? "Hentikan dikte" : "Dikte dengan suara"}
                aria-pressed={mic.listening}
                onClick={mic.toggle}
              >
                <BounceItem
                  active={mic.listening}
                  group="mic"
                  className={cn("size-9", !mic.listening && "border")}
                >
                  <Mic className="size-4" />
                </BounceItem>
              </button>
            </div>
            <div className="flex justify-center" role="radiogroup" aria-label="Mode">
              <div className="inline-flex items-center rounded-full bg-secondary p-0.5">
                {KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.id}
                    title={k.hint}
                    onClick={() => props.onKind(k.id)}
                  >
                    <BounceItem active={kind === k.id} group="kind" className="px-3 py-1.5 text-xs">
                      {k.label}
                    </BounceItem>
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={!canSend && !chosen}
              aria-label="Kirim"
              className="grid size-9 place-items-center rounded-full bg-brand text-primary-foreground transition-transform active:scale-90 disabled:opacity-40"
            >
              {props.busy && !command ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ArrowUp className="size-4" />
              )}
            </button>
          </div>
        </div>
        <p className="mt-1 text-center text-[0.6875rem] text-muted-foreground">
          {command
            ? "Perintah ganti model: tidak memotong kredit dan tidak mengubah file."
            : KINDS.find((k) => k.id === kind)?.hint}
        </p>
      </div>
    </form>
  );
}

function ModelSheet({
  model,
  mode,
  allowed,
  onPick,
  geminiVersion,
  geminiLocked,
  costOf,
  onOpenVersions,
}: {
  model: ModelDef;
  mode: ModeDef | undefined;
  allowed: string[] | undefined;
  onPick: (patch: { model?: string; build_mode?: string }) => void;
  geminiVersion?: string | undefined;
  geminiLocked?: boolean | undefined;
  costOf?: ((modeId: string, fallback: number) => number) | undefined;
  onOpenVersions: () => void;
}) {
  const [open, setOpen] = useState(false);
  const price = (id: string, fallback: number) =>
    model.id === "gemini" && costOf ? costOf(id, fallback) : fallback;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label="Ganti model AI"
          className="inline-flex min-w-0 max-w-full items-center gap-1 justify-self-start rounded-full border px-2.5 py-1 text-xs font-medium"
        >
          {geminiLocked && model.id === "gemini" ? <Lock className="size-3 shrink-0" /> : null}
          <span className="truncate">
            {model.name}
            {model.id === "gemini" && geminiVersion ? ` · ${geminiVersion}` : ""}
            {mode ? ` · ${mode.name}` : ""}
          </span>
          <ChevronDown className="size-3.5 shrink-0" />
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Model AI</SheetTitle>
          <SheetDescription>
            Model yang terkunci terbuka sesuai paket Anda. Pilihan berlaku untuk kiriman berikutnya.
          </SheetDescription>
        </SheetHeader>
        <div className="mx-auto w-full max-w-xl space-y-4 px-4 pb-6">
          <ul className="space-y-2">
            {MODELS.map((m) => {
              const open = allowed === undefined || allowed.includes(m.id);
              const active = m.id === model.id;
              const gemini = m.id === "gemini";
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={!open}
                    aria-pressed={active}
                    onClick={() => {
                      if (!active) onPick({ model: m.id, build_mode: defaultMode(m.id) });
                      if (gemini) {
                        setOpen(false);
                        onOpenVersions();
                      }
                    }}
                    className={cn(
                      "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border p-3 text-left",
                      active && "border-primary bg-secondary",
                      !open && "opacity-60",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {m.name}
                        {gemini && geminiVersion ? ` · ${geminiVersion}` : ""}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {m.vendor} ·{" "}
                        {open
                          ? gemini
                            ? "Ketuk untuk memilih versi Gemini"
                            : m.description
                          : `Mulai paket ${m.plan}`}
                      </span>
                    </span>
                    {open ? (
                      gemini ? (
                        <ChevronDown className="size-4 -rotate-90 text-muted-foreground" />
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground">
                          mulai {Math.min(...m.modes.map((x) => x.cost))} kredit
                        </span>
                      )
                    ) : (
                      <Lock className="size-4 text-muted-foreground" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <div>
            <p className="label-mono text-muted-foreground">
              Mode build · {model.name}
              {model.id === "gemini" && geminiVersion ? ` · ${geminiVersion}` : ""}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {model.modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.id === mode?.id}
                  onClick={() => onPick({ build_mode: m.id })}
                  className={cn(
                    "rounded-2xl border p-2.5 text-left",
                    m.id === mode?.id && "border-primary bg-secondary",
                  )}
                >
                  <span className="block text-sm font-semibold">
                    {m.name} · {price(m.id, m.cost)}
                  </span>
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
