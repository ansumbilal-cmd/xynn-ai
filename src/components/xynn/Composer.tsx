import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, AudioLines, Coins, ImageIcon, Loader2, Mic, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { defaultMode, getMode, getModel, getTool, type ModeId, type ModelId } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { activeLabel, previewGemini, versionCost } from "@/lib/gemini-versions";
import { useAccess, useCredits, useModelState } from "./data";
import { GeminiVersionSheet } from "./GeminiVersionSheet";
import { audioAttachment, isAudioFile } from "@/lib/audio-attachment";
import { narrationText, type NarrationSegment } from "@/lib/lunexa";
import { saveNarration } from "@/lib/narration-store";
import { sliceAudioBySilence } from "@/lib/story/audio-slicer";
import { useMe } from "./data";
import { ModeSelector, ModelSelector, ToolSelector } from "./selectors";

export const IDEA_KEY = "xynn:idea";
export const autostartKey = (id: string) => `xynn:autostart:${id}`;
export const autostartAttachmentsKey = (id: string) => `xynn:autostart:att:${id}`;

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((e: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

export interface StudioAttachment {
  name: string;
  content: string;
  image?: string;
  /** Audio length in seconds, for an attached audio file. */
  audio?: number;
}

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

function Step({
  n,
  title,
  hint,
  children,
}: {
  n: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ type: "spring", stiffness: 160, damping: 22 }}
      className="grid gap-3 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8"
    >
      <div>
        <p className="label-mono text-primary">{n}</p>
        <h2 className="text-lg font-bold">{title}</h2>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </motion.section>
  );
}

