import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  ChevronLeft,
  FilePlus,
  FileText,
  Loader2,
  RotateCw,
  Save,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { autostartKey } from "@/components/xynn/Composer";
import { PublishSheet } from "@/components/xynn/PublishSheet";
import { ChangeList, LiveCard, ReviewCard } from "@/components/xynn/RunCard";
import { TestRenderCard } from "@/components/xynn/TestRenderCard";
import { RobotMascot } from "@/components/xynn/RobotMascot";
import { UsageSheet } from "@/components/xynn/UsageSheet";
import { WorkspaceComposer, type Attachment } from "@/components/xynn/WorkspaceComposer";
import { MODEL_STATE_KEY, useAccess, useCredits, useMe, useModelState } from "@/components/xynn/data";
import { answerNarration } from "@/lib/narration-bridge";
import { saveNarration } from "@/lib/narration-store";
import { useSheet } from "@/lib/sheet-store";
import { activeLabel, parseModelCommand, previewGemini, versionCost } from "@/lib/gemini-versions";
import { supabase } from "@/integrations/supabase/client";
import {
  getMode,
  getModel,
  getTool,
  type BuildEvent,
  type FileChange,
  type RunKind,
} from "@/lib/catalog";
import { MarkdownText } from "@/lib/MarkdownText";
import { buildPreviewDoc } from "@/lib/preview";
import { reduceEvents, splitAttachments, withAttachments } from "@/lib/run";
import { startRun, useRun, useFailedRun, clearFailedRun } from "@/lib/run-store";
import { cn } from "@/lib/utils";
import { runModelCommand, settleBuilds } from "@/lib/workspace.functions";

export const Route = createFileRoute("/_authenticated/workspace/$projectId")({
  head: () => ({ meta: [{ title: "Workspace — XYNN AI" }] }),
  component: Workspace,
});

type Tab = "chat" | "preview" | "changes" | "code";
const TABS: { id: Tab; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "preview", label: "Preview" },
  { id: "changes", label: "Changes" },
  { id: "code", label: "Kode" },
];
/** A run whose server stopped reporting for this long is treated as interrupted. */
const SILENT_MS = 50_000;
const KIND_WORD: Record<string, string> = {
  build: "Membangun",
  chat: "Menjawab",
  plan: "Menyusun rencana",
};

