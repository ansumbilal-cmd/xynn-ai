import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, Coins, Loader2, Mic, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { defaultMode, getMode, getModel, getTool, type ModeId, type ModelId } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { useAccess, useCredits } from "./data";
import { ModeSelector, ModelSelector, ToolSelector } from "./selectors";

export const IDEA_KEY = "xynn:idea";
export const autostartKey = (id: string) => `xynn:autostart:${id}`;

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

function Step({ n, title, hint, children }: { n: string; title: string; hint?: string; children: React.ReactNode }) {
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
  const rec = useRef<Recognizer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const credits = useCredits();
  const access = useAccess();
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
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as (new () => Recognizer) | undefined;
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
    const text = await f.text();
    if (text.includes("\u0000")) {
      toast.error(`${f.name} bukan file teks.`);
      return;
    }
    const snippet = text.slice(0, 4000);
    const appended = `\n\n[Lampiran: ${f.name}]\n${snippet}`;
    setPrompt((prev) => (prev ? `${prev}${appended}` : snippet));
    toast.success(`${f.name} berhasil dilampirkan.`);
    if (fileInput.current) fileInput.current.value = "";
  }

  const tool = getTool(toolId);
  const model = getModel(modelId);
  const mode = getMode(modelId, modeId);
  const balance = credits.data?.balance;
  const short = mode !== undefined && balance !== undefined && balance < mode.cost;

  const create = useMutation({
    mutationFn: async () => {
      if (!tool || !mode) throw new Error("Pilihan belum lengkap.");
      const projectName = name.trim() || prompt.trim().slice(0, 48) || tool.name;
      const { data, error } = await supabase
        .from("projects")
        .insert({ name: projectName, tool_id: tool.id, category: tool.category, model: modelId, build_mode: mode.id, prompt: prompt.trim() })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => {
      sessionStorage.setItem(autostartKey(id), prompt.trim());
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
      <Step n="01" title="Ide Anda" hint="Jelaskan apa yang ingin dibuat. Semakin jelas, semakin tepat hasilnya.">
        <div className="rounded-2xl border bg-card p-3 shadow-float">
          <Label htmlFor="idea" className="sr-only">Prompt</Label>
          <Textarea
            id="idea"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={8000}
            rows={4}
            placeholder={tool?.placeholder || "Ceritakan ide Anda…"}
            className="min-h-28 resize-y border-0 bg-transparent text-base shadow-none focus-visible:ring-0"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed px-1 pt-3">
            <div className="flex items-center gap-1.5">
              <input ref={fileInput} type="file" hidden accept=".txt,.md,.html,.css,.js,.ts,.json,.csv,text/*" onChange={(e) => void handleFile(e.target.files)} />
              <button type="button" aria-label="Lampirkan file teks" onClick={() => fileInput.current?.click()} className="grid size-8 place-items-center rounded-full border text-muted-foreground hover:text-foreground hover:bg-secondary"><Plus className="size-4" /></button>
              <button type="button" aria-label={listening ? "Hentikan dikte" : "Dikte suara"} onClick={toggleMic} className={cn("grid size-8 place-items-center rounded-full border transition-colors", listening ? "border-primary bg-primary text-primary-foreground animate-pulse" : "text-muted-foreground hover:text-foreground hover:bg-secondary")}><Mic className="size-4" /></button>
            </div>
            <div className="flex flex-1 items-center gap-2 min-w-48 justify-end">
              <Label htmlFor="project-name" className="label-mono text-muted-foreground shrink-0">Project name</Label>
              <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Opsional — diisi otomatis dari ide" className="h-8 max-w-xs flex-1" />
            </div>
          </div>
        </div>
      </Step>

      {fixedTool ? null : (
        <Step n="02" title="Tools" hint="Tool menentukan jenis hasil: proyek dengan preview, atau jawaban teks.">
          <ToolSelector value={toolId} onChange={setToolId} />
        </Step>
      )}

      <Step n={fixedTool ? "02" : "03"} title="AI Model" hint="Bisa diganti kapan saja sebelum build berikutnya.">
        <ModelSelector
          allowed={access.data?.models}
          value={modelId}
          onChange={(id) => {
            setModelId(id);
            setModeId(defaultMode(id));
          }}
        />
      </Step>

      <Step n={fixedTool ? "03" : "04"} title="Build Mode" hint={modelId === "astra" ? "Mode khusus GPT-6 Astra." : "Mode yang didukung integrasi Gemini."}>
        <ModeSelector model={modelId} value={modeId} onChange={setModeId} />
      </Step>

      <div className="sticky bottom-24 z-20 sm:bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-navy p-3 pl-5 text-navy-foreground shadow-float">
        <p className="min-w-0 text-sm">
          <span className="font-semibold">{tool?.name}</span>
          <span className="opacity-70"> · {model?.name} · {mode?.name} Mode</span>
          <span className="ml-2 inline-flex items-center gap-1 font-mono text-xs"><Coins className="size-3.5" />{mode?.cost} kredit</span>
        </p>
        {short ? (
          <Button asChild variant="secondary"><Link to="/credits">Kredit tidak cukup — lihat kredit</Link></Button>
        ) : (
          <Button type="submit" disabled={create.isPending} className="bg-brand text-primary-foreground hover:opacity-90">
            {create.isPending ? <Loader2 className="animate-spin" /> : null}
            Start Creating <ArrowRight />
          </Button>
        )}
      </div>
    </form>
  );
                                             }
  
