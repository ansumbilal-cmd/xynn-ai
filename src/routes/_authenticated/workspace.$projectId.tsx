import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowLeft, Check, FilePlus, Loader2, Play, Save, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { autostartKey } from "@/components/xynn/Composer";
import { useCredits } from "@/components/xynn/data";
import { supabase } from "@/integrations/supabase/client";
import { BUILD_STAGES, defaultMode, getMode, getModel, getTool, MODELS, type BuildEvent, type ModelId, type StageId } from "@/lib/catalog";
import { buildPreviewDoc } from "@/lib/preview";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/workspace/$projectId")({
  head: () => ({ meta: [{ title: "Workspace — XYNN AI" }] }),
  component: Workspace,
});

type StageState = { status: "idle" | "active" | "done" | "error" | "skipped"; detail?: string };
type Tab = "build" | "code" | "preview" | "output";

function Workspace() {
  const { projectId } = Route.useParams();
  const queryClient = useQueryClient();
  const credits = useCredits();
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () => (await supabase.from("projects").select("*").eq("id", projectId).maybeSingle()).data,
  });
  const files = useQuery({
    queryKey: ["files", projectId],
    queryFn: async () => (await supabase.from("project_files").select("id, path, content").eq("project_id", projectId).order("path")).data ?? [],
  });

  const [tab, setTab] = useState<Tab>("build");
  const [prompt, setPrompt] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [stages, setStages] = useState<Partial<Record<StageId, StageState>>>({});
  const [progress, setProgress] = useState({ chars: 0, files: 0, phase: "" });
  const [logs, setLogs] = useState<string[]>([]);
  const [building, setBuilding] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [previewKey, setPreviewKey] = useState(0);
  const started = useRef(false);

  const p = project.data;
  const tool = p ? getTool(p.tool_id) : undefined;
  const model = p ? getModel(p.model) : undefined;
  const mode = p ? getMode(p.model, p.build_mode) : undefined;
  const current = files.data?.find((f) => f.path === active) ?? files.data?.[0];

  useEffect(() => {
    if (current) setDraft(current.content);
  }, [current?.id, current?.content]);

  useEffect(() => {
    if (!building) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(id);
  }, [building]);

  const runBuild = useCallback(async (text: string) => {
    if (!text.trim() || building) return;
    setBuilding(true);
    setTab("build");
    setStages({});
    setLogs([]);
    setElapsed(0);
    setProgress({ chars: 0, files: 0, phase: "" });
    try {
      const { data: session } = await supabase.auth.getSession();
      const res = await fetch("/api/build", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.session?.access_token ?? ""}` },
        body: JSON.stringify({ projectId, prompt: text.trim() }),
      });
      if (!res.ok || !res.body) throw new Error("request");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const ev = JSON.parse(line) as BuildEvent;
          if (ev.type === "stage") setStages((s) => ({ ...s, [ev.id]: { status: ev.status, ...(ev.detail ? { detail: ev.detail } : {}) } }));
          else if (ev.type === "progress") setProgress(ev);
          else if (ev.type === "log") setLogs((l) => [...l, ev.text]);
          else if (ev.type === "error") toast.error(ev.message + (ev.refunded ? " Kredit dikembalikan." : ""));
          else if (ev.type === "done") {
            toast.success(`Build selesai: ${ev.files.length} file.`);
            setPrompt("");
            setTab(tool?.kind === "web" ? "preview" : "output");
            setPreviewKey((k) => k + 1);
          }
        }
      }
    } catch {
      toast.error("Sambungan ke server build terputus.");
    } finally {
      setBuilding(false);
      void queryClient.invalidateQueries({ queryKey: ["files", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
      void queryClient.invalidateQueries({ queryKey: ["builds"] });
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
    }
  }, [building, projectId, queryClient, tool?.kind]);

  useEffect(() => {
    if (!p || started.current) return;
    started.current = true;
    const key = autostartKey(projectId);
    const first = sessionStorage.getItem(key);
    if (first) {
      sessionStorage.removeItem(key);
      void runBuild(first);
    } else if (files.data && files.data.length > 0) setTab(tool?.kind === "web" ? "preview" : "output");
  }, [p, projectId, runBuild, files.data, tool?.kind]);

  async function updateProject(patch: { model?: string; build_mode?: string }) {
    const { error } = await supabase.from("projects").update(patch).eq("id", projectId);
    if (error) toast.error("Gagal menyimpan pilihan.");
    void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
  }
  async function saveFile() {
    if (!current) return;
    const { error } = await supabase.from("project_files").update({ content: draft }).eq("id", current.id);
    if (error) toast.error("Gagal menyimpan file.");
    else {
      toast.success(`${current.path} disimpan.`);
      setPreviewKey((k) => k + 1);
      void queryClient.invalidateQueries({ queryKey: ["files", projectId] });
    }
  }
  async function addFile() {
    const path = window.prompt("Nama file baru (mis. data.js)")?.trim();
    if (!path || !/^[A-Za-z0-9_][A-Za-z0-9_./-]{0,80}$/.test(path)) return;
    const { error } = await supabase.from("project_files").insert({ project_id: projectId, path, content: "" });
    if (error) toast.error("Gagal membuat file (nama mungkin sudah dipakai).");
    setActive(path);
    void queryClient.invalidateQueries({ queryKey: ["files", projectId] });
  }
  async function deleteFile(id: string, path: string) {
    if (!window.confirm(`Hapus ${path}?`)) return;
    await supabase.from("project_files").delete().eq("id", id);
    void queryClient.invalidateQueries({ queryKey: ["files", projectId] });
  }

  if (project.isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="animate-spin" /></div>;
  if (!p || !tool || !model) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div><h1 className="text-2xl font-bold">Proyek tidak ditemukan</h1><Link to="/dashboard" className="mt-3 inline-block text-primary hover:underline">Ke dashboard</Link></div>
      </div>
    );
  }

  const doc = buildPreviewDoc(files.data ?? []);
  const notes = files.data?.find((f) => f.path.endsWith(".md"));
  const dirty = current !== undefined && draft !== current.content;
  const doneCount = BUILD_STAGES.filter((s) => stages[s.id]?.status === "done").length;
  const short = mode !== undefined && credits.data !== undefined && credits.data.balance < mode.cost;
  const tabs: { id: Tab; label: string }[] = [
    { id: "build", label: "Build Process" },
    { id: "code", label: "Code Editor" },
    { id: "preview", label: "Live Preview" },
    { id: "output", label: "Project Output" },
  ];

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <Button asChild variant="ghost" size="icon"><Link to="/dashboard" aria-label="Kembali"><ArrowLeft /></Link></Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-sm font-bold">{p.name}</h1>
          <p className="label-mono truncate text-[0.625rem] text-muted-foreground">{tool.name} · {model.name} · {mode?.name} · {credits.data?.balance ?? "…"} kredit</p>
        </div>
        <Button size="sm" variant="outline" onClick={saveFile} disabled={!dirty}><Save /> <span className="hidden sm:inline">Save</span></Button>
        <Button size="sm" variant="outline" onClick={() => { setPreviewKey((k) => k + 1); setTab("preview"); }}><Play /> <span className="hidden sm:inline">Run</span></Button>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[14rem_minmax(0,1fr)_19rem]">
        <aside className="hidden min-h-0 overflow-y-auto border-r p-3 lg:block" aria-label="Project files">
          <FileList files={files.data ?? []} active={current?.path} onPick={(path) => { setActive(path); setTab("code"); }} onAdd={addFile} onDelete={deleteFile} />
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col">
          <div className="flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-1.5" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("relative shrink-0 rounded-md px-3 py-1.5 text-sm font-medium", tab === t.id ? "text-foreground" : "text-muted-foreground")}>
                {tab === t.id ? <motion.span layoutId="ws-tab" className="absolute inset-0 rounded-md bg-secondary" transition={{ type: "spring", stiffness: 420, damping: 34 }} /> : null}
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {tab === "build" ? (
              <div className="dot-grid min-h-full p-4">
                <div className="mx-auto max-w-2xl rounded-2xl border bg-card p-5 shadow-float">
                  <div className="flex items-center justify-between gap-3">
                    <p className="label-mono text-muted-foreground">{building ? `Build berjalan · ${elapsed} dtk` : doneCount ? "Build terakhir" : "Belum ada build di sesi ini"}</p>
                    <p className="font-mono text-xs tabular-nums">{doneCount}/{BUILD_STAGES.length} tahap</p>
                  </div>
                  <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <motion.div className="h-full rounded-full bg-brand" animate={{ width: `${(doneCount / BUILD_STAGES.length) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
                    {building ? <span className="scan-bar absolute inset-y-0 w-1/3 bg-linear-to-r from-transparent via-background/70 to-transparent" /> : null}
                  </div>
                  {building || progress.chars > 0 ? (
                    <p className="mt-2 font-mono text-xs text-muted-foreground">{progress.chars.toLocaleString("id-ID")} karakter diterima · {progress.files} file{progress.phase ? ` · fase ${progress.phase}` : ""}</p>
                  ) : null}
                  <ol className="mt-5">
                    {BUILD_STAGES.map((s, i) => {
                      const st = stages[s.id]?.status ?? "idle";
                      return (
                        <li key={s.id} className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 pb-4">
                          {i < BUILD_STAGES.length - 1 ? <span className={cn("absolute left-[0.8rem] top-7 bottom-0 w-px", st === "done" ? "bg-primary" : "bg-border")} /> : null}
                          <motion.span animate={{ scale: st === "active" ? 1.12 : 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }} className={cn("z-10 grid size-7 place-items-center rounded-full border text-xs font-mono", st === "done" && "border-primary bg-primary text-primary-foreground", st === "active" && "border-primary bg-background text-primary", st === "error" && "border-destructive bg-destructive text-destructive-foreground", st === "idle" && "bg-background text-muted-foreground")}>
                            {st === "done" ? <Check className="size-3.5" /> : st === "active" ? <Loader2 className="size-3.5 animate-spin" /> : st === "error" ? <X className="size-3.5" /> : i + 1}
                          </motion.span>
                          <div className="min-w-0">
                            <p className={cn("text-sm font-semibold", st === "idle" && "text-muted-foreground")}>{s.label}</p>
                            {stages[s.id]?.detail ? <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-muted-foreground">{stages[s.id]?.detail}</motion.p> : null}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            ) : null}

            {tab === "code" ? (
              <div className="flex h-full flex-col">
                <div className="border-b p-2 lg:hidden">
                  <FileList files={files.data ?? []} active={current?.path} onPick={setActive} onAdd={addFile} onDelete={deleteFile} horizontal />
                </div>
                {current ? (
                  <textarea aria-label={`Isi ${current.path}`} value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} className="min-h-64 w-full flex-1 resize-none bg-navy p-4 font-mono text-[0.8125rem] leading-relaxed text-navy-foreground outline-hidden" />
                ) : (
                  <p className="p-6 text-sm text-muted-foreground">Belum ada file. Jalankan build atau tambah file.</p>
                )}
              </div>
            ) : null}

            {tab === "preview" ? (
              doc ? (
                <iframe key={previewKey} title="Live preview" sandbox="allow-scripts allow-pointer-lock" srcDoc={doc} className="size-full min-h-[60vh] border-0 bg-card" />
              ) : (
                <p className="p-6 text-sm text-muted-foreground">{tool.kind === "text" ? "Tool ini menghasilkan teks. Lihat tab Project Output." : "Belum ada index.html untuk dijalankan."}</p>
              )
            ) : null}

            {tab === "output" ? (
              <div className="mx-auto max-w-3xl space-y-4 p-4">
                {notes ? <article className="whitespace-pre-wrap rounded-2xl border bg-card p-5 text-sm leading-relaxed">{notes.content}</article> : null}
                <ul className="divide-y rounded-2xl border bg-card text-sm">
                  {(files.data ?? []).map((f) => (
                    <li key={f.id} className="flex justify-between gap-3 px-4 py-2"><span className="truncate font-mono">{f.path}</span><span className="shrink-0 font-mono text-xs text-muted-foreground">{f.content.length.toLocaleString("id-ID")} karakter</span></li>
                  ))}
                  {files.data?.length === 0 ? <li className="p-4 text-muted-foreground">Belum ada hasil.</li> : null}
                </ul>
              </div>
            ) : null}
          </div>

          <form
            className="shrink-0 border-t bg-card p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void runBuild(prompt);
            }}
          >
            <div className="mb-2 flex gap-1.5 overflow-x-auto">
              {["Perbaiki bug dan kesalahan pada kode", "Tambahkan fitur: ", "Rapikan tampilan untuk layar HP"].map((q) => (
                <button key={q} type="button" onClick={() => setPrompt(q)} className="shrink-0 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">{q}</button>
              ))}
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <Textarea aria-label="AI prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} maxLength={8000} placeholder="Jelaskan perubahan atau fitur yang diinginkan…" className="min-h-0 resize-none" />
              <Button type="submit" disabled={building || short || !prompt.trim()} className="bg-brand text-primary-foreground hover:opacity-90">
                {building ? <Loader2 className="animate-spin" /> : null} BUILD · {mode?.cost}
              </Button>
            </div>
            {short ? <p className="mt-1 text-xs text-destructive">Kredit tidak cukup. <Link to="/credits" className="underline">Lihat kredit</Link></p> : null}
          </form>
        </section>

        <aside className="hidden min-h-0 space-y-5 overflow-y-auto border-l p-4 lg:block" aria-label="Panel proyek">
          <div>
            <p className="label-mono text-muted-foreground">Selected model</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {MODELS.map((m) => (
                <Button key={m.id} size="sm" variant={m.id === p.model ? "default" : "outline"} disabled={building} onClick={() => updateProject({ model: m.id, build_mode: defaultMode(m.id as ModelId) })}>{m.name}</Button>
              ))}
            </div>
          </div>
          <div>
            <p className="label-mono text-muted-foreground">Selected build mode</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {model.modes.map((m) => (
                <Button key={m.id} size="sm" variant={m.id === p.build_mode ? "default" : "outline"} disabled={building} onClick={() => updateProject({ build_mode: m.id })}>{m.name} · {m.cost}</Button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{mode?.applied}</p>
          </div>
          <div>
            <p className="label-mono text-muted-foreground">Project information</p>
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Tool</dt><dd className="truncate">{tool.name}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">File</dt><dd>{files.data?.length ?? 0}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Build status</dt><dd>{building ? "Berjalan" : p.status}</dd></div>
            </dl>
          </div>
          <div>
            <p className="label-mono text-muted-foreground">AI assistant</p>
            {logs.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">Catatan dari proses build (rencana, pemotongan kredit) muncul di sini.</p> : null}
            <ul className="mt-2 space-y-2">
              {logs.map((l, i) => <li key={i} className="whitespace-pre-wrap rounded-xl bg-secondary p-2.5 text-xs">{l}</li>)}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

function FileList({ files, active, onPick, onAdd, onDelete, horizontal }: {
  files: { id: string; path: string }[];
  active: string | undefined;
  onPick: (path: string) => void;
  onAdd: () => void;
  onDelete: (id: string, path: string) => void;
  horizontal?: boolean;
}) {
  return (
    <div>
      {horizontal ? null : <p className="label-mono mb-2 text-muted-foreground">Project files</p>}
      <ul className={cn(horizontal ? "flex gap-1 overflow-x-auto" : "space-y-0.5")}>
        {files.map((f) => (
          <li key={f.id} className={cn("group flex shrink-0 items-center rounded-md", f.path === active ? "bg-secondary" : "hover:bg-secondary/60")}>
            <button type="button" onClick={() => onPick(f.path)} className="min-w-0 flex-1 truncate px-2 py-1.5 text-left font-mono text-xs">{f.path}</button>
            <button type="button" aria-label={`Hapus ${f.path}`} onClick={() => onDelete(f.id, f.path)} className="px-1.5 text-muted-foreground hover:text-destructive"><Trash2 className="size-3.5" /></button>
          </li>
        ))}
        <li className="shrink-0"><Button variant="ghost" size="sm" onClick={onAdd}><FilePlus /> File baru</Button></li>
      </ul>
    </div>
  );
}