function Workspace() {
  const { projectId } = Route.useParams();
  const queryClient = useQueryClient();
  const credits = useCredits();
  const access = useAccess();
  const run = useRun(projectId);
  const failedRun = useFailedRun(projectId);
  const settle = useServerFn(settleBuilds);
  const modelCommand = useServerFn(runModelCommand);
  const modelState = useModelState();

  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () =>
      (await supabase.from("projects").select("*").eq("id", projectId).maybeSingle()).data,
  });
  const files = useQuery({
    queryKey: ["files", projectId],
    queryFn: async () =>
      (
        await supabase
          .from("project_files")
          .select("id, path, content")
          .eq("project_id", projectId)
          .order("path")
      ).data ?? [],
  });
  const messages = useQuery({
    queryKey: ["messages", projectId],
    queryFn: async () =>
      (
        await supabase
          .from("project_messages")
          .select("id, role, content, status, build_id")
          .eq("project_id", projectId)
          .order("created_at")
      ).data ?? [],
  });
  const builds = useQuery({
    queryKey: ["pbuilds", projectId],
    queryFn: async () =>
      (
        await supabase
          .from("builds")
          .select(
            "id, kind, status, model, model_slug, build_mode, prompt, credits_charged, input_tokens, output_tokens, started_at, finished_at, heartbeat_at, changes, events, progress",
          )
          .eq("project_id", projectId)
          .order("started_at", { ascending: false })
          .limit(30)
      ).data ?? [],
    refetchInterval: (q) => (q.state.data?.[0]?.status === "running" ? 2500 : false),
  });

  const [tab, setTab] = useState<Tab>("chat");
  const [prompt, setPrompt] = useState("");
  const [kind, setKind] = useState<RunKind>("build");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [previewKey, setPreviewKey] = useState(0);
  const userId = useMe().data?.id ?? null;
  const sheet = useSheet(projectId);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  // Lunexa narration: the live preview asks for the MP3 kept on this device (window.xynnNarration()).
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const win = previewFrame.current?.contentWindow;
      const d = e.data as { source?: string; type?: string };
      if (!win || e.source !== win || d?.source !== "xynn-preview" || d.type !== "narration-request") return;
      void answerNarration(win, userId, projectId);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [userId, projectId]);
  const [now, setNow] = useState(() => Date.now());
  const started = useRef(false);
  const settled = useRef<string | null>(null);
  const lastRunning = useRef<string | undefined>(undefined);
  const end = useRef<HTMLDivElement>(null);

  const p = project.data;
  const tool = p ? getTool(p.tool_id) : undefined;
  const model = p ? getModel(p.model) : undefined;
  const mode = p ? getMode(p.model, p.build_mode) : undefined;
  const current = files.data?.find((f) => f.path === active) ?? files.data?.[0];
  const latest = builds.data?.[0];
  /** A run this screen did not start (it was started before leaving) that the server is still working on. */
  const running = !run && latest?.status === "running" ? latest : undefined;
  const busy = run !== undefined || running !== undefined;
  const count = messages.data?.length ?? 0;

  const refresh = useCallback(() => {
    for (const queryKey of [
      ["files", projectId],
      ["project", projectId],
      ["messages", projectId],
      ["pbuilds", projectId],
      ["credits"],
      ["transactions"],
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }, [projectId, queryClient]);

  useEffect(() => {
    if (current) setDraft(current.content);
  }, [current?.id, current?.content]);

  useEffect(() => {
    if (!busy) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [busy]);

  // A run that went silent on the server is closed and refunded instead of spinning forever.
  useEffect(() => {
    if (!running || settled.current === running.id) return;
    if (now - new Date(running.heartbeat_at).getTime() < SILENT_MS) return;
    settled.current = running.id;
    void settle()
      .then(() => {
        toast.message("Proses sebelumnya terputus di server. Kreditnya sudah dikembalikan.");
        refresh();
      })
      .catch(() => undefined);
  }, [running, now, settle, refresh]);

  useEffect(() => {
    if (lastRunning.current && !running && !run) {
      refresh();
      setPreviewKey((k) => k + 1);
    }
    lastRunning.current = running?.id;
  }, [running?.id, run, refresh]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count, run?.text, run?.events.length, running?.id, tab]);

  const send = useCallback(
    (text: string, as: RunKind, files: Attachment[]) => {
      if (!text.trim()) return;

      // Model commands ("Ganti ke Hydrogen 4", "Kunci model ini") skip the build: no credits, no files.
      // They also work while a build runs; the running build keeps its model and the change applies to the next one.
      if (files.length === 0 && parseModelCommand(text)) {
        setPrompt("");
        setTab("chat");
        void modelCommand({ data: { projectId, text: text.trim() } })
          .then((r) => {
            if (!r.handled) return;
            if (r.ok) toast.success(r.message);
            else toast.error(r.message);
          })
          .catch(() => toast.error("Perintah model gagal diproses. Coba lagi."))
          .finally(() => {
            for (const queryKey of [
              MODEL_STATE_KEY,
              ["project", projectId],
              ["messages", projectId],
            ])
              void queryClient.invalidateQueries({ queryKey: [...queryKey] });
          });
        return;
      }

      // Baca instruksi dari Brankas Skill jika ada
      const vaultCustom =
        typeof window !== "undefined"
          ? localStorage.getItem("xynn:custom_vault_instruction")
          : null;
      const finalFiles = [...files];
      if (vaultCustom && vaultCustom.trim()) {
        finalFiles.push({ name: "vault-instruction.md", content: vaultCustom.trim() });
      }

      // Lunexa: keep the sliced narration on this device so the preview can play it.
      const narrated = files.find((f) => f.narration);
      if (narrated?.narration && userId)
        void saveNarration(userId, projectId, {
          name: narrated.name,
          type: narrated.narration.type,
          blob: narrated.narration.blob,
          segments: narrated.narration.segments,
        }).catch(() => toast.message("Audio narasi tidak bisa disimpan di perangkat ini; preview memakai suara browser."));

      const ok = startRun({
        projectId,
        prompt: withAttachments(
          text.trim(),
          finalFiles.map((f) =>
            f.image ? { name: f.name, content: "(foto terlampir, lihat gambarnya)" } : f,
          ),
        ),
        kind: as,
        images: files.flatMap((f) => (f.image ? [f.image] : [])),
        baseCount: count,
        queryClient,
      });

      if (!ok) {
        toast.error("Masih ada proses lain yang berjalan. Tunggu sampai selesai.");
        return;
      }
      setPrompt("");
      setAttachments([]);
      setTab("chat");
    },
    [projectId, count, queryClient, modelCommand, userId],
  );

  useEffect(() => {
    if (!p || !messages.isSuccess || started.current) return;
    started.current = true;
    const key = autostartKey(projectId);
    const first = sessionStorage.getItem(key);
    if (!first) return;
    sessionStorage.removeItem(key);

    let initialAttachments: Attachment[] = [];
    try {
      const attRaw = sessionStorage.getItem(`xynn:autostart:att:${projectId}`);
      if (attRaw) {
        initialAttachments = JSON.parse(attRaw) as Attachment[];
        sessionStorage.removeItem(`xynn:autostart:att:${projectId}`);
      }
    } catch {
      // fallback aman
    }

    send(first, "build", initialAttachments);
  }, [p, projectId, messages.isSuccess, send]);

  async function updateProject(patch: { model?: string; build_mode?: string }) {
    const { error } = await supabase.from("projects").update(patch).eq("id", projectId);
    if (error) toast.error("Gagal menyimpan pilihan.");
    void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
  }
  async function saveFile() {
    if (!current) return;
    const { error } = await supabase
      .from("project_files")
      .update({ content: draft })
      .eq("id", current.id);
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
    const { error } = await supabase
      .from("project_files")
      .insert({ project_id: projectId, path, content: "" });
    if (error) toast.error("Gagal membuat file (nama mungkin sudah dipakai).");
    setActive(path);
    void queryClient.invalidateQueries({ queryKey: ["files", projectId] });
  }
  async function deleteFile(id: string, path: string) {
    if (!window.confirm(`Hapus ${path}?`)) return;
    await supabase.from("project_files").delete().eq("id", id);
    void queryClient.invalidateQueries({ queryKey: ["files", projectId] });
  }

  if (project.isLoading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (!p || !tool || !model) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <h1 className="text-2xl font-bold">Proyek tidak ditemukan</h1>
          <Link to="/dashboard" className="mt-3 inline-block text-primary hover:underline">
            Ke dashboard
          </Link>
        </div>
      </div>
    );
  }

  const doc = buildPreviewDoc(files.data ?? []);
  const dirty = current !== undefined && draft !== current.content;
  const byId = new Map((builds.data ?? []).map((b) => [b.id, b]));
  const buildRuns = (builds.data ?? []).filter((b) => b.kind === "build");
  const lastChanged = buildRuns.find((b) => Array.isArray(b.changes) && b.changes.length > 0);
  const changes = (lastChanged?.changes ?? []) as unknown as (FileChange & { before?: string })[];
  const liveKind = run?.kind ?? (running?.kind as RunKind | undefined) ?? "build";
  const progress = (running?.progress ?? {}) as { chars?: number; tail?: string };
  const panel: Tab = tab === "chat" ? "preview" : tab;
  // Next build's Gemini version and price, resolved by the same rule as the build server.
  const gemini =
    model.id === "gemini" && mode && modelState.data
      ? previewGemini(
          modelState.data,
          {
            prompt,
            toolId: p?.tool_id ?? "",
            fileCount: files.data?.length ?? 0,
            mode: mode.id,
            kind,
            escalate:
              buildRuns[0]?.status === "failed" || buildRuns[0]?.status === "done_with_issues",
          },
          mode.cost,
        )
      : null;
  const geminiVersion = gemini
    ? gemini.source === "auto"
      ? `AI Otomatis → ${gemini.label}`
      : gemini.source === "default"
        ? activeLabel(modelState.data)
        : gemini.label
    : undefined;
  const status = busy
    ? `${KIND_WORD[liveKind] ?? "Bekerja"}…`
    : `${buildRuns.length ? `Build #${buildRuns.length} · ` : ""}${model.id === "gemini" ? `Google Gemini · ${geminiVersion ?? "…"}` : model.name}${mode ? ` ${mode.name}` : ""}`;

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="grid h-14 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b px-2">
        <Button asChild variant="ghost" size="icon">
          <Link to="/dashboard" aria-label="Kembali ke proyek">
            <ChevronLeft />
          </Link>
        </Button>
        <UsageSheet
          balance={credits.data?.balance}
          plan={access.data?.planName}
          runs={builds.data ?? []}
        >
          <button
            type="button"
            aria-label="Lihat saldo dan pemakaian kredit"
            className="mx-auto grid min-w-0 max-w-full justify-items-center rounded-xl px-3 py-1 hover:bg-secondary"
          >
            <span className="flex min-w-0 max-w-full items-center gap-1">
              <span className="truncate font-display text-sm font-bold">{p.name}</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </span>
            <span className="flex max-w-full items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
              {busy ? <Loader2 className="size-3 shrink-0 animate-spin text-primary" /> : null}
              <span className="truncate">
                {status} · {credits.data?.balance ?? "…"} kredit
              </span>
            </span>
          </button>
        </UsageSheet>
        <PublishSheet
          projectId={projectId}
          name={p.name}
          canPublish={doc !== null}
          free={access.data?.planId === "free"}
        />
      </header>

      <div
        className="flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-1.5"
        role="tablist"
        aria-label="Tampilan proyek"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium",
              t.id === "chat" && "lg:hidden",
              tab === t.id || (t.id === "preview" && tab === "chat")
                ? "bg-secondary text-foreground"
                : "text-muted-foreground",
              t.id === "preview" &&
                tab === "chat" &&
                "max-lg:bg-transparent max-lg:text-muted-foreground",
            )}
          >
            {t.label}
            {t.id === "changes" && changes.length ? ` · ${changes.length}` : ""}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[27rem_minmax(0,1fr)]">
        <section
          aria-label="Percakapan"
          className={cn(
            "min-h-0 min-w-0 flex-col lg:flex lg:border-r",
            tab === "chat" ? "flex" : "hidden",
          )}
        >
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
            {count === 0 && !busy ? (
              <div className="mx-auto mt-10 flex max-w-xs flex-col items-center gap-3 text-center">
                <RobotMascot mood="playing" size={96} />
                <p className="text-sm text-muted-foreground">
                  Belum ada percakapan. Tulis yang ingin dibuat di bawah, lalu kirim.
                </p>
              </div>
            ) : null}
            {(messages.data ?? []).map((m) => {
              const b = m.build_id ? byId.get(m.build_id) : undefined;
              if (m.role === "user") return <UserBubble key={m.id} content={m.content} />;
              const reviewed =
                b && b.kind === "build" && (b.status === "done" || b.status === "done_with_issues");
              return (
                <div key={m.id} className="space-y-3">
                  {m.status === "error" ? (
                    <p className="flex items-start gap-2 py-1 text-sm leading-relaxed text-destructive">
                      <RobotMascot mood="sad" size={48} />
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 break-words">{m.content}</span>
                    </p>
                  ) : (
                    <MarkdownText
                      text={m.content}
                      className="px-0.5 font-serif leading-relaxed [&_li]:text-[0.975rem] [&_li]:leading-relaxed [&_p]:text-[0.975rem] [&_p]:leading-relaxed text-foreground"
                    />
                  )}
                  {reviewed ? (
                    <ReviewCard
                      info={{
                        changes: b.changes as unknown as FileChange[],
                        issues: b.status === "done_with_issues",
                        seconds: b.finished_at
                          ? Math.round(
                              (new Date(b.finished_at).getTime() -
                                new Date(b.started_at).getTime()) /
                                1000,
                            )
                          : null,
                        credits: b.credits_charged,
                        tokensIn: b.input_tokens,
                        tokensOut: b.output_tokens,
                        view: reduceEvents(b.events as unknown as BuildEvent[]),
                      }}
                      canPreview={doc !== null}
                      onPreview={() => {
                        setPreviewKey((k) => k + 1);
                        setTab("preview");
                      }}
                      onChanges={() => setTab("changes")}
                      onSuggest={setPrompt}
                    />
                  ) : null}
                </div>
              );
            })}
            {run && count <= run.baseCount ? <UserBubble content={run.prompt} /> : null}
            {run ? (
              <LiveCard
                kind={run.kind}
                view={reduceEvents(run.events)}
                text={run.text}
                chars={run.chars}
                elapsed={Math.max(0, Math.round((now - run.startedAt) / 1000))}
                restored={false}
              />
            ) : null}
            {sheet ? (
              <TestRenderCard
                sheet={sheet}
                userId={userId}
                projectId={projectId}
                onOpenPreview={() => {
                  setPreviewKey((k) => k + 1);
                  setTab("preview");
                }}
              />
            ) : null}
            {running ? (
              <LiveCard
                kind={liveKind}
                view={reduceEvents(running.events as unknown as BuildEvent[])}
                text={progress.tail ?? ""}
                chars={progress.chars ?? 0}
                elapsed={Math.max(
                  0,
                  Math.round((now - new Date(running.started_at).getTime()) / 1000),
                )}
                restored
              />
            ) : null}
            <div ref={end} />
          </div>

          {failedRun && !run && !running && (
            <div className="mx-auto mb-3 flex max-w-4xl items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-foreground shadow-sm">
              <div className="min-w-0 flex-1 truncate">
                <span className="font-bold text-destructive">Koneksi sempat terputus:</span>{" "}
                <span className="text-muted-foreground">{failedRun.prompt.slice(0, 70)}...</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const { prompt: pText, kind: pKind, images: pImgs } = failedRun;
                    clearFailedRun(projectId);
                    send(
                      pText,
                      pKind,
                      pImgs.map((img) => ({ name: "attachment.jpg", content: "", image: img })),
                    );
                  }}
                  className="rounded-lg bg-destructive px-3 py-1 font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors"
                >
                  Coba Ulang
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(failedRun.prompt);
                    clearFailedRun(projectId);
                  }}
                  className="rounded-lg border border-border bg-card px-2.5 py-1 text-foreground hover:bg-secondary transition-colors"
                >
                  Salin ke Input
                </button>
                <button
                  type="button"
                  onClick={() => clearFailedRun(projectId)}
                  className="p-1 text-muted-foreground hover:text-foreground"
                  title="Tutup"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          <WorkspaceComposer
            projectId={projectId}
            value={prompt}
            onChange={setPrompt}
            kind={kind}
            onKind={setKind}
            attachments={attachments}
            onAttachments={setAttachments}
            onSend={() => send(prompt, kind, attachments)}
            busy={busy}
            model={model}
            mode={mode}
            allowed={access.data?.models}
            chatCost={access.data?.chatCost ?? 1}
            balance={credits.data?.balance}
            quota={access.data?.quota}
            onTab={setTab}
            onPick={(patch) => void updateProject(patch)}
            geminiVersion={geminiVersion}
            geminiLocked={modelState.data?.prefs.locked}
            buildCost={gemini?.cost}
            costOf={
              gemini ? (id, fallback) => versionCost(gemini.versionId, id, fallback) : undefined
            }
            isCommand={attachments.length === 0 && parseModelCommand(prompt) !== null}
          />
        </section>

        <section
          aria-label="Hasil proyek"
          className={cn("min-h-0 min-w-0 flex-col lg:flex", tab === "chat" ? "hidden" : "flex")}
        >
          {panel === "preview" ? (
            doc ? (
              <div className="relative flex min-h-0 flex-1">
                <iframe
                  ref={previewFrame}
                  key={previewKey}
                  title="Live preview"
                  sandbox="allow-scripts allow-pointer-lock"
                  srcDoc={doc}
                  className="size-full min-h-[60vh] border-0 bg-card"
                />
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Muat ulang preview"
                  onClick={() => setPreviewKey((k) => k + 1)}
                  className="absolute right-3 top-3 rounded-full shadow-float"
                >
                  <RotateCw />
                </Button>
              </div>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">
                {tool.kind === "text"
                  ? "Tool ini menghasilkan teks. Hasilnya ada di percakapan dan di tab Kode."
                  : busy
                    ? "Hasil muncul di sini begitu AI selesai."
                    : "Belum ada hasil untuk ditampilkan. Kirim permintaan build dulu."}
              </p>
            )
          ) : null}

          {panel === "changes" ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <ChangeList
                changes={changes}
                current={new Map((files.data ?? []).map((f) => [f.path, f.content]))}
              />
            </div>
          ) : null}

          {panel === "code" ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b p-2">
                <FileList
                  files={files.data ?? []}
                  active={current?.path}
                  onPick={setActive}
                  onAdd={addFile}
                  onDelete={deleteFile}
                />
                <Button size="sm" variant="outline" onClick={saveFile} disabled={!dirty}>
                  <Save /> Simpan
                </Button>
              </div>
              {current ? (
                <textarea
                  aria-label={`Isi ${current.path}`}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  spellCheck={false}
                  className="min-h-64 w-full flex-1 resize-none bg-navy p-4 font-mono text-[0.8125rem] leading-relaxed text-navy-foreground outline-hidden"
                />
              ) : (
                <p className="p-6 text-sm text-muted-foreground">
                  Belum ada file. Kirim permintaan build atau tambah file.
                </p>
              )}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function UserBubble({ content }: { content: string }) {
  const { text, names } = splitAttachments(content);
  return (
    <div className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-navy px-3.5 py-2.5 text-sm leading-relaxed text-navy-foreground">
      <p className="whitespace-pre-wrap break-words">{text}</p>
      {names.length ? (
        <ul className="mt-1.5 flex flex-wrap gap-1">
          {names.map((n) => (
            <li
              key={n}
              className="inline-flex items-center gap-1 rounded-full bg-background/15 px-2 py-0.5 font-mono text-[0.6875rem]"
            >
              <FileText className="size-3" /> {n}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FileList({
  files,
  active,
  onPick,
  onAdd,
  onDelete,
}: {
  files: { id: string; path: string }[];
  active: string | undefined;
  onPick: (path: string) => void;
  onAdd: () => void;
  onDelete: (id: string, path: string) => void;
}) {
  return (
    <ul className="flex min-w-0 gap-1 overflow-x-auto" aria-label="File proyek">
      {files.map((f) => (
        <li
          key={f.id}
          className={cn(
            "flex shrink-0 items-center rounded-md",
            f.path === active ? "bg-secondary" : "hover:bg-secondary/60",
          )}
        >
          <button
            type="button"
            onClick={() => onPick(f.path)}
            className="px-2 py-1.5 text-left font-mono text-xs"
          >
            {f.path}
          </button>
          <button
            type="button"
            aria-label={`Hapus ${f.path}`}
            onClick={() => onDelete(f.id, f.path)}
            className="px-1.5 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" />
          </button>
        </li>
      ))}
      <li className="shrink-0">
        <Button variant="ghost" size="sm" onClick={onAdd}>
          <FilePlus /> File baru
        </Button>
      </li>
    </ul>
  );
}
