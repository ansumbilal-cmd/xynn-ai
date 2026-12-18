import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  ChevronLeft,
  FilePlus,
  FileText,
  Film,
  Loader2,
  RotateCw,
  Save,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { autostartKey } from "@/components/xynn/Composer";
import { PublishSheet } from "@/components/xynn/PublishSheet";
import { ChangeList, LiveCard, ReviewCard } from "@/components/xynn/RunCard";
import { UsageSheet } from "@/components/xynn/UsageSheet";
import { WorkspaceComposer, type Attachment } from "@/components/xynn/WorkspaceComposer";
import { MODEL_STATE_KEY, useAccess, useCredits, useModelState } from "@/components/xynn/data";
import { activeLabel, parseModelCommand, previewGemini, versionCost } from "@/lib/gemini-versions";
import { supabase } from "@/integrations/supabase/client";
import {
  getModel,
  getMode,
  TOOLS,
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
  component: Workspace,
});

function Workspace() {
  const { projectId } = Route.useParams();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"chat" | "preview" | "changes" | "code">("chat");
  const [prompt, setPrompt] = useState("");
  const [kind, setKind] = useState<RunKind>("build");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [previewKey, setPreviewKey] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [usageOpen, setUsageOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);

  // Video recording state for MP4 export
  const [recording, setRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [recordDuration, setRecordDuration] = useState(10);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const settled = useRef<string | null>(null);

  const settle = useServerFn(settleBuilds);
  const modelCommand = useServerFn(runModelCommand);

  const access = useAccess();
  const credits = useCredits();
  const modelState = useModelState();

  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: async () =>
      (await supabase.from("projects").select("*").eq("id", projectId).single()).data,
  });

  const files = useQuery({
    queryKey: ["files", projectId],
    queryFn: async () =>
      (
        await supabase
          .from("project_files")
          .select("path, content")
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
          .select("*")
          .eq("project_id", projectId)
          .order("started_at", { ascending: false })
          .limit(20)
      ).data ?? [],
  });

  // Listen to video recorder messages from inside the preview iframe
  useEffect(() => {
    function onMsg(ev: MessageEvent) {
      if (!ev.data || ev.data.source !== "xynn-preview") return;
      if (ev.data.type === "record-started") {
        setRecording(true);
        setRecordProgress(0);
        toast.info(`Mulai merekam video 60 FPS (${ev.data.duration}s)...`);
      } else if (ev.data.type === "record-progress") {
        setRecordProgress(ev.data.percent ?? 0);
      } else if (ev.data.type === "record-done") {
        setRecording(false);
        setRecordProgress(100);
        try {
          const a = document.createElement("a");
          a.href = ev.data.dataUrl;
          const cleanName = (project.data?.name || "xynn-animation")
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, "-")
            .replace(/--+/g, "-");
          a.download = `${cleanName}-${Date.now()}.mp4`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          toast.success("Video MP4 berhasil diekspor dan diunduh!");
        } catch {
          toast.error("Gagal memproses unduhan video.");
        }
      } else if (ev.data.type === "record-error") {
        setRecording(false);
        toast.error(ev.data.message || "Gagal merekam video animasi.");
      }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [project.data?.name]);

  function triggerExportVideo() {
    if (recording) return;
    const frame = iframeRef.current;
    if (!frame || !frame.contentWindow) {
      toast.error("Preview belum siap untuk direkam.");
      return;
    }
    setRecording(true);
    setRecordProgress(0);
    frame.contentWindow.postMessage(
      { type: "xynn-start-recording", duration: recordDuration, fps: 60 },
      "*"
    );
  }

  const p = project.data;
  const tool = TOOLS.find((t) => t.id === p?.tool_id) ?? TOOLS[0]!;
  const model = getModel(p?.model ?? "gemini") ?? getModel("gemini")!;
  const mode = getMode(model.id, p?.build_mode ?? "standard") ?? model.modes[0]!;
  const modelLabel = model.id === "gemini" ? activeLabel(modelState.data) : model.name;
  const gemini = model.id === "gemini" ? previewGemini(modelState.data, mode.id) : null;
  const geminiVersion = gemini ? gemini.version.name : undefined;

  const run = useRun(projectId);
  const failedRun = useFailedRun(projectId);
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
      MODEL_STATE_KEY,
    ])
      void queryClient.invalidateQueries({ queryKey });
  }, [projectId, queryClient]);

  // A build left running before the page reloaded: poll until it finishes, or declare it dead when its heartbeat stops.
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(refresh, 2500);
    return () => clearInterval(interval);
  }, [running, refresh]);

  useEffect(() => {
    if (!running || settled.current === running.id) return;
    const silent = Date.now() - new Date(running.heartbeat_at ?? running.started_at).getTime();
    if (silent < 45_000) return;
    settled.current = running.id;
    void settle()
      .then(() => {
        toast.message("Proses sebelumnya terputus di server. Kreditnya sudah dikembalikan.");
        refresh();
      })
      .catch(() => undefined);
  }, [running, refresh, settle]);

  const send = useCallback(
    (text: string, sendKind: RunKind, sendAttachments: Attachment[]) => {
      if (!text.trim() && sendAttachments.length === 0) return;
      if (busy) return;

      // Handle chat commands like "Ganti ke Gemini 3.5 Flash", "Kunci model ini", "AI Otomatis"
      const isCmd = sendAttachments.length === 0 && parseModelCommand(text) !== null;
      if (isCmd) {
        setPrompt("");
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

      const filesPayload = sendAttachments
        .filter((a) => !a.image)
        .map((a) => ({ name: a.name, content: a.content }));
      const imagesPayload = sendAttachments
        .map((a) => a.image)
        .filter((img): img is string => typeof img === "string");

      const combinedPrompt = withAttachments(text.trim(), filesPayload);

      startRun({
        projectId,
        prompt: combinedPrompt,
        kind: sendKind,
        images: imagesPayload,
        baseCount: count,
        onEvent: () => refresh(),
        onDone: () => {
          refresh();
          setPreviewKey((k) => k + 1);
        },
        onError: (err) => {
          refresh();
          toast.error(err.message);
        },
      });

      setPrompt("");
      setAttachments([]);
      setTab("chat");
    },
    [busy, count, modelCommand, projectId, refresh],
  );

  useEffect(() => {
    if (!p || !messages.isSuccess || started.current) return;
    started.current = true;
    const key = autostartKey(projectId);
    const first = sessionStorage.getItem(key);
    if (!first) return;
    sessionStorage.removeItem(key);

    const initialAttachments: Attachment[] = [];
    const customVault = localStorage.getItem("xynn:custom_vault_instruction");
    if (customVault && customVault.trim().length > 0) {
      initialAttachments.push({
        name: "vault-instruction.md",
        content: customVault.trim(),
      });
    }

    send(first, "build", initialAttachments);
  }, [p, projectId, messages.isSuccess, send]);

  async function updateProject(patch: { model?: string; build_mode?: string }) {
    const { error } = await supabase.from("projects").update(patch).eq("id", projectId);
    if (error) {
      toast.error("Pilihan gagal disimpan.");
      return;
    }
    refresh();
  }

  async function saveFile() {
    if (!active) return;
    const { error } = await supabase
      .from("project_files")
      .upsert({ project_id: projectId, path: active, content: draft });
    if (error) {
      toast.error("Gagal menyimpan file.");
      return;
    }
    toast.success("File tersimpan.");
    refresh();
  }

  async function addFile(path: string) {
    const { error } = await supabase
      .from("project_files")
      .insert({ project_id: projectId, path, content: "" });
    if (error) {
      toast.error("Nama file sudah ada atau tidak valid.");
      return;
    }
    setActive(path);
    setDraft("");
    refresh();
  }

  async function deleteFile(path: string) {
    const { error } = await supabase
      .from("project_files")
      .delete()
      .eq("project_id", projectId)
      .eq("path", path);
    if (error) {
      toast.error("Gagal menghapus file.");
      return;
    }
    if (active === path) {
      setActive(null);
      setDraft("");
    }
    refresh();
  }

  const current = (files.data ?? []).find((f) => f.path === active);
  useEffect(() => {
    if (current && draft !== current.content) setDraft(current.content);
  }, [current, draft]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.data?.length, run?.events.length]);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const progress = (running?.progress ?? {}) as { chars?: number; tail?: string };
  const liveKind: RunKind =
    running?.kind === "chat" || running?.kind === "plan" ? running.kind : "build";

  if (project.isPending) {
    return (
      <div className="flex h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (!p) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm text-muted-foreground">Proyek tidak ditemukan.</p>
        <Link to="/dashboard" className="text-sm text-primary underline underline-offset-4">
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  const doc = buildPreviewDoc(files.data ?? []);
  const dirty = current !== undefined && draft !== current.content;
  const byId = new Map((builds.data ?? []).map((b) => [b.id, b]));
  const buildRuns = (builds.data ?? []).filter((b) => b.kind === "build");
  const lastChanged = buildRuns.find((b) => Array.isArray(b.changes) && b.changes.length > 0);
  const changes = (lastChanged?.changes ?? []) as unknown as (FileChange & { before?: string })[];

  const panel = tab === "chat" ? "preview" : tab;

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b px-3 py-2">
        <div className="flex items-center gap-2">
          <Link
            to="/dashboard"
            aria-label="Kembali ke dashboard"
            className="flex size-9 items-center justify-center rounded-xl border hover:bg-secondary"
          >
            <ChevronLeft />
          </Link>
          <button
            type="button"
            onClick={() => setUsageOpen(true)}
            className="group flex max-w-[14rem] items-center gap-1.5 rounded-xl px-2 py-1 text-left hover:bg-secondary sm:max-w-xs"
          >
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold">{p.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {modelLabel} · {credits.data?.balance ?? 0} kredit
              </span>
            </div>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
          </button>
        </div>

        <nav
          aria-label="Tampilan workspace"
          className="flex justify-center gap-1 lg:justify-start"
        >
          {(
            [
              ["chat", "Percakapan"],
              ["preview", "Preview"],
              ["changes", `Perubahan${changes.length ? ` (${changes.length})` : ""}`],
              ["code", "Kode"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                tab === key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                key !== "chat" && "hidden lg:inline-flex",
              )}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPublishOpen(true)}
            className="rounded-full"
          >
            Publikasikan
          </Button>
        </div>
      </header>

      <UsageSheet
        open={usageOpen}
        onOpenChange={setUsageOpen}
        projectId={projectId}
        balance={credits.data?.balance ?? 0}
        quota={access.data?.quota}
        planName={access.data?.planName ?? "Free"}
      />

      <PublishSheet
        open={publishOpen}
        onOpenChange={setPublishOpen}
        project={p}
        planId={access.data?.planId ?? "free"}
        onPublished={refresh}
      />

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
        <section
          aria-label="Percakapan"
          className={cn(
            "min-h-0 min-w-0 flex-col lg:flex lg:border-r",
            tab === "chat" ? "flex" : "hidden",
          )}
        >
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {count === 0 && !busy ? (
              <p className="mx-auto mt-10 max-w-xs text-center text-sm text-muted-foreground">
                Belum ada percakapan. Tulis yang ingin dibuat di bawah, lalu kirim.
              </p>
            ) : null}
            {(messages.data ?? []).map((m) => {
              const b = m.build_id ? byId.get(m.build_id) : undefined;
              if (m.role === "user") return <UserBubble key={m.id} content={m.content} />;
              const reviewed =
                b && b.kind === "build" && (b.status === "done" || b.status === "done_with_issues");
              return (
                <div key={m.id} className="space-y-2">
                  <div
                    className={cn(
                      "max-w-[92%] rounded-2xl rounded-bl-md border bg-card px-3.5 py-2.5 text-sm leading-relaxed",
                      m.status === "error" && "border-destructive/50 text-destructive",
                    )}
                  >
                    <MarkdownText text={m.content} />
                  </div>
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

          {failedRun && (
            <div className="border-t border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs text-destructive flex items-center justify-between gap-2">
              <span className="truncate font-medium">
                Koneksi sempat terputus. Prompt sebelumnya tersimpan.
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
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
                  ×
                </button>
              </div>
            </div>
          )}

          <WorkspaceComposer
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
                  ref={iframeRef}
                  key={previewKey}
                  title="Live preview"
                  sandbox="allow-scripts allow-pointer-lock allow-downloads"
                  srcDoc={doc}
                  className="size-full min-h-[60vh] border-0 bg-card"
                />
                <div className="absolute right-3 top-3 flex items-center gap-2">
                  {recording ? (
                    <div className="flex items-center gap-2 rounded-full border border-primary/40 bg-card/95 px-3 py-1.5 text-xs font-semibold text-primary shadow-float backdrop-blur-md">
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Merekam {recordProgress}%</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 rounded-full border border-border bg-card/95 p-1 shadow-float backdrop-blur-md">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={recording || !doc}
                        onClick={triggerExportVideo}
                        className="h-8 gap-1.5 rounded-full px-3 text-xs font-semibold text-foreground hover:bg-primary/10 hover:text-primary transition-colors"
                        title="Export animasi canvas menjadi video MP4 60 FPS"
                      >
                        <Film className="size-3.5 text-primary" />
                        <span>Export MP4</span>
                      </Button>
                      <select
                        value={recordDuration}
                        onChange={(e) => setRecordDuration(Number(e.target.value))}
                        disabled={recording}
                        aria-label="Pilih durasi video"
                        className="h-7 rounded-full border-0 bg-transparent pr-1.5 text-[11px] font-medium text-muted-foreground outline-none cursor-pointer"
                      >
                        <option value={5}>5s</option>
                        <option value={10}>10s</option>
                        <option value={15}>15s</option>
                        <option value={30}>30s</option>
                      </select>
                    </div>
                  )}
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="Muat ulang preview"
                    onClick={() => setPreviewKey((k) => k + 1)}
                    className="size-8 rounded-full shadow-float"
                  >
                    <RotateCw className="size-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">
                {tool.kind === "text"
                  ? "Tool ini menghasilkan teks. Hasilnya ada di percakapan dan di tab Kode."
                  : busy
                    ? "Hasil akan muncul di sini begitu AI selesai."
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
  const { text, attachments } = splitAttachments(content);
  return (
    <div className="ml-auto max-w-[92%] space-y-1.5">
      {attachments.length > 0 ? (
        <div className="flex flex-wrap justify-end gap-1.5">
          {attachments.map((a) => (
            <span
              key={a.name}
              className="inline-flex items-center gap-1 rounded-full border bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground"
            >
              <FileText className="size-3" />
              <span className="truncate">{a.name}</span>
            </span>
          ))}
        </div>
      ) : null}
      {text ? (
        <div className="rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">
          {text}
        </div>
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
  files: { path: string }[];
  active?: string;
  onPick: (p: string) => void;
  onAdd: (p: string) => void;
  onDelete: (p: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name.trim());
    setName("");
    setAdding(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {files.map((f) => (
        <div
          key={f.path}
          className={cn(
            "group flex items-center gap-1 rounded-lg border px-2 py-1 text-xs",
            f.path === active
              ? "border-primary bg-primary/10 text-primary"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
        >
          <button type="button" onClick={() => onPick(f.path)} className="truncate font-mono">
            {f.path}
          </button>
          {files.length > 1 ? (
            <button
              type="button"
              aria-label={`Hapus ${f.path}`}
              onClick={() => onDelete(f.path)}
              className="opacity-0 group-hover:opacity-100 hover:text-destructive"
            >
              <Trash2 className="size-3" />
            </button>
          ) : null}
        </div>
      ))}
      {adding ? (
        <form onSubmit={submit} className="flex items-center gap-1">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="nama.js"
            className="h-7 w-28 rounded-md border bg-transparent px-2 text-xs font-mono outline-hidden"
          />
          <Button size="sm" type="submit" variant="ghost" className="h-7 px-2 text-xs">
            OK
          </Button>
          <Button
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => setAdding(false)}
            className="h-7 px-2 text-xs"
          >
            Batal
          </Button>
        </form>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setAdding(true)}
          className="h-7 gap-1 px-2 text-xs"
        >
          <FilePlus className="size-3" /> Tambah file
        </Button>
      )}
    </div>
  );
}
