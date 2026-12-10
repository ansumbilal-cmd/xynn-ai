import { WorkspaceComposer, type Attachment } from "@/components/xynn/WorkspaceComposer";
import { chatCost, type RunKind } from "@/lib/catalog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, Coins, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { defaultMode, getMode, getModel, getTool, type ModeId, type ModelId } from "@/lib/catalog";
import { useAccess, useCredits } from "./data";
import { ModeSelector, ModelSelector, ToolSelector } from "./selectors";

export const IDEA_KEY = "xynn:idea";
export const autostartKey = (id: string) => `xynn:autostart:${id}`;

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
  const [kind, setKind] = useState<RunKind>("build");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [prompt, setPrompt] = useState("");
  const [name, setName] = useState("");
  const [toolId, setToolId] = useState(fixedTool ?? "website-builder");
  const [modelId, setModelId] = useState<ModelId>("gemini");
  const [modeId, setModeId] = useState<ModeId>(defaultMode("gemini"));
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
          <div className="flex flex-wrap items-center gap-3 border-t border-dashed px-1 pt-3">
            <Label htmlFor="project-name" className="label-mono text-muted-foreground">Project name</Label>
            <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Opsional — diisi otomatis dari ide" className="h-8 max-w-sm flex-1" />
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