export function Composer({ fixedTool }: { fixedTool?: string }) {
  const [prompt, setPrompt] = useState("");
  const [name, setName] = useState("");
  const [toolId, setToolId] = useState(fixedTool ?? "website-builder");
  const [modelId, setModelId] = useState<ModelId>("gemini");
  const [modeId, setModeId] = useState<ModeId>(defaultMode("gemini"));
  const [listening, setListening] = useState(false);
  const [attachments, setAttachments] = useState<StudioAttachment[]>([]);
  const rec = useRef<Recognizer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const userId = useMe().data?.id ?? null;
  const narration = useRef<{ name: string; type: string; blob: Blob; segments: NarrationSegment[] } | null>(null);

  const credits = useCredits();
  const access = useAccess();
  const modelState = useModelState();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    const idea = sessionStorage.getItem(IDEA_KEY);
    if (idea) {
      setPrompt(idea);
      sessionStorage.removeItem(IDEA_KEY);
    }
  }, []);

  function toggleMic() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as
      (new () => Recognizer) | undefined;
    if (!Ctor) {
      toast.error("Browser belum mendukung dikte suara. Coba gunakan Google Chrome.");
      return;
    }
    const r = new Ctor();
    r.lang = "id-ID";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let said = "";
      for (let i = e.results.length - 1; i < e.results.length; i++) {
        const res = e.results[i];
        if (res?.isFinal) said += res[0]?.transcript ?? "";
      }
      if (said.trim()) {
        setPrompt((prev) => (prev ? `${prev} ${said.trim()}` : said.trim()));
      }
    };
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      setListening(false);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        toast.error("Izin mikrofon ditolak. Izinkan mikrofon di browser.");
      }
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      toast.error("Mikrofon tidak bisa dinyalakan.");
    }
  }

  async function handleFile(files: FileList | null) {
    if (!files || files.length === 0) return;
    const f = files[0];
    if (!f) return;

    if (attachments.length >= 4) {
      toast.error("Maksimal 4 lampiran.");
      return;
    }

    if (f.type.startsWith("image/")) {
      try {
        const jpeg = await toJpeg(f);
        setAttachments((prev) => [
          ...prev,
          { name: f.name.slice(0, 40), content: "", image: jpeg },
        ]);
        toast.success(`Foto ${f.name} berhasil dilampirkan.`);
      } catch {
        toast.error("Foto tidak bisa diproses.");
      }
    } else if (isAudioFile(f)) {
      const name = f.name.replace(/[=\n]/g, " ").slice(0, 40);
      const att = await audioAttachment(f, name);
      // Lunexa: slice at pauses >= 500 ms in the browser; the MP3 itself stays on this device.
      try {
        const parts = await sliceAudioBySilence(f, { minSilenceMs: 500 });
        const segments: NarrationSegment[] = parts.map((p) => ({
          index: p.index,
          start: p.startTime,
          end: p.endTime,
          duration: p.duration,
        }));
        att.content += `\n${narrationText(name, att.audio || (parts.at(-1)?.endTime ?? 0), segments)}`;
        narration.current = { name, type: f.type || "audio/mpeg", blob: f, segments };
        toast.success(`Audio ${f.name} dilampirkan dan dipotong jadi ${segments.length} bagian.`);
      } catch {
        toast.success(`Audio ${f.name} berhasil dilampirkan.`);
      }
      setAttachments((prev) => [...prev, att]);
    } else {
      const text = await f.text();
      if (text.includes("\u0000")) {
        toast.error(`${f.name} bukan file teks yang didukung.`);
        return;
      }
      setAttachments((prev) => [
        ...prev,
        { name: f.name.slice(0, 40), content: text.slice(0, 4000) },
      ]);
      toast.success(`${f.name} berhasil dilampirkan.`);
    }

    if (fileInput.current) fileInput.current.value = "";
  }

  function removeAttachment(idx: number) {
    if (attachments[idx]?.audio !== undefined) narration.current = null;
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  }

  const tool = getTool(toolId);
  const model = getModel(modelId);
  const mode = getMode(modelId, modeId);
  const balance = credits.data?.balance;
  // The Gemini version and its price, resolved by the same rule the build server uses.
  const gemini =
    modelId === "gemini" && mode && modelState.data
      ? previewGemini(
          modelState.data,
          { prompt, toolId, fileCount: 0, mode: mode.id, kind: "build", escalate: false },
          mode.cost,
        )
      : null;
  const buildCost = gemini?.cost ?? mode?.cost ?? 0;
  const short = mode !== undefined && balance !== undefined && balance < buildCost;
  const activeVersion =
    gemini && gemini.source === "auto"
      ? `AI Otomatis → ${gemini.label}`
      : activeLabel(modelState.data);
  const geminiCosts =
    modelState.data && gemini
      ? (getModel("gemini")?.modes ?? []).map((m) => versionCost(gemini.versionId, m.id, m.cost))
      : undefined;

  const create = useMutation({
    mutationFn: async () => {
      if (!tool || !mode) throw new Error("Pilihan belum lengkap.");
      const projectName = name.trim() || prompt.trim().slice(0, 48) || tool.name;
      const { data, error } = await supabase
        .from("projects")
        .insert({
          name: projectName,
          tool_id: tool.id,
          category: tool.category,
          model: modelId,
          build_mode: mode.id,
          prompt: prompt.trim(),
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      if (narration.current && userId)
        await saveNarration(userId, id, narration.current).catch(() => undefined);
      sessionStorage.setItem(autostartKey(id), prompt.trim());
      if (attachments.length > 0) {
        sessionStorage.setItem(autostartAttachmentsKey(id), JSON.stringify(attachments));
      }
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void navigate({ to: "/workspace/$projectId", params: { projectId: id } });
    },
    onError: () => toast.error("Proyek gagal dibuat. Coba lagi."),
  });

  return (
    <form
      className="space-y-10"
      onSubmit={(e) => {
        e.preventDefault();
        if (prompt.trim().length < 3) {
          toast.error("Tulis ide Anda dulu.");
          return;
        }
        create.mutate();
      }}
    >
      <Step
        n="01"
        title="Ide Anda"
        hint="Jelaskan apa yang ingin dibuat. Anda juga bisa melampirkan foto referensi."
      >
        <div className="rounded-2xl border bg-card p-3 shadow-float">
          <Label htmlFor="idea" className="sr-only">
            Prompt
          </Label>
          <Textarea
            id="idea"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={8000}
            rows={4}
            placeholder={tool?.placeholder || "Ceritakan ide Anda…"}
            className="min-h-28 resize-y border-0 bg-transparent text-base shadow-none focus-visible:ring-0"
          />

          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2 pt-2">
              {attachments.map((att, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 rounded-lg border bg-secondary/60 px-2 py-1 text-xs"
                >
                  {att.image ? (
                    <img src={att.image} alt={att.name} className="size-5 rounded object-cover" />
                  ) : att.audio !== undefined ? (
                    <AudioLines className="size-3.5 text-primary" />
                  ) : (
                    <ImageIcon className="size-3.5 text-muted-foreground" />
                  )}
                  <span className="max-w-28 truncate font-medium">
                    {att.audio !== undefined ? `🎵 ${att.name}` : att.name}
                  </span>
                  {att.audio ? (
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {att.audio} detik
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => removeAttachment(i)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed px-1 pt-3">
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInput}
                type="file"
                hidden
                accept="image/*,audio/mpeg,audio/wav,audio/m4a,audio/*,.mp3,.wav,.m4a,.txt,.md,.html,.css,.js,.ts,.json,.csv"
                onChange={(e) => void handleFile(e.target.files)}
              />
              <button
                type="button"
                aria-label="Lampirkan foto atau file"
                onClick={() => fileInput.current?.click()}
                className="grid size-8 place-items-center rounded-full border text-muted-foreground hover:text-foreground hover:bg-secondary"
              >
                <Plus className="size-4" />
              </button>
              <button
                type="button"
                aria-label={listening ? "Hentikan dikte" : "Dikte suara"}
                onClick={toggleMic}
                className={cn(
                  "grid size-8 place-items-center rounded-full border transition-colors",
                  listening
                    ? "border-primary bg-primary text-primary-foreground animate-pulse"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary",
                )}
              >
                <Mic className="size-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center gap-2 min-w-48 justify-end">
              <Label htmlFor="project-name" className="label-mono text-muted-foreground shrink-0">
                Project name
              </Label>
              <Input
                id="project-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                placeholder="Opsional — diisi otomatis dari ide"
                className="h-8 max-w-xs flex-1"
              />
            </div>
          </div>
        </div>
      </Step>

      {fixedTool ? null : (
        <Step
          n="02"
          title="Tools"
          hint="Tool menentukan jenis hasil: proyek dengan preview, atau jawaban teks."
        >
          <ToolSelector value={toolId} onChange={setToolId} />
        </Step>
      )}

      <Step
        n={fixedTool ? "02" : "03"}
        title="AI Model"
        hint="Bisa diganti kapan saja sebelum build berikutnya."
      >
        <ModelSelector
          allowed={access.data?.models}
          value={modelId}
          onChange={(id) => {
            if (id !== modelId) setModeId(defaultMode(id));
            setModelId(id);
          }}
          geminiLabel={activeVersion}
          geminiCosts={geminiCosts}
          onOpenGemini={() => setVersionsOpen(true)}
        />
        <GeminiVersionSheet open={versionsOpen} onOpenChange={setVersionsOpen} mode={modeId} />
      </Step>

      <Step
        n={fixedTool ? "03" : "04"}
        title="Build Mode"
        hint={
          modelId === "astra" ? "Mode khusus GPT-6 Astra." : "Mode yang didukung integrasi Gemini."
        }
      >
        <ModeSelector
          model={modelId}
          value={modeId}
          onChange={setModeId}
          costOf={
            gemini ? (id, fallback) => versionCost(gemini.versionId, id, fallback) : undefined
          }
        />
      </Step>

      <div className="sticky bottom-24 z-20 sm:bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-navy p-3 pl-5 text-navy-foreground shadow-float">
        <div className="flex items-center gap-3">
          <Coins className="size-5 text-brand" />
          <div className="text-xs">
            <p className="font-semibold">
              {model?.name ?? "Model"}
              {modelId === "gemini"
                ? ` · ${gemini?.label ?? activeLabel(modelState.data)}`
                : ""} · {mode?.name ?? "Pilih mode"}
            </p>
            <p className="text-navy-foreground/70">
              Estimasi biaya build:{" "}
              <span className="font-mono text-navy-foreground">{buildCost}</span> kredit
              {balance !== undefined ? (
                <span>
                  {" "}
                  • Saldo: <span className="font-mono">{balance}</span>
                </span>
              ) : null}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {short ? (
            <Button asChild size="sm" variant="destructive">
              <Link to="/credits">Beli Kredit</Link>
            </Button>
          ) : (
            <Button
              type="submit"
              disabled={create.isPending || !prompt.trim()}
              className="bg-brand text-primary-foreground hover:opacity-90"
            >
              {create.isPending ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              Mulai Build
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
